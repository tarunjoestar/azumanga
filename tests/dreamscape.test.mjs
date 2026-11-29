import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ExpressionFilter,
  blendshapesFromCategories,
  createZeroBlendshapes,
  extractHeadPoseFromMatrix,
} from '../src/state/expressionFilter.js';
import {
  TriggerEngine,
  evaluateTriggerConditions,
  evaluateWelcomeGesture,
} from '../src/engine/triggerEngine.js';

function makeHand({ wristX, wristY, tipX, tipY }) {
  const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 }));
  lm[0] = { x: wristX, y: wristY, z: 0 };
  lm[12] = { x: tipX, y: tipY, z: 0 };
  return lm;
}

test('EMA ExpressionFilter smooths blendshapes with alpha=0.35 and recovers to idle after 500ms', () => {
  const filter = new ExpressionFilter({ alpha: 0.35, idleRecoveryMs: 500 });
  const input = createZeroBlendshapes();
  input.jawOpen = 1;

  const r1 = filter.update({ blendshapes: input, headPose: { pitch: 0, yaw: 0, roll: 0 }, hasFace: true, nowMs: 100, dtSec: 0.016 });
  assert.ok(Math.abs(r1.blendshapes.jawOpen - 0.35) < 1e-6);

  const r2 = filter.update({ blendshapes: input, headPose: { pitch: 0, yaw: 0, roll: 0 }, hasFace: true, nowMs: 116, dtSec: 0.016 });
  assert.ok(Math.abs(r2.blendshapes.jawOpen - (0.35 + 0.35 * (1 - 0.35))) < 1e-6);

  // Brief 200ms drop keeps tracking active
  const rLostShort = filter.update({ blendshapes: null, headPose: null, hasFace: false, nowMs: 316, dtSec: 0.016 });
  assert.equal(rLostShort.hasTracking, true);

  // >500ms drop enters idle recovery and decays toward 0
  const rLostLong = filter.update({ blendshapes: null, headPose: null, hasFace: false, nowMs: 700, dtSec: 0.1 });
  assert.equal(rLostLong.hasTracking, false);
  assert.ok(rLostLong.blendshapes.jawOpen < r2.blendshapes.jawOpen);
});

test('extractHeadPoseFromMatrix extracts yaw, pitch, and roll in degrees', () => {
  const rad = (38 * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  // Column-major Y rotation (yaw = +38 deg)
  const mat = [
    c, 0, -s, 0,
    0, 1, 0, 0,
    s, 0, c, 0,
    0, 0, 0, 1,
  ];
  const pose = extractHeadPoseFromMatrix(mat);
  assert.ok(Math.abs(pose.yaw - 38) < 0.1);
  assert.ok(Math.abs(pose.pitch) < 0.1);
  assert.ok(Math.abs(pose.roll) < 0.1);
});

test('blendshapesFromCategories maps MediaPipe categories cleanly', () => {
  const mapped = blendshapesFromCategories([
    { categoryName: 'jawOpen', score: 0.88 },
    { categoryName: 'browInnerUp', score: 1.5 },
    { categoryName: 'unrelated', score: 0.5 },
  ]);
  assert.equal(mapped.jawOpen, 0.88);
  assert.equal(mapped.browInnerUp, 1);
  assert.equal(mapped.mouthFunnel, 0);
});

test('TR-1 Welcome / Namaste gesture requires 2 hands close together pointing up', () => {
  const left = makeHand({ wristX: 0.49, wristY: 0.72, tipX: 0.49, tipY: 0.42 });
  const right = makeHand({ wristX: 0.52, wristY: 0.73, tipX: 0.52, tipY: 0.43 });
  assert.equal(evaluateWelcomeGesture([left, right]).matched, true);

  // Too far apart (>0.08)
  const farRight = makeHand({ wristX: 0.7, wristY: 0.73, tipX: 0.7, tipY: 0.43 });
  assert.equal(evaluateWelcomeGesture([left, farRight]).matched, false);

  // Pointing downward (12.y > 0.y)
  const downLeft = makeHand({ wristX: 0.49, wristY: 0.42, tipX: 0.49, tipY: 0.72 });
  const downRight = makeHand({ wristX: 0.52, wristY: 0.43, tipX: 0.52, tipY: 0.73 });
  assert.equal(evaluateWelcomeGesture([downLeft, downRight]).matched, false);
});

test('TriggerEngine charges and fires all 5 PRD triggers accurately', () => {
  const engine = new TriggerEngine();

  // TR-1: 1.2s hold (stepped in 200ms frames)
  const left = makeHand({ wristX: 0.5, wristY: 0.75, tipX: 0.5, tipY: 0.45 });
  const right = makeHand({ wristX: 0.52, wristY: 0.75, tipX: 0.52, tipY: 0.45 });
  let res;
  for (let i = 0; i < 3; i++) {
    res = engine.update({ blendshapes: createZeroBlendshapes(), headPose: { pitch: 0, yaw: 0, roll: 0 }, handLandmarks: [left, right], nowMs: 1000 + i * 200, dtMs: 200 });
  }
  assert.equal(res.newlyTriggered.length, 0);
  assert.ok(Math.abs(res.charging.progress - 0.5) < 1e-6);

  for (let i = 3; i < 6; i++) {
    res = engine.update({ blendshapes: createZeroBlendshapes(), headPose: { pitch: 0, yaw: 0, roll: 0 }, handLandmarks: [left, right], nowMs: 1000 + i * 200, dtMs: 200 });
  }
  assert.equal(res.newlyTriggered.length, 1);
  assert.equal(res.newlyTriggered[0].id, 'hallo_everynyan');
  assert.equal(res.newlyTriggered[0].isFirstUnlock, true);

  // TR-2: Oh My Gah (0.3s hold)
  const omg = { ...createZeroBlendshapes(), browInnerUp: 0.72, jawOpen: 0.7, mouthFunnel: 0.5 };
  engine.update({ blendshapes: omg, headPose: { pitch: 0, yaw: 0, roll: 0 }, handLandmarks: [], nowMs: 8000, dtMs: 160 });
  res = engine.update({ blendshapes: omg, headPose: { pitch: 0, yaw: 0, roll: 0 }, handLandmarks: [], nowMs: 8160, dtMs: 160 });
  assert.equal(res.newlyTriggered[0].id, 'oh_my_gah');

  // TR-3: Bird (2.0s hold)
  const bird = { ...createZeroBlendshapes(), eyeSquintLeft: 0.7, eyeSquintRight: 0.7, jawOpen: 0.05, mouthSmileLeft: 0.1, mouthSmileRight: 0.1 };
  for (let i = 0; i < 10; i++) {
    res = engine.update({ blendshapes: bird, headPose: { pitch: 0, yaw: 0, roll: 0 }, handLandmarks: [], nowMs: 12000 + i * 200, dtMs: 200 });
  }
  assert.equal(res.newlyTriggered[0].id, 'wish_bird');

  // TR-4: Gremlin (0.8s hold)
  const gremlin = { ...createZeroBlendshapes(), mouthSmileLeft: 0.8, mouthSmileRight: 0.8, eyeSquintLeft: 0.6, eyeSquintRight: 0.6 };
  for (let i = 0; i < 5; i++) {
    res = engine.update({ blendshapes: gremlin, headPose: { pitch: 0, yaw: 0, roll: 0 }, handLandmarks: [], nowMs: 20000 + i * 180, dtMs: 180 });
  }
  assert.equal(res.newlyTriggered[0].id, 'gremlin_mode');

  // TR-5: Mach 10 (instant when |yaw| > 35)
  res = engine.update({ blendshapes: createZeroBlendshapes(), headPose: { pitch: 0, yaw: -42, roll: 0 }, handLandmarks: [], nowMs: 26000, dtMs: 16 });
  assert.equal(res.newlyTriggered[0].id, 'mach_10');
  assert.equal(res.newlyTriggered[0].direction, -1);
  assert.equal(engine.unlocked.size, 5);
});

test('evaluateTriggerConditions detects boundary thresholds cleanly', () => {
  const conds = evaluateTriggerConditions({
    blendshapes: { ...createZeroBlendshapes(), browInnerUp: 0.65, jawOpen: 0.6, mouthFunnel: 0.4 },
    headPose: { pitch: 0, yaw: 35, roll: 0 },
    handLandmarks: [],
  });
  // Strict greater-than checks per PRD
  assert.equal(conds.oh_my_gah, false);
  assert.equal(conds.mach_10, false);
});

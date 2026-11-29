export const BLENDSHAPE_KEYS = [
  'jawOpen',
  'mouthFunnel',
  'mouthSmileLeft',
  'mouthSmileRight',
  'eyeBlinkLeft',
  'eyeBlinkRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'browInnerUp',
  'browOuterUpLeft',
  'browOuterUpRight',
];

const RAD2DEG = 180 / Math.PI;

export function createZeroBlendshapes() {
  const obj = {};
  for (const key of BLENDSHAPE_KEYS) {
    obj[key] = 0;
  }
  return obj;
}

/**
 * Converts a MediaPipe faceBlendshapes categories array into a keyed map.
 * @param {Array<{categoryName: string, score: number}>|undefined} categories
 */
export function blendshapesFromCategories(categories) {
  const result = createZeroBlendshapes();
  if (!Array.isArray(categories)) return result;
  for (const item of categories) {
    if (item && Object.prototype.hasOwnProperty.call(result, item.categoryName)) {
      result[item.categoryName] = clamp01(item.score);
    }
  }
  return result;
}

/**
 * Extracts pitch, yaw, and roll (in degrees) from a 4x4 column-major
 * facial transformation matrix provided by MediaPipe FaceLandmarker.
 * @param {ArrayLike<number>|undefined} matrixData
 */
export function extractHeadPoseFromMatrix(matrixData) {
  if (!matrixData || matrixData.length < 16) {
    return { pitch: 0, yaw: 0, roll: 0 };
  }
  const m0 = matrixData[0];
  const m4 = matrixData[4];
  const m8 = matrixData[8];
  const m9 = matrixData[9];
  const m10 = matrixData[10];

  const pitch = Math.atan2(-m9, m10) * RAD2DEG;
  const yaw = Math.atan2(m8, Math.hypot(m9, m10)) * RAD2DEG;
  const roll = Math.atan2(-m4, m0) * RAD2DEG;

  return {
    pitch: clamp(pitch, -60, 60),
    yaw: clamp(yaw, -75, 75),
    roll: clamp(roll, -60, 60),
  };
}

/**
 * Exponential Moving Average (EMA) filter with spring-damped head pose
 * and automatic idle recovery after 500ms of lost tracking.
 */
export class ExpressionFilter {
  constructor({ alpha = 0.35, idleRecoveryMs = 500 } = {}) {
    this.alpha = alpha;
    this.idleRecoveryMs = idleRecoveryMs;
    this.smoothed = createZeroBlendshapes();
    this.pose = { pitch: 0, yaw: 0, roll: 0 };
    this.poseVelocity = { pitch: 0, yaw: 0, roll: 0 };
    this.lastFaceSeenAt = null;
    this.hasTracking = false;
  }

  /**
   * Updates filter from a live MediaPipe frame or manual/sandbox state.
   */
  update({ blendshapes, headPose, hasFace, nowMs, dtSec }) {
    const dt = Math.min(Math.max(dtSec || 0.016, 0.001), 0.1);
    const a = this.alpha;

    if (hasFace) {
      this.lastFaceSeenAt = nowMs;
      this.hasTracking = true;
      for (const key of BLENDSHAPE_KEYS) {
        const target = clamp01(blendshapes?.[key] ?? 0);
        this.smoothed[key] = this.smoothed[key] + a * (target - this.smoothed[key]);
      }
      this.#stepPoseSpring(headPose || { pitch: 0, yaw: 0, roll: 0 }, dt);
    } else {
      const elapsedLost =
        this.lastFaceSeenAt == null ? this.idleRecoveryMs + 1 : nowMs - this.lastFaceSeenAt;
      if (elapsedLost >= this.idleRecoveryMs) {
        this.hasTracking = false;
        const decay = 1 - Math.exp(-5 * dt);
        for (const key of BLENDSHAPE_KEYS) {
          this.smoothed[key] = this.smoothed[key] + decay * (0 - this.smoothed[key]);
        }
        this.#stepPoseSpring({ pitch: 0, yaw: 0, roll: 0 }, dt);
      }
    }

    return {
      blendshapes: { ...this.smoothed },
      headPose: { ...this.pose },
      hasTracking: this.hasTracking,
    };
  }

  reset() {
    this.smoothed = createZeroBlendshapes();
    this.pose = { pitch: 0, yaw: 0, roll: 0 };
    this.poseVelocity = { pitch: 0, yaw: 0, roll: 0 };
    this.lastFaceSeenAt = null;
    this.hasTracking = false;
  }

  #stepPoseSpring(targetPose, dt) {
    const stiffness = 120;
    const damping = 18;
    for (const axis of ['pitch', 'yaw', 'roll']) {
      const target = targetPose[axis] ?? 0;
      const disp = target - this.pose[axis];
      const accel = stiffness * disp - damping * this.poseVelocity[axis];
      this.poseVelocity[axis] += accel * dt;
      this.pose[axis] += this.poseVelocity[axis] * dt;
    }
  }
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function clamp01(v) {
  if (!Number.isFinite(v)) return 0;
  return clamp(v, 0, 1);
}

export const TRIGGERS = {
  hallo_everynyan: {
    id: 'hallo_everynyan',
    code: 'TR-1',
    title: 'Hallo Everynyan',
    icon: '🙏',
    chargeMs: 1200,
    durationMs: 4200,
    cooldownMs: 1500,
    caption: 'HALLO EVERYNYAN! HOW ARE YOU? FINE, THANK YOU.',
    ruleHint: 'Hold both hands together (🙏) pointing upward for 1.2s',
  },
  oh_my_gah: {
    id: 'oh_my_gah',
    code: 'TR-2',
    title: 'Oh My Gah',
    icon: '😲',
    chargeMs: 300,
    durationMs: 1500,
    cooldownMs: 1200,
    caption: 'OH MY GAH!',
    ruleHint: 'Raise inner brows (>0.65) + wide jaw drop (>0.60) + funnel (>0.40) for 0.3s',
  },
  wish_bird: {
    id: 'wish_bird',
    code: 'TR-3',
    title: 'Wish I Were a Bird',
    icon: '🕊️',
    chargeMs: 2000,
    durationMs: 3800,
    cooldownMs: 1500,
    caption: 'I WISH I WERE A BIRD...',
    ruleHint: 'Squint eyes (>0.55) with neutral closed mouth for 2.0s',
  },
  gremlin_mode: {
    id: 'gremlin_mode',
    code: 'TR-4',
    title: 'Gremlin Mode',
    icon: '😼',
    chargeMs: 800,
    durationMs: 3200,
    cooldownMs: 1200,
    caption: 'UMAI! SATA ANDAGI!',
    ruleHint: 'Big cat grin (smile >0.65) + squint (>0.45) for 0.8s',
  },
  mach_10: {
    id: 'mach_10',
    code: 'TR-5',
    title: 'Mach 10 Escape',
    icon: '🏃',
    chargeMs: 0,
    durationMs: 1400,
    cooldownMs: 1800,
    caption: '*NYOOM* MACH 10 ESCAPE!',
    ruleHint: 'Turn head sharply left or right (|yaw| > 35°)',
  },
};

export const TRIGGER_ORDER = [
  'hallo_everynyan',
  'oh_my_gah',
  'wish_bird',
  'gremlin_mode',
  'mach_10',
];

/**
 * Evaluates TR-1 Welcome / Namaste (🙏) gesture from MediaPipe hand landmarks.
 * Requires 2 hands with wrists (0) and middle fingertips (12) within < 0.08
 * normalized units, and middle fingertips pointing upward (12.y < 0.y).
 */
export function evaluateWelcomeGesture(handLandmarksList) {
  if (!Array.isArray(handLandmarksList) || handLandmarksList.length < 2) {
    return { matched: false, wristDist: Infinity, tipDist: Infinity };
  }

  const h1 = handLandmarksList[0];
  const h2 = handLandmarksList[1];
  if (!h1?.[0] || !h1?.[12] || !h2?.[0] || !h2?.[12]) {
    return { matched: false, wristDist: Infinity, tipDist: Infinity };
  }

  const wristDist = Math.hypot(h1[0].x - h2[0].x, h1[0].y - h2[0].y);
  const tipDist = Math.hypot(h1[12].x - h2[12].x, h1[12].y - h2[12].y);
  const pointingUp = h1[12].y < h1[0].y && h2[12].y < h2[0].y;

  const matched = wristDist < 0.08 && tipDist < 0.08 && pointingUp;
  return { matched, wristDist, tipDist };
}

/**
 * Evaluates all 5 PRD trigger conditions from smoothed blendshapes, headPose, and hands.
 */
export function evaluateTriggerConditions({ blendshapes, headPose, handLandmarks }) {
  const b = blendshapes || {};
  const p = headPose || { pitch: 0, yaw: 0, roll: 0 };

  const avgSquint = ((b.eyeSquintLeft ?? 0) + (b.eyeSquintRight ?? 0)) / 2;
  const avgSmile = ((b.mouthSmileLeft ?? 0) + (b.mouthSmileRight ?? 0)) / 2;

  const welcome = evaluateWelcomeGesture(handLandmarks);
  const ohMyGah =
    (b.browInnerUp ?? 0) > 0.65 &&
    (b.jawOpen ?? 0) > 0.60 &&
    (b.mouthFunnel ?? 0) > 0.40;
  const wishBird = avgSquint > 0.55 && (b.jawOpen ?? 0) < 0.15 && avgSmile < 0.2;
  const gremlin = avgSmile > 0.65 && avgSquint > 0.45;
  const mach10 = Math.abs(p.yaw ?? 0) > 35;

  return {
    hallo_everynyan: welcome.matched,
    oh_my_gah: ohMyGah,
    wish_bird: wishBird,
    gremlin_mode: gremlin,
    mach_10: mach10,
  };
}

/**
 * Stateful charge / cooldown / active event machine for the 5 triggers.
 */
export class TriggerEngine {
  constructor() {
    this.chargeMs = {};
    this.cooldownUntil = {};
    for (const id of TRIGGER_ORDER) {
      this.chargeMs[id] = 0;
      this.cooldownUntil[id] = 0;
    }
    this.activeEvent = null; // { id, startedAt, endsAt, direction }
    this.manualHoldId = null;
    this.unlocked = new Set();
  }

  /**
   * Manually initiates a hold (e.g. Sandbox "Hold 🙏 Welcome") or instant fire.
   */
  setManualHold(triggerId) {
    this.manualHoldId = triggerId || null;
  }

  forceTrigger(triggerId, nowMs, direction = 1) {
    const def = TRIGGERS[triggerId];
    if (!def) return null;
    return this.#activate(def, nowMs, direction);
  }

  /**
   * Steps the trigger state machine for the current frame.
   * Returns { activeEvent, charging, newlyTriggered, justFinished }
   */
  update({ blendshapes, headPose, handLandmarks, nowMs, dtMs }) {
    const dt = Math.max(0, Math.min(dtMs ?? 16.6, 200));
    const newlyTriggered = [];
    let justFinished = null;

    if (this.activeEvent && nowMs >= this.activeEvent.endsAt) {
      justFinished = this.activeEvent;
      this.activeEvent = null;
    }

    const conditions = evaluateTriggerConditions({
      blendshapes,
      headPose,
      handLandmarks,
    });

    if (this.manualHoldId && Object.prototype.hasOwnProperty.call(conditions, this.manualHoldId)) {
      conditions[this.manualHoldId] = true;
    }

    let bestCharging = null;

    for (const id of TRIGGER_ORDER) {
      const def = TRIGGERS[id];
      const inCooldown = nowMs < this.cooldownUntil[id];
      const isActiveSame = this.activeEvent?.id === id;

      if (conditions[id] && !inCooldown && !isActiveSame) {
        if (def.chargeMs === 0) {
          const dir = (headPose?.yaw ?? 0) < 0 ? -1 : 1;
          const ev = this.#activate(def, nowMs, dir);
          newlyTriggered.push(ev);
          this.chargeMs[id] = 0;
        } else {
          this.chargeMs[id] = Math.min(def.chargeMs, this.chargeMs[id] + dt);
          const progress = this.chargeMs[id] / def.chargeMs;
          if (!bestCharging || progress > bestCharging.progress) {
            bestCharging = { id, progress, def };
          }
          if (this.chargeMs[id] >= def.chargeMs) {
            const ev = this.#activate(def, nowMs, 1);
            newlyTriggered.push(ev);
            this.chargeMs[id] = 0;
          }
        }
      } else {
        // Decay charge gracefully on brief tracking drops
        this.chargeMs[id] = Math.max(0, this.chargeMs[id] - dt * 1.8);
      }
    }

    return {
      activeEvent: this.activeEvent ? { ...this.activeEvent } : null,
      charging: bestCharging,
      newlyTriggered,
      justFinished,
      conditions,
    };
  }

  #activate(def, nowMs, direction = 1) {
    const ev = {
      id: def.id,
      code: def.code,
      title: def.title,
      caption: def.caption,
      startedAt: nowMs,
      endsAt: nowMs + def.durationMs,
      durationMs: def.durationMs,
      direction,
      isFirstUnlock: !this.unlocked.has(def.id),
    };
    this.unlocked.add(def.id);
    this.activeEvent = ev;
    this.cooldownUntil[def.id] = nowMs + def.durationMs + def.cooldownMs;
    return ev;
  }
}

import { ExpressionFilter, createZeroBlendshapes } from './state/expressionFilter.js';
import { TriggerEngine, TRIGGERS, TRIGGER_ORDER } from './engine/triggerEngine.js';
import { SynthAudio } from './audio/synthAudio.js';
import { DreamRenderer } from './render/dreamRenderer.js';
import { captureVhsPolaroid } from './capture/vhsSnapshot.js';
import { MediaPipeTracker, drawPipWireframe } from './vision/mediapipeTracker.js';
import { StickerBookUI } from './ui/stickerBook.js';

const dom = {
  appShell: document.getElementById('app-shell'),
  dreamCanvas: document.getElementById('dream-canvas'),
  pipWindow: document.getElementById('pip-window'),
  webcamVideo: document.getElementById('webcam-video'),
  pipCanvas: document.getElementById('pip-canvas'),
  trackingDot: document.getElementById('tracking-dot'),
  trackingLabel: document.getElementById('tracking-label'),
  fpsLabel: document.getElementById('fps-label'),

  wireframeToggleBtn: document.getElementById('wireframe-toggle-btn'),
  splitToggleBtn: document.getElementById('split-toggle-btn'),

  onboardingOverlay: document.getElementById('onboarding-overlay'),
  onboardingLoading: document.getElementById('onboarding-loading'),
  onboardingError: document.getElementById('onboarding-error'),
  loadingStatusText: document.getElementById('loading-status-text'),
  enterCameraBtn: document.getElementById('enter-camera-btn'),
  enterSandboxBtn: document.getElementById('enter-sandbox-btn'),

  stickerToggleBtn: document.getElementById('sticker-toggle-btn'),
  stickerCountBadge: document.getElementById('sticker-count-badge'),
  stickerPanel: document.getElementById('sticker-panel'),
  stickerChecklist: document.getElementById('sticker-checklist'),

  snapshotModal: document.getElementById('snapshot-modal'),
  snapshotModalImg: document.getElementById('snapshot-modal-img'),
  snapshotModalTitle: document.getElementById('snapshot-modal-title'),
  snapshotModalCaption: document.getElementById('snapshot-modal-caption'),
  snapshotDownloadBtn: document.getElementById('snapshot-download-btn'),
  snapshotCloseBtn: document.getElementById('snapshot-close-btn'),

  sandboxDrawer: document.getElementById('sandbox-drawer'),
  sandboxToggleBtn: document.getElementById('sandbox-toggle-btn'),
  sandboxCloseBtn: document.getElementById('sandbox-close-btn'),

  intensitySlider: document.getElementById('dream-intensity-slider'),
  intensityLabel: document.getElementById('dream-intensity-label'),
  guideToggleBtn: document.getElementById('guide-toggle-btn'),
  guidePopover: document.getElementById('gesture-guide-popover'),
  guideCloseBtn: document.getElementById('guide-close-btn'),
  guideList: document.getElementById('gesture-guide-list'),

  snapshotBtn: document.getElementById('snapshot-btn'),
  pipToggleBtn: document.getElementById('pip-toggle-btn'),
  audioToggleBtn: document.getElementById('audio-toggle-btn'),
  unlockToast: document.getElementById('unlock-toast'),

  slJaw: document.getElementById('sl-jaw'),
  slFunnel: document.getElementById('sl-funnel'),
  slSmile: document.getElementById('sl-smile'),
  slSquint: document.getElementById('sl-squint'),
  slBrow: document.getElementById('sl-brow'),
  slYaw: document.getElementById('sl-yaw'),
  slRoll: document.getElementById('sl-roll'),
  valJaw: document.getElementById('val-jaw'),
  valFunnel: document.getElementById('val-funnel'),
  valSmile: document.getElementById('val-smile'),
  valSquint: document.getElementById('val-squint'),
  valBrow: document.getElementById('val-brow'),
  valYaw: document.getElementById('val-yaw'),
  valRoll: document.getElementById('val-roll'),

  btnWelcome: document.getElementById('btn-trigger-welcome'),
  btnYawn: document.getElementById('btn-preset-yawn'),
  btnSquint: document.getElementById('btn-preset-squint'),
  btnGremlin: document.getElementById('btn-preset-gremlin'),
  btnMach10: document.getElementById('btn-preset-mach10'),
  btnReset: document.getElementById('btn-preset-reset'),
};

const dreamCtx = dom.dreamCanvas.getContext('2d');
const pipCtx = dom.pipCanvas.getContext('2d');

const expressionFilter = new ExpressionFilter({ alpha: 0.35, idleRecoveryMs: 500 });
const triggerEngine = new TriggerEngine();
const audio = new SynthAudio();
const renderer = new DreamRenderer();
const tracker = new MediaPipeTracker();

const stickerBook = new StickerBookUI({
  toggleBtn: dom.stickerToggleBtn,
  countBadge: dom.stickerCountBadge,
  panelEl: dom.stickerPanel,
  checklistEl: dom.stickerChecklist,
  modalEl: dom.snapshotModal,
  modalImg: dom.snapshotModalImg,
  modalTitle: dom.snapshotModalTitle,
  modalCaption: dom.snapshotModalCaption,
  modalDownloadBtn: dom.snapshotDownloadBtn,
  modalCloseBtn: dom.snapshotCloseBtn,
  onSelectSound: () => audio.playUiClick(),
});

const appState = {
  mode: 'idle', // 'camera' | 'sandbox'
  showWireframe: true,
  showPip: true,
  splitMode: false,
  dreamIntensity: 0.35,
  muted: false,
  lastFrameMs: performance.now(),
  fpsAccumulator: 0,
  fpsFrames: 0,
  lastFpsUpdate: performance.now(),
  latestDetection: null,
  sandboxBlendshapes: createZeroBlendshapes(),
  sandboxPose: { pitch: 0, yaw: 0, roll: 0 },
  pendingSnapshotTrigger: null,
};

// Populate Gesture Guide
dom.guideList.innerHTML = TRIGGER_ORDER.map((id) => {
  const def = TRIGGERS[id];
  return `<div class="guide-item"><strong>${def.icon} ${def.title}</strong> (${def.code})<br/><span>${def.ruleHint}</span></div>`;
}).join('');

function resizeCanvas() {
  const rect = dom.dreamCanvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  dom.dreamCanvas.width = Math.max(320, Math.floor(rect.width * dpr));
  dom.dreamCanvas.height = Math.max(240, Math.floor(rect.height * dpr));
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function showToast(text) {
  dom.unlockToast.textContent = text;
  dom.unlockToast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    dom.unlockToast.classList.add('hidden');
  }, 2600);
}

function updateIntensityUI(val) {
  const pct = Number(val);
  appState.dreamIntensity = pct / 100;
  audio.setDreamIntensity(appState.dreamIntensity);

  let tag = 'Calm Afternoon Walk';
  if (pct >= 80) tag = 'Osaka 3 AM Fever Dream';
  else if (pct >= 50) tag = 'Vaporwave Recess';
  else if (pct >= 20) tag = 'Afternoon Walk';
  dom.intensityLabel.textContent = `${pct}% ${tag}`;
}
dom.intensitySlider.addEventListener('input', (e) => updateIntensityUI(e.target.value));
updateIntensityUI(dom.intensitySlider.value);

function syncSandboxSlidersFromState() {
  const b = appState.sandboxBlendshapes;
  dom.slJaw.value = b.jawOpen;
  dom.slFunnel.value = b.mouthFunnel;
  dom.slSmile.value = b.mouthSmileLeft;
  dom.slSquint.value = b.eyeSquintLeft;
  dom.slBrow.value = b.browInnerUp;
  dom.slYaw.value = appState.sandboxPose.yaw;
  dom.slRoll.value = appState.sandboxPose.roll;

  dom.valJaw.textContent = b.jawOpen.toFixed(2);
  dom.valFunnel.textContent = b.mouthFunnel.toFixed(2);
  dom.valSmile.textContent = b.mouthSmileLeft.toFixed(2);
  dom.valSquint.textContent = b.eyeSquintLeft.toFixed(2);
  dom.valBrow.textContent = b.browInnerUp.toFixed(2);
  dom.valYaw.textContent = `${Math.round(appState.sandboxPose.yaw)}°`;
  dom.valRoll.textContent = `${Math.round(appState.sandboxPose.roll)}°`;
}

function bindSandboxSliders() {
  const bind = (el, onChange) => {
    el.addEventListener('input', () => {
      audio.ensureInitialized();
      onChange(Number(el.value));
      syncSandboxSlidersFromState();
    });
  };

  bind(dom.slJaw, (v) => (appState.sandboxBlendshapes.jawOpen = v));
  bind(dom.slFunnel, (v) => (appState.sandboxBlendshapes.mouthFunnel = v));
  bind(dom.slSmile, (v) => {
    appState.sandboxBlendshapes.mouthSmileLeft = v;
    appState.sandboxBlendshapes.mouthSmileRight = v;
  });
  bind(dom.slSquint, (v) => {
    appState.sandboxBlendshapes.eyeSquintLeft = v;
    appState.sandboxBlendshapes.eyeSquintRight = v;
  });
  bind(dom.slBrow, (v) => {
    appState.sandboxBlendshapes.browInnerUp = v;
    appState.sandboxBlendshapes.browOuterUpLeft = v;
    appState.sandboxBlendshapes.browOuterUpRight = v;
  });
  bind(dom.slYaw, (v) => (appState.sandboxPose.yaw = v));
  bind(dom.slRoll, (v) => (appState.sandboxPose.roll = v));

  dom.btnWelcome.addEventListener('click', () => {
    audio.ensureInitialized();
    triggerEngine.setManualHold('hallo_everynyan');
    setTimeout(() => triggerEngine.setManualHold(null), 1350);
  });

  dom.btnYawn.addEventListener('click', () => {
    audio.ensureInitialized();
    appState.sandboxBlendshapes = createZeroBlendshapes();
    appState.sandboxBlendshapes.jawOpen = 0.85;
    appState.sandboxBlendshapes.mouthFunnel = 0.65;
    appState.sandboxBlendshapes.browInnerUp = 0.8;
    appState.sandboxBlendshapes.browOuterUpLeft = 0.8;
    appState.sandboxBlendshapes.browOuterUpRight = 0.8;
    syncSandboxSlidersFromState();
  });

  dom.btnSquint.addEventListener('click', () => {
    audio.ensureInitialized();
    appState.sandboxBlendshapes = createZeroBlendshapes();
    appState.sandboxBlendshapes.eyeSquintLeft = 0.82;
    appState.sandboxBlendshapes.eyeSquintRight = 0.82;
    syncSandboxSlidersFromState();
  });

  dom.btnGremlin.addEventListener('click', () => {
    audio.ensureInitialized();
    appState.sandboxBlendshapes = createZeroBlendshapes();
    appState.sandboxBlendshapes.mouthSmileLeft = 0.85;
    appState.sandboxBlendshapes.mouthSmileRight = 0.85;
    appState.sandboxBlendshapes.eyeSquintLeft = 0.65;
    appState.sandboxBlendshapes.eyeSquintRight = 0.65;
    syncSandboxSlidersFromState();
  });

  dom.btnMach10.addEventListener('click', () => {
    audio.ensureInitialized();
    appState.sandboxPose.yaw = appState.sandboxPose.yaw >= 0 ? 44 : -44;
    syncSandboxSlidersFromState();
    setTimeout(() => {
      appState.sandboxPose.yaw = 0;
      syncSandboxSlidersFromState();
    }, 700);
  });

  dom.btnReset.addEventListener('click', () => {
    audio.ensureInitialized();
    appState.sandboxBlendshapes = createZeroBlendshapes();
    appState.sandboxPose = { pitch: 0, yaw: 0, roll: 0 };
    syncSandboxSlidersFromState();
  });
}
bindSandboxSliders();

// Toolbar & Window Controls
dom.wireframeToggleBtn.addEventListener('click', () => {
  appState.showWireframe = !appState.showWireframe;
  dom.wireframeToggleBtn.classList.toggle('active', appState.showWireframe);
  if (!appState.showWireframe) {
    pipCtx.clearRect(0, 0, dom.pipCanvas.width, dom.pipCanvas.height);
  }
});

dom.splitToggleBtn.addEventListener('click', () => {
  appState.splitMode = !appState.splitMode;
  dom.appShell.classList.toggle('split-mode', appState.splitMode);
  dom.splitToggleBtn.classList.toggle('active', appState.splitMode);
  if (appState.splitMode) {
    appState.showPip = true;
    dom.pipWindow.classList.remove('hidden');
    dom.pipToggleBtn.classList.add('active');
  }
  resizeCanvas();
});

dom.pipToggleBtn.addEventListener('click', () => {
  audio.playUiClick();
  appState.showPip = !appState.showPip;
  dom.pipWindow.classList.toggle('hidden', !appState.showPip);
  dom.pipToggleBtn.classList.toggle('active', appState.showPip);
  if (!appState.showPip && appState.splitMode) {
    appState.splitMode = false;
    dom.appShell.classList.remove('split-mode');
    dom.splitToggleBtn.classList.remove('active');
    resizeCanvas();
  }
});

dom.sandboxToggleBtn.addEventListener('click', () => {
  audio.playUiClick();
  dom.sandboxDrawer.classList.toggle('hidden');
  dom.sandboxToggleBtn.classList.toggle('active', !dom.sandboxDrawer.classList.contains('hidden'));
});
dom.sandboxCloseBtn.addEventListener('click', () => {
  dom.sandboxDrawer.classList.add('hidden');
  dom.sandboxToggleBtn.classList.remove('active');
});

dom.guideToggleBtn.addEventListener('click', () => {
  audio.playUiClick();
  dom.guidePopover.classList.toggle('hidden');
  dom.guideToggleBtn.classList.toggle('active', !dom.guidePopover.classList.contains('hidden'));
});
dom.guideCloseBtn.addEventListener('click', () => {
  dom.guidePopover.classList.add('hidden');
  dom.guideToggleBtn.classList.remove('active');
});

dom.audioToggleBtn.addEventListener('click', () => {
  audio.ensureInitialized();
  appState.muted = !appState.muted;
  audio.setMuted(appState.muted);
  dom.audioToggleBtn.textContent = appState.muted ? '🔇 Muted' : '🔊 Sound On';
  dom.audioToggleBtn.classList.toggle('active', !appState.muted);
});

dom.snapshotBtn.addEventListener('click', () => {
  audio.playShutter();
  const active = triggerEngine.activeEvent;
  const snap = captureVhsPolaroid(dom.dreamCanvas, {
    triggerId: active?.id || 'dreamscape',
    caption: active?.caption || 'HALLO EVERYNYAN! HOW ARE YOU? FINE, THANK YOU.',
  });
  stickerBook.openSnapshotModal(snap, '📼 Manual VHS Polaroid Snapshot');
});

// Onboarding flow
function enterSandboxMode(message) {
  audio.ensureInitialized();
  appState.mode = 'sandbox';
  dom.onboardingOverlay.classList.add('hidden');
  dom.sandboxDrawer.classList.remove('hidden');
  dom.sandboxToggleBtn.classList.add('active');
  dom.trackingDot.className = 'status-dot sandbox';
  dom.trackingLabel.textContent = 'Sandbox Mode';
  if (message) showToast(message);
}

dom.enterSandboxBtn.addEventListener('click', () => {
  enterSandboxMode('🎛️ Sandbox Mode active — use sliders & buttons!');
});

dom.enterCameraBtn.addEventListener('click', async () => {
  audio.ensureInitialized();
  dom.enterCameraBtn.disabled = true;
  dom.onboardingError.classList.add('hidden');
  dom.onboardingLoading.classList.remove('hidden');

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Webcam API unavailable in this browser.');
    }

    dom.loadingStatusText.textContent = 'Requesting local webcam permission...';
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });

    dom.webcamVideo.srcObject = stream;
    await dom.webcamVideo.play();

    await tracker.init((status) => {
      dom.loadingStatusText.textContent = status;
    });

    appState.mode = 'camera';
    dom.onboardingOverlay.classList.add('hidden');
    dom.trackingDot.className = 'status-dot live';
    dom.trackingLabel.textContent = 'Tracking Live';
  } catch (err) {
    dom.onboardingLoading.classList.add('hidden');
    dom.enterCameraBtn.disabled = false;
    dom.onboardingError.textContent = `Camera or MediaPipe init failed (${err?.message || 'Permission denied'}). You can enter Sandbox Mode instead!`;
    dom.onboardingError.classList.remove('hidden');
  }
});

// Shared Animation & Vision Loop (single requestAnimationFrame)
function frameLoop(nowMs) {
  const dtMs = Math.max(1, nowMs - appState.lastFrameMs);
  const dtSec = dtMs / 1000;
  appState.lastFrameMs = nowMs;

  // FPS counter
  appState.fpsAccumulator += dtMs;
  appState.fpsFrames += 1;
  if (nowMs - appState.lastFpsUpdate >= 500) {
    const fps = Math.round((appState.fpsFrames * 1000) / appState.fpsAccumulator);
    dom.fpsLabel.textContent = `${fps} FPS`;
    appState.fpsAccumulator = 0;
    appState.fpsFrames = 0;
    appState.lastFpsUpdate = nowMs;
  }

  let rawInput = {
    blendshapes: appState.sandboxBlendshapes,
    headPose: appState.sandboxPose,
    hasFace: appState.mode === 'sandbox',
    handLandmarks: [],
  };

  if (appState.mode === 'camera') {
    const det = tracker.detect(dom.webcamVideo, nowMs);
    if (det) {
      appState.latestDetection = det;
      if (appState.showWireframe && appState.showPip) {
        drawPipWireframe(pipCtx, dom.pipCanvas.width, dom.pipCanvas.height, det);
      }
    }
    if (appState.latestDetection) {
      rawInput = {
        blendshapes: appState.latestDetection.blendshapes,
        headPose: appState.latestDetection.headPose,
        hasFace: appState.latestDetection.hasFace,
        handLandmarks: appState.latestDetection.handLandmarks,
      };
    }
  }

  const filtered = expressionFilter.update({
    blendshapes: rawInput.blendshapes,
    headPose: rawInput.headPose,
    hasFace: rawInput.hasFace,
    nowMs,
    dtSec,
  });

  if (appState.mode === 'camera') {
    dom.trackingDot.className = filtered.hasTracking ? 'status-dot live' : 'status-dot';
    dom.trackingLabel.textContent = filtered.hasTracking ? 'Face Locked' : 'Searching...';
  }

  const trigState = triggerEngine.update({
    blendshapes: filtered.blendshapes,
    headPose: filtered.headPose,
    handLandmarks: rawInput.handLandmarks,
    nowMs,
    dtMs,
  });

  audio.updateChargeProgress(trigState.charging?.progress ?? 0);

  for (const ev of trigState.newlyTriggered) {
    audio.playTrigger(ev.id);
    if (ev.isFirstUnlock) {
      // Capture VHS Polaroid once the trigger animation is mid-bloom
      appState.pendingSnapshotTrigger = {
        ev,
        captureAtMs: nowMs + Math.min(340, ev.durationMs * 0.25),
      };
      showToast(`🌟 Sticker Unlocked: ${TRIGGERS[ev.id].icon} ${ev.title}!`);
    }
  }

  renderer.renderFrame(dreamCtx, dom.dreamCanvas.width, dom.dreamCanvas.height, {
    nowMs,
    dtSec,
    blendshapes: filtered.blendshapes,
    headPose: filtered.headPose,
    hasTracking: filtered.hasTracking,
    dreamIntensity: appState.dreamIntensity,
    activeEvent: trigState.activeEvent,
    charging: trigState.charging,
  });

  if (
    appState.pendingSnapshotTrigger &&
    nowMs >= appState.pendingSnapshotTrigger.captureAtMs
  ) {
    const { ev } = appState.pendingSnapshotTrigger;
    appState.pendingSnapshotTrigger = null;
    const snap = captureVhsPolaroid(dom.dreamCanvas, {
      triggerId: ev.id,
      caption: ev.caption,
    });
    stickerBook.recordUnlock(ev.id, snap);
  }

  requestAnimationFrame(frameLoop);
}

requestAnimationFrame(frameLoop);

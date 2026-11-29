import {
  blendshapesFromCategories,
  extractHeadPoseFromMatrix,
} from '../state/expressionFilter.js';

const TASKS_VISION_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const WASM_BASE_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export class MediaPipeTracker {
  constructor() {
    this.faceLandmarker = null;
    this.handLandmarker = null;
    this.ready = false;
    this.lastVideoTime = -1;
  }

  async init(onStatus) {
    if (this.ready) return;
    onStatus?.('Loading MediaPipe Tasks Vision bundle...');
    const visionModule = await import(/* @vite-ignore */ TASKS_VISION_CDN);
    const { FilesetResolver, FaceLandmarker, HandLandmarker } = visionModule;

    onStatus?.('Initializing WebAssembly vision runtime...');
    const filesetResolver = await FilesetResolver.forVisionTasks(WASM_BASE_CDN);

    onStatus?.('Loading face_landmarker.task model...');
    this.faceLandmarker = await this.#createWithDelegateFallback(
      (delegate) =>
        FaceLandmarker.createFromOptions(filesetResolver, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          runningMode: 'VIDEO',
          numFaces: 1,
        })
    );

    onStatus?.('Loading hand_landmarker.task model...');
    this.handLandmarker = await this.#createWithDelegateFallback(
      (delegate) =>
        HandLandmarker.createFromOptions(filesetResolver, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
        })
    );

    this.ready = true;
    onStatus?.('Vision models ready!');
  }

  async #createWithDelegateFallback(factory) {
    try {
      return await factory('GPU');
    } catch {
      return await factory('CPU');
    }
  }

  /**
   * Runs FaceLandmarker & HandLandmarker on the current video frame.
   */
  detect(videoEl, timestampMs) {
    if (!this.ready || !videoEl || videoEl.readyState < 2) {
      return null;
    }

    if (videoEl.currentTime === this.lastVideoTime) {
      return null;
    }
    this.lastVideoTime = videoEl.currentTime;

    const faceResult = this.faceLandmarker.detectForVideo(videoEl, timestampMs);
    const handResult = this.handLandmarker.detectForVideo(videoEl, timestampMs);

    const hasFace = (faceResult?.faceLandmarks?.length ?? 0) > 0;
    const blendshapes = hasFace
      ? blendshapesFromCategories(faceResult.faceBlendshapes?.[0]?.categories)
      : null;
    const headPose = hasFace
      ? extractHeadPoseFromMatrix(faceResult.facialTransformationMatrixes?.[0]?.data)
      : { pitch: 0, yaw: 0, roll: 0 };

    return {
      hasFace,
      blendshapes,
      headPose,
      faceLandmarks: faceResult?.faceLandmarks?.[0] || null,
      handLandmarks: handResult?.landmarks || [],
    };
  }
}

/**
 * Draws optional MediaPipe face contour & hand skeleton onto the mirrored PiP canvas.
 */
export function drawPipWireframe(ctx, width, height, detection) {
  ctx.clearRect(0, 0, width, height);
  if (!detection) return;

  ctx.save();
  // Mirror horizontally to match webcam mirror transform
  ctx.translate(width, 0);
  ctx.scale(-1, 1);

  if (detection.faceLandmarks) {
    ctx.fillStyle = '#00FF9C';
    const lm = detection.faceLandmarks;
    for (let i = 0; i < lm.length; i += 4) {
      const pt = lm[i];
      ctx.fillRect(pt.x * width - 1, pt.y * height - 1, 2.2, 2.2);
    }
  }

  if (detection.handLandmarks?.length) {
    for (const hand of detection.handLandmarks) {
      ctx.strokeStyle = '#FFD700';
      ctx.lineWidth = 2;
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = hand[a];
        const pb = hand[b];
        if (!pa || !pb) continue;
        ctx.beginPath();
        ctx.moveTo(pa.x * width, pa.y * height);
        ctx.lineTo(pb.x * width, pb.y * height);
        ctx.stroke();
      }
      ctx.fillStyle = '#FF5D8F';
      for (const pt of hand) {
        ctx.beginPath();
        ctx.arc(pt.x * width, pt.y * height, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}

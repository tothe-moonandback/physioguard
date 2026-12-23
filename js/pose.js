// MediaPipe Tasks Vision PoseLandmarker loader (VIDEO mode) + webcam lifecycle.
import { MEDIAPIPE_BUNDLE, MEDIAPIPE_WASM, POSE_MODEL_URL, POSE_MODEL_FULL_URL } from './config.js';
import { store } from './store.js';

let visionModule = null;
let landmarker = null;
let loadingPromise = null;
let loadedModel = null;

export function poseStatus() {
  return { loaded: !!landmarker, loading: !!loadingPromise && !landmarker, model: loadedModel };
}

/** Loads the WASM runtime + pose model once; onProgress(stage, detail) feeds the UI. */
export async function loadPoseLandmarker(onProgress = () => {}) {
  const wanted = store.settings.poseModel === 'full' ? 'full' : 'lite';
  if (landmarker && loadedModel === wanted) return landmarker;
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    try {
      onProgress('runtime', 'Downloading MediaPipe vision runtime…');
      if (!visionModule) visionModule = await import(/* webpackIgnore: true */ MEDIAPIPE_BUNDLE);
      const { FilesetResolver, PoseLandmarker } = visionModule;
      onProgress('wasm', 'Initialising WebAssembly engine…');
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
      const modelAssetPath = wanted === 'full' ? POSE_MODEL_FULL_URL : POSE_MODEL_URL;
      const opts = (delegate) => ({
        baseOptions: { modelAssetPath, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputSegmentationMasks: false,
      });
      if (landmarker) { try { landmarker.close(); } catch { /* noop */ } landmarker = null; }
      onProgress('model', `Loading 33-landmark pose model (${wanted}, GPU)…`);
      try {
        landmarker = await PoseLandmarker.createFromOptions(fileset, opts('GPU'));
      } catch (gpuErr) {
        console.warn('GPU delegate failed, falling back to CPU', gpuErr);
        onProgress('model', 'GPU unavailable, loading CPU model…');
        landmarker = await PoseLandmarker.createFromOptions(fileset, opts('CPU'));
      }
      loadedModel = wanted;
      onProgress('ready', 'Pose model ready');
      return landmarker;
    } catch (err) {
      landmarker = null;
      throw new Error(`Could not load the MediaPipe pose model. Check your internet connection (CDN + Google storage). Details: ${err.message || err}`);
    } finally {
      loadingPromise = null;
    }
  })();
  return loadingPromise;
}

export function detect(video, ts) {
  if (!landmarker) return null;
  return landmarker.detectForVideo(video, ts);
}

export async function startCamera(video) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('This browser does not support camera access. Use Chrome, Edge or Safari on localhost or HTTPS.');
  }
  if (!window.isSecureContext) {
    throw new Error('Camera needs a secure origin. Open the app via http://localhost (not a file:// path or LAN IP).');
  }
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user', frameRate: { ideal: 30 } },
      audio: false,
    });
  } catch (err) {
    const name = err && err.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') throw new Error('Camera permission was denied. Allow camera access in the address bar, or use Simulation Mode below.');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new Error('No webcam was found on this computer. Use Simulation Mode below for the demo.');
    if (name === 'NotReadableError') throw new Error('The webcam is busy in another app (Zoom/Teams?). Close it and try again.');
    throw new Error(`Camera error: ${err.message || name}`);
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  await new Promise((resolve) => {
    if (video.readyState >= 2) resolve();
    else video.onloadeddata = () => resolve();
  });
  await video.play();
  return stream;
}

export function stopCamera(video) {
  const stream = video && video.srcObject;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  if (video) video.srcObject = null;
}

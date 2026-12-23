// MediaPipe Tasks Vision PoseLandmarker loader (VIDEO mode) + webcam lifecycle.
import { MEDIAPIPE_BUNDLE, MEDIAPIPE_WASM, MEDIAPIPE_WASM_PACKED, POSE_MODEL_URL, POSE_MODEL_FULL_URL } from './config.js';
import { store } from './store.js';

let visionModule = null;
let landmarker = null;
let loadingPromise = null;
let loadedModel = null;

export function poseStatus() {
  return { loaded: !!landmarker, loading: !!loadingPromise && !landmarker, model: loadedModel };
}

// ---------- Downloads ----------
// The engine and the model are about 10 MB. They are fetched once with visible progress, kept in the browser's
// cache for the next visits, and started early when someone opens a camera section.
const FILE_CACHE = 'pg-camera-1';
const SIZES = { engine: 4174199, model: 5777746 };
const got = { engine: 0, model: 0 };
const files = {};
let report = () => {};

function percent() {
  return Math.min(99, Math.round((100 * (got.engine + got.model)) / (SIZES.engine + SIZES.model)));
}

async function download(url, part) {
  const cache = await (window.caches ? caches.open(FILE_CACHE).catch(() => null) : null);
  const saved = cache && (await cache.match(url).catch(() => null));
  if (saved) { got[part] = SIZES[part]; return new Uint8Array(await saved.arrayBuffer()); }
  const stop = new AbortController();
  let timer;
  const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), 25000); }; // no data for 25 s: give up
  try {
    alive();
    const res = await fetch(url, { signal: stop.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const chunks = [];
    got[part] = 0;
    if (res.body?.getReader) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        alive();
        chunks.push(value);
        got[part] += value.length;
        report('model', `Getting the camera coach ready, ${percent()}%`);
      }
    } else chunks.push(new Uint8Array(await res.arrayBuffer()));
    const blob = new Blob(chunks);
    if (cache) cache.put(url, new Response(blob)).catch(() => { /* storage full: it downloads again next time */ });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

/** One download per file, shared by everyone who asks; a failed one can be tried again. */
function file(part, url) {
  if (!files[part]) files[part] = download(url, part).catch((err) => { delete files[part]; got[part] = 0; throw err; });
  return files[part];
}

async function unpack(bytes) {
  // Some servers unpack .gz themselves: only unpack what is still packed.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

const packedOk = () => !!MEDIAPIPE_WASM_PACKED && typeof DecompressionStream === 'function';

/** Starts the downloads in the background, so the camera is ready by the time it is needed. */
export function preloadPose() {
  if (landmarker || loadingPromise || !packedOk() || navigator.connection?.saveData) return;
  file('engine', MEDIAPIPE_WASM_PACKED).catch(() => {});
  if (store.settings.poseModel !== 'full') file('model', POSE_MODEL_URL).catch(() => {});
}

/** Loads the WASM runtime + pose model once; onProgress(stage, detail) feeds the UI. */
export async function loadPoseLandmarker(onProgress = () => {}) {
  const wanted = store.settings.poseModel === 'full' ? 'full' : 'lite';
  if (landmarker && loadedModel === wanted) return landmarker;
  report = onProgress;
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    let engineUrl = null;
    try {
      report('runtime', 'Getting the camera coach ready');
      const base = { modelAssetPath: wanted === 'full' ? POSE_MODEL_FULL_URL : POSE_MODEL_URL };
      const packed = packedOk();
      const [mod, engine, model] = await Promise.all([
        visionModule || import(/* webpackIgnore: true */ MEDIAPIPE_BUNDLE),
        packed ? file('engine', MEDIAPIPE_WASM_PACKED).then(unpack) : null,
        packed && wanted === 'lite' ? file('model', POSE_MODEL_URL) : null,
      ]);
      visionModule = mod;
      const { FilesetResolver, PoseLandmarker } = visionModule;
      const fileset = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
      if (engine) { engineUrl = URL.createObjectURL(new Blob([engine], { type: 'application/wasm' })); fileset.wasmBinaryPath = engineUrl; }
      const opts = (delegate) => ({
        // the buffer is copied because the engine may take it over, and a retry needs it again
        baseOptions: { ...(model ? { modelAssetBuffer: model.slice() } : base), delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
        outputSegmentationMasks: false,
      });
      if (landmarker) { try { landmarker.close(); } catch { /* noop */ } landmarker = null; }
      report('start', 'Starting the camera coach');
      try {
        landmarker = await PoseLandmarker.createFromOptions(fileset, opts('GPU'));
      } catch (gpuErr) {
        console.warn('GPU delegate failed, falling back to CPU', gpuErr);
        landmarker = await PoseLandmarker.createFromOptions(fileset, opts('CPU'));
      }
      loadedModel = wanted;
      files.engine = null; files.model = null; // free the memory, the browser cache keeps the files
      report('ready', 'Ready');
      return landmarker;
    } catch (err) {
      landmarker = null;
      const slow = err?.name === 'AbortError' || /fetch|network|HTTP/i.test(err?.message || '');
      throw new Error(slow ? 'The camera coach did not finish downloading. Check your internet and press the button again.' : `The camera coach could not start on this browser. Details: ${err.message || err}`);
    } finally {
      if (engineUrl) URL.revokeObjectURL(engineUrl);
      loadingPromise = null;
    }
  })();
  return loadingPromise;
}

/**
 * Opens the camera first, so the person sees themselves at once, then waits for the pose model.
 * onStatus(text) says what is happening. Resolves false if the person left the section meanwhile.
 */
export async function openCamera(video, onStatus = () => {}) {
  const here = () => video.isConnected;
  preloadPose();
  onStatus('Opening the camera. Allow it if your browser asks.');
  await startCamera(video);
  if (!here()) { stopCamera(video); return false; }
  const stage = video.closest('.stage');
  stage?.classList.add('cam-loading');
  try {
    if (!landmarker) onStatus('Getting the camera coach ready');
    await loadPoseLandmarker((_, text) => { if (here()) onStatus(text); });
    if (!here() || !video.srcObject) { stopCamera(video); return false; }
    return true;
  } catch (err) {
    stopCamera(video);
    throw err;
  } finally {
    stage?.classList.remove('cam-loading');
  }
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
  // Set before the stream: iPhone does not load the picture until an inline, muted video is told to play.
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.srcObject = stream;
  video.play().catch(() => { /* autoplay starts it, the wait below reports a real failure */ });
  try {
    await new Promise((resolve, reject) => {
      const t0 = Date.now();
      const look = () => {
        if (video.srcObject !== stream) resolve(); // closed meanwhile
        else if (video.readyState >= 2 && video.videoWidth) resolve();
        else if (Date.now() - t0 > 12000) reject(new Error('The camera opened but sent no picture. Close other apps that use it, then try again.'));
        else setTimeout(look, 60);
      };
      look();
    });
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    throw err;
  }
  return stream;
}

export function stopCamera(video) {
  const stream = video && video.srcObject;
  if (stream) stream.getTracks().forEach((t) => t.stop());
  if (video) video.srcObject = null;
}

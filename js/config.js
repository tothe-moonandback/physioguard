// PhysioGuard - central configuration (CDN versions, model paths, storage keys)
export const APP_VERSION = '3.1.5';

export const MEDIAPIPE_VERSION = '1.4.0';
const CDN_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const CDN_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const CDN_MODEL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
// Served from our own vendor/ folder, so the camera works on networks that block the CDNs.
// A page opened by double-click (file://) can't import local modules, so only that case uses the CDN.
const LOCAL = /^https?:$/.test(location.protocol);
const own = (path) => new URL(path, document.baseURI).href;
export const MEDIAPIPE_BUNDLE = LOCAL ? own('vendor/vision_bundle.mjs') : CDN_BUNDLE;
export const MEDIAPIPE_WASM = LOCAL ? own('vendor/wasm') : CDN_WASM;
// The same engine file, gzipped: 4 MB instead of 15.
export const MEDIAPIPE_WASM_PACKED = LOCAL ? own('vendor/wasm/vision_wasm.gz.bin') : null;
export const POSE_MODEL_URL = LOCAL ? own('vendor/pose_landmarker_lite.bin') : CDN_MODEL;
export const POSE_MODEL_FULL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const STORAGE_KEY = 'physioguard.state.v1';
export const SETTINGS_KEY = 'physioguard.settings.v1';
export const SUPABASE_TABLE = 'physioguard_state';

// Public Supabase project for accounts (Google sign-in). The anon key is designed to be public:
// row-level security in the database is what protects each user's data. Fill these in once after
// creating the project (README section 2) so nobody has to paste keys into Settings.
export const PUBLIC_SUPABASE_URL = 'https://wvishgzapeplhrxvazwm.supabase.co';
export const PUBLIC_SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind2aXNoZ3phcGVwbGhyeHZhendtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc4Mzc2NDAsImV4cCI6MjExMzQxMzY0MH0.cBuGHTqlcfNhsods0Wr4tAuVA5c6So0D9wM3WpFUXR0';

export const DEFAULT_SETTINGS = {
  geminiKey: '',
  geminiModel: DEFAULT_GEMINI_MODEL,
  supabaseUrl: '',
  supabaseKey: '',
  supabaseWorkspace: 'msa-pt-clinic',
  supabaseAutoSync: false,
  voiceEnabled: true,
  voiceLang: 'en',
  poseModel: 'lite',
  geminiProxy: '/api/gemini',
  reminderTime: '',
  reminderOn: false,
  keepPhotos: false,
};

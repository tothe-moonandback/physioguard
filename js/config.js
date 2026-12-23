// PhysioGuard - central configuration (CDN versions, model paths, storage keys)
export const APP_VERSION = '3.0.0';

export const MEDIAPIPE_VERSION = '1.4.0';
export const MEDIAPIPE_BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
export const MEDIAPIPE_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
export const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
export const POSE_MODEL_FULL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task';

export const GEMINI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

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

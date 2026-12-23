// Snapshots for before/after. The pose (33 points) is saved with the patient record so the PT can see it too.
// The photo is optional, off by default, has the face blurred, and stays in this browser (IndexedDB): it is
// never part of the synced data.
const DB = 'physioguard-photos';
const STORE = 'photos';
let dbp = null;

function open() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('No photo storage in this browser'));
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => { dbp = null; reject(r.error); };
    });
  }
  return dbp;
}

async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/** Photos are stored as data URLs so they can go straight into an SVG or a canvas export. */
export const savePhoto = (id, dataUrl) => run('readwrite', (s) => s.put(dataUrl, id));
export const loadPhoto = (id) => run('readonly', (s) => s.get(id)).catch(() => null);
export const deletePhoto = (id) => run('readwrite', (s) => s.delete(id)).catch(() => {});

/** Compact pose: aspect ratio plus x, y, z, visibility for each landmark. */
export function packPose(img, aspect) {
  const r = (v) => Math.round((v || 0) * 1000) / 1000;
  return { a: r(aspect), p: img.map((q) => [r(q.x), r(q.y), r(q.z), Math.round((q.visibility ?? 1) * 100) / 100]) };
}

/** Back to landmarks in square units (x scaled by the aspect ratio, so angles are true). */
export function unpackPose(pose) {
  return pose.p.map(([x, y, z, v]) => ({ x: x * pose.a, y, z, visibility: v }));
}

/** One frame from the camera, max 720 px wide, face pixelated before it is ever stored. */
export function grabPhoto(video, img) {
  const vw = video.videoWidth; const vh = video.videoHeight;
  if (!vw || !vh) return null;
  const W = Math.min(720, vw); const H = Math.round((W * vh) / vw);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.drawImage(video, 0, 0, W, H);
  const face = img.slice(0, 11).map((p) => ({ x: p.x * W, y: p.y * H }));
  const cx = face.reduce((a, p) => a + p.x, 0) / face.length;
  const cy = face.reduce((a, p) => a + p.y, 0) / face.length;
  const torso = Math.hypot(((img[11].x + img[12].x) / 2 - (img[23].x + img[24].x) / 2) * W, ((img[11].y + img[12].y) / 2 - (img[23].y + img[24].y) / 2) * H);
  const spread = Math.max(...face.map((p) => Math.hypot(p.x - cx, p.y - cy)));
  const rad = Math.max(spread * 1.7, torso * 0.24, 14);
  const x0 = Math.max(0, Math.floor(cx - rad)); const y0 = Math.max(0, Math.floor(cy - rad * 1.15));
  const w = Math.min(W, Math.ceil(cx + rad)) - x0; const h = Math.min(H, Math.ceil(cy + rad * 1.15)) - y0;
  if (w > 2 && h > 2) {
    const tiny = document.createElement('canvas');
    tiny.width = 7; tiny.height = 8;
    tiny.getContext('2d').drawImage(c, x0, y0, w, h, 0, 0, 7, 8);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tiny, 0, 0, 7, 8, x0, y0, w, h);
    ctx.imageSmoothingEnabled = true;
  }
  return c.toDataURL('image/jpeg', 0.82);
}

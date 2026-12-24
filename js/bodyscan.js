// Full body scan: 10 seconds facing the camera (head, shoulders, pelvis, trunk, knees), then an optional
// 6-second side view (neck and trunk). Only steady frames with the whole body in view count toward the time.
import { store } from './store.js';
import { SKELETON } from './biomech.js';
import { buildBody, projectToImage } from './figure.js';
import { openCamera, preloadPose, detect, stopCamera } from './pose.js';
import { personSvg, paintPerson, fitPoses } from './person.js';
import { packPose, unpackPose, grabPhoto, savePhoto, loadPhoto } from './capture.js';
import { voice } from './voice.js';
import { escapeHtml, icon, refreshIcons, fmtDateTime, fmtDate, toast } from './utils.js';

const FRONT_SEC = 10;
const SIDE_SEC = 6;
const GIVE_UP_SEC = 75;
const deg = (r) => (r * 180) / Math.PI;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const vis = (p) => p.visibility ?? 1;

/**
 * What each view measures. ok / watch are screening bands chosen for this app (a webcam reads small tilts
 * with about 1 to 2 degrees of noise), not diagnostic cut-offs.
 */
export const SCAN_CHECKS = {
  head: { view: 'front', name: 'Head', ok: 3, watch: 6 },
  shoulders: { view: 'front', name: 'Shoulders', ok: 2, watch: 4 },
  pelvis: { view: 'front', name: 'Pelvis', ok: 2, watch: 4 },
  trunk: { view: 'front', name: 'Trunk', ok: 2, watch: 4 },
  kneeL: { view: 'front', name: 'Left knee', ok: 6, watch: 10 },
  kneeR: { view: 'front', name: 'Right knee', ok: 6, watch: 10 },
  neck: { view: 'side', name: 'Neck', ok: 15, watch: 25 },
  trunkSide: { view: 'side', name: 'Trunk from the side', ok: 5, watch: 10 },
};

export function gradeOf(key, value) {
  const c = SCAN_CHECKS[key];
  const v = Math.abs(value);
  return v <= c.ok ? 'ok' : v <= c.watch ? 'watch' : 'show';
}

/** pts in square units, camera image not mirrored (the person's left is on the right of the picture). */
export function measureFrontView(p) {
  const need = [7, 8, 11, 12, 23, 24, 25, 26, 27, 28];
  if (need.some((i) => vis(p[i]) < 0.5)) return { ok: false, why: vis(p[27]) < 0.5 || vis(p[28]) < 0.5 ? 'Step back until your feet are in the picture' : 'I need to see you from head to feet' };
  if (p.some((q, i) => need.includes(i) && (q.y < 0.005 || q.y > 0.995))) return { ok: false, why: 'Step back a little, you are cut off' };
  const sh = mid(p[11], p[12]); const hip = mid(p[23], p[24]);
  const torso = Math.hypot(sh.x - hip.x, sh.y - hip.y);
  const wide = p[11].x - p[12].x;
  if (wide < torso * 0.42) return { ok: false, why: 'Turn to face the camera' };
  // positive = the person's right side is higher
  const level = (l, r) => deg(Math.atan2(l.y - r.y, l.x - r.x));
  const knee = (h, k, a, sg) => {
    const t = (k.y - h.y) / ((a.y - h.y) || 1);
    const off = (h.x + (a.x - h.x) * t - k.x) * sg; // positive = knee inside the hip-ankle line
    return deg(Math.atan2(off, k.y - h.y)) + deg(Math.atan2(off, a.y - k.y));
  };
  const kneeL = knee(p[23], p[25], p[27], 1); const kneeR = knee(p[24], p[26], p[28], -1);
  // A lunge, a squat or a wide stance is not a standing posture, so its angles would mean nothing.
  if (Math.max(Math.abs(kneeL), Math.abs(kneeR)) > 30 || Math.abs(p[27].x - p[28].x) > wide * 1.8) return { ok: false, why: 'Stand up straight with your feet under your hips' };
  return {
    ok: true,
    values: {
      head: level(p[7], p[8]), shoulders: level(p[11], p[12]), pelvis: level(p[23], p[24]),
      trunk: deg(Math.atan2(sh.x - hip.x, hip.y - sh.y)), // positive = leaning to their left
      kneeL, kneeR,
    },
  };
}

export function measureSideView(p) {
  const e = vis(p[7]) >= vis(p[8]) ? 7 : 8;
  const L = e === 7;
  const ear = p[e]; const s = p[L ? 11 : 12]; const h = p[L ? 23 : 24];
  if ([ear, s, h].some((q) => vis(q) < 0.45)) return { ok: false, why: 'Turn side-on, with your ear, shoulder and hip in view' };
  const torso = Math.hypot(s.x - h.x, s.y - h.y);
  if (Math.abs(p[11].x - p[12].x) > torso * 0.45) return { ok: false, why: 'Turn a bit more, fully side-on' };
  const dir = Math.sign(p[0].x - ear.x) || 1; // which way they look
  if (s.y <= ear.y || h.y <= s.y) return { ok: false, why: 'Stand up straight in front of the camera' };
  return { ok: true, values: { neck: deg(Math.atan2((ear.x - s.x) * dir, s.y - ear.y)), trunkSide: deg(Math.atan2((s.x - h.x) * dir, h.y - s.y)) } };
}

const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const spread = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length * 0.75)] - s[Math.floor(s.length * 0.25)]; };

export function summarise(samples) {
  const keys = Object.keys(samples[0]);
  const values = {}; let wobble = 0;
  keys.forEach((k) => { const a = samples.map((s) => s[k]); values[k] = Math.round(median(a) * 10) / 10; wobble = Math.max(wobble, k.startsWith('knee') ? 0 : spread(a)); });
  const lines = [values.head, values.shoulders, values.pelvis];
  // head, shoulders and pelvis all tilting the same way by a similar amount is usually a tilted laptop
  const tilted = lines.every((v) => v !== undefined) && Math.min(...lines.map(Math.abs)) >= 2 && new Set(lines.map(Math.sign)).size === 1 && Math.max(...lines) - Math.min(...lines) < 2;
  return { values, moved: wobble > 3, tilted };
}

const r0 = (v) => Math.round(Math.abs(v));
/** One plain sentence per finding. */
export function sentence(key, v) {
  const g = gradeOf(key, v);
  const higher = v > 0 ? 'right' : 'left';
  switch (key) {
    case 'head': return g === 'ok' ? 'Your head sits level.' : `Your head tilts to the ${v > 0 ? 'left' : 'right'} by ${r0(v)}°.`;
    case 'shoulders': return g === 'ok' ? 'Your shoulders are level.' : `Your ${higher} shoulder sits higher, by ${r0(v)}°.`;
    case 'pelvis': return g === 'ok' ? 'Your pelvis is level.' : `Your pelvis is higher on the ${higher}, by ${r0(v)}°.`;
    case 'trunk': return g === 'ok' ? 'Your trunk stacks straight over your pelvis.' : `Your trunk leans to the ${v > 0 ? 'left' : 'right'} by ${r0(v)}°.`;
    case 'kneeL': case 'kneeR': return g === 'ok' ? 'In line with your hip and ankle.' : `Sits ${v > 0 ? 'inside' : 'outside'} the hip to ankle line, by ${r0(v)}°.`;
    case 'neck': return g === 'ok' ? 'Your ear sits close to over your shoulder.' : `Your head sits forward of your shoulder, ${r0(v)}° from vertical.`;
    default: return g === 'ok' ? 'Your shoulders stack over your hips.' : `You lean ${v > 0 ? 'forward' : 'back'} by ${r0(v)}°.`;
  }
}

const TRY = {
  head: ['Side neck stretch', 'Ear toward shoulder on each side, hold 20 seconds, 3 times. Check that your screen is straight in front of you.'],
  shoulders: ['Shrug and drop', 'Lift both shoulders, then let them fall slowly, 10 times. Swap the shoulder that carries your bag.'],
  pelvis: ['Stand on both legs', 'Notice if you always rest on one leg. A level difference that stays can have many causes, so ask your PT to check it by hand.'],
  trunk: ['Wall stand', 'Back against a wall, feet a hand-width away, breathe slowly for 1 minute, twice a day.'],
  knee: ['Slow mini-squat at a mirror', 'Keep each kneecap over the second toe, 2 sets of 8. Stop if it hurts.'],
  neck: ['Chin tuck', 'Slide your chin straight back, hold 5 seconds, 10 times. Raise your screen so the top is at eye level.'],
  trunkSide: ['Tall standing breaks', 'Every 30 to 45 minutes stand up, weight in mid-foot, and roll your shoulders back 10 times.'],
};
function drillsFor(values) {
  const list = Object.entries(values).filter(([k, v]) => gradeOf(k, v) !== 'ok')
    .sort((a, b) => Math.abs(b[1]) / SCAN_CHECKS[b[0]].watch - Math.abs(a[1]) / SCAN_CHECKS[a[0]].watch).map(([k]) => (k.startsWith('knee') ? 'knee' : k));
  return [...new Set(list)].slice(0, 2).map((k) => TRY[k]);
}

let rig = null;
let selected = null;

export function destroyBodyScan() {
  if (rig) { rig.stop(); rig = null; }
}

/** Simulated person for the demo: a raised right shoulder, dropped left pelvis and a forward head. */
export function demoPose(view, t = 0, aspect = 16 / 9, size = 1) {
  const sway = Math.sin(t * 1.7) * 0.25;
  const w = buildBody({ trunkLateral: view === 'front' ? 1.6 * size + sway : 0, trunkForward: view === 'side' ? 3 * size + sway : 0, armL: { abd: 9, flex: 0, elbow: 170 }, armR: { abd: 9, flex: 0, elbow: 170 } });
  if (view === 'front') {
    [12, 14, 16, 18, 20, 22].forEach((i) => { w[i].y -= 0.024 * size; });
    w[24].y -= 0.007 * size; w[23].y += 0.003 * size; w[26].x += 0.012;
    w[7].y += 0.004 * size; w[8].y -= 0.003 * size;
  } else {
    for (let i = 0; i <= 10; i += 1) { w[i].z -= 0.075 * size; w[i].y += 0.012 * size; }
  }
  return projectToImage(w, { yawDeg: view === 'side' ? -88 : 0, aspect, zoom: 0.46, offsetY: 0.03 });
}

/** The picture: photo or drawn person in front of a posture grid, with the measured lines on top. */
export function scanPicture(view, side, { photo = null, w = 460, h = 600 } = {}) {
  const pts = unpackPose(side.pose);
  const tf = fitPoses([pts], w, h, 46);
  const p = tf.sets[0];
  let grid = '';
  for (let x = w / 2 % 32; x < w; x += 32) grid += `<path d="M${x} 0V${h}"/>`;
  for (let y = (h - 46) % 32; y < h; y += 32) grid += `<path d="M0 ${y}H${w}"/>`;
  const tone = { ok: '#1C8F5A', watch: '#C77F0A', show: '#D93B30' };
  const label = (x, y, text, c, anchor = 'start') => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-family="Alexandria, Arial, sans-serif" font-weight="700" font-size="17" fill="${c}" stroke="#fff" stroke-width="5" paint-order="stroke">${text}</text>`;
  const v = side.values;
  let marks = '';
  if (view === 'front') {
    const bar = (a, b, key, ext) => {
      const c = tone[gradeOf(key, v[key])];
      const dx = b.x - a.x; const dy = b.y - a.y; const l = Math.hypot(dx, dy) || 1; const ux = dx / l; const uy = dy / l;
      const m = mid(a, b);
      marks += `<path d="M${m.x - 95 - ext} ${m.y}H${m.x + 95 + ext}" stroke="#12261F" stroke-opacity=".35" stroke-width="1.5" stroke-dasharray="3 5"/><path d="M${(a.x - ux * ext).toFixed(1)} ${(a.y - uy * ext).toFixed(1)}L${(b.x + ux * ext).toFixed(1)} ${(b.y + uy * ext).toFixed(1)}" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M${(a.x - ux * ext).toFixed(1)} ${(a.y - uy * ext).toFixed(1)}L${(b.x + ux * ext).toFixed(1)} ${(b.y + uy * ext).toFixed(1)}" stroke="${c}" stroke-width="4" stroke-linecap="round"/>${label(m.x + 104 + ext, m.y + 6, `${r0(v[key])}°`, c)}`;
    };
    bar(p[8], p[7], 'head', 30); bar(p[12], p[11], 'shoulders', 34); bar(p[24], p[23], 'pelvis', 44);
    [['kneeR', 24, 26, 28], ['kneeL', 23, 25, 27]].forEach(([k, a, b, c]) => {
      if (gradeOf(k, v[k]) === 'ok') return;
      marks += `<path d="M${p[a].x} ${p[a].y}L${p[b].x} ${p[b].y}L${p[c].x} ${p[c].y}" fill="none" stroke="${tone[gradeOf(k, v[k])]}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`;
    });
    const a = mid(p[27], p[28]);
    marks = `<path d="M${a.x} 14V${h - 40}" stroke="#2760D1" stroke-width="2" stroke-dasharray="9 5"/><circle cx="${a.x}" cy="${h - 36}" r="5" fill="#2760D1"/>${marks}`;
  } else {
    const L = vis(p[7]) >= vis(p[8]);
    const ear = p[L ? 7 : 8]; const s = p[L ? 11 : 12]; const hp = p[L ? 23 : 24]; const an = p[L ? 27 : 28];
    const cn = tone[gradeOf('neck', v.neck)]; const ct = tone[gradeOf('trunkSide', v.trunkSide)];
    const dir = Math.sign(p[0].x - ear.x) || 1;
    marks = `<path d="M${an.x} 14V${h - 40}" stroke="#2760D1" stroke-width="2" stroke-dasharray="9 5"/>
      <path d="M${s.x} ${s.y}V${ear.y - 34}" stroke="#12261F" stroke-opacity=".5" stroke-width="1.5" stroke-dasharray="3 5"/>
      <path d="M${hp.x} ${hp.y}L${s.x} ${s.y}" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M${hp.x} ${hp.y}L${s.x} ${s.y}" stroke="${ct}" stroke-width="4" stroke-linecap="round"/>
      <path d="M${s.x} ${s.y}L${ear.x} ${ear.y}" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M${s.x} ${s.y}L${ear.x} ${ear.y}" stroke="${cn}" stroke-width="4" stroke-linecap="round"/>
      ${[ear, s, hp].map((q) => `<circle cx="${q.x}" cy="${q.y}" r="6" fill="#fff" stroke="#12261F" stroke-width="2"/>`).join('')}
      ${label(ear.x + dir * 66, ear.y - 20, `${r0(v.neck)}°`, cn, dir > 0 ? 'start' : 'end')}${label(hp.x + dir * 60, (hp.y + s.y) / 2, `${r0(v.trunkSide)}°`, ct, dir > 0 ? 'start' : 'end')}`;
  }
  const a = side.pose.a;
  const pic = photo
    ? `<image href="${photo}" x="${tf.ox}" y="${tf.oy}" width="${(a * tf.k).toFixed(1)}" height="${tf.k.toFixed(1)}" preserveAspectRatio="none"/>`
    : personSvg(p);
  const cap = view === 'front' ? `<text x="14" y="${h - 14}" font-family="IBM Plex Sans Arabic, Arial, sans-serif" font-size="14" fill="#33473F">Your right</text><text x="${w - 14}" y="${h - 14}" text-anchor="end" font-family="IBM Plex Sans Arabic, Arial, sans-serif" font-size="14" fill="#33473F">Your left</text>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="scan-pic" role="img" aria-label="Posture picture, ${view} view"><rect width="${w}" height="${h}" fill="#EEF4EC"/><g stroke="#C5D6CB" stroke-width="1">${grid}</g><path d="M0 ${h - 40}H${w}" stroke="#8FA99C" stroke-width="2"/>${pic}${marks}<rect y="${h - 34}" width="${w}" height="34" fill="#EEF4EC" fill-opacity=".9"/>${cap}</svg>`;
}

export function allValues(rec) {
  return { ...rec.front.values, ...(rec.side ? rec.side.values : {}) };
}

function headline(values) {
  const worst = Object.entries(values).filter(([k, v]) => gradeOf(k, v) === 'show').map(([k]) => SCAN_CHECKS[k].name.toLowerCase());
  const some = Object.entries(values).filter(([k, v]) => gradeOf(k, v) === 'watch').map(([k]) => SCAN_CHECKS[k].name.toLowerCase());
  const join = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0]);
  if (worst.length) return `Show your PT: ${join(worst)}.`;
  if (some.length) return `Mostly even. Keep an eye on: ${join(some)}.`;
  return 'You stand evenly. Nothing stands out.';
}

function report(rec, prev) {
  const values = allValues(rec);
  const before = prev ? allValues(prev) : {};
  const word = { ok: 'Even', watch: 'Slight', show: 'Show your PT' };
  const drills = drillsFor(values);
  return `
    <article class="sheet scan-sheet">
      <div class="scan-pics ${rec.side ? 'two' : ''}" data-pics>
        <figure data-pic="front">${scanPicture('front', rec.front)}</figure>
        ${rec.side ? `<figure data-pic="side">${scanPicture('side', rec.side)}</figure>` : ''}
      </div>
      <div class="scan-notes">
        <div class="sheet-small">Body scan, ${fmtDateTime(rec.date)}${rec.mode === 'demo' ? ' (demo person)' : ''}</div>
        <h2 class="scan-head">${escapeHtml(headline(values))}</h2>
        ${rec.front.tilted ? `<p class="scan-warn">${icon('laptop')} <span>Your head, shoulders and pelvis all tilt the same way. That is usually a tilted laptop, so level it and scan again before reading these numbers.</span></p>` : ''}
        ${rec.front.moved || rec.side?.moved ? `<p class="scan-warn">${icon('move')} <span>You moved a lot during the scan, so read this one loosely.</span></p>` : ''}
        <dl class="scan-list">
          ${Object.keys(SCAN_CHECKS).filter((k) => values[k] !== undefined).map((k) => {
            const g = gradeOf(k, values[k]);
            return `<div class="${g}"><dt>${SCAN_CHECKS[k].name}</dt><dd>${escapeHtml(sentence(k, values[k]))}${before[k] !== undefined && r0(before[k]) !== r0(values[k]) ? ` <span class="was">Was ${r0(before[k])}° on ${fmtDate(prev.date)}.</span>` : ''}</dd><dd class="g">${word[g]}</dd></div>`;
          }).join('')}
        </dl>
        <p class="sheet-small">No one is perfectly even, and small differences are normal. A webcam reads a tilt to within about 2°. This is a screening picture for you and your PT, not a diagnosis.</p>
      </div>
      ${drills.length ? `<div class="scan-todo"><h3 class="sheet-h3">Try this week</h3><ul class="scan-try">${drills.map(([t, d]) => `<li><b>${t}.</b> ${d}</li>`).join('')}</ul></div>` : ''}
    </article>`;
}

export function renderBodyScan(host, patient) {
  destroyBodyScan();
  const hist = store.getRecords('bodyScans', patient.id);
  const rec = hist.find((h) => h.id === selected) || hist[hist.length - 1] || null;
  const prev = rec ? hist[hist.indexOf(rec) - 1] : null;
  host.innerHTML = `
    <div data-live-area ${rec ? 'hidden' : ''}></div>
    <div data-report>${rec ? `
      <div class="scan-bar">
        <button class="btn btn-primary" data-new>${icon('scan-line')} New scan</button>
        ${!rec.side ? `<button class="btn btn-ghost" data-side>${icon('user-round')} Add the side view</button>` : ''}
        ${hist.length > 1 ? `<label class="scan-pick">Show <select class="select" data-pick>${hist.slice().reverse().map((h) => `<option value="${h.id}" ${h === rec ? 'selected' : ''}>${fmtDateTime(h.date)}</option>`).join('')}</select></label>` : ''}
      </div>${report(rec, prev)}` : ''}</div>`;
  refreshIcons(host);
  const area = host.querySelector('[data-live-area]');
  const start = (view, base = null) => { host.querySelector('[data-report]').hidden = true; area.hidden = false; mountStage(area, host, patient, view, base); };
  if (!rec) mountStage(area, host, patient, 'front', null);
  else {
    if (rec.photo) ['front', 'side'].forEach((v) => rec[v] && loadPhoto(`${rec.id}_${v}`).then((ph) => { const f = host.querySelector(`[data-pic="${v}"]`); if (ph && f) f.innerHTML = scanPicture(v, rec[v], { photo: ph }); }));
    host.querySelector('[data-new]').addEventListener('click', () => start('front'));
    host.querySelector('[data-side]')?.addEventListener('click', () => start('side', rec));
    host.querySelector('[data-pick]')?.addEventListener('change', (e) => { selected = e.target.value; renderBodyScan(host, patient); });
  }
}

function mountStage(area, host, patient, view, base) {
  destroyBodyScan();
  const front = view === 'front';
  const secs = front ? FRONT_SEC : SIDE_SEC;
  area.innerHTML = `
    <div class="stage scan-stage">
      <video playsinline muted></video><canvas class="overlay"></canvas>
      <div class="stage-hud"><span class="hud-chip" data-chip>${front ? 'Front view' : 'Side view'}</span></div>
      <div class="scan-timer" data-timer hidden><span data-left>${secs}</span><i><b data-fill></b></i></div>
      <div class="stage-overlay" data-ov><div class="max-w-md">
        <div class="romcam-ask">${front ? 'Stand facing the camera, arms relaxed, feet hip-width apart' : 'Turn side-on and look straight ahead'}</div>
        <p class="opacity-80 mt-3 mb-5 text-sm">${front ? 'Put the laptop level, about waist height, and step back 2 to 3 metres until your whole body shows. Fitted clothes read better. Then stand the way you normally do for 10 seconds.' : 'Same distance as before. 6 seconds this time.'}</p>
        <label class="check scan-keep"><input type="checkbox" data-keep ${store.settings.keepPhotos ? 'checked' : ''}/> <span>Keep a photo for before and after. Your face is blurred and it stays on this device.</span></label>
        <div class="flex flex-wrap gap-2 justify-center mt-5">
          <button class="btn btn-tape" data-live>${icon('camera')} Start the scan</button>
          <button class="btn btn-ghost" data-demo>Try it with a demo person</button>
          ${base || store.getRecords('bodyScans', patient.id).length ? '<button class="btn btn-ghost" data-cancel>Back to my report</button>' : ''}
        </div>
        <div class="text-sm mt-3" data-err role="alert"></div>
      </div></div>
    </div>`;
  refreshIcons(area);
  preloadPose();
  const video = area.querySelector('video');
  const canvas = area.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const ov = area.querySelector('[data-ov]');
  const chip = area.querySelector('[data-chip]');
  const setChip = (t) => { if (chip.textContent !== t) chip.textContent = t; };
  let raf = 0; let stopped = false;
  rig = { stop: () => { stopped = true; cancelAnimationFrame(raf); stopCamera(video); voice.stop(); } };
  area.querySelector('[data-cancel]')?.addEventListener('click', () => renderBodyScan(host, patient));
  area.querySelector('[data-keep]').addEventListener('change', (e) => store.saveSettings({ keepPhotos: e.target.checked }));

  const run = (mode) => {
    ov.hidden = true;
    area.querySelector('[data-timer]').hidden = false;
    canvas.width = mode === 'live' ? video.videoWidth || 1280 : 1280;
    canvas.height = mode === 'live' ? video.videoHeight || 720 : 720;
    const aspect = canvas.width / canvas.height;
    const samples = []; let good = 0; let last = performance.now(); const t0 = last; let lastVideo = -1; let keepImg = null; let photo = null; let saidHold = false;
    voice.say(front ? 'Step back until I can see your feet, then stand still.' : 'Turn side on and look straight ahead.', { priority: 'high', key: `scan-${view}`, cooldownMs: 0, lang: 'en' });
    const loop = () => {
      if (stopped) return;
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      let img = null;
      if (mode === 'live') {
        if (video.readyState < 2 || video.currentTime === lastVideo) return;
        lastVideo = video.currentTime;
        try { img = detect(video, now)?.landmarks?.[0] || null; } catch (e) { console.error(e); }
      } else img = demoPose(view, now / 1000, aspect);
      const dt = Math.min(0.2, (now - last) / 1000); last = now;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let m = { ok: false, why: 'Step into the picture' };
      if (img) {
        if (mode === 'demo') { ctx.fillStyle = '#0F3D35'; ctx.fillRect(0, 0, canvas.width, canvas.height); paintPerson(ctx, img, canvas.width, canvas.height); }
        const pts = img.map((p) => ({ ...p, x: p.x * aspect }));
        m = front ? measureFrontView(pts) : measureSideView(pts);
        drawLines(ctx, img, canvas.width, canvas.height, view, m.ok);
      }
      if (m.ok) {
        samples.push(m.values); good += dt; keepImg = img;
        if (!saidHold) { saidHold = true; voice.say('Good. Hold still.', { priority: 'high', key: 'scan-hold', cooldownMs: 0, lang: 'en' }); }
        if (mode === 'live' && store.settings.keepPhotos && !photo && good > secs * 0.6) photo = { data: grabPhoto(video, img), pose: packPose(img, aspect) };
        setChip('Hold still');
      } else setChip(m.why);
      const left = Math.max(0, secs - good);
      area.querySelector('[data-left]').textContent = Math.ceil(left);
      area.querySelector('[data-fill]').style.width = `${Math.min(100, (good / secs) * 100)}%`;
      if (left <= 0 && samples.length >= 10) { finish(mode, samples, photo ? photo.pose : packPose(keepImg, aspect), photo?.data); return; }
      if (now - t0 > GIVE_UP_SEC * 1000) {
        stopped = true; cancelAnimationFrame(raf); stopCamera(video);
        mountStage(area, host, patient, view, base);
        area.querySelector('[data-err]').textContent = `I couldn't get a clear ${front ? 'full-body' : 'side'} view. ${front ? 'Stand up straight with your feet under your hips, move' : 'Move'} the laptop further away, turn on a light in front of you, and try again.`;
      }
    };
    loop();
  };

  const finish = async (mode, samples, pose, photo) => {
    stopped = true; cancelAnimationFrame(raf); stopCamera(video);
    const side = { ...summarise(samples), pose };
    let rec;
    if (front) rec = store.addRecord('bodyScans', { patientId: patient.id, front: side, side: null, mode, photo: !!photo });
    else rec = store.updateRecord('bodyScans', base.id, { side, photo: base.photo || !!photo });
    if (!rec) return;
    if (photo) { try { await savePhoto(`${rec.id}_${view}`, photo); } catch { toast('The scan is saved, but this browser could not keep the photo', 'warning'); } }
    if (!front) store.addRecord('postureChecks', { patientId: patient.id, forward: Math.max(0, Math.round(side.values.neck)), shoulderTilt: Math.round(Math.abs(rec.front.values.shoulders)), mode });
    selected = rec.id;
    voice.say(front ? 'Done. Your report is ready.' : 'Done.', { priority: 'high', key: 'scan-done', cooldownMs: 0, lang: 'en' });
    if (host.isConnected) renderBodyScan(host, patient);
  };

  area.querySelector('[data-live]').addEventListener('click', async () => {
    const err = area.querySelector('[data-err]');
    const btn = area.querySelector('[data-live]');
    btn.disabled = true; err.textContent = '';
    try {
      if (!(await openCamera(video, (t) => { err.textContent = t; })) || stopped) return;
      run('live');
    } catch (e) { btn.disabled = false; err.textContent = e.message; }
  });
  area.querySelector('[data-demo]').addEventListener('click', () => run('demo'));
}

function drawLines(ctx, lm, W, H, view, ok) {
  const P = (i) => [lm[i].x * W, lm[i].y * H];
  const line = (a, b, c, w) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); };
  ctx.lineCap = 'round';
  const lw = Math.max(3, W / 260);
  SKELETON.forEach(([a, b]) => { if (vis(lm[a]) > 0.35 && vis(lm[b]) > 0.35) line(P(a), P(b), 'rgba(255,255,255,.55)', lw * 0.7); });
  const c = ok ? '#F5C518' : 'rgba(245,197,24,.4)';
  if (view === 'front') [[7, 8], [11, 12], [23, 24]].forEach(([a, b]) => line(P(a), P(b), c, lw * 1.8));
  else { const L = vis(lm[7]) >= vis(lm[8]); line(P(L ? 7 : 8), P(L ? 11 : 12), c, lw * 1.8); line(P(L ? 11 : 12), P(L ? 23 : 24), c, lw * 1.8); }
}

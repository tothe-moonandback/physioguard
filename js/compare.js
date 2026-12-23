// Before and after: the first and latest snapshot of the same movement next to each other, with the angle the
// coach measured at that moment. Snapshots come from workouts (best clean rep) and from body scans.
import { store } from './store.js';
import { EXERCISES, exerciseParams, targetText } from './exercises.js';
import { personSvg, fitPoses, scaleForAngle, OUTFIT } from './person.js';
import { exercisePose, projectToImage, VIEW_YAW } from './figure.js';
import { packPose, unpackPose, loadPhoto, deletePhoto } from './capture.js';
import { scanPicture, SCAN_CHECKS, gradeOf } from './bodyscan.js';
import { escapeHtml, icon, refreshIcons, fmtDate, fmtDateTime, toast, confirmDialog } from './utils.js';

const J = { left: { S: 11, E: 13, W: 15, H: 23, K: 25, A: 27 }, right: { S: 12, E: 14, W: 16, H: 24, K: 26, A: 28 } };
const TRI = { shoulder_abduction: 'ESH', shoulder_flexion: 'ESH', elbow_flexion: 'SEW', mini_squat: 'HKA', knee_extension: 'HKA', sit_to_stand: 'HKA', hip_flexion_march: 'SHK', hip_abduction: 'KH' };
const FURTHER = { mini_squat: 'deeper', elbow_flexion: 'more bend', knee_extension: 'straighter', sit_to_stand: 'straighter' };

let group = null;
let pick = { a: null, b: null };
let onTop = false;
let lastPid = null;

/** Demo snapshots, built with the same body model and the same angle measurement the coach uses. */
export function demoSnapshot(id, patientId, exerciseId, angle, side, date) {
  const world = exercisePose(exerciseId, 1, { side, peakScale: scaleForAngle(exerciseId, angle, side) });
  const img = projectToImage(world, { yawDeg: VIEW_YAW[exerciseId] || 0, aspect: 4 / 3 });
  return { id, patientId, date, key: exerciseId, angle: Math.round(angle), side, pose: packPose(img, 4 / 3), mode: 'demo', photo: false };
}

function groupsFor(p) {
  const g = {};
  store.getRecords('snapshots', p.id).forEach((s) => { if (EXERCISES[s.key]) (g[s.key] = g[s.key] || []).push(s); });
  const scans = store.getRecords('bodyScans', p.id);
  if (scans.length) g.scan_front = scans.map((s) => ({ ...s, key: 'scan_front' }));
  const sides = scans.filter((s) => s.side);
  if (sides.length) g.scan_side = sides.map((s) => ({ ...s, key: 'scan_side' }));
  return g;
}
const nameOf = (k) => (k === 'scan_front' ? 'Body scan, front' : k === 'scan_side' ? 'Body scan, side' : EXERCISES[k].name);

function jointsOf(s) {
  const side = J[s.side === 'left' ? 'left' : 'right'];
  return TRI[s.key].split('').map((c) => side[c]);
}

function angleMark(p, s, color, r = 44, label = true) {
  const [ai, vi, bi] = jointsOf(s);
  const v = p[vi]; const a = p[ai];
  let b = bi !== undefined ? p[bi] : null;
  if (!b) { // hip abduction is measured against the trunk line
    const sx = (p[11].x + p[12].x) / 2; const sy = (p[11].y + p[12].y) / 2; const hx = (p[23].x + p[24].x) / 2; const hy = (p[23].y + p[24].y) / 2;
    const l = Math.hypot(hx - sx, hy - sy) || 1; b = { x: v.x + ((hx - sx) / l) * 90, y: v.y + ((hy - sy) / l) * 90 };
  }
  const u = (q) => { const l = Math.hypot(q.x - v.x, q.y - v.y) || 1; return [(q.x - v.x) / l, (q.y - v.y) / l]; };
  const [ax, ay] = u(a); const [bx, by] = u(b);
  const cross = ax * by - ay * bx;
  let mx = ax + bx; let my = ay + by; const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
  const line = (q, c, w) => `<path d="M${v.x.toFixed(1)} ${v.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
  const arc = `M${(v.x + ax * r).toFixed(1)} ${(v.y + ay * r).toFixed(1)}A${r} ${r} 0 0 ${cross > 0 ? 1 : 0} ${(v.x + bx * r).toFixed(1)} ${(v.y + by * r).toFixed(1)}`;
  return `${line(a, '#fff', 8)}${line(b, '#fff', 8)}${line(a, color, 4)}${line(b, color, 4)}<path d="${arc}" fill="none" stroke="#fff" stroke-width="7"/><path d="${arc}" fill="none" stroke="${color}" stroke-width="3.5"/><circle cx="${v.x.toFixed(1)}" cy="${v.y.toFixed(1)}" r="6" fill="#fff" stroke="#12261F" stroke-width="2"/>${!label ? '' : `
    <text x="${(v.x + mx * (r + 34)).toFixed(1)}" y="${(v.y + my * (r + 30) + 8).toFixed(1)}" text-anchor="middle" font-family="Alexandria, Arial, sans-serif" font-weight="800" font-size="26" fill="${color}" stroke="#fff" stroke-width="6" paint-order="stroke">${s.angle}°</text>`}`;
}

const W = 460; const H = 500;
const frame = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" class="scan-pic" role="img"><rect width="${W}" height="${H}" fill="#EEF4EC"/><path d="M0 ${H - 26}H${W}" stroke="#A9BDB2" stroke-width="2"/>${inner}</svg>`;

function pictureOf(s, photo) {
  if (s.key === 'scan_front') return scanPicture('front', s.front, { photo, w: W, h: H });
  if (s.key === 'scan_side') return scanPicture('side', s.side, { photo, w: W, h: H });
  const tf = fitPoses([unpackPose(s.pose)], W, H, 26);
  const p = tf.sets[0];
  const pic = photo ? `<image href="${photo}" x="${tf.ox}" y="${tf.oy}" width="${(s.pose.a * tf.k).toFixed(1)}" height="${tf.k.toFixed(1)}" preserveAspectRatio="none"/>` : personSvg(p);
  return frame(`${pic}${angleMark(p, s, '#C9302A')}`);
}

/** Both bodies on one picture, matched on hip position and body height. */
function onTopPicture(a, b) {
  const poseOf = (s) => (s.key === 'scan_front' ? s.front.pose : s.key === 'scan_side' ? s.side.pose : s.pose);
  const norm = (s) => {
    const p = unpackPose(poseOf(s));
    const hx = (p[23].x + p[24].x) / 2; const hy = (p[23].y + p[24].y) / 2;
    const d = (i, j) => Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y);
    const u = Math.max(((d(11, 23) + d(12, 24)) / 2) / 0.5, d(23, 25) / 0.43, d(24, 26) / 0.43, d(25, 27) / 0.42, d(26, 28) / 0.42) || 1;
    return p.map((q) => ({ ...q, x: (q.x - hx) / u, y: (q.y - hy) / u }));
  };
  const tf = fitPoses([norm(a), norm(b)], W * 1.5, H, 26);
  const isScan = a.key.startsWith('scan');
  const grey = { ...OUTFIT, skin: '#D5DED7', skinFar: '#C4CFC7', hair: '#A9B7AE', top: '#BCCBC2', topFar: '#AFC0B6', pants: '#C9D4CC', pantsFar: '#BAC7BE', shoe: '#DCE4DD', line: '#8FA296' };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W * 1.5} ${H}" class="scan-pic" role="img" aria-label="Both snapshots on top of each other"><rect width="${W * 1.5}" height="${H}" fill="#EEF4EC"/><path d="M0 ${H - 26}H${W * 1.5}" stroke="#A9BDB2" stroke-width="2"/>${personSvg(tf.sets[0], { outfit: grey })}${personSvg(tf.sets[1], { opacity: 0.82 })}${isScan ? '' : `${angleMark(tf.sets[0], a, '#5E6E67', 64, false)}${angleMark(tf.sets[1], b, '#C9302A', 40)}`}</svg>`;
}

function verdict(a, b) {
  if (a.key.startsWith('scan')) {
    const va = a.key === 'scan_front' ? a.front.values : a.side.values; const vb = b.key === 'scan_front' ? b.front.values : b.side.values;
    const rows = Object.keys(vb).filter((k) => va[k] !== undefined).map((k) => ({ k, d: Math.round(Math.abs(vb[k])) - Math.round(Math.abs(va[k])), v: Math.round(Math.abs(vb[k])), w: Math.round(Math.abs(va[k])) }));
    const real = rows.filter((r) => Math.abs(r.d) >= 2);
    return { big: real.length ? real.map((r) => `${SCAN_CHECKS[r.k].name} ${r.w}° to ${r.v}°`).join(', ') : 'About the same', small: real.length ? 'Closer to 0° is more even. Changes under 2° are within what a webcam can miss.' : 'No tilt changed by 2° or more, which is the least a webcam can tell apart.', good: real.length && real.every((r) => r.d < 0) && rows.every((r) => gradeOf(r.k, vb[r.k]) !== 'show') };
  }
  const ex = EXERCISES[a.key];
  const gain = ex.targetDir === 'max' ? a.angle - b.angle : b.angle - a.angle;
  const what = FURTHER[a.key] || 'more lift';
  if (Math.abs(gain) < 3) return { big: 'About the same angle', small: `${a.angle}° then, ${b.angle}° now. Under 3° is within normal camera error.`, good: false };
  return gain > 0
    ? { big: `${gain}° ${what}`, small: `From ${a.angle}° on ${fmtDate(a.date)} to ${b.angle}° on ${fmtDate(b.date)}.`, good: true }
    : { big: `${-gain}° less than before`, small: `${a.angle}° on ${fmtDate(a.date)}, ${b.angle}° on ${fmtDate(b.date)}. One tired day can do this. If it stays, tell your PT.`, good: false };
}

export function renderCompare(host, patient, { readOnly = false } = {}) {
  if (lastPid !== patient.id) { group = null; pick = { a: null, b: null }; lastPid = patient.id; }
  const groups = groupsFor(patient);
  const keys = Object.keys(groups).sort((x, y) => groups[y].length - groups[x].length);
  if (!keys.length) {
    host.innerHTML = `<div class="cmp-empty"><h2 class="h2">Nothing to compare yet</h2><p>Finish a camera workout or a body scan and the first picture lands here. Do the same thing again another day and you will see both, with the angles.</p>${readOnly ? '' : `<div class="flex flex-wrap gap-2"><button class="btn btn-primary" data-go="today">Go to today's exercises</button><button class="btn btn-ghost" data-go="bodyscan">Do a body scan</button></div>`}</div>`;
    host.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => window.dispatchEvent(new CustomEvent('pg:go', { detail: { role: 'patient', section: b.dataset.go } }))));
    return;
  }
  if (!keys.includes(group)) group = keys[0];
  const list = groups[group];
  const a = list.find((s) => s.id === pick.a) || list[0];
  const b = list.find((s) => s.id === pick.b) || list[list.length - 1];
  const one = list.length < 2;
  const v = one || a === b ? null : verdict(a, b);
  const rx = patient.prescription.exercises.find((e) => e.exerciseId === group);
  const hasPhotos = list.some((s) => s.photo);
  const opts = (sel) => list.map((s) => `<option value="${s.id}" ${s === sel ? 'selected' : ''}>${fmtDateTime(s.date)}${s.angle !== undefined ? `, ${s.angle}°` : ''}</option>`).join('');
  host.innerHTML = `
    <div class="cmp-tabs" role="tablist">${keys.map((k) => `<button role="tab" aria-selected="${k === group}" data-g="${k}" class="${k === group ? 'on' : ''}">${escapeHtml(nameOf(k))}</button>`).join('')}</div>
    <div class="sheet cmp-sheet">
      <div class="cmp-top">
        <div>${v ? `<div class="cmp-big ${v.good ? 'good' : ''}">${escapeHtml(v.big)}</div><p>${escapeHtml(v.small)}${rx ? ` Target ${targetText(group, exerciseParams(group, rx).targetAngle)}.` : ''}</p>` : `<div class="cmp-big">First picture saved</div><p>Do this again on another day to compare.</p>`}</div>
        ${v ? `<div class="cmp-view"><button class="${onTop ? '' : 'on'}" data-top="0" aria-pressed="${!onTop}">Side by side</button><button class="${onTop ? 'on' : ''}" data-top="1" aria-pressed="${onTop}">On top of each other</button></div>` : ''}
      </div>
      ${v && onTop ? `<figure class="cmp-one">${onTopPicture(a, b)}<figcaption>Grey is ${fmtDate(a.date)}${a.angle !== undefined ? ` (${a.angle}°)` : ''}, colour is ${fmtDate(b.date)}${b.angle !== undefined ? ` (${b.angle}°)` : ''}. Both bodies are matched at the hips and drawn at the same height.</figcaption></figure>`
    : `<div class="cmp-two ${v ? '' : 'solo'}">${(v ? [['a', a, 'Before'], ['b', b, 'After']] : [['a', a, 'First']]).map(([id, s, t]) => `<figure><figcaption><b>${t}</b>${one ? `<span>${fmtDateTime(s.date)}</span>` : `<select class="select" data-pick="${id}" aria-label="${t} picture">${opts(s)}</select>`}</figcaption><div data-pic="${id}">${pictureOf(s)}</div></figure>`).join('')}</div>`}
      <div class="cmp-foot">
        ${v ? `<button class="btn btn-ghost btn-sm" data-save>${icon('image-down')} Save as picture</button>` : ''}
        ${hasPhotos && !readOnly ? `<button class="btn btn-ghost btn-sm" data-del>${icon('trash-2')} Delete these photos</button>` : ''}
        <span class="sheet-small">${[a, b].some((s) => s.mode === 'demo' || s.mode === 'sim') ? 'Drawn from demo data. ' : ''}Your PT sees the drawn body and the angles. Photos never leave this device.</span>
      </div>
    </div>`;
  refreshIcons(host);
  const again = () => renderCompare(host, patient, { readOnly });
  const photos = {};
  const idOf = (s) => (s.key === 'scan_front' ? `${s.id}_front` : s.key === 'scan_side' ? `${s.id}_side` : s.id);
  if (!onTop) [['a', a], ['b', b]].forEach(([id, s]) => { if (s.photo) loadPhoto(idOf(s)).then((ph) => { const el = host.querySelector(`[data-pic="${id}"]`); if (ph && el) { photos[id] = ph; el.innerHTML = pictureOf(s, ph); } }); });
  host.querySelectorAll('[data-g]').forEach((x) => x.addEventListener('click', () => { group = x.dataset.g; pick = { a: null, b: null }; again(); }));
  host.querySelectorAll('[data-top]').forEach((x) => x.addEventListener('click', () => { onTop = x.dataset.top === '1'; again(); }));
  host.querySelectorAll('select[data-pick]').forEach((x) => x.addEventListener('change', () => { pick = { a: a.id, b: b.id, [x.dataset.pick]: x.value }; again(); }));
  host.querySelector('[data-save]')?.addEventListener('click', () => exportPng(a, b, v, photos).catch(() => toast('Could not save the picture in this browser', 'error')));
  host.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Delete these photos?', message: `Removes every photo of "${nameOf(group)}" from this device. The drawn body and the angles stay.`, confirmText: 'Delete photos', danger: true }))) return;
    const kind = group.startsWith('scan') ? 'bodyScans' : 'snapshots';
    for (const s of list) { if (s.photo) { await deletePhoto(idOf(s)); if (kind === 'bodyScans') await deletePhoto(`${s.id}_${group === 'scan_front' ? 'side' : 'front'}`); store.updateRecord(kind, s.id, { photo: false }); } }
    toast('Photos deleted', 'success');
    if (host.isConnected) again();
  });
}

async function exportPng(a, b, v, photos) {
  const svgs = onTop ? [onTopPicture(a, b)] : [pictureOf(a, photos.a), pictureOf(b, photos.b)];
  const imgs = await Promise.all(svgs.map((s) => new Promise((res, rej) => {
    const im = new Image(); im.onload = () => res(im); im.onerror = rej;
    im.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s.replace('<svg ', `<svg width="${onTop ? W * 1.5 : W}" height="${H}" `))}`;
  })));
  const S = 2; const c = document.createElement('canvas'); const cw = onTop ? W * 1.5 : W * 2 + 20;
  c.width = (cw + 60) * S; c.height = (H + 160) * S;
  const x = c.getContext('2d'); x.scale(S, S);
  x.fillStyle = '#FBFCF7'; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#12261F'; x.font = '800 28px Alexandria, Arial'; x.fillText(v.big, 30, 48);
  x.font = '400 15px "IBM Plex Sans Arabic", Arial'; x.fillStyle = '#5E6E67'; x.fillText(`${nameOf(a.key)}. PhysioGuard, camera estimate.`, 30, 74);
  imgs.forEach((im, i) => { x.drawImage(im, 30 + i * (W + 20), 94, onTop ? W * 1.5 : W, H); x.fillStyle = '#12261F'; x.font = '600 16px "IBM Plex Sans Arabic", Arial'; x.fillText(onTop ? `${fmtDate(a.date)} (grey) and ${fmtDate(b.date)}` : fmtDate(i ? b.date : a.date), 30 + i * (W + 20), H + 122); });
  const l = document.createElement('a'); l.href = c.toDataURL('image/png'); l.download = 'physioguard-before-after.png'; document.body.appendChild(l); l.click(); l.remove();
}

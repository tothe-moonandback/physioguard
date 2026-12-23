// Draws a clothed person from pose landmarks (real or simulated). One set of shapes feeds both SVG (exercise
// sheet, before/after, printed report) and canvas (simulation, demo scans), so a pose looks the same everywhere.
import { EXERCISES } from './exercises.js';
import { measure } from './biomech.js';
import { exercisePose, projectToImage, VIEW_YAW } from './figure.js';

export const OUTFIT = { skin: '#C98F68', skinFar: '#B27B57', hair: '#2A211C', top: '#2B6A5C', topFar: '#215448', pants: '#3A4744', pantsFar: '#2D3836', shoe: '#F2F4EF', line: '#12261F' };
/** Two-ink version for the printed-looking exercise sheet. */
export const INK_OUTFIT = { skin: '#F7F9F3', skinFar: '#E3E9DF', hair: '#12261F', top: '#2B6A5C', topFar: '#24594D', pants: '#A9C4BA', pantsFar: '#93B1A6', shoe: '#12261F', line: '#12261F' };

const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: (a.z || 0) + ((b.z || 0) - (a.z || 0)) * t });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Convex outline around circles [{x, y, r}]: gives tapered limbs and a natural torso. */
function hull(circles) {
  const pts = [];
  circles.forEach((c) => { for (let i = 0; i < 20; i += 1) { const a = (i / 20) * Math.PI * 2; pts.push([c.x + c.r * Math.cos(a), c.y + c.r * Math.sin(a)]); } });
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => { const h = []; list.forEach((p) => { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 0) h.pop(); h.push(p); }); h.pop(); return h; };
  const out = [...half(pts), ...half(pts.slice().reverse())];
  return `M${out.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`;
}
const limb = (a, ra, b, rb) => hull([{ ...a, r: ra }, { ...b, r: rb }]);

/**
 * pts: 33 landmarks already in drawing units (px), z in any consistent unit (smaller = nearer the viewer).
 * Returns shapes back to front: [{ d, fill, part }].
 */
export function personShapes(pts, outfit = OUTFIT) {
  const sh = mid(pts[11], pts[12]);
  const hip = mid(pts[23], pts[24]);
  // body scale from whichever segment is least foreshortened
  const u = Math.max(dist(sh, hip) / 0.5, dist(pts[23], pts[25]) / 0.43, dist(pts[24], pts[26]) / 0.43, dist(pts[25], pts[27]) / 0.42, dist(pts[26], pts[28]) / 0.42, dist(pts[11], pts[13]) / 0.31, dist(pts[12], pts[14]) / 0.31) || 1;
  const seen = (...ids) => ids.every((i) => (pts[i].visibility ?? 1) >= 0.3);
  const shapes = [];
  const add = (z, part, d, fill) => shapes.push({ z, part, d, fill });
  const sideOn = Math.abs(pts[11].x - pts[12].x) < 0.16 * u;
  const zMid = (sh.z + hip.z) / 2;
  const arm = (s, e, w, h1) => {
    if (!seen(s, e)) return;
    const S = pts[s]; const E = pts[e]; const W = pts[w];
    const far = sideOn && S.z > zMid + 0.02;
    const z = far ? 9 : -5;
    const sk = far ? outfit.skinFar : outfit.skin;
    if (seen(w)) {
      add(z, 'arm', limb(E, 0.038 * u, W, 0.026 * u), sk);
      const H = seen(h1) ? lerp(W, pts[h1], Math.min(1.1, (0.085 * u) / (dist(W, pts[h1]) || 1))) : W;
      add(z, 'hand', limb(W, 0.028 * u, H, 0.032 * u), sk);
    }
    add(z, 'arm', limb(S, 0.05 * u, E, 0.039 * u), sk);
    add(z - 0.1, 'sleeve', limb(S, 0.062 * u, lerp(S, E, 0.55), 0.056 * u), far ? outfit.topFar : outfit.top);
  };
  const leg = (h, k, a, heel, toe) => {
    if (!seen(h, k)) return;
    const H = pts[h]; const K = pts[k]; const A = pts[a];
    const far = sideOn && H.z > zMid + 0.02;
    const z = far ? 7 : 1;
    const c = far ? outfit.pantsFar : outfit.pants;
    if (seen(a)) {
      const he = seen(heel) ? pts[heel] : A; const to = seen(toe) ? pts[toe] : A;
      add(z + 0.2, 'shoe', hull([{ ...A, r: 0.034 * u }, { ...he, r: 0.03 * u }, { ...to, r: 0.024 * u }]), outfit.shoe);
      add(z + 0.1, 'leg', limb(K, 0.056 * u, lerp(K, A, 0.94), 0.041 * u), c);
    }
    add(z, 'leg', limb(H, 0.086 * u, K, 0.058 * u), c);
  };
  arm(11, 13, 15, 19); arm(12, 14, 16, 20);
  leg(23, 25, 27, 29, 31); leg(24, 26, 28, 30, 32);
  // pelvis under the shirt, then the shirt
  add(0.5, 'leg', hull([{ ...pts[23], r: 0.085 * u }, { ...pts[24], r: 0.085 * u }]), outfit.pants);
  const chest = lerp(sh, hip, 0.28);
  add(0, 'top', hull([{ ...pts[11], r: 0.055 * u }, { ...pts[12], r: 0.055 * u }, { ...chest, r: 0.12 * u }, { ...lerp(pts[23], sh, 0.1), r: 0.076 * u }, { ...lerp(pts[24], sh, 0.1), r: 0.076 * u }]), outfit.top);
  // neck and head
  const ears = mid(pts[7], pts[8]);
  const nose = pts[0];
  const up = { x: (sh.x - hip.x) / (dist(sh, hip) || 1), y: (sh.y - hip.y) / (dist(sh, hip) || 1) };
  const c = { x: ears.x + up.x * 0.03 * u, y: ears.y + up.y * 0.03 * u, z: ears.z };
  const face = { x: nose.x - ears.x, y: nose.y - ears.y };
  add(-1, 'neck', limb({ x: sh.x + up.x * 0.02 * u, y: sh.y + up.y * 0.02 * u }, 0.05 * u, c, 0.045 * u), outfit.skinFar);
  const side = Math.hypot(face.x, face.y) > 0.05 * u && sideOn;
  const dir = Math.sign(face.x) || 1;
  if (side) {
    add(-2, 'hair', hull([{ x: c.x - dir * 0.012 * u, y: c.y - 0.022 * u, r: 0.1 * u }]), outfit.hair);
    add(-3, 'head', hull([{ x: c.x + dir * 0.028 * u, y: c.y + 0.012 * u, r: 0.076 * u }, { x: c.x + dir * 0.05 * u, y: c.y + 0.062 * u, r: 0.04 * u }]), outfit.skin);
    add(-3.1, 'head', hull([{ x: c.x + dir * 0.098 * u, y: c.y + 0.03 * u, r: 0.014 * u }, { x: c.x + dir * 0.09 * u, y: c.y + 0.008 * u, r: 0.012 * u }]), outfit.skin);
    add(-3.2, 'ear', hull([{ x: ears.x - dir * 0.004 * u, y: ears.y + 0.01 * u, r: 0.018 * u }]), outfit.skinFar);
  } else {
    const tilt = Math.atan2(pts[7].y - pts[8].y, (pts[7].x - pts[8].x) || 1);
    const t = Math.abs(tilt) < 0.7 ? tilt : 0;
    const rot = (dx, dy, r) => ({ x: c.x + (dx * Math.cos(t) - dy * Math.sin(t)) * u, y: c.y + (dx * Math.sin(t) + dy * Math.cos(t)) * u, r: r * u });
    add(-2, 'hair', hull([rot(-0.01, -0.035, 0.09), rot(0.01, -0.035, 0.09)]), outfit.hair);
    add(-3, 'head', hull([rot(-0.022, 0.005, 0.066), rot(0.022, 0.005, 0.066), rot(0, 0.062, 0.044)]), outfit.skin);
  }
  return shapes.sort((a, b) => b.z - a.z);
}

/** Paints a person on a canvas from normalised landmarks. */
export function paintPerson(ctx, img, W, H, { outfit = OUTFIT, alpha = 1, mirror = false } = {}) {
  const pts = img.map((p) => ({ ...p, x: (mirror ? 1 - p.x : p.x) * W, y: p.y * H }));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round';
  personShapes(pts, outfit).forEach((s) => {
    const path = new Path2D(s.d);
    ctx.fillStyle = s.fill; ctx.fill(path);
    ctx.strokeStyle = 'rgba(8,24,20,.55)'; ctx.lineWidth = Math.max(1, H / 420); ctx.stroke(path);
  });
  ctx.restore();
}

export function personSvg(pts, { outfit = OUTFIT, opacity = 1, stroke = 1.2, ghost = false } = {}) {
  return `<g ${opacity < 1 ? `opacity="${opacity}"` : ''} stroke-linejoin="round">${personShapes(pts, outfit).map((s) => (ghost
    ? `<path d="${s.d}" fill="#C9D8D0" stroke="#C9D8D0" stroke-width="1"/>`
    : `<path d="${s.d}" fill="${s.fill}" stroke="${outfit.line}" stroke-width="${stroke}"/>`)).join('')}</g>`;
}

/** Fits normalised landmark sets into a w x h box with one shared scale. Returns pts arrays in box units. */
export function fitPoses(poses, w, h, pad = 14) {
  const all = poses.flat().filter((p) => (p.visibility ?? 1) >= 0.3);
  const xs = all.map((p) => p.x); const ys = all.map((p) => p.y);
  const minX = Math.min(...xs); const maxX = Math.max(...xs); const maxY = Math.max(...ys);
  const span = Math.max(...ys) - Math.min(...ys);
  const minY = Math.min(...ys) - span * 0.06;
  const m = Math.max((maxX - minX), 0.01); const n = Math.max(maxY - minY, 0.01);
  const k = Math.min((w - pad * 2) / (m * 1.12), (h - pad * 2) / n);
  const ox = (w - (maxX + minX) * k) / 2; const oy = h - pad - maxY * k;
  return { k, ox, oy, sets: poses.map((s) => s.map((p) => ({ ...p, x: p.x * k + ox, y: p.y * k + oy }))) };
}

const cache = new Map();
/** Body scale at which the pose engine itself measures `angle` for this exercise, so drawings never disagree with the coach. */
export function scaleForAngle(exerciseId, angle, side = 'right') {
  const key = `${exerciseId}|${Math.round(angle)}|${side}`;
  if (cache.has(key)) return cache.get(key);
  const params = { ...EXERCISES[exerciseId].defaults };
  let best = 1; let err = Infinity;
  for (let s = 0; s <= 2.3; s += 0.02) {
    const w = exercisePose(exerciseId, 1, { side, peakScale: s });
    const m = measure(exerciseId, w, w, params, { preferredSide: side });
    if (m.valid && Math.abs(m.angle - angle) < err) { err = Math.abs(m.angle - angle); best = s; }
  }
  cache.set(key, best);
  return best;
}

const MOVER = { shoulder_abduction: [16, 15], shoulder_flexion: [16, 15], elbow_flexion: [16, 15], mini_squat: [12, 11], sit_to_stand: [12, 11], hip_abduction: [28, 27], knee_extension: [28, 27], hip_flexion_march: [26, 25] };
// drawings read best a little more side-on than the camera view
const SHEET_YAW = { ...VIEW_YAW, elbow_flexion: -70, mini_squat: -70, shoulder_flexion: -80, knee_extension: -82, sit_to_stand: -80, hip_flexion_march: -75 };

function chairSvg(world, yaw, tf) {
  const hipY = (world[23].y + world[24].y) / 2 + 0.1;
  const floor = Math.max(world[29].y, world[30].y) + 0.03;
  const c = [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]].map(([x, z]) => ({ x, z: z + 0.04 }));
  const P = (x, y, z) => { const [p] = projectToImage([{ x, y, z, visibility: 1 }], { yawDeg: yaw, aspect: 1, zoom: 1, offsetY: 0 }); return `${(p.x * tf.k + tf.ox).toFixed(1)} ${(p.y * tf.k + tf.oy).toFixed(1)}`; };
  const legs = c.map((q) => `M${P(q.x, hipY, q.z)}L${P(q.x, floor, q.z)}`).join('');
  const back = `M${P(c[2].x, hipY, c[2].z)}L${P(c[2].x, hipY - 0.42, c[2].z + 0.05)}L${P(c[3].x, hipY - 0.42, c[3].z + 0.05)}L${P(c[3].x, hipY, c[3].z)}`;
  return `<path d="${legs}${back}" fill="none" stroke="#7F948B" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M${c.map((q) => P(q.x, hipY, q.z)).join('L')}Z" fill="#B9C9C1" stroke="#7F948B" stroke-width="2.5" stroke-linejoin="round"/>`;
}

/** Start and finish drawing of one exercise at the prescribed angle, like the sheets clinics hand out. */
export function exerciseDrawing(exerciseId, { angle, side = 'right', w = 210, h = 190, label = '' } = {}) {
  const s = side === 'left' ? 'left' : 'right';
  const yaw = SHEET_YAW[exerciseId] * (s === 'left' ? -1 : 1);
  const k = scaleForAngle(exerciseId, angle ?? EXERCISES[exerciseId].defaults.targetAngle, s);
  const at = (t) => projectToImage(exercisePose(exerciseId, t, { side: s, peakScale: k }), { yawDeg: yaw, aspect: 1, zoom: 1, offsetY: 0 });
  // keep the feet on the same floor in both positions (the model is centred on the hips)
  const steps = [0, 0.2, 0.4, 0.6, 0.8, 1].map(at);
  const seated = exerciseId === 'knee_extension';
  const floorOf = (p) => (seated ? 0 : Math.max(p[29].y, p[30].y, p[31].y, p[32].y));
  const planted = exerciseId === 'mini_squat' || exerciseId === 'sit_to_stand';
  const footX = (p) => (planted ? (p[27].x + p[28].x) / 2 : 0);
  const f0 = floorOf(steps[0]); const x0 = footX(steps[0]);
  steps.forEach((p) => { const dy = f0 - floorOf(p); const dx = x0 - footX(p); p.forEach((q) => { q.y += dy; q.x += dx; }); });
  const tf = fitPoses(steps, w, h, 12);
  const start = tf.sets[0]; const end = tf.sets[5];
  const idx = MOVER[exerciseId][s === 'left' ? 1 : 0];
  const path = tf.sets.map((p) => p[idx]);
  const a = path[4]; const b = path[5];
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1; const ux = (b.x - a.x) / len; const uy = (b.y - a.y) / len;
  const chair = seated || exerciseId === 'sit_to_stand' ? chairSvg(exercisePose(exerciseId, 0, { side: s }), yaw, { ...tf }) : '';
  const head = `M${(b.x - ux * 9 - uy * 6).toFixed(1)} ${(b.y - uy * 9 + ux * 6).toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}L${(b.x - ux * 9 + uy * 6).toFixed(1)} ${(b.y - uy * 9 - ux * 6).toFixed(1)}`;
  return `<svg viewBox="0 0 ${w} ${h}" class="ex-draw" role="img" aria-label="${label || `${EXERCISES[exerciseId].name}: start and finish position`}">
    <path d="M8 ${h - 9}H${w - 8}" stroke="#AFC2B8" stroke-width="1.5"/>
    ${chair}${personSvg(start, { ghost: true })}${personSvg(end, { outfit: INK_OUTFIT })}
    <path d="M${path.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('L')}" fill="none" stroke="#D93B30" stroke-width="2.4" stroke-dasharray="5 4" stroke-linecap="round"/><path d="${head}" fill="none" stroke="#D93B30" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

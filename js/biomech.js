// Biomechanics: 3D joint-angle geometry and per-exercise posture checks.
// Works on MediaPipe worldLandmarks (meters, hip-centred, y down) and image landmarks (normalized, for visibility).
export const LM = {
  NOSE: 0, L_SHOULDER: 11, R_SHOULDER: 12, L_ELBOW: 13, R_ELBOW: 14, L_WRIST: 15, R_WRIST: 16,
  L_HIP: 23, R_HIP: 24, L_KNEE: 25, R_KNEE: 26, L_ANKLE: 27, R_ANKLE: 28,
};

const SIDE = {
  left: { S: LM.L_SHOULDER, E: LM.L_ELBOW, W: LM.L_WRIST, H: LM.L_HIP, K: LM.L_KNEE, A: LM.L_ANKLE },
  right: { S: LM.R_SHOULDER, E: LM.R_ELBOW, W: LM.R_WRIST, H: LM.R_HIP, K: LM.R_KNEE, A: LM.R_ANKLE },
};

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: (a.z || 0) - (b.z || 0) });
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a) => Math.sqrt(dot(a, a)) || 1e-9;
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });

export function angleAt(a, b, c) {
  const v1 = sub(a, b);
  const v2 = sub(c, b);
  const cos = Math.max(-1, Math.min(1, dot(v1, v2) / (len(v1) * len(v2))));
  return (Math.acos(cos) * 180) / Math.PI;
}

function angleBetween(v1, v2) {
  const cos = Math.max(-1, Math.min(1, dot(v1, v2) / (len(v1) * len(v2))));
  return (Math.acos(cos) * 180) / Math.PI;
}

function vis(img, idx) {
  if (!img || !img[idx]) return 0;
  const v = img[idx].visibility;
  return v === undefined ? 1 : v;
}

function visibleAll(img, idxs, min = 0.5) {
  return idxs.every((i) => vis(img, i) >= min);
}

function trunkLateralDeg(w) {
  const sm = mid(w[LM.L_SHOULDER], w[LM.R_SHOULDER]);
  const hm = mid(w[LM.L_HIP], w[LM.R_HIP]);
  const v = sub(sm, hm);
  return (Math.atan2(Math.abs(v.x), Math.max(1e-6, -v.y)) * 180) / Math.PI;
}

function trunkFromVerticalDeg(w) {
  const sm = mid(w[LM.L_SHOULDER], w[LM.R_SHOULDER]);
  const hm = mid(w[LM.L_HIP], w[LM.R_HIP]);
  return angleBetween(sub(sm, hm), { x: 0, y: -1, z: 0 });
}

/**
 * measure(exerciseId, world, img, params, ctx)
 * returns { valid, reason, f, angle, side, checks: [{ key, active, joints }], warnings: [] }
 * f = normalised "effort" value that rises from rest (0) toward the peak for every exercise.
 */
export function measure(exerciseId, world, img, params, ctx = {}) {
  if (!world || world.length < 33) return { valid: false, reason: 'No person detected' };
  switch (exerciseId) {
    case 'shoulder_abduction': return measureAbduction(world, img, params, ctx);
    case 'mini_squat': return measureSquat(world, img, params, ctx);
    case 'elbow_flexion': return measureCurl(world, img, params, ctx);
    case 'shoulder_flexion': return measureShoulderFlexion(world, img, params, ctx);
    case 'hip_abduction': return measureHipAbduction(world, img, params, ctx);
    case 'knee_extension': return measureKneeExtension(world, img, params, ctx);
    case 'sit_to_stand': return measureSitToStand(world, img, params, ctx);
    case 'hip_flexion_march': return measureMarch(world, img, params, ctx);
    default: return { valid: false, reason: 'Unknown exercise' };
  }
}

function pickSide(ctx, valueLeft, valueRight, img, needed) {
  if (ctx.lockedSide) return ctx.lockedSide;
  if (ctx.preferredSide === 'left' || ctx.preferredSide === 'right') return ctx.preferredSide;
  const lv = visibleAll(img, needed.left, 0.45);
  const rv = visibleAll(img, needed.right, 0.45);
  if (lv && !rv) return 'left';
  if (rv && !lv) return 'right';
  return valueLeft >= valueRight ? 'left' : 'right';
}

function measureAbduction(w, img, p, ctx = {}) {
  const need = {
    left: [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST, LM.L_HIP],
    right: [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST, LM.R_HIP],
  };
  const abdL = angleAt(w[LM.L_ELBOW], w[LM.L_SHOULDER], w[LM.L_HIP]);
  const abdR = angleAt(w[LM.R_ELBOW], w[LM.R_SHOULDER], w[LM.R_HIP]);
  const side = pickSide(ctx, abdL, abdR, img, need);
  if (!visibleAll(img, need[side], 0.4) || !visibleAll(img, [LM.L_HIP, LM.R_HIP, LM.L_SHOULDER, LM.R_SHOULDER], 0.4)) {
    return { valid: false, reason: 'Make sure your shoulders, arm and hips are in view' };
  }
  const J = SIDE[side];
  const abd = side === 'left' ? abdL : abdR;
  const elbow = angleAt(w[J.S], w[J.E], w[J.W]);
  const lean = trunkLateralDeg(w);
  const checks = [
    { key: 'abd_trunk_lean', active: abd > 25 && lean > p.tolerance, joints: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP] },
    { key: 'abd_bent_elbow', active: abd > 40 && elbow < 145, joints: [J.S, J.E, J.W] },
  ];
  const warnings = [];
  if (abd > 130) warnings.push('tooHigh');
  return {
    valid: true, f: abd, angle: abd, side, checks, warnings,
    romJoints: [J.S, J.E, J.W, J.H],
    pivots: [J.S],
    metrics: { 'Abduction': abd, 'Elbow': elbow, 'Trunk tilt': lean },
  };
}

function measureSquat(w, img, p) {
  const legsL = [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE];
  const legsR = [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE];
  const lOk = visibleAll(img, legsL, 0.4);
  const rOk = visibleAll(img, legsR, 0.4);
  if (!lOk && !rOk) return { valid: false, reason: 'Step back so your hips, knees and ankles are visible' };
  const kL = angleAt(w[LM.L_HIP], w[LM.L_KNEE], w[LM.L_ANKLE]);
  const kR = angleAt(w[LM.R_HIP], w[LM.R_KNEE], w[LM.R_ANKLE]);
  let knee;
  if (lOk && rOk) knee = (kL + kR) / 2;
  else knee = lOk ? kL : kR;
  const f = 180 - knee;
  const lean = trunkFromVerticalDeg(w);
  let valgus = false;
  let asym = false;
  if (lOk && rOk) {
    const kneeSep = Math.abs(w[LM.L_KNEE].x - w[LM.R_KNEE].x);
    const ankleSep = Math.abs(w[LM.L_ANKLE].x - w[LM.R_ANKLE].x);
    if (ankleSep > 0.12 && f > 25) valgus = kneeSep / ankleSep < 0.72;
    asym = f > 25 && Math.abs(kL - kR) > 20;
  }
  const checks = [
    { key: 'squat_forward_lean', active: f > 15 && lean > p.tolerance, joints: [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP] },
    { key: 'squat_valgus', active: valgus || asym, joints: [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE, LM.R_HIP, LM.R_KNEE, LM.R_ANKLE] },
  ];
  const warnings = [];
  if (knee < 95) warnings.push('tooDeep');
  return {
    valid: true, f, angle: knee, side: 'both', checks, warnings,
    romJoints: [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE, LM.R_HIP, LM.R_KNEE, LM.R_ANKLE],
    pivots: [lOk ? LM.L_KNEE : LM.R_KNEE],
    metrics: { 'Knee L': kL, 'Knee R': kR, 'Trunk lean': lean },
  };
}

function measureCurl(w, img, p, ctx = {}) {
  const need = {
    left: [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST],
    right: [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST],
  };
  const eL = angleAt(w[LM.L_SHOULDER], w[LM.L_ELBOW], w[LM.L_WRIST]);
  const eR = angleAt(w[LM.R_SHOULDER], w[LM.R_ELBOW], w[LM.R_WRIST]);
  const side = pickSide(ctx, 180 - eL, 180 - eR, img, need);
  if (!visibleAll(img, need[side], 0.4)) return { valid: false, reason: 'Make sure your shoulder, elbow and wrist are in view' };
  const J = SIDE[side];
  const elbow = side === 'left' ? eL : eR;
  const drift = angleAt(w[J.E], w[J.S], w[J.H]);
  const checks = [
    { key: 'curl_shoulder_drift', active: 180 - elbow > 20 && drift > p.tolerance, joints: [J.S, J.E, J.H] },
  ];
  return {
    valid: true, f: 180 - elbow, angle: elbow, side, checks, warnings: [],
    romJoints: [J.S, J.E, J.W],
    pivots: [J.E],
    metrics: { 'Elbow': elbow, 'Upper-arm drift': drift },
  };
}

/** Sagittal trunk extension (leaning back), degrees. Person faces -z, so "back" is +z. */
function trunkBackDeg(w) {
  const sm = mid(w[LM.L_SHOULDER], w[LM.R_SHOULDER]);
  const hm = mid(w[LM.L_HIP], w[LM.R_HIP]);
  const v = sub(sm, hm);
  return (Math.atan2(v.z, Math.max(1e-6, -v.y)) * 180) / Math.PI;
}

const TRUNK = [LM.L_SHOULDER, LM.R_SHOULDER, LM.L_HIP, LM.R_HIP];

function measureShoulderFlexion(w, img, p, ctx = {}) {
  const need = {
    left: [LM.L_SHOULDER, LM.L_ELBOW, LM.L_WRIST, LM.L_HIP],
    right: [LM.R_SHOULDER, LM.R_ELBOW, LM.R_WRIST, LM.R_HIP],
  };
  const fL = angleAt(w[LM.L_ELBOW], w[LM.L_SHOULDER], w[LM.L_HIP]);
  const fR = angleAt(w[LM.R_ELBOW], w[LM.R_SHOULDER], w[LM.R_HIP]);
  const side = pickSide(ctx, fL, fR, img, need);
  if (!visibleAll(img, need[side], 0.4)) return { valid: false, reason: 'Turn slightly sideways so your arm, shoulder and hip are in view' };
  const J = SIDE[side];
  const flex = side === 'left' ? fL : fR;
  const elbow = angleAt(w[J.S], w[J.E], w[J.W]);
  const back = trunkBackDeg(w);
  const checks = [
    { key: 'sflex_lean_back', active: flex > 40 && back > p.tolerance, joints: TRUNK },
    { key: 'sflex_bent_elbow', active: flex > 40 && elbow < 145, joints: [J.S, J.E, J.W] },
  ];
  return {
    valid: true, f: flex, angle: flex, side, checks, warnings: [],
    romJoints: [J.S, J.E, J.W, J.H], pivots: [J.S],
    metrics: { 'Flexion': flex, 'Elbow': elbow, 'Lean back': Math.max(0, back) },
  };
}

/** Frontal-plane angle between thigh and the trunk's downward axis. */
function frontalHipAbd(w, J) {
  const sm = mid(w[LM.L_SHOULDER], w[LM.R_SHOULDER]);
  const hm = mid(w[LM.L_HIP], w[LM.R_HIP]);
  const down = sub(hm, sm);
  const thigh = sub(w[J.K], w[J.H]);
  return angleBetween({ x: down.x, y: down.y, z: 0 }, { x: thigh.x, y: thigh.y, z: 0 });
}

function measureHipAbduction(w, img, p, ctx = {}) {
  const need = {
    left: [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE],
    right: [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE],
  };
  const aL = frontalHipAbd(w, SIDE.left);
  const aR = frontalHipAbd(w, SIDE.right);
  const side = pickSide(ctx, aL, aR, img, need);
  if (!visibleAll(img, need[side], 0.4) || !visibleAll(img, TRUNK, 0.4)) {
    return { valid: false, reason: 'Face the camera and step back so your whole body is in view' };
  }
  const J = SIDE[side];
  const abd = side === 'left' ? aL : aR;
  const knee = angleAt(w[J.H], w[J.K], w[J.A]);
  const lean = trunkLateralDeg(w);
  const checks = [
    { key: 'habd_trunk_lean', active: abd > 8 && lean > p.tolerance, joints: TRUNK },
    { key: 'habd_knee_bent', active: abd > 8 && knee < 150, joints: [J.H, J.K, J.A] },
  ];
  return {
    valid: true, f: abd, angle: abd, side, checks, warnings: [],
    romJoints: [J.H, J.K, J.A], pivots: [J.H],
    metrics: { 'Hip abduction': abd, 'Knee': knee, 'Trunk tilt': lean },
  };
}

function measureKneeExtension(w, img, p, ctx = {}) {
  const need = {
    left: [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE],
    right: [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE],
  };
  const kL = angleAt(w[LM.L_HIP], w[LM.L_KNEE], w[LM.L_ANKLE]);
  const kR = angleAt(w[LM.R_HIP], w[LM.R_KNEE], w[LM.R_ANKLE]);
  const side = pickSide(ctx, kL, kR, img, need);
  if (!visibleAll(img, need[side], 0.4)) return { valid: false, reason: 'Sit side-on so your hip, knee and ankle are in view' };
  const J = SIDE[side];
  const knee = side === 'left' ? kL : kR;
  const back = trunkBackDeg(w);
  const checks = [
    { key: 'kext_lean_back', active: knee > 110 && back > p.tolerance, joints: TRUNK },
  ];
  return {
    valid: true, f: Math.max(0, knee - 90), angle: knee, side, checks, warnings: [],
    romJoints: [J.H, J.K, J.A], pivots: [J.K],
    metrics: { 'Knee': knee, 'Lean back': Math.max(0, back) },
  };
}

function measureSitToStand(w, img, p) {
  const legsL = [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE];
  const legsR = [LM.R_HIP, LM.R_KNEE, LM.R_ANKLE];
  const lOk = visibleAll(img, legsL, 0.4);
  const rOk = visibleAll(img, legsR, 0.4);
  if ((!lOk && !rOk) || !visibleAll(img, [LM.L_SHOULDER, LM.R_SHOULDER], 0.4)) {
    return { valid: false, reason: 'Place the chair so your whole body is in view' };
  }
  const hL = angleAt(w[LM.L_SHOULDER], w[LM.L_HIP], w[LM.L_KNEE]);
  const hR = angleAt(w[LM.R_SHOULDER], w[LM.R_HIP], w[LM.R_KNEE]);
  const kL = angleAt(w[LM.L_HIP], w[LM.L_KNEE], w[LM.L_ANKLE]);
  const kR = angleAt(w[LM.R_HIP], w[LM.R_KNEE], w[LM.R_ANKLE]);
  const hip = lOk && rOk ? (hL + hR) / 2 : lOk ? hL : hR;
  const knee = lOk && rOk ? (kL + kR) / 2 : lOk ? kL : kR;
  // Knee extension drives the rep (it rises monotonically from seat-off); the forward lean happens early.
  const f = Math.max(0, knee - 90);
  const lean = trunkFromVerticalDeg(w);
  let valgus = false;
  if (lOk && rOk && knee > 110 && knee < 170) {
    const kneeSep = Math.abs(w[LM.L_KNEE].x - w[LM.R_KNEE].x);
    const ankleSep = Math.abs(w[LM.L_ANKLE].x - w[LM.R_ANKLE].x);
    if (ankleSep > 0.12) valgus = kneeSep / ankleSep < 0.72;
  }
  const checks = [
    { key: 'sts_trunk_flexion', active: lean > p.tolerance, joints: TRUNK },
    { key: 'sts_valgus', active: valgus, joints: [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE, LM.R_HIP, LM.R_KNEE, LM.R_ANKLE] },
  ];
  return {
    valid: true, f, angle: knee, side: 'both', checks, warnings: [],
    romJoints: [LM.L_HIP, LM.L_KNEE, LM.L_ANKLE, LM.R_HIP, LM.R_KNEE, LM.R_ANKLE],
    pivots: [lOk ? LM.L_HIP : LM.R_HIP],
    metrics: { 'Hip': hip, 'Knee': knee, 'Trunk lean': lean },
  };
}

function measureMarch(w, img, p, ctx = {}) {
  const need = {
    left: [LM.L_SHOULDER, LM.L_HIP, LM.L_KNEE],
    right: [LM.R_SHOULDER, LM.R_HIP, LM.R_KNEE],
  };
  const fL = 180 - angleAt(w[LM.L_SHOULDER], w[LM.L_HIP], w[LM.L_KNEE]);
  const fR = 180 - angleAt(w[LM.R_SHOULDER], w[LM.R_HIP], w[LM.R_KNEE]);
  const side = pickSide(ctx, fL, fR, img, need);
  if (!visibleAll(img, need[side], 0.4)) return { valid: false, reason: 'Turn slightly sideways so your hip and knee are in view' };
  const J = SIDE[side];
  const flex = side === 'left' ? fL : fR;
  const back = trunkBackDeg(w);
  const checks = [
    { key: 'march_lean_back', active: flex > 20 && back > p.tolerance, joints: TRUNK },
  ];
  return {
    valid: true, f: Math.max(0, flex), angle: Math.max(0, flex), side, checks, warnings: [],
    romJoints: [J.S, J.H, J.K], pivots: [J.H],
    metrics: { 'Hip flexion': flex, 'Lean back': Math.max(0, back) },
  };
}

/**
 * Engine thresholds expressed in "f" space (rises toward the peak for every exercise).
 */
export function phaseConfig(exerciseId, p) {
  switch (exerciseId) {
    case 'shoulder_abduction':
      return { restF: 30, startF: 38, peakF: p.targetAngle, hysteresis: 8, reversal: 12, minConcentricSec: 0, minEccentricSec: 0, romKey: 'abd_incomplete_rom', minAttemptF: 50 };
    case 'mini_squat':
      return { restF: 20, startF: 26, peakF: 180 - p.targetAngle, hysteresis: 6, reversal: 8, minConcentricSec: 0, minEccentricSec: 0, romKey: 'squat_shallow', minAttemptF: 32 };
    case 'elbow_flexion':
      return { restF: 30, startF: 38, peakF: 180 - p.targetAngle, hysteresis: 8, reversal: 14, minConcentricSec: 0.5, minEccentricSec: 0.45, romKey: 'curl_incomplete', tempoKey: 'curl_too_fast', minAttemptF: 60 };
    case 'shoulder_flexion':
      return { restF: 30, startF: 38, peakF: p.targetAngle, hysteresis: 8, reversal: 12, minConcentricSec: 0, minEccentricSec: 0, romKey: 'sflex_incomplete', minAttemptF: 50 };
    case 'hip_abduction':
      return { restF: 8, startF: 12, peakF: p.targetAngle, hysteresis: 4, reversal: 5, minConcentricSec: 0, minEccentricSec: 0, romKey: 'habd_incomplete', minAttemptF: 15 };
    case 'knee_extension':
      return { restF: 15, startF: 22, peakF: p.targetAngle - 90, hysteresis: 6, reversal: 10, minConcentricSec: 0.5, minEccentricSec: 0.45, romKey: 'kext_incomplete', tempoKey: 'kext_too_fast', minAttemptF: 40 };
    case 'sit_to_stand':
      return { restF: 20, startF: 28, peakF: p.targetAngle - 90, hysteresis: 6, reversal: 10, minConcentricSec: 0, minEccentricSec: 0, romKey: 'sts_incomplete', minAttemptF: 45 };
    case 'hip_flexion_march':
      return { restF: 15, startF: 22, peakF: p.targetAngle, hysteresis: 6, reversal: 8, minConcentricSec: 0.5, minEccentricSec: 0.45, romKey: 'march_incomplete', tempoKey: 'march_too_fast', minAttemptF: 35 };
    default:
      throw new Error(`Unknown exercise ${exerciseId}`);
  }
}

export const SKELETON = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
  [15, 17], [15, 19], [17, 19], [16, 18], [16, 20], [18, 20],
];
export const BODY_JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

// Synthetic 3D body model. Produces MediaPipe-compatible 33-landmark poses (world + image space)
// used by the animated reference guide and the classroom Simulation Mode.
const rad = (d) => (d * Math.PI) / 180;
const v = (x, y, z) => ({ x, y, z });
const add = (a, b) => v(a.x + b.x, a.y + b.y, a.z + b.z);
const scale = (a, s) => v(a.x * s, a.y * s, a.z * s);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
const norm = (a) => { const l = Math.sqrt(dot(a, a)) || 1; return scale(a, 1 / l); };
const comb = (a, ca, b, cb) => add(scale(a, ca), scale(b, cb));

const DIM = { shoulderHalf: 0.18, hipHalf: 0.1, torso: 0.5, upperArm: 0.3, forearm: 0.27, thigh: 0.43, shin: 0.42, ankleHalf: 0.12 };

/**
 * opts:
 *  kneeL, kneeR      interior knee angles (deg)
 *  valgus            0..1 medial knee collapse
 *  trunkForward      forward trunk lean (deg)
 *  trunkLateral      lateral lean toward +x (deg)
 *  armL / armR       { abd, flex, elbow } abduction (frontal), flexion (sagittal), elbow interior angle
 */
export function buildBody(opts = {}) {
  const o = {
    kneeL: 178, kneeR: 178, valgus: 0, trunkForward: 0, trunkLateral: 0,
    armL: { abd: 8, flex: 0, elbow: 172 }, armR: { abd: 8, flex: 0, elbow: 172 }, ...opts,
  };
  const P = new Array(33);
  const legs = {};
  [['L', 1, o.kneeL], ['R', -1, o.kneeR]].forEach(([s, sg, knee]) => {
    const phi = 180 - knee;
    const share = o.thighShare ?? 0.55;
    const phs = rad(phi * (1 - share));
    const pht = rad(phi * share);
    const ankle = v(sg * DIM.ankleHalf, 0.86, 0);
    let kneeP = add(ankle, scale(v(0, -Math.cos(phs), -Math.sin(phs)), DIM.shin));
    kneeP = v(kneeP.x - sg * o.valgus * 0.075, kneeP.y, kneeP.z);
    let hip = add(kneeP, scale(v(0, -Math.cos(pht), Math.sin(pht)), DIM.thigh));
    hip = v(sg * DIM.hipHalf, hip.y, hip.z);
    legs[s] = { ankle, knee: kneeP, hip };
  });
  // Legs driven from the hip down (open-chain: leg raises, seated knee extension)
  const topDown = [['L', 1, o.legL], ['R', -1, o.legR]].filter(([, , l]) => l);
  if (topDown.length) {
    const ref = topDown.length === 2 ? v(0, 0, 0) : (o.legL ? legs.R.hip : legs.L.hip);
    topDown.forEach(([s, sg, l]) => {
      const hip = v(sg * DIM.hipHalf, ref.y, ref.z);
      const abd = rad(l.abd || 0);
      const flex = rad(l.flex || 0);
      let d = comb(v(0, 1, 0), Math.cos(abd), v(sg, 0, 0), Math.sin(abd));
      d = norm(comb(d, Math.cos(flex), v(0, 0, -1), Math.sin(flex)));
      const kneeP = add(hip, scale(d, DIM.thigh));
      let bend = v(0, -d.z, d.y);
      if (dot(bend, bend) < 1e-6) bend = v(0, 0, 1);
      bend = norm(bend);
      const beta = rad(180 - (l.knee ?? 178));
      const sdir = norm(comb(d, Math.cos(beta), bend, Math.sin(beta)));
      legs[s] = { hip, knee: kneeP, ankle: add(kneeP, scale(sdir, DIM.shin)) };
    });
  }
  const hipC = scale(add(legs.L.hip, legs.R.hip), 0.5);
  const lam = rad(o.trunkForward);
  const mu = rad(o.trunkLateral);
  const up = norm(v(Math.sin(mu), -Math.cos(mu) * Math.cos(lam), -Math.cos(mu) * Math.sin(lam)));
  const right = norm(v(Math.cos(mu), Math.sin(mu), 0));
  const fwd = norm(v(0, Math.sin(lam), -Math.cos(lam)));
  const down = scale(up, -1);
  const shC = add(hipC, scale(up, DIM.torso));
  const sh = { L: add(shC, scale(right, DIM.shoulderHalf)), R: add(shC, scale(right, -DIM.shoulderHalf)) };

  const arms = {};
  [['L', 1, o.armL], ['R', -1, o.armR]].forEach(([s, sg, a]) => {
    const abd = rad(a.abd || 0);
    const flex = rad(a.flex || 0);
    const outward = scale(right, sg);
    let dir = comb(down, Math.cos(abd), outward, Math.sin(abd));
    dir = norm(comb(dir, Math.cos(flex), fwd, Math.sin(flex)));
    const elbow = add(sh[s], scale(dir, DIM.upperArm));
    const beta = rad(180 - (a.elbow ?? 172));
    let bend = comb(fwd, 1, dir, -dot(fwd, dir));
    if (dot(bend, bend) < 1e-6) bend = up;
    bend = norm(bend);
    const fdir = norm(comb(dir, Math.cos(beta), bend, Math.sin(beta)));
    const wrist = add(elbow, scale(fdir, DIM.forearm));
    arms[s] = { elbow, wrist, fdir };
  });

  const head = add(shC, scale(up, 0.2));
  P[0] = add(head, v(0, 0, -0.09));
  P[1] = add(P[0], v(0.025, -0.03, 0.01)); P[2] = add(P[0], v(0.035, -0.03, 0.01)); P[3] = add(P[0], v(0.045, -0.03, 0.015));
  P[4] = add(P[0], v(-0.025, -0.03, 0.01)); P[5] = add(P[0], v(-0.035, -0.03, 0.01)); P[6] = add(P[0], v(-0.045, -0.03, 0.015));
  P[7] = add(head, v(0.075, -0.01, 0.0)); P[8] = add(head, v(-0.075, -0.01, 0.0));
  P[9] = add(P[0], v(0.02, 0.035, 0.0)); P[10] = add(P[0], v(-0.02, 0.035, 0.0));
  P[11] = sh.L; P[12] = sh.R;
  P[13] = arms.L.elbow; P[14] = arms.R.elbow; P[15] = arms.L.wrist; P[16] = arms.R.wrist;
  const hand = (w, f, side) => [add(w, add(scale(f, 0.06), v(side * 0.02, 0, 0))), add(w, add(scale(f, 0.07), v(-side * 0.01, 0, -0.01))), add(w, add(scale(f, 0.04), v(-side * 0.025, 0, -0.02)))];
  const hl = hand(arms.L.wrist, arms.L.fdir, 1);
  const hr = hand(arms.R.wrist, arms.R.fdir, -1);
  P[17] = hl[0]; P[18] = hr[0]; P[19] = hl[1]; P[20] = hr[1]; P[21] = hl[2]; P[22] = hr[2];
  P[23] = legs.L.hip; P[24] = legs.R.hip; P[25] = legs.L.knee; P[26] = legs.R.knee; P[27] = legs.L.ankle; P[28] = legs.R.ankle;
  P[29] = add(legs.L.ankle, v(0, 0.04, 0.05)); P[30] = add(legs.R.ankle, v(0, 0.04, 0.05));
  P[31] = add(legs.L.ankle, v(0.01, 0.05, -0.13)); P[32] = add(legs.R.ankle, v(-0.01, 0.05, -0.13));

  // Re-centre on hip midpoint like MediaPipe world landmarks
  return P.map((p) => ({ x: p.x - hipC.x, y: p.y - hipC.y, z: p.z - hipC.z, visibility: 0.99 }));
}

/** Project world landmarks into normalized image coords with a yaw rotation for a 3/4 camera view. */
export function projectToImage(world, { yawDeg = 0, aspect = 4 / 3, zoom = 0.48, offsetY = 0.04 } = {}) {
  const y = rad(yawDeg);
  const c = Math.cos(y);
  const s = Math.sin(y);
  return world.map((p) => {
    const xr = p.x * c + p.z * s;
    const zr = -p.x * s + p.z * c;
    return { x: 0.5 + (xr * zoom) / aspect, y: 0.5 + offsetY + p.y * zoom, z: zr, visibility: p.visibility };
  });
}

/** Pose generator per exercise. t: progress 0 (rest) .. 1 (peak). distort: error flags. */
export function exercisePose(exerciseId, t, { side = 'right', distort = {}, peakScale = 1 } = {}) {
  const k = Math.max(0, Math.min(1, t)) * peakScale;
  const moving = side === 'left' ? 'armL' : 'armR';
  const other = side === 'left' ? 'armR' : 'armL';
  if (exerciseId === 'shoulder_abduction') {
    const abd = 6 + 86 * k;
    return buildBody({
      [moving]: { abd, flex: 4, elbow: distort.abd_bent_elbow ? 118 : 174 },
      [other]: { abd: 7, flex: 0, elbow: 172 },
      trunkLateral: distort.abd_trunk_lean ? (side === 'left' ? -1 : 1) * 20 * Math.min(1, k * 1.4) : 1.5 * k,
    });
  }
  if (exerciseId === 'mini_squat') {
    const knee = 178 - 58 * k;
    const lean = distort.squat_forward_lean ? 12 + 46 * k : 6 + 17 * k;
    const valgus = distort.squat_valgus ? Math.min(1, k * 1.3) : 0;
    return buildBody({
      kneeL: knee, kneeR: distort.squat_valgus ? knee + 4 * k : knee, valgus,
      trunkForward: lean,
      armL: { abd: 12, flex: 25 + 55 * k, elbow: 170 },
      armR: { abd: 12, flex: 25 + 55 * k, elbow: 170 },
    });
  }
  if (exerciseId === 'elbow_flexion') {
    const elbow = 168 - 126 * k;
    const drift = distort.curl_shoulder_drift ? 6 + 42 * k : 4;
    return buildBody({
      [moving]: { abd: 6, flex: drift, elbow },
      [other]: { abd: 7, flex: 0, elbow: 170 },
    });
  }
  if (exerciseId === 'shoulder_flexion') {
    return buildBody({
      [moving]: { abd: 4, flex: 6 + 104 * k, elbow: distort.sflex_bent_elbow ? 118 : 174 },
      [other]: { abd: 7, flex: 0, elbow: 172 },
      trunkForward: distort.sflex_lean_back ? -24 * k : 0,
    });
  }
  const legKey = side === 'left' ? 'legL' : 'legR';
  if (exerciseId === 'hip_abduction') {
    return buildBody({
      [legKey]: { abd: 2 + 40 * k, flex: 0, knee: distort.habd_knee_bent ? 132 : 177 },
      trunkLateral: distort.habd_trunk_lean ? (side === 'left' ? -1 : 1) * 20 * k : 0,
      armL: { abd: 14, flex: 0, elbow: 165 }, armR: { abd: 14, flex: 0, elbow: 165 },
    });
  }
  if (exerciseId === 'knee_extension') {
    const otherLeg = side === 'left' ? 'legR' : 'legL';
    return buildBody({
      [legKey]: { abd: 3, flex: 90, knee: Math.min(178, 90 + 82 * k) },
      [otherLeg]: { abd: 3, flex: 90, knee: 90 },
      trunkForward: distort.kext_lean_back ? -30 * k : 2,
      armL: { abd: 10, flex: 20, elbow: 120 }, armR: { abd: 10, flex: 20, elbow: 120 },
    });
  }
  if (exerciseId === 'sit_to_stand') {
    const knee = Math.min(178, 90 + 88 * k);
    const leanMax = distort.sts_trunk_flexion ? 72 : 40;
    const valgus = distort.sts_valgus ? Math.sin(Math.PI * Math.min(1, k)) : 0;
    return buildBody({
      kneeL: knee, kneeR: knee, valgus, thighShare: 1 - 0.45 * k,
      trunkForward: 8 + (leanMax - 8) * Math.sin(Math.PI * Math.min(1, k)),
      armL: { abd: 10, flex: 15 + 30 * Math.sin(Math.PI * k), elbow: 160 },
      armR: { abd: 10, flex: 15 + 30 * Math.sin(Math.PI * k), elbow: 160 },
    });
  }
  // hip_flexion_march
  return buildBody({
    [legKey]: { abd: 2, flex: 5 + 80 * k, knee: 178 - 88 * k },
    trunkForward: distort.march_lean_back ? -22 * k : 0,
    armL: { abd: 10, flex: 0, elbow: 165 }, armR: { abd: 10, flex: 0, elbow: 165 },
  });
}

export const VIEW_YAW = { shoulder_abduction: 0, mini_squat: -38, elbow_flexion: -32, shoulder_flexion: -62, hip_abduction: 0, knee_extension: -64, sit_to_stand: -55, hip_flexion_march: -45 };

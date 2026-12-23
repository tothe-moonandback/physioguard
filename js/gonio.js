// Goniometry lab for PT students: estimate or measure a joint angle, then compare with the AI reading.
// Figure mode needs no camera (a 3D body in a random pose); partner mode uses the webcam and a real goniometer.
import { store } from './store.js';
import { EXERCISES } from './exercises.js';
import { measure, SKELETON, LM } from './biomech.js';
import { exercisePose, projectToImage } from './figure.js';
import { loadPoseLandmarker, detect, startCamera, stopCamera } from './pose.js';
import { escapeHtml, icon, refreshIcons, toast, downloadFile, fmtDateTime, mulberry32 } from './utils.js';

// Clinical convention: 0° is the anatomical neutral position.
export const LAB_JOINTS = [
  { id: 'shoulder_abd', ex: 'shoulder_abduction', name: 'Shoulder abduction', yaw: 0, range: [0.15, 1.85], convert: (a) => a, tri: (s) => [s.E, s.S, s.H] },
  { id: 'shoulder_flex', ex: 'shoulder_flexion', name: 'Shoulder flexion', yaw: -90, range: [0.15, 1.6], convert: (a) => a, tri: (s) => [s.E, s.S, s.H] },
  { id: 'elbow_flex', ex: 'elbow_flexion', name: 'Elbow flexion', yaw: -90, range: [0.1, 1.05], convert: (a) => 180 - a, tri: (s) => [s.S, s.E, s.W] },
  { id: 'hip_abd', ex: 'hip_abduction', name: 'Hip abduction', yaw: 0, range: [0.1, 1.1], convert: (a) => a, tri: (s) => [s.K, s.H, null] },
  { id: 'hip_flex', ex: 'hip_flexion_march', name: 'Hip flexion', yaw: -90, range: [0.1, 1.3], convert: (a) => a, tri: (s) => [s.S, s.H, s.K] },
  { id: 'knee_flex', ex: 'mini_squat', name: 'Knee flexion (standing)', yaw: -90, range: [0.15, 1.5], convert: (a) => 180 - a, tri: (s) => [s.H, s.K, s.A] },
  { id: 'knee_flex_sit', ex: 'knee_extension', name: 'Knee flexion (seated)', yaw: -90, range: [0, 1], convert: (a) => 180 - a, tri: (s) => [s.H, s.K, s.A] },
];
const SIDES = {
  left: { S: LM.L_SHOULDER, E: LM.L_ELBOW, W: LM.L_WRIST, H: LM.L_HIP, K: LM.L_KNEE, A: LM.L_ANKLE },
  right: { S: LM.R_SHOULDER, E: LM.R_ELBOW, W: LM.R_WRIST, H: LM.R_HIP, K: LM.R_KNEE, A: LM.R_ANKLE },
};

let mode = 'figure';
let jointId = 'elbow_flex';
let student = '';
let trial = null;
let live = null;
const rng = mulberry32(Date.now() % 100000);

export function destroyLab() {
  if (live) { live.stop(); live = null; }
}

export function labStats(rows) {
  if (!rows.length) return { n: 0, mae: null, within5: null, within10: null };
  const errs = rows.map((r) => Math.abs(r.student - r.ai));
  return {
    n: rows.length,
    mae: Math.round((errs.reduce((a, b) => a + b, 0) / errs.length) * 10) / 10,
    within5: Math.round((errs.filter((e) => e <= 5).length / errs.length) * 100),
    within10: Math.round((errs.filter((e) => e <= 10).length / errs.length) * 100),
  };
}

function newFigureTrial() {
  const j = LAB_JOINTS.find((x) => x.id === jointId);
  const side = rng() < 0.5 ? 'left' : 'right';
  const k = j.range[0] + rng() * (j.range[1] - j.range[0]);
  const world = exercisePose(j.ex, 1, { side, peakScale: k });
  const params = { ...EXERCISES[j.ex].defaults };
  const m = measure(j.ex, world, world, params, { preferredSide: side });
  const jitter = rng() * 16 - 8;
  const yaw = j.yaw === 0 ? jitter : (side === 'left' ? 90 : -90) + jitter;
  trial = { joint: j, side, world, yaw, ai: Math.round(j.convert(m.angle)), revealed: false, studentValue: null };
}

export function renderLab(body) {
  destroyLab();
  const rows = store.getRecords('gonioTrials');
  const st = labStats(rows);
  const byStudent = {};
  rows.forEach((r) => { (byStudent[r.studentName || 'Unnamed'] = byStudent[r.studentName || 'Unnamed'] || []).push(r); });
  const board = Object.entries(byStudent).map(([name, rs]) => ({ name, ...labStats(rs) })).filter((x) => x.n >= 3).sort((a, b) => a.mae - b.mae).slice(0, 6);
  const byJoint = LAB_JOINTS.map((j) => ({ j, ...labStats(rows.filter((r) => r.joint === j.id)) })).filter((x) => x.n);
  if (mode === 'figure' && (!trial || trial.joint.id !== jointId)) newFigureTrial();
  body.innerHTML = `
    <div class="kpi-strip mb-5" style="--n:4">
      <div class="kpi"><div class="kpi-label">Trials logged</div><div class="kpi-value">${st.n}</div></div>
      <div class="kpi"><div class="kpi-label">Mean absolute error</div><div class="kpi-value">${st.mae ?? '-'}${st.mae !== null ? '°' : ''}</div></div>
      <div class="kpi"><div class="kpi-label">Within 5° of the AI</div><div class="kpi-value">${st.within5 ?? '-'}${st.within5 !== null ? '%' : ''}</div></div>
      <div class="kpi"><div class="kpi-label">Within 10°</div><div class="kpi-value">${st.within10 ?? '-'}${st.within10 !== null ? '%' : ''}</div></div>
    </div>
    <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div>
        <div class="flex flex-wrap gap-3 items-center mb-3">
          <div class="tabs pills"><button class="tab ${mode === 'figure' ? 'active' : ''}" data-mode="figure">${icon('person-standing')} Estimate on a figure</button><button class="tab ${mode === 'live' ? 'active' : ''}" data-mode="live">${icon('camera')} Measure a partner</button></div>
          <select class="select" style="width:auto" data-joint>${LAB_JOINTS.map((j) => `<option value="${j.id}" ${j.id === jointId ? 'selected' : ''}>${escapeHtml(j.name)}</option>`).join('')}</select>
          <input class="input" style="width:180px" data-student placeholder="Student name" value="${escapeHtml(student)}" aria-label="Student name" />
        </div>
        <div class="stage lab-stage" data-stage>
          ${mode === 'live' ? '<video playsinline muted></video>' : ''}
          <canvas class="overlay" ${mode === 'figure' ? 'style="transform:none"' : ''}></canvas>
          <div class="stage-hud"><span class="hud-chip">${icon('ruler')} ${escapeHtml(LAB_JOINTS.find((j) => j.id === jointId).name)}${mode === 'figure' && trial ? `, ${trial.side} side` : ''}</span><span class="hud-chip" data-ai-chip hidden></span></div>
          ${mode === 'live' ? `<div class="stage-overlay" data-ov><div class="max-w-md"><div class="romcam-ask">Position your partner, place your goniometer, then freeze the AI reading</div><p class="opacity-80 text-sm mt-2 mb-4">Side-on to the camera for flexion, facing it for abduction.</p><button class="btn btn-tape" data-cam>${icon('camera')} Open camera</button><div class="text-xs opacity-70 mt-3" data-err></div></div></div>` : ''}
        </div>
        <form class="lab-answer mt-4" data-answer>
          <label class="label" for="lab-v">${mode === 'figure' ? 'Your estimate' : 'Your goniometer reading'} (degrees, 0 = neutral)</label>
          <div class="flex flex-wrap gap-2 items-center mt-1">
            <input id="lab-v" class="input num" style="width:130px;font-size:28px;padding:6px 12px" type="number" min="0" max="200" step="1" data-v ${trial?.revealed ? 'disabled' : ''} value="${trial?.studentValue ?? ''}" />
            ${mode === 'live' ? `<button type="button" class="btn btn-dark" data-freeze ${live ? '' : 'disabled'}>${icon('snowflake')} Freeze AI reading</button>` : ''}
            <button class="btn btn-primary" type="submit" ${trial?.revealed ? 'disabled' : ''}>${icon('eye')} ${mode === 'figure' ? 'Reveal' : 'Compare'}</button>
            ${mode === 'figure' ? `<button type="button" class="btn btn-ghost" data-next>${icon('shuffle')} New pose</button>` : ''}
          </div>
          <div data-verdict class="mt-3"></div>
        </form>
      </div>
      <div class="flex flex-col gap-4">
        <div class="card card-pad">
          <h3 class="card-title mb-2">${icon('trophy')} Most accurate students</h3>
          <div class="card-sub mb-2">At least 3 trials, lowest mean error first</div>
          ${board.length ? board.map((b, i) => `<div class="err-row"><span><b class="num" style="font-size:18px;color:${i === 0 ? 'var(--yellow-ink)' : 'var(--ink)'}">${i + 1}</b>&nbsp; ${escapeHtml(b.name)} <span class="muted text-sm">${b.n} trials</span></span><b class="num" style="font-size:22px">${b.mae}°</b></div>`).join('') : '<div class="text-sm muted">No one has 3 trials yet.</div>'}
        </div>
        <div class="card card-pad">
          <h3 class="card-title mb-2">${icon('bar-chart-3')} Error by joint</h3>
          ${byJoint.length ? byJoint.map((x) => `<div class="err-row"><span>${escapeHtml(x.j.name)} <span class="muted text-sm">${x.n}</span></span><span>${x.mae}°, ${x.within5}% within 5°</span></div>`).join('') : '<div class="text-sm muted">No trials yet.</div>'}
          <div class="flex gap-2 mt-3"><button class="btn btn-ghost btn-sm" data-csv ${rows.length ? '' : 'disabled'}>${icon('download')} Export CSV</button></div>
        </div>
        <div class="side-note text-sm">Tip: align the goniometer axis with the joint centre, the fixed arm with the stable segment and the moving arm with the moving segment. Read at eye level.</div>
      </div>
    </div>`;
  refreshIcons(body);
  const canvas = body.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const size = () => { const r = canvas.getBoundingClientRect(); const d = Math.min(2, devicePixelRatio || 1); canvas.width = Math.max(10, r.width * d); canvas.height = Math.max(10, r.height * d); };
  size();
  if (mode === 'figure') drawFigure(ctx, canvas);

  body.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; trial = null; renderLab(body); }));
  body.querySelector('[data-joint]').addEventListener('change', (e) => { jointId = e.target.value; trial = null; renderLab(body); });
  body.querySelector('[data-student]').addEventListener('input', (e) => { student = e.target.value; });
  const next = body.querySelector('[data-next]');
  if (next) next.addEventListener('click', () => { newFigureTrial(); renderLab(body); });
  body.querySelector('[data-csv]').addEventListener('click', () => {
    const csv = [['date', 'student', 'joint', 'mode', 'student_deg', 'ai_deg', 'abs_error'], ...rows.map((r) => [r.date, r.studentName || '', r.joint, r.mode, r.student, r.ai, Math.abs(r.student - r.ai)])].map((r) => r.join(',')).join('\n');
    downloadFile(`gonio_lab_${new Date().toISOString().slice(0, 10)}.csv`, csv);
  });

  if (mode === 'live') setupLive(body, canvas, ctx);

  body.querySelector('[data-answer]').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = Number(body.querySelector('[data-v]').value);
    if (body.querySelector('[data-v]').value === '' || !Number.isFinite(v)) { toast('Enter your reading in degrees', 'warning'); return; }
    if (mode === 'live' && (!trial || trial.ai === null)) { toast('Freeze the AI reading first', 'warning'); return; }
    trial.studentValue = Math.round(v);
    trial.revealed = true;
    const err = Math.abs(trial.studentValue - trial.ai);
    const tone = err <= 5 ? 'ok' : err <= 10 ? 'warn' : 'bad';
    const msg = err <= 5 ? 'Excellent, within 5°.' : err <= 10 ? 'Close. Clinically acceptable range is usually within 5° to 10°.' : 'More than 10° off. Re-check the joint axis and the arm alignment.';
    const rec = { studentName: student.trim(), joint: trial.joint.id, mode, student: trial.studentValue, ai: trial.ai };
    body.querySelector('[data-verdict]').innerHTML = `<div class="lab-verdict ${tone}"><div><div class="text-sm muted">AI reading</div><div class="num" style="font-size:44px;line-height:1">${trial.ai}°</div></div><div><div class="text-sm muted">You</div><div class="num" style="font-size:44px;line-height:1">${trial.studentValue}°</div></div><div><div class="text-sm muted">Difference</div><div class="num" style="font-size:44px;line-height:1">${err}°</div></div><div class="text-sm" style="flex-basis:100%">${escapeHtml(msg)}</div></div>`;
    if (mode === 'figure') drawFigure(ctx, canvas);
    store.addRecord('gonioTrials', rec);
  });
}

function setupLive(body, canvas, ctx) {
  const video = body.querySelector('video');
  let raf = 0;
  let lastT = -1;
  let current = null;
  live = { stop: () => { cancelAnimationFrame(raf); stopCamera(video); } };
  body.querySelector('[data-cam]').addEventListener('click', async () => {
    try {
      await loadPoseLandmarker(() => {});
      await startCamera(video);
      body.querySelector('[data-ov]').hidden = true;
      body.querySelector('[data-freeze]').disabled = false;
      const j = LAB_JOINTS.find((x) => x.id === jointId);
      const loop = () => {
        raf = requestAnimationFrame(loop);
        if (video.readyState < 2 || video.currentTime === lastT) return;
        lastT = video.currentTime;
        const now = performance.now();
        let res = null;
        try { res = detect(video, now); } catch (e) { console.error(e); }
        const img = res?.landmarks?.[0];
        const world = res?.worldLandmarks?.[0];
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!img || !world) { current = null; return; }
        const m = measure(j.ex, world, img, { ...EXERCISES[j.ex].defaults }, {});
        drawSkeleton(ctx, img, canvas.width, canvas.height, m.valid ? j.tri(SIDES[m.side === 'left' ? 'left' : 'right']) : null);
        if (m.valid) {
          current = Math.round(j.convert(m.angle));
          const chip = body.querySelector('[data-ai-chip]');
          chip.hidden = false;
          chip.textContent = `AI ${current}°`;
        }
      };
      loop();
    } catch (err) {
      body.querySelector('[data-err]').textContent = err.message;
    }
  });
  body.querySelector('[data-freeze]').addEventListener('click', () => {
    if (current === null) { toast('No joint in view yet', 'warning'); return; }
    trial = { joint: LAB_JOINTS.find((x) => x.id === jointId), ai: current, revealed: false };
    cancelAnimationFrame(raf);
    toast(`AI reading frozen. Enter your goniometer value.`, 'info');
    body.querySelector('[data-ai-chip]').textContent = 'AI reading frozen (hidden until you compare)';
  });
}

function drawSkeleton(ctx, img, W, H, tri) {
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(3, W / 170);
  ctx.strokeStyle = '#5FD39B';
  SKELETON.forEach(([a, b]) => {
    if ((img[a].visibility ?? 1) < 0.35 || (img[b].visibility ?? 1) < 0.35) return;
    ctx.beginPath(); ctx.moveTo(img[a].x * W, img[a].y * H); ctx.lineTo(img[b].x * W, img[b].y * H); ctx.stroke();
  });
  if (tri) {
    ctx.strokeStyle = '#F5C518';
    ctx.lineWidth *= 1.6;
    const [a, v, b] = tri;
    [a, b].filter((x) => x !== null).forEach((x) => { ctx.beginPath(); ctx.moveTo(img[v].x * W, img[v].y * H); ctx.lineTo(img[x].x * W, img[x].y * H); ctx.stroke(); });
  }
}

function drawFigure(ctx, canvas) {
  if (!trial) return;
  const W = canvas.width;
  const H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const css = getComputedStyle(document.documentElement);
  const cv = (n, f) => css.getPropertyValue(n).trim() || f;
  ctx.fillStyle = cv('--sheet-2', '#F3F6F1');
  ctx.fillRect(0, 0, W, H);
  // project, then fit the whole body inside the canvas with a margin (keeps true proportions)
  const raw = projectToImage(trial.world, { yawDeg: trial.yaw, aspect: 1, zoom: 1, offsetY: 0 });
  const xs = raw.map((p) => p.x);
  const ys = raw.map((p) => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys) - 0.12, maxY = Math.max(...ys);
  const k = Math.min((W * 0.8) / Math.max(0.01, maxX - minX), (H * 0.86) / Math.max(0.01, maxY - minY));
  const ox = (W - (maxX - minX) * k) / 2;
  const oy = (H - (maxY - minY) * k) / 2;
  const img = raw.map((p) => ({ ...p, x: (ox + (p.x - minX) * k) / W, y: (oy + (p.y - minY) * k) / H }));
  const S = SIDES[trial.side];
  const tri = trial.joint.tri(S);
  const hot = new Set(tri.filter((x) => x !== null));
  // the elbow-shoulder-hip and shoulder-hip-knee angles use the trunk side line as the fixed arm
  ctx.lineCap = 'round';
  const lw = Math.max(5, W / 90);
  const seg = (a, b, on) => {
    ctx.strokeStyle = on ? cv('--pine-3', '#2B6A5C') : cv('--line-strong', '#C6D0C2');
    ctx.lineWidth = on ? lw * 1.3 : lw;
    ctx.beginPath(); ctx.moveTo(img[a].x * W, img[a].y * H); ctx.lineTo(img[b].x * W, img[b].y * H); ctx.stroke();
  };
  SKELETON.filter(([a, b]) => !(hot.has(a) && hot.has(b))).forEach(([a, b]) => seg(a, b, false));
  SKELETON.filter(([a, b]) => hot.has(a) && hot.has(b)).forEach(([a, b]) => seg(a, b, true));
  if (tri[0] !== null && tri[2] !== null && !SKELETON.some(([a, b]) => (a === tri[0] && b === tri[1]) || (b === tri[0] && a === tri[1]))) seg(tri[0], tri[1], true);
  // head
  const nose = img[0];
  ctx.fillStyle = cv('--line-strong', '#C6D0C2');
  ctx.beginPath(); ctx.arc(nose.x * W, nose.y * H - lw, lw * 3.2, 0, Math.PI * 2); ctx.fill();
  const v = img[tri[1]];
  ctx.fillStyle = cv('--ink', '#0F3D35');
  ctx.beginPath(); ctx.arc(v.x * W, v.y * H, lw * 0.9, 0, Math.PI * 2); ctx.fill();
  if (trial.revealed) {
    ctx.fillStyle = cv('--yellow-ink', '#B08600');
    ctx.font = `800 ${Math.round(W / 14)}px "Alexandria", sans-serif`;
    ctx.fillText(`${trial.ai}°`, v.x * W + lw * 2.5, v.y * H - lw * 1.5);
  }
}

export function gonioTrialsFor(name) {
  return store.getRecords('gonioTrials').filter((r) => (r.studentName || '') === name);
}

export function lastTrialDate() {
  const r = store.getRecords('gonioTrials');
  return r.length ? fmtDateTime(r[r.length - 1].date) : null;
}

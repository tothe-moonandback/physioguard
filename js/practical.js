// Practical exam for PT students: read the case, place a goniometer on the patient, read the dial, say what it
// means and what to do next. The app marks every step out of 10 against the body landmarks.
// The patient is a drawn figure, or a classmate in front of the camera (the picture is frozen, never saved).
import { store } from './store.js';
import { buildBody, projectToImage } from './figure.js';
import { personSvg, fitPoses } from './person.js';
import { unpackPose, packPose } from './capture.js';
import { loadPoseLandmarker, detect, startCamera, stopCamera } from './pose.js';
import { escapeHtml, icon, refreshIcons, toast, downloadFile, toCsv, fmtDateTime } from './utils.js';

const W = 640; const H = 560;
const STATION_SEC = 180;
const STATIONS = 3;
const deg = (r) => (r * 180) / Math.PI;
const norm = (d) => ((d % 360) + 540) % 360 - 180;
const SIDE = { left: { S: 11, E: 13, W: 15, H: 23, K: 25 , A: 27, O: 24 }, right: { S: 12, E: 14, W: 16, H: 24, K: 26, A: 28, O: 23 } };
const rest = { abd: 7, flex: 0, elbow: 172 };
const arms = (side, a) => (side === 'left' ? { armL: a, armR: rest } : { armR: a, armL: rest });
const legs = (side, a, b) => (side === 'left' ? { legL: a, ...(b ? { legR: b } : {}) } : { legR: a, ...(b ? { legL: b } : {}) });

/**
 * Textbook goniometer placement per joint. axis = landmark, fixed / moving = direction of each arm,
 * read = clinical reading (0 = neutral) from the arm-to-arm angle on the dial.
 */
export const JOINTS = {
  shoulder_abd: { name: 'Shoulder abduction', view: 'front', limitedBelow: 150, normal: 180, axis: 'S', fixed: 'trunk', moving: 'E', read: (a) => a, tips: ['front of the acromion', 'parallel to the sternum', 'along the humerus'], pose: (d, s) => arms(s, { abd: d, flex: 3, elbow: 174 }) },
  shoulder_flex: { name: 'Shoulder flexion', view: 'side', limitedBelow: 150, normal: 180, axis: 'S', fixed: 'trunk', moving: 'E', read: (a) => a, tips: ['side of the acromion', 'along the mid-axillary line of the trunk', 'along the humerus to the lateral epicondyle'], pose: (d, s) => arms(s, { abd: 4, flex: d, elbow: 174 }) },
  elbow_flex: { name: 'Elbow flexion', view: 'side', limitedBelow: 130, normal: 150, axis: 'E', fixed: 'S', moving: 'W', read: (a) => 180 - a, tips: ['lateral epicondyle of the humerus', 'up the humerus to the acromion', 'along the radius to the styloid'], pose: (d, s) => arms(s, { abd: 6, flex: 12, elbow: 180 - d }) },
  knee_flex: { name: 'Knee flexion', view: 'side', limitedBelow: 120, normal: 135, axis: 'K', fixed: 'H', moving: 'A', read: (a) => 180 - a, tips: ['lateral epicondyle of the femur', 'up the femur to the greater trochanter', 'along the fibula to the lateral malleolus'], pose: (d, s) => ({ ...legs(s, { abd: 3, flex: 88, knee: 180 - d }, { abd: 3, flex: 88, knee: 92 }), armL: { abd: 8, flex: 8, elbow: 165 }, armR: { abd: 8, flex: 8, elbow: 165 } }), chair: true },
  hip_abd: { name: 'Hip abduction', view: 'front', limitedBelow: 30, normal: 45, axis: 'H', fixed: 'O', moving: 'K', read: (a) => a - 90, tips: ['ASIS of the side you measure', 'across to the other ASIS', 'down the femur to the middle of the patella'], pose: (d, s) => ({ ...legs(s, { abd: d, flex: 0, knee: 178 }), armL: { abd: 16, flex: 0, elbow: 165 }, armR: { abd: 16, flex: 0, elbow: 165 } }) },
  hip_flex: { name: 'Hip flexion', view: 'side', limitedBelow: 100, normal: 120, axis: 'H', fixed: 'trunkUp', moving: 'K', read: (a) => 180 - a, tips: ['greater trochanter', 'up the midline of the trunk', 'along the femur to the lateral epicondyle'], pose: (d, s) => ({ ...legs(s, { abd: 2, flex: d, knee: 80 }), armL: { abd: 10, flex: -8, elbow: 165 }, armR: { abd: 10, flex: -8, elbow: 165 } }) },
};

export const STATION_CASES = [
  { id: 'p1', joint: 'shoulder_abd', side: 'right', angle: 95, who: 'Mona, 48, teacher', story: 'Type 2 diabetes. Her right shoulder has been getting stiffer for four months. She cannot reach a shelf or fasten her clothes behind her back. She lifts her arm to the side as far as it goes.',
    next: { options: ['Compare passive range and external rotation on both sides', 'Start heavy overhead presses', 'Put the arm in a sling for a month'], correct: 0, why: 'In a frozen shoulder passive range is lost too, and external rotation usually goes first. Testing it separates a stiff joint from a weak or painful one.' } },
  { id: 'p2', joint: 'elbow_flex', side: 'right', angle: 108, who: 'Youssef, 61, retired driver', story: 'Distal humerus fracture. The cast came off four weeks ago and he cannot bring food to his mouth with that hand. He bends his elbow as far as he can.',
    next: { options: ['Push the elbow hard into full flexion', 'Check the end-feel, then gentle active range within comfort', 'Wait another month before moving it'], correct: 1, why: 'Forceful stretching of a stiff elbow after a fracture can make it worse. Frequent, comfortable active movement comes first.' } },
  { id: 'p3', joint: 'knee_flex', side: 'left', angle: 96, who: 'Hagar, 67, grandmother of five', story: 'Left total knee replacement three weeks ago. Getting up from a low sofa is hard. Seated, she slides her heel back under the chair as far as it goes.',
    next: { options: ['Tell her the knee is as good as it will get', 'Send her home with no exercises', 'Check the calf for pain, heat and swelling, then carry on with range work'], correct: 2, why: 'Clots are a real risk in the weeks after knee replacement, so the calf check comes first. Range is still expected to improve.' } },
  { id: 'p4', joint: 'hip_abd', side: 'right', angle: 23, who: 'Ali, 60, shop owner', story: 'Groin pain and morning stiffness in the right hip for a year. Getting into a microbus is the worst part. Standing and holding a rail, he lifts his leg out to the side.',
    next: { options: ['Steady the pelvis and measure again before you write it down', 'Add the trunk lean to the hip reading', 'Measure only the good side'], correct: 0, why: 'Hitching the pelvis or leaning away makes hip abduction look bigger than it is. Fix the pelvis so you measure the hip and not the back.' } },
  { id: 'p5', joint: 'hip_flex', side: 'left', angle: 116, who: 'Dina, 22, footballer', story: 'Left thigh strain eight weeks ago, no pain now. She wants to play on Friday. Standing, she pulls her knee up toward her chest.',
    next: { options: ['Clear her to play from this one number', 'Compare with the other side and test strength and sprinting first', 'Ban sport for six months'], correct: 1, why: 'Full range is only one part of return to sport. Strength, side-to-side comparison and sport-specific tests matter more.' } },
  { id: 'p6', joint: 'shoulder_flex', side: 'right', angle: 166, who: 'Tarek, 30, swimmer', story: 'Right shoulder ache after long training days, none at rest. He lifts his arm forward and up as far as it goes.',
    next: { options: ['Stretch the shoulder until it goes past 200°', 'Stop all exercise', 'Record it as full, then look at strength and training load'], correct: 2, why: 'His range is fine, so stiffness is not the problem. Pain that follows load points you to strength and how much he trains.' } },
];
const MOVES = Object.values(JOINTS).map((j) => j.name);

/** Truth from the landmarks: where the axis goes, both arm directions, and the reading. */
export function geometry(jointId, pts, side) {
  const j = JOINTS[jointId]; const s = SIDE[side];
  const axis = pts[s[j.axis]];
  const m = (a, b) => ({ x: (pts[a].x + pts[b].x) / 2, y: (pts[a].y + pts[b].y) / 2 });
  const sh = m(11, 12); const hp = m(23, 24);
  const dirTo = (q) => deg(Math.atan2(q.y - axis.y, q.x - axis.x));
  const trunk = deg(Math.atan2(hp.y - sh.y, hp.x - sh.x));
  const fixed = j.fixed === 'trunk' ? trunk : j.fixed === 'trunkUp' ? trunk + 180 : dirTo(pts[s[j.fixed]]);
  const moving = dirTo(pts[s[j.moving]]);
  const d = (a, b) => Math.hypot(pts[a].x - pts[b].x, pts[a].y - pts[b].y);
  const unit = Math.max(Math.hypot(sh.x - hp.x, sh.y - hp.y) / 0.5, d(23, 25) / 0.43, d(24, 26) / 0.43) || 1;
  return { axis: { x: axis.x, y: axis.y }, fixed, moving, unit, reading: Math.round(j.read(Math.abs(norm(moving - fixed)))) };
}

/** Marks one station out of 10. Pure, so it can be tested without a page. */
export function markStation({ jointId, truth, gon, move, reading, finding, next }, kase) {
  const j = JOINTS[jointId];
  const off = Math.hypot(gon.x - truth.axis.x, gon.y - truth.axis.y) / truth.unit;
  const fe = Math.abs(norm(gon.f - truth.fixed)); const me = Math.abs(norm(gon.m - truth.moving));
  const swapped = fe > 20 && me > 20 && Math.abs(norm(gon.f - truth.moving)) < 12 && Math.abs(norm(gon.m - truth.fixed)) < 12;
  const own = Math.round(j.read(Math.abs(norm(gon.m - gon.f))));
  const has = reading !== null && reading !== undefined && Number.isFinite(reading);
  const err = has ? Math.abs(reading - truth.reading) : null;
  const trueFinding = truth.reading < j.limitedBelow ? 'limited' : 'normal';
  const items = [
    { k: 'Movement', max: 1, got: move === j.name ? 1 : 0, note: move === j.name ? `${j.name}.` : `The case asks for ${j.name.toLowerCase()}.` },
    { k: 'Axis', max: 2, got: off <= 0.05 ? 2 : off <= 0.1 ? 1 : 0, note: off <= 0.05 ? 'On the joint.' : `${off > 0.3 ? 'Not on the joint yet.' : `About ${Math.max(1, Math.round(off * 100))} cm off.`} It goes on the ${j.tips[0]}.` },
    { k: 'Fixed arm', max: 1, got: fe <= 7 ? 1 : 0, note: fe <= 7 ? 'Lined up.' : swapped ? 'You swapped the two arms. The fixed arm stays with the part that does not move.' : `${Math.round(fe)}° out. It runs ${j.tips[1]}.` },
    { k: 'Moving arm', max: 1, got: me <= 7 ? 1 : 0, note: me <= 7 ? 'Lined up.' : swapped ? 'Swapped with the fixed arm.' : `${Math.round(me)}° out. It runs ${j.tips[2]}.` },
    { k: 'Reading', max: 2, got: !has ? 0 : err <= 5 ? 2 : err <= 10 ? 1 : 0, note: !has ? 'No reading written.' : err <= 5 ? `You wrote ${reading}°, the app reads ${truth.reading}°.` : Math.abs(reading - own) > 6 ? `You wrote ${reading}°, but your own goniometer shows ${own}°. Correct reading: ${truth.reading}°. Count from neutral, not from the raw dial.` : `You wrote ${reading}°, the app reads ${truth.reading}°. The placement moved your number.` },
    { k: 'What it means', max: 1, got: finding === trueFinding ? 1 : 0, note: `${truth.reading}° ${trueFinding === 'limited' ? 'is limited' : 'is a working full range'}. Textbook full range is about ${j.normal}°.` },
    { k: 'Next step', max: 2, got: next === kase.next.correct ? 2 : 0, note: kase.next.why },
  ];
  return { items, score: items.reduce((a, i) => a + i.got, 0), own };
}

let st = null; // { mode, queue, i, source, answers, gon, truth, pts, photo, results, t0 }
let student = '';
let source = 'figure';
let live = null;
let tick = null;

export function destroyPractical() {
  if (live) { live.stop(); live = null; }
  clearInterval(tick); tick = null;
}

const kaseOf = () => STATION_CASES.find((c) => c.id === st.queue[st.i]);

export function renderPractical(body) {
  destroyPractical();
  if (!st) renderHome(body);
  else if (st.i >= st.queue.length) renderExamResult(body);
  else renderStation(body);
}

function renderHome(body) {
  const rows = store.getRecords('practicals');
  const by = {};
  rows.forEach((r) => { const k = r.student || 'No name'; (by[k] = by[k] || []).push(r); });
  const best = {};
  rows.forEach((r) => { best[r.caseId] = Math.max(best[r.caseId] ?? 0, r.score); });
  const weak = (rs) => {
    const lost = {};
    rs.forEach((r) => (r.items || []).forEach(([k, got, max]) => { lost[k] = (lost[k] || 0) + (max - got) / max; }));
    const top = Object.entries(lost).sort((a, b) => b[1] - a[1])[0];
    return top && top[1] > 0 ? top[0] : 'Nothing yet';
  };
  body.innerHTML = `
    <div class="pr-start">
      <div class="field"><label class="label" for="pr-name">Student name</label><input id="pr-name" class="input" data-student value="${escapeHtml(student)}" autocomplete="off" placeholder="Written on the mark sheet" /></div>
      <fieldset class="pr-src"><legend class="label">Patient</legend>
        <label class="check"><input type="radio" name="src" value="figure" ${source === 'figure' ? 'checked' : ''}/> Drawn patient</label>
        <label class="check"><input type="radio" name="src" value="camera" ${source === 'camera' ? 'checked' : ''}/> A classmate on camera</label>
      </fieldset>
      <button class="btn btn-primary btn-lg" data-exam>${icon('timer')} Start the exam</button>
      <p class="muted">${STATIONS} random stations, ${STATION_SEC / 60} minutes each, marks at the end. Or practise one case below with feedback straight away.</p>
    </div>
    <ol class="file-list">
      ${STATION_CASES.map((c) => `<li><button data-case="${c.id}"><span class="fl-t">${escapeHtml(c.who)}</span><span class="fl-d">${escapeHtml(c.story)}</span><span class="fl-m">${best[c.id] !== undefined ? `Best ${best[c.id]}/10` : 'Not tried'}</span></button></li>`).join('')}
    </ol>
    <div class="pr-class">
      <div class="plan-head"><h2 class="h2">Class record</h2><button class="btn btn-ghost btn-sm" data-csv ${rows.length ? '' : 'disabled'}>${icon('download')} CSV</button></div>
      ${rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Student</th><th class="num">Stations</th><th class="num">Average</th><th>Loses most marks on</th><th>Last one</th></tr></thead><tbody>${Object.entries(by).map(([n, rs]) => `<tr><td class="font-medium">${escapeHtml(n)}</td><td class="num">${rs.length}</td><td class="num">${(rs.reduce((a, r) => a + r.score, 0) / rs.length).toFixed(1)}/10</td><td>${weak(rs)}</td><td>${fmtDateTime(rs[rs.length - 1].date)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No marks yet. Every marked station is kept here with the student name.</p>'}
    </div>`;
  refreshIcons(body);
  body.querySelector('[data-student]').addEventListener('input', (e) => { student = e.target.value; });
  body.querySelectorAll('[name="src"]').forEach((r) => r.addEventListener('change', () => { source = r.value; }));
  const begin = (mode, queue) => { st = { mode, queue, i: 0, results: [] }; newStation(); renderPractical(body); window.scrollTo({ top: 0 }); };
  body.querySelector('[data-exam]').addEventListener('click', () => {
    if (!student.trim()) { toast('Write the student name first, the marks are saved under it', 'warning'); body.querySelector('[data-student]').focus(); return; }
    begin('exam', STATION_CASES.map((c) => [Math.random(), c.id]).sort((a, b) => a[0] - b[0]).slice(0, STATIONS).map((x) => x[1]));
  });
  body.querySelectorAll('[data-case]').forEach((b) => b.addEventListener('click', () => begin('practice', [b.dataset.case])));
  body.querySelector('[data-csv]').addEventListener('click', () => downloadFile(`practical_marks_${new Date().toISOString().slice(0, 10)}.csv`, `\ufeff${toCsv(rows, [
    { label: 'date', key: 'date' }, { label: 'student', key: 'student' }, { label: 'case', key: 'caseId' }, { label: 'joint', key: 'joint' }, { label: 'patient', key: 'source' }, { label: 'mode', key: 'mode' }, { label: 'score_of_10', key: 'score' }, { label: 'student_deg', key: 'reading' }, { label: 'app_deg', key: 'truth' }, { label: 'seconds', key: 'secs' }])}`));
}

function figureFor(c) {
  const j = JOINTS[c.joint];
  const world = buildBody(j.pose(c.angle, c.side));
  const yaw = (j.view === 'side' ? (c.side === 'left' ? 90 : -90) : 0) + (Math.random() * 6 - 3);
  const raw = projectToImage(world, { yawDeg: yaw, aspect: 1, zoom: 1, offsetY: 0 });
  return fitPoses([raw], W, H, 34).sets[0];
}

function newStation() {
  const c = kaseOf();
  st.answers = { move: null, reading: null, finding: null, next: null };
  st.gon = { x: W * 0.16, y: H * 0.2, f: 90, m: 20 };
  st.photo = null; st.marked = null; st.t0 = null;
  st.pts = source === 'figure' ? figureFor(c) : null;
  st.truth = st.pts ? geometry(c.joint, st.pts, c.side) : null;
}

function gonioSvg(g, { locked = false } = {}) {
  const R = 64;
  const pt = (a, r) => [g.x + r * Math.cos((a * Math.PI) / 180), g.y + r * Math.sin((a * Math.PI) / 180)];
  let ticks = '';
  for (let d = 0; d < 360; d += 5) {
    const [x1, y1] = pt(g.f + d, R); const [x2, y2] = pt(g.f + d, R - (d % 30 === 0 ? 12 : d % 10 === 0 ? 8 : 4));
    ticks += `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  let nums = '';
  for (let d = 0; d < 360; d += 30) { const [x, y] = pt(g.f + d, R - 22); nums += `<text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${d > 180 ? 360 - d : d}</text>`; }
  const arm = (a, c, id, label) => {
    const [x, y] = pt(a, 190); const [hx, hy] = pt(a, 158);
    return `<path d="M${g.x} ${g.y}L${x.toFixed(1)} ${y.toFixed(1)}" stroke="#12261F" stroke-opacity=".5" stroke-width="13" stroke-linecap="round"/><path d="M${g.x} ${g.y}L${x.toFixed(1)} ${y.toFixed(1)}" stroke="${c}" stroke-width="10" stroke-linecap="round"/><path d="M${g.x} ${g.y}L${x.toFixed(1)} ${y.toFixed(1)}" stroke="#12261F" stroke-width="1.2"/>${locked ? '' : `<g class="gh" data-h="${id}" tabindex="0" role="slider" aria-label="${label}" aria-valuemin="0" aria-valuemax="360" aria-valuenow="${Math.round(((a % 360) + 360) % 360)}"><circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="24" fill="transparent"/><circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="12" fill="#fff" stroke="#12261F" stroke-width="2.5"/></g>`}`;
  };
  return `<circle cx="${g.x}" cy="${g.y}" r="${R}" fill="#fff" fill-opacity=".78" stroke="#12261F" stroke-width="1.5"/><path d="${ticks}" stroke="#12261F" stroke-width="1.1"/><g font-family="Alexandria, Arial, sans-serif" font-size="11" font-weight="600" fill="#12261F">${nums}</g>
    ${arm(g.f, '#8FB5F5', 'f', 'Fixed arm')}${arm(g.m, '#F5C518', 'm', 'Moving arm')}
    <g ${locked ? '' : 'class="gh" data-h="axis" tabindex="0" role="button" aria-label="Goniometer axis, move with the arrow keys"'}><circle cx="${g.x}" cy="${g.y}" r="26" fill="transparent"/><circle cx="${g.x}" cy="${g.y}" r="11" fill="#D93B30" stroke="#fff" stroke-width="3"/></g>`;
}

function truthSvg(t) {
  const p = (a) => `${(t.axis.x + 200 * Math.cos((a * Math.PI) / 180)).toFixed(1)} ${(t.axis.y + 200 * Math.sin((a * Math.PI) / 180)).toFixed(1)}`;
  return `<g stroke="#1C8F5A" stroke-width="5" stroke-dasharray="4 8" stroke-linecap="round" fill="none"><path d="M${t.axis.x} ${t.axis.y}L${p(t.fixed)}"/><path d="M${t.axis.x} ${t.axis.y}L${p(t.moving)}"/></g><circle cx="${t.axis.x}" cy="${t.axis.y}" r="9" fill="none" stroke="#1C8F5A" stroke-width="4"/>`;
}

function stageInner(c, marked) {
  const j = JOINTS[c.joint];
  const chair = j.chair && !st.photo ? (() => { const s = SIDE[c.side]; const h = st.pts[s.H]; const k = st.pts[s.K]; const d = Math.sign(k.x - h.x) || 1; const y = h.y + 0.1 * st.truth.unit; const l = Math.abs(k.x - h.x); const f = H - 34; return `<path d="M${h.x - d * 0.18 * st.truth.unit} ${y}V${f}M${h.x + d * l * 0.62} ${y}V${f}M${h.x - d * 0.18 * st.truth.unit} ${y}V${y - 0.5 * st.truth.unit}" stroke="#8FA99C" stroke-width="7" stroke-linecap="round"/><rect x="${Math.min(h.x - d * 0.22 * st.truth.unit, h.x + d * l * 0.68)}" y="${y - 6}" width="${0.22 * st.truth.unit + l * 0.68}" height="13" rx="5" fill="#A9BDB2" stroke="#8FA99C" stroke-width="2"/>`; })() : '';
  return `<rect width="${W}" height="${H}" fill="#EEF4EC"/><path d="M0 ${H - 34}H${W}" stroke="#A9BDB2" stroke-width="2"/>${st.photo ? `<image href="${st.photo.src}" x="${st.photo.x}" y="${st.photo.y}" width="${st.photo.w}" height="${st.photo.h}"/>` : `${chair}${personSvg(st.pts)}`}${marked ? truthSvg(st.truth) : ''}<g data-gonio>${gonioSvg(st.gon, { locked: !!marked })}</g>`;
}

function renderStation(body) {
  const c = kaseOf(); const j = JOINTS[c.joint]; const m = st.marked; const a = st.answers;
  const exam = st.mode === 'exam';
  const ready = !!st.pts;
  if (ready && !st.t0) st.t0 = Date.now();
  const radio = (name, opts, val, right) => `<div class="pr-opts" role="radiogroup">${opts.map(([v, t]) => `<label class="${m && String(v) === String(right) ? 'right' : ''} ${m && String(v) === String(val) && String(v) !== String(right) ? 'wrong' : ''}"><input type="radio" name="${name}" value="${v}" ${String(val) === String(v) ? 'checked' : ''} ${m ? 'disabled' : ''}/> <span>${escapeHtml(t)}</span></label>`).join('')}</div>`;
  const moves = MOVES.filter((x) => x !== j.name).slice(0, 3).concat(j.name).sort();
  const finding = st.truth ? (st.truth.reading < j.limitedBelow ? 'limited' : 'normal') : null;
  body.innerHTML = `
    <div class="pr-bar"><button class="btn btn-ghost btn-sm" data-quit>${icon('arrow-left')} ${exam ? 'Leave the exam' : 'All cases'}</button>${exam ? `<span>Station ${st.i + 1} of ${st.queue.length}</span><b class="pr-clock num" data-clock>${STATION_SEC / 60}:00</b>` : ''}</div>
    <div class="pr-grid">
      <div>
        <div class="pr-stage" data-stage>
          ${ready ? `<svg viewBox="0 0 ${W} ${H}" data-svg aria-label="Patient and goniometer">${stageInner(c, m)}</svg>` : `
          <div class="stage" style="aspect-ratio:${W}/${H};min-height:0;max-height:none"><video playsinline muted></video><canvas class="overlay"></canvas><div class="stage-hud"><span class="hud-chip" data-chip>${j.view === 'side' ? `Stand side-on, ${c.side} side to the camera` : 'Face the camera'}</span></div>
            <div class="stage-overlay" data-ov><div class="max-w-md"><div class="romcam-ask">Your classmate plays the patient</div><p class="opacity-80 text-sm mt-3 mb-5">${j.view === 'side' ? `Side-on, ${c.side} side toward the camera` : 'Facing the camera'}, whole body in view. They do the movement in the case and stop where they like. You freeze the picture, then measure on it. The picture is not saved.</p><button class="btn btn-tape" data-cam>${icon('camera')} Open the camera</button><div class="text-sm mt-3" data-err role="alert"></div></div></div>
            <div class="pr-freeze" data-fz hidden><button class="btn btn-primary" data-freeze>${icon('camera')} Freeze in 3 seconds</button></div></div>`}
        </div>
        ${ready && !m ? '<p class="pr-help">Drag the red axis onto the joint, then line up the blue fixed arm and the yellow moving arm. Arrow keys work too.</p>' : ''}
        ${m ? '<p class="pr-help">Green dashes show the textbook placement.</p>' : ''}
      </div>
      <form class="sheet pr-sheet" data-form>
        <div class="pr-who">${escapeHtml(c.who)}</div>
        <p class="pr-story">${escapeHtml(c.story)} <b>Measure the ${c.side} side.</b></p>
        <fieldset><legend>Which movement are you measuring?</legend>${radio('move', moves.map((x) => [x, x]), a.move, j.name)}</fieldset>
        <fieldset ${ready ? '' : 'disabled'}><legend><label for="pr-r">Your reading, counted from neutral (0°)</label></legend><div class="pr-read"><input id="pr-r" name="reading" class="input num" type="number" inputmode="numeric" min="0" max="200" value="${a.reading ?? ''}" ${m ? 'disabled' : ''}/><span>degrees. The dial shows the angle between the two arms, so convert it if you need to.</span></div></fieldset>
        <fieldset><legend>What does it mean?</legend>${radio('finding', [['limited', 'Limited range'], ['normal', 'Working full range']], a.finding, finding)}</fieldset>
        <fieldset><legend>What do you do next?</legend>${radio('next', c.next.options.map((o, i) => [i, o]), a.next, c.next.correct)}</fieldset>
        ${m ? markHtml(m) : `<button class="btn btn-primary btn-lg btn-block" type="submit" ${ready ? '' : 'disabled'}>${exam ? (st.i + 1 < st.queue.length ? 'Hand in and go to the next station' : 'Hand in and see my marks') : 'Mark my answer'}</button>`}
        ${m ? `<div class="flex flex-wrap gap-2 mt-4"><button type="button" class="btn btn-primary" data-again>${icon('rotate-ccw')} Try again</button><button type="button" class="btn btn-ghost" data-quit>All cases</button></div>` : ''}
      </form>
    </div>`;
  refreshIcons(body);
  body.querySelectorAll('[data-quit]').forEach((b) => b.addEventListener('click', () => { st = null; renderPractical(body); }));
  body.querySelector('[data-again]')?.addEventListener('click', () => { newStation(); renderPractical(body); });
  const form = body.querySelector('[data-form]');
  form.addEventListener('input', (e) => {
    const { name, value } = e.target;
    if (name === 'reading') a.reading = value === '' ? null : Math.round(Number(value));
    else if (name === 'next') a.next = Number(value);
    else if (name) a[name] = value;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const missing = [['move', 'the movement'], ['reading', 'your reading'], ['finding', 'what it means'], ['next', 'the next step']].filter(([k]) => a[k] === null).map((x) => x[1]);
    if (missing.length) { toast(`Still empty: ${missing.join(', ')}`, 'warning'); return; }
    handIn(body);
  });
  if (!ready) setupCamera(body, c, j);
  else if (!m) bindGonio(body.querySelector('[data-svg]'));
  if (exam && ready) {
    const show = () => {
      const left = Math.max(0, STATION_SEC - Math.floor((Date.now() - st.t0) / 1000));
      const el = body.querySelector('[data-clock]');
      if (!el) return;
      el.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      el.classList.toggle('late', left <= 30);
      if (left <= 0) { clearInterval(tick); toast('Time. This station was handed in as it was.', 'warning'); handIn(body); }
    };
    show(); tick = setInterval(show, 500);
  }
}

function handIn(body) {
  clearInterval(tick);
  const c = kaseOf();
  const m = markStation({ jointId: c.joint, truth: st.truth, gon: st.gon, ...st.answers }, c);
  store.addRecord('practicals', { student: student.trim(), caseId: c.id, joint: c.joint, source: st.photo ? 'camera' : 'figure', mode: st.mode, score: m.score, items: m.items.map((i) => [i.k, i.got, i.max]), reading: st.answers.reading, truth: st.truth.reading, secs: Math.round((Date.now() - st.t0) / 1000) });
  st.results.push({ c, m });
  if (st.mode === 'exam') { st.i += 1; if (st.i < st.queue.length) newStation(); } else st.marked = m;
  renderPractical(body);
  if (st.mode === 'exam') window.scrollTo({ top: 0 });
}

function markHtml(m) {
  return `<div class="pr-marks"><div class="pr-score"><span>${m.score}</span><i>10</i></div><ul>${m.items.map((i) => `<li class="${i.got === i.max ? 'full' : i.got ? 'part' : 'none'}"><b>${i.k}</b><span class="mk">${i.got}/${i.max}</span><span>${escapeHtml(i.note)}</span></li>`).join('')}</ul></div>`;
}

function renderExamResult(body) {
  const total = st.results.reduce((a, r) => a + r.m.score, 0); const max = st.results.length * 10;
  body.innerHTML = `
    <article class="sheet pr-result">
      <div class="pr-rtop"><div><div class="sheet-small">Practical exam, ${fmtDateTime(new Date())}</div><h2 class="scan-head">${escapeHtml(student.trim() || 'No name')}</h2><p>${total >= max * 0.8 ? 'Clean technique on these stations. Next, repeat it with a classmate and your supervisor watching.' : total >= max * 0.6 ? 'Good base. Read the red lines below, then run it again.' : 'Go back to single cases and practise placement first.'}</p></div><div class="pr-score big"><span>${total}</span><i>${max}</i></div></div>
      ${st.results.map((r) => `<section><h3 class="sheet-h3">${escapeHtml(r.c.who)}, ${JOINTS[r.c.joint].name.toLowerCase()}</h3>${markHtml(r.m)}</section>`).join('')}
      <div class="flex flex-wrap gap-2 mt-5"><button class="btn btn-primary" data-quit>Finish</button></div>
    </article>`;
  body.querySelector('[data-quit]').addEventListener('click', () => { st = null; renderPractical(body); });
}

function bindGonio(svg) {
  const g = svg.querySelector('[data-gonio]');
  const redraw = (focus) => { g.innerHTML = gonioSvg(st.gon); if (focus) g.querySelector(`[data-h="${focus}"]`)?.focus({ preventScroll: true }); };
  const at = (e) => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return { x: Math.max(8, Math.min(W - 8, p.x)), y: Math.max(8, Math.min(H - 8, p.y)) }; };
  let drag = null;
  svg.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('[data-h]');
    if (!h) return;
    e.preventDefault(); drag = h.dataset.h; svg.setPointerCapture(e.pointerId); svg.classList.add('dragging');
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const p = at(e);
    if (drag === 'axis') { st.gon.x = p.x; st.gon.y = p.y; } else st.gon[drag] = deg(Math.atan2(p.y - st.gon.y, p.x - st.gon.x));
    redraw();
  });
  const end = () => { drag = null; svg.classList.remove('dragging'); };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('keydown', (e) => {
    const h = e.target.closest('[data-h]')?.dataset.h;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!h || !d) return;
    e.preventDefault();
    const k = e.shiftKey ? 5 : 1;
    if (h === 'axis') { st.gon.x = Math.max(8, Math.min(W - 8, st.gon.x + d[0] * 3 * k)); st.gon.y = Math.max(8, Math.min(H - 8, st.gon.y + d[1] * 3 * k)); } else st.gon[h] += (d[0] + d[1]) * k;
    redraw(h);
  });
}

function setupCamera(body, c, j) {
  const video = body.querySelector('video'); const canvas = body.querySelector('canvas'); const chip = body.querySelector('[data-chip]');
  let raf = 0; let stopped = false; let lastT = -1; let img = null; let timer = null;
  live = { stop: () => { stopped = true; cancelAnimationFrame(raf); clearInterval(timer); stopCamera(video); } };
  const s = SIDE[c.side];
  const check = () => {
    if (!img) return 'Step into the picture';
    const asp = video.videoWidth / video.videoHeight;
    const need = [11, 12, 23, 24].filter((i) => j.view === 'front' || i === s.S || i === s.H).concat([s[j.axis], s[j.moving]]);
    if (need.some((i) => (img[i].visibility ?? 1) < 0.5)) return 'I need to see the whole limb and the trunk';
    const torso = Math.hypot(((img[11].x + img[12].x) / 2 - (img[23].x + img[24].x) / 2) * asp, (img[11].y + img[12].y) / 2 - (img[23].y + img[24].y) / 2);
    const wide = Math.abs(img[11].x - img[12].x) * asp;
    if (j.view === 'front' && wide < torso * 0.42) return 'Turn to face the camera';
    if (j.view === 'side' && wide > torso * 0.5) return `Turn fully side-on, ${c.side} side to the camera`;
    return '';
  };
  body.querySelector('[data-cam]').addEventListener('click', async (e) => {
    const err = body.querySelector('[data-err]');
    e.currentTarget.disabled = true; err.textContent = 'Loading the pose model. The first time takes a few seconds.';
    try {
      await loadPoseLandmarker(() => {}); if (stopped) return;
      await startCamera(video); if (stopped) { stopCamera(video); return; }
    } catch (ex) { err.textContent = ex.message; body.querySelector('[data-cam]').disabled = false; return; }
    body.querySelector('[data-ov]').hidden = true; body.querySelector('[data-fz]').hidden = false;
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const loop = () => {
      if (stopped) return;
      raf = requestAnimationFrame(loop);
      if (video.readyState < 2 || video.currentTime === lastT) return;
      lastT = video.currentTime;
      try { img = detect(video, performance.now())?.landmarks?.[0] || null; } catch (ex) { console.error(ex); }
      if (!timer) chip.textContent = check() || 'Good view. Freeze when the movement stops.';
    };
    loop();
  });
  body.querySelector('[data-freeze]').addEventListener('click', (e) => {
    const btn = e.currentTarget; let n = 3; btn.disabled = true; chip.textContent = 'Hold it, 3';
    timer = setInterval(() => {
      n -= 1;
      if (n > 0) { chip.textContent = `Hold it, ${n}`; return; }
      clearInterval(timer); timer = null;
      const why = check();
      if (why) { chip.textContent = why; toast(why, 'warning'); btn.disabled = false; return; }
      const f = document.createElement('canvas'); f.width = video.videoWidth; f.height = video.videoHeight; f.getContext('2d').drawImage(video, 0, 0);
      const pose = packPose(img, f.width / f.height);
      const tf = fitPoses([unpackPose(pose)], W, H, 34);
      st.pts = tf.sets[0];
      st.photo = { src: f.toDataURL('image/jpeg', 0.85), x: tf.ox, y: tf.oy, w: pose.a * tf.k, h: tf.k };
      st.truth = geometry(c.joint, st.pts, c.side);
      live.stop(); live = null;
      renderPractical(body);
    }, 1000);
  });
}

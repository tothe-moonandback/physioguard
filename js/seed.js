// Realistic pre-seeded demo data for 3 MSA outpatient profiles (generated relative to "today").
import { EXERCISES } from './exercises.js';
import { mulberry32 } from './utils.js';
import { phaseConfig } from './biomech.js';
import { fToAngle } from './exercises.js';
import { demoSnapshot } from './compare.js';
import { demoPose, measureFrontView, measureSideView, summarise } from './bodyscan.js';
import { packPose } from './capture.js';

const DAYS = 16;

const PROFILES = [
  {
    id: 'pt_omar',
    code: 'MSA-7K2Q',
    name: 'Adham',
    age: 34,
    sex: 'Male',
    condition: 'Right rotator cuff tendinopathy (post-subacromial decompression, week 6)',
    side: 'right',
    clinician: 'Nour El-Sayed',
    clinicianRole: 'PT Intern, Level 4',
    avatarColor: 'var(--cobalt)',
    attendance: 0.86,
    accStart: 0.58, accEnd: 0.86,
    painStart: 5, painEnd: 2,
    prescription: {
      maxPain: 6,
      notes: 'Pain-free range only. No overhead loading yet. Progress to 0.5 kg next visit if form > 85%.',
      exercises: [
        { exerciseId: 'shoulder_abduction', sets: 3, reps: 10, holdSec: 2, targetAngle: 85, tolerance: 12 },
        { exerciseId: 'elbow_flexion', sets: 2, reps: 12, holdSec: 1, targetAngle: 55, tolerance: 25 },
      ],
    },
    errorWeights: {
      shoulder_abduction: { abd_trunk_lean: 0.55, abd_incomplete_rom: 0.3, abd_bent_elbow: 0.15 },
      elbow_flexion: { curl_too_fast: 0.45, curl_shoulder_drift: 0.35, curl_incomplete: 0.2 },
    },
  },
  {
    id: 'pt_salma',
    code: 'MSA-4SH9',
    name: 'Salma',
    age: 52,
    sex: 'Female',
    condition: 'Left knee osteoarthritis (Kellgren-Lawrence grade II), quadriceps weakness',
    side: 'left',
    clinician: 'Karim Mostafa',
    clinicianRole: 'PT Intern, Level 4',
    avatarColor: '#6A4BC4',
    attendance: 0.72,
    accStart: 0.52, accEnd: 0.74,
    painStart: 6, painEnd: 4,
    prescription: {
      maxPain: 7,
      notes: 'Mini-squat to chair height only. Watch for knee valgus, cue gluteus medius activation.',
      exercises: [
        { exerciseId: 'mini_squat', sets: 3, reps: 12, holdSec: 2, targetAngle: 135, tolerance: 40 },
      ],
    },
    errorWeights: {
      mini_squat: { squat_valgus: 0.55, squat_shallow: 0.3, squat_forward_lean: 0.15 },
    },
  },
  {
    id: 'pt_youssef',
    code: 'MSA-Y3A8',
    name: 'Youssef',
    age: 61,
    sex: 'Male',
    condition: 'Right elbow stiffness after distal humerus fracture (4 weeks post cast removal)',
    side: 'right',
    clinician: 'Hana Farouk',
    clinicianRole: 'PT Intern, Level 3',
    avatarColor: '#B26A00',
    attendance: 0.8,
    accStart: 0.6, accEnd: 0.81,
    painStart: 5, painEnd: 3,
    prescription: {
      maxPain: 7,
      notes: 'Active ROM focus. Slow tempo (2s up / 2s down). Report any tingling in the ring/little finger.',
      exercises: [
        { exerciseId: 'elbow_flexion', sets: 3, reps: 10, holdSec: 1, targetAngle: 55, tolerance: 25 },
        { exerciseId: 'shoulder_abduction', sets: 2, reps: 8, holdSec: 2, targetAngle: 85, tolerance: 12 },
      ],
    },
    errorWeights: {
      elbow_flexion: { curl_too_fast: 0.5, curl_incomplete: 0.3, curl_shoulder_drift: 0.2 },
      shoulder_abduction: { abd_bent_elbow: 0.45, abd_incomplete_rom: 0.35, abd_trunk_lean: 0.2 },
    },
  },
];

function pickWeighted(weights, r) {
  const entries = Object.entries(weights);
  let acc = 0;
  for (const [k, w] of entries) {
    acc += w;
    if (r <= acc) return k;
  }
  return entries[entries.length - 1][0];
}

/** Per-rep peaks (engine "f" values) so the range-of-motion trend has real data: range improves over the block. */
function seedReps(rx, correct, errors, progress, rand) {
  const cfg = phaseConfig(rx.exerciseId, rx);
  const reps = [];
  for (let i = 0; i < correct; i += 1) reps.push({ ok: true, errors: [], peak: Math.round(cfg.peakF + 1 + 9 * progress + rand() * 4) });
  Object.entries(errors).forEach(([k, n]) => {
    for (let i = 0; i < n; i += 1) reps.push({ ok: false, errors: [k], peak: Math.round(k === cfg.romKey ? cfg.peakF - 6 - rand() * 6 : cfg.peakF + rand() * 6) });
  });
  return reps;
}

export function buildSeedState() {
  const rand = mulberry32(20261221);
  const now = new Date();
  const patients = [];
  const sessions = [];
  const painLogs = [];
  const alerts = [];
  const chats = {};
  let sid = 0;

  PROFILES.forEach((prof) => {
    const { attendance, accStart, accEnd, painStart, painEnd, errorWeights, ...patient } = prof;
    patients.push({ ...patient, createdAt: new Date(now.getTime() - (DAYS + 5) * 86400000).toISOString() });

    for (let d = DAYS; d >= 1; d -= 1) {
      // guarantee the last 3 days are attended so every streak looks alive
      if (d > 3 && rand() > attendance) continue;
      const progress = (DAYS - d) / (DAYS - 1);
      const day = new Date(now);
      day.setDate(now.getDate() - d);
      day.setHours(8 + Math.floor(rand() * 11), Math.floor(rand() * 60), 0, 0);
      const basePain = Math.max(0, Math.round(painStart + (painEnd - painStart) * progress + (rand() - 0.5) * 1.6));

      prof.prescription.exercises.forEach((rx, idx) => {
        const date = new Date(day.getTime() + idx * 9 * 60000);
        const acc = Math.min(0.97, Math.max(0.35, accStart + (accEnd - accStart) * progress + (rand() - 0.5) * 0.14));
        const target = rx.sets * rx.reps;
        const correct = target;
        const incorrect = Math.max(0, Math.round((correct * (1 - acc)) / acc));
        const errors = {};
        const w = errorWeights[rx.exerciseId];
        for (let i = 0; i < incorrect; i += 1) {
          const k = pickWeighted(w, rand());
          errors[k] = (errors[k] || 0) + 1;
        }
        const pre = Math.min(10, basePain);
        let post = Math.max(0, Math.min(10, pre + Math.round(rand() * 2.4 - 0.9)));
        // One historical flare-up for the shoulder patient (already reviewed)
        const flare = prof.id === 'pt_omar' && d === 9 && idx === 0;
        if (flare) post = Math.min(10, pre + 3);
        sid += 1;
        const sessionId = `ses_seed_${sid}`;
        const accuracy = Math.round((correct / (correct + incorrect)) * 100);
        sessions.push({
          id: sessionId,
          patientId: prof.id,
          exerciseId: rx.exerciseId,
          date: date.toISOString(),
          preVAS: pre,
          postVAS: post,
          rpe: Math.max(1, Math.min(5, Math.round(2 + rand() * 2.2))),
          correct,
          incorrect,
          targetReps: target,
          errors,
          accuracy,
          durationSec: Math.round(target * (4.2 + rand() * 1.5)),
          mode: 'live',
          completed: true,
          reps: seedReps(rx, correct, errors, progress, rand),
        });
        painLogs.push({ id: `pain_seed_${sid}a`, patientId: prof.id, date: date.toISOString(), value: pre, type: 'pre', sessionId });
        painLogs.push({ id: `pain_seed_${sid}b`, patientId: prof.id, date: new Date(date.getTime() + 6 * 60000).toISOString(), value: post, type: 'post', sessionId });
        if (flare) {
          alerts.push({
            id: 'alert_seed_flare',
            patientId: prof.id,
            type: 'flare_up',
            severity: 'medium',
            title: 'Post-session pain flare-up',
            message: `Pain rose from ${pre}/10 to ${post}/10 after ${EXERCISES[rx.exerciseId].name}.`,
            detail: { preVAS: pre, postVAS: post, exerciseId: rx.exerciseId, sessionId },
            createdAt: new Date(date.getTime() + 6 * 60000).toISOString(),
            status: 'reviewed',
            reviewedAt: new Date(date.getTime() + 5 * 3600000).toISOString(),
            reviewNote: 'Called patient. Reduced range to 70° for 2 days, pain settled. Resume full ROM.',
            reviewer: 'Nour El-Sayed',
          });
        }
      });
    }
  });

  // Historical pain-gate block for the elbow patient (reviewed)
  const gateDate = new Date(now.getTime() - 6 * 86400000);
  gateDate.setHours(19, 12, 0, 0);
  painLogs.push({ id: 'pain_seed_gate', patientId: 'pt_youssef', date: gateDate.toISOString(), value: 8, type: 'pre', blocked: true });
  alerts.push({
    id: 'alert_seed_gate',
    patientId: 'pt_youssef',
    type: 'pain_gate',
    severity: 'high',
    title: 'Pre-session pain above safe threshold',
    message: 'Baseline pain 8/10 (max safe 7/10). Workout locked automatically.',
    detail: { preVAS: 8, maxPain: 7, exerciseId: 'elbow_flexion' },
    createdAt: gateDate.toISOString(),
    status: 'reviewed',
    reviewedAt: new Date(gateDate.getTime() + 14 * 3600000).toISOString(),
    reviewNote: 'Patient slept on the arm. Advised rest + ice 15 min, resumed next day without issue.',
    reviewer: 'Hana Farouk',
  });

  // ACTIVE red flag: chatbot triage for the knee patient (yesterday evening)
  const flagDate = new Date(now.getTime() - 86400000);
  flagDate.setHours(21, 37, 0, 0);
  const salmaMsg = 'After the squats yesterday I felt a sharp shooting pain behind my left knee and now there is some numbness down my calf';
  alerts.push({
    id: 'alert_seed_chat',
    patientId: 'pt_salma',
    type: 'chatbot',
    severity: 'high',
    title: 'Chatbot red-flag triage',
    message: salmaMsg,
    detail: { matched: ['sharp shooting pain', 'numbness'], language: 'en' },
    createdAt: flagDate.toISOString(),
    status: 'open',
  });
  chats.pt_salma = [
    { id: 'msg_seed_1', role: 'assistant', text: 'Hello, I am your PhysioGuard care assistant. How is your knee feeling today?', ts: new Date(flagDate.getTime() - 60000).toISOString() },
    { id: 'msg_seed_2', role: 'user', text: salmaMsg, ts: flagDate.toISOString(), flagged: true },
    {
      id: 'msg_seed_3', role: 'assistant', triage: true, ts: new Date(flagDate.getTime() + 2000).toISOString(),
      text: 'STOP your exercises for now. Sharp shooting pain with numbness can be a sign that needs a clinician to check it. I have put an alert on the clinic page for Karim Mostafa. If symptoms get worse, you develop calf swelling or redness, or you cannot bear weight, go to the nearest emergency department.',
    },
  ];

  // ---- v2 demo data: a new self check-up, weekly check-ins, pain maps, lessons, a posture scan ----
  const ago = (days, h = 10) => { const d = new Date(now.getTime() - days * 86400000); d.setHours(h, 15, 0, 0); return d.toISOString(); };
  patients.push({
    id: 'pt_laila', code: 'MSA-L4SQ', name: 'Laila', age: 29, sex: 'Female',
    condition: 'Self check-up: shoulder, possible rotator cuff related shoulder pain (impingement)', side: 'right',
    clinician: 'Awaiting PT review', clinicianRole: '', avatarColor: '#2760D1', source: 'self', createdAt: ago(1, 20),
    prescription: { maxPain: 5, notes: 'Starter program from the self check-up. A PT will review and adjust it.', exercises: [
      { exerciseId: 'shoulder_flexion', sets: 2, reps: 8, holdSec: 2, targetAngle: 90, tolerance: 12 },
      { exerciseId: 'shoulder_abduction', sets: 2, reps: 8, holdSec: 2, targetAngle: 85, tolerance: 12 },
    ] },
  });
  const screenings = [{
    id: 'scr_seed_laila', patientId: 'pt_laila', date: ago(1, 20), lang: 'ar', status: 'new', outcome: 'limited',
    text: 'كتفي اليمين بيوجعني لما أرفع دراعي فوق، ومش عارفة أنام على الجنب ده',
    region: 'shoulder', side: 'right', age: 20,
    safety: { trauma: false, neuro: false, systemic: false, night: false, swelling: false },
    answers: { overhead: true, stiff: false, sleepside: true, desk: true },
    issues: [{ id: 'rc', name: 'Rotator cuff related shoulder pain (impingement)', score: 7.5, urgent: false }, { id: 'postural', name: 'Muscle strain or posture-related shoulder pain', score: 4, urgent: false }, { id: 'frozen', name: 'Frozen shoulder (adhesive capsulitis)', score: 1.5, urgent: false }],
    results: [{ testId: 'shoulder_abduction', measure: 'Shoulder abduction', value: 128, normal: 180, status: 'limited', mode: 'live' }, { testId: 'shoulder_flexion', measure: 'Shoulder flexion', value: 141, normal: 180, status: 'limited', mode: 'live' }],
    painDuringTest: true,
  }];
  const mk = (i, pid, days, psfs, peg, groc) => ({ id: `prom_seed_${pid}_${i}`, patientId: pid, date: ago(days, 9), psfs, peg, groc });
  const omarActs = ['Lifting my arm to a shelf', 'Sleeping on my right side', 'Carrying shopping bags'];
  const proms = [
    mk(1, 'pt_omar', 15, omarActs.map((a, i) => ({ activity: a, score: [3, 4, 4][i] })), { pain: 6, enjoy: 5, activity: 6 }, 0),
    mk(2, 'pt_omar', 8, omarActs.map((a, i) => ({ activity: a, score: [5, 5, 6][i] })), { pain: 4, enjoy: 4, activity: 4 }, 3),
    mk(3, 'pt_omar', 1, omarActs.map((a, i) => ({ activity: a, score: [7, 6, 7][i] })), { pain: 3, enjoy: 2, activity: 3 }, 5),
    mk(1, 'pt_salma', 12, ['Climbing stairs', 'Getting up from a chair', 'Praying (sujood)'].map((a, i) => ({ activity: a, score: [4, 5, 2][i] })), { pain: 6, enjoy: 6, activity: 6 }, 0),
    mk(2, 'pt_salma', 5, ['Climbing stairs', 'Getting up from a chair', 'Praying (sujood)'].map((a, i) => ({ activity: a, score: [5, 6, 3][i] })), { pain: 5, enjoy: 5, activity: 5 }, 2),
  ];
  const painMaps = [
    { id: 'pm_seed_1', patientId: 'pt_omar', date: ago(14), regions: { shoulder_R: { level: 6, quality: 'aching' }, upperarm_R: { level: 3, quality: 'aching' } } },
    { id: 'pm_seed_2', patientId: 'pt_omar', date: ago(7), regions: { shoulder_R: { level: 4, quality: 'aching' } } },
    { id: 'pm_seed_3', patientId: 'pt_omar', date: ago(2), regions: { shoulder_R: { level: 2, quality: 'stiff' } } },
    { id: 'pm_seed_4', patientId: 'pt_salma', date: ago(2), regions: { knee_L: { level: 6, quality: 'aching' }, calf_L: { level: 4, quality: 'tingling' } } },
  ];
  const lessons = { pt_omar: { 'hurt-harm': { done: true, correct: true, ts: ago(12) }, 'motion-lotion': { done: true, correct: true, ts: ago(9) }, 'desk-setup': { done: true, correct: false, ts: ago(4) } } };
  const postureChecks = [{ id: 'pc_seed_1', patientId: 'pt_omar', date: ago(3, 22), forward: 27, shoulderTilt: 3, mode: 'live' }];

  const state = {
    version: 2,
    screenings, proms, painMaps, lessons, postureChecks, gonioTrials: [], caseAttempts: [],
    seededAt: now.toISOString(),
    updatedAt: now.toISOString(),
    patients,
    sessions,
    painLogs,
    alerts,
    chats,
    evalPose: [],
    evalChat: [],
    lastRepPrediction: null,
  };
  return { ...state, ...demoPictures(state), practicals: [] };
}

/** Demo names written by earlier versions, updated in saved workspaces. Any other name stays as it is. */
const DEMO_NAMES = {
  pt_omar: { from: /^(Omar|M[a-z]{4}m) Khaled$/, name: 'Adham', sex: 'Male' },
  pt_salma: { from: /^(Salma|M[a-z]{4}m) Hassan$/, name: 'Salma', sex: 'Female' },
  pt_youssef: { from: /^(Youssef|M[a-z]{4}m) Adel$/, name: 'Youssef', sex: 'Male' },
  pt_laila: { from: /^(Laila Samir|M[a-z]{4}m( Samir)?)$/, name: 'Laila', sex: 'Female' },
};
const DEMO_STAFF = [[/^M[a-z]{4}m El-Sayed$/, 'Nour El-Sayed'], [/^M[a-z]{4}m Mostafa$/, 'Karim Mostafa'], [/^M[a-z]{4}m Farouk$/, 'Hana Farouk']];
const staffName = (name) => DEMO_STAFF.find(([re]) => re.test(name || ''))?.[1] || name;
export function renameOldDemo(state) {
  (state.patients || []).forEach((p) => {
    const d = DEMO_NAMES[p.id];
    if (!d) return;
    if (d.from.test(p.name)) { p.name = d.name; p.sex = d.sex; }
    p.clinician = staffName(p.clinician);
  });
  (state.alerts || []).forEach((a) => { if (String(a.id).startsWith('alert_seed') && a.reviewer) a.reviewer = staffName(a.reviewer); });
  (state.chats?.pt_salma || []).forEach((m) => {
    if (String(m.id).startsWith('msg_seed')) m.text = m.text.replace('Hi Salma,', 'Hello,').replace(/\S+ Mostafa/, 'Karim Mostafa');
  });
}

/** Before/after snapshots and body scans for the seeded demo patients, from their own seeded best angles. */
export function demoPictures(state) {
  const snapshots = []; const bodyScans = [];
  if (!state.seededAt) return { snapshots, bodyScans };
  ['pt_omar', 'pt_salma', 'pt_youssef'].forEach((pid) => {
    const p = (state.patients || []).find((x) => x.id === pid);
    if (!p) return;
    p.prescription.exercises.forEach((rx) => {
      const list = (state.sessions || []).filter((s) => s.patientId === pid && s.exerciseId === rx.exerciseId && String(s.id).startsWith('ses_seed') && s.reps?.length);
      if (list.length < 3) return;
      [list[0], list[Math.floor(list.length / 2)], list[list.length - 1]].forEach((s, i) => {
        const clean = s.reps.filter((r) => r.ok).map((r) => r.peak);
        const angle = fToAngle(rx.exerciseId, Math.max(...(clean.length ? clean : [s.reps[0].peak])));
        snapshots.push(demoSnapshot(`snap_seed_${pid}_${rx.exerciseId}_${i}`, pid, rx.exerciseId, angle, p.side === 'left' ? 'left' : 'right', s.date));
      });
    });
  });
  if ((state.patients || []).some((p) => p.id === 'pt_omar')) {
    const aspect = 16 / 9;
    const scan = (id, days, ease) => {
      const view = (name, measure) => {
        const img = demoPose(name, 0, aspect, ease);
        const m = measure(img.map((q) => ({ ...q, x: q.x * aspect })));
        return { ...summarise([m.values]), pose: packPose(img, aspect) };
      };
      const d = new Date(new Date(state.seededAt).getTime() - days * 86400000);
      bodyScans.push({ id, patientId: 'pt_omar', date: d.toISOString(), front: view('front', measureFrontView), side: view('side', measureSideView), mode: 'demo', photo: false });
    };
    scan('bs_seed_1', 13, 1.7); scan('bs_seed_2', 2, 0.9);
  }
  return { snapshots, bodyScans };
}

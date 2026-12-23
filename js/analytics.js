// Derived clinical metrics computed from the shared data store.
import { store } from './store.js';
import { dayKey } from './utils.js';
import { EXERCISES } from './exercises.js';

export function accuracyOf(sessions) {
  const c = sessions.reduce((a, s) => a + (s.correct || 0), 0);
  const i = sessions.reduce((a, s) => a + (s.incorrect || 0), 0);
  return c + i ? Math.round((c / (c + i)) * 100) : null;
}

export function patientAccuracy(patientId, days = null) {
  let sessions = store.getSessions(patientId);
  if (days) {
    const since = Date.now() - days * 86400000;
    sessions = sessions.filter((s) => new Date(s.date).getTime() >= since);
  }
  return accuracyOf(sessions);
}

export function streak(patientId) {
  const days = new Set(store.getSessions(patientId).map((s) => dayKey(s.date)));
  let count = 0;
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); // today not done yet: streak still alive from yesterday
  while (days.has(dayKey(d))) {
    count += 1;
    d.setDate(d.getDate() - 1);
  }
  return count;
}

export function doneToday(patientId, exerciseId) {
  const today = dayKey(new Date());
  return store.getSessions(patientId).filter((s) => s.exerciseId === exerciseId && dayKey(s.date) === today);
}

/** HEP adherence: share of prescribed exercise-days completed over the last N days. */
export function adherence(patientId, days = 7) {
  const p = store.getPatient(patientId);
  if (!p) return 0;
  const exIds = p.prescription.exercises.map((e) => e.exerciseId);
  if (!exIds.length) return 0;
  const created = new Date(p.createdAt).getTime();
  const sessions = store.getSessions(patientId);
  let expected = 0;
  let done = 0;
  for (let i = 0; i < days; i += 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    if (d.getTime() < created - 86400000) continue;
    const key = dayKey(d);
    exIds.forEach((ex) => {
      if (i === 0 && !sessions.some((s) => s.exerciseId === ex && dayKey(s.date) === key)) return; // today still open
      expected += 1;
      if (sessions.some((s) => s.exerciseId === ex && dayKey(s.date) === key)) done += 1;
    });
  }
  return expected ? Math.round((done / expected) * 100) : 0;
}

export function errorBreakdown(patientId, exerciseId = null) {
  const out = {};
  store.getSessions(patientId)
    .filter((s) => !exerciseId || s.exerciseId === exerciseId)
    .forEach((s) => {
      Object.entries(s.errors || {}).forEach(([k, n]) => { out[k] = (out[k] || 0) + n; });
    });
  return Object.entries(out).sort((a, b) => b[1] - a[1]);
}

export function latestSession(patientId) {
  const s = store.getSessions(patientId);
  return s.length ? s[s.length - 1] : null;
}

export function dailySeries(patientId) {
  const byDay = new Map();
  store.getSessions(patientId).forEach((s) => {
    const k = dayKey(s.date);
    if (!byDay.has(k)) byDay.set(k, { day: k, sessions: [], pre: [], post: [] });
    byDay.get(k).sessions.push(s);
  });
  store.getPainLogs(patientId).filter((l) => l.type === 'pre' || l.type === 'post').forEach((l) => {
    const k = dayKey(l.date);
    if (!byDay.has(k)) byDay.set(k, { day: k, sessions: [], pre: [], post: [] });
    byDay.get(k)[l.type === 'post' ? 'post' : 'pre'].push(l.value);
  });
  const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);
  return Array.from(byDay.values())
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((d) => ({
      day: d.day,
      accuracy: accuracyOf(d.sessions),
      correct: d.sessions.reduce((a, s) => a + s.correct, 0),
      incorrect: d.sessions.reduce((a, s) => a + s.incorrect, 0),
      prePain: avg(d.pre),
      postPain: avg(d.post),
    }));
}

export function clinicKpis() {
  const patients = store.getPatients();
  const adh = patients.map((p) => adherence(p.id));
  const acc = patients.map((p) => patientAccuracy(p.id, 14)).filter((v) => v !== null);
  const avg = (a) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0);
  return {
    activePatients: patients.length,
    adherence: avg(adh),
    accuracy: avg(acc),
    openAlerts: store.getAlerts({ status: 'open' }).length,
  };
}

export function topError(patientId) {
  const b = errorBreakdown(patientId);
  return b.length ? { key: b[0][0], count: b[0][1] } : null;
}

export function painTrend(patientId) {
  const logs = store.getPainLogs(patientId).filter((l) => l.type === 'pre');
  if (logs.length < 2) return 0;
  const half = Math.floor(logs.length / 2);
  const a = logs.slice(0, half).reduce((x, l) => x + l.value, 0) / half;
  const b = logs.slice(half).reduce((x, l) => x + l.value, 0) / (logs.length - half);
  return Math.round((b - a) * 10) / 10;
}

export function exerciseName(id) {
  return EXERCISES[id]?.name || id;
}

/** Best angle reached per day for one exercise (from each rep's peak), converted to a joint angle. */
export function romSeries(patientId, exerciseId, fToAngle) {
  const byDay = new Map();
  store.getSessions(patientId).filter((s) => s.exerciseId === exerciseId && Array.isArray(s.reps) && s.reps.length).forEach((s) => {
    const k = dayKey(s.date);
    const best = Math.max(...s.reps.map((r) => r.peak || 0));
    byDay.set(k, Math.max(byDay.get(k) ?? -Infinity, best));
  });
  return Array.from(byDay.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([day, f]) => ({ day, angle: fToAngle(exerciseId, f) }));
}

/** Rewards: XP, level, badges. Everything is derived from saved data so it can never drift. */
export function rewardsOf(patientId, { lessonsDone = 0, lessonsTotal = 8 } = {}) {
  const sessions = store.getSessions(patientId);
  const correct = sessions.reduce((a, s) => a + (s.correct || 0), 0);
  const st = streak(patientId);
  let best = 0;
  let run = 0;
  const days = Array.from(new Set(sessions.map((s) => dayKey(s.date)))).sort();
  days.forEach((d, i) => {
    if (i && (new Date(d) - new Date(days[i - 1])) / 86400000 === 1) run += 1; else run = 1;
    best = Math.max(best, run);
  });
  const maps = store.getRecords('painMaps', patientId).length;
  const proms = store.getRecords('proms', patientId).length;
  const screens = store.getRecords('screenings', patientId).length;
  const perfect = sessions.some((s) => s.accuracy === 100 && (s.correct || 0) >= 5);
  const exercisesTried = new Set(sessions.map((s) => s.exerciseId)).size;
  const xp = correct * 2 + sessions.length * 20 + lessonsDone * 30 + maps * 10 + proms * 25 + screens * 15;
  const level = Math.floor(Math.sqrt(xp / 60)) + 1;
  const curBase = (level - 1) ** 2 * 60;
  const nextBase = level ** 2 * 60;
  const badges = [
    { id: 'first', name: 'First step', desc: 'Finish your first session', icon: 'footprints', got: sessions.length >= 1 },
    { id: 'streak3', name: 'Three in a row', desc: '3-day streak', icon: 'flame', got: best >= 3 },
    { id: 'streak7', name: 'Full week', desc: '7-day streak', icon: 'calendar-heart', got: best >= 7 },
    { id: 'reps100', name: 'Century', desc: '100 correct reps', icon: 'repeat', got: correct >= 100 },
    { id: 'reps500', name: 'Iron habit', desc: '500 correct reps', icon: 'dumbbell', got: correct >= 500 },
    { id: 'perfect', name: 'Clean form', desc: 'A session at 100% form (5+ reps)', icon: 'target', got: perfect },
    { id: 'explorer', name: 'All-rounder', desc: 'Try 3 different exercises', icon: 'shuffle', got: exercisesTried >= 3 },
    { id: 'scholar', name: 'Scholar', desc: `Finish all ${lessonsTotal} lessons`, icon: 'graduation-cap', got: lessonsDone >= lessonsTotal },
    { id: 'mapper', name: 'Body aware', desc: 'Save a pain map', icon: 'locate-fixed', got: maps >= 1 },
    { id: 'checkin', name: 'Honest tracker', desc: 'Complete 2 weekly check-ins', icon: 'clipboard-check', got: proms >= 2 },
    { id: 'screen', name: 'Checked in', desc: 'Complete a self check-up', icon: 'stethoscope', got: screens >= 1 },
  ];
  return { xp, level, levelProgress: (xp - curBase) / (nextBase - curBase), toNext: nextBase - xp, correct, sessions: sessions.length, streak: st, bestStreak: best, badges };
}

/** Average pre-session pain of the first and last three sessions, or null with fewer than two logs. */
export function painRange(patientId) {
  const logs = store.getPainLogs(patientId).filter((l) => l.type === 'pre');
  if (logs.length < 2) return null;
  const n = Math.min(3, Math.floor(logs.length / 2));
  const avg = (arr) => Math.round((arr.reduce((x, l) => x + l.value, 0) / arr.length) * 10) / 10;
  return { first: avg(logs.slice(0, n)), last: avg(logs.slice(-n)) };
}

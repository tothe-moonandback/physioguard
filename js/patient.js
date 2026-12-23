// Patient side: one section per feature (Today, Check-up, Pain map, Progress, Check-ins, Learn, Rewards, Posture).
import { store } from './store.js';
import { EXERCISES, exerciseParams, errorLabel, targetText, fToAngle } from './exercises.js';
import { streak, patientAccuracy, doneToday, latestSession, adherence, dailySeries, romSeries, painRange } from './analytics.js';
import { accuracyLine, repsBar, multiLine } from './charts.js';
import { WorkoutFlow } from './workout.js';
import { sectionOf, sectionTitle } from './nav.js';
import { renderCheckup, destroyCheckup } from './checkup.js';
import { renderPainMap, bodySvg } from './painmap.js';
import { renderProms, promsDue, scoreOf } from './proms.js';
import { renderLearn, lessonsDone, LESSONS } from './learn.js';
import { renderRewards, weekDays, WEEKLY_GOAL_DAYS } from './rewards.js';
import { renderPosture, destroyPosture } from './posture.js';
import { ROM_TESTS } from './clinical.js';
import { setChatVisible } from './chat.js';
import { $, escapeHtml, icon, refreshIcons, toast, fmtDate, fmtDateTime, fmtDuration, downloadFile, dayKey } from './utils.js';

let root = null;
let workout = null;
let reminderTimer = null;

export function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
}

export function mountPatient(el) {
  root = el;
  store.subscribe((reason) => {
    if (workout || store.ui.role !== 'patient') return;
    const sec = sectionOf('patient');
    if (reason === 'chat') { if (sec === 'today') renderBanner(); return; }
    if (reason === 'settings' || reason === 'nav') return;
    // camera sections keep running; they refresh their own result
    if ((sec === 'checkup' && reason !== 'reset' && reason !== 'external') || (sec === 'posture' && reason !== 'postureChecks')) return;
    render();
  });
  startReminderClock();
  render();
}

export function isWorkoutActive() {
  return !!workout;
}

export function workoutNeedsConfirm() {
  return !!workout && workout.needsConfirm;
}

export function stopWorkout() {
  if (workout) { workout.destroy(); workout = null; }
  document.body.classList.remove('in-workout');
  destroyCheckup();
  destroyPosture();
}

function goSection(id) {
  window.dispatchEvent(new CustomEvent('pg:go', { detail: { role: 'patient', section: id } }));
}

export function render() {
  if (!root || workout) return;
  destroyCheckup();
  destroyPosture();
  const sec = sectionOf('patient');
  setChatVisible(store.ui.role === 'patient' && store.ui.onboarded && sec !== 'checkup' && !!store.activePatient);
  if (sec === 'checkup') {
    root.innerHTML = `${pageHead('Symptom check-up', 'Tell the assistant what you feel. It screens for warning signs, checks your movement on camera and, if it fits, starts you on exercises today.', false)}<div data-sec></div>`;
    bindHead();
    renderCheckup(root.querySelector('[data-sec]'));
    return;
  }
  const p = store.activePatient;
  if (!store.ui.onboarded || !p) {
    root.innerHTML = welcomeGate();
    refreshIcons(root);
    root.querySelector('[data-start-checkup]').addEventListener('click', () => goSection('checkup'));
    const demo = root.querySelector('[data-demo]');
    if (demo) demo.addEventListener('click', () => { store.setOnboarded(true); if (!store.activePatient) store.setActivePatient(store.getPatients()[0]?.id); render(); });
    return;
  }
  const subtitles = {
    painmap: 'Mark where it hurts and how much. Your PT sees the map and how it changes.',
    progress: 'Your form, your range of motion and your pain, week by week.',
    forms: 'One minute a week. The same kind of questionnaires clinics use to measure recovery.',
    learn: 'Short lessons that make rehab make sense. About two minutes each.',
    rewards: 'Every rep counts. Levels, streaks and badges come from your real activity.',
    posture: 'An 8-second camera scan of how your head sits over your shoulders while you work or game.',
  };
  if (sec === 'today') {
    root.innerHTML = `${pageHead('', '', true)}<div data-banner-host></div><div data-sec></div>`;
    bindHead();
    renderBanner();
    renderToday(root.querySelector('[data-sec]'), p);
  } else {
    root.innerHTML = `${pageHead(sectionTitle('patient', sec), subtitles[sec] || '', true)}<div data-sec></div>`;
    bindHead();
    const host = root.querySelector('[data-sec]');
    if (sec === 'painmap') renderPainMap(host, p);
    else if (sec === 'progress') renderProgress(host, p);
    else if (sec === 'forms') renderProms(host, p);
    else if (sec === 'learn') renderLearn(host, p);
    else if (sec === 'rewards') renderRewards(host, p);
    else if (sec === 'posture') renderPosture(host, p);
  }
  refreshIcons(root);
}

function welcomeGate() {
  const hasDemo = store.getPatients().length > 0;
  return `
    <div class="welcome">
      <div class="welcome-art">${dialSvg({ value: 118, target: 150, first: 64, dark: false })}</div>
      <h1 class="welcome-h">Physio that fits in your living room.</h1>
      <p class="welcome-p">Describe what hurts, let the camera check how you move, and get the right first exercises today. A physiotherapist from the MSA clinics reviews every check-up.</p>
      <div class="flex flex-wrap gap-3 mt-6">
        <button class="btn btn-tape btn-lg" data-start-checkup>${icon('stethoscope')} Start my check-up</button>
        ${hasDemo ? `<button class="btn btn-ghost btn-lg" data-demo>${icon('user-round')} Explore with a demo patient</button>` : ''}
      </div>
      <div class="welcome-row">
        <div><b class="num">3 min</b><span>symptom check-up</span></div>
        <div><b class="num">8</b><span>camera-coached exercises</span></div>
        <div><b class="num">0</b><span>videos uploaded, it all runs on your device</span></div>
      </div>
    </div>`;
}

function pageHead(title, sub, withProfile) {
  const p = store.activePatient;
  const profile = withProfile && p ? `
    <div class="profile-bar">
      <select class="select" data-patient-select aria-label="Switch patient profile">
        ${store.getPatients().map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${escapeHtml(x.name)}${x.source === 'self' ? ' (self check-up)' : ''}</option>`).join('')}
      </select>
      <form class="input-group" data-code-form>
        <input class="input" style="width:130px;text-transform:uppercase" placeholder="Clinic code" maxlength="12" data-code aria-label="Access code from your clinic" />
        <button class="btn btn-dark btn-sm" type="submit">${icon('key-round')} Use code</button>
      </form>
    </div>` : '';
  return `<div class="page-head">${title ? `<div><h1 class="section-title">${escapeHtml(title)}</h1>${sub ? `<p class="section-sub mt-2 mb-0">${escapeHtml(sub)}</p>` : ''}</div>` : '<div></div>'}${profile}</div>`;
}

function bindHead() {
  const sel = root.querySelector('[data-patient-select]');
  if (sel) sel.addEventListener('change', (e) => { store.setActivePatient(e.target.value); toast(`Switched to ${store.activePatient.name}`, 'info', 2000); render(); });
  const form = root.querySelector('[data-code-form]');
  if (form) form.addEventListener('submit', (e) => {
    e.preventDefault();
    const found = store.getPatientByCode(root.querySelector('[data-code]').value);
    if (found) { store.setActivePatient(found.id); store.setOnboarded(true); toast(`Access granted: ${found.name}`, 'success'); render(); } else toast('No patient found with that access code', 'error');
  });
}

function renderBanner() {
  const host = root && root.querySelector('[data-banner-host]');
  const p = store.activePatient;
  if (!host || !p) return;
  const open = store.getAlerts({ status: 'open', patientId: p.id }).filter((a) => a.type === 'chatbot');
  if (!open.length) { host.innerHTML = ''; return; }
  const a = open[0];
  host.innerHTML = `
    <div class="stop-banner mb-5">
      <div class="icon-wrap">${icon('octagon-alert', 'w-6 h-6')}</div>
      <div class="flex-1">
        <div class="t">Pause your exercises</div>
        <div class="mt-1 opacity-95 leading-relaxed">You reported warning symptoms (${escapeHtml((a.detail?.matched || []).join(', '))}) on ${fmtDateTime(a.createdAt)}. ${escapeHtml(p.clinician)} has been alerted. Please do not exercise until they contact you. If symptoms get worse, call 123 or go to the nearest emergency department.</div>
      </div>
    </div>`;
  refreshIcons(host);
}

/** Mini goniometer: arc from 0 to 180 with the needle on the target angle. */
export function gonioSvg(angle, size = 76) {
  const a = Math.max(0, Math.min(180, angle));
  const rad = (Math.PI * (180 - a)) / 180;
  const cx = 40;
  const cy = 40;
  const r = 32;
  const x = cx + r * Math.cos(rad);
  const y = cy - r * Math.sin(rad);
  const large = 0;
  return `<svg viewBox="0 0 80 48" width="${size}" aria-hidden="true" class="gonio"><path d="M8 40 A32 32 0 0 1 72 40" fill="none" stroke="var(--line)" stroke-width="5" stroke-linecap="round"/><path d="M8 40 A32 32 0 ${large} 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/><line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="var(--tape)" stroke-width="3" stroke-linecap="round"/><circle cx="${cx}" cy="${cy}" r="3.5" fill="var(--ink)"/></svg>`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/**
 * The Today board's goniometer: a real protractor face (ticks every 5 degrees, numbers every 30) with the
 * patient's first recorded angle as a faint needle, their latest best as the live needle, and the PT's
 * target marked on the rim. Falls back to showing the target alone before there is any session data.
 */
function boardDial(p) {
  const rx = p.prescription.exercises.find((x) => EXERCISES[x.exerciseId] && romSeries(p.id, x.exerciseId, fToAngle).length) || p.prescription.exercises[0];
  if (!rx || !EXERCISES[rx.exerciseId]) return '';
  const ex = EXERCISES[rx.exerciseId];
  const prm = exerciseParams(rx.exerciseId, rx);
  const series = romSeries(p.id, rx.exerciseId, fToAngle);
  const clamp = (a) => Math.max(0, Math.min(180, Math.round(a)));
  const target = clamp(prm.targetAngle);
  const latest = series.length ? clamp(series[series.length - 1].angle) : null;
  const first = series.length > 1 ? clamp(series[0].angle) : null;
  const shown = latest ?? target;
  const label = latest !== null
    ? `${first !== null ? `started at <b>${first}°</b>, ` : ''}PT target <b>${target}°</b>`
    : `PT target for ${escapeHtml(ex.name.toLowerCase())}`;
  return `
    <div class="board-dial">
      ${dialSvg({ value: shown, target, first, live: latest !== null, label: `${ex.angleLabel}: ${shown} degrees${latest !== null ? `, target ${target}` : ''}` })}
      <div class="dial-read"><div class="v">${shown}<span class="deg">°</span></div><div class="l">${escapeHtml(ex.angleLabel.split(' (')[0])}${latest !== null ? ', your best so far' : ''}<br>${label}</div></div>
    </div>`;
}

/**
 * A goniometer face: ticks every 5 degrees, numbers every 30, a filled arc and needle for the value, a rim
 * marker for the target and an optional faint needle for the starting angle. Neutral strokes use
 * currentColor so the same face works on the pine board and on a page in either theme.
 */
export function dialSvg({ value, target = null, first = null, live = true, dark = true, label = '' }) {
  const cx = 200; const cy = 200; const R = 168;
  const pt = (deg, r) => [cx - r * Math.cos((deg * Math.PI) / 180), cy - r * Math.sin((deg * Math.PI) / 180)];
  let ticks = '';
  for (let d = 0; d <= 180; d += 5) {
    const major = d % 30 === 0;
    const len = major ? 16 : d % 10 === 0 ? 10 : 6;
    const [x1, y1] = pt(d, R); const [x2, y2] = pt(d, R - len);
    ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="currentColor" stroke-opacity="${major ? 0.75 : 0.35}" stroke-width="${major ? 2 : 1.4}" stroke-linecap="round"/>`;
    if (major) { const [tx, ty] = pt(d, R - 31); ticks += `<text x="${tx.toFixed(1)}" y="${(ty + 4).toFixed(1)}" text-anchor="middle" font-size="12" fill="currentColor" fill-opacity=".55" font-family="Alexandria, sans-serif">${d}</text>`; }
  }
  const arcTo = (deg, r) => { const [x, y] = pt(deg, r); return `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`; };
  const needle = (deg, cls, color, w, len, op = 1) => `<g class="${cls}" style="transform:rotate(${deg}deg)"><line x1="${cx}" y1="${cy}" x2="${cx - len}" y2="${cy}" stroke="${color}" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round"/></g>`;
  const accent = dark ? 'var(--yellow)' : 'var(--pine-3)';
  let mark = '';
  if (target !== null) {
    const [mx, my] = pt(target, R + 4); const [mx2, my2] = pt(target, R + 20); const [lx, ly] = pt(target, R + 34);
    mark = `<line x1="${mx.toFixed(1)}" y1="${my.toFixed(1)}" x2="${mx2.toFixed(1)}" y2="${my2.toFixed(1)}" stroke="${dark ? 'var(--yellow)' : 'var(--yellow-2)'}" stroke-width="4" stroke-linecap="round"/><text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle" font-size="12" fill="${dark ? 'var(--yellow)' : 'var(--yellow-ink)'}" font-family="Alexandria, sans-serif" font-weight="700">${target}°</text>`;
  }
  return `<svg viewBox="-20 -14 440 236" ${label ? `role="img" aria-label="${escapeHtml(label)}"` : 'aria-hidden="true"'}>
        <path d="${arcTo(180, R - 62)}" fill="none" stroke="currentColor" stroke-opacity=".1" stroke-width="18" stroke-linecap="round"/>
        <path d="${arcTo(value, R - 62)}" fill="none" stroke="${live ? accent : 'rgba(245,197,24,.35)'}" stroke-width="18" stroke-linecap="round"/>
        ${ticks}${mark}
        ${first !== null ? needle(first, 'dial-ghost', 'currentColor', 3, R - 52, 0.3) : ''}
        ${needle(value, 'dial-needle', 'currentColor', 5, R - 40)}
        <circle cx="${cx}" cy="${cy}" r="11" fill="var(--yellow)"/><circle cx="${cx}" cy="${cy}" r="4" fill="var(--pine)"/>
      </svg>`;
}

function todayBoard(p, { done, total, st, acc, acc7, self }) {
  return `
    <section class="board" aria-label="Today">
      <div class="min-w-0 flex flex-col">
        <p class="board-greet">${greeting()},</p>
        <h1 class="board-name">${escapeHtml(p.name.split(' ')[0])}</h1>
        <p class="board-cond">${escapeHtml(p.condition || '')}</p>
        <span class="board-pt">${self ? `${icon('clock-3')} Waiting for a PT to review your check-up` : `${icon('stethoscope')} ${escapeHtml(p.clinician)}${p.clinicianRole ? `, ${escapeHtml(p.clinicianRole)}` : ''}`}</span>
        <div class="board-stats mt-auto">
          <div class="board-stat now"><div class="v">${done}<small>of ${total}</small></div><div class="l">exercises done today</div></div>
          <div class="board-stat"><div class="v">${st}</div><div class="l">${st === 1 ? 'day' : 'days'} in a row</div></div>
          <div class="board-stat"><div class="v">${acc ?? '-'}${acc !== null ? '<small>%</small>' : ''}</div><div class="l">clean reps${acc7 !== null ? `, ${acc7}% this week` : ''}</div></div>
          <div class="board-stat"><div class="v">${p.prescription.maxPain}<small>/10</small></div><div class="l">pain limit</div></div>
        </div>
      </div>
      ${boardDial(p)}
    </section>`;
}

function renderToday(host, p) {
  const st = streak(p.id);
  const acc = patientAccuracy(p.id);
  const acc7 = patientAccuracy(p.id, 7);
  const total = p.prescription.exercises.length;
  const done = p.prescription.exercises.filter((e) => doneToday(p.id, e.exerciseId).length).length;
  const last = latestSession(p.id);
  const lastErrors = last ? Object.entries(last.errors || {}).sort((a, b) => b[1] - a[1]) : [];
  const wk = weekDays(p.id);
  const due = promsDue(p.id);
  const lessonsLeft = LESSONS.length - lessonsDone(p.id);
  const nextLesson = LESSONS.find((l) => !store.getLessons(p.id)[l.id]?.done);
  const rows = p.prescription.exercises.map((rx) => {
    const ex = EXERCISES[rx.exerciseId];
    if (!ex) return '';
    const prm = exerciseParams(rx.exerciseId, rx);
    const today = doneToday(p.id, rx.exerciseId);
    const best = today.length ? Math.max(...today.map((s) => s.accuracy)) : null;
    return `
      <div class="plan-row ${today.length ? 'done' : ''}">
        <div class="gonio-wrap">${gonioSvg(prm.targetAngle)}<span class="num">${prm.targetAngle}<span class="deg">°</span></span></div>
        <div class="min-w-0">
          <h3>${escapeHtml(ex.name)}<span class="ar" dir="rtl" lang="ar">${escapeHtml(ex.nameAr)}</span></h3>
          <div class="dose-line"><b>${prm.sets} sets of ${prm.reps}</b>, hold ${prm.holdSec} s, target ${escapeHtml(ex.angleLabel.split(' (')[0].toLowerCase())} ${targetText(rx.exerciseId, prm.targetAngle)}</div>
          ${today.length ? `<div class="done-ribbon mt-1">${icon('check-circle-2')} Done today, best form ${best}%</div>` : ''}
        </div>
        <button class="btn ${today.length ? 'btn-ghost' : 'btn-primary'}" data-start="${rx.exerciseId}">${icon('play')} ${today.length ? 'Again' : 'Start'}</button>
      </div>`;
  }).join('');
  const self = p.source === 'self';
  host.innerHTML = `
    ${todayBoard(p, { done, total, st, acc, acc7, self })}
    <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div>
        <div class="plan-head"><h2 class="h2">Today's exercises</h2><span class="text-sm muted">${total ? `${total - done} left to do` : ''}</span></div>
        <div class="plan-list">${rows || `<div class="empty">${icon('clipboard-x')}<div>No exercises yet. Run a check-up or ask your PT for a program.</div></div>`}</div>
        <div class="todo-strip mt-5">
          <button class="todo ${due ? 'hot' : ''}" data-go="forms">${icon('clipboard-check')}<span><b>${due ? 'Weekly check-in is due' : 'Weekly check-in done'}</b><small>${due ? 'One minute, helps your PT see progress' : 'Next one in a few days'}</small></span></button>
          <button class="todo" data-go="painmap">${icon('locate-fixed')}<span><b>Update your pain map</b><small>Tap where it hurts today</small></span></button>
          <button class="todo" data-go="learn">${icon('book-open')}<span><b>${nextLesson ? escapeHtml(nextLesson.title) : 'All lessons done'}</b><small>${lessonsLeft ? `${lessonsLeft} short lessons left` : 'Nice work'}</small></span></button>
        </div>
      </div>
      <div class="flex flex-col gap-5">
        <div class="side-note">
          <h3 class="card-title mb-2">${icon('shield-check')} Safety rules</h3>
          <ul class="cue-list">
            <li><span class="n">1</span>Log your pain before each session. At ${p.prescription.maxPain}/10 or more the workout locks.</li>
            <li><span class="n">2</span>Mild soreness up to 3/10 that settles within 24 hours is normal.</li>
            <li><span class="n">3</span>Stop for sharp pain, numbness, tingling or sudden swelling, and tell the care assistant.</li>
          </ul>
        </div>
        <div class="card card-pad">
          <h3 class="card-title mb-3">${icon('history')} Last session</h3>
          ${last ? `
            <div class="flex justify-between items-center">
              <div><div class="font-semibold">${escapeHtml(EXERCISES[last.exerciseId]?.name || '')}</div><div class="text-xs muted">${fmtDateTime(last.date)}</div></div>
              <div class="num" style="font-size:40px;color:${last.accuracy >= 75 ? 'var(--green)' : 'var(--warn)'}">${last.accuracy}%</div>
            </div>
            <div class="flex flex-col mt-2">${lastErrors.length ? lastErrors.slice(0, 3).map(([k, n]) => `<div class="err-row hot"><span>${escapeHtml(errorLabel(k))}</span><span class="badge badge-red">${n}x</span></div>`).join('') : '<div class="err-row"><span>No compensations detected</span><span class="badge badge-teal">Clean</span></div>'}</div>
          ` : '<div class="text-sm muted">No sessions yet. Start your first one.</div>'}
        </div>
        <div class="card card-pad">
          <div class="flex justify-between text-sm font-medium mb-2"><span>This week</span><span>${wk} of ${WEEKLY_GOAL_DAYS} days</span></div>
          <div class="progress"><span style="width:${Math.min(100, (wk / WEEKLY_GOAL_DAYS) * 100)}%"></span></div>
          <div class="flex justify-between text-sm font-medium mt-4 mb-2"><span>7-day adherence</span><span>${adherence(p.id)}%</span></div>
          <div class="progress"><span style="width:${adherence(p.id)}%;background:var(--pine-3)"></span></div>
          ${p.prescription.notes ? `<div class="text-sm muted mt-3">${escapeHtml(p.prescription.notes)}</div>` : ''}
        </div>
        ${reminderCard()}
      </div>
    </div>`;
  refreshIcons(host);
  host.querySelectorAll('[data-start]').forEach((b) => b.addEventListener('click', () => startWorkout(p, b.dataset.start)));
  host.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => goSection(b.dataset.go)));
  bindReminder(host);
}

// ---------- Reminders ----------
function reminderCard() {
  const s = store.settings;
  return `
    <div class="card card-pad" data-reminder>
      <h3 class="card-title mb-3">${icon('bell-ring')} Daily reminder</h3>
      <div class="flex items-center gap-2 flex-wrap">
        <input type="time" class="input" style="width:130px" data-rtime value="${escapeHtml(s.reminderTime || '18:00')}" aria-label="Reminder time" />
        <label class="check"><input type="checkbox" data-ron ${s.reminderOn ? 'checked' : ''} /> On</label>
      </div>
      <div class="hint mt-2">A notification while the app is open in your browser. For a reminder on your phone, add it to your calendar.</div>
      <button class="btn btn-ghost btn-sm mt-3" data-ics>${icon('calendar-plus')} Add to calendar</button>
    </div>`;
}

function bindReminder(host) {
  const card = host.querySelector('[data-reminder]');
  if (!card) return;
  const save = async () => {
    const on = card.querySelector('[data-ron]').checked;
    const time = card.querySelector('[data-rtime]').value || '18:00';
    if (on && 'Notification' in window && Notification.permission === 'default') {
      try { await Notification.requestPermission(); } catch { /* ignore */ }
    }
    store.saveSettings({ reminderOn: on, reminderTime: time });
    toast(on ? `Reminder set for ${time}` : 'Reminder off', 'success', 2200);
  };
  card.querySelector('[data-ron]').addEventListener('change', save);
  card.querySelector('[data-rtime]').addEventListener('change', save);
  card.querySelector('[data-ics]').addEventListener('click', () => {
    const time = (card.querySelector('[data-rtime]').value || '18:00').replace(':', '');
    const d = new Date();
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PhysioGuard//Reminder//EN', 'BEGIN:VEVENT', `UID:physioguard-${Date.now()}@physioguard`, `DTSTAMP:${ymd}T000000Z`, `DTSTART:${ymd}T${time}00`, 'DURATION:PT15M', 'RRULE:FREQ=DAILY', 'SUMMARY:PhysioGuard exercises', 'DESCRIPTION:Time for your home exercises. Open PhysioGuard and log your pain first.', 'BEGIN:VALARM', 'TRIGGER:-PT0M', 'ACTION:DISPLAY', 'DESCRIPTION:PhysioGuard exercises', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    downloadFile('physioguard-reminder.ics', ics, 'text/calendar');
  });
}

function startReminderClock() {
  if (reminderTimer) clearInterval(reminderTimer);
  reminderTimer = setInterval(() => {
    const s = store.settings;
    const p = store.activePatient;
    if (!s.reminderOn || !s.reminderTime || !p) return;
    const now = new Date();
    const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const key = `pg.reminded.${dayKey(now)}`;
    if (hm !== s.reminderTime || sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    const doneAll = p.prescription.exercises.every((e) => doneToday(p.id, e.exerciseId).length);
    if (doneAll) return;
    const msg = 'Time for your home exercises. It takes about 10 minutes.';
    toast(msg, 'info', 8000);
    if ('Notification' in window && Notification.permission === 'granted') {
      try { new Notification('PhysioGuard', { body: msg, icon: 'assets/favicon.svg' }); } catch { /* some browsers need a service worker */ }
    }
  }, 20000);
}

// ---------- Progress ----------
function renderProgress(host, p) {
  const sessions = store.getSessions(p.id);
  const series = dailySeries(p.id).filter((d) => d.accuracy !== null);
  const recent = sessions.slice(-14);
  const screenings = store.getRecords('screenings', p.id);
  const lastScreen = screenings[screenings.length - 1];
  const romCards = p.prescription.exercises.map((rx) => {
    const ex = EXERCISES[rx.exerciseId];
    const s = romSeries(p.id, rx.exerciseId, fToAngle);
    const first = s[0];
    const lastP = s[s.length - 1];
    const better = first && lastP ? (ex.targetDir === 'min' ? lastP.angle - first.angle : first.angle - lastP.angle) : null;
    return { rx, ex, s, first, lastP, better };
  });
  const pt = painRange(p.id);
  host.innerHTML = `
    <div class="flex flex-wrap gap-2 mb-5">
      <button class="btn btn-dark" data-report>${icon('printer')} Report for my PT or doctor</button>
      <button class="btn btn-ghost" data-csv>${icon('download')} Download my sessions (CSV)</button>
    </div>
    <h2 class="h2 mb-3">Range of motion</h2>
    <div class="rom-cards">
      ${romCards.map((c) => `
        <div class="card card-pad">
          <div class="flex justify-between items-start gap-2">
            <div><div class="font-semibold">${escapeHtml(c.ex.name)}</div><div class="text-sm muted">${escapeHtml(c.ex.angleLabel)}</div></div>
            ${c.better !== null && c.s.length > 1 ? `<span class="badge ${c.better > 0 ? 'badge-teal' : 'badge-slate'}">${c.better > 0 ? '+' : ''}${c.better}° since ${fmtDate(c.first.day)}</span>` : ''}
          </div>
          <div class="num mt-2" style="font-size:48px;line-height:1">${c.lastP ? `${c.lastP.angle}°` : '-'}</div>
          <div class="text-sm muted mb-2">best reached on ${c.lastP ? fmtDate(c.lastP.day) : 'no sessions yet'}, target ${targetText(c.rx.exerciseId, exerciseParams(c.rx.exerciseId, c.rx).targetAngle)}</div>
          ${c.s.length > 1 ? `<div class="chart-box" style="height:150px"><canvas id="rom-${c.rx.exerciseId}"></canvas></div>` : ''}
        </div>`).join('') || '<div class="card empty">No exercises in the program yet.</div>'}
    </div>
    ${lastScreen && lastScreen.results?.length ? `
      <div class="card card-pad mt-5">
        <h3 class="card-title">${icon('scan-search')} Check-up movement test, ${fmtDate(lastScreen.date)}</h3>
        <div class="mt-2">${lastScreen.results.map((r) => `<div class="rom-row"><div><div class="text-sm mb-2">${escapeHtml(r.measure)}</div><div class="rom-meter"><div class="fill ${r.status === 'limited' ? 'low' : ''}" style="width:${r.value === null ? 0 : Math.min(100, (r.value / r.normal) * 100)}%"></div><div class="norm" style="left:${Math.min(100, (ROM_TESTS[r.testId].limitedBelow / r.normal) * 100)}%"></div></div></div><div class="num text-right" style="font-size:28px">${r.value ?? '-'}°<div class="text-xs muted" style="font-family:var(--text);font-weight:400">of ${r.normal}°</div></div></div>`).join('')}</div>
      </div>` : ''}
    <div class="grid gap-5 lg:grid-cols-2 mt-6">
      <div class="card card-pad">
        <h3 class="card-title">${icon('trending-up')} Form accuracy over time</h3>
        <div class="card-sub mb-3">Daily share of reps done with safe alignment</div>
        <div class="chart-box"><canvas id="pt-acc-chart"></canvas></div>
      </div>
      <div class="card card-pad">
        <h3 class="card-title">${icon('bar-chart-3')} Correct and wrong reps</h3>
        <div class="card-sub mb-3">Last ${recent.length} sessions${pt ? `. Pre-session pain ${pt.first} to ${pt.last} out of 10` : ''}</div>
        <div class="chart-box"><canvas id="pt-reps-chart"></canvas></div>
      </div>
    </div>
    <div class="card mt-5">
      <div class="card-pad pb-2"><h3 class="card-title">${icon('history')} Session history</h3><div class="card-sub">${sessions.length} sessions logged</div></div>
      <div class="table-wrap">
        <table class="tbl">
          <thead><tr><th>Date</th><th>Exercise</th><th class="num">Correct</th><th class="num">Wrong</th><th class="num">Accuracy</th><th class="num">Pain before, after</th><th class="num">Effort</th><th>Top error</th><th>Mode</th><th class="num">Time</th></tr></thead>
          <tbody>
            ${sessions.slice().reverse().map((s) => {
              const top = Object.entries(s.errors || {}).sort((a, b) => b[1] - a[1])[0];
              const flare = s.postVAS - s.preVAS > 2;
              return `<tr>
                <td class="whitespace-nowrap">${fmtDateTime(s.date)}</td>
                <td class="whitespace-nowrap font-medium">${escapeHtml(EXERCISES[s.exerciseId]?.name || s.exerciseId)}</td>
                <td class="num" style="color:var(--ok);font-weight:600">${s.correct}</td>
                <td class="num" style="color:var(--bad);font-weight:600">${s.incorrect}</td>
                <td class="num"><span class="badge ${s.accuracy >= 80 ? 'badge-teal' : s.accuracy >= 60 ? 'badge-amber' : 'badge-red'}">${s.accuracy}%</span></td>
                <td class="num whitespace-nowrap">${s.preVAS}, ${s.postVAS ?? '-'} ${flare ? '<span class="badge badge-red">flare</span>' : ''}</td>
                <td class="num">${s.rpe ?? '-'}</td>
                <td class="whitespace-nowrap">${top ? `${escapeHtml(errorLabel(top[0]))} <span class="muted">(${top[1]}x)</span>` : '<span class="muted">None</span>'}</td>
                <td><span class="badge ${s.mode === 'sim' ? 'badge-violet' : 'badge-slate'}">${s.mode}</span></td>
                <td class="num">${fmtDuration(s.durationSec || 0)}</td>
              </tr>`;
            }).join('') || '<tr><td colspan="10" class="empty">No sessions yet</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;
  refreshIcons(host);
  accuracyLine($('#pt-acc-chart', host), series.map((d) => fmtDate(d.day)), series.map((d) => d.accuracy));
  repsBar($('#pt-reps-chart', host), recent.map((s) => fmtDate(s.date)), recent.map((s) => s.correct), recent.map((s) => s.incorrect));
  romCards.forEach((c) => {
    if (c.s.length < 2) return;
    const tgt = exerciseParams(c.rx.exerciseId, c.rx).targetAngle;
    multiLine($(`#rom-${c.rx.exerciseId}`, host), c.s.map((d) => fmtDate(d.day)), [
      { label: 'Best angle', data: c.s.map((d) => d.angle), color: '#2B6A5C' },
      { label: 'Target', data: c.s.map(() => tgt), color: '#7C8F87', dashed: true },
    ], { suffix: '°' });
  });
  host.querySelector('[data-report]').addEventListener('click', () => openReport(p));
  host.querySelector('[data-csv]').addEventListener('click', () => {
    const rows = sessions.map((s) => [s.date, EXERCISES[s.exerciseId]?.name || s.exerciseId, s.correct, s.incorrect, s.accuracy, s.preVAS, s.postVAS ?? '', s.rpe ?? '', s.mode, s.durationSec || 0]);
    const csv = [['date', 'exercise', 'correct', 'incorrect', 'accuracy', 'pain_before', 'pain_after', 'effort', 'mode', 'duration_sec'], ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    downloadFile(`physioguard_${p.name.replace(/\s+/g, '_')}_sessions.csv`, csv);
  });
}

/** Opens a print-ready progress report in a new window (Save as PDF from the print dialog). */
export function openReport(p) {
  const sessions = store.getSessions(p.id);
  const acc = patientAccuracy(p.id);
  const pt = painRange(p.id);
  const proms = store.getRecords('proms', p.id);
  const maps = store.getRecords('painMaps', p.id);
  const screen = store.getRecords('screenings', p.id).slice(-1)[0];
  const lastMap = maps[maps.length - 1];
  const promFirst = proms[0] ? scoreOf(proms[0]) : null;
  const promLast = proms.length ? scoreOf(proms[proms.length - 1]) : null;
  const rom = p.prescription.exercises.map((rx) => {
    const s = romSeries(p.id, rx.exerciseId, fToAngle);
    return `<tr><td>${escapeHtml(EXERCISES[rx.exerciseId].name)}</td><td>${rx.sets} x ${rx.reps}, hold ${rx.holdSec}s</td><td>${targetText(rx.exerciseId, rx.targetAngle)}</td><td>${s[0] ? `${s[0].angle}°` : '-'}</td><td>${s.length ? `${s[s.length - 1].angle}°` : '-'}</td></tr>`;
  }).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>PhysioGuard report, ${escapeHtml(p.name)}</title>
  <style>body{font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;color:#12261F;margin:32px;max-width:820px}h1{font-size:30px;margin:0}h2{font-size:17px;margin:26px 0 8px;border-bottom:2px solid #1C2140;padding-bottom:4px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{border-bottom:1px solid #D5DAE5;padding:7px 6px;text-align:left}th{color:#6B7290;font-weight:500}.k{display:flex;gap:28px;margin-top:14px}.k div b{display:block;font-size:28px}.muted{color:#6B7290;font-size:13px}.body{display:flex;gap:16px}.pm-part{stroke:#fff;stroke-width:1.5}@media print{button{display:none}body{margin:12mm}}</style></head><body>
  <button onclick="window.print()" style="float:right;padding:8px 14px">Print or save as PDF</button>
  <h1>Home rehab report</h1><div class="muted">${escapeHtml(p.name)}${p.age ? `, ${p.age} y` : ''}. ${escapeHtml(p.condition || '')}. Generated ${fmtDateTime(new Date())} by PhysioGuard.</div>
  <div class="k"><div><b>${sessions.length}</b><span class="muted">sessions</span></div><div><b>${acc ?? '-'}${acc !== null ? '%' : ''}</b><span class="muted">form accuracy</span></div><div><b>${adherence(p.id, 14)}%</b><span class="muted">14-day adherence</span></div><div><b>${pt ? `${pt.first} → ${pt.last}` : '-'}</b><span class="muted">pre-session pain</span></div></div>
  <h2>Program and range of motion</h2><table><tr><th>Exercise</th><th>Dose</th><th>Target</th><th>First best</th><th>Latest best</th></tr>${rom}</table>
  ${promLast ? `<h2>Patient-reported outcomes</h2><table><tr><th>Scale</th><th>First</th><th>Latest</th></tr><tr><td>PSFS function (0-10, higher is better)</td><td>${promFirst.psfs}</td><td>${promLast.psfs}</td></tr><tr><td>PEG pain impact (0-10, lower is better)</td><td>${promFirst.peg}</td><td>${promLast.peg}</td></tr><tr><td>Global rating of change (-7 to +7)</td><td>-</td><td>${promLast.groc}</td></tr></table>` : ''}
  ${screen ? `<h2>Self check-up, ${fmtDate(screen.date)}</h2><div class="muted">Area: ${escapeHtml(screen.region || '-')}, side: ${escapeHtml(screen.side || '-')}. Outcome: ${escapeHtml(screen.outcome || '-')}. Possible causes (not a diagnosis): ${escapeHtml((screen.issues || []).map((i) => i.name).join('; '))}.</div>${screen.results?.length ? `<table><tr><th>Movement</th><th>Measured</th><th>Reference</th><th>Status</th></tr>${screen.results.map((r) => `<tr><td>${escapeHtml(r.measure)}</td><td>${r.value ?? '-'}°</td><td>${r.normal}°</td><td>${r.status}</td></tr>`).join('')}</table>` : ''}` : ''}
  ${lastMap ? `<h2>Latest pain map, ${fmtDate(lastMap.date)}</h2><div class="body">${bodySvg(lastMap.regions, 'front', { size: 150 })}${bodySvg(lastMap.regions, 'back', { size: 150 })}</div>` : ''}
  <h2>Recent sessions</h2><table><tr><th>Date</th><th>Exercise</th><th>Correct</th><th>Wrong</th><th>Accuracy</th><th>Pain before, after</th></tr>${sessions.slice(-12).reverse().map((s) => `<tr><td>${fmtDateTime(s.date)}</td><td>${escapeHtml(EXERCISES[s.exerciseId]?.name || '')}</td><td>${s.correct}</td><td>${s.incorrect}</td><td>${s.accuracy}%</td><td>${s.preVAS}, ${s.postVAS ?? '-'}</td></tr>`).join('')}</table>
  <p class="muted" style="margin-top:28px">Camera angles are estimates from a single webcam and are not a substitute for a clinical goniometer measurement. Self check-up results list possible causes only and are not a diagnosis.</p>
  </body></html>`;
  const w = window.open('', '_blank');
  if (!w) { toast('Allow pop-ups to open the report', 'warning'); return; }
  w.document.open();
  w.document.write(html);
  w.document.close();
}

export function startWorkout(p, exerciseId) {
  stopWorkout();
  root.innerHTML = '<div data-workout></div>';
  document.body.classList.add('in-workout');
  setChatVisible(true);
  workout = new WorkoutFlow(root.querySelector('[data-workout]'), p, exerciseId, (next) => {
    if (workout) workout.destroy();
    workout = null;
    document.body.classList.remove('in-workout');
    if (next === 'progress') store.setSection('patient', 'progress');
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  workout.start();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

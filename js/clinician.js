// MSA PT Student (Clinician) Dashboard: KPIs, red-flag inbox, patient analytics, prescription builder, evaluation logger.
import { store } from './store.js';
import { EXERCISES, EXERCISE_IDS, exerciseParams, errorLabel, errorInfo } from './exercises.js';
import { clinicKpis, adherence, patientAccuracy, streak, errorBreakdown, dailySeries, painTrend, topError } from './analytics.js';
import { repsBar, errorBars, painVsAccuracy, multiLine } from './charts.js';
import { scoreOf } from './proms.js';
import { bodySvg, regionLabel } from './painmap.js';
import { lessonsDone, LESSONS } from './learn.js';
import { mountEvaluation, refreshEvaluation } from './evaluation.js';
import { initials, openReport } from './patient.js';
import { sectionOf, sectionTitle } from './nav.js';
import { renderScreenings } from './screenings.js';
import { renderLab, destroyLab } from './gonio.js';
import { renderCases } from './cases.js';
import { renderPractical, destroyPractical } from './practical.js';
import { renderCompare } from './compare.js';
import { allValues, gradeOf, sentence } from './bodyscan.js';
import { $, escapeHtml, icon, refreshIcons, openModal, toast, fmtDate, fmtDateTime, timeAgo, dayKey } from './utils.js';

let root;
let alertFilter = 'open';
let analyticsPatient = null;
let analyticsExercise = 'all';
let builderPatient = 'new';
let lastAlertIds = new Set();

const ALERT_META = {
  pain_gate: { label: 'Pain gate', icon: 'thermometer', bg: 'var(--bad-50)', fg: 'var(--bad)' },
  flare_up: { label: 'Flare-up', icon: 'trending-up', bg: 'var(--warn-50)', fg: 'var(--warn)' },
  chatbot: { label: 'Warning symptoms', icon: 'message-circle-warning', bg: 'var(--bad-50)', fg: 'var(--bad)' },
};

export function mountClinician(el) {
  root = el;
  lastAlertIds = new Set(store.state.alerts.map((a) => a.id));
  store.subscribe((reason) => {
    if (store.ui.role !== 'clinician') return;
    if (reason === 'settings' || reason === 'nav') return;
    const sec = sectionOf('clinician');
    if (sec === 'builder' && reason !== 'reset' && reason !== 'cloud') return;
    if (sec === 'eval') { refreshEvaluation(); return; }
    if ((sec === 'lab' || sec === 'cases' || sec === 'practical') && reason !== 'reset' && reason !== 'external') return;
    render();
  });
  render();
}

const SUBS = {
  overview: '',
  screenings: 'People who ran the self check-up. Review the possible causes and camera results, then take them on.',
  analytics: 'Deep dive into one patient: form, errors, pain and outcomes.',
  builder: 'Write a home program and give the patient an access code.',
  practical: 'Read the case, place the goniometer, write the reading. Every step is marked out of 10.',
  lab: 'Practise goniometry: measure the angle, then compare with the AI reading.',
  cases: 'Clinical reasoning drills built from common outpatient presentations.',
  eval: 'Log real trials to measure how accurate the pose AI and chatbot triage are.',
};

export function render() {
  if (!root) return;
  if (!analyticsPatient || !store.getPatient(analyticsPatient)) analyticsPatient = store.getPatients()[0]?.id;
  destroyLab();
  destroyPractical();
  const sec = sectionOf('clinician');
  const k = clinicKpis();
  root.innerHTML = `
    <div class="page-head"><div><h1 class="section-title">${escapeHtml(sectionTitle('clinician', sec))}</h1><p class="section-sub mt-2 mb-0">${escapeHtml(SUBS[sec] || '')}</p></div></div>
    <div data-body></div>`;
  const body = root.querySelector('[data-body]');
  if (sec === 'overview') renderOverview(body, k);
  else if (sec === 'screenings') renderScreenings(body, { onBuilder: openBuilderFor, onAnalytics: openAnalytics });
  else if (sec === 'analytics') renderAnalytics(body);
  else if (sec === 'builder') renderBuilder(body);
  else if (sec === 'practical') renderPractical(body);
  else if (sec === 'lab') renderLab(body);
  else if (sec === 'cases') renderCases(body);
  else mountEvaluation(body);
  refreshIcons(root);
}

function go(section) {
  window.dispatchEvent(new CustomEvent('pg:go', { detail: { role: 'clinician', section } }));
}

export function openAnalytics(pid) {
  analyticsPatient = pid;
  go('analytics');
}

export function openBuilderFor(pid) {
  builderPatient = pid;
  go('builder');
}

// ---------------- Overview ----------------
function renderOverview(body, k) {
  const alerts = store.getAlerts({ status: alertFilter });
  const newIds = new Set();
  store.state.alerts.forEach((a) => { if (!lastAlertIds.has(a.id)) newIds.add(a.id); });
  lastAlertIds = new Set(store.state.alerts.map((a) => a.id));
  const newScreens = store.getRecords('screenings').filter((x) => x.status === 'new');
  body.innerHTML = `
    <p class="ward-lede">${k.openAlerts ? `<button class="lede-red" data-jump>${k.openAlerts} red ${k.openAlerts === 1 ? 'flag needs' : 'flags need'} a call.</button> ` : 'No open red flags. '}${newScreens.length ? `<button class="lede-new" data-go="screenings">${newScreens.length} new check-up${newScreens.length === 1 ? '' : 's'} to read.</button> ` : ''}${k.activePatients} outpatients on home programs, ${k.adherence}% kept up this week, ${k.accuracy}% clean reps.</p>
    <section class="ward" aria-label="Patients">
      <div class="table-wrap"><table>
        <thead><tr><th>Patient</th><th>Last 7 days</th><th>Kept up</th><th>Clean reps</th><th>Pain</th><th>Watch</th></tr></thead>
        <tbody>${store.getPatients().map(wardRow).join('')}</tbody>
      </table></div>
    </section>
    <section class="inbox" data-inbox>
      <div class="flex flex-wrap justify-between items-end gap-3 mb-3">
        <div><h2 class="h2">Red-flag inbox</h2><div class="card-sub">Pain locks, flare-ups after sessions, and warning symptoms from the chat and check-up</div></div>
        <div class="tabs pills">${['open', 'reviewed', 'all'].map((f) => `<button class="tab ${alertFilter === f ? 'active' : ''}" data-filter="${f}">${f[0].toUpperCase() + f.slice(1)}</button>`).join('')}</div>
      </div>
      <div class="card">
        ${alerts.length ? alerts.map((a) => alertItem(a, newIds.has(a.id))).join('') : `<div class="empty">${icon('shield-check')}<div class="font-medium">No ${alertFilter === 'all' ? '' : alertFilter} alerts</div><div>Alerts from patients appear here straight away.</div></div>`}
      </div>
    </section>`;
  body.querySelector('[data-jump]')?.addEventListener('click', () => body.querySelector('[data-inbox]').scrollIntoView({ behavior: 'smooth', block: 'start' }));
  body.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => { alertFilter = b.dataset.filter; render(); }));
  body.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
  body.querySelectorAll('[data-inspect]').forEach((b) => b.addEventListener('click', () => inspectAlert(b.dataset.inspect)));
  body.querySelectorAll('[data-quick-review]').forEach((b) => b.addEventListener('click', () => {
    store.resolveAlert(b.dataset.quickReview, 'Reviewed and contacted patient.', store.getPatient(store.state.alerts.find((x) => x.id === b.dataset.quickReview)?.patientId)?.clinician || '');
    toast('Alert marked as reviewed', 'success');
  }));
  body.querySelectorAll('[data-roster]').forEach((b) => b.addEventListener('click', () => openAnalytics(b.dataset.roster)));
}

function alertItem(a, isNew) {
  const p = store.getPatient(a.patientId);
  const meta = ALERT_META[a.type] || ALERT_META.chatbot;
  return `
    <div class="alert-item ${a.status} ${a.severity} ${isNew ? 'new-flash' : ''}">
      <div class="alert-icon" style="background:${meta.bg};color:${meta.fg}">${icon(meta.icon)}</div>
      <div class="min-w-0">
        <div class="flex flex-wrap items-center gap-2">
          <span class="font-semibold">${escapeHtml(p?.name || 'Unknown patient')}</span>
          <span class="badge ${a.severity === 'high' ? 'badge-red' : 'badge-amber'}">${a.severity === 'high' ? 'High' : 'Medium'}</span>
          <span class="badge badge-slate">${meta.label}</span>
          ${a.status === 'reviewed' ? `<span class="badge badge-teal">${icon('check')} Reviewed</span>` : ''}
        </div>
        <div class="alert-quote" dir="auto">${a.type === 'chatbot' ? `"${escapeHtml(a.message)}"` : escapeHtml(a.message)}</div>
        <div class="text-xs muted mt-1">${fmtDateTime(a.createdAt)}, ${timeAgo(a.createdAt)}. PT: ${escapeHtml(p?.clinician || '-')}</div>
      </div>
      <div class="flex flex-col gap-2">
        <button class="btn btn-ghost btn-sm" data-inspect="${a.id}">${icon('search')} Inspect</button>
        ${a.status === 'open' ? `<button class="btn btn-primary btn-sm" data-quick-review="${a.id}">${icon('phone-call')} Reviewed</button>` : ''}
      </div>
    </div>`;
}

/** One line on the ward board. The seven boxes are the last seven days, ticked when the patient exercised. */
function wardRow(p) {
  const adh = adherence(p.id);
  const acc = patientAccuracy(p.id, 14);
  const open = store.getAlerts({ status: 'open', patientId: p.id }).length;
  const top = topError(p.id);
  const pain = store.getPainLogs(p.id).slice(-1)[0];
  const days = new Set(store.getSessions(p.id).map((s) => dayKey(s.date)));
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - (6 - i)); return d; });
  const isNew = p.source === 'self';
  return `
    <tr class="${open ? 'red' : isNew ? 'new' : ''}">
      <td><button class="ward-name" data-roster="${p.id}">${escapeHtml(p.name)}</button><span>${escapeHtml(p.condition || '')}</span></td>
      <td><span class="ward-week" role="img" aria-label="${week.filter((d) => days.has(dayKey(d))).length} of 7 days">${week.map((d) => `<i class="${days.has(dayKey(d)) ? 'on' : ''}" title="${fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' })}"></i>`).join('')}</span></td>
      <td class="n">${isNew && !days.size ? '-' : `${adh}%`}</td>
      <td class="n">${acc !== null ? `${acc}%` : '-'}</td>
      <td class="n ${pain && pain.value >= 6 ? 'hot' : ''}">${pain ? `${pain.value}/10` : '-'}</td>
      <td class="w">${open ? `<b>${open === 1 ? 'Open red flag' : `${open} open red flags`}</b>` : isNew ? '<b>Waiting for a PT</b>' : top ? escapeHtml(errorLabel(top.key)) : 'Nothing'}</td>
    </tr>`;
}

function inspectAlert(id) {
  const a = store.state.alerts.find((x) => x.id === id);
  if (!a) return;
  const p = store.getPatient(a.patientId);
  const meta = ALERT_META[a.type] || ALERT_META.chatbot;
  const d = a.detail || {};
  let detailHtml = '';
  if (a.type === 'chatbot') {
    const chat = store.getChat(a.patientId);
    const idx = chat.findIndex((m) => m.role === 'user' && m.text === a.message);
    const ctx = idx >= 0 ? chat.slice(Math.max(0, idx - 2), idx + 2) : [];
    detailHtml = `
      <div class="label mb-1">Patient's exact message</div>
      <blockquote class="quote-box" ${/[\u0600-\u06FF]/.test(a.message) ? 'dir="rtl"' : ''}>"${escapeHtml(a.message)}"</blockquote>
      <div class="flex flex-wrap gap-2 mt-3">${(d.matched || []).map((m) => `<span class="badge badge-red">${icon('tag')} ${escapeHtml(m)}</span>`).join('')}<span class="badge badge-slate">Language: ${d.language === 'ar' ? 'Arabic' : 'English'}</span></div>
      ${ctx.length ? `<div class="label mt-4 mb-2">Conversation context</div><div class="flex flex-col gap-2 p-3 rounded-lg" style="background:var(--paper)">${ctx.map((m) => `<div class="msg ${m.role} ${m.flagged ? 'flagged' : ''} ${m.triage ? 'triage' : ''}" style="max-width:100%">${escapeHtml(m.text)}</div>`).join('')}</div>` : ''}`;
  } else {
    detailHtml = `
      <div class="grid grid-cols-3 gap-3">
        <div class="dose"><div class="v">${d.preVAS ?? '-'}/10</div><div class="l">Pre-session pain</div></div>
        <div class="dose"><div class="v">${a.type === 'pain_gate' ? `${d.maxPain}/10` : `${d.postVAS ?? '-'}/10`}</div><div class="l">${a.type === 'pain_gate' ? 'Max safe threshold' : 'Post-session pain'}</div></div>
        <div class="dose"><div class="v" style="font-size:.9rem">${escapeHtml(EXERCISES[d.exerciseId]?.name || '-')}</div><div class="l">Exercise</div></div>
      </div>
      <p class="muted mt-3">${escapeHtml(a.message)}</p>`;
  }
  const body = `
    <div class="flex items-center gap-3 mb-4">
      <div class="avatar avatar-sm" style="background:${p?.avatarColor || 'var(--cobalt)'}">${initials(p?.name || '?')}</div>
      <div><div class="font-bold">${escapeHtml(p?.name || '')}</div><div class="text-xs muted">${escapeHtml(p?.condition || '')}. Code ${escapeHtml(p?.code || '')}</div></div>
    </div>
    <div class="flex flex-wrap gap-2 mb-4">
      <span class="badge" style="background:${meta.bg};color:${meta.fg}">${icon(meta.icon)} ${meta.label}</span>
      <span class="badge ${a.severity === 'high' ? 'badge-red' : 'badge-amber'}">${a.severity === 'high' ? 'High' : 'Medium'} priority</span>
      <span class="badge badge-slate">${icon('clock')} ${fmtDateTime(a.createdAt)}</span>
    </div>
    ${detailHtml}
    <div class="divider"></div>
    ${a.status === 'reviewed'
      ? `<div class="info-banner blue">${icon('check-circle-2', 'mt-0.5')}<div><b>Reviewed ${fmtDateTime(a.reviewedAt)}</b>${a.reviewer ? ` by ${escapeHtml(a.reviewer)}` : ''}<br/>${escapeHtml(a.reviewNote || '')}</div></div>`
      : `<div class="field"><label class="label">Clinical follow-up note</label><textarea class="textarea" data-note placeholder="e.g. Called patient, advised rest + ice, booked clinic visit for tomorrow 10:00."></textarea></div>`}`;
  const footer = document.createElement('div');
  footer.className = 'flex flex-wrap justify-between gap-2 w-full';
  footer.innerHTML = `
    <button class="btn btn-ghost" data-act="analytics">${icon('activity')} Patient analytics</button>
    <div class="flex gap-2">${a.status === 'reviewed' ? `<button class="btn btn-ghost" data-act="reopen">${icon('rotate-ccw')} Reopen</button>` : `<button class="btn btn-primary" data-act="resolve">${icon('phone-call')} Mark reviewed, patient contacted</button>`}</div>`;
  const m = openModal({ title: `${icon('siren')} Alert details`, body, footer, size: 'lg', tone: a.status === 'open' && a.severity === 'high' ? 'danger' : '' });
  footer.querySelector('[data-act="analytics"]').addEventListener('click', () => { m.close(); openAnalytics(a.patientId); });
  footer.querySelector('[data-act="resolve"]')?.addEventListener('click', () => {
    const note = m.body.querySelector('[data-note]')?.value.trim() || 'Reviewed and contacted patient.';
    store.resolveAlert(a.id, note, p?.clinician || '');
    m.close();
    toast('Alert marked as reviewed / patient contacted', 'success');
  });
  footer.querySelector('[data-act="reopen"]')?.addEventListener('click', () => { store.reopenAlert(a.id); m.close(); toast('Alert reopened', 'info'); });
}

// ---------------- Analytics ----------------
function extrasHtml(p) {
  const pr = store.getRecords('proms', p.id);
  const maps = store.getRecords('painMaps', p.id);
  const lastMap = maps[maps.length - 1];
  const scr = store.getRecords('screenings', p.id).slice(-1)[0];
  const post = store.getRecords('postureChecks', p.id).slice(-1)[0];
  const scan = store.getRecords('bodyScans', p.id).slice(-1)[0];
  const scanLines = scan ? Object.entries(allValues(scan)).filter(([key, v]) => gradeOf(key, v) !== 'ok') : [];
  const done = lessonsDone(p.id);
  return `
    <div class="grid gap-5 xl:grid-cols-3 mb-5">
      <div class="card card-pad">
        <h3 class="card-title">${icon('clipboard-check')} Weekly check-ins</h3>
        <div class="card-sub mb-3">${pr.length ? `${pr.length} completed. PSFS up and PEG down means improvement` : 'No check-ins yet'}</div>
        ${pr.length ? '<div class="chart-box sm"><canvas id="cl-proms"></canvas></div>' : ''}
        ${pr.length ? `<div class="text-sm mt-2">Latest activities: ${escapeHtml(pr[pr.length - 1].psfs.map((x) => `${x.activity} (${x.score}/10)`).join(', '))}</div>` : ''}
      </div>
      <div class="card card-pad">
        <h3 class="card-title">${icon('locate-fixed')} Latest pain map</h3>
        <div class="card-sub mb-3">${lastMap ? fmtDateTime(lastMap.date) : 'Not shared yet'}</div>
        ${lastMap ? `<div class="flex gap-3 justify-center">${bodySvg(lastMap.regions, 'front', { size: 110 })}${bodySvg(lastMap.regions, 'back', { size: 110 })}</div><div class="text-sm mt-2">${Object.entries(lastMap.regions).sort((a, b) => b[1].level - a[1].level).slice(0, 3).map(([id, v]) => `${escapeHtml(regionLabel(id))} ${v.level}/10${v.quality === 'tingling' ? ' (tingling)' : ''}`).join(', ')}</div>` : ''}
      </div>
      <div class="card card-pad">
        <h3 class="card-title">${icon('scan-search')} Check-up, posture, education</h3>
        <div class="flex flex-col mt-2">
          <div class="err-row"><span>Self check-up</span><span class="text-sm">${scr ? `${escapeHtml(scr.region || '-')}, ${escapeHtml(scr.outcome || '-')}` : 'None'}</span></div>
          ${scr && scr.results?.length ? scr.results.map((r) => `<div class="err-row"><span class="text-sm">${escapeHtml(r.measure)}</span><span class="badge ${r.status === 'limited' ? 'badge-tape' : 'badge-teal'}">${r.value ?? '-'}° of ${r.normal}°</span></div>`).join('') : ''}
          <div class="err-row"><span>Head-forward posture</span><span class="text-sm">${post ? `${post.forward}°` : 'Not scanned'}</span></div>
          <div class="err-row" style="align-items:flex-start"><span>Body scan</span><span class="text-sm text-right">${scan ? `${fmtDate(scan.date)}. ${scanLines.length ? scanLines.map(([key, v]) => escapeHtml(sentence(key, v).replace(/^Your /, '').replace(/^./, (x) => x.toUpperCase()).replace(/^Sits/, key === 'kneeL' ? 'Left knee sits' : 'Right knee sits'))).join(' ') : 'Even.'}` : 'Not done'}</span></div>
          <div class="err-row"><span>Lessons finished</span><span class="text-sm">${done} of ${LESSONS.length}</span></div>
        </div>
      </div>
    </div>`;
}

function renderAnalytics(body) {
  const p = store.getPatient(analyticsPatient);
  if (!p) { body.innerHTML = '<div class="empty">No patients</div>'; return; }
  const exIds = p.prescription.exercises.map((e) => e.exerciseId);
  const sessionEx = Array.from(new Set(store.getSessions(p.id).map((s) => s.exerciseId)));
  const allEx = Array.from(new Set([...exIds, ...sessionEx]));
  if (analyticsExercise !== 'all' && !allEx.includes(analyticsExercise)) analyticsExercise = 'all';
  const sessions = store.getSessions(p.id).filter((s) => analyticsExercise === 'all' || s.exerciseId === analyticsExercise);
  const recent = sessions.slice(-16);
  const breakdown = errorBreakdown(p.id, analyticsExercise === 'all' ? null : analyticsExercise);
  const series = dailySeries(p.id);
  const top = breakdown[0];
  const topInfo = top ? errorInfo(top[0]) : null;
  const trend = painTrend(p.id);
  const totalErr = breakdown.reduce((a, [, n]) => a + n, 0);
  body.innerHTML = `
    <div class="card card-pad mb-5 flex flex-wrap gap-4 items-center">
      <div class="avatar" style="background:${p.avatarColor || 'var(--cobalt)'}">${initials(p.name)}</div>
      <div class="flex-1 min-w-[200px]">
        <select class="select font-semibold" style="max-width:340px" data-ap>${store.getPatients().map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${escapeHtml(x.name)}</option>`).join('')}</select>
        <div class="text-sm muted mt-1">${escapeHtml(p.condition || '')}. PT ${escapeHtml(p.clinician)}. Code <b>${escapeHtml(p.code)}</b></div>
      </div>
      <button class="btn btn-ghost" data-report>${icon('printer')} Report</button>
      <select class="select" style="width:auto" data-aex>
        <option value="all">All exercises</option>
        ${allEx.map((id) => `<option value="${id}" ${analyticsExercise === id ? 'selected' : ''}>${escapeHtml(EXERCISES[id]?.name || id)}</option>`).join('')}
      </select>
      <button class="btn btn-ghost" data-edit-rx>${icon('clipboard-pen-line')} Edit prescription</button>
    </div>
    <div class="kpi-strip mb-5" style="--n:5">
      <div class="kpi"><div class="kpi-label">Sessions logged</div><div class="kpi-value">${sessions.length}</div></div>
      <div class="kpi"><div class="kpi-label">Form accuracy</div><div class="kpi-value">${patientAccuracy(p.id) ?? '-'}${patientAccuracy(p.id) !== null ? '%' : ''}</div></div>
      <div class="kpi"><div class="kpi-label">7-day adherence</div><div class="kpi-value">${adherence(p.id)}%</div></div>
      <div class="kpi"><div class="kpi-label">Daily streak</div><div class="kpi-value">${streak(p.id)}</div></div>
      <div class="kpi"><div class="kpi-label">Pain trend (second half vs first)</div><div class="kpi-value" style="color:${trend > 0 ? 'var(--bad)' : 'var(--ink)'}">${trend > 0 ? '+' : ''}${trend}</div><div class="text-sm ${trend <= 0 ? 'ok-t' : 'bad-t'}">${trend <= 0 ? 'Improving or stable' : 'Worsening'}</div></div>
    </div>
    ${extrasHtml(p)}
    <h2 class="h2 mt-8 mb-4">Before and after</h2><div data-compare class="mb-6"></div>
    <div class="grid gap-5 xl:grid-cols-2">
      <div class="card card-pad">
        <h3 class="card-title">${icon('bar-chart-3')} Correct vs. incorrect reps</h3>
        <div class="card-sub mb-3">Per session, last ${recent.length}</div>
        <div class="chart-box"><canvas id="cl-reps"></canvas></div>
      </div>
      <div class="card card-pad">
        <h3 class="card-title">${icon('scan-search')} Biomechanical error breakdown</h3>
        <div class="card-sub mb-3">${totalErr} failed reps by compensation type</div>
        ${top ? `<div class="info-banner mb-3" style="background:var(--bad-50);border-color:var(--bad);color:var(--red-ink)">${icon('crosshair', 'mt-0.5')}<div><b>Most frequent compensation: ${escapeHtml(topInfo?.label || top[0])}</b> (${top[1]}x, ${Math.round((top[1] / totalErr) * 100)}%). Focus for next outpatient visit: ${escapeHtml(topInfo?.fix || '')}</div></div>` : ''}
        <div class="chart-box sm">${breakdown.length ? '<canvas id="cl-errors"></canvas>' : `<div class="empty">${icon('award')}<div>No compensation errors logged</div></div>`}</div>
      </div>
    </div>
    <div class="card card-pad mt-5">
      <h3 class="card-title">${icon('activity')} Pain trend vs. form accuracy</h3>
      <div class="card-sub mb-3">Daily averages. VAS pain on the right axis, AI-graded accuracy on the left</div>
      <div class="chart-box" style="height:320px"><canvas id="cl-pain"></canvas></div>
    </div>
    <div class="card mt-5">
      <div class="card-pad pb-2"><h3 class="card-title">${icon('table')} Recent sessions</h3></div>
      <div class="table-wrap"><table class="tbl">
        <thead><tr><th>Date</th><th>Exercise</th><th class="num">Correct</th><th class="num">Incorrect</th><th class="num">Accuracy</th><th class="num">Pain</th><th>Errors</th><th>Mode</th></tr></thead>
        <tbody>${sessions.slice(-10).reverse().map((s) => `<tr>
          <td class="whitespace-nowrap">${fmtDateTime(s.date)}</td><td class="whitespace-nowrap">${escapeHtml(EXERCISES[s.exerciseId]?.name || '')}</td>
          <td class="num" style="color:var(--ok);font-weight:600">${s.correct}</td><td class="num" style="color:var(--bad);font-weight:600">${s.incorrect}</td>
          <td class="num">${s.accuracy}%</td><td class="num whitespace-nowrap">${s.preVAS}, ${s.postVAS ?? '-'}</td>
          <td class="text-xs">${Object.entries(s.errors || {}).map(([k2, n]) => `${escapeHtml(errorLabel(k2))}: ${n}x`).join(', ') || '<span class="muted">None</span>'}</td>
          <td><span class="badge ${s.mode === 'sim' ? 'badge-violet' : 'badge-slate'}">${s.mode}</span></td></tr>`).join('') || '<tr><td colspan="8" class="empty">No sessions</td></tr>'}</tbody>
      </table></div>
    </div>`;
  repsBar($('#cl-reps'), recent.map((s) => `${fmtDate(s.date)}${analyticsExercise === 'all' && exIds.length > 1 ? ` ${EXERCISES[s.exerciseId]?.region[0]}` : ''}`), recent.map((s) => s.correct), recent.map((s) => s.incorrect));
  if (breakdown.length) errorBars($('#cl-errors'), breakdown.map(([k2]) => errorLabel(k2)), breakdown.map(([, n]) => n));
  painVsAccuracy($('#cl-pain'), series.map((d) => fmtDate(d.day)), series.map((d) => d.prePain), series.map((d) => d.postPain), series.map((d) => d.accuracy));
  renderCompare(body.querySelector('[data-compare]'), p, { readOnly: true });
  body.querySelector('[data-ap]').addEventListener('change', (e) => { analyticsPatient = e.target.value; analyticsExercise = 'all'; render(); });
  body.querySelector('[data-aex]').addEventListener('change', (e) => { analyticsExercise = e.target.value; render(); });
  body.querySelector('[data-edit-rx]').addEventListener('click', () => openBuilderFor(p.id));
  body.querySelector('[data-report]').addEventListener('click', () => openReport(p));
  const pr = store.getRecords('proms', p.id);
  if (pr.length) {
    multiLine($('#cl-proms'), pr.map((r) => fmtDate(r.date)), [
      { label: 'Function (PSFS)', data: pr.map((r) => scoreOf(r).psfs), color: '#2B6A5C' },
      { label: 'Pain impact (PEG)', data: pr.map((r) => scoreOf(r).peg), color: '#D93B30' },
    ], { min: 0, max: 10, step: 2 });
  }
}

// ---------------- Prescription builder ----------------
function renderBuilder(body) {
  const p = builderPatient === 'new' ? null : store.getPatient(builderPatient);
  if (builderPatient !== 'new' && !p) builderPatient = 'new';
  const rxMap = {};
  (p?.prescription.exercises || []).forEach((e) => { rxMap[e.exerciseId] = e; });
  const val = (v) => escapeHtml(v ?? '');
  body.innerHTML = `
    <form class="grid gap-5 xl:grid-cols-[1fr_360px]" data-form novalidate>
      <div class="flex flex-col gap-5">
        <div class="card card-pad">
          <div class="flex flex-wrap justify-between items-center gap-3 mb-4">
            <div><h3 class="card-title">${icon('user-plus')} Patient</h3><div class="card-sub">Create a new outpatient or update an existing home exercise program (HEP)</div></div>
            <select class="select" style="width:auto;min-width:240px" data-bp>
              <option value="new" ${!p ? 'selected' : ''}>+ New patient</option>
              ${store.getPatients().map((x) => `<option value="${x.id}" ${p && x.id === p.id ? 'selected' : ''}>${escapeHtml(x.name)} (${escapeHtml(x.code)})</option>`).join('')}
            </select>
          </div>
          <div class="grid gap-4 md:grid-cols-6">
            <div class="field md:col-span-3"><label class="label">Full name *</label><input class="input" name="name" required value="${val(p?.name)}" placeholder="e.g. Mariam Tarek" /></div>
            <div class="field"><label class="label">Age</label><input class="input" name="age" type="number" min="5" max="110" value="${val(p?.age)}" /></div>
            <div class="field md:col-span-2"><label class="label">Sex</label><select class="select" name="sex">${['Female', 'Male'].map((s) => `<option ${p?.sex === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
            <div class="field md:col-span-4"><label class="label">Condition / diagnosis (documented by clinician)</label><input class="input" name="condition" value="${val(p?.condition)}" placeholder="e.g. Post-op ACL reconstruction, week 6" /></div>
            <div class="field md:col-span-2"><label class="label">Affected side</label><select class="select" name="side">${['right', 'left', 'bilateral'].map((s) => `<option value="${s}" ${p?.side === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}</select></div>
            <div class="field md:col-span-3"><label class="label">Assigned MSA PT student *</label><input class="input" name="clinician" required value="${val(p?.clinician)}" placeholder="e.g. Mariam El-Sayed" /></div>
            <div class="field md:col-span-3"><label class="label">Student level / role</label><input class="input" name="clinicianRole" value="${val(p?.clinicianRole || 'PT Intern')}" /></div>
          </div>
        </div>
        <div class="card card-pad">
          <h3 class="card-title mb-1">${icon('dumbbell')} Exercises & thresholds</h3>
          <div class="card-sub mb-4">Dosage and AI angle/safety thresholds are applied live by the pose coach</div>
          <div class="grid gap-4">
            ${EXERCISE_IDS.map((id) => {
              const ex = EXERCISES[id];
              const on = !!rxMap[id] || (!p && id === 'shoulder_abduction');
              const prm = exerciseParams(id, rxMap[id]);
              return `<div class="ex-pick ${on ? 'on' : ''}" data-ex="${id}">
                <label class="check font-bold"><input type="checkbox" name="ex_${id}" ${on ? 'checked' : ''} /> <span class="ex-icon" style="width:34px;height:34px;border-radius:10px">${icon(ex.icon)}</span> ${escapeHtml(ex.name)} <span class="muted font-normal">${escapeHtml(ex.subtitle)}</span></label>
                <div class="grid gap-3 grid-cols-2 md:grid-cols-5 mt-3" data-ex-fields>
                  <div class="field"><label class="label">Sets</label><input class="input" type="number" min="1" max="10" name="${id}_sets" value="${prm.sets}" /></div>
                  <div class="field"><label class="label">Reps / set</label><input class="input" type="number" min="1" max="50" name="${id}_reps" value="${prm.reps}" /></div>
                  <div class="field"><label class="label">Hold (s)</label><input class="input" type="number" min="0" max="30" step="0.5" name="${id}_holdSec" value="${prm.holdSec}" /></div>
                  <div class="field"><label class="label" title="${escapeHtml(ex.thresholdHelp.targetAngle)}">Target angle °</label><input class="input" type="number" name="${id}_targetAngle" value="${prm.targetAngle}" /></div>
                  <div class="field"><label class="label" title="${escapeHtml(ex.thresholdHelp.tolerance)}">Tolerance °</label><input class="input" type="number" name="${id}_tolerance" value="${prm.tolerance}" /></div>
                </div>
                <div class="hint mt-2">${escapeHtml(ex.thresholdHelp.targetAngle)} ${escapeHtml(ex.thresholdHelp.tolerance)}</div>
              </div>`;
            }).join('')}
          </div>
        </div>
      </div>
      <div class="flex flex-col gap-5">
        <div class="card card-pad">
          <h3 class="card-title mb-3">${icon('shield-alert')} Safety gate</h3>
          <div class="field">
            <label class="label">Max safe baseline pain (workout locks at or above)</label>
            <div class="flex items-center gap-3"><input type="range" min="1" max="10" name="maxPain" value="${p?.prescription.maxPain ?? 7}" class="flex-1" data-mp /><span class="badge badge-red text-base" data-mpv>${p?.prescription.maxPain ?? 7}/10</span></div>
            <div class="hint">Default 7/10. A red-flag alert is sent to you when the gate triggers. Flare-up alerts fire when post-session pain rises by more than 2 points.</div>
          </div>
          <div class="field mt-4"><label class="label">Clinician notes for patient</label><textarea class="textarea" name="notes" placeholder="e.g. Pain-free range only, progress next visit">${val(p?.prescription.notes)}</textarea></div>
        </div>
        <div class="card card-pad">
          <h3 class="card-title mb-3">${icon('key-round')} Patient access code</h3>
          ${p ? `<div class="code-display">${escapeHtml(p.code)}</div><button type="button" class="btn btn-ghost btn-sm mt-3" data-regen>${icon('refresh-cw')} Regenerate code</button>` : '<div class="text-sm muted">A unique code (e.g. MSA-7K2Q) is generated on save. The patient enters it in the Patient Portal to load this plan instantly.</div>'}
          <div data-result class="mt-3"></div>
        </div>
        <button class="btn btn-primary btn-lg btn-block" type="submit">${icon('save')} ${p ? 'Update prescription' : 'Create patient & generate code'}</button>
      </div>
    </form>`;
  const form = body.querySelector('[data-form]');
  body.querySelector('[data-bp]').addEventListener('change', (e) => { builderPatient = e.target.value; render(); });
  const mp = form.querySelector('[data-mp]');
  mp.addEventListener('input', () => { form.querySelector('[data-mpv]').textContent = `${mp.value}/10`; });
  form.querySelectorAll('[data-ex]').forEach((card) => {
    const cb = card.querySelector('input[type="checkbox"]');
    const sync = () => {
      card.classList.toggle('on', cb.checked);
      card.querySelectorAll('[data-ex-fields] input').forEach((i) => { i.disabled = !cb.checked; });
    };
    cb.addEventListener('change', sync);
    sync();
  });
  body.querySelector('[data-regen]')?.addEventListener('click', () => {
    const code = store.regenerateCode(p.id);
    toast(`New access code: ${code}`, 'success');
    render();
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const name = String(fd.get('name') || '').trim();
    const clinician = String(fd.get('clinician') || '').trim();
    if (!name || !clinician) { toast('Patient name and assigned PT student are required', 'error'); return; }
    const exercises = EXERCISE_IDS.filter((id) => fd.get(`ex_${id}`)).map((id) => {
      const num = (k, def) => { const v = Number(fd.get(`${id}_${k}`)); return Number.isFinite(v) && v >= 0 ? v : def; };
      const d = EXERCISES[id].defaults;
      return {
        exerciseId: id,
        sets: Math.max(1, Math.round(num('sets', d.sets))),
        reps: Math.max(1, Math.round(num('reps', d.reps))),
        holdSec: num('holdSec', d.holdSec),
        targetAngle: num('targetAngle', d.targetAngle),
        tolerance: num('tolerance', d.tolerance),
      };
    });
    if (!exercises.length) { toast('Select at least one exercise', 'error'); return; }
    const bad = exercises.find((x) => {
      const [lo, hi] = EXERCISES[x.exerciseId].targetRange;
      return x.targetAngle < lo || x.targetAngle > hi;
    });
    if (bad) { toast(`Target angle for ${EXERCISES[bad.exerciseId].name} is outside a safe trackable range`, 'error', 5000); return; }
    const data = {
      id: p?.id,
      name,
      age: fd.get('age') ? Number(fd.get('age')) : null,
      sex: fd.get('sex'),
      condition: String(fd.get('condition') || '').trim(),
      side: fd.get('side'),
      clinician,
      clinicianRole: String(fd.get('clinicianRole') || '').trim(),
      prescription: { maxPain: Number(fd.get('maxPain')), notes: String(fd.get('notes') || '').trim(), exercises },
    };
    if (!p) data.avatarColor = ['#2B6A5C', '#2760D1', '#B26A00', '#6A4BC4', '#1C8F5A'][store.getPatients().length % 5];
    const saved = store.upsertPatient(data);
    builderPatient = saved.id;
    render();
    showCode(saved, !p);
  });
}

function showCode(p, isNew) {
  const footer = document.createElement('div');
  footer.className = 'flex flex-wrap justify-end gap-2 w-full';
  footer.innerHTML = `<button class="btn btn-ghost" data-act="copy">${icon('copy')} Copy code</button><button class="btn btn-primary" data-act="open">${icon('external-link')} Open in Patient Portal</button>`;
  const m = openModal({
    title: `${icon('check-circle-2')} ${isNew ? 'Patient created' : 'Prescription updated'}`,
    body: `<p class="muted mb-4">${escapeHtml(p.name)}'s home exercise program is live. Share this access code with the patient:</p><div class="code-display">${escapeHtml(p.code)}</div><p class="text-xs muted mt-3">Works immediately in the Patient Portal on this device, and on every synced device when Supabase sync is on.</p>`,
    footer,
    size: 'sm',
  });
  footer.querySelector('[data-act="copy"]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(p.code); toast('Code copied', 'success'); } catch { toast(`Code: ${p.code}`, 'info'); }
  });
  footer.querySelector('[data-act="open"]').addEventListener('click', () => {
    m.close();
    store.setActivePatient(p.id);
    window.dispatchEvent(new CustomEvent('pg:set-role', { detail: 'patient' }));
  });
}

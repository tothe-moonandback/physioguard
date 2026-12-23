// Clinic: queue of self check-ups. A PT reviews the possible causes and camera ROM results, takes the
// person on, and can adjust the starter program in the builder.
import { store } from './store.js';
import { REGIONS, SAFETY_QUESTIONS, ROM_TESTS, likelihoodWord } from './clinical.js';
import { EXERCISES, targetText } from './exercises.js';
import { escapeHtml, icon, refreshIcons, openModal, toast, fmtDateTime, timeAgo } from './utils.js';

let filter = 'new';

const OUTCOME = {
  limited: { label: 'Limited movement, starter program given', cls: 'badge-tape' },
  normal: { label: 'Normal movement, advised PT visit', cls: 'badge-teal' },
  referral: { label: 'Referred, no camera test', cls: 'badge-amber' },
  redflag: { label: 'Red flag, told to get checked today', cls: 'badge-solid-red' },
};

function go(section, detail = {}) {
  window.dispatchEvent(new CustomEvent('pg:go', { detail: { role: 'clinician', section, ...detail } }));
}

export function renderScreenings(body, { onBuilder, onAnalytics } = {}) {
  const all = store.getRecords('screenings').slice().reverse();
  const list = all.filter((s) => filter === 'all' || s.status === filter);
  const counts = { new: all.filter((s) => s.status === 'new').length, reviewed: all.filter((s) => s.status !== 'new').length, all: all.length };
  body.innerHTML = `
    <div class="flex flex-wrap justify-between items-end gap-3 mb-4">
      <div class="tabs pills">${[['new', 'New'], ['reviewed', 'Reviewed'], ['all', 'All']].map(([k, l]) => `<button class="tab ${filter === k ? 'active' : ''}" data-f="${k}">${l} <span class="muted">${counts[k]}</span></button>`).join('')}</div>
      <div class="text-sm muted">Self check-ups are screening tools, not diagnoses. Confirm in person.</div>
    </div>
    <div class="flex flex-col gap-4">
      ${list.length ? list.map(card).join('') : `<div class="card empty">${icon('scan-search')}<div class="font-medium">No ${filter === 'all' ? '' : filter} check-ups</div><div>When someone runs the self check-up in the patient app, it shows up here.</div></div>`}
    </div>`;
  refreshIcons(body);
  body.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; renderScreenings(body, { onBuilder, onAnalytics }); }));
  body.querySelectorAll('[data-review]').forEach((b) => b.addEventListener('click', () => {
    store.updateRecord('screenings', b.dataset.review, { status: 'reviewed', reviewedAt: new Date().toISOString() });
    toast('Marked as reviewed', 'success');
  }));
  body.querySelectorAll('[data-assign]').forEach((b) => b.addEventListener('click', () => assign(b.dataset.assign)));
  body.querySelectorAll('[data-builder]').forEach((b) => b.addEventListener('click', () => (onBuilder ? onBuilder(b.dataset.builder) : go('builder'))));
  body.querySelectorAll('[data-analytics]').forEach((b) => b.addEventListener('click', () => (onAnalytics ? onAnalytics(b.dataset.analytics) : go('analytics'))));
}

function card(s) {
  const p = store.getPatient(s.patientId);
  const r = REGIONS[s.region];
  const out = OUTCOME[s.outcome] || { label: 'Incomplete', cls: 'badge-slate' };
  const yesSafety = SAFETY_QUESTIONS.filter((q) => s.safety?.[q.id]);
  const yesAnswers = r ? r.questions.filter((q) => s.answers?.[q.id] === true) : [];
  return `
    <article class="card scr-card ${s.status === 'new' ? 'new' : ''}">
      <div class="scr-head">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2"><b class="text-lg">${escapeHtml(p?.name || 'Unknown')}</b><span class="badge ${out.cls}">${escapeHtml(out.label)}</span>${s.status === 'new' ? '<span class="badge badge-tape">New</span>' : ''}</div>
          <div class="text-sm muted mt-1">${fmtDateTime(s.date)}, ${timeAgo(s.date)}. ${r ? escapeHtml(r.name) : 'Area not given'}${s.side ? `, ${escapeHtml(s.side)} side` : ''}${s.age ? `, age group around ${s.age}` : ''}. ${s.lang === 'ar' ? 'Arabic' : 'English'}.</div>
        </div>
        <div class="flex flex-wrap gap-2">
          ${p ? `<button class="btn btn-ghost btn-sm" data-analytics="${p.id}">${icon('activity')} Analytics</button>` : ''}
          ${p && s.outcome === 'limited' ? `<button class="btn btn-ghost btn-sm" data-builder="${p.id}">${icon('clipboard-pen-line')} Adjust program</button>` : ''}
          ${p && p.source === 'self' ? `<button class="btn btn-primary btn-sm" data-assign="${s.id}">${icon('user-check')} Take on</button>` : ''}
          ${s.status === 'new' ? `<button class="btn btn-dark btn-sm" data-review="${s.id}">${icon('check')} Reviewed</button>` : ''}
        </div>
      </div>
      <div class="scr-body">
        <div>
          <div class="label mb-1">In their words</div>
          <blockquote class="quote-box" dir="auto">${escapeHtml(s.text || '')}</blockquote>
          ${yesSafety.length ? `<div class="info-banner mt-3" style="background:var(--bad-50);border-color:var(--bad);color:var(--red-ink)">${icon('octagon-alert', 'mt-0.5')}<div><b>Safety answers yes:</b> ${escapeHtml(yesSafety.map((q) => q.en).join(' '))}</div></div>` : ''}
          ${yesAnswers.length ? `<div class="text-sm mt-3"><b>Said yes to:</b> ${escapeHtml(yesAnswers.map((q) => q.en.replace(/\?$/, '')).join('; '))}</div>` : ''}
          ${s.painDuringTest ? `<div class="text-sm mt-2" style="color:var(--bad)">${icon('zap')} Reported pain during the movement test</div>` : ''}
        </div>
        <div>
          <div class="label mb-1">Possible causes, ranked</div>
          ${(s.issues || []).map((i, n) => `<div class="err-row"><span>${n === 0 ? '<b>' : ''}${escapeHtml(i.name)}${n === 0 ? '</b>' : ''}${i.urgent ? ' <span class="badge badge-red">exam soon</span>' : ''}</span><span class="badge ${likelihoodWord(i.score, s.issues[0].score).en === 'Likely' ? 'badge-red' : 'badge-slate'}" title="Screening score ${i.score}">${likelihoodWord(i.score, s.issues[0].score).en}</span></div>`).join('') || '<div class="text-sm muted">Not reached</div>'}
        </div>
        <div>
          <div class="label mb-1">Camera movement test</div>
          ${(s.results || []).map((x) => `<div class="rom-row" style="grid-template-columns:minmax(0,1fr) 84px"><div><div class="text-sm mb-2">${escapeHtml(x.measure)}${x.mode === 'sim' ? ' <span class="badge badge-violet">demo</span>' : ''}</div><div class="rom-meter"><div class="fill ${x.status === 'limited' ? 'low' : ''}" style="width:${x.value === null ? 0 : Math.min(100, (x.value / x.normal) * 100)}%"></div><div class="norm" style="left:${Math.min(100, (ROM_TESTS[x.testId].limitedBelow / x.normal) * 100)}%"></div></div></div><div class="num text-right" style="font-size:26px">${x.value ?? '-'}°</div></div>`).join('') || '<div class="text-sm muted">Not done</div>'}
          ${p && s.outcome === 'limited' ? `<div class="text-sm mt-3"><b>Starter program:</b> ${p.prescription.exercises.map((e) => `${escapeHtml(EXERCISES[e.exerciseId]?.name || e.exerciseId)} ${e.sets}x${e.reps} ${targetText(e.exerciseId, e.targetAngle)}`).join('; ')}</div>` : ''}
        </div>
      </div>
    </article>`;
}

function assign(screeningId) {
  const s = store.getRecords('screenings').find((x) => x.id === screeningId);
  const p = s && store.getPatient(s.patientId);
  if (!p) return;
  const body = document.createElement('div');
  body.innerHTML = `
    <p class="mt-0">${escapeHtml(p.name)} will see your name in their app, and their alerts and check-ins come to you.</p>
    <div class="grid gap-3 md:grid-cols-2">
      <div class="field"><label class="label">Your name</label><input class="input" data-n placeholder="e.g. Mariam El-Sayed" /></div>
      <div class="field"><label class="label">Role</label><input class="input" data-r placeholder="e.g. PT Intern, Level 4" /></div>
    </div>`;
  const footer = document.createElement('div');
  footer.className = 'flex justify-end gap-2 w-full';
  footer.innerHTML = `<button class="btn btn-ghost" data-c>Cancel</button><button class="btn btn-primary" data-ok>${icon('user-check')} Take on patient</button>`;
  const m = openModal({ title: `${icon('user-check')} Take on ${escapeHtml(p.name)}`, body, footer, size: 'md' });
  footer.querySelector('[data-c]').addEventListener('click', m.close);
  footer.querySelector('[data-ok]').addEventListener('click', () => {
    const name = body.querySelector('[data-n]').value.trim();
    if (!name) { toast('Enter your name', 'warning'); return; }
    m.close();
    store.updateRecord('screenings', s.id, { status: 'assigned', reviewedAt: new Date().toISOString(), assignedTo: name });
    store.upsertPatient({ id: p.id, clinician: name, clinicianRole: body.querySelector('[data-r]').value.trim(), source: 'self-assigned' });
    toast(`${p.name} is now your patient. Access code ${p.code}`, 'success', 5000);
  });
}

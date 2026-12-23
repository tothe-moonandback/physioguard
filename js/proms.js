// Weekly check-ins: patient-reported outcome measures that are free to use.
//  PSFS  Patient-Specific Functional Scale (Stratford 1995): 3 personal activities, 0 = unable, 10 = like before. MCID ~2.
//  PEG   Pain, Enjoyment, General activity (Krebs 2009): 3 items 0-10, lower is better. ~30% drop is meaningful.
//  GROC  Global Rating of Change (Jaeschke 1989): -7 to +7. +3 or more is a meaningful improvement.
import { store } from './store.js';
import { multiLine } from './charts.js';
import { $, escapeHtml, icon, refreshIcons, toast, fmtDate } from './utils.js';

const PEG = [
  { id: 'pain', en: 'What number best describes your pain on average in the past week?', ar: 'متوسط وجعك الأسبوع اللي فات؟', lo: 'No pain', hi: 'As bad as you can imagine' },
  { id: 'enjoy', en: 'How much has pain interfered with your enjoyment of life?', ar: 'الوجع أثر على استمتاعك بحياتك قد إيه؟', lo: 'Not at all', hi: 'Completely' },
  { id: 'activity', en: 'How much has pain interfered with your general activity?', ar: 'الوجع أثر على نشاطك العادي قد إيه؟', lo: 'Not at all', hi: 'Completely' },
];
const GROC = { '-7': 'A very great deal worse', '-5': 'Quite a bit worse', '-3': 'Somewhat worse', '-1': 'A tiny bit worse', 0: 'About the same', 1: 'A tiny bit better', 3: 'Somewhat better', 5: 'Quite a bit better', 7: 'A very great deal better' };
const SUGGEST = ['Lifting my arm to a shelf', 'Climbing stairs', 'Sleeping on my side', 'Carrying shopping bags', 'Getting up from a chair', 'Walking 20 minutes', 'Gaming or working for 2 hours', 'Praying (sujood)'];

export function promsDue(patientId) {
  const list = store.getRecords('proms', patientId);
  if (!list.length) return true;
  return Date.now() - new Date(list[list.length - 1].date).getTime() > 6.5 * 86400000;
}

const avg = (arr) => (arr.length ? Math.round((arr.reduce((a, b) => a + b, 0) / arr.length) * 10) / 10 : null);

export function scoreOf(rec) {
  return { psfs: avg(rec.psfs.map((x) => x.score)), peg: avg(PEG.map((q) => rec.peg[q.id])), groc: rec.groc };
}

let form = null;

export function renderProms(host, patient) {
  const list = store.getRecords('proms', patient.id);
  const first = list[0];
  const last = list[list.length - 1];
  if (!form || form.pid !== patient.id) {
    form = {
      pid: patient.id,
      activities: last ? last.psfs.map((x) => x.activity) : ['', '', ''],
      scores: last ? last.psfs.map(() => 5) : [5, 5, 5],
      peg: { pain: 5, enjoy: 5, activity: 5 },
      groc: 0,
    };
  }
  const s0 = first ? scoreOf(first) : null;
  const s1 = last ? scoreOf(last) : null;
  const dPsfs = s0 && s1 && list.length > 1 ? Math.round((s1.psfs - s0.psfs) * 10) / 10 : null;
  const dPeg = s0 && s1 && list.length > 1 && s0.peg ? Math.round(((s0.peg - s1.peg) / s0.peg) * 100) : null;
  const due = promsDue(patient.id);
  host.innerHTML = `
    <div class="kpi-strip mb-5" style="--n:3">
      <div class="kpi"><div class="kpi-label">Function score (PSFS, higher is better)</div><div class="kpi-value">${s1 ? s1.psfs : '-'}<span class="text-base muted" style="font-family:var(--text);font-weight:400"> /10</span></div><div class="text-sm ${dPsfs >= 2 ? 'ok-t' : 'muted'}">${dPsfs === null ? 'Two check-ins needed for a trend' : `${dPsfs >= 0 ? '+' : ''}${dPsfs} since your first check-in${dPsfs >= 2 ? ', a meaningful improvement' : ''}`}</div></div>
      <div class="kpi"><div class="kpi-label">Pain impact (PEG, lower is better)</div><div class="kpi-value">${s1 ? s1.peg : '-'}<span class="text-base muted" style="font-family:var(--text);font-weight:400"> /10</span></div><div class="text-sm ${dPeg >= 30 ? 'ok-t' : 'muted'}">${dPeg === null ? 'Two check-ins needed for a trend' : `${dPeg >= 0 ? `${dPeg}% lower` : `${-dPeg}% higher`} than at the start${dPeg >= 30 ? ', a meaningful change' : ''}`}</div></div>
      <div class="kpi ${due ? 'alert' : ''}"><div class="kpi-label">Next check-in</div><div class="kpi-value" style="font-size:36px;margin-top:14px">${due ? 'Due now' : fmtDate(new Date(new Date(last.date).getTime() + 7 * 86400000))}</div><div class="text-sm muted">${list.length} completed</div></div>
    </div>
    <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_420px]">
      <form class="card card-pad" data-form>
        <h3 class="card-title">${icon('list-checks')} This week's check-in</h3>
        <div class="card-sub mb-4">Takes about a minute. Your PT sees the scores.</div>
        <div class="label mb-1">1. Three activities you find hard because of your problem</div>
        <div class="hint mb-3">Rate each one: 0 means you can't do it at all, 10 means you can do it like before the problem. ${first ? 'Keep the same activities every week so the score is comparable.' : ''}</div>
        ${form.activities.map((a, i) => `
          <div class="psfs-row">
            <input class="input" data-act="${i}" placeholder="Activity ${i + 1}" value="${escapeHtml(a)}" ${first ? 'readonly' : ''} list="psfs-suggest" dir="auto" />
            <input type="range" min="0" max="10" value="${form.scores[i]}" data-sc="${i}" aria-label="Ability for activity ${i + 1}" />
            <b class="num" data-scv="${i}">${form.scores[i]}</b>
          </div>`).join('')}
        <datalist id="psfs-suggest">${SUGGEST.map((x) => `<option value="${escapeHtml(x)}"></option>`).join('')}</datalist>
        <div class="divider"></div>
        <div class="label mb-3">2. Pain over the past week</div>
        ${PEG.map((q) => `
          <div class="mb-4">
            <div class="text-sm mb-1">${escapeHtml(q.en)} <span class="muted" dir="rtl">${q.ar}</span></div>
            <div class="psfs-row" style="grid-template-columns:minmax(0,1fr) 44px"><input type="range" min="0" max="10" value="${form.peg[q.id]}" data-peg="${q.id}" aria-label="${escapeHtml(q.en)}" /><b class="num" data-pegv="${q.id}">${form.peg[q.id]}</b></div>
            <div class="flex justify-between hint"><span>${q.lo}</span><span>${q.hi}</span></div>
          </div>`).join('')}
        <div class="divider"></div>
        <div class="label mb-1">3. Overall, how has your problem changed since you started the program?</div>
        <div class="psfs-row mt-2" style="grid-template-columns:minmax(0,1fr) 44px"><input type="range" min="-7" max="7" value="${form.groc}" data-groc aria-label="Global rating of change" /><b class="num" data-grocv>${form.groc > 0 ? '+' : ''}${form.groc}</b></div>
        <div class="text-sm" data-groct>${grocText(form.groc)}</div>
        <button class="btn btn-primary btn-lg mt-5" type="submit">${icon('send')} Submit check-in</button>
      </form>
      <div class="flex flex-col gap-4">
        <div class="card card-pad">
          <h3 class="card-title">${icon('line-chart')} Your scores</h3>
          <div class="card-sub mb-3">Function up and pain impact down means you're improving</div>
          ${list.length ? '<div class="chart-box sm"><canvas id="proms-chart"></canvas></div>' : '<div class="empty">Your first check-in starts the chart.</div>'}
        </div>
        <div class="side-note text-sm">These are the same kinds of questionnaires clinics use to measure recovery. PSFS, PEG and GROC are free, validated scales.</div>
      </div>
    </div>`;
  refreshIcons(host);
  if (list.length) {
    multiLine($('#proms-chart', host), list.map((r) => fmtDate(r.date)), [
      { label: 'Function (PSFS)', data: list.map((r) => scoreOf(r).psfs), color: '#2B6A5C' },
      { label: 'Pain impact (PEG)', data: list.map((r) => scoreOf(r).peg), color: '#D93B30' },
    ], { min: 0, max: 10, step: 2 });
  }
  host.querySelectorAll('[data-act]').forEach((el) => el.addEventListener('input', () => { form.activities[Number(el.dataset.act)] = el.value; }));
  host.querySelectorAll('[data-sc]').forEach((el) => el.addEventListener('input', () => { const i = Number(el.dataset.sc); form.scores[i] = Number(el.value); host.querySelector(`[data-scv="${i}"]`).textContent = el.value; }));
  host.querySelectorAll('[data-peg]').forEach((el) => el.addEventListener('input', () => { form.peg[el.dataset.peg] = Number(el.value); host.querySelector(`[data-pegv="${el.dataset.peg}"]`).textContent = el.value; }));
  const g = host.querySelector('[data-groc]');
  g.addEventListener('input', () => { form.groc = Number(g.value); host.querySelector('[data-grocv]').textContent = `${form.groc > 0 ? '+' : ''}${form.groc}`; host.querySelector('[data-groct]').textContent = grocText(form.groc); });
  host.querySelector('[data-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    const psfs = form.activities.map((a, i) => ({ activity: a.trim(), score: form.scores[i] })).filter((x) => x.activity);
    if (!psfs.length) { toast('Name at least one activity you find hard', 'warning'); host.querySelector('[data-act="0"]').focus(); return; }
    const rec = { patientId: patient.id, psfs, peg: { ...form.peg }, groc: list.length ? form.groc : 0 };
    form = null;
    store.addRecord('proms', rec);
    toast('Check-in saved. See you next week.', 'success');
  });
}

function grocText(v) {
  const keys = Object.keys(GROC).map(Number).sort((a, b) => a - b);
  const k = keys.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best), 0);
  return GROC[k];
}

// Pain map: tap where it hurts on a front/back body chart, rate intensity and type, and track it over time.
import { store } from './store.js';
import { multiLine } from './charts.js';
import { $, escapeHtml, icon, refreshIcons, toast, fmtDate, fmtDateTime } from './utils.js';

// Shapes on a 200 x 440 chart. "a" = side of the body on the viewer's left in that view.
const SHAPES = {
  front: [
    ['head', 'Head', 'e', 100, 34, 22, 26], ['neck', 'Neck', 'r', 90, 58, 20, 16, 6],
    ['shoulder_R', 'Right shoulder', 'e', 62, 86, 17, 13], ['shoulder_L', 'Left shoulder', 'e', 138, 86, 17, 13],
    ['chest', 'Chest', 'r', 74, 76, 52, 48, 14], ['abdomen', 'Abdomen', 'r', 77, 126, 46, 44, 12],
    ['upperarm_R', 'Right upper arm', 'r', 39, 98, 18, 46, 9], ['upperarm_L', 'Left upper arm', 'r', 143, 98, 18, 46, 9],
    ['elbow_R', 'Right elbow', 'e', 47, 154, 11, 10], ['elbow_L', 'Left elbow', 'e', 153, 154, 11, 10],
    ['forearm_R', 'Right forearm and wrist', 'r', 33, 165, 17, 48, 8], ['forearm_L', 'Left forearm and wrist', 'r', 150, 165, 17, 48, 8],
    ['hand_R', 'Right hand', 'e', 40, 224, 10, 13], ['hand_L', 'Left hand', 'e', 160, 224, 10, 13],
    ['hip_R', 'Right hip and groin', 'e', 84, 184, 19, 14], ['hip_L', 'Left hip and groin', 'e', 116, 184, 19, 14],
    ['thigh_R', 'Right thigh', 'r', 70, 198, 27, 66, 12], ['thigh_L', 'Left thigh', 'r', 103, 198, 27, 66, 12],
    ['knee_R', 'Right knee', 'e', 83, 278, 13, 13], ['knee_L', 'Left knee', 'e', 117, 278, 13, 13],
    ['shin_R', 'Right shin', 'r', 73, 292, 20, 74, 10], ['shin_L', 'Left shin', 'r', 107, 292, 20, 74, 10],
    ['ankle_R', 'Right ankle and foot', 'e', 82, 390, 15, 13], ['ankle_L', 'Left ankle and foot', 'e', 118, 390, 15, 13],
  ],
  back: [
    ['head', 'Head', 'e', 100, 34, 22, 26], ['neck_back', 'Back of neck', 'r', 90, 58, 20, 16, 6],
    ['shoulder_L', 'Left shoulder', 'e', 62, 86, 17, 13], ['shoulder_R', 'Right shoulder', 'e', 138, 86, 17, 13],
    ['upper_back', 'Upper back', 'r', 74, 76, 52, 48, 14], ['low_back', 'Lower back', 'r', 77, 126, 46, 44, 12],
    ['upperarm_L', 'Left upper arm', 'r', 39, 98, 18, 46, 9], ['upperarm_R', 'Right upper arm', 'r', 143, 98, 18, 46, 9],
    ['elbow_L', 'Left elbow', 'e', 47, 154, 11, 10], ['elbow_R', 'Right elbow', 'e', 153, 154, 11, 10],
    ['forearm_L', 'Left forearm and wrist', 'r', 33, 165, 17, 48, 8], ['forearm_R', 'Right forearm and wrist', 'r', 150, 165, 17, 48, 8],
    ['hand_L', 'Left hand', 'e', 40, 224, 10, 13], ['hand_R', 'Right hand', 'e', 160, 224, 10, 13],
    ['glute_L', 'Left buttock', 'e', 84, 186, 19, 15], ['glute_R', 'Right buttock', 'e', 116, 186, 19, 15],
    ['hamstring_L', 'Back of left thigh', 'r', 70, 202, 27, 62, 12], ['hamstring_R', 'Back of right thigh', 'r', 103, 202, 27, 62, 12],
    ['knee_L', 'Left knee', 'e', 83, 278, 13, 13], ['knee_R', 'Right knee', 'e', 117, 278, 13, 13],
    ['calf_L', 'Left calf', 'r', 73, 292, 20, 74, 10], ['calf_R', 'Right calf', 'r', 107, 292, 20, 74, 10],
    ['ankle_L', 'Left ankle and foot', 'e', 82, 390, 15, 13], ['ankle_R', 'Right ankle and foot', 'e', 118, 390, 15, 13],
  ],
};
const LABELS = {};
Object.values(SHAPES).forEach((list) => list.forEach(([id, label]) => { LABELS[id] = label; }));

const QUALITIES = [
  { id: 'aching', en: 'Aching', ar: 'وجع عام' }, { id: 'sharp', en: 'Sharp', ar: 'حاد' }, { id: 'stiff', en: 'Stiff', ar: 'تيبس' },
  { id: 'burning', en: 'Burning', ar: 'حرقان' }, { id: 'tingling', en: 'Tingling or numb', ar: 'تنميل' },
];

export function heat(level) {
  if (!level) return 'var(--paper-2)';
  const stops = ['#FBE3DF', '#F6BDB5', '#EE8C80', '#E2604F', '#D93B30', '#9C2219'];
  return stops[Math.min(stops.length - 1, Math.floor(level / 2))];
}

let view = 'front';
let draft = {};
let picked = null;
let draftPid = null;

export function regionLabel(id) {
  return LABELS[id] || id;
}

/** Small read-only body chart used by the clinic dashboard and reports. */
export function bodySvg(regions = {}, which = 'front', { size = 160, interactive = false, selected = null } = {}) {
  const shape = ([id, label, kind, a, b, c, d, rx]) => {
    const r = regions[id];
    const fill = heat(r?.level);
    const cls = `pm-part ${interactive ? 'hit' : ''} ${selected === id ? 'sel' : ''}`;
    const attrs = `data-part="${id}" class="${cls}" fill="${fill}" ${interactive ? `tabindex="0" role="button" aria-label="${escapeHtml(label)}${r ? `, pain ${r.level} of 10` : ''}"` : ''}`;
    const title = `<title>${escapeHtml(label)}${r ? `: ${r.level}/10` : ''}</title>`;
    return kind === 'e'
      ? `<ellipse cx="${a}" cy="${b}" rx="${c}" ry="${d}" ${attrs}>${title}</ellipse>`
      : `<rect x="${a}" y="${b}" width="${c}" height="${d}" rx="${rx}" ${attrs}>${title}</rect>`;
  };
  return `<svg viewBox="0 0 200 420" width="${size}" class="pm-svg" aria-label="${which === 'front' ? 'Front' : 'Back'} body chart">${[...SHAPES[which].filter((x) => x[2] === 'r'), ...SHAPES[which].filter((x) => x[2] === 'e')].map(shape).join('')}</svg>`;
}

export function renderPainMap(host, patient) {
  const ar = false;
  if (draftPid !== patient.id) { draft = {}; picked = null; draftPid = patient.id; }
  const maps = store.getRecords('painMaps', patient.id);
  const last = maps[maps.length - 1];
  if (!Object.keys(draft).length && last) draft = JSON.parse(JSON.stringify(last.regions || {}));
  const marked = Object.entries(draft).filter(([, v]) => v.level > 0).sort((a, b) => b[1].level - a[1].level);
  const worst = marked[0];
  const tingling = marked.some(([, v]) => v.quality === 'tingling');
  host.innerHTML = `
    <div class="pm-grid">
      <div class="card card-pad pm-chart">
        <div class="flex items-center justify-between gap-2 mb-3">
          <div class="tabs pills"><button class="tab ${view === 'front' ? 'active' : ''}" data-view="front">Front</button><button class="tab ${view === 'back' ? 'active' : ''}" data-view="back">Back</button></div>
          <span class="hint">Tap where it hurts</span>
        </div>
        <div class="pm-body">${bodySvg(draft, view, { size: 230, interactive: true, selected: picked })}</div>
        <div class="pm-legend"><span>None</span>${[1, 3, 5, 7, 9].map((l) => `<i style="background:${heat(l)}"></i>`).join('')}<span>Worst</span></div>
      </div>
      <div class="flex flex-col gap-4">
        <div class="card card-pad" data-editor>
          ${picked ? editorHtml(picked) : `<div class="pm-empty"><div class="num" style="font-size:56px;line-height:1">${marked.length}</div><div>${marked.length === 1 ? 'area marked' : 'areas marked'}. Tap a body part to rate it.</div></div>`}
        </div>
        ${tingling ? `<div class="info-banner">${icon('triangle-alert', 'mt-0.5')}<div>You marked tingling or numbness. If it spreads, or you notice new weakness, stop exercising and tell your PT or use the care assistant.</div></div>` : ''}
        ${worst && worst[1].level >= 8 ? `<div class="info-banner" style="background:var(--bad-50);border-color:var(--bad);color:var(--red-ink)">${icon('octagon-alert', 'mt-0.5')}<div>${escapeHtml(regionLabel(worst[0]))} is at ${worst[1].level}/10. Rest today and contact your PT if it does not settle.</div></div>` : ''}
        <div class="card card-pad">
          <h3 class="card-title mb-2">${icon('list')} Marked areas</h3>
          ${marked.length ? marked.map(([id, v]) => `<div class="err-row"><span class="flex items-center gap-2"><i class="pm-swatch" style="background:${heat(v.level)}"></i>${escapeHtml(regionLabel(id))}<span class="muted text-sm">${escapeHtml(QUALITIES.find((q) => q.id === v.quality)?.en || '')}</span></span><b class="num" style="font-size:22px">${v.level}</b></div>`).join('') : '<div class="text-sm muted">Nothing marked yet.</div>'}
          <div class="flex flex-wrap gap-2 mt-4">
            <button class="btn btn-primary" data-save ${marked.length ? '' : 'disabled'}>${icon('save')} Save today's map</button>
            <button class="btn btn-ghost" data-clear>${icon('eraser')} Clear</button>
          </div>
        </div>
      </div>
    </div>
    <div class="card card-pad mt-5">
      <div class="flex justify-between items-end flex-wrap gap-2 mb-3"><div><h3 class="card-title">${icon('trending-down')} Worst pain over time</h3><div class="card-sub">${maps.length} saved maps${last ? `, last on ${fmtDateTime(last.date)}` : ''}</div></div></div>
      ${maps.length ? '<div class="chart-box sm"><canvas id="pm-trend"></canvas></div>' : '<div class="empty">Save your first map to start the trend.</div>'}
    </div>`;
  refreshIcons(host);
  if (maps.length) {
    const worstOf = (m) => Math.max(0, ...Object.values(m.regions || {}).map((r) => r.level || 0));
    const count = (m) => Object.values(m.regions || {}).filter((r) => r.level > 0).length;
    multiLine($('#pm-trend', host), maps.map((m) => fmtDate(m.date)), [
      { label: 'Worst pain (0-10)', data: maps.map(worstOf), color: '#D93B30' },
      { label: 'Areas marked', data: maps.map(count), color: '#7C8F87', dashed: true },
    ], { min: 0, max: 10, step: 2 });
  }
  host.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { view = b.dataset.view; renderPainMap(host, patient); }));
  host.querySelectorAll('[data-part]').forEach((el) => {
    const pick = () => { picked = el.dataset.part; if (!draft[picked]) draft[picked] = { level: 4, quality: 'aching' }; renderPainMap(host, patient); };
    el.addEventListener('click', pick);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
  });
  bindEditor(host, patient);
  host.querySelector('[data-save]').addEventListener('click', () => {
    const regions = Object.fromEntries(Object.entries(draft).filter(([, v]) => v.level > 0));
    picked = null;
    store.addRecord('painMaps', { patientId: patient.id, regions });
    const w = Object.entries(regions).sort((a, b) => b[1].level - a[1].level)[0];
    if (w) store.addPainLog({ patientId: patient.id, value: w[1].level, type: 'map', region: w[0] });
    toast('Pain map saved', 'success');
  });
  host.querySelector('[data-clear]').addEventListener('click', () => { draft = {}; picked = null; renderPainMap(host, patient); });
  void ar;
}

function editorHtml(id) {
  const v = draft[id] || { level: 0, quality: 'aching' };
  return `
    <div class="flex justify-between items-start gap-3">
      <div><div class="text-sm muted">Selected</div><h3 class="m-0 text-lg font-semibold">${escapeHtml(regionLabel(id))}</h3></div>
      <div class="num" style="font-size:56px;line-height:.9;color:${v.level >= 7 ? 'var(--bad)' : 'var(--ink)'}" data-lv>${v.level}</div>
    </div>
    <input type="range" min="0" max="10" step="1" value="${v.level}" class="vas-range mt-3" data-level aria-label="Pain level 0 to 10" />
    <div class="vas-ticks">${Array.from({ length: 11 }, (_, i) => `<span>${i}</span>`).join('')}</div>
    <div class="label mt-4 mb-2">What does it feel like?</div>
    <div class="cu-chips">${QUALITIES.map((q) => `<button class="quick ${v.quality === q.id ? 'on' : ''}" data-q="${q.id}">${q.en} <span class="muted" dir="rtl">${q.ar}</span></button>`).join('')}</div>
    <div class="flex gap-2 mt-4"><button class="btn btn-dark btn-sm" data-done>${icon('check')} Done</button><button class="btn btn-ghost btn-sm" data-remove>${icon('x')} Remove</button></div>`;
}

function bindEditor(host, patient) {
  const ed = host.querySelector('[data-editor]');
  if (!picked || !ed) return;
  const lv = ed.querySelector('[data-level]');
  lv.addEventListener('input', () => {
    draft[picked].level = Number(lv.value);
    ed.querySelector('[data-lv]').textContent = lv.value;
    const part = host.querySelector(`[data-part="${picked}"]`);
    if (part) part.setAttribute('fill', heat(draft[picked].level));
  });
  lv.addEventListener('change', () => renderPainMap(host, patient));
  ed.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { draft[picked].quality = b.dataset.q; renderPainMap(host, patient); }));
  ed.querySelector('[data-done]').addEventListener('click', () => { picked = null; renderPainMap(host, patient); });
  ed.querySelector('[data-remove]').addEventListener('click', () => { delete draft[picked]; picked = null; renderPainMap(host, patient); });
}

export function resetPainDraft() {
  draft = {};
  picked = null;
}

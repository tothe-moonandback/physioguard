// The home exercise sheet: the Today page and the printed version share it, so what the patient reads on
// screen is the same paper the PT would hand over.
import { store } from './store.js';
import { EXERCISES, exerciseParams, targetText } from './exercises.js';
import { doneToday } from './analytics.js';
import { exerciseDrawing } from './person.js';
import { escapeHtml, icon, fmtDate, toast } from './utils.js';

// the one instruction line that describes the movement itself
const HOW = { shoulder_abduction: 2, mini_squat: 1, elbow_flexion: 2, shoulder_flexion: 1, hip_abduction: 2, knee_extension: 1, sit_to_stand: 2, hip_flexion_march: 1 };
const isAr = (t) => /[\u0600-\u06FF]/.test(t || '');
const firstDate = (p) => p.updatedAt || p.createdAt;

/** Says who checked the plan and when. Never claims a review that did not happen. */
export function stampHtml(p) {
  const self = p.source === 'self';
  return `<div class="stamp ${self ? 'wait' : ''}"><span>${self ? 'Not reviewed' : 'Reviewed'}</span><b>${self ? 'Waiting for a PT' : escapeHtml(p.clinician)}</b><span>${fmtDate(firstDate(p), { day: '2-digit', month: 'short', year: 'numeric' })}</span></div>`;
}

export function exerciseSheet(p, { print = false } = {}) {
  const rows = p.prescription.exercises.filter((r) => EXERCISES[r.exerciseId]).map((rx) => {
    const ex = EXERCISES[rx.exerciseId];
    const prm = exerciseParams(rx.exerciseId, rx);
    const today = doneToday(p.id, rx.exerciseId);
    const best = today.length ? Math.max(...today.map((s) => s.accuracy)) : null;
    const boxes = Array.from({ length: prm.sets }, (_, i) => `<i class="${!print && today.length && today.some((s) => s.correct >= (i + 1) * prm.reps) ? 'on' : ''}"></i>`).join('');
    return `<li class="hx">
      <div class="hx-pic">${exerciseDrawing(rx.exerciseId, { angle: prm.targetAngle, side: p.side, w: 230, h: 190 })}</div>
      <div class="hx-txt">
        <h3>${escapeHtml(ex.name)} <span dir="rtl" lang="ar">${escapeHtml(ex.nameAr)}</span></h3>
        <p class="hx-dose">${prm.sets} sets of ${prm.reps}${prm.holdSec ? `, hold ${prm.holdSec} second${prm.holdSec === 1 ? '' : 's'}` : ''}</p>
        <p class="hx-how">${escapeHtml(ex.instructions[HOW[rx.exerciseId] ?? 1])} <span class="hx-tgt">Target ${targetText(rx.exerciseId, prm.targetAngle)}</span></p>
        <div class="hx-sets" aria-label="Sets done today"><span>Sets</span>${boxes}${best !== null && !print ? `<em>done today, ${best}% clean reps</em>` : ''}</div>
      </div>
      ${print ? '' : `<button class="btn ${today.length ? 'btn-ghost' : 'btn-primary'}" data-start="${rx.exerciseId}">${icon('play')} ${today.length ? 'Again' : 'Start'}</button>`}
    </li>`;
  }).join('');
  const notes = p.prescription.notes;
  const self = p.source === 'self';
  return `<article class="sheet hep">
    <header class="hep-top">
      <div><h2 class="hep-title">Home exercise sheet</h2><div class="hep-ar" lang="ar" dir="rtl">ورقة التمارين المنزلية</div></div>
      ${stampHtml(p)}
    </header>
    <dl class="hep-fields">
      <div><dt>Name</dt><dd class="hand">${escapeHtml(p.name)}${p.age ? `, ${p.age}` : ''}</dd></div>
      <div><dt>Date</dt><dd class="hand">${new Date().toLocaleDateString('en-GB')}</dd></div>
      <div class="wide"><dt>For</dt><dd class="hand">${escapeHtml(p.condition || 'Not written yet')}</dd></div>
    </dl>
    ${rows ? `<ol class="hx-list">${rows}</ol>` : '<p class="hep-none">No exercises yet. Run a check-up, or ask your PT for a clinic code.</p>'}
    ${notes ? `<div class="hep-note"><p class="hand" ${isAr(notes) ? 'dir="rtl" lang="ar"' : ''}>${escapeHtml(notes)}</p>${self ? '' : `<div class="hep-sign"><span class="hand">${escapeHtml(p.clinician)}</span><small>${escapeHtml(p.clinicianRole || 'Physical therapy')}</small></div>`}</div>` : ''}
    <footer class="hep-safe"><b>Stop and tell your PT</b> if you feel sharp pain, numbness, tingling or sudden swelling. Do not start if your pain is ${p.prescription.maxPain}/10 or more. Mild soreness that settles within a day is normal.</footer>
  </article>`;
}

export const PRINT_CSS = `
:root{--ink:#12261F;--ink-2:#33473F;--muted:#5E6E67;--line:#C5D3C9;--pine:#0F3D35;--red:#C9302A;--paper-2:#DCE4DA;--paper:#fff;--sheet:#fff}
*{box-sizing:border-box}body{font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;color:var(--ink);margin:28px auto;max-width:820px;padding:0 20px;font-size:15px;line-height:1.5;background:#fff}
.hand{font-family:'Kalam','Aref Ruqaa',cursive}.hand:lang(ar){font-family:'Aref Ruqaa',serif}
.printbtn{float:right;padding:9px 16px;font:inherit;border:1px solid var(--pine);background:#fff;border-radius:6px;cursor:pointer}
.sheet{border:2px solid var(--pine);padding:26px 30px}
.hep-top{display:flex;justify-content:space-between;gap:20px;border-bottom:2px solid var(--pine);padding-bottom:14px}
.hep-title,h1{font-family:Alexandria,sans-serif;font-size:28px;letter-spacing:-.03em;margin:0;line-height:1.1}.hep-ar{font-size:17px;color:var(--ink-2);text-align:left}
.stamp{white-space:nowrap;flex-shrink:0;border:3px double #2760D1;color:#2760D1;padding:6px 14px;transform:rotate(-5deg);text-align:center;font-size:13px;line-height:1.25;border-radius:6px;align-self:center}.stamp b{display:block;font-family:Alexandria,sans-serif;font-size:15px}.stamp.wait{border-color:#5E6E67;color:#5E6E67}
.hep-fields{display:grid;grid-template-columns:1fr 1fr;gap:4px 28px;margin:14px 0}.hep-fields div{display:flex;gap:10px;align-items:baseline;border-bottom:1px dotted #8FA99C}.hep-fields .wide{grid-column:1/-1}.hep-fields dt{color:var(--muted);font-size:13px}.hep-fields dd{margin:0;font-size:19px}
.hx-list{list-style:none;margin:0;padding:0}.hx{display:grid;grid-template-columns:210px 1fr;gap:22px;align-items:center;border-bottom:1px solid var(--line);padding:12px 0;break-inside:avoid}.hx h3{font-family:Alexandria,sans-serif;font-size:18px;margin:0}.hx h3 span{font-family:'IBM Plex Sans Arabic';font-weight:400;font-size:15px;color:var(--muted);margin-left:8px}.hx p{margin:4px 0}.hx-dose{font-weight:600;font-size:17px}.hx-tgt{color:var(--muted)}
.hx-sets{display:flex;gap:8px;align-items:center;font-size:13px;color:var(--muted);margin-top:8px}.hx-sets i{width:20px;height:20px;border:1.5px solid var(--ink)}
.hep-note{padding:14px 0 6px;font-size:19px}.hep-note p{margin:0}.hep-sign{text-align:right}.hep-sign .hand{font-size:23px;display:block}.hep-sign small{color:var(--muted);font-size:13px}
.hep-safe{border-top:2px solid var(--pine);padding-top:12px;margin-top:12px;font-size:14px}
@media print{.printbtn{display:none}body{margin:0;max-width:none}@page{margin:12mm}}@media(max-width:560px){.hx{grid-template-columns:1fr}.hep-fields{grid-template-columns:1fr}.sheet{padding:18px}}`;

export const PRINT_FONTS = '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Alexandria:wght@600;700;800&family=IBM+Plex+Sans+Arabic:wght@400;600&family=Kalam&family=Aref+Ruqaa&display=swap">';

export function printSheet(patientId) {
  const p = store.getPatient(patientId);
  if (!p) return;
  const w = window.open('', '_blank');
  if (!w) { toast('Allow pop-ups to print the sheet', 'warning'); return; }
  w.document.open();
  w.document.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Exercise sheet, ${escapeHtml(p.name)}</title>${PRINT_FONTS}<style>${PRINT_CSS}</style></head><body><p style="overflow:hidden;margin:0 0 14px"><button class="printbtn" onclick="window.print()">Print or save as PDF</button></p>${exerciseSheet(p, { print: true })}<p style="color:#5E6E67;font-size:13px">Printed from PhysioGuard, a student project. Follow your physiotherapist's advice first.</p></body></html>`);
  w.document.close();
}

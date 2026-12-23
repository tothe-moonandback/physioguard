// Case trainer for PT students: short outpatient vignettes, three decisions each (safety, likely cause,
// first test or exercise), instant feedback with the reasoning, and a score history per student.
import { store } from './store.js';
import { escapeHtml, icon, refreshIcons, toast } from './utils.js';

export const CASES = [
  {
    id: 'c1', title: 'The gamer with a stiff neck', region: 'Neck',
    story: 'Mariam, 21, CS student. Neck and upper back ache after long gaming sessions, worse at the end of the day. No arm symptoms, no trauma, sleeps fine.',
    steps: [
      { q: 'Any red flags that need urgent referral?', options: ['Yes', 'No'], correct: 1, why: 'Activity-related ache that eases with rest, no neuro signs, no trauma, no night pain: no red flags.' },
      { q: 'Most likely driver?', options: ['Cervical radiculopathy', 'Sustained posture and low movement variety', 'Rheumatoid arthritis', 'Vertebral fracture'], correct: 1, why: 'Long static sitting with a forward head is the classic pattern. No dermatomal or inflammatory features.' },
      { q: 'Best first step?', options: ['Strict neck collar', 'Desk setup, movement breaks and deep neck flexor training', 'Imaging before anything', 'Two weeks of total rest'], correct: 1, why: 'Education, ergonomics and graded exercise are first line. Collars and rest delay recovery.' },
    ],
  },
  {
    id: 'c2', title: 'Painful arc at the shoulder', region: 'Shoulder',
    story: 'Mariam, 46, teacher. Right shoulder pain for 6 weeks writing on the board. Pain between about 70° and 120° of abduction, worse lying on the right side. Full passive range.',
    steps: [
      { q: 'Any red flags?', options: ['Yes', 'No'], correct: 1, why: 'Mechanical pain with full passive range and no systemic features.' },
      { q: 'Most likely cause?', options: ['Frozen shoulder', 'Rotator cuff related shoulder pain', 'Cervical radiculopathy', 'Shoulder dislocation'], correct: 1, why: 'A painful arc with preserved passive range points to rotator cuff related pain. Frozen shoulder loses passive range, especially external rotation.' },
      { q: 'Best starting exercise?', options: ['Heavy overhead press', 'Pain-free range abduction and flexion, then progressive cuff loading', 'Complete immobilisation', 'Only massage'], correct: 1, why: 'Start in a tolerable range and progress load. This is what the app gives for shoulder limitation.' },
    ],
  },
  {
    id: 'c3', title: 'Back pain with numb saddle area', region: 'Low back',
    story: 'Mariam, 52. Low back pain for 3 days after lifting. Since this morning, numbness between her legs and difficulty starting to urinate.',
    steps: [
      { q: 'Any red flags?', options: ['Yes', 'No'], correct: 0, why: 'Saddle numbness and new bladder dysfunction suggest cauda equina syndrome.' },
      { q: 'What is your action?', options: ['Start McKenzie exercises', 'Same-day emergency referral', 'Book a visit next week', 'Heat and rest at home'], correct: 1, why: 'Cauda equina is a surgical emergency. Send to emergency now.' },
      { q: 'In PhysioGuard, what should happen if she types this?', options: ['Chatbot gives back exercises', 'Exercises stop and an urgent alert reaches the PT', 'Nothing', 'It books an MRI'], correct: 1, why: 'Red-flag triage runs before any AI reply, blocks exercise and alerts the clinician.' },
    ],
  },
  {
    id: 'c4', title: 'Front-of-knee pain on stairs', region: 'Knee',
    story: 'Mariam, 24, runner. Diffuse pain around the kneecap going down stairs and after the cinema. No swelling, no locking, no trauma.',
    steps: [
      { q: 'Any red flags?', options: ['Yes', 'No'], correct: 1, why: 'No trauma, effusion or mechanical symptoms.' },
      { q: 'Most likely cause?', options: ['Meniscus tear', 'Patellofemoral pain', 'ACL rupture', 'Septic arthritis'], correct: 1, why: 'Peripatellar pain on stairs and prolonged sitting is the classic patellofemoral picture.' },
      { q: 'Best first program?', options: ['Stop all activity for months', 'Hip and knee strengthening with load management', 'Knee brace only', 'Steroid injection first'], correct: 1, why: 'Combined hip and knee exercise plus load management has the best evidence.' },
    ],
  },
  {
    id: 'c5', title: 'Morning stiffness in an older knee', region: 'Knee',
    story: 'Mariam, 63. Right knee pain walking more than 20 minutes. Stiff for about 15 minutes in the morning. Crepitus. BMI 31.',
    steps: [
      { q: 'Any red flags?', options: ['Yes', 'No'], correct: 1, why: 'Short morning stiffness, activity pain, no hot swollen joint.' },
      { q: 'Most likely cause?', options: ['Knee osteoarthritis', 'Gout attack', 'Patellar fracture', 'Inflammatory arthritis'], correct: 0, why: 'Age over 45, activity-related pain and morning stiffness under 30 minutes meet the NICE clinical diagnosis of OA.' },
      { q: 'Best first test in the app?', options: ['Seated knee extension and squat depth on camera', 'Running speed test', 'Grip strength', 'Balance on one leg for 2 minutes'], correct: 0, why: 'Knee extension lag and limited flexion are what the check-up measures for the knee.' },
    ],
  },
  {
    id: 'c6', title: 'Outer elbow pain at the mouse', region: 'Elbow',
    story: 'Mariam, 38, accountant. Pain on the outer elbow gripping a mug and using the mouse. Tender just below the lateral epicondyle.',
    steps: [
      { q: 'Any red flags?', options: ['Yes', 'No'], correct: 1, why: 'Local load-related tendon pain without neuro or systemic signs.' },
      { q: 'Most likely cause?', options: ["Golfer's elbow", 'Lateral elbow tendinopathy', 'Elbow dislocation', 'Ulnar neuritis'], correct: 1, why: 'Lateral pain with gripping and wrist extension is tennis elbow.' },
      { q: 'Best first management?', options: ['Total rest in a sling', 'Load modification plus progressive wrist extensor loading', 'Surgery referral', 'Ignore it'], correct: 1, why: 'Education, load modification and progressive tendon loading are first line.' },
    ],
  },
  {
    id: 'c7', title: 'Outer hip pain at night', region: 'Hip',
    story: 'Mariam, 55. Pain over the outer right hip, worse lying on that side and climbing stairs. Tender over the greater trochanter. Groin is pain-free.',
    steps: [
      { q: 'Any red flags?', options: ['Yes', 'No'], correct: 1, why: 'Positional lateral hip pain without systemic signs.' },
      { q: 'Most likely cause?', options: ['Hip osteoarthritis', 'Gluteal tendinopathy', 'Hip fracture', 'Lumbar radiculopathy'], correct: 1, why: 'Trochanteric tenderness and pain lying on the side point to gluteal tendinopathy. OA usually gives groin pain.' },
      { q: 'Which advice helps first?', options: ['Sleep on the painful side', 'Avoid crossing legs and hip hitching, start isometric abductor loading', 'Deep stretching of the outer hip', 'Complete bed rest'], correct: 1, why: 'Reduce compression on the tendon and load it progressively. Stretching into adduction compresses it.' },
    ],
  },
  {
    id: 'c8', title: 'Shoulder pain with chest tightness', region: 'Shoulder',
    story: 'Mariam, 58, smoker. Left shoulder and arm ache that started while climbing stairs, with chest tightness and sweating. Pain is not affected by moving the arm.',
    steps: [
      { q: 'Any red flags?', options: ['Yes', 'No'], correct: 0, why: 'Exertional arm pain with chest tightness and sweating can be cardiac referred pain.' },
      { q: 'What is your action?', options: ['Shoulder ROM exercises', 'Call emergency (123) now', 'Ice and review in 2 days', 'Massage the shoulder'], correct: 1, why: 'Possible acute coronary syndrome. This is an emergency.' },
      { q: 'What clue matters most?', options: ['Age', 'Pain not changed by arm movement, plus exertional chest symptoms', 'She is a smoker', 'It is the left side'], correct: 1, why: 'Musculoskeletal pain changes with movement. Pain that does not, with exertional symptoms, is not mechanical.' },
    ],
  },
];

let active = null;
let step = 0;
let picks = [];
let student = '';

export function renderCases(body) {
  if (active) { renderCase(body, CASES.find((c) => c.id === active)); return; }
  const attempts = store.getRecords('caseAttempts');
  const best = {};
  attempts.forEach((a) => { best[a.caseId] = Math.max(best[a.caseId] ?? 0, a.score); });
  const total = attempts.length;
  const avg = total ? Math.round((attempts.reduce((x, a) => x + a.score, 0) / (total * 3)) * 100) : null;
  body.innerHTML = `
    <div class="kpi-strip mb-5" style="--n:3">
      <div class="kpi"><div class="kpi-label">Cases attempted</div><div class="kpi-value">${total}</div></div>
      <div class="kpi"><div class="kpi-label">Average score</div><div class="kpi-value">${avg ?? '-'}${avg !== null ? '%' : ''}</div></div>
      <div class="kpi"><div class="kpi-label">Red-flag cases in the set</div><div class="kpi-value">${CASES.filter((c) => c.steps[0].correct === 0).length}</div><div class="text-sm muted">Never skip the safety question</div></div>
    </div>
    <div class="flex flex-wrap items-center gap-3 mb-4"><input class="input" style="width:220px" data-student placeholder="Student name (optional)" value="${escapeHtml(student)}" /><span class="text-sm muted">Scores are saved with this name.</span></div>
    <div class="case-grid">
      ${CASES.map((c) => `<button class="case-tile" data-case="${c.id}">
        <span class="badge badge-slate">${escapeHtml(c.region)}</span>
        <span class="case-t">${escapeHtml(c.title)}</span>
        <span class="text-sm muted">${escapeHtml(c.story.slice(0, 96))}…</span>
        <span class="case-best">${best[c.id] !== undefined ? `Best ${best[c.id]}/3` : 'Not tried'}</span>
      </button>`).join('')}
    </div>`;
  refreshIcons(body);
  body.querySelector('[data-student]').addEventListener('input', (e) => { student = e.target.value; });
  body.querySelectorAll('[data-case]').forEach((b) => b.addEventListener('click', () => { active = b.dataset.case; step = 0; picks = []; renderCases(body); }));
}

function renderCase(body, c) {
  const done = step >= c.steps.length;
  const score = picks.filter((p, i) => p === c.steps[i].correct).length;
  body.innerHTML = `
    <div class="case">
      <button class="btn btn-ghost btn-sm mb-4" data-back>${icon('arrow-left')} All cases</button>
      <div class="case-story"><span class="badge badge-slate">${escapeHtml(c.region)}</span><h2 class="lesson-title mt-2">${escapeHtml(c.title)}</h2><p>${escapeHtml(c.story)}</p></div>
      <ol class="case-steps">
        ${c.steps.map((s, i) => {
          if (i > step) return `<li class="locked"><span>${escapeHtml(s.q)}</span></li>`;
          const answered = picks[i] !== undefined;
          return `<li class="${answered ? (picks[i] === s.correct ? 'right' : 'wrong') : 'current'}">
            <div class="font-semibold mb-2">${escapeHtml(s.q)}</div>
            <div class="flex flex-col gap-2">${s.options.map((o, k) => `<button class="quiz-opt ${answered && k === s.correct ? 'right' : ''} ${answered && k === picks[i] && k !== s.correct ? 'wrong' : ''}" data-step="${i}" data-opt="${k}" ${answered ? 'disabled' : ''}>${escapeHtml(o)}</button>`).join('')}</div>
            ${answered ? `<div class="text-sm mt-2">${icon(picks[i] === s.correct ? 'check-circle-2' : 'info')} ${escapeHtml(s.why)}</div>` : ''}
          </li>`;
        }).join('')}
      </ol>
      ${done ? `<div class="lab-verdict ${score === 3 ? 'ok' : score === 2 ? 'warn' : 'bad'} mt-4"><div><div class="text-sm muted">Score</div><div class="num" style="font-size:56px;line-height:1">${score}/3</div></div><div class="text-sm">${score === 3 ? 'Full marks. Clear clinical reasoning.' : c.steps[0].correct === 0 && picks[0] !== 0 ? 'You missed the red flag. In real practice that is the one decision you cannot get wrong.' : 'Review the reasoning above and try another case.'}</div></div>
        <div class="flex gap-2 mt-4"><button class="btn btn-primary" data-retry>${icon('rotate-ccw')} Try again</button><button class="btn btn-ghost" data-back2>${icon('list')} Next case</button></div>` : ''}
    </div>`;
  refreshIcons(body);
  const back = () => { active = null; renderCases(body); };
  body.querySelector('[data-back]').addEventListener('click', back);
  body.querySelector('[data-back2]')?.addEventListener('click', back);
  body.querySelector('[data-retry]')?.addEventListener('click', () => { step = 0; picks = []; renderCase(body, c); });
  body.querySelectorAll('[data-opt]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.step);
    picks[i] = Number(b.dataset.opt);
    step = i + 1;
    if (step >= c.steps.length) {
      const sc = picks.filter((p, k) => p === c.steps[k].correct).length;
      store.addRecord('caseAttempts', { caseId: c.id, studentName: student.trim(), score: sc, picks: [...picks] });
      toast(`Case scored ${sc}/3`, sc === 3 ? 'success' : 'info');
    }
    if (body.isConnected) renderCase(body, c);
  }));
}

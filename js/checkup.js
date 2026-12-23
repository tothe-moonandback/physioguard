// Self check-up: the first screen for new visitors. A guided chat collects symptoms (Arabic, English or
// Franco), screens red flags, names POSSIBLE causes, runs camera range-of-motion tests, and when the
// movement is limited creates a light starter program that a PT reviews from the clinic dashboard.
import { store } from './store.js';
import { EXERCISES, targetText } from './exercises.js';
import { REGIONS, REGION_ORDER, SAFETY_QUESTIONS, ROM_TESTS, detectRegion, detectSide, rankIssues, likelihoodWord, romStatus, starterPrescription } from './clinical.js';
import { triage } from './chatbot.js';
import { RomCapture } from './romcam.js';
import { bodySvg } from './painmap.js';
import { currentUser } from './auth.js';
import { escapeHtml, icon, refreshIcons, isArabic, toast } from './utils.js';

const T = {
  en: {
    hello: "Hi, I'm the PhysioGuard check-up assistant. Tell me what you're feeling and where, in your own words. Arabic, English or Franco all work.",
    note: 'This check-up does not replace a physiotherapist or doctor. It helps you understand what might be going on and gets you started safely.',
    placeholder: 'e.g. My right shoulder hurts when I lift my arm',
    send: 'Send',
    whereQ: "Got it. Which area bothers you most?",
    sideQ: 'Which side?',
    left: 'Left', right: 'Right', both: 'Both',
    safetyIntro: 'Before anything else, a few safety questions. Tap Yes for anything that applies.',
    yes: 'Yes', no: 'No', none: 'None of these', confirmSafety: 'Continue',
    ageQ: 'How old are you? It changes which causes are more common.',
    skip: 'Skip',
    issuesIntro: 'Based on what you told me, these are the possible causes. This is not a diagnosis.',
    testIntro: "Now let's check how your joint moves. I'll ask you to do one movement at a time in front of the camera.",
    startTest: 'Start movement test',
    testDone: (m, v, n) => `${m}: you reached ${v}°. The usual range is about ${n}°.`,
    painQ: 'Did that movement hurt?',
    painYes: 'Yes, it hurt', painNo: 'No pain',
    limited: 'Your movement is limited compared with the usual range, and that fits the possible causes above. I made you a gentle starter program to begin today.',
    normal: 'Your movement looks within the usual range. That is good news. Pain can still come from the causes above, so a physiotherapist check is the best next step. You can still learn and track your pain here.',
    referral: "Back and neck pain can't be tested safely with this camera yet. Most cases get better with staying active and a guided program. Please book a physiotherapy assessment so they can pick the right exercises.",
    nameQ: 'What should we call you? Your PT will see this name.',
    namePh: 'e.g. Mariam',
    save: 'Save and see my plan',
    goPlan: 'Open my plan',
    learn: 'Open Learn',
    restart: 'Start a new check-up',
    stopTitle: 'Stop. Please get checked today',
    stopBody: "What you described can be a sign of something that needs a doctor's exam, so I won't give you exercises. If it is severe or getting worse fast, call 123 or go to the nearest emergency department. Your answers are saved on the clinic page, but do not wait for a call from this app.",
    followUp: 'Please book a follow-up with a physiotherapist to confirm this and adjust the program.',
    record: 'Your check-up', region: 'Area', sideL: 'Side', causes: 'Possible causes', movement: 'Movement test', outcome: 'Result',
    reviewed: 'Designed so a PT can review every self check-up.',
  },
  ar: {
    hello: 'أهلًا، أنا مساعد الفحص في PhysioGuard. احكيلي حاسس بإيه وفين بالظبط، بكلامك العادي. عربي أو إنجليزي أو فرانكو، كله ماشي.',
    note: 'الفحص ده مش بديل عن أخصائي العلاج الطبيعي أو الدكتور. هو بيساعدك تفهم إيه اللي ممكن يكون عندك ويبدأك بأمان.',
    placeholder: 'مثلًا: كتفي اليمين بيوجعني لما أرفع دراعي',
    send: 'ابعت',
    whereQ: 'تمام. إيه أكتر منطقة تاعباك؟',
    sideQ: 'أنهي جنب؟',
    left: 'الشمال', right: 'اليمين', both: 'الاتنين',
    safetyIntro: 'قبل أي حاجة، كام سؤال للأمان. دوس "أيوه" على أي حاجة عندك.',
    yes: 'أيوه', no: 'لأ', none: 'ولا حاجة من دول', confirmSafety: 'كمّل',
    ageQ: 'عندك كام سنة؟ ده بيفرق في الأسباب الأشهر.',
    skip: 'تخطي',
    issuesIntro: 'على حسب كلامك، دي الأسباب المحتملة. ده مش تشخيص.',
    testIntro: 'دلوقتي هنشوف المفصل بيتحرك إزاي. هطلب منك تعمل حركة واحدة قدام الكاميرا.',
    startTest: 'ابدأ اختبار الحركة',
    testDone: (m, v, n) => `${m}: وصلت لـ ${v}°. المعدل الطبيعي حوالي ${n}°.`,
    painQ: 'الحركة دي وجعتك؟',
    painYes: 'أيوه وجعتني', painNo: 'لأ مفيش وجع',
    limited: 'حركتك محدودة مقارنة بالطبيعي، وده بيتماشى مع الأسباب المحتملة اللي فوق. عملتلك برنامج بداية خفيف تبدأ بيه النهارده.',
    normal: 'حركتك في المعدل الطبيعي، ودي حاجة كويسة. بس الوجع ممكن يكون من الأسباب اللي فوق، فأحسن خطوة إنك تكشف عند أخصائي علاج طبيعي. وتقدر تتعلم وتتابع وجعك هنا.',
    referral: 'وجع الضهر والرقبة مش هينفع نختبره بالكاميرا بأمان لسه. أغلب الحالات بتتحسن بالحركة وبرنامج مظبوط. احجز كشف علاج طبيعي عشان يحددولك التمارين الصح.',
    nameQ: 'نناديك بإيه؟ الأخصائي هيشوف الاسم ده.',
    namePh: 'مثلا: مريم',
    save: 'احفظ وشوف برنامجي',
    goPlan: 'افتح برنامجي',
    learn: 'افتح التعلم',
    restart: 'ابدأ فحص جديد',
    stopTitle: 'وقف. لازم تكشف النهارده',
    stopBody: 'اللي بتوصفه ممكن يكون علامة لحاجة محتاجة كشف دكتور، فمش هديك تمارين. لو الموضوع شديد أو بيزيد بسرعة، كلم 123 أو روح أقرب طوارئ. إجاباتك اتسجلت في صفحة العيادة، بس ماتستناش مكالمة من الأبلكيشن.',
    followUp: 'احجز متابعة مع أخصائي علاج طبيعي عشان يأكد ده ويظبط البرنامج.',
    record: 'ملف الفحص', region: 'المنطقة', sideL: 'الجنب', causes: 'أسباب محتملة', movement: 'اختبار الحركة', outcome: 'النتيجة',
    reviewed: 'متصمم عشان أخصائي يقدر يراجع كل فحص.',
  },
};

const AGE_CHIPS = [{ v: 20, en: 'Under 30', ar: 'أقل من 30' }, { v: 38, en: '30 to 45', ar: 'من 30 لـ 45' }, { v: 52, en: '46 to 60', ar: 'من 46 لـ 60' }, { v: 68, en: 'Over 60', ar: 'أكبر من 60' }];
const EXAMPLES = {
  en: ['My shoulder hurts when I lift my arm', 'My knee hurts on the stairs', 'Pain on the outside of my elbow when I grip', 'Outer hip pain at night'],
  ar: ['كتفي بيوجعني لما أرفع دراعي', 'ركبتي بتوجعني على السلم', 'كوعي بيوجعني لما أمسك حاجة', 'وركي بيوجعني بالليل'],
};

let S = null;
let cam = null;
let hostEl = null;

function fresh() {
  return { step: 'intro', lang: 'en', text: '', region: null, side: null, safety: {}, answers: {}, qIndex: 0, age: null, issues: [], results: [], testIndex: 0, pain: false, msgs: [], outcome: null, patientId: null, screeningId: null };
}

export function destroyCheckup() {
  if (cam) { cam.destroy(); cam = null; }
}

export function renderCheckup(host) {
  hostEl = host;
  if (!S) S = fresh();
  if (!S.msgs.length) bot(T[S.lang].hello);
  draw();
}

const tr = () => T[S.lang];
function bot(html) { S.msgs.push({ from: 'bot', html }); }
function user(text) { S.msgs.push({ from: 'user', html: escapeHtml(text) }); }

function draw() {
  destroyCheckup();
  const ar = S.lang === 'ar';
  hostEl.innerHTML = `
    <div class="checkup" ${ar ? 'dir="rtl"' : ''}>
      <div class="checkup-chat">
        <div class="cu-thread" data-thread>
          ${S.msgs.map((m) => `<div class="cu-msg ${m.from}">${m.from === 'bot' ? `<span class="cu-av">${icon('stethoscope')}</span>` : ''}<div class="cu-bubble" dir="auto">${m.html}</div></div>`).join('')}
        </div>
        <div class="cu-controls" data-controls></div>
      </div>
      <aside class="cu-record" data-record></aside>
    </div>`;
  drawControls();
  drawRecord();
  refreshIcons(hostEl);
  const th = hostEl.querySelector('[data-thread]');
  th.scrollTop = th.scrollHeight;
}

function chips(items, onPick, cls = '') {
  return `<div class="cu-chips ${cls}">${items.map((it, i) => `<button class="quick" data-chip="${i}">${escapeHtml(it)}</button>`).join('')}</div>`;
}

function bindChips(el, items, onPick) {
  el.querySelectorAll('[data-chip]').forEach((b) => b.addEventListener('click', () => onPick(Number(b.dataset.chip), items[Number(b.dataset.chip)])));
}

function drawControls() {
  const el = hostEl.querySelector('[data-controls]');
  const t = tr();
  const ar = S.lang === 'ar';
  switch (S.step) {
    case 'intro': {
      const ex = EXAMPLES[S.lang];
      el.innerHTML = `
        <div class="hint mb-2">${escapeHtml(t.note)}</div>
        ${chips(ex)}
        <form class="cu-input" data-form>
          <textarea class="textarea" rows="2" data-text placeholder="${escapeHtml(t.placeholder)}" dir="auto" aria-label="Describe your symptoms"></textarea>
          <button class="btn btn-primary" type="submit">${icon('send')} ${t.send}</button>
        </form>
        <div class="cu-lang"><button class="tab ${!ar ? 'active' : ''}" data-lang="en">English</button><button class="tab ${ar ? 'active' : ''}" data-lang="ar">عربي</button></div>`;
      bindChips(el, ex, (i, txt) => submitText(txt));
      el.querySelector('[data-form]').addEventListener('submit', (e) => { e.preventDefault(); submitText(el.querySelector('[data-text]').value); });
      el.querySelector('[data-text]').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitText(e.target.value); } });
      el.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => { S = fresh(); S.lang = b.dataset.lang; bot(tr().hello); draw(); }));
      break;
    }
    case 'region': {
      const items = REGION_ORDER.map((id) => (ar ? REGIONS[id].nameAr : REGIONS[id].name));
      el.innerHTML = chips(items);
      bindChips(el, items, (i, label) => { user(label); S.region = REGION_ORDER[i]; afterRegion(); });
      break;
    }
    case 'side': {
      const items = [t.left, t.right, t.both];
      el.innerHTML = chips(items);
      bindChips(el, items, (i, label) => { user(label); S.side = ['left', 'right', 'both'][i]; askSafety(); });
      break;
    }
    case 'safety': {
      el.innerHTML = `
        <div class="cu-yesno">
          ${SAFETY_QUESTIONS.map((q) => `<div class="cu-q"><span>${escapeHtml(ar ? q.ar : q.en)}</span><div class="seg"><button data-q="${q.id}" data-v="1" class="${S.safety[q.id] === true ? 'on bad' : ''}">${t.yes}</button><button data-q="${q.id}" data-v="0" class="${S.safety[q.id] === false ? 'on' : ''}">${t.no}</button></div></div>`).join('')}
        </div>
        <div class="flex flex-wrap gap-2 mt-3">
          <button class="btn btn-ghost" data-none>${icon('check')} ${t.none}</button>
          <button class="btn btn-primary" data-go>${t.confirmSafety}</button>
        </div>`;
      el.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { S.safety[b.dataset.q] = b.dataset.v === '1'; drawControls(); }));
      el.querySelector('[data-none]').addEventListener('click', () => { SAFETY_QUESTIONS.forEach((q) => { S.safety[q.id] = false; }); finishSafety(); });
      el.querySelector('[data-go]').addEventListener('click', finishSafety);
      break;
    }
    case 'questions': {
      const items = [t.yes, t.no, ar ? 'مش متأكد' : 'Not sure'];
      el.innerHTML = chips(items);
      bindChips(el, items, (i, label) => {
        const q = REGIONS[S.region].questions[S.qIndex];
        user(label);
        S.answers[q.id] = i === 0 ? true : i === 1 ? false : null;
        S.qIndex += 1;
        nextQuestion();
      });
      break;
    }
    case 'age': {
      const items = AGE_CHIPS.map((a) => (ar ? a.ar : a.en)).concat([t.skip]);
      el.innerHTML = chips(items);
      bindChips(el, items, (i, label) => { user(label); S.age = i < AGE_CHIPS.length ? AGE_CHIPS[i].v : null; showIssues(); });
      break;
    }
    case 'test': {
      const testId = REGIONS[S.region].tests[S.testIndex];
      el.innerHTML = `<div class="cu-cam" data-cam></div>`;
      const side = S.side === 'left' ? 'left' : 'right';
      cam = new RomCapture(el.querySelector('[data-cam]'), {
        testId, side, lang: S.lang,
        onDone: (res) => { cam = null; testDone(res); },
      });
      break;
    }
    case 'pain': {
      const items = [t.painNo, t.painYes];
      el.innerHTML = chips(items);
      bindChips(el, items, (i, label) => { user(label); if (i === 1) S.pain = true; nextTest(); });
      break;
    }
    case 'name': {
      const acct = currentUser()?.name || '';
      el.innerHTML = `
        <form class="cu-input" data-form>
          <input class="input" data-name maxlength="40" placeholder="${escapeHtml(t.namePh)}" value="${escapeHtml(acct)}" dir="auto" aria-label="Your name" />
          <button class="btn btn-tape" type="submit">${icon('save')} ${t.save}</button>
        </form>`;
      el.querySelector('[data-form]').addEventListener('submit', (e) => { e.preventDefault(); saveProgram(el.querySelector('[data-name]').value.trim()); });
      break;
    }
    case 'done': {
      const hasPlan = S.outcome === 'limited';
      el.innerHTML = `<div class="flex flex-wrap gap-2">
        ${hasPlan ? `<button class="btn btn-tape btn-lg" data-plan>${icon('play')} ${t.goPlan}</button>` : ''}
        <button class="btn btn-ghost" data-learn>${icon('book-open')} ${t.learn}</button>
        <button class="btn btn-ghost" data-restart>${icon('rotate-ccw')} ${t.restart}</button>
      </div>`;
      if (hasPlan) el.querySelector('[data-plan]').addEventListener('click', () => go('today'));
      el.querySelector('[data-learn]').addEventListener('click', () => go('learn'));
      el.querySelector('[data-restart]').addEventListener('click', restart);
      break;
    }
    case 'stopped': {
      el.innerHTML = `<button class="btn btn-ghost" data-restart>${icon('rotate-ccw')} ${t.restart}</button>`;
      el.querySelector('[data-restart]').addEventListener('click', restart);
      break;
    }
    default:
      el.innerHTML = '';
  }
  refreshIcons(el);
}

function restart() {
  const lang = S.lang;
  S = fresh();
  S.lang = lang;
  bot(tr().hello);
  draw();
}

function go(section) {
  window.dispatchEvent(new CustomEvent('pg:go', { detail: { role: 'patient', section } }));
}

function submitText(raw) {
  const text = String(raw || '').trim();
  if (!text) return;
  if (isArabic(text) && S.lang !== 'ar') S.lang = 'ar';
  S.text = text;
  user(text);
  const tri = triage(text);
  if (tri.flagged) { redFlag(tri.matched); return; }
  S.region = detectRegion(text);
  S.side = detectSide(text);
  if (!S.region) { bot(tr().whereQ); S.step = 'region'; draw(); return; }
  afterRegion();
}

function afterRegion() {
  const r = REGIONS[S.region];
  if (r.limb && !S.side) { bot(tr().sideQ); S.step = 'side'; draw(); return; }
  askSafety();
}

function askSafety() {
  bot(tr().safetyIntro);
  S.step = 'safety';
  draw();
}

function finishSafety() {
  const t = tr();
  const unanswered = SAFETY_QUESTIONS.filter((q) => S.safety[q.id] === undefined);
  if (unanswered.length) { toast(S.lang === 'ar' ? 'جاوب على كل الأسئلة الأول' : 'Answer every question first', 'warning'); return; }
  const yes = SAFETY_QUESTIONS.filter((q) => S.safety[q.id]);
  user(yes.length ? yes.map((q) => (S.lang === 'ar' ? q.ar : q.en)).join(' / ') : t.none);
  if (yes.length) { redFlag(yes.map((q) => q.en.replace(/\?$/, ''))); return; }
  S.qIndex = 0;
  nextQuestion();
}

function nextQuestion() {
  const r = REGIONS[S.region];
  if (S.qIndex < r.questions.length) {
    const q = r.questions[S.qIndex];
    bot(escapeHtml(S.lang === 'ar' ? q.ar : q.en));
    S.step = 'questions';
    draw();
    return;
  }
  bot(tr().ageQ);
  S.step = 'age';
  draw();
}

function showIssues() {
  const t = tr();
  const ar = S.lang === 'ar';
  const r = REGIONS[S.region];
  S.issues = rankIssues(S.region, S.text, S.answers, S.age);
  const top = S.issues[0]?.score ?? 0;
  const cards = S.issues.map((iss) => {
    const lw = likelihoodWord(iss.score, top);
    return `<div class="cu-issue"><div class="flex items-center justify-between gap-2"><b>${escapeHtml(ar ? iss.nameAr : iss.name)}</b><span class="badge ${lw.en === 'Likely' ? 'badge-tape' : lw.en === 'Possible' ? 'badge-slate' : 'badge-slate opacity-70'}">${ar ? lw.ar : lw.en}</span></div><div class="text-sm mt-1">${escapeHtml(ar ? iss.whyAr : iss.why)}</div>${iss.urgent ? `<div class="text-sm mt-1" style="color:var(--bad)">${icon('triangle-alert')} ${ar ? 'محتاج كشف حضوري قريب.' : 'Needs an in-person exam soon.'}</div>` : ''}</div>`;
  }).join('');
  bot(`${escapeHtml(t.issuesIntro)}<div class="cu-issues">${cards}</div>`);
  if (r.referral || !r.tests.length) {
    S.outcome = 'referral';
    bot(`${escapeHtml(t.referral)}<br><br>${escapeHtml(t.followUp)}`);
    persistScreening();
    S.step = 'done';
    draw();
    return;
  }
  bot(escapeHtml(t.testIntro));
  S.testIndex = 0;
  S.results = [];
  S.step = 'test';
  draw();
}

function testDone(res) {
  const t = tr();
  const def = ROM_TESTS[res.testId];
  const value = res.value === null ? null : Math.max(0, res.value);
  S.results.push({ ...res, value, status: romStatus(res.testId, value), normal: def.normal, limitedBelow: def.limitedBelow, measure: def.measure });
  if (value === null) bot(S.lang === 'ar' ? 'ما قدرتش أشوفك كويس في الكاميرا. هنكمل باللي عندنا.' : "I couldn't see you clearly on camera, so I'll continue with what we have.");
  else bot(escapeHtml(t.testDone(def.measure, value, def.normal)));
  bot(escapeHtml(t.painQ));
  S.step = 'pain';
  draw();
}

function nextTest() {
  const r = REGIONS[S.region];
  S.testIndex += 1;
  if (S.testIndex < r.tests.length) { S.step = 'test'; draw(); return; }
  const limited = S.results.some((x) => x.status === 'limited');
  if (limited) {
    S.outcome = 'limited';
    bot(escapeHtml(tr().limited));
    const p = currentPatient();
    if (p && p.source !== 'self') {
      // Clinic patients keep the plan their PT wrote; the screening goes to the PT instead.
      bot(escapeHtml(S.lang === 'ar' ? `برنامجك الحالي من ${p.clinician} هيفضل زي ما هو، وبعتنا النتيجة ليه يراجعها.` : `Your current program from ${p.clinician} stays as it is. I've sent these results to them to review.`));
      persistScreening();
      S.step = 'done';
      draw();
      return;
    }
    bot(escapeHtml(tr().nameQ));
    S.step = 'name';
    draw();
    return;
  }
  S.outcome = 'normal';
  bot(`${escapeHtml(tr().normal)}<br><br>${escapeHtml(tr().followUp)}`);
  persistScreening();
  S.step = 'done';
  draw();
}

function currentPatient() {
  if (!store.ui.onboarded) return null;
  return store.activePatient;
}

function ensurePatient(name) {
  const existing = currentPatient();
  if (existing) return existing;
  const r = S.region ? REGIONS[S.region] : null;
  const top = S.issues[0];
  const p = store.upsertPatient({
    name: name || (S.lang === 'ar' ? 'زائر' : 'Guest'),
    age: S.age || undefined,
    sex: '',
    condition: r ? `Self check-up: ${r.name.toLowerCase()}${top ? `, possible ${top.name.toLowerCase()}` : ''}` : 'Self check-up',
    side: S.side && S.side !== 'both' ? S.side : 'right',
    clinician: 'Awaiting PT review',
    clinicianRole: '',
    avatarColor: '#2760D1',
    source: 'self',
    prescription: { maxPain: 5, notes: 'Starter program from the self check-up. A PT should review and adjust it.', exercises: [] },
  });
  store.adoptGuest(p.id);
  store.setActivePatient(p.id);
  store.setOnboarded(true);
  return p;
}

function persistScreening(name) {
  const p = ensurePatient(name);
  S.patientId = p.id;
  const rec = {
    patientId: p.id,
    lang: S.lang,
    text: S.text,
    region: S.region,
    side: S.side,
    safety: S.safety,
    answers: S.answers,
    age: S.age,
    issues: S.issues.map((i) => ({ id: i.id, name: i.name, score: Math.round(i.score * 10) / 10, urgent: !!i.urgent })),
    results: S.results.map((x) => ({ testId: x.testId, measure: x.measure, value: x.value, normal: x.normal, status: x.status, mode: x.mode })),
    painDuringTest: S.pain,
    outcome: S.outcome,
    status: 'new',
  };
  if (S.screeningId) store.updateRecord('screenings', S.screeningId, rec);
  else S.screeningId = store.addRecord('screenings', rec).id;
  return p;
}

function saveProgram(name) {
  const p = persistScreening(name);
  const exercises = starterPrescription(S.region, S.results, EXERCISES);
  if (name && p.name !== name) p.name = name;
  p.prescription = { ...p.prescription, maxPain: 5, exercises };
  store.upsertPatient({ id: p.id, name: p.name, prescription: p.prescription });
  user(name || (S.lang === 'ar' ? 'من غير اسم' : 'No name'));
  const list = exercises.map((e) => `<li><b>${escapeHtml(S.lang === 'ar' ? EXERCISES[e.exerciseId].nameAr : EXERCISES[e.exerciseId].name)}</b>: ${e.sets} × ${e.reps}, ${S.lang === 'ar' ? 'الهدف' : 'target'} ${targetText(e.exerciseId, e.targetAngle)}</li>`).join('');
  bot(`${S.lang === 'ar' ? 'برنامجك جاهز:' : 'Your starter program is ready:'}<ul class="cu-list">${list}</ul>${escapeHtml(S.lang === 'ar' ? 'الحد الأقصى للوجع 5 من 10. لو الوجع زاد عن كده التمرين هيقفل لوحده.' : 'Pain limit is 5/10. If pain goes above that, the workout locks itself.')}<br><br>${escapeHtml(tr().followUp)}`);
  S.step = 'done';
  draw();
}

function redFlag(matched) {
  const t = tr();
  const p = ensurePatient();
  S.outcome = 'redflag';
  store.addAlert({
    patientId: p.id,
    type: 'chatbot',
    severity: 'high',
    title: 'Red flag in self check-up',
    message: `Self check-up stopped: ${matched.join(', ')}.`,
    detail: { matched, text: S.text, source: 'checkup' },
  });
  persistScreening();
  bot(`<div class="cu-stop"><b>${icon('octagon-alert')} ${escapeHtml(t.stopTitle)}</b><div class="mt-1">${escapeHtml(t.stopBody)}</div></div>`);
  S.step = 'stopped';
  draw();
}

/** Small body chart in the record: the area being discussed lights up as soon as the chat picks it up. */
const BODY_PARTS = { shoulder: 'shoulder', elbow: 'elbow', knee: 'knee', hip: 'hip' };
function recordBody(region, side, red) {
  const back = region === 'back';
  let svg = bodySvg({}, back ? 'back' : 'front', { size: 92 });
  const ids = [];
  if (back) ids.push('low_back');
  else if (BODY_PARTS[region]) {
    // the chart is drawn facing the viewer, so "right" is the patient's right
    if (side !== 'left') ids.push(`${BODY_PARTS[region]}_R`);
    if (side !== 'right') ids.push(`${BODY_PARTS[region]}_L`);
  }
  ids.forEach((id) => { svg = svg.replace(`data-part="${id}" class="pm-part`, `data-part="${id}" class="pm-part lit${red ? ' red' : ''}`); });
  return svg;
}

function drawRecord() {
  const el = hostEl.querySelector('[data-record]');
  const t = tr();
  const ar = S.lang === 'ar';
  const r = S.region ? REGIONS[S.region] : null;
  const sideTxt = S.side ? t[S.side] : '-';
  const top = S.issues[0];
  const results = S.results.map((x) => {
    if (x.value === null) return `<div class="rom-row"><div>${escapeHtml(x.measure)}</div><div class="text-sm muted">${ar ? 'غير مقاس' : 'Not measured'}</div></div>`;
    const pct = Math.min(100, (x.value / x.normal) * 100);
    const lim = Math.min(100, (x.limitedBelow / x.normal) * 100);
    return `<div class="rom-row"><div><div class="text-sm mb-2">${escapeHtml(x.measure)}</div><div class="rom-meter"><div class="fill ${x.status === 'limited' ? 'low' : ''}" style="width:${pct}%"></div><div class="norm" style="left:${lim}%" title="Limited below ${x.limitedBelow}°"></div></div></div><div class="num text-right" style="font-size:30px">${x.value}°<div class="text-xs muted" style="font-family:var(--text);font-weight:400">${ar ? 'من' : 'of'} ${x.normal}°</div></div></div>`;
  }).join('');
  const outcomeTxt = {
    limited: ar ? 'حركة محدودة، برنامج بداية' : 'Limited movement, starter program',
    normal: ar ? 'حركة طبيعية، متابعة مع أخصائي' : 'Normal movement, see a PT',
    referral: ar ? 'تحويل لكشف علاج طبيعي' : 'Referred for a PT assessment',
    redflag: ar ? 'علامة خطر، كشف النهارده' : 'Red flag, get checked today',
  }[S.outcome] || '-';
  const stepNo = { intro: 1, region: 1, side: 1, safety: 2, questions: 3, age: 3, test: 4, pain: 4, name: 4, done: 4 }[S.step] || 1;
  const stepName = ar
    ? ['اوصف الوجع', 'أسئلة الأمان', 'كام سؤال', 'اختبار الكاميرا'][stepNo - 1]
    : ['Describe it', 'Safety questions', 'A few questions', 'Camera movement test'][stepNo - 1];
  const stepTxt = S.step === 'done' ? (ar ? 'الفحص خلص' : 'Check-up complete') : ar ? `خطوة ${stepNo} من 4: ${stepName}` : `Step ${stepNo} of 4: ${stepName}`;
  el.innerHTML = `
    <div class="cu-record-in">
      <div class="cu-record-top">
        <div><div class="cu-record-title">${escapeHtml(t.record)}</div><div class="cu-record-step">${escapeHtml(stepTxt)}</div></div>
        <div class="cu-body" aria-hidden="true">${recordBody(S.region, S.side, S.outcome === 'redflag')}</div>
      </div>
      <dl class="cu-dl">
        <div><dt>${t.region}</dt><dd class="${r ? '' : 'empty-v'}">${r ? escapeHtml(ar ? r.nameAr : r.name) : (ar ? 'لسه' : 'Not yet')}</dd></div>
        <div><dt>${t.sideL}</dt><dd class="${S.side ? '' : 'empty-v'}">${S.side ? escapeHtml(sideTxt) : (ar ? 'لسه' : 'Not yet')}</dd></div>
        <div><dt>${t.causes}</dt><dd class="${top ? '' : 'empty-v'}">${top ? escapeHtml(ar ? top.nameAr : top.name) : (ar ? 'بعد الأسئلة' : 'After the questions')}</dd></div>
        <div><dt>${t.outcome}</dt><dd class="${S.outcome === 'redflag' ? 'bad' : S.outcome ? '' : 'empty-v'}">${S.outcome ? escapeHtml(outcomeTxt) : (ar ? 'في الآخر' : 'At the end')}</dd></div>
      </dl>
      <div class="cu-record-sub">${t.movement}</div>
      ${results || `<div class="text-sm muted py-3">${ar ? 'لسه ما اتعملش' : 'Not done yet'}</div>`}
      <div class="hint mt-4">${icon('shield-check')} ${escapeHtml(t.reviewed)}</div>
    </div>`;
}

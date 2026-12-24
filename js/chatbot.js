// Safety-Guided AI Rehab Care Assistant: deterministic EN/AR red-flag triage + Gemini + offline clinical engine.
import { firstName } from './auth.js';
import { store } from './store.js';
import { EXERCISES, errorLabel, errorInfo, exerciseParams, targetText } from './exercises.js';
import { GEMINI_ENDPOINT, DEFAULT_GEMINI_MODEL, PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY } from './config.js';
import { isArabic, fmtDate } from './utils.js';
import { latestSession, errorBreakdown, streak, patientAccuracy } from './analytics.js';

// ---------------- Red-flag triage (deterministic, runs BEFORE any LLM call) ----------------
const RED_FLAGS = [
  { label: 'sharp / shooting pain', re: /\b(sharp|shooting|stabbing|searing)\s+(\w+\s+)?(pain|ache)\b|\bshooting\b/i },
  { label: 'severe pain', re: /\b(severe|unbearable|excruciating|intense|worst)\s+(\w+\s+)?pain\b/i },
  { label: 'numbness', re: /\bnumb(ness)?\b/i },
  { label: 'tingling / pins and needles', re: /\btingl(e|ing|y)\b|pins\s+and\s+needles/i },
  { label: 'electric shock sensation', re: /\belectric(al)?\b(?!\s+(\w+\s+)?(pad|blanket|heater|bike|scooter|massager|toothbrush|chair|kettle|fan|car)\b)|\bshock(s|ing)?\b|\bzap(s|ping)?\b/i },
  { label: 'sudden swelling', re: /\b(sudden(ly)?|rapid|new|massive)\s+(\w+\s+)?(swell(ing|ed)?|swollen)\b|\bswollen\s+(suddenly|fast|a lot)\b|\bswelled\s+up\b/i },
  { label: 'joint locking / giving way', re: /\b(lock(ed|ing|s)?(?!\s+(the|my|a|our)?\s*(door|gate|phone|screen|car|house|app|account)\b)|gave\s+way|giving\s+way|buckl(ed|ing|es))\b/i },
  { label: 'dizziness / fainting', re: /\b(dizz(y|iness)|light[-\s]?headed|faint(ed|ing)?|vertigo|passed\s+out|blacked\s+out)\b/i },
  { label: 'chest pain / breathing difficulty', re: /\bchest\s+(pain|tight(ness)?|pressure)\b|short(ness)?\s+of\s+breath|can'?t\s+breathe|difficulty\s+breathing/i },
  { label: 'heard a pop / tear', re: /\b(heard|felt)\s+(a\s+)?(pop|snap|crack|tear)\b/i },
  { label: 'calf pain with redness (possible DVT)', re: /\bcalf\b.*\b(red|hot|warm|swollen|swelling)\b|\b(red|hot|warm|swollen)\b.*\bcalf\b/i },
  { label: 'sudden weakness / loss of control', re: /\b(sudden(ly)?\s+weak(ness)?|can'?t\s+(move|feel|lift)|lost\s+(control|strength|feeling)|bladder|bowel)\b/i },
  { label: 'fever with joint pain', re: /\b(fever|feverish|chills)\b/i },
  { label: 'unable to bear weight', re: /\b(can'?t|cannot|can\s+not|unable\s+to)\s+(put|bear|take|stand)\s+(any\s+)?(weight|on\s+it)\b|\bcan'?t\s+(walk|stand)\b/i },
  { label: 'marked swelling', re: /\b(very|really|badly|so|extremely|hugely|super)\s+swollen\b|\b(is|are|looks?|feels?|got|gets|getting)\s+(?!not\b)(\w+\s+)?swollen\b|\bswollen\s+like\b/i },
  { label: 'recent fall or injury', re: /\b(fell|had\s+a\s+fall|after\s+a\s+fall|since\s+(the|my)\s+fall|accident|crash|got\s+hit|was\s+hit)\b/i },
  // Arabic (Egyptian + MSA)
  { label: 'تنميل (numbness)', re: /تن?م[يى]ل|تنمل|منمل|مخدر|خدر|مش\s*حاسس\s*(بإيدي|بايدي|برجلي|بصوابعي)/ },
  { label: 'كهربا (electric shock)', re: /كهربا|كهرباء|كهربة|زي\s*الكهربا|صاعق/ },
  { label: 'ورم مفاجئ (sudden swelling)', re: /ورم\s*مفاجئ|ورم\s*فجأة|ورمت\s*فجأة|انتفاخ\s*مفاجئ|اتورمت|ورم\s*جامد|ورم/ },
  { label: 'ألم حاد (sharp pain)', re: /(ألم|الم|وجع)\s*(حاد|جامد|شديد|فظيع|مش\s*طبيعي|بشع)|بيشكشك|زي\s*السكينة|وجع\s*نار/ },
  { label: 'دوخة (dizziness)', re: /دوخة|دوخه|دوخت|بدوخ|بيدوخ|دوخان|دايخ|دايخة|اغمى|إغماء|اغماء|زغللة/ },
  { label: 'ألم في الصدر (chest pain)', re: /(ألم|الم|وجع)\s*(في|ف)\s*(صدري|الصدر)|ضيق\s*(في\s*)?(التنفس|النفس)|مش\s*قادر\s*اتنفس|نهجان\s*جامد/ },
  { label: 'قفل المفصل (joint locking)', re: /قفلت|اتقفلت|مقفولة|ركبتي\s*وقعتني|خانتني|اتخلعت|طقت|طرقعت\s*جامد/ },
  { label: 'سخونية (fever)', re: /سخونية|سخونيه|حرارة\s*عالية|حمى/ },
  { label: 'وقعة أو إصابة (fall / injury)', re: /وقعت\s*(على|ع|من)|اتكعبلت|حادثة|حادثه|عربية\s*خبطتني|اتخبطت\s*جامد/ },
  { label: 'مش قادر يدوس (can\'t bear weight)', re: /مش\s*قادر\s*(ادوس|أدوس|اقف|أقف|امشي|أمشي|اسند|أسند)/ },
  // Franco-Arabic
  { label: 'tanmeel / kahraba (Franco)', re: /\b(tanmeel|tanmil|mnamel|kahraba|kahrba|dawkha|dokha|dayekh|wag3\s*(gamed|shdeed|7ad)|waram|we2e3t|wi2i3t|7adsa|mesh\s*2ader\s*(adoos|ados|am4y|amshy))\b/i },
];

const NEGATORS_EN = /\b(no|not|never|without|don'?t|doesn'?t|didn'?t|isn'?t|aren'?t|wasn'?t|haven'?t|hasn'?t|zero)\b/i;
const NEGATORS_AR = /(مفيش|مافيش|مش|ماعنديش|معنديش|من\s*غير|بدون|لا\s|ولا)/;

// A "no" only covers its own clause: in "مفيش مشكلة بس عندي تنميل" or "no pain but numbness" the symptom is real.
const CLAUSE_BREAK = /[.!?؟\n]|\b(but|however|although|except)\b|(^|\s)(بس|لكن|ولكن|غير\s+(إن|ان))(?=\s)|\S+[،,]\s*(عندي|حاسس|حاسة)(?=\s)/gi;

function isNegated(text, index) {
  let before = text.slice(Math.max(0, index - 60), index);
  const breaks = [...before.matchAll(CLAUSE_BREAK)];
  if (breaks.length) { const last = breaks[breaks.length - 1]; before = before.slice(last.index + last[0].length); }
  const words = before.trim().split(/\s+/).slice(-4).join(' ');
  return NEGATORS_EN.test(words) || NEGATORS_AR.test(words);
}

export function triage(text) {
  const matched = [];
  RED_FLAGS.forEach((rf) => {
    const re = new RegExp(rf.re.source, rf.re.flags.includes('g') ? rf.re.flags : `${rf.re.flags}g`);
    let m;
    let hit = false;
    while ((m = re.exec(text)) !== null) {
      if (!isNegated(text, m.index)) { hit = true; break; }
      if (m.index === re.lastIndex) re.lastIndex += 1;
    }
    if (hit) matched.push(rf.label);
  });
  return { flagged: matched.length > 0, matched };
}

function triageReply(patient, matched, ar) {
  const pt = patient?.clinician || (ar ? 'أخصائي العلاج الطبيعي' : 'your PT student');
  if (ar) {
    const arLabels = matched.map((m) => m.replace(/\s*\([^)]*\)\s*$/, ''));
    return `🛑 وقف التمارين دلوقتي حالاً. الأعراض اللي وصفتها (${arLabels.join('، ')}) محتاجة أخصائي يشوفها، ومش هقدر أقيمها هنا. سجلت تنبيه عاجل لـ ${pt} في صفحة العيادة، بس ماتستناش رد من هنا، اكشف عند أخصائي أو دكتور. لو الأعراض زادت، أو عندك ألم في الصدر، ضيق تنفس، دوخة شديدة، أو مش قادر تحرك/تحس الطرف، روح أقرب طوارئ فوراً أو اتصل بـ 123.`;
  }
  return `🛑 STOP your exercises for now. What you described (${matched.join(', ')}) needs a clinician to assess it, and I can't evaluate it safely here. I've put an urgent red-flag alert for ${pt} on the clinic page, but don't wait for a reply here: see a physiotherapist or doctor. If symptoms get worse, or you have chest pain, trouble breathing, severe dizziness, or can't move or feel the limb, go to the nearest emergency department or call 123 right away.`;
}

// ---------------- Patient context for the LLM ----------------
export function buildContext(patient) {
  if (!patient) return 'No active patient.';
  const rx = patient.prescription.exercises.map((e) => {
    const ex = EXERCISES[e.exerciseId];
    const p = exerciseParams(e.exerciseId, e);
    return `- ${ex.name} (${ex.subtitle}): ${p.sets} sets x ${p.reps} reps, hold ${p.holdSec}s, target angle ${p.targetAngle}°`;
  }).join('\n');
  const sessions = store.getSessions(patient.id).slice(-5).map((s) => {
    const errs = Object.entries(s.errors || {}).map(([k, n]) => `${errorLabel(k)} x${n}`).join(', ') || 'none';
    return `- ${fmtDate(s.date)} ${EXERCISES[s.exerciseId]?.name}: ${s.correct} correct / ${s.incorrect} incorrect (${s.accuracy}% form), pain ${s.preVAS}->${s.postVAS ?? '?'}/10, errors: ${errs}`;
  }).join('\n') || '- No sessions yet';
  const pains = store.getPainLogs(patient.id).slice(-6).map((l) => `${fmtDate(l.date)} ${l.type}: ${l.value}/10${l.blocked ? ' (workout locked)' : ''}`).join('; ');
  const top = errorBreakdown(patient.id).slice(0, 3).map(([k, n]) => `${errorLabel(k)} (${n}x)`).join(', ') || 'none';
  return `PATIENT: ${patient.name}, ${patient.age}y ${patient.sex}. Condition (clinician-documented): ${patient.condition}.
Assigned MSA PT student clinician: ${patient.clinician}.
Max safe pain before exercise: ${patient.prescription.maxPain}/10.
Home exercise program (HEP):
${rx}
Clinician notes: ${patient.prescription.notes || 'none'}
Recent sessions:
${sessions}
Recent pain logs: ${pains || 'none'}
Most frequent compensation errors overall: ${top}
Current streak: ${streak(patient.id)} days. Overall form accuracy: ${patientAccuracy(patient.id) ?? 'n/a'}%.`;
}

export function systemPrompt(patient) {
  return `You are "PhysioGuard Care Assistant", a supportive home-rehabilitation coach for outpatients of the MSA University Faculty of Physical Therapy clinics in Egypt. You help patients follow the home exercise program their MSA PT student prescribed.

STRICT CLINICAL GUARDRAILS (never break these):
1. Never diagnose or speculate about a diagnosis, tears, fractures or imaging. Say only their clinician can assess that.
2. Never change the prescription: do not add/remove exercises, change sets, reps, hold time, weights, frequency or pain thresholds. Tell them to ask ${patient?.clinician || 'their PT student'}.
3. Never give medication, injection or supplement advice or dosages.
4. If the patient reports red-flag symptoms (sharp/shooting pain, numbness, tingling, electric shock sensations, sudden swelling, joint locking/giving way, dizziness, chest pain, breathing difficulty, fever, calf redness/swelling), tell them to STOP exercising, that an alert is saved on the clinic page but they should not wait for a reply and should see a physiotherapist or doctor, and to seek emergency care if severe.
5. Pain rule: mild discomfort up to 3/10 that settles within 24h is acceptable; if pain reaches the prescribed max (${patient?.prescription?.maxPain ?? 7}/10) they must stop and rest.
6. Stay on rehab topics. Politely decline unrelated requests.

STYLE: Warm, concise (max ~120 words), practical, bullet points when giving form tips. Use the patient's recent session errors to give specific technique cues. Reply in the same language the patient uses: if they write in Arabic or Franco-Arabic, reply in friendly Egyptian Arabic; otherwise English.

CONTEXT (from the clinic database):
${buildContext(patient)}`;
}

// The proxy (Netlify function in netlify/functions/gemini.mjs) holds one project key on the server, so
// patients never need their own key. It only exists when the app is served from the deployed site.
let proxyState = 'unknown'; // unknown | ok | missing

// Netlify serves its own function at /api/gemini. Any other host (GitHub Pages, localhost) uses the
// same proxy deployed as a Supabase Edge Function, which only accepts calls from the PhysioGuard sites.
function proxyTarget() {
  const configured = store.settings.geminiProxy;
  const onNetlify = location.hostname.endsWith('netlify.app');
  if (configured === '/api/gemini' && !onNetlify && PUBLIC_SUPABASE_URL && PUBLIC_SUPABASE_ANON_KEY) {
    return {
      url: `${PUBLIC_SUPABASE_URL}/functions/v1/gemini`,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${PUBLIC_SUPABASE_ANON_KEY}`, apikey: PUBLIC_SUPABASE_ANON_KEY },
    };
  }
  return { url: configured, headers: { 'Content-Type': 'application/json' } };
}

export function proxyAvailable() {
  return location.protocol.startsWith('http') && proxyState !== 'missing' && !!store.settings.geminiProxy;
}

export function geminiMode() {
  if (store.settings.geminiKey?.trim()) return 'key';
  if (proxyAvailable() && proxyState === 'ok') return 'proxy';
  return 'offline';
}

async function callGemini(patient, text, history) {
  const key = store.settings.geminiKey?.trim();
  const useProxy = !key && proxyAvailable();
  if (!key && !useProxy) throw new Error('NO_KEY');
  const saved = store.settings.geminiModel?.trim();
  // Google retired gemini-1.x/2.x for new keys; fall back to the current default.
  const model = saved && !/^gemini-(1|2)\./.test(saved) ? saved : DEFAULT_GEMINI_MODEL;
  const contents = history
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-10)
    .map((m) => ({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text: m.text }] }));
  contents.push({ role: 'user', parts: [{ text }] });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const payload = {
      systemInstruction: { parts: [{ text: systemPrompt(patient) }] },
      contents,
      generationConfig: { temperature: 0.4, maxOutputTokens: 600 },
      safetySettings: [
        { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_ONLY_HIGH' },
      ],
    };
    const res = useProxy
      ? await (() => { const t = proxyTarget(); return fetch(t.url, { method: 'POST', headers: t.headers, body: JSON.stringify({ model, payload }), signal: controller.signal }); })()
      : await fetch(`${GEMINI_ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
    if (useProxy) {
      if (res.status === 404 || res.status === 405 || !(res.headers.get('content-type') || '').includes('json')) { proxyState = 'missing'; throw new Error('AI proxy not deployed'); }
      proxyState = 'ok';
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message || `HTTP ${res.status}`;
      throw new Error(msg);
    }
    const out = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    if (!out) throw new Error(data?.promptFeedback?.blockReason ? `Blocked: ${data.promptFeedback.blockReason}` : 'Empty response');
    return out;
  } finally {
    clearTimeout(timer);
  }
}

export async function testGeminiKey(key, model) {
  const res = await fetch(`${GEMINI_ENDPOINT}/${encodeURIComponent(model || DEFAULT_GEMINI_MODEL)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: ready' }] }], generationConfig: { maxOutputTokens: 20 } }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
  return true;
}

// ---------------- Offline clinical knowledge engine ----------------
const INTENTS = [
  { id: 'greeting', re: /^\s*(hi|hello|hey|hiya|good\s+(morning|evening|afternoon)|salam|ahlan|ezayak|ezyk)\b|^\s*(السلام|سلام|اهلا|أهلا|ازيك|إزيك|هاي|صباح|مساء)/i },
  { id: 'thanks', re: /\b(thanks?|thank\s+you|thx|merci|shokran)\b|شكرا|شكراً|متشكر|ميرسي|تسلم/i },
  { id: 'diagnosis', re: /\b(do\s+i\s+have|is\s+it\s+(torn|broken|fractured|serious|arthritis)|diagnos\w*|what('?s|\s+is)\s+wrong\s+with|torn|tear\b|fracture|do\s+i\s+need\s+(surgery|an?\s+mri|an?\s+x-?ray))\b|تشخيص|عندي\s*ايه|هل\s*عندي|مقطوع|قطع\s*في|مكسور|محتاج\s*(عملية|رنين|أشعة|اشعة)/i },
  { id: 'medication', re: /\b(pain\s*killers?|painkiller|ibuprofen|brufen|panadol|paracetamol|cataflam|voltaren|aspirin|medicine|medication|pill|tablet|dose|dosage|injection|cream|gel|supplement)\b|مسكن|دوا|دواء|بنادول|بروفين|كتافلام|فولتارين|حقنة|جرعة|برشام|مرهم|كريم/i },
  { id: 'dosage', re: /\b(more\s+(reps|sets)|extra\s+(reps|sets)|increase|add(ing)?\s+(weight|reps|sets)|heavier|dumbbells?|\d+\s*kg|twice\s+a\s+day|skip(ping)?|stop\s+the\s+program|change\s+my\s+(plan|program|exercises)|harder|progress\s+faster)\b|ازود|أزود|زيادة\s*(عدات|مجموعات)|تقيل|دمبل|كيلو|مرتين\s*في\s*اليوم|اغير\s*البرنامج|أغير/i },
  { id: 'session', re: /\b(last\s+(session|workout)|how\s+did\s+i\s+do|my\s+(form|errors|mistakes|score|accuracy|results?|progress)|feedback|what\s+(did\s+i\s+do\s+wrong|should\s+i\s+fix))\b|اخر\s*جلسة|آخر\s*جلسة|اخر\s*تمرين|آخر\s*تمرين|غلطات|أخطائي|اخطائي|غلطي|ادائي|أدائي|عملت\s*ازاي|اتحسن|تقدمي|نتيجتي/i },
  { id: 'pain', re: /\b(sore|soreness|ache|aching|hurts?|hurting|pain(ful)?|stiff(ness)?|tender)\b|وجع|بيوجعني|ألم|(^|\s)الم(\s|$)|متيبس|تيبس|مشدود/i },
  { id: 'plan', re: /\b(today|plan|schedule|program|routine|what\s+should\s+i\s+do|my\s+exercises|hep|how\s+many\s+(reps|sets))\b|البرنامج|النهارده|النهاردة|اعمل\s*ايه|تماريني|التمارين|كام\s*عدة|كام\s*مجموعة/i },
  { id: 'motivation', re: /\b(streak|motivat\w*|tired|lazy|bored|give\s+up|can'?t\s+be\s+bothered|no\s+time|busy)\b|زهقان|كسلان|ملل|تعبان\s*نفسيا|مش\s*قادر\s*اكمل|مفيش\s*وقت/i },
  { id: 'camera', re: /\b(camera|webcam|tracking|not\s+counting|doesn'?t\s+count|skeleton|detect\w*)\b|الكاميرا|مش\s*بيعد|مش\s*بيحسب/i },
];

const EX_MATCH = [
  { id: 'sit_to_stand', re: /\b(sit[\s-]*to[\s-]*stand|chair\s+stand|stand\s+up\s+from)\b|تقوم\s*من\s*(على\s*)?الكرسي|القيام\s*من\s*الكرسي|قيام\s*وقعود/i },
  { id: 'knee_extension', re: /\b(knee\s+extension|straighten\s+(my\s+)?knee|leg\s+extension|seated\s+knee)\b|فرد\s*الركبة|افرد\s*ركبتي|فرد\s*الركبه/i },
  { id: 'hip_flexion_march', re: /\b(march(ing)?|hip\s+flexion|knee\s+raise|high\s+knees?)\b|مارش|مشي\s*في\s*المكان|رفع\s*الركبة|ثني\s*الورك/i },
  { id: 'hip_abduction', re: /\b(hip\s+abduction|side\s+leg\s+raise|hips?|glutes?)\b|ورك|وركي|الحوض|فتح\s*الرجل|رفع\s*الرجل\s*للجنب/i },
  { id: 'shoulder_flexion', re: /\b(shoulder\s+flexion|forward\s+raise|front\s+raise|raise\s+(my\s+)?arm\s+forward|overhead)\b|رفع\s*(الدراع|الذراع)\s*لقدام|لقدام\s*وفوق/i },
  { id: 'shoulder_abduction', re: /\b(shoulder|abduction|arm\s+raise|lateral\s+raise|raise\s+my\s+arm)\b|كتف|كتفي|دراع|ذراع|رفع\s*الذراع|رفع\s*الدراع/i },
  { id: 'mini_squat', re: /\b(squats?|knee|knees|quad)\b|ركبة|ركبتي|ركبه|سكوات|قرفصاء|قرفصة/i },
  { id: 'elbow_flexion', re: /\b(curls?|elbow|bicep|biceps|forearm)\b|كوع|كوعي|باي|ثني\s*الكوع|دراعي/i },
];

function detectExercise(text) {
  const m = EX_MATCH.find((e) => e.re.test(text));
  return m ? m.id : null;
}

function rxFor(patient, exId) {
  return patient?.prescription.exercises.find((e) => e.exerciseId === exId) || null;
}

function bullets(lines) {
  return lines.map((l) => `• ${l}`).join('\n');
}

function exerciseHowTo(patient, exId, ar) {
  const ex = EXERCISES[exId];
  const rx = rxFor(patient, exId);
  const p = exerciseParams(exId, rx || {});
  const errs = errorBreakdown(patient.id, exId);
  const topErr = errs.length ? errorInfo(errs[0][0]) : null;
  if (ar) {
    const howAr = {
      shoulder_abduction: ['اقف مفرود قدام الكاميرا ودراعك جنبك', 'خلي كوعك مفرود وصباعك الكبير لفوق', 'ارفع دراعك من الجنب لحد مستوى الكتف (حوالي 90 درجة)', 'اثبت فوق شوية وبعدين نزل بالراحة'],
      mini_squat: ['رجليك بعرض الحوض وصوابعك لبره سنة', 'رجع وسطك لورا كأنك هتقعد على كرسي', 'انزل لحد زاوية ركبة 110 إلى 135 درجة بس', 'خلي ركبك فوق صوابعك واطلع بالضغط على كعبك'],
      elbow_flexion: ['اقعد أو اقف مفرود ودراعك مفرود جنبك', 'ثبت دراعك من فوق لازق في جسمك', 'اثني الكوع وطلع إيدك ناحية كتفك', 'نزل في ثانيتين بالراحة، ما تستعجلش'],
      shoulder_flexion: ['اقف وجنبك للكاميرا ودراعك جنبك', 'خلي كوعك مفرود وصباعك الكبير لفوق', 'ارفع دراعك لقدام وفوق لحد مستوى الكتف أو أعلى لو مش بيوجع', 'ما ترجعش بضهرك لورا، ونزل بالراحة'],
      hip_abduction: ['اقف قدام الكاميرا وامسك في كرسي أو حيطة', 'خلي ركبتك مفرودة وصوابع رجلك لقدام', 'افتح رجلك للجنب حوالي 25 درجة', 'جسمك يفضل مفرود وما تميلش، ونزل بالراحة'],
      knee_extension: ['اقعد على كرسي وجنبك للكاميرا وضهرك مفرود', 'رجليك على الأرض والركبة 90 درجة', 'افرد ركبتك لقدام لحد ما تبقى مفرودة تقريبًا', 'اثبت 3 ثواني وشد عضلة الفخد، ونزل في ثانيتين'],
      sit_to_stand: ['كرسي ثابت من غير عجل، وانت قاعد على طرفه', 'رجليك بعرض الحوض وراجعين لورا شوية', 'ميل لقدام شوية وقوم بالضغط على رجليك الاتنين', 'اقف مفرود للآخر وبعدين اقعد بالراحة'],
      hip_flexion_march: ['اقف وجنبك للكاميرا وامسك في كرسي لو محتاج', 'ارفع ركبة واحدة لقدام لحد مستوى الحوض تقريبًا', 'خليك مفرود وما ترجعش لورا', 'نزل بالراحة وبدل الرجلين'],
    }[exId];
    let out = `**${ex.nameAr}** (${ex.name}):\n${bullets(howAr)}`;
    if (rx) out += `\n\nبرنامجك من ${patient.clinician}: ${p.sets} مجموعات × ${p.reps} عدة، اثبت ${p.holdSec} ثانية.`;
    else out += `\n\nالتمرين ده مش في برنامجك الحالي، فما تعملوش غير لو ${patient.clinician} طلب منك.`;
    if (topErr) out += `\n\nأكتر غلطة بتتكرر عندك: **${topErr.label}** (${errs[0][1]} مرة). ${topErr.cueAr}.`;
    return out;
  }
  let out = `**${ex.name} (${ex.subtitle})**\n${bullets(ex.instructions)}`;
  if (rx) out += `\n\nYour prescription from ${patient.clinician}: ${p.sets} sets × ${p.reps} reps, ${p.holdSec}s hold, target ${targetText(exId, p.targetAngle)} at the peak.`;
  else out += `\n\nThis one isn't in your current program, so only do it if ${patient.clinician} adds it.`;
  if (topErr) out += `\n\nYour most common mistake here: **${topErr.label}** (${errs[0][1]}x). Fix: ${topErr.fix}`;
  return out;
}

function sessionReview(patient, ar) {
  const s = latestSession(patient.id);
  if (!s) return ar ? 'لسه ما عملتش أي جلسة. ابدأ أول تمرين من صفحة "خطة اليوم" وأنا هحللك أداءك بعدها.' : "You haven't completed a session yet. Start one from Today's Plan and I'll break down your form afterwards.";
  const ex = EXERCISES[s.exerciseId];
  const errs = Object.entries(s.errors || {}).sort((a, b) => b[1] - a[1]);
  if (ar) {
    let out = `آخر جلسة (${fmtDate(s.date)}) - ${ex.nameAr}:\n• ${s.correct} عدة صح و ${s.incorrect} محاولة غلط\n• دقة الأداء: ${s.accuracy}%\n• الألم: ${s.preVAS} ← ${s.postVAS ?? '-'} من 10`;
    if (errs.length) {
      out += '\n\nركز على:';
      errs.slice(0, 2).forEach(([k, n]) => { const e = errorInfo(k); out += `\n• **${e?.label || k}** (${n} مرة): ${e?.cueAr || ''}`; });
    } else out += '\n\nأداء نظيف من غير أخطاء، كمل كده.';
    return out;
  }
  let out = `Your last session (${fmtDate(s.date)}), ${ex.name}:\n• ${s.correct} correct reps, ${s.incorrect} incorrect attempts\n• Form accuracy: ${s.accuracy}%\n• Pain: ${s.preVAS} → ${s.postVAS ?? '-'} /10`;
  if (errs.length) {
    out += '\n\nWhat to work on next time:';
    errs.slice(0, 2).forEach(([k, n]) => { const e = errorInfo(k); out += `\n• **${e?.label || k}** (${n}x): ${e?.fix || ''}`; });
  } else out += '\n\nClean session with zero compensations. Keep it up.';
  return out;
}

function offlineReply(patient, text) {
  const ar = isArabic(text);
  const intent = INTENTS.find((i) => i.re.test(text))?.id || null;
  const exId = detectExercise(text);
  const name = firstName();
  const clin = patient.clinician;
  const maxPain = patient.prescription.maxPain;

  if (intent === 'diagnosis') {
    return {
      intent, guardrail: 'diagnosis',
      text: ar
        ? `مقدرش أشخّص أو أقولك إيه اللي عندك بالظبط، ده دور ${clin} والطبيب المعالج بعد الكشف. لو عندك قلق من عرض معين، اكتبهولي وأنا هبعته للمعالج، أو اسأله في الزيارة الجاية. لو فيه ألم حاد أو تنميل أو ورم مفاجئ وقف التمرين فوراً.`
        : `I can't diagnose or tell you what's going on structurally. Only ${clin} and your doctor can assess that after examining you. If something worries you, tell me the symptom and I'll flag it, or raise it at your next clinic visit. If you get sharp pain, numbness or sudden swelling, stop exercising right away.`,
    };
  }
  if (intent === 'medication') {
    return {
      intent, guardrail: 'medication',
      text: ar
        ? `مقدرش أنصحك بأي دوا أو جرعة أو مسكن. ده لازم يكون من الدكتور أو الصيدلي. أنا هنا أساعدك في التمارين بس. لو الألم مضايقك اكتبلي درجته من 10، ولو وصل ${maxPain}/10 وقف التمرين وكلم ${clin}.`
        : `I can't recommend any medication, painkiller or dose. Please ask your doctor or pharmacist about that. I'm here for your exercise program. If pain is bothering you, rate it 0-10; if it reaches ${maxPain}/10, stop and contact ${clin}.`,
    };
  }
  if (intent === 'dosage') {
    return {
      intent, guardrail: 'dosage',
      text: ar
        ? `حلو إنك متحمس، بس مقدرش أغير عدد العدات أو المجموعات أو الوزن. ${clin} حدد برنامجك على حسب حالتك، وأي زيادة لازم تكون بموافقته. كمل على البرنامج الحالي، ولو دقة أدائك فضلت عالية هو غالباً هيطورلك البرنامج في الزيارة الجاية.`
        : `Love the motivation, but I can't change your sets, reps, weight or frequency. ${clin} set your dosage for your stage of healing, and any progression needs their sign-off. Stick to the current plan; consistent high form accuracy is exactly what they look for before progressing you.`,
    };
  }
  if (intent === 'session') return { intent, text: sessionReview(patient, ar) };
  if (exId && intent !== 'pain') return { intent: 'exercise', text: exerciseHowTo(patient, exId, ar) };
  if (intent === 'pain') {
    const lastPain = store.getPainLogs(patient.id).slice(-1)[0];
    return {
      intent,
      text: ar
        ? `شوية وجع خفيف (لحد 3 من 10) بعد التمرين طبيعي لو بيروح خلال 24 ساعة.\n• لو الألم 4-5: قلل المدى وبطّأ الحركة\n• لو وصل ${maxPain}/10 أو أكتر: وقف وارتاح وكلم ${clin}\n${lastPain ? `• آخر تسجيل ليك: ${lastPain.value}/10` : ''}\nلو حسيت بتنميل أو كهربا أو ورم مفاجئ قولي فوراً.`
        : `Mild soreness (up to 3/10) that settles within 24 hours is a normal response to rehab exercise.\n• 4-5/10: reduce the range and slow down\n• ${maxPain}/10 or more: stop, rest and contact ${clin}\n${lastPain ? `• Your last logged pain: ${lastPain.value}/10` : ''}\nIf you ever feel numbness, tingling, electric shocks or sudden swelling, tell me immediately.`,
    };
  }
  if (intent === 'plan') {
    const list = patient.prescription.exercises.map((e) => {
      const ex = EXERCISES[e.exerciseId];
      const p = exerciseParams(e.exerciseId, e);
      return ar ? `${ex.nameAr}: ${p.sets} × ${p.reps}، اثبت ${p.holdSec} ث` : `${ex.name}: ${p.sets} × ${p.reps}, ${p.holdSec}s hold`;
    });
    return {
      intent,
      text: ar
        ? `برنامجك النهارده من ${clin}:\n${bullets(list)}\nقبل كل تمرين هتسجل درجة الألم، ولو ${maxPain}/10 أو أكتر التمرين هيتقفل لسلامتك.`
        : `Today's plan from ${clin}:\n${bullets(list)}\nBefore each exercise you'll log your pain; if it's ${maxPain}/10 or higher the workout locks for your safety.`,
    };
  }
  if (intent === 'motivation') {
    const st = streak(patient.id);
    return {
      intent,
      text: ar
        ? `فاهمك يا ${name}. انت عامل ${st} يوم ورا بعض، متكسرش السلسلة! حتى مجموعة واحدة النهارده أحسن من ولا حاجة، والتمرين بياخد أقل من 10 دقايق.`
        : `Totally get it, ${name}. You're on a ${st}-day streak, don't break the chain! Even one set today beats zero, and the whole session takes under 10 minutes.`,
    };
  }
  if (intent === 'camera') {
    return {
      intent,
      text: ar
        ? `عشان التتبع يشتغل كويس:\n• خلي جسمك كله باين (من راسك لرجلك في السكوات)\n• نور كويس قدامك مش وراك\n• الكاميرا على مستوى الصدر وعلى بعد 2 متر\n• البس هدوم مش واسعة أوي\nالعدة بتتحسب بس لما توصل للزاوية المطلوبة وترجع لوضع البداية.`
        : `For accurate tracking:\n• Keep your whole body in frame (head to feet for squats)\n• Light in front of you, not behind\n• Camera at chest height, about 2 m away\n• Avoid very baggy clothing\nA rep only counts when you reach the target angle and return fully to the start position.`,
    };
  }
  if (intent === 'thanks') {
    return { intent, text: ar ? `العفو يا ${name}! أنا موجود لو احتجت أي حاجة في تمارينك 💚` : `Anytime, ${name}! I'm here whenever you need help with your exercises 💚` };
  }
  if (intent === 'greeting') {
    return {
      intent,
      text: ar
        ? `أهلاً${name ? ` يا ${name}` : ''}، أنا مساعد PhysioGuard. أقدر أشرحلك تمارينك، أحللك آخر جلسة، أو أساعدك لو عندك ألم. عامل إيه النهارده؟`
        : `Hi${name ? ` ${name}` : ''}, I'm your PhysioGuard care assistant. I can explain your exercises, review your last session, or help if something hurts. How are you feeling today?`,
    };
  }
  return {
    intent: 'fallback',
    text: ar
      ? `مش متأكد إني فهمت. ممكن تسألني عن:\n• طريقة أي تمرين (كتف، ركبة، كوع)\n• "آخر جلسة كانت عاملة إزاي؟"\n• "عندي وجع بعد التمرين"\n• "برنامجي النهارده إيه؟"\nأي سؤال طبي أو تغيير في البرنامج هيكون مع ${clin}.`
      : `I'm not sure I got that. You can ask me:\n• How to do any of your exercises (shoulder, squat, elbow)\n• "How did my last session go?"\n• "I'm sore after exercising"\n• "What's my plan today?"\nAnything medical or program changes go through ${clin}.`,
  };
}

/**
 * Main entry. Returns { text, triage, matched, engine, intent, guardrail, error }.
 * dryRun: used by the CS100x evaluation logger (no chat history, no alert dispatch).
 */
export async function respond(patientId, text, { dryRun = false } = {}) {
  const patient = store.getPatient(patientId);
  const clean = String(text || '').trim();
  if (!patient || !clean) return { text: '', engine: 'none' };
  const ar = isArabic(clean);
  const history = dryRun ? [] : store.getChat(patientId);

  const t = triage(clean);
  if (t.flagged) {
    const reply = triageReply(patient, t.matched, ar);
    if (!dryRun) {
      store.appendChat(patientId, { role: 'user', text: clean, flagged: true });
      store.addAlert({
        patientId,
        type: 'chatbot',
        severity: 'high',
        title: 'Chatbot red-flag triage',
        message: clean,
        detail: { matched: t.matched, language: ar ? 'ar' : 'en' },
      });
      store.appendChat(patientId, { role: 'assistant', text: reply, triage: true });
    }
    return { text: reply, triage: true, matched: t.matched, engine: 'triage', intent: 'red_flag' };
  }

  if (!dryRun) store.appendChat(patientId, { role: 'user', text: clean });
  let result;
  if (store.settings.geminiKey || proxyAvailable()) {
    try {
      const out = await callGemini(patient, clean, history);
      result = { text: out, engine: 'gemini', intent: 'llm' };
    } catch (err) {
      const fb = offlineReply(patient, clean);
      result = { ...fb, engine: 'offline', error: err.message, text: fb.text };
    }
  } else {
    result = { ...offlineReply(patient, clean), engine: 'offline' };
  }
  const quietError = result.error === 'AI proxy not deployed';
  if (!dryRun) store.appendChat(patientId, { role: 'assistant', text: result.text, engine: result.engine, note: result.error && !quietError ? `Gemini unavailable (${result.error}); used offline engine.` : undefined });
  return { ...result, triage: false, matched: [] };
}

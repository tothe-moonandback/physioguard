// Clinical knowledge base for the self check-up: body regions, symptom cues, POSSIBLE causes (never a
// diagnosis), safety questions, camera range-of-motion tests with reference values, and starter programs.
// Reference ROM values: AAOS / Norkin & White normative ranges, set conservatively for a webcam estimate.

export const SAFETY_QUESTIONS = [
  { id: 'trauma', en: 'Did this start after a bad fall, accident or a hard hit?', ar: 'الوجع بدأ بعد وقعة جامدة أو حادثة أو خبطة قوية؟' },
  { id: 'neuro', en: 'Any numbness, weakness or pins and needles that is spreading, or new trouble controlling your bladder or bowel?', ar: 'فيه تنميل أو ضعف بيزيد وبينتشر، أو مشكلة جديدة في التحكم في البول أو البراز؟' },
  { id: 'systemic', en: 'Fever, feeling very unwell, or weight loss you cannot explain?', ar: 'فيه سخونية، أو تعب جامد، أو بتخس من غير سبب؟' },
  { id: 'night', en: 'Constant pain that does not ease with rest or changing position, even at night?', ar: 'وجع مستمر ما بيهداش لا بالراحة ولا بتغيير الوضع، حتى بالليل؟' },
  { id: 'swelling', en: 'A hot, red, very swollen joint, or you cannot put any weight on the leg?', ar: 'المفصل سخن ومحمر ووارم جامد، أو مش قادر تدوس على رجلك خالص؟' },
];

const re = (s) => new RegExp(s, 'i');

export const REGIONS = {
  shoulder: {
    id: 'shoulder', name: 'Shoulder', nameAr: 'الكتف', limb: 'arm',
    match: re('\\b(shoulders?|rotator|deltoid|arm\\s+up|lift(ing)?\\s+my\\s+arm|overhead)\\b|كتف|كتفي|الكتف|ketf|kitf|dera3i\\s*mesh|دراعي\\s*مش\\s*بيترفع'),
    questions: [
      { id: 'overhead', en: 'Does it hurt more when you lift your arm up or reach overhead?', ar: 'بيوجع أكتر لما ترفع دراعك لفوق؟' },
      { id: 'stiff', en: 'Does the shoulder feel stiff, like it is blocked in every direction?', ar: 'حاسس إن كتفك متخشب ومش بيتحرك في أي اتجاه؟' },
      { id: 'sleepside', en: 'Is it painful to lie on that side at night?', ar: 'بيوجعك لما تنام على الجنب ده؟' },
      { id: 'desk', en: 'Do you spend many hours at a desk, laptop or gaming?', ar: 'بتقعد ساعات كتير على مكتب أو لابتوب أو بتلعب جيمز؟' },
    ],
    issues: [
      { id: 'rc', name: 'Rotator cuff related shoulder pain (impingement)', nameAr: 'التهاب أو إجهاد في أوتار الكتف (Rotator cuff)', cues: { overhead: 3, sleepside: 2 }, text: re('lift|raise|reach|overhead|ارفع|بيترفع|لفوق|painful\\s+arc'), why: 'Pain lifting the arm, especially between shoulder and head height, and pain lying on the side.', whyAr: 'وجع وانت بترفع دراعك خصوصًا في نص المسافة، ووجع لما تنام على الجنب.' },
      { id: 'frozen', name: 'Frozen shoulder (adhesive capsulitis)', nameAr: 'تيبس الكتف (Frozen shoulder)', cues: { stiff: 4 }, age: [40, 70], text: re('stiff|frozen|can.?t\\s+move|متخشب|مش\\s*بيتحرك|متجمد'), why: 'Stiffness in every direction, often in people aged 40 to 65.', whyAr: 'تيبس في كل الاتجاهات، وبيحصل أكتر من سن 40 لـ 65.' },
      { id: 'postural', name: 'Muscle strain or posture-related shoulder pain', nameAr: 'شد عضلي أو وجع بسبب القعدة الغلط', cues: { desk: 3 }, text: re('desk|laptop|gaming|game|posture|قعدة|لابتوب|بلعب|مكتب'), why: 'Long hours sitting with rounded shoulders load the upper back and neck muscles.', whyAr: 'القعدة لساعات طويلة والكتف لقدام بتحمّل على عضلات الرقبة وأعلى الضهر.' },
    ],
    tests: ['shoulder_abduction', 'shoulder_flexion'],
    program: [
      { exerciseId: 'shoulder_flexion', fromTest: 'shoulder_flexion' },
      { exerciseId: 'shoulder_abduction', fromTest: 'shoulder_abduction' },
    ],
  },
  elbow: {
    id: 'elbow', name: 'Elbow', nameAr: 'الكوع', limb: 'arm',
    match: re('\\b(elbows?|forearm|tennis\\s+elbow|golfer)\\b|كوع|كوعي|الكوع|ko3|kou3'),
    questions: [
      { id: 'grip', en: 'Does gripping, lifting a bag or using a mouse make it worse?', ar: 'بيوجع أكتر لما تمسك حاجة جامد أو تشيل شنطة أو تستعمل الماوس؟' },
      { id: 'outer', en: 'Is the pain mostly on the outer side of the elbow?', ar: 'الوجع أغلبه في الجنب الخارجي للكوع؟' },
      { id: 'cast', en: 'Was your arm in a cast or sling recently?', ar: 'دراعك كان في جبس أو حمالة قريب؟' },
    ],
    issues: [
      { id: 'lateral', name: 'Tennis elbow (lateral elbow tendinopathy)', nameAr: 'التهاب أوتار الكوع الخارجية (Tennis elbow)', cues: { grip: 3, outer: 3 }, text: re('grip|mouse|lift|outer|outside|مسك|ماوس|بره'), why: 'Pain on the outer elbow when gripping or lifting with the palm down.', whyAr: 'وجع في الجنب الخارجي للكوع وانت بتمسك أو بتشيل حاجة.' },
      { id: 'medial', name: "Golfer's elbow (medial elbow tendinopathy)", nameAr: 'التهاب أوتار الكوع الداخلية (Golfer\'s elbow)', cues: { grip: 2 }, text: re('inner|inside|جوه|الداخلي'), why: 'Pain on the inner elbow with gripping and wrist bending.', whyAr: 'وجع في الجنب الداخلي للكوع مع المسك وثني الرسغ.' },
      { id: 'stiff', name: 'Elbow stiffness after injury or immobilisation', nameAr: 'تيبس في الكوع بعد إصابة أو جبس', cues: { cast: 4 }, text: re('cast|sling|fracture|stiff|جبس|كسر|متخشب'), why: 'After a cast or sling the elbow often loses some bend and straightening.', whyAr: 'بعد الجبس أو الحمالة الكوع بيفقد جزء من الثني والفرد.' },
    ],
    tests: ['elbow_flexion'],
    program: [{ exerciseId: 'elbow_flexion', fromTest: 'elbow_flexion' }],
  },
  knee: {
    id: 'knee', name: 'Knee', nameAr: 'الركبة', limb: 'leg',
    match: re('\\b(knees?|kneecap|patella|menisc|acl)\\b|ركبة|ركبتي|ركبه|الركبة|rokba|rokbti|rkba'),
    questions: [
      { id: 'stairs', en: 'Does it hurt on stairs, squatting, or after sitting a long time?', ar: 'بتوجعك على السلم أو وانت بتقعد على الأرض أو بعد قعدة طويلة؟' },
      { id: 'morning', en: 'Is it stiff in the morning for less than 30 minutes, then eases?', ar: 'بتبقى متخشبة الصبح أقل من نص ساعة وبعدين بتفك؟' },
      { id: 'twist', en: 'Did it start after twisting the knee, or does it lock or give way?', ar: 'بدأت بعد ما لويت ركبتك، أو بتقفل أو بتخونك فجأة؟' },
    ],
    issues: [
      { id: 'pfp', name: 'Patellofemoral pain (front of knee)', nameAr: 'وجع مفصل صابونة الركبة (Patellofemoral)', cues: { stairs: 3 }, age: [12, 45], text: re('stairs|squat|sitting|front|سلم|قدام|قعدة'), why: 'Pain at the front of the knee on stairs, squats or after long sitting.', whyAr: 'وجع في قدام الركبة على السلم أو في القرفصة أو بعد القعدة الطويلة.' },
      { id: 'oa', name: 'Knee osteoarthritis (wear and tear)', nameAr: 'خشونة الركبة', cues: { morning: 3 }, age: [45, 100], text: re('stiff|morning|creak|grind|خشونة|طقطقة|الصبح|متخشبة'), why: 'Short morning stiffness and pain with activity, more common after 45.', whyAr: 'تيبس بسيط الصبح ووجع مع الحركة، وبتبقى أكتر بعد سن 45.' },
      { id: 'ligament', name: 'Ligament or meniscus strain', nameAr: 'شد أو إصابة في أربطة أو غضروف الركبة', cues: { twist: 4 }, text: re('twist|lock|give\\s+way|sport|football|لويت|بتقفل|بتخون|كورة'), why: 'Started with a twist, or the knee locks or gives way. This needs an in-person exam soon.', whyAr: 'بدأت بلفة، أو الركبة بتقفل أو بتخون. ده محتاج كشف حضوري قريب.', urgent: true },
    ],
    tests: ['knee_extension', 'mini_squat'],
    program: [
      { exerciseId: 'knee_extension', fromTest: 'knee_extension' },
      { exerciseId: 'sit_to_stand' },
      { exerciseId: 'mini_squat', fromTest: 'mini_squat' },
    ],
  },
  hip: {
    id: 'hip', name: 'Hip', nameAr: 'الورك والحوض', limb: 'leg',
    match: re('\\b(hips?|groin|glute|buttock|pelvis)\\b|ورك|وركي|حوض|الحوض|المقعدة|wirk|7od'),
    questions: [
      { id: 'groin', en: 'Is the pain mostly in the groin or front of the hip?', ar: 'الوجع أغلبه في أعلى الفخد من قدام أو منطقة الحوض؟' },
      { id: 'outer', en: 'Is the pain on the outer side of the hip, worse lying on that side?', ar: 'الوجع في الجنب الخارجي للورك، وبيزيد لما تنام عليه؟' },
      { id: 'sport', en: 'Did it start after sprinting, kicking or a sudden stretch?', ar: 'بدأ بعد جري سريع أو شوطة أو شد مفاجئ؟' },
    ],
    issues: [
      { id: 'oa', name: 'Hip osteoarthritis', nameAr: 'خشونة مفصل الورك', cues: { groin: 3 }, age: [50, 100], text: re('groin|stiff|socks|shoes|خشونة|الشراب|الجزمة'), why: 'Groin pain and stiffness, trouble with socks and shoes, usually after 50.', whyAr: 'وجع في منطقة الحوض وتيبس وصعوبة في لبس الشراب والجزمة، غالبًا بعد سن 50.' },
      { id: 'glut', name: 'Gluteal tendinopathy (outer hip pain)', nameAr: 'التهاب أوتار الورك الخارجية', cues: { outer: 4 }, text: re('outer|side|lying|الجنب|بره|نايم'), why: 'Outer hip pain that is worse lying on that side or climbing stairs.', whyAr: 'وجع في الجنب الخارجي للورك بيزيد لما تنام عليه أو تطلع سلم.' },
      { id: 'flexor', name: 'Hip flexor or groin muscle strain', nameAr: 'شد في عضلات الورك أو الفخد', cues: { sport: 4 }, text: re('sprint|kick|football|gym|stretch|جري|شوطة|جيم|شد'), why: 'Started with a sprint, kick or sudden stretch.', whyAr: 'بدأ بعد جري أو شوطة أو شد مفاجئ.' },
    ],
    tests: ['hip_abduction', 'hip_flexion_march'],
    program: [
      { exerciseId: 'hip_abduction', fromTest: 'hip_abduction' },
      { exerciseId: 'hip_flexion_march', fromTest: 'hip_flexion_march' },
      { exerciseId: 'sit_to_stand' },
    ],
  },
  back: {
    id: 'back', name: 'Back or neck', nameAr: 'الضهر أو الرقبة', limb: null, referral: true,
    match: re('\\b(back|spine|neck|lumbar|sciatica|disc)\\b|ضهر|ظهر|ضهري|رقبة|رقبتي|عمود\\s*فقري|عرق\\s*النسا|غضروف|dahri|da7ri|ra2aba'),
    questions: [],
    issues: [
      { id: 'nslbp', name: 'Non-specific back or neck pain (muscle and joint strain)', nameAr: 'وجع ضهر أو رقبة عام (شد عضلي ومفصلي)', cues: {}, text: re('.'), why: 'Most back and neck pain settles with staying active and a guided program. A PT assessment picks the right exercises.', whyAr: 'أغلب وجع الضهر والرقبة بيتحسن بالحركة وبرنامج مظبوط. كشف العلاج الطبيعي بيحدد التمارين الصح.' },
    ],
    tests: [],
    program: [],
  },
};

export const REGION_ORDER = ['shoulder', 'elbow', 'knee', 'hip', 'back'];

/** Camera range-of-motion tests. value = degrees of motion shown to the user (higher = more movement). */
export const ROM_TESTS = {
  shoulder_abduction: { label: 'Lift your arm out to the side', labelAr: 'ارفع دراعك من الجنب لفوق', measure: 'Shoulder abduction', normal: 180, limitedBelow: 150, convert: (a) => a, view: 'Face the camera with your arm and hip in view' },
  shoulder_flexion: { label: 'Lift your arm forward and up', labelAr: 'ارفع دراعك لقدام ولفوق', measure: 'Shoulder flexion', normal: 180, limitedBelow: 150, convert: (a) => a, view: 'Stand side-on to the camera' },
  elbow_flexion: { label: 'Bend your elbow as far as you can', labelAr: 'اثني كوعك على الآخر', measure: 'Elbow flexion', normal: 150, limitedBelow: 130, convert: (a) => 180 - a, view: 'Side-on, shoulder, elbow and wrist in view' },
  knee_extension: { label: 'Sit and straighten your knee fully', labelAr: 'اقعد وافرد ركبتك على الآخر', measure: 'Knee extension', normal: 180, limitedBelow: 170, convert: (a) => a, view: 'Sit side-on on a chair' },
  mini_squat: { label: 'Do a slow squat, as deep as is comfortable', labelAr: 'انزل قرفصة بالراحة لحد ما تقدر من غير وجع', measure: 'Knee flexion (squat)', normal: 100, limitedBelow: 70, convert: (a) => 180 - a, view: 'Whole body in view, at a 45° angle' },
  hip_abduction: { label: 'Lift your leg out to the side, knee straight', labelAr: 'افتح رجلك للجنب والركبة مفرودة', measure: 'Hip abduction', normal: 45, limitedBelow: 25, convert: (a) => a, view: 'Face the camera, hold a chair' },
  hip_flexion_march: { label: 'Bring your knee up toward your chest', labelAr: 'طلع ركبتك ناحية صدرك', measure: 'Hip flexion', normal: 120, limitedBelow: 90, convert: (a) => a, view: 'Side-on, hold a chair' },
};

export function detectRegion(text) {
  const t = String(text || '');
  return REGION_ORDER.find((id) => REGIONS[id].match.test(t)) || null;
}

export function detectSide(text) {
  const t = String(text || '');
  if (/\b(both|two)\b|الاتنين|الاثنين|الجهتين/i.test(t)) return 'both';
  if (/\bleft\b|شمال|الشمال|اليسار|يسار|shmal/i.test(t)) return 'left';
  if (/\bright\b|يمين|اليمين|yemin/i.test(t)) return 'right';
  return null;
}

/** Ranks POSSIBLE causes from the free text, yes/no answers and age. Returns [{ ...issue, score, reasons }] */
export function rankIssues(regionId, text, answers = {}, age = null) {
  const region = REGIONS[regionId];
  if (!region) return [];
  return region.issues.map((iss) => {
    let score = 1;
    const reasons = [];
    Object.entries(iss.cues || {}).forEach(([q, w]) => {
      if (answers[q] === true) {
        score += w;
        const qq = region.questions.find((x) => x.id === q);
        if (qq) reasons.push(qq.en.replace(/\?$/, ''));
      }
    });
    if (iss.text && text && iss.text.test(text) && regionId !== 'back') { score += 1.5; reasons.push('Matches how you described it'); }
    if (iss.age && age !== null) {
      if (age >= iss.age[0] && age <= iss.age[1]) score += 1;
      else score -= 0.5;
    }
    return { ...iss, score, reasons };
  }).sort((a, b) => b.score - a.score);
}

export function likelihoodWord(score, top) {
  if (score >= 5 && score === top) return { en: 'Likely', ar: 'محتمل جدًا' };
  if (score >= 3) return { en: 'Possible', ar: 'محتمل' };
  return { en: 'Less likely', ar: 'احتمال أقل' };
}

/** Classifies a measured value against the reference range. */
export function romStatus(testId, value) {
  const t = ROM_TESTS[testId];
  if (value === null || value === undefined) return 'untested';
  return value < t.limitedBelow ? 'limited' : 'normal';
}

/** Light, achievable starter dose: target set a little inside what the person reached on camera. */
export function starterPrescription(regionId, results, EXERCISES) {
  const region = REGIONS[regionId];
  if (!region) return [];
  return region.program.map(({ exerciseId, fromTest }) => {
    const ex = EXERCISES[exerciseId];
    const d = ex.defaults;
    let target = d.targetAngle;
    const r = fromTest ? results.find((x) => x.testId === fromTest) : null;
    if (r && r.rawAngle !== null && r.rawAngle !== undefined) {
      const [lo, hi] = ex.targetRange;
      // aim for ~90% of what they reached (direction depends on whether the target is a minimum or maximum angle)
      const reached = r.rawAngle;
      const t = ex.targetDir === 'min' ? Math.min(d.targetAngle, reached * 0.9) : Math.max(d.targetAngle, reached + (180 - reached) * 0.1);
      target = Math.round(Math.max(lo, Math.min(hi, t)));
    }
    return { exerciseId, sets: 2, reps: Math.min(8, d.reps), holdSec: d.holdSec, targetAngle: target, tolerance: d.tolerance };
  });
}

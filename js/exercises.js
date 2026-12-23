// Exercise library: clinical metadata, default dosage, thresholds, error taxonomy and cues (EN/AR)
export const EXERCISES = {
  shoulder_abduction: {
    id: 'shoulder_abduction',
    name: 'Shoulder Abduction',
    subtitle: 'Lateral Arm Raise',
    nameAr: 'رفع الذراع جانبياً',
    icon: 'move-up-right',
    region: 'Shoulder',
    sided: 'arm',
    targetDir: 'min',
    targetRange: [50, 160],
    framing: 'Face the camera with your arms and hips in view',
    angleLabel: 'Shoulder abduction (elbow-shoulder-hip)',
    gauge: { min: 0, max: 180 },
    defaults: { sets: 3, reps: 10, holdSec: 2, targetAngle: 85, tolerance: 12 },
    thresholdHelp: {
      targetAngle: 'Minimum abduction angle at peak (°). Clinical target 85°-100°.',
      tolerance: 'Max lateral trunk tilt allowed (°).',
    },
    targetBand: (p) => [p.targetAngle, Math.max(p.targetAngle + 15, 100)],
    instructions: [
      'Stand tall facing the camera, arms relaxed by your sides.',
      'Keep your elbow straight and thumb pointing up.',
      'Raise your arm out to the side until it reaches shoulder height.',
      'Hold at the top, then lower slowly with control.',
    ],
    errors: {
      abd_trunk_lean: {
        label: 'Trunk Lean / Spine Tilt',
        cue: 'Keep your torso upright',
        cueAr: 'خلي جسمك مفرود وما تميلش',
        fix: 'Brace your core and keep both shoulders level. Lower the weight or range if you need to lean.',
      },
      abd_bent_elbow: {
        label: 'Bent Elbow',
        cue: 'Straighten your elbow',
        cueAr: 'افرد كوعك',
        fix: 'Lock the elbow softly straight (above 145°) through the whole lift.',
      },
      abd_incomplete_rom: {
        label: 'Incomplete Range of Motion',
        cue: 'Lift a little higher, up to shoulder level',
        cueAr: 'ارفع دراعك لحد مستوى الكتف',
        fix: 'Reach shoulder height (about 90°) before lowering. Slow down near the top.',
      },
    },
  },
  mini_squat: {
    id: 'mini_squat',
    name: 'Mini-Squat',
    subtitle: 'Knee Rehab',
    nameAr: 'سكوات خفيف للركبة',
    icon: 'arrow-down-to-line',
    region: 'Knee',
    sided: null,
    targetDir: 'max',
    targetRange: [90, 150],
    framing: 'Stand facing the camera or at 45° with your whole body in view',
    angleLabel: 'Knee angle (hip-knee-ankle)',
    gauge: { min: 60, max: 180 },
    defaults: { sets: 3, reps: 12, holdSec: 2, targetAngle: 135, tolerance: 40 },
    thresholdHelp: {
      targetAngle: 'Knee angle to reach at the bottom (°). Clinical target 110°-135°.',
      tolerance: 'Max forward trunk lean allowed (°).',
    },
    targetBand: (p) => [Math.min(110, p.targetAngle - 20), p.targetAngle],
    instructions: [
      'Stand with feet hip-width apart, toes slightly out.',
      'Push your hips back as if sitting into a chair.',
      'Bend your knees to about 110°-135°, keeping knees over toes.',
      'Hold briefly, then push through your heels to stand.',
    ],
    errors: {
      squat_forward_lean: {
        label: 'Excessive Forward Trunk Lean',
        cue: 'Lift your chest, keep your back tall',
        cueAr: 'ارفع صدرك وخلي ضهرك مفرود',
        fix: 'Keep the chest up and weight in the heels. Sit back rather than folding forward.',
      },
      squat_shallow: {
        label: 'Shallow Depth / Incomplete ROM',
        cue: 'Bend your knees a little deeper',
        cueAr: 'انزل شوية كمان',
        fix: 'Lower until your knee reaches the prescribed angle before standing back up.',
      },
      squat_valgus: {
        label: 'Asymmetric / Knee Valgus Collapse',
        cue: 'Push your knees out, over your toes',
        cueAr: 'خلي ركبك على نفس خط صوابعك',
        fix: 'Keep knees tracking over the 2nd toe and share weight equally on both legs.',
      },
    },
  },
  elbow_flexion: {
    id: 'elbow_flexion',
    name: 'Elbow Flexion',
    subtitle: 'Bicep Curl Rehab',
    nameAr: 'ثني الكوع',
    icon: 'biceps-flexed',
    region: 'Elbow',
    sided: 'arm',
    targetDir: 'max',
    targetRange: [25, 130],
    framing: 'Sit or stand side-on or facing the camera with your shoulder, elbow and wrist in view',
    angleLabel: 'Elbow angle (shoulder-elbow-wrist)',
    gauge: { min: 20, max: 180 },
    defaults: { sets: 3, reps: 10, holdSec: 1, targetAngle: 55, tolerance: 25 },
    thresholdHelp: {
      targetAngle: 'Elbow angle to reach at full flexion (°). Clinical target below 55°.',
      tolerance: 'Max upper-arm drift away from the torso (°).',
    },
    targetBand: (p) => [Math.max(25, p.targetAngle - 25), p.targetAngle],
    instructions: [
      'Sit or stand tall with your arm straight by your side (above 150°).',
      'Keep your upper arm glued to your torso.',
      'Bend the elbow and bring your hand up toward your shoulder.',
      'Squeeze at the top, then lower slowly over 2 seconds.',
    ],
    errors: {
      curl_shoulder_drift: {
        label: 'Upper-Arm Swinging / Shoulder Drift',
        cue: 'Keep your elbow by your side',
        cueAr: 'ثبت كوعك جنب جسمك',
        fix: 'Pin the elbow to your ribs. Only the forearm should move.',
      },
      curl_incomplete: {
        label: 'Incomplete Flexion',
        cue: 'Bring your hand all the way up',
        cueAr: 'اطلع بإيدك لفوق خالص',
        fix: 'Curl until the elbow bends past the prescribed angle, then lower.',
      },
      curl_too_fast: {
        label: 'Moving Too Fast (Jerky Tempo)',
        cue: 'Slow down, control the movement',
        cueAr: 'بالراحة، تحكم في الحركة',
        fix: 'Use a 2-second lift and 2-second lower. Smooth reps protect healing tissue.',
      },
    },
  },
  shoulder_flexion: {
    id: 'shoulder_flexion',
    name: 'Shoulder Flexion',
    subtitle: 'Forward Arm Raise',
    nameAr: 'رفع الذراع للأمام',
    icon: 'arrow-up-from-line',
    region: 'Shoulder',
    sided: 'arm',
    targetDir: 'min',
    targetRange: [50, 160],
    framing: 'Stand side-on or facing the camera with your arm and hips in view',
    angleLabel: 'Shoulder flexion (elbow-shoulder-hip)',
    gauge: { min: 0, max: 180 },
    defaults: { sets: 3, reps: 10, holdSec: 2, targetAngle: 90, tolerance: 12 },
    thresholdHelp: {
      targetAngle: 'Minimum forward elevation at peak (°). Starter target 90°, full ROM 180°.',
      tolerance: 'Max backward trunk lean allowed (°).',
    },
    targetBand: (p) => [p.targetAngle, Math.max(p.targetAngle + 20, 110)],
    instructions: [
      'Stand tall, arm by your side, thumb pointing forward.',
      'Keep your elbow straight and raise the arm forward.',
      'Lift to shoulder height or as far as it is comfortable.',
      'Hold, then lower slowly. Do not arch your back.',
    ],
    errors: {
      sflex_lean_back: { label: 'Arching Back / Trunk Extension', cue: 'Do not lean back, keep your ribs down', cueAr: 'ما ترجعش بضهرك لورا', fix: 'Tighten your core and keep your trunk vertical. Only the arm should move.' },
      sflex_bent_elbow: { label: 'Bent Elbow', cue: 'Keep your elbow straight', cueAr: 'خلي كوعك مفرود', fix: 'Keep the elbow straight (above 145°) through the whole lift.' },
      sflex_incomplete: { label: 'Incomplete Range of Motion', cue: 'Raise your arm a bit higher', cueAr: 'ارفع دراعك أعلى شوية', fix: 'Reach the target height before lowering, moving slowly near the top.' },
    },
  },
  hip_abduction: {
    id: 'hip_abduction',
    name: 'Standing Hip Abduction',
    subtitle: 'Side Leg Raise',
    nameAr: 'رفع الرجل للجنب',
    icon: 'move-diagonal',
    region: 'Hip',
    sided: 'leg',
    targetDir: 'min',
    targetRange: [18, 45],
    framing: 'Face the camera with your whole body in view, hold a chair for balance',
    angleLabel: 'Hip abduction (thigh vs trunk)',
    gauge: { min: 0, max: 60 },
    defaults: { sets: 3, reps: 10, holdSec: 2, targetAngle: 25, tolerance: 12 },
    thresholdHelp: {
      targetAngle: 'Minimum sideways leg lift at peak (°). Starter target 20°-30°, full ROM about 45°.',
      tolerance: 'Max sideways trunk lean allowed (°).',
    },
    targetBand: (p) => [p.targetAngle, Math.max(p.targetAngle + 12, 35)],
    instructions: [
      'Stand tall facing the camera, holding a chair with one hand.',
      'Keep your toes pointing forward and your knee straight.',
      'Lift the leg out to the side without leaning your body.',
      'Hold, then lower slowly with control.',
    ],
    errors: {
      habd_trunk_lean: { label: 'Trunk Lean / Hip Hiking', cue: 'Keep your body upright, do not lean', cueAr: 'خلي جسمك مفرود وما تميلش', fix: 'Keep shoulders level. A smaller lift with an upright trunk works the hip muscles better.' },
      habd_knee_bent: { label: 'Bent Knee', cue: 'Keep your knee straight', cueAr: 'خلي ركبتك مفرودة', fix: 'Lock the knee softly straight so the lift comes from the hip.' },
      habd_incomplete: { label: 'Incomplete Range of Motion', cue: 'Lift the leg a little higher', cueAr: 'ارفع رجلك شوية كمان', fix: 'Reach the target angle before lowering. Slow down near the top.' },
    },
  },
  knee_extension: {
    id: 'knee_extension',
    name: 'Seated Knee Extension',
    subtitle: 'Long Arc Quad',
    nameAr: 'فرد الركبة وانت قاعد',
    icon: 'armchair',
    region: 'Knee',
    sided: 'leg',
    targetDir: 'min',
    targetRange: [130, 170],
    framing: 'Sit on a chair side-on to the camera so your hip, knee and ankle are visible',
    angleLabel: 'Knee angle (hip-knee-ankle)',
    gauge: { min: 80, max: 180 },
    defaults: { sets: 3, reps: 12, holdSec: 3, targetAngle: 160, tolerance: 20 },
    thresholdHelp: {
      targetAngle: 'Knee angle to reach at full extension (°). Target 155°-170°.',
      tolerance: 'Max backward trunk lean allowed (°).',
    },
    targetBand: (p) => [p.targetAngle, 180],
    instructions: [
      'Sit tall at the front of a chair, feet flat on the floor.',
      'Straighten one knee, lifting the foot until the leg is straight.',
      'Squeeze your thigh muscle and hold.',
      'Lower slowly over 2 seconds. Do not lean back.',
    ],
    errors: {
      kext_lean_back: { label: 'Leaning Back', cue: 'Sit up tall, do not lean back', cueAr: 'اقعد مفرود وما ترجعش لورا', fix: 'Keep your back off the chair and sit upright so the thigh does the work.' },
      kext_incomplete: { label: 'Incomplete Knee Extension', cue: 'Straighten your knee fully', cueAr: 'افرد ركبتك للآخر', fix: 'Straighten until the knee reaches the target angle and squeeze the thigh.' },
      kext_too_fast: { label: 'Kicking / Too Fast', cue: 'Slow down, no kicking', cueAr: 'بالراحة، ما تشوطش', fix: 'Lift over 2 seconds and lower over 2 seconds. Avoid swinging the leg.' },
    },
  },
  sit_to_stand: {
    id: 'sit_to_stand',
    name: 'Sit-to-Stand',
    subtitle: 'Chair Stands',
    nameAr: 'القيام من الكرسي',
    icon: 'person-standing',
    region: 'Knee',
    sided: null,
    targetDir: 'min',
    targetRange: [140, 170],
    framing: 'Place a chair side-on or at 45° to the camera with your whole body in view',
    angleLabel: 'Knee angle (hip-knee-ankle)',
    gauge: { min: 80, max: 180 },
    defaults: { sets: 2, reps: 8, holdSec: 1, targetAngle: 165, tolerance: 55 },
    thresholdHelp: {
      targetAngle: 'Knee angle that counts as fully standing (°). Target 155°-170°.',
      tolerance: 'Max forward trunk lean during the stand (°).',
    },
    targetBand: (p) => [p.targetAngle, 180],
    instructions: [
      'Sit at the front of a sturdy chair, feet hip-width apart.',
      'Cross your arms or reach forward, lean slightly forward.',
      'Stand up fully, pushing through both heels.',
      'Sit back down slowly with control.',
    ],
    errors: {
      sts_trunk_flexion: { label: 'Excessive Forward Lean / Momentum', cue: 'Keep your chest up as you stand', cueAr: 'ارفع صدرك وانت بتقوم', fix: 'Lean forward only enough to get your weight over your feet, then drive up through the legs.' },
      sts_valgus: { label: 'Knee Valgus / Uneven Weight', cue: 'Keep your knees apart, over your toes', cueAr: 'خلي ركبك بعيد عن بعض فوق صوابعك', fix: 'Push your knees out slightly and share weight on both legs.' },
      sts_incomplete: { label: 'Incomplete Stand', cue: 'Stand all the way up', cueAr: 'اقف للآخر', fix: 'Finish tall with hips and knees straight before sitting back down.' },
    },
  },
  hip_flexion_march: {
    id: 'hip_flexion_march',
    name: 'Standing March',
    subtitle: 'Hip Flexion',
    nameAr: 'رفع الركبة لقدام',
    icon: 'footprints',
    region: 'Hip',
    sided: 'leg',
    targetDir: 'min',
    targetRange: [35, 100],
    framing: 'Stand at 45° to the camera with your whole body in view, hold a chair for balance',
    angleLabel: 'Hip flexion (trunk vs thigh)',
    gauge: { min: 0, max: 120 },
    defaults: { sets: 3, reps: 10, holdSec: 1, targetAngle: 60, tolerance: 15 },
    thresholdHelp: {
      targetAngle: 'Minimum hip flexion at peak (°). Starter target 60°, knee to hip height is about 90°.',
      tolerance: 'Max backward trunk lean allowed (°).',
    },
    targetBand: (p) => [p.targetAngle, Math.max(p.targetAngle + 25, 90)],
    instructions: [
      'Stand tall holding a chair for balance.',
      'Lift one knee up in front of you.',
      'Keep your trunk upright, do not lean back.',
      'Lower slowly and alternate legs if you like.',
    ],
    errors: {
      march_lean_back: { label: 'Leaning Back', cue: 'Stand tall, do not lean back', cueAr: 'اقف مفرود وما ترجعش لورا', fix: 'Keep your trunk vertical. Lift only as high as you can without leaning.' },
      march_incomplete: { label: 'Incomplete Hip Flexion', cue: 'Bring your knee a bit higher', cueAr: 'طلع ركبتك أعلى شوية', fix: 'Lift the knee to the target height before lowering.' },
      march_too_fast: { label: 'Swinging / Too Fast', cue: 'Slow and controlled', cueAr: 'بالراحة وبتحكم', fix: 'Lift and lower over about 2 seconds each. No swinging.' },
    },
  },
};

export const EXERCISE_IDS = Object.keys(EXERCISES);

export const ERROR_LABELS = Object.values(EXERCISES).reduce((acc, ex) => {
  Object.entries(ex.errors).forEach(([k, v]) => { acc[k] = v.label; });
  return acc;
}, {});

export function errorLabel(key) {
  return ERROR_LABELS[key] || key;
}

export function errorInfo(key) {
  for (const ex of Object.values(EXERCISES)) {
    if (ex.errors[key]) return { ...ex.errors[key], exerciseId: ex.id };
  }
  return null;
}

export function targetText(exerciseId, angle) {
  return `${EXERCISES[exerciseId].targetDir === 'max' ? '≤' : '≥'} ${angle}°`;
}

export function exerciseParams(exerciseId, rx) {
  const ex = EXERCISES[exerciseId];
  const p = { ...ex.defaults };
  if (rx) {
    ['sets', 'reps', 'holdSec', 'targetAngle', 'tolerance'].forEach((k) => {
      if (rx[k] !== undefined && rx[k] !== null && rx[k] !== '' && !Number.isNaN(Number(rx[k]))) p[k] = Number(rx[k]);
    });
  }
  return p;
}

export const GENERAL_CUES = {
  en: {
    ready: 'Get into position. Start when you are ready.',
    notVisible: 'Step back so your whole body is visible',
    hold: 'Hold it there',
    lower: 'Now lower slowly',
    holdLonger: 'Try to hold a little longer at the top',
    great: (left) => (left > 0 ? `Great rep, ${left} left` : 'Great rep'),
    setDone: (s, total) => `Set ${s} of ${total} complete. Take a short rest.`,
    allDone: 'Workout complete. Amazing job!',
    failed: 'That one did not count. Reset and try again.',
    tooDeep: 'Not too deep, stay in the safe range',
    tooHigh: 'Stop at shoulder height',
  },
  ar: {
    ready: 'خد وضعك وابدأ لما تكون جاهز',
    notVisible: 'ارجع لورا شوية عشان جسمك كله يبان',
    hold: 'اثبت كده',
    lower: 'نزل بالراحة',
    holdLonger: 'حاول تثبت فوق شوية كمان',
    great: (left) => (left > 0 ? `عدة ممتازة، فاضل ${left}` : 'عدة ممتازة'),
    setDone: (s, total) => `خلصت المجموعة ${s} من ${total}. خد راحة قصيرة`,
    allDone: 'خلصت التمرين. برافو عليك',
    failed: 'العدة دي ما اتحسبتش. ارجع وحاول تاني',
    tooDeep: 'ما تنزلش أوي، خليك في المدى الآمن',
    tooHigh: 'وقف عند مستوى الكتف',
  },
};

/** Converts the engine's "f" (rises toward the peak) back to the displayed joint angle. */
export function fToAngle(exerciseId, f) {
  if (f === null || f === undefined || Number.isNaN(f)) return null;
  if (exerciseId === 'mini_squat' || exerciseId === 'elbow_flexion') return Math.round(180 - f);
  if (exerciseId === 'knee_extension' || exerciseId === 'sit_to_stand') return Math.round(f + 90);
  return Math.round(f);
}

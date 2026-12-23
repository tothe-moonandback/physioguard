// Learn: bite-size lessons (about 2 minutes each) with a one-question quiz. Plain language, English + Egyptian Arabic.
import { store } from './store.js';
import { escapeHtml, icon, refreshIcons, toast } from './utils.js';

export const LESSONS = [
  {
    id: 'hurt-harm', icon: 'traffic-cone', mins: 2,
    title: 'Hurt is not always harm', titleAr: 'الوجع مش دايمًا ضرر',
    cards: [
      { h: 'Pain is an alarm, not a damage meter', p: 'Pain is your nervous system being protective. After an injury the alarm often gets more sensitive, so it can ring even when the tissue is healing well.', ar: 'الوجع ده جهاز إنذار في جسمك، مش مقياس للضرر. بعد الإصابة الإنذار بيبقى حساس زيادة، فممكن يرن حتى والمكان بيخف.' },
      { h: 'Use the traffic light', p: '0 to 3 out of 10 during exercise: green, carry on. 4 to 5: amber, slow down or do a smaller range. 6 or more, or pain that is still worse the next morning: red, stop and tell your PT.', ar: 'من 0 لـ 3: أخضر كمّل. من 4 لـ 5: أصفر هدّي أو قلل المدى. 6 أو أكتر، أو الوجع لسه زايد تاني يوم الصبح: أحمر، وقف وكلم الأخصائي.' },
      { h: 'Soreness that settles is normal', p: 'Mild soreness that eases within 24 hours means the muscles are adapting. It is not a reason to stop the program.', ar: 'الشد البسيط اللي بيروح خلال 24 ساعة معناه إن العضلات بتتعود. مش سبب إنك توقف البرنامج.' },
    ],
    quiz: { q: 'Your knee is 2/10 during squats and fine the next day. What should you do?', options: ['Stop the program', 'Carry on, that is in the green zone', 'Double the reps right away'], correct: 1, explain: '2/10 that settles is green. Keep going and progress slowly.' },
  },
  {
    id: 'motion-lotion', icon: 'activity', mins: 2,
    title: 'Movement is medicine', titleAr: 'الحركة علاج',
    cards: [
      { h: 'Joints love movement', p: 'Cartilage has no blood supply. It gets its nutrition from joint fluid that moves when you move. Gentle, regular movement keeps joints healthy.', ar: 'الغضروف ما فيهوش دم، وبيتغذى من السائل اللي بيتحرك لما انت بتتحرك. الحركة الخفيفة المنتظمة بتحافظ على المفصل.' },
      { h: 'Rest too long and it gets stiffer', p: 'A few days of relative rest after an injury is fine. Weeks of rest weaken muscles and make stiffness and pain worse.', ar: 'كام يوم راحة بعد الإصابة ماشي. لكن أسابيع راحة بتضعف العضلات وبتزود التيبس والوجع.' },
      { h: 'Little and often wins', p: 'Ten minutes every day beats one hour once a week. That is why your program is short and daily.', ar: '10 دقايق كل يوم أحسن من ساعة مرة في الأسبوع. عشان كده برنامجك قصير ويومي.' },
    ],
    quiz: { q: 'Which is better for a stiff shoulder?', options: ['Keep it still in a sling for weeks', 'Short gentle exercise every day', 'One long hard session per week'], correct: 1, explain: 'Short daily sessions keep the joint moving without overloading it.' },
  },
  {
    id: 'desk-setup', icon: 'monitor', mins: 3,
    title: 'Desk and gaming setup', titleAr: 'ظبط قعدة المكتب والجيمنج',
    cards: [
      { h: 'Screen at eye level', p: 'The top of the screen should be at or slightly below eye level, about an arm\'s length away. A laptop on a desk makes your head drop forward, so raise it on books and use a separate keyboard.', ar: 'أعلى الشاشة في مستوى عينك أو أقل شوية، وبعيدة قد طول دراعك. اللابتوب على المكتب بيوطي راسك، فارفعه على كتب واستعمل كيبورد منفصل.' },
      { h: 'Elbows at 90, wrists straight', p: 'Keep elbows close to your sides at about 90 degrees and wrists in line with the forearm. Move the mouse from the shoulder, not by bending the wrist all day.', ar: 'الكوع جنبك وزاوية حوالي 90، والرسغ على استقامة الدراع. حرك الماوس من الكتف، مش من الرسغ طول اليوم.' },
      { h: 'The best posture is the next one', p: 'No single posture is perfect. Change position every 30 to 45 minutes: stand, roll your shoulders, look far away for 20 seconds.', ar: 'مفيش قعدة مثالية. غيّر وضعك كل 30 لـ 45 دقيقة: اقف، لف كتافك، وبص لحاجة بعيدة 20 ثانية.' },
    ],
    quiz: { q: 'You game for 3 hours. What helps your neck most?', options: ['A perfect straight posture the whole time', 'Short breaks to move every 30 to 45 minutes', 'A softer chair'], correct: 1, explain: 'Regular position changes matter more than any single "perfect" posture.' },
  },
  {
    id: 'ice-heat', icon: 'thermometer', mins: 2,
    title: 'Ice or heat?', titleAr: 'تلج ولا سخن؟',
    cards: [
      { h: 'Fresh injury: cool and calm', p: 'In the first 48 hours after a sprain or knock, a cold pack wrapped in a towel for 10 to 15 minutes can ease pain and swelling. Never put ice straight on skin.', ar: 'أول 48 ساعة بعد الالتواء أو الخبطة، كمادة تلج ملفوفة في فوطة 10 لـ 15 دقيقة بتقلل الوجع والورم. ما تحطش التلج على الجلد على طول.' },
      { h: 'Stiff, long-lasting pain: heat', p: 'For stiffness and muscle tension that has lasted weeks, warmth for 15 to 20 minutes before exercise helps you move more easily.', ar: 'للتيبس والشد اللي بقاله أسابيع، السخونية 15 لـ 20 دقيقة قبل التمرين بتسهل الحركة.' },
      { h: 'Both are helpers, not the cure', p: 'Ice and heat change how pain feels for a while. The exercises are what make the tissue stronger.', ar: 'التلج والسخن بيريحوا الوجع شوية، لكن التمارين هي اللي بتقوي المكان فعلًا.' },
    ],
    quiz: { q: 'Your lower back has been stiff for 6 weeks. Before exercise you could use:', options: ['Ice straight on the skin', 'Heat for 15 to 20 minutes', 'Nothing ever helps'], correct: 1, explain: 'Heat suits long-lasting stiffness. Ice suits a fresh injury, always wrapped.' },
  },
  {
    id: 'pacing', icon: 'gauge', mins: 2,
    title: 'Pacing: avoid boom and bust', titleAr: 'التوازن: ما تعملش كتير مرة وتقع',
    cards: [
      { h: 'The boom and bust cycle', p: 'On a good day you do everything, then pain flares and you rest for days. Your activity swings up and down and your tolerance never grows.', ar: 'في اليوم الحلو بتعمل كل حاجة، وبعدين الوجع يزيد فتريح أيام. نشاطك يطلع وينزل وقدرتك ما بتزيدش.' },
      { h: 'Find your baseline', p: 'Work out how much you can do on a bad day without a flare. Start there every day, good day or bad.', ar: 'اعرف تقدر تعمل قد إيه في اليوم الوحش من غير ما الوجع يزيد، وابدأ من هنا كل يوم.' },
      { h: 'Grow by about 10 percent', p: 'Every week add about 10 percent: one more rep, a few more degrees, two more minutes. Slow and steady wins.', ar: 'كل أسبوع زوّد حوالي 10%: عدة زيادة، كام درجة، أو دقيقتين. بالراحة وبثبات.' },
    ],
    quiz: { q: 'You feel great today. The smart move is to:', options: ['Do triple the program', 'Do your normal program, maybe a little more', 'Skip it because you feel fine'], correct: 1, explain: 'Stick close to your baseline and grow gradually, even on good days.' },
  },
  {
    id: 'sleep', icon: 'moon', mins: 2,
    title: 'Sleep and recovery', titleAr: 'النوم والتعافي',
    cards: [
      { h: 'Sleep turns up healing', p: 'Tissue repair and pain control both work better with 7 to 9 hours of sleep. Poor sleep makes pain feel worse the next day.', ar: 'التعافي والتحكم في الوجع بيشتغلوا أحسن مع 7 لـ 9 ساعات نوم. قلة النوم بتخلي الوجع أصعب تاني يوم.' },
      { h: 'Positions that help', p: 'Shoulder pain: lie on the other side and hug a pillow so the arm rests. Hip pain: a pillow between the knees. Back pain: a pillow under the knees when on your back.', ar: 'وجع الكتف: نام على الجنب التاني وحضن مخدة. وجع الورك: مخدة بين الركبتين. وجع الضهر: مخدة تحت الركبة وانت نايم على ضهرك.' },
      { h: 'Screens off earlier', p: 'Stop phones and games 30 to 60 minutes before bed. Caffeine after 4 pm also cuts deep sleep, including iced coffee.', ar: 'اقفل الموبايل والجيمز قبل النوم بنص ساعة لساعة. والكافيين بعد 4 العصر بيقلل النوم العميق، حتى الآيس كوفي.' },
    ],
    quiz: { q: 'Your shoulder hurts at night. Which helps most?', options: ['Sleep on the painful side', 'Lie on the other side hugging a pillow', 'Stay up later'], correct: 1, explain: 'Supporting the arm on a pillow takes load off the painful shoulder.' },
  },
  {
    id: 'strength', icon: 'dumbbell', mins: 2,
    title: 'How strength gets built', titleAr: 'القوة بتتبني إزاي',
    cards: [
      { h: 'Tendons and muscles adapt to load', p: 'They get stronger when they are loaded a bit more than they are used to, then given time to recover. This is called progressive loading.', ar: 'العضلات والأوتار بتقوى لما تشيل حمل أكتر شوية من المعتاد، وبعدين تاخد وقت ترتاح. ده اسمه التحميل التدريجي.' },
      { h: 'Slow beats fast', p: 'Moving slowly, about 2 seconds up and 2 seconds down, works the muscle through the whole range and protects the joint. That is why the coach flags reps that are too fast.', ar: 'الحركة البطيئة، ثانيتين طالع وثانيتين نازل، بتشغل العضلة في المدى كله وبتحمي المفصل. عشان كده الكوتش بينبهك لو العدة سريعة.' },
      { h: 'Expect 6 to 12 weeks', p: 'Real strength changes take weeks. Early improvements in pain often come from your nervous system calming down.', ar: 'التغيير الحقيقي في القوة بياخد من 6 لـ 12 أسبوع. التحسن الأول في الوجع غالبًا بيكون من هدوء الأعصاب.' },
    ],
    quiz: { q: 'Why does the coach ask you to slow down?', options: ['To make the session longer', 'Slow reps load the muscle through the full range more safely', 'There is no reason'], correct: 1, explain: 'Controlled tempo works the muscle better and protects the joint.' },
  },
  {
    id: 'red-flags', icon: 'siren', mins: 2,
    title: 'When to see a doctor fast', titleAr: 'إمتى تروح للدكتور بسرعة',
    cards: [
      { h: 'Go to emergency (123) for', p: 'Chest pain or trouble breathing. Sudden weakness of an arm, leg or face. Numbness around the groin or new loss of bladder or bowel control.', ar: 'روح الطوارئ (123) لو: وجع في الصدر أو صعوبة في النفس، ضعف مفاجئ في دراع أو رجل أو الوش، تنميل حوالين منطقة الحوض أو مشكلة جديدة في التحكم في البول أو البراز.' },
      { h: 'See a doctor within a day or two for', p: 'Fever with joint pain, a hot red swollen joint, pain after a bad fall, unexplained weight loss, or pain that is constant even at night.', ar: 'روح لدكتور خلال يوم أو اتنين لو: سخونية مع وجع مفاصل، مفصل سخن ومحمر ووارم، وجع بعد وقعة جامدة، خسارة وزن من غير سبب، أو وجع مستمر حتى بالليل.' },
      { h: 'PhysioGuard watches for these', p: 'If you mention any of these in the chat or check-up, the app stops your exercises and puts an alert on the clinic page. You never get exercises for a red flag.', ar: 'لو قلت أي حاجة من دول في الشات أو الفحص، الأبلكيشن بيوقف التمارين ويسجل تنبيه في صفحة العيادة. عمرك ما هتاخد تمارين مع علامة خطر.' },
    ],
    quiz: { q: 'Back pain plus new numbness around the groin means:', options: ['Do the exercises gently', 'Emergency, call 123 or go now', 'Wait a week'], correct: 1, explain: 'This can be cauda equina syndrome. It is an emergency.' },
  },
];

let open = null;
let card = 0;
let lang = 'en';

export function lessonsDone(patientId) {
  const prog = store.getLessons(patientId);
  return LESSONS.filter((l) => prog[l.id]?.done).length;
}

export function renderLearn(host, patient) {
  const prog = store.getLessons(patient.id);
  if (open) { renderLesson(host, patient, LESSONS.find((l) => l.id === open)); return; }
  const done = lessonsDone(patient.id);
  host.innerHTML = `
    <div class="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div class="text-lg">${done} of ${LESSONS.length} lessons done</div>
      <div class="progress" style="width:min(320px,100%)"><span style="width:${(done / LESSONS.length) * 100}%"></span></div>
    </div>
    <div class="lesson-grid">
      ${LESSONS.map((l, i) => {
        const p = prog[l.id];
        return `<button class="lesson-tile ${p?.done ? 'done' : ''}" data-open="${l.id}">
          <span class="lesson-ic">${icon(l.icon)}</span>
          <span class="lesson-t">${escapeHtml(l.title)}</span>
          <span class="lesson-ta" dir="rtl">${escapeHtml(l.titleAr)}</span>
          <span class="lesson-meta">${p?.done ? `${icon('check-circle-2')} Done${p.correct ? ', quiz right' : ''}` : `${l.mins} min`}</span>
        </button>`;
      }).join('')}
    </div>`;
  refreshIcons(host);
  host.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { open = b.dataset.open; card = 0; renderLearn(host, patient); }));
}

function renderLesson(host, patient, l) {
  const total = l.cards.length + 1;
  const isQuiz = card >= l.cards.length;
  const c = l.cards[card];
  const ar = lang === 'ar';
  host.innerHTML = `
    <div class="lesson">
      <div class="flex items-center justify-between gap-3 mb-4">
        <button class="btn btn-ghost btn-sm" data-back>${icon('arrow-left')} All lessons</button>
        <div class="tabs pills"><button class="tab ${!ar ? 'active' : ''}" data-lang="en">English</button><button class="tab ${ar ? 'active' : ''}" data-lang="ar">عربي</button></div>
      </div>
      <div class="lesson-dots">${Array.from({ length: total }, (_, i) => `<i class="${i === card ? 'on' : i < card ? 'past' : ''}"></i>`).join('')}</div>
      <h2 class="lesson-title" ${ar ? 'dir="rtl"' : ''}>${escapeHtml(ar ? l.titleAr : l.title)}</h2>
      ${isQuiz ? `
        <div class="lesson-card">
          <div class="label mb-2">Quick check</div>
          <div class="text-lg font-semibold mb-4">${escapeHtml(l.quiz.q)}</div>
          <div class="flex flex-col gap-2" data-opts>${l.quiz.options.map((o, i) => `<button class="quiz-opt" data-opt="${i}">${escapeHtml(o)}</button>`).join('')}</div>
          <div class="mt-4" data-explain></div>
        </div>` : `
        <div class="lesson-card" ${ar ? 'dir="rtl"' : ''}>
          <div class="lesson-step num">${card + 1}</div>
          <h3>${escapeHtml(c.h)}</h3>
          <p>${escapeHtml(ar ? c.ar : c.p)}</p>
        </div>`}
      <div class="flex justify-between mt-4">
        <button class="btn btn-ghost" data-prev ${card === 0 ? 'disabled' : ''}>${icon('chevron-left')} Back</button>
        ${isQuiz ? '' : `<button class="btn btn-primary" data-next>${card === l.cards.length - 1 ? 'Quiz' : 'Next'} ${icon('chevron-right')}</button>`}
      </div>
    </div>`;
  refreshIcons(host);
  host.querySelector('[data-back]').addEventListener('click', () => { open = null; renderLearn(host, patient); });
  host.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => { lang = b.dataset.lang; renderLesson(host, patient, l); }));
  host.querySelector('[data-prev]').addEventListener('click', () => { card = Math.max(0, card - 1); renderLesson(host, patient, l); });
  const nx = host.querySelector('[data-next]');
  if (nx) nx.addEventListener('click', () => { card += 1; renderLesson(host, patient, l); });
  host.querySelectorAll('[data-opt]').forEach((b) => b.addEventListener('click', () => {
    const i = Number(b.dataset.opt);
    const ok = i === l.quiz.correct;
    host.querySelectorAll('[data-opt]').forEach((x) => { x.disabled = true; if (Number(x.dataset.opt) === l.quiz.correct) x.classList.add('right'); });
    if (!ok) b.classList.add('wrong');
    host.querySelector('[data-explain]').innerHTML = `<div class="info-banner ${ok ? 'blue' : ''}">${icon(ok ? 'check-circle-2' : 'info', 'mt-0.5')}<div><b>${ok ? 'Correct.' : 'Not quite.'}</b> ${escapeHtml(l.quiz.explain)}</div></div><button class="btn btn-tape mt-3" data-finish>${icon('check')} Finish lesson</button>`;
    refreshIcons(host);
    host.querySelector('[data-finish]').addEventListener('click', () => {
      open = null;
      store.setLesson(patient.id, l.id, { done: true, correct: ok });
      toast(`Lesson done: ${l.title}`, 'success');
      if (host.isConnected) renderLearn(host, patient);
    });
  }));
}

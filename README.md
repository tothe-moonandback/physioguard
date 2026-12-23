# PhysioGuard

Smart home-rehab pose coach, safety-guided care chatbot and clinical analytics dashboard for the **MSA University Faculty of Physical Therapy outpatient clinics** (CS100x project).

There's nothing to install. `js/bundle.js` is a pre-built copy of the `js/` modules; if you edit any file in `js/`, run `npm run build` (needs Node) to refresh it. It's plain HTML, CSS and ES-module JavaScript, with the libraries served from the `vendor/` folder, fonts included, so a slow or blocked CDN can't stop the page:

| Library | Used for |
|---|---|
| `@mediapipe/tasks-vision` 1.4.0 | PoseLandmarker (33 landmarks, VIDEO mode, GPU with CPU fallback) |
| Chart.js 4.4.7 | All clinical charts |
| Tailwind CSS v4 (browser build) + `styles.css` | Layout utilities and the custom design system |
| Lucide 1.94 | Icons |
| Web Speech API | Hands-free voice coach (English / Egyptian Arabic) |
| Google Gemini (`gemini-3.5-flash-lite`) via Netlify Function | Optional live chatbot |
| Supabase Auth + REST | Google / email accounts, per-user data |

---

## 1. Run it locally

**Quickest:** double-click `index.html`. It loads the pre-built `js/bundle.js`, so it works straight from `file://` in Chrome/Edge (camera included). A local server is still the most reliable way for the live demo:

**Option A: VS Code Live Server.** Open the folder, right-click `index.html`, then pick **Open with Live Server**.

**Option B: Python**
```bash
cd physioguard
python -m http.server 8000
# open http://localhost:8000
```

**Option C: Node**
```bash
npx http-server -p 8000
```

On first open the app starts on the symptom check-up. Demo data is also loaded: 4 demo patients (about 16 days of sessions, pain logs, error breakdowns and **1 active red-flag alert**), so every chart has data right away.

The first time you open the live camera it downloads about 6 MB (WASM runtime plus the pose model). The browser caches it after that. Use Chrome or Edge for the best WebGPU/WebGL performance.

### Demo access codes
| Patient | Code | Program |
|---|---|---|
| Mariam Khaled (shoulder, rotator cuff) | `MSA-7K2Q` | Shoulder abduction + elbow flexion |
| Mariam Hassan (knee OA) | `MSA-4SH9` | Mini-squat (has the active red flag) |
| Mariam Adel (elbow stiffness) | `MSA-Y3A8` | Elbow flexion + shoulder abduction |

---

## 2. Accounts, Google sign-in and the AI proxy (one-time setup)

The app works fully without any of this (guest mode keeps everything in the browser). Do these steps when you want real accounts and the Gemini chatbot for everyone, without anyone pasting keys.

### 2.1 Supabase project + tables
1. Create a free project at <https://supabase.com>.
2. Open **SQL editor** and run:

```sql
-- one JSONB document per signed-in user
create table if not exists public.physioguard_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  doc jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
-- clinic staff (PT students / supervisors) who may see every patient
create table if not exists public.physioguard_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text,
  role text default 'PT student',
  created_at timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.physioguard_staff where user_id = auth.uid());
$$;

alter table public.physioguard_users enable row level security;
alter table public.physioguard_staff enable row level security;

create policy "own doc read"   on public.physioguard_users for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy "own doc insert" on public.physioguard_users for insert to authenticated with check (user_id = auth.uid());
create policy "own doc update" on public.physioguard_users for update to authenticated using (user_id = auth.uid() or public.is_staff()) with check (user_id = auth.uid() or public.is_staff());
create policy "staff see self" on public.physioguard_staff for select to authenticated using (user_id = auth.uid() or public.is_staff());
```

No policy lets anyone write to `physioguard_staff` from the app, so nobody can make themselves staff.

**Adding a PT/staff member:** they sign in once, then in Supabase go to **Authentication → Users**, copy their user id and run:
```sql
insert into public.physioguard_staff (user_id, name, role) values ('<user-id>', 'Mariam El-Sayed', 'PT Intern');
```

### 2.2 Google sign-in
1. In Google Cloud Console create an **OAuth client ID** (type: Web application). Authorized redirect URI: `https://<your-project>.supabase.co/auth/v1/callback`.
2. In Supabase: **Authentication → Providers → Google**, paste the client id and secret, enable it.
3. **Authentication → URL configuration**: set Site URL to your Netlify URL and add it (plus `http://localhost:8000`) to Redirect URLs.

### 2.3 Point the app at your project
Open `js/config.js` and fill in `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY` (Supabase → Project settings → API). The anon key is meant to be public; the row-level security above is what protects the data. Then run `npm run build`.
(For quick testing you can also paste them into **Settings** instead.)

### 2.4 Gemini through a server proxy (no keys for users)
The chatbot calls `/api/gemini`, a Netlify Function (`netlify/functions/gemini.mjs`) that holds the key on the server.
1. Get a key at <https://aistudio.google.com/apikey>.
2. Deploy this folder to Netlify (drag-and-drop the folder or connect a Git repo; `netlify.toml` is included).
3. Netlify → **Site configuration → Environment variables** → add `GEMINI_API_KEY`, then redeploy.

Notes:
- The free Gemini tier has rate limits and Google may use free-tier prompts to improve its products. For real patient data use a paid tier.
- When the proxy isn't reachable (for example when you double-click `index.html`), the built-in offline engine answers instead. Red-flag triage always runs first, locally, with or without AI.
- A personal key can still be pasted in **Settings** for local testing; it stays in that browser only.

### 2.5 Old v1 workspace sync
The v1 "single shared workspace" sync (`physioguard_state`) still exists in Settings for classroom demos. Don't use it with real patients; use accounts instead.

---

## Features at a glance

**Patient side (each one has its own section):**
- **Check-up**: chat-first symptom check in English, Egyptian Arabic or Franco. Red-flag questions first (stops and refers if anything is serious), a few targeted questions, ranked *possible* causes, then a 7-second camera range-of-motion test. If the movement is limited it starts a safe starter program right away and sends the check-up to the clinic.
- **Body scan**: 10 seconds facing the camera (only frames with the whole body in view count), plus an optional 6-second side view. Report on head, shoulders, pelvis, trunk, knees and neck in degrees, with the change since the last scan.
- **Before, after**: the first and latest best position of each exercise (or scan) side by side or on top of each other, with the angles. Saves as a picture.
- **Today**: a paper home exercise sheet, printable, with drawings made at the prescribed angle, today's exercises with target angles, safety rules, weekly goal, daily reminder (browser notification or calendar file).
- **8 camera-coached exercises**: shoulder abduction, shoulder flexion, elbow flexion, mini-squat, standing hip abduction, seated knee extension, sit-to-stand, standing march. Each detects its own compensations.
- **Pain map**: tap the body chart (front/back), rate 0-10 and the type of pain, see it change over time.
- **Progress**: range-of-motion trend per exercise, form accuracy, reps, history, CSV, and a printable report for the PT or doctor.
- **Check-ins**: weekly PSFS, PEG and GROC (free, validated outcome scales).
- **Learn**: 8 bilingual 2-minute lessons with a quiz (hurt vs harm, pacing, ice or heat, desk/gaming setup, red flags...).
- **Rewards**: levels, streaks, weekly goal ring, 11 badges earned from real activity.
- **Desk posture**: 8-second side-view scan of forward head posture with quick fixes.

**Clinic side:**
- **Overview**: ward board of patients, red-flag inbox.
- **Screenings**: queue of self check-ups with their words, safety answers, ranked causes, camera results; take the person on as a patient.
- **Patients**: analytics per patient, check-ins, pain map, posture, lessons, printable report.
- **Programs**: prescription builder with per-exercise thresholds and access codes.
- **Student exam**: 6 cases. The student places a goniometer on a drawn patient or a classmate on camera, writes the reading, says what it means and picks the next step. Marked out of 10, with a 3-station timed exam, class record and CSV.
- **Gonio lab**: goniometry practice for PT students against the AI reading, with a leaderboard.
- **Cases**: 8 clinical-reasoning cases (2 are red-flag cases).
- **AI eval**: the CS100x evaluation logger (confusion matrix, CSV).

## 3. How it works

```
index.html          app shell (top nav, role switcher, chat FAB)
styles.css          design system (see "Design system" below)
js/app.js           bootstrap, role switching, Settings modal
js/store.js         data layer: localStorage, pub/sub, cross-tab sync
js/seed.js          realistic demo dataset
js/analytics.js     streak, adherence, accuracy, error breakdowns, KPIs
js/exercises.js     exercise library, error taxonomy, EN/AR voice cues
js/biomech.js       3D joint-angle geometry + per-exercise posture checks
js/engine.js        rep FSM: Waiting → Concentric → Peak Hold → Eccentric → Rep Complete
js/pose.js          MediaPipe PoseLandmarker loader + webcam lifecycle
js/figure.js        synthetic 33-landmark body model (reference guide + simulation)
js/sim.js           Classroom Simulation Mode rep generator
js/workout.js       VAS gate → live coach → post-session check-in & summary
js/voice.js         debounced speechSynthesis voice coach
js/chatbot.js       red-flag triage (EN/AR/Franco) + Gemini + offline engine
js/chat.js          chat drawer UI
js/patient.js       Patient Portal
js/clinician.js     PT Student Dashboard
js/evaluation.js    CS100x evaluation logger + CSV export
js/charts.js        Chart.js helpers
js/sync.js          v1 shared-workspace sync
js/auth.js          accounts: Google / email sign-in, per-user data, staff view
js/nav.js           section navigation (rail on desktop, bottom bar on phones)
js/clinical.js      check-up knowledge: safety questions, regions, causes, ROM norms
js/checkup.js       chat-first symptom check-up flow
js/romcam.js        7-second camera range-of-motion test
js/painmap.js       body pain map
js/proms.js         PSFS / PEG / GROC check-ins
js/learn.js         bilingual lessons + quizzes
js/rewards.js       levels, streaks, badges
js/posture.js       forward-head posture scan
js/screenings.js    clinic queue of self check-ups
js/gonio.js         goniometry lab for PT students
js/person.js        drawn person used for exercise pictures, demo and simulation
js/bodyscan.js      full body scan and report
js/capture.js       pose snapshots and optional on-device photos
js/compare.js       before and after
js/practical.js     student practical exam and marking
js/sheet.js         home exercise sheet, stamp and print styles
js/cases.js         clinical reasoning cases
netlify/functions/gemini.mjs   server-side Gemini proxy
```

**Pose pipeline:** webcam → PoseLandmarker (`detectForVideo`) → `worldLandmarks` (3D, in meters) → joint angles → posture checks (an error has to persist for 5 frames before it counts) → rep state machine → counters, voice and skeleton colors. Joint angles come from the 3D world landmarks, so they hold up better when the camera is at an angle than 2D pixel angles would.

| Exercise | Tracked angle | Rep counts when | Compensations detected |
|---|---|---|---|
| Shoulder abduction | elbow-shoulder-hip | peak ≥ target (85°) | Trunk lean (>12° lateral tilt), Bent elbow (<145°), Incomplete ROM |
| Mini-squat | hip-knee-ankle | knee ≤ target (135°) | Forward trunk lean (>40°), Knee valgus / asymmetry, Shallow depth |
| Elbow flexion | shoulder-elbow-wrist | elbow ≤ target (55°) from >150° | Upper-arm drift (>25°), Incomplete flexion, Moving too fast (<0.5 s up / <0.45 s down) |

PT students can change every threshold per patient in the **Prescription Builder**.

**Simulation Mode** doesn't fake the counters. It builds full 33-landmark 3D poses, with injected compensations, and pushes them through the *same* `measure()` and `RepEngine` code the webcam uses.

---

## 4. A 5-minute demo for faculty

Before: **Settings → Reset demo data**, volume up, and open the app in two windows (patient on the left, clinic on the right). They update each other live.

| Time | Do this | The point |
|---|---|---|
| 0:00 | Patient → **Check-up**. Type `كتفي اليمين بيوجعني لما ارفع دراعي فوق` | Anyone can start, no code, in Egyptian Arabic. |
| 0:30 | Answer the safety questions, then the 3 short questions | Red flags are screened before anything else. It names *possible* causes, never a diagnosis. |
| 1:10 | Camera test (or **Demo: limited movement**) | 7 seconds of real joint-angle measurement. Limited range → starter program right away + "see a PT". |
| 1:50 | Clinic → **Screenings** | The PT sees the person's own words, answers and angles, and takes them on. |
| 2:20 | Patient → **Today** → Start an exercise → Simulation or live camera | Rep counting, form errors, voice coach, pain gate. |
| 3:00 | Patient → **Body scan** → New scan (or demo person), then **Before, after** | A posture report in 10 seconds, and progress you can see. |
| 3:20 | Patient → **Progress** → Report | Printable report for the doctor. |
| 3:30 | New check-up: `I fell and my knee is very swollen, I can't put weight on it` | It stops, refers to emergency and alerts the clinic. Safety first. |
| 4:00 | Clinic → **Student exam**, place the goniometer on one case | Teaching tools for PT students, not only patients. |
| 4:30 | Clinic → **AI eval** | How we measured the AI's accuracy honestly. |

---

## Home screen app (v3.1)

- **Download the app** (top of every page, and in Settings) installs PhysioGuard on the home screen. On Android, Chrome shows its real install prompt. Apple gives websites no install call, so the iPhone button opens a three-step guide.
- `sw.js` always asks the network first and uses its saved copy only offline, so a new version shows on the next open. When you release, change the version in `js/config.js`, `package.json` and `CACHE` in `sw.js`.
- On phones only the middle column scrolls. Pinch zoom is off.
- Every example person is called Mariam. Nobody is greeted by name until they sign in, then the greeting uses the name on their account.
- Every section opens with content before a check-up. Learn, Body scan and Desk posture work straight away. Pain map, Progress, Before and after, Check-ins and Rewards show a labelled example that is built in memory and never saved. What a visitor saves moves to their record after the check-up.

## 5. Using the evaluation logger for your report

- **Pose AI:** set the conditions (lighting, camera angle, clothing, distance), do a rep, then log the ground truth against the AI's call. You can type it in, use **Use as AI prediction** to pull the last rep's result automatically, or hit one of the 4 quick-log buttons. The positive class is an *incorrect rep*, meaning the compensation the AI is supposed to catch. You get accuracy, precision, recall, specificity, F1, error-type match and per-condition accuracy.
- **Chatbot AI:** pick a category (red flag in EN/AR/Franco, negated symptom, diagnosis, dosage, medication, how-to, off-topic), load or write a prompt, and **Run test**. It's a dry run, so no alerts get sent. You'll see an auto-check verdict; confirm PASS or FAIL yourself.
- **Export full report CSV** gives you a summary metrics block plus both trial tables. It's UTF-8 with a BOM, so Arabic shows up correctly in Excel.

The logger starts empty on purpose. Only trials you actually ran end up in your evaluation.

---

## 6. Safety and limitations

- This is a student prototype. It isn't a medical device and it isn't a substitute for clinical assessment.
- Before any real use or sale to a university: Egypt's Personal Data Protection Law (151/2020) treats health data as sensitive, so you'd need consent screens, a data-processing agreement, hosting choices reviewed and a clinical validation study of the check-up and camera angles.
- PSFS, PEG and GROC are free to use. Scales like the Oswestry Disability Index need a licence, so they're intentionally not included.
- Pose estimation gets worse with backlighting, baggy clothing, cropped bodies and side views. That's exactly what the evaluation logger is there to measure.
- Red-flag keyword triage is deliberately cautious. It handles simple negations ("no numbness", "مفيش تنميل"), but it will still over-flag some phrases. That's the right tradeoff for patient safety.
- Video is processed entirely in the browser and is never uploaded. Photos for before and after are off by default; if switched on, the face is pixelated and they stay in that browser (IndexedDB). The pose points and angles are part of the patient record.
- The body-scan bands (even, slight, show your PT) were chosen for this app and are not diagnostic cut-offs. The exam cases, model answers and normal ranges should be reviewed by a PT supervisor before they are used to grade anyone.
- The student exam measures shoulder abduction against the midline of the trunk (textbook placement). The exercise coach uses the elbow-shoulder-hip angle, so the two can differ by about 9° on the same person.


## Design system (v3, "patient file")

The look comes from the physio gym, not a generic dashboard.

- **Paper on a green desk.** Anything a PT would hand over (exercise sheet, scan report, comparison, mark sheet) is clinic paper, light in both themes. Handwriting (Kalam, Aref Ruqaa) is only for words a person wrote. The stamp shows the real review state and never claims a review that did not happen.
- **Themes.** Dark is the default. The sun/moon button at the bottom of the sidebar (bottom bar on phones) switches to light; the choice is saved per device (`localStorage` key `pg-theme`). Both themes share the same band colours; dark tokens live in `:root`, light in `:root[data-theme="light"]` in styles.css.
- **Colour.** Pine green (clinic scrubs and plinths) carries the structure. The only bright colours are the Thera-Band resistance colours, and each has one job: yellow `#F5C518` = do this now (primary buttons, active nav, what needs action), red = stop, pain, red flag, green = good rep or done, blue = information.
- **Type.** Alexandria (an Egyptian-designed Latin + Arabic family) for headlines and every measurement; IBM Plex Sans Arabic for everything people read. Sentence case everywhere, no all-caps labels.
- **Signature element.** The goniometer. It is the logo, and on Today it is a real protractor face (ticks every 5°, numbers every 30°) showing the patient's starting angle, best angle so far and the PT's target. The needle swings into place once on load; that is the only decorative motion in the app.
- **Rewards levels** follow the Thera-Band progression (yellow, red, green, blue, black, silver, gold).
- **Check-up record** has a body chart that lights up the area and side as soon as the chat detects them (red if a red flag fires).

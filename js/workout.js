// Patient workout flow: Step 1 VAS safety gate -> Step 2 live AI pose coach -> Step 3 post-session check-in & summary
import { store } from './store.js';
import { EXERCISES, exerciseParams, errorLabel, errorInfo, GENERAL_CUES, targetText } from './exercises.js';
import { measure, SKELETON, BODY_JOINTS } from './biomech.js';
import { RepEngine, STATES, STATE_LABELS } from './engine.js';
import { SimRunner, planRep, imageFromWorld } from './sim.js';
import { exercisePose, projectToImage, VIEW_YAW } from './figure.js';
import { loadPoseLandmarker, detect, startCamera, stopCamera, poseStatus } from './pose.js';
import { voice } from './voice.js';
import { escapeHtml, icon, refreshIcons, openModal, toast, confirmDialog, fmtDuration, clamp } from './utils.js';
import { celebrate } from './confetti.js';
import { packPose, grabPhoto, savePhoto } from './capture.js';
import { paintPerson } from './person.js';

const EMERALD = '#1C8F5A';
const CRIMSON = '#D93B30';

export function painFace(v) {
  if (v <= 0) return { emoji: '😀', text: 'No pain', tone: 'teal' };
  if (v <= 2) return { emoji: '🙂', text: 'Mild, barely noticeable', tone: 'teal' };
  if (v <= 4) return { emoji: '😐', text: 'Mild to moderate, manageable', tone: 'amber' };
  if (v <= 6) return { emoji: '😣', text: 'Moderate, distracting', tone: 'amber' };
  if (v <= 8) return { emoji: '😖', text: 'Severe, hard to ignore', tone: 'red' };
  return { emoji: '😭', text: 'Worst possible pain', tone: 'red' };
}

/** Renders a 0-10 VAS slider into el; returns getter. */
export function mountVas(el, { value = 2, threshold = null, onChange } = {}) {
  el.innerHTML = `
    <div class="vas-wrap">
      <div class="flex items-center justify-center gap-5 mb-4">
        <div class="vas-face" data-face></div>
        <div>
          <div class="vas-value"><span data-val></span><span class="text-lg muted font-bold">/10</span></div>
          <div class="text-sm font-semibold muted" data-desc></div>
        </div>
      </div>
      <input type="range" min="0" max="10" step="1" class="vas-range" aria-label="Pain level 0 to 10" />
      <div class="vas-ticks">${Array.from({ length: 11 }, (_, i) => `<span>${i}</span>`).join('')}</div>
      ${threshold !== null ? `<div class="vas-threshold"><span style="left:calc(${(threshold / 10) * 100}% )">▲ max safe ${threshold - 1}/10, locks at ${threshold}</span></div>` : ''}
      <div class="flex justify-between text-xs muted mt-1 font-semibold"><span>No pain</span><span>Moderate</span><span>Worst imaginable</span></div>
    </div>`;
  const range = el.querySelector('input');
  range.value = value;
  const update = () => {
    const v = Number(range.value);
    const f = painFace(v);
    el.querySelector('[data-face]').textContent = f.emoji;
    el.querySelector('[data-val]').textContent = v;
    el.querySelector('[data-desc]').textContent = f.text;
    if (onChange) onChange(v);
  };
  range.addEventListener('input', update);
  update();
  return () => Number(range.value);
}

function stepper(active) {
  const steps = ['Pain Safety Gate', 'Live AI Coach', 'Check-in & Summary'];
  return `<div class="stepper">${steps.map((s, i) => `
    ${i ? '<div class="step-line"></div>' : ''}
    <div class="step ${i + 1 === active ? 'active' : ''} ${i + 1 < active ? 'done' : ''}"><span class="n">${i + 1 < active ? '✓' : i + 1}</span><span class="hidden sm:inline">${s}</span></div>`).join('')}</div>`;
}

export class WorkoutFlow {
  constructor(container, patient, exerciseId, onExit) {
    this.el = container;
    this.patient = patient;
    this.exerciseId = exerciseId;
    this.ex = EXERCISES[exerciseId];
    this.rx = patient.prescription.exercises.find((e) => e.exerciseId === exerciseId) || {};
    this.params = exerciseParams(exerciseId, this.rx);
    this.maxPain = Number(patient.prescription.maxPain ?? 7);
    this.onExit = onExit;
    this.preVAS = null;
    this.mode = 'idle';
    this.raf = null;
    this.destroyed = false;
    this.sim = new SimRunner();
    this.lastVideoTime = -1;
    this.romFlashUntil = 0;
    this.romFlashJoints = [];
    this.usedLive = false;
    this.usedSim = false;
    this.startedAt = null;
    this.cueLog = [];
    this.snap = null; // best clean position of the session, for before/after
  }

  get needsConfirm() {
    return !this.destroyed && !!this.engine && this.engine.correct + this.engine.incorrect > 0;
  }

  get lang() {
    return store.settings.voiceLang === 'ar' ? 'ar' : 'en';
  }

  start() {
    this.renderGate();
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    if (this.refRaf) cancelAnimationFrame(this.refRaf);
    const v = this.el.querySelector('video');
    if (v) stopCamera(v);
    voice.stop();
  }

  exit() {
    this.destroy();
    this.onExit();
  }

  header(step) {
    return `
      <div class="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div class="flex items-center gap-3">
          <button class="icon-btn" data-act="exit" title="Back to plan">${icon('arrow-left')}</button>
          <div>
            <div class="text-sm muted mb-1">${escapeHtml(this.patient.name)}, ${escapeHtml(this.ex.region.toLowerCase())} rehab</div>
            <h2 class="section-title">${escapeHtml(this.ex.name)} <span class="muted font-semibold text-lg">${escapeHtml(this.ex.subtitle)}</span></h2>
          </div>
        </div>
        ${stepper(step)}
      </div>`;
  }

  bindExit() {
    this.el.querySelectorAll('[data-act="exit"]').forEach((b) => b.addEventListener('click', async () => {
      if (this.engine && this.engine.correct + this.engine.incorrect > 0) {
        const ok = await confirmDialog({ title: 'Leave this session?', message: 'Your reps so far will not be saved unless you finish the session.', confirmText: 'Leave without saving', danger: true });
        if (!ok) return;
      }
      this.exit();
    }));
  }

  // ---------------- STEP 1: VAS gate ----------------
  renderGate() {
    this.el.innerHTML = `
      <div class="fade-in">
        ${this.header(1)}
        <div class="grid gap-5 lg:grid-cols-[1fr_380px]">
          <div class="card card-pad">
            <div class="flex items-center gap-3 mb-1">
              <div class="kpi-icon" style="background:var(--yellow-50);color:var(--yellow-ink)">${icon('thermometer')}</div>
              <div>
                <h3 class="card-title">How much pain do you feel right now?</h3>
                <div class="card-sub">Visual Analog Scale (VAS). Rate your ${escapeHtml(this.ex.region.toLowerCase())} pain before starting</div>
              </div>
            </div>
            <div class="divider"></div>
            <div data-vas></div>
            <div data-gate-msg class="mt-4"></div>
            <div class="flex flex-wrap gap-2 justify-end mt-5">
              <button class="btn btn-ghost" data-act="exit">Cancel</button>
              <button class="btn btn-primary btn-lg" data-act="continue">${icon('shield-check')} Check pain & continue</button>
            </div>
          </div>
          <div class="card card-pad flex flex-col gap-4">
            <h3 class="card-title">${icon('clipboard-list')} Today's prescription</h3>
            <div class="dose-grid" style="grid-template-columns:repeat(2,1fr)">
              <div class="dose"><div class="v">${this.params.sets}</div><div class="l">Sets</div></div>
              <div class="dose"><div class="v">${this.params.reps}</div><div class="l">Reps / set</div></div>
              <div class="dose"><div class="v">${this.params.holdSec}s</div><div class="l">Peak hold</div></div>
              <div class="dose"><div class="v">&lt; ${this.maxPain}</div><div class="l">Max safe pain</div></div>
            </div>
            <div class="info-banner">${icon('info', 'mt-0.5')}<div><b>Safety gate:</b> if your pain is ${this.maxPain}/10 or higher, the camera workout locks and your PT student (${escapeHtml(this.patient.clinician)}) gets an alert on the clinic page.</div></div>
            <div class="text-sm muted leading-relaxed">${escapeHtml(this.patient.prescription.notes || '')}</div>
            <label class="check" style="align-items:flex-start"><input type="checkbox" data-keep ${store.settings.keepPhotos ? 'checked' : ''} /> <span>Keep one photo of my best rep for before and after. Face blurred, stays on this device.</span></label>
          </div>
        </div>
      </div>`;
    refreshIcons(this.el);
    const getVas = mountVas(this.el.querySelector('[data-vas]'), {
      value: 2,
      threshold: this.maxPain,
      onChange: (v) => {
        const msg = this.el.querySelector('[data-gate-msg]');
        if (!msg) return;
        msg.innerHTML = v >= this.maxPain
          ? `<div class="info-banner" style="background:var(--red-50);color:var(--red-ink)">${icon('alert-triangle', 'mt-0.5')}<div>This level is at or above your safe limit (${this.maxPain}/10). The workout will be locked.</div></div>`
          : '';
        refreshIcons(msg);
      },
    });
    this.bindExit();
    this.el.querySelector('[data-keep]').addEventListener('change', (e) => store.saveSettings({ keepPhotos: e.target.checked }));
    this.el.querySelector('[data-act="continue"]').addEventListener('click', () => {
      const v = getVas();
      this.preVAS = v;
      if (v >= this.maxPain) {
        store.addPainLog({ patientId: this.patient.id, value: v, type: 'pre', blocked: true, exerciseId: this.exerciseId });
        store.addAlert({
          patientId: this.patient.id,
          type: 'pain_gate',
          severity: 'high',
          title: 'Pre-session pain above safe threshold',
          message: `Baseline pain ${v}/10 (max safe ${this.maxPain}/10) before ${this.ex.name}. Workout locked automatically.`,
          detail: { preVAS: v, maxPain: this.maxPain, exerciseId: this.exerciseId },
        });
        this.renderLocked(v);
      } else {
        store.addPainLog({ patientId: this.patient.id, value: v, type: 'pre', exerciseId: this.exerciseId });
        this.renderCoach();
      }
    });
  }

  renderLocked(v) {
    this.el.innerHTML = `
      <div class="fade-in">
        ${this.header(1)}
        <div class="stop-banner mb-5">
          <div class="icon-wrap">${icon('octagon-x', 'w-6 h-6')}</div>
          <div>
            <div class="t text-lg">Workout locked for your safety</div>
            <div class="mt-1 opacity-95 leading-relaxed">Your pain is <b>${v}/10</b>, which is at or above your safe limit of ${this.maxPain}/10. Please <b>do not exercise today</b>. Rest the area, avoid painful movements, and follow your clinician's flare-up advice.</div>
          </div>
        </div>
        <div class="grid gap-5 md:grid-cols-2">
          <div class="card card-pad">
            <h3 class="card-title text-rose-700">${icon('siren')} High-priority alert sent</h3>
            <p class="muted mt-2 leading-relaxed">A red-flag alert for <b>${escapeHtml(this.patient.clinician)}</b> is on the clinic page with your pain score and time. Do not wait for a call from this app. If the pain stays this high, see a physiotherapist or doctor.</p>
            <ul class="cue-list mt-4">
              <li><span class="n">!</span>Seek urgent care if pain is severe and getting worse, or you notice numbness, sudden swelling, fever or you can't move the joint.</li>
              <li><span class="n">i</span>Log your pain again tomorrow before trying the exercise.</li>
            </ul>
          </div>
          <div class="card card-pad flex flex-col justify-between gap-4">
            <div>
              <h3 class="card-title">${icon('message-circle-heart')} Need help right now?</h3>
              <p class="muted mt-2">The care assistant can answer questions about rest and when to resume, in English or Arabic.</p>
            </div>
            <div class="flex flex-wrap gap-2">
              <button class="btn btn-primary" data-act="chat">${icon('message-circle')} Open care assistant</button>
              <button class="btn btn-ghost" data-act="exit">Back to today's plan</button>
            </div>
          </div>
        </div>
      </div>`;
    refreshIcons(this.el);
    voice.say(this.lang === 'ar' ? 'التمرين اتقفل لسلامتك. ارتاح النهارده.' : 'Workout locked for your safety. Please rest today.', { priority: 'high', key: 'locked' });
    this.el.querySelectorAll('[data-act="exit"]').forEach((b) => b.addEventListener('click', () => this.exit()));
    this.el.querySelector('[data-act="chat"]').addEventListener('click', () => window.dispatchEvent(new CustomEvent('pg:open-chat')));
  }

  // ---------------- STEP 2: Live coach ----------------
  renderCoach() {
    const ex = this.ex;
    const limb = ex.sided === 'leg' ? 'leg' : 'arm';
    const sideSelect = !ex.sided ? '' : `
      <select class="select" style="width:auto;padding:8px 10px" data-side title="Which ${limb} to track">
        <option value="auto">Track: auto side</option>
        <option value="left" ${this.patient.side === 'left' ? 'selected' : ''}>Track: left ${limb}</option>
        <option value="right" ${this.patient.side === 'right' ? 'selected' : ''}>Track: right ${limb}</option>
      </select>`;
    const errOptions = Object.entries(ex.errors).map(([k, v]) => `<option value="${k}">${escapeHtml(v.label)}</option>`).join('');
    this.el.innerHTML = `
      <div class="fade-in">
        ${this.header(2)}
        <div class="workout-grid">
          <div class="flex flex-col gap-3 min-w-0">
            <div class="stage" data-stage>
              <video playsinline muted></video>
              <div class="stage-grid"></div>
              <canvas class="overlay"></canvas>
              <div class="rep-flash" data-flash></div>
              <div class="stage-hud">
                <div class="flex flex-col gap-2">
                  <span class="hud-chip" data-mode-chip><span class="dot"></span> Camera off</span>
                  <span class="hud-chip" data-set-chip>Set 1/${this.params.sets}, 0/${this.params.reps}</span>
                </div>
                <div class="counter-hud">
                  <div class="counter-box good" data-good-box><div class="v" data-good>0</div><div class="l">Correct</div></div>
                  <div class="counter-box bad" data-bad-box><div class="v" data-bad>0</div><div class="l">Incorrect</div></div>
                </div>
              </div>
              <div class="form-banner neutral" data-banner>${icon('scan-line')} Start the camera or run a simulation</div>
              <div class="stage-overlay" data-overlay>
                <div style="max-width:420px">
                  <div class="w-16 h-16 rounded-2xl mx-auto mb-4 grid place-items-center" style="background:rgba(245,197,24,.15);color:#F5C518">${icon('video', 'w-8 h-8')}</div>
                  <div class="text-xl font-bold mb-2 text-white">Real-time AI pose tracking</div>
                  <p class="text-sm opacity-80 mb-5 leading-relaxed">33-landmark MediaPipe model runs fully in your browser. Video never leaves this device. ${ex.framing}</p>
                  <div class="flex flex-wrap gap-2 justify-center">
                    <button class="btn btn-primary btn-lg" data-act="camera">${icon('camera')} Start live webcam</button>
                    <button class="btn btn-ghost btn-lg" data-act="sim-start">${icon('flask-conical')} Simulation mode</button>
                  </div>
                </div>
              </div>
            </div>
            <div class="card control-bar">
              <button class="btn btn-primary btn-sm" data-act="camera">${icon('camera')} Start camera</button>
              <button class="btn btn-ghost btn-sm" data-act="stop-camera" disabled>${icon('camera-off')} Stop</button>
              ${sideSelect}
              <button class="btn btn-ghost btn-sm" data-act="mute">${icon(store.settings.voiceEnabled ? 'volume-2' : 'volume-x')} <span>${store.settings.voiceEnabled ? 'Voice on' : 'Muted'}</span></button>
              <div class="flex-1"></div>
              <button class="btn btn-dark btn-sm" data-act="finish">${icon('flag')} Finish session</button>
            </div>
            <div class="sim-bar">
              <span class="badge badge-violet">${icon('flask-conical')} Classroom simulation</span>
              <span class="text-xs muted hidden md:inline">No webcam? These reps go through the same checks as the camera.</span>
              <div class="flex-1"></div>
              <button class="btn btn-soft btn-sm" data-act="sim-good">${icon('check-circle-2')} Simulate Good Rep</button>
              <select class="select" style="width:auto;padding:7px 10px;font-size:.8rem" data-sim-error>
                <option value="bad">Random error</option>${errOptions}
              </select>
              <button class="btn btn-soft-danger btn-sm" data-act="sim-bad">${icon('x-circle')} Simulate Bad Rep (Error)</button>
            </div>
          </div>

          <div class="flex flex-col gap-4">
            <div class="card card-pad">
              <div class="flex items-center justify-between mb-3">
                <h3 class="card-title">${icon('play-circle')} Reference guide</h3>
                <span class="badge badge-teal">Target ${targetText(ex.id, this.params.targetAngle)}</span>
              </div>
              <canvas class="ref-canvas" data-ref></canvas>
              <ul class="cue-list mt-4">${ex.instructions.map((t, i) => `<li><span class="n">${i + 1}</span>${escapeHtml(t)}</li>`).join('')}</ul>
            </div>
            <div class="card card-pad">
              <div class="flex items-center justify-between">
                <h3 class="card-title">${icon('gauge')} Joint angle</h3>
                <span class="text-xs muted font-semibold">${escapeHtml(ex.angleLabel)}</span>
              </div>
              <div class="gauge-wrap mt-2" data-gauge></div>
              <div class="state-track mt-3" data-states>${STATES.map((s) => `<div class="state-pill" data-state="${s}">${STATE_LABELS[s]}</div>`).join('')}</div>
              <div class="mt-4">
                <div class="flex justify-between text-xs font-semibold muted mb-1"><span>Session progress</span><span data-progress-txt>0 / ${this.params.sets * this.params.reps} correct reps</span></div>
                <div class="progress"><span data-progress style="width:0%"></span></div>
              </div>
            </div>
            <div class="card card-pad">
              <h3 class="card-title mb-3">${icon('list-checks')} Session error breakdown</h3>
              <div class="flex flex-col gap-2" data-errors></div>
            </div>
          </div>
        </div>
      </div>`;
    refreshIcons(this.el);
    this.bindExit();

    this.video = this.el.querySelector('video');
    this.canvas = this.el.querySelector('canvas.overlay');
    this.ctx = this.canvas.getContext('2d');
    this.canvas.width = 960;
    this.canvas.height = 720;
    this.startedAt = Date.now();

    this.engine = new RepEngine(this.exerciseId, this.params, {
      onState: (s) => this.updateStates(s),
      onCue: (key, priority) => this.handleCue(key, priority),
      onRep: (rep) => this.handleRep(rep),
    });
    this.updateStates('WAITING');
    this.renderErrors();
    this.renderGauge(null);

    const on = (act, fn) => this.el.querySelectorAll(`[data-act="${act}"]`).forEach((b) => b.addEventListener('click', fn));
    on('camera', () => this.startLive());
    on('stop-camera', () => this.stopLive());
    on('sim-start', () => this.enterSim());
    on('sim-good', () => this.simulate('good'));
    on('sim-bad', () => this.simulate(this.el.querySelector('[data-sim-error]').value));
    on('mute', (e) => {
      const onNow = voice.toggle();
      const b = e.currentTarget;
      b.innerHTML = `${icon(onNow ? 'volume-2' : 'volume-x')} <span>${onNow ? 'Voice on' : 'Muted'}</span>`;
      refreshIcons(b);
    });
    on('finish', () => this.finish());
    const sideSel = this.el.querySelector('[data-side]');
    if (sideSel) sideSel.addEventListener('change', () => { this.engine.lockedSide = null; });

    this.startReferenceAnimation();
    this.loop();
  }

  setOverlay(html) {
    const ov = this.el.querySelector('[data-overlay]');
    if (!ov) return;
    if (!html) { ov.hidden = true; return; }
    ov.hidden = false;
    ov.innerHTML = `<div style="max-width:440px">${html}</div>`;
    refreshIcons(ov);
    ov.querySelectorAll('[data-act="sim-start"]').forEach((b) => b.addEventListener('click', () => this.enterSim()));
    ov.querySelectorAll('[data-act="camera"]').forEach((b) => b.addEventListener('click', () => this.startLive()));
  }

  setModeChip() {
    const chip = this.el.querySelector('[data-mode-chip]');
    if (!chip) return;
    const map = {
      idle: '<span class="dot"></span> Camera off',
      loading: '<span class="dot"></span> Loading AI…',
      live: '<span class="dot live"></span> Live AI tracking',
      sim: `${icon('flask-conical')} SIMULATION`,
    };
    chip.innerHTML = map[this.mode] || map.idle;
    refreshIcons(chip);
    const stopBtn = this.el.querySelector('[data-act="stop-camera"]');
    if (stopBtn) stopBtn.disabled = this.mode !== 'live';
  }

  async startLive() {
    if (this.mode === 'live' || this.mode === 'loading') return;
    this.sim.clear();
    this.mode = 'loading';
    this.setModeChip();
    this.setOverlay(`<div class="loader"></div><div class="text-white font-bold text-lg" data-load-msg>Requesting camera…</div><p class="text-sm opacity-75 mt-2">First load downloads ~6 MB (WASM runtime + pose model). It's cached afterwards.</p>`);
    const msg = (t) => { const m = this.el.querySelector('[data-load-msg]'); if (m) m.textContent = t; };
    try {
      await startCamera(this.video);
      if (this.destroyed) { stopCamera(this.video); return; }
      msg(poseStatus().loaded ? 'Pose model ready' : 'Loading AI pose model…');
      await loadPoseLandmarker((stage, detail) => msg(detail));
      if (this.destroyed) return;
      this.canvas.width = this.video.videoWidth || 1280;
      this.canvas.height = this.video.videoHeight || 720;
      this.video.style.visibility = 'visible';
      this.mode = 'live';
      this.usedLive = true;
      this.lastVideoTime = -1;
      this.setOverlay(null);
      this.setModeChip();
      voice.say(GENERAL_CUES[this.lang].ready, { priority: 'normal', key: 'ready', lang: this.lang });
    } catch (err) {
      stopCamera(this.video);
      this.mode = 'idle';
      this.setModeChip();
      this.setOverlay(`
        <div class="w-14 h-14 rounded-2xl mx-auto mb-3 grid place-items-center" style="background:rgba(255,107,94,.18);color:#FF9C93">${icon('camera-off', 'w-7 h-7')}</div>
        <div class="text-white font-bold text-lg mb-2">Camera or AI model unavailable</div>
        <p class="text-sm opacity-85 mb-5 leading-relaxed">${escapeHtml(err.message)}</p>
        <div class="flex flex-wrap gap-2 justify-center">
          <button class="btn btn-primary" data-act="camera">${icon('refresh-cw')} Try again</button>
          <button class="btn btn-ghost" data-act="sim-start">${icon('flask-conical')} Use simulation mode</button>
        </div>`);
      toast(err.message, 'error', 6000);
    }
  }

  stopLive() {
    stopCamera(this.video);
    if (this.mode === 'live') {
      this.mode = 'idle';
      this.setModeChip();
      this.setOverlay(`
        <div class="text-white font-bold text-lg mb-2">Camera stopped</div>
        <p class="text-sm opacity-80 mb-5">Your reps are kept. Resume, run a simulation, or finish the session.</p>
        <div class="flex flex-wrap gap-2 justify-center">
          <button class="btn btn-primary" data-act="camera">${icon('camera')} Resume camera</button>
          <button class="btn btn-ghost" data-act="sim-start">${icon('flask-conical')} Simulation mode</button>
        </div>`);
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  enterSim() {
    if (this.mode === 'live') stopCamera(this.video);
    this.video.style.visibility = 'hidden';
    this.canvas.width = 960;
    this.canvas.height = 720;
    this.mode = 'sim';
    this.usedSim = true;
    this.setOverlay(null);
    this.setModeChip();
  }

  simulate(kind) {
    if (this.mode !== 'sim') this.enterSim();
    if (this.sim.queue.length >= 3) { toast('Simulation queue is full, wait for the current reps', 'warning'); return; }
    this.sim.enqueue(planRep(this.exerciseId, this.params, kind, this.simSide()));
  }

  trackingCtx() {
    const sel = this.el.querySelector('[data-side]');
    const pref = sel ? sel.value : 'auto';
    return { lockedSide: this.engine.lockedSide, preferredSide: pref };
  }

  loop() {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(() => this.loop());
    const ts = performance.now();
    if (this.mode === 'live' && this.video.readyState >= 2) {
      if (this.video.currentTime === this.lastVideoTime) return;
      this.lastVideoTime = this.video.currentTime;
      let res = null;
      try {
        res = detect(this.video, ts);
      } catch (err) {
        console.error(err);
        return;
      }
      const img = res && res.landmarks && res.landmarks[0];
      const world = res && res.worldLandmarks && res.worldLandmarks[0];
      if (!img || !world) {
        this.engine.update({ valid: false, reason: 'No person detected' }, ts);
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.setBanner('neutral', GENERAL_CUES.en.notVisible, 'user-x');
        this.voiceThrottled('notVisible');
        this.renderGauge(null);
        return;
      }
      this.processFrame(world, img, ts, false);
    } else if (this.mode === 'sim') {
      const side = this.simSide();
      const { world } = this.sim.frame(this.exerciseId, ts, side);
      const img = imageFromWorld(this.exerciseId, world, this.canvas.width / this.canvas.height);
      this.processFrame(world, img, ts, true);
    }
  }

  simSide() {
    const sel = this.el.querySelector('[data-side]');
    if (sel && (sel.value === 'left' || sel.value === 'right')) return sel.value;
    return this.patient.side === 'left' ? 'left' : 'right';
  }

  voiceThrottled(key) {
    const now = performance.now();
    if (!this._vt || now - this._vt > 6000) {
      this._vt = now;
      voice.say(GENERAL_CUES[this.lang][key], { priority: 'low', key, cooldownMs: 6000, lang: this.lang });
    }
  }

  processFrame(world, img, ts, simulated) {
    const m = measure(this.exerciseId, world, img, this.params, this.trackingCtx());
    if (m.valid) this.lastRom = m.romJoints;
    this.engine.update(m, ts);
    this.considerSnapshot(m, img, simulated, ts);
    const redJoints = new Set();
    this.engine.activeErrors.forEach((e) => e.joints.forEach((j) => redJoints.add(j)));
    if (ts < this.romFlashUntil) this.romFlashJoints.forEach((j) => redJoints.add(j));
    this.drawSkeleton(img, redJoints, simulated, m);
    this.renderGauge(m.valid ? m.angle : null);
    if (!m.valid) {
      this.setBanner('neutral', m.reason, 'user-x');
      return;
    }
    if (this.engine.activeErrors.length) {
      const info = errorInfo(this.engine.activeErrors[0].key);
      this.setBanner('bad', `${info.label}: ${info.cue}`, 'alert-triangle');
    } else if (ts < this.romFlashUntil) {
      const info = errorInfo(this.engine.cfg.romKey);
      this.setBanner('bad', `${info.label}: ${info.cue}`, 'alert-triangle');
    } else if (this.engine.state === 'PEAK_HOLD') {
      const held = Math.max(0, (ts - this.engine.peakTs) / 1000);
      this.setBanner('good', held >= this.params.holdSec ? 'Great hold, now lower slowly' : `Hold… ${held.toFixed(1)}s / ${this.params.holdSec}s`, 'timer');
    } else if (this.engine.state === 'WAITING') {
      this.setBanner('neutral', 'Ready: begin your next rep', 'play');
    } else if (this.engine.state === 'REP_COMPLETE' && this.engine.lastResult) {
      this.setBanner(this.engine.lastResult.ok ? 'good' : 'bad', this.engine.lastResult.ok ? 'Rep counted, nice form!' : 'Rep not counted, check your form', this.engine.lastResult.ok ? 'check-circle-2' : 'x-circle');
    } else {
      this.setBanner('good', 'Good form, keep going', 'check-circle-2');
    }
  }

  /** Keeps the furthest clean position reached this session (and its photo, if the patient opted in). */
  considerSnapshot(m, img, simulated, ts) {
    if (!m.valid || this.engine.activeErrors.length || m.f < this.engine.cfg.minAttemptF) return;
    if (this.snap && (m.f < this.snap.f + 1.5 || ts - this.snap.ts < 120)) return;
    if (!simulated && img.some((p, i) => m.romJoints.includes(i) && (p.visibility ?? 1) < 0.5)) return;
    const aspect = this.canvas.width / this.canvas.height;
    this.snap = {
      f: m.f, ts, angle: Math.round(m.angle), mode: simulated ? 'sim' : 'live',
      side: m.side === 'left' || m.side === 'right' ? m.side : (this.patient.side === 'left' ? 'left' : 'right'),
      pose: packPose(img, aspect),
      photo: !simulated && store.settings.keepPhotos ? grabPhoto(this.video, img) : null,
    };
  }

  setBanner(tone, text, iconName) {
    const b = this.el.querySelector('[data-banner]');
    if (!b) return;
    const sig = `${tone}|${text}`;
    if (b.dataset.sig === sig) return;
    b.dataset.sig = sig;
    b.className = `form-banner ${tone}`;
    b.innerHTML = `${icon(iconName)}<span></span>`;
    b.querySelector('span').textContent = text;
    refreshIcons(b);
  }

  drawSkeleton(lm, redJoints, simulated, m) {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (simulated) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0A2B25');
      g.addColorStop(1, '#0F3D35');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(201, 206, 230, 0.06)';
      ctx.fillRect(0, H * 0.94, W, H * 0.06);
      paintPerson(ctx, lm, W, H);
    }
    const P = (i) => ({ x: lm[i].x * W, y: lm[i].y * H, v: lm[i].visibility ?? 1 });
    const lw = Math.max(3, W / 150);
    ctx.lineCap = 'round';
    SKELETON.forEach(([a, b]) => {
      const pa = P(a);
      const pb = P(b);
      if (pa.v < 0.35 || pb.v < 0.35) return;
      const bad = redJoints.has(a) && redJoints.has(b);
      ctx.strokeStyle = bad ? CRIMSON : EMERALD;
      ctx.lineWidth = bad ? lw * 1.5 : lw;
      ctx.shadowColor = bad ? 'rgba(220,38,38,.8)' : 'rgba(16,185,129,.55)';
      ctx.shadowBlur = bad ? 16 : 8;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    });
    ctx.shadowBlur = 0;
    // head
    const nose = P(0);
    const ls = P(11);
    const rs = P(12);
    if (nose.v > 0.4) {
      const r = Math.max(10, Math.hypot(ls.x - rs.x, ls.y - rs.y) * 0.32);
      ctx.strokeStyle = 'rgba(16,185,129,.8)';
      ctx.lineWidth = lw * 0.7;
      ctx.beginPath();
      ctx.arc(nose.x, nose.y - r * 0.25, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    BODY_JOINTS.forEach((i) => {
      const p = P(i);
      if (p.v < 0.35) return;
      const bad = redJoints.has(i);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = bad ? CRIMSON : EMERALD;
      ctx.lineWidth = lw * 0.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, bad ? lw * 1.6 : lw * 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
    // angle label at the pivot joint (counter-mirrored so text reads correctly)
    if (m && m.valid && m.pivots) {
      const p = P(m.pivots[0]);
      const label = `${Math.round(m.angle)}°`;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(-1, 1);
      ctx.font = `800 ${Math.round(W / 34)}px Inter, sans-serif`;
      const tw = ctx.measureText(label).width;
      const bx = 14;
      const by = -Math.round(W / 26);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
      roundRect(ctx, bx - 8, by - W / 34, tw + 16, W / 34 + 12, 8);
      ctx.fill();
      ctx.fillStyle = redJoints.size ? '#fecaca' : '#a7f3d0';
      ctx.fillText(label, bx, by + 2);
      ctx.restore();
    }
  }

  handleCue(key, priority) {
    const lang = this.lang;
    let text = null;
    const err = this.ex.errors[key];
    if (err) {
      text = lang === 'ar' ? err.cueAr : err.cue;
      if (key === this.engine.cfg.romKey) {
        this.romFlashUntil = performance.now() + 1200;
        this.romFlashJoints = this.lastRom || [];
      }
    } else if (GENERAL_CUES[lang][key] && typeof GENERAL_CUES[lang][key] === 'string') {
      text = GENERAL_CUES[lang][key];
    }
    if (text) voice.say(text, { priority: priority === 'high' ? 'high' : priority, key, cooldownMs: err ? 3000 : 5000, lang });
  }

  handleRep(rep) {
    const e = this.engine;
    const total = this.params.sets * this.params.reps;
    store.setLastRepPrediction({ exerciseId: this.exerciseId, predicted: rep.ok ? 'correct' : 'incorrect', errors: rep.errors, mode: this.mode });
    const flash = this.el.querySelector('[data-flash]');
    if (flash) {
      flash.className = `rep-flash ${rep.ok ? 'good' : 'bad'}`;
      setTimeout(() => { if (flash) flash.className = 'rep-flash'; }, 450);
    }
    const box = this.el.querySelector(rep.ok ? '[data-good-box]' : '[data-bad-box]');
    if (box) { box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump'); }
    this.el.querySelector('[data-good]').textContent = e.correct;
    this.el.querySelector('[data-bad]').textContent = e.incorrect;
    const inSet = e.correct % this.params.reps;
    const setNo = Math.min(this.params.sets, Math.floor(e.correct / this.params.reps) + (inSet === 0 && e.correct > 0 ? 0 : 1));
    const shownInSet = inSet === 0 && e.correct > 0 ? this.params.reps : inSet;
    this.el.querySelector('[data-set-chip]').textContent = `Set ${setNo}/${this.params.sets}, ${shownInSet}/${this.params.reps}`;
    this.el.querySelector('[data-progress]').style.width = `${Math.min(100, (e.correct / total) * 100)}%`;
    this.el.querySelector('[data-progress-txt]').textContent = `${e.correct} / ${total} correct reps`;
    this.renderErrors();
    const lang = this.lang;
    if (rep.ok) {
      if (e.correct >= total) {
        voice.say(GENERAL_CUES[lang].allDone, { priority: 'high', key: 'alldone', cooldownMs: 0, lang });
        this.sim.clear();
        setTimeout(() => { if (!this.destroyed && !this.postOpen) this.finish(true); }, 1600);
      } else if (e.correct % this.params.reps === 0) {
        voice.say(GENERAL_CUES[lang].setDone(e.correct / this.params.reps, this.params.sets), { priority: 'high', key: `set${e.correct}`, cooldownMs: 0, lang });
      } else {
        voice.say(GENERAL_CUES[lang].great(this.params.reps - inSet), { priority: 'high', key: `rep${e.correct}`, cooldownMs: 0, lang });
      }
    } else {
      const firstErr = rep.errors[0];
      const info = firstErr ? this.ex.errors[firstErr] : null;
      voice.say(info ? (lang === 'ar' ? info.cueAr : info.cue) : GENERAL_CUES[lang].failed, { priority: 'normal', key: `fail-${firstErr}`, cooldownMs: 2500, lang });
    }
  }

  updateStates(s) {
    this.el.querySelectorAll('[data-states] .state-pill').forEach((p) => {
      const on = p.dataset.state === s;
      p.classList.toggle('active', on);
      p.classList.toggle('complete', on && s === 'REP_COMPLETE');
    });
  }

  renderErrors() {
    const host = this.el.querySelector('[data-errors]');
    if (!host) return;
    const counts = this.engine.errorCounts;
    host.innerHTML = Object.entries(this.ex.errors).map(([k, v]) => {
      const n = counts[k] || 0;
      return `<div class="err-row ${n ? 'hot' : ''}"><span class="font-semibold">${escapeHtml(v.label)}</span><span class="badge ${n ? 'badge-red' : 'badge-slate'}">${n}x</span></div>`;
    }).join('');
  }

  renderGauge(value) {
    const host = this.el.querySelector('[data-gauge]');
    if (!host) return;
    const { min, max } = this.ex.gauge;
    const [bLo, bHi] = this.ex.targetBand(this.params);
    const W = 260;
    const R = 104;
    const cx = W / 2;
    const cy = 120;
    const toAng = (v) => Math.PI * (1 - (clamp(v, min, max) - min) / (max - min));
    const pt = (a, r = R) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
    const arc = (v0, v1, r = R) => {
      const a0 = toAng(v0);
      const a1 = toAng(v1);
      const [x0, y0] = pt(a0, r);
      const [x1, y1] = pt(a1, r);
      return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
    };
    if (!this._gaugeBuilt) {
      host.innerHTML = `
        <svg viewBox="0 0 ${W} 142" width="100%" style="max-width:260px">
          <path d="${arc(min, max)}" stroke="var(--ground-2)" stroke-width="16" fill="none" stroke-linecap="round"/>
          <path d="${arc(bLo, bHi)}" stroke="#1C8F5A" stroke-width="16" fill="none" stroke-linecap="butt" opacity=".85"/>
          <text x="${pt(Math.PI, R)[0] + 4}" y="${cy + 16}" font-size="10" fill="var(--muted)" font-weight="700">${min}°</text>
          <text x="${pt(0, R)[0] - 24}" y="${cy + 16}" font-size="10" fill="var(--muted)" font-weight="700">${max}°</text>
          <line data-needle x1="${cx}" y1="${cy}" x2="${cx}" y2="${cy - R + 18}" stroke="var(--ink)" stroke-width="4" stroke-linecap="round" style="transition: all .08s linear"/>
          <circle cx="${cx}" cy="${cy}" r="8" fill="var(--ink)"/>
        </svg>
        <div class="gauge-value"><div class="v" data-gv>--°</div><div class="text-xs font-semibold muted">Target zone ${Math.round(bLo)}°-${Math.round(bHi)}°</div></div>`;
      this._gaugeBuilt = true;
    }
    const needle = host.querySelector('[data-needle]');
    const gv = host.querySelector('[data-gv]');
    if (value === null || value === undefined) {
      gv.textContent = '--°';
      needle.setAttribute('opacity', '0.25');
      return;
    }
    needle.setAttribute('opacity', '1');
    const a = toAng(value);
    const [x2, y2] = pt(a, R - 18);
    needle.setAttribute('x2', x2);
    needle.setAttribute('y2', y2);
    const inBand = value >= bLo && value <= bHi;
    needle.setAttribute('stroke', inBand ? 'var(--green)' : 'var(--ink)');
    gv.textContent = `${Math.round(value)}°`;
    gv.style.color = inBand ? 'var(--green)' : 'var(--ink)';
  }

  startReferenceAnimation() {
    const canvas = this.el.querySelector('[data-ref]');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      const r = canvas.getBoundingClientRect();
      canvas.width = Math.max(10, r.width * dpr);
      canvas.height = Math.max(10, r.height * dpr);
    };
    resize();
    const side = this.patient.side === 'left' ? 'left' : 'right';
    const yaw = VIEW_YAW[this.exerciseId] || 0;
    const peakScale = planRep(this.exerciseId, this.params, 'good', side).peakScale;
    const draw = (t) => {
      if (this.destroyed || !canvas.isConnected) return;
      if (canvas.width < 20) resize();
      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      const cycle = 4200;
      const ph = (t % cycle) / cycle;
      let k;
      if (ph < 0.3) k = 0.5 - 0.5 * Math.cos((ph / 0.3) * Math.PI);
      else if (ph < 0.5) k = 1;
      else if (ph < 0.8) k = 0.5 + 0.5 * Math.cos(((ph - 0.5) / 0.3) * Math.PI);
      else k = 0;
      const aspect = W / H;
      const drawPose = (kk, alpha) => {
        const w = exercisePose(this.exerciseId, kk, { side, peakScale });
        const img = projectToImage(w, { yawDeg: yaw, aspect, zoom: 0.5, offsetY: 0.02 });
        paintPerson(ctx, img, W, H, { alpha, mirror: true });
      };
      drawPose(1, 0.18);
      drawPose(k, 1);
      const css = getComputedStyle(document.documentElement);
      const inkC = css.getPropertyValue('--ink').trim() || '#12261F';
      ctx.fillStyle = inkC;
      ctx.font = `600 ${11 * dpr}px 'IBM Plex Sans Arabic', sans-serif`;
      const label = k > 0.98 ? `Hold ${this.params.holdSec} s` : ph < 0.3 ? 'Move into position' : ph < 0.8 && ph >= 0.5 ? 'Return slowly' : 'Start position';
      ctx.fillText(label, 10 * dpr, 18 * dpr);
      this.refRaf = requestAnimationFrame(draw);
    };
    this.refRaf = requestAnimationFrame(draw);
  }

  // ---------------- STEP 3: post-session ----------------
  async finish(auto = false) {
    if (this.postOpen) return;
    const e = this.engine;
    if (!e) return;
    if (e.correct + e.incorrect === 0) {
      const ok = await confirmDialog({ title: 'No reps recorded yet', message: 'Finish without saving a session? Your pain check-in is still kept.', confirmText: 'Exit without saving' });
      if (ok) this.exit();
      return;
    }
    this.postOpen = true;
    this.sim.clear();
    if (this.mode === 'live') stopCamera(this.video);
    this.mode = 'idle';
    this.setModeChip();
    const body = document.createElement('div');
    body.innerHTML = `
      ${stepper(3)}
      <div class="mt-5">
        <div class="label mb-1">Post-exercise pain (VAS 0-10)</div>
        <div class="hint mb-2">Before the session you reported <b>${this.preVAS}/10</b>.</div>
        <div data-post-vas></div>
      </div>
      <div class="mt-5">
        <div class="label mb-2">Perceived effort (RPE 1-5)</div>
        <div class="rpe-row">
          ${[['1', 'Very easy'], ['2', 'Easy'], ['3', 'Moderate'], ['4', 'Hard'], ['5', 'Max effort']].map(([n, d]) => `<button class="rpe-btn ${n === '3' ? 'active' : ''}" data-rpe="${n}"><div class="n">${n}</div><div class="d">${d}</div></button>`).join('')}
        </div>
      </div>`;
    const footer = document.createElement('div');
    footer.className = 'flex justify-end gap-2 w-full';
    footer.innerHTML = `<button class="btn btn-primary btn-lg">${icon('save')} Save session & see summary</button>`;
    const modal = openModal({ title: `${icon('clipboard-check')} ${auto ? 'Workout complete! ' : ''}Post-session check-in`, body, footer, size: 'md', dismissible: false });
    const getPost = mountVas(body.querySelector('[data-post-vas]'), { value: this.preVAS });
    let rpe = 3;
    body.querySelectorAll('[data-rpe]').forEach((b) => b.addEventListener('click', () => {
      body.querySelectorAll('[data-rpe]').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      rpe = Number(b.dataset.rpe);
    }));
    footer.querySelector('button').addEventListener('click', () => {
      const post = getPost();
      modal.close();
      this.saveAndSummarize(post, rpe);
    });
  }

  saveAndSummarize(post, rpe) {
    const e = this.engine;
    const accuracy = e.accuracy;
    const mode = this.usedLive && this.usedSim ? 'mixed' : this.usedSim ? 'sim' : 'live';
    const session = store.addSession({
      patientId: this.patient.id,
      exerciseId: this.exerciseId,
      preVAS: this.preVAS,
      postVAS: post,
      rpe,
      correct: e.correct,
      incorrect: e.incorrect,
      targetReps: this.params.sets * this.params.reps,
      errors: { ...e.errorCounts },
      accuracy,
      durationSec: Math.round((Date.now() - this.startedAt) / 1000),
      mode,
      completed: e.correct >= this.params.sets * this.params.reps,
      reps: e.repLog.map((r) => ({ ok: r.ok, errors: r.errors, peak: Math.round(r.peakValue) })),
    });
    if (this.snap) {
      const { angle, side, pose, photo, mode: snapMode } = this.snap;
      const rec = store.addRecord('snapshots', { patientId: this.patient.id, key: this.exerciseId, angle, side, pose, mode: snapMode, photo: !!photo, sessionId: session.id });
      if (photo) savePhoto(rec.id, photo).catch(() => store.updateRecord('snapshots', rec.id, { photo: false }));
    }
    store.addPainLog({ patientId: this.patient.id, value: post, type: 'post', sessionId: session.id, exerciseId: this.exerciseId });
    const flare = post - this.preVAS > 2;
    if (flare) {
      store.addAlert({
        patientId: this.patient.id,
        type: 'flare_up',
        severity: 'medium',
        title: 'Post-session pain flare-up',
        message: `Pain rose from ${this.preVAS}/10 to ${post}/10 (+${post - this.preVAS}) after ${this.ex.name}.`,
        detail: { preVAS: this.preVAS, postVAS: post, exerciseId: this.exerciseId, sessionId: session.id, rpe },
      });
    }
    this.destroy();
    this.renderSummary(session, flare);
  }

  renderSummary(s, flare) {
    const errs = Object.entries(s.errors).sort((a, b) => b[1] - a[1]);
    const tone = s.accuracy >= 80 ? 'var(--green)' : s.accuracy >= 60 ? 'var(--warn)' : 'var(--red)';
    const headline = s.accuracy >= 85 ? 'Outstanding form.' : s.accuracy >= 70 ? 'Solid session.' : 'Session saved. Keep practising.';
    this.el.innerHTML = `
      <div class="fade-in">
        ${this.header(3)}
        ${flare ? `<div class="stop-banner mb-5" style="background:var(--warn)"><div class="icon-wrap">${icon('trending-up', 'w-6 h-6')}</div><div><div class="t">Your pain went up</div><div class="mt-1 opacity-95">Your pain rose by ${s.postVAS - s.preVAS} points (${s.preVAS} to ${s.postVAS} out of 10). This is on the clinic page for ${escapeHtml(this.patient.clinician)}. Rest and apply your usual flare-up plan.</div></div></div>` : ''}
        <div class="grid gap-5 lg:grid-cols-[340px_1fr]">
          <div class="card card-pad text-center">
            <div class="ring" style="--p:${s.accuracy};--c:${tone}"><div><div><div class="v" style="color:${tone}">${s.accuracy}%</div><div class="t">Form accuracy</div></div></div></div>
            <h3 class="text-xl font-bold mt-4">${headline}</h3>
            <div class="grid grid-cols-2 gap-3 mt-5">
              <div class="dose"><div class="v" style="color:var(--green)">${s.correct}</div><div class="l">Correct reps</div></div>
              <div class="dose"><div class="v" style="color:var(--red)">${s.incorrect}</div><div class="l">Incorrect</div></div>
              <div class="dose"><div class="v">${s.preVAS} to ${s.postVAS}</div><div class="l">Pain VAS</div></div>
              <div class="dose"><div class="v">${fmtDuration(s.durationSec)}</div><div class="l">Duration</div></div>
            </div>
            <div class="text-xs muted mt-3">Effort ${s.rpe}/5. ${s.mode === 'live' ? 'Live webcam tracking' : s.mode === 'sim' ? 'Simulation mode' : 'Live and simulation'}. ${s.completed ? 'Full prescription completed' : `${s.correct}/${s.targetReps} target reps`}</div>
          </div>
          <div class="card card-pad">
            <h3 class="card-title mb-1">${icon('target')} Errors to watch next time</h3>
            <div class="card-sub mb-4">Itemised biomechanical breakdown from the AI coach</div>
            ${errs.length ? `<div class="flex flex-col gap-3">${errs.map(([k, n], i) => {
              const info = errorInfo(k);
              return `<div class="err-row ${i === 0 ? 'hot' : ''}" style="align-items:flex-start;flex-direction:column;gap:4px;padding:12px 14px">
                <div class="flex w-full justify-between items-center"><span class="font-bold">${i === 0 ? '#1 ' : ''}${escapeHtml(errorLabel(k))}</span><span class="badge badge-red">${n}x</span></div>
                <div class="text-sm muted">${escapeHtml(info?.fix || '')}</div></div>`;
            }).join('')}</div>` : `<div class="empty">${icon('award')}<div class="font-semibold ">Zero compensations detected</div><div>Every attempt stayed within clinical tolerances.</div></div>`}
            <div class="divider"></div>
            <div class="flex flex-wrap gap-2 justify-end">
              <button class="btn btn-ghost" data-act="compare">${icon('columns-2')} Before and after</button>
              <button class="btn btn-ghost" data-act="progress">${icon('line-chart')} View my progress</button>
              <button class="btn btn-primary" data-act="done">${icon('check')} Back to today's plan</button>
            </div>
          </div>
        </div>
      </div>`;
    refreshIcons(this.el);
    this.el.querySelectorAll('[data-act="exit"],[data-act="done"]').forEach((b) => b.addEventListener('click', () => this.onExit()));
    this.el.querySelector('[data-act="compare"]').addEventListener('click', () => this.onExit('compare'));
    this.el.querySelector('[data-act="progress"]').addEventListener('click', () => this.onExit('progress'));
    if (s.accuracy >= 70 && !flare) celebrate();
    voice.say(this.lang === 'ar' ? `دقة أدائك ${s.accuracy} في المية` : `Session saved. Form accuracy ${s.accuracy} percent.`, { priority: 'high', key: 'summary', cooldownMs: 0, lang: this.lang });
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

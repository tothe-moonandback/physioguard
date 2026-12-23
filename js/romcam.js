// Camera range-of-motion capture used by the self check-up: live MediaPipe tracking (or a simulated body
// for demos), a countdown, and the best angle reached. Runs the same biomech.measure() as the workouts.
import { EXERCISES } from './exercises.js';
import { measure, SKELETON, BODY_JOINTS } from './biomech.js';
import { ROM_TESTS } from './clinical.js';
import { exercisePose, projectToImage, VIEW_YAW } from './figure.js';
import { paintPerson } from './person.js';
import { openCamera, preloadPose, detect, stopCamera } from './pose.js';
import { escapeHtml, icon, refreshIcons } from './utils.js';

const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));

/** Finds the figure scale whose measured motion equals `wanted` degrees (for the demo body). */
function simScaleFor(exerciseId, testId, wanted, side) {
  const params = { ...EXERCISES[exerciseId].defaults };
  const conv = ROM_TESTS[testId].convert;
  let best = 1;
  let bestErr = Infinity;
  for (let s = 0.1; s <= 2.4; s += 0.02) {
    const w = exercisePose(exerciseId, 1, { side, peakScale: s });
    const m = measure(exerciseId, w, w, params, { preferredSide: side });
    if (!m.valid) continue;
    const err = Math.abs(conv(m.angle) - wanted);
    if (err < bestErr) { bestErr = err; best = s; }
  }
  return best;
}

export class RomCapture {
  /**
   * @param host element to render into
   * @param opts { testId, side, durationSec, onDone(result), lang }
   */
  constructor(host, { testId, side = 'right', durationSec = 7, onDone, lang = 'en' }) {
    this.host = host;
    this.testId = testId;
    this.exerciseId = testId;
    this.test = ROM_TESTS[testId];
    this.side = side === 'left' ? 'left' : 'right';
    this.durationSec = durationSec;
    this.onDone = onDone;
    this.lang = lang;
    this.mode = 'idle';
    this.best = null;
    this.bestRaw = null;
    this.destroyed = false;
    this.render();
  }

  render() {
    const ar = this.lang === 'ar';
    this.host.innerHTML = `
      <div class="romcam">
        <div class="stage romcam-stage">
          <video playsinline muted></video>
          <canvas class="overlay"></canvas>
          <div class="stage-grid"></div>
          <div class="stage-hud">
            <span class="hud-chip" data-chip>${icon('camera')} ${escapeHtml(this.test.measure)}</span>
            <span class="hud-chip" data-timer hidden></span>
          </div>
          <div class="romcam-read" data-read hidden><div class="v num" data-now>0°</div><div class="l">${ar ? 'أحسن زاوية' : 'Best'} <b data-best>-</b></div></div>
          <div class="stage-overlay" data-ov>
            <div class="max-w-md">
              <div class="romcam-ask">${escapeHtml(ar ? this.test.labelAr : this.test.label)}</div>
              <p class="opacity-80 mt-2 mb-5 text-sm">${escapeHtml(this.test.view)}. ${ar ? 'الفيديو مش بيخرج من جهازك.' : 'Video never leaves your device.'}</p>
              <div class="flex flex-wrap gap-2 justify-center">
                <button class="btn btn-tape" data-live>${icon('camera')} ${ar ? 'افتح الكاميرا' : 'Open camera'}</button>
                <button class="btn btn-ghost" data-sim-limited>${icon('play')} ${ar ? 'تجربة: حركة محدودة' : 'Demo: limited movement'}</button>
                <button class="btn btn-ghost" data-sim-normal>${icon('play')} ${ar ? 'تجربة: حركة طبيعية' : 'Demo: normal movement'}</button>
              </div>
              <div class="text-xs opacity-70 mt-3" data-err></div>
            </div>
          </div>
        </div>
      </div>`;
    preloadPose();
    this.video = this.host.querySelector('video');
    this.canvas = this.host.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.host.querySelector('[data-live]').addEventListener('click', () => this.startLive());
    this.host.querySelector('[data-sim-limited]').addEventListener('click', () => this.startSim('limited'));
    this.host.querySelector('[data-sim-normal]').addEventListener('click', () => this.startSim('normal'));
    refreshIcons(this.host);
    this.resize = () => {
      // live: the overlay uses the video's own size so the skeleton lands on the body
      if (this.mode === 'live' && this.video.videoWidth) { this.canvas.width = this.video.videoWidth; this.canvas.height = this.video.videoHeight; return; }
      const r = this.canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.max(10, r.width * dpr);
      this.canvas.height = Math.max(10, r.height * dpr);
    };
    window.addEventListener('resize', this.resize);
    requestAnimationFrame(this.resize);
  }

  setOverlay(html) {
    const ov = this.host.querySelector('[data-ov]');
    if (!ov) return;
    if (html === null) { ov.hidden = true; return; }
    ov.hidden = false;
    ov.innerHTML = html;
    refreshIcons(ov);
  }

  async startLive() {
    const errEl = this.host.querySelector('[data-err]');
    this.setOverlay('<div><div class="loader"></div><div data-load>Opening the camera</div></div>');
    const say = this.host.querySelector('[data-load]');
    try {
      if (!(await openCamera(this.video, (t) => { say.textContent = t; })) || this.destroyed) return;
      this.mode = 'live';
      this.begin();
    } catch (err) {
      if (this.destroyed) return;
      this.render();
      const e = this.host.querySelector('[data-err]');
      if (e) e.textContent = err.message;
      else if (errEl) errEl.textContent = err.message;
    }
  }

  startSim(kind) {
    const t = this.test;
    const wanted = kind === 'normal' ? Math.min(t.normal - 4, t.limitedBelow + (t.normal - t.limitedBelow) * 0.75) : t.limitedBelow * 0.72;
    this.simScale = simScaleFor(this.exerciseId, this.testId, wanted, this.side);
    this.mode = 'sim';
    this.begin();
  }

  begin() {
    this.best = null;
    this.bestRaw = null;
    this.t0 = performance.now();
    this.lastVideoTime = -1;
    this.setOverlay(null);
    this.host.querySelector('[data-read]').hidden = false;
    this.host.querySelector('[data-timer]').hidden = false;
    this.resize();
    this.loop();
  }

  loop() {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(() => this.loop());
    const ts = performance.now();
    const el = (ts - this.t0) / 1000;
    const left = Math.max(0, this.durationSec - el);
    const timer = this.host.querySelector('[data-timer]');
    if (timer) timer.textContent = `${Math.ceil(left)} s`;
    let world = null;
    let img = null;
    if (this.mode === 'live') {
      if (this.video.readyState < 2 || this.video.currentTime === this.lastVideoTime) return;
      this.lastVideoTime = this.video.currentTime;
      let res = null;
      try { res = detect(this.video, ts); } catch (err) { console.error(err); }
      img = res?.landmarks?.[0] || null;
      world = res?.worldLandmarks?.[0] || null;
    } else if (this.mode === 'sim') {
      const cyc = 3.2;
      const ph = (el % cyc) / cyc;
      const k = ph < 0.4 ? ease(ph / 0.4) : ph < 0.55 ? 1 : ph < 0.95 ? 1 - ease((ph - 0.55) / 0.4) : 0;
      world = exercisePose(this.exerciseId, k, { side: this.side, peakScale: this.simScale });
      img = projectToImage(world, { yawDeg: VIEW_YAW[this.exerciseId] || 0, aspect: this.canvas.width / this.canvas.height });
    }
    if (world && img) {
      const params = { ...EXERCISES[this.exerciseId].defaults };
      const m = measure(this.exerciseId, world, img, params, { preferredSide: this.side });
      this.draw(img, this.mode === 'sim');
      if (m.valid) {
        const v = Math.round(this.test.convert(m.angle));
        if (this.best === null || v > this.best) { this.best = v; this.bestRaw = Math.round(m.angle); }
        this.host.querySelector('[data-now]').textContent = `${Math.max(0, v)}°`;
        this.host.querySelector('[data-best]').textContent = `${Math.max(0, this.best)}°`;
        this.host.querySelector('[data-chip]').innerHTML = `${icon('scan-line')} ${escapeHtml(this.test.measure)}`;
      } else {
        this.host.querySelector('[data-chip]').textContent = m.reason || 'Step into view';
      }
    } else if (this.mode === 'live') {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      this.host.querySelector('[data-chip]').textContent = 'Step into the frame';
    }
    if (left <= 0) this.finish();
  }

  draw(lm, simulated) {
    const { ctx, canvas } = this;
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    if (simulated) { ctx.fillStyle = '#0F3D35'; ctx.fillRect(0, 0, W, H); paintPerson(ctx, lm, W, H); }
    const P = (i) => ({ x: lm[i].x * W, y: lm[i].y * H, v: lm[i].visibility ?? 1 });
    const lw = Math.max(3, W / 160);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#5FD39B';
    ctx.lineWidth = lw;
    SKELETON.forEach(([a, b]) => {
      const pa = P(a); const pb = P(b);
      if (pa.v < 0.35 || pb.v < 0.35) return;
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    });
    BODY_JOINTS.forEach((i) => {
      const p = P(i);
      if (p.v < 0.35) return;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(p.x, p.y, lw * 1.1, 0, Math.PI * 2); ctx.fill();
    });
  }

  finish() {
    if (this.mode === 'done') return;
    const usedSim = this.mode === 'sim';
    this.mode = 'done';
    cancelAnimationFrame(this.raf);
    stopCamera(this.video);
    const result = { testId: this.testId, value: this.best, rawAngle: this.bestRaw, mode: usedSim ? 'sim' : 'live' };
    if (this.onDone) this.onDone(result);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    stopCamera(this.video);
    window.removeEventListener('resize', this.resize);
  }
}

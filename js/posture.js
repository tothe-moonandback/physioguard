// Desk posture check: an 8-second camera scan of head position (ear-shoulder line vs vertical, side view) and
// shoulder level (front view). Aimed at students, office workers and gamers who sit for hours.
import { store } from './store.js';
import { SKELETON } from './biomech.js';
import { buildBody, projectToImage } from './figure.js';
import { paintPerson } from './person.js';
import { openCamera, preloadPose, detect, stopCamera } from './pose.js';
import { escapeHtml, icon, refreshIcons, fmtDateTime, toast } from './utils.js';

const SCAN_SEC = 8;
// Head-forward angle = ear-to-shoulder line measured from vertical. Ergonomic guidance treats up to ~15° as
// neutral and more than ~25° as a forward head posture that loads the neck.
const FWD_OK = 15;
const FWD_BAD = 25;

let rig = null;

export function destroyPosture() {
  if (rig) { rig.stop(); rig = null; }
}

function demoFrame(kind, aspect) {
  const w = buildBody({ armL: { abd: 8, flex: 35, elbow: 95 }, armR: { abd: 8, flex: 35, elbow: 95 } });
  const shift = kind === 'forward' ? 0.11 : 0.015;
  for (let i = 0; i <= 10; i += 1) w[i] = { ...w[i], z: w[i].z - shift, y: w[i].y + (kind === 'forward' ? 0.03 : 0) };
  return projectToImage(w, { yawDeg: -90, aspect });
}

function measureSide(img, W, H) {
  const pick = (a, b) => ((img[a].visibility ?? 1) >= (img[b].visibility ?? 1) ? a : b);
  const ear = img[pick(7, 8)];
  const sh = img[pick(11, 12)];
  if ((ear.visibility ?? 1) < 0.4 || (sh.visibility ?? 1) < 0.4) return null;
  const dx = Math.abs(ear.x - sh.x) * W;
  const dy = (sh.y - ear.y) * H;
  if (dy <= 0) return null;
  return 90 - (Math.atan2(dy, dx) * 180) / Math.PI;
}

function measureFront(img, W, H) {
  const l = img[11];
  const r = img[12];
  if ((l.visibility ?? 1) < 0.5 || (r.visibility ?? 1) < 0.5) return null;
  return Math.abs((Math.atan2((l.y - r.y) * H, (l.x - r.x) * W) * 180) / Math.PI) % 180;
}

export function renderPosture(host, patient) {
  destroyPosture();
  const hist = store.getRecords('postureChecks', patient.id);
  const last = hist[hist.length - 1];
  host.innerHTML = `
    <div class="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div>
        <div class="stage" data-stage>
          <video playsinline muted></video><canvas class="overlay"></canvas><div class="stage-grid"></div>
          <div class="stage-hud"><span class="hud-chip" data-chip>${icon('scan-line')} Side view: sit as you normally do</span><span class="hud-chip" data-timer hidden></span></div>
          <div class="romcam-read" data-read hidden><div class="v num" data-now>-</div><div class="l">Head forward</div></div>
          <div class="stage-overlay" data-ov>
            <div class="max-w-md">
              <div class="romcam-ask">Sit side-on to the camera, the way you usually work or game</div>
              <p class="opacity-80 mt-2 mb-5 text-sm">Put the laptop to your side so it sees your ear and shoulder. Don't fix your posture first, we want the real one.</p>
              <div class="flex flex-wrap gap-2 justify-center">
                <button class="btn btn-tape" data-live>${icon('camera')} Start the 8-second scan</button>
                <button class="btn btn-ghost" data-demo="forward">${icon('play')} Demo: forward head</button>
                <button class="btn btn-ghost" data-demo="good">${icon('play')} Demo: good posture</button>
              </div>
              <div class="text-xs opacity-70 mt-3" data-err></div>
            </div>
          </div>
        </div>
      </div>
      <div class="flex flex-col gap-4">
        <div class="card card-pad" data-result>
          ${last ? resultHtml(last) : `<h3 class="card-title">${icon('info')} What this checks</h3><p class="text-sm mt-2 mb-0">How far your head sits in front of your shoulders, as the angle of the ear-shoulder line from vertical. The further forward it drifts, the harder your neck muscles work to hold it up.</p>`}
        </div>
        <div class="card card-pad">
          <h3 class="card-title mb-3">${icon('lightbulb')} Quick fixes</h3>
          <ul class="cue-list">
            <li><span class="n">1</span>Raise the screen so the top is at eye level.</li>
            <li><span class="n">2</span>Chin tucks: slide your chin straight back, hold 5 s, 10 times, twice a day.</li>
            <li><span class="n">3</span>Every 30 to 45 minutes, stand up and roll your shoulders back 10 times.</li>
          </ul>
        </div>
        ${hist.length > 1 ? `<div class="card card-pad"><h3 class="card-title mb-2">${icon('history')} Past scans</h3>${hist.slice(-5).reverse().map((h) => `<div class="err-row"><span>${fmtDateTime(h.date)}</span><b class="num" style="font-size:22px;color:${h.forward > FWD_BAD ? 'var(--bad)' : h.forward > FWD_OK ? 'var(--warn)' : 'var(--ok)'}">${h.forward}°</b></div>`).join('')}</div>` : ''}
      </div>
    </div>`;
  refreshIcons(host);
  preloadPose();
  const video = host.querySelector('video');
  const canvas = host.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const ov = host.querySelector('[data-ov]');
  const resize = () => { if (video.srcObject && video.videoWidth) return; const r = canvas.getBoundingClientRect(); const d = Math.min(2, devicePixelRatio || 1); canvas.width = Math.max(10, r.width * d); canvas.height = Math.max(10, r.height * d); };
  let raf = 0;
  let stopped = false;
  rig = { stop: () => { stopped = true; cancelAnimationFrame(raf); stopCamera(video); window.removeEventListener('resize', resize); } };
  window.addEventListener('resize', resize);

  const run = (mode, demoKind) => {
    ov.hidden = true;
    host.querySelector('[data-read]').hidden = false;
    host.querySelector('[data-timer]').hidden = false;
    resize();
    // draw and measure in the video's own proportions, otherwise a wide webcam in a 4:3 stage skews the angle
    if (mode === 'live' && video.videoWidth) { canvas.width = video.videoWidth; canvas.height = video.videoHeight; }
    const samples = [];
    const shoulder = [];
    const t0 = performance.now();
    let lastT = -1;
    const loop = () => {
      if (stopped) return;
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const el = (now - t0) / 1000;
      host.querySelector('[data-timer]').textContent = `${Math.max(0, Math.ceil(SCAN_SEC - el))} s`;
      let img = null;
      if (mode === 'live') {
        if (video.readyState < 2 || video.currentTime === lastT) return;
        lastT = video.currentTime;
        try { img = detect(video, now)?.landmarks?.[0] || null; } catch (e) { console.error(e); }
      } else {
        img = demoFrame(demoKind, canvas.width / canvas.height);
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (mode === 'demo') { ctx.fillStyle = '#0F3D35'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      if (mode === 'demo' && img) paintPerson(ctx, img, canvas.width, canvas.height);
      if (img) {
        draw(ctx, img, canvas.width, canvas.height);
        const fwd = measureSide(img, canvas.width, canvas.height);
        const sl = measureFront(img, canvas.width, canvas.height);
        if (fwd !== null) { samples.push(fwd); host.querySelector('[data-now]').textContent = `${Math.round(fwd)}°`; host.querySelector('[data-chip]').innerHTML = `${icon('scan-line')} Scanning`; }
        else host.querySelector('[data-chip]').textContent = 'Turn so the camera sees your ear and shoulder';
        if (sl !== null && sl < 30) shoulder.push(Math.min(sl, 180 - sl));
        refreshIcons(host.querySelector('[data-chip]'));
      }
      if (el >= SCAN_SEC) {
        cancelAnimationFrame(raf);
        stopCamera(video);
        if (samples.length < 5) {
          ov.hidden = false;
          host.querySelector('[data-err]').textContent = "I couldn't see your ear and shoulder clearly. Try again with better light, side-on to the camera.";
          return;
        }
        samples.sort((a, b) => a - b);
        const forward = Math.round(samples[Math.floor(samples.length / 2)]);
        const rec = { patientId: patient.id, forward, shoulderTilt: shoulder.length ? Math.round(shoulder.reduce((a, b) => a + b, 0) / shoulder.length) : null, mode };
        store.addRecord('postureChecks', rec);
        toast('Posture scan saved', 'success');
      }
    };
    loop();
  };

  host.querySelector('[data-live]').addEventListener('click', async () => {
    try {
      ov.innerHTML = '<div><div class="loader"></div><div data-load>Opening the camera</div></div>';
      const say = ov.querySelector('[data-load]');
      if (!(await openCamera(video, (t) => { say.textContent = t; })) || stopped) return;
      run('live');
    } catch (err) {
      if (stopped) return;
      renderPosture(host, patient);
      const e = host.querySelector('[data-err]');
      if (e) e.textContent = err.message;
    }
  });
  host.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => run('demo', b.dataset.demo)));
}

function draw(ctx, lm, W, H) {
  ctx.strokeStyle = '#5FD39B';
  ctx.lineWidth = Math.max(3, W / 160);
  ctx.lineCap = 'round';
  SKELETON.forEach(([a, b]) => {
    if ((lm[a].visibility ?? 1) < 0.35 || (lm[b].visibility ?? 1) < 0.35) return;
    ctx.beginPath(); ctx.moveTo(lm[a].x * W, lm[a].y * H); ctx.lineTo(lm[b].x * W, lm[b].y * H); ctx.stroke();
  });
  const ear = (lm[7].visibility ?? 1) >= (lm[8].visibility ?? 1) ? lm[7] : lm[8];
  const sh = (lm[11].visibility ?? 1) >= (lm[12].visibility ?? 1) ? lm[11] : lm[12];
  ctx.strokeStyle = '#F5C518';
  ctx.setLineDash([8, 6]);
  ctx.beginPath(); ctx.moveTo(sh.x * W, sh.y * H); ctx.lineTo(ear.x * W, ear.y * H); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sh.x * W - 80, sh.y * H); ctx.lineTo(sh.x * W + 80, sh.y * H); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#F5C518';
  [ear, sh].forEach((p) => { ctx.beginPath(); ctx.arc(p.x * W, p.y * H, 7, 0, Math.PI * 2); ctx.fill(); });
}

function resultHtml(r) {
  const tone = r.forward > FWD_BAD ? 'bad' : r.forward > FWD_OK ? 'warn' : 'ok';
  const word = { bad: 'Forward head posture', warn: 'Slightly forward', ok: 'Head well aligned' }[tone];
  const tip = {
    bad: 'Your head sits well in front of your shoulders. Raise your screen, add chin tucks twice a day and take movement breaks. If you have neck pain, run a check-up or ask your PT.',
    warn: 'A little forward. Small setup changes, like raising the screen, usually fix this.',
    ok: 'Nice. Keep changing position regularly, even good posture gets tiring after an hour.',
  }[tone];
  return `<div class="text-sm muted">Last scan, ${fmtDateTime(r.date)}</div>
    <div class="flex items-end gap-3 mt-1"><div class="num" style="font-size:72px;line-height:.9;color:var(--${tone === 'ok' ? 'ok' : tone === 'warn' ? 'warn' : 'bad'})">${r.forward}°</div><div class="pb-2"><b>${escapeHtml(word)}</b><div class="text-sm muted">Neutral is ${FWD_OK}° or less</div></div></div>
    <p class="text-sm mt-3 mb-0">${escapeHtml(tip)}</p>
    ${r.shoulderTilt !== null && r.shoulderTilt !== undefined ? `<div class="text-sm mt-2 muted">Shoulder level difference: ${r.shoulderTilt}°</div>` : ''}`;
}

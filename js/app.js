// PhysioGuard bootstrap: role switcher, settings modal, sync status, view mounting.
import { store } from './store.js';
import { mountPatient, render as renderPatient, stopWorkout, isWorkoutActive, workoutNeedsConfirm } from './patient.js';
import { mountClinician, render as renderClinician } from './clinician.js';
import { mountChat, setChatVisible } from './chat.js';
import { testGeminiKey } from './chatbot.js';
import { initAutoSync, onSyncStatus, pushToCloud, pullFromCloud, testConnection, isConfigured } from './sync.js';
import { voice } from './voice.js';
import { DEFAULT_GEMINI_MODEL, APP_VERSION, SUPABASE_TABLE } from './config.js';
import { renderRail } from './nav.js';
import { mountAccount, renderHello } from './auth.js';
import { mountInstall, registerWorker, installButtons, bindInstall, isInstalled } from './install.js';
import { $, $$, escapeHtml, icon, refreshIcons, openModal, toast, confirmDialog, downloadFile, scrollToTop, lockZoom } from './utils.js';

function boot() {
  store.init();
  mountPatient($('#view-patient'));
  mountClinician($('#view-clinician'));
  mountChat();
  initAutoSync();
  bindNav();
  applyRole(store.ui.role, false);
  updateBadge();
  mountAccount($('#account-slot'));
  mountInstall();
  registerWorker();
  lockZoom();
  const md = $('#mast-date');
  if (md) md.textContent = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  store.subscribe((reason) => {
    updateBadge();
    renderHello();
    if (reason !== 'nav') renderRail(pickSection);
    if (reason === 'alert' && store.ui.role === 'clinician') {
      const latest = store.state.alerts[0];
      if (latest && latest.status === 'open' && Date.now() - new Date(latest.createdAt).getTime() < 5000) {
        toast(`New red-flag alert: ${store.getPatient(latest.patientId)?.name || ''}`, 'error', 5000);
      }
    }
  });
  onSyncStatus(renderSyncPill);
  window.addEventListener('pg:set-role', (e) => applyRole(e.detail));
  window.addEventListener('pg:go', (e) => {
    const { role, section } = e.detail || {};
    if (role && role !== store.ui.role) { store.setSection(role, section); applyRole(role, true); } else if (section) pickSection(section);
  });
  refreshIcons();
  window.__PG_BOOTED = true;
  if (!window.Chart) toast('Chart.js failed to load (offline?). Charts are disabled until you reconnect.', 'warning', 7000);
}

async function applyRole(role, confirmLeave = true) {
  if (role === store.ui.role && $('#view-' + role).hidden === false && confirmLeave) return;
  if (role !== 'patient' && isWorkoutActive()) {
    if (confirmLeave && workoutNeedsConfirm()) {
      const ok = await confirmDialog({ title: 'Leave the active workout?', message: 'Switching portals ends the current camera session without saving it.', confirmText: 'Switch portal', danger: true });
      if (!ok) return;
    }
    stopWorkout();
  }
  store.setRole(role);
  renderRail(pickSection);
  $('#view-patient').hidden = role !== 'patient';
  $('#view-clinician').hidden = role !== 'clinician';
  $$('.role-switch button').forEach((b) => b.classList.toggle('active', b.dataset.role === role));
  setChatVisible(role === 'patient');
  if (role === 'patient') renderPatient();
  else renderClinician();
  scrollToTop();
}

async function pickSection(id) {
  const role = store.ui.role;
  if (role === 'patient' && isWorkoutActive()) {
    if (workoutNeedsConfirm()) {
      const ok = await confirmDialog({ title: 'Leave the active workout?', message: 'Moving to another section ends the current camera session without saving it.', confirmText: 'Leave workout', danger: true });
      if (!ok) return;
    }
    stopWorkout();
  }
  store.setSection(role, id);
  renderRail(pickSection);
  if (role === 'patient') renderPatient();
  else renderClinician();
  scrollToTop();
}

function bindNav() {
  $$('.role-switch button').forEach((b) => b.addEventListener('click', () => applyRole(b.dataset.role)));
  $('#btn-settings').addEventListener('click', openSettings);
  const tb = $('#btn-theme');
  if (tb) {
    syncThemeButton();
    tb.addEventListener('click', () => {
      const light = document.documentElement.getAttribute('data-theme') !== 'light';
      if (light) document.documentElement.setAttribute('data-theme', 'light'); else document.documentElement.removeAttribute('data-theme');
      try { localStorage.setItem('pg-theme', light ? 'light' : 'dark'); } catch (e) { /* private mode: theme just won't persist */ }
      syncThemeButton();
      // canvases and charts read colours when they draw, so redraw the current section
      if (store.ui.role === 'patient') renderPatient(); else renderClinician();
    });
  }
}

function syncThemeButton() {
  const light = document.documentElement.getAttribute('data-theme') === 'light';
  const tb = $('#btn-theme');
  tb.querySelector('.theme-label').textContent = light ? 'Dark mode' : 'Light mode';
  tb.setAttribute('aria-label', light ? 'Switch to dark mode' : 'Switch to light mode');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', light ? '#E7ECE5' : '#0A1A16');
}

function updateBadge() {
  const n = store.getAlerts({ status: 'open' }).filter((a) => a.type !== 'screening').length + store.getRecords('screenings').filter((x) => x.status === 'new').length;
  const b = $('#nav-alert-badge');
  b.hidden = n === 0;
  b.textContent = n;
}

function renderSyncPill(status) {
  const pill = $('#sync-pill');
  if (!pill) return;
  const configured = isConfigured();
  const dotCls = !configured ? 'ok' : status.ok === false ? 'err' : status.ok ? 'ok' : '';
  const txt = !configured ? 'Local storage' : status.ok === false ? 'Sync error' : store.settings.supabaseAutoSync ? 'Supabase live sync' : 'Supabase ready';
  pill.innerHTML = `<span class="dot ${dotCls}"></span><span class="txt">${txt}</span>`;
  pill.title = configured ? status.message : 'All data is saved in this browser (localStorage)';
}

function openSettings() {
  const s = store.settings;
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="flex flex-col gap-6">
      ${isInstalled() ? '' : `<section data-getapp class="flex items-center justify-between gap-3 flex-wrap"><div><div class="font-bold">Download the app</div><div class="text-xs muted">Puts PhysioGuard on your home screen.</div></div>${installButtons()}</section>`}
      <section>
        <div class="flex items-center gap-2 mb-3"><div class="kpi-icon" style="background:var(--blue-50);color:var(--blue-ink);width:32px;height:32px">${icon('sparkles')}</div><div><div class="font-bold">Google Gemini (chatbot)</div><div class="text-xs muted">Optional. Without a key the built-in offline clinical engine answers.</div></div></div>
        <div class="grid gap-3 md:grid-cols-[1fr_200px]">
          <div class="field"><label class="label">API key</label><div class="input-group"><input class="input" type="password" data-gkey autocomplete="off" placeholder="AIza…" value="${escapeHtml(s.geminiKey)}" /><button class="icon-btn" type="button" data-show title="Show / hide">${icon('eye')}</button></div><div class="hint">Get one free at aistudio.google.com/apikey. Stored only in this browser, never synced.</div></div>
          <div class="field"><label class="label">Model</label><input class="input" data-gmodel value="${escapeHtml(s.geminiModel || DEFAULT_GEMINI_MODEL)}" /></div>
        </div>
        <button class="btn btn-ghost btn-sm mt-3" data-test-gemini>${icon('plug-zap')} Test Gemini connection</button>
      </section>
      <section>
        <div class="flex items-center gap-2 mb-3"><div class="kpi-icon" style="background:var(--green-50);color:var(--green-ink);width:32px;height:32px">${icon('database')}</div><div><div class="font-bold">Supabase cloud sync</div><div class="text-xs muted">Optional. Share one clinic workspace across laptops/phones. Table: <span class="kbd">${SUPABASE_TABLE}</span> (SQL in README).</div></div></div>
        <div class="grid gap-3 md:grid-cols-2">
          <div class="field"><label class="label">Project URL</label><input class="input" data-surl placeholder="https://xxxx.supabase.co" value="${escapeHtml(s.supabaseUrl)}" /></div>
          <div class="field"><label class="label">Anon public key</label><input class="input" type="password" data-skey autocomplete="off" placeholder="eyJhbGciOi…" value="${escapeHtml(s.supabaseKey)}" /></div>
          <div class="field"><label class="label">Workspace id</label><input class="input" data-sws value="${escapeHtml(s.supabaseWorkspace)}" /><div class="hint">Devices with the same id share data.</div></div>
          <div class="field justify-end"><label class="check"><input type="checkbox" data-sauto ${s.supabaseAutoSync ? 'checked' : ''} /> Auto-sync every change</label></div>
        </div>
        <div class="flex flex-wrap gap-2 mt-3">
          <button class="btn btn-ghost btn-sm" data-test-sb>${icon('plug-zap')} Test</button>
          <button class="btn btn-ghost btn-sm" data-push>${icon('upload-cloud')} Send this device to the cloud</button>
          <button class="btn btn-ghost btn-sm" data-pull>${icon('download-cloud')} Load from the cloud</button>
        </div>
        <div class="info-banner mt-3">${icon('shield-alert', 'mt-0.5')}<div>Demo only: the anon key + open RLS policy in the README is fine for class, but never store real patient data this way. Real deployments need Supabase Auth and per-clinician row-level security.</div></div>
      </section>
      <section>
        <div class="flex items-center gap-2 mb-3"><div class="kpi-icon" style="background:var(--pine-50);color:var(--pine-3);width:32px;height:32px">${icon('audio-lines')}</div><div><div class="font-bold">Voice coach & pose model</div><div class="text-xs muted">${voice.supported ? 'Web Speech API available' : 'Speech synthesis not supported in this browser'}</div></div></div>
        <div class="grid gap-3 md:grid-cols-3">
          <label class="check"><input type="checkbox" data-voice ${s.voiceEnabled ? 'checked' : ''} /> Voice cues enabled</label>
          <div class="field"><label class="label">Coach language</label><select class="select" data-vlang><option value="en" ${s.voiceLang !== 'ar' ? 'selected' : ''}>English</option><option value="ar" ${s.voiceLang === 'ar' ? 'selected' : ''}>العربية (Egyptian)</option></select></div>
          <div class="field"><label class="label">Pose model</label><select class="select" data-pmodel><option value="lite" ${s.poseModel !== 'full' ? 'selected' : ''}>Lite (fast, laptops)</option><option value="full" ${s.poseModel === 'full' ? 'selected' : ''}>Full (more accurate)</option></select></div>
        </div>
        <button class="btn btn-ghost btn-sm mt-3" data-test-voice>${icon('volume-2')} Test voice</button>
      </section>
      <section>
        <div class="flex items-center gap-2 mb-3"><div class="kpi-icon" style="background:var(--red-50);color:var(--red-ink);width:32px;height:32px">${icon('hard-drive')}</div><div><div class="font-bold">Data</div><div class="text-xs muted">${store.getPatients().length} patients, ${store.state.sessions.length} sessions, ${store.state.alerts.length} alerts. Version ${APP_VERSION}</div></div></div>
        <div class="flex flex-wrap gap-2">
          <button class="btn btn-ghost btn-sm" data-export-json>${icon('file-json')} Export backup (JSON)</button>
          <label class="btn btn-ghost btn-sm">${icon('file-up')} Import backup<input type="file" accept="application/json" hidden data-import-json /></label>
          <button class="btn btn-soft-danger btn-sm" data-reset>${icon('rotate-ccw')} Reset demo data</button>
        </div>
      </section>
    </div>`;
  const footer = document.createElement('div');
  footer.className = 'flex justify-end gap-2 w-full';
  footer.innerHTML = `<button class="btn btn-ghost" data-modal-close>Close</button><button class="btn btn-primary" data-save>${icon('save')} Save settings</button>`;
  const m = openModal({ title: `${icon('settings-2')} Settings`, body, footer, size: 'lg' });
  footer.querySelector('[data-modal-close]').addEventListener('click', m.close);
  bindInstall(body);

  const read = () => ({
    geminiKey: body.querySelector('[data-gkey]').value.trim(),
    geminiModel: body.querySelector('[data-gmodel]').value.trim() || DEFAULT_GEMINI_MODEL,
    supabaseUrl: body.querySelector('[data-surl]').value.trim(),
    supabaseKey: body.querySelector('[data-skey]').value.trim(),
    supabaseWorkspace: body.querySelector('[data-sws]').value.trim() || 'msa-pt-clinic',
    supabaseAutoSync: body.querySelector('[data-sauto]').checked,
    voiceEnabled: body.querySelector('[data-voice]').checked,
    voiceLang: body.querySelector('[data-vlang]').value,
    poseModel: body.querySelector('[data-pmodel]').value,
  });
  const withBusy = async (btn, fn) => {
    btn.disabled = true;
    try { await fn(); } catch (err) { toast(err.message, 'error', 6000); } finally { btn.disabled = false; }
  };
  body.querySelector('[data-show]').addEventListener('click', () => {
    const i = body.querySelector('[data-gkey]');
    i.type = i.type === 'password' ? 'text' : 'password';
  });
  body.querySelector('[data-test-gemini]').addEventListener('click', (e) => withBusy(e.currentTarget, async () => {
    const { geminiKey, geminiModel } = read();
    if (!geminiKey) throw new Error('Paste a Gemini API key first');
    await testGeminiKey(geminiKey, geminiModel);
    toast(`Gemini ${geminiModel} is working`, 'success');
  }));
  body.querySelector('[data-test-sb]').addEventListener('click', (e) => withBusy(e.currentTarget, async () => {
    store.saveSettings(read());
    await testConnection();
    toast('Supabase connection OK', 'success');
  }));
  body.querySelector('[data-push]').addEventListener('click', (e) => withBusy(e.currentTarget, async () => { store.saveSettings(read()); await pushToCloud(); }));
  body.querySelector('[data-pull]').addEventListener('click', (e) => withBusy(e.currentTarget, async () => {
    store.saveSettings(read());
    if (await confirmDialog({ title: 'Replace local data?', message: 'Pulling overwrites the data in this browser with the cloud copy.', confirmText: 'Pull from cloud' })) await pullFromCloud();
  }));
  body.querySelector('[data-test-voice]').addEventListener('click', () => {
    const { voiceLang } = read();
    if (!voice.supported) { toast('Speech synthesis is not supported in this browser', 'warning'); return; }
    const was = store.settings.voiceEnabled;
    store.saveSettings({ voiceEnabled: true });
    voice.say(voiceLang === 'ar' ? 'عدة ممتازة، فاضل أربعة' : 'Great rep, 4 left. Keep your torso upright.', { priority: 'high', key: `test${Date.now()}`, lang: voiceLang });
    store.saveSettings({ voiceEnabled: was });
  });
  body.querySelector('[data-export-json]').addEventListener('click', () => {
    downloadFile(`physioguard_backup_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(store.state, null, 2), 'application/json');
  });
  body.querySelector('[data-import-json]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.patients) || !Array.isArray(data.sessions)) throw new Error('Not a PhysioGuard backup file');
      ['painLogs', 'alerts', 'evalPose', 'evalChat'].forEach((k) => { if (!Array.isArray(data[k])) data[k] = []; });
      if (!data.chats || typeof data.chats !== 'object') data.chats = {};
      store.replaceState(data, 'replace');
      toast('Backup imported', 'success');
      m.close();
    } catch (err) {
      toast(`Import failed: ${err.message}`, 'error');
    }
  });
  body.querySelector('[data-reset]').addEventListener('click', async () => {
    if (await confirmDialog({ title: 'Reset demo data?', message: 'All patients, sessions, alerts, chats and evaluation trials are replaced with the fresh demo dataset. API keys are kept.', confirmText: 'Reset everything', danger: true })) {
      stopWorkout();
      store.resetDemo();
      toast('Demo data restored', 'success');
      m.close();
      applyRole(store.ui.role, false);
    }
  });
  footer.querySelector('[data-save]').addEventListener('click', () => {
    store.saveSettings(read());
    toast('Settings saved', 'success');
    m.close();
    if (store.settings.supabaseAutoSync && isConfigured()) pushToCloud({ silent: true }).catch(() => {});
    if (store.ui.role === 'patient' && !isWorkoutActive()) renderPatient();
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();

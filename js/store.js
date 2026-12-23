// Data Layer: single source of truth persisted in localStorage, with pub/sub + cross-tab sync.
import { STORAGE_KEY, SETTINGS_KEY, DEFAULT_SETTINGS } from './config.js';
import { uid } from './utils.js';
import { buildSeedState, demoPictures, renameOldDemo } from './seed.js';

// Before a check-up a visitor has no patient record. What they save is kept under GUEST_ID and moves to their
// record when the check-up creates one. SAMPLE_ID is a read-only example: it is built in memory, never saved.
export const GUEST_ID = 'guest';
export const SAMPLE_ID = 'pt_sample';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

class Store {
  constructor() {
    this.listeners = new Set();
    this.state = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.ui = { role: 'patient', activePatientId: null, section: { patient: 'today', clinician: 'overview' }, onboarded: false };
  }

  init() {
    this.settings = this._loadSettings();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        this.state = JSON.parse(raw);
      } catch {
        this.state = null;
      }
    }
    if (!this.state || !Array.isArray(this.state.patients)) {
      this.state = buildSeedState();
      this._persist();
    }
    this._migrate();
    const ui = this.state.ui || {};
    this.ui.role = ui.role || 'patient';
    this.ui.activePatientId = ui.activePatientId && this.getPatient(ui.activePatientId) ? ui.activePatientId : this.state.patients[0]?.id;
    this.ui.section = { patient: 'today', clinician: 'overview', ...(ui.section || {}) };
    this.ui.onboarded = !!ui.onboarded;
    // First open: new visitors land on the symptom check-up, not on a demo patient's plan
    if (!this.ui.onboarded) { this.ui.role = 'patient'; this.ui.section.patient = 'checkup'; }

    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          this.state = JSON.parse(e.newValue);
          this._migrate();
          this._emit('external');
        } catch { /* ignore malformed */ }
      }
      if (e.key === SETTINGS_KEY) {
        this.settings = this._loadSettings();
        this._emit('settings');
      }
    });
  }

  _loadSettings() {
    try {
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  saveSettings(patch) {
    this.settings = { ...this.settings, ...patch };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
    this._emit('settings');
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(reason) {
    this.listeners.forEach((fn) => {
      try { fn(reason); } catch (err) { console.error('[store listener]', err); }
    });
  }

  _persist() {
    this.state.updatedAt = new Date().toISOString();
    this.state.ui = { ...this.ui };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.error('localStorage write failed', err);
    }
  }

  commit(reason = 'change') {
    this._persist();
    this._emit(reason);
  }

  /** The example patient's records for SAMPLE_ID, otherwise the real saved state. */
  _src(patientId) {
    if (patientId !== SAMPLE_ID) return this.state;
    if (!this._sample) this._sample = JSON.parse(JSON.stringify(buildSeedState()).replaceAll('pt_omar', SAMPLE_ID));
    return this._sample;
  }

  get samplePatient() {
    return this._src(SAMPLE_ID).patients.find((p) => p.id === SAMPLE_ID);
  }

  /** Moves what a visitor saved before their check-up to their new patient record. */
  adoptGuest(patientId) {
    ['painMaps', 'painLogs', 'proms', 'postureChecks', 'bodyScans', 'snapshots'].forEach((k) => (this.state[k] || []).forEach((r) => { if (r.patientId === GUEST_ID) r.patientId = patientId; }));
    if (this.state.lessons[GUEST_ID]) {
      this.state.lessons[patientId] = { ...this.state.lessons[GUEST_ID], ...(this.state.lessons[patientId] || {}) };
      delete this.state.lessons[GUEST_ID];
    }
    this.commit('patient');
  }

  /** Adds collections introduced after v1 so older saved data keeps working. */
  _migrate() {
    const st = this.state;
    renameOldDemo(st);
    ['painLogs', 'alerts', 'evalPose', 'evalChat', 'screenings', 'painMaps', 'proms', 'gonioTrials', 'caseAttempts', 'postureChecks', 'practicals'].forEach((k) => { if (!Array.isArray(st[k])) st[k] = []; });
    // v3: saved demo workspaces get the demo pictures too; real accounts start empty
    ['snapshots', 'bodyScans'].forEach((k) => { if (!Array.isArray(st[k])) st[k] = demoPictures(st)[k]; });
    ['chats', 'lessons'].forEach((k) => { if (!st[k] || typeof st[k] !== 'object' || Array.isArray(st[k])) st[k] = {}; });
  }

  replaceState(next, reason = 'replace') {
    this.state = next;
    this._migrate();
    if (!this.getPatient(this.ui.activePatientId)) this.ui.activePatientId = next.patients[0]?.id;
    this.commit(reason);
  }

  resetDemo() {
    this.state = buildSeedState();
    this._migrate();
    this.ui.activePatientId = this.state.patients[0].id;
    this.commit('reset');
  }

  // ---------- UI prefs ----------
  setRole(role) {
    this.ui.role = role;
    this._persist();
    this._emit('ui');
  }

  setSection(role, section) {
    this.ui.section = { ...this.ui.section, [role]: section };
    this._persist();
    this._emit('nav');
  }

  setOnboarded(v = true) {
    this.ui.onboarded = v;
    this._persist();
  }

  // ---------- Generic per-patient records (screenings, pain maps, questionnaires, trainer logs) ----------
  addRecord(kind, rec) {
    const r = { id: uid(kind.slice(0, 3)), date: new Date().toISOString(), ...rec };
    this.state[kind].push(r);
    this.commit(kind);
    return r;
  }

  getRecords(kind, patientId) {
    return (this._src(patientId)[kind] || [])
      .filter((r) => !patientId || r.patientId === patientId)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  updateRecord(kind, id, patch) {
    const r = (this.state[kind] || []).find((x) => x.id === id);
    if (!r) return null;
    Object.assign(r, patch);
    this.commit(kind);
    return r;
  }

  getLessons(patientId) {
    return this._src(patientId).lessons[patientId] || {};
  }

  setLesson(patientId, lessonId, patch) {
    const all = this.state.lessons[patientId] || (this.state.lessons[patientId] = {});
    all[lessonId] = { ...(all[lessonId] || {}), ...patch, ts: new Date().toISOString() };
    this.commit('lessons');
  }

  setActivePatient(id) {
    this.ui.activePatientId = id;
    this._persist();
    this._emit('ui');
  }

  get activePatient() {
    return this.getPatient(this.ui.activePatientId);
  }

  // ---------- Patients ----------
  getPatients() {
    return this.state.patients;
  }

  getPatient(id) {
    return (id === SAMPLE_ID ? [this.samplePatient] : this.state.patients).find((p) => p.id === id) || null;
  }

  getPatientByCode(code) {
    const c = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
    return this.state.patients.find((p) => p.code.toUpperCase() === c || p.code.toUpperCase().replace('-', '') === c) || null;
  }

  generateCode() {
    let code;
    do {
      let s = '';
      const rnd = crypto.getRandomValues(new Uint32Array(4));
      for (let i = 0; i < 4; i += 1) s += CODE_CHARS[rnd[i] % CODE_CHARS.length];
      code = `MSA-${s}`;
    } while (this.state.patients.some((p) => p.code === code));
    return code;
  }

  upsertPatient(data) {
    const existing = data.id ? this.getPatient(data.id) : null;
    if (existing) {
      Object.assign(existing, data, { updatedAt: new Date().toISOString() });
      this.commit('patient');
      return existing;
    }
    const clean = Object.fromEntries(Object.entries(data).filter(([, val]) => val !== undefined && val !== null && val !== ''));
    const p = {
      id: uid('pt'),
      code: this.generateCode(),
      createdAt: new Date().toISOString(),
      ...clean,
    };
    this.state.patients.push(p);
    this.commit('patient');
    return p;
  }

  regenerateCode(patientId) {
    const p = this.getPatient(patientId);
    if (!p) return null;
    p.code = this.generateCode();
    this.commit('patient');
    return p.code;
  }

  // ---------- Sessions & pain ----------
  getSessions(patientId) {
    return this._src(patientId).sessions
      .filter((s) => !patientId || s.patientId === patientId)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  addSession(session) {
    const s = { id: uid('ses'), date: new Date().toISOString(), ...session };
    this.state.sessions.push(s);
    this.commit('session');
    return s;
  }

  addPainLog(entry) {
    const e = { id: uid('pain'), date: new Date().toISOString(), ...entry };
    this.state.painLogs.push(e);
    this.commit('pain');
    return e;
  }

  getPainLogs(patientId) {
    return this._src(patientId).painLogs
      .filter((l) => !patientId || l.patientId === patientId)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  // ---------- Alerts ----------
  addAlert(alert) {
    const a = {
      id: uid('alert'),
      createdAt: new Date().toISOString(),
      status: 'open',
      severity: 'high',
      ...alert,
    };
    this.state.alerts.unshift(a);
    this.commit('alert');
    return a;
  }

  getAlerts({ status, patientId } = {}) {
    return this.state.alerts
      .filter((a) => (!status || status === 'all' || a.status === status) && (!patientId || a.patientId === patientId))
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
  }

  resolveAlert(id, note = '', reviewer = '') {
    const a = this.state.alerts.find((x) => x.id === id);
    if (!a) return;
    a.status = 'reviewed';
    a.reviewedAt = new Date().toISOString();
    a.reviewNote = note;
    a.reviewer = reviewer;
    this.commit('alert');
  }

  reopenAlert(id) {
    const a = this.state.alerts.find((x) => x.id === id);
    if (!a) return;
    a.status = 'open';
    delete a.reviewedAt;
    this.commit('alert');
  }

  // ---------- Chat ----------
  getChat(patientId) {
    return this.state.chats[patientId] || [];
  }

  appendChat(patientId, msg) {
    if (!this.state.chats[patientId]) this.state.chats[patientId] = [];
    const m = { id: uid('msg'), ts: new Date().toISOString(), ...msg };
    this.state.chats[patientId].push(m);
    if (this.state.chats[patientId].length > 200) this.state.chats[patientId].splice(0, 50);
    this.commit('chat');
    return m;
  }

  clearChat(patientId) {
    this.state.chats[patientId] = [];
    this.commit('chat');
  }

  // ---------- Evaluation logger ----------
  addPoseTrial(t) {
    const row = { id: uid('pt'), ts: new Date().toISOString(), ...t };
    this.state.evalPose.push(row);
    this.commit('eval');
    return row;
  }

  addChatTrial(t) {
    const row = { id: uid('ct'), ts: new Date().toISOString(), ...t };
    this.state.evalChat.push(row);
    this.commit('eval');
    return row;
  }

  deleteTrial(kind, id) {
    const key = kind === 'pose' ? 'evalPose' : 'evalChat';
    this.state[key] = this.state[key].filter((r) => r.id !== id);
    this.commit('eval');
  }

  clearTrials(kind) {
    const key = kind === 'pose' ? 'evalPose' : 'evalChat';
    this.state[key] = [];
    this.commit('eval');
  }

  setLastRepPrediction(pred) {
    this.state.lastRepPrediction = { ...pred, ts: new Date().toISOString() };
    this._persist();
  }
}

export const store = new Store();

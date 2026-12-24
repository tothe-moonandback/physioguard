// Accounts with Supabase Auth (Google or email + password) over the REST API, no SDK.
// Each patient account keeps its own data in table physioguard_users (one JSONB doc per user, row-level
// security: only the owner and clinic staff can read it). Staff accounts are listed in physioguard_staff
// and can load every patient account into the clinic dashboard. Without Supabase settings the app runs
// in guest mode on this device only.
import { store, GUEST_ID } from './store.js';
import { STORAGE_KEY, PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_ANON_KEY } from './config.js';
import { buildSeedState } from './seed.js';
import { escapeHtml, icon, refreshIcons, toast, openModal, confirmDialog, scrollToTop } from './utils.js';

const AUTH_KEY = 'physioguard.auth.v1';
const GUEST_KEY = 'physioguard.guest.v1';
export const USERS_TABLE = 'physioguard_users';
export const STAFF_TABLE = 'physioguard_staff';

let session = null; // { access_token, refresh_token, expires_at, user: { id, email, name, avatar } , staff }
let slot = null;
let pushTimer = null;
const ownerHashes = new Map();

function cfg() {
  const supabaseUrl = store.settings.supabaseUrl || PUBLIC_SUPABASE_URL;
  const supabaseKey = store.settings.supabaseKey || PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseKey) return null;
  return { base: supabaseUrl.replace(/\/+$/, ''), key: supabaseKey.trim() };
}

export function authConfigured() {
  return !!cfg();
}

export function currentUser() {
  return session?.user || null;
}

export function isStaff() {
  return !!session?.staff;
}

function save() {
  if (session) localStorage.setItem(AUTH_KEY, JSON.stringify(session));
  else localStorage.removeItem(AUTH_KEY);
}

async function api(path, { method = 'GET', body, token, headers = {} } = {}) {
  const c = cfg();
  if (!c) throw new Error('Supabase is not configured');
  const res = await fetch(`${c.base}${path}`, {
    method,
    headers: { apikey: c.key, Authorization: `Bearer ${token || c.key}`, 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const txt = await res.text();
  let data = null;
  try { data = txt ? JSON.parse(txt) : null; } catch { data = txt; }
  if (!res.ok) {
    const msg = data?.error_description || data?.msg || data?.message || data?.error || `HTTP ${res.status}`;
    throw new Error(typeof msg === 'string' ? msg : `HTTP ${res.status}`);
  }
  return data;
}

function userFrom(u) {
  const md = u.user_metadata || {};
  return { id: u.id, email: u.email, name: md.full_name || md.name || (u.email || '').split('@')[0], avatar: md.avatar_url || md.picture || '' };
}

async function token() {
  if (!session) return null;
  if (Date.now() / 1000 > (session.expires_at || 0) - 60) {
    try {
      const d = await api('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } });
      session = { ...session, access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (d.expires_in || 3600) };
      save();
    } catch (err) {
      console.warn('Session refresh failed', err);
      await signOut({ quiet: true });
      toast('Your session expired. Please sign in again.', 'warning');
      return null;
    }
  }
  return session.access_token;
}

async function startSession(d) {
  const u = d.user || (await api('/auth/v1/user', { token: d.access_token }));
  session = { access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (Number(d.expires_in) || 3600), user: userFrom(u), staff: false };
  try {
    const rows = await api(`/rest/v1/${STAFF_TABLE}?user_id=eq.${session.user.id}&select=user_id,name`, { token: session.access_token });
    session.staff = Array.isArray(rows) && rows.length > 0;
    if (session.staff && rows[0].name) session.user.name = rows[0].name;
  } catch { session.staff = false; }
  save();
  await loadUserData();
}

/** Called once at boot: picks up an OAuth redirect (#access_token=...) or a saved session. */
export async function initAuth() {
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (h.get('access_token') && cfg()) {
    history.replaceState(null, '', location.pathname + location.search);
    try {
      await startSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token'), expires_in: h.get('expires_in') });
      toast(`Signed in as ${session.user.name}`, 'success');
    } catch (err) {
      toast(`Sign-in failed: ${err.message}`, 'error', 6000);
    }
  } else if (h.get('error_description')) {
    history.replaceState(null, '', location.pathname + location.search);
    toast(`Sign-in failed: ${h.get('error_description')}`, 'error', 6000);
  } else {
    try { session = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch { session = null; }
    if (session && cfg()) {
      const t = await token();
      if (t) { try { await loadUserData(); } catch (err) { console.warn(err); } }
    }
  }
  renderSlot();
  store.subscribe((reason) => {
    if (!session || ['ui', 'nav', 'settings', 'cloud', 'external', 'replace'].includes(reason)) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => pushUserData().catch((err) => console.warn('Account sync failed', err)), 1200);
  });
}

// ---------- data per account ----------
function emptyState() {
  const s = buildSeedState();
  return { ...s, patients: [], sessions: [], painLogs: [], alerts: [], chats: {}, evalPose: [], evalChat: [], screenings: [], painMaps: [], proms: [], lessons: {}, gonioTrials: [], caseAttempts: [], postureChecks: [], practicals: [], snapshots: [], bodyScans: [], ui: { role: 'patient', onboarded: false, section: { patient: 'checkup', clinician: 'overview' } } };
}

/** Patient's records only (everything keyed to their patient ids). */
function docFor(state, ownerId, strict = false) {
  // strict: staff writing back a patient's account must never include the clinic's own local patients
  const ids = new Set(state.patients.filter((p) => (strict ? p.ownerId : p.ownerId || ownerId) === ownerId).map((p) => p.id));
  // a signed-in visitor who has not done a check-up yet: keep what they saved so far
  if (!strict) ids.add(GUEST_ID);
  const by = (arr) => (arr || []).filter((r) => ids.has(r.patientId));
  const keyed = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => ids.has(k)));
  return {
    version: 2,
    patients: state.patients.filter((p) => ids.has(p.id)).map((p) => ({ ...p, ownerId })),
    sessions: by(state.sessions), painLogs: by(state.painLogs), alerts: by(state.alerts), screenings: by(state.screenings),
    painMaps: by(state.painMaps), proms: by(state.proms), postureChecks: by(state.postureChecks), snapshots: by(state.snapshots), bodyScans: by(state.bodyScans),
    chats: keyed(state.chats), lessons: keyed(state.lessons),
  };
}

async function loadUserData() {
  const t = await token();
  if (!t) return;
  if (!localStorage.getItem(GUEST_KEY)) localStorage.setItem(GUEST_KEY, localStorage.getItem(STORAGE_KEY) || '');
  if (session.staff) {
    // Staff keep the local clinic workspace and pull every patient account into it.
    await pullAllPatients({ quiet: true });
    return;
  }
  const rows = await api(`/rest/v1/${USERS_TABLE}?user_id=eq.${session.user.id}&select=doc`, { token: t });
  const base = emptyState();
  if (rows.length && rows[0].doc) {
    const d = rows[0].doc;
    Object.assign(base, d);
    base.ui = { ...base.ui, onboarded: (d.patients || []).length > 0, role: 'patient', activePatientId: d.patients?.[0]?.id, section: { patient: (d.patients || []).length ? 'today' : 'checkup', clinician: 'overview' } };
  }
  store.state = base;
  store.ui = { ...store.ui, ...base.ui };
  store.replaceState(base, 'replace');
  window.dispatchEvent(new CustomEvent('pg:set-role', { detail: 'patient' }));
}

async function pushUserData() {
  const t = await token();
  if (!t) return;
  if (session.staff) {
    // write back changes staff made to patient accounts (assignments, programs, alert reviews)
    const owners = new Set(store.state.patients.map((p) => p.ownerId).filter(Boolean));
    for (const owner of owners) {
      const doc = docFor(store.state, owner, true);
      const hash = JSON.stringify(doc);
      if (ownerHashes.get(owner) === hash) continue;
      await api(`/rest/v1/${USERS_TABLE}?user_id=eq.${owner}`, { method: 'PATCH', token: t, body: { doc, updated_at: new Date().toISOString() }, headers: { Prefer: 'return=minimal' } });
      ownerHashes.set(owner, hash);
    }
    return;
  }
  const doc = docFor(store.state, session.user.id);
  await api(`/rest/v1/${USERS_TABLE}?on_conflict=user_id`, { method: 'POST', token: t, body: [{ user_id: session.user.id, doc, updated_at: new Date().toISOString() }], headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
}

/** Staff: merge every patient account into the clinic dashboard. */
export async function pullAllPatients({ quiet = false } = {}) {
  const t = await token();
  if (!t || !session.staff) throw new Error('Only clinic staff accounts can load patient accounts');
  const rows = await api(`/rest/v1/${USERS_TABLE}?select=user_id,doc,updated_at`, { token: t });
  const st = store.state;
  let added = 0;
  rows.forEach(({ user_id: owner, doc }) => {
    if (!doc || !Array.isArray(doc.patients)) return;
    const ids = new Set(doc.patients.map((p) => p.id));
    st.patients = st.patients.filter((p) => !ids.has(p.id)).concat(doc.patients.map((p) => ({ ...p, ownerId: owner })));
    ['sessions', 'painLogs', 'alerts', 'screenings', 'painMaps', 'proms', 'postureChecks', 'snapshots', 'bodyScans'].forEach((k) => {
      st[k] = (st[k] || []).filter((r) => !ids.has(r.patientId)).concat((doc[k] || []).filter((r) => ids.has(r.patientId)));
    });
    ['chats', 'lessons'].forEach((k) => { st[k] = { ...(st[k] || {}), ...(doc[k] || {}) }; });
    ownerHashes.set(owner, JSON.stringify(docFor(st, owner, true)));
    added += doc.patients.length;
  });
  st.alerts.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  store.commit('cloud');
  if (!quiet) toast(`Loaded ${added} patient${added === 1 ? '' : 's'} from ${rows.length} account${rows.length === 1 ? '' : 's'}`, 'success');
  return added;
}

// ---------- sign in / out ----------
export function signInWithGoogle() {
  const c = cfg();
  if (!c) { toast('Add your Supabase project in Settings first', 'warning'); return; }
  if (!location.protocol.startsWith('http')) { toast('Google sign-in needs the app on localhost or a website, not a double-clicked file', 'warning', 6000); return; }
  const redirect = location.origin + location.pathname;
  location.href = `${c.base}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirect)}`;
}

export async function signInWithEmail(email, password) {
  const d = await api('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } });
  await startSession(d);
}

export async function signUpWithEmail(email, password, name) {
  const d = await api('/auth/v1/signup', { method: 'POST', body: { email, password, data: { full_name: name } } });
  if (d.access_token) { await startSession(d); return 'signed_in'; }
  return 'confirm_email';
}

export async function signOut({ quiet = false } = {}) {
  const t = session?.access_token;
  try { if (t && cfg()) await api('/auth/v1/logout', { method: 'POST', token: t }); } catch { /* token may already be invalid */ }
  session = null;
  save();
  ownerHashes.clear();
  const guest = localStorage.getItem(GUEST_KEY);
  localStorage.removeItem(GUEST_KEY);
  let next = null;
  try { next = guest ? JSON.parse(guest) : null; } catch { next = null; }
  if (!next || !Array.isArray(next.patients)) next = buildSeedState();
  store.replaceState(next, 'replace');
  store.ui = { ...store.ui, ...(next.ui || {}) };
  renderSlot();
  window.dispatchEvent(new CustomEvent('pg:set-role', { detail: store.ui.role || 'patient' }));
  if (!quiet) toast('Signed out. Back to guest mode on this device.', 'info');
}

// ---------- UI ----------
export function mountAccount(el) {
  slot = el;
  renderSlot();
  initAuth().catch((err) => console.warn('Auth init failed', err));
}

/** First name of the signed-in account, or '' for guests: nobody is greeted by name before signing in. */
export function firstName() {
  return (session?.user?.name || '').trim().split(/\s+/)[0];
}

/** Top bar: the product name for guests, a greeting by name once signed in. */
export function renderHello() {
  const el = document.getElementById('mast-hello');
  if (!el) return;
  const name = firstName();
  el.textContent = name ? `Hi, ${name}` : 'PhysioGuard';
  el.classList.toggle('is-brand', !name);
}

function renderSlot() {
  renderHello();
  if (!slot) return;
  const u = currentUser();
  if (u) {
    slot.innerHTML = `<button class="account-chip" data-acct title="${escapeHtml(u.email || '')}">${u.avatar ? `<img src="${escapeHtml(u.avatar)}" alt="" referrerpolicy="no-referrer" />` : `<span class="avatar avatar-sm" style="background:var(--cobalt);width:32px;height:32px;font-size:12px">${escapeHtml(u.name.slice(0, 2).toUpperCase())}</span>`}<span class="acct-name">${escapeHtml(u.name)}${isStaff() ? ' <span class="badge badge-slate">Clinic staff</span>' : ''}</span></button>`;
    slot.querySelector('[data-acct]').addEventListener('click', accountMenu);
  } else {
    slot.innerHTML = `<button class="btn btn-dark btn-sm" data-signin>${icon('log-in')} <span class="acct-name">Sign in</span></button>`;
    slot.querySelector('[data-signin]').addEventListener('click', openAuthPage);
  }
  refreshIcons(slot);
}

async function accountMenu() {
  const u = currentUser();
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="flex items-center gap-3 mb-4">${u.avatar ? `<img src="${escapeHtml(u.avatar)}" alt="" referrerpolicy="no-referrer" style="width:48px;height:48px;border-radius:50%" />` : ''}<div><div class="font-semibold text-lg">${escapeHtml(u.name)}</div><div class="text-sm muted">${escapeHtml(u.email || '')}</div></div></div>
    <p class="text-sm">${isStaff() ? 'Clinic staff account. You can load every patient account into the dashboard.' : 'Your check-ups, exercises and progress are saved to your account and follow you to any device.'}</p>
    ${isStaff() ? `<button class="btn btn-ghost" data-pull>${icon('download-cloud')} Load patient accounts now</button>` : ''}`;
  const footer = document.createElement('div');
  footer.className = 'flex justify-between gap-2 w-full';
  footer.innerHTML = `<button class="btn btn-ghost" data-c>Close</button><button class="btn btn-soft-danger" data-out>${icon('log-out')} Sign out</button>`;
  const m = openModal({ title: `${icon('user-round')} Account`, body, footer, size: 'sm' });
  footer.querySelector('[data-c]').addEventListener('click', m.close);
  footer.querySelector('[data-out]').addEventListener('click', async () => {
    m.close();
    if (await confirmDialog({ title: 'Sign out?', message: 'Your data stays safe in your account. This device goes back to guest mode.', confirmText: 'Sign out' })) signOut();
  });
  body.querySelector('[data-pull]')?.addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    try { await pullAllPatients(); } catch (err) { toast(err.message, 'error'); } finally { m.close(); }
  });
  refreshIcons(body);
}

/** Full-page sign-in screen that temporarily replaces the main content. */
export function openAuthPage() {
  const main = document.querySelector('main.main');
  const page = document.createElement('section');
  page.className = 'page auth-page';
  const ready = authConfigured();
  page.innerHTML = `
    <div class="auth-wrap">
      <div class="auth-art">
        <h1>Your rehab, in your pocket.</h1>
        <p class="text-lg muted" style="max-width:46ch">One account keeps your check-ups, exercises and progress on every device, and is designed so your physiotherapist can follow you between visits.</p>
        <ul class="cue-list mt-6" style="max-width:46ch">
          <li><span class="n">1</span>Camera video never leaves your device. Only angles and scores are saved.</li>
          <li><span class="n">2</span>Only you and approved clinic accounts can see your data.</li>
          <li><span class="n">3</span>No account? Guest mode keeps everything on this device.</li>
        </ul>
      </div>
      <div class="auth-card">
        <div class="tabs pills mb-5"><button class="tab active" data-m="in">Sign in</button><button class="tab" data-m="up">Create account</button></div>
        ${ready ? '' : `<div class="info-banner mb-4">${icon('info', 'mt-0.5')}<div>Accounts need the clinic's Supabase project. Ask the admin, or add it under Settings. Until then you can continue as a guest.</div></div>`}
        <button class="btn btn-google" data-google ${ready ? '' : 'disabled'}><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg> Continue with Google</button>
        <div class="or-rule">or with email</div>
        <form class="flex flex-col gap-3" data-form>
          <div class="field" data-name-field hidden><label class="label" for="au-name">Name</label><input id="au-name" class="input" data-name autocomplete="name" placeholder="e.g. Mariam" /></div>
          <div class="field"><label class="label" for="au-email">Email</label><input id="au-email" class="input" type="email" data-email autocomplete="email" placeholder="mariam@example.com" required /></div>
          <div class="field"><label class="label" for="au-pass">Password</label><input id="au-pass" class="input" type="password" data-pass autocomplete="current-password" minlength="6" required /></div>
          <button class="btn btn-primary btn-lg" type="submit" data-submit ${ready ? '' : 'disabled'}>Sign in</button>
        </form>
        <button class="btn btn-ghost btn-block mt-4" data-guest>${icon('arrow-left')} Continue as guest</button>
      </div>
    </div>`;
  const views = Array.from(main.querySelectorAll(':scope > section.page'));
  const hidden = views.filter((v) => !v.hidden);
  hidden.forEach((v) => { v.hidden = true; });
  main.appendChild(page);
  scrollToTop();
  refreshIcons(page);
  let modeUp = false;
  const close = () => { page.remove(); hidden.forEach((v) => { v.hidden = false; }); };
  page.querySelector('[data-guest]').addEventListener('click', close);
  page.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
    modeUp = b.dataset.m === 'up';
    page.querySelectorAll('[data-m]').forEach((x) => x.classList.toggle('active', x === b));
    page.querySelector('[data-name-field]').hidden = !modeUp;
    page.querySelector('[data-submit]').textContent = modeUp ? 'Create account' : 'Sign in';
    page.querySelector('[data-pass]').autocomplete = modeUp ? 'new-password' : 'current-password';
  }));
  page.querySelector('[data-google]').addEventListener('click', signInWithGoogle);
  page.querySelector('[data-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = page.querySelector('[data-submit]');
    btn.disabled = true;
    const email = page.querySelector('[data-email]').value.trim();
    const pass = page.querySelector('[data-pass]').value;
    try {
      if (modeUp) {
        const r = await signUpWithEmail(email, pass, page.querySelector('[data-name]').value.trim());
        if (r === 'confirm_email') { toast('Check your inbox to confirm your email, then sign in', 'info', 7000); btn.disabled = false; return; }
      } else {
        await signInWithEmail(email, pass);
      }
      close();
      renderSlot();
      toast(`Signed in as ${currentUser().name}`, 'success');
    } catch (err) {
      toast(err.message, 'error', 6000);
      btn.disabled = false;
    }
  });
}

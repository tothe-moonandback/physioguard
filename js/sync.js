// Optional plug-and-play Supabase sync over the PostgREST API (no SDK needed).
// Stores the whole clinic workspace as one JSONB row: table physioguard_state(id text pk, data jsonb, updated_at timestamptz)
import { store } from './store.js';
import { SUPABASE_TABLE } from './config.js';
import { toast } from './utils.js';

let pushTimer = null;
let pushing = false;
let lastStatus = { ok: null, message: 'Not connected', at: null };
const statusListeners = new Set();

function setStatus(ok, message) {
  lastStatus = { ok, message, at: new Date().toISOString() };
  statusListeners.forEach((fn) => fn(lastStatus));
}

export function onSyncStatus(fn) {
  statusListeners.add(fn);
  fn(lastStatus);
  return () => statusListeners.delete(fn);
}

function cfg() {
  const { supabaseUrl, supabaseKey, supabaseWorkspace } = store.settings;
  if (!supabaseUrl || !supabaseKey) return null;
  return {
    base: supabaseUrl.replace(/\/+$/, ''),
    key: supabaseKey.trim(),
    workspace: (supabaseWorkspace || 'msa-pt-clinic').trim(),
  };
}

export function isConfigured() {
  return !!cfg();
}

function headers(c, extra = {}) {
  return {
    apikey: c.key,
    Authorization: `Bearer ${c.key}`,
    'Content-Type': 'application/json',
    ...extra,
  };
}

function sanitizedState() {
  const rest = { ...store.state };
  delete rest.ui;
  return rest;
}

export async function pushToCloud({ silent = false } = {}) {
  const c = cfg();
  if (!c) throw new Error('Supabase URL and anon key are required');
  pushing = true;
  try {
    const res = await fetch(`${c.base}/rest/v1/${SUPABASE_TABLE}?on_conflict=id`, {
      method: 'POST',
      headers: headers(c, { Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify([{ id: c.workspace, data: sanitizedState(), updated_at: new Date().toISOString() }]),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Supabase ${res.status}: ${txt.slice(0, 180)}`);
    }
    setStatus(true, 'Synced to Supabase');
    if (!silent) toast('Clinic data pushed to Supabase', 'success');
  } catch (err) {
    setStatus(false, err.message);
    if (!silent) toast(err.message, 'error', 6000);
    throw err;
  } finally {
    pushing = false;
  }
}

export async function pullFromCloud({ silent = false } = {}) {
  const c = cfg();
  if (!c) throw new Error('Supabase URL and anon key are required');
  try {
    const res = await fetch(`${c.base}/rest/v1/${SUPABASE_TABLE}?id=eq.${encodeURIComponent(c.workspace)}&select=data,updated_at`, {
      headers: headers(c),
    });
    if (!res.ok) {
      const txt = await res.text();
      throw new Error(`Supabase ${res.status}: ${txt.slice(0, 180)}`);
    }
    const rows = await res.json();
    if (!rows.length) {
      setStatus(true, 'Connected, no cloud copy yet');
      if (!silent) toast('No cloud copy yet. Push first to create one.', 'warning');
      return false;
    }
    const remote = rows[0].data;
    if (!remote || !Array.isArray(remote.patients)) throw new Error('Cloud data is not a PhysioGuard workspace');
    store.replaceState({ ...remote, ui: store.state.ui }, 'cloud');
    setStatus(true, `Pulled cloud copy (${new Date(rows[0].updated_at).toLocaleString()})`);
    if (!silent) toast('Clinic data pulled from Supabase', 'success');
    return true;
  } catch (err) {
    setStatus(false, err.message);
    if (!silent) toast(err.message, 'error', 6000);
    throw err;
  }
}

export async function testConnection() {
  const c = cfg();
  if (!c) throw new Error('Enter your Supabase URL and anon key first');
  const res = await fetch(`${c.base}/rest/v1/${SUPABASE_TABLE}?select=id&limit=1`, { headers: headers(c) });
  if (!res.ok) {
    const txt = await res.text();
    if (res.status === 404 || /relation .* does not exist|Could not find the table/i.test(txt)) {
      throw new Error(`Table "${SUPABASE_TABLE}" not found. Run the SQL from README.md in the Supabase SQL editor.`);
    }
    throw new Error(`Supabase ${res.status}: ${txt.slice(0, 180)}`);
  }
  setStatus(true, 'Connected to Supabase');
  return true;
}

export function initAutoSync() {
  store.subscribe((reason) => {
    if (!store.settings.supabaseAutoSync || !isConfigured()) return;
    if (['ui', 'settings', 'cloud', 'external'].includes(reason)) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      if (!pushing) pushToCloud({ silent: true }).catch(() => {});
    }, 1500);
  });
  if (store.settings.supabaseAutoSync && isConfigured()) {
    pullFromCloud({ silent: true }).catch(() => {});
  }
}

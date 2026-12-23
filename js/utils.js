// Shared helpers: DOM, formatting, ids, escaping, toasts, modals
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function uid(prefix = 'id') {
  const rnd = (crypto.getRandomValues ? crypto.getRandomValues(new Uint32Array(2)) : [Math.random() * 1e9, Math.random() * 1e9]);
  return `${prefix}_${Date.now().toString(36)}${Array.from(rnd).map((n) => n.toString(36)).join('').slice(0, 8)}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function round(v, d = 0) {
  const f = 10 ** d;
  return Math.round(v * f) / f;
}

export function dayKey(dateLike) {
  const d = new Date(dateLike);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function fmtDate(dateLike, opts = { month: 'short', day: 'numeric' }) {
  return new Date(dateLike).toLocaleDateString('en-GB', opts);
}

export function fmtDateTime(dateLike) {
  return new Date(dateLike).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}

export function timeAgo(dateLike) {
  const s = Math.round((Date.now() - new Date(dateLike).getTime()) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}

export function fmtDuration(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function isArabic(text) {
  return /[\u0600-\u06FF]/.test(text || '');
}

export function refreshIcons(root) {
  if (window.lucide && typeof window.lucide.createIcons === 'function') {
    try {
      window.lucide.createIcons(root ? { root } : undefined);
    } catch {
      window.lucide.createIcons();
    }
  }
}

export function icon(name, cls = '') {
  return `<i data-lucide="${name}" class="${cls}"></i>`;
}

// ---------- Toasts ----------
export function toast(message, type = 'info', timeout = 3800) {
  const host = document.getElementById('toast-host');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  const iconName = { success: 'check-circle-2', error: 'alert-octagon', warning: 'alert-triangle', info: 'info' }[type] || 'info';
  el.innerHTML = `${icon(iconName, 'w-4 h-4 shrink-0')}<span></span>`;
  el.querySelector('span').textContent = message;
  host.appendChild(el);
  refreshIcons(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 300);
  }, timeout);
}

// ---------- Modal system ----------
let modalStack = [];

export function openModal({ title, body, footer = '', size = 'md', onClose, dismissible = true, tone = '' }) {
  const host = document.getElementById('modal-host');
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal modal-${size} ${tone ? `modal-${tone}` : ''}" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3 class="modal-title"></h3>
        ${dismissible ? `<button class="icon-btn" data-modal-close aria-label="Close">${icon('x', 'w-5 h-5')}</button>` : ''}
      </div>
      <div class="modal-body"></div>
      ${footer ? '<div class="modal-footer"></div>' : ''}
    </div>`;
  wrap.querySelector('.modal-title').innerHTML = title;
  const bodyEl = wrap.querySelector('.modal-body');
  if (typeof body === 'string') bodyEl.innerHTML = body;
  else if (body instanceof Node) bodyEl.appendChild(body);
  if (footer) {
    const f = wrap.querySelector('.modal-footer');
    if (typeof footer === 'string') f.innerHTML = footer;
    else f.appendChild(footer);
  }
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.classList.remove('show');
    modalStack = modalStack.filter((m) => m !== api);
    setTimeout(() => wrap.remove(), 200);
    if (onClose) onClose();
  };
  const api = { el: wrap, body: bodyEl, close, dismissible };
  if (dismissible) {
    wrap.addEventListener('mousedown', (e) => {
      if (e.target === wrap) close();
    });
    wrap.querySelectorAll('[data-modal-close]').forEach((b) => b.addEventListener('click', close));
  }
  host.appendChild(wrap);
  modalStack.push(api);
  refreshIcons(wrap);
  requestAnimationFrame(() => wrap.classList.add('show'));
  return api;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalStack.length) {
    const top = modalStack[modalStack.length - 1];
    if (top.dismissible) top.close();
  }
});

export function confirmDialog({ title, message, confirmText = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let decided = false;
    const footer = document.createElement('div');
    footer.className = 'flex gap-2 justify-end w-full';
    footer.innerHTML = `
      <button class="btn btn-ghost" data-act="cancel">Cancel</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok"></button>`;
    footer.querySelector('[data-act="ok"]').textContent = confirmText;
    const m = openModal({
      title: escapeHtml(title),
      body: `<p class="muted leading-relaxed">${escapeHtml(message)}</p>`,
      footer,
      size: 'sm',
      onClose: () => { if (!decided) resolve(false); },
    });
    footer.querySelector('[data-act="cancel"]').addEventListener('click', () => { decided = true; resolve(false); m.close(); });
    footer.querySelector('[data-act="ok"]').addEventListener('click', () => { decided = true; resolve(true); m.close(); });
  });
}

export function downloadFile(filename, content, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function toCsv(rows, columns) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = columns.map((c) => esc(c.label)).join(',');
  const lines = rows.map((r) => columns.map((c) => esc(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(','));
  return [header, ...lines].join('\r\n');
}

// Seeded PRNG for deterministic demo data
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Phones scroll the main column (the page itself stays put); larger screens scroll the window. */
export function scrollToTop() {
  document.querySelector('main.main')?.scrollTo({ top: 0 });
  window.scrollTo(0, 0);
}

/** iPhone ignores user-scalable=no, so pinch zoom is stopped here; also undoes the shift the keyboard leaves behind. */
export function lockZoom() {
  ['gesturestart', 'gesturechange'].forEach((t) => document.addEventListener(t, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('focusout', () => setTimeout(() => {
    if (window.matchMedia('(max-width: 760px)').matches && !document.activeElement?.matches('input, textarea, select')) window.scrollTo(0, 0);
  }, 60));
}

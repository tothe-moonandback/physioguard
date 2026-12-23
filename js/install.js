// "Get the app": installs PhysioGuard on the home screen.
// Android (and desktop Chrome/Edge) give the page a real install prompt, caught early in index.html as
// window.__pgInstall. iPhone has no install call for websites, so its button opens a three-step picture guide.
import { $, icon, refreshIcons, openModal, toast } from './utils.js';

const HIDE_KEY = 'pg-getapp-hidden';
const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(ua);
// Browsers inside WhatsApp, Instagram and similar cannot add to the home screen.
const inOtherApp = isIOS ? !/Safari\//.test(ua) || /FBAN|FBAV|Instagram|Line\//.test(ua) : /; wv\)|FBAN|FBAV|Instagram/.test(ua);

export function isInstalled() {
  return window.navigator.standalone === true || ['standalone', 'fullscreen', 'minimal-ui'].some((m) => window.matchMedia(`(display-mode: ${m})`).matches);
}

function hidden() {
  try { return localStorage.getItem(HIDE_KEY) === '1'; } catch { return false; }
}

export function installButtons() {
  return `<div class="getapp-btns"><button class="btn btn-primary btn-sm" data-install="android">${icon('download')} Android</button><button class="btn btn-primary btn-sm" data-install="ios">${icon('download')} iPhone</button></div>`;
}

export function bindInstall(host) {
  host.querySelectorAll('[data-install]').forEach((b) => b.addEventListener('click', () => install(b.dataset.install)));
}

export function mountInstall() {
  const host = $('#get-app');
  if (!host) return;
  const draw = () => {
    host.hidden = isInstalled() || hidden();
    if (host.hidden) { host.innerHTML = ''; return; }
    host.innerHTML = `<img src="assets/icon-192.png" width="40" height="40" alt="" /><div class="getapp-t"><b>Download the app</b><span>Opens from your home screen</span></div>${installButtons()}<button class="icon-btn getapp-x" data-x aria-label="Hide this">${icon('x')}</button>`;
    bindInstall(host);
    host.querySelector('[data-x]').addEventListener('click', () => {
      try { localStorage.setItem(HIDE_KEY, '1'); } catch { /* private mode: hidden until the next visit */ }
      draw();
      toast('You can still download it from Settings', 'info', 3000);
    });
    refreshIcons(host);
  };
  draw();
  window.addEventListener('appinstalled', () => { window.__pgInstall = null; host.hidden = true; toast('PhysioGuard is on your home screen', 'success'); });
}

async function install(target) {
  if (isInstalled()) { toast('You are already using the app', 'info'); return; }
  const prompt = window.__pgInstall;
  if (target === 'android' && prompt) {
    window.__pgInstall = null; // a prompt can be shown only once
    prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome !== 'accepted') toast('Not installed. Reload the page to try again.', 'info');
    return;
  }
  guide(target);
}

const PH = (inner) => `<svg viewBox="0 0 120 96" aria-hidden="true"><rect x="1.5" y="1.5" width="117" height="93" rx="12" fill="var(--sheet-2)" stroke="var(--line-strong)" stroke-width="1.5"/>${inner}</svg>`;
const share = (x, y, c) => `<g transform="translate(${x} ${y})" fill="none" stroke="${c}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M-6-2h-3v13H9V-2H6"/><path d="M0 5v-16M-5-6l5-5 5 5"/></g>`;
const row = (y, on, w = 58) => `<rect x="12" y="${y}" width="96" height="19" rx="5" fill="${on ? 'var(--yellow)' : 'var(--ground-2)'}"/><rect x="20" y="${y + 7}" width="${w}" height="5" rx="2.5" fill="${on ? 'var(--on-yellow)' : 'var(--line-strong)'}"/>`;
const plus = (y) => `<path d="M91 ${y + 5}h9v9h-9zM95.5 ${y + 7.2}v4.6M93.2 ${y + 9.5}h4.6" fill="none" stroke="var(--on-yellow)" stroke-width="1.5"/>`;
const PIC = {
  iosShare: PH(`<rect x="10" y="66" width="100" height="20" rx="10" fill="var(--ground-2)"/><circle cx="96" cy="76" r="8" fill="var(--yellow)"/><g fill="var(--on-yellow)"><circle cx="92" cy="76" r="1.4"/><circle cx="96" cy="76" r="1.4"/><circle cx="100" cy="76" r="1.4"/></g><circle cx="60" cy="34" r="19" fill="var(--yellow)"/>${share(60, 34, 'var(--on-yellow)')}`),
  add: PH(`${row(14, false, 44)}${row(38, true)}${plus(38)}${row(62, false, 50)}`),
  confirm: PH(`<rect x="74" y="12" width="34" height="18" rx="9" fill="var(--yellow)"/><text x="91" y="25" text-anchor="middle" font-size="11" font-weight="700" fill="var(--on-yellow)">Add</text><image href="assets/icon-192.png" x="14" y="38" width="30" height="30"/><rect x="52" y="44" width="50" height="6" rx="3" fill="var(--line-strong)"/><rect x="52" y="56" width="34" height="5" rx="2.5" fill="var(--line)"/>`),
  dots: PH(`<rect x="10" y="12" width="82" height="18" rx="9" fill="var(--ground-2)"/><circle cx="103" cy="21" r="10" fill="var(--yellow)"/><g fill="var(--on-yellow)"><circle cx="103" cy="16" r="1.6"/><circle cx="103" cy="21" r="1.6"/><circle cx="103" cy="26" r="1.6"/></g>`),
};

const STEPS = {
  ios: [
    [PIC.iosShare, 'Tap <b>Share</b>', 'At the bottom of Safari. If you see three dots instead, tap them first, then Share.'],
    [PIC.add, 'Tap <b>Add to Home Screen</b>', 'Scroll down the list if it is not showing.'],
    [PIC.confirm, 'Tap <b>Add</b>', 'PhysioGuard is now on your home screen.'],
  ],
  android: [
    [PIC.dots, 'Open the <b>Chrome menu</b>', 'The three dots at the top right.'],
    [PIC.add, 'Tap <b>Add to home screen</b>', 'Then choose Install.'],
    [PIC.confirm, 'Confirm', 'PhysioGuard is now on your home screen.'],
  ],
};

function guide(target) {
  const here = target === 'ios' ? isIOS : isAndroid;
  const url = location.origin + location.pathname;
  const browser = target === 'ios' ? 'Safari' : 'Chrome';
  const phone = target === 'ios' ? 'iPhone' : 'Android phone';
  let note = '';
  if (!here) note = `Open this link in ${browser} on your ${phone}, then follow the steps.`;
  else if (inOtherApp) note = `You opened this inside another app. Copy the link and open it in ${browser} first.`;
  const body = document.createElement('div');
  body.innerHTML = `
    ${note ? `<p class="mt-0 mb-3">${note}</p><div class="input-group mb-4"><input class="input" readonly value="${url.replace(/"/g, '&quot;')}" aria-label="Link to PhysioGuard" data-url /><button class="btn btn-ghost btn-sm" data-copy>${icon('copy')} Copy</button></div>` : ''}
    <ol class="getapp-steps">${STEPS[target].map(([pic, t, d]) => `<li>${pic}<div><p>${t}</p><span>${d}</span></div></li>`).join('')}</ol>`;
  const footer = document.createElement('div');
  footer.className = 'w-full';
  footer.innerHTML = '<button class="btn btn-primary btn-block" data-ok>Got it</button>';
  const m = openModal({ title: `Download on ${target === 'ios' ? 'iPhone' : 'Android'}`, body, footer, size: 'sm' });
  footer.querySelector('[data-ok]').addEventListener('click', m.close);
  body.querySelector('[data-copy]')?.addEventListener('click', async () => {
    const field = body.querySelector('[data-url]');
    try { await navigator.clipboard.writeText(field.value); toast('Link copied', 'success', 2000); } catch { field.select(); toast('Press copy on the selected link', 'info'); }
  });
  refreshIcons(body);
}

/** Offline copy of the app shell. It always asks the network first, so a new version shows on the next open. */
export function registerWorker() {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch((err) => console.warn('Offline mode is off', err));
}

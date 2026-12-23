// Floating AI Rehab Care Assistant drawer (bilingual EN/AR) with red-flag stop banner.
import { firstName } from './auth.js';
import { store } from './store.js';
import { respond, geminiMode } from './chatbot.js';
import { escapeHtml, icon, refreshIcons, isArabic, fmtDateTime } from './utils.js';

let drawer;
let fab;
let busy = false;

const QUICK = [
  'How did my last session go?',
  'How do I do my exercise correctly?',
  "What's my plan today?",
  'I feel sore after exercising',
  'عندي تنميل في دراعي',
  'Can I add more reps?',
];

function fmt(text) {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
}

export function mountChat() {
  drawer = document.getElementById('chat-drawer');
  fab = document.getElementById('chat-fab');
  fab.addEventListener('click', () => toggle());
  window.addEventListener('pg:open-chat', () => toggle(true));
  store.subscribe((reason) => {
    if (['chat', 'ui', 'external', 'reset', 'cloud', 'alert', 'settings'].includes(reason)) render();
  });
  setChatVisible(wantVisible);
  render();
}

export function toggle(force) {
  const open = force !== undefined ? force : drawer.classList.contains('closed');
  drawer.classList.toggle('closed', !open);
  if (open) {
    render(true);
    setTimeout(() => drawer.querySelector('textarea')?.focus(), 150);
  }
}

let wantVisible = true;
export function setChatVisible(visible) {
  wantVisible = !!visible;
  if (!fab || !drawer) return;
  fab.hidden = !wantVisible;
  if (!wantVisible) drawer.classList.add('closed');
}

function render(force = false) {
  const p = store.activePatient;
  if (!drawer || !p) return;
  const msgs = store.getChat(p.id);
  const openFlag = store.getAlerts({ status: 'open', patientId: p.id }).some((a) => a.type === 'chatbot');
  const gm = geminiMode();
  const engine = gm === 'key' ? `Gemini ${escapeHtml(store.settings.geminiModel || 'gemini-3.5-flash-lite')}` : gm === 'proxy' ? 'Gemini AI' : 'Built-in clinical engine';
  const keepDraft = drawer.querySelector('textarea')?.value || '';
  drawer.innerHTML = `
    <div class="chat-head">
      <div class="brand-mark" style="width:38px;height:38px">${icon('heart-pulse')}</div>
      <div class="flex-1 min-w-0">
        <div class="font-bold">Rehab Care Assistant</div>
        <div class="text-xs muted truncate"><span class="dot ${gm !== 'offline' ? 'ok' : ''}" style="width:6px;height:6px"></span> ${engine}, English and عربي</div>
      </div>
      <button class="icon-btn" data-act="clear" title="Clear conversation">${icon('eraser')}</button>
      <button class="icon-btn" data-act="close" title="Close">${icon('x')}</button>
    </div>
    ${openFlag ? `<div class="chat-stop">${icon('octagon-alert')}<div>Clinical stop active: pause all exercises. An alert is on the clinic page. Do not wait for a reply: see a physiotherapist or doctor.</div></div>` : ''}
    <div class="chat-body" data-body>
      ${msgs.length ? '' : `<div class="msg assistant">Hi${firstName() ? ` ${escapeHtml(firstName())}` : ''}, I'm your PhysioGuard care assistant. Ask me about your exercises, your last session, or how you're feeling. أقدر أرد عليك بالعربي كمان.\n\n<span class="text-xs muted">I can't diagnose or change your program. ${escapeHtml(p.clinician)} handles that.</span></div>`}
      ${msgs.map((m) => `<div class="msg ${m.role} ${m.flagged ? 'flagged' : ''} ${m.triage ? 'triage' : ''}" ${isArabic(m.text) ? 'dir="rtl"' : ''}>${m.triage ? `<div class="font-extrabold mb-1" style="color:var(--bad)">${icon('siren')} Warning symptoms</div>` : ''}${fmt(m.text)}<div class="msg-meta">${fmtDateTime(m.ts)}${m.flagged ? ', on the clinic page' : ''}${m.engine === 'gemini' ? ', Gemini' : m.engine === 'offline' && m.role === 'assistant' ? ', offline engine' : ''}</div>${m.note ? `<div class="msg-meta">${escapeHtml(m.note)}</div>` : ''}</div>`).join('')}
      ${busy ? '<div class="typing"><span></span><span></span><span></span></div>' : ''}
    </div>
    <div class="quick-row">${QUICK.map((q) => `<button class="quick" ${isArabic(q) ? 'dir="rtl"' : ''}>${escapeHtml(q)}</button>`).join('')}</div>
    <form class="chat-input" data-form>
      <textarea class="textarea" placeholder="Type in English or Arabic…" rows="1" aria-label="Message"></textarea>
      <button class="btn btn-primary" type="submit" ${busy ? 'disabled' : ''} aria-label="Send">${icon('send')}</button>
    </form>`;
  refreshIcons(drawer);
  const body = drawer.querySelector('[data-body]');
  body.scrollTop = body.scrollHeight;
  const ta = drawer.querySelector('textarea');
  ta.value = keepDraft;
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      drawer.querySelector('[data-form]').requestSubmit();
    }
  });
  ta.addEventListener('input', () => { ta.dir = isArabic(ta.value) ? 'rtl' : 'ltr'; });
  drawer.querySelector('[data-form]').addEventListener('submit', (e) => {
    e.preventDefault();
    send(ta.value);
  });
  drawer.querySelectorAll('.quick').forEach((b) => b.addEventListener('click', () => send(b.textContent)));
  drawer.querySelector('[data-act="close"]').addEventListener('click', () => toggle(false));
  drawer.querySelector('[data-act="clear"]').addEventListener('click', () => store.clearChat(p.id));
}

async function send(text) {
  const p = store.activePatient;
  const t = String(text || '').trim();
  if (!t || busy || !p) return;
  const ta = drawer.querySelector('textarea');
  if (ta) ta.value = '';
  busy = true;
  render(true);
  try {
    await respond(p.id, t);
  } catch (err) {
    store.appendChat(p.id, { role: 'assistant', text: `Sorry, something went wrong: ${err.message}` });
  } finally {
    busy = false;
    render(true);
  }
}

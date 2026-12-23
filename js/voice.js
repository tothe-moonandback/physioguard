// Hands-free voice coach on top of window.speechSynthesis with debouncing and per-cue cooldowns.
import { store } from './store.js';

class VoiceCoach {
  constructor() {
    this.supported = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
    this.lastSpokenAt = 0;
    this.cooldowns = new Map();
    this.voices = [];
    this.speaking = false;
    if (this.supported) {
      const load = () => { this.voices = window.speechSynthesis.getVoices(); };
      load();
      window.speechSynthesis.addEventListener?.('voiceschanged', load);
    }
  }

  get enabled() {
    return this.supported && store.settings.voiceEnabled;
  }

  setEnabled(on) {
    store.saveSettings({ voiceEnabled: !!on });
    if (!on) this.stop();
  }

  toggle() {
    this.setEnabled(!store.settings.voiceEnabled);
    return store.settings.voiceEnabled;
  }

  _voiceFor(lang) {
    const want = lang === 'ar' ? ['ar-EG', 'ar-SA', 'ar'] : ['en-GB', 'en-US', 'en'];
    for (const w of want) {
      const v = this.voices.find((x) => x.lang && x.lang.toLowerCase().startsWith(w.toLowerCase()));
      if (v) return v;
    }
    return null;
  }

  /**
   * priority: 'high' interrupts anything; 'normal' waits for silence; 'low' is dropped if busy.
   * key: cue identity for cooldown so the same cue never repeats within cooldownMs.
   */
  say(text, { priority = 'normal', key = text, cooldownMs = 3500, lang } = {}) {
    if (!this.enabled || !text) return false;
    const now = performance.now();
    const last = this.cooldowns.get(key) || 0;
    if (now - last < cooldownMs) return false;
    const synth = window.speechSynthesis;
    const busy = synth.speaking || synth.pending;
    if (busy && priority === 'low') return false;
    if (busy && priority === 'normal' && now - this.lastSpokenAt < 1800) return false;
    if (busy) synth.cancel();
    const useLang = lang || store.settings.voiceLang || 'en';
    const u = new SpeechSynthesisUtterance(text);
    const voice = this._voiceFor(useLang);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || (useLang === 'ar' ? 'ar-EG' : 'en-US');
    u.rate = 1.04;
    u.pitch = 1;
    u.volume = 1;
    u.onend = () => { this.speaking = false; };
    this.speaking = true;
    synth.speak(u);
    this.cooldowns.set(key, now);
    this.lastSpokenAt = now;
    return true;
  }

  stop() {
    if (this.supported) window.speechSynthesis.cancel();
    this.speaking = false;
  }
}

export const voice = new VoiceCoach();

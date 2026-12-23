// Rep-counting finite state machine: Waiting -> Concentric -> Peak Hold -> Eccentric -> Rep Complete
import { phaseConfig } from './biomech.js';

export const STATES = ['WAITING', 'CONCENTRIC', 'PEAK_HOLD', 'ECCENTRIC', 'REP_COMPLETE'];
export const STATE_LABELS = {
  WAITING: 'Waiting',
  CONCENTRIC: 'Concentric',
  PEAK_HOLD: 'Peak Hold',
  ECCENTRIC: 'Eccentric',
  REP_COMPLETE: 'Rep Complete',
};

export class RepEngine {
  constructor(exerciseId, params, handlers = {}) {
    this.exerciseId = exerciseId;
    this.params = params;
    this.cfg = phaseConfig(exerciseId, params);
    // Tempo limits assume a ~40° excursion; a smaller prescribed range legitimately takes less time.
    const c = this.cfg;
    this.minUpSec = (c.minConcentricSec || 0) * Math.max(0, Math.min(1, (c.peakF - c.startF) / 40));
    this.minDownSec = (c.minEccentricSec || 0) * Math.max(0, Math.min(1, (c.peakF - c.hysteresis - c.restF) / 40));
    this.h = handlers;
    this.persistFrames = 5;
    this.bannerFrames = 3;
    this.reset();
  }

  reset() {
    this.state = 'WAITING';
    this.correct = 0;
    this.incorrect = 0;
    this.errorCounts = {};
    this.repLog = [];
    this.lockedSide = null;
    this.smoothF = null;
    this.lastTs = 0;
    this._resetRep();
    this.frameCounts = {};
    this.activeErrors = [];
    this.completeAt = 0;
    this.lastResult = null;
  }

  _resetRep() {
    this.repErrors = new Set();
    this.repStartTs = 0;
    this.peakTs = 0;
    this.peakLeaveTs = 0;
    this.maxF = 0;
    this.holdMet = false;
    this.romFailed = false;
  }

  _setState(s, ts) {
    if (this.state === s) return;
    this.state = s;
    if (this.h.onState) this.h.onState(s, ts);
  }

  _cue(key, priority = 'normal', vars) {
    if (this.h.onCue) this.h.onCue(key, priority, vars);
  }

  /** Feed one measurement (from biomech.measure). ts in ms. */
  update(m, ts) {
    if (!m || !m.valid) {
      this.activeErrors = [];
      if (this.h.onErrors) this.h.onErrors([], m);
      return;
    }
    const alpha = 0.55;
    this.smoothF = this.smoothF === null ? m.f : this.smoothF + alpha * (m.f - this.smoothF);
    const f = this.smoothF;
    const c = this.cfg;
    const inRep = this.state === 'CONCENTRIC' || this.state === 'PEAK_HOLD' || this.state === 'ECCENTRIC';

    // ---- posture checks with frame persistence ----
    const active = [];
    (m.checks || []).forEach((chk) => {
      if (chk.active) this.frameCounts[chk.key] = (this.frameCounts[chk.key] || 0) + 1;
      else this.frameCounts[chk.key] = 0;
      const n = this.frameCounts[chk.key];
      if (n >= this.bannerFrames) active.push({ key: chk.key, joints: chk.joints });
      if (inRep && n >= this.persistFrames && !this.repErrors.has(chk.key)) {
        this.repErrors.add(chk.key);
        this._cue(chk.key, 'high');
      }
    });
    (m.warnings || []).forEach((w) => this._cue(w, 'normal'));
    this.activeErrors = active;
    if (this.h.onErrors) this.h.onErrors(active, m);

    // ---- state machine ----
    switch (this.state) {
      case 'REP_COMPLETE':
        if (f > c.startF) {
          this._beginRep(ts, m);
        } else if (ts - this.completeAt > 600) {
          this._setState('WAITING', ts);
        }
        break;
      case 'WAITING':
        if (f > c.startF) this._beginRep(ts, m);
        break;
      case 'CONCENTRIC':
        this.maxF = Math.max(this.maxF, f);
        if (f >= c.peakF) {
          this.peakTs = ts;
          const dur = (ts - this.repStartTs) / 1000;
          if (c.tempoKey && dur < this.minUpSec && !this.repErrors.has(c.tempoKey)) {
            this.repErrors.add(c.tempoKey);
            this._cue(c.tempoKey, 'high');
          }
          this._setState('PEAK_HOLD', ts);
          this._cue('hold', 'low');
        } else if (this.maxF - f > c.reversal) {
          // reversed before reaching the target range
          this.romFailed = true;
          this.repErrors.add(c.romKey);
          this._cue(c.romKey, 'high');
          this.peakLeaveTs = ts;
          this._setState('ECCENTRIC', ts);
        } else if (f < c.restF) {
          this._abortOrFail(ts);
        }
        break;
      case 'PEAK_HOLD': {
        this.maxF = Math.max(this.maxF, f);
        const held = (ts - this.peakTs) / 1000;
        if (!this.holdMet && held >= this.params.holdSec) {
          this.holdMet = true;
          this._cue('lower', 'low');
        }
        if (f < c.peakF - c.hysteresis) {
          if (!this.holdMet && this.params.holdSec > 0) this._cue('holdLonger', 'normal');
          this.peakLeaveTs = ts;
          this._setState('ECCENTRIC', ts);
        }
        break;
      }
      case 'ECCENTRIC':
        if (f < c.restF) {
          const ecc = (ts - this.peakLeaveTs) / 1000;
          if (c.tempoKey && !this.romFailed && ecc < this.minDownSec && !this.repErrors.has(c.tempoKey)) {
            this.repErrors.add(c.tempoKey);
            this._cue(c.tempoKey, 'high');
          }
          this._completeRep(ts);
        } else if (f >= c.peakF && this.romFailed === false) {
          // went back up into the peak zone
          this._setState('PEAK_HOLD', ts);
        }
        break;
      default:
        break;
    }
    this.lastTs = ts;
  }

  _beginRep(ts, m) {
    this._resetRep();
    this.repStartTs = ts;
    this.lockedSide = m.side && m.side !== 'both' ? m.side : null;
    this.maxF = this.smoothF;
    // errors that were already persistent when the rep starts count for this rep
    Object.entries(this.frameCounts).forEach(([k, n]) => {
      if (n >= this.persistFrames) this.repErrors.add(k);
    });
    this._setState('CONCENTRIC', ts);
  }

  _abortOrFail(ts) {
    if (this.maxF >= this.cfg.minAttemptF) {
      this.romFailed = true;
      this.repErrors.add(this.cfg.romKey);
      this._cue(this.cfg.romKey, 'high');
      this._completeRep(ts);
    } else {
      // small jitter, not a real attempt
      this.lockedSide = null;
      this._setState('WAITING', ts);
    }
  }

  _completeRep(ts) {
    const errors = Array.from(this.repErrors);
    const ok = errors.length === 0;
    if (ok) this.correct += 1;
    else {
      this.incorrect += 1;
      errors.forEach((k) => { this.errorCounts[k] = (this.errorCounts[k] || 0) + 1; });
    }
    const rep = {
      index: this.correct + this.incorrect,
      ok,
      errors,
      peakValue: this.maxF,
      durationSec: (ts - this.repStartTs) / 1000,
      holdMet: this.holdMet,
      ts: Date.now(),
    };
    this.repLog.push(rep);
    this.lastResult = rep;
    this.lockedSide = null;
    this.completeAt = ts;
    this._setState('REP_COMPLETE', ts);
    if (this.h.onRep) this.h.onRep(rep, this);
    this._resetRep();
  }

  get accuracy() {
    const total = this.correct + this.incorrect;
    return total ? Math.round((this.correct / total) * 100) : 0;
  }
}

// Classroom Simulation Mode: synthesises full 33-landmark rep trajectories that flow through
// the exact same biomechanics + state machine pipeline as the live webcam.
import { exercisePose, projectToImage, VIEW_YAW } from './figure.js';
import { EXERCISES } from './exercises.js';
import { measure, phaseConfig } from './biomech.js';

const calCache = new Map();
function fAt(exerciseId, params, k, side) {
  const world = exercisePose(exerciseId, 1, { side, peakScale: k });
  const m = measure(exerciseId, world, world, params, { preferredSide: side });
  return m.valid ? m.f : 0;
}
/** Smallest pose scale whose measured f clears the engine's peak threshold with a margin. */
function calibratePeak(exerciseId, params, cfg, side) {
  const key = `${exerciseId}|${params.targetAngle}|${side}`;
  if (calCache.has(key)) return calCache.get(key);
  const goal = cfg.peakF + Math.max(4, cfg.hysteresis);
  let k = 1;
  for (let s = 0.3; s <= 2.2; s += 0.02) {
    if (fAt(exerciseId, params, s, side) >= goal) { k = s; break; }
    k = s;
  }
  calCache.set(key, k);
  return k;
}
/** Scale that clearly attempts the rep (above minAttemptF) but stops short of the target. */
function romScale(exerciseId, params, cfg, side) {
  const goal = (cfg.minAttemptF + cfg.peakF) / 2;
  const lowGoal = cfg.minAttemptF + 2;
  for (let s = 0.2; s <= 1.6; s += 0.02) {
    const f = fAt(exerciseId, params, s, side);
    if (f >= Math.max(lowGoal, Math.min(goal, cfg.peakF - cfg.hysteresis - 3))) return s;
  }
  return 0.55;
}

const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, x)));

/** Returns a rep plan: timeline phases and distortion flags. */
export function planRep(exerciseId, params, kind = 'good', side = 'right') {
  const ex = EXERCISES[exerciseId];
  const errorKeys = Object.keys(ex.errors);
  let errorKey = null;
  if (kind === 'bad') errorKey = errorKeys[Math.floor(Math.random() * errorKeys.length)];
  else if (kind && kind !== 'good') errorKey = kind;

  const cfg = phaseConfig(exerciseId, params);
  const peakScale = calibratePeak(exerciseId, params, cfg, side);
  const isRom = errorKey === cfg.romKey;
  const fast = !!cfg.tempoKey && errorKey === cfg.tempoKey;
  const scaleUsed = isRom ? romScale(exerciseId, params, cfg, side) : peakScale;
  const up = fast ? 0.32 : 1.5;
  const hold = isRom ? 0.05 : fast ? 0.1 : Math.max(0.4, params.holdSec + 0.25);
  const down = fast ? 0.3 : 1.6;
  const distort = {};
  if (errorKey && !isRom && !fast) distort[errorKey] = true;
  return { exerciseId, errorKey, peakScale: scaleUsed, up, hold, down, rest: 0.6, distort, total: 0.35 + up + hold + down + 0.6 };
}

export function sampleRep(plan, tSec, side = 'right') {
  const lead = 0.35;
  let k = 0;
  if (tSec < lead) k = 0;
  else if (tSec < lead + plan.up) k = ease((tSec - lead) / plan.up);
  else if (tSec < lead + plan.up + plan.hold) k = 1;
  else if (tSec < lead + plan.up + plan.hold + plan.down) k = 1 - ease((tSec - lead - plan.up - plan.hold) / plan.down);
  else k = 0;
  const world = exercisePose(plan.exerciseId, k, { side, distort: plan.distort, peakScale: plan.peakScale });
  return { world, k };
}

export function imageFromWorld(exerciseId, world, aspect) {
  return projectToImage(world, { yawDeg: VIEW_YAW[exerciseId] || 0, aspect });
}

export class SimRunner {
  constructor() {
    this.queue = [];
    this.current = null;
    this.startTs = 0;
  }

  enqueue(plan) {
    this.queue.push(plan);
  }

  get busy() {
    return !!this.current || this.queue.length > 0;
  }

  clear() {
    this.queue = [];
    this.current = null;
  }

  /** Returns { world } for timestamp ts (ms), or a neutral standing pose when idle. */
  frame(exerciseId, ts, side) {
    if (!this.current && this.queue.length) {
      this.current = this.queue.shift();
      this.startTs = ts;
    }
    if (this.current) {
      const t = (ts - this.startTs) / 1000;
      const s = sampleRep(this.current, t, side);
      if (t >= this.current.total) this.current = null;
      return s;
    }
    return { world: exercisePose(exerciseId, 0, { side }), k: 0 };
  }
}

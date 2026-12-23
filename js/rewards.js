// Rewards: level and XP, weekly goal, a 4-week activity calendar and badges, all derived from real activity.
import { store } from './store.js';
import { rewardsOf } from './analytics.js';
import { lessonsDone, LESSONS } from './learn.js';
import { dayKey, escapeHtml, icon, refreshIcons } from './utils.js';

export const WEEKLY_GOAL_DAYS = 5;

/** Levels follow the Thera-Band resistance order every PT student knows: yellow is the lightest band, gold the heaviest. */
export const BANDS = [
  { name: 'Yellow band', color: '#F5C518' },
  { name: 'Red band', color: '#D93B30' },
  { name: 'Green band', color: '#1C8F5A' },
  { name: 'Blue band', color: '#2760D1' },
  { name: 'Black band', color: '#202322' },
  { name: 'Silver band', color: '#B9C1C4' },
  { name: 'Gold band', color: '#C9A43A' },
];
export function bandOf(level) {
  return BANDS[Math.max(0, Math.min(BANDS.length - 1, level - 1))];
}

export function weekDays(patientId) {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 1) % 7)); // weeks start on Saturday (Egypt)
  const days = new Set(store.getSessions(patientId).filter((s) => new Date(s.date) >= start).map((s) => dayKey(s.date)));
  return days.size;
}

export function renderRewards(host, patient) {
  const r = rewardsOf(patient.id, { lessonsDone: lessonsDone(patient.id), lessonsTotal: LESSONS.length });
  const wk = weekDays(patient.id);
  const pct = Math.min(1, wk / WEEKLY_GOAL_DAYS);
  const active = new Set(store.getSessions(patient.id).map((s) => dayKey(s.date)));
  const cal = [];
  for (let i = 27; i >= 0; i -= 1) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    cal.push({ k: dayKey(d), on: active.has(dayKey(d)), today: i === 0, label: d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) });
  }
  const got = r.badges.filter((b) => b.got).length;
  const C = 2 * Math.PI * 52;
  const band = bandOf(r.level);
  host.innerHTML = `
    <div class="rw-top">
      <div class="rw-level" style="--band:${band.color}">
        <div class="rw-band"><span class="rw-band-swatch"></span><span class="rw-band-name">${band.name}</span></div>
        <div class="rw-level-n num">${r.level}</div>
        <div class="text-sm muted">Level ${r.level}, ${r.xp} XP. ${r.level >= BANDS.length ? 'Top band reached, every rep still counts.' : `${r.toNext} XP more to the ${escapeHtml(bandOf(r.level + 1).name.toLowerCase())}.`}</div>
        <div class="progress mt-3" style="height:8px"><span style="width:${Math.round(r.levelProgress * 100)}%"></span></div>
        <div class="rw-ladder" aria-hidden="true">${BANDS.map((b, i) => `<i class="${i < r.level ? 'on' : ''}" style="background:${b.color}"></i>`).join('')}</div>
      </div>
      <div class="rw-goal">
        <svg viewBox="0 0 120 120" width="132" height="132" aria-hidden="true"><circle cx="60" cy="60" r="52" fill="none" stroke="var(--paper-2)" stroke-width="12"/><circle cx="60" cy="60" r="52" fill="none" stroke="var(--pine-3)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}" transform="rotate(-90 60 60)"/></svg>
        <div><div class="num" style="font-size:44px;line-height:1">${wk}/${WEEKLY_GOAL_DAYS}</div><div class="text-sm muted">active days this week</div><div class="text-sm mt-1">${wk >= WEEKLY_GOAL_DAYS ? 'Weekly goal reached.' : `${WEEKLY_GOAL_DAYS - wk} more ${WEEKLY_GOAL_DAYS - wk === 1 ? 'day' : 'days'} to hit your goal.`}</div></div>
      </div>
      <div class="rw-stats">
        <div><div class="num rw-v">${r.streak}</div><div class="kpi-label">day streak</div></div>
        <div><div class="num rw-v">${r.bestStreak}</div><div class="kpi-label">best streak</div></div>
        <div><div class="num rw-v">${r.correct}</div><div class="kpi-label">correct reps</div></div>
      </div>
    </div>
    <div class="card card-pad mt-5">
      <h3 class="card-title mb-3">${icon('calendar-days')} Last 4 weeks</h3>
      <div class="rw-cal">${cal.map((c) => `<i class="${c.on ? 'on' : ''} ${c.today ? 'today' : ''}" title="${escapeHtml(c.label)}${c.on ? ': exercised' : ''}"></i>`).join('')}</div>
    </div>
    <div class="flex items-end justify-between mt-6 mb-3"><h3 class="card-title">${icon('award')} Badges</h3><span class="text-sm muted">${got} of ${r.badges.length} earned</span></div>
    <div class="badge-grid">
      ${r.badges.map((b) => `<div class="rw-badge ${b.got ? 'got' : ''}"><span class="rw-badge-ic">${icon(b.got ? b.icon : 'lock')}</span><div><div class="font-semibold">${escapeHtml(b.name)}</div><div class="text-sm muted">${escapeHtml(b.desc)}</div></div></div>`).join('')}
    </div>`;
  refreshIcons(host);
}

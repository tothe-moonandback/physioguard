// Section navigation: each feature lives in its own section, listed in the left rail (bottom bar on phones).
import { store } from './store.js';
import { $, escapeHtml, icon, refreshIcons } from './utils.js';

export const SECTIONS = {
  patient: [
    { id: 'today', label: 'Today', icon: 'calendar-check', title: 'Today', group: 'Rehab' },
    { id: 'checkup', label: 'Check-up', icon: 'stethoscope', title: 'Symptom check-up' },
    { id: 'painmap', label: 'Pain map', icon: 'locate-fixed', title: 'Pain map', group: 'Track' },
    { id: 'progress', label: 'Progress', icon: 'trending-up', title: 'Progress' },
    { id: 'compare', label: 'Before, after', icon: 'columns-2', title: 'Before and after' },
    { id: 'bodyscan', label: 'Body scan', icon: 'scan', title: 'Body scan' },
    { id: 'forms', label: 'Check-ins', icon: 'clipboard-check', title: 'Weekly check-ins' },
    { id: 'learn', label: 'Learn', icon: 'book-open', title: 'Learn', group: 'Extras' },
    { id: 'rewards', label: 'Rewards', icon: 'award', title: 'Rewards' },
    { id: 'posture', label: 'Desk posture', icon: 'scan-line', title: 'Desk posture check' },
  ],
  clinician: [
    { id: 'overview', label: 'Overview', icon: 'layout-dashboard', title: 'Clinic overview', group: 'Caseload' },
    { id: 'screenings', label: 'Screenings', icon: 'scan-search', title: 'Self-screening queue' },
    { id: 'analytics', label: 'Patients', icon: 'activity', title: 'Patient analytics' },
    { id: 'builder', label: 'Programs', icon: 'clipboard-pen-line', title: 'Program builder' },
    { id: 'practical', label: 'Student exam', icon: 'clipboard-list', title: 'Practical exam', group: 'Teaching' },
    { id: 'lab', label: 'Gonio lab', icon: 'ruler', title: 'Goniometry lab' },
    { id: 'cases', label: 'Cases', icon: 'graduation-cap', title: 'Case trainer' },
    { id: 'eval', label: 'AI eval', icon: 'flask-conical', title: 'CS100x AI evaluation' },
  ],
};

export function sectionOf(role) {
  const list = SECTIONS[role];
  const cur = store.ui.section?.[role];
  return list.some((s) => s.id === cur) ? cur : list[0].id;
}

export function sectionTitle(role, id) {
  return SECTIONS[role].find((s) => s.id === id)?.title || '';
}

/** Badge counts shown on rail items (clinic: open alerts / new screenings). */
function badgeFor(role, id) {
  if (role === 'clinician' && id === 'overview') return store.getAlerts({ status: 'open' }).filter((a) => a.type !== 'screening').length;
  if (role === 'clinician' && id === 'screenings') return store.getRecords('screenings').filter((s) => s.status === 'new').length;
  return 0;
}

export function renderRail(onPick) {
  const host = $('#section-nav');
  if (!host) return;
  const role = store.ui.role;
  const cur = sectionOf(role);
  host.innerHTML = SECTIONS[role].map((s) => {
    const n = badgeFor(role, s.id);
    const head = s.group ? `<div class="nav-group">${escapeHtml(s.group)}</div>` : '';
    return `${head}<button data-section="${s.id}" class="${s.id === cur ? 'active' : ''}" ${s.id === cur ? 'aria-current="page"' : ''}>${icon(s.icon)}<span>${escapeHtml(s.label)}</span>${n ? `<span class="sec-dot">${n}</span>` : ''}</button>`;
  }).join('');
  host.querySelectorAll('[data-section]').forEach((b) => b.addEventListener('click', () => onPick(b.dataset.section)));
  refreshIcons(host);
  // the phone bar scrolls sideways: keep the open section in view
  const on = host.querySelector('.active');
  if (on && host.scrollWidth > host.clientWidth) host.scrollLeft = on.offsetLeft - host.offsetLeft - (host.clientWidth - on.offsetWidth) / 2;
}

import { getNavigation } from '../config/navigation.js';

// The page trail behind the back links and the top-bar breadcrumb.
// A link that opens a deeper page adds `back=<the page it was clicked on>` to the URL, so the
// back link goes one level up to the page the user came from. The URL holds it, so a refresh
// keeps the trail. The parent URL carries its own `back`, which gives the full trail.

const ORIGIN = 'https://diwan.invalid';
const MAX_LENGTH = 4000;
const MAX_DEPTH = 6;

// Student-workspace pages that are not in the sidebar, by path pattern
const PAGE_LABELS = [
  [/^\/students\/[^/]+$/, 'Student details'],
  [/^\/students\/[^/]+\/schedule$/, 'Weekly schedule'],
  [/^\/students\/[^/]+\/advising-schedule$/, 'Draft schedule'],
  [/^\/students\/[^/]+\/bachelor-project$/, 'Bachelor project'],
  [/^\/students\/[^/]+\/graduation-plan$/, 'Graduation plan'],
  [/^\/students\/[^/]+\/exit-exam-requests\/new$/, 'Exit-exam request'],
  [/^\/students\/[^/]+\/extra-hours-requests\/new$/, 'Extra-hours request'],
  [/^\/academic-history\/[^/]+$/, 'Academic history'],
  [/^\/academic-history\/[^/]+\/transcript$/, 'Transcript'],
  [/^\/mandatory-courses\/[^/]+$/, 'Mandatory courses'],
  [/^\/scheduling-preferences\/[^/]+$/, 'Scheduling preferences'],
  [/^\/eligible-courses\/[^/]+$/, 'Eligible courses'],
  [/^\/eligible-courses\/[^/]+\/courses\/[^/]+\/slots$/, 'Course slots'],
  [/^\/my-requests$/, 'My requests'],
  [/^\/my-extra-hours-requests$/, 'Extra-hours requests'],
  [/^\/my-exit-exam-requests$/, 'Exit-exam requests'],
  [/^\/slot-change-requests$/, 'Slot-change requests'],
  [/^\/profile$/, 'My profile'],
  [/^\/notifications$/, 'Notifications'],
];

// Lists that are reached from another list instead of the sidebar
const LIST_PARENTS = {
  '/my-extra-hours-requests': '/my-requests',
  '/my-exit-exam-requests': '/my-requests',
  '/slot-change-requests': '/my-requests',
};

function parse(value) {
  try { return new URL(value, ORIGIN); } catch { return null; }
}

// Only same-app paths are followed, never another site or a protocol-relative URL
export function safeBackUrl(value) {
  if (typeof value !== 'string' || value.length > MAX_LENGTH || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  const url = parse(value);
  return url && url.origin === ORIGIN ? `${url.pathname}${url.search}` : null;
}

// `path` may already have a query string (for example `returnTo`)
export function withBack(path, back) {
  const url = parse(path);
  const safe = safeBackUrl(back);
  if (!url || !safe) return path;
  url.searchParams.set('back', safe);
  return `${url.pathname}${url.search}`;
}

export function pageLabel(value, user) {
  const url = parse(value);
  if (!url) return null;
  if (url.pathname === '/') return 'Overview';
  const item = user && getNavigation(user).find((entry) => entry.to === url.pathname);
  if (item) return item.title;
  return PAGE_LABELS.find(([pattern]) => pattern.test(url.pathname))?.[1] ?? null;
}

export function backLabelFor(value, user, fallback = 'Back') {
  const label = pageLabel(value, user);
  return label ? `Back to ${label.charAt(0).toLowerCase()}${label.slice(1)}` : fallback;
}

// One level above `value`: its own `back`, then the results list it remembers, then a list
// that holds it (a sidebar page or a known list), and finally the overview
export function parentOf(value, user) {
  const url = parse(value);
  if (!url || url.pathname === '/') return null;
  const back = safeBackUrl(url.searchParams.get('back'));
  if (back) return back;
  const returnTo = safeBackUrl(url.searchParams.get('returnTo'));
  if (returnTo && parse(returnTo).pathname !== url.pathname) return returnTo;
  const sidebar = user ? getNavigation(user).map((entry) => entry.to) : [];
  if (sidebar.includes(url.pathname)) return '/';
  if (LIST_PARENTS[url.pathname]) return LIST_PARENTS[url.pathname];
  const segments = url.pathname.split('/').filter(Boolean);
  while (segments.length > 1) {
    segments.pop();
    const candidate = `/${segments.join('/')}`;
    if (sidebar.includes(candidate) || LIST_PARENTS[candidate] || pageLabel(candidate, user)) return candidate;
  }
  return '/';
}

// Crumbs from the overview down to the parent of the current page. The current page's own
// back link is the last crumb, so the breadcrumb and the back link always agree.
export function pageTrail(backTo, backLabel, user) {
  const crumbs = [];
  let current = safeBackUrl(backTo);
  while (current && crumbs.length < MAX_DEPTH) {
    const fallback = crumbs.length === 0 && backLabel ? backLabel.replace(/^Back to /, '') : 'Details';
    const label = pageLabel(current, user) ?? fallback;
    crumbs.unshift({ to: current, label: label.charAt(0).toUpperCase() + label.slice(1) });
    if (parse(current).pathname === '/') break;
    current = parentOf(current, user);
  }
  return crumbs;
}

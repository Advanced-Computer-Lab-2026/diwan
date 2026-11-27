import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider, useAuth } from '../context/auth-context.jsx';
import { getStudentSavedDrafts } from '../services/saved-draft-service.js';
import { addStudentDraftCourse, getStudentEligibleCourses, removeStudentDraftCourse } from '../services/eligible-course-service.js';
import { withResultsUrl } from '../services/student-service.js';
import { formatCreditHours, formatDateTime } from '../utils/format.js';

const OLD = '671000000000000000000001';
const WINTER = '671000000000000000000002';
const SPRING = '671000000000000000000003';
const SAVED_AT = '2026-11-01T10:15:00.000Z';
const NEXT_SAVED_AT = '2026-11-08T11:30:00.000Z';
const REASON = 'Extra-hours activation is not integrated.';
const advisor = { _id: 'advisor-a', role: 'advisor', fullName: 'Draft Advisor', email: 'advisor@example.com' };
const student = { studentId: 'PUBLIC-A', fullName: 'Draft Student', major: 'CS', currentSemester: 7 };
const terms = [
  { id: OLD, season: 'Winter', academicYear: '2025/2026', termStart: '2025-09-01T00:00:00Z', termEnd: '2026-01-31T23:59:59Z' },
  { id: WINTER, season: 'Winter', academicYear: '2026/2027', termStart: '2026-09-01T00:00:00Z', termEnd: '2027-01-31T23:59:59Z' },
  { id: SPRING, season: 'Spring', academicYear: '2026/2027', termStart: '2027-02-01T00:00:00Z', termEnd: '2027-06-30T23:59:59Z' },
];
const DRAFT_METADATA = { id: 'draft-a', lastSavedAt: SAVED_AT, extraCreditHoursRequired: 0, activatedExtraCreditHours: null, extraHoursUnavailableReason: REASON };
const course = { id: 'course-a', offeringId: 'offering-a', code: 'CSEN 701', name: 'Advanced Computing', creditHours: 6, type: 'core', plannedSemester: 7, offeringSeasons: ['Winter'], prerequisites: [], selected: false, requiresExtraHours: false, canAdd: true, blockingReasons: [] };

function eligibleData({ studentId = student.studentId, termId = WINTER, draft = {}, ...overrides } = {}) {
  const term = terms.find(({ id }) => id === termId) ?? terms[1];
  return {
    student: { ...student, studentId }, term: { id: termId, season: term.season, academicYear: term.academicYear },
    bachelorProjectSelected: false, unavailableReasons: [], selectionIssues: [], selectedCourses: [], courses: [{ ...course }],
    draft: { ...DRAFT_METADATA, status: 'Draft', version: 4, canAdd: true, blockingReasons: [], canRemove: true, removalBlockingReasons: [], selectedCreditHours: 18, allowedCreditHours: 28, remainingCreditHours: 10, ...draft },
    ...overrides,
  };
}

function savedDraft(termId = WINTER, overrides = {}) {
  const term = terms.find(({ id }) => id === termId);
  return { id: `draft-${termId}`, status: 'Draft', term: { id: termId, season: term.season, academicYear: term.academicYear }, version: 4, lastSavedAt: SAVED_AT, canEdit: true, editBlockingReasons: [], ...overrides };
}

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
function deferred() {
  let resolve;
  const promise = new Promise((yes) => { resolve = yes; });
  return { promise, resolve };
}

function mockApi({ user = advisor, studentType = 'Advising', getEligible, getDrafts, mutate, nextUser = { ...advisor, _id: 'advisor-b' } } = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/auth/login') return response({ user: nextUser });
    if (path === '/api/notifications') return response({ notifications: [] });
    if (path === '/api/terms') return response({ data: terms, total: terms.length });
    if (path.startsWith('/api/eligible-courses/students/')) {
      const url = new URL(path, 'https://diwan.invalid');
      const ids = { studentId: decodeURIComponent(url.pathname.split('/').at(-1)), termId: url.searchParams.get('termId') };
      return getEligible ? getEligible(ids, options) : response(eligibleData(ids));
    }
    if (path.startsWith('/api/schedules/students/') && ['POST', 'DELETE'].includes(options.method)) {
      if (mutate) return mutate(JSON.parse(options.body), options);
      throw new Error(`Unexpected write: ${path}`);
    }
    if (path.startsWith('/api/saved-drafts/students/')) {
      const studentId = decodeURIComponent(path.split('/').at(-1));
      return getDrafts ? getDrafts(studentId, options) : response({ student: { ...student, studentId }, items: [] });
    }
    if (['/api/students/PUBLIC-A', '/api/students/PUBLIC-B'].includes(path)) return response({ student: {
      ...student, studentId: path.split('/').at(-1), id: 'mongo-student', email: 'student@example.com', studentType, accountStatus: 'Active',
    }, term: null });
    if (path.startsWith('/api/advising-schedules/') && path.endsWith('/details')) {
      const studentId = decodeURIComponent(path.split('/').at(-2));
      return response({
        student: { studentId, fullName: student.fullName, major: student.major, currentSemester: student.currentSemester, academicStanding: 'Not available' },
        advisingReasons: [],
        creditHours: 30,
        scheduleStatus: 'Not Started',
        bachelorEligibility: { eligible: false },
      });
    }
    if (path.startsWith('/api/scheduling-preferences/students/')) return response({ preferences: { priorityOrder: [], note: '' } });
    if (path.startsWith('/api/bachelor-projects/students/')) return response({
      student: { ...student, studentId: path.split('/').at(-1) },
      eligibility: { eligible: true, reasons: [], failedCourses: [], incompleteCourses: [], englishIncomplete: [] }, terms: [],
    });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function SessionProbe() {
  const { login } = useAuth();
  return <><Link to="/students/PUBLIC-B">Next student</Link><button onClick={() => login('next@example.com', 'test-password')}>Switch actor</button></>;
}

function mount(path = `/eligible-courses/PUBLIC-A?termId=${WINTER}`) {
  const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /><SessionProbe /></AuthProvider> }], { initialEntries: [path] });
  return { ...render(<RouterProvider router={router} />), router };
}

function metric(label) {
  return within(screen.getByRole('region', { name: 'Draft course addition' })).getByText(label, { selector: 'dt' }).nextElementSibling;
}
function writes(fetch) { return fetch.mock.calls.filter(([, options]) => ['POST', 'DELETE', 'PUT', 'PATCH'].includes(options.method)); }
function saveIndicator() { return screen.getByText(/Changes are saved automatically/); }

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-08T12:00:00.000Z'));
});
afterEach(() => vi.unstubAllGlobals());

describe('requirements 73 and 74 advising drafts', () => {
  it('separates server-selected, standard, required, activated and remaining hours without adding allowances', async () => {
    mockApi({ getEligible: () => response(eligibleData({ draft: { selectedCreditHours: 25, allowedCreditHours: 28, remainingCreditHours: 3, extraCreditHoursRequired: 1, activatedExtraCreditHours: 2, extraHoursUnavailableReason: null } })) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    for (const [label, value] of [['Selected credit hours', 25], ['Allowed standard credit hours', 28], ['Extra credit hours required', 1], ['Activated extra credit hours', 2], ['Remaining standard credit hours', 3]]) {
      expect(metric(label)).toHaveTextContent(formatCreditHours(value));
    }
    expect(screen.queryByRole('button', { name: /save draft|assign slots|pay|activate/i })).not.toBeInTheDocument();
  });

  it('renders unknown metrics as Not available, never zero or null credit hours, with the server reason', async () => {
    mockApi({ getEligible: () => response(eligibleData({ draft: { selectedCreditHours: null, allowedCreditHours: null, remainingCreditHours: null, extraCreditHoursRequired: null } })) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    for (const label of ['Selected credit hours', 'Allowed standard credit hours', 'Extra credit hours required', 'Activated extra credit hours', 'Remaining standard credit hours']) expect(metric(label)).toHaveTextContent(/^Not available$/);
    expect(screen.getByText(REASON)).toBeInTheDocument();
    expect(screen.queryByText(/null credit|0 credit/)).not.toBeInTheDocument();
  });

  it('keeps a normal over-budget shortfall visible alongside zero remaining standard hours', async () => {
    mockApi({ getEligible: () => response(eligibleData({ draft: { selectedCreditHours: 31, remainingCreditHours: 0, extraCreditHoursRequired: 3 } })) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(metric('Extra credit hours required')).toHaveTextContent('3 credit hours');
    expect(metric('Remaining standard credit hours')).toHaveTextContent('0 credit hours');
    expect(screen.getByText(/This selection requires 3 credit hours beyond the standard allowance/)).toHaveTextContent('extra hours require approval and successful payment or confirmed installment deferral');
    expect(metric('Activated extra credit hours')).toHaveTextContent('Not available');
  });

  it('uses the bachelor companion requirement from the server even below standard allowance', async () => {
    mockApi({ getEligible: () => response(eligibleData({ bachelorProjectSelected: true, draft: { selectedCreditHours: 6, remainingCreditHours: 22, extraCreditHoursRequired: 6 } })) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(metric('Extra credit hours required')).toHaveTextContent('6 credit hours');
    expect(screen.getByText(/The bachelor project is selected/)).toHaveTextContent('even below the standard allowance. All accompanying course hours require extra hours.');
  });

  it('requires all new metadata with strict types on GET, POST and DELETE without weakening existing validation', async () => {
    const invalid = [
      ...Object.keys(DRAFT_METADATA).map((key) => ({ [key]: undefined })),
      { id: '' }, { id: 1 }, { lastSavedAt: 'invalid' }, { lastSavedAt: new Date(SAVED_AT) }, { lastSavedAt: 0 },
      { lastSavedAt: '2026-11-01' }, { extraCreditHoursRequired: -1 }, { extraCreditHoursRequired: '3' },
      { activatedExtraCreditHours: -1 }, { activatedExtraCreditHours: Infinity }, { extraHoursUnavailableReason: '' }, { extraHoursUnavailableReason: false },
    ];
    for (const draft of invalid) {
      vi.stubGlobal('fetch', vi.fn(async () => response(eligibleData({ draft }))));
      for (const method of [getStudentEligibleCourses, addStudentDraftCourse, removeStudentDraftCourse]) {
        await expect(method(null, student.studentId, method === getStudentEligibleCourses ? WINTER : { termId: WINTER, courseId: course.id, version: 4 })).rejects.toMatchObject({ status: 502 });
      }
    }
  });

  it('never invents a saved timestamp or claims a draft is saved when its id is null', async () => {
    for (const id of [null, 'draft-a']) {
      const fetch = mockApi({ getEligible: () => response(eligibleData({ draft: { id, lastSavedAt: null } })) });
      const view = mount();
      await screen.findByRole('table', { name: 'Other eligible courses' });
      const indicator = saveIndicator();
      expect(indicator).toHaveAttribute('aria-live', 'polite');
      expect(indicator).not.toHaveAttribute('role');
      expect(indicator).toHaveTextContent(id === null ? 'No saved draft.' : 'Saved. Last saved: Not available. Revision: 4.');
      expect(indicator.querySelector('time')).toBeNull();
      expect(writes(fetch)).toHaveLength(0);
      view.unmount();
    }
  });

  it('shows Saving while Add or Remove is pending and confirms only the returned timestamp and revision', async () => {
    let pending = deferred();
    const fetch = mockApi({ mutate: () => pending.promise });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(saveIndicator().querySelector('time')).toHaveAttribute('datetime', SAVED_AT);
    fireEvent.click(screen.getByRole('button', { name: 'Add CSEN 701 to draft' }));
    expect(saveIndicator()).toHaveTextContent('Saving...');
    expect(saveIndicator()).not.toHaveTextContent('Saved.');
    expect(saveIndicator().querySelector('time')).toBeNull();
    const added = eligibleData({ draft: { version: 5, lastSavedAt: NEXT_SAVED_AT }, courses: [{ ...course, selected: true, canAdd: false }], selectedCourses: [{ id: course.id, code: course.code, name: course.name, creditHours: 6, explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: true, blockingReasons: [] }] });
    await act(async () => pending.resolve(response(added)));
    expect(saveIndicator()).toHaveTextContent(`Saved. Last saved: ${formatDateTime(NEXT_SAVED_AT)}. Revision: 5.`);
    expect(screen.getByRole('status')).toHaveTextContent('CSEN 701 added to the draft.');
    pending = deferred();
    fireEvent.click(screen.getByRole('button', { name: 'Remove CSEN 701 from draft' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove course' }));
    expect(saveIndicator()).toHaveTextContent('Saving...');
    expect(saveIndicator()).not.toHaveTextContent('Saved.');
    await act(async () => pending.resolve(response(eligibleData({ draft: { version: 6, lastSavedAt: '2026-11-08T11:35:00.000Z' } }))));
    expect(saveIndicator()).toHaveTextContent('Revision: 6.');
    expect(saveIndicator().querySelector('time')).toHaveAttribute('datetime', '2026-11-08T11:35:00.000Z');
    expect(writes(fetch).map(([path, options]) => [path, options.method])).toEqual([
      ['/api/schedules/students/PUBLIC-A/courses', 'POST'], ['/api/schedules/students/PUBLIC-A/courses', 'DELETE'],
    ]);
  });

  it('keeps an uncertain save unconfirmed through a failed reload and reconciles only a successful GET', async () => {
    let reads = 0;
    const fetch = mockApi({ getEligible: () => ++reads === 2 ? response({ message: 'Reload unavailable.' }, 503)
      : response(eligibleData({ draft: { version: reads === 1 ? 4 : 9, lastSavedAt: reads === 1 ? SAVED_AT : NEXT_SAVED_AT } })),
    mutate: () => response(eligibleData({ draft: { lastSavedAt: undefined } })) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(screen.getByRole('button', { name: 'Add CSEN 701 to draft' }));
    await screen.findByRole('alert');
    expect(saveIndicator()).toHaveTextContent('Save unconfirmed.');
    expect(saveIndicator()).not.toHaveTextContent('Saved.');
    expect(saveIndicator().querySelector('time')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await screen.findByText('Reload unavailable.');
    expect(screen.getByText(/Save unconfirmed\. The server/)).toBeInTheDocument();
    expect(screen.queryByText(/Saved\. Last saved/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(saveIndicator()).toHaveTextContent('Revision: 9.');
    expect(saveIndicator().querySelector('time')).toHaveAttribute('datetime', NEXT_SAVED_AT);
    expect(writes(fetch)).toHaveLength(1);
    expect(reads).toBe(3);
  });

  it('lists all returned drafts once in server order with exact terms, closed views and a disabled missing term', async () => {
    for (const role of ['advisor', 'coordinator']) {
      const items = [savedDraft(SPRING), savedDraft(WINTER), savedDraft(OLD, { canEdit: false, editBlockingReasons: ['The advising deadline has closed.'] }), savedDraft(WINTER, { id: 'orphan', term: null, version: null, lastSavedAt: null, canEdit: false, editBlockingReasons: ['The academic term was removed.'] })];
      const fetch = mockApi({ user: { ...advisor, role }, getDrafts: () => response({ student, items }) });
      const view = mount(withResultsUrl('/students/PUBLIC-A', '/students?q=Ada&page=3'));
      const table = await screen.findByRole('table', { name: 'Saved drafts' });
      const rows = within(table).getAllByRole('row').slice(1);
      expect(rows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual(['Spring 2026/2027', 'Winter 2026/2027', 'Winter 2025/2026', 'Not available']);
      expect(screen.getAllByRole('heading', { name: 'Saved drafts' })).toHaveLength(1);
      expect(within(rows[0]).getByRole('link', { name: 'Continue draft' })).toHaveAttribute('href', `/eligible-courses/PUBLIC-A?${new URLSearchParams({ termId: SPRING, returnTo: '/students?q=Ada&page=3' })}`);
      expect(within(rows[2]).getByRole('link', { name: 'View draft' })).toHaveAttribute('href', expect.stringContaining(`termId=${OLD}`));
      expect(rows[2]).toHaveTextContent('The advising deadline has closed.');
      expect(within(rows[3]).getByRole('link', { name: 'View draft' })).toHaveAttribute('aria-disabled', 'true');
      expect(within(rows[3]).getByRole('link')).not.toHaveAttribute('href');
      expect(rows[3]).toHaveTextContent('The saved term is unavailable.');
      expect(rows[3].querySelector('time')).toBeNull();
      expect(table.closest('.panel').parentElement.closest('.panel')).toBeNull();
      expect(writes(fetch)).toHaveLength(0);
      view.unmount();
    }
  });

  it('resumes and reloads the exact historical student term, not the current year, with a back path to Saved drafts', async () => {
    const returnTo = '/students?q=Ada&major=CS&page=3';
    const fetch = mockApi({ getDrafts: () => response({ student, items: [savedDraft(OLD, { canEdit: false, editBlockingReasons: ['The advising deadline has closed.'] })] }),
      getEligible: (ids) => response(eligibleData({ ...ids, draft: { canAdd: false, blockingReasons: ['The advising deadline has closed.'], canRemove: false, removalBlockingReasons: ['The advising deadline has closed.'] } })) });
    const view = mount(withResultsUrl('/students/PUBLIC-A', returnTo));
    fireEvent.click(await screen.findByRole('link', { name: 'View draft' }));
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.getByRole('combobox', { name: 'Academic term' })).toHaveValue(OLD);
    expect(screen.getByText('Selected term').parentElement).toHaveTextContent('Winter 2025/2026');
    expect(screen.getByRole('button', { name: 'Add CSEN 701 to draft' })).toBeDisabled();
    const path = view.router.state.location.pathname + view.router.state.location.search;
    expect(path.match(/\?/g)).toHaveLength(1);
    view.unmount();
    mount(path);
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.getByRole('combobox', { name: 'Academic term' })).toHaveValue(OLD);
    fireEvent.click(screen.getByRole('link', { name: 'Back to student details' }));
    await screen.findByRole('table', { name: 'Saved drafts' });
    expect(screen.getByRole('link', { name: 'Back to student results' })).toHaveAttribute('href', returnTo);
    expect(fetch.mock.calls.filter(([path]) => path.startsWith('/api/eligible-courses/')).map(([path]) => path)).toEqual(Array(2).fill(`/api/eligible-courses/students/PUBLIC-A?termId=${OLD}`));
    expect(writes(fetch)).toHaveLength(0);
  });

  it('keeps an empty saved-draft panel static without a Create or Save action or a success live announcement', async () => {
    const fetch = mockApi();
    mount('/students/PUBLIC-A');
    const empty = await screen.findByRole('heading', { name: 'No saved drafts yet' });
    expect(empty.closest('[role="status"]')).toBeNull();
    expect(screen.queryByRole('button', { name: /create draft|save draft/i })).not.toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(0);
  });

  it('loads and retries saved drafts independently of the rest of student details', async () => {
    const pending = deferred();
    let reads = 0;
    const fetch = mockApi({ getDrafts: () => ++reads === 1 ? pending.promise : response({ student, items: [savedDraft()] }) });
    mount('/students/PUBLIC-A');
    await screen.findByRole('heading', { name: 'Student pages' });
    expect(screen.getByRole('heading', { name: student.fullName })).toBeInTheDocument();
    // Every other panel finishes loading; only the saved drafts are still waiting
    await waitFor(() => expect(screen.getAllByRole('heading', { name: 'Loading records' })).toHaveLength(1));
    expect(screen.getByRole('heading', { name: 'Loading records' }).closest('[role="status"]')).toBeInTheDocument();
    await act(async () => pending.resolve(response({ message: 'Saved drafts unavailable.' }, 503)));
    expect(screen.getByRole('alert')).toHaveTextContent('Saved drafts unavailable.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('table', { name: 'Saved drafts' });
    expect(fetch.mock.calls.filter(([path]) => path === '/api/students/PUBLIC-A')).toHaveLength(1);
    expect(reads).toBe(2);
  });

  it('preserves saved-draft permission and missing-record errors instead of claiming an empty list', async () => {
    for (const status of [403, 404]) {
      mockApi({ getDrafts: () => response({ message: 'Draft access unavailable.' }, status) });
      const view = mount('/students/PUBLIC-A');
      expect(await screen.findByRole('alert')).toHaveTextContent(status === 403 ? 'Access not permitted' : 'Record not found');
      expect(screen.queryByText('No saved drafts yet')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: student.fullName })).toBeInTheDocument();
      view.unmount();
    }
  });

  it('aborts a stale student read and never displays its drafts after navigation', async () => {
    const pending = deferred();
    let signal;
    mockApi({ getDrafts: (studentId, options) => {
      if (studentId === 'PUBLIC-A') { signal = options.signal; return pending.promise; }
      return response({ student: { ...student, studentId }, items: [] });
    } });
    mount('/students/PUBLIC-A');
    await waitFor(() => expect(signal).toBeDefined());
    fireEvent.click(screen.getByRole('link', { name: 'Next student' }));
    await screen.findByText('No saved drafts yet');
    expect(signal.aborted).toBe(true);
    await act(async () => pending.resolve(response({ student, items: [savedDraft()] })));
    expect(screen.queryByRole('table', { name: 'Saved drafts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Continue draft' })).not.toBeInTheDocument();
  });

  it('refetches for a new actor and ignores the previous actor response', async () => {
    const pending = deferred();
    let reads = 0;
    let oldSignal;
    mockApi({ getDrafts: (_id, { signal }) => {
      if (++reads === 1) { oldSignal = signal; return pending.promise; }
      return response({ student, items: [] });
    } });
    mount('/students/PUBLIC-A');
    await waitFor(() => expect(oldSignal).toBeDefined());
    fireEvent.click(screen.getByRole('button', { name: 'Switch actor' }));
    await screen.findByText('No saved drafts yet');
    expect(oldSignal.aborted).toBe(true);
    await act(async () => pending.resolve(response({ student, items: [savedDraft()] })));
    expect(reads).toBe(2);
    expect(screen.queryByRole('link', { name: 'Continue draft' })).not.toBeInTheDocument();
  });

  it('clears saved drafts and aborts their read on session expiry without leaking a late response', async () => {
    const pending = deferred();
    let signal;
    mockApi({ getDrafts: (_id, options) => { signal = options.signal; return pending.promise; } });
    mount('/students/PUBLIC-A');
    await waitFor(() => expect(signal).toBeDefined());
    act(() => window.dispatchEvent(new Event('diwan:session-expired')));
    await screen.findByRole('heading', { name: 'Sign in to Diwan' });
    expect(signal.aborted).toBe(true);
    await act(async () => pending.resolve(response({ student, items: [savedDraft()] })));
    expect(screen.queryByRole('heading', { name: 'Saved drafts' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Continue draft' })).not.toBeInTheDocument();
  });

  it('does not fetch or expose saved drafts for administrators, students, or normal-student targets', async () => {
    for (const [role, studentType] of [['admin', 'Advising'], ['student', 'Advising'], ['student', 'Normal'], ['advisor', 'Normal'], ['coordinator', 'Normal']]) {
      const fetch = mockApi({ user: { ...advisor, role, studentType, studentId: 'PUBLIC-A' }, studentType });
      const view = mount('/students/PUBLIC-A');
      await screen.findByRole('heading', { name: role === 'student' ? 'This page is not available to your role.' : student.fullName });
      expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/saved-drafts/'))).toBe(false);
      expect(screen.queryByRole('heading', { name: 'Saved drafts' })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('encodes public ids, only reads with cancellation, and rejects invalid or wrong-student saved-draft records', async () => {
    const studentId = 'PUBLIC/A & B';
    const data = { student: { ...student, studentId }, items: [savedDraft()] };
    const controller = new AbortController();
    const fetch = vi.fn(async () => response(data));
    vi.stubGlobal('fetch', fetch);
    await getStudentSavedDrafts(null, studentId, { signal: controller.signal, method: 'POST', body: {} });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/saved-drafts/students/PUBLIC%2FA%20%26%20B', {
      method: 'GET', signal: controller.signal, credentials: 'include', headers: {},
    });
    controller.abort();
    await expect(getStudentSavedDrafts(null, studentId, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    const invalid = [
      { student: { ...student, studentId: 'OTHER' } }, { items: undefined },
      ...Object.keys(savedDraft()).map((key) => ({ items: [{ ...savedDraft(), [key]: undefined }] })),
      ...[{ status: 'Processed' }, { id: '' }, { version: -1 }, { version: '4' }, { lastSavedAt: 'invalid' }, { lastSavedAt: new Date(SAVED_AT) }, { canEdit: 'true' }, { editBlockingReasons: [''] }, { term: { id: WINTER, season: 'Autumn', academicYear: '2026/2027' } }].map((draft) => ({ items: [{ ...savedDraft(), ...draft }] })),
    ];
    for (const overrides of invalid) {
      vi.stubGlobal('fetch', vi.fn(async () => response({ student, items: [], ...overrides })));
      await expect(getStudentSavedDrafts(null, student.studentId)).rejects.toMatchObject({ status: 502, message: 'The server returned an invalid saved-drafts record.' });
    }
  });
});

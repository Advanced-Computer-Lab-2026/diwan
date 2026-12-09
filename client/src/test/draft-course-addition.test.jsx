import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider, useLocation } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { pageCalls } from './shell-requests.js';
import { addStudentDraftCourse, getStudentEligibleCourses } from '../services/eligible-course-service.js';
import { formatCreditHours } from '../utils/format.js';

const WINTER = '671000000000000000000002';
const SUMMER = '671000000000000000000004';
const DRAFT_METADATA = { id: 'draft-a', lastSavedAt: '2026-11-08T10:00:00.000Z', extraCreditHoursRequired: 0, activatedExtraCreditHours: null, extraHoursUnavailableReason: 'Extra-hours activation is not integrated.' };
const student = { studentId: 'PUBLIC-A', fullName: 'Draft Student', major: 'CS', currentSemester: 7 };
const terms = [
  { id: WINTER, season: 'Winter', academicYear: '2026/2027', termStart: '2026-09-01T00:00:00Z', termEnd: '2027-01-31T23:59:59Z' },
  { id: SUMMER, season: 'Summer', academicYear: '2026/2027', termStart: '2027-07-01T00:00:00Z', termEnd: '2027-08-31T23:59:59Z' },
];
const courses = [
  { id: 'course-a', offeringId: 'offering-a', code: 'CSEN 701', name: 'Advanced Computing', creditHours: 6, type: 'core', plannedSemester: 7, offeringSeasons: ['Winter'], prerequisites: [], selected: false, requiresExtraHours: false, canAdd: true, blockingReasons: [] },
  { id: 'course-b', offeringId: 'offering-b', code: 'CSEN 703', name: 'Computing Elective', creditHours: 3, type: 'elective', plannedSemester: 7, offeringSeasons: ['Winter'], prerequisites: [], selected: false, requiresExtraHours: false, canAdd: true, blockingReasons: [] },
];

function eligibleData({ termId = WINTER, studentId = student.studentId, version = 4, selected = [], ...overrides } = {}) {
  const term = terms.find(({ id }) => id === termId) ?? terms[0];
  const selectedHours = 12 + courses.filter(({ id }) => selected.includes(id)).reduce((hours, course) => hours + course.creditHours, 0);
  return {
    student: { ...student, studentId }, term: { id: termId, season: term.season, academicYear: term.academicYear },
    bachelorProjectSelected: false, unavailableReasons: [], selectionIssues: [],
    selectedCourses: courses.filter(({ id }) => selected.includes(id)).map(({ id, code, name, creditHours }) => ({ id, code, name, creditHours, explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: true, blockingReasons: [] })),
    draft: { ...DRAFT_METADATA, status: 'Draft', version, canAdd: true, blockingReasons: [], canRemove: true, removalBlockingReasons: [], selectedCreditHours: selectedHours, allowedCreditHours: 30, remainingCreditHours: 30 - selectedHours },
    courses: courses.map((course) => ({ ...course, selected: selected.includes(course.id), canAdd: !selected.includes(course.id) })),
    ...overrides,
  };
}

function response(data, status = 200) { return { ok: status < 400, status, json: async () => data }; }
function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function mockApi({ role = 'advisor', studentType = 'Advising', getEligible, addCourse } = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    if (path === '/api/auth/me') return response({ user: { _id: 'staff-id', fullName: 'Staff', email: 'staff@example.com', role, studentType } });
    if (path === '/api/terms') return response({ data: terms, total: terms.length });
    if (path.startsWith('/api/eligible-courses/students/')) {
      const url = new URL(path, 'https://diwan.invalid');
      const studentId = decodeURIComponent(url.pathname.split('/').at(-1));
      const termId = url.searchParams.get('termId');
      return getEligible ? getEligible({ studentId, termId }, options) : response(eligibleData({ studentId, termId }));
    }
    if (path.startsWith('/api/schedules/students/') && options.method === 'POST') {
      return addCourse ? addCourse(JSON.parse(options.body), options) : response({ message: 'Unexpected addition.' }, 500);
    }
    return response({ message: `Unexpected request: ${path}` }, 404);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function NavigationProbe() {
  const location = useLocation();
  return <>
    <span aria-label="Current route">{location.pathname}{location.search}</span>
    <Link to={`/eligible-courses/PUBLIC-B?termId=${WINTER}`}>Next student</Link>
  </>;
}

function mount(path = `/eligible-courses/PUBLIC-A?termId=${WINTER}`) {
  const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /><NavigationProbe /></AuthProvider> }], { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
}

function addButton(code = 'CSEN 701') { return screen.getByRole('button', { name: `Add ${code} to draft` }); }
function writes(fetch) { return fetch.mock.calls.filter(([, options]) => options.method === 'POST'); }
function expectHours(selected, allowed, remaining) {
  const panel = screen.getByRole('region', { name: 'Draft course addition' });
  for (const [label, value] of [['Selected credit hours', selected], ['Allowed standard credit hours', allowed], ['Remaining standard credit hours', remaining]]) {
    expect(within(panel).getByText(label).parentElement).toHaveTextContent(`${label}${typeof value === 'number' ? formatCreditHours(value) : value}`);
  }
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-11-08T00:30:00Z'));
});
afterEach(() => vi.unstubAllGlobals());

describe('requirement 71 draft-course addition', () => {
  it('replaces the full snapshot on success and uses the returned version for the next add', async () => {
    const selected = [];
    const fetch = mockApi({ role: 'coordinator', addCourse: ({ courseId, version }) => {
      selected.push(courseId);
      return response(eligibleData({ version: version + 1, selected }));
    } });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expectHours(12, 30, 18);
    fireEvent.click(addButton());
    expect(await screen.findByRole('status')).toHaveTextContent('CSEN 701 added to the draft.');
    expectHours(18, 30, 12);
    expect(screen.queryByRole('button', { name: 'Add CSEN 701 to draft' })).not.toBeInTheDocument();
    fireEvent.click(addButton('CSEN 703'));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('CSEN 703 added to the draft.'));
    expectHours(21, 30, 9);
    expect(screen.getAllByRole('cell', { name: 'Already selected' })).toHaveLength(2);
    expect(writes(fetch).map(([, options]) => JSON.parse(options.body))).toEqual([
      { termId: WINTER, courseId: 'course-a', version: 4 }, { termId: WINTER, courseId: 'course-b', version: 5 },
    ]);
    expect(fetch.mock.calls.filter(([path]) => path.startsWith('/api/eligible-courses/'))).toHaveLength(1);
  });

  it('keeps the existing selected status and replaces the selected row action with Already selected', async () => {
    const fetch = mockApi({ getEligible: () => response(eligibleData({ selected: ['course-a'] })) });
    mount();
    const table = await screen.findByRole('table', { name: 'Other eligible courses' });
    const row = within(table).getByRole('row', { name: /CSEN 701/ });
    expect(within(row).getByRole('cell', { name: 'Selected in schedule' })).toBeInTheDocument();
    expect(within(row).getByRole('cell', { name: 'Already selected' })).toBeInTheDocument();
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    expect(addButton('CSEN 703')).toBeEnabled();
    expect(writes(fetch)).toHaveLength(0);
  });

  it('shows server context blockers without hiding academically eligible courses or creating a draft', async () => {
    const cases = [
      [null, 'No existing draft schedule.', {}],
      ['Ready for Student Review', 'Only an existing Draft can be changed.', {}],
      ['Processed', 'Processed schedules cannot be changed.', {}],
      ['Draft', 'The advising deadline has closed.', {}],
      ['Draft', 'All mandatory courses must be selected first.', {}],
      ['Draft', 'GPA is unknown; the standard allowance cannot be determined.', {}],
      ['Draft', 'The standard allowance for semester 1 is undefined.', { student: { ...student, currentSemester: 1 } }],
      ['Draft', 'The standard allowance for semester 2 is undefined.', { student: { ...student, currentSemester: 2 } }],
      ['Draft', 'Existing selections are invalid.', {}],
      ['Draft', 'Bachelor-project accompanying courses require unavailable financial checks.', { bachelorProjectSelected: true }],
      ['Draft', 'Extra-hour approval and financial settlement are currently unavailable.', {}],
    ];
    for (const [status, reason, overrides] of cases) {
      const data = eligibleData(overrides);
      data.draft = { ...data.draft, status, version: status === null ? null : 4, canAdd: false, blockingReasons: [reason], canRemove: status === 'Draft', removalBlockingReasons: status === 'Draft' ? [] : ['Only an existing Draft can have courses removed.'], allowedCreditHours: null, remainingCreditHours: null };
      const fetch = mockApi({ getEligible: () => response(data) });
      const view = mount();
      await screen.findByRole('table', { name: 'Other eligible courses' });
      expect(screen.getByText(reason)).toBeInTheDocument();
      expect(screen.getByRole('cell', { name: 'Advanced Computing' })).toBeInTheDocument();
      expect(addButton()).toBeDisabled();
      expect(addButton('CSEN 703')).toBeDisabled();
      expectHours(12, 'Not available', 'Not available');
      fireEvent.click(addButton());
      expect(writes(fetch)).toHaveLength(0);
      view.unmount();
    }
  });

  it('explains an individual standard-budget block while leaving an affordable course actionable', async () => {
    const reason = 'This course exceeds the remaining standard credit-hour allowance.';
    const data = eligibleData();
    data.draft = { ...data.draft, selectedCreditHours: 23, allowedCreditHours: 27, remainingCreditHours: 4 };
    data.courses[0] = { ...data.courses[0], canAdd: false, blockingReasons: [reason] };
    mockApi({ getEligible: () => response(data) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(addButton()).toBeDisabled();
    expect(addButton('CSEN 703')).toBeEnabled();
    expect(within(screen.getByRole('row', { name: /CSEN 701/ })).getByText(reason)).toBeInTheDocument();
    expectHours(23, 27, 4);
    expect(screen.queryByRole('button', { name: /save|remove|extra hours/i })).not.toBeInTheDocument();
  });

  it('synchronously prevents duplicate writes and disables all adds and the term picker while pending', async () => {
    const pending = deferred();
    const fetch = mockApi({ addCourse: () => pending.promise });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    const button = addButton();
    act(() => { button.click(); button.click(); addButton('CSEN 703').click(); });
    expect(writes(fetch)).toHaveLength(1);
    expect(addButton()).toBeDisabled();
    expect(addButton()).toHaveTextContent('Adding...');
    expect(addButton()).toHaveAttribute('aria-busy', 'true');
    expect(addButton('CSEN 703')).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Academic term' })).toBeDisabled();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: SUMMER } });
    expect(screen.getByLabelText('Current route')).toHaveTextContent(`termId=${WINTER}`);
    await act(async () => pending.resolve(response(eligibleData({ version: 5, selected: ['course-a'] }))));
    expect(addButton('CSEN 703')).toBeEnabled();
    expect(screen.getByRole('combobox')).toBeEnabled();
  });

  it('blocks route navigation and beforeunload only while the add is in progress', async () => {
    const pending = deferred();
    mockApi({ addCourse: () => pending.promise });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(addButton());
    const unloading = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloading);
    expect(unloading.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Next student' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save in progress' });
    expect(dialog).toHaveTextContent('Leaving or refreshing does not cancel a request already sent to the server.');
    expect(within(dialog).queryByRole('button', { name: 'Discard changes' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/eligible-courses/PUBLIC-A');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep editing' }));
    await act(async () => pending.resolve(response(eligibleData({ version: 5, selected: ['course-a'] }))));
    const finished = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(finished);
    expect(finished.defaultPrevented).toBe(false);
    fireEvent.click(screen.getByRole('link', { name: 'Next student' }));
    await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent('/eligible-courses/PUBLIC-B'));
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.queryByText('CSEN 701 added to the draft.')).not.toBeInTheDocument();
  });

  it('locks every add after HTTP failures, conflicts, network errors and unexpected abort errors without replaying', async () => {
    for (const failure of [400, 403, 404, 409, 500, new TypeError('Network connection lost.'), new DOMException('Transport aborted.', 'AbortError')]) {
      const fetch = mockApi({ addCourse: () => {
        if (typeof failure !== 'number') throw failure;
        return response({ message: failure === 409 ? 'The draft version has changed.' : 'Course addition rejected.' }, failure);
      } });
      const view = mount();
      await screen.findByRole('table', { name: 'Other eligible courses' });
      fireEvent.click(addButton());
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('the request will not be replayed');
      expect(addButton()).toBeDisabled();
      expect(addButton('CSEN 703')).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Reload courses' })).toBeEnabled();
      expect(screen.getByRole('combobox')).toBeEnabled();
      fireEvent.click(addButton());
      expect(writes(fetch)).toHaveLength(1);
      expect(screen.queryByText('Selected in schedule')).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('requires an explicit fresh GET after conflict, preserves the URL, and adds with the newly read version', async () => {
    const fresh = deferred();
    let reads = 0;
    let attempts = 0;
    const fetch = mockApi({
      getEligible: (ids) => ++reads === 1 ? response(eligibleData(ids)) : fresh.promise,
      addCourse: ({ version }) => ++attempts === 1 ? response({ message: 'Draft changed; reload it.' }, 409)
        : response(eligibleData({ version: version + 1, selected: ['course-a'] })),
    });
    const path = `/eligible-courses/PUBLIC-A?termId=${WINTER}&view=academic&returnTo=%2Fstudents%3Fq%3DAda%26page%3D3`;
    mount(path);
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(addButton());
    await screen.findByRole('alert');
    expect(reads).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await waitFor(() => expect(reads).toBe(2));
    expect(screen.queryByRole('button', { name: /Add CSEN/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload courses' })).toBeDisabled();
    expect(screen.getByRole('combobox')).toBeEnabled();
    expect(screen.getByLabelText('Current route')).toHaveTextContent(path);
    expect(writes(fetch)).toHaveLength(1);
    await act(async () => fresh.resolve(response(eligibleData({ version: 11 }))));
    expect(addButton()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(addButton());
    await screen.findByText('CSEN 701 added to the draft.');
    expect(JSON.parse(writes(fetch)[1][1].body)).toEqual({ termId: WINTER, courseId: 'course-a', version: 11 });
    expect(fetch.mock.calls.filter(([url]) => url === '/api/terms')).toHaveLength(1);
    expect(fetch.mock.calls.filter(([url]) => url.startsWith('/api/eligible-courses/')).map(([url]) => url)).toEqual([
      `/api/eligible-courses/students/PUBLIC-A?termId=${WINTER}`, `/api/eligible-courses/students/PUBLIC-A?termId=${WINTER}`,
    ]);
  });

  it('recovers via GET when the server commits but returns malformed DTO or unreadable JSON', async () => {
    for (const invalidJson of [false, true]) {
      let committed = false;
      const fetch = mockApi({
        getEligible: () => response(eligibleData({ version: committed ? 5 : 4, selected: committed ? ['course-a'] : [] })),
        addCourse: () => {
          committed = true;
          return invalidJson ? { ok: true, status: 200, json: async () => { throw new SyntaxError('Invalid JSON'); } }
            : response(eligibleData({ draft: undefined }));
        },
      });
      const view = mount();
      await screen.findByRole('table', { name: 'Other eligible courses' });
      fireEvent.click(addButton());
      await screen.findByRole('alert');
      expect(committed).toBe(true);
      expect(addButton()).toBeDisabled();
      expect(screen.queryByText('Already selected')).not.toBeInTheDocument();
      expectHours(12, 30, 18);
      fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
      await screen.findByRole('cell', { name: 'Already selected' });
      expectHours(18, 30, 12);
      expect(addButton('CSEN 703')).toBeEnabled();
      expect(writes(fetch)).toHaveLength(1);
      view.unmount();
    }
  });

  it('aborts an unmounted write and ignores its late response in a new student panel', async () => {
    const pending = deferred();
    let signal;
    const fetch = mockApi({ addCourse: (_body, options) => { signal = options.signal; return pending.promise; } });
    const view = mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(addButton());
    expect(signal.aborted).toBe(false);
    view.unmount();
    expect(signal.aborted).toBe(true);
    mount(`/eligible-courses/PUBLIC-B?termId=${WINTER}`);
    await screen.findByRole('table', { name: 'Other eligible courses' });
    await act(async () => pending.resolve(response(eligibleData({ version: 5, selected: ['course-a'] }))));
    expect(screen.getByText('Student PUBLIC-B')).toBeInTheDocument();
    expect(addButton()).toBeEnabled();
    expect(screen.queryByText('CSEN 701 added to the draft.')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(1);
  });

  it('isolates saved snapshots, success notices and failure locks by student and term', async () => {
    let attempts = 0;
    mockApi({ addCourse: ({ termId }) => ++attempts === 1 ? response(eligibleData({ termId, selected: ['course-a'], version: 5 }))
      : response({ message: 'Summer addition failed.' }, 409) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(addButton());
    await screen.findByText('CSEN 701 added to the draft.');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: SUMMER } });
    await waitFor(() => expect(screen.getByLabelText('Current route')).toHaveTextContent(`termId=${SUMMER}`));
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.queryByText('CSEN 701 added to the draft.')).not.toBeInTheDocument();
    expect(addButton()).toBeEnabled();
    fireEvent.click(addButton());
    await screen.findByText('Summer addition failed.');
    fireEvent.click(screen.getByRole('link', { name: 'Next student' }));
    await screen.findByText('Student PUBLIC-B');
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(addButton()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reload courses' })).not.toBeInTheDocument();
  });

  it('encodes the public identifier, whitelists POST body and options, and forwards cancellation', async () => {
    const studentId = 'PUBLIC/A & B';
    const termId = 'term/Winter & 2026?';
    const controller = new AbortController();
    const fetch = vi.fn(async () => response(eligibleData({ studentId, termId })));
    vi.stubGlobal('fetch', fetch);
    const result = await addStudentDraftCourse(null, studentId, {
      termId, courseId: 'course-a', version: 4, selected: true, offeringId: 'ignore', bypassFinance: true,
    }, { signal: controller.signal, method: 'DELETE', body: { version: 99 }, headers: { 'X-Bypass': 'true' } });
    expect(result.draft.version).toBe(4);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/schedules/students/PUBLIC%2FA%20%26%20B/courses', {
      method: 'POST', body: JSON.stringify({ termId, courseId: 'course-a', version: 4 }), signal: controller.signal,
      credentials: 'include', headers: { 'Content-Type': 'application/json' },
    });
    controller.abort();
    await expect(addStudentDraftCourse(null, studentId, { termId, courseId: 'course-a', version: 4 }, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('denies administrator and student roles before exposing actions or fetching eligibility', async () => {
    for (const [role, studentType] of [['admin', 'Advising'], ['student', 'Advising'], ['student', 'Normal']]) {
      const fetch = mockApi({ role, studentType });
      const view = mount();
      await screen.findByRole('heading', { name: 'This page is not available to your role.' });
      expect(pageCalls(fetch).map(([url]) => url)).toEqual(['/api/auth/me']);
      expect(screen.queryByRole('button', { name: /Add .* to draft/ })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('validates required draft context and course annotations identically for GET and POST', async () => {
    const invalid = [
      { draft: undefined }, { draft: null },
      ...['status', 'version', 'canAdd', 'blockingReasons', 'selectedCreditHours', 'allowedCreditHours', 'remainingCreditHours'].map((key) => {
        const draft = { ...eligibleData().draft };
        delete draft[key];
        return { draft };
      }),
      { draft: { ...eligibleData().draft, status: 'Pending Approval' } },
      { draft: { ...eligibleData().draft, version: 1.5 } },
      { draft: { ...eligibleData().draft, remainingCreditHours: '18' } },
      { draft: { ...eligibleData().draft, blockingReasons: [''] } },
      { draft: { ...eligibleData().draft, status: null, version: null, canAdd: false, blockingReasons: [] } },
      { courses: [{ ...courses[0], canAdd: undefined }] },
      { courses: [{ ...courses[0], canAdd: 'true' }] },
      { courses: [{ ...courses[0], blockingReasons: undefined }] },
      { courses: [{ ...courses[0], blockingReasons: [null] }] },
      { student: { ...student, studentId: 'WRONG' } },
      { term: { id: SUMMER, season: 'Summer', academicYear: '2026/2027' } },
    ];
    for (const overrides of invalid) {
      vi.stubGlobal('fetch', vi.fn(async () => response(eligibleData(overrides))));
      await expect(getStudentEligibleCourses(null, student.studentId, WINTER)).rejects.toMatchObject({ status: 502, message: 'The server returned an invalid eligible-courses record.' });
      await expect(addStudentDraftCourse(null, student.studentId, { termId: WINTER, courseId: 'course-a', version: 4 })).rejects.toMatchObject({ status: 502, message: 'The server returned an invalid eligible-courses record.' });
    }
  });

  it('keeps invalid stored status or version diagnostics readable without enabling additions', async () => {
    for (const [status, version] of [['Draft', null], [null, 4]]) {
      const reason = 'The stored schedule must be repaired before adding courses.';
      const data = eligibleData();
      data.draft = { ...data.draft, status, version, canAdd: false, blockingReasons: [reason], canRemove: false, removalBlockingReasons: ['The stored schedule must be repaired before removing courses.'] };
      data.courses = data.courses.map((course) => ({ ...course, canAdd: false, blockingReasons: [reason] }));
      mockApi({ getEligible: () => response(data) });
      const view = mount();
      await screen.findByRole('table', { name: 'Other eligible courses' });
      expect(screen.getByText(reason)).toBeInTheDocument();
      expect(addButton()).toBeDisabled();
      view.unmount();
    }
  });

  it('refuses missing or noninteger draft versions before sending a write', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const version of [null, undefined, '4', 1.5, -1, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1]) {
      await expect(addStudentDraftCourse(null, student.studentId, { termId: WINTER, courseId: 'course-a', version })).rejects.toMatchObject({ status: 400 });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not optimistically change selected flags or server hour values before acknowledgement', async () => {
    const pending = deferred();
    mockApi({ addCourse: () => pending.promise });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(addButton());
    expect(screen.queryByText('Already selected')).not.toBeInTheDocument();
    expect(screen.queryByText('Selected in schedule')).not.toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: 'Eligible' })).toHaveLength(2);
    expectHours(12, 30, 18);
    expect(screen.queryByText('CSEN 701 added to the draft.')).not.toBeInTheDocument();
    const updated = eligibleData({ version: 9, selected: ['course-a'] });
    updated.draft = { ...updated.draft, selectedCreditHours: 19, allowedCreditHours: 27, remainingCreditHours: 8 };
    updated.courses[1] = { ...updated.courses[1], canAdd: false, blockingReasons: ['The server now blocks another addition.'] };
    await act(async () => pending.resolve(response(updated)));
    expect(screen.getByRole('cell', { name: 'Already selected' })).toBeInTheDocument();
    expectHours(19, 27, 8);
    expect(addButton('CSEN 703')).toBeDisabled();
    expect(screen.getByText('The server now blocks another addition.')).toBeInTheDocument();
  });

  it('keeps the recovery lock after a failed reload until a subsequent GET succeeds', async () => {
    let reads = 0;
    const fetch = mockApi({ getEligible: () => ++reads === 2 ? response({ message: 'Read service unavailable.' }, 503)
      : response(eligibleData({ version: reads === 1 ? 4 : 12 })), addCourse: () => { throw new TypeError('Uncertain write.'); } });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(addButton());
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await screen.findByText('Read service unavailable.');
    expect(screen.queryByRole('button', { name: /Add .* to draft/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reload courses' })).toBeEnabled();
    expect(writes(fetch)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(addButton()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(reads).toBe(3);
    expect(writes(fetch)).toHaveLength(1);
  });
});

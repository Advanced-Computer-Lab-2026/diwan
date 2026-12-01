import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider, useLocation, useNavigate } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { pageCalls } from './shell-requests.js';
import { getStudentEligibleCourses } from '../services/eligible-course-service.js';
import { withResultsUrl } from '../services/student-service.js';

const NOW = Date.parse('2026-11-08T00:30:00Z');
const OLD = '671000000000000000000001';
const WINTER = '671000000000000000000002';
const SPRING = '671000000000000000000003';
const SUMMER = '671000000000000000000004';
const DRAFT_METADATA = { id: null, lastSavedAt: null, extraCreditHoursRequired: null, activatedExtraCreditHours: null, extraHoursUnavailableReason: 'Extra-hours activation is not integrated.' };
const student = { studentId: 'PUBLIC-A', fullName: 'Eligible Student', major: 'CS', currentSemester: 7 };
const course = {
  id: 'course-core', offeringId: 'offering-core', code: 'CSEN 701', name: 'Advanced Computing', creditHours: 6,
  type: 'core', plannedSemester: 7, offeringSeasons: ['Winter', 'Summer'],
  prerequisites: [{ id: 'course-prerequisite', code: 'CSEN 401', name: 'Computing Foundations' }],
  selected: false, requiresExtraHours: false, canAdd: false, blockingReasons: [],
};

function term(id, season, academicYear, termStart, termEnd) {
  return { id, season, academicYear, name: `${season} ${academicYear}`, termStart, termEnd, isAdvisingOpen: false };
}

const terms = [
  term(SUMMER, 'Summer', '2026/2027', '2027-07-01T00:00:00Z', '2027-08-31T23:59:59Z'),
  term(OLD, 'Winter', '2025/2026', '2025-09-01T00:00:00Z', '2026-01-31T23:59:59Z'),
  term(SPRING, 'Spring', '2026/2027', '2027-02-10T00:00:00Z', '2027-06-30T23:59:59Z'),
  term(WINTER, 'Winter', '2026/2027', '2026-11-08T03:00:00+03:00', '2027-02-01T00:00:00+02:00'),
];

function eligibleData(termId = WINTER, studentId = student.studentId, overrides = {}) {
  const selectedTerm = terms.find((candidate) => candidate.id === termId);
  return {
    student: { ...student, studentId, ...(studentId === 'PUBLIC-B' ? { fullName: 'Next Eligible Student' } : {}) },
    term: { id: termId, season: selectedTerm?.season ?? 'Winter', academicYear: selectedTerm?.academicYear ?? '2026/2027' },
    bachelorProjectSelected: false, unavailableReasons: [], selectionIssues: [], selectedCourses: [], courses: [course],
    draft: { ...DRAFT_METADATA, status: null, version: null, canAdd: false, blockingReasons: ['No existing draft schedule.'], canRemove: false, removalBlockingReasons: ['No existing draft schedule.'], selectedCreditHours: null, allowedCreditHours: null, remainingCreditHours: null },
    ...overrides,
  };
}

function response(data, status = 200) { return { ok: status < 400, status, json: async () => data }; }

function mockApi({ role = 'advisor', studentType = 'Advising', getTerms, getEligible } = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    if (path === '/api/auth/me') return response({ user: { _id: 'staff-id', fullName: 'Test Staff', email: 'staff@example.com', role, studentType } });
    if (path === '/api/terms') return getTerms ? getTerms(options) : response({ data: terms, total: terms.length });
    if (path.startsWith('/api/eligible-courses/students/')) {
      const url = new URL(path, 'https://diwan.invalid');
      const studentId = decodeURIComponent(url.pathname.split('/').at(-1));
      const termId = url.searchParams.get('termId');
      return getEligible ? getEligible(studentId, termId, options) : response(eligibleData(termId, studentId));
    }
    if (path === '/api/students/PUBLIC-A') return response({ student: {
      ...student, id: 'mongo-a', email: 'student@example.com', studentType, accountStatus: 'Active',
    }, term: null });
    if (path === '/api/scheduling-preferences/students/PUBLIC-A') return response({ preferences: { priorityOrder: [], note: '' } });
    if (path === '/api/saved-drafts/students/PUBLIC-A') return response({ student, items: [] });
    if (path === '/api/bachelor-projects/students/PUBLIC-A') return response({
      student, eligibility: { eligible: true, reasons: [], failedCourses: [], incompleteCourses: [], englishIncomplete: [] }, terms: [],
    });
    return response({ message: `Unexpected request: ${path}` }, 404);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function NavigationProbe() {
  const location = useLocation();
  const navigate = useNavigate();
  return <>
    <span aria-label="Current route">{location.pathname}{location.search}</span>
    <button onClick={() => navigate(-1)}>History back</button>
    <button onClick={() => navigate(1)}>History forward</button>
    <Link to={`/eligible-courses/PUBLIC-B?termId=${WINTER}`}>Next student</Link>
  </>;
}

function mount(path = '/eligible-courses/PUBLIC-A') {
  const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /><NavigationProbe /></AuthProvider> }], { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
}

function assertReadOnly(fetch) {
  expect(fetch.mock.calls.every(([, options]) => !options.method || options.method === 'GET')).toBe(true);
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.queryAllByRole('button', { name: /add|save|remove/i }).every((button) => button.disabled)).toBe(true);
  expect(within(screen.getByRole('main')).queryAllByRole('link').some((link) => /^\/(catalogue|course-offerings)(\/|$)/.test(link.getAttribute('href')))).toBe(false);
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(() => vi.unstubAllGlobals());

describe('requirement 70 read-only eligible courses', () => {
  it.each(['advisor', 'coordinator'])('shows the authenticated DTO to %s without fetching another student record', async (role) => {
    const fetch = mockApi({ role, getEligible: () => response(eligibleData(WINTER, student.studentId, { selectedCourses: [
      { id: 'humanities', code: 'HUMA 701', name: 'Project Management', creditHours: 6, explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: false, blockingReasons: ['No existing draft schedule.'] },
    ], courses: [
      course,
      { ...course, id: 'humanities', code: 'HUMA 701', name: 'Project Management', type: 'huma', selected: true, requiresExtraHours: true, prerequisites: [] },
      { ...course, id: 'elective', code: 'CSEN 703', name: 'Computing Elective', type: 'elective' },
    ] })) });
    mount();
    const table = await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.getByRole('heading', { name: student.fullName })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Academic term' })).toHaveValue(WINTER);
    const rows = within(table).getAllByRole('row');
    expect(within(rows[1]).getAllByRole('cell').slice(0, -1).map((cell) => cell.textContent)).toEqual([
      'CSEN 701', 'Advanced Computing', '6', 'Core', '7', 'CSEN 401 - Computing Foundations', 'Eligible', 'Subject to hour allowance',
    ]);
    expect(within(rows[1]).getByRole('link', { name: 'View slots for CSEN 701' })).toHaveTextContent('View slots');
    expect(within(rows[1]).getByRole('button', { name: 'Add CSEN 701 to draft' })).toHaveTextContent('Add to draft');
    expect(within(rows[2]).getByRole('cell', { name: 'Humanities' })).toBeInTheDocument();
    expect(within(rows[2]).getByRole('cell', { name: 'None' })).toBeInTheDocument();
    expect(within(rows[2]).getByRole('cell', { name: 'Selected in schedule' })).toBeInTheDocument();
    expect(within(rows[2]).getByRole('cell', { name: 'Approval and settlement required' })).toBeInTheDocument();
    expect(within(rows[3]).getByRole('cell', { name: 'Elective' })).toBeInTheDocument();
    expect(screen.getAllByRole('cell', { name: 'Selected in schedule' })).toHaveLength(1);
    expect(within(screen.getByRole('table', { name: 'Selected courses' })).getByRole('button', { name: 'Remove HUMA 701 from draft' })).toBeDisabled();
    expect(screen.getByText(/Completed courses, mandatory courses/)).toHaveTextContent('Prerequisites are checked against passed academic results.');
    expect(screen.getByText(/exact recorded major and semester cohort/)).toHaveTextContent('No promotion to a future cohort is assumed.');
    expect(pageCalls(fetch).map(([path]) => path)).toEqual([
      '/api/auth/me', '/api/terms', `/api/eligible-courses/students/PUBLIC-A?termId=${WINTER}`,
    ]);
    expect(fetch).toHaveBeenCalledWith('/api/terms', expect.objectContaining({ credentials: 'include', signal: expect.any(AbortSignal) }));
    assertReadOnly(fetch);
  });

  it.each([['admin', 'Advising'], ['student', 'Advising'], ['student', 'Normal']])('blocks %s / %s before fetching terms or eligibility', async (role, studentType) => {
    const fetch = mockApi({ role, studentType });
    mount();
    await screen.findByRole('heading', { name: 'This page is not available to your role.' });
    expect(pageCalls(fetch).map(([path]) => path)).toEqual(['/api/auth/me']);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    assertReadOnly(fetch);
  });

  it('shows the API 404 for a normal student instead of inventing eligible courses', async () => {
    const fetch = mockApi({ getEligible: () => response({ message: 'Advising student not found.' }, 404) });
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('Record not found');
    expect(screen.getByRole('alert')).toHaveTextContent('Advising student not found.');
    expect(screen.queryByText('No eligible courses')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Academic term' })).toBeEnabled();
    assertReadOnly(fetch);
  });

  it('preserves result filters and distinct year/season IDs through query navigation and reload', async () => {
    const fetch = mockApi();
    const returnTo = '/students?q=Ada&major=CS&currentSemester=7&page=3';
    const path = `${withResultsUrl('/eligible-courses/PUBLIC-A', returnTo)}&termId=${OLD}&view=academic`;
    let view = mount(path);
    let picker = await screen.findByRole('combobox', { name: 'Academic term' });
    expect(picker).toHaveValue(OLD);
    expect(within(picker).getAllByRole('option').map((option) => [option.value, option.textContent])).toEqual([
      [OLD, 'Winter 2025/2026'], [WINTER, 'Winter 2026/2027'], [SPRING, 'Spring 2026/2027'], [SUMMER, 'Summer 2026/2027'],
    ]);
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.getByRole('link', { name: 'Back to student details' })).toHaveAttribute('href', withResultsUrl('/students/PUBLIC-A', returnTo));
    fireEvent.change(picker, { target: { value: WINTER } });
    await screen.findByText('Winter 2026/2027', { selector: 'dd' });
    fireEvent.change(picker, { target: { value: SUMMER } });
    await screen.findByText('Summer 2026/2027', { selector: 'dd' });
    const selectedUrl = screen.getByLabelText('Current route').textContent;
    const query = new URL(selectedUrl, 'https://diwan.invalid').searchParams;
    expect(query.get('returnTo')).toBe(returnTo);
    expect(query.get('view')).toBe('academic');
    expect(query.get('termId')).toBe(SUMMER);
    fireEvent.click(screen.getByRole('button', { name: 'History back' }));
    await waitFor(() => expect(picker).toHaveValue(WINTER));
    fireEvent.click(screen.getByRole('button', { name: 'History forward' }));
    await waitFor(() => expect(picker).toHaveValue(SUMMER));
    view.unmount();
    view = mount(selectedUrl);
    picker = await screen.findByRole('combobox', { name: 'Academic term' });
    expect(picker).toHaveValue(SUMMER);
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(fetch).toHaveBeenLastCalledWith(`/api/eligible-courses/students/PUBLIC-A?termId=${SUMMER}`, expect.objectContaining({ method: 'GET' }));
    assertReadOnly(fetch);
    view.unmount();
  });

  it('defaults to the current Cairo day, then the next term, then the latest term', async () => {
    const cases = [
      [terms, WINTER],
      [terms.filter((candidate) => candidate.id !== WINTER), SPRING],
      [terms.filter((candidate) => candidate.id === OLD), OLD],
    ];
    for (const [available, expected] of cases) {
      mockApi({ getTerms: () => response({ data: available, total: available.length }) });
      const view = mount();
      expect(await screen.findByRole('combobox', { name: 'Academic term' })).toHaveValue(expected);
      await screen.findByRole('table', { name: 'Other eligible courses' });
      view.unmount();
    }
  });

  it.each([
    ['2026-11-08T10:00:00Z', '2026-11-08T00:00:00Z', WINTER],
    ['2026-11-08T22:30:00Z', '2026-11-08T22:00:00Z', WINTER],
    ['2026-11-09T22:30:00Z', '2026-11-08T22:00:00Z', SPRING],
  ])('uses inclusive Cairo term days at %s, including UTC day boundaries', async (now, winterEnd, expected) => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
    const available = [
      term(WINTER, 'Winter', '2026/2027', '2026-11-01T00:00:00Z', winterEnd),
      term(SPRING, 'Spring', '2026/2027', '2026-11-10T00:00:00Z', '2027-06-30T00:00:00Z'),
    ];
    mockApi({ getTerms: () => response({ data: available, total: available.length }) });
    mount();
    expect(await screen.findByRole('combobox', { name: 'Academic term' })).toHaveValue(expected);
    await screen.findByRole('table', { name: 'Other eligible courses' });
  });

  it('recognizes an uppercase hexadecimal term deep link without silently choosing another term', async () => {
    const termId = 'abcdefabcdefabcdefabcdef';
    const available = [{ ...terms.find(({ id }) => id === WINTER), id: termId }];
    const fetch = mockApi({ getTerms: () => response({ data: available, total: 1 }) });
    mount(`/eligible-courses/PUBLIC-A?termId=${termId.toUpperCase()}`);
    expect(await screen.findByRole('combobox', { name: 'Academic term' })).toHaveValue(termId);
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(fetch).toHaveBeenCalledWith(`/api/eligible-courses/students/PUBLIC-A?termId=${termId}`, expect.objectContaining({ method: 'GET' }));
  });

  it('does not silently default an unknown or empty explicit term, and permits recovery', async () => {
    for (const termId of ['deleted-term', '']) {
      const fetch = mockApi();
      const view = mount(`/eligible-courses/PUBLIC-A?termId=${termId}&returnTo=https%3A%2F%2Fevil.example`);
      expect(await screen.findByRole('alert')).toHaveTextContent('The selected term is unavailable.');
      expect(screen.getByRole('combobox', { name: 'Academic term' })).toHaveValue(termId);
      expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/eligible-courses/'))).toBe(false);
      expect(screen.getByRole('link', { name: 'Back to student details' })).toHaveAttribute('href', withResultsUrl('/students/PUBLIC-A', '/students'));
      fireEvent.change(screen.getByRole('combobox'), { target: { value: SUMMER } });
      await screen.findByRole('table', { name: 'Other eligible courses' });
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('distinguishes loading terms from no terms and forwards the term-request abort signal', async () => {
    let resolveTerms;
    let signal;
    const fetch = mockApi({ getTerms: (options) => {
      signal = options.signal;
      return new Promise((resolve) => { resolveTerms = resolve; });
    } });
    const view = mount();
    await waitFor(() => expect(resolveTerms).toBeTypeOf('function'));
    expect(screen.getByRole('status')).toHaveTextContent('Loading records');
    expect(screen.queryByText('No academic terms available')).not.toBeInTheDocument();
    await act(async () => resolveTerms(response({ data: [], total: 0 })));
    expect(screen.getByRole('heading', { name: 'No academic terms available' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText('No eligible courses')).not.toBeInTheDocument();
    expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/eligible-courses/'))).toBe(false);
    view.unmount();
    expect(signal.aborted).toBe(true);
  });

  it('keeps the picker usable and hides stale data across rapid term and student changes', async () => {
    const pending = new Map();
    let delayWinter = false;
    mockApi({ getEligible: (studentId, termId, { signal }) => {
      if (termId === SPRING || (delayWinter && termId === WINTER)) {
        return new Promise((resolve) => pending.set(`${studentId}:${termId}`, { resolve, signal }));
      }
      return response(eligibleData(termId, studentId));
    } });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    const picker = screen.getByRole('combobox', { name: 'Academic term' });
    fireEvent.change(picker, { target: { value: SPRING } });
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: student.fullName })).not.toBeInTheDocument();
    expect(picker).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('Loading records');
    await waitFor(() => expect(pending.has(`PUBLIC-A:${SPRING}`)).toBe(true));
    fireEvent.change(picker, { target: { value: SUMMER } });
    await screen.findByText('Summer 2026/2027', { selector: 'dd' });
    const spring = pending.get(`PUBLIC-A:${SPRING}`);
    expect(spring.signal.aborted).toBe(true);
    await act(async () => spring.resolve(response(eligibleData(SPRING, 'PUBLIC-A', { courses: [{ ...course, name: 'Stale Spring Course' }] }))));
    expect(screen.queryByText('Stale Spring Course')).not.toBeInTheDocument();
    delayWinter = true;
    fireEvent.change(picker, { target: { value: WINTER } });
    await waitFor(() => expect(pending.has(`PUBLIC-A:${WINTER}`)).toBe(true));
    fireEvent.click(screen.getByRole('link', { name: 'Next student' }));
    await waitFor(() => expect(pending.has(`PUBLIC-B:${WINTER}`)).toBe(true));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(student.fullName)).not.toBeInTheDocument();
    const previous = pending.get(`PUBLIC-A:${WINTER}`);
    expect(previous.signal.aborted).toBe(true);
    await act(async () => pending.get(`PUBLIC-B:${WINTER}`).resolve(response(eligibleData(WINTER, 'PUBLIC-B'))));
    await screen.findByRole('heading', { name: 'Next Eligible Student' });
    await act(async () => previous.resolve(response(eligibleData(WINTER, 'PUBLIC-A', { courses: [{ ...course, name: 'Stale Student Course' }] }))));
    expect(screen.queryByText('Stale Student Course')).not.toBeInTheDocument();
    expect(screen.queryByText(student.fullName)).not.toBeInTheDocument();
    expect(picker).toHaveValue(WINTER);
  });

  it('retries an eligible API error without refetching terms or losing the chosen term', async () => {
    let fail = true;
    const fetch = mockApi({ getEligible: (_studentId, termId) => fail
      ? response({ message: 'Eligibility service unavailable.' }, 503) : response(eligibleData(termId)) });
    mount(`/eligible-courses/PUBLIC-A?termId=${SUMMER}`);
    expect(await screen.findByRole('alert')).toHaveTextContent('Eligibility service unavailable.');
    expect(screen.queryByText('No eligible courses')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Academic term' })).toHaveValue(SUMMER);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(fetch.mock.calls.filter(([path]) => path === '/api/terms')).toHaveLength(1);
    expect(fetch.mock.calls.filter(([path]) => path.startsWith('/api/eligible-courses/'))).toHaveLength(2);
    expect(screen.getByRole('combobox')).toHaveValue(SUMMER);
    assertReadOnly(fetch);
  });

  it('retries a term-list API failure before requesting eligibility', async () => {
    let fail = true;
    const fetch = mockApi({ getTerms: () => fail ? response({ message: 'Terms unavailable.' }, 503) : response({ data: terms, total: terms.length }) });
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('Terms unavailable.');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/eligible-courses/'))).toBe(false);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.getByRole('combobox')).toHaveValue(WINTER);
  });

  it('shows API evidence reasons for missing major and semester, not a fake empty list', async () => {
    mockApi({ getEligible: () => response(eligibleData(WINTER, student.studentId, {
      student: { ...student, major: null, currentSemester: null }, courses: [],
      unavailableReasons: ['The student has no declared major.', 'The current semester is not recorded.'],
    })) });
    mount();
    await screen.findByRole('heading', { name: 'Eligibility unavailable' });
    expect(screen.getByText('The student has no declared major.')).toBeInTheDocument();
    expect(screen.getByText('The current semester is not recorded.')).toBeInTheDocument();
    expect(screen.getByText('Undeclared')).toBeInTheDocument();
    expect(screen.getByText('Recorded semester').parentElement).toHaveTextContent('Not available');
    expect(screen.queryByText('No eligible courses')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows a genuine no-eligible state without selected or bachelor-project notices', async () => {
    const fetch = mockApi({ getEligible: () => response(eligibleData(WINTER, student.studentId, { courses: [] })) });
    mount();
    await screen.findByRole('heading', { name: 'No eligible courses' });
    expect(screen.getByRole('heading', { name: student.fullName })).toBeInTheDocument();
    expect(screen.queryByText('Eligibility unavailable')).not.toBeInTheDocument();
    expect(screen.queryByText('Selected in schedule')).not.toBeInTheDocument();
    expect(screen.queryByText(/The bachelor project is selected/)).not.toBeInTheDocument();
    assertReadOnly(fetch);
  });

  it('explains bachelor-project extra-hours approval and payment or deferral without activation', async () => {
    const fetch = mockApi({ getEligible: () => response(eligibleData(WINTER, student.studentId, {
      bachelorProjectSelected: true, courses: [{ ...course, requiresExtraHours: true }],
    })) });
    mount();
    const notice = await screen.findByText(/The bachelor project is selected/);
    expect(notice).toHaveTextContent('extra-hours approval and successful payment or confirmed installment deferral');
    expect(notice).toHaveTextContent('Listing a course here does not activate it.');
    expect(screen.getByRole('cell', { name: 'Eligible' })).toBeInTheDocument();
    expect(screen.queryByText('Selected in schedule')).not.toBeInTheDocument();
    assertReadOnly(fetch);
  });

  it('encodes student/term identifiers, forwards cancellation and only sends GET without a body', async () => {
    const studentId = 'PUBLIC/A & B';
    const termId = 'term/Winter & 2026?';
    const controller = new AbortController();
    const fetch = vi.fn(async () => response(eligibleData(termId, studentId)));
    vi.stubGlobal('fetch', fetch);
    await getStudentEligibleCourses(null, studentId, termId, { signal: controller.signal, method: 'POST', body: { selected: true } });
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/eligible-courses/students/PUBLIC%2FA%20%26%20B?termId=term%2FWinter%20%26%202026%3F', {
      method: 'GET', signal: controller.signal, credentials: 'include', headers: {},
    });
    controller.abort();
    await expect(getStudentEligibleCourses(null, studentId, termId, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects mismatched identities and malformed DTO fields before displaying a course table', async () => {
    const invalid = [
      { student: { ...student, studentId: 'WRONG-STUDENT' } },
      { term: { id: 'wrong-term', season: 'Winter', academicYear: '2026/2027' } },
      { student: { ...student, major: 'OTHER' } },
      { student: { ...student, currentSemester: null } },
      { courses: [{ ...course, selected: 'false' }] },
      { courses: [{ ...course, creditHours: -1 }] },
      { courses: [{ ...course, prerequisites: [{ code: 'MISSING-ID' }] }] },
      { courses: [{ ...course, offeringSeasons: ['Autumn'] }] },
      { courses: [{ ...course, type: 'unknown' }] },
      { courses: [{ ...course, offeringId: null }] },
      { courses: [{ ...course, requiresExtraHours: null }] },
      { courses: [{ ...course, plannedSemester: '7' }] },
      { unavailableReasons: [null] },
      { bachelorProjectSelected: 'true' },
    ];
    for (const overrides of invalid) {
      mockApi({ getEligible: () => response(eligibleData(WINTER, student.studentId, overrides)) });
      const view = mount();
      expect(await screen.findByRole('alert')).toHaveTextContent('The server returned an invalid eligible-courses record.');
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(screen.getByRole('combobox')).toBeEnabled();
      view.unmount();
    }
  });

  it('adds the academic action beside the bachelor-project link and preserves results filters', async () => {
    const returnTo = '/students?q=Ada&major=CS&page=2';
    for (const role of ['advisor', 'coordinator']) {
      const fetch = mockApi({ role });
      const view = mount(withResultsUrl('/students/PUBLIC-A', returnTo));
      const link = await screen.findByRole('link', { name: 'Eligible courses', exact: true });
      // The link also remembers the details page, so its back link returns there
      const detailsUrl = withResultsUrl('/students/PUBLIC-A', returnTo);
      expect(link).toHaveAttribute('href', `${withResultsUrl('/eligible-courses/PUBLIC-A', returnTo)}&${new URLSearchParams({ back: detailsUrl })}`);
      // The bachelor project has its own page, linked from the same Student pages panel
      expect(screen.getByRole('link', { name: 'Bachelor project' })).toHaveAttribute('href', expect.stringContaining('/students/PUBLIC-A/bachelor-project?'));
      fireEvent.click(link);
      await screen.findByRole('table', { name: 'Other eligible courses' });
      const back = screen.getByRole('link', { name: 'Back to student details' });
      expect(back).toHaveAttribute('href', withResultsUrl('/students/PUBLIC-A', returnTo));
      fireEvent.click(back);
      expect(await screen.findByRole('link', { name: 'Back to student results' })).toHaveAttribute('href', returnTo);
      expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/bachelor-projects/'))).toBe(false);
      view.unmount();
    }
  });

  it('rejects malformed term data instead of defaulting or displaying an empty eligible list', async () => {
    for (const data of [{ terms }, { data: [{ ...terms[0], termStart: 'invalid' }], total: 1 }, { data: [{ ...terms[0], id: null }], total: 1 }]) {
      const fetch = mockApi({ getTerms: () => response(data) });
      const view = mount();
      expect(await screen.findByRole('alert')).toHaveTextContent('The server returned an invalid academic-term list.');
      expect(screen.queryByText('No academic terms available')).not.toBeInTheDocument();
      expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/eligible-courses/'))).toBe(false);
      view.unmount();
    }
  });
});

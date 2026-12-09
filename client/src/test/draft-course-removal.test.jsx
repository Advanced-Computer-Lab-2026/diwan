import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider, useLocation } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { pageCalls } from './shell-requests.js';
import { addStudentDraftCourse, getStudentEligibleCourses, removeStudentDraftCourse } from '../services/eligible-course-service.js';
import { formatCreditHours } from '../utils/format.js';

const WINTER = '671000000000000000000002';
const SUMMER = '671000000000000000000004';
const DRAFT_METADATA = { id: 'draft-a', lastSavedAt: '2026-11-08T10:00:00.000Z', extraCreditHoursRequired: 0, activatedExtraCreditHours: null, extraHoursUnavailableReason: 'Extra-hours activation is not integrated.' };
const student = { studentId: 'PUBLIC-A', fullName: 'Removal Student', major: 'CS', currentSemester: 7 };
const terms = [
  { id: WINTER, season: 'Winter', academicYear: '2026/2027', termStart: '2026-09-01T00:00:00Z', termEnd: '2027-01-31T23:59:59Z' },
  { id: SUMMER, season: 'Summer', academicYear: '2026/2027', termStart: '2027-07-01T00:00:00Z', termEnd: '2027-08-31T23:59:59Z' },
];
const selectedCourse = { id: 'course-a', code: 'CSEN 701', name: 'Selected Computing', creditHours: 6, explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: true, blockingReasons: [] };
const eligibleCourse = { id: 'course-b', offeringId: 'offering-b', code: 'CSEN 703', name: 'Computing Elective', creditHours: 3, type: 'elective', plannedSemester: 7, offeringSeasons: ['Winter'], prerequisites: [], selected: false, requiresExtraHours: false, canAdd: true, blockingReasons: [] };

function eligibleData({ studentId = student.studentId, termId = WINTER, version = 4, ...overrides } = {}) {
  const term = terms.find(({ id }) => id === termId) ?? terms[0];
  return {
    student: { ...student, studentId }, term: { id: termId, season: term.season, academicYear: term.academicYear },
    bachelorProjectSelected: false, unavailableReasons: [], selectionIssues: [], selectedCourses: [{ ...selectedCourse }],
    draft: { ...DRAFT_METADATA, status: 'Draft', version, canAdd: true, blockingReasons: [], canRemove: true, removalBlockingReasons: [], selectedCreditHours: 18, allowedCreditHours: 30, remainingCreditHours: 12 },
    courses: [{ ...eligibleCourse }], ...overrides,
  };
}

function response(data, status = 200) { return { ok: status < 400, status, json: async () => data }; }
function deferred() {
  let resolve;
  const promise = new Promise((yes) => { resolve = yes; });
  return { promise, resolve };
}

function mockApi({ role = 'advisor', studentType = 'Advising', getEligible, mutate } = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    if (path === '/api/auth/me') return response({ user: { _id: 'staff-id', fullName: 'Staff', email: 'staff@example.com', role, studentType } });
    if (path === '/api/terms') return response({ data: terms, total: terms.length });
    if (path.startsWith('/api/eligible-courses/students/')) {
      const url = new URL(path, 'https://diwan.invalid');
      const ids = { studentId: decodeURIComponent(url.pathname.split('/').at(-1)), termId: url.searchParams.get('termId') };
      return getEligible ? getEligible(ids, options) : response(eligibleData(ids));
    }
    if (path.startsWith('/api/schedules/students/') && ['POST', 'DELETE'].includes(options.method)) {
      return mutate ? mutate(JSON.parse(options.body), options) : response({ message: 'Unexpected write.' }, 500);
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

function removeButton(code = selectedCourse.code) { return screen.getByRole('button', { name: `Remove ${code} from draft` }); }
function addButton() { return screen.getByRole('button', { name: 'Add CSEN 703 to draft' }); }
function writes(fetch) { return fetch.mock.calls.filter(([, options]) => ['POST', 'DELETE'].includes(options.method)); }
function reads(fetch) { return fetch.mock.calls.filter(([path]) => path.startsWith('/api/eligible-courses/')); }
async function confirmRemoval(code) {
  fireEvent.click(removeButton(code));
  const dialog = await screen.findByRole('dialog', { name: 'Remove course from draft?' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove course' }));
}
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

describe('requirement 72 draft-course removal', () => {
  it('allows cleanup independently of addition blockers while protecting mandatory courses', async () => {
    for (const reason of ['GPA is unknown.', 'The draft exceeds its allowance.', 'An offering is unpublished.', 'Existing selections fail eligibility.', 'Bachelor-project financial checks are unavailable.']) {
      const data = eligibleData();
      data.draft = { ...data.draft, canAdd: false, blockingReasons: [reason], allowedCreditHours: null, remainingCreditHours: null };
      data.selectedCourses.push({ ...selectedCourse, id: 'mandatory', code: 'CSEN 700', name: 'Required Computing', mandatory: true, canRemove: false, blockingReasons: ['Mandatory courses cannot be removed.'] });
      const fetch = mockApi({ getEligible: () => response(data), mutate: () => response({ ...data, selectedCourses: [data.selectedCourses[1]], draft: { ...data.draft, version: 5, selectedCreditHours: 12 } }) });
      const view = mount();
      await screen.findByRole('table', { name: 'Selected courses' });
      expect(removeButton()).toBeEnabled();
      expect(addButton()).toBeDisabled();
      expect(removeButton('CSEN 700')).toBeDisabled();
      expect(screen.getByRole('cell', { name: 'Protected' })).toBeInTheDocument();
      fireEvent.click(removeButton('CSEN 700'));
      expect(writes(fetch)).toHaveLength(0);
      await confirmRemoval();
      await screen.findByText('CSEN 701 removed from the draft.');
      expect(JSON.parse(writes(fetch)[0][1].body)).toEqual({ termId: WINTER, courseId: 'course-a', version: 4 });
      expect(removeButton('CSEN 700')).toBeDisabled();
      view.unmount();
    }
  });

  it('lists mandatory, unpublished, legacy and unresolved selections above unavailable eligibility', async () => {
    const selectedCourses = [
      { ...selectedCourse, id: 'mandatory', code: 'CSEN 700', mandatory: true, canRemove: false, blockingReasons: ['Mandatory courses cannot be removed.'] },
      { ...selectedCourse, name: 'Unpublished course' },
      { ...selectedCourse, id: 'legacy', code: 'LEGACY 1', name: 'Legacy assigned course', explicitlySelected: false, assignedSlotCount: 3 },
      { ...selectedCourse, id: 'orphan', code: null, name: null, creditHours: null, mandatory: null, canRemove: false, blockingReasons: ['Mandatory classification cannot be determined.'] },
    ];
    const fetch = mockApi({ getEligible: () => response(eligibleData({
      selectedCourses, courses: [], unavailableReasons: ['Existing selections prevent eligibility.'], selectionIssues: ['An existing course is unresolved.'],
    })) });
    mount();
    const table = await screen.findByRole('table', { name: 'Selected courses' });
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(within(table).getByRole('cell', { name: 'Unpublished course' })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: /LEGACY 1/ })).toHaveTextContent('Legacy assigned course6Non-mandatory3');
    expect(screen.getByText('An existing course is unresolved.')).toBeInTheDocument();
    const unavailable = screen.getByRole('heading', { name: 'Eligibility unavailable' });
    expect(table.compareDocumentPosition(unavailable) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('table', { name: 'Other eligible courses' })).not.toBeInTheDocument();
    expect(removeButton('orphan')).toBeDisabled();
    expect(screen.getByRole('cell', { name: 'Undetermined' })).toBeInTheDocument();
    expect(screen.getByText('Mandatory classification cannot be determined.')).toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(0);
  });

  it('removes a known non-mandatory slotless orphan without substituting zero for null summaries', async () => {
    const id = '671000000000000000000099';
    const orphan = { ...selectedCourse, id, code: null, name: null, creditHours: null };
    const data = eligibleData({ selectedCourses: [orphan] });
    data.draft.selectedCreditHours = null;
    const fetch = mockApi({ getEligible: () => response(data), mutate: () => response(eligibleData({ version: 5, selectedCourses: [] })) });
    mount();
    const table = await screen.findByRole('table', { name: 'Selected courses' });
    const row = within(table).getByRole('row', { name: new RegExp(id) });
    expect(within(row).getAllByRole('cell').slice(0, -1).map((cell) => cell.textContent)).toEqual([id, 'Unavailable course', 'Unavailable', 'Non-mandatory', '0']);
    expect(within(row).getByRole('link', { name: `View slots for ${id}` })).toHaveTextContent('View slots');
    expect(within(row).getByRole('button', { name: `Remove ${id} from draft` })).toHaveTextContent('Remove course');
    await confirmRemoval(id);
    expect(await screen.findByRole('status')).toHaveTextContent(`${id} removed from the draft.`);
    expect(screen.queryByRole('table', { name: 'Selected courses' })).not.toBeInTheDocument();
    expect(screen.getByText('No selected courses.')).not.toHaveAttribute('role', 'status');
    expect(JSON.parse(writes(fetch)[0][1].body)).toEqual({ termId: WINTER, courseId: id, version: 4 });
  });

  it('shows independent base removal blockers for absent drafts, invalid versions, statuses and deadlines', async () => {
    for (const [status, version, reason] of [[null, null, 'No existing draft.'], ['Draft', null, 'The stored version must be repaired.'], ['Ready for Student Review', 4, 'Only a Draft can be changed.'], ['Processed', 4, 'Processed schedules cannot be changed.'], ['Draft', 4, 'The advising deadline has closed.']]) {
      const data = eligibleData();
      data.draft = { ...data.draft, status, version, canAdd: false, blockingReasons: ['Adding is unavailable.'], canRemove: false, removalBlockingReasons: [reason] };
      data.selectedCourses = [{ ...selectedCourse, canRemove: false, blockingReasons: [reason] }];
      const fetch = mockApi({ getEligible: () => response(data) });
      const view = mount();
      await screen.findByRole('table', { name: 'Selected courses' });
      expect(screen.getByText(reason)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Removing courses is unavailable' })).toBeInTheDocument();
      expect(removeButton()).toBeDisabled();
      fireEvent.click(removeButton());
      expect(writes(fetch)).toHaveLength(0);
      view.unmount();
    }
  });

  it('uses the server transaction-setup reason for assigned slots without blocking a slotless row', async () => {
    const reason = 'Assigned-slot removal requires MongoDB transactions. Configure a replica set.';
    const fetch = mockApi({ getEligible: () => response(eligibleData({ selectedCourses: [
      { ...selectedCourse, assignedSlotCount: 3, canRemove: false, blockingReasons: [reason] },
      { ...selectedCourse, id: 'slotless', code: 'FREE 1' },
    ] })) });
    mount();
    await screen.findByRole('table', { name: 'Selected courses' });
    expect(removeButton()).toBeDisabled();
    expect(removeButton('FREE 1')).toBeEnabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(0);
  });

  it('confirms all removals and keeps Cancel and Escape GET-only', async () => {
    const fetch = mockApi();
    mount();
    await screen.findByRole('table', { name: 'Selected courses' });
    for (const escape of [false, true]) {
      removeButton().focus();
      fireEvent.click(removeButton());
      const dialog = await screen.findByRole('dialog', { name: 'Remove course from draft?' });
      expect(dialog).toHaveTextContent('Remove CSEN 701 - Selected Computing from this draft?');
      expect(dialog).not.toHaveTextContent('releases seats');
      expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
      if (escape) fireEvent(dialog, new Event('cancel', { bubbles: false, cancelable: true }));
      else fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      expect(screen.queryByRole('dialog', { name: 'Remove course from draft?' })).not.toBeInTheDocument();
      expect(removeButton()).toHaveFocus();
    }
    expect(fetch.mock.calls.every(([, options]) => !options.method || options.method === 'GET')).toBe(true);
  });

  it('replaces the full DTO and uses refreshed versions and hours across remove, add and remove', async () => {
    const fetch = mockApi({ role: 'coordinator', mutate: ({ courseId, version }, { method }) => {
      const adding = method === 'POST';
      const data = eligibleData({ version: version + 1, selectedCourses: adding ? [{ ...selectedCourse, id: courseId, code: 'CSEN 703', creditHours: 3 }] : [] });
      data.draft = { ...data.draft, selectedCreditHours: adding ? 17 : 14, allowedCreditHours: 27, remainingCreditHours: adding ? 10 : 13 };
      data.courses[0] = { ...data.courses[0], selected: adding, canAdd: !adding };
      return response(data);
    } });
    mount();
    await screen.findByRole('table', { name: 'Selected courses' });
    expectHours(18, 30, 12);
    await confirmRemoval();
    expect(await screen.findByRole('status')).toHaveTextContent('CSEN 701 removed from the draft.');
    expectHours(14, 27, 13);
    fireEvent.click(addButton());
    expect(await screen.findByRole('status')).toHaveTextContent('CSEN 703 added to the draft.');
    expectHours(17, 27, 10);
    await confirmRemoval('CSEN 703');
    expect(await screen.findByRole('status')).toHaveTextContent('CSEN 703 removed from the draft.');
    expectHours(14, 27, 13);
    expect(writes(fetch).map(([, options]) => [options.method, JSON.parse(options.body)])).toEqual([
      ['DELETE', { termId: WINTER, courseId: 'course-a', version: 4 }],
      ['POST', { termId: WINTER, courseId: 'course-b', version: 5 }],
      ['DELETE', { termId: WINTER, courseId: 'course-b', version: 6 }],
    ]);
    expect(reads(fetch)).toHaveLength(1);
  });

  it('warns about releasing assigned slots and does not invent refunds or optimistic hour changes', async () => {
    const pending = deferred();
    const fetch = mockApi({ getEligible: () => response(eligibleData({ selectedCourses: [{ ...selectedCourse, explicitlySelected: false, assignedSlotCount: 3 }] })), mutate: () => pending.promise });
    mount();
    await screen.findByRole('table', { name: 'Selected courses' });
    fireEvent.click(removeButton());
    const dialog = await screen.findByRole('dialog', { name: 'Remove course from draft?' });
    expect(dialog).toHaveTextContent('This removes its lecture/tutorial/lab slots and releases seats.');
    expect(dialog).not.toHaveTextContent(/payment|refund|wallet|credit hours freed/i);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove course' }));
    expectHours(18, 30, 12);
    const row = within(screen.getByRole('row', { name: /CSEN 701/ }));
    expect(row.getByRole('cell', { name: 'Non-mandatory' })).toBeVisible();
    expect(row.getByRole('cell', { name: '3' })).toBeVisible();
    expect(row.getByRole('button', { name: 'View slots for CSEN 701' })).toBeDisabled();
    expect(removeButton()).toHaveTextContent('Removing...');
    expect(screen.queryByText('CSEN 701 removed from the draft.')).not.toBeInTheDocument();
    const updated = eligibleData({ version: 9, selectedCourses: [], selectionIssues: ['A remaining selection still needs review.'] });
    updated.draft = { ...updated.draft, selectedCreditHours: null, allowedCreditHours: 27, remainingCreditHours: null, canAdd: false, blockingReasons: ['Review remaining selections before adding.'] };
    await act(async () => pending.resolve(response(updated)));
    expect(screen.queryByRole('dialog', { name: 'Remove course from draft?' })).not.toBeInTheDocument();
    expectHours('Not available', 27, 'Not available');
    expect(addButton()).toBeDisabled();
    expect(screen.getByText('A remaining selection still needs review.')).toBeInTheDocument();
    expect(screen.getByRole('status')).not.toHaveTextContent(/payment|refund|freed/i);
    expect(JSON.parse(writes(fetch)[0][1].body)).toEqual({ termId: WINTER, courseId: 'course-a', version: 4 });
  });

  it('closes confirmation and locks both actions after every uncertain or rejected DELETE', async () => {
    for (const failure of [400, 403, 404, 409, 500, new TypeError('Network lost.'), new DOMException('Transport aborted.', 'AbortError'), 'invalid DTO', 'invalid JSON']) {
      const fetch = mockApi({ mutate: () => {
        if (failure instanceof Error || failure instanceof DOMException) throw failure;
        if (failure === 'invalid DTO') return response(eligibleData({ selectedCourses: undefined }));
        if (failure === 'invalid JSON') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Invalid JSON'); } };
        return response({ message: 'Course change rejected.' }, failure);
      } });
      const view = mount();
      await screen.findByRole('table', { name: 'Selected courses' });
      await confirmRemoval();
      const alert = await screen.findByRole('alert');
      expect(alert).toHaveTextContent('The server may already have applied this change.');
      expect(alert).toHaveTextContent('the request will not be replayed');
      expect(alert).not.toHaveTextContent('this addition');
      expect(screen.queryByRole('dialog', { name: 'Remove course from draft?' })).not.toBeInTheDocument();
      expect(removeButton()).toBeDisabled();
      expect(addButton()).toBeDisabled();
      expectHours(18, 30, 12);
      expect(screen.getByRole('combobox')).toBeEnabled();
      fireEvent.click(removeButton());
      fireEvent.click(addButton());
      expect(writes(fetch)).toHaveLength(1);
      expect(reads(fetch)).toHaveLength(1);
      expect(screen.getByRole('button', { name: 'Reload courses' })).toBeEnabled();
      view.unmount();
    }
  });

  it('keeps both actions locked after a failed explicit reload and uses the successful read version', async () => {
    let count = 0;
    const fresh = deferred();
    const fetch = mockApi({
      getEligible: () => ++count === 1 ? response(eligibleData()) : count === 2 ? response({ message: 'Reload failed.' }, 503) : fresh.promise,
      mutate: ({ version }, { method }) => method === 'DELETE' ? response({ message: 'The draft version changed.' }, 409) : response(eligibleData({ version: version + 1 })),
    });
    const path = `/eligible-courses/PUBLIC-A?termId=${WINTER}&view=academic&returnTo=%2Fstudents%3Fq%3DAda`;
    mount(path);
    await screen.findByRole('table', { name: 'Selected courses' });
    await confirmRemoval();
    await screen.findByRole('alert');
    expect(count).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await screen.findByText('Reload failed.');
    expect(screen.queryByRole('button', { name: /^(Add|Remove) .* (to|from) draft$/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await waitFor(() => expect(count).toBe(3));
    expect(screen.getByRole('button', { name: 'Reload courses' })).toBeDisabled();
    expect(writes(fetch)).toHaveLength(1);
    await act(async () => fresh.resolve(response(eligibleData({ version: 11 }))));
    expect(removeButton()).toBeEnabled();
    expect(addButton()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Current route')).toHaveTextContent(path);
    fireEvent.click(addButton());
    await screen.findByText('CSEN 703 added to the draft.');
    expect(JSON.parse(writes(fetch)[1][1].body).version).toBe(11);
    expect(reads(fetch)).toHaveLength(3);
  });

  it('locks removal after an Add failure and reconciles a committed DELETE only via explicit GET', async () => {
    for (const action of ['add', 'remove']) {
      let committed = false;
      const fetch = mockApi({
        getEligible: () => response(eligibleData({ version: committed ? 5 : 4, selectedCourses: committed ? [] : [selectedCourse] })),
        mutate: () => { committed = action === 'remove'; return response(eligibleData({ selectionIssues: undefined })); },
      });
      const view = mount();
      await screen.findByRole('table', { name: 'Selected courses' });
      if (action === 'add') fireEvent.click(addButton());
      else await confirmRemoval();
      await screen.findByRole('alert');
      expect(removeButton()).toBeDisabled();
      expect(addButton()).toBeDisabled();
      expect(reads(fetch)).toHaveLength(1);
      fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
      await screen.findByRole('table', { name: 'Other eligible courses' });
      expect(addButton()).toBeEnabled();
      if (committed) expect(screen.queryByRole('button', { name: 'Remove CSEN 701 from draft' })).not.toBeInTheDocument();
      else expect(removeButton()).toBeEnabled();
      expect(writes(fetch)).toHaveLength(1);
      view.unmount();
    }
  });

  it('synchronously guards duplicate confirms and cross-action writes while removal is pending', async () => {
    const pending = deferred();
    const fetch = mockApi({ mutate: () => pending.promise });
    mount();
    await screen.findByRole('table', { name: 'Selected courses' });
    fireEvent.click(removeButton());
    const dialog = await screen.findByRole('dialog', { name: 'Remove course from draft?' });
    const confirm = within(dialog).getByRole('button', { name: 'Remove course' });
    act(() => { confirm.click(); confirm.click(); addButton().click(); removeButton().click(); });
    expect(writes(fetch)).toHaveLength(1);
    expect(removeButton()).toBeDisabled();
    expect(removeButton()).toHaveTextContent('Removing...');
    expect(removeButton()).toHaveAttribute('aria-busy', 'true');
    expect(removeButton()).toHaveAccessibleName('Remove CSEN 701 from draft');
    expect(addButton()).toBeDisabled();
    expect(screen.getByRole('combobox')).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(dialog).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: SUMMER } });
    expect(screen.getByLabelText('Current route')).toHaveTextContent(`termId=${WINTER}`);
    await act(async () => pending.resolve(response(eligibleData({ version: 5, selectedCourses: [] }))));
    expect(addButton()).toBeEnabled();
    expect(screen.getByRole('combobox')).toBeEnabled();
  });

  it('disables and synchronously guards removal while addition is pending', async () => {
    const pending = deferred();
    const fetch = mockApi({ mutate: () => pending.promise });
    mount();
    await screen.findByRole('table', { name: 'Selected courses' });
    const remove = removeButton();
    act(() => { addButton().click(); remove.click(); addButton().click(); });
    expect(writes(fetch)).toHaveLength(1);
    expect(writes(fetch)[0][1].method).toBe('POST');
    expect(remove).toBeDisabled();
    expect(addButton()).toHaveTextContent('Adding...');
    expect(screen.queryByRole('dialog', { name: 'Remove course from draft?' })).not.toBeInTheDocument();
    expect(screen.getByRole('combobox')).toBeDisabled();
    await act(async () => pending.resolve(response(eligibleData({ version: 5 }))));
    expect(removeButton()).toBeEnabled();
  });

  it('uses the existing route and beforeunload guard during DELETE and releases it afterward', async () => {
    const pending = deferred();
    mockApi({ mutate: () => pending.promise });
    mount();
    await screen.findByRole('table', { name: 'Selected courses' });
    await confirmRemoval();
    const unloading = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloading);
    expect(unloading.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Next student' }));
    const guard = await screen.findByRole('dialog', { name: 'Save in progress' });
    expect(guard).toHaveTextContent('Leaving or refreshing does not cancel a request already sent to the server.');
    expect(within(guard).queryByRole('button', { name: 'Discard changes' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/eligible-courses/PUBLIC-A');
    fireEvent.click(within(guard).getByRole('button', { name: 'Keep editing' }));
    await act(async () => pending.resolve(response(eligibleData({ version: 5, selectedCourses: [] }))));
    const finished = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(finished);
    expect(finished.defaultPrevented).toBe(false);
    fireEvent.click(screen.getByRole('link', { name: 'Next student' }));
    await screen.findByText('Student PUBLIC-B');
    expect(removeButton()).toBeEnabled();
    expect(screen.queryByText('CSEN 701 removed from the draft.')).not.toBeInTheDocument();
  });

  it('aborts an unmounted removal and does not leak late responses into another student or term', async () => {
    const pending = deferred();
    let signal;
    const fetch = mockApi({ mutate: (_body, options) => { signal = options.signal; return pending.promise; } });
    const view = mount();
    await screen.findByRole('table', { name: 'Selected courses' });
    await confirmRemoval();
    view.unmount();
    expect(signal.aborted).toBe(true);
    mount(`/eligible-courses/PUBLIC-B?termId=${SUMMER}`);
    await screen.findByText('Student PUBLIC-B');
    await act(async () => pending.resolve(response(eligibleData({ version: 5, selectedCourses: [] }))));
    expect(screen.getByText('Summer 2026/2027', { selector: 'dd' })).toBeInTheDocument();
    expect(removeButton()).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('CSEN 701 removed from the draft.')).not.toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(1);
  });

  it('never shows a previous selection, confirmation, success or failure on a new term or student read', async () => {
    for (const state of ['confirmation', 'success', 'failure']) {
      const delayed = deferred();
      let readsStarted = 0;
      mockApi({
        getEligible: (ids) => ++readsStarted === 1 ? response(eligibleData(ids)) : delayed.promise,
        mutate: () => state === 'failure' ? response({ message: 'Uncertain removal.' }, 409) : response(eligibleData({ version: 5, selectedCourses: [] })),
      });
      const view = mount();
      await screen.findByRole('table', { name: 'Selected courses' });
      if (state === 'confirmation') {
        fireEvent.click(removeButton());
        await screen.findByRole('dialog', { name: 'Remove course from draft?' });
      } else {
        await confirmRemoval();
        if (state === 'failure') await screen.findByRole('alert');
        else await screen.findByText('CSEN 701 removed from the draft.');
      }
      fireEvent.change(screen.getByRole('combobox'), { target: { value: SUMMER } });
      await waitFor(() => expect(readsStarted).toBe(2));
      expect(screen.queryByRole('table', { name: 'Selected courses' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Remove CSEN 701 from draft' })).not.toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'Remove course from draft?' })).not.toBeInTheDocument();
      expect(screen.queryByText('CSEN 701 removed from the draft.')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('link', { name: 'Next student' }));
      await waitFor(() => expect(readsStarted).toBe(3));
      await act(async () => delayed.resolve(response(eligibleData({ studentId: 'PUBLIC-B', selectedCourses: [] }))));
      await screen.findByText('Student PUBLIC-B');
      expect(screen.getByText('No selected courses.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Remove .* from draft/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('denies administrators and all student roles before any eligible-course reads or removal actions', async () => {
    for (const [role, studentType] of [['admin', 'Advising'], ['student', 'Advising'], ['student', 'Normal']]) {
      const fetch = mockApi({ role, studentType });
      const view = mount();
      await screen.findByRole('heading', { name: 'This page is not available to your role.' });
      expect(pageCalls(fetch).map(([path]) => path)).toEqual(['/api/auth/me']);
      expect(screen.queryByRole('button', { name: /Remove .* from draft/ })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('encodes DELETE identifiers, whitelists body and options, and forwards cancellation', async () => {
    const studentId = 'PUBLIC/A & B';
    const termId = 'term/Winter & 2026?';
    const controller = new AbortController();
    const fetch = vi.fn(async () => response(eligibleData({ studentId, termId, version: 5 })));
    vi.stubGlobal('fetch', fetch);
    const result = await removeStudentDraftCourse(null, studentId, {
      termId, courseId: 'course/a & b', version: 4, assignedSlotCount: 0, mandatory: false, bypassFinance: true,
    }, { signal: controller.signal, method: 'POST', body: { version: 99 }, headers: { 'X-Bypass': 'true' } });
    expect(result.draft.version).toBe(5);
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/schedules/students/PUBLIC%2FA%20%26%20B/courses', {
      method: 'DELETE', body: JSON.stringify({ termId, courseId: 'course/a & b', version: 4 }), signal: controller.signal,
      credentials: 'include', headers: { 'Content-Type': 'application/json' },
    });
    controller.abort();
    await expect(removeStudentDraftCourse(null, studentId, { termId, courseId: 'course-a', version: 4 }, { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects missing, unsafe, string and noninteger DELETE versions before sending requests', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const version of [null, undefined, '4', 1.5, -1, NaN, Infinity, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 1]) {
      await expect(removeStudentDraftCourse(null, student.studentId, { termId: WINTER, courseId: 'course-a', version })).rejects.toMatchObject({ status: 400 });
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('strictly validates required removal fields and invariants identically on GET, POST and DELETE', async () => {
    const draft = eligibleData().draft;
    const invalid = [
      { selectedCourses: undefined }, { selectedCourses: null }, { selectionIssues: undefined }, { selectionIssues: [''] },
      { draft: { ...draft, canRemove: undefined } }, { draft: { ...draft, removalBlockingReasons: undefined } },
      { draft: { ...draft, canRemove: 'true' } }, { draft: { ...draft, removalBlockingReasons: [null] } },
      { draft: { ...draft, canRemove: false, removalBlockingReasons: [] } },
      { draft: { ...draft, canRemove: true, removalBlockingReasons: ['Blocked.'] } },
      { draft: { ...draft, version: Number.MAX_SAFE_INTEGER } },
      { draft: { ...draft, canAdd: false, blockingReasons: ['No draft.'], status: null, version: null } },
      ...Object.keys(selectedCourse).map((key) => {
        const course = { ...selectedCourse };
        delete course[key];
        return { selectedCourses: [course] };
      }),
      ...[{ id: '' }, { code: 1 }, { name: '' }, { creditHours: -1 }, { creditHours: '6' }, { explicitlySelected: null }, { assignedSlotCount: -1 }, { assignedSlotCount: 1.5 }, { mandatory: 'false' }, { mandatory: true }, { mandatory: null }, { canRemove: null }, { canRemove: false }, { blockingReasons: ['Blocked.'] }].map((overrides) => ({ selectedCourses: [{ ...selectedCourse, ...overrides }] })),
      { draft: { ...draft, canRemove: false, removalBlockingReasons: ['Closed.'] } },
    ];
    for (const overrides of invalid) {
      vi.stubGlobal('fetch', vi.fn(async () => response(eligibleData(overrides))));
      for (const method of [getStudentEligibleCourses, addStudentDraftCourse, removeStudentDraftCourse]) {
        const args = method === getStudentEligibleCourses ? WINTER : { termId: WINTER, courseId: 'course-a', version: 4 };
        await expect(method(null, student.studentId, args)).rejects.toMatchObject({ status: 502, message: 'The server returned an invalid eligible-courses record.' });
      }
    }
  });
});

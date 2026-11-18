import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider, useLocation } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { assignStudentCourseSlot, changeStudentCourseSlot, getStudentCourseSlots, removeStudentCourseSlot } from '../services/slot-assignment-service.js';

const TERM = '671000000000000000000002';
const SUMMER = '671000000000000000000004';
const student = { studentId: 'PUBLIC-A', fullName: 'Slot Student', major: 'CS', currentSemester: 7 };
const terms = [
  { id: TERM, season: 'Winter', academicYear: '2026/2027', termStart: '2026-09-01T00:00:00Z', termEnd: '2027-01-31T23:59:59Z' },
  { id: SUMMER, season: 'Summer', academicYear: '2026/2027', termStart: '2027-07-01T00:00:00Z', termEnd: '2027-08-31T23:59:59Z' },
];
const eligible = (id, code) => ({
  id, code, name: `Course ${code}`, offeringId: `offering-${id}`, creditHours: 6, type: 'core', plannedSemester: 7,
  offeringSeasons: ['Winter'], prerequisites: [], selected: false, requiresExtraHours: false, canAdd: true, blockingReasons: [],
});
const courseA = eligible('course-a', 'CSEN 701');
const courseB = eligible('course-b', 'CSEN 703');
const selectedCourse = { id: courseA.id, code: courseA.code, name: courseA.name, creditHours: 6, explicitlySelected: true, mandatory: false, canRemove: true, blockingReasons: [] };
const session = { day: 'Saturday', startTime: '09:00', endTime: '10:00', room: 'C1' };
const definitions = [
  { id: 'lecture-1', type: 'Lecture', groupNumber: 1, lectureGroup: null, sessions: [session, { ...session, day: 'Monday', room: 'C2' }] },
  { id: 'lecture-2', type: 'Lecture', groupNumber: 2, lectureGroup: null, sessions: [{ ...session, day: 'Sunday' }] },
  { id: 'tutorial-1', type: 'Tutorial', groupNumber: 1, lectureGroup: 1, sessions: [{ ...session, day: 'Tuesday' }] },
  { id: 'lab-1', type: 'Lab', groupNumber: 1, lectureGroup: 1, sessions: [{ ...session, day: 'Wednesday' }] },
];

function workspace({ version = 4, assigned = [], selected = true } = {}) {
  return {
    student: { ...student }, term: { id: TERM, season: 'Winter', academicYear: '2026/2027' },
    bachelorProjectSelected: false, unavailableReasons: [], selectionIssues: [],
    selectedCourses: selected ? [{ ...selectedCourse, assignedSlotCount: assigned.length }] : [],
    courses: [{ ...courseA, selected, canAdd: !selected }, { ...courseB }],
    draft: { id: 'draft-a', status: 'Draft', version, lastSavedAt: `2026-11-08T10:${String(version).padStart(2, '0')}:00.000Z`,
      canAdd: true, blockingReasons: [], canRemove: true, removalBlockingReasons: [],
      selectedCreditHours: selected ? 6 : 0, allowedCreditHours: 28, remainingCreditHours: selected ? 22 : 28,
      extraCreditHoursRequired: 0, activatedExtraCreditHours: null, extraHoursUnavailableReason: 'Extra hours are not integrated.' },
  };
}

function slotData({ assigned = [], version = 4, courseId = 'course-a', selected = true, transactionsSupported = true } = {}) {
  const selectedHere = selected && courseId === 'course-a';
  const course = courseId === 'course-a' ? courseA : courseB;
  const global = !transactionsSupported ? ['Configure a replica set to change slots.'] : !selectedHere ? ['Select the course before assigning groups.'] : [];
  return {
    workspace: workspace({ version, assigned, selected }),
    course: { id: course.id, code: course.code, name: course.name, selected: selectedHere, requiredTypes: ['Lecture', 'Tutorial', 'Lab'] },
    transactionsSupported, blockingReasons: global,
    groups: definitions.map((definition) => {
      const own = assigned.includes(definition.id);
      const currentSlotId = definitions.find((group) => group.type === definition.type && assigned.includes(group.id))?.id ?? null;
      const parentMissing = definition.lectureGroup !== null && !assigned.includes('lecture-1');
      const dependent = definition.type === 'Lecture' && assigned.some((id) => ['tutorial-1', 'lab-1'].includes(id));
      const blockingReasons = [...global, ...(parentMissing ? ['Assign Lecture 1 first.'] : []), ...(dependent && definition.id === 'lecture-2' ? ['Remove dependent groups first.'] : [])];
      const removalBlockingReasons = own ? [...global, ...(dependent ? ['Remove dependent groups first.'] : [])] : [];
      return { ...definition, sessions: definition.sessions.map((session) => ({ ...session })), maxCapacity: 3, assignedCount: own ? 1 : 0, remainingCapacity: own ? 2 : 3,
        assigned: own, currentSlotId, definitionToken: `token-${definition.id}-${version}`,
        canAssign: !own && currentSlotId === null && blockingReasons.length === 0,
        canChange: !own && currentSlotId !== null && blockingReasons.length === 0,
        canRemove: own && removalBlockingReasons.length === 0, blockingReasons, removalBlockingReasons };
    }),
  };
}

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });
function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function mockApi({ initial = workspace(), getWorkspace, getSlots, mutate, courseMutation, role = 'advisor' } = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    if (path === '/api/auth/me') return response({ user: { _id: 'staff', role, fullName: 'Staff', email: 'staff@example.com' } });
    if (path === '/api/terms') return response({ data: terms, total: terms.length });
    if (path.startsWith('/api/eligible-courses/')) return getWorkspace ? getWorkspace(options) : response(initial);
    if (path.startsWith('/api/slot-assignments/')) {
      const courseId = decodeURIComponent(new URL(path, 'https://diwan.invalid').pathname.split('/').at(-1));
      if (options.method === 'GET') return getSlots ? getSlots(options, courseId) : response(slotData({ courseId }));
      if (mutate) return mutate(JSON.parse(options.body), options, courseId);
    }
    if (path === '/api/schedules/students/PUBLIC-A/courses' && courseMutation) return courseMutation(JSON.parse(options.body), options);
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function NavigationProbe() {
  const location = useLocation();
  return <><span aria-label="Current route">{location.pathname}{location.search}</span><Link to="/">Leave workspace</Link></>;
}
function mount() {
  const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /><NavigationProbe /></AuthProvider> }], {
    initialEntries: [`/eligible-courses/PUBLIC-A?termId=${TERM}`],
  });
  return render(<RouterProvider router={router} />);
}
const writes = (fetch) => fetch.mock.calls.filter(([, options]) => ['POST', 'PATCH', 'DELETE'].includes(options.method));
const preview = (code = courseA.code) => screen.getByRole('button', { name: `Preview slots for ${code}` });
const add = () => screen.getByRole('button', { name: 'Add CSEN 703 to draft' });
async function openPreview(code) {
  await screen.findByRole('table', { name: 'Other eligible courses' });
  fireEvent.click(preview(code));
  return screen.findByRole('table', { name: 'Course slot groups' });
}
async function openConfirmation(action = 'Assign', group = 'Lecture 1') {
  fireEvent.click(screen.getByRole('button', { name: `${action} ${group}` }));
  return screen.findByRole('dialog', { name: `${action} this group?` });
}
async function confirm(action = 'Assign', group = 'Lecture 1') {
  const dialog = await openConfirmation(action, group);
  fireEvent.click(within(dialog).getByRole('button', { name: `${action} group` }));
}

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('requirements 75-78 inline slot assignment', () => {
  it.each(['advisor', 'coordinator'])('previews selected and eligible courses for %s without adding or creating anything', async (role) => {
    const fetch = mockApi({ role });
    mount();
    const table = await openPreview();
    expect(screen.getAllByRole('button', { name: 'Preview slots for CSEN 701' })).toHaveLength(1);
    expect(within(table).getByText('Monday', { exact: false })).toHaveTextContent('Monday 09:00 to 10:00, C2');
    expect(within(table).getByText('Saturday', { exact: false })).toHaveTextContent('Saturday 09:00 to 10:00, C1');
    expect(screen.getByText('Required components: Lecture, Tutorial, Lab.')).toBeInTheDocument();
    expect(screen.getAllByText('Requires Lecture 1')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Assign Tutorial 1' })).toBeDisabled();
    fireEvent.click(preview('CSEN 703'));
    await screen.findByText(/Preview only/);
    expect(screen.getByRole('button', { name: 'Assign Lecture 1' })).toBeDisabled();
    expect(screen.getByText(/previewing does not add it or create a draft/)).toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(0);
    expect(fetch).toHaveBeenCalledWith(`/api/slot-assignments/students/PUBLIC-A/courses/course-b?termId=${TERM}`, expect.objectContaining({ method: 'GET', signal: expect.any(AbortSignal) }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to courses' }));
    expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
  });

  it.each(['mandatory', 'legacy'])('previews a %s selection even when it is not in the eligible list', async (kind) => {
    const data = slotData();
    data.workspace.courses = [courseB];
    data.workspace.selectedCourses[0] = { ...data.workspace.selectedCourses[0], ...(kind === 'mandatory'
      ? { mandatory: true, canRemove: false, blockingReasons: ['Mandatory course.'] } : { explicitlySelected: false }) };
    mockApi({ initial: data.workspace, getSlots: () => response(data) });
    mount();
    await openPreview();
    expect(screen.getByRole('button', { name: 'Assign Lecture 1' })).toBeEnabled();
  });

  it('keeps all groups visible, including full/clashing groups and a real zero for an owned full group', async () => {
    const data = slotData({ assigned: ['lecture-1'] });
    Object.assign(data.groups[0], { maxCapacity: 1, remainingCapacity: 0 });
    Object.assign(data.groups[1], { maxCapacity: 2, assignedCount: 2, remainingCapacity: 0, canChange: false, blockingReasons: ['This group is full.', 'Clashes with MATH 701.'] });
    mockApi({ initial: data.workspace, getSlots: () => response(data) });
    mount();
    const table = await openPreview();
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    const owned = within(table).getByRole('row', { name: /Lecture 1 Assigned/ });
    expect(within(owned).getByRole('cell', { name: /0 Capacity: 1; assigned: 1/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Lecture 1' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Change Lecture 2' })).toBeDisabled();
    expect(screen.getByText('This group is full.')).toBeInTheDocument();
    expect(screen.getByText('Clashes with MATH 701.')).toBeInTheDocument();
  });

  it('shows standalone read-only reasons and never offers a mutation', async () => {
    const data = slotData({ assigned: ['lecture-1'], transactionsSupported: false });
    const fetch = mockApi({ initial: data.workspace, getSlots: () => response(data) });
    mount();
    const table = await openPreview();
    expect(screen.getByText(/MongoDB transactions require a replica set/)).toBeInTheDocument();
    expect(within(table).getAllByRole('button').every((button) => button.disabled)).toBe(true);
    expect(writes(fetch)).toHaveLength(0);
  });

  it('allows removal independently of global assignment blockers', async () => {
    const data = slotData({ assigned: ['lecture-1'] });
    data.blockingReasons = ['Existing clashes must be resolved before assigning groups.'];
    data.groups.forEach((group) => {
      group.canAssign = false;
      group.canChange = false;
      group.blockingReasons = [...data.blockingReasons];
    });
    mockApi({ initial: data.workspace, getSlots: () => response(data), mutate: () => response(slotData({ version: 5 })) });
    mount();
    await openPreview();
    expect(screen.getByRole('button', { name: 'Remove Lecture 1' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Assign Tutorial 1' })).toBeDisabled();
    await confirm('Remove', 'Lecture 1');
    await screen.findByText(/Lecture 1 removed;/);
    expect(screen.getByRole('cell', { name: 'Already selected' })).toBeInTheDocument();
  });

  it.each(['Ready for Student Review', 'Processed', 'Draft'])('shows server read-only blockers for %s without hiding groups', async (status) => {
    const data = slotData({ assigned: ['lecture-1'] });
    const reason = status === 'Draft' ? 'The advising deadline is closed.' : 'Only a Draft can be changed.';
    Object.assign(data.workspace.draft, { status, canAdd: false, blockingReasons: [reason], canRemove: false, removalBlockingReasons: [reason] });
    data.workspace.courses.forEach((course) => { course.canAdd = false; });
    Object.assign(data.workspace.selectedCourses[0], { canRemove: false, blockingReasons: [reason] });
    data.blockingReasons = [reason];
    data.groups.forEach((group) => Object.assign(group, { canAssign: false, canChange: false, canRemove: false,
      blockingReasons: [reason], removalBlockingReasons: group.assigned ? [reason] : [] }));
    const fetch = mockApi({ initial: data.workspace, getSlots: () => response(data) });
    mount();
    const table = await openPreview();
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(within(table).getAllByRole('button').every((button) => button.disabled)).toBe(true);
    expect(writes(fetch)).toHaveLength(0);
  });

  it('confirms each immediate action, updates authoritative metadata and retains the selected course after removal', async () => {
    const fetch = mockApi({ mutate: ({ version }, { method }) => response(slotData({ version: version + 1,
      assigned: method === 'DELETE' ? [] : [method === 'PATCH' ? 'lecture-2' : 'lecture-1'] })) });
    mount();
    await openPreview();
    const dialog = await openConfirmation();
    expect(writes(fetch)).toHaveLength(0);
    expect(within(dialog).getByRole('button', { name: 'Assign group' })).toHaveClass('button-primary');
    expect(dialog).toHaveTextContent('including all its weekly sessions');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(writes(fetch)).toHaveLength(0);
    await confirm();
    await screen.findByText(/CSEN 701 Lecture 1 assigned;/);
    fireEvent.click(preview());
    expect(screen.queryByRole('button', { name: 'Reload courses' })).not.toBeInTheDocument();
    expect(screen.getByText(/Revision: 5/)).toHaveTextContent('Saved. Last saved:');
    expect(screen.getByRole('row', { name: /CSEN 701.*Non-mandatory/ })).toHaveTextContent('Non-mandatory1');
    const changeDialog = await openConfirmation('Change', 'Lecture 2');
    expect(within(changeDialog).getByRole('button', { name: 'Change group' })).toHaveClass('button-primary');
    fireEvent.click(within(changeDialog).getByRole('button', { name: 'Change group' }));
    await screen.findByText(/CSEN 701 Lecture 2 changed;/);
    expect(screen.getByText(/Revision: 6/)).toBeInTheDocument();
    const removeDialog = await openConfirmation('Remove', 'Lecture 2');
    expect(removeDialog).toHaveTextContent('the course stays selected');
    expect(within(removeDialog).getByRole('button', { name: 'Remove group' })).toHaveClass('button-danger');
    fireEvent.click(within(removeDialog).getByRole('button', { name: 'Remove group' }));
    await screen.findByText(/CSEN 701 Lecture 2 removed;/);
    expect(screen.getByText(/Revision: 7/)).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /CSEN 701.*Non-mandatory/ })).toHaveTextContent('Non-mandatory0');
    expect(screen.getByRole('cell', { name: 'Already selected' })).toBeInTheDocument();
    expect(writes(fetch).map(([path, options]) => [path, options.method, JSON.parse(options.body)])).toEqual([
      ['/api/slot-assignments/students/PUBLIC-A/courses/course-a', 'POST', { termId: TERM, version: 4, slotId: 'lecture-1', definitionToken: 'token-lecture-1-4' }],
      ['/api/slot-assignments/students/PUBLIC-A/courses/course-a', 'PATCH', { termId: TERM, version: 5, slotId: 'lecture-2', definitionToken: 'token-lecture-2-5', currentSlotId: 'lecture-1' }],
      ['/api/slot-assignments/students/PUBLIC-A/courses/course-a', 'DELETE', { termId: TERM, version: 6, slotId: 'lecture-2', definitionToken: 'token-lecture-2-6' }],
    ]);
    expect(fetch.mock.calls.filter(([path]) => path.startsWith('/api/eligible-courses/'))).toHaveLength(1);
  });

  it('adopts server hour values and capabilities from a successful slot response before the next course action', async () => {
    const updated = slotData({ assigned: ['lecture-1'], version: 8 });
    Object.assign(updated.workspace.draft, { selectedCreditHours: 11, allowedCreditHours: 24, remainingCreditHours: 13, canAdd: false, blockingReasons: ['Review the updated course allowance.'] });
    updated.workspace.courses.forEach((course) => { course.canAdd = false; });
    mockApi({ mutate: () => response(updated) });
    mount();
    await openPreview();
    await confirm();
    await screen.findByText(/CSEN 701 Lecture 1 assigned;/);
    expect(add()).toBeDisabled();
    expect(screen.getByText('Selected credit hours').parentElement).toHaveTextContent('11');
    expect(screen.getByText('Allowed standard credit hours').parentElement).toHaveTextContent('24');
    expect(screen.getByText('Remaining standard credit hours').parentElement).toHaveTextContent('13');
    expect(screen.getByText('Review the updated course allowance.')).toBeInTheDocument();
  });

  it('uses the saved slot revision for the next course mutation and invalidates the preview', async () => {
    const updated = workspace({ version: 13, assigned: ['lecture-1'] });
    updated.selectedCourses.push({ ...selectedCourse, id: courseB.id, code: courseB.code, name: courseB.name, assignedSlotCount: 0 });
    updated.courses[1] = { ...courseB, selected: true, canAdd: false };
    const fetch = mockApi({ mutate: () => response(slotData({ version: 12, assigned: ['lecture-1'] })), courseMutation: () => response(updated) });
    mount();
    await openPreview();
    await confirm();
    await screen.findByText(/Lecture 1 assigned;/);
    fireEvent.click(add());
    await screen.findByText('CSEN 703 added to the draft.');
    expect(JSON.parse(writes(fetch)[1][1].body)).toEqual({ termId: TERM, courseId: courseB.id, version: 12 });
    expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
    expect(screen.getByText(/Revision: 13/)).toBeInTheDocument();
  });

  it('requires dependent children to be removed first without hiding or cascading the lecture', async () => {
    const data = slotData({ assigned: ['lecture-1', 'tutorial-1', 'lab-1'] });
    const fetch = mockApi({ initial: data.workspace, getSlots: () => response(data), mutate: ({ version }) => response(slotData({ assigned: ['lecture-1', 'lab-1'], version: version + 1 })) });
    mount();
    await openPreview();
    expect(screen.getByRole('button', { name: 'Remove Lecture 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Change Lecture 2' })).toBeDisabled();
    expect(screen.getAllByText('Remove dependent groups first.').length).toBeGreaterThan(0);
    await confirm('Remove', 'Tutorial 1');
    await screen.findByText(/Tutorial 1 removed;/);
    expect(screen.getByRole('button', { name: 'Remove Lab 1' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Remove Lecture 1' })).toBeDisabled();
    expect(writes(fetch)).toHaveLength(1);
  });

  it('shares the synchronous write lock with courses, course switching, closing, term selection and navigation', async () => {
    const pending = deferred();
    const fetch = mockApi({ mutate: () => pending.promise });
    mount();
    await openPreview();
    const dialog = await openConfirmation();
    const button = within(dialog).getByRole('button', { name: 'Assign group' });
    const courseAdd = add();
    const close = screen.getByRole('button', { name: 'Back to courses' });
    act(() => { button.click(); button.click(); courseAdd.click(); preview('CSEN 703').click(); close.click(); });
    expect(writes(fetch)).toHaveLength(1);
    expect(courseAdd).toBeDisabled();
    expect(preview('CSEN 703')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove CSEN 701 from draft' })).toBeDisabled();
    expect(close).toBeDisabled();
    expect(screen.getByRole('combobox')).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Leave workspace' }));
    const guard = await screen.findByRole('dialog', { name: 'Save in progress' });
    expect(within(guard).queryByRole('button', { name: 'Discard changes' })).not.toBeInTheDocument();
    fireEvent.click(within(guard).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByLabelText('Current route')).toHaveTextContent('/eligible-courses/PUBLIC-A');
    await act(async () => pending.resolve(response(slotData({ version: 5, assigned: ['lecture-1'] }))));
    expect(add()).toBeEnabled();
    const finished = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(finished);
    expect(finished.defaultPrevented).toBe(false);
  });

  it('locks slot confirmations during course mutations and invalidates preview and tokens on success', async () => {
    const pending = deferred();
    const updated = workspace({ version: 9 });
    updated.courses[1] = { ...courseB, selected: true, canAdd: false };
    updated.selectedCourses.push({ ...selectedCourse, id: courseB.id, code: courseB.code, name: courseB.name, assignedSlotCount: 0 });
    const fetch = mockApi({ courseMutation: () => pending.promise });
    mount();
    await openPreview();
    const assign = screen.getByRole('button', { name: 'Assign Lecture 1' });
    act(() => { add().click(); assign.click(); });
    expect(writes(fetch)).toHaveLength(1);
    expect(assign).toBeDisabled();
    expect(screen.queryByRole('dialog', { name: 'Assign this group?' })).not.toBeInTheDocument();
    await act(async () => pending.resolve(response(updated)));
    expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
    expect(screen.getByText(/Revision: 9/)).toBeInTheDocument();
    fireEvent.click(preview());
    await screen.findByText(/The slot preview uses a different draft revision/, { selector: '.notice p' });
    expect(screen.getByRole('button', { name: 'Assign Lecture 1' })).toBeDisabled();
  });

  it.each([400, 403, 404, 409, 500, 'network', 'invalid DTO', 'invalid JSON'])('does not optimistically save or silently replay after %s', async (failure) => {
    const fetch = mockApi({ mutate: () => {
      if (failure === 'network') throw new TypeError('Network lost.');
      if (failure === 'invalid DTO') return response({ workspace: workspace() });
      if (failure === 'invalid JSON') return { ok: true, status: 200, json: async () => { throw new SyntaxError('Unreadable JSON.'); } };
      return response({ message: 'The slot change was refused.' }, failure);
    } });
    mount();
    await openPreview();
    await confirm();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Save unconfirmed');
    expect(alert).toHaveTextContent('the request will not be replayed');
    expect(add()).toBeDisabled();
    expect(preview()).toBeDisabled();
    expect(screen.getByText(/Save unconfirmed. Reload courses to confirm/)).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /CSEN 701.*Non-mandatory/ })).toHaveTextContent('Non-mandatory0');
    expect(screen.queryByText(/Lecture 1 assigned;/)).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(1);
  });

  it.each(['Change', 'Remove'])('does not optimistically apply a failed %s or release the shared recovery barrier', async (action) => {
    const data = slotData({ assigned: ['lecture-1'] });
    const pending = deferred();
    const fetch = mockApi({ initial: data.workspace, getSlots: () => response(data), mutate: () => pending.promise });
    mount();
    await openPreview();
    await confirm(action, action === 'Change' ? 'Lecture 2' : 'Lecture 1');
    expect(screen.getByRole('row', { name: /CSEN 701.*Non-mandatory/ })).toHaveTextContent('Non-mandatory1');
    expect(screen.getByRole('row', { name: /Lecture 1 Assigned/ })).toBeInTheDocument();
    expect(screen.queryByText(/Lecture [12] (changed|removed);/)).not.toBeInTheDocument();
    await act(async () => pending.resolve(response({ message: 'This assignment changed elsewhere.' }, 409)));
    expect(await screen.findByRole('alert')).toHaveTextContent('Save unconfirmed');
    expect(screen.getByRole('row', { name: /CSEN 701.*Non-mandatory/ })).toHaveTextContent('Non-mandatory1');
    expect(add()).toBeDisabled();
    expect(preview()).toBeDisabled();
    expect(writes(fetch)).toHaveLength(1);
  });

  it('requires an explicit successful workspace reload, survives a failed reload, and fetches new preview tokens', async () => {
    let reads = 0;
    let slotReads = 0;
    let attempts = 0;
    const fetch = mockApi({
      getWorkspace: () => ++reads === 2 ? response({ message: 'Reload unavailable.' }, 503) : response(workspace({ version: reads === 1 ? 4 : 12 })),
      getSlots: () => response(slotData({ version: ++slotReads === 1 ? 4 : 12 })),
      mutate: () => ++attempts === 1 ? response({ message: 'Draft changed.' }, 409) : response(slotData({ version: 13, assigned: ['lecture-1'] })),
    });
    mount();
    await openPreview();
    await confirm();
    await screen.findByRole('alert');
    expect(reads).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await screen.findByText('Reload unavailable.');
    expect(screen.getByRole('button', { name: 'Reload courses' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: /Assign Lecture/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
    fireEvent.click(preview());
    await screen.findByRole('table', { name: 'Course slot groups' });
    await confirm();
    await screen.findByText(/Lecture 1 assigned;/);
    expect(JSON.parse(writes(fetch)[1][1].body)).toMatchObject({ version: 12, definitionToken: 'token-lecture-1-12' });
    expect(reads).toBe(3);
    expect(slotReads).toBe(2);
  });

  it('locks parent writes and offers a new reload when a stale preview follows recovery from a failed write', async () => {
    let version = 4;
    let attempts = 0;
    const fetch = mockApi({
      getWorkspace: () => response(workspace({ version })),
      getSlots: () => response(slotData({ version })),
      mutate: () => ++attempts === 1 ? response({ message: 'The initial save was not confirmed.' }, 409)
        : response(slotData({ version: 9, assigned: ['lecture-1'] })),
    });
    mount();
    await openPreview();
    await confirm();
    await screen.findByText('The initial save was not confirmed.');
    version = 5;
    fireEvent.click(screen.getByRole('button', { name: 'Reload courses' }));
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(add()).toBeEnabled();
    expect(screen.getByText(/Revision: 5/)).toBeInTheDocument();

    version = 8;
    await openPreview();
    const reload = await screen.findByRole('button', { name: 'Reload courses' });
    expect(screen.getByText(/different draft revision/, { selector: '.notice p' })).toBeInTheDocument();
    expect(screen.queryByText('The initial save was not confirmed.')).not.toBeInTheDocument();
    expect(add()).toBeDisabled();
    const remove = screen.getByRole('button', { name: 'Remove CSEN 701 from draft' });
    expect(remove).toBeDisabled();
    expect(preview()).toBeDisabled();
    expect(preview('CSEN 703')).toBeDisabled();
    expect(within(screen.getByRole('table', { name: 'Course slot groups' })).getAllByRole('button').every((button) => button.disabled)).toBe(true);
    fireEvent.click(add());
    fireEvent.click(remove);
    expect(writes(fetch)).toHaveLength(1);

    fireEvent.click(reload);
    await screen.findByRole('table', { name: 'Other eligible courses' });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
    expect(add()).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Remove CSEN 701 from draft' })).toBeEnabled();
    expect(screen.getByText(/Revision: 8/)).toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(1);
    await openPreview();
    await confirm();
    await screen.findByText(/Lecture 1 assigned;/);
    expect(JSON.parse(writes(fetch)[1][1].body)).toMatchObject({ version: 8, definitionToken: 'token-lecture-1-8' });
    expect(fetch.mock.calls.filter(([path]) => path.startsWith('/api/eligible-courses/'))).toHaveLength(3);
  });

  it.each([3, 5])('blocks writes when slot GET has revision %s instead of the parent revision', async (version) => {
    const fetch = mockApi({ getSlots: () => response(slotData({ version })) });
    mount();
    await openPreview();
    await screen.findByRole('button', { name: 'Reload courses' });
    expect(screen.getByRole('button', { name: 'Assign Lecture 1' })).toBeDisabled();
    expect(add()).toBeDisabled();
    expect(screen.getByText(/Save unconfirmed. Reload courses to confirm/)).toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(0);
  });

  it('aborts closing, switching and unmounting slot reads and ignores late results', async () => {
    const pending = [];
    mockApi({ getSlots: (options) => { const item = { ...deferred(), signal: options.signal }; pending.push(item); return item.promise; } });
    const view = mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(preview());
    await waitFor(() => expect(pending).toHaveLength(1));
    // The sticky credit-hour bar is also a status region, so target the slot panel's loading state
    expect(screen.getByRole('heading', { name: 'Loading records' }).closest('[role="status"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Back to courses' }));
    expect(pending[0].signal.aborted).toBe(true);
    fireEvent.click(preview());
    await waitFor(() => expect(pending).toHaveLength(2));
    fireEvent.click(preview('CSEN 703'));
    await waitFor(() => expect(pending).toHaveLength(3));
    expect(pending[1].signal.aborted).toBe(true);
    await act(async () => { pending[0].resolve(response(slotData())); pending[1].resolve(response(slotData())); });
    expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
    view.unmount();
    expect(pending[2].signal.aborted).toBe(true);
  });

  it('aborts an unmounted write and does not update another workspace from its late response', async () => {
    const pending = deferred();
    let signal;
    mockApi({ mutate: (_body, options) => { signal = options.signal; return pending.promise; } });
    const view = mount();
    await openPreview();
    await confirm();
    view.unmount();
    expect(signal.aborted).toBe(true);
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    await act(async () => pending.resolve(response(slotData({ version: 5, assigned: ['lecture-1'] }))));
    expect(screen.getByText(/Revision: 4/)).toBeInTheDocument();
    expect(screen.queryByText(/Lecture 1 assigned;/)).not.toBeInTheDocument();
  });

  it.each([403, 404])('shows slot GET %s messages through ResourceState with a course back action', async (status) => {
    mockApi({ getSlots: () => response({ message: 'Course slots are unavailable for this student.' }, status) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(preview());
    expect(await screen.findByRole('alert')).toHaveTextContent('Course slots are unavailable for this student.');
    expect(screen.getByRole('button', { name: 'Back to courses' })).toBeEnabled();
    expect(screen.queryByText('No slot groups yet')).not.toBeInTheDocument();
  });

  it('shows a genuine empty group list without fabricating components', async () => {
    mockApi({ getSlots: () => response({ ...slotData(), groups: [] }) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(preview());
    expect(await screen.findByRole('heading', { name: 'No slot groups yet' })).toBeInTheDocument();
  });

  it.each([
    { assignedCount: 0, remainingCapacity: 3 },
    { assignedCount: 4, remainingCapacity: null },
    { maxCapacity: null, remainingCapacity: null },
    { assignedCount: null, remainingCapacity: null },
    { maxCapacity: null, assignedCount: null, remainingCapacity: null },
  ])('displays diagnostic counters %j without authorizing any group action', async (counters) => {
    const data = slotData({ assigned: ['lecture-1'] });
    const reason = 'This group has invalid capacity counters.';
    data.blockingReasons = [reason];
    data.groups.forEach((group) => Object.assign(group, { canAssign: false, canChange: false, blockingReasons: [reason] }));
    Object.assign(data.groups[0], counters, { canRemove: false, removalBlockingReasons: [reason] });
    const fetch = mockApi({ initial: data.workspace, getSlots: () => response(data) });
    mount();
    const table = await openPreview();
    const owned = within(table).getByRole('row', { name: /Lecture 1 Assigned/ });
    expect(within(owned).getByText(reason)).toBeInTheDocument();
    expect(within(owned).getByRole('cell', { name: /Capacity:/ })).toHaveTextContent(
      `${counters.remainingCapacity ?? 'Not available'}Capacity: ${data.groups[0].maxCapacity ?? 'Not available'}; assigned: ${data.groups[0].assignedCount ?? 'Not available'}`,
    );
    expect(within(table).getAllByRole('row')).toHaveLength(5);
    expect(within(table).getAllByRole('button').every((button) => button.disabled)).toBe(true);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(writes(fetch)).toHaveLength(0);
  });

  it('displays unknown diagnostic components and empty timetables with unavailable fallbacks', async () => {
    const data = slotData({ assigned: ['lecture-1'] });
    const reason = 'This group has invalid component or parent metadata.';
    data.groups.forEach((group) => Object.assign(group, { canAssign: false, canChange: false, blockingReasons: [reason], currentSlotId: null }));
    Object.assign(data.groups[0], { type: null, groupNumber: null, sessions: [], currentSlotId: 'lecture-1', canRemove: false, removalBlockingReasons: [reason] });
    const fetch = mockApi({ initial: data.workspace, getSlots: () => response(data) });
    mount();
    const table = await openPreview();
    const owned = within(table).getByRole('row', { name: /Not available Not available Assigned/ });
    expect(within(owned).getAllByText('Not available')).toHaveLength(2);
    expect(within(owned).getByText(reason)).toBeInTheDocument();
    expect(within(owned).getByRole('button')).toBeDisabled();
    expect(writes(fetch)).toHaveLength(0);
  });

  it.each([
    [],
    [{ day: null, startTime: null, endTime: '25:00', room: '' }],
    [{ ...session, day: 'Friday' }],
    [{ ...session, startTime: false, room: 42 }],
    [{ ...session, startTime: '11:00', endTime: '10:00' }],
  ].map((sessions) => ({ sessions })))('permits confirmed safe cleanup of malformed sessions %j while all acquisition stays blocked', async ({ sessions }) => {
    const data = slotData({ assigned: ['lecture-1'] });
    const reason = 'This group has invalid timetable metadata.';
    data.blockingReasons = [reason];
    data.groups.forEach((group) => Object.assign(group, { canAssign: false, canChange: false, blockingReasons: [reason] }));
    data.groups[0].sessions = sessions;
    const updated = slotData({ version: 5 });
    Object.assign(updated.groups[0], { sessions, canAssign: false, blockingReasons: [reason] });
    const fetch = mockApi({ initial: data.workspace, getSlots: () => response(data), mutate: () => response(updated) });
    mount();
    const table = await openPreview();
    const owned = within(table).getByRole('row', { name: /Lecture 1 Assigned/ });
    expect(within(owned).getByText(reason)).toBeInTheDocument();
    expect(within(owned).getByRole('button', { name: 'Remove Lecture 1' })).toBeEnabled();
    expect(within(table).getAllByRole('button', { name: /Assign|Change/ }).every((button) => button.disabled)).toBe(true);
    if (sessions.length === 0) expect(within(owned).getByRole('cell', { name: 'Not available' })).toBeInTheDocument();
    else if (sessions[0].day === null || sessions[0].startTime === false) expect(owned).toHaveTextContent('Not available');
    await confirm('Remove', 'Lecture 1');
    await screen.findByText(/Lecture 1 removed;/);
    expect(screen.getByRole('cell', { name: 'Already selected' })).toBeInTheDocument();
    expect(screen.getByText(/Revision: 5/)).toBeInTheDocument();
    expect(JSON.parse(writes(fetch)[0][1].body)).toEqual({ termId: TERM, version: 4, slotId: 'lecture-1', definitionToken: 'token-lecture-1-4' });
    expect(screen.getByRole('button', { name: 'Assign Lecture 1' })).toBeDisabled();
  });

  it('requires a parent Lecture for child acquisition when Lecture is required, but keeps a blocked diagnostic child visible', async () => {
    const data = slotData({ assigned: ['lecture-1'] });
    const reason = 'This child group needs valid parent Lecture metadata.';
    Object.assign(data.groups[2], { lectureGroup: null, canAssign: false, blockingReasons: [reason] });
    mockApi({ initial: data.workspace, getSlots: () => response(data) });
    mount();
    const table = await openPreview();
    const child = within(table).getByRole('row', { name: /Tutorial 1 Not assigned/ });
    expect(within(child).getByRole('cell', { name: 'Not available' })).toBeInTheDocument();
    expect(within(child).getByText(reason)).toBeInTheDocument();
    expect(within(child).getByRole('button')).toBeDisabled();
  });

  it('keeps a missing-parent child removable without granting lecture removal or replacement', async () => {
    const data = slotData({ assigned: ['lecture-1', 'tutorial-1'] });
    Object.assign(data.groups[2], { lectureGroup: null, blockingReasons: ['This child group needs a Lecture parent for this course.'] });
    mockApi({ initial: data.workspace, getSlots: () => response(data) });
    mount();
    await openPreview();
    expect(screen.getByRole('button', { name: 'Remove Tutorial 1' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Remove Lecture 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Change Lecture 2' })).toBeDisabled();
  });

  it.each(['remove', 'change'])('rejects a permitted lecture %s with a missing-parent retained child', async (action) => {
    const data = slotData({ assigned: ['lecture-1', 'tutorial-1'] });
    Object.assign(data.groups[2], { lectureGroup: null, blockingReasons: ['This child group needs a Lecture parent for this course.'] });
    if (action === 'remove') Object.assign(data.groups[0], { canRemove: true, removalBlockingReasons: [] });
    else Object.assign(data.groups[1], { canChange: true, blockingReasons: [] });
    mockApi({ initial: data.workspace, getSlots: () => response(data) });
    mount();
    await screen.findByRole('table', { name: 'Other eligible courses' });
    fireEvent.click(preview());
    expect(await screen.findByRole('alert')).toHaveTextContent('The server returned an invalid slot-assignment record.');
    expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
  });

  it('rejects unexplained diagnostics, actionable invalid metadata and wildly typed diagnostic fields', async () => {
    const mutations = [
      (data) => { data.groups[0].type = null; },
      (data) => { data.groups[0].groupNumber = null; },
      (data) => { data.groups[0].sessions = []; },
      (data) => { data.groups[0].assignedCount = null; data.groups[0].remainingCapacity = null; },
      (data) => { data.groups[0].canAssign = true; data.groups[0].sessions = []; },
      (data) => { data.groups[0].canAssign = true; data.groups[0].groupNumber = null; },
      (data) => { data.groups[0].canAssign = true; data.groups[0].remainingCapacity = null; },
      (data) => { data.groups[0].type = 'Unknown'; },
      (data) => { data.groups[0].groupNumber = '1'; },
      (data) => { data.groups[0].sessions = [null]; },
      (data) => { data.groups[0].sessions = ['Saturday']; },
      (data) => { data.groups[0].sessions = [{ ...session, room: {} }]; },
      (data) => { data.groups[0].sessions = [{ ...session, day: [] }]; },
      (data) => { data.groups[0].sessions = [{ day: 'Saturday' }]; },
      (data) => { data.groups[0].maxCapacity = '3'; },
      (data) => { data.groups[0].assignedCount = -1; },
      (data) => { data.groups[0].remainingCapacity = 99; },
      (data) => { data.groups[0].id = null; },
    ];
    for (const [index, mutate] of mutations.entries()) {
      const data = slotData();
      Object.assign(data.groups[0], { canAssign: false, blockingReasons: index < 4 ? [] : ['This group has invalid metadata.'] });
      mutate(data);
      mockApi({ getSlots: () => response(data) });
      const view = mount();
      await screen.findByRole('table', { name: 'Other eligible courses' });
      fireEvent.click(preview());
      expect(await screen.findByRole('alert')).toHaveTextContent('The server returned an invalid slot-assignment record.');
      expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('rejects invalid metadata permissions for removal, replacement and required-parent acquisition', async () => {
    const mutations = [
      (data) => { data.groups[0].type = null; },
      (data) => { data.groups[0].groupNumber = null; },
      (data) => { data.groups[0].lectureGroup = 1; },
      (data) => { data.groups[0].assignedCount = 0; data.groups[0].remainingCapacity = 3; },
      (data) => { data.groups[0].remainingCapacity = null; },
      (data) => { data.groups[1].sessions = []; },
      (data) => { data.groups[2].lectureGroup = null; },
    ];
    for (const mutate of mutations) {
      const data = slotData({ assigned: ['lecture-1'] });
      data.groups[0].blockingReasons = ['This group has invalid metadata.'];
      mutate(data);
      mockApi({ initial: data.workspace, getSlots: () => response(data) });
      const view = mount();
      await screen.findByRole('table', { name: 'Other eligible courses' });
      fireEvent.click(preview());
      expect(await screen.findByRole('alert')).toHaveTextContent('The server returned an invalid slot-assignment record.');
      expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('rejects malformed and cross-record-inconsistent GET DTOs before exposing group actions', async () => {
    const mutations = [
      (data) => { data.workspace.student.studentId = 'WRONG'; },
      (data) => { data.workspace.term.id = SUMMER; },
      (data) => { data.course.id = 'wrong-course'; },
      (data) => { data.course.code = 'WRONG'; },
      (data) => { data.course.selected = false; },
      (data) => { data.course.requiredTypes = ['Lecture', 'Lecture']; },
      (data) => { data.transactionsSupported = false; },
      (data) => { data.groups[0].remainingCapacity = 99; },
      (data) => { data.groups[0].definitionToken = ''; },
      (data) => { data.groups[0].sessions[0].day = 'Friday'; },
      (data) => { data.groups[0].sessions[0].endTime = '08:00'; },
      (data) => { data.groups[0].currentSlotId = 'lecture-2'; },
      (data) => { data.groups[0].canChange = true; },
      (data) => { data.groups[0].canRemove = true; },
      (data) => { data.groups[0].canAssign = 'true'; },
      (data) => { data.groups[1].id = 'lecture-1'; },
      (data) => { data.workspace.selectedCourses[0].assignedSlotCount = 1; },
      (data) => { data.groups[2].canAssign = true; data.groups[2].blockingReasons = []; },
      (data) => { data.groups[0].blockingReasons = ['Blocked.']; },
    ];
    for (const mutate of mutations) {
      const data = slotData();
      mutate(data);
      mockApi({ getSlots: () => response(data) });
      const view = mount();
      await screen.findByRole('table', { name: 'Other eligible courses' });
      fireEvent.click(preview());
      expect(await screen.findByRole('alert')).toHaveTextContent(/invalid .*record/);
      expect(screen.queryByRole('table', { name: 'Course slot groups' })).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('rejects successful responses that silently cascade or change selected courses', async () => {
    for (const cascade of [true, false]) {
      const initial = slotData({ assigned: ['lecture-1', 'tutorial-1'] });
      const updated = slotData({ assigned: cascade ? [] : ['lecture-1'], version: 5 });
      if (!cascade) updated.workspace.selectedCourses.push({ ...selectedCourse, id: courseB.id, code: courseB.code, name: courseB.name, assignedSlotCount: 0 });
      if (!cascade) updated.workspace.courses[1] = { ...courseB, selected: true, canAdd: false };
      mockApi({ initial: initial.workspace, getSlots: () => response(initial), mutate: () => response(updated) });
      const view = mount();
      await openPreview();
      await confirm('Remove', 'Tutorial 1');
      expect(await screen.findByRole('alert')).toHaveTextContent('Save unconfirmed');
      expect(screen.getByText(/Save unconfirmed. Reload courses to confirm/)).toBeInTheDocument();
      view.unmount();
    }
  });
});

describe('slot assignment service contract', () => {
  it('encodes identifiers, whitelists options and payload, and supports cancellation for reads and writes', async () => {
    const studentId = 'PUBLIC/A & B';
    const courseId = 'course/A & B';
    const termId = 'term/Winter & 2026?';
    const controller = new AbortController();
    const makeData = (assigned = []) => {
      const data = slotData({ assigned, version: assigned.length ? 5 : 4 });
      data.workspace.student.studentId = studentId;
      data.workspace.term.id = termId;
      data.course.id = courseId;
      data.workspace.courses[0].id = courseId;
      data.workspace.selectedCourses[0].id = courseId;
      return data;
    };
    const fetch = vi.fn(async (_path, options) => response(makeData(options.method === 'POST' ? ['lecture-1'] : [])));
    vi.stubGlobal('fetch', fetch);
    const options = { signal: controller.signal, method: 'PATCH', body: { bypass: true }, headers: { 'X-Bypass': 'true' } };
    await getStudentCourseSlots(null, studentId, courseId, termId, options);
    expect(fetch).toHaveBeenLastCalledWith('/api/slot-assignments/students/PUBLIC%2FA%20%26%20B/courses/course%2FA%20%26%20B?termId=term%2FWinter+%26+2026%3F', {
      method: 'GET', signal: controller.signal, credentials: 'include', headers: {},
    });
    await assignStudentCourseSlot(null, studentId, courseId, { termId, version: 4, slotId: 'lecture-1', definitionToken: 'token', currentSlotId: 'ignored', remainingCapacity: 99 }, options);
    expect(fetch).toHaveBeenLastCalledWith('/api/slot-assignments/students/PUBLIC%2FA%20%26%20B/courses/course%2FA%20%26%20B', {
      method: 'POST', signal: controller.signal, credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ termId, version: 4, slotId: 'lecture-1', definitionToken: 'token' }),
    });
    controller.abort();
    await expect(getStudentCourseSlots(null, studentId, courseId, termId, options)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('rejects unsafe revisions and invalid replacements before any request', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    for (const method of [assignStudentCourseSlot, changeStudentCourseSlot, removeStudentCourseSlot]) {
      for (const version of [undefined, null, '4', -1, 1.5, Number.MAX_SAFE_INTEGER, NaN]) {
        await expect(method(null, student.studentId, courseA.id, { termId: TERM, version, slotId: 'lecture-1', definitionToken: 'token', currentSlotId: 'lecture-2' })).rejects.toMatchObject({ status: 400 });
      }
    }
    await expect(changeStudentCourseSlot(null, student.studentId, courseA.id, { termId: TERM, version: 4, slotId: 'lecture-1', definitionToken: 'token', currentSlotId: 'lecture-1' })).rejects.toMatchObject({ status: 400 });
    expect(fetch).not.toHaveBeenCalled();
  });
});

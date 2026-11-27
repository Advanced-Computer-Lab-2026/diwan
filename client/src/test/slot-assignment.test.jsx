import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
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
  const global = !selectedHere ? ['Select the course before assigning groups.'] : [];
  const actionReasons = transactionsSupported ? global : [...global, 'Slot changes are unavailable.'];
  return {
    workspace: workspace({ version, assigned, selected }),
    course: { id: course.id, code: course.code, name: course.name, selected: selectedHere, requiredTypes: ['Lecture', 'Tutorial', 'Lab'] },
    transactionsSupported, blockingReasons: global,
    groups: definitions.map((definition) => {
      const own = assigned.includes(definition.id);
      const currentSlotId = definitions.find((group) => group.type === definition.type && assigned.includes(group.id))?.id ?? null;
      const parentMissing = definition.lectureGroup !== null && !assigned.includes('lecture-1');
      const dependent = definition.type === 'Lecture' && assigned.some((id) => ['tutorial-1', 'lab-1'].includes(id));
      const blockingReasons = [...actionReasons, ...(parentMissing ? ['Assign Lecture 1 first.'] : []), ...(dependent && definition.id === 'lecture-2' ? ['Remove dependent groups first.'] : [])];
      const removalBlockingReasons = own ? [...actionReasons, ...(dependent ? ['Remove dependent groups first.'] : [])] : [];
      return { ...definition, sessions: definition.sessions.map((session) => ({ ...session })), maxCapacity: 3, assignedCount: own ? 1 : 0, remainingCapacity: own ? 2 : 3,
        assigned: own, currentSlotId, definitionToken: `token-${definition.id}-${version}`,
        canAssign: !own && currentSlotId === null && blockingReasons.length === 0,
        canChange: !own && currentSlotId !== null && blockingReasons.length === 0,
        canRemove: own && removalBlockingReasons.length === 0, blockingReasons, removalBlockingReasons };
    }),
  };
}

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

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
  return <span aria-label="Current route">{location.pathname}{location.search}</span>;
}
const PAGE = `/eligible-courses/PUBLIC-A/courses/course-a/slots?termId=${TERM}`;
function mount(path = PAGE) {
  const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /><NavigationProbe /></AuthProvider> }], { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
}
const writes = (fetch) => fetch.mock.calls.filter(([, options]) => ['POST', 'PATCH', 'DELETE'].includes(options.method));
const box = (name) => screen.getByRole('button', { name });
const lecture1 = 'L001 CSEN 701 Lecture C1';
const lecture2 = 'L002 CSEN 701 Lecture C1';
const tutorial1 = 'T001 CSEN 701 Tut C1';
async function confirmIn(dialogName, confirmLabel) {
  const dialog = await screen.findByRole('dialog', { name: dialogName });
  fireEvent.click(within(dialog).getByRole('button', { name: confirmLabel }));
}

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('requirements 75-78 course slots calendar page', () => {
  it.each(['advisor', 'coordinator'])('opens the calendar page from the eligible courses for %s without writing anything', async (role) => {
    const fetch = mockApi({ role });
    mount(`/eligible-courses/PUBLIC-A?termId=${TERM}`);
    await screen.findByRole('table', { name: 'Selected courses' });
    fireEvent.click(screen.getAllByRole('link', { name: 'View slots for CSEN 701' })[0]);
    expect(await screen.findByRole('heading', { name: 'Slots for CSEN 701' })).toBeInTheDocument();
    expect(screen.getByLabelText('Current route')).toHaveTextContent(PAGE);
    expect(screen.getByRole('table', { name: 'Weekly groups of CSEN 701' })).toBeInTheDocument();
    expect(box(lecture1)).toBeInTheDocument();
    expect(box('L001 CSEN 701 Lecture C2')).toBeInTheDocument();
    expect(box(tutorial1)).toBeInTheDocument();
    expect(box('P001 CSEN 701 Lab C1')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(`/api/slot-assignments/students/PUBLIC-A/courses/course-a?termId=${TERM}`, expect.objectContaining({ method: 'GET' }));
    expect(writes(fetch)).toHaveLength(0);
  });

  it('places each session on its day and period, and links back to the same term', async () => {
    mockApi();
    mount();
    const grid = await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    const saturday = within(grid).getByRole('rowheader', { name: 'Saturday' }).closest('tr');
    expect(within(saturday).getByRole('button', { name: lecture1 })).toBeInTheDocument();
    const tuesday = within(grid).getByRole('rowheader', { name: 'Tuesday' }).closest('tr');
    expect(within(tuesday).getByRole('button', { name: tutorial1 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to eligible courses' })).toHaveAttribute('href', `/eligible-courses/PUBLIC-A?termId=${TERM}`);
  });

  it('shows the clicked group: seats, lecture group, and why it cannot be assigned yet', async () => {
    mockApi();
    mount();
    await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    expect(screen.getByText(/Click a box on the calendar/)).toBeInTheDocument();
    fireEvent.click(box(tutorial1));
    expect(screen.getByRole('heading', { name: 'Tutorial 1' })).toBeInTheDocument();
    expect(screen.getByText('3 of 3')).toBeInTheDocument();
    expect(screen.getByText('Belongs to Lecture 1')).toBeInTheDocument();
    expect(screen.getByText('Assign Lecture 1 first.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Assign Tutorial 1' })).toBeDisabled();
  });

  it('assigns a group after confirmation and shows it as assigned', async () => {
    const fetch = mockApi({ mutate: () => response(slotData({ assigned: ['lecture-1'], version: 5 })) });
    mount();
    await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    fireEvent.click(box(lecture1));
    fireEvent.click(screen.getByRole('button', { name: 'Assign Lecture 1' }));
    await confirmIn('Assign this group?', 'Assign group');
    expect(await screen.findByText(/CSEN 701 Lecture 1 assigned/)).toBeInTheDocument();
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    const [path, options] = writes(fetch)[0];
    expect(path).toBe('/api/slot-assignments/students/PUBLIC-A/courses/course-a');
    expect(JSON.parse(options.body)).toEqual({ termId: TERM, version: 4, slotId: 'lecture-1', definitionToken: 'token-lecture-1-4' });
    expect(options.method).toBe('POST');
    expect(box(lecture1)).toHaveAccessibleDescription('Assigned');
    expect(screen.getByRole('button', { name: 'Remove Lecture 1' })).toBeEnabled();
    expect(screen.queryByText(/cannot be removed right now/)).not.toBeInTheDocument();
  });

  it('clears a focused assigned group without removing its seats or making a write', async () => {
    const fetch = mockApi({ getSlots: () => response(slotData({ assigned: ['lecture-1'] })) });
    mount();
    await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    fireEvent.click(box(lecture1));
    expect(screen.getByRole('button', { name: 'Remove Lecture 1' })).toBeEnabled();
    fireEvent.click(box(lecture1));
    expect(screen.getByRole('heading', { name: 'Choose a group' })).toBeVisible();
    expect(within(screen.getByRole('region', { name: 'Assigned groups' })).getByText('Lecture 1')).toBeVisible();
    expect(writes(fetch)).toHaveLength(0);
  });

  it('keeps the assignment when inspection moves and returns focus to the opener on Escape', async () => {
    const fetch = mockApi({ getSlots: () => response(slotData({ assigned: ['lecture-1'] })) });
    mount();
    await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    expect(screen.getByText('Slot Student').parentElement).toHaveTextContent('PUBLIC-A');
    expect(screen.getByText('Slot Student').parentElement).toHaveTextContent('Winter 2026/2027');
    const summary = screen.getByRole('region', { name: 'Assigned groups' });
    expect(within(summary).getAllByText('Not assigned')).toHaveLength(2);
    fireEvent.click(box(lecture1));
    expect(box('L001 CSEN 701 Lecture C2')).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(box(lecture2));
    expect(box(lecture1)).toHaveAccessibleDescription('Assigned');
    expect(box(lecture1)).toHaveAttribute('aria-expanded', 'false');
    expect(box(lecture2)).toHaveAccessibleDescription('Not assigned');
    expect(box(lecture2)).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('heading', { name: 'Lecture 2' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement, { key: 'Escape' });
    expect(box(lecture2)).toHaveFocus();
    expect(box(lecture2)).toHaveAttribute('aria-expanded', 'false');
    expect(writes(fetch)).toHaveLength(0);
  });

  it('changes to another group of the same type, naming the group it replaces', async () => {
    const fetch = mockApi({
      getSlots: () => response(slotData({ assigned: ['lecture-1'] })),
      mutate: () => response(slotData({ assigned: ['lecture-2'], version: 5 })),
    });
    mount();
    await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    fireEvent.click(box(lecture2));
    expect(screen.getByText('Not assigned (has Lecture 1)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Change to Lecture 2' }));
    expect(await screen.findByText(/This replaces Lecture 1 and releases its seat/)).toBeInTheDocument();
    await confirmIn('Change this group?', 'Change group');
    expect(await screen.findByText(/CSEN 701 Lecture 2 changed/)).toBeInTheDocument();
    const [, options] = writes(fetch)[0];
    expect(options.method).toBe('PATCH');
    expect(JSON.parse(options.body)).toMatchObject({ slotId: 'lecture-2', currentSlotId: 'lecture-1', version: 4 });
  });

  it('Req 78: removes a group and keeps the course in the draft', async () => {
    const fetch = mockApi({
      getSlots: () => response(slotData({ assigned: ['lecture-1'] })),
      mutate: () => response(slotData({ assigned: [], version: 5 })),
    });
    mount();
    await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    fireEvent.click(box(lecture1));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Lecture 1' }));
    expect(await screen.findByText(/the course stays in the draft/)).toBeInTheDocument();
    await confirmIn('Remove this group?', 'Remove group');
    expect(await screen.findByText(/CSEN 701 Lecture 1 removed/)).toBeInTheDocument();
    expect(writes(fetch)[0][1].method).toBe('DELETE');
    expect(screen.queryByText(/Preview only/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Assign Lecture 1' })).toBeEnabled();
  });

  it('keeps the dialog open with the server message when a change is refused', async () => {
    mockApi({ mutate: () => response({ message: 'Tutorial 1 has no seats left.' }, 409) });
    mount();
    await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    fireEvent.click(box(lecture1));
    fireEvent.click(screen.getByRole('button', { name: 'Assign Lecture 1' }));
    await confirmIn('Assign this group?', 'Assign group');
    const dialog = screen.getByRole('dialog', { name: 'Assign this group?' });
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Tutorial 1 has no seats left.');
    expect(screen.queryByText(/Reload the slots before making another change/)).not.toBeInTheDocument();
  });

  it('locks changes after an unconfirmed save until the slots are reloaded', async () => {
    let reads = 0;
    const fetch = mockApi({
      getSlots: () => { reads += 1; return response(slotData({ version: reads === 1 ? 4 : 5, assigned: reads === 1 ? [] : ['lecture-1'] })); },
      mutate: () => { throw new TypeError('Failed to fetch'); },
    });
    mount();
    await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    fireEvent.click(box(lecture1));
    fireEvent.click(screen.getByRole('button', { name: 'Assign Lecture 1' }));
    await confirmIn('Assign this group?', 'Assign group');
    expect(await screen.findByText(/The server may already have saved this change/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Assign Lecture 1' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Reload slots' }));
    await waitFor(() => expect(box(lecture1)).toHaveAccessibleDescription('Assigned'));
    expect(screen.getByRole('button', { name: 'Remove Lecture 1' })).toBeEnabled();
    expect(writes(fetch)).toHaveLength(1);
  });

  it('is preview-only for a course that is not in the draft', async () => {
    mockApi();
    mount(`/eligible-courses/PUBLIC-A/courses/course-b/slots?termId=${TERM}`);
    expect(await screen.findByText(/Preview only/)).toBeInTheDocument();
    fireEvent.click(box('L001 CSEN 703 Lecture C1'));
    expect(screen.getByRole('button', { name: 'Assign Lecture 1' })).toBeDisabled();
  });

  it('is read-only when the server has no transactions', async () => {
    mockApi({ getSlots: () => response(slotData({ transactionsSupported: false })) });
    mount();
    await screen.findByRole('table', { name: 'Weekly groups of CSEN 701' });
    expect(screen.queryByText('Slot changes are unavailable.')).not.toBeInTheDocument();
    fireEvent.click(box(lecture1));
    expect(screen.getByRole('button', { name: 'Assign Lecture 1' })).toBeDisabled();
    expect(screen.getByText('Slot changes are unavailable.')).toBeInTheDocument();
    expect(screen.queryByText(/MongoDB|replica[ -]set/i)).not.toBeInTheDocument();
  });

  it('summarises the assigned group of each required type', async () => {
    mockApi({ getSlots: () => response(slotData({ assigned: ['lecture-1', 'tutorial-1'] })) });
    mount();
    const summary = (await screen.findByRole('heading', { name: 'Assigned groups' })).closest('section');
    expect(within(summary).getByText('Lecture 1')).toBeInTheDocument();
    expect(within(summary).getByText('Tutorial 1')).toBeInTheDocument();
    expect(within(summary).getByText('Not assigned')).toBeInTheDocument();
  });

  it.each([403, 404])('shows slot GET %s messages through ResourceState with a way back', async (status) => {
    mockApi({ getSlots: () => response({ message: `Slot read ${status}` }, status) });
    mount();
    expect(await screen.findByText(`Slot read ${status}`)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to eligible courses' })).toBeInTheDocument();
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

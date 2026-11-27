import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, Link, Route, RouterProvider, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CourseOfferingsPage from '../pages/course-offerings-page.jsx';
import CourseOfferingDetailPage from '../pages/course-offering-detail-page.jsx';
import CourseOfferingFormPage from '../pages/course-offering-form-page.jsx';
import CourseOfferingSlotFormPage from '../pages/course-offering-slot-form-page.jsx';
import { offeringListPath, publicationReadiness } from '../components/course-offering-forms.jsx';
import { createCourseOffering, setPublication } from '../services/course-offering-service.js';

const auth = vi.hoisted(() => ({ user: { id: 'admin1', role: 'administrator' } }));
vi.mock('../context/auth-context.jsx', () => ({ useAuth: () => auth }));

const term = { _id: 'term1', season: 'Winter', academicYear: '2026/2027' };
const spring = { _id: 'term2', season: 'Spring', academicYear: '2026/2027' };
const instructor = { _id: 'instructor1', fullName: 'Dr. Nada Hassan' };
const course = { _id: 'course1', code: 'CSEN 301', name: 'Data Structures', creditHours: 4, lectureHours: 2, tutorialHours: 2, labHours: 0, studyPlan: [{ major: 'CS', semester: 3 }], offeringSeasons: ['Winter'] };
const labCourse = { _id: 'course2', code: 'DMET 505', name: 'Media Studio', creditHours: 4, lectureHours: 0, tutorialHours: 0, labHours: 4, studyPlan: [{ major: 'DMET', semester: 5 }], offeringSeasons: ['Winter'] };
const springCourse = { ...course, _id: 'course3', code: 'CSEN 402', name: 'Spring Computing', offeringSeasons: ['Spring'] };
const lecture = { _id: 'lecture2', type: 'Lecture', groupNumber: 2, lectureGroup: null, maxCapacity: 100, assignedCount: 14, remainingCapacity: 86, sessions: [{ day: 'Monday', startTime: '08:15', endTime: '09:45', room: 'C1' }] };
const tutorial = { _id: 'tutorial3', type: 'Tutorial', groupNumber: 3, lectureGroup: 2, maxCapacity: 25, assignedCount: 7, remainingCapacity: 18, sessions: [{ day: 'Tuesday', startTime: '10:00', endTime: '11:30', room: 'C2' }] };
const offering = { _id: 'offering1', courseId: course, termId: term, instructorIds: [instructor], eligibleGroups: [{ major: 'CS', semester: 3 }], isPublished: false, slots: [tutorial, lecture], publicationReadiness: { ready: true, blockers: [] } };
const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body });

function workspace(path, overrides = {}, records = [offering]) {
  const routes = {
    'GET /options': () => json(200, { terms: [term, spring], courses: [course, labCourse, springCourse], instructors: [instructor] }),
    'GET ?termId=term1': () => json(200, records),
    'GET ?termId=term2': () => json(200, []),
    'GET /offering1': () => json(200, records.find((record) => record._id === 'offering1') ?? offering),
    ...overrides,
  };
  const fetch = vi.fn((url, options = {}) => {
    const key = `${options.method ?? 'GET'} ${url.replace('/api/course-offerings', '')}`;
    return routes[key]?.(options) ?? json(404, { message: `No mock route: ${key}` });
  });
  vi.stubGlobal('fetch', fetch);
  const router = createMemoryRouter([{ path: '*', element: <>
    <nav aria-label="Test workspace navigation"><Link to="/course-offerings?term=term1">Course offerings sidebar</Link></nav>
    <Routes>
    <Route path="/course-offerings" element={<CourseOfferingsPage />} />
    <Route path="/course-offerings/new" element={<CourseOfferingFormPage />} />
    <Route path="/course-offerings/:offeringId/edit" element={<CourseOfferingFormPage />} />
    <Route path="/course-offerings/:offeringId/groups/new" element={<CourseOfferingSlotFormPage />} />
    <Route path="/course-offerings/:offeringId/groups/:slotId/edit" element={<CourseOfferingSlotFormPage />} />
    <Route path="/course-offerings/:offeringId" element={<CourseOfferingDetailPage />} />
    </Routes>
  </> }], { initialEntries: Array.isArray(path) ? path : [path] });
  const view = render(<RouterProvider router={router} />);
  return { fetch, router, unmount: view.unmount };
}

const mutations = (fetch) => fetch.mock.calls.filter(([, options]) => ['POST', 'PATCH', 'DELETE'].includes(options.method));
const change = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
function fillSession(index = 0, room = ' C7.02 ') {
  fireEvent.change(screen.getAllByLabelText('Time slot')[index], { target: { value: '1' } });
  fireEvent.change(screen.getAllByLabelText('Room')[index], { target: { value: room } });
}

beforeEach(() => { auth.user = { id: 'admin1', role: 'administrator' }; vi.stubGlobal('scrollTo', vi.fn()); });
afterEach(() => vi.unstubAllGlobals());

describe('Offering drafts and metadata', () => {
  it('creates a course-aware draft without slots, then adds a lab group with two sessions', async () => {
    let draft;
    const { fetch, router } = workspace('/course-offerings/new?term=term1&returnTo=%2Fcourse-offerings%3Fterm%3Dterm1%26search%3Dmedia%26status%3Ddraft', {
      'POST ': (options) => {
        const body = JSON.parse(options.body);
        draft = { ...offering, ...body, _id: 'draft1', courseId: labCourse, termId: term, instructorIds: [instructor], slots: [], publicationReadiness: { ready: false, blockers: ['Add lab groups with two sessions.'] } };
        return json(201, draft);
      },
      'GET /draft1': () => json(200, draft),
      'POST /draft1/slots': (options) => {
        const body = JSON.parse(options.body);
        draft = { ...draft, slots: [{ ...body, _id: 'lab1', assignedCount: 0, remainingCapacity: body.maxCapacity }] };
        return json(201, draft);
      },
    });
    const picker = await screen.findByLabelText('Course');
    await waitFor(() => expect(picker).not.toBeDisabled());
    expect(within(picker).getByRole('option', { name: /CSEN 301.*Already offered/ })).toBeDisabled();
    expect(within(picker).getByRole('option', { name: /CSEN 402.*Not offered in Winter/ })).toBeDisabled();
    expect(screen.queryByLabelText('Major 1')).not.toBeInTheDocument();
    change('Course', 'course2');
    expect(screen.getByLabelText('Major 1')).toHaveValue('DMET');
    expect(screen.getByLabelText('Semester 1')).toHaveValue('5');
    expect(screen.getByRole('region', { name: 'Course details' })).toHaveTextContent('Lab hours4');
    fireEvent.click(screen.getByRole('checkbox', { name: instructor.fullName }));
    fireEvent.click(screen.getByRole('button', { name: 'Create draft offering' }));
    await screen.findByRole('heading', { level: 1, name: 'DMET 505 / Media Studio' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(JSON.parse(mutations(fetch)[0][1].body)).toEqual({ courseId: 'course2', termId: 'term1', instructorIds: ['instructor1'], eligibleGroups: [{ major: 'DMET', semester: 5 }] });
    fireEvent.click(screen.getByRole('link', { name: /Schedule/ }));
    fireEvent.click(await screen.findByRole('link', { name: 'Add lab group' }));
    await screen.findByRole('form', { name: 'Create lab group' });
    expect(screen.queryByLabelText('Parent lecture group (optional)')).not.toBeInTheDocument();
    change('Maximum capacity', '24');
    fillSession();
    fireEvent.click(screen.getByRole('button', { name: 'Add lab session' }));
    fireEvent.change(screen.getAllByLabelText('Day')[1], { target: { value: 'Wednesday' } });
    fillSession(1, 'C7.03');
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    await screen.findByText('Lab group 1 added.');
    expect(JSON.parse(mutations(fetch)[1][1].body)).toEqual({ type: 'Lab', groupNumber: 1, lectureGroup: null, maxCapacity: 24, sessions: [
      { day: 'Saturday', startTime: '08:15', endTime: '09:45', room: 'C7.02' },
      { day: 'Wednesday', startTime: '08:15', endTime: '09:45', room: 'C7.03' },
    ] });
    expect(new URLSearchParams(router.state.location.search).get('tab')).toBe('schedule');
    expect(screen.getByRole('link', { name: 'Back to course offerings' })).toHaveAttribute('href', '/course-offerings?term=term1&search=media&status=draft');
  });

  it('keeps metadata and field errors after a failed edit, uses PATCH and never unpublishes', async () => {
    const { fetch } = workspace('/course-offerings/offering1/edit', {
      'PATCH /offering1': () => json(409, { message: 'Eligibility cannot change while in use.', code: 'OFFERING_IN_USE', details: [{ path: 'eligibleGroups.0.semester', message: 'This semester has assigned students.' }], errors: ['A schedule uses this offering.'] }),
    });
    await screen.findByRole('form', { name: 'Edit offering details' });
    expect(screen.getByLabelText('Course')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('Academic term')).toHaveAttribute('readonly');
    change('Semester 1', '5');
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A schedule uses this offering.');
    expect(screen.getByLabelText('Semester 1')).toHaveValue('5');
    expect(screen.getByLabelText('Semester 1')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Semester 1')).toHaveFocus();
    expect(mutations(fetch)).toHaveLength(1);
    expect(JSON.parse(mutations(fetch)[0][1].body)).toEqual({ instructorIds: ['instructor1'], eligibleGroups: [{ major: 'CS', semester: 5 }] });
  });

  it('requires explicit eligibility when study-plan metadata is absent rather than guessing CS semester 1', async () => {
    workspace('/course-offerings/new', { 'GET /options': () => json(200, { terms: [term], courses: [{ ...labCourse, studyPlan: undefined }], instructors: [instructor] }) });
    await waitFor(() => expect(screen.getByLabelText('Course')).not.toBeDisabled());
    change('Course', 'course2');
    fireEvent.click(screen.getByRole('checkbox', { name: instructor.fullName }));
    fireEvent.click(screen.getByRole('button', { name: 'Create draft offering' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Add at least one eligible group.');
    fireEvent.click(screen.getByRole('button', { name: 'Add eligible group' }));
    expect(screen.getByLabelText('Major 1')).toHaveValue('');
    expect(screen.getByLabelText('Semester 1')).toHaveValue('');
  });

  it('offers retry after setup fails without presenting a silently disabled form', async () => {
    let attempts = 0;
    workspace('/course-offerings/new', { 'GET /options': () => ++attempts === 1 ? json(503, { message: 'Options are temporarily unavailable.' }) : json(200, { terms: [term], courses: [labCourse], instructors: [instructor] }) });
    expect(await screen.findByRole('alert')).toHaveTextContent('Options are temporarily unavailable.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('form', { name: 'Create draft offering' })).toBeInTheDocument();
  });

  it('retains dirty form values when term availability loading fails and is retried', async () => {
    let attempts = 0;
    workspace('/course-offerings/new', { 'GET ?termId=term2': () => ++attempts === 1 ? json(503, { message: 'Could not check existing offerings.' }) : json(200, []) });
    await screen.findByRole('form', { name: 'Create draft offering' });
    fireEvent.click(screen.getByRole('checkbox', { name: instructor.fullName }));
    change('Academic term', 'term2');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not check existing offerings.');
    expect(screen.getByRole('checkbox', { name: instructor.fullName })).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByLabelText('Course')).not.toBeDisabled());
    expect(screen.getByRole('checkbox', { name: instructor.fullName })).toBeChecked();
    expect(within(screen.getByLabelText('Course')).getByRole('option', { name: /DMET 505.*Not offered in Spring/ })).toBeDisabled();
  });
});

describe('Teaching-group forms', () => {
  it('edits the exact slot ID, keeps its type fixed, and shows assigned counts read-only', async () => {
    const { fetch, router } = workspace('/course-offerings/offering1/groups/tutorial3/edit?type=Lab&returnTo=%2Fcourse-offerings%3Fterm%3Dterm1%26major%3DCS', {
      'PATCH /offering1/slots/tutorial3': () => json(200, offering),
    });
    await screen.findByRole('heading', { name: 'Edit tutorial group' });
    expect(screen.queryByLabelText('Type')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Tutorial group number')).toHaveValue(3);
    expect(screen.getByLabelText('Maximum capacity')).toHaveAttribute('min', '7');
    expect(screen.getByText(/Assigned students: 7 \(read-only\)/)).toBeInTheDocument();
    expect(screen.getByLabelText('Parent lecture group (required)')).toHaveValue('2');
    expect(within(screen.getByLabelText('Parent lecture group (required)')).getByRole('option', { name: 'Lecture group 2' })).toBeInTheDocument();
    change('Tutorial group number', '4');
    change('Maximum capacity', '30');
    fireEvent.click(screen.getByRole('button', { name: 'Save group' }));
    await screen.findByText('Tutorial group 4 updated.');
    expect(mutations(fetch)).toHaveLength(1);
    expect(mutations(fetch)[0][0]).toBe('/api/course-offerings/offering1/slots/tutorial3');
    expect(JSON.parse(mutations(fetch)[0][1].body)).toMatchObject({ type: 'Tutorial', groupNumber: 4, lectureGroup: 2, maxCapacity: 30 });
    expect(new URLSearchParams(router.state.location.search).get('tab')).toBe('schedule');
  });

  it('retains sessions and server field errors after failed saves and prevents double submission', async () => {
    let reject;
    const { fetch } = workspace('/course-offerings/offering1/groups/new?type=Tutorial', {
      'POST /offering1/slots': () => new Promise((resolve) => { reject = () => resolve({ ok: false, status: 409, json: async () => ({ message: 'Room clash detected', code: 'ROOM_CLASH', details: [{ path: 'sessions.1.room', message: 'C2 is already booked.' }], errors: ['Monday overlaps another group.'] }) }); }),
    });
    await screen.findByRole('form', { name: 'Create tutorial group' });
    change('Maximum capacity', '25');
    fillSession();
    fireEvent.click(screen.getByRole('button', { name: 'Add tutorial session' }));
    fillSession(1, 'C2');
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    fireEvent.click(screen.getByRole('button', { name: 'Saving...' }));
    expect(mutations(fetch)).toHaveLength(1);
    await act(async () => reject());
    expect(screen.getByRole('alert')).toHaveTextContent('Monday overlaps another group.');
    expect(screen.getAllByLabelText('Room')[1]).toHaveValue('C2');
    expect(screen.getAllByLabelText('Room')[1]).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByLabelText('Room')[1]).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Create group' })).not.toBeDisabled();
  });

  it('validates capacity integers, duplicate numbers and session times before making requests', async () => {
    const { fetch } = workspace('/course-offerings/offering1/groups/new?type=Tutorial');
    await screen.findByRole('form', { name: 'Create tutorial group' });
    change('Tutorial group number', '3');
    change('Maximum capacity', '2.5');
    change('Time slot', 'custom');
    change('Start time', '12:00');
    change('End time', '10:00');
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    expect(screen.getByLabelText('Tutorial group number')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Maximum capacity')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('End time')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Room')).toHaveAttribute('aria-invalid', 'true');
    expect(mutations(fetch)).toHaveLength(0);
  });

  it('defaults the sole required lecture from course metadata, including raw course references', async () => {
    const { fetch } = workspace('/course-offerings/offering1/groups/new?type=Tutorial', {
      'GET /offering1': () => json(200, { ...offering, courseId: 'course1' }),
      'POST /offering1/slots': () => json(201, offering),
    });
    await screen.findByRole('form', { name: 'Create tutorial group' });
    const parent = screen.getByLabelText('Parent lecture group (required)');
    expect(parent).toBeRequired();
    expect(parent).toHaveValue('2');
    expect(within(parent).queryByRole('option', { name: 'No parent lecture group' })).not.toBeInTheDocument();
    change('Maximum capacity', '25'); fillSession();
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    await screen.findByText('Tutorial group 4 added.');
    expect(JSON.parse(mutations(fetch)[0][1].body).lectureGroup).toBe(2);
  });

  it.each(['Tutorial', 'Lab'])('requires an explicit existing parent when a lecture course has several lectures for a %s group', async (type) => {
    const firstLecture = { ...lecture, _id: 'lecture1', groupNumber: 1 };
    const { fetch } = workspace(`/course-offerings/offering1/groups/new?type=${type}`, {
      'GET /offering1': () => json(200, { ...offering, slots: [tutorial, lecture, firstLecture] }),
      'POST /offering1/slots': () => json(201, offering),
    });
    await screen.findByRole('form', { name: `Create ${type.toLowerCase()} group` });
    const parent = screen.getByLabelText('Parent lecture group (required)');
    expect(parent).toHaveValue('');
    const choices = within(parent).getAllByRole('option');
    expect(choices.map((option) => option.textContent)).toEqual(['Choose a lecture group', 'Lecture group 1', 'Lecture group 2']);
    change('Maximum capacity', '25'); fillSession();
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    expect(mutations(fetch)).toHaveLength(0);
    expect(parent).toHaveAttribute('aria-invalid', 'true');
    expect(parent).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Choose an existing parent lecture group.');
    change('Parent lecture group (required)', '2');
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    await screen.findByText(`${type} group ${type === 'Tutorial' ? 4 : 1} added.`);
    expect(JSON.parse(mutations(fetch)[0][1].body).lectureGroup).toBe(2);
  });

  it.each(['Tutorial', 'Lab'])('blocks %s saving until a required lecture exists, with a contextual link to Lectures', async (type) => {
    const { fetch } = workspace(`/course-offerings/offering1/groups/new?type=${type}&returnTo=%2Fcourse-offerings%3Fterm%3Dterm1%26status%3Ddraft`, {
      'GET /offering1': () => json(200, { ...offering, slots: [] }),
    });
    const form = await screen.findByRole('form', { name: `Create ${type.toLowerCase()} group` });
    expect(screen.getByRole('button', { name: 'Create group' })).toBeDisabled();
    expect(screen.getByText(/every tutorial and lab group needs an existing parent lecture group/)).toBeInTheDocument();
    expect(screen.queryByText(/can be saved without a parent lecture/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the schedule to add a lecture group' })).toHaveAttribute('href', '/course-offerings/offering1?tab=schedule&returnTo=%2Fcourse-offerings%3Fterm%3Dterm1%26status%3Ddraft');
    change('Maximum capacity', '25'); fillSession();
    fireEvent.submit(form);
    expect(screen.getByRole('alert')).toHaveTextContent('Add a lecture group before saving');
    expect(mutations(fetch)).toHaveLength(0);
  });

  it('allows an optional parent for a zero-lecture course even when lecture groups exist', async () => {
    const lectureFree = { ...offering, courseId: { ...course, lectureHours: 0 } };
    const { fetch } = workspace('/course-offerings/offering1/groups/new?type=Tutorial', {
      'GET /offering1': () => json(200, lectureFree),
      'POST /offering1/slots': () => json(201, lectureFree),
    });
    await screen.findByRole('form', { name: 'Create tutorial group' });
    const parent = screen.getByLabelText('Parent lecture group (optional)');
    expect(parent).not.toBeRequired();
    expect(parent).toHaveValue('');
    change('Maximum capacity', '25'); fillSession();
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));
    await screen.findByText('Tutorial group 4 added.');
    expect(JSON.parse(mutations(fetch)[0][1].body).lectureGroup).toBeNull();
  });

  it('blocks unsaved navigation, keeps editing after cancellation and discards only when confirmed', async () => {
    const { router } = workspace('/course-offerings/offering1/groups/tutorial3/edit?returnTo=%2Fcourse-offerings%3Fterm%3Dterm1%26status%3Ddraft');
    await screen.findByRole('form', { name: 'Edit tutorial group' });
    change('Maximum capacity', '30');
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Your changes have not been saved.');
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Maximum capacity')).toHaveValue(30);
    expect(router.state.location.pathname).toContain('/edit');
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Discard changes' }));
    await screen.findByRole('heading', { name: 'Teaching groups' });
    expect(new URLSearchParams(router.state.location.search).get('tab')).toBe('schedule');
    expect(new URLSearchParams(router.state.location.search).get('returnTo')).toBe('/course-offerings?term=term1&status=draft');
  });

  it('reports missing group IDs and invalid create types instead of silently editing another group', async () => {
    const { router, fetch } = workspace('/course-offerings/offering1/groups/not-this-offering/edit');
    expect(await screen.findByRole('alert')).toHaveTextContent('This teaching group does not belong to this offering.');
    await act(async () => router.navigate('/course-offerings/offering1/groups/new?type=Unknown'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a teaching group type');
    expect(mutations(fetch)).toHaveLength(0);
  });
});

describe('In-flight offering saves', () => {
  it.each([
    ['metadata', 'back'], ['metadata', 'sidebar'], ['group', 'back'], ['group', 'sidebar'],
  ])('locks discard during a pending %s save after %s navigation and navigates only to the saved offering', async (kind, navigation) => {
    let finish;
    const path = kind === 'metadata' ? '/course-offerings/offering1/edit' : '/course-offerings/offering1/groups/tutorial3/edit';
    const endpoint = kind === 'metadata' ? 'PATCH /offering1' : 'PATCH /offering1/slots/tutorial3';
    const { fetch, router } = workspace(['/course-offerings?term=term1', path], { [endpoint]: () => new Promise((resolve) => { finish = () => resolve({ ok: true, status: 200, json: async () => offering }); }) });
    await screen.findByRole('form', { name: kind === 'metadata' ? 'Edit offering details' : 'Edit tutorial group' });
    if (kind === 'group') change('Maximum capacity', '30');
    // Metadata is intentionally unchanged: busy alone must prevent leaving an active write.
    fireEvent.click(screen.getByRole('button', { name: kind === 'metadata' ? 'Save details' : 'Save group' }));
    expect(mutations(fetch)).toHaveLength(1);
    if (navigation === 'back') await act(async () => router.navigate(-1));
    else fireEvent.click(screen.getByRole('link', { name: 'Course offerings sidebar' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('A save is in progress.');
    expect(within(dialog).queryByRole('button', { name: 'Discard changes' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Keep editing' })).not.toBeDisabled();
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    expect(router.state.location.pathname).toBe(path);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mutations(fetch)).toHaveLength(1);
    if (navigation === 'back') await act(async () => router.navigate(-1));
    else fireEvent.click(screen.getByRole('link', { name: 'Course offerings sidebar' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('A save is in progress.');
    await act(async () => finish());
    await screen.findByRole('heading', { name: kind === 'metadata' ? 'Offering overview' : 'Teaching groups' });
    expect(router.state.location.pathname).toBe('/course-offerings/offering1');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['metadata', 'success'], ['metadata', 'failure'], ['group', 'success'], ['group', 'failure'],
  ])('ignores a stale %s save %s after unmount without navigating or altering the replacement form', async (kind, outcome) => {
    let finish;
    const path = kind === 'metadata' ? '/course-offerings/offering1/edit' : '/course-offerings/offering1/groups/tutorial3/edit';
    const endpoint = kind === 'metadata' ? 'PATCH /offering1' : 'PATCH /offering1/slots/tutorial3';
    const old = workspace(path, { [endpoint]: () => new Promise((resolve) => { finish = () => resolve({ ok: outcome === 'success', status: outcome === 'success' ? 200 : 409, json: async () => outcome === 'success' ? offering : { message: 'Old save failed.', details: [{ path: 'maxCapacity', message: 'Old validation error.' }] } }); }) });
    await screen.findByRole('form', { name: kind === 'metadata' ? 'Edit offering details' : 'Edit tutorial group' });
    change(kind === 'metadata' ? 'Semester 1' : 'Maximum capacity', kind === 'metadata' ? '5' : '30');
    fireEvent.click(screen.getByRole('button', { name: kind === 'metadata' ? 'Save details' : 'Save group' }));
    expect(mutations(old.fetch)).toHaveLength(1);
    const navigate = vi.spyOn(old.router, 'navigate');
    old.unmount();
    const replacement = workspace(path);
    await screen.findByRole('form', { name: kind === 'metadata' ? 'Edit offering details' : 'Edit tutorial group' });
    const field = screen.getByLabelText(kind === 'metadata' ? 'Semester 1' : 'Maximum capacity');
    fireEvent.change(field, { target: { value: kind === 'metadata' ? '7' : '45' } });
    field.focus();
    await act(async () => finish());
    expect(navigate).not.toHaveBeenCalled();
    expect(replacement.router.state.location.pathname).toBe(path);
    expect(field).toHaveValue(kind === 'metadata' ? '7' : 45);
    expect(field).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Your changes have not been saved.');
  });
});

describe('List, sections and exact publication scope', () => {
  it('preserves search, publication, major and term context through detail tabs and browser navigation', async () => {
    const { router } = workspace('/course-offerings?term=term1&search=structures&status=draft&major=CS');
    fireEvent.click(await screen.findByRole('link', { name: 'CSEN 301 Data Structures' }));
    await screen.findByRole('heading', { name: 'Offering overview' });
    fireEvent.click(screen.getByRole('link', { name: /Schedule/ }));
    await screen.findByRole('heading', { name: 'Teaching groups' });
    expect(new URLSearchParams(router.state.location.search).get('tab')).toBe('schedule');
    expect(screen.getByRole('link', { name: /Schedule/ })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('With Lecture group 2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to course offerings' })).toHaveAttribute('href', '/course-offerings?term=term1&search=structures&status=draft&major=CS');
    await act(async () => router.navigate(-1));
    expect(await screen.findByRole('heading', { name: 'Offering overview' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Back to course offerings' }));
    await screen.findByLabelText('Search offerings');
    expect(screen.getByLabelText('Search offerings')).toHaveValue('structures');
    expect(screen.getByLabelText('Publication status')).toHaveValue('draft');
    expect(screen.getByLabelText('Eligible major')).toHaveValue('CS');
  });

  it('orders groups numerically and displays maximum, assigned and remaining capacity separately', async () => {
    const extra = { ...tutorial, _id: 'tutorial1', groupNumber: 1, assignedCount: 25, remainingCapacity: 0 };
    workspace('/course-offerings/offering1?tab=tutorials', { 'GET /offering1': () => json(200, { ...offering, slots: [tutorial, extra, lecture] }) });
    const region = await screen.findByRole('region', { name: 'Teaching groups for CSEN 301' });
    const rows = within(region).getAllByRole('row').slice(1);
    expect(rows[0]).toHaveTextContent('Lecture group 2');
    expect(rows[1]).toHaveTextContent('Tutorial group 1');
    expect(rows[2]).toHaveTextContent('Tutorial group 3');
    expect(rows[2]).toHaveTextContent('Maximum25Assigned7Remaining18');
    expect(rows[1]).toHaveTextContent('Remaining0');
    expect(screen.queryByText('Seats assigned')).not.toBeInTheDocument();
  });

  it('filters the full schedule and the editable group list together', async () => {
    workspace('/course-offerings/offering1?tab=schedule');
    const schedule = () => within(screen.getByRole('region', { name: 'Weekly schedule for CSEN 301' }));
    const groups = () => within(screen.getByRole('region', { name: 'Teaching groups for CSEN 301' }));
    await screen.findByRole('combobox', { name: 'Teaching type' });
    expect(schedule().getByText('Lecture 2')).toBeInTheDocument();
    change('Teaching type', 'Tutorial');
    expect(schedule().queryByText('Lecture 2')).not.toBeInTheDocument();
    expect(groups().getByRole('link', { name: 'Edit Tutorial group 3' })).toBeInTheDocument();
    expect(groups().queryByRole('link', { name: 'Edit Lecture group 2' })).not.toBeInTheDocument();
    change('Session day', 'Thursday');
    expect(screen.getByText(/No sessions match these filters/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(schedule().getByText('Lecture 2')).toBeInTheDocument();
    expect(groups().getByRole('link', { name: 'Edit Lecture group 2' })).toBeInTheDocument();
  });

  it('requires selection, confirms exact affected items and keeps publication errors in the open dialog', async () => {
    const other = { ...offering, _id: 'offering2', courseId: labCourse };
    const { fetch } = workspace('/course-offerings?term=term1', { 'PATCH /publish': () => json(409, { message: 'Some offerings cannot be published.', errors: ['CSEN 301: scheduling conflict.'] }) }, [offering, other]);
    await screen.findByRole('checkbox', { name: 'Select CSEN 301' });
    expect(screen.getByRole('button', { name: 'Publish selected (0)' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /all in term/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select CSEN 301' }));
    fireEvent.click(screen.getByRole('button', { name: 'Publish selected (1)' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('CSEN 301 / Data Structures');
    expect(dialog).not.toHaveTextContent('DMET 505');
    expect(mutations(fetch)).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(mutations(fetch)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Publish selected (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Publish offering' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('CSEN 301: scheduling conflict.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select CSEN 301' })).toBeChecked();
    expect(JSON.parse(mutations(fetch)[0][1].body)).toEqual({ termId: 'term1', publish: true, offeringIds: ['offering1'] });
  });

  it('clears selection on term and filter changes and keeps search input focus', async () => {
    workspace('/course-offerings?term=term1');
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select CSEN 301' }));
    const search = screen.getByLabelText('Search offerings'); search.focus();
    change('Search offerings', 'Data');
    expect(screen.getByLabelText('Search offerings')).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Publish selected (0)' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select CSEN 301' }));
    change('Publication status', 'draft');
    expect(screen.getByRole('checkbox', { name: 'Select CSEN 301' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select CSEN 301' }));
    change('Academic term', 'term2');
    await screen.findByRole('heading', { name: 'No offerings in this term yet' });
    expect(screen.getByRole('button', { name: 'Publish selected (0)' })).toBeDisabled();
  });

  it('shows server readiness blockers and uses an explicit single ID for unpublishing', async () => {
    const published = { ...offering, isPublished: true, publicationReadiness: { ready: false, blockers: ['Add a required lab session.'] } };
    const { fetch } = workspace('/course-offerings/offering1', { 'GET /offering1': () => json(200, published), 'PATCH /publish': () => json(409, { message: 'Unpublishing would break schedules.', errors: ['2 student schedules use these groups.'] }) });
    await screen.findAllByRole('button', { name: 'Unpublish offering' });
    expect(screen.getByRole('region', { name: 'Publishing check' })).toHaveTextContent('Add a required lab session.');
    // jsdom does not hide a closed <dialog>, so pick the page's button, not the dialog's confirm button
    fireEvent.click(screen.getAllByRole('button', { name: 'Unpublish offering' }).find((button) => !button.closest('dialog')));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Unpublish offering' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('2 student schedules use these groups.');
    expect(JSON.parse(mutations(fetch)[0][1].body)).toEqual({ termId: 'term1', publish: false, offeringIds: ['offering1'] });
    expect(screen.getAllByRole('button', { name: 'Unpublish offering' }).find((button) => !button.closest('dialog'))).toBeInTheDocument();
  });

  it('never invents readiness when the server omits it', () => {
    const result = publicationReadiness({ ...offering, publicationReadiness: undefined });
    expect(result).toEqual({ ready: false, checked: false, blockers: [] });
    expect(publicationReadiness({ ...offering, slots: [], publicationReadiness: undefined }).blockers).toContain('Add teaching groups and their sessions.');
  });
});

describe('Deletion, permissions and API safety', () => {
  it.each(['group', 'offering'])('keeps a blocked %s deletion open with specific server reasons and no UI cascade', async (scope) => {
    const { fetch } = workspace('/course-offerings/offering1?tab=tutorials', {
      [`DELETE /offering1${scope === 'group' ? '/slots/tutorial3' : ''}`]: () => json(409, { message: 'This record is in use.', errors: ['7 students are assigned.', 'A schedule template uses this group.'] }),
    });
    await screen.findByRole('heading', { name: 'Teaching groups' });
    fireEvent.click(screen.getByRole('button', { name: scope === 'group' ? 'Delete Tutorial group 3' : 'Delete offering' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('CSEN 301');
    fireEvent.click(within(dialog).getByRole('button', { name: scope === 'group' ? 'Delete group' : 'Delete offering' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A schedule template uses this group.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Tutorial group 3')).toBeInTheDocument();
    expect(mutations(fetch)).toHaveLength(1);
  });

  it.each(['/course-offerings', '/course-offerings/offering1', '/course-offerings/new', '/course-offerings/offering1/groups/new?type=Lab'])('blocks non-administrators before fetching %s', async (path) => {
    auth.user = { id: 'advisor1', role: 'advisor' };
    const { fetch } = workspace(path);
    expect(await screen.findByRole('alert')).toHaveTextContent('Only administrators');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('rejects unsafe return URLs and keeps only local list filters', () => {
    for (const unsafe of ['https://evil.example/course-offerings', '//evil.example/course-offerings', '/course-offerings/../../login', '/course-offerings\\evil', '/course-offerings/new', '/course-offerings\n']) expect(offeringListPath(unsafe, 'term1')).toBe('/course-offerings?term=term1');
    expect(offeringListPath('/course-offerings?term=term2&search=media&status=draft&major=DMET&next=https://evil.example')).toBe('/course-offerings?term=term2&search=media&status=draft&major=DMET');
  });

  it('rejects empty publication scope before fetch and preserves additive error details and legacy reasons', async () => {
    const fetch = vi.fn(() => json(400, { message: 'Invalid offering', code: 'OFFERING_INVALID', details: [{ path: 'courseId', message: 'Course not available.' }], errors: ['Pick a different course.'] }));
    vi.stubGlobal('fetch', fetch);
    await expect(setPublication(auth.user, { termId: 'term1', publish: true })).rejects.toMatchObject({ status: 400 });
    await expect(setPublication(auth.user, { termId: 'term1', publish: true, offeringIds: [] })).rejects.toMatchObject({ status: 400 });
    expect(fetch).not.toHaveBeenCalled();
    await expect(createCourseOffering(auth.user, {})).rejects.toMatchObject({ code: 'OFFERING_INVALID', details: [{ path: 'courseId', message: 'Course not available.' }], errors: ['Pick a different course.'] });
  });

  it('handles raw referenced IDs consistently when options provide the labels', async () => {
    const raw = { ...offering, courseId: 'course1', termId: 'term1', instructorIds: ['instructor1'] };
    workspace('/course-offerings/offering1/edit', { 'GET /offering1': () => json(200, raw) });
    expect(await screen.findByRole('heading', { name: 'Edit CSEN 301' })).toBeInTheDocument();
    expect(screen.getByLabelText('Academic term')).toHaveValue('Winter 2026/2027');
    expect(screen.getByRole('checkbox', { name: instructor.fullName })).toBeChecked();
  });
});

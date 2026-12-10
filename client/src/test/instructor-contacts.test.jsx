import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { getNavigation } from '../config/navigation.js';
import { BELL_REQUEST, pageCalls } from './shell-requests.js';

const student = { _id: 'student-id', role: 'student', studentType: 'Normal', studentId: '64-10458', fullName: 'Ziad Hesham', email: 'ziad.hesham@student.guc.edu.eg' };
const admin = { _id: 'admin-id', role: 'admin', fullName: 'Mona Admin', email: 'mona@guc.edu.eg' };

const amr = { id: 'amr', fullName: 'Amr Fathy', email: 'amr.fathy@guc.edu.eg', office: 'C7.214' };
const youssef = { id: 'youssef', fullName: 'Youssef Nabil', email: 'youssef.nabil@guc.edu.eg', office: 'C7.112' };
const karim = { id: 'karim', fullName: 'Karim Saleh', email: 'karim.saleh@guc.edu.eg', office: null };
const view = {
  student: { studentId: '64-10458', fullName: 'Ziad Hesham', studentType: 'Normal', major: 'CS', currentSemester: 5 },
  term: { id: 'term-1', season: 'Winter', academicYear: '2026/2027' },
  status: 'Processed',
  bachelorProject: null,
  canDownload: true,
  courses: [{
    code: 'CSEN 501', name: 'Databases', creditHours: 4,
    groups: [
      { type: 'Lecture', groupNumber: 1, lectureGroup: null, instructors: ['Amr Fathy'], staff: [{ ...amr, role: 'Lecturer' }], sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H14' }] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, instructors: ['Amr Fathy'], staff: [{ ...youssef, role: 'TA' }], sessions: [{ day: 'Sunday', startTime: '11:45', endTime: '13:15', room: 'C6.203' }] },
      { type: 'Lab', groupNumber: 1, lectureGroup: 1, instructors: ['Amr Fathy'], staff: [{ ...karim, role: 'TA' }], sessions: [{ day: 'Sunday', startTime: '13:45', endTime: '15:15', room: 'C7.301' }] },
    ],
  }],
  totalCreditHours: 4,
  calendar: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H14', type: 'Lecture', groupNumber: 1, code: 'CSEN 501', name: 'Databases' }],
  daysOff: ['Saturday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'],
};
const instructorRow = (person) => ({ ...person, office: person.office ?? '', createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-01T10:00:00.000Z' });

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// routes: { 'GET /api/...': (options) => response(...) }. Unknown calls fail the test loudly
function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, init = {}) => {
    const handler = routes[`${init.method ?? 'GET'} ${path}`];
    if (handler) return handler(init);
    if (path === '/api/auth/me') return response({ user });
    if (path === BELL_REQUEST) return response({ count: 0 });
    throw new Error(`Unexpected request: ${init.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

// A data router, because the instructor form guards unsaved changes with useBlocker
const mount = (path) => render(<RouterProvider router={createMemoryRouter([{ path: '*', element: <AuthProvider><App /></AuthProvider> }], { initialEntries: [path] })} />);
const callsTo = (fetch, method, path) => pageCalls(fetch).filter(([url, init = {}]) => url === path && (init.method ?? 'GET') === method);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Sprint 3: lecturer and TA contact details
describe('instructor contacts for students', () => {
  it('shows each group\'s lecturer or TA with email and office when a course is opened in the schedule', async () => {
    mockApi(student, { 'GET /api/schedules/me': () => response(view) });
    mount('/schedule');
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    const tutorial = screen.getByRole('list', { name: 'Who teaches tutorial group 1' });
    expect(within(tutorial).getByText('Youssef Nabil')).toBeInTheDocument();
    expect(within(tutorial).getByText('TA')).toBeInTheDocument();
    expect(within(tutorial).getByRole('link', { name: 'youssef.nabil@guc.edu.eg' })).toHaveAttribute('href', 'mailto:youssef.nabil@guc.edu.eg');
    expect(within(tutorial).getByText('Office C7.112')).toBeInTheDocument();
    const lecture = screen.getByRole('list', { name: 'Who teaches lecture group 1' });
    expect(within(lecture).getByText('Lecturer')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'Who teaches lab group 1' })).getByText('Office not available')).toBeInTheDocument();
  });

  it('keeps the plain instructor names for an older schedule response', async () => {
    const older = { ...view, courses: [{ ...view.courses[0], groups: view.courses[0].groups.map((group) => ({ ...group, staff: undefined })) }] };
    mockApi(student, { 'GET /api/schedules/me': () => response(older) });
    mount('/schedule');
    fireEvent.click(await screen.findByRole('button', { name: 'View details' }));
    expect(screen.getAllByText('Instructors: Amr Fathy')).toHaveLength(3);
  });

  it('lists every instructor once on My instructors, lecturers first, with the groups they teach', async () => {
    mockApi(student, { 'GET /api/schedules/me': () => response(view) });
    mount('/my-instructors');
    const table = await screen.findByRole('table', { name: 'Your instructors in Winter 2026/2027' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => within(row).getAllByRole('cell')[0].querySelector('strong').textContent)).toEqual(['Amr Fathy', 'Karim Saleh', 'Youssef Nabil']);
    expect(within(rows[2]).getByText('Tutorial group 1', { exact: false })).toBeInTheDocument();
    expect(within(rows[2]).getByRole('link', { name: 'youssef.nabil@guc.edu.eg' })).toHaveAttribute('href', 'mailto:youssef.nabil@guc.edu.eg');
    expect(screen.getByRole('link', { name: 'Back to overview' })).toHaveAttribute('href', '/');
  });

  it('shows an empty state, not an error, before the student has a schedule', async () => {
    mockApi(student, { 'GET /api/schedules/me': () => response({ message: 'There is no schedule for Winter 2026/2027 yet' }, 404) });
    mount('/my-instructors');
    expect(await screen.findByRole('heading', { name: 'No instructors yet' })).toBeInTheDocument();
    expect(screen.getByText('There is no schedule for Winter 2026/2027 yet. Your instructors are listed once you have a schedule.')).toBeInTheDocument();
  });

  it('puts My instructors in the student sidebar and Instructors in the Administrator\'s only', () => {
    const paths = (user) => getNavigation(user).map((item) => item.to);
    expect(paths({ role: 'normal-student' })).toContain('/my-instructors');
    expect(paths({ role: 'advising-student' })).toContain('/my-instructors');
    expect(paths({ role: 'administrator' })).toContain('/instructors');
    for (const role of ['advisor', 'coordinator']) {
      expect(paths({ role })).not.toContain('/instructors');
      expect(paths({ role })).not.toContain('/my-instructors');
    }
    expect(paths({ role: 'normal-student' })).not.toContain('/instructors');
  });
});

describe('managing instructors as the Administrator', () => {
  const list = (items) => response({ items: items.map(instructorRow), total: items.length, page: 1, pageSize: 25 });

  it('lists instructors with offices, and a row opens the edit form', async () => {
    const fetch = mockApi(admin, {
      'GET /api/instructors?page=1': () => list([amr, karim]),
      'GET /api/instructors/karim': () => response({ instructor: instructorRow(karim) }),
    });
    mount('/instructors');
    const table = await screen.findByRole('table', { name: 'Instructors' });
    expect(within(table).getByText('C7.214')).toBeInTheDocument();
    expect(within(table).getByText('Not available')).toBeInTheDocument();
    expect(screen.getByText('2 instructors')).toBeInTheDocument();
    fireEvent.click(within(table).getByText('karim.saleh@guc.edu.eg'));
    expect(await screen.findByRole('heading', { name: 'Edit Karim Saleh' })).toBeInTheDocument();
    expect(callsTo(fetch, 'GET', '/api/instructors/karim')).toHaveLength(1);
  });

  it('saves an office and returns to the list with a message', async () => {
    let saved = null;
    const fetch = mockApi(admin, {
      'GET /api/instructors/karim': () => response({ instructor: instructorRow(karim) }),
      'PATCH /api/instructors/karim': (init) => {
        saved = JSON.parse(init.body);
        return response({ instructor: instructorRow({ ...karim, office: 'C7.120' }) });
      },
      'GET /api/instructors?page=1': () => list([amr, { ...karim, office: 'C7.120' }]),
    });
    mount('/instructors/karim/edit');
    const office = await screen.findByLabelText('Office (optional)');
    await screen.findByDisplayValue('Karim Saleh');
    fireEvent.change(office, { target: { value: ' C7.120 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Karim Saleh was updated. Students see the changes in their schedule.')).toBeInTheDocument();
    expect(saved).toEqual({ fullName: 'Karim Saleh', email: 'karim.saleh@guc.edu.eg', office: 'C7.120' });
    expect(callsTo(fetch, 'PATCH', '/api/instructors/karim')).toHaveLength(1);
  });

  it('checks the email before adding, and shows a taken email beside the field', async () => {
    const fetch = mockApi(admin, {
      'POST /api/instructors': () => response({
        message: 'Another instructor already uses this email.', code: 'DUPLICATE',
        details: [{ path: 'email', message: 'This email is already in use.' }],
      }, 409),
    });
    mount('/instructors/new');
    fireEvent.change(await screen.findByLabelText('Full name'), { target: { value: 'Hana Mostafa' } });
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'hana@gmail.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add instructor' }));
    expect(await screen.findByText('Use a GUC staff email ending in @guc.edu.eg.')).toBeInTheDocument();
    expect(callsTo(fetch, 'POST', '/api/instructors')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'amr.fathy@guc.edu.eg' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add instructor' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Another instructor already uses this email.');
    expect(screen.getByText('This email is already in use.')).toBeInTheDocument();
    expect(screen.getByLabelText('GUC email')).toHaveValue('amr.fathy@guc.edu.eg');
  });
});

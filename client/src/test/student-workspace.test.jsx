import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { pageCalls } from './shell-requests.js';
import { STUDENT_FILTERS } from '../services/student-service.js';

const account = { _id: 'account-id', role: 'coordinator', fullName: 'Test Staff', email: 'staff@example.com' };
const advising = { id: 'mongo-advising', studentId: 'PUBLIC-A', fullName: 'Test Advising', email: 'advising@example.com', studentType: 'Advising', major: null, currentSemester: 3, advisor: null, advisingReasons: ['failedCourses', 'undeclaredMajor'], academicStanding: 'Not available', accountStatus: 'Inactive', workflowStatus: null, blockingStep: null, lastUpdated: null };
const normal = { ...advising, id: 'mongo-normal', studentId: 'PUBLIC-N', fullName: 'Test Normal', studentType: 'Normal', accountStatus: 'Active' };
const selectedOptions = { studentType: ['Advising', 'Advising'], advisor: ['unassigned', 'Unassigned'], major: ['undeclared', 'Undeclared'], currentSemester: ['3', '3'], academicStanding: ['not-available', 'Not available'], workflowStatus: ['not-available', 'Not available'], blockingStep: ['not-available', 'Not available'], accountStatus: ['inactive', 'Inactive'], advisingReason: ['failedCourses', 'Failed courses'], pendingRequestType: ['none', 'No pending request'] };
const filterOptions = Object.fromEntries(Object.entries(STUDENT_FILTERS).map(([key, label]) => [key, [{ value: '', label: `All ${label.toLowerCase()}` }, { value: selectedOptions[key][0], label: selectedOptions[key][1] }]]));
const history = {
  student: { id: advising.id, studentId: advising.studentId, fullName: advising.fullName, email: advising.email, major: 'CS', gpa: 2.4, completedHours: 80, currentSemester: 3, advisor: { fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' } },
  completed: [{ id: 'rec-1', code: 'CSEN 102', name: 'Introduction', creditHours: 6, grade: 'F', result: 'failed', academicYear: '2024/2025', season: 'Winter' }],
  current: [],
  remaining: [{ id: 'course-1', code: 'CSEN 102', name: 'Introduction', creditHours: 6, offeringSeasons: ['Winter'], prerequisites: [] }],
  transcripts: [{ academicYear: '2024/2025', terms: [{ season: 'Winter', name: 'Winter 2024/2025', courses: [{ id: 'rec-1', code: 'CSEN 102', name: 'Introduction', creditHours: 6, grade: 'F', result: 'failed' }] }] }],
};

function response(data, status = 200) { return { ok: status < 400, status, json: async () => data }; }

function mockApi(user = account, overrides = {}) {
  const fetch = vi.fn(async (path, options) => {
    if (overrides[path]) return overrides[path](options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/auth/logout') return response({ message: 'Logged out' });
    if (path === '/api/auth/login') return response({ user: account });
    if (path.startsWith('/api/students?')) {
      const params = new URL(path, 'http://localhost').searchParams;
      const advisorOptions = [{ value: '', label: 'All assigned advisors' }, { value: 'me', label: 'My assigned students' }, { value: 'unassigned', label: 'Unassigned' }];
      return response({ students: user.role === 'advisor' ? [advising] : [advising, normal], total: 52, page: Number(params.get('page')), pageSize: 25, filterOptions: user.role === 'advisor' ? { ...filterOptions, advisor: advisorOptions } : filterOptions, term: null });
    }
    if (path === '/api/students/PUBLIC-A') return response({ student: advising, term: null });
    if (path === '/api/students/PUBLIC-N') return response({ student: normal, term: null });
    if (path === '/api/advising-schedules/PUBLIC-A/details') return response({
      student: {
        studentId: advising.studentId,
        fullName: advising.fullName,
        major: advising.major,
        currentSemester: advising.currentSemester,
        academicStanding: advising.academicStanding,
      },
      advisingReasons: [],
      creditHours: 30,
      scheduleStatus: 'Not Started',
      bachelorEligibility: { eligible: false },
    });
    if (path === '/api/saved-drafts/students/PUBLIC-A') return response({ student: { studentId: advising.studentId, fullName: advising.fullName }, items: [] });
    if (path === '/api/scheduling-preferences/students/PUBLIC-A') {
      return response({ student: { id: advising.id, studentId: advising.studentId, fullName: advising.fullName }, preferences: {
        id: null, updatedAt: null, preferredDays: [], avoidedDays: [], daysOff: [], preferredTimes: [], avoidedTimes: [],
        preferredGroups: [], priorityOrder: [], note: '',
      }, term: null });
    }
    if (path === '/api/mandatory-courses/students/PUBLIC-A') {
      return response({ student: { id: advising.id, studentId: advising.studentId, fullName: advising.fullName }, courses: [], approvedRemovals: [] });
    }
    if (path === '/api/academic-history/PUBLIC-N') return response({ message: 'Academic access is limited to advising students.' }, 403);
    if (path.startsWith('/api/academic-history/')) return response(history);
    if (path === '/api/bachelor-projects/students/PUBLIC-A') {
      return response({ student: { studentId: advising.studentId, fullName: advising.fullName }, eligibility: { eligible: true, reasons: [], failedCourses: [], incompleteCourses: [], englishIncomplete: [] }, terms: [] });
    }
    return response({ message: 'Student not found' }, 404);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function LocationDisplay() {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}{location.search}</output>;
}

function mount(path = '/students') {
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /><LocationDisplay /></AuthProvider></MemoryRouter>);
}

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('real session UI', () => {
  it('bootstraps via auth/me and uses the real login form without an account chooser', async () => {
    const fetch = mockApi(account, { '/api/auth/me': async () => response({ message: 'Not authenticated' }, 401) });
    mount('/login');
    await screen.findByRole('heading', { name: 'Sign in to Diwan' });
    expect(screen.queryByText('Choose an account')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('GUC email'), { target: { value: 'staff@example.com' } });
    fireEvent.change(screen.getByLabelText('Password', { exact: true }), { target: { value: 'real-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'Welcome, Test.' });
    expect(fetch).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ credentials: 'include' }));
    expect(fetch).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({ body: JSON.stringify({ email: 'staff@example.com', password: 'real-password' }), credentials: 'include' }));
    expect(screen.queryByLabelText('Data scenario')).not.toBeInTheDocument();
  });

  it('retries bootstrap errors and signs out through the server', async () => {
    let fail = true;
    const fetch = mockApi(account, { '/api/auth/me': async () => fail ? response({ message: 'Offline' }, 503) : response({ user: account }) });
    mount();
    await screen.findByText('Offline');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('link', { name: 'Test Advising' });
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await screen.findByRole('heading', { name: 'Sign in to Diwan' });
    expect(fetch).toHaveBeenCalledWith('/api/auth/logout', expect.objectContaining({ method: 'POST', credentials: 'include' }));
  });

  it('clears a failed logout locally and offers a server logout retry', async () => {
    mockApi(account, { '/api/auth/logout': async () => { throw new TypeError('Network error'); } });
    mount();
    await screen.findByRole('link', { name: 'Test Advising' });
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));
    await screen.findByRole('button', { name: 'Retry signing out' });
    expect(screen.queryByRole('link', { name: 'Test Advising' })).not.toBeInTheDocument();
  });

  it('expires an unauthorized session rather than keeping fixture identity', async () => {
    mockApi(account, { '/api/students?page=1': async () => response({ message: 'Expired' }, 401) });
    mount();
    await screen.findByRole('heading', { name: 'Sign in to Diwan' });
    expect(screen.getByRole('alert')).toHaveTextContent('Your session has expired');
  });
});

describe('student directory and general details', () => {
  it('uses role badges and moves pagination above the compact administrator results', async () => {
    mockApi({ ...account, role: 'admin' });
    mount('/students');
    const link = await screen.findByRole('link', { name: 'Test Advising' });
    const table = screen.getByRole('table');
    const pagination = screen.getByRole('navigation', { name: 'Student result pages' });
    expect(screen.queryByText('About these results')).not.toBeInTheDocument();
    expect(screen.queryByText(/^Updated/)).not.toBeInTheDocument();
    expect(pagination.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(table).getAllByRole('columnheader').map((header) => header.textContent)).toEqual(['Student', 'Academics', 'Assigned advisor', 'Workflow']);
    expect(within(link.closest('td')).getByText('Advising')).toBeInTheDocument();
    expect(within(link.closest('td')).getByText('Inactive')).toBeInTheDocument();
    // The whole row opens the student, not only the name link
    fireEvent.click(within(link.closest('tr')).getByText('PUBLIC-A', { exact: false }));
    await screen.findByRole('heading', { name: 'Test Advising' });
    expect(screen.getByText('Last updated')).toBeInTheDocument();
  });

  it('keeps two filters visible and combines all ten in the URL, resetting pagination', async () => {
    const fetch = mockApi();
    mount('/students?page=2');
    await screen.findByRole('link', { name: 'Test Advising' });
    const more = screen.getByRole('button', { name: 'More filters' });
    expect(screen.getAllByRole('combobox')).toHaveLength(2);
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument();
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(within(screen.getByRole('group', { name: 'Academic' })).getByRole('combobox', { name: 'Major' })).toBeVisible();
    expect(screen.getAllByRole('combobox')).toHaveLength(10);
    for (const [key, label] of Object.entries(STUDENT_FILTERS)) {
      fireEvent.change(screen.getByLabelText(label), { target: { value: selectedOptions[key][0] } });
      await screen.findByRole('link', { name: 'Test Advising' });
    }
    fireEvent.change(screen.getByLabelText('Search students'), { target: { value: 'TeSt & ID' } });
    await screen.findByRole('link', { name: 'Test Advising' });
    const url = new URL(fetch.mock.calls.filter(([path]) => path.startsWith('/api/students?')).at(-1)[0], 'http://localhost');
    for (const key of Object.keys(STUDENT_FILTERS)) expect(url.searchParams.get(key)).toBe(selectedOptions[key][0]);
    expect(url.searchParams.get('q')).toBe('TeSt & ID');
    expect(url.searchParams.get('page')).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await screen.findByRole('link', { name: 'Test Advising' });
    expect(screen.getByTestId('location')).toHaveTextContent('/students?page=1');
  });

  it('removes one advanced filter from a collapsed, bookmarked search', async () => {
    mockApi();
    mount('/students?q=Test&major=undeclared&accountStatus=inactive&page=2');
    await screen.findByRole('link', { name: 'Test Advising' });
    const more = screen.getByRole('button', { name: /More filters.*2/ });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('combobox', { name: 'Major' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Major filter: Undeclared' }));
    await screen.findByRole('link', { name: 'Test Advising' });
    expect(screen.getByTestId('location')).toHaveTextContent('/students?q=Test&accountStatus=inactive&page=1');
    expect(more).toHaveFocus();
    expect(more).toHaveAccessibleName(/More filters.*1/);
    expect(screen.getByRole('button', { name: 'Remove Account status filter: Inactive' })).toBeVisible();
  });

  it('restores filters and page across details, academic history and transcript navigation', async () => {
    mockApi();
    const results = '/students?q=Test&major=undeclared&accountStatus=inactive&page=2';
    mount(results);
    await screen.findByRole('link', { name: 'Test Advising' });
    expect(screen.getByRole('button', { name: 'Remove Major filter: Undeclared' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Remove Account status filter: Inactive' })).toBeVisible();
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Test Advising' }));
    await screen.findByRole('heading', { name: 'Student details' });
    await screen.findByRole('heading', { name: 'Test Advising' });
    expect(screen.getByTestId('location')).toHaveTextContent('/students/PUBLIC-A?');
    expect(screen.getByRole('link', { name: 'Back to student results' })).toHaveAttribute('href', results);
    fireEvent.click(screen.getByRole('link', { name: 'Academic history', exact: true }));
    await screen.findByRole('heading', { name: 'Completed courses' });
    fireEvent.click(screen.getByRole('link', { name: 'View transcript' }));
    await screen.findByRole('heading', { name: 'Transcript' });
    await screen.findByRole('heading', { name: 'Winter 2024/2025' });
    fireEvent.click(screen.getByRole('link', { name: 'Back to academic history' }));
    await screen.findByRole('heading', { name: 'Academic history' });
    // One level up at a time: academic history goes back to the details page it was opened from
    fireEvent.click(screen.getByRole('link', { name: 'Back to student details' }));
    await screen.findByRole('heading', { name: 'Test Advising' });
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent('Overview/Students/Student details');
    fireEvent.click(screen.getByRole('link', { name: 'Back to student results' }));
    await screen.findByRole('link', { name: 'Test Advising' });
    expect(screen.getByLabelText('Search students')).toHaveValue('Test');
    expect(screen.getByRole('button', { name: 'Remove Major filter: Undeclared' })).toBeVisible();
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });

  it('shows missing metadata explicitly, normal advisors as not applicable, and inactive accounts', async () => {
    mockApi();
    mount();
    const advisingLink = await screen.findByRole('link', { name: 'Test Advising' });
    const advisingRow = advisingLink.closest('tr');
    expect(within(advisingRow).getByText('Inactive')).toBeInTheDocument();
    expect(within(advisingRow).getByText('Undeclared')).toBeInTheDocument();
    expect(within(advisingRow).getByText('Unassigned')).toBeInTheDocument();
    const normalRow = screen.getByRole('link', { name: 'Test Normal' }).closest('tr');
    expect(within(normalRow).getAllByText('Not applicable')).toHaveLength(2);
    expect(within(normalRow).queryByRole('link', { name: 'Academic history' })).not.toBeInTheDocument();
    expect(screen.getByText('Source term: Not available')).toBeInTheDocument();
  });

  it('loads an empty scheduling preference panel independently for advising students', async () => {
    const fetch = mockApi();
    mount('/students/PUBLIC-A');
    await screen.findByRole('heading', { name: 'Test Advising' });
    expect(await screen.findByText('This student has not submitted preferences. A schedule can still be created.')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/scheduling-preferences/students/PUBLIC-A', expect.objectContaining({ credentials: 'include' }));
  });

  it('lets an advisor open student scheduling preferences from academic history', async () => {
    mockApi({ ...account, role: 'advisor' });
    mount('/academic-history/PUBLIC-A');
    await screen.findByRole('heading', { name: 'Completed courses' });
    fireEvent.click(screen.getByRole('link', { name: 'Scheduling preferences' }));
    await screen.findByRole('heading', { name: 'Scheduling preferences' });
    expect(screen.getByRole('heading', { name: 'Test Advising' })).toBeInTheDocument();
    expect(await screen.findByText('This student has not submitted preferences. A schedule can still be created.')).toBeInTheDocument();
  });

  it('lists failed and unattended mandatory courses with their details', async () => {
    mockApi(account, {
      '/api/mandatory-courses/students/PUBLIC-A': async () => response({
        student: { id: advising.id, studentId: advising.studentId, fullName: advising.fullName },
        courses: [
          { course: { id: 'course-1', code: 'CSEN 301', name: 'Data Structures', creditHours: 6 }, reason: 'failed', grade: '5.0', academicYear: '2024/2025', season: 'Winter', plannedSemester: 3 },
          { course: { id: 'course-2', code: 'CSEN 302', name: 'Networks', creditHours: 3 }, reason: 'unattended', grade: null, academicYear: '2025/2026', season: 'Spring', plannedSemester: null },
        ],
        approvedRemovals: [],
      }),
    });
    mount('/mandatory-courses/PUBLIC-A');
    await screen.findByRole('heading', { name: 'Mandatory courses' });
    expect(await screen.findByText('Failed')).toBeInTheDocument();
    expect(await screen.findByText('Unattended')).toBeInTheDocument();
    expect(await screen.findByText('Winter 2024/2025')).toBeInTheDocument();
    expect(await screen.findByText('Spring 2025/2026')).toBeInTheDocument();
    expect(screen.getByText('Total credit hours')).toBeInTheDocument();
    expect(screen.getByText('9')).toBeInTheDocument();
  });

  it('shows the empty mandatory-course message', async () => {
    mockApi();
    mount('/mandatory-courses/PUBLIC-A');
    await screen.findByText('This student has no failed or unattended courses.');
  });

  it('shows mandatory-course server errors through ResourceState', async () => {
    mockApi(account, {
      '/api/mandatory-courses/students/PUBLIC-A': async () => response({ message: 'Mandatory courses unavailable' }, 503),
    });
    mount('/mandatory-courses/PUBLIC-A');
    await screen.findByText('Mandatory courses unavailable');
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });

  it('shows the empty message when a saved preference record has been cleared', async () => {
    mockApi(account, {
      '/api/scheduling-preferences/students/PUBLIC-A': async () => response({
        student: { id: advising.id, studentId: advising.studentId, fullName: advising.fullName },
        preferences: {
          id: 'cleared-preferences', updatedAt: '2026-10-10T17:00:00.000Z', preferredDays: [], avoidedDays: [], daysOff: [],
          preferredTimes: [], avoidedTimes: [], preferredGroups: [], priorityOrder: [], note: '',
        },
        term: null,
      }),
    });
    mount('/students/PUBLIC-A');
    await screen.findByRole('heading', { name: 'Test Advising' });
    expect(await screen.findByText('This student has not submitted preferences. A schedule can still be created.')).toBeInTheDocument();
    expect(screen.queryByText('Last updated:')).not.toBeInTheDocument();
  });

  it('keeps admin directory/detail access separate from academic permissions', async () => {
    mockApi({ ...account, role: 'admin' });
    mount('/students/PUBLIC-A');
    await screen.findByRole('heading', { name: 'Test Advising' });
    expect(screen.queryByRole('link', { name: 'Academic history' })).not.toBeInTheDocument();
  });

  describe('scheduling preference form', () => {
    it('sends only the server-accepted preference fields when saving', async () => {
      const fetch = mockApi({ _id: 'student-id', role: 'student', studentType: 'Advising', studentId: 'PUBLIC-A', fullName: 'Test Advising', email: 'advising@example.com' }, {
        '/api/scheduling-preferences/me': async () => response({
          preferences: {
            id: 'preference-id', updatedAt: '2026-10-10T17:00:00.000Z', preferredDays: [], avoidedDays: [], daysOff: [],
            preferredTimes: [], avoidedTimes: [], preferredGroups: [], priorityOrder: [], note: '',
          },
          term: null, canEdit: true,
        }),
      });
      mount('/scheduling-preferences');
      await screen.findByRole('heading', { name: 'Scheduling preferences' });
      await screen.findByText('Add preferences to create a priority order.');
      fireEvent.click(within(screen.getByRole('group', { name: 'Preferred days' })).getByLabelText('Sunday'));
      fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
      await waitFor(() => expect(fetch.mock.calls.some(([path, options]) => path === '/api/scheduling-preferences/me' && options.method === 'PUT')).toBe(true));
      const putCall = fetch.mock.calls.find(([path, options]) => path === '/api/scheduling-preferences/me' && options.method === 'PUT');
      expect(Object.keys(JSON.parse(putCall[1].body)).sort()).toEqual([
        'avoidedDays', 'avoidedTimes', 'daysOff', 'note', 'preferredDays',
        'preferredGroups', 'preferredTimes', 'priorityOrder',
      ]);
    });

    it('keeps priority categories in sync as values are added and removed', async () => {
      mockApi({ _id: 'student-id', role: 'student', studentType: 'Advising', studentId: 'PUBLIC-A', fullName: 'Test Advising', email: 'advising@example.com' }, {
        '/api/scheduling-preferences/me': async () => response({
          preferences: { id: null, updatedAt: null, preferredDays: [], avoidedDays: [], daysOff: [], preferredTimes: [], avoidedTimes: [], preferredGroups: [], priorityOrder: [], note: '' },
          term: { season: 'Spring', academicYear: '2026/2027' }, canEdit: true,
        }),
      });
      mount('/scheduling-preferences');
      await screen.findByRole('heading', { name: 'Scheduling preferences' });
      await screen.findByText('Add preferences to create a priority order.');
      fireEvent.click(within(screen.getByRole('group', { name: 'Preferred days' })).getByLabelText('Sunday'));
      expect(screen.getByText('1. Preferred days')).toBeInTheDocument();
      fireEvent.click(within(screen.getByRole('group', { name: 'Preferred days' })).getByLabelText('Sunday'));
      expect(screen.getByText('Add preferences to create a priority order.')).toBeInTheDocument();
    });

    it('blocks conflicting day preferences with a visible form error', async () => {
      mockApi({ _id: 'student-id', role: 'student', studentType: 'Advising', studentId: 'PUBLIC-A', fullName: 'Test Advising', email: 'advising@example.com' }, {
        '/api/scheduling-preferences/me': async () => response({
          preferences: { id: null, updatedAt: null, preferredDays: [], avoidedDays: [], daysOff: [], preferredTimes: [], avoidedTimes: [], preferredGroups: [], priorityOrder: [], note: '' },
          term: null, canEdit: true,
        }),
      });
      mount('/scheduling-preferences');
      await screen.findByRole('heading', { name: 'Scheduling preferences' });
      await screen.findByText('Add preferences to create a priority order.');
      fireEvent.click(within(screen.getByRole('group', { name: 'Preferred days' })).getByLabelText('Sunday'));
      fireEvent.click(within(screen.getByRole('group', { name: 'Avoided days' })).getByLabelText('Sunday'));
      fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }));
      expect(await screen.findByText('A day cannot be both preferred and avoided.')).toBeInTheDocument();
    });
  });

  it('shows empty results with usable controls and pagination', async () => {
    mockApi(account, { '/api/students?q=missing&page=1': async () => response({ students: [], total: 0, page: 1, pageSize: 25, filterOptions, term: null }) });
    mount('/students?q=missing');
    await screen.findByRole('heading', { name: 'No students match these filters' });
    expect(screen.getAllByRole('combobox')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeEnabled();
    expect(screen.queryByRole('note', { name: 'Workflow coverage' })).not.toBeInTheDocument();
    expect(screen.getByRole('note', { name: 'Source term unavailable' })).toHaveTextContent('No source term is available. Workflow status and blocking step are not available.');
  });

  it('opens the last available directory page when a filtered bookmark is out of range', async () => {
    const result = { students: [], total: 1, pageSize: 25, filterOptions, term: null };
    mockApi(account, {
      '/api/students?major=undeclared&page=3': () => response({ ...result, page: 3 }),
      '/api/students?major=undeclared&page=1': () => response({ ...result, students: [advising], page: 1 }),
    });
    mount('/students?major=undeclared&page=3');
    await screen.findByRole('link', { name: 'Test Advising' });
    expect(screen.getByTestId('location')).toHaveTextContent('/students?major=undeclared&page=1');
    expect(screen.getByText('Page 1 of 1')).toBeVisible();
  });

  it('Req 6: shows derived workflow and blocking step with server-provided workflow options', async () => {
    const workflowOptions = [
      { value: '', label: 'All workflow statuses' },
      { value: 'Change Request Pending', label: 'Change Request Pending' },
      { value: 'Processed', label: 'Processed' },
      { value: 'not-available', label: 'Not available' },
    ];
    mockApi(account, { '/api/students?page=1': async () => response({
      students: [{ ...advising, workflowStatus: 'Change Request Pending', blockingStep: 'Slot-change decision' }], total: 1, page: 1, pageSize: 25,
      filterOptions: { ...filterOptions, workflowStatus: workflowOptions },
      term: { id: 'term-id', season: 'Winter', academicYear: '2026/2027' },
    }) });
    mount();
    await screen.findByRole('link', { name: 'Test Advising' });
    expect(screen.queryByRole('note', { name: 'Workflow coverage' })).not.toBeInTheDocument();
    expect(screen.queryByRole('note', { name: 'Source term unavailable' })).not.toBeInTheDocument();
    const row = screen.getByRole('link', { name: 'Test Advising' }).closest('tr');
    expect(within(row).getByText('Change Request Pending')).toBeInTheDocument();
    expect(within(row).getByText('Slot-change decision')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'More filters' }));
    expect(within(screen.getByLabelText('Workflow status')).getAllByRole('option').map((option) => option.value)).toEqual(workflowOptions.map((option) => option.value));
  });

  it.each([403, 404, 500])('preserves detail API error status %s and provides retry', async (status) => {
    mockApi(account, { '/api/students/UNKNOWN': async () => response({ message: 'Request rejected' }, status) });
    mount('/students/UNKNOWN');
    await screen.findByText('Request rejected');
    expect(screen.getByRole('heading', { name: status === 403 ? 'Access not permitted' : status === 404 ? 'Record not found' : 'We could not load this page' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled();
  });

  it('cancels stale query requests and never renders their records', async () => {
    let resolveOld;
    let oldSignal;
    mockApi(account, { '/api/students?q=old&page=1': (options) => { oldSignal = options.signal; return new Promise((resolve) => { resolveOld = resolve; }); } });
    mount('/students?q=old');
    await waitFor(() => expect(resolveOld).toBeTypeOf('function'));
    fireEvent.change(screen.getByLabelText('Search students'), { target: { value: 'new' } });
    await screen.findByRole('link', { name: 'Test Advising' });
    expect(oldSignal.aborted).toBe(true);
    await act(async () => resolveOld(response({ students: [{ ...advising, fullName: 'Stale Target' }], total: 1, page: 1, pageSize: 25, filterOptions, term: null })));
    expect(screen.queryByText('Stale Target')).not.toBeInTheDocument();
  });
});

describe('advising student navigation', () => {
  const student = { ...advising, _id: advising.id, role: 'student', advisorRemoved: true, advisorId: null };

  it('keeps profile and notifications in the header and groups the three student request types', async () => {
    mockApi(student);
    mount('/');
    await screen.findByRole('heading', { name: 'Welcome, Test.' });
    const nav = within(screen.getByRole('navigation', { name: 'Main navigation' }));
    expect(nav.queryByRole('link', { name: 'My profile' })).not.toBeInTheDocument();
    expect(nav.queryByRole('link', { name: 'Notifications' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'My profile' })).toHaveAccessibleDescription('Advising Student');
    expect(screen.getByRole('link', { name: 'Notifications' })).toHaveAttribute('href', '/notifications');
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(nav.getByRole('link', { name: 'My requests' }));
    await screen.findByRole('heading', { name: 'My requests' });
    // Picking a page keeps the sidebar collapsed; the toggle pins it open
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Expand sidebar' }));
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute('aria-expanded', 'true');
    for (const [name, path] of [['Slot-change', '/slot-change-requests'], ['Extra-hours', '/my-extra-hours-requests'], ['Exit-exam', '/my-exit-exam-requests']]) {
      expect(screen.getByRole('link', { name: new RegExp(`^${name} requests`) })).toHaveAttribute('href', path);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }));
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('link', { name: 'My profile' }));
    await screen.findByRole('heading', { name: 'My advisor' });
    expect(screen.getByText('Your advisor is being changed. Your coordinator will assign a new advisor.')).toBeInTheDocument();
  });

  it('redirects the previous advisor bookmark to the profile', async () => {
    mockApi(student);
    mount('/my-advisor');
    expect(await screen.findByRole('heading', { name: 'My profile' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/profile');
  });
});

describe('academic authorization and unavailable data', () => {
  it.each(['admin', 'student'])('denies %s academic access without fetching target metadata', async (role) => {
    const fetch = mockApi({ ...account, role, studentType: 'Normal', studentId: 'PUBLIC-A' });
    mount('/academic-history/PUBLIC-A/transcript');
    await screen.findByRole('heading', { name: 'This page is not available to your role.' });
    expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/students'))).toBe(false);
  });

  it('lets an advisor open advising details with academic actions', async () => {
    mockApi({ ...account, role: 'advisor' });
    mount();
    const link = await screen.findByRole('link', { name: 'Test Advising' });
    expect(link).toHaveAttribute('href', expect.stringContaining('/students/PUBLIC-A?'));
    fireEvent.click(link);
    await screen.findByRole('heading', { name: 'Advising details' });
    expect(screen.getByText('More than two failed courses in a season, Undeclared CS or DMET major')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Academic history' })).toHaveAttribute('href', expect.stringContaining('/academic-history/PUBLIC-A?'));
    expect(screen.getAllByRole('link', { name: 'Weekly schedule' }).find((item) => item.getAttribute('href').includes('/students/PUBLIC-A/schedule?'))).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Mandatory courses' })).toHaveAttribute('href', expect.stringContaining('/mandatory-courses/PUBLIC-A?'));
  });

  it('Req 50-53: advising member access, my students and advising reason options', async () => {
    const fetch = mockApi({ ...account, role: 'advisor' });
    mount('/students');
    await screen.findByRole('link', { name: 'Test Advising' });
    fireEvent.click(screen.getByRole('button', { name: 'More filters' }));
    expect(screen.getByLabelText('Schedule status')).toBeInTheDocument();
    expect(screen.getByLabelText('Advising reason')).toBeInTheDocument();
    expect(screen.getByLabelText('Pending request type')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Advising reason'), { target: { value: 'failedCourses' } });
    await screen.findByRole('link', { name: 'Test Advising' });
    fireEvent.change(screen.getByLabelText('Pending request type'), { target: { value: 'none' } });
    await screen.findByRole('link', { name: 'Test Advising' });
    fireEvent.change(screen.getByLabelText('Assigned advisor'), { target: { value: 'me' } });
    await screen.findByRole('link', { name: 'Test Advising' });
    const url = new URL(fetch.mock.calls.filter(([path]) => path.startsWith('/api/students?')).at(-1)[0], 'http://localhost');
    expect(url.searchParams.get('advisingReason')).toBe('failedCourses');
    expect(url.searchParams.get('pendingRequestType')).toBe('none');
    expect(url.searchParams.get('advisor')).toBe('me');
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await screen.findByRole('link', { name: 'Test Advising' });
    const cleared = new URL(fetch.mock.calls.filter(([path]) => path.startsWith('/api/students?')).at(-1)[0], 'http://localhost');
    expect(cleared.searchParams.get('advisingReason')).toBeNull();
    expect(cleared.searchParams.get('pendingRequestType')).toBeNull();
    expect(cleared.searchParams.get('advisor')).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent('/students?page=1');
  });

  it('denies student access to staff scheduling preferences', async () => {
    mockApi({ ...advising, _id: advising.id, role: 'student' });
    mount('/scheduling-preferences/PUBLIC-A');
    await screen.findByRole('heading', { name: 'This page is not available to your role.' });
    expect(screen.queryByRole('heading', { name: 'Scheduling preferences' })).not.toBeInTheDocument();
  });

  it('denies student access to mandatory courses', async () => {
    mockApi({ ...advising, _id: advising.id, role: 'student' });
    mount('/mandatory-courses/PUBLIC-A');
    await screen.findByRole('heading', { name: 'This page is not available to your role.' });
    expect(screen.queryByRole('heading', { name: 'Mandatory courses' })).not.toBeInTheDocument();
  });

  it('denies normal-student academic metadata returned to staff', async () => {
    mockApi();
    mount('/academic-history/PUBLIC-N');
    await screen.findByRole('heading', { name: 'Access not permitted' });
    expect(screen.queryByRole('link', { name: 'View transcript' })).not.toBeInTheDocument();
  });

  it('loads an advising student transcript from academic history, not the directory', async () => {
    const fetch = mockApi({ ...advising, _id: advising.id, role: 'student', studentType: 'Advising', gpa: null });
    mount('/academic-history/PUBLIC-A/transcript');
    await screen.findByRole('heading', { name: 'Winter 2024/2025' });
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeInTheDocument();
    expect(fetch.mock.calls.some(([path]) => path === '/api/academic-history/PUBLIC-A')).toBe(true);
    expect(fetch.mock.calls.some(([path]) => String(path).startsWith('/api/students'))).toBe(false);
  });

  // Req 56: Download PDF is only offered when the student has a transcript year to export
  it('hides the transcript Download PDF control when there are no recorded years', async () => {
    mockApi({ ...advising, _id: advising.id, role: 'student', studentType: 'Advising', gpa: null }, {
      '/api/academic-history/PUBLIC-A': () => response({
        student: { studentId: 'PUBLIC-A', fullName: 'Test Advising', major: 'CS', currentSemester: 5 },
        transcripts: [],
        records: [],
      }),
    });
    mount('/academic-history/PUBLIC-A/transcript');
    expect(await screen.findByText('No results have been recorded.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download PDF' })).not.toBeInTheDocument();
  });

  it.each([
    ['nullable GPA and no advisor', { gpa: null, academicStanding: null, advisorId: null, advisor: null }, 'Not available', 'Unassigned'],
    ['unknown advisor reference', { gpa: null, academicStanding: null, advisorId: 'unknown-advisor-id', advisor: null }, 'Not available', 'Not available'],
    ['omitted GPA and advisor fields', {}, 'Not available', 'Not available'],
    ['missing advisor profile with a raw reference', { gpa: null, advisorId: 'unknown-advisor-id' }, 'Not available', 'Not available'],
    ['populated advisor', { gpa: 2.5, advisorId: 'advisor-id', advisor: { id: 'advisor-id', fullName: 'Test Advisor', email: 'advisor@example.com' } }, '2.50', 'Test Advisor'],
    ['normal student', { studentType: 'Normal', gpa: null, advisorId: null, advisor: null }, 'Not available', 'Not applicable'],
  ])('restores a contract-shaped auth/me session with %s', async (_case, fields, gpaLabel, advisorLabel) => {
    const user = { _id: 'session-student-id', role: 'student', fullName: 'Test Session Student', email: 'session@example.com', studentId: 'PUBLIC-SESSION', studentType: 'Advising', major: null, currentSemester: 3, ...fields };
    const fetch = mockApi(user);
    mount('/profile');
    await screen.findByRole('heading', { name: user.fullName });
    expect(screen.getByText('GPA').nextElementSibling).toHaveTextContent(gpaLabel);
    expect(screen.getByText('Academic standing').nextElementSibling).toHaveTextContent('Not available');
    expect(screen.getByText('Assigned advisor').nextElementSibling).toHaveTextContent(advisorLabel);
    if (user.advisor) expect(screen.getByRole('link', { name: user.advisor.email })).toHaveAttribute('href', `mailto:${user.advisor.email}`);
    else expect(screen.getByText('Assigned advisor').nextElementSibling.textContent).toBe(advisorLabel);
    expect(fetch.mock.calls.filter(([path]) => path === '/api/auth/me')).toHaveLength(2);
    expect(pageCalls(fetch).every(([path, options]) => path === '/api/auth/me' && options.credentials === 'include')).toBe(true);
  });
});

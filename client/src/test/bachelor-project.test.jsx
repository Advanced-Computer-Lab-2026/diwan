import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { getStudentBachelorProject, saveStudentBachelorProject } from '../services/bachelor-project-service.js';
import { formatDateTime } from '../utils/format.js';

const student = { id: 'mongo-a', studentId: 'PUBLIC-A', fullName: 'Test Bachelor Student', email: 'bachelor@example.com', studentType: 'Advising', major: 'CS', accountStatus: 'Active' };
const eligibility = { eligible: true, reasons: [], failedCourses: [], incompleteCourses: [], englishIncomplete: [] };
const companions = { courses: [], coreCount: 0, humanitiesCount: 0, totalCount: 0, creditHours: 0, requiresExtraHours: false, issues: [] };
const selectedAt = '2026-11-08T10:00:00.000Z';

function term(id, season, overrides = {}) {
  return { id, season, academicYear: '2026/2027', advisingDeadline: '2026-12-10T21:59:00.000Z', status: null, version: null, selected: false, selectedAt: null, canEdit: true, companions, ...overrides };
}

function projectData(overrides = {}) {
  return { student: { studentId: student.studentId, fullName: student.fullName }, eligibility, terms: [term('winter', 'Winter'), term('spring', 'Spring')], ...overrides };
}

function response(data, status = 200) { return { ok: status < 400, status, json: async () => data }; }

function mockApi({ data = projectData(), role = 'advisor', studentType = 'Advising', get, put, nextData } = {}) {
  let current = data;
  const fetch = vi.fn(async (path, options = {}) => {
    if (path === '/api/auth/me') return response({ user: { _id: 'staff-id', fullName: 'Test Staff', email: 'staff@example.com', role, studentType } });
    if (path === '/api/students/PUBLIC-A') return response({ student: { ...student, studentType }, term: null });
    if (path === '/api/students/PUBLIC-B') return response({ student: { ...student, studentId: 'PUBLIC-B', fullName: 'Next Bachelor Student' }, term: null });
    if (path.startsWith('/api/advising-schedules/') && path.endsWith('/details')) {
      const studentId = decodeURIComponent(path.split('/').at(-2));
      const fullName = studentId === 'PUBLIC-B' ? 'Next Bachelor Student' : student.fullName;
      return response({
        student: { studentId, fullName, major: student.major, currentSemester: 3, academicStanding: 'Not available' },
        advisingReasons: [],
        creditHours: 30,
        scheduleStatus: 'Not Started',
        bachelorEligibility: { eligible: false },
      });
    }
    if (path.startsWith('/api/scheduling-preferences/students/')) return response({ preferences: { priorityOrder: [], note: '' } });
    if (['/api/saved-drafts/students/PUBLIC-A', '/api/saved-drafts/students/PUBLIC-B'].includes(path)) {
      const studentId = path.split('/').at(-1);
      const record = studentId === 'PUBLIC-A' ? current : nextData;
      return response({ student: { studentId, fullName: student.fullName }, items: (record?.terms ?? [])
        .filter((candidate) => candidate.status === 'Draft').map((candidate) => ({
          id: `draft-${candidate.id}`, status: 'Draft',
          term: { id: candidate.id, season: candidate.season, academicYear: candidate.academicYear },
          version: candidate.version, lastSavedAt: candidate.lastSavedAt ?? null, canEdit: candidate.canEdit,
          editBlockingReasons: candidate.canEdit ? [] : ['This term is read-only.'],
        })) });
    }
    if (path === '/api/bachelor-projects/students/PUBLIC-B') return response(nextData ?? projectData({ student: { studentId: 'PUBLIC-B', fullName: 'Next Bachelor Student' } }));
    if (path === '/api/bachelor-projects/students/PUBLIC-A') {
      if (options.method !== 'PUT') return get ? get(options) : response(current);
      if (put) return put(options);
      const change = JSON.parse(options.body);
      current = { ...current, terms: current.terms.map((candidate) => candidate.id === change.termId
        ? { ...candidate, selected: change.selected, selectedAt: change.selected ? selectedAt : null, status: 'Draft', version: candidate.version === null ? 0 : candidate.version + 1,
          lastSavedAt: candidate.lastSavedAt ? new Date(Date.parse(candidate.lastSavedAt) + 60000).toISOString() : selectedAt } : candidate) };
      return response(current);
    }
    return response({ message: `Unexpected request: ${path}` }, 404);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

function mount(path = '/students/PUBLIC-A') {
  return render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /><Link to="/students/PUBLIC-B">Next student</Link></AuthProvider></MemoryRouter>);
}

function putPayloads(fetch) {
  return fetch.mock.calls.filter(([, options]) => options.method === 'PUT').map(([, options]) => JSON.parse(options.body));
}

function projectPanel() { return within(screen.getByRole('region', { name: 'Bachelor project', exact: true })); }

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

describe('requirement 60 bachelor-project selection', () => {
  it.each(['winter', 'spring'])('offers actual Winter/Spring terms and saves %s with a null draft version', async (termId) => {
    const fetch = mockApi({ data: projectData({ terms: [term('winter', 'Winter'), term('spring', 'Spring', { academicYear: '2027/2028' })] }) });
    mount();
    const picker = await screen.findByRole('combobox', { name: 'Bachelor-project term' });
    expect(within(picker).getAllByRole('option').map((option) => option.textContent)).toEqual(['Winter 2026/2027', 'Spring 2027/2028']);
    expect(picker).toHaveValue('winter');
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByText('A separate activity with no credit hours or timetable slots.')).toBeInTheDocument();
    fireEvent.change(picker, { target: { value: termId } });
    fireEvent.click(screen.getByRole('button', { name: 'Add bachelor project' }));
    const label = termId === 'winter' ? 'Winter 2026/2027' : 'Spring 2027/2028';
    expect(await projectPanel().findByRole('status')).toHaveTextContent(`Bachelor project added to ${label}.`);
    expect(putPayloads(fetch)).toEqual([{ termId, selected: true, version: null }]);
    expect(fetch).toHaveBeenCalledWith('/api/bachelor-projects/students/PUBLIC-A', expect.objectContaining({
      method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' }, signal: expect.any(AbortSignal),
    }));
    expect(screen.getByRole('button', { name: 'Remove bachelor project' })).toBeEnabled();
    expect(picker).toHaveValue(termId);
  });

  it.each([0, 7])('uses draft version %s and the returned version for removal', async (version) => {
    const fetch = mockApi({ data: projectData({ terms: [term('winter', 'Winter', { status: 'Draft', version })] }) });
    mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Add bachelor project' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove bachelor project' }));
    expect(await projectPanel().findByRole('status')).toHaveTextContent('Bachelor project removed from Winter 2026/2027.');
    expect(putPayloads(fetch)).toEqual([
      { termId: 'winter', selected: true, version },
      { termId: 'winter', selected: false, version: version + 1 },
    ]);
    expect(screen.getByText('Not selected')).toBeInTheDocument();
  });

  it('reloads the saved Spring selection ahead of an editable Winter term', async () => {
    const fetch = mockApi();
    const view = mount();
    fireEvent.change(await screen.findByRole('combobox', { name: 'Bachelor-project term' }), { target: { value: 'spring' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add bachelor project' }));
    await screen.findByRole('button', { name: 'Remove bachelor project' });
    view.unmount();
    mount();
    expect(await screen.findByRole('combobox', { name: 'Bachelor-project term' })).toHaveValue('spring');
    expect(screen.getByText('Selected', { exact: true })).toBeInTheDocument();
    expect(projectPanel().getByText('Draft', { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/Selected at:/)).toHaveTextContent('Africa/Cairo');
    expect(screen.getByRole('button', { name: 'Remove bachelor project' })).toBeEnabled();
    expect(putPayloads(fetch)).toHaveLength(1);
  });

  it('defaults to the first editable term when there is no saved selection', async () => {
    mockApi({ data: projectData({ terms: [term('winter', 'Winter', { canEdit: false }), term('spring', 'Spring')] }) });
    mount();
    expect(await screen.findByRole('combobox', { name: 'Bachelor-project term' })).toHaveValue('spring');
  });

  it('lists a newly created version-zero draft after bachelor selection without remounting its controls', async () => {
    const fetch = mockApi();
    mount();
    await screen.findByRole('heading', { name: 'No saved drafts yet' });
    const picker = screen.getByRole('combobox', { name: 'Bachelor-project term' });
    fireEvent.change(picker, { target: { value: 'spring' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add bachelor project' }));
    const table = await screen.findByRole('table', { name: 'Saved drafts' });
    const cells = within(table).getAllByRole('row')[1].querySelectorAll('td');
    expect(cells[0]).toHaveTextContent('Spring 2026/2027');
    expect(cells[2]).toHaveTextContent(/^0$/);
    expect(cells[3].querySelector('time')).toHaveAttribute('datetime', selectedAt);
    expect(cells[3]).toHaveTextContent(formatDateTime(selectedAt));
    expect(within(table).getByRole('link', { name: 'Continue draft' })).toHaveAttribute('href', expect.stringContaining('termId=spring&'));
    expect(screen.getByRole('combobox', { name: 'Bachelor-project term' })).toBe(picker);
    expect(picker).toHaveValue('spring');
    expect(projectPanel().getByRole('status')).toHaveTextContent('Bachelor project added to Spring 2026/2027.');
    expect(fetch.mock.calls.filter(([path]) => path === '/api/saved-drafts/students/PUBLIC-A')).toHaveLength(2);
    expect(fetch.mock.calls.filter(([path, options]) => path === '/api/bachelor-projects/students/PUBLIC-A' && options.method !== 'PUT')).toHaveLength(1);
    expect(fetch.mock.calls.filter(([path]) => path === '/api/students/PUBLIC-A')).toHaveLength(1);
  });

  it('refreshes an existing draft revision and saved time on each same-page bachelor toggle', async () => {
    const fetch = mockApi({ data: projectData({ terms: [term('winter', 'Winter'), term('spring', 'Spring', { status: 'Draft', version: 6, lastSavedAt: selectedAt })] }) });
    mount();
    const table = await screen.findByRole('table', { name: 'Saved drafts' });
    expect(within(table).getAllByRole('row')[1].querySelectorAll('td')[2]).toHaveTextContent(/^6$/);
    expect(table.querySelector('time')).toHaveAttribute('datetime', selectedAt);
    const picker = screen.getByRole('combobox', { name: 'Bachelor-project term' });
    fireEvent.change(picker, { target: { value: 'spring' } });
    for (const [action, version, lastSavedAt] of [['Add', 7, '2026-11-08T10:01:00.000Z'], ['Remove', 8, '2026-11-08T10:02:00.000Z']]) {
      fireEvent.click(screen.getByRole('button', { name: `${action} bachelor project` }));
      await waitFor(() => {
        const refreshed = screen.getByRole('table', { name: 'Saved drafts' });
        expect(within(refreshed).getAllByRole('row')[1].querySelectorAll('td')[2]).toHaveTextContent(new RegExp(`^${version}$`));
        expect(refreshed.querySelector('time')).toHaveAttribute('datetime', lastSavedAt);
        expect(refreshed.querySelector('time')).toHaveTextContent(formatDateTime(lastSavedAt));
      });
      expect(screen.getByRole('combobox', { name: 'Bachelor-project term' })).toBe(picker);
      expect(picker).toHaveValue('spring');
    }
    expect(putPayloads(fetch)).toEqual([{ termId: 'spring', selected: true, version: 6 }, { termId: 'spring', selected: false, version: 7 }]);
    expect(fetch.mock.calls.filter(([path]) => path === '/api/saved-drafts/students/PUBLIC-A')).toHaveLength(3);
    expect(fetch.mock.calls.filter(([path, options]) => path === '/api/bachelor-projects/students/PUBLIC-A' && options.method !== 'PUT')).toHaveLength(1);
    expect(fetch.mock.calls.filter(([path]) => path === '/api/students/PUBLIC-A')).toHaveLength(1);
  });

  it('explains ineligibility, keeps course details collapsed, and never submits an add', async () => {
    const fetch = mockApi({ data: projectData({ eligibility: {
      eligible: false, reasons: ['Complete all English courses including RPW.', 'Too many failed courses.'],
      failedCourses: [{ id: 'failed', code: 'CSEN 301', name: 'Data Structures' }],
      incompleteCourses: [{ id: 'missing', code: 'MATH 401', name: 'Mathematics IV' }],
      englishIncomplete: [{ id: 'english', code: 'ENGL 403', name: 'RPW' }],
    } }) });
    mount();
    const button = await screen.findByRole('button', { name: 'Add bachelor project' });
    expect(button).toBeDisabled();
    expect(screen.getByRole('heading', { name: 'Not eligible for the bachelor project' })).toBeInTheDocument();
    expect(screen.getByText('Complete all English courses including RPW.')).toBeInTheDocument();
    expect(screen.getByText('Too many failed courses.')).toBeInTheDocument();
    for (const label of ['Failed courses (1)', 'Incomplete courses (1)', 'Incomplete English courses (including RPW) (1)']) {
      expect(screen.getByText(label).closest('details')).not.toHaveAttribute('open');
    }
    fireEvent.click(screen.getByText('Incomplete English courses (including RPW) (1)'));
    expect(screen.getByText('ENGL 403 - RPW')).toBeVisible();
    fireEvent.click(button);
    expect(putPayloads(fetch)).toEqual([]);
  });

  it('shows accompanying-course counts, credit hours, issues and the settlement warning without a course picker', async () => {
    const fetch = mockApi({ data: projectData({ terms: [term('winter', 'Winter', { companions: {
      courses: [
        { id: 'core-a', code: 'CSEN 701', name: 'Core A', category: 'core', creditHours: 4 },
        { id: 'core-b', code: 'CSEN 702', name: 'Core B', category: 'core', creditHours: 5 },
        { id: 'humanity', code: 'HUMA 701', name: 'Project Management', category: 'humanities', creditHours: 3 },
      ], coreCount: 2, humanitiesCount: 1, totalCount: 3, creditHours: 12, requiresExtraHours: true, issues: ['A companion course has an invalid category.'],
    } })] }) });
    mount();
    await screen.findByRole('combobox', { name: 'Bachelor-project term' });
    for (const [label, value] of [['Core courses', '2'], ['Humanities courses', '1'], ['Total courses', '3'], ['Accompanying credit hours', '12']]) {
      expect(screen.getByText(label, { exact: true }).nextElementSibling).toHaveTextContent(value);
    }
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4);
    expect(screen.getByText('A companion course has an invalid category.')).toBeInTheDocument();
    expect(screen.getByText(/All accompanying courses require extra-hours approval/)).toHaveTextContent('successful payment or confirmed installment deferral. Selecting the bachelor project does not activate these courses.');
    expect(screen.getByText(/Up to four courses: at most two core and two humanities/)).toHaveTextContent('German courses, Seminar, Introduction to Management and Project Management.');
    expect(screen.getAllByRole('combobox')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Add bachelor project' }));
    expect(putPayloads(fetch)).toEqual([]);
  });

  it('allows undo in an open draft even when eligibility and companions are now invalid', async () => {
    const fetch = mockApi({ data: projectData({
      eligibility: { ...eligibility, eligible: false, reasons: ['English completion is missing.'] },
      terms: [term('spring', 'Spring', { selected: true, selectedAt, status: 'Draft', version: 4, companions: { ...companions, issues: ['Too many accompanying courses.'] } })],
    }) });
    mount();
    const remove = await screen.findByRole('button', { name: 'Remove bachelor project' });
    expect(remove).toBeEnabled();
    fireEvent.click(remove);
    expect(await projectPanel().findByRole('status')).toHaveTextContent('Bachelor project removed from Spring 2026/2027.');
    expect(putPayloads(fetch)).toEqual([{ termId: 'spring', selected: false, version: 4 }]);
    expect(screen.getByRole('button', { name: 'Add bachelor project' })).toBeDisabled();
  });

  it('shows invalid stored credit hours as a diagnostic without hiding the undo action', async () => {
    mockApi({ data: projectData({ terms: [term('winter', 'Winter', {
      selected: true, selectedAt, status: 'Draft', version: 1,
      companions: { ...companions, courses: [{ id: 'invalid', code: 'CSEN 701', name: 'Stored course', creditHours: null, category: 'core' }], coreCount: 1, totalCount: 1, requiresExtraHours: true, issues: ['CSEN 701 has invalid credit hours.'] },
    })] }) });
    mount();
    expect(await screen.findByText('CSEN 701 has invalid credit hours.')).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'Unavailable' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove bachelor project' })).toBeEnabled();
  });

  it.each([
    { status: null, selected: false, canEdit: false },
    { status: 'Draft', selected: false, canEdit: false },
    { status: 'Draft', selected: true, canEdit: false },
    { status: 'Ready for Student Review', selected: true, canEdit: false },
    { status: 'Processed', selected: true, canEdit: false },
    { status: 'Ready for Student Review', selected: true, canEdit: true },
  ])('prevents editing a locked or non-draft selection: $status / $selected / $canEdit', async (overrides) => {
    const fetch = mockApi({ data: projectData({ terms: [term('winter', 'Winter', { ...overrides, version: overrides.status ? 3 : null })] }) });
    mount();
    const button = await screen.findByRole('button', { name: overrides.selected ? 'Remove bachelor project' : 'Add bachelor project' });
    expect(button).toBeDisabled();
    expect(projectPanel().getByText(/This term is read-only/)).toBeInTheDocument();
    fireEvent.click(button);
    expect(putPayloads(fetch)).toEqual([]);
  });

  it('shows a no-term empty state without save controls', async () => {
    const fetch = mockApi({ data: projectData({ terms: [] }) });
    mount();
    await screen.findByRole('heading', { name: 'No bachelor-project terms available' });
    expect(screen.getByText('No Winter or Spring term is available for bachelor-project selection.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /bachelor project/ })).not.toBeInTheDocument();
    expect(putPayloads(fetch)).toEqual([]);
  });

  it('retries a failed GET independently of student details', async () => {
    let fail = true;
    mockApi({ get: () => fail ? response({ message: 'Bachelor projects unavailable' }, 503) : response(projectData()) });
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('Bachelor projects unavailable');
    expect(screen.getByRole('heading', { name: student.fullName })).toBeInTheDocument();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Add bachelor project' })).toBeEnabled();
  });

  it('retains the chosen term, version and error after a failed save and allows retry', async () => {
    let fail = true;
    const initial = projectData({ terms: [term('winter', 'Winter'), term('spring', 'Spring', { status: 'Draft', version: 6 })] });
    const fetch = mockApi({ data: initial, put: () => fail ? response({ message: 'Save failed. Please retry.' }, 503)
      : response({ ...initial, terms: [initial.terms[0], { ...initial.terms[1], selected: true, selectedAt, version: 7 }] }) });
    mount();
    const picker = await screen.findByRole('combobox', { name: 'Bachelor-project term' });
    fireEvent.change(picker, { target: { value: 'spring' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add bachelor project' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed. Please retry.');
    expect(picker).toHaveValue('spring');
    expect(screen.getByRole('button', { name: 'Add bachelor project' })).toBeEnabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(fetch.mock.calls.filter(([path]) => path === '/api/saved-drafts/students/PUBLIC-A')).toHaveLength(1);
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Add bachelor project' }));
    expect(await projectPanel().findByRole('status')).toHaveTextContent('Bachelor project added to Spring 2026/2027.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(picker).toHaveValue('spring');
    expect(putPayloads(fetch)).toEqual(Array(2).fill({ termId: 'spring', selected: true, version: 6 }));
  });

  it('blocks duplicate submissions synchronously and disables controls while pending', async () => {
    let resolveSave;
    const fetch = mockApi({ put: () => new Promise((resolve) => { resolveSave = resolve; }) });
    mount();
    const button = await screen.findByRole('button', { name: 'Add bachelor project' });
    act(() => { button.click(); button.click(); });
    expect(putPayloads(fetch)).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Saving...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Saving...' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('combobox', { name: 'Bachelor-project term' })).toBeDisabled();
    expect(fetch.mock.calls.filter(([path]) => path === '/api/saved-drafts/students/PUBLIC-A')).toHaveLength(1);
    await act(async () => resolveSave(response(projectData({ terms: [term('winter', 'Winter', { selected: true, selectedAt, status: 'Draft', version: 1 }), term('spring', 'Spring')] }))));
    expect(screen.getByRole('button', { name: 'Remove bachelor project' })).toBeEnabled();
    expect(screen.getByRole('combobox', { name: 'Bachelor-project term' })).toBeEnabled();
    expect(fetch.mock.calls.filter(([path]) => path === '/api/saved-drafts/students/PUBLIC-A')).toHaveLength(2);
  });

  it('reloads the latest version after a conflicting edit without losing the chosen term', async () => {
    let conflict = false;
    mockApi({
      get: () => response(conflict ? projectData({ terms: [term('winter', 'Winter'), term('spring', 'Spring', { selected: true, selectedAt, status: 'Draft', version: 9 })] }) : projectData()),
      put: () => { conflict = true; return response({ message: 'The schedule changed. Reload the bachelor-project panel and try again.' }, 409); },
    });
    mount();
    fireEvent.change(await screen.findByRole('combobox', { name: 'Bachelor-project term' }), { target: { value: 'spring' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add bachelor project' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reload bachelor project' }));
    expect(await screen.findByRole('button', { name: 'Remove bachelor project' })).toBeEnabled();
    expect(screen.getByRole('combobox', { name: 'Bachelor-project term' })).toHaveValue('spring');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('aborts a pending save on student navigation and never carries its term or result to the next student', async () => {
    let resolveSave;
    let saveSignal;
    const fetch = mockApi({ put: ({ signal }) => { saveSignal = signal; return new Promise((resolve) => { resolveSave = resolve; }); } });
    mount();
    fireEvent.change(await screen.findByRole('combobox', { name: 'Bachelor-project term' }), { target: { value: 'spring' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add bachelor project' }));
    await waitFor(() => expect(resolveSave).toBeTypeOf('function'));
    fireEvent.click(screen.getByRole('link', { name: 'Next student' }));
    await screen.findByRole('heading', { name: 'Next Bachelor Student' });
    expect(await screen.findByRole('combobox', { name: 'Bachelor-project term' })).toHaveValue('winter');
    expect(saveSignal.aborted).toBe(true);
    await act(async () => resolveSave(response(projectData({ terms: [term('spring', 'Spring', { selected: true, selectedAt, status: 'Draft', version: 1 })] }))));
    expect(screen.getByRole('button', { name: 'Add bachelor project' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Remove bachelor project' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Bachelor project added to/)).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Bachelor-project term' })).toHaveValue('winter');
    expect(fetch.mock.calls.filter(([path]) => path === '/api/saved-drafts/students/PUBLIC-B')).toHaveLength(1);
  });
});

describe('bachelor-project access and service boundary', () => {
  it.each(['advisor', 'coordinator'])('integrates on advising details for %s with an accurate editable description', async (role) => {
    const fetch = mockApi({ role });
    mount();
    await screen.findByRole('button', { name: 'Add bachelor project' });
    expect(screen.getByText('Review academic and advising information and manage bachelor-project selection for eligible students.')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/bachelor-projects/students/PUBLIC-A', expect.objectContaining({ credentials: 'include', signal: expect.any(AbortSignal) }));
  });

  it.each([
    ['admin', 'Advising'], ['advisor', 'Normal'], ['coordinator', 'Normal'], ['student', 'Advising'], ['student', 'Normal'],
  ])('does not expose or fetch the panel for %s viewing a %s student', async (role, studentType) => {
    const fetch = mockApi({ role, studentType });
    mount();
    await screen.findByRole('heading', { name: role === 'student' ? 'This page is not available to your role.' : student.fullName });
    expect(screen.queryByRole('region', { name: 'Bachelor project', exact: true })).not.toBeInTheDocument();
    expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/bachelor-projects/'))).toBe(false);
  });

  it('encodes student IDs and whitelists the save payload', async () => {
    const studentId = 'PUBLIC/A & B';
    const data = projectData({ student: { studentId, fullName: student.fullName } });
    const fetch = vi.fn(async () => response(data));
    vi.stubGlobal('fetch', fetch);
    await getStudentBachelorProject(null, studentId);
    await saveStudentBachelorProject(null, studentId, { termId: 'winter', selected: true, version: 0, courses: ['ignored'] });
    expect(fetch.mock.calls.map(([path]) => path)).toEqual(Array(2).fill('/api/bachelor-projects/students/PUBLIC%2FA%20%26%20B'));
    expect(putPayloads(fetch)).toEqual([{ termId: 'winter', selected: true, version: 0 }]);
  });

  it.each([
    projectData({ student: { studentId: 'WRONG-STUDENT', fullName: 'Wrong student' } }),
    projectData({ terms: [term('summer', 'Summer')] }),
    projectData({ terms: [term('winter', 'Winter', { canEdit: 'true' })] }),
  ])('rejects mismatched or unsafe API records before displaying save controls', async (data) => {
    mockApi({ data });
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('The server returned an invalid bachelor-project record.');
    expect(screen.queryByRole('button', { name: /bachelor project/ })).not.toBeInTheDocument();
  });
});

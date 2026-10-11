import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './app.jsx';
import { AuthProvider } from './context/auth-context.jsx';

const term = { _id: 'term1', season: 'Winter', academicYear: '2026/2027' };
const course = { _id: 'course1', code: 'CSEN 301', name: 'Data Structures and Algorithms', creditHours: 6, lectureHours: 2, tutorialHours: 4, labHours: 0 };
const instructor = { _id: 'instructor1', fullName: 'Dr. Nada Hassan', email: 'nada.hassan@guc.edu.eg' };
const slot = {
  _id: 'slot1', offeringId: 'offering1', type: 'Tutorial', groupNumber: 1, lectureGroup: 1,
  sessions: [{ day: 'Monday', startTime: '10:00', endTime: '11:30', room: 'C7.02' }],
  maxCapacity: 25, assignedCount: 25, remainingCapacity: 0,
};
const offering = {
  _id: 'offering1', courseId: course, termId: term, instructorIds: [instructor],
  eligibleGroups: [{ major: 'CS', semester: 3 }], isPublished: false, slots: [slot],
};

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

// A small stand-in for the server: answers the calls the pages make and records them.
function fakeServer(overrides = {}) {
  const routes = {
    'GET /options': () => json(200, { terms: [term], courses: [course, { _id: 'course2', code: 'MATH 103', name: 'Mathematics I', creditHours: 6, studyPlan: [{ major: 'DMET', semester: 1 }], offeringSeasons: ['Winter'] }], instructors: [instructor] }),
    'GET ?termId=term1': () => json(200, [offering]),
    'GET /offering1': () => json(200, offering),
    ...overrides,
  };
  return vi.fn((url, options = {}) => {
    const path = url.split('/api/course-offerings')[1];
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    return handler ? handler(options) : json(404, { message: 'Not found' });
  });
}

// How the server sends each account from GET /api/auth/me (staging's login checks it on load)
const accounts = {
  admin: { _id: 'admin1', fullName: 'Mona Abdelrahman', email: 'mona.abdelrahman@guc.edu.eg', role: 'admin' },
  advisor: { _id: 'advisor1', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', role: 'advisor' },
};

// Signs in as `account` by answering /api/auth/me, then serves the course offering calls
function renderApp(account, path = '/course-offerings', server = fakeServer()) {
  const fetch = vi.fn((url, options) => (url === '/api/auth/me' ? json(200, { user: accounts[account] }) : server(url, options)));
  vi.stubGlobal('fetch', fetch);
  const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /></AuthProvider> }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return fetch;
}

const offeringCalls = (fetch) => fetch.mock.calls.filter(([url]) => url.includes('/api/course-offerings'));

describe('Course offerings', () => {
  beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));

  it('appears in the Administrator sidebar and lists the term offerings from the server', async () => {
    const fetch = renderApp('admin');
    const navigation = await screen.findByRole('navigation', { name: 'Main navigation' });
    expect(within(navigation).getByRole('link', { name: 'Course offerings' })).toHaveAttribute('href', '/course-offerings');
    expect(await screen.findByRole('link', { name: 'CSEN 301 Data Structures and Algorithms' })).toHaveAttribute('href', '/course-offerings/offering1?tab=overview&returnTo=%2Fcourse-offerings%3Fterm%3Dterm1');
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/api/course-offerings?termId=term1'), expect.objectContaining({ credentials: 'include' }));
  });

  it('is hidden from other roles', async () => {
    const fetch = renderApp('advisor');
    const navigation = await screen.findByRole('navigation', { name: 'Main navigation' });
    expect(within(navigation).queryByRole('link', { name: 'Course offerings' })).not.toBeInTheDocument();
    expect(offeringCalls(fetch)).toHaveLength(0);
  });

  it('shows the reasons the server gives for refusing to publish', async () => {
    const fetch = renderApp('admin', '/course-offerings', fakeServer({
      'PATCH /publish': () => json(409, { message: 'Some offerings cannot be published yet', errors: ['CSEN 301: add at least one slot first'] }),
    }));
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Select CSEN 301' }));
    fireEvent.click(screen.getByRole('button', { name: 'Publish selected (1)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm publication' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Some offerings cannot be published yet');
    expect(alert).toHaveTextContent('CSEN 301: add at least one slot first');
    expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({ termId: 'term1', publish: true, offeringIds: ['offering1'] });
  });

  it('creates an offering and opens it', async () => {
    const created = { ...offering, _id: 'offering2', courseId: { _id: 'course2', code: 'MATH 103', name: 'Mathematics I', creditHours: 6 }, slots: [] };
    const fetch = renderApp('admin', '/course-offerings', fakeServer({
      'POST ': () => json(201, created),
      'GET /offering2': () => json(200, created),
    }));
    fireEvent.click(await screen.findByRole('link', { name: 'New offering' }));
    const picker = await screen.findByLabelText('Course');
    await waitFor(() => expect(picker).not.toBeDisabled());
    fireEvent.change(picker, { target: { value: 'course2' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Dr. Nada Hassan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create draft offering' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'MATH 103 / Mathematics I' })).toBeInTheDocument();
    const createCall = fetch.mock.calls.find(([, options]) => options?.method === 'POST');
    expect(JSON.parse(createCall[1].body)).toEqual({
      courseId: 'course2', termId: 'term1', instructorIds: ['instructor1'], eligibleGroups: [{ major: 'DMET', semester: 1 }],
    });
  });

  it('shows the server message when a slot in use cannot be deleted', async () => {
    renderApp('admin', '/course-offerings/offering1?tab=tutorials', fakeServer({
      'DELETE /offering1/slots/slot1': () => json(409, { message: 'This slot is in use, so it cannot be deleted yet', errors: ['1 slot(s) have assigned students'] }),
    }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Tutorial group 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete group' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This slot is in use, so it cannot be deleted yet');
    expect(screen.getByText(/C7\.02/)).toBeInTheDocument();
  });

  it('adds a tutorial with its lecture group and two weekly sessions', async () => {
    const fetch = renderApp('admin', '/course-offerings/offering1?tab=tutorials', fakeServer({
      'GET /offering1': () => json(200, { ...offering, slots: [slot, { ...slot, _id: 'lecture1', type: 'Lecture', lectureGroup: null, sessions: [{ day: 'Monday', startTime: '08:15', endTime: '09:45', room: 'C7.02' }] }] }),
      'POST /offering1/slots': () => json(201, offering),
    }));
    fireEvent.click(await screen.findByRole('link', { name: 'Add tutorial group' }));
    const form = await screen.findByRole('form', { name: 'Create tutorial group' });
    fireEvent.change(within(form).getByLabelText('Tutorial group number'), { target: { value: '3' } });
    fireEvent.change(within(form).getByLabelText('Maximum capacity'), { target: { value: '25' } });
    fireEvent.change(within(form).getByLabelText('Parent lecture group (required)'), { target: { value: '1' } });
    fireEvent.change(within(form).getByLabelText('Start time'), { target: { value: '08:15' } });
    fireEvent.change(within(form).getByLabelText('End time'), { target: { value: '09:45' } });
    fireEvent.change(within(form).getByLabelText('Room'), { target: { value: ' C7.03 ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add tutorial session' }));
    fireEvent.change(within(form).getAllByLabelText('Day')[1], { target: { value: 'Wednesday' } });
    fireEvent.change(within(form).getAllByLabelText('Start time')[1], { target: { value: '08:15' } });
    fireEvent.change(within(form).getAllByLabelText('End time')[1], { target: { value: '09:45' } });
    fireEvent.change(within(form).getAllByLabelText('Room')[1], { target: { value: 'C7.04' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }));

    await screen.findByText('Tutorial group 3 added.');
    const addCall = fetch.mock.calls.find(([url, options]) => url.endsWith('/offering1/slots') && options?.method === 'POST');
    expect(JSON.parse(addCall[1].body)).toEqual({
      type: 'Tutorial', groupNumber: 3, lectureGroup: 1, maxCapacity: 25,
      sessions: [
        { day: 'Saturday', startTime: '08:15', endTime: '09:45', room: 'C7.03' },
        { day: 'Wednesday', startTime: '08:15', endTime: '09:45', room: 'C7.04' },
      ],
    });
  });
});

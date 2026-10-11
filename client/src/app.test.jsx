import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from './app.jsx';
import { AuthProvider } from './context/auth-context.jsx';

const term = { _id: 'term1', season: 'Winter', academicYear: '2026/2027' };
const course = { _id: 'course1', code: 'CSEN 301', name: 'Data Structures and Algorithms', creditHours: 6 };
const instructor = { _id: 'instructor1', fullName: 'Dr. Nada Hassan', email: 'nada.hassan@guc.edu.eg' };
const slot = {
  _id: 'slot1', offeringId: 'offering1', type: 'Tutorial', groupNumber: 1, day: 'Monday',
  startTime: '10:00', endTime: '11:30', room: 'C7.02', maxCapacity: 25, assignedCount: 25, remainingCapacity: 0,
};
const offering = {
  _id: 'offering1', courseId: course, termId: term, instructorIds: [instructor],
  eligibleGroups: [{ major: 'CS', semester: 3 }], isPublished: false, slots: [slot],
};

const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

// A small stand-in for the server: answers the calls the pages make and records them.
function fakeServer(overrides = {}) {
  const routes = {
    'GET /options': () => json(200, { terms: [term], courses: [course, { _id: 'course2', code: 'MATH 103', name: 'Mathematics I', creditHours: 6 }], instructors: [instructor] }),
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
  render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
  return fetch;
}

const offeringCalls = (fetch) => fetch.mock.calls.filter(([url]) => url.includes('/api/course-offerings'));

describe('Course offerings', () => {
  beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));

  it('appears in the Administrator sidebar and lists the term offerings from the server', async () => {
    const fetch = renderApp('admin');
    const navigation = await screen.findByRole('navigation', { name: 'Main navigation' });
    expect(within(navigation).getByRole('link', { name: 'Course offerings' })).toHaveAttribute('href', '/course-offerings');
    expect(await screen.findByRole('link', { name: 'CSEN 301' })).toHaveAttribute('href', '/course-offerings/offering1');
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
    fireEvent.click(await screen.findByRole('button', { name: 'New offering' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Dr. Nada Hassan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create offering' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'MATH 103 / Mathematics I' })).toBeInTheDocument();
    const createCall = fetch.mock.calls.find(([, options]) => options?.method === 'POST');
    expect(JSON.parse(createCall[1].body)).toEqual({
      courseId: 'course2', termId: 'term1', instructorIds: ['instructor1'], eligibleGroups: [{ major: 'CS', semester: 1 }], slots: [],
    });
  });

  it('shows the server message when a slot in use cannot be deleted', async () => {
    renderApp('admin', '/course-offerings/offering1', fakeServer({
      'DELETE /offering1/slots/slot1': () => json(409, { message: 'This slot is in use, so it cannot be deleted yet', errors: ['1 slot(s) have assigned students'] }),
    }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Tutorial group 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('This slot is in use, so it cannot be deleted yet');
    expect(screen.getByRole('cell', { name: 'C7.02' })).toBeInTheDocument();
  });
});

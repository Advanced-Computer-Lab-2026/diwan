import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Mona Coordinator', email: 'mona@guc.edu.eg' };
const session = (day, startTime, endTime, room) => [{ day, startTime, endTime, room }];
const lecture1 = { _id: 'l1', type: 'Lecture', groupNumber: 1, lectureGroup: null, sessions: session('Saturday', '08:15', '09:45', 'H1') };
const lecture2 = { _id: 'l2', type: 'Lecture', groupNumber: 2, lectureGroup: null, sessions: session('Sunday', '08:15', '09:45', 'H2') };
const tutorial = { _id: 't1', type: 'Tutorial', groupNumber: 1, lectureGroup: 1, sessions: session('Sunday', '08:15', '09:45', 'C7.01') };
const offering = { _id: 'offering1', courseId: { _id: 'c1', code: 'CSEN 501', name: 'Databases' }, slots: [lecture1, lecture2, tutorial] };

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Sprint 1 feedback: Coordinators pair tutorials and labs with lecture groups
describe('lecture pairing', () => {
  it('lists the offerings of the chosen term', async () => {
    mockApi(coordinator, {
      'GET /api/lecture-pairings/options': () => response({ terms: [{ _id: 'term1', season: 'Winter', academicYear: '2026/2027' }] }),
      'GET /api/lecture-pairings?termId=term1': () => response([offering]),
    });
    mount('/lecture-pairings');
    expect(await screen.findByText('Databases')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Paired')).toBeInTheDocument();
  });

  it('warns before saving a clashing pairing, then saves it', async () => {
    const saved = { ...offering, slots: [lecture1, lecture2, { ...tutorial, lectureGroup: 2 }] };
    const fetch = mockApi(coordinator, {
      'GET /api/lecture-pairings/offering1': () => response(offering),
      'PATCH /api/lecture-pairings/offering1/slots/t1': () => response(saved),
    });
    mount('/lecture-pairings/offering1');
    fireEvent.change(await screen.findByLabelText('Lecture group for Tutorial group 1'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save pairing for Tutorial group 1' }));
    expect(await screen.findByRole('heading', { name: 'Save a pairing with a time conflict?' })).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: 'Save pairing' }).at(-1));
    expect(await screen.findByText(/The administrators were notified about the time conflict/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/lecture-pairings/offering1/slots/t1', expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ lectureGroup: 2 }) }));
  });

  it('denies students', async () => {
    mockApi({ ...coordinator, role: 'student', studentType: 'Normal', studentId: '64-1' });
    mount('/lecture-pairings');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });
});

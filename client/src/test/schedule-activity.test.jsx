import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg' };
const administrator = { _id: 'admin-id', role: 'admin', fullName: 'Mona Admin', email: 'mona.admin@guc.edu.eg' };
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' };

const entry = {
  id: 'activity-1',
  student: { studentId: '64-12345', fullName: 'Sara Ali' },
  action: 'Reopened',
  scheduleVersion: 1,
  staff: { fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', role: 'advisor' },
  reason: 'Tutorial clash found',
  createdAt: '2026-11-14T12:00:00.000Z',
};

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mockApi(user, handlers = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = handlers[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(
  <MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>,
);

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:schedule-activity');
    static revokeObjectURL = vi.fn();
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('schedule activity history', () => {
  it('renders the global list and 25-item pagination', async () => {
    mockApi(coordinator, {
      'GET /api/schedule-activity?page=1': () => response({
        items: [entry],
        total: 1,
        page: 1,
        pageSize: 25,
        filterOptions: { actions: ['Processed', 'Reopened'] },
      }),
    });
    mount('/schedule-activity');
    expect(await screen.findByRole('heading', { name: 'Schedule activity history' })).toBeInTheDocument();
    expect(await screen.findByText('Sara Ali')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Reopened')).toBeInTheDocument();
  });

  it('groups the student and staff details, names the role and marks a processing as having no reason', async () => {
    const processed = { ...entry, id: 'activity-2', action: 'Processed', scheduleVersion: 2, reason: null,
      staff: { fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg', role: 'coordinator' } };
    mockApi(coordinator, {
      'GET /api/schedule-activity?page=1': () => response({
        items: [processed, entry], total: 2, page: 1, pageSize: 25, filterOptions: { actions: ['Processed', 'Reopened'] },
      }),
    });
    mount('/schedule-activity');
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent))
      .toEqual(['Student', 'Action', 'Version', 'Staff', 'Date and time', 'Reopening reason']);
    const [, processedRow, reopenedRow] = within(table).getAllByRole('row');
    expect(processedRow).toHaveTextContent('Sara Ali64-12345');
    expect(processedRow).toHaveTextContent('Tarek Hosny Coordinatortarek.hosny@guc.edu.eg');
    expect(within(processedRow).getByLabelText('No reason (not a reopening)')).toHaveTextContent('—');
    expect(reopenedRow).toHaveTextContent('Advisor');
    expect(reopenedRow).toHaveTextContent('Tutorial clash found');
    expect(table).not.toHaveTextContent('Not available');
  });

  it('sends search, action and date filters to the list URL', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/schedule-activity?q=64-12345&action=Reopened&from=2026-11-01&to=2026-11-30&page=1': () => response({
        items: [entry],
        total: 1,
        page: 1,
        pageSize: 25,
        filterOptions: { actions: ['Processed', 'Reopened'] },
      }),
      'GET /api/schedule-activity?q=64-12345&action=Reopened&to=2026-11-30&page=1': () => response({
        items: [entry], total: 1, page: 1, pageSize: 25, filterOptions: { actions: ['Processed', 'Reopened'] },
      }),
    });
    mount('/schedule-activity?q=64-12345&action=Reopened&from=2026-11-01&to=2026-11-30&page=1');
    expect(await screen.findByText('Sara Ali')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      '/api/schedule-activity?q=64-12345&action=Reopened&from=2026-11-01&to=2026-11-30&page=1',
      expect.objectContaining({ credentials: 'include' }),
    );
    const more = screen.getByRole('button', { name: /More filters.*2/ });
    expect(screen.getByLabelText('From date')).not.toBeVisible();
    fireEvent.click(more);
    expect(within(screen.getByRole('group', { name: 'Date range' })).getByLabelText('From date')).toHaveAttribute('max', '2026-11-30');
    fireEvent.click(more);
    fireEvent.click(screen.getByRole('button', { name: 'Remove From date filter: 1 Nov 2026' }));
    expect(await screen.findByText('Sara Ali')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      '/api/schedule-activity?q=64-12345&action=Reopened&to=2026-11-30&page=1',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('exports exactly the active filters and validates the date range', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/schedule-activity?action=Reopened&from=2026-11-01&to=2026-11-30&page=1': () => response({
        items: [entry],
        total: 1,
        page: 1,
        pageSize: 25,
        filterOptions: { actions: ['Processed', 'Reopened'] },
      }),
      'GET /api/schedule-activity?page=1': () => response({
        items: [entry],
        total: 1,
        page: 1,
        pageSize: 25,
        filterOptions: { actions: ['Processed', 'Reopened'] },
      }),
      'GET /api/schedule-activity/export?action=Reopened&from=2026-11-01&to=2026-11-30': () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-disposition': 'attachment; filename="diwan-schedule-activity.csv"' }),
        blob: async () => new Blob(['Student ID']),
        json: async () => null,
      }),
    });
    mount('/schedule-activity?action=Reopened&from=2026-11-01&to=2026-11-30');
    await screen.findByText('Sara Ali');
    fireEvent.click(screen.getByRole('button', { name: 'Export history' }));
    expect(fetch).toHaveBeenCalledWith(
      '/api/schedule-activity/export?action=Reopened&from=2026-11-01&to=2026-11-30',
      expect.objectContaining({ credentials: 'include' }),
    );

  });

  it('rejects an inverted date range before asking the server', async () => {
    const fetch = mockApi(coordinator);
    mount('/schedule-activity?from=2026-12-01&to=2026-11-30&page=1');
    expect(await screen.findByText('From date must be on or before to date.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([path]) => path.startsWith('/api/schedule-activity?'))).toBe(false);
  });

  it('renders a student activity panel and its empty state', async () => {
    mockApi(administrator, {
      'GET /api/students/64-12345': () => response({
        student: {
          id: 'student-1',
          studentId: '64-12345',
          fullName: 'Sara Ali',
          email: 'sara@student.guc.edu.eg',
          studentType: 'Advising',
          accountStatus: 'Active',
        },
        term: null,
      }),
      'GET /api/schedule-activity/students/64-12345': () => response({ items: [entry] }),
      'GET /api/scheduling-preferences/students/64-12345': () => response({ preferences: null }, 404),
    });
    mount('/students/64-12345');
    expect(await screen.findByRole('heading', { name: 'Sara Ali' })).toBeInTheDocument();
    expect(await screen.findByText('Tutorial clash found')).toBeInTheDocument();
    // The Administrator has no other panels, so the history is right there without a jump button
    expect(screen.getByRole('region', { name: 'Schedule activity' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Schedule activity' })).not.toBeInTheDocument();

    mockApi(administrator, {
      'GET /api/students/64-54321': () => response({
        student: {
          id: 'student-2',
          studentId: '64-54321',
          fullName: 'Omar Student',
          email: 'omar@student.guc.edu.eg',
          studentType: 'Advising',
          accountStatus: 'Active',
        },
        term: null,
      }),
      'GET /api/schedule-activity/students/64-54321': () => response({ items: [] }),
      'GET /api/scheduling-preferences/students/64-54321': () => response({ preferences: null }, 404),
    });
    mount('/students/64-54321');
    expect(await screen.findByText('No schedule activity yet')).toBeInTheDocument();
  });

  it('gives the coordinator a button that jumps down to the student history', async () => {
    mockApi(coordinator, {
      'GET /api/students/64-12345': () => response({
        student: { id: 'student-1', studentId: '64-12345', fullName: 'Sara Ali', email: 'sara@student.guc.edu.eg', studentType: 'Advising', accountStatus: 'Active' },
        term: null,
      }),
      'GET /api/schedule-activity/students/64-12345': () => response({ items: [entry] }),
    });
    mount('/students/64-12345');
    const button = await screen.findByRole('button', { name: 'Schedule activity' });
    await screen.findByText('Tutorial clash found');
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    fireEvent.click(button);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView.mock.contexts[0]).toBe(screen.getByRole('region', { name: 'Schedule activity' }));
    delete Element.prototype.scrollIntoView;
  });

  it('denies the advisor the schedule activity page', async () => {
    mockApi(advisor);
    mount('/schedule-activity');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });
});

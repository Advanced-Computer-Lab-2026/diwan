import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';
import { getNavigation } from '../config/navigation.js';
import { BELL_REQUEST, pageCalls } from './shell-requests.js';

const student = { _id: 'student-id', role: 'student', studentType: 'Advising', studentId: '64-19017', fullName: 'Ziad Fouad', email: 'ziad.fouad@student.guc.edu.eg' };
const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Test Coordinator', email: 'coordinator@guc.edu.eg' };
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true };

const rania = { id: 'rania', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true };
const spring = { id: 'spring', season: 'Spring', academicYear: '2026/2027' };
const winter = { id: 'winter', season: 'Winter', academicYear: '2026/2027' };
const rated = { id: 'feedback-1', rating: 4, comment: 'Helpful and quick.', term: winter, createdAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-02T10:00:00.000Z' };
const item = (overrides = {}) => ({ term: spring, scheduleStatus: 'Processed', canRate: true, blocker: null, advisor: rania, feedback: null, ...overrides });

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

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
const callsTo = (fetch, method, path) => pageCalls(fetch).filter(([url, init = {}]) => url === path && (init.method ?? 'GET') === method);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Sprint 3: advising feedback
describe('rating the advising as an advising student', () => {
  it('asks for stars first, then saves the rating and comment', async () => {
    let data = { advisor: rania, items: [item()] };
    let sent = null;
    const fetch = mockApi(student, {
      'GET /api/advising-feedback/me': () => response(data),
      'POST /api/advising-feedback/me': (init) => {
        sent = JSON.parse(init.body);
        data = { advisor: rania, items: [item({ feedback: { ...rated, term: spring, rating: 5, comment: 'Great.' } })] };
        return response({ feedback: data.items[0].feedback }, 201);
      },
    });
    mount('/my-advising-feedback');
    const form = await screen.findByRole('form', { name: 'Rate the advising for Spring 2026/2027' });
    expect(within(form).getByRole('group', { name: 'How was the advising from Rania Fouad?' })).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: 'Submit rating' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Choose from 1 to 5 stars.');
    expect(callsTo(fetch, 'POST', '/api/advising-feedback/me')).toHaveLength(0);

    fireEvent.click(within(form).getByRole('radio', { name: '5 stars, Excellent' }));
    expect(within(form).getByText('5 / 5, Excellent')).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('Comment (optional)'), { target: { value: '  Great.  ' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Submit rating' }));
    expect(await screen.findByText('Thank you. Your rating for Spring 2026/2027 was saved. You can change it while your schedule stays processed.')).toBeInTheDocument();
    expect(sent).toEqual({ termId: 'spring', rating: 5, comment: 'Great.' });
    expect(await screen.findByRole('img', { name: 'You rated 5 out of 5 stars' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit rating' })).toBeInTheDocument();
  });

  it('edits an existing rating and shows the server message when saving fails', async () => {
    const fetch = mockApi(student, {
      'GET /api/advising-feedback/me': () => response({ advisor: rania, items: [item({ term: winter, feedback: rated })] }),
      'PATCH /api/advising-feedback/me/feedback-1': () => response({ message: 'Your schedule was reopened. You can change your rating once it is processed again.' }, 409),
    });
    mount('/my-advising-feedback');
    expect(await screen.findByText('Helpful and quick.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Edit rating' }));
    const form = screen.getByRole('form', { name: 'Rate the advising for Winter 2026/2027' });
    expect(within(form).getByRole('radio', { name: '4 stars, Very good' })).toBeChecked();
    fireEvent.click(within(form).getByRole('radio', { name: '2 stars, Fair' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Update rating' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('Your schedule was reopened.');
    expect(JSON.parse(callsTo(fetch, 'PATCH', '/api/advising-feedback/me/feedback-1')[0][1].body)).toEqual({ rating: 2, comment: 'Helpful and quick.' });
    fireEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('img', { name: 'You rated 4 out of 5 stars' })).toBeInTheDocument();
  });

  it('explains a paused rating on a reopened schedule, without a form', async () => {
    mockApi(student, {
      'GET /api/advising-feedback/me': () => response({ advisor: rania, items: [item({ term: winter, scheduleStatus: 'Draft', canRate: false, blocker: 'Your schedule was reopened. You can change your rating once it is processed again.', feedback: rated })] }),
    });
    mount('/my-advising-feedback');
    expect(await screen.findByText('Your schedule was reopened. You can change your rating once it is processed again.')).toBeInTheDocument();
    expect(screen.getByText('Helpful and quick.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit rating' })).not.toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('shows an empty state before any schedule is processed', async () => {
    mockApi(student, { 'GET /api/advising-feedback/me': () => response({ advisor: rania, items: [] }) });
    mount('/my-advising-feedback');
    expect(await screen.findByRole('heading', { name: 'No processed schedule yet' })).toBeInTheDocument();
  });

  it('puts the pages in the right sidebars', () => {
    const paths = (role) => getNavigation({ role }).map((entry) => entry.to);
    expect(paths('advising-student')).toContain('/my-advising-feedback');
    expect(paths('normal-student')).not.toContain('/my-advising-feedback');
    expect(paths('coordinator')).toContain('/advising-feedback');
    expect(paths('advisor')).toContain('/received-advising-feedback');
    expect(paths('advisor')).not.toContain('/advising-feedback');
    expect(paths('administrator')).not.toContain('/advising-feedback');
  });
});

describe('advising feedback for staff', () => {
  const row = (advisorRecord, average, count, latestAt = null) => ({ advisor: advisorRecord, average, count, latestAt });

  it('lists every advisor\'s average, filters by term, and opens an advisor', async () => {
    const dina = { id: 'dina', fullName: 'Dina Mansour', email: 'dina.mansour@guc.edu.eg', inAdvisingSystem: true };
    const fetch = mockApi(coordinator, {
      'GET /api/advising-feedback?page=1': () => response({ items: [row(dina, 4.5, 2, '2026-12-05T10:00:00.000Z'), row(rania, null, 0)], total: 2, page: 1, pageSize: 25, filterOptions: { terms: [spring, winter] } }),
      'GET /api/advising-feedback?term=winter&page=1': () => response({ items: [row(dina, 4, 1, '2026-12-05T10:00:00.000Z')], total: 1, page: 1, pageSize: 25, filterOptions: { terms: [spring, winter] } }),
      'GET /api/advising-feedback/advisors/dina?term=winter&page=1': () => response({ advisor: dina, summary: { average: 4, count: 1, latestAt: '2026-12-05T10:00:00.000Z' }, items: [rated], total: 1, page: 1, pageSize: 25, filterOptions: { terms: [spring, winter] } }),
    });
    mount('/advising-feedback');
    const table = await screen.findByRole('table', { name: 'Average advising rating per advisor' });
    expect(within(table).getByRole('img', { name: '4.5 out of 5 stars' })).toBeInTheDocument();
    expect(within(table).getByText('No ratings yet')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Term'), { target: { value: 'winter' } });
    expect(await screen.findByText('1 advisor')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('table', { name: 'Average advising rating per advisor' })).getByText('Dina Mansour'));
    expect(await screen.findByRole('heading', { name: 'Feedback for Dina Mansour' })).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Ratings for Dina Mansour' })).getByText('Helpful and quick.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to advising feedback' })).toHaveAttribute('href', '/advising-feedback?term=winter');
    expect(callsTo(fetch, 'GET', '/api/advising-feedback/advisors/dina?term=winter&page=1')).toHaveLength(1);
  });

  it('hides an advisor\'s own feedback until three students rated them', async () => {
    mockApi(advisor, { 'GET /api/advising-feedback/received': () => response({ minimumRatings: 3, visible: false, summary: { average: null, count: 2, latestAt: null }, items: [] }) });
    mount('/received-advising-feedback');
    expect(await screen.findByRole('heading', { name: 'Feedback appears once 3 students have rated you' })).toBeInTheDocument();
    expect(screen.getByText(/2 students have rated you so far. Your feedback appears when 1 more student rates you/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the advisor their average and anonymous comments from three ratings', async () => {
    mockApi(advisor, { 'GET /api/advising-feedback/received': () => response({ minimumRatings: 3, visible: true, summary: { average: 4, count: 3, latestAt: '2026-12-05T10:00:00.000Z' }, items: [rated] }) });
    mount('/received-advising-feedback');
    const table = await screen.findByRole('table', { name: 'Ratings you received' });
    expect(within(table).getByText('Helpful and quick.')).toBeInTheDocument();
    // The summary average and the single 4-star row
    expect(screen.getAllByRole('img', { name: '4 out of 5 stars' })).toHaveLength(2);
  });
});

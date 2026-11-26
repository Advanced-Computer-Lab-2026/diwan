import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Sherif Galal', email: 'sherif.galal@guc.edu.eg', inAdvisingSystem: true };
const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg' };
const student = { _id: 'student-id', role: 'student', studentType: 'Advising', studentId: '61-1234', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' };
const winter = { id: 'term-w', season: 'Winter', academicYear: '2027/2028', termStart: '2027-09-20T00:00:00.000Z', creditHourLimit: 28 };
const spring = { id: 'term-s', season: 'Spring', academicYear: '2027/2028', termStart: '2028-02-10T00:00:00.000Z', creditHourLimit: 28 };
const course = { id: 'course-1', code: 'CSEN 601', name: 'Software Engineering', creditHours: 4, offeringSeasons: ['Winter'], prerequisites: [] };
const draft = {
  id: 'plan-1', status: 'Draft', student: { studentId: '61-1234', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' },
  advisor: { id: 'advisor-id', fullName: 'Sherif Galal', email: 'sherif.galal@guc.edu.eg' },
  entries: [{ course: { id: 'course-1', code: 'CSEN 601', name: 'Software Engineering', creditHours: 4 }, term: winter }],
  submittedAt: null, decidedBy: null, decidedAt: null, responseNote: '', history: [], createdAt: '2026-11-10T10:00:00.000Z', updatedAt: '2026-11-10T10:00:00.000Z',
};
const submitted = { ...draft, status: 'Submitted', submittedAt: '2026-11-11T10:00:00.000Z', history: [{ action: 'Submitted', note: '', at: '2026-11-11T10:00:00.000Z' }] };
const options = (plan = null, issues = []) => ({ options: { student: { studentId: '61-1234', fullName: 'Sara Ali' }, remaining: [course], terms: [winter, spring], exitExamCourseId: null, plan, issues } });

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, requestOptions = {}) => {
    const handler = routes[`${requestOptions.method ?? 'GET'} ${path}`];
    if (handler) return handler(requestOptions);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${requestOptions.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

// The planner's unsaved-changes guard needs a data router
const mount = (path) => {
  const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /></AuthProvider> }], { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
};

const PLANNER = '/students/61-1234/graduation-plan';
const OPTIONS = 'GET /api/graduation-plans/options/61-1234';

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 103-107
describe('graduation plan planner', () => {
  it('saves an unfinished plan as a private draft', async () => {
    let saved = null;
    const fetch = mockApi(advisor, {
      [OPTIONS]: () => response(options(saved)),
      'POST /api/graduation-plans': () => { saved = draft; return response({ plan: draft }, 201); },
    });
    mount(PLANNER);
    expect(await screen.findByText('Software Engineering')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Term for CSEN 601'), { target: { value: 'term-w' } });
    expect(screen.getByText('4 of 28 credit hours')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText(/The draft was saved/)).toBeInTheDocument();
    const [, body] = fetch.mock.calls.find(([path, init]) => path === '/api/graduation-plans' && init.method === 'POST');
    expect(JSON.parse(body.body)).toEqual({ studentId: '61-1234', entries: [{ courseId: 'course-1', termId: 'term-w' }] });
  });

  it('blocks submission while the server reports issues', async () => {
    mockApi(advisor, { [OPTIONS]: () => response(options(draft, [{ message: 'CSEN 602 is not assigned to a term.' }])) });
    mount(PLANNER);
    expect(await screen.findByText('CSEN 602 is not assigned to a term.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit plan' })).toBeDisabled();
  });

  it('links a saved issue to its course and excludes approved exit exams from the live count', async () => {
    const problem = 'CSEN 601 is not offered in Spring.';
    const data = options({ ...draft, entries: [{ course, term: spring }] }, [{ courseId: course.id, termId: spring.id, message: problem }]);
    data.options.remaining.push({ ...course, id: 'exit-course', code: 'CSEN 602' });
    data.options.exitExamCourseId = 'exit-course';
    mockApi(advisor, { [OPTIONS]: () => response(data) });
    mount(PLANNER);
    const picker = await screen.findByLabelText('Term for CSEN 601');
    expect(picker).toHaveAccessibleDescription(problem);
    expect(screen.getByText('All required courses have a term')).toBeVisible();
    fireEvent.change(picker, { target: { value: '' } });
    expect(screen.getByText('1 course needs a term')).toBeVisible();
    expect(picker).not.toHaveAccessibleDescription(problem);
    expect(screen.getByRole('button', { name: 'Submit plan' })).toBeDisabled();
  });

  it('drops a saved course that is no longer remaining when the draft is saved', async () => {
    const passedCourse = { id: 'course-old', code: 'CSEN 501', name: 'Passed since', creditHours: 4 };
    const stale = { ...draft, entries: [...draft.entries, { course: passedCourse, term: winter }] };
    const message = 'CSEN 501 is no longer a remaining course. Save the draft to remove it from the plan.';
    const fetch = mockApi(advisor, {
      [OPTIONS]: () => response(options(stale, [{ message }])),
      'PATCH /api/graduation-plans/plan-1': () => response({ plan: draft }),
    });
    mount(PLANNER);
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit plan' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(await screen.findByText(/The draft was saved/)).toBeInTheDocument();
    const [, body] = fetch.mock.calls.find(([path, init]) => path === '/api/graduation-plans/plan-1' && init.method === 'PATCH');
    expect(JSON.parse(body.body)).toEqual({ entries: [{ courseId: 'course-1', termId: 'term-w' }] });
  });

  it('submits a complete draft after confirmation and makes it read-only', async () => {
    let plan = draft;
    const fetch = mockApi(advisor, {
      [OPTIONS]: () => response(options(plan)),
      'PATCH /api/graduation-plans/plan-1/submit': () => { plan = submitted; return response({ plan: submitted }); },
    });
    mount(PLANNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Submit plan' }));
    const dialog = await screen.findByRole('dialog', { name: 'Submit this graduation plan?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Submit plan' }));
    expect(await screen.findByText(/The plan was submitted/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/graduation-plans/plan-1/submit', expect.objectContaining({ method: 'PATCH' }));
    expect(await screen.findByLabelText('Term for CSEN 601')).toBeDisabled();
  });

  it('deletes a draft after confirmation', async () => {
    let plan = draft;
    mockApi(advisor, {
      [OPTIONS]: () => response(options(plan)),
      'DELETE /api/graduation-plans/plan-1': () => { plan = null; return response({ message: 'The graduation plan was deleted' }); },
    });
    mount(PLANNER);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete draft' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this draft?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete draft' }));
    expect(await screen.findByText(/The draft was deleted/)).toBeInTheDocument();
  });
});

// Req 110-114
describe('submitted graduation plans', () => {
  it('lists submitted plans for the Coordinator with advisor and date filters', async () => {
    mockApi(coordinator, {
      'GET /api/graduation-plans?page=1': () => response({ items: [submitted], total: 1, page: 1, pageSize: 25, filterOptions: { advisor: [{ value: '', label: 'All advisors' }, { value: 'advisor-id', label: 'Sherif Galal' }] } }),
    });
    mount('/graduation-plans');
    expect(await screen.findByText('Sara Ali')).toBeInTheDocument();
    // "Submitted" is also a column header, so look for the badge among several matches
    expect(within(screen.getByRole('table')).getAllByText('Submitted').length).toBeGreaterThan(1);
    expect(within(screen.getByRole('table')).getByText('sherif.galal@guc.edu.eg')).toBeInTheDocument();
    expect(screen.getByLabelText('Advisor')).toBeInTheDocument();
    expect(screen.getByLabelText('Submitted from')).not.toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'More filters' }));
    expect(within(screen.getByRole('group', { name: 'Submission dates' })).getByLabelText('Submitted from')).toBeVisible();
  });

  it('accepts a submitted plan with a note', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/graduation-plans/plan-1': () => response({ plan: submitted }),
      'PATCH /api/graduation-plans/plan-1/decision': () => response({ plan: { ...submitted, status: 'Accepted' } }),
    });
    mount('/graduation-plans/plan-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Accept plan' }));
    const dialog = await screen.findByRole('dialog', { name: 'Accept this graduation plan?' });
    fireEvent.change(within(dialog).getByLabelText('Response note (required)'), { target: { value: 'Feasible within a year.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Accept plan' }));
    expect(await screen.findByText(/The plan was accepted/)).toBeInTheDocument();
    const [, init] = fetch.mock.calls.find(([path]) => path === '/api/graduation-plans/plan-1/decision');
    expect(JSON.parse(init.body)).toEqual({ decision: 'Accepted', responseNote: 'Feasible within a year.' });
  });

  it('shows the student an empty state until a plan is accepted', async () => {
    mockApi(student, { 'GET /api/graduation-plans/me': () => response({ message: 'You do not have an accepted graduation plan yet' }, 404) });
    mount('/my-graduation-plan');
    expect(await screen.findByText('No graduation plan yet')).toBeInTheDocument();
  });

  it('shows the student their accepted plan by term', async () => {
    mockApi(student, { 'GET /api/graduation-plans/me': () => response({ plan: { ...submitted, status: 'Accepted' } }) });
    mount('/my-graduation-plan');
    expect(await screen.findByRole('heading', { name: /Winter 2027\/2028/ })).toBeInTheDocument();
    expect(screen.getByText('Software Engineering')).toBeInTheDocument();
  });

  it('denies the planner to coordinators', async () => {
    mockApi(coordinator);
    mount(PLANNER);
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });
});

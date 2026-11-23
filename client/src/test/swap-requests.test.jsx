import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const student = { _id: 'student-id', role: 'student', studentType: 'Normal', fullName: 'Ziad Hesham', email: 'ziad.hesham@student.guc.edu.eg', studentId: '64-10458' };
const group = (tutorialGroup) => ({ id: `group-${tutorialGroup}`, major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup });
const scheduleFor = (n) => ({
  courses: [
    { code: 'CSEN 501', name: 'Databases I', creditHours: 4, groups: [
      { type: 'Lecture', groupNumber: 1, sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H14' }] },
      { type: 'Tutorial', groupNumber: n, sessions: [{ day: 'Tuesday', startTime: '11:45', endTime: '13:15', room: `C6.20${n}` }] },
    ] },
    { code: 'MATH 501', name: 'Discrete Math', creditHours: 4, groups: [
      { type: 'Lecture', groupNumber: 1, sessions: [{ day: 'Saturday', startTime: '08:15', endTime: '09:45', room: 'H13' }] },
    ] },
  ],
  calendar: [
    { day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H14', type: 'Lecture', groupNumber: 1, code: 'CSEN 501', name: 'Databases I' },
    { day: 'Tuesday', startTime: '11:45', endTime: '13:15', room: `C6.20${n}`, type: 'Tutorial', groupNumber: n, code: 'CSEN 501', name: 'Databases I' },
  ],
  daysOff: ['Monday', 'Wednesday', 'Thursday'],
  totalCreditHours: 8,
});
const eligible = {
  term: { id: 'term-1', season: 'Winter', academicYear: '2026/2027' },
  currentGroup: { major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup: 1 },
  currentSchedule: scheduleFor(1),
  swapDeadline: '2026-11-29T00:00:00.000Z',
  swapOpen: true,
  groups: [{ ...group(2), ...scheduleFor(2) }, { ...group(3), ...scheduleFor(3) }],
};
const openRequest = {
  id: 'request-1', status: 'Open', submittedByYou: true, term: eligible.term, currentGroup: group(1), desiredGroups: [group(2)],
  completedGroup: null, createdAt: '2026-11-10T10:00:00.000Z', completedAt: null, closedAt: null,
};
const offered = { id: 'request-2', status: 'Open', currentGroup: { ...group(2), ...scheduleFor(2) }, desiredGroups: [group(1)], createdAt: '2026-11-11T10:00:00.000Z' };

// Row actions in the "Groups you can swap into" table
const groupName = (tutorialGroup) => `CS semester 5, Group 1 · Tutorial ${tutorialGroup}`;
const addGroup = (tutorialGroup) => fireEvent.click(screen.getAllByRole('button', { name: `Add ${groupName(tutorialGroup)}` })[0]);
const previewGroup = (tutorialGroup) => fireEvent.click(screen.getByRole('button', { name: `Preview ${groupName(tutorialGroup)}` }));

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// routes: { 'GET /api/...': (options) => response(...) }; the three swap lists default to the data given
function mockApi(user, { eligibleData = eligible, openItems = [], myItems = [], routes = {} } = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/swaps/eligible-groups') return response(eligibleData);
    if (path === '/api/swaps/open') return response({ items: openItems });
    if (path === '/api/swaps/me') return response({ items: myItems });
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);
const callsTo = (fetch, path) => fetch.mock.calls.filter(([url]) => url === path).length;
const confirmIn = (name) => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  delete Element.prototype.scrollIntoView;
});

// Req 34-39: the summary at the top of the one swaps page
describe('swap status summary', () => {
  it('shows the group, deadline, own request and how many requests wait', async () => {
    mockApi(student, { openItems: [offered], myItems: [openRequest] });
    mount('/swaps');
    const summary = await screen.findByRole('region', { name: 'Your swap status' });
    expect(summary).toHaveTextContent('CS semester 5, Group 1 · Tutorial 1');
    expect(summary).toHaveTextContent('29 Nov 2026');
    expect(summary).toHaveTextContent('(open, the deadline day counts)');
    expect(summary).toHaveTextContent('Offers your group for CS semester 5, Group 1 · Tutorial 2');
    expect(await within(summary).findByText('1')).toBeInTheDocument();
    // The requests are a tab of the same page, so the summary no longer links to another page
    expect(screen.getByRole('tab', { name: 'Requests for your group (1)' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: 'Request a swap' })).toHaveAttribute('aria-selected', 'true');
  });

  it('withdraws the open request from the summary', async () => {
    const fetch = mockApi(student, {
      myItems: [openRequest],
      routes: { 'PATCH /api/swaps/me/request-1/withdraw': () => response({ swapRequest: { ...openRequest, status: 'Withdrawn' } }) },
    });
    mount('/swaps');
    fireEvent.click(await screen.findByRole('button', { name: 'Withdraw my request' }));
    confirmIn('Withdraw request');
    expect(await screen.findByText(/Your swap request was withdrawn/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/swaps/me/request-1/withdraw', expect.objectContaining({ method: 'PATCH' }));
  });

  it('explains when the student is not in a group yet', async () => {
    mockApi(student, { routes: { 'GET /api/swaps/eligible-groups': () => response({ message: 'You are not in a group for Winter 2026/2027 yet' }, 404) } });
    mount('/swaps');
    expect(await screen.findByText('No group yet')).toBeInTheDocument();
    expect(screen.getByText(/You are not in a group for Winter 2026\/2027 yet/)).toBeInTheDocument();
  });

  it('refreshes every list when the student comes back to the page', async () => {
    const fetch = mockApi(student);
    mount('/swaps');
    await screen.findByRole('region', { name: 'Your swap status' });
    const before = callsTo(fetch, '/api/swaps/open');
    await act(async () => { window.dispatchEvent(new Event('focus')); });
    expect(callsTo(fetch, '/api/swaps/open')).toBeGreaterThan(before);
    // The page keeps showing its data while it refreshes
    expect(screen.getByRole('region', { name: 'Your swap status' })).toBeInTheDocument();
  });

  it('tells the student when Refresh finished updating the lists', async () => {
    const fetch = mockApi(student);
    mount('/swaps');
    await screen.findByRole('region', { name: 'Your swap status' });
    const before = callsTo(fetch, '/api/swaps/open');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    expect(screen.getByRole('button', { name: 'Refreshing...' })).toBeDisabled();
    expect(await screen.findByRole('status')).toHaveTextContent(/Swap lists were refreshed/);
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeEnabled();
    expect(callsTo(fetch, '/api/swaps/open')).toBeGreaterThan(before);
  });
});

// Req 34-35: the Request a swap tab
describe('request a swap', () => {
  it('lists every eligible group with its days off and how many courses change', async () => {
    mockApi(student);
    mount('/swaps');
    const table = await screen.findByRole('table', { name: 'Groups you can swap into' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.querySelector('td').textContent)).toEqual(['Group 1 · Tutorial 2', 'Group 1 · Tutorial 3']);
    expect(rows[0]).toHaveTextContent('Monday, Wednesday, Thursday');
    expect(rows[0]).toHaveTextContent('1 of 2 courses change groups');
    // Nothing is previewed until the student asks
    expect(screen.queryByRole('heading', { name: /^Preview:/ })).not.toBeInTheDocument();
  });

  it('submits only the groups the student adds from the table', async () => {
    const fetch = mockApi(student, { routes: { 'POST /api/swaps/me': () => response({ swapRequest: openRequest }, 201) } });
    mount('/swaps');
    const submit = await screen.findByRole('button', { name: 'Submit request' });
    expect(submit).toBeDisabled();
    addGroup(2);
    addGroup(3);
    const chips = screen.getByRole('list', { name: 'Groups you would accept' });
    expect(within(chips).getAllByRole('listitem').map((item) => item.textContent)).toEqual([groupName(2), groupName(3)]);
    fireEvent.click(submit);
    expect(screen.getByRole('dialog')).toHaveTextContent(`${groupName(2)} or ${groupName(3)}`);
    confirmIn('Submit request');
    expect(await screen.findByText(/Your swap request is open/)).toBeInTheDocument();
    const call = fetch.mock.calls.find(([path, options]) => path === '/api/swaps/me' && options.method === 'POST');
    expect(JSON.parse(call[1].body)).toEqual({ desiredTemplateIds: ['group-2', 'group-3'] });
  });

  it('previews what changes, course by course, for each eligible group', async () => {
    mockApi(student);
    mount('/swaps');
    await screen.findByRole('table', { name: 'Groups you can swap into' });
    previewGroup(2);
    const table = await screen.findByRole('table', { name: 'What changes if you move to CS semester 5, Group 1 · Tutorial 2' });
    expect(within(table).getByText('Leave · Tutorial 1')).toBeInTheDocument();
    expect(within(table).getByText('Join · Tutorial 2')).toBeInTheDocument();
    expect(screen.getByText(/1 of 2 courses change groups\. Your courses and credit hours stay the same/)).toBeInTheDocument();
    const delta = screen.getByRole('table', { name: /groups that change/ });
    expect(within(delta).getByText('CSEN 501')).toBeInTheDocument();
    expect(within(delta).getByText('Lecture 1 · Tutorial 1')).toBeInTheDocument();
    expect(within(delta).getByText('Lecture 1 · Tutorial 2')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Courses and groups' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Show changes only'));
    expect(within(table).queryByText(/^Lecture 1$/)).not.toBeInTheDocument();
    expect(within(table).getByText('Leave · Tutorial 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Preview ${groupName(2)}` })).toHaveTextContent('Selected');
    // The group can be added straight from its preview
    fireEvent.click(within(screen.getByRole('region', { name: /^Preview:/ })).getByRole('button', { name: `Add ${groupName(2)}` }));
    expect(within(screen.getByRole('list', { name: 'Groups you would accept' })).getByText(groupName(2))).toBeInTheDocument();
    previewGroup(3);
    expect(await screen.findByRole('table', { name: 'What changes if you move to CS semester 5, Group 1 · Tutorial 3' })).toBeInTheDocument();
  });

  it('toggles a choice from the table and the chips', async () => {
    mockApi(student);
    mount('/swaps');
    await screen.findByRole('button', { name: 'Submit request' });
    addGroup(2);
    expect(screen.getByRole('button', { name: `Remove ${groupName(2)} from your choices` })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `Remove ${groupName(2)}` }));
    expect(screen.getByText('No groups added yet.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Add ${groupName(2)}` })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Submit request' })).toBeDisabled();
  });

  it('finds groups by tutorial number or day off once the list is long', async () => {
    const many = [2, 3, 4, 5, 6, 7, 8].map((n) => ({ ...group(n), ...scheduleFor(n), daysOff: n === 5 ? ['Saturday', 'Monday'] : ['Monday', 'Wednesday', 'Thursday'] }));
    mockApi(student, { eligibleData: { ...eligible, groups: many } });
    mount('/swaps');
    const table = await screen.findByRole('table', { name: 'Groups you can swap into' });
    expect(within(table).getAllByRole('row')).toHaveLength(8);
    fireEvent.change(screen.getByLabelText('Find a group'), { target: { value: '7' } });
    expect(within(table).getAllByRole('row').slice(1).map((row) => row.querySelector('td').textContent)).toEqual(['Group 1 · Tutorial 7']);
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    fireEvent.change(screen.getByLabelText('Day off'), { target: { value: 'Saturday' } });
    expect(within(screen.getByRole('table', { name: 'Groups you can swap into' })).getAllByRole('row').slice(1).map((row) => row.querySelector('td').textContent)).toEqual(['Group 1 · Tutorial 5']);
    fireEvent.change(screen.getByLabelText('Day off'), { target: { value: 'Tuesday' } });
    expect(screen.getByText('No groups match these filters')).toBeInTheDocument();
  });

  it('turns a refused submit into a clear message and refreshes', async () => {
    const fetch = mockApi(student, { routes: { 'POST /api/swaps/me': () => response({ message: 'The swap deadline has passed' }, 409) } });
    mount('/swaps');
    await screen.findByRole('button', { name: 'Submit request' });
    addGroup(2);
    fireEvent.click(screen.getByRole('button', { name: 'Submit request' }));
    const before = callsTo(fetch, '/api/swaps/eligible-groups');
    confirmIn('Submit request');
    expect(await screen.findByRole('alert')).toHaveTextContent('The swap deadline has passed. The page now shows the latest information.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(callsTo(fetch, '/api/swaps/eligible-groups')).toBeGreaterThan(before);
  });

  it('replaces the form while the student has an open request, but still lists the groups', async () => {
    mockApi(student, { myItems: [openRequest] });
    mount('/swaps');
    expect(await screen.findByText(/You already have an open swap request/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit request' })).not.toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Groups you can swap into' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Add ${groupName(2)}` })).not.toBeInTheDocument();
  });

  it('closes the form after the swap deadline, but still lets the student look at groups (req 34)', async () => {
    mockApi(student, { eligibleData: { ...eligible, swapOpen: false } });
    mount('/swaps');
    expect(await screen.findByText(/has passed, so new swap requests are closed/)).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Your swap status' })).toHaveTextContent('(closed)');
    expect(screen.queryByRole('button', { name: 'Submit request' })).not.toBeInTheDocument();
    previewGroup(2);
    expect(await screen.findByRole('heading', { name: `Weekly schedule of ${groupName(2)}` })).toBeInTheDocument();
  });

  it('has nothing to request when no group has the same courses', async () => {
    mockApi(student, { eligibleData: { ...eligible, groups: [] } });
    mount('/swaps');
    expect(await screen.findByText(/No other published group this term has exactly the same courses/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Submit request' })).not.toBeInTheDocument();
  });
});

// Req 36-37: the Requests for your group tab
describe('requests for your group', () => {
  it('accepts a request after reviewing what changes, without naming the requester', async () => {
    const fetch = mockApi(student, {
      openItems: [offered],
      routes: { 'PATCH /api/swaps/request-2/complete': () => response({ swapRequest: { ...offered, submittedByYou: false, status: 'Completed', completedGroup: group(1) } }) },
    });
    mount('/swaps?tab=open');
    expect(await screen.findByRole('heading', { name: 'If you accept: you move to CS semester 5, Group 1 · Tutorial 2' })).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'What changes if you accept the swap into CS semester 5, Group 1 · Tutorial 2' })).toHaveTextContent('Join · Tutorial 2');
    expect(screen.getByRole('region', { name: 'Requests for your group' })).not.toHaveTextContent(/64-\d|@student/);
    fireEvent.click(screen.getByRole('button', { name: 'Accept swap' }));
    confirmIn('Accept swap');
    expect(await screen.findByText(/The swap is complete. You are now in CS semester 5, Group 1 · Tutorial 2/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/swaps/request-2/complete', expect.objectContaining({ method: 'PATCH' }));
  });

  it('switches between requests to review', async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const other = { ...offered, id: 'request-9', currentGroup: { ...group(3), ...scheduleFor(3) } };
    mockApi(student, { openItems: [offered, other] });
    mount('/swaps?tab=open');
    await screen.findByRole('heading', { name: /you move to CS semester 5, Group 1 · Tutorial 2/ });
    expect(screen.getByRole('button', { name: 'Selected' })).toHaveAttribute('aria-current', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Review' }));
    expect(screen.getByRole('heading', { name: /you move to CS semester 5, Group 1 · Tutorial 3/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Schedule offered: CS semester 5, Group 1 · Tutorial 3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Selected' })).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: 'Review' })).toBeInTheDocument();
    await act(async () => { await new Promise((resolve) => requestAnimationFrame(resolve)); });
    expect(scrollIntoView).toHaveBeenCalled();
    delete Element.prototype.scrollIntoView;
  });

  it('blocks accepting while the student has an open request of their own', async () => {
    mockApi(student, { openItems: [offered], myItems: [openRequest] });
    mount('/swaps?tab=open');
    expect(await screen.findByText(/you cannot accept another one yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept swap' })).toBeDisabled();
  });

  it('explains a request that another student already took', async () => {
    mockApi(student, {
      openItems: [offered],
      routes: { 'PATCH /api/swaps/request-2/complete': () => response({ message: 'This swap request was already completed, so it is closed' }, 409) },
    });
    mount('/swaps?tab=open');
    fireEvent.click(await screen.findByRole('button', { name: 'Accept swap' }));
    confirmIn('Accept swap');
    expect(await screen.findByRole('alert')).toHaveTextContent('This swap request was already completed, so it is closed. The page now shows the latest information.');
  });

  it('shows an empty state when nobody asked for the group', async () => {
    mockApi(student);
    mount('/swaps?tab=open');
    expect(await screen.findByText('No swap requests for your group yet')).toBeInTheDocument();
  });

  it('opens on the requests tab with a count, under one swap status', async () => {
    mockApi(student, { openItems: [offered] });
    mount('/swaps?tab=open');
    expect(await screen.findByRole('tab', { name: 'Requests for your group (1)' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Request a swap' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getAllByRole('region', { name: 'Your swap status' })).toHaveLength(1);
  });

  it('sends old swap-requests links to the matching tab', async () => {
    mockApi(student, { myItems: [openRequest] });
    mount('/swap-requests?tab=mine');
    expect(await screen.findByRole('tab', { name: 'My requests' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('heading', { name: 'Schedule swaps', level: 1 })).toBeInTheDocument();
  });

  it('switches to my requests from the tabs', async () => {
    mockApi(student, { myItems: [openRequest] });
    mount('/swaps?tab=open');
    fireEvent.click(await screen.findByRole('tab', { name: 'My requests' }));
    expect(await screen.findByRole('table', { name: 'My swap requests' })).toBeInTheDocument();
  });
});

// Req 38-39: the My requests tab
describe('my requests', () => {
  it('shows every status in plain words and only lets the owner withdraw an open request', async () => {
    const items = [
      openRequest,
      { ...openRequest, id: 'r-withdrawn', status: 'Withdrawn' },
      { ...openRequest, id: 'r-expired', status: 'Expired' },
      { ...openRequest, id: 'r-mine-done', status: 'Completed', completedGroup: group(2) },
      { ...openRequest, id: 'r-accepted', status: 'Completed', submittedByYou: false, currentGroup: group(2), completedGroup: group(1) },
    ];
    mockApi(student, { myItems: items });
    mount('/swaps?tab=mine');
    const table = await screen.findByRole('table', { name: 'My swap requests' });
    for (const status of ['Open', 'Withdrawn', 'Expired']) expect(within(table).getByText(status)).toBeInTheDocument();
    expect(within(table).getAllByText('Completed')).toHaveLength(2);
    expect(within(table).getByText('Waiting for a student to accept')).toBeInTheDocument();
    expect(within(table).getByText('You cancelled it')).toBeInTheDocument();
    expect(within(table).getByText('The deadline passed before anyone accepted')).toBeInTheDocument();
    expect(within(table).getByText('You accepted')).toBeInTheDocument();
    expect(within(table).getByText('You left CS semester 5, Group 1 · Tutorial 1')).toBeInTheDocument();
    expect(within(table).getAllByRole('button', { name: 'Withdraw request' })).toHaveLength(1);
  });

  it('explains a withdraw on a request another student completed meanwhile', async () => {
    const fetch = mockApi(student, {
      myItems: [openRequest],
      routes: { 'PATCH /api/swaps/me/request-1/withdraw': () => response({ message: 'This swap request was already completed, so it is closed' }, 409) },
    });
    mount('/swaps?tab=mine');
    fireEvent.click(await within(await screen.findByRole('table')).findByRole('button', { name: 'Withdraw request' }));
    const before = callsTo(fetch, '/api/swaps/me');
    confirmIn('Withdraw request');
    expect(await screen.findByRole('alert')).toHaveTextContent('This swap request was already completed, so it is closed. The page now shows the latest information.');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(callsTo(fetch, '/api/swaps/me')).toBeGreaterThan(before);
  });

  it('shows an empty state with no requests', async () => {
    mockApi(student);
    mount('/swaps?tab=mine');
    expect(await screen.findByText('No swap requests yet')).toBeInTheDocument();
  });

  it('shows a load error with a retry', async () => {
    mockApi(student, { routes: { 'GET /api/swaps/me': () => response({ message: 'Something went wrong. Please try again.' }, 500) } });
    mount('/swaps?tab=mine');
    expect(await screen.findByText('We could not load this page')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('swap access', () => {
  it('denies advising students both swap pages', async () => {
    mockApi({ ...student, studentType: 'Advising' });
    const { unmount } = mount('/swaps');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
    unmount();
    mount('/swaps?tab=open');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });

  it('lists one swap page in the sidebar for normal students only', async () => {
    mockApi(student);
    const { unmount } = mount('/');
    expect(await screen.findByRole('link', { name: 'Schedule swaps' })).toHaveAttribute('href', '/swaps');
    expect(screen.queryByRole('link', { name: 'Swap requests' })).not.toBeInTheDocument();
    unmount();
    mockApi({ ...student, studentType: 'Advising' });
    mount('/');
    expect(await screen.findByRole('link', { name: 'Overview' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Schedule swaps' })).not.toBeInTheDocument();
  });
});

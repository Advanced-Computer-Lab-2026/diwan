import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CourseOfferingsPage from '../pages/course-offerings-page.jsx';

const auth = vi.hoisted(() => ({ user: { id: 'admin1', role: 'administrator' } }));
vi.mock('../context/auth-context.jsx', () => ({ useAuth: () => auth }));

// Terms come newest first, like GET /options
const target = { _id: 'term3', season: 'Winter', academicYear: '2026/2027', termStart: '2026-10-01T00:00:00.000Z' };
const spring = { _id: 'term2', season: 'Spring', academicYear: '2025/2026', termStart: '2026-02-01T00:00:00.000Z' };
const winter = { _id: 'term1', season: 'Winter', academicYear: '2025/2026', termStart: '2025-10-01T00:00:00.000Z' };
const course = { _id: 'course1', code: 'CSEN 301', name: 'Data Structures', lectureHours: 2, tutorialHours: 2, labHours: 0, offeringSeasons: ['Winter'] };
const copied = { _id: 'copy1', courseId: course, termId: target, instructorIds: [], eligibleGroups: [{ major: 'CS', semester: 3 }], isPublished: false, slots: [], publicationReadiness: { ready: false, blockers: [] } };
const json = (status, body) => Promise.resolve({ ok: status < 400, status, json: async () => body });

function workspace(path, overrides = {}) {
  let offerings = [];
  const routes = {
    'GET /options': () => json(200, { terms: [target, spring, winter], courses: [course], instructors: [] }),
    'GET ?termId=term3': () => json(200, offerings),
    'GET ?termId=term1': () => json(200, []),
    'POST /duplicate': () => {
      offerings = [copied];
      return json(201, {
        message: '1 offering(s) copied to Winter 2026/2027 as drafts, 1 skipped',
        created: [{ id: 'copy1', code: 'CSEN 301' }],
        skipped: [{ code: 'CSEN 402', reason: 'Not offered in Winter' }],
        conflicts: [{ code: 'CSEN 301', type: 'Room', message: 'Lecture group 1 (Sunday 08:15-09:45, room H12) clashes with MATH 103 Lecture group 1' }],
      });
    },
    ...overrides,
  };
  const fetch = vi.fn((url, options = {}) => {
    const key = `${options.method ?? 'GET'} ${url.replace('/api/course-offerings', '')}`;
    return routes[key]?.(options) ?? json(404, { message: `No mock route: ${key}` });
  });
  vi.stubGlobal('fetch', fetch);
  const router = createMemoryRouter([{ path: '/course-offerings', element: <CourseOfferingsPage /> }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return { fetch };
}
const posts = (fetch) => fetch.mock.calls.filter(([, options]) => options.method === 'POST');

beforeEach(() => { auth.user = { id: 'admin1', role: 'administrator' }; });
afterEach(() => vi.unstubAllGlobals());

describe('Req 24: duplicate course offerings', () => {
  it('copies a chosen earlier term into the viewed term and shows what was copied, skipped and in conflict', async () => {
    const { fetch } = workspace('/course-offerings?term=term3');
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate offerings' }));
    const dialog = screen.getByRole('dialog', { name: 'Copy offerings into Winter 2026/2027?' });
    const source = within(dialog).getByLabelText('Copy from');
    expect(within(source).getAllByRole('option').map((option) => option.textContent)).toEqual(['Spring 2025/2026', 'Winter 2025/2026']);

    fireEvent.change(source, { target: { value: 'term1' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Copy offerings' }));

    expect(await screen.findByText(/1 offering\(s\) copied to Winter 2026\/2027 as drafts, 1 skipped\. Review the drafts below/)).toHaveAttribute('role', 'status');
    expect(JSON.parse(posts(fetch)[0][1].body)).toEqual({ sourceAcademicYear: '2025/2026', sourceSeason: 'Winter', termId: 'term3' });
    expect(screen.getByRole('heading', { name: 'Conflicts to fix before publishing' })).toBeInTheDocument();
    expect(screen.getByText(/Room: Lecture group 1 \(Sunday 08:15-09:45, room H12\)/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Skipped offerings' })).toBeInTheDocument();
    expect(screen.getByText('Not offered in Winter')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('link', { name: /CSEN 301 Data Structures/ })).toBeInTheDocument());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the dialog open and shows the server message when copying fails', async () => {
    const { fetch } = workspace('/course-offerings?term=term3', {
      'POST /duplicate': () => json(404, { message: 'Spring 2025/2026 has no course offerings to copy', errors: [], details: [] }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate offerings' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Copy offerings' }));

    expect(await within(screen.getByRole('dialog')).findByText('Spring 2025/2026 has no course offerings to copy')).toBeInTheDocument();
    expect(JSON.parse(posts(fetch)[0][1].body)).toEqual({ sourceAcademicYear: '2025/2026', sourceSeason: 'Spring', termId: 'term3' });
    expect(screen.queryByRole('heading', { name: 'Skipped offerings' })).not.toBeInTheDocument();
  });

  it('disables duplication when no earlier term exists', async () => {
    const { fetch } = workspace('/course-offerings?term=term1');
    expect(await screen.findByRole('button', { name: 'Duplicate offerings' })).toBeDisabled();
    expect(posts(fetch)).toHaveLength(0);
  });
});

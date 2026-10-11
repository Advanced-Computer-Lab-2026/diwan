import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, request } from './api.js';
import { normalizeUser, login } from './auth-service.js';
import { canViewAcademicHistory, canViewStudentDetails, canViewStudentDirectory } from './access.js';
import { advisorLabel, cairoTimestamp, getStudents, safeResultsUrl, studentQuery } from './student-service.js';
import { getSchedulingPreferences, getStudentSchedulingPreferences, saveSchedulingPreferences } from './scheduling-preference-service.js';

afterEach(() => vi.unstubAllGlobals());

describe('server account normalization and permissions', () => {
  it.each([
    ['admin', undefined, 'administrator'], ['advisor', undefined, 'advisor'],
    ['coordinator', undefined, 'coordinator'], ['student', 'Normal', 'normal-student'],
    ['student', 'Advising', 'advising-student'],
  ])('normalizes %s %s to %s', (role, studentType, expected) => {
    const user = normalizeUser({ _id: 'account-id', fullName: 'Test Account', email: 'test@example.com', role, studentType, gpa: null, academicStanding: null, advisorId: 'advisor-id' });
    expect(user).toMatchObject({ id: 'account-id', role: expected, backendRole: role, gpa: null, academicStanding: 'Not available', advisor: null });
  });

  it('rejects unknown roles and student types', () => {
    expect(() => normalizeUser({ role: 'administrator' })).toThrow(ApiError);
    expect(() => normalizeUser({ role: 'student', studentType: 'Unknown' })).toThrow(ApiError);
  });

  it('separates general directory access from academic access', () => {
    const admin = { role: 'administrator' };
    expect(canViewStudentDirectory(admin)).toBe(true);
    expect(canViewStudentDetails(admin)).toBe(true);
    expect(canViewAcademicHistory(admin, 'S-1')).toBe(false);
    expect(canViewStudentDetails({ role: 'advisor' })).toBe(true);
    expect(canViewAcademicHistory({ role: 'normal-student', studentId: 'S-1' }, 'S-1')).toBe(false);
    expect(canViewAcademicHistory({ role: 'advising-student', studentId: 'S-1' }, 'S-2')).toBe(false);
    expect(canViewAcademicHistory({ role: 'advising-student', studentId: 'S-1' }, 'S-1')).toBe(true);
  });
});

describe('cookie API requests', () => {
  it('uses the scheduling preference endpoints for self and staff views', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ preferences: { id: null } }) });
    vi.stubGlobal('fetch', fetch);
    await getSchedulingPreferences(null);
    await saveSchedulingPreferences(null, { note: '' });
    await getStudentSchedulingPreferences(null, '64-10001');
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      '/api/scheduling-preferences/me',
      '/api/scheduling-preferences/me',
      '/api/scheduling-preferences/students/64-10001',
    ]);
    expect(fetch.mock.calls[1][1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ note: '' }) });
  });

  it('posts real credentials without storing a fixture session', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ user: { _id: '1', role: 'admin', fullName: 'Test Admin', email: 'admin@example.com' } }) });
    vi.stubGlobal('fetch', fetch);
    expect((await login('admin@example.com', 'secret')).role).toBe('administrator');
    expect(fetch).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({ method: 'POST', credentials: 'include', body: JSON.stringify({ email: 'admin@example.com', password: 'secret' }) }));
  });

  it('sends all single filters, encoded query, pagination, cookies and abort signal', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ message: 'Not permitted' }) });
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    const query = 'q=Name+%26+Email&studentType=Advising&advisor=unassigned&major=undeclared&advisingReason=failedCourses&pendingRequestType=none&currentSemester=3&academicStanding=not-available&workflowStatus=Pending+Approval&blockingStep=not-available&accountStatus=inactive&page=2&ignored=x';
    await expect(getStudents(null, query, { signal: controller.signal })).rejects.toMatchObject({ status: 403, message: 'Not permitted' });
    const [url, options] = fetch.mock.calls[0];
    const sent = new URL(url, 'http://localhost').searchParams;
    expect(sent.get('q')).toBe('Name & Email');
    expect(sent.get('ignored')).toBeNull();
    expect([...sent.keys()]).toHaveLength(12);
    expect(options.credentials).toBe('include');
    expect(options.signal).toBe(controller.signal);
  });

  it('expires sessions on 401 but not failed login, and preserves HTTP status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ message: 'Expired' }) }));
    const listener = vi.fn();
    window.addEventListener('diwan:session-expired', listener);
    try {
      await expect(request('/students')).rejects.toMatchObject({ status: 401 });
      expect(listener).toHaveBeenCalledTimes(1);
      await expect(login('test@example.com', 'bad')).rejects.toMatchObject({ status: 401 });
      expect(listener).toHaveBeenCalledTimes(1);
    } finally { window.removeEventListener('diwan:session-expired', listener); }
  });

  it('ignores an aborted response, including its expired-session signal', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ message: 'Expired' }) }));
    await expect(request('/students', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('directory URLs and missing data', () => {
  it('allows only local, whitelisted student-results URLs', () => {
    expect(safeResultsUrl('/students?q=a%26b&major=CS&page=3&redirect=evil')).toBe('/students?q=a%26b&major=CS&page=3');
    for (const url of ['https://evil.example/students', '//evil.example/students', '/profile', '/students/one', '/students/../profile']) expect(safeResultsUrl(url)).toBe('/students');
    expect(studentQuery(new URLSearchParams('page=-1')).get('page')).toBe('1');
    expect(studentQuery(new URLSearchParams('page=Infinity')).get('page')).toBe('1');
  });

  it('uses explicit Cairo time and distinguishes normal advisors', () => {
    expect(cairoTimestamp('2026-01-01T00:00:00.000Z')).toBe('1 Jan 2026, 02:00 (Africa/Cairo)');
    expect(cairoTimestamp(null)).toBe('Not available');
    expect(advisorLabel({ studentType: 'Normal', advisor: null })).toBe('Not applicable');
    expect(advisorLabel({ studentType: 'Advising', advisor: null })).toBe('Unassigned');
  });
});

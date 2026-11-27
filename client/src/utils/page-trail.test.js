import { describe, expect, it } from 'vitest';
import { backLabelFor, pageTrail, parentOf, safeBackUrl, withBack } from './page-trail.js';

const advisor = { role: 'advisor', fullName: 'Test Advisor' };
const list = '/students?advisor=me&page=2';
const details = `/students/64-1?${new URLSearchParams({ returnTo: list })}`;
const history = withBack(`/academic-history/64-1?${new URLSearchParams({ returnTo: list })}`, details);

describe('page trail', () => {
  it('follows only same-app paths', () => {
    expect(safeBackUrl('/students/64-1?x=1')).toBe('/students/64-1?x=1');
    for (const value of ['https://evil.example/', '//evil.example', '/\\evil', 'students', null, `/${'a'.repeat(5000)}`]) {
      expect(safeBackUrl(value)).toBeNull();
    }
    expect(withBack('/mandatory-courses/64-1', 'https://evil.example/')).toBe('/mandatory-courses/64-1');
  });

  it('keeps the existing query when adding the page the user came from', () => {
    const url = new URL(history, 'https://diwan.invalid');
    expect(url.searchParams.get('returnTo')).toBe(list);
    expect(url.searchParams.get('back')).toBe(details);
  });

  it('goes one level up to the page the user came from', () => {
    const mandatory = withBack('/mandatory-courses/64-1', history);
    expect(parentOf(mandatory, advisor)).toBe(history);
    expect(backLabelFor(history, advisor)).toBe('Back to academic history');
    expect(parentOf(details, advisor)).toBe(list);
    expect(parentOf('/students', advisor)).toBe('/');
    expect(parentOf('/my-exit-exam-requests', { role: 'advising-student', studentId: '64-1' })).toBe('/my-requests');
    expect(parentOf('/terms/abc', { role: 'administrator' })).toBe('/terms');
  });

  it('builds the breadcrumb from the overview down to the parent page', () => {
    expect(pageTrail(history, 'Back to academic history', advisor).map((crumb) => crumb.label))
      .toEqual(['Overview', 'Advising students', 'Student details', 'Academic history']);
    expect(pageTrail('/', 'Back to overview', advisor)).toEqual([{ to: '/', label: 'Overview' }]);
    expect(pageTrail(null, null, advisor)).toEqual([]);
  });
});

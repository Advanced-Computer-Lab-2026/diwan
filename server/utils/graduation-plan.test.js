import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryProblems, planIssues, staleEntryIssues } from './graduation-plan.js';

const winter = { id: 'w', season: 'Winter', academicYear: '2027/2028', termStart: '2027-09-20' };
const spring = { id: 's', season: 'Spring', academicYear: '2027/2028', termStart: '2028-02-10' };
const summer = { id: 'u', season: 'Summer', academicYear: '2027/2028', termStart: '2028-07-01' };
const terms = [winter, spring, summer];
const limits = { w: 8, s: 8, u: 8 };
const course = (id, offeringSeasons, prerequisites = [], creditHours = 4) => ({ id, code: `CSEN ${id}`, creditHours, offeringSeasons, prerequisites });

test('entryProblems', async (t) => {
  const remaining = [course('101', ['Winter'])];
  await t.test('accepts a remaining course in a next term', () => {
    assert.deepEqual(entryProblems({ remaining, terms, entries: [{ courseId: '101', termId: 'w' }] }), []);
  });
  await t.test('refuses unknown courses, unknown terms and repeats', () => {
    const problems = entryProblems({ remaining, terms, entries: [
      { courseId: '999', termId: 'w' }, { courseId: '101', termId: 'x' }, { courseId: '101', termId: 'w' },
    ] });
    assert.equal(problems.length, 3);
    // Plain language: course codes, never database ids
    assert.ok(problems.every((message) => !/\b(999|x)\b/.test(message)));
    assert.match(problems[1], /^CSEN 101 is planned in a term/);
  });
});

test('staleEntryIssues', async (t) => {
  const remaining = [course('101', ['Winter'])];
  await t.test('names a saved course that is no longer remaining', () => {
    const issues = staleEntryIssues({ remaining, terms, entries: [{ courseId: { _id: '999', code: 'CSEN 999' }, termId: winter }] });
    assert.deepEqual(issues.map(({ message }) => message), ['CSEN 999 is no longer a remaining course. Save the draft to remove it from the plan.']);
  });
  await t.test('names a term that is no longer a next term', () => {
    const started = { _id: 'old', season: 'Winter', academicYear: '2026/2027' };
    const issues = staleEntryIssues({ remaining, terms, entries: [{ courseId: { _id: '101', code: 'CSEN 101' }, termId: started }] });
    assert.match(issues[0].message, /^CSEN 101 was planned in Winter 2026\/2027/);
  });
  await t.test('a current entry has no issue', () => {
    assert.deepEqual(staleEntryIssues({ remaining, terms, entries: [{ courseId: { _id: '101', code: 'CSEN 101' }, termId: winter }] }), []);
  });
});

test('planIssues', async (t) => {
  await t.test('a complete, valid plan has no issues', () => {
    const remaining = [course('101', ['Winter']), course('201', ['Spring'], [{ id: '101', code: 'CSEN 101' }])];
    const entries = [{ courseId: '101', termId: 'w' }, { courseId: '201', termId: 's' }];
    assert.deepEqual(planIssues({ remaining, terms, entries, limits }), []);
  });

  await t.test('every remaining course must be assigned', () => {
    const issues = planIssues({ remaining: [course('101', ['Winter'])], terms, entries: [], limits });
    assert.match(issues[0].message, /not assigned/);
  });

  await t.test('an approved exit exam replaces its one course', () => {
    assert.deepEqual(planIssues({ remaining: [course('101', ['Winter'])], terms, entries: [], limits, exitExamCourseId: '101' }), []);
  });

  await t.test('the term season must be an offering season', () => {
    const issues = planIssues({ remaining: [course('101', ['Winter'])], terms, entries: [{ courseId: '101', termId: 's' }], limits });
    assert.match(issues[0].message, /not offered in Spring/);
  });

  await t.test('a remaining prerequisite must come in an earlier term', () => {
    const remaining = [course('101', ['Spring', 'Summer']), course('201', ['Spring', 'Summer'], [{ id: '101', code: 'CSEN 101' }])];
    const same = planIssues({ remaining, terms, entries: [{ courseId: '101', termId: 's' }, { courseId: '201', termId: 's' }], limits });
    assert.match(same[0].message, /needs CSEN 101 in an earlier term/);
    const ordered = planIssues({ remaining, terms, entries: [{ courseId: '101', termId: 's' }, { courseId: '201', termId: 'u' }], limits });
    assert.deepEqual(ordered, []);
  });

  await t.test('a passed prerequisite (not remaining) is not checked', () => {
    const remaining = [course('201', ['Winter'], [{ id: '101', code: 'CSEN 101' }])];
    assert.deepEqual(planIssues({ remaining, terms, entries: [{ courseId: '201', termId: 'w' }], limits }), []);
  });

  await t.test('each term stays within its credit-hour limit', () => {
    const remaining = [course('101', ['Winter']), course('102', ['Winter']), course('103', ['Winter'])];
    const entries = remaining.map(({ id }) => ({ courseId: id, termId: 'w' }));
    const issues = planIssues({ remaining, terms, entries, limits });
    assert.match(issues[0].message, /12 credit hours, over the limit of 8/);
    assert.deepEqual(planIssues({ remaining, terms, entries, limits: { ...limits, w: 12 } }), []);
  });

  await t.test('a missing limit blocks a term that has courses', () => {
    const issues = planIssues({ remaining: [course('101', ['Winter'])], terms, entries: [{ courseId: '101', termId: 'w' }], limits: {} });
    assert.match(issues[0].message, /limit .* is not available/);
  });
});

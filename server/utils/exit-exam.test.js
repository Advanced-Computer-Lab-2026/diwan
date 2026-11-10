import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exitExamRecord, nextTerms } from './exit-exam.js';

const record = (courseId, result, academicYear = '2024/2025', season = 'Winter') => ({ courseId, result, academicYear, season });

test('exitExamRecord', async (t) => {
  await t.test('returns the only remaining failed course', () => {
    const records = [record('a', 'passed'), record('b', 'failed')];
    assert.equal(exitExamRecord(records).courseId, 'b');
  });

  await t.test('ignores a failed course that was passed later', () => {
    const records = [record('a', 'failed'), record('a', 'passed', '2025/2026'), record('b', 'failed')];
    assert.equal(exitExamRecord(records).courseId, 'b');
  });

  await t.test('needs exactly one: none or two give null', () => {
    assert.equal(exitExamRecord([record('a', 'passed')]), null);
    assert.equal(exitExamRecord([record('a', 'failed'), record('b', 'failed')]), null);
  });

  await t.test('an unattended course is not an exit-exam course and still counts as remaining', () => {
    assert.equal(exitExamRecord([record('a', 'unattended')]), null);
    assert.equal(exitExamRecord([record('a', 'failed'), record('b', 'unattended')]), null);
  });
});

test('nextTerms', async (t) => {
  const now = new Date('2026-11-10');
  const term = (id, season, termStart) => ({ id, season, termStart: new Date(termStart) });

  await t.test('takes the first upcoming Winter, Spring and Summer', () => {
    const terms = [
      term('winter-now', 'Winter', '2026-09-20'),
      term('spring', 'Spring', '2027-02-10'),
      term('summer', 'Summer', '2027-07-01'),
      term('winter-next', 'Winter', '2027-09-20'),
      term('spring-later', 'Spring', '2028-02-10'),
    ];
    assert.deepEqual(nextTerms(terms, now).map(({ id }) => id), ['winter-next', 'spring', 'summer']);
  });

  await t.test('skips a season with no upcoming term', () => {
    assert.deepEqual(nextTerms([term('spring', 'Spring', '2027-02-10')], now).map(({ id }) => id), ['spring']);
  });
});
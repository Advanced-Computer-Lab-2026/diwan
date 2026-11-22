import test from 'node:test';
import assert from 'node:assert/strict';
import { courseCodeKey, findSwapCompletionProblem } from './swap-requests.js';

const valid = () => ({
  deadlineOpen: true,
  request: { status: 'Open', termId: 't1', currentTemplateId: 'g1', desiredTemplateIds: ['g2', 'g3'] },
  requesterSchedule: { status: 'Processed', termId: 't1', templateId: 'g1' },
  completerSchedule: { status: 'Processed', termId: 't1', templateId: 'g2' },
  requesterCodes: ['MATH 501', 'CSEN 501', 'CSEN 501'],
  completerCodes: ['CSEN 501', 'MATH 501'],
});

test('course code key ignores order and duplicates', () => {
  assert.equal(courseCodeKey(['MATH 501', 'CSEN 501', 'MATH 501']), 'CSEN 501,MATH 501');
});

test('a valid swap has no problem', () => {
  assert.equal(findSwapCompletionProblem(valid()), null);
});

test('every revalidated rule blocks completion', () => {
  const cases = [
    [{ deadlineOpen: false }, /deadline/],
    [{ request: { ...valid().request, status: 'Withdrawn' } }, /was withdrawn/],
    [{ request: { ...valid().request, status: 'Completed' } }, /already completed/],
    [{ request: { ...valid().request, status: 'Expired' } }, /expired/],
    [{ completerSchedule: { status: 'Ready for Student Review', termId: 't1', templateId: 'g2' } }, /processed/],
    [{ completerSchedule: { status: 'Processed', termId: 't2', templateId: 'g2' } }, /same term/],
    [{ completerSchedule: { status: 'Processed', termId: 't1', templateId: 'g4' } }, /not one of the groups/],
    [{ requesterSchedule: { status: 'Processed', termId: 't1', templateId: 'g5' } }, /no longer in the group/],
    [{ requesterSchedule: null }, /no longer in the group/],
    [{ completerCodes: ['CSEN 501'] }, /exactly the same courses/],
    [{ completerCodes: ['CSEN 501', 'MATH 501', 'DMET 501'] }, /exactly the same courses/],
  ];
  for (const [change, message] of cases) {
    assert.match(findSwapCompletionProblem({ ...valid(), ...change }), message);
  }
});

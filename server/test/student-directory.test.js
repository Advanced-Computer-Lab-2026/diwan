import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStudentQuery, studentMatch, matchesWorkflowFilters, studentDto,
} from '../utils/student-directory.js';

test('directory query validates scalar allowlisted values and bounded positive pages', () => {
  assert.deepEqual(parseStudentQuery({ q: '  Ada  ', page: '2' }), { q: 'Ada', page: 2 });
  for (const query of [
    { role: 'admin' }, { q: ['a', 'b'] }, { q: { $ne: null } }, { q: 'x'.repeat(201) },
    { page: '0' }, { page: '-1' }, { page: '1.5' }, { page: '01' }, { page: '' },
    { page: '9007199254740991' }, { studentType: 'student' }, { advisor: 'abc' },
    { advisingReason: 'other' }, { pendingRequestType: 'approval' },
    { major: 'MET' }, { currentSemester: '1.5' }, { currentSemester: '0' },
    { academicStanding: 'Good.$ne' }, { workflowStatus: 'pending' },
    { blockingStep: 'payment' }, { accountStatus: 'true' },
  ]) assert.throws(() => parseStudentQuery(query));
  assert.equal(parseStudentQuery({ workflowStatus: 'Reopened' }).workflowStatus, 'Reopened');
  assert.equal(parseStudentQuery({ advisor: 'unassigned' }).advisor, 'unassigned');
  assert.equal(parseStudentQuery({ advisor: 'me' }).advisor, 'me');
});

test('literal search escapes every regex metacharacter and filters retain AND semantics', () => {
  const q = '.*+?^${}()|[]\\';
  const match = studentMatch({ q, studentType: 'Normal', advisor: 'unassigned' });
  const regex = new RegExp(match.$or[0].fullName.$regex, 'i');
  assert.ok(regex.test(`prefix${q}suffix`));
  assert.equal(regex.test('anything else'), false);
  assert.deepEqual(match._id, { $exists: false });
});

test('Req 6, 52: derived workflow and pending-request filters', () => {
  const row = (extra) => ({ workflowStatus: null, blockingStep: null, pendingRequestTypes: [], ...extra });
  const unavailable = { workflowStatus: 'not-available', blockingStep: 'None' };
  assert.equal(matchesWorkflowFilters(row({ blockingStep: 'None' }), unavailable), true);
  assert.equal(matchesWorkflowFilters(row({ workflowStatus: 'Draft', blockingStep: 'None' }), unavailable), false);
  const pending = row({ pendingRequestTypes: ['slotChange', 'paymentChoice'] });
  assert.equal(matchesWorkflowFilters(pending, { pendingRequestType: 'paymentChoice' }), true);
  assert.equal(matchesWorkflowFilters(pending, { pendingRequestType: 'swap' }), false);
  assert.equal(matchesWorkflowFilters(pending, { pendingRequestType: 'none' }), false);
  assert.equal(matchesWorkflowFilters(row(), { pendingRequestType: 'none' }), true);
  for (const type of ['slotChange', 'extraHours', 'mandatoryCourseRemoval', 'paymentChoice', 'exitExam', 'swap', 'none']) {
    assert.equal(parseStudentQuery({ pendingRequestType: type }).pendingRequestType, type);
  }
});

test('DTO is an allowlist and absent workflow/timestamps remain null', () => {
  const dto = studentDto({
    _id: 'abc', studentId: '64-12345', fullName: 'Ada', email: 'ada@student.guc.edu.eg',
    studentType: 'Normal', currentSemester: 1, academicStanding: 'Not available',
    advisingReasons: undefined,
    isActive: false, passwordHash: 'secret', resetOtp: 'secret', walletBalance: 12,
  });
  assert.deepEqual(dto, {
    id: 'abc', studentId: '64-12345', fullName: 'Ada', email: 'ada@student.guc.edu.eg',
    studentType: 'Normal', major: null, currentSemester: 1, advisingReasons: [], advisor: null,
    academicStanding: 'Not available', accountStatus: 'Inactive', workflowStatus: null,
    blockingStep: null, lastUpdated: null,
  });
});

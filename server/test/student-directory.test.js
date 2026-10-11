import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStudentQuery, studentMatch, workflowMatch, studentDto,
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
  assert.deepEqual(workflowMatch({ workflowStatus: 'not-available', blockingStep: 'None' }), {
    workflowStatus: null, blockingStep: 'None',
  });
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

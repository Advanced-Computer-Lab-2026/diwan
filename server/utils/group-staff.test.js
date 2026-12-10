import test from 'node:test';
import assert from 'node:assert/strict';
import { groupRole, groupStaff, STAFF_ROLES } from './group-staff.js';

const amr = { _id: 'a1', fullName: 'Amr Fathy', email: 'amr.fathy@guc.edu.eg', office: 'C7.214' };
const mona = { _id: 'm1', fullName: 'Mona Adel', email: 'mona.adel@guc.edu.eg', office: '' };

test('a lecture group is taught by a lecturer and a tutorial or lab group by a TA', () => {
  assert.equal(groupRole('Lecture'), 'Lecturer');
  assert.equal(groupRole('Tutorial'), 'TA');
  assert.equal(groupRole('Lab'), 'TA');
});

test('the group\'s own teachers come first, with their contact details', () => {
  assert.deepEqual(groupStaff({ type: 'Tutorial', instructorIds: [mona] }, [amr]), [
    { id: 'm1', fullName: 'Mona Adel', email: 'mona.adel@guc.edu.eg', office: null, role: 'TA' },
  ]);
  assert.equal(groupStaff({ type: 'Lecture', instructorIds: [amr] }, [])[0].role, 'Lecturer');
});

test('a group without its own teachers falls back to the offering instructors', () => {
  assert.deepEqual(groupStaff({ type: 'Lab', instructorIds: [] }, [amr]), [
    { id: 'a1', fullName: 'Amr Fathy', email: 'amr.fathy@guc.edu.eg', office: 'C7.214', role: STAFF_ROLES.course },
  ]);
  assert.equal(groupStaff({ type: 'Lab' }, [amr])[0].role, 'Course instructor');
});

test('unpopulated ids are skipped, and nobody known gives an empty list', () => {
  assert.equal(groupStaff({ type: 'Tutorial', instructorIds: ['64f000000000000000000001'] }, [amr])[0].fullName, 'Amr Fathy');
  assert.deepEqual(groupStaff({ type: 'Tutorial', instructorIds: [] }, undefined), []);
});

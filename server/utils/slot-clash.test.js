import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findInstructorClashes } from './slot-clash.js';

const lecture = (groupNumber, day, startTime, endTime, room = 'H1') => ({
  type: 'Lecture', groupNumber, sessions: [{ day, startTime, endTime, room }],
});
const offering = (code, instructorIds, slots) => ({ code, instructorIds, slots });

describe('findInstructorClashes', () => {
  it('flags two offerings whose shared instructor has overlapping lectures, even in different rooms', () => {
    const clashes = findInstructorClashes([
      offering('CSEN 401', [{ _id: 'i1', fullName: 'Dr. Amr' }], [lecture(1, 'Sunday', '08:15', '09:45', 'H1')]),
      offering('CSEN 402', [{ _id: 'i1', fullName: 'Dr. Amr' }], [lecture(1, 'Sunday', '09:00', '10:30', 'H2')]),
    ]);
    assert.equal(clashes.length, 1);
    assert.match(clashes[0], /Dr\. Amr teaches CSEN 401 Lecture group 1 .* and CSEN 402 Lecture group 1/);
  });

  it('ignores overlapping lectures when the offerings share no instructor', () => {
    assert.deepEqual(findInstructorClashes([
      offering('CSEN 401', ['i1'], [lecture(1, 'Sunday', '08:15', '09:45')]),
      offering('CSEN 402', ['i2'], [lecture(1, 'Sunday', '08:15', '09:45')]),
    ]), []);
  });

  it('ignores back-to-back lectures and lectures on different days', () => {
    assert.deepEqual(findInstructorClashes([
      offering('CSEN 401', ['i1'], [lecture(1, 'Sunday', '08:15', '09:45')]),
      offering('CSEN 402', ['i1'], [lecture(1, 'Sunday', '09:45', '11:15'), lecture(2, 'Monday', '08:15', '09:45')]),
    ]), []);
  });

  it('ignores tutorials and labs, which teaching assistants usually run', () => {
    const tutorial = { type: 'Tutorial', groupNumber: 1, sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'C1' }] };
    assert.deepEqual(findInstructorClashes([
      offering('CSEN 401', ['i1'], [tutorial]),
      offering('CSEN 402', ['i1'], [{ ...tutorial, type: 'Lab' }]),
    ]), []);
  });

  it('never compares an offering with its own lecture groups', () => {
    assert.deepEqual(findInstructorClashes([
      offering('CSEN 401', ['i1'], [lecture(1, 'Sunday', '08:15', '09:45'), lecture(2, 'Sunday', '08:15', '09:45')]),
    ]), []);
  });

  it('matches plain ids against populated instructors', () => {
    const clashes = findInstructorClashes([
      offering('CSEN 401', ['i1'], [lecture(1, 'Sunday', '08:15', '09:45')]),
      offering('CSEN 402', [{ _id: 'i1', fullName: 'Dr. Amr' }], [lecture(1, 'Sunday', '08:15', '09:45')]),
    ]);
    assert.equal(clashes.length, 1);
  });
});

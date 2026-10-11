import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canDownloadSchedule, getScheduleAccess } from './schedule-visibility.js';

const normal = { _id: 'n1', role: 'student', studentType: 'Normal' };
const advising = { _id: 'a1', role: 'student', studentType: 'Advising' };
const schedule = (status) => ({ status });

describe('getScheduleAccess', () => {
  it('shows a normal student only their own processed schedule', () => {
    assert.equal(getScheduleAccess(normal, normal, schedule('Processed')), 'allowed');
    assert.equal(getScheduleAccess(normal, normal, schedule('Draft')), 'not-ready');
  });

  it('shows an advising student their own schedule once it is ready for review or processed', () => {
    assert.equal(getScheduleAccess(advising, advising, schedule('Draft')), 'not-ready');
    assert.equal(getScheduleAccess(advising, advising, schedule('Ready for Student Review')), 'allowed');
    assert.equal(getScheduleAccess(advising, advising, schedule('Processed')), 'allowed');
  });

  it("never shows a student another student's schedule", () => {
    assert.equal(getScheduleAccess(advising, normal, schedule('Processed')), 'forbidden');
    assert.equal(getScheduleAccess(normal, advising, schedule('Processed')), 'forbidden');
  });

  it('matches the viewer by id even when one id is an ObjectId-like object', () => {
    const viewer = { _id: { toString: () => 'a1' }, role: 'student' };
    assert.equal(getScheduleAccess(viewer, advising, schedule('Processed')), 'allowed');
  });

  it('lets advisors, coordinators and administrators view any schedule in any status', () => {
    for (const role of ['advisor', 'coordinator', 'admin']) {
      for (const status of ['Draft', 'Ready for Student Review', 'Processed']) {
        assert.equal(getScheduleAccess({ _id: 's1', role }, advising, schedule(status)), 'allowed');
      }
    }
  });

  it('rejects a missing or unknown viewer', () => {
    assert.equal(getScheduleAccess(undefined, normal, schedule('Processed')), 'forbidden');
    assert.equal(getScheduleAccess({ _id: 'x', role: 'guest' }, normal, schedule('Processed')), 'forbidden');
  });
});

describe('canDownloadSchedule', () => {
  it('allows download and print only for processed schedules (req 49)', () => {
    assert.equal(canDownloadSchedule(schedule('Processed')), true);
    assert.equal(canDownloadSchedule(schedule('Ready for Student Review')), false);
    assert.equal(canDownloadSchedule(schedule('Draft')), false);
    assert.equal(canDownloadSchedule(null), false);
  });
});

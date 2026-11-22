import test from 'node:test';
import assert from 'node:assert/strict';
import {
  matchesScheduleActivityFilters,
  scheduleActivityCsv,
} from './schedule-activity.js';

const entry = (extra = {}) => ({
  _id: 'activity-1',
  studentId: { studentId: '64-12345', fullName: 'Sara Ali' },
  performedBy: { fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', role: 'advisor' },
  action: 'Reopened',
  scheduleVersion: 1,
  reason: '=HYPERLINK("x")',
  createdAt: new Date('2026-11-02T23:30:00.000Z'),
  ...extra,
});

test('activity filters use literal search and Cairo calendar date boundaries', () => {
  const dto = entry();
  assert.equal(matchesScheduleActivityFilters(dto, { q: '64-123' }), true);
  assert.equal(matchesScheduleActivityFilters(dto, { q: 'rania fouad' }), true);
  assert.equal(matchesScheduleActivityFilters(dto, { q: 'RANIA.FOUAD@GUC' }), true);
  assert.equal(matchesScheduleActivityFilters(dto, { q: '.*' }), false);
  assert.equal(matchesScheduleActivityFilters(dto, { action: 'Processed' }), false);
  assert.equal(matchesScheduleActivityFilters(dto, { from: '2026-11-03', to: '2026-11-03' }), true);
  assert.equal(matchesScheduleActivityFilters(dto, { to: '2026-11-02' }), false);
});

test('activity CSV has neutral formula cells and quoted commas and quotes', () => {
  const csv = scheduleActivityCsv([{
    ...entry(),
    student: { studentId: '64-12345', fullName: 'Sara, "Ali"' },
    staff: { fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', role: 'advisor' },
    createdAt: '2026-11-02T23:30:00.000Z',
  }]);
  assert.match(csv, /^Student ID,Student name,Action,Schedule version/);
  assert.match(csv, /64-12345,"Sara, ""Ali""",Reopened,1/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  // Cairo is UTC+2: 23:30 UTC on 2 Nov is 01:30 on 3 Nov, and the role is a readable name
  assert.match(csv, /,Advisor,2026-11-03 01:30,/);
});

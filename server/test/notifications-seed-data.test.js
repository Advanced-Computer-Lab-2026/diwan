import test from 'node:test';
import assert from 'node:assert/strict';
import { notifications } from '../seed/data/notifications.js';
import { semesterGpas } from '../seed/data/semester-gpas.js';
import { advisingStudents, normalStudents, admin, coordinator, otherCoordinators, advisors } from '../seed/data/users.js';
import { MESSAGES } from '../utils/notification-messages.js';
import { isProbationWarningDue, probationStreak } from '../utils/probation.js';

// The seed shows every notification event (reqs 117-121) with the app's real wording
test('seeded notifications cover every event and belong to seeded users', () => {
  const emails = new Set([admin, coordinator, ...otherCoordinators, ...advisors, ...advisingStudents, ...normalStudents].map(({ email }) => email));
  for (const entry of notifications) {
    assert.ok(emails.has(entry.userEmail), entry.userEmail);
    assert.ok(entry.event ? MESSAGES[entry.event] : entry.message, JSON.stringify(entry));
    assert.ok(entry.link === null || /^\/(?!\/)\S*$/.test(entry.link), entry.link);
  }
  const events = new Set(notifications.map(({ event }) => event).filter(Boolean));
  assert.deepEqual([...events].sort(), Object.keys(MESSAGES).sort());
});

// Req 118: each seeded GPA history is the case its comment describes
test('seeded semester GPAs demo each probation-warning case', () => {
  const rows = (studentId) => semesterGpas.filter((row) => row.studentId === studentId).map((row) => ({ ...row, academicYear: `${2025 - row.yearsAgo}/${2026 - row.yearsAgo}` }));
  const latest = (studentId) => rows(studentId).at(-1);
  const recording = (studentId, season, gpa) => {
    const records = [...rows(studentId).filter((row) => row.season !== season), { studentId, season, gpa, academicYear: '2024/2025' }];
    return isProbationWarningDue(records, records.at(-1));
  };
  // Hussein: recording Summer on probation warns (second in a row)
  assert.equal(recording('61-18102', 'Summer', 3.8), true);
  // Youssef: already warned at his second probation semester
  assert.equal(probationStreak(rows('61-10561'), latest('61-10561')), 2);
  assert.ok(latest('61-10561').warned);
  // Omar: three in a row, warned only at the second
  assert.equal(probationStreak(rows('64-10234'), latest('64-10234')), 3);
  assert.equal(isProbationWarningDue(rows('64-10234'), latest('64-10234')), false);
  // Hassan: the missing Spring breaks the run
  assert.equal(probationStreak(rows('58-10987'), latest('58-10987')), 1);
  // Nour: a probation Fall after good semesters is only the first
  assert.equal(probationStreak([...rows('64-11872'), { season: 'Winter', academicYear: '2025/2026', gpa: 3.9 }], { season: 'Winter', academicYear: '2025/2026' }), 1);
  // Each student's latest seeded GPA is their current GPA
  for (const studentId of new Set(semesterGpas.map((row) => row.studentId))) {
    assert.equal(latest(studentId).gpa, advisingStudents.find((student) => student.studentId === studentId).gpa, studentId);
  }
});

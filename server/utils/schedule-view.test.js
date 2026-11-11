import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildScheduleView, pickCurrentTerm } from './schedule-view.js';

const csen501 = { _id: 'c1', code: 'CSEN 501', name: 'Data Base I', creditHours: 6 };
const math501 = { _id: 'c2', code: 'MATH 501', name: 'Mathematics V (Discrete Math)', creditHours: 4 };
const dbOffering = { courseId: csen501, instructorIds: [{ fullName: 'Amr Fathy' }] };
const mathOffering = { courseId: math501, instructorIds: [{ fullName: 'Nadia Samir' }, { fullName: 'Omar Zaki' }] };

const slot = (offeringId, type, groupNumber, sessions, lectureGroup = null) => ({
  offeringId,
  type,
  groupNumber,
  lectureGroup,
  sessions,
});

const slots = [
  slot(dbOffering, 'Lab', 2, [{ day: 'Tuesday', startTime: '13:45', endTime: '15:15', room: 'C7.201' }], 1),
  slot(dbOffering, 'Lecture', 1, [{ day: 'Saturday', startTime: '10:00', endTime: '11:30', room: 'H13' }]),
  slot(mathOffering, 'Lecture', 1, [
    { day: 'Sunday', startTime: '11:45', endTime: '13:15', room: 'H14' },
    { day: 'Saturday', startTime: '08:15', endTime: '09:45', room: 'H14' },
  ]),
  slot(dbOffering, 'Tutorial', 2, [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'C6.104' }], 1),
];

const view = buildScheduleView({
  student: { studentId: '64-10458', fullName: 'Ziad Hesham', studentType: 'Normal', major: 'CS', currentSemester: 5, gpa: 1.3 },
  term: { _id: 't1', season: 'Winter', academicYear: '2026/2027' },
  schedule: { status: 'Processed' },
  slots,
});

describe('buildScheduleView', () => {
  it('lists each registered course once, sorted by code, with its credit hours (req 32)', () => {
    assert.deepEqual(view.courses.map((course) => [course.code, course.creditHours]), [['CSEN 501', 6], ['MATH 501', 4]]);
  });

  it('adds up credit hours per course, not per group', () => {
    assert.equal(view.totalCreditHours, 10);
  });

  it("groups a course's lecture, tutorial and lab details in that order (req 33)", () => {
    const db = view.courses.find((course) => course.code === 'CSEN 501');
    assert.deepEqual(db.groups.map((group) => `${group.type} ${group.groupNumber}`), ['Lecture 1', 'Tutorial 2', 'Lab 2']);
    assert.equal(db.groups[1].lectureGroup, 1);
    assert.deepEqual(db.groups[0].instructors, ['Amr Fathy']);
  });

  it('creates one calendar entry per session, ordered Saturday first then by time (req 31)', () => {
    assert.deepEqual(
      view.calendar.map((entry) => `${entry.day} ${entry.startTime} ${entry.code} ${entry.type}`),
      [
        'Saturday 08:15 MATH 501 Lecture',
        'Saturday 10:00 CSEN 501 Lecture',
        'Sunday 08:15 CSEN 501 Tutorial',
        'Sunday 11:45 MATH 501 Lecture',
        'Tuesday 13:45 CSEN 501 Lab',
      ]
    );
  });

  it('marks every Saturday-to-Thursday day without a session as a day off', () => {
    assert.deepEqual(view.daysOff, ['Monday', 'Wednesday', 'Thursday']);
  });

  it('only exposes the student fields the schedule pages need', () => {
    assert.equal(view.student.gpa, undefined);
    assert.equal(view.student.studentId, '64-10458');
  });

  it('allows download only for processed schedules (req 49)', () => {
    assert.equal(view.canDownload, true);
  });

  it('handles a schedule with no slots yet', () => {
    const empty = buildScheduleView({ student: view.student, term: { _id: 't1' }, schedule: { status: 'Draft' }, slots: [] });
    assert.deepEqual(empty.courses, []);
    assert.equal(empty.totalCreditHours, 0);
    assert.equal(empty.daysOff.length, 6);
    assert.equal(empty.canDownload, false);
  });

  it('includes the bachelor project without inventing credit hours or calendar sessions', () => {
    const project = buildScheduleView({
      student: view.student,
      term: { _id: 't1', season: 'Winter', academicYear: '2026/2027' },
      schedule: { status: 'Draft', bachelorProject: { selectedAt: new Date() } }, slots: [],
    });
    assert.deepEqual(project.bachelorProject, { season: 'Winter', academicYear: '2026/2027' });
    assert.deepEqual(project.calendar, []);
    assert.deepEqual(project.courses, []);
    assert.equal(project.totalCreditHours, 0);
    assert.equal(view.bachelorProject, null);
  });
});

describe('pickCurrentTerm', () => {
  const spring = { season: 'Spring', termStart: '2026-02-01', termEnd: '2026-06-15' };
  const winter = { season: 'Winter', termStart: '2026-09-26', termEnd: '2027-01-30' };
  const nextSpring = { season: 'Spring', termStart: '2027-02-06', termEnd: '2027-06-20' };
  const terms = [spring, winter, nextSpring];

  it('picks the term running today', () => {
    assert.equal(pickCurrentTerm(terms, new Date('2026-10-08')), winter);
  });

  it('picks the next term to start between terms, since its schedules are made before teaching', () => {
    assert.equal(pickCurrentTerm(terms, new Date('2026-07-01')), winter);
  });

  it('picks the first term when none has started yet', () => {
    assert.equal(pickCurrentTerm(terms, new Date('2025-01-01')), spring);
  });

  it('falls back to the most recently started term when none is running or upcoming', () => {
    assert.equal(pickCurrentTerm(terms, new Date('2027-08-01')), nextSpring);
  });

  it('returns null when there are no terms', () => {
    assert.equal(pickCurrentTerm([], new Date()), null);
  });
});

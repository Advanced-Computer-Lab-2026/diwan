import test from 'node:test';
import assert from 'node:assert/strict';
import { advisingStudents } from '../seed/data/users.js';
import { courses } from '../seed/data/courses.js';
import { academicRecords } from '../seed/data/academic-records.js';

const advisingStudentsById = new Map(advisingStudents.map((student) => [student.studentId, student]));
const coursesByCode = new Map(courses.map((course) => [course.code, course]));

test('academic record seed data is internally consistent', () => {
  const keys = new Set();
  for (const record of academicRecords) {
    const student = advisingStudentsById.get(record.studentId);
    assert.ok(student, `unknown advising student ${record.studentId}`);
    const course = coursesByCode.get(record.courseCode);
    assert.ok(course, `unknown course ${record.courseCode}`);
    const plan = course.studyPlan.find(({ major }) => major === student.major);
    assert.ok(plan, `${record.courseCode} is not in ${student.major} study plan for ${record.studentId}`);
    if (record.result !== 'current') {
      assert.ok(plan.semester < student.currentSemester,
        `${record.courseCode} is not before semester ${student.currentSemester} for ${record.studentId}`);
    }
    assert.ok(course.offeringSeasons.includes(record.season),
      `${record.courseCode} is not offered in ${record.season}`);
    assert.match(record.academicYear, /^\d{4}\/\d{4}$/);
    const [start, end] = record.academicYear.split('/').map(Number);
    assert.equal(end, start + 1);
    if (['passed', 'failed'].includes(record.result)) assert.ok(record.grade);
    else assert.equal(record.grade, undefined);
    const key = [record.studentId, record.courseCode, record.academicYear, record.season].join('|');
    assert.equal(keys.has(key), false, `duplicate academic record ${key}`);
    keys.add(key);
  }

  for (const student of advisingStudents) {
    const studentRecords = academicRecords.filter(({ studentId }) => studentId === student.studentId);
    if (student.advisingReasons?.includes('failedCourses')) {
      assert.ok(studentRecords.some(({ result }) => result === 'failed'),
        `${student.studentId} needs a failed record`);
    }
    if (student.advisingReasons?.includes('unattendedCourses')) {
      assert.ok(studentRecords.some(({ result }) => result === 'unattended'),
        `${student.studentId} needs an unattended record`);
    }
  }
});

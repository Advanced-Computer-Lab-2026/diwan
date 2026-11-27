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
    const plan = student.major ? course.studyPlan.find(({ major }) => major === student.major)
      : course.studyPlan.length === 2 && course.studyPlan[0];
    assert.ok(plan, `${record.courseCode} is not in ${student.major} study plan for ${record.studentId}`);
    if (record.result !== 'current') {
      assert.ok(plan.semester < student.currentSemester,
        `${record.courseCode} is not before semester ${student.currentSemester} for ${record.studentId}`);
    }
    if (['Makeup 1', 'Makeup 2'].includes(record.season)) {
      assert.ok(['passed', 'failed'].includes(record.result), 'a makeup exam needs a graded result');
      assert.ok(academicRecords.some((attempt) => attempt.studentId === record.studentId &&
        attempt.courseCode === record.courseCode && attempt.academicYear <= record.academicYear &&
        course.offeringSeasons.includes(attempt.season) && ['failed', 'unattended'].includes(attempt.result)),
      `no unsuccessful course sitting for ${record.studentId} in ${record.courseCode}`);
    } else {
      assert.ok(course.offeringSeasons.includes(record.season),
        `${record.courseCode} is not offered in ${record.season}`);
    }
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
      const seasons = new Map();
      for (const { academicYear, season, result, courseCode } of studentRecords) {
        if (result !== 'failed') continue;
        const key = `${academicYear} ${season}`;
        if (!seasons.has(key)) seasons.set(key, new Set());
        seasons.get(key).add(courseCode);
      }
      assert.ok([...seasons.values()].some((codes) => codes.size > 2),
        `${student.studentId} needs a season with more than two failed courses`);
    }
    if (student.advisingReasons?.includes('unattendedCourses')) {
      assert.ok(studentRecords.some(({ result }) => result === 'unattended'),
        `${student.studentId} needs an unattended record`);
    }
  }
});

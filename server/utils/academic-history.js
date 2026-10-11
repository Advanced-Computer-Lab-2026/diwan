import AcademicRecord from '../models/academic-record.js';
import Course from '../models/course.js';
import { SEASON_ORDER } from './mandatory-courses.js';

const RESULT_LABELS = { passed: 'Passed', failed: 'Failed', unattended: 'Unattended', current: 'Current' };

const courseOf = (record) => record.courseId;

const laterRecord = (candidate, current) => {
  const candidateYear = Number.parseInt(String(candidate.academicYear).slice(0, 4), 10);
  const currentYear = Number.parseInt(String(current.academicYear).slice(0, 4), 10);
  if (candidateYear !== currentYear) return candidateYear > currentYear ? candidate : current;
  return SEASON_ORDER.indexOf(candidate.season) >= SEASON_ORDER.indexOf(current.season) ? candidate : current;
};

const byTerm = (a, b) => {
  const year = Number.parseInt(a.academicYear.slice(0, 4), 10) - Number.parseInt(b.academicYear.slice(0, 4), 10);
  return year || SEASON_ORDER.indexOf(a.season) - SEASON_ORDER.indexOf(b.season) || a.code.localeCompare(b.code);
};

function courseSummary(course) {
  return {
    id: String(course._id),
    code: course.code,
    name: course.name,
    creditHours: course.creditHours,
  };
}

function gradedCourse(record) {
  const course = courseOf(record);
  return {
    ...courseSummary(course),
    grade: record.grade ?? null,
    result: record.result,
    academicYear: record.academicYear,
    season: record.season,
  };
}

function remainingCourse(course) {
  return {
    ...courseSummary(course),
    offeringSeasons: course.offeringSeasons ?? [],
    prerequisites: (course.prerequisites ?? []).filter((item) => item?.code).map((item) => ({
      id: String(item._id),
      code: item.code,
      name: item.name,
    })),
  };
}

export async function buildAcademicHistory(student) {
  const records = await AcademicRecord.find({ studentId: student._id }).populate({
    path: 'courseId',
    select: 'code name creditHours offeringSeasons studyPlan prerequisites',
    populate: { path: 'prerequisites', select: 'code name' },
  }).lean();
  const recorded = records.filter((record) => courseOf(record)?.code);

  const latest = new Map();
  for (const record of recorded) {
    const id = String(courseOf(record)._id);
    const current = latest.get(id);
    latest.set(id, current ? laterRecord(record, current) : record);
  }

  const planCourses = student.major
    ? await Course.find({ 'studyPlan.major': student.major })
      .select('code name creditHours offeringSeasons prerequisites')
      .populate('prerequisites', 'code name')
      .lean()
    : [];
  const courses = new Map(planCourses.map((course) => [String(course._id), course]));
  for (const record of recorded) courses.set(String(courseOf(record)._id), courseOf(record));

  const remaining = [...courses.values()].filter((course) => {
    const record = latest.get(String(course._id));
    return !record || !['passed', 'current'].includes(record.result);
  }).map(remainingCourse).sort((a, b) => a.code.localeCompare(b.code));

  const completed = recorded
    .filter((record) => ['passed', 'failed'].includes(record.result))
    .map(gradedCourse)
    .sort(byTerm);
  const current = recorded
    .filter((record) => record.result === 'current')
    .map(gradedCourse)
    .sort(byTerm);

  const byYear = new Map();
  for (const record of recorded) {
    const year = byYear.get(record.academicYear) ?? new Map();
    const season = year.get(record.season) ?? [];
    season.push(gradedCourse(record));
    year.set(record.season, season);
    byYear.set(record.academicYear, year);
  }
  const transcripts = [...byYear.keys()].sort().reverse().map((academicYear) => ({
    academicYear,
    terms: SEASON_ORDER.filter((season) => byYear.get(academicYear).has(season)).map((season) => ({
      season,
      name: `${season} ${academicYear}`,
      courses: byYear.get(academicYear).get(season).sort((a, b) => a.code.localeCompare(b.code)),
    })),
  }));

  return {
    student: {
      id: String(student._id),
      studentId: student.studentId,
      fullName: student.fullName,
      email: student.email,
      major: student.major ?? null,
      gpa: student.gpa ?? null,
      completedHours: student.completedHours ?? 0,
      currentSemester: student.currentSemester,
      advisor: student.advisorId?.fullName ? {
        fullName: student.advisorId.fullName,
        email: student.advisorId.email,
      } : null,
    },
    completed,
    current,
    remaining,
    transcripts,
    resultLabels: RESULT_LABELS,
  };
}

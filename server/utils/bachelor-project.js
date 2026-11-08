import { latestCourseRecords } from './mandatory-courses.js';

const ENGLISH_CODES = ['AS 102', 'SM 101', 'CPS 402', 'RPW 401'];
const HUMANITIES_CODES = ['DE 101', 'DE 202', 'DE 303', 'DE 404', 'MNGT 601', 'HUMA 1001'];

const courseId = (course) => {
  const id = course?._id ?? course?.id ?? course;
  if (typeof id === 'string') return id.trim() ? id : null;
  return typeof id?.toHexString === 'function' ? id.toHexString() : null;
};

const courseSummary = (course) => ({ id: courseId(course), code: course.code, name: course.name });

const resolvedCourse = (course) => courseId(course) &&
  typeof course?.code === 'string' && course.code.trim() &&
  typeof course?.name === 'string' && course.name.trim();

export const bachelorEligibility = ({ major, courses = [], records = [] } = {}) => {
  const reasons = [];
  const failedCourses = [];
  const incompleteCourses = [];
  const englishIncomplete = [];
  if (!['CS', 'DMET'].includes(major)) reasons.push('A declared CS or DMET major is required.');

  const catalogue = new Map();
  if (!Array.isArray(courses) || courses.length === 0) reasons.push('The course catalogue is required.');
  for (const course of Array.isArray(courses) ? courses : []) {
    if (!resolvedCourse(course)) {
      if (!reasons.includes('The catalogue contains an unresolved course.')) {
        reasons.push('The catalogue contains an unresolved course.');
      }
    } else if (!catalogue.has(courseId(course))) {
      catalogue.set(courseId(course), course);
    }
  }

  const required = [...catalogue.values()].filter((course) =>
    Array.isArray(course.studyPlan) && course.studyPlan.some((plan) =>
      plan?.major === major && Number.isInteger(plan?.semester) && plan.semester >= 1 && plan.semester <= 6));
  if (required.length === 0) reasons.push('No semester 1-6 curriculum is available for the selected major.');

  const knownRecords = (Array.isArray(records) ? records : []).filter((record) =>
    record && catalogue.has(courseId(record.courseId ?? record.course)));
  if (!Array.isArray(records) || knownRecords.length !== records.length) {
    reasons.push('Academic records contain an unknown or unresolved course reference.');
  }
  const latest = new Map(latestCourseRecords(knownRecords).map((record) =>
    [courseId(record.courseId ?? record.course), record]));

  for (const course of required) {
    if (ENGLISH_CODES.includes(course.code.toUpperCase())) continue;
    const result = latest.get(courseId(course))?.result;
    if (result === 'failed') failedCourses.push(courseSummary(course));
    else if (result !== 'passed') incompleteCourses.push(courseSummary(course));
  }
  for (const code of ENGLISH_CODES) {
    const english = [...catalogue.values()].filter((course) => course.code.toUpperCase() === code);
    if (english.length === 0) reasons.push(`English course ${code} is missing from the catalogue.`);
    for (const course of english) {
      if (latest.get(courseId(course))?.result !== 'passed') englishIncomplete.push(courseSummary(course));
    }
  }
  if (failedCourses.length > 2) reasons.push('More than two semester 1-6 courses are failed.');
  if (incompleteCourses.length > 0) reasons.push('All other semester 1-6 courses must be completed.');
  if (englishIncomplete.length > 0) reasons.push('All four English courses, including RPW, must be passed.');

  return { eligible: reasons.length === 0, reasons, failedCourses, incompleteCourses, englishIncomplete };
};

export const bachelorCompanions = (courses = []) => {
  const companions = [];
  const issues = [];
  const seen = new Set();
  if (!Array.isArray(courses)) issues.push('Companion courses must be a list of resolved courses.');
  for (const course of Array.isArray(courses) ? courses : []) {
    if (!resolvedCourse(course)) {
      issues.push('A companion course is null or unresolved.');
      continue;
    }
    const id = courseId(course);
    if (seen.has(id)) continue;
    seen.add(id);

    const humanities = HUMANITIES_CODES.includes(course.code.toUpperCase()) || course.name.toLowerCase() === 'seminar';
    const category = humanities ? 'humanities' : course.type === 'core' ? 'core' : 'unsupported';
    const validHours = Number.isFinite(course.creditHours) && course.creditHours >= 0;
    companions.push({ ...courseSummary(course), creditHours: validHours ? course.creditHours : null, category });
    if (category === 'unsupported') issues.push(`${course.code} is not an allowed bachelor companion.`);
    if (!validHours) issues.push(`${course.code} has invalid credit hours.`);
  }

  const coreCount = companions.filter(({ category }) => category === 'core').length;
  const humanitiesCount = companions.filter(({ category }) => category === 'humanities').length;
  const totalCount = companions.length;
  const creditHours = companions.reduce((total, course) => total + (course.creditHours ?? 0), 0);
  if (coreCount > 2) issues.push('At most two core courses may accompany the bachelor project.');
  if (humanitiesCount > 2) issues.push('At most two humanities courses may accompany the bachelor project.');
  if (totalCount > 4) issues.push('At most four courses may accompany the bachelor project.');

  return {
    courses: companions, coreCount, humanitiesCount, totalCount, creditHours,
    requiresExtraHours: totalCount > 0, issues: [...new Set(issues)],
  };
};

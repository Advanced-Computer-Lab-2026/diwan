import Course from '../models/course.js';
import AppError from '../utils/app-error.js';
import {
  findCourseByCode,
  findCourseUsage,
  findPrerequisiteCycle,
  resolvePrerequisites,
} from '../utils/course-catalogue.js';
import { applyImport, checkImport } from '../utils/course-import.js';
import { readCourseBody, readCourseQuery, readObjectId } from '../validators/catalogue-validators.js';
import { formatCount } from '../utils/plural.js';

const CODE_ORDER = { locale: 'en', numericOrdering: true };

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toSummary = (course) => ({ id: course._id, code: course.code, name: course.name });

function toCourseResponse(course) {
  return {
    id: course._id,
    code: course.code,
    name: course.name,
    creditHours: course.creditHours,
    lectureHours: course.lectureHours,
    tutorialHours: course.tutorialHours,
    labHours: course.labHours,
    type: course.type,
    studyPlan: course.studyPlan.map(({ major, semester }) => ({ major, semester })),
    offeringSeasons: course.offeringSeasons,
    prerequisites: course.prerequisites.map(toSummary),
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
  };
}

const invalidField = (path, message) =>
  new AppError(400, 'Some of the submitted information is invalid.', {
    code: 'VALIDATION_ERROR',
    details: [{ path, message }],
  });

const courseExists = (code) =>
  new AppError(409, `${code} is already in the catalogue.`, {
    code: 'COURSE_EXISTS',
    details: [{ path: 'code', message: `${code} is already in the catalogue.` }],
  });

async function findCourse(courseId) {
  const course = await Course.findById(readObjectId(courseId, 'course ID'));
  if (!course) throw new AppError(404, 'No course has this ID.', { code: 'COURSE_NOT_FOUND' });
  return course;
}

async function prerequisiteIdsFor(codes, courseId) {
  const { ids, unknown } = await resolvePrerequisites(codes);
  if (unknown.length > 0) throw invalidField('prerequisites', `Not in the catalogue: ${unknown.join(', ')}.`);
  if (courseId && ids.some((id) => id.equals(courseId))) {
    throw invalidField('prerequisites', 'A course cannot be its own prerequisite.');
  }
  return ids;
}

function assertHoursAddUp(course) {
  const breakdown = (course.lectureHours ?? 0) + (course.tutorialHours ?? 0) + (course.labHours ?? 0);
  if (breakdown > 0 && breakdown !== course.creditHours) {
    throw invalidField(
      'creditHours',
      `Lecture, tutorial and lab hours add up to ${breakdown}, but credit hours are ${course.creditHours}.`,
    );
  }
}

async function saveCourse(course) {
  try {
    await course.save();
  } catch (error) {
    if (error?.code === 11000) throw courseExists(course.code);
    throw error;
  }
}

export async function listCourses(req, res) {
  const { page, limit, search, major, type, semester, season } = readCourseQuery(req.query);
  const filter = {};
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ code: pattern }, { name: pattern }];
  }
  if (major && semester) filter.studyPlan = { $elemMatch: { major, semester } };
  else if (major) filter['studyPlan.major'] = major;
  else if (semester) filter['studyPlan.semester'] = semester;
  if (type) filter.type = type;
  if (season) filter.offeringSeasons = season;

  const [courses, total] = await Promise.all([
    Course.find(filter)
      .collation(CODE_ORDER)
      .sort({ code: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('prerequisites', 'code name'),
    Course.countDocuments(filter),
  ]);

  res.json({ data: courses.map(toCourseResponse), page, limit, total });
}

export async function getCourse(req, res) {
  const course = await findCourse(req.params.courseId);
  await course.populate('prerequisites', 'code name');
  const requiredBy = await Course.find({ prerequisites: course._id }).select('code name').collation(CODE_ORDER).sort({ code: 1 });
  res.json({ data: { ...toCourseResponse(course), requiredBy: requiredBy.map(toSummary) } });
}

export async function createCourse(req, res) {
  const { prerequisites = [], ...fields } = readCourseBody(req.body);
  if (await findCourseByCode(fields.code)) throw courseExists(fields.code);

  const course = new Course({
    ...fields,
    prerequisites: await prerequisiteIdsFor(prerequisites),
    createdBy: req.user._id,
  });
  assertHoursAddUp(course);
  await saveCourse(course);
  await course.populate('prerequisites', 'code name');
  res.status(201).json({ data: toCourseResponse(course) });
}

export async function updateCourse(req, res) {
  const course = await findCourse(req.params.courseId);
  const { prerequisites, ...fields } = readCourseBody(req.body, { partial: true });

  if (fields.code && (await findCourseByCode(fields.code, course._id))) throw courseExists(fields.code);
  course.set(fields);

  if (prerequisites) {
    const ids = await prerequisiteIdsFor(prerequisites, course._id);
    const cycle = await findPrerequisiteCycle([{ id: course._id, code: course.code, prerequisites: ids }]);
    if (cycle) throw invalidField('prerequisites', `This would create a prerequisite loop: ${cycle.join(' → ')}.`);
    course.prerequisites = ids;
  }

  assertHoursAddUp(course);
  await saveCourse(course);
  await course.populate('prerequisites', 'code name');
  res.json({ data: toCourseResponse(course) });
}

export async function deleteCourse(req, res) {
  const course = await findCourse(req.params.courseId);
  const usage = await findCourseUsage(course._id);
  if (usage.length > 0) {
    throw new AppError(
      409,
      `${course.code} is still used by ${formatCount(usage.length, 'record')}. Remove it from them before deleting.`,
      { code: 'COURSE_IN_USE', details: usage },
    );
  }
  await course.deleteOne();
  res.json({ data: toSummary(course) });
}

// POST /api/courses/import — checks every row first. dryRun=true writes nothing.
export async function importCourses(req, res) {
  if (typeof req.body !== 'string') {
    throw new AppError(400, 'Send the file as text/csv.', {
      code: 'IMPORT_INVALID',
      details: [{ line: 1, column: '', message: 'Send the file as text/csv.' }],
    });
  }

  const { errors, plan } = await checkImport(req.body, req.user._id);
  if (errors.length > 0) {
    throw new AppError(400, 'The file has errors. Nothing was imported.', { code: 'IMPORT_INVALID', details: errors });
  }

  const dryRun = req.query.dryRun === 'true';
  const counts = dryRun
    ? {
      created: plan.filter((row) => row.action === 'create').length,
      updated: plan.filter((row) => row.action === 'update').length,
    }
    : await applyImport(plan, req.user._id);

  res.json({
    data: {
      ...counts,
      rows: plan.map(({ line, action, code, name }) => ({ line, action, code, name })),
    },
  });
}

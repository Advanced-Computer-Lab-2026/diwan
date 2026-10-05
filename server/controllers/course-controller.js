import Course from '../models/course-model.js';
import AppError from '../utils/app-error.js';
import {
  toCodeKey,
  resolvePrerequisites,
  findPrerequisiteCycle,
  findCourseUsage,
} from '../utils/course-catalogue.js';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Sorts "CSEN 102" before "CSEN 1001" (numbers compared as numbers, not text).
const CODE_ORDER = { locale: 'en', numericOrdering: true };

const toCourseSummary = (course) => ({ id: course._id, code: course.code, name: course.name });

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
    prerequisites: course.prerequisites.map(toCourseSummary),
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
  };
}

const invalidField = (path, message) =>
  new AppError(400, 'Some of the submitted information is invalid.', {
    code: 'VALIDATION_ERROR',
    details: [{ path, message }],
  });

async function findCourseById(courseId) {
  const course = await Course.findById(courseId);
  if (!course) throw new AppError(404, 'No course has this ID.', { code: 'COURSE_NOT_FOUND' });
  return course;
}

const courseExists = (code) =>
  new AppError(409, `${code} is already in the catalogue.`, {
    code: 'COURSE_EXISTS',
    details: [{ path: 'code', message: `${code} is already in the catalogue.` }],
  });

async function assertCodeIsFree(code, exceptId) {
  const exists = await Course.exists({ codeKey: toCodeKey(code), _id: { $ne: exceptId } });
  if (exists) throw courseExists(code);
}

// The unique index on codeKey catches two admins saving the same code at the same moment,
// after both passed assertCodeIsFree.
async function saveCourse(course) {
  try {
    await course.save();
  } catch (error) {
    if (error?.code === 11000) throw courseExists(course.code);
    throw error;
  }
}

async function prerequisiteIdsFor(codes) {
  const { ids, unknown } = await resolvePrerequisites(codes);
  if (unknown.length > 0) {
    throw invalidField('prerequisites', `Not in the catalogue: ${unknown.join(', ')}.`);
  }
  return ids;
}

async function respondWithCourse(res, course, status = 200) {
  await course.populate('prerequisites', 'code name');
  res.status(status).json({ data: toCourseResponse(course) });
}

// GET /api/courses - the catalogue, filtered and sorted by code (req 19).
export async function listCourses(req, res) {
  const { page, limit, search, major, type, semester, season } = req.validated.query;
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

// GET /api/courses/:courseId - one course with its prerequisites and the courses that require it (req 19).
export async function getCourse(req, res) {
  const course = await findCourseById(req.validated.params.courseId);
  await course.populate('prerequisites', 'code name');
  const requiredBy = await Course.find({ prerequisites: course._id })
    .select('code name')
    .collation(CODE_ORDER)
    .sort({ code: 1 });

  res.json({ data: { ...toCourseResponse(course), requiredBy: requiredBy.map(toCourseSummary) } });
}

// POST /api/courses - adds a course to the catalogue (req 18).
// A new course cannot close a prerequisite loop: no existing course can depend on it yet.
export async function createCourse(req, res) {
  const { prerequisites, ...fields } = req.validated.body;
  await assertCodeIsFree(fields.code);

  const course = new Course({ ...fields, prerequisites: await prerequisiteIdsFor(prerequisites) });
  await saveCourse(course);
  await respondWithCourse(res, course, 201);
}

// PATCH /api/courses/:courseId - updates any of the course's details (req 20).
export async function updateCourse(req, res) {
  const course = await findCourseById(req.validated.params.courseId);
  const { prerequisites, ...fields } = req.validated.body;

  if (fields.code && toCodeKey(fields.code) !== toCodeKey(course.code)) {
    await assertCodeIsFree(fields.code, course._id);
  }

  course.set(fields);

  if (prerequisites) {
    const ids = await prerequisiteIdsFor(prerequisites);
    const cycle = await findPrerequisiteCycle([{ id: course._id, code: course.code, prerequisites: ids }]);
    if (cycle) {
      throw invalidField('prerequisites', `This would create a prerequisite loop: ${cycle.join(' → ')}.`);
    }
    course.prerequisites = ids;
  }

  await saveCourse(course);
  await respondWithCourse(res, course);
}

// DELETE /api/courses/:courseId - removes a course nothing depends on (req 21).
export async function deleteCourse(req, res) {
  const course = await findCourseById(req.validated.params.courseId);

  const usage = await findCourseUsage(course._id);
  if (usage.length > 0) {
    throw new AppError(
      409,
      `${course.code} is still used by ${usage.length} record(s). Remove it from them before deleting.`,
      { code: 'COURSE_IN_USE', details: usage },
    );
  }

  await course.deleteOne();
  res.json({ data: toCourseSummary(course) });
}

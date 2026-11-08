import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import AcademicRecord from '../models/academic-record.js';
import StudentSchedule from '../models/student-schedule.js';

// "csen301" -> "CSEN 301", "DMET603" -> "DMET 603". Mixed-case prefixes such as CHEMp stay as typed.
export function normalizeCourseCode(raw) {
  const compact = String(raw ?? '').trim().replace(/\s+/g, ' ');
  const match = compact.match(/^([A-Za-z]+) ?(\d+)$/);
  if (!match) return compact;
  const [, prefix, number] = match;
  return `${prefix === prefix.toLowerCase() ? prefix.toUpperCase() : prefix} ${number}`;
}

const codeKey = (code) => normalizeCourseCode(code).toUpperCase();

// Staging's Course.code is unique as stored, and the index is case-sensitive.
// This lookup still treats "csen 301" and "CSEN 301" as the same course.
export async function findCourseByCode(code, exceptId) {
  const wanted = codeKey(code);
  const courses = await Course.find(exceptId ? { _id: { $ne: exceptId } } : {}).select('code');
  return courses.find((course) => codeKey(course.code) === wanted) ?? null;
}

export async function resolvePrerequisites(codes) {
  const codeByKey = new Map();
  for (const code of codes) {
    const key = codeKey(code);
    if (!codeByKey.has(key)) codeByKey.set(key, normalizeCourseCode(code));
  }
  const found = await Course.find().select('code');
  const idByKey = new Map(found.map((course) => [codeKey(course.code), course._id]));

  const ids = [];
  const unknown = [];
  for (const [key, code] of codeByKey) {
    const id = idByKey.get(key);
    if (id) ids.push(id);
    else unknown.push(code);
  }
  return { ids, unknown };
}

// `changes` is [{ id, code, prerequisites }] laid over the stored catalogue.
// Returns the loop as codes, or null.
export async function findPrerequisiteCycle(changes) {
  const stored = await Course.find().select('code prerequisites').lean();
  const graph = new Map(stored.map((course) => [String(course._id), course.prerequisites.map(String)]));
  const codeById = new Map(stored.map((course) => [String(course._id), course.code]));
  for (const change of changes) {
    graph.set(String(change.id), change.prerequisites.map(String));
    codeById.set(String(change.id), change.code);
  }

  const state = new Map();
  const path = [];

  function visit(id) {
    if (state.get(id) === 'done') return null;
    if (state.get(id) === 'visiting') return [...path.slice(path.indexOf(id)), id];
    state.set(id, 'visiting');
    path.push(id);
    for (const next of graph.get(id) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    path.pop();
    state.set(id, 'done');
    return null;
  }

  for (const change of changes) {
    const cycle = visit(String(change.id));
    if (cycle) return cycle.map((id) => codeById.get(id) ?? id);
  }
  return null;
}

// Records that would dangle if this course were deleted. Offerings and academic history
// store `courseId` (staging's field name), and other courses store this id in `prerequisites`.
export async function findCourseUsage(courseId) {
  const [dependents, offerings, records, schedules] = await Promise.all([
    Course.find({ prerequisites: courseId }).select('code name').sort({ code: 1 }),
    CourseOffering.find({ courseId }).populate('termId', 'season academicYear'),
    AcademicRecord.find({ courseId }).populate('studentId', 'fullName studentId'),
    StudentSchedule.find({ selectedCourseIds: courseId })
      .populate('studentId', 'fullName studentId').populate('termId', 'season academicYear'),
  ]);

  return [
    ...dependents.map((course) => ({
      source: 'prerequisite',
      id: course._id,
      label: `${course.code} ${course.name}`,
    })),
    ...offerings.map((offering) => ({
      source: 'offering',
      id: offering._id,
      label: offering.termId
        ? `Offered in ${offering.termId.season} ${offering.termId.academicYear}`
        : 'Course offering',
    })),
    ...records.map((record) => ({
      source: 'academic-record',
      id: record._id,
      label: `${record.studentId?.fullName || 'Student'} · ${record.season} ${record.academicYear}`,
    })),
    ...schedules.map((schedule) => ({
      source: 'student-schedule',
      id: schedule._id,
      label: `${schedule.studentId?.fullName || 'Student'} schedule${schedule.termId ? ` · ${schedule.termId.season} ${schedule.termId.academicYear}` : ''}`,
    })),
  ];
}

import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import AppError from '../utils/app-error.js';
import { buildAcademicHistory } from '../utils/academic-history.js';
import { GPA_GRADES, parseGrade, projectGpa, summarizeProjection } from '../utils/gpa-calculator.js';
import { pickCurrentTerm } from '../utils/schedule-view.js';
import { STUDENT_VISIBLE_STATUSES } from '../utils/schedule-visibility.js';

const STUDENT_FIELDS = 'studentId fullName studentType major currentSemester gpa completedHours advisingReasons';

// Current courses first, then remaining curriculum courses. A course whose latest graded attempt
// is a fail is a retake: its new grade replaces that fail
const plannableCourses = (history, scheduled) => {
  const latestGraded = new Map();
  for (const record of history.completed) latestGraded.set(record.id, record);
  const toCourse = (course, current) => {
    const graded = latestGraded.get(course.id);
    const previousGrade = graded?.result === 'failed' ? parseGrade(graded.grade) : null;
    return {
      id: course.id,
      code: course.code,
      name: course.name,
      creditHours: course.creditHours,
      current,
      previousGrade,
    };
  };
  const currentById = new Map(history.current.map((course) => [course.id, course]));
  for (const course of scheduled) {
    const id = String(course._id);
    currentById.set(id, { ...course, id });
  }
  const current = [...currentById.values()].map((course) => toCourse(course, true));
  const currentIds = new Set(current.map((course) => course.id));
  const remaining = history.remaining.filter((course) => !currentIds.has(course.id)).map((course) => toCourse(course, false));
  return [...current, ...remaining];
};

// Decision: a student with no academic record at all (normal students have none) is taken to have
// passed every study-plan course before their current semester, so those are not offered
const withoutEarlierSemesters = async (student, courses) => {
  const plans = await Course.find({ _id: { $in: courses.map((course) => course.id) } }).select('studyPlan').lean();
  const semesterById = new Map(plans.map((course) => [
    String(course._id),
    course.studyPlan.find((plan) => plan.major === student.major)?.semester,
  ]));
  return courses.filter((course) => course.current || !(semesterById.get(course.id) < student.currentSemester));
};

async function currentScheduledCourses(student) {
  const term = pickCurrentTerm(await AcademicTerm.find().select('termStart termEnd').lean());
  if (!term) return [];
  const schedule = await StudentSchedule.findOne({
    studentId: student._id, termId: term._id, status: { $in: STUDENT_VISIBLE_STATUSES[student.studentType] },
  }).select('courseIds slotIds').lean();
  if (!schedule) return [];
  // Template schedules may carry the course only through a teaching slot.
  const offeringIds = await Slot.distinct('offeringId', { _id: { $in: schedule.slotIds ?? [] } });
  const slotCourseIds = await CourseOffering.distinct('courseId', { _id: { $in: offeringIds } });
  return Course.find({ _id: { $in: [...(schedule.courseIds ?? []), ...slotCourseIds] } })
    .select('code name creditHours').sort({ code: 1 }).lean();
}

const loadCalculator = async (userId) => {
  const student = await Student.findById(userId).select(STUDENT_FIELDS).lean();
  if (!student) throw new AppError(404, 'Your student record could not be found');
  const [history, scheduled] = await Promise.all([buildAcademicHistory(student), currentScheduledCourses(student)]);
  let courses = plannableCourses(history, scheduled);
  if (history.transcripts.length === 0) courses = await withoutEarlierSemesters(student, courses);
  return { student, courses };
};

const studentDto = (student) => ({
  studentId: student.studentId,
  studentType: student.studentType,
  currentSemester: student.currentSemester,
  gpa: student.gpa ?? null,
  completedHours: student.completedHours ?? 0,
});

// Sprint 3 GPA calculator: the student's GPA, standing and the courses they can plan a grade for
export const getMyGpaCalculator = async (req, res) => {
  const { student, courses } = await loadCalculator(req.user._id);
  return res.json({
    student: studentDto(student),
    courses,
    grades: GPA_GRADES,
    projection: summarizeProjection({ student, projectedGpa: student.gpa ?? null }),
  });
};

// Sprint 3 GPA calculator: projects the GPA from the expected grades. Nothing is saved
export const previewMyGpa = async (req, res) => {
  const { student, courses } = await loadCalculator(req.user._id);
  const known = new Set(courses.map((course) => course.id));
  if (req.body.courses.some(({ courseId }) => !known.has(courseId))) {
    throw new AppError(400, 'Choose courses from your current or remaining courses only');
  }
  const projectedGpa = projectGpa({ gpa: student.gpa ?? null, completedHours: student.completedHours, courses, selections: req.body.courses });
  if (projectedGpa == null) {
    throw new AppError(409, 'Your GPA has not been recorded yet, so it cannot be projected');
  }
  return res.json({ projection: summarizeProjection({ student, projectedGpa }) });
};

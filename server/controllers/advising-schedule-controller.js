import AcademicRecord from '../models/academic-record.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { mandatorySelectionIssue } from '../utils/advising-schedule.js';
import AppError from '../utils/app-error.js';
import { getAllowance } from '../utils/credit-hours.js';
import { candidateDto, mandatoryCandidates } from '../utils/mandatory-courses.js';
import { advisingTerm } from '../utils/scheduling-preferences.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const STUDENT_FIELDS = 'studentId fullName email major currentSemester gpa advisorId';

const loadStudent = async (user, studentId) => {
  const student = await Student.findOne({ studentId, studentType: 'Advising' }).select(STUDENT_FIELDS).lean();
  if (!student) throw new AppError(404, 'Advising student not found');
  // Req 62: an Advisor works only on students assigned to them; Coordinators on all
  if (user.role === 'advisor' && String(student.advisorId) !== String(user._id)) {
    throw new AppError(403, 'This student is assigned to another advisor');
  }
  return student;
};

// Req 62: drafts belong to the term still open for advising, the same term as the student's preferences
const loadOpenTerm = async () => {
  const term = await advisingTerm();
  if (!term || !isDeadlineOpen(term.advisingDeadline)) throw new AppError(409, 'The advising period is closed');
  return term;
};

const loadCandidates = async (student) => {
  const records = await AcademicRecord.find({ studentId: student._id })
    .populate('courseId', 'code name creditHours studyPlan')
    .lean();
  return mandatoryCandidates(records.filter((record) => record.courseId))
    .map((record) => candidateDto(record, student.major))
    .sort((left, right) => left.course.code.localeCompare(right.course.code));
};

const loadOfferedCourseIds = async (term, candidates) => {
  if (!term) return [];
  const ids = await CourseOffering.find({
    termId: term._id,
    isPublished: true,
    courseId: { $in: candidates.map(({ course }) => course.id) },
  }).distinct('courseId');
  return ids.map(String);
};

const advisingScheduleDto = async (student, term, schedule) => {
  const candidates = await loadCandidates(student);
  const offeredCourseIds = await loadOfferedCourseIds(term, candidates);
  const courseIds = (schedule?.courseIds ?? []).map(String);
  const courses = await Course.find({ _id: { $in: courseIds } }).select('creditHours').lean();
  const selected = courses.reduce((total, course) => total + course.creditHours, 0);
  const allowed = getAllowance(student);
  return {
    student: {
      studentId: student.studentId,
      fullName: student.fullName,
      email: student.email,
      major: student.major ?? null,
      currentSemester: student.currentSemester,
    },
    term: term && {
      id: String(term._id),
      season: term.season,
      academicYear: term.academicYear,
      advisingDeadline: term.advisingDeadline,
    },
    schedule: schedule && {
      id: String(schedule._id),
      status: schedule.status,
      courseIds,
      updatedAt: schedule.updatedAt,
    },
    mandatoryCourses: candidates.map((candidate) => ({
      ...candidate,
      isOffered: offeredCourseIds.includes(candidate.course.id),
      isSelected: courseIds.includes(candidate.course.id),
    })),
    creditHours: { allowed, selected, remaining: allowed == null ? null : allowed - selected },
  };
};

// Req 62
export const getAdvisingSchedule = async (req, res) => {
  const student = await loadStudent(req.user, req.params.studentId);
  const term = await advisingTerm();
  const schedule = term ? await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean() : null;
  return res.json({ advisingSchedule: await advisingScheduleDto(student, term, schedule) });
};

// Req 62: one schedule per student per term, so only the first of two clicks creates it
export const createAdvisingSchedule = async (req, res) => {
  const student = await loadStudent(req.user, req.body.studentId);
  const term = await loadOpenTerm();
  let schedule;
  try {
    schedule = await StudentSchedule.create({ studentId: student._id, termId: term._id });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'This student already has a schedule for this term');
    throw error;
  }
  return res.status(201).json({ advisingSchedule: await advisingScheduleDto(student, term, schedule.toObject()) });
};

// Req 63: replaces the mandatory part of the draft and keeps any other course already in it
export const updateMandatoryCourses = async (req, res) => {
  const student = await loadStudent(req.user, req.params.studentId);
  const term = await loadOpenTerm();
  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id, status: 'Draft' }).lean();
  if (!schedule) throw new AppError(409, 'Create a draft schedule for this student first');

  const candidates = await loadCandidates(student);
  const offeredCourseIds = await loadOfferedCourseIds(term, candidates);
  const selectedIds = req.body.courseIds;
  const issue = mandatorySelectionIssue({ candidates, offeredCourseIds, selectedIds, allowance: getAllowance(student) });
  if (issue) throw new AppError(409, issue);

  const candidateIds = candidates.map(({ course }) => course.id);
  const currentIds = schedule.courseIds.map(String);
  const unselectedIds = currentIds.filter((id) => candidateIds.includes(id) && !selectedIds.includes(id));
  if (unselectedIds.length) {
    const offeringIds = await CourseOffering.find({ termId: term._id, courseId: { $in: unselectedIds } }).distinct('_id');
    if (await Slot.exists({ _id: { $in: schedule.slotIds }, offeringId: { $in: offeringIds } })) {
      throw new AppError(409, 'Remove the assigned slots of a course before unselecting it');
    }
  }

  // The expected course list in the filter stops two editors from overwriting each other
  const updated = await StudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: 'Draft', courseIds: schedule.courseIds },
    { $set: { courseIds: [...currentIds.filter((id) => !candidateIds.includes(id)), ...selectedIds] } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw new AppError(409, 'This draft was changed by someone else. Reload it and try again');
  return res.json({ advisingSchedule: await advisingScheduleDto(student, term, updated) });
};

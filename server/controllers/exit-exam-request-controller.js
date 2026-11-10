import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import CourseOffering from '../models/course-offering.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import Student from '../models/student.js';
import AppError from '../utils/app-error.js';
import { exitExamRecord, nextTerms } from '../utils/exit-exam.js';

const courseDto = (course) => ({ id: String(course._id), code: course.code, name: course.name, creditHours: course.creditHours });

const exitExamRequestDto = (request) => ({
  id: String(request._id),
  student: { studentId: request.studentId.studentId, fullName: request.studentId.fullName },
  course: courseDto(request.courseId),
  reason: request.reason,
  status: request.status,
  requestedBy: request.requestedBy.fullName,
  createdAt: request.createdAt,
});

const populateRequest = (query) => query
  .populate('studentId', 'studentId fullName')
  .populate('courseId', 'code name creditHours')
  .populate('requestedBy', 'fullName');

// Req 108: only the student's assigned Advisor
const loadAssignedStudent = async (user, studentId) => {
  const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('studentId fullName advisorId').lean();
  if (!student) throw new AppError(404, 'Advising student not found');
  if (String(student.advisorId) !== String(user._id)) throw new AppError(403, 'This student is assigned to another advisor');
  return student;
};

// Req 108: everything the rule needs, worked out on the server
const loadEligibility = async (student) => {
  const records = await AcademicRecord.find({ studentId: student._id })
    .populate('courseId', 'code name creditHours')
    .lean();
  const record = exitExamRecord(records);
  if (!record) {
    return { course: null, offeredIn: [], blockingReason: 'An exit exam needs exactly one remaining failed course, and this student does not have that.' };
  }
  const course = record.courseId;
  const terms = nextTerms(await AcademicTerm.find().select('season academicYear termStart').lean());
  const offerings = await CourseOffering.find({ courseId: course._id, termId: { $in: terms.map(({ _id }) => _id) }, isPublished: true })
    .populate('termId', 'season academicYear')
    .lean();
  const offeredIn = offerings.map(({ termId }) => `${termId.season} ${termId.academicYear}`);
  const blockingReason = offeredIn.length > 0
    ? `${course.code} is offered in ${offeredIn.join(', ')}, so it can be repeated before graduation.`
    : null;
  return { course, offeredIn, blockingReason };
};

// Req 108: what the Advisor's form shows
export const getExitExamOptions = async (req, res) => {
  const student = await loadAssignedStudent(req.user, req.validated.studentId);
  const { course, offeredIn, blockingReason } = await loadEligibility(student);
  const pending = await populateRequest(ExitExamRequest.findOne({ studentId: student._id, status: 'Pending' })).lean();
  return res.json({
    options: {
      student: { studentId: student.studentId, fullName: student.fullName },
      course: course && courseDto(course),
      offeredIn,
      blockingReason,
      pendingRequest: pending && exitExamRequestDto(pending),
    },
  });
};

// Req 108: the rule is checked again here, never trusted from the form
export const createExitExamRequest = async (req, res) => {
  const { studentId, courseId, reason } = req.body;
  const student = await loadAssignedStudent(req.user, studentId);
  const { course, blockingReason } = await loadEligibility(student);
  if (blockingReason) throw new AppError(409, blockingReason);
  if (String(course._id) !== courseId) throw new AppError(409, "The student's remaining failed course has changed. Reload the form.");

  let request;
  try {
    request = await ExitExamRequest.create({ studentId: student._id, courseId: course._id, requestedBy: req.user._id, reason });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'This student already has a pending exit-exam request');
    throw error;
  }
  const created = await populateRequest(ExitExamRequest.findById(request._id)).lean();
  return res.status(201).json({ request: exitExamRequestDto(created) });
};
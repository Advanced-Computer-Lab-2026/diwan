import User from '../models/user-model.js';
import AppError from '../utils/app-error.js';
import { ROLES, STUDENT_TYPES } from '../config/constants.js';
import { getWorkflowSummary } from '../utils/workflow-summary.js';

const ADVISING_STUDENT = { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING };

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toStudentSummary = (student, summary) => ({
  id: student._id,
  fullName: student.fullName,
  email: student.email,
  studentId: student.student.studentId,
  major: student.student.major,
  currentSemester: student.student.currentSemester,
  assignedAdvisor: student.student.assignedAdvisor ? {
    id: student.student.assignedAdvisor._id,
    fullName: student.student.assignedAdvisor.fullName,
  } : null,
  advisingReason: student.student.advisingReason,
  workflowStatus: summary.status,
  blockingStep: summary.blockingStep,
  lastUpdate: summary.updatedAt,
});

// Req 50-52: list, search and filter advising students.
export async function listStudents(req, res) {
  const { page, limit, q, advisor, major, advisingReason, status, requestType } = req.validated.query;
  const filter = { ...ADVISING_STUDENT };

  if (major) filter['student.major'] = major;
  if (advisingReason) filter['student.advisingReason'] = advisingReason;

  if (advisor) {
    filter['student.assignedAdvisor'] = advisor === 'me' ? req.user._id : advisor;
  }

  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [
      { fullName: pattern },
      { email: pattern },
      { 'student.studentId': pattern },
    ];
  }

  const students = await User.find(filter)
    .populate('student.assignedAdvisor', 'fullName')
    .sort({ fullName: 1 });

  // Apply calculated filters (Req 52) before pagination.
  const processedStudents = students
    .map(student => {
      const summary = getWorkflowSummary(student);
      return { student, summary };
    })
    .filter(({ summary }) => {
      const statusMatch = !status || summary.status === status;
      const typeMatch = !requestType || summary.pendingRequestType === requestType;
      return statusMatch && typeMatch;
    })
    .map(({ student, summary }) => toStudentSummary(student, summary));

  const total = processedStudents.length;
  const data = processedStudents.slice((page - 1) * limit, page * limit);

  res.json({ data, page, limit, total });
}

// Req 53: open an advising student's details.
export async function getStudentDetails(req, res) {
  const { studentId } = req.validated.params;

  const student = await User.findOne({
    ...ADVISING_STUDENT,
    'student.studentId': studentId
  }).populate('student.assignedAdvisor', 'fullName');

  if (!student) {
    throw new AppError(404, 'No advising student has this student ID.', { code: 'STUDENT_NOT_FOUND' });
  }

  const summary = getWorkflowSummary(student);
  const summaryData = toStudentSummary(student, summary);

  res.json({
    data: {
      ...summaryData,
      gpa: student.student.gpa,
      completedHours: student.student.completedHours,
      academicStanding: student.student.academicStanding,
    },
  });
}
// Req 52: the advisors the Advisor filter can choose from.
export async function listAdvisorOptions(req, res) {
  const advisors = await User.find({ role: ROLES.ADVISOR, isAdvisingMember: true })
    .select('fullName')
    .sort({ fullName: 1 });
  res.json({ data: advisors.map((advisor) => ({ id: advisor._id, fullName: advisor.fullName })) });
}

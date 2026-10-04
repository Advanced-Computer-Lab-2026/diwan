import User from '../models/user-model.js';
import AdvisorAssignment from '../models/advisor-assignment-model.js';
import AppError from '../utils/app-error.js';
import { ROLES, STUDENT_TYPES } from '../config/constants.js';

const ADVISING_STUDENT = { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING };

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const toPerson = (user) => (user ? { id: user._id, fullName: user.fullName, email: user.email } : null);

function toStudentSummary(student) {
  return {
    id: student._id,
    fullName: student.fullName,
    email: student.email,
    studentId: student.student.studentId,
    major: student.student.major,
    currentSemester: student.student.currentSemester,
    isActive: student.isActive,
    advisor: toPerson(student.student.assignedAdvisor),
  };
}

async function findAdvisingStudent(studentId) {
  const student = await User.findOne({ ...ADVISING_STUDENT, 'student.studentId': studentId }).populate(
    'student.assignedAdvisor',
    'fullName email',
  );
  if (!student) {
    throw new AppError(404, 'No advising student has this student ID.', { code: 'STUDENT_NOT_FOUND' });
  }
  return student;
}

// GET /api/advisors/assignments - advising students and their current advisor (req 14).
export async function listAssignments(req, res) {
  const { page, limit, search, status } = req.validated.query;
  const filter = { ...ADVISING_STUDENT };

  if (status === 'assigned') filter['student.assignedAdvisor'] = { $ne: null };
  if (status === 'unassigned') filter['student.assignedAdvisor'] = null;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ fullName: pattern }, { email: pattern }, { 'student.studentId': pattern }];
  }

  const [students, total] = await Promise.all([
    User.find(filter)
      .populate('student.assignedAdvisor', 'fullName email')
      .sort({ fullName: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  res.json({ data: students.map(toStudentSummary), page, limit, total });
}

// PUT /api/advisors/assignments/:studentId - assigns or reassigns an advisor (req 14).
// Only the advisor reference and the history change; the student's schedule, requests and plans are untouched.
export async function assignAdvisor(req, res) {
  const { studentId } = req.validated.params;
  const { advisorEmail } = req.validated.body;

  const student = await findAdvisingStudent(studentId);
  const advisor = await User.findOne({ email: advisorEmail, role: ROLES.ADVISOR });

  if (!advisor) {
    throw new AppError(404, 'No advisor account uses this GUC email.', { code: 'ADVISOR_NOT_FOUND' });
  }
  if (!advisor.isActive || !advisor.isAdvisingMember) {
    throw new AppError(409, `${advisor.fullName} is not an active member of the advising system.`, {
      code: 'ADVISOR_NOT_AVAILABLE',
    });
  }

  const previousAdvisor = student.student.assignedAdvisor;
  if (previousAdvisor && String(previousAdvisor._id) === String(advisor._id)) {
    throw new AppError(409, `${advisor.fullName} is already ${student.fullName}'s advisor.`, {
      code: 'ALREADY_ASSIGNED',
    });
  }

  // Matching on the previous advisor makes two Coordinators reassigning at once safe: only one update wins.
  const { modifiedCount } = await User.updateOne(
    { _id: student._id, 'student.assignedAdvisor': previousAdvisor?._id ?? null },
    { $set: { 'student.assignedAdvisor': advisor._id } },
  );
  if (modifiedCount === 0) {
    throw new AppError(409, 'This student\'s advisor was just changed by someone else. Refresh and try again.', {
      code: 'ASSIGNMENT_CHANGED',
    });
  }

  const now = new Date();
  await AdvisorAssignment.updateMany(
    { student: student._id, endedAt: null },
    { $set: { endedAt: now, endedBy: req.user._id } },
  );
  await AdvisorAssignment.create({
    student: student._id,
    advisor: advisor._id,
    assignedBy: req.user._id,
    assignedAt: now,
  });

  student.student.assignedAdvisor = advisor;
  res.json({
    data: { ...toStudentSummary(student), previousAdvisor: toPerson(previousAdvisor) },
  });
}

// GET /api/advisors/assignments/:studentId/history - every advisor the student has had, newest first.
export async function getAssignmentHistory(req, res) {
  const student = await findAdvisingStudent(req.validated.params.studentId);

  const history = await AdvisorAssignment.find({ student: student._id })
    .populate('advisor', 'fullName email')
    .populate('assignedBy', 'fullName email')
    .sort({ assignedAt: -1 });

  res.json({
    data: history.map((entry) => ({
      id: entry._id,
      advisor: toPerson(entry.advisor),
      assignedBy: toPerson(entry.assignedBy),
      assignedAt: entry.assignedAt,
      endedAt: entry.endedAt,
    })),
  });
}

// GET /api/advisors/my-advisor - the logged-in advising student's advisor (req 15).
export async function getMyAdvisor(req, res) {
  if (req.user.student?.studentType !== STUDENT_TYPES.ADVISING) {
    throw new AppError(403, 'Only advising students have an assigned advisor.', { code: 'NOT_ADVISING_STUDENT' });
  }

  const advisorId = req.user.student.assignedAdvisor;
  const advisor = advisorId ? await User.findById(advisorId).select('fullName email') : null;

  res.json({ data: { advisor: toPerson(advisor) } });
}

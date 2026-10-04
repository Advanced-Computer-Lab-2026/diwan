import User from '../models/user-model.js';
import AppError from '../utils/app-error.js';
import sendEmail from '../utils/send-email.js';
import { advisorAddedEmail, advisorRemovedEmail } from '../utils/email-templates.js';
import { ROLES, STUDENT_TYPES } from '../config/constants.js';

function toAdvisorSummary(advisor, assignedStudentCount) {
  return {
    id: advisor._id,
    fullName: advisor.fullName,
    email: advisor.email,
    isActive: advisor.isActive,
    isAdvisingMember: advisor.isAdvisingMember,
    ...(assignedStudentCount !== undefined && { assignedStudentCount }),
  };
}

// Req 13. The membership change is already saved, so a failed email must not fail the request.
function notifyAdvisor(advisor, template, coordinator) {
  sendEmail({
    to: advisor.email,
    ...template({ fullName: advisor.fullName, coordinatorName: coordinator.fullName }),
  }).catch((error) => console.error(`Advisor email to ${advisor.email} failed:`, error.message));
}

// Advisor accounts already exist (there is no sign-up); this only finds them.
async function findAdvisorByEmail(email) {
  const advisor = await User.findOne({ email, role: ROLES.ADVISOR });
  if (!advisor) {
    throw new AppError(404, 'No advisor account uses this GUC email.', { code: 'ADVISOR_NOT_FOUND' });
  }
  return advisor;
}

function countAssignedStudents(advisorIds) {
  return User.aggregate([
    {
      $match: {
        role: ROLES.STUDENT,
        'student.studentType': STUDENT_TYPES.ADVISING,
        'student.assignedAdvisor': { $in: advisorIds },
      },
    },
    { $group: { _id: '$student.assignedAdvisor', count: { $sum: 1 } } },
  ]);
}

// GET /api/advisors - advisors currently in the advising system.
export async function listAdvisors(req, res) {
  const { page, limit } = req.validated.query;
  const filter = { role: ROLES.ADVISOR, isAdvisingMember: true };

  const [advisors, total] = await Promise.all([
    User.find(filter)
      .sort({ fullName: 1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  const counts = await countAssignedStudents(advisors.map((advisor) => advisor._id));
  const countByAdvisor = new Map(counts.map(({ _id, count }) => [String(_id), count]));

  res.json({
    data: advisors.map((advisor) =>
      toAdvisorSummary(advisor, countByAdvisor.get(String(advisor._id)) ?? 0),
    ),
    page,
    limit,
    total,
  });
}

// GET /api/advisors/lookup?email= - shows the advisor's full name before adding (req 11).
export async function lookupAdvisor(req, res) {
  const advisor = await findAdvisorByEmail(req.validated.query.email);
  res.json({ data: toAdvisorSummary(advisor) });
}

// POST /api/advisors - adds an existing advisor account to the advising system (req 11).
export async function addAdvisor(req, res) {
  const advisor = await findAdvisorByEmail(req.validated.body.email);

  if (!advisor.isActive) {
    throw new AppError(409, 'This advisor account is deactivated and cannot be added.', {
      code: 'ACCOUNT_INACTIVE',
    });
  }
  if (advisor.isAdvisingMember) {
    throw new AppError(409, `${advisor.fullName} is already in the advising system.`, {
      code: 'ADVISOR_ALREADY_ADDED',
    });
  }

  advisor.isAdvisingMember = true;
  await advisor.save();
  notifyAdvisor(advisor, advisorAddedEmail, req.user);

  res.json({ data: toAdvisorSummary(advisor, 0) });
}

// DELETE /api/advisors/:email - removes an advisor from the advising system (req 12).
// The account and every past action stay in the database; only the membership flag changes.
export async function removeAdvisor(req, res) {
  const advisor = await findAdvisorByEmail(req.validated.params.email);

  if (!advisor.isAdvisingMember) {
    throw new AppError(409, `${advisor.fullName} is not in the advising system.`, {
      code: 'ADVISOR_NOT_IN_SYSTEM',
    });
  }

  // Students must be reassigned first so no advising student is left without an advisor.
  const [assigned] = await countAssignedStudents([advisor._id]);
  if (assigned) {
    throw new AppError(
      409,
      `${advisor.fullName} still has ${assigned.count} assigned advising student(s). Reassign them before removing this advisor.`,
      { code: 'ADVISOR_HAS_STUDENTS', details: [{ path: 'assignedStudentCount', count: assigned.count }] },
    );
  }

  advisor.isAdvisingMember = false;
  await advisor.save();
  notifyAdvisor(advisor, advisorRemovedEmail, req.user);

  res.json({ data: toAdvisorSummary(advisor, 0) });
}

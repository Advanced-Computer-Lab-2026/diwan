import Advisor from '../models/advisor.js';
import Student from '../models/student.js';
import { notifyAdvisor } from '../utils/advisor-emails.js';

const STAFF_EMAIL = /^[^\s@]+@guc\.edu\.eg$/;

const normalizeEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');

const toAdvisorSummary = (advisor, assignedStudentCount) => ({
  id: advisor._id,
  fullName: advisor.fullName,
  email: advisor.email,
  isActive: advisor.isActive,
  inAdvisingSystem: advisor.inAdvisingSystem,
  ...(assignedStudentCount !== undefined && { assignedStudentCount }),
});

// Advisor accounts already exist (there is no sign-up), so add/remove only finds them.
// Returns the advisor, or sends the error response and returns null.
const findAdvisorByEmail = async (rawEmail, res) => {
  const email = normalizeEmail(rawEmail);
  if (!STAFF_EMAIL.test(email)) {
    res.status(400).json({ message: 'Enter the advisor\'s GUC email (ending in @guc.edu.eg)' });
    return null;
  }
  const advisor = await Advisor.findOne({ email });
  if (!advisor) {
    res.status(404).json({ message: 'No advisor account uses this GUC email' });
    return null;
  }
  return advisor;
};

const countAssignedStudents = async (advisorIds) => {
  const counts = await Student.aggregate([
    { $match: { studentType: 'Advising', advisorId: { $in: advisorIds } } },
    { $group: { _id: '$advisorId', count: { $sum: 1 } } },
  ]);
  return new Map(counts.map(({ _id, count }) => [String(_id), count]));
};

// GET /api/advisors: advisors in the advising system (reqs 11-12)
export const listAdvisors = async (req, res) => {
  try {
    const advisors = await Advisor.find({ inAdvisingSystem: true }).sort({ fullName: 1 });
    const countByAdvisor = await countAssignedStudents(advisors.map((advisor) => advisor._id));
    res.status(200).json({
      advisors: advisors.map((advisor) => toAdvisorSummary(advisor, countByAdvisor.get(String(advisor._id)) ?? 0)),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/advisors/lookup?email=: the advisor's full name, shown before adding (req 11)
export const lookupAdvisor = async (req, res) => {
  try {
    const advisor = await findAdvisorByEmail(req.query.email, res);
    if (!advisor) return;
    res.status(200).json({ advisor: toAdvisorSummary(advisor) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/advisors { email }: adds an existing advisor account to the advising system (req 11)
export const addAdvisor = async (req, res) => {
  try {
    const advisor = await findAdvisorByEmail(req.body?.email, res);
    if (!advisor) return;

    if (!advisor.isActive) {
      return res.status(409).json({ message: 'This advisor account is deactivated and cannot be added' });
    }
    if (advisor.inAdvisingSystem) {
      return res.status(409).json({ message: `${advisor.fullName} is already in the advising system` });
    }

    advisor.inAdvisingSystem = true;
    advisor.addedBy = req.user._id;
    advisor.addedAt = new Date();
    await advisor.save();

    const emailSent = await notifyAdvisor(advisor, 'added', req.user);

    res.status(200).json({
      message: `${advisor.fullName} was added to the advising system`,
      advisor: toAdvisorSummary(advisor, 0),
      emailSent,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// DELETE /api/advisors/:email: removes an advisor from the advising system (req 12).
// The account and every past action stay in the database; only inAdvisingSystem changes.
// Their advising students lose the advisor and are flagged (advisorRemovedAt) for the
// Coordinator to reassign on the assignments page (req 14).
export const removeAdvisor = async (req, res) => {
  try {
    const advisor = await findAdvisorByEmail(req.params.email, res);
    if (!advisor) return;

    if (!advisor.inAdvisingSystem) {
      return res.status(409).json({ message: `${advisor.fullName} is not in the advising system` });
    }

    advisor.inAdvisingSystem = false;
    await advisor.save();

    const now = new Date();
    const { modifiedCount: flaggedStudentCount } = await Student.updateMany(
      { studentType: 'Advising', advisorId: advisor._id },
      {
        $set: {
          advisorId: null,
          advisorRemovedAt: now,
          'advisorHistory.$[current].endedAt': now,
          'advisorHistory.$[current].endReason': 'advisorRemoved',
        },
      },
      { arrayFilters: [{ 'current.advisorId': advisor._id, 'current.endedAt': null }] }
    );
    const emailSent = await notifyAdvisor(advisor, 'removed', req.user);

    res.status(200).json({
      message: `${advisor.fullName} was removed from the advising system`,
      advisor: toAdvisorSummary(advisor, 0),
      flaggedStudentCount,
      emailSent,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

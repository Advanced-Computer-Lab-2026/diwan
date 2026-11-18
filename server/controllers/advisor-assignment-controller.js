import Advisor from '../models/advisor.js';
import User from '../models/user.js';
import Student from '../models/student.js';
import { notify } from '../utils/notify.js';

const STAFF_EMAIL = /^[^\s@]+@guc\.edu\.eg$/;
const STUDENT_ID = /^\d+-\d+$/;
const STATUSES = ['all', 'assigned', 'unassigned', 'flagged'];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const toPerson = (user) => (user ? { id: user._id, fullName: user.fullName, email: user.email } : null);

const toStudentSummary = (student) => ({
  id: student._id,
  fullName: student.fullName,
  email: student.email,
  studentId: student.studentId,
  major: student.major,
  currentSemester: student.currentSemester,
  isActive: student.isActive,
  advisor: toPerson(student.advisorId),
  // Req 12: the advisor was removed from the advising system, so the student needs a new one
  needsReassignment: Boolean(student.advisorRemovedAt),
  advisorRemovedAt: student.advisorRemovedAt,
});

// Returns the advising student, or sends the error response and returns null.
const findAdvisingStudent = async (studentId, res) => {
  if (!STUDENT_ID.test(studentId)) {
    res.status(400).json({ message: 'Student IDs look like 64-12345' });
    return null;
  }
  const student = await Student.findOne({ studentId, studentType: 'Advising' }).populate('advisorId', 'fullName email');
  if (!student) {
    res.status(404).json({ message: 'No advising student has this student ID' });
    return null;
  }
  return student;
};

// GET /api/advisors/assignments?search=&status=all|assigned|unassigned|flagged (req 14)
// Students flagged by an advisor removal (req 12) are listed first.
export const listAssignments = async (req, res) => {
  try {
    const status = req.query.status ?? 'all';
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ message: `status must be one of: ${STATUSES.join(', ')}` });
    }

    const filter = { studentType: 'Advising' };
    if (status === 'assigned') filter.advisorId = { $ne: null };
    if (status === 'unassigned') filter.advisorId = null;
    if (status === 'flagged') filter.advisorRemovedAt = { $ne: null };

    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ fullName: pattern }, { email: pattern }, { studentId: pattern }];
    }

    const students = await Student.find(filter)
      .populate('advisorId', 'fullName email')
      .sort({ advisorRemovedAt: -1, fullName: 1 });
    res.status(200).json({ students: students.map(toStudentSummary) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// PUT /api/advisors/assignments/:studentId { advisorEmail }: assigns or reassigns an advisor (req 14).
// Only advisorId and advisorHistory change; the student's schedule, requests and plans are untouched.
export const assignAdvisor = async (req, res) => {
  try {
    const student = await findAdvisingStudent(req.params.studentId, res);
    if (!student) return;

    const advisorEmail = typeof req.body?.advisorEmail === 'string' ? req.body.advisorEmail.trim().toLowerCase() : '';
    if (!STAFF_EMAIL.test(advisorEmail)) {
      return res.status(400).json({ message: 'Choose an advisor by their GUC email' });
    }
    const advisor = await Advisor.findOne({ email: advisorEmail });
    if (!advisor) {
      return res.status(404).json({ message: 'No advisor account uses this GUC email' });
    }
    if (!advisor.isActive || !advisor.inAdvisingSystem) {
      return res.status(409).json({ message: `${advisor.fullName} is not an active member of the advising system` });
    }

    const previousAdvisor = student.advisorId;
    if (previousAdvisor && previousAdvisor._id.equals(advisor._id)) {
      return res.status(409).json({ message: `${advisor.fullName} is already ${student.fullName}'s advisor` });
    }

    // Matching on the previous advisor makes two Coordinators reassigning at once safe: only one update wins.
    const now = new Date();
    const { modifiedCount } = await Student.updateOne(
      { _id: student._id, advisorId: previousAdvisor?._id ?? null },
      {
        $set: {
          advisorId: advisor._id,
          assignedBy: req.user._id,
          advisorRemovedAt: null,
          'advisorHistory.$[current].endedAt': now,
          'advisorHistory.$[current].endReason': 'reassigned',
        },
      },
      { arrayFilters: [{ 'current.endedAt': null }] }
    );
    if (modifiedCount === 0) {
      return res.status(409).json({ message: 'This student\'s advisor was just changed by someone else. Refresh and try again' });
    }
    await Student.updateOne(
      { _id: student._id },
      { $push: { advisorHistory: { advisorId: advisor._id, assignedBy: req.user._id, assignedAt: now } } }
    );

    await notify(advisor._id, `You were assigned ${student.fullName} (${student.studentId}) as an advising student.`, { email: 'You were assigned an advising student' });
    // Sprint 1 feedback: the student is told (in-app and by email) who their advisor now is
    await notify(student._id, `Your advisor is now ${advisor.fullName} (${advisor.email}).`, { email: 'Your advisor has changed' });

    res.status(200).json({
      message: previousAdvisor
        ? `${student.fullName} was reassigned from ${previousAdvisor.fullName} to ${advisor.fullName}`
        : `${student.fullName} was assigned to ${advisor.fullName}`,
      student: {
        ...toStudentSummary(student),
        advisor: toPerson(advisor),
        needsReassignment: false,
        advisorRemovedAt: null,
      },
      previousAdvisor: toPerson(previousAdvisor),
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/advisors/assignments/:studentId/history: every advisor the student has had, newest first (req 14)
export const getAssignmentHistory = async (req, res) => {
  try {
    const student = await findAdvisingStudent(req.params.studentId, res);
    if (!student) return;

    const ids = student.advisorHistory.flatMap((entry) => [entry.advisorId, entry.assignedBy]);
    const people = await User.find({ _id: { $in: ids } }).select('fullName email');
    const personById = new Map(people.map((person) => [String(person._id), person]));

    const history = [...student.advisorHistory]
      .sort((first, second) => second.assignedAt - first.assignedAt)
      .map((entry) => ({
        advisor: toPerson(personById.get(String(entry.advisorId))),
        assignedBy: toPerson(personById.get(String(entry.assignedBy))),
        assignedAt: entry.assignedAt,
        endedAt: entry.endedAt ?? null,
        endReason: entry.endReason ?? null,
      }));
    res.status(200).json({ history });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// GET /api/advisors/my-advisor: the logged-in advising student's own advisor (req 15).
// It only reads req.user, so a student can never see another student's assignment.
export const getMyAdvisor = async (req, res) => {
  try {
    if (req.user.studentType !== 'Advising') {
      return res.status(403).json({ message: 'Only advising students have an assigned advisor' });
    }
    const advisor = req.user.advisorId ? await Advisor.findById(req.user.advisorId).select('fullName email') : null;
    res.status(200).json({ advisor: toPerson(advisor), advisorRemoved: Boolean(req.user.advisorRemovedAt) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

import AcademicTerm from '../models/academic-term.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { getScheduleAccess } from '../utils/schedule-visibility.js';
import { buildScheduleView, pickCurrentTerm } from '../utils/schedule-view.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const findTerm = async (termId) =>
  termId ? AcademicTerm.findById(termId).lean() : pickCurrentTerm(await AcademicTerm.find().lean());

// Reqs 31-33: one student's schedule for a term, if the logged-in user may see it
const sendSchedule = async (req, res, student) => {
  const term = await findTerm(req.validated?.termId);
  if (!term) return res.status(404).json({ message: 'Academic term not found' });

  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean();
  const termName = `${term.season} ${term.academicYear}`;
  if (!schedule) return res.status(404).json({ message: `There is no schedule for ${termName} yet` });

  const access = getScheduleAccess(req.user, student, schedule);
  if (access === 'forbidden') {
    return res.status(403).json({ message: "You do not have permission to view this student's schedule" });
  }
  if (access === 'not-ready') {
    return res.status(404).json({ message: `Your ${termName} schedule is not ready yet. It appears here once your advisor completes it` });
  }

  const slots = await Slot.find({ _id: { $in: schedule.slotIds } })
    .populate({
      path: 'offeringId',
      select: 'courseId instructorIds',
      populate: [
        { path: 'courseId', select: 'code name creditHours' },
        { path: 'instructorIds', select: 'fullName email office' },
      ],
    })
    // Sprint 3: each group's own lecturer or TA
    .populate({ path: 'instructorIds', select: 'fullName email office' })
    .lean();

  const view = buildScheduleView({ student, term, schedule, slots });
  if (req.user.role === 'student' && student.studentType === 'Advising') {
    const openForReview = schedule.status === 'Ready for Student Review' && Boolean(term.advisingDeadline) && isDeadlineOpen(term.advisingDeadline);
    // Req 40: the request endpoint operates on the current term, including when opened from a notification.
    view.canRequestSlotChange = openForReview && (!req.validated?.termId || term._id.equals((await findTerm())?._id));
  }
  return res.json(view);
};

// GET /api/schedules/me (reqs 31-33): the logged-in student's own schedule
export const getMySchedule = (req, res) => sendSchedule(req, res, req.user);

// GET /api/schedules/students/:studentId (req 31): staff open any student's schedule
export const getStudentSchedule = async (req, res) => {
  const student = await Student.findOne({ studentId: req.params.studentId.trim() });
  if (!student) return res.status(404).json({ message: `No student with ID ${req.params.studentId}` });
  return sendSchedule(req, res, student);
};

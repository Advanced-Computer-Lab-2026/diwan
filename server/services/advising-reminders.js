import AcademicTerm from '../models/academic-term.js';
import AdvisingReminder from '../models/advising-reminder.js';
import Coordinator from '../models/coordinator.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { dueReminder, summarizeOpenSchedules } from '../utils/advising-reminders.js';
import { notifyAdvisorOfOpenSchedules, notifyCoordinatorOfOpenSchedules } from '../utils/notifications.js';

const CHECK_EVERY_MS = 60 * 60 * 1000;

// Creating the row first means two checks running at once cannot both send the same reminder
const claim = async (userId, termId, daysBefore) => {
  try {
    await AdvisingReminder.create({ userId, termId, daysBefore });
    return true;
  } catch (error) {
    if (error.code === 11000) return false;
    throw error;
  }
};

// Req 121: for every term whose advising deadline is 7, 3 or 1 days away, reminds each advisor of
// their assigned students' open schedules and each coordinator of the totals. Returns how many were sent.
export const sendAdvisingReminders = async (now = new Date()) => {
  let sent = 0;
  for (const term of await AcademicTerm.find().lean()) {
    const due = dueReminder(term.advisingDeadline, now);
    if (!due) continue;

    const students = await Student.find({ studentType: 'Advising', isActive: true })
      .select('fullName studentId advisorId')
      .sort({ fullName: 1, studentId: 1 })
      .lean();
    const schedules = await StudentSchedule.find({ termId: term._id, studentId: { $in: students.map((student) => student._id) } })
      .select('studentId status')
      .lean();
    const { open, byAdvisor, unassigned } = summarizeOpenSchedules(students, schedules);
    const reminder = { term, days: due.days, deadline: term.advisingDeadline };

    for (const [advisorId, advisorStudents] of byAdvisor) {
      if (await claim(advisorId, term._id, due.daysBefore)) {
        sent += await notifyAdvisorOfOpenSchedules({ ...reminder, advisor: advisorId, students: advisorStudents });
      }
    }
    if (open.length === 0) continue;
    for (const coordinator of await Coordinator.find({ isActive: true }).select('_id').lean()) {
      if (await claim(coordinator._id, term._id, due.daysBefore)) {
        sent += await notifyCoordinatorOfOpenSchedules({
          ...reminder, coordinator: coordinator._id, openCount: open.length, unassignedCount: unassigned.length,
        });
      }
    }
  }
  return sent;
};

// Checks once now and then every hour while the server runs. Only server.js starts it, so tests
// that import app.js never send reminders on their own.
export const startAdvisingReminders = () => {
  const check = () => sendAdvisingReminders().catch((error) => console.error(`Advising reminders failed: ${error.message}`));
  check();
  return setInterval(check, CHECK_EVERY_MS).unref();
};

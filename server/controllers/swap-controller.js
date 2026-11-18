import AcademicTerm from '../models/academic-term.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import { buildScheduleView, pickCurrentTerm } from '../utils/schedule-view.js';

// The slots with their course and instructors, as buildScheduleView needs them
const findSlots = (slotIds) => Slot.find({ _id: { $in: slotIds } })
  .populate({
    path: 'offeringId',
    select: 'courseId instructorIds',
    populate: [
      { path: 'courseId', select: 'code name creditHours' },
      { path: 'instructorIds', select: 'fullName' },
    ],
  })
  .lean();

// A schedule's course codes as one sorted string, e.g. "CSEN 501,MATH 501"
const courseCodes = (slots) => [...new Set(slots.map((slot) => slot.offeringId.courseId.code))].sort().join(',');

// GET /api/swaps/eligible-groups (req 34): the groups (Group 1 · Tutorial 8) a normal student can swap into,
// i.e. published groups in the same term with exactly the same courses, each with its full weekly schedule
export const getEligibleGroups = async (req, res) => {
  const student = req.user;
  if (student.studentType !== 'Normal') {
    return res.status(403).json({ message: 'Only normal students can swap their group' });
  }

  const term = pickCurrentTerm(await AcademicTerm.find().lean());
  if (!term) return res.status(404).json({ message: 'There is no current academic term' });
  const termName = `${term.season} ${term.academicYear}`;

  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id, status: 'Processed' })
    .populate('templateId', 'major semester lectureGroup tutorialGroup')
    .lean();
  if (!schedule?.templateId) {
    return res.status(404).json({ message: `You are not in a group for ${termName} yet` });
  }
  const myCodes = courseCodes(await findSlots(schedule.slotIds));

  const templates = await ScheduleTemplate.find({ termId: term._id, isPublished: true, _id: { $ne: schedule.templateId._id } })
    .sort({ major: 1, semester: 1, lectureGroup: 1, tutorialGroup: 1 })
    .lean();
  const slots = await findSlots(templates.flatMap((template) => template.slotIds));
  const slotsById = new Map(slots.map((slot) => [String(slot._id), slot]));

  const groups = [];
  for (const template of templates) {
    const groupSlots = template.slotIds.map((id) => slotsById.get(String(id))).filter(Boolean);
    // Skip a template whose groups were deleted (it needs an update first) or whose courses differ
    if (groupSlots.length !== template.slotIds.length || courseCodes(groupSlots) !== myCodes) continue;

    const { courses, calendar, daysOff, totalCreditHours } = buildScheduleView({ student, term, schedule: template, slots: groupSlots });
    const { major, semester, lectureGroup, tutorialGroup } = template;
    groups.push({ id: template._id, major, semester, lectureGroup, tutorialGroup, courses, calendar, daysOff, totalCreditHours });
  }

  const { major, semester, lectureGroup, tutorialGroup } = schedule.templateId;
  return res.json({
    term: { id: String(term._id), season: term.season, academicYear: term.academicYear },
    currentGroup: { major, semester, lectureGroup, tutorialGroup },
    groups,
  });
};
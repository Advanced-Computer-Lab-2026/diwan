import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { bachelorCompanions, bachelorEligibility } from '../utils/bachelor-project.js';
import { isAdvisingOpen } from '../utils/scheduling-preferences.js';
import { withTermMutation } from '../services/term-mutation.js';

const findStudent = (req) => Student.findOne({
  studentId: req.params.studentId.trim(), studentType: 'Advising',
}).select('_id studentId fullName major').lean();

const loadContext = async (student) => {
  const [courses, records, terms, schedules] = await Promise.all([
    Course.find().select('code name creditHours type studyPlan').lean(),
    AcademicRecord.find({ studentId: student._id }).select('courseId academicYear season result').lean(),
    AcademicTerm.find().sort({ termStart: 1 }).lean(),
    StudentSchedule.find({ studentId: student._id }).lean(),
  ]);
  const slots = await Slot.find({ _id: { $in: schedules.flatMap(({ slotIds }) => slotIds) } })
    .populate('offeringId', 'courseId termId').lean();
  const courseMap = new Map(courses.map((course) => [String(course._id), course]));
  const slotMap = new Map(slots.map((slot) => [String(slot._id), slot]));
  const companions = new Map(schedules.map((schedule) => {
    const selected = (schedule.selectedCourseIds ?? []).map((id) => courseMap.get(String(id)));
    // Existing schedules also carry course selections through their assigned slots.
    for (const id of schedule.slotIds) {
      const offering = slotMap.get(String(id))?.offeringId;
      selected.push(String(offering?.termId) === String(schedule.termId)
        ? courseMap.get(String(offering.courseId)) : null);
    }
    return [String(schedule.termId), bachelorCompanions(selected)];
  }));
  return { terms, schedules, companions, eligibility: bachelorEligibility({ major: student.major, courses, records }) };
};

const projectView = (student, context) => ({
  student: { studentId: student.studentId, fullName: student.fullName },
  eligibility: context.eligibility,
  terms: context.terms.filter(({ season }) => ['Winter', 'Spring'].includes(season)).map((term) => {
    const schedule = context.schedules.find((candidate) => String(candidate.termId) === String(term._id));
    return {
      id: String(term._id), season: term.season, academicYear: term.academicYear,
      advisingDeadline: term.advisingDeadline,
      status: schedule?.status ?? null, version: schedule ? schedule.__v : null,
      selected: Boolean(schedule?.bachelorProject), selectedAt: schedule?.bachelorProject?.selectedAt ?? null,
      canEdit: isAdvisingOpen(term) && (!schedule || schedule.status === 'Draft'),
      companions: context.companions.get(String(term._id)) ?? bachelorCompanions([]),
    };
  }),
});

export const getBachelorProject = async (req, res) => {
  const student = await findStudent(req);
  if (!student) return res.status(404).json({ message: 'Advising student not found' });
  return res.json(projectView(student, await loadContext(student)));
};

export const saveBachelorProject = (req, res) => withTermMutation(req.body.termId, async () => {
  const student = await findStudent(req);
  if (!student) return res.status(404).json({ message: 'Advising student not found' });
  const { selected, version } = req.body;
  const termId = req.body.termId.toLowerCase();
  const context = await loadContext(student);
  const term = context.terms.find((candidate) => String(candidate._id) === termId);
  if (!term) return res.status(404).json({ message: 'Academic term not found' });
  if (!['Winter', 'Spring'].includes(term.season)) {
    return res.status(409).json({ message: 'The bachelor project must be taken in Winter or Spring' });
  }
  if (!isAdvisingOpen(term)) return res.status(409).json({ message: 'The advising period is closed' });

  const schedule = context.schedules.find((candidate) => String(candidate.termId) === termId);
  if (schedule && schedule.status !== 'Draft') {
    return res.status(409).json({ message: 'Only a Draft schedule can be edited' });
  }
  if ((schedule ? schedule.__v : null) !== version || (!schedule && !selected)) {
    return res.status(409).json({ message: 'The schedule changed. Reload the bachelor-project panel and try again.' });
  }
  if (selected && !context.eligibility.eligible) {
    return res.status(409).json({ message: 'The student is not eligible for the bachelor project', errors: context.eligibility.reasons });
  }
  const issues = context.companions.get(termId)?.issues ?? [];
  if (selected && issues.length > 0) {
    return res.status(409).json({ message: issues.join(' '), errors: issues });
  }

  const bachelorProject = selected ? { selectedBy: req.user._id, selectedAt: new Date() } : null;
  if (schedule) {
    const result = await StudentSchedule.updateOne({
      _id: schedule._id, status: 'Draft', __v: version, updatedAt: schedule.updatedAt,
      slotIds: schedule.slotIds,
      selectedCourseIds: schedule.selectedCourseIds ?? { $exists: false },
    }, { $set: { bachelorProject }, $inc: { __v: 1 } }, { runValidators: true });
    if (result.matchedCount !== 1) {
      return res.status(409).json({ message: 'The schedule changed. Reload the bachelor-project panel and try again.' });
    }
  } else {
    try {
      await StudentSchedule.create({ studentId: student._id, termId, bachelorProject, status: 'Draft' });
    } catch (error) {
      if (error.code !== 11000) throw error;
      return res.status(409).json({ message: 'A draft was just created. Reload the bachelor-project panel and try again.' });
    }
  }
  return res.json(projectView(student, await loadContext(student)));
});

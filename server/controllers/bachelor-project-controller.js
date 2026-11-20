import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { bachelorCompanions, bachelorEligibility } from '../utils/bachelor-project.js';
import { isAdvisingOpen } from '../utils/scheduling-preferences.js';
import { withTermMutation } from '../services/term-mutation.js';
import AppError from '../utils/app-error.js';

const findStudent = (req, session = null) => Student.findOne({
  studentId: req.params.studentId.trim(), studentType: 'Advising',
}).select('_id studentId fullName major').session(session).lean();

const loadContext = async (student, session = null) => {
  const queries = [
    Course.find().select('code name creditHours type studyPlan').session(session).lean(),
    AcademicRecord.find({ studentId: student._id }).select('courseId academicYear season result').session(session).lean(),
    AcademicTerm.find().sort({ termStart: 1 }).session(session).lean(),
    StudentSchedule.find({ studentId: student._id }).session(session).lean(),
  ];
  const values = [];
  if (session) {
    // MongoDB does not support parallel operations in one transaction session.
    for (const query of queries) values.push(await query);
  }
  const [courses, records, terms, schedules] = session ? values : await Promise.all(queries);
  const slots = await Slot.find({ _id: { $in: schedules.flatMap(({ slotIds }) => slotIds) } })
    .populate('offeringId', 'courseId termId').session(session).lean();
  const courseMap = new Map(courses.map((course) => [String(course._id), course]));
  const slotMap = new Map(slots.map((slot) => [String(slot._id), slot]));
  const companions = new Map(schedules.map((schedule) => {
    const selected = (schedule.courseIds ?? []).map((id) => courseMap.get(String(id)));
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

// Req 60: Winter or Spring is one project selection per student and academic year.
const conflictingProjectTerm = (context, term) => context.terms.find((other) =>
  ['Winter', 'Spring'].includes(other.season) && String(other._id) !== String(term._id) &&
  other.academicYear === term.academicYear &&
  context.schedules.some((schedule) => String(schedule.termId) === String(other._id) && schedule.bachelorProject));

const selectionIssue = (other) => `The bachelor project is already selected in ${other.season} ${other.academicYear}. Remove that selection before choosing another term.`;

const projectView = (student, context) => ({
  student: { studentId: student.studentId, fullName: student.fullName },
  eligibility: context.eligibility,
  terms: context.terms.filter(({ season }) => ['Winter', 'Spring'].includes(season)).map((term) => {
    const schedule = context.schedules.find((candidate) => String(candidate.termId) === String(term._id));
    const other = conflictingProjectTerm(context, term);
    return {
      id: String(term._id), season: term.season, academicYear: term.academicYear,
      advisingDeadline: term.advisingDeadline,
      status: schedule?.status ?? null, version: schedule ? schedule.__v : null,
      selected: Boolean(schedule?.bachelorProject), selectedAt: schedule?.bachelorProject?.selectedAt ?? null,
      canEdit: isAdvisingOpen(term) && (!schedule || schedule.status === 'Draft'),
      ...(other ? { selectionIssue: selectionIssue(other) } : {}),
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
  let student;
  const { selected, version } = req.body;
  const termId = req.body.termId.toLowerCase();
  try {
    const hello = await StudentSchedule.db.db.admin().command({ hello: 1 });
    if (!hello.logicalSessionTimeoutMinutes || !(hello.setName || hello.msg === 'isdbgrid')) {
      throw new AppError(503, 'Bachelor-project changes require a MongoDB replica set. No selections were changed.');
    }
    await StudentSchedule.db.transaction(async (session) => {
      student = await findStudent(req, session);
      if (!student) throw new AppError(404, 'Advising student not found');
      // Serialize selections across different terms and server processes using the same student document.
      const guarded = await Student.updateOne({ _id: student._id }, { $inc: { __v: 1 } }, { session });
      if (guarded.matchedCount !== 1) throw new AppError(409, 'The student changed. Reload the bachelor-project panel.');
      const context = await loadContext(student, session);
      const term = context.terms.find((candidate) => String(candidate._id) === termId);
      if (!term) throw new AppError(404, 'Academic term not found');
      if (!['Winter', 'Spring'].includes(term.season)) {
        throw new AppError(409, 'The bachelor project must be taken in Winter or Spring');
      }
      if (!isAdvisingOpen(term)) throw new AppError(409, 'The advising period is closed');

      const schedule = context.schedules.find((candidate) => String(candidate.termId) === termId);
      if (schedule && schedule.status !== 'Draft') {
        throw new AppError(409, 'Only a Draft schedule can be edited');
      }
      if ((schedule ? schedule.__v : null) !== version || (!schedule && !selected)) {
        throw new AppError(409, 'The schedule changed. Reload the bachelor-project panel and try again.');
      }
      if (selected && !context.eligibility.eligible) {
        throw new AppError(409, `The student is not eligible for the bachelor project. ${context.eligibility.reasons.join(' ')}`);
      }
      const other = conflictingProjectTerm(context, term);
      if (selected && other) throw new AppError(409, selectionIssue(other));
      const issues = context.companions.get(termId)?.issues ?? [];
      if (selected && issues.length > 0) {
        throw new AppError(409, issues.join(' '));
      }

      const termGuard = await AcademicTerm.updateOne({
        _id: term._id, updatedAt: term.updatedAt, academicYear: term.academicYear,
        season: term.season, advisingDeadline: term.advisingDeadline,
      }, { $inc: { __v: 1 } }, { session });
      if (termGuard.matchedCount !== 1) throw new AppError(409, 'The academic term changed. Reload the bachelor-project panel.');

      const bachelorProject = selected ? { selectedBy: req.user._id, selectedAt: new Date() } : null;
      if (schedule) {
        const result = await StudentSchedule.updateOne({
          _id: schedule._id, status: 'Draft', __v: version, updatedAt: schedule.updatedAt,
          slotIds: schedule.slotIds,
          courseIds: schedule.courseIds ?? { $exists: false },
        }, { $set: { bachelorProject }, $inc: { __v: 1 } }, { runValidators: true, session });
        if (result.matchedCount !== 1) {
          throw new AppError(409, 'The schedule changed. Reload the bachelor-project panel and try again.');
        }
      } else {
        await StudentSchedule.create([{ studentId: student._id, termId, bachelorProject, status: 'Draft' }], { session });
      }
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' });
  } catch (error) {
    if (error instanceof AppError) return res.status(error.statusCode).json({ message: error.message });
    if (error.code === 11000) return res.status(409).json({ message: 'A draft was just created. Reload the bachelor-project panel and try again.' });
    if (error.code === 20 || error.codeName === 'IllegalOperation') {
      return res.status(503).json({ message: 'Bachelor-project changes require a MongoDB replica set. No selections were changed.' });
    }
    throw error;
  }
  return res.json(projectView(student, await loadContext(student)));
});

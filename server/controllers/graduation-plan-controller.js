import AcademicTerm from '../models/academic-term.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import GraduationPlan from '../models/graduation-plan.js';
import Student from '../models/student.js';
import { buildAcademicHistory } from '../utils/academic-history.js';
import AppError from '../utils/app-error.js';
import { getAllowance } from '../utils/credit-hours.js';
import { nextTerms } from '../utils/exit-exam.js';
import { entryProblems, planIssues } from '../utils/graduation-plan.js';

const STUDENT_FIELDS = 'studentId fullName email major currentSemester gpa advisorId';
// Req 103: extra hours count toward a term's limit only once they are active (paid or deferred)
const ACTIVE_SETTLEMENTS = ['Paid', 'Deferred to Next Installment'];

const courseDto = (course) => ({ id: String(course._id), code: course.code, name: course.name, creditHours: course.creditHours });
const termDto = (term) => ({ id: String(term._id), season: term.season, academicYear: term.academicYear, termStart: term.termStart });

// List and detail responses use the same shape
const graduationPlanDto = (plan) => ({
  id: String(plan._id),
  student: { studentId: plan.studentId.studentId, fullName: plan.studentId.fullName, email: plan.studentId.email },
  advisor: { id: String(plan.createdBy._id), fullName: plan.createdBy.fullName, email: plan.createdBy.email },
  status: plan.status,
  entries: plan.entries.map(({ courseId, termId }) => ({ course: courseDto(courseId), term: termDto(termId) })),
  submittedAt: plan.submittedAt,
  decidedBy: plan.decidedBy?.fullName ?? null,
  decidedAt: plan.decidedAt,
  responseNote: plan.responseNote,
  history: plan.history.map(({ action, note, at }) => ({ action, note, at })),
  createdAt: plan.createdAt,
  updatedAt: plan.updatedAt,
});

const populatePlan = (query) => query
  .populate('studentId', 'studentId fullName email')
  .populate('createdBy', 'fullName email')
  .populate('decidedBy', 'fullName')
  .populate('entries.courseId', 'code name creditHours')
  .populate('entries.termId', 'season academicYear termStart');

// Works for populated and plain ids alike
const plainEntries = (entries) => entries.map(({ courseId, termId }) => ({ courseId: String(courseId._id ?? courseId), termId: String(termId._id ?? termId) }));

// Req 103: only the student's assigned Advisor plans for them
const loadAssignedStudent = async (user, studentId) => {
  const student = await Student.findOne({ studentId, studentType: 'Advising' }).select(STUDENT_FIELDS).lean();
  if (!student) throw new AppError(404, 'Advising student not found');
  if (String(student.advisorId) !== String(user._id)) throw new AppError(403, 'This student is assigned to another advisor');
  return student;
};

// Reqs 103 and 107: everything the plan rules need, worked out on the server
const loadPlanContext = async (student) => {
  const { remaining } = await buildAcademicHistory(student);
  const terms = nextTerms(await AcademicTerm.find().select('season academicYear termStart').lean());
  // Req 103: the standard allowance (lowered on probation) plus any active extra hours for that term
  const allowance = getAllowance(student);
  const extraHours = await ExtraHoursRequest.find({
    studentId: student._id, termId: { $in: terms.map(({ _id }) => _id) }, status: 'Approved', settlementStatus: { $in: ACTIVE_SETTLEMENTS },
  }).select('termId courses').lean();
  const limits = Object.fromEntries(terms.map((term) => {
    if (allowance == null) return [String(term._id), null];
    const extra = extraHours.filter(({ termId }) => String(termId) === String(term._id))
      .reduce((sum, { courses }) => sum + courses.reduce((hours, { creditHours }) => hours + creditHours, 0), 0);
    return [String(term._id), allowance + extra];
  }));
  // Req 107: an approved exit exam may replace the one failed course it covers
  const exitExam = await ExitExamRequest.findOne({ studentId: student._id, status: 'Approved' }).select('courseId').lean();
  const exitExamCourseId = exitExam && remaining.some(({ id }) => id === String(exitExam.courseId)) ? String(exitExam.courseId) : null;
  return { remaining, terms, limits, exitExamCourseId };
};

// Req 103: drafts may be unfinished, but every entry must still make sense
const assertEntries = (context, entries) => {
  const problems = entryProblems({ ...context, entries });
  if (problems.length) {
    throw new AppError(400, problems[0], { code: 'VALIDATION_ERROR', details: problems.map((message) => ({ path: 'entries', message })) });
  }
};

const loadOwnPlan = async (user, id) => {
  const plan = await GraduationPlan.findById(id).select('studentId createdBy status').lean();
  // Req 106: another Advisor's draft is private, so it is reported as missing
  if (!plan || (plan.status === 'Draft' && String(plan.createdBy) !== String(user._id))) {
    throw new AppError(404, 'Graduation plan not found');
  }
  if (String(plan.createdBy) !== String(user._id)) throw new AppError(403, 'Only the Advisor who created this plan can change it');
  return plan;
};

const sendPlan = async (res, id, status = 200) => {
  const plan = await populatePlan(GraduationPlan.findById(id)).lean();
  return res.status(status).json({ plan: graduationPlanDto(plan) });
};

// Req 103: what the Advisor's planner shows for one student
export const getGraduationPlanOptions = async (req, res) => {
  const student = await loadAssignedStudent(req.user, req.validated.studentId);
  const context = await loadPlanContext(student);
  const existing = await populatePlan(GraduationPlan.findOne({ studentId: student._id })).lean();
  // Req 106: someone else's draft stays private
  const visible = existing && (existing.status !== 'Draft' || String(existing.createdBy._id) === String(req.user._id));
  const plan = visible ? graduationPlanDto(existing) : null;
  return res.json({
    options: {
      student: { studentId: student.studentId, fullName: student.fullName },
      remaining: context.remaining,
      terms: context.terms.map((term) => ({ ...termDto(term), creditHourLimit: context.limits[String(term._id)] })),
      exitExamCourseId: context.exitExamCourseId,
      plan,
      hasOtherPlan: Boolean(existing) && !visible,
      issues: planIssues({ ...context, entries: plan ? plainEntries(existing.entries) : [] }),
    },
  });
};

// Req 103, 106: a new plan always starts as the Advisor's private draft
export const createGraduationPlan = async (req, res) => {
  const { studentId, entries } = req.body;
  const student = await loadAssignedStudent(req.user, studentId);
  assertEntries(await loadPlanContext(student), entries);
  let plan;
  try {
    plan = await GraduationPlan.create({ studentId: student._id, createdBy: req.user._id, entries });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'This student already has a graduation plan');
    throw error;
  }
  return sendPlan(res, plan._id, 201);
};

// Req 104, 106: only the creating Advisor, only while it is a draft
export const updateGraduationPlan = async (req, res) => {
  const existing = await loadOwnPlan(req.user, req.params.id);
  const student = await Student.findById(existing.studentId).select(STUDENT_FIELDS).lean();
  assertEntries(await loadPlanContext(student), req.body.entries);
  const plan = await GraduationPlan.findOneAndUpdate(
    { _id: existing._id, createdBy: req.user._id, status: 'Draft' },
    { $set: { entries: req.body.entries } },
    { returnDocument: 'after' },
  );
  if (!plan) throw new AppError(409, 'A submitted plan cannot be updated');
  return sendPlan(res, plan._id);
};

// Req 105: only the creating Advisor, only while it is a draft
export const deleteGraduationPlan = async (req, res) => {
  const existing = await loadOwnPlan(req.user, req.validated.id);
  const deleted = await GraduationPlan.findOneAndDelete({ _id: existing._id, createdBy: req.user._id, status: 'Draft' });
  if (!deleted) throw new AppError(409, 'A submitted plan cannot be deleted');
  return res.json({ message: 'The graduation plan was deleted' });
};

// Req 107: every rule is checked again on the server right before submitting
export const submitGraduationPlan = async (req, res) => {
  const existing = await loadOwnPlan(req.user, req.validated.id);
  if (existing.status !== 'Draft') throw new AppError(409, 'This plan has already been submitted');
  const current = await GraduationPlan.findById(existing._id).select('entries updatedAt').lean();
  const student = await Student.findById(existing.studentId).select(STUDENT_FIELDS).lean();
  const context = await loadPlanContext(student);
  const entries = plainEntries(current.entries);
  assertEntries(context, entries);
  const issues = planIssues({ ...context, entries });
  if (issues.length) {
    throw new AppError(409, issues[0].message, { code: 'PLAN_INCOMPLETE', details: issues.map(({ message }) => ({ path: 'entries', message })) });
  }
  // The entries checked above must still be the ones saved, and the plan still a draft
  const plan = await GraduationPlan.findOneAndUpdate(
    { _id: existing._id, createdBy: req.user._id, status: 'Draft', updatedAt: current.updatedAt },
    {
      $set: { status: 'Submitted', submittedAt: new Date(), decidedBy: null, decidedAt: null, responseNote: '' },
      $push: { history: { action: 'Submitted', actor: req.user._id } },
    },
    { returnDocument: 'after' },
  );
  if (!plan) throw new AppError(409, 'This plan changed or was already submitted. Reload and try again.');
  return sendPlan(res, plan._id);
};

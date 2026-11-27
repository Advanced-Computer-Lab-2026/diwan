import AcademicTerm from '../models/academic-term.js';
import Advisor from '../models/advisor.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import GraduationPlan, { GRADUATION_PLAN_STATUSES } from '../models/graduation-plan.js';
import Student from '../models/student.js';
import { buildAcademicHistory } from '../utils/academic-history.js';
import AppError from '../utils/app-error.js';
import { getAllowance } from '../utils/credit-hours.js';
import { nextTerms } from '../utils/exit-exam.js';
import { cairoDayStart, nextDay } from '../utils/cairo-day.js';
import { entryProblems, planIssues, staleEntryIssues } from '../utils/graduation-plan.js';
import { notifyGraduationPlanDecided, notifyGraduationPlanSubmitted } from '../utils/notifications.js';

const PAGE_SIZE = 25;
// Req 110-111: what a Coordinator can see. Private drafts are left out.
const SUBMITTED_STATUSES = ['Submitted', 'Accepted'];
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
  // Newest first, same as other history feeds on the site
  history: [...plan.history].reverse().map(({ action, note, at }) => ({ action, note, at })),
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
  // Req 103: the standard allowance (lowered on probation) plus any active extra hours for that term.
  // Req 103: no Summer-specific limit is specified, so a Summer term gets the same allowance.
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

// Req 14: reassignment keeps the plan, and the student's new Advisor takes it over
const isCurrentAdvisor = (student, user) => Boolean(student) && String(student.advisorId) === String(user._id);

// Req 104-107: only the student's current Advisor changes a plan; saving or submitting makes it theirs
const loadOwnPlan = async (user, id) => {
  const plan = await GraduationPlan.findById(id).select('studentId createdBy status').lean();
  const student = plan && await Student.findById(plan.studentId).select(STUDENT_FIELDS).lean();
  // Req 106: a draft is private to the student's Advisor, so anyone else is told it is missing
  if (!plan || (plan.status === 'Draft' && !isCurrentAdvisor(student, user))) {
    throw new AppError(404, 'Graduation plan not found');
  }
  if (!isCurrentAdvisor(student, user)) throw new AppError(403, "Only the student's current Advisor can change this plan");
  return { plan, student };
};

const sendPlan = async (res, id, status = 200) => {
  const plan = await populatePlan(GraduationPlan.findById(id)).lean();
  return res.status(status).json({ plan: graduationPlanDto(plan) });
};

// Req 103: what the Advisor's planner shows for one student
export const getGraduationPlanOptions = async (req, res) => {
  const student = await loadAssignedStudent(req.user, req.validated.studentId);
  const context = await loadPlanContext(student);
  // Req 14, 106: only the student's current Advisor gets here, so the plan (even a draft) is theirs to see
  const existing = await populatePlan(GraduationPlan.findOne({ studentId: student._id })).lean();
  const plan = existing ? graduationPlanDto(existing) : null;
  const entries = existing?.entries ?? [];
  return res.json({
    options: {
      student: { studentId: student.studentId, fullName: student.fullName },
      remaining: context.remaining,
      terms: context.terms.map((term) => ({ ...termDto(term), creditHourLimit: context.limits[String(term._id)] })),
      exitExamCourseId: context.exitExamCourseId,
      plan,
      issues: [...staleEntryIssues({ ...context, entries }), ...planIssues({ ...context, entries: plainEntries(entries) })],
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

// Req 104, 106: only the student's current Advisor, only while it is a draft
export const updateGraduationPlan = async (req, res) => {
  const { plan: existing, student } = await loadOwnPlan(req.user, req.params.id);
  assertEntries(await loadPlanContext(student), req.body.entries);
  const plan = await GraduationPlan.findOneAndUpdate(
    { _id: existing._id, status: 'Draft' },
    { $set: { entries: req.body.entries, createdBy: req.user._id } },
    { returnDocument: 'after' },
  );
  if (!plan) throw new AppError(409, 'A submitted plan cannot be updated');
  return sendPlan(res, plan._id);
};

// Req 105: only the student's current Advisor, only while it is a draft
export const deleteGraduationPlan = async (req, res) => {
  const { plan: existing } = await loadOwnPlan(req.user, req.validated.id);
  const deleted = await GraduationPlan.findOneAndDelete({ _id: existing._id, status: 'Draft' });
  if (!deleted) throw new AppError(409, 'A submitted plan cannot be deleted');
  return res.json({ message: 'The graduation plan was deleted' });
};

// Req 107: every rule is checked again on the server right before submitting
export const submitGraduationPlan = async (req, res) => {
  const { plan: existing, student } = await loadOwnPlan(req.user, req.validated.id);
  if (existing.status !== 'Draft') throw new AppError(409, 'This plan has already been submitted');
  const current = await GraduationPlan.findById(existing._id).select('entries updatedAt').lean();
  const context = await loadPlanContext(student);
  const entries = plainEntries(current.entries);
  assertEntries(context, entries);
  const issues = planIssues({ ...context, entries });
  if (issues.length) {
    throw new AppError(409, issues[0].message, { code: 'PLAN_INCOMPLETE', details: issues.map(({ message }) => ({ path: 'entries', message })) });
  }
  // The entries checked above must still be the ones saved, and the plan still a draft
  const plan = await GraduationPlan.findOneAndUpdate(
    { _id: existing._id, status: 'Draft', updatedAt: current.updatedAt },
    {
      $set: { status: 'Submitted', createdBy: req.user._id, submittedAt: new Date(), decidedBy: null, decidedAt: null, responseNote: '' },
      $push: { history: { action: 'Submitted', actor: req.user._id } },
    },
    { returnDocument: 'after' },
  );
  if (!plan) throw new AppError(409, 'This plan changed or was already submitted. Reload and try again.');
  // Req 120: every coordinator is asked to decide it
  await notifyGraduationPlanSubmitted({ student: student._id, advisor: req.user._id, link: `/graduation-plans/${plan._id}` });
  return sendPlan(res, plan._id);
};

// Req 110-112: an Advisor sees their own plans; a Coordinator sees every submitted plan, never drafts
export const listGraduationPlans = async (req, res) => {
  const { q, status, advisor, from, to, page } = req.validated;
  const isCoordinator = req.user.role === 'coordinator';
  const visible = isCoordinator ? SUBMITTED_STATUSES : GRADUATION_PLAN_STATUSES;
  const filter = { status: { $in: status ? visible.filter((value) => value === status) : visible } };
  const and = [];
  if (!isCoordinator) {
    // Req 14, 110: plans they submitted, and every plan (drafts too) of the students now assigned to them
    const assigned = await Student.find({ advisorId: req.user._id }).distinct('_id');
    and.push({ $or: [{ createdBy: req.user._id, status: { $ne: 'Draft' } }, { studentId: { $in: assigned } }] });
  } else if (advisor) filter.createdBy = advisor;
  // Req 111: Cairo calendar days, and the "to" day is included in full
  const dayOf = (date) => date.toISOString().slice(0, 10);
  if (from || to) {
    filter.submittedAt = { ...(from && { $gte: cairoDayStart(dayOf(from)) }), ...(to && { $lt: cairoDayStart(nextDay(dayOf(to))) }) };
  }
  if (q) {
    // Req 112: a student ID, or the Advisor's name or GUC email
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [studentIds, advisorIds] = await Promise.all([
      Student.find({ studentId: pattern }).distinct('_id'),
      Advisor.find({ $or: [{ fullName: pattern }, { email: pattern }] }).distinct('_id'),
    ]);
    and.push({ $or: [{ studentId: { $in: studentIds } }, { createdBy: { $in: advisorIds } }] });
  }
  if (and.length) filter.$and = and;

  const [items, total, advisorIds] = await Promise.all([
    populatePlan(GraduationPlan.find(filter).sort({ submittedAt: -1, updatedAt: -1, _id: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)).lean(),
    GraduationPlan.countDocuments(filter),
    isCoordinator ? GraduationPlan.distinct('createdBy', { status: { $in: SUBMITTED_STATUSES } }) : [],
  ]);
  const advisors = await Advisor.find({ _id: { $in: advisorIds } }).select('fullName').sort({ fullName: 1 }).lean();
  return res.json({
    items: items.map(graduationPlanDto),
    total,
    page,
    pageSize: PAGE_SIZE,
    filterOptions: { advisor: [{ value: '', label: 'All advisors' }, ...advisors.map(({ _id, fullName }) => ({ value: String(_id), label: fullName }))] },
  });
};

// Req 110: one plan. Drafts only for the student's current Advisor (reqs 14, 106).
export const getGraduationPlan = async (req, res) => {
  const plan = await populatePlan(GraduationPlan.findById(req.validated.id)).lean();
  const student = plan && req.user.role === 'advisor' ? await Student.findById(plan.studentId._id).select('advisorId').lean() : null;
  const isAssigned = isCurrentAdvisor(student, req.user);
  if (!plan || (plan.status === 'Draft' && !isAssigned)) throw new AppError(404, 'Graduation plan not found');
  const isCreator = String(plan.createdBy._id) === String(req.user._id);
  if (req.user.role === 'advisor' && !isCreator && !isAssigned) throw new AppError(403, 'This plan belongs to another advisor');
  return res.json({ plan: graduationPlanDto(plan) });
};

// Req 113: accept, or reject back to the Advisor as a private draft. Only the first decision succeeds.
export const decideGraduationPlan = async (req, res) => {
  const { decision, responseNote } = req.body;
  const existing = await GraduationPlan.findById(req.params.id).select('studentId status entries').lean();
  if (!existing || existing.status === 'Draft') throw new AppError(404, 'Graduation plan not found');
  if (existing.status !== 'Submitted') throw new AppError(409, 'This plan has already been decided');
  const student = await Student.findById(existing.studentId).select(STUDENT_FIELDS).lean();

  if (decision === 'Accepted') {
    const issues = planIssues({ ...(await loadPlanContext(student)), entries: plainEntries(existing.entries) });
    if (issues.length) throw new AppError(409, `Cannot accept: ${issues[0].message}`);
  }

  const plan = await GraduationPlan.findOneAndUpdate(
    { _id: existing._id, status: 'Submitted' },
    {
      $set: { status: decision === 'Accepted' ? 'Accepted' : 'Draft', decidedBy: req.user._id, decidedAt: new Date(), responseNote },
      $push: { history: { action: decision, actor: req.user._id, note: responseNote } },
    },
    { returnDocument: 'after' },
  );
  if (!plan) throw new AppError(409, 'This plan has already been decided');

  // Req 117: the student is told about the decision; the Advisor who submitted it is told too
  await notifyGraduationPlanDecided({ student: student._id, advisor: plan.createdBy, decision, responseNote, planId: plan._id });
  return sendPlan(res, plan._id);
};

// Req 114: the logged-in advising student's plan, only once accepted
export const getMyGraduationPlan = async (req, res) => {
  if (req.user.studentType !== 'Advising') throw new AppError(403, 'Graduation plans are only for advising students');
  const plan = await populatePlan(GraduationPlan.findOne({ studentId: req.user._id, status: 'Accepted' })).lean();
  if (!plan) throw new AppError(404, 'You do not have an accepted graduation plan yet');
  return res.json({ plan: graduationPlanDto(plan) });
};

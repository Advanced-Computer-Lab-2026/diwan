import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Advisor from '../models/advisor.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import AppError from '../utils/app-error.js';
import { getAllowance, getStandardAllowance } from '../utils/credit-hours.js';
import { getExtraHoursLimit, isGraduatingWithinYear, isProbation, pricePerHour, priceExtraHours } from '../utils/extra-hours-pricing.js';
import { notifyExtraHoursDecided, notifyExtraHoursRequested } from '../utils/notifications.js';
import { advisingTerm } from '../utils/scheduling-preferences.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const PAGE_SIZE = 25;
const STUDENT_FIELDS = 'studentId fullName email major currentSemester gpa advisorId';

const populateRequest = (query) => query
  .populate('studentId', STUDENT_FIELDS)
  .populate('termId', 'season academicYear')
  .populate('requestedBy', 'fullName email')
  .populate('decidedBy', 'fullName')
  .populate('courses.courseId', 'code name')
  .populate('history.actor', 'fullName');

// List and detail responses use the same shape
const extraHoursRequestDto = async (request) => {
  const { items, totalHours, totalCost } = priceExtraHours(request.courses.map((course) => ({
    id: String(course.courseId._id),
    code: course.courseId.code,
    name: course.courseId.name,
    creditHours: course.creditHours,
    isRepeated: course.isRepeated,
    pricePerHour: course.pricePerHour,
  })));
  const student = request.studentId;
  const graduatingWithinYear = await isGraduatingWithinYear(student._id);
  return {
    id: String(request._id),
    student: { studentId: student.studentId, fullName: student.fullName, email: student.email },
    term: { season: request.termId.season, academicYear: request.termId.academicYear },
    requestedBy: { id: String(request.requestedBy._id), fullName: request.requestedBy.fullName, email: request.requestedBy.email },
    courses: items,
    totalHours,
    totalCost,
    eligibility: {
      isProbation: isProbation(student),
      standardAllowance: getStandardAllowance(student.currentSemester),
      graduatingWithinYear,
      maximumHours: getExtraHoursLimit(student, { graduatingWithinYear }),
    },
    note: request.note,
    status: request.status,
    responseNote: request.responseNote,
    decidedBy: request.decidedBy?.fullName ?? null,
    decidedAt: request.decidedAt,
    settlementOption: request.settlementOption,
    settlementStatus: request.settlementStatus,
    // Newest first, same as other history feeds on the site
    history: [...request.history].reverse().map(({ status, actor, note, at }) => ({ status, actor: actor?.fullName ?? null, note, at })),
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
  };
};

const loadAssignedStudent = async (user, studentId) => {
  const student = await Student.findOne({ studentId, studentType: 'Advising' }).select(STUDENT_FIELDS).lean();
  if (!student) throw new AppError(404, 'Advising student not found');
  // Req 83: only the student's assigned Advisor
  if (String(student.advisorId) !== String(user._id)) {
    throw new AppError(403, 'This student is assigned to another advisor');
  }
  return student;
};

const loadOpenTerm = async () => {
  const term = await advisingTerm();
  if (!term || !isDeadlineOpen(term.advisingDeadline)) throw new AppError(409, 'The advising period is closed');
  return term;
};

// Req 83: courses already in the student's schedule for this term count toward the total, if there is one
const loadScheduleCourseIds = async (student, term) => {
  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).select('courseIds').lean();
  return schedule?.courseIds ?? [];
};

const sumCourseHours = async (courseIds) => {
  const courses = await Course.find({ _id: { $in: courseIds } }).select('creditHours').lean();
  return courses.reduce((total, course) => total + course.creditHours, 0);
};

// Pending or approved requests that still claim their courses (not cancelled or refunded)
const findActiveRequests = (student, term, excludedId = null) => ExtraHoursRequest.find({
  studentId: student._id,
  termId: term._id,
  status: { $in: ['Pending', 'Approved'] },
  settlementStatus: { $nin: ['Cancelled', 'Refunded'] },
  ...(excludedId && { _id: { $ne: excludedId } }),
}).select('courses').lean();

// Hours already asked for and still active, not counting courses that have reached the schedule
const activeRequestedHours = async (student, term, scheduleCourseIds, excludedId = null) => {
  const requests = await findActiveRequests(student, term, excludedId);
  const inDraft = new Set(scheduleCourseIds.map(String));
  return requests.flatMap(({ courses }) => courses)
    .filter(({ courseId }) => !inDraft.has(String(courseId)))
    .reduce((total, { creditHours }) => total + creditHours, 0);
};

// Req 83: revalidated when the request is created and again when it is approved
const assertEligible = async (student, term, scheduleCourseIds, requestedHours, excludedId) => {
  if (isProbation(student)) throw new AppError(409, 'Probation students cannot receive extra hours');
  // Req 83: Accepted graduation plan → up to 34; otherwise at most +3 over standard
  const limit = getExtraHoursLimit(student, { graduatingWithinYear: await isGraduatingWithinYear(student._id) });
  if (limit == null) throw new AppError(409, 'This student has no credit-hour allowance in their current semester');
  const total = await sumCourseHours(scheduleCourseIds)
    + await activeRequestedHours(student, term, scheduleCourseIds, excludedId)
    + requestedHours;
  if (total > limit) {
    throw new AppError(409, `This would bring the student to ${total} credit hours, above their limit of ${limit}`);
  }
};

// Courses with a published offering in the term, not yet passed, not already in the schedule and not already requested
const loadRequestableCourses = async (student, term, scheduleCourseIds) => {
  const offerings = await CourseOffering.find({ termId: term._id, isPublished: true })
    .populate('courseId', 'code name creditHours')
    .lean();
  const records = await AcademicRecord.find({ studentId: student._id }).select('courseId result').lean();
  const withResult = (results) => new Set(records.filter(({ result }) => results.includes(result)).map(({ courseId }) => String(courseId)));
  const passed = withResult(['passed']);
  // Req 83: an unattended course is retaken, so it is priced as repeated
  const repeated = withResult(['failed', 'unattended']);
  const inDraft = new Set(scheduleCourseIds.map(String));
  // Req 83: a course in an active request cannot be requested (and charged) again
  const requested = new Set((await findActiveRequests(student, term)).flatMap(({ courses }) => courses.map(({ courseId }) => String(courseId))));
  return offerings
    .map(({ courseId: course }) => course)
    .filter((course) => course && !passed.has(String(course._id)) && !inDraft.has(String(course._id)) && !requested.has(String(course._id)))
    .map((course) => {
      const isRepeated = repeated.has(String(course._id));
      return { id: String(course._id), code: course.code, name: course.name, creditHours: course.creditHours, isRepeated, pricePerHour: pricePerHour(isRepeated) };
    })
    .sort((left, right) => left.code.localeCompare(right.code));
};

// Req 83
export const getExtraHoursOptions = async (req, res) => {
  const student = await loadAssignedStudent(req.user, req.params.studentId);
  const term = await loadOpenTerm();
  const scheduleCourseIds = await loadScheduleCourseIds(student, term);
  const graduatingWithinYear = await isGraduatingWithinYear(student._id);
  return res.json({
    options: {
      student: { studentId: student.studentId, fullName: student.fullName },
      term: { season: term.season, academicYear: term.academicYear },
      isProbation: isProbation(student),
      graduatingWithinYear,
      allowedHours: getAllowance(student),
      maximumHours: getExtraHoursLimit(student, { graduatingWithinYear }),
      selectedHours: await sumCourseHours(scheduleCourseIds),
      activeRequestedHours: await activeRequestedHours(student, term, scheduleCourseIds),
      courses: await loadRequestableCourses(student, term, scheduleCourseIds),
    },
  });
};

// Req 83: hours and prices are worked out here, never taken from the client
export const createExtraHoursRequest = async (req, res) => {
  const { studentId, courseIds, note = '' } = req.body;
  const student = await loadAssignedStudent(req.user, studentId);
  const term = await loadOpenTerm();
  const scheduleCourseIds = await loadScheduleCourseIds(student, term);
  if (await ExtraHoursRequest.exists({ studentId: student._id, termId: term._id, status: 'Pending' })) {
    throw new AppError(409, 'This student already has a pending extra-hours request');
  }
  const requestable = await loadRequestableCourses(student, term, scheduleCourseIds);
  const chosen = courseIds.map((id) => requestable.find((course) => course.id === id));
  if (chosen.includes(undefined)) {
    throw new AppError(409, 'A selected course is already completed, already in the schedule, already requested, or has no published offering in this term');
  }
  const { totalHours } = priceExtraHours(chosen);
  await assertEligible(student, term, scheduleCourseIds, totalHours);

  let request;
  try {
    request = await ExtraHoursRequest.create({
      studentId: student._id,
      termId: term._id,
      requestedBy: req.user._id,
      courses: chosen.map(({ id, creditHours, isRepeated, pricePerHour: price }) => ({ courseId: id, creditHours, isRepeated, pricePerHour: price })),
      note,
      history: [{ status: 'Pending', actor: req.user._id, note }],
    });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, 'This student already has a pending extra-hours request');
    throw error;
  }
  await StudentWorkflowEvent.create({
    studentId: student._id, termId: term._id, scope: 'approval', referenceId: String(request._id), state: 'Pending',
  });
  const created = await populateRequest(ExtraHoursRequest.findById(request._id)).lean();
  // Req 120: every Coordinator is told a decision is needed
  await notifyExtraHoursRequested({ student, advisor: req.user, hours: totalHours, link: `/extra-hours-requests/${request._id}` });
  return res.status(201).json({ request: await extraHoursRequestDto(created) });
};

// Req 95
export const getMyExtraHoursRequests = async (req, res) => {
  if (req.user.studentType !== 'Advising') throw new AppError(403, 'Extra hours are only available to advising students');
  const items = await populateRequest(ExtraHoursRequest.find({ studentId: req.user._id }).sort({ createdAt: -1, _id: 1 })).lean();
  return res.json({ items: await Promise.all(items.map(extraHoursRequestDto)) });
};

// Req 95-96: an Advisor sees requests they made and those of students assigned to them
const advisorScope = async (user) => ({
  $or: [{ requestedBy: user._id }, { studentId: { $in: await Student.find({ advisorId: user._id }).distinct('_id') } }],
});

// Req 84-86
export const listExtraHoursRequests = async (req, res) => {
  const { q, status, advisor, settlementOption, settlementStatus, page } = req.validated;
  const filter = {};
  if (status) filter.status = status;
  if (advisor) filter.requestedBy = advisor;
  if (settlementOption) filter.settlementOption = settlementOption;
  if (settlementStatus) filter.settlementStatus = settlementStatus;
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.studentId = { $in: await Student.find({ studentId: pattern }).distinct('_id') };
  }
  if (req.user.role === 'advisor') Object.assign(filter, await advisorScope(req.user));

  const [items, total, advisors] = await Promise.all([
    populateRequest(ExtraHoursRequest.find(filter).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)).lean(),
    ExtraHoursRequest.countDocuments(filter),
    Advisor.find().select('fullName').sort({ fullName: 1 }).lean(),
  ]);
  return res.json({
    items: await Promise.all(items.map(extraHoursRequestDto)),
    total,
    page,
    pageSize: PAGE_SIZE,
    filterOptions: { advisors: advisors.map(({ _id, fullName }) => ({ id: String(_id), fullName })) },
  });
};

// Req 84, 95
export const getExtraHoursRequest = async (req, res) => {
  const scope = req.user.role === 'advisor' ? await advisorScope(req.user) : {};
  const request = await populateRequest(ExtraHoursRequest.findOne({ _id: req.validated.id, ...scope })).lean();
  if (!request) {
    if (await ExtraHoursRequest.exists({ _id: req.validated.id })) throw new AppError(403, 'This request belongs to another advisor');
    throw new AppError(404, 'Extra-hours request not found');
  }
  return res.json({ request: await extraHoursRequestDto(request) });
};

// Req 87: approval only makes the request available to settle; it activates no hours or courses
export const decideExtraHoursRequest = async (req, res) => {
  const { decision, responseNote } = req.body;
  const existing = await ExtraHoursRequest.findById(req.params.id).select('studentId termId courses status').lean();
  if (!existing) throw new AppError(404, 'Extra-hours request not found');
  if (existing.status !== 'Pending') throw new AppError(409, 'This request is no longer pending');
  const term = await AcademicTerm.findById(existing.termId).select('advisingDeadline').lean();
  if (!term || !isDeadlineOpen(term.advisingDeadline)) throw new AppError(409, 'The advising period is closed');

  const isApproved = decision === 'Approved';
  if (isApproved) {
    const student = await Student.findById(existing.studentId).select(STUDENT_FIELDS).lean();
    const scheduleCourseIds = await loadScheduleCourseIds(student, term);
    await assertEligible(student, term, scheduleCourseIds, priceExtraHours(existing.courses).totalHours, existing._id);
  }

  const now = new Date();
  const request = await ExtraHoursRequest.findOneAndUpdate(
    { _id: req.params.id, status: 'Pending' },
    {
      $set: {
        status: decision,
        responseNote,
        decidedBy: req.user._id,
        decidedAt: now,
        settlementStatus: isApproved ? 'Awaiting Payment Choice' : null,
      },
      $push: {
        history: {
          $each: [
            { status: decision, actor: req.user._id, note: responseNote, at: now },
            ...(isApproved ? [{ status: 'Awaiting Payment Choice', at: now }] : []),
          ],
        },
      },
    },
    { returnDocument: 'after' },
  ).select('studentId termId').lean();
  if (!request) throw new AppError(409, 'This request is no longer pending');

  const base = { studentId: request.studentId, termId: request.termId, referenceId: String(request._id) };
  await StudentWorkflowEvent.create({ ...base, scope: 'approval', state: 'Resolved' });
  if (isApproved) await StudentWorkflowEvent.create({ ...base, scope: 'paymentChoice', state: 'Awaiting Payment Choice' });

  // Req 117: the student is told about the decision and, when approved, what to pay
  const { totalHours, totalCost } = priceExtraHours(existing.courses);
  await notifyExtraHoursDecided({
    student: request.studentId, decision, hours: totalHours, total: totalCost, responseNote, link: `/my-extra-hours-requests/${request._id}`,
  });
  const decided = await populateRequest(ExtraHoursRequest.findById(request._id)).lean();
  return res.json({ request: await extraHoursRequestDto(decided) });
};

// Req 96: only the requesting Advisor, only before a decision
export const withdrawExtraHoursRequest = async (req, res) => {
  const existing = await ExtraHoursRequest.findById(req.validated.id).select('requestedBy').lean();
  if (!existing) throw new AppError(404, 'Extra-hours request not found');
  if (String(existing.requestedBy) !== String(req.user._id)) throw new AppError(403, 'Only the requesting Advisor can withdraw this request');

  const request = await ExtraHoursRequest.findOneAndUpdate(
    { _id: req.validated.id, status: 'Pending' },
    { $set: { status: 'Withdrawn' }, $push: { history: { status: 'Withdrawn', actor: req.user._id } } },
    { returnDocument: 'after' },
  ).select('studentId termId').lean();
  if (!request) throw new AppError(409, 'Only a pending request can be withdrawn');

  await StudentWorkflowEvent.create({
    studentId: request.studentId, termId: request.termId, scope: 'approval', referenceId: String(request._id), state: 'Resolved',
  });
  const withdrawn = await populateRequest(ExtraHoursRequest.findById(request._id)).lean();
  return res.json({ request: await extraHoursRequestDto(withdrawn) });
};

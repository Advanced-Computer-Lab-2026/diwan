import { isDeepStrictEqual } from 'node:util';
import mongoose from 'mongoose';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import User from '../models/user.js';
import { loadAdvisingDraft } from './advising-draft.js';
import AppError from '../utils/app-error.js';
import { releaseSeats, takeSeats } from '../utils/seats.js';
import { getSlotAssignmentPolicy, slotAssignmentId as idOf } from '../utils/slot-assignment-policy.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const unavailable = () => new AppError(503, 'Group changes require a replica-set MongoDB deployment. No assignments were changed.');
const changed = () => new AppError(409, 'The schedule or assignment rules changed. Reload groups before trying again.');
const reference = (id) => ({ $in: [new mongoose.Types.ObjectId(id), new RegExp(`^${id}$`, 'i')] });
const observed = (doc, fields) => Object.fromEntries(fields.map((field) => [field,
  doc[field] === undefined ? { $exists: false } : { $eq: doc[field] },
]));
const supportsTransactions = async () => {
  const hello = await StudentSchedule.db.db.admin().command({ hello: 1 });
  return hello.logicalSessionTimeoutMinutes != null && Boolean(hello.setName || hello.msg === 'isdbgrid');
};

const load = async (studentId, courseId, termId, transactionsSupported, session = null) => {
  const context = await loadAdvisingDraft(studentId, termId, { session, transactionsSupported });
  if (!context.student) throw new AppError(404, 'Advising student not found');
  if (!context.term) throw new AppError(404, 'Academic term not found');
  const course = context.courses.find((item) => idOf(item._id) === courseId);
  if (!course) throw new AppError(404, 'Course not found');
  const offering = await CourseOffering.collection.findOne({ courseId: reference(courseId), termId: reference(idOf(context.term._id)) }, {
    session, projection: { courseId: 1, termId: 1, isPublished: 1, eligibleGroups: 1, updatedAt: 1, __v: 1 },
  });
  const groups = offering ? await Slot.collection.find({ offeringId: reference(idOf(offering._id)) }, {
    session, projection: { offeringId: 1, type: 1, groupNumber: 1, lectureGroup: 1, sessions: 1,
      maxCapacity: 1, assignedCount: 1, updatedAt: 1, __v: 1 },
  }).toArray() : [];
  groups.sort((a, b) => ['Lecture', 'Tutorial', 'Lab'].indexOf(a.type) - ['Lecture', 'Tutorial', 'Lab'].indexOf(b.type) ||
    a.groupNumber - b.groupNumber || String(a._id).localeCompare(String(b._id)));
  const policy = getSlotAssignmentPolicy(context, course, offering, groups);
  if (!policy.selected && !context.view.courses.some(({ id }) => id === courseId)) {
    throw new AppError(409, 'Only selected or eligible courses can be previewed.');
  }
  return {
    context, course, offering, groups,
    view: {
      workspace: context.view,
      course: {
        id: courseId, code: typeof course.code === 'string' ? course.code : null,
        name: typeof course.name === 'string' ? course.name : null,
        selected: policy.selected, requiredTypes: policy.requiredTypes,
      },
      transactionsSupported, blockingReasons: policy.blockingReasons, groups: policy.groups,
    },
  };
};

// A real write pins each observed dependency until commit. A snapshot read alone permits write skew.
const pin = async (Model, doc, fields, session) => {
  const previous = doc.updatedAt instanceof Date && Number.isFinite(doc.updatedAt.getTime()) ? doc.updatedAt.getTime() : 0;
  const result = await Model.collection.updateOne({ _id: doc._id, ...observed(doc, [...fields, 'updatedAt', '__v']) }, {
    $set: { updatedAt: new Date(Math.max(Date.now(), previous + 1)) },
    ...(Number.isSafeInteger(doc.__v) && doc.__v < Number.MAX_SAFE_INTEGER ? { $inc: { __v: 1 } } : {}),
  }, { session });
  if (result.matchedCount !== 1) throw changed();
};

const pinRules = async ({ context, course, offering, groups }, actor, action, slotId, session) => {
  const user = await User.findById(actor._id).select('role isActive inAdvisingSystem tokenVersion updatedAt __v').session(session).lean();
  if (!user?.isActive || (user.tokenVersion ?? 0) !== (actor.tokenVersion ?? 0)) throw new AppError(401, 'Please log in again');
  if (!['advisor', 'coordinator'].includes(user.role) || (user.role === 'advisor' && !user.inAdvisingSystem)) {
    throw new AppError(403, 'You are not currently authorized to edit advising schedules');
  }
  await pin(User, user, ['role', 'isActive', 'inAdvisingSystem', 'tokenVersion'], session);
  await pin(AcademicTerm, context.term, ['season', 'academicYear', 'advisingDeadline'], session);
  await pin(Student, context.student, ['studentId', 'studentType', 'major', 'currentSemester', 'gpa'], session);
  const offerings = new Map(context.slots.map((slot) => [idOf(slot.offeringId?._id), slot.offeringId]));
  if (offering) offerings.set(idOf(offering._id), offering);
  for (const value of offerings.values()) {
    await pin(CourseOffering, value, ['courseId', 'termId', 'isPublished', 'eligibleGroups'], session);
  }
  const slots = new Map(context.slots.map((slot) => [idOf(slot._id), slot]));
  slots.set(slotId, groups.find((slot) => idOf(slot._id) === slotId));
  for (const value of slots.values()) {
    const raw = { ...value, offeringId: value.offeringReference ?? value.offeringId };
    await pin(Slot, raw, ['offeringId', 'type', 'groupNumber', 'lectureGroup', 'sessions', 'maxCapacity', 'assignedCount'], session);
  }
  if (action !== 'remove') {
    const courseIds = new Set(context.selectedCourseIds.map(idOf));
    courseIds.add(idOf(course._id));
    for (const id of course.prerequisites ?? []) courseIds.add(idOf(id));
    for (const value of context.courses.filter((item) => courseIds.has(idOf(item._id)))) {
      await pin(Course, value, ['code', 'name', 'creditHours', 'lectureHours', 'tutorialHours', 'labHours', 'type', 'studyPlan', 'offeringSeasons', 'prerequisites'], session);
    }
    for (const value of context.records) {
      await pin(AcademicRecord, value, ['studentId', 'courseId', 'result', 'academicYear', 'season'], session);
    }
    // Catch record phantoms since the snapshot. A future import writer must touch Student's revision
    // in the same transaction for final-window serializability; direct writes after this check are not guarded.
    const fields = ['_id', 'studentId', 'courseId', 'result', 'academicYear', 'season'];
    const current = await AcademicRecord.collection.find({ studentId: context.student._id }, {
      projection: Object.fromEntries(fields.map((field) => [field, 1])),
      session: null, readPreference: 'primary', readConcern: { level: 'majority' },
    }).toArray();
    const previous = context.records.map((record) => Object.fromEntries(fields
      .filter((field) => Object.hasOwn(record, field)).map((field) => [field, record[field]])));
    const byId = (a, b) => String(a._id).localeCompare(String(b._id));
    if (!isDeepStrictEqual(current.sort(byId), previous.sort(byId))) {
      throw new AppError(409, 'Academic records changed. Reload groups before trying again.');
    }
  }
};

export const getSlotAssignments = async (studentId, courseId, termId) =>
  (await load(studentId, courseId.toLowerCase(), termId, await supportsTransactions())).view;

// Req 76-78: one group means every weekly meeting and exactly one reserved seat.
export const mutateSlotAssignment = async (studentId, courseId, body, actor, action) => {
  if (!await supportsTransactions()) throw unavailable();
  courseId = courseId.toLowerCase();
  const slotId = body.slotId.toLowerCase();
  try {
    await StudentSchedule.db.transaction(async (session) => {
      const data = await load(studentId, courseId, body.termId, true, session);
      const { context, groups, view } = data;
      if (!context.schedule || context.schedule.__v !== body.version) throw changed();
      const group = view.groups.find(({ id }) => id === slotId);
      if (!group) throw new AppError(409, 'This group does not belong to the selected course and term');
      if (body.definitionToken !== group.definitionToken) throw new AppError(409, 'The group definition changed. Reload and confirm its current details.');
      const permitted = action === 'assign' ? group.canAssign : action === 'change' ? group.canChange : group.canRemove;
      if (!permitted) throw new AppError(409, (action === 'remove' ? group.removalBlockingReasons : group.blockingReasons).join(' ') || 'A group of this component is already assigned. Use change group instead.');
      if (action === 'change' && body.currentSlotId.toLowerCase() !== group.currentSlotId) {
        throw new AppError(409, 'The current group changed. Reload before replacing it.');
      }
      await pinRules(data, actor, action, slotId, session);
      const outgoingId = action === 'remove' ? slotId : action === 'change' ? group.currentSlotId : null;
      if (action !== 'remove') await takeSeats([slotId], { session, strict: true });
      if (outgoingId) await releaseSeats([outgoingId], { session, strict: true });
      const { schedule } = context;
      const slotIds = (schedule.slotIds ?? []).filter((id) => idOf(id) !== outgoingId);
      if (action !== 'remove') slotIds.push(groups.find((slot) => idOf(slot._id) === slotId)._id);
      const explicit = [...(schedule.selectedCourseIds ?? []), ...(schedule.courseIds ?? [])].some((id) => idOf(id) === courseId);
      // Req 78: the last legacy slot must not implicitly remove its selected course.
      const retainSelection = action === 'remove' && !explicit && !context.slots.some((slot) =>
        idOf(slot._id) !== outgoingId && idOf(slot.offeringId?.courseId) === courseId);
      const result = await StudentSchedule.collection.updateOne({
        _id: schedule._id, studentId: schedule.studentId, termId: schedule.termId, status: 'Draft', __v: body.version,
        ...observed(schedule, ['updatedAt', 'selectedCourseIds', 'courseIds', 'slotIds', 'bachelorProject', 'templateId']),
      }, {
        $set: { slotIds, updatedAt: new Date() }, $inc: { __v: 1 },
        ...(retainSelection ? { $addToSet: { selectedCourseIds: new mongoose.Types.ObjectId(courseId) } } : {}),
      }, { session });
      if (result.matchedCount !== 1) throw changed();
      if (!isDeadlineOpen(new Date(context.term.advisingDeadline))) throw new AppError(409, 'The advising period is closed.');
    }, { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' });
  } catch (error) {
    if (error.code === 20 || error.codeName === 'IllegalOperation') throw unavailable();
    throw error;
  }
  return getSlotAssignments(studentId, courseId, body.termId);
};

import mongoose from 'mongoose';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Advisor from '../models/advisor.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import DeferredCharge from '../models/deferred-charge.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import Instructor from '../models/instructor.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import Notification from '../models/notification.js';
import { MESSAGES } from '../utils/notification-messages.js';
import { schedulePage } from '../utils/notifications.js';
import Payment from '../models/payment.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import { pricePerHour } from '../utils/extra-hours-pricing.js';
import { makeReference, nextInstallment } from '../utils/financial-records.js';
import { advisingTerm } from '../utils/scheduling-preferences.js';
import { releaseSeats, takeSeats } from '../utils/seats.js';
import { lifecycleCases, lifecycleOfferings, passedCourses } from './data/schedule-lifecycle.js';

const DAY = 86400000;
const PROFILE_FIELDS = ['fullName', 'email', 'major', 'currentSemester', 'gpa', 'completedHours', 'advisingReasons', 'isActive'];

// The same term the draft-schedule page works on: the one still open for advising
const findTerm = async () => {
  const open = await advisingTerm();
  if (!open) throw new Error('Schedule lifecycle: no term is open for advising');
  return AcademicTerm.findById(open._id).lean();
};

const courseIdsByCode = async (codes) => {
  const courses = await Course.find({ code: { $in: codes } }).select('code').lean();
  const map = new Map(courses.map((course) => [course.code, course._id]));
  for (const code of codes) if (!map.has(code)) throw new Error(`Schedule lifecycle: no course ${code}`);
  return map;
};

// Creates the lifecycle offerings and any of their groups that are missing, and restores each offering's
// published state, so a database seeded with an older version of this data catches up. Safe to run again.
const ensureOfferings = async (term, adminId, courseIds) => {
  const instructor = await Instructor.findOne().select('_id').lean();
  for (const { code, isPublished, slots } of lifecycleOfferings) {
    const courseId = courseIds.get(code);
    let offering = await CourseOffering.findOne({ termId: term._id, courseId }).select('_id').lean();
    if (!offering) {
      offering = await CourseOffering.create({
        courseId, termId: term._id, instructorIds: instructor ? [instructor._id] : [], isPublished, createdBy: adminId,
        eligibleGroups: [{ major: 'CS', semester: 3 }],
      });
    } else {
      await CourseOffering.updateOne({ _id: offering._id }, { $set: { isPublished } });
    }
    for (const slot of slots) {
      if (!(await Slot.exists({ offeringId: offering._id, type: slot.type, groupNumber: slot.groupNumber }))) {
        await Slot.create({ ...slot, offeringId: offering._id });
      }
    }
  }
};

// "<course code> <type> <group number>" -> slot, for every offering of the given courses in this term
const loadSlotsByLabel = async (term, courseIds) => {
  const offerings = await CourseOffering.find({ termId: term._id, courseId: { $in: [...courseIds.values()] } }).populate('courseId', 'code').lean();
  const slots = await Slot.find({ offeringId: { $in: offerings.map((offering) => offering._id) } }).lean();
  const codeOf = new Map(offerings.map((offering) => [String(offering._id), offering.courseId.code]));
  return new Map(slots.map((slot) => [`${codeOf.get(String(slot.offeringId))} ${slot.type} ${slot.groupNumber}`, slot]));
};

// Removes a lifecycle student's schedule and everything attached to it this term, giving back their seats
const clearStudent = async (student, term) => {
  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean();
  if (schedule) {
    await releaseSeats(schedule.slotIds);
    await StudentSchedule.deleteOne({ _id: schedule._id });
  }
  const filter = { studentId: student._id, termId: term._id };
  await Promise.all([
    SlotChangeRequest.deleteMany(filter),
    ExtraHoursRequest.deleteMany(filter),
    MandatoryCourseRemoval.deleteMany(filter),
    DeferredCharge.deleteMany(filter),
    Payment.deleteMany(filter),
    StudentWorkflowEvent.deleteMany(filter),
    AcademicRecord.deleteMany({ studentId: student._id }),
    Notification.deleteMany({ userId: student._id }),
  ]);
};

const record = (studentId, courseId, result) => ({
  studentId, courseId, academicYear: '2025/2026', season: 'Winter', result, grade: result === 'passed' ? '2.0' : '5.0',
});

// Req 87, 91-92: an approved extra-hours request, either still waiting for the payment choice or deferred
const createExtraHours = async ({ student, term, advisor, coordinatorId, courseId, creditHours, settlement }) => {
  const isRepeated = Boolean(await AcademicRecord.exists({ studentId: student._id, courseId, result: { $in: ['failed', 'unattended'] } }));
  const price = pricePerHour(isRepeated);
  const deferred = settlement === 'Deferred to Next Installment';
  const request = await ExtraHoursRequest.create({
    studentId: student._id, termId: term._id, requestedBy: advisor._id,
    courses: [{ courseId, creditHours, isRepeated, pricePerHour: price }],
    note: 'The student needs one more course this term.',
    status: 'Approved', decidedBy: coordinatorId, decidedAt: new Date(), responseNote: 'Eligibility and cost confirmed.',
    settlementOption: deferred ? 'Next Installment' : null,
    settlementStatus: settlement,
    history: [
      { status: 'Pending', actor: advisor._id },
      { status: 'Approved', actor: coordinatorId, note: 'Eligibility and cost confirmed.' },
      { status: 'Awaiting Payment Choice', actor: null },
      ...(deferred ? [{ status: 'Deferred to Next Installment', actor: student._id }] : []),
    ],
  });
  const event = { studentId: student._id, termId: term._id, referenceId: String(request._id) };
  await StudentWorkflowEvent.create({ ...event, scope: 'approval', state: 'Resolved' });
  await StudentWorkflowEvent.create({ ...event, scope: 'paymentChoice', state: 'Awaiting Payment Choice' });
  if (deferred) {
    const _id = new mongoose.Types.ObjectId();
    await DeferredCharge.create({
      _id, studentId: student._id, termId: term._id, requestId: request._id, amount: creditHours * price,
      reference: makeReference('DEF', _id), installment: nextInstallment(term), confirmedAt: new Date(),
    });
    await StudentWorkflowEvent.create({ ...event, scope: 'paymentChoice', state: 'Deferred to Next Installment' });
  }
};

// Req 79-82: one advising student per lifecycle case. Safe to run again: it rebuilds only these students' data.
const seedLifecycleCases = async ({ adminId, coordinatorId }) => {
  const term = await findTerm();
  const codes = [...new Set([
    ...lifecycleOfferings.map((offering) => offering.code),
    ...lifecycleCases.flatMap((item) => [...item.courses, ...(item.passed ?? passedCourses), ...(item.failed ?? [])]),
  ])];
  const courseIds = await courseIdsByCode(codes);
  await ensureOfferings(term, adminId, courseIds);
  const slotsByLabel = await loadSlotsByLabel(term, courseIds);
  const creditHoursOf = new Map((await Course.find({ _id: { $in: [...courseIds.values()] } }).select('creditHours').lean())
    .map((course) => [String(course._id), course.creditHours]));
  const { passwordHash } = await Student.findOne().select('+passwordHash').lean();

  for (const item of lifecycleCases) {
    const advisor = await Advisor.findOne({ email: item.advisorEmail }).select('_id').lean();
    if (!advisor) throw new Error(`Schedule lifecycle: no advisor ${item.advisorEmail}`);
    const profile = Object.fromEntries(PROFILE_FIELDS.map((field) => [field, item[field]]));
    let student = await Student.findOneAndUpdate({ studentId: item.studentId }, { $set: profile }, { returnDocument: 'after' });
    if (!student) {
      student = await Student.create({
        ...profile, studentId: item.studentId, studentType: 'Advising', passwordHash, advisorId: advisor._id,
        assignedBy: coordinatorId, advisorHistory: [{ advisorId: advisor._id, assignedBy: coordinatorId }],
      });
    }
    await clearStudent(student, term);

    await AcademicRecord.insertMany([
      ...(item.passed ?? passedCourses).map((code) => record(student._id, courseIds.get(code), 'passed')),
      ...(item.failed ?? []).map((code) => record(student._id, courseIds.get(code), 'failed')),
    ]);

    const slots = item.groups.map((label) => {
      const slot = slotsByLabel.get(label);
      if (!slot) throw new Error(`Schedule lifecycle: no group ${label}`);
      return slot;
    });
    const overfilled = slots.filter((slot, index) => item.overfilled?.includes(item.groups[index]));
    const fullSlotId = await takeSeats(slots.filter((slot) => !overfilled.includes(slot)).map((slot) => slot._id));
    if (fullSlotId) throw new Error(`Schedule lifecycle: group ${fullSlotId} is full`);
    // Case D: one more student than seats, written past the seat rule on purpose
    for (const slot of overfilled) await Slot.collection.updateOne({ _id: slot._id }, { $set: { assignedCount: slot.maxCapacity + 1 } });

    const reopenHistory = (item.reopened ?? []).map(({ reason, daysAgo }) => ({
      reason, reopenedBy: advisor._id, reopenedAt: new Date(Date.now() - daysAgo * DAY),
    }));
    await StudentSchedule.create({
      studentId: student._id, termId: term._id, status: item.status, reopenHistory,
      courseIds: item.courses.map((code) => courseIds.get(code)),
      slotIds: slots.map((slot) => slot._id),
    });

    // The events and notifications the API writes at each step
    const event = { studentId: student._id, termId: term._id };
    for (const { reason } of item.reopened ?? []) {
      await StudentWorkflowEvent.create({ ...event, scope: 'scheduleLifecycle', state: 'Reopened' });
      await Notification.create({ userId: student._id, message: MESSAGES.scheduleReopened({ reason }).message, link: schedulePage(term._id) });
    }
    if (item.status !== 'Draft') {
      await StudentWorkflowEvent.create({ ...event, scope: 'validation', state: 'Valid' });
      await Notification.create({ userId: student._id, message: MESSAGES.scheduleReadyForReview().message, link: schedulePage(term._id) });
    }
    if (item.status === 'Processed') {
      await Notification.create({ userId: student._id, message: MESSAGES.scheduleProcessed().message, link: schedulePage(term._id) });
    }
    if (item.pendingSlotChange) {
      const request = await SlotChangeRequest.create({ ...event, currentSlotId: slotsByLabel.get(item.pendingSlotChange.group)._id, note: item.pendingSlotChange.note });
      await StudentWorkflowEvent.create({ ...event, scope: 'changeRequest', referenceId: String(request._id), state: 'Pending' });
    }
    if (item.extraHours) {
      const courseId = courseIds.get(item.extraHours.course);
      await createExtraHours({
        student, term, advisor, coordinatorId, courseId, creditHours: creditHoursOf.get(String(courseId)), settlement: item.extraHours.settlement,
      });
    }
    if (item.pendingRemoval) {
      const removal = await MandatoryCourseRemoval.create({
        ...event, courseId: courseIds.get(item.pendingRemoval.course), requestedBy: advisor._id,
        reason: item.pendingRemoval.reason, note: item.pendingRemoval.note,
      });
      await StudentWorkflowEvent.create({ ...event, scope: 'approval', referenceId: String(removal._id), state: 'Pending' });
    }
  }

  // Case N: the course was unpublished after its schedule was marked ready (ensureOfferings keeps it that way)
  const counts = lifecycleCases.reduce((all, { status }) => ({ ...all, [status]: (all[status] ?? 0) + 1 }), {});
  return `${lifecycleCases.length} lifecycle cases in ${term.season} ${term.academicYear} ${JSON.stringify(counts)}`;
};

// Called at the end of seed.js
export const seedScheduleLifecycle = async ({ adminId, coordinatorId }) => `Seeded schedule lifecycle: ${await seedLifecycleCases({ adminId, coordinatorId })}`;

// `npm run seed:lifecycle`: rebuilds only the lifecycle students' data, leaving the rest of the database alone
export const resetScheduleLifecycle = async () => {
  const admin = await Student.db.model('Admin').findOne().select('_id').lean();
  const coordinator = await Student.db.model('Coordinator').findOne().select('_id').lean();
  if (!admin || !coordinator) throw new Error('Schedule lifecycle: run `npm run seed` first');
  return `Reset schedule lifecycle: ${await seedLifecycleCases({ adminId: admin._id, coordinatorId: coordinator._id })}`;
};

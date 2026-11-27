import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import { releaseSeats, takeSeats } from '../utils/seats.js';
import { appliedMoves, extraGroups, reviewSchedules, slotChangeRequests } from './data/slot-change-requests.js';

const DAY_MS = 24 * 60 * 60 * 1000;

const labelOf = ({ code, type, groupNumber }) => `${code} ${type} ${groupNumber}`;

const findAdvisingStudent = async (studentId) => {
  const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('_id advisorId').lean();
  if (!student) throw new Error(`Slot-change requests: no advising student with ID ${studentId}`);
  return student;
};

const findSlot = async (termId, label) => {
  const match = label.match(/^(.*) (Lecture|Tutorial|Lab) (\d+)$/);
  if (!match) throw new Error(`Slot-change requests: bad group label ${label}`);
  const [, code, type, groupNumber] = match;
  const course = await Course.findOne({ code }).select('_id').lean();
  if (!course) throw new Error(`Slot-change requests: no course ${code}`);
  const offering = await CourseOffering.findOne({ courseId: course._id, termId, isPublished: true }).select('_id').lean();
  if (!offering) throw new Error(`Slot-change requests: no published ${code} offering in this term`);
  const slot = await Slot.findOne({ offeringId: offering._id, type, groupNumber: Number(groupNumber) }).lean();
  if (!slot) throw new Error(`Slot-change requests: no group ${label}`);
  return slot;
};

const createExtraGroups = async (termId) => {
  for (const group of extraGroups) {
    const course = await Course.findOne({ code: group.code }).select('_id').lean();
    if (!course) throw new Error(`Slot-change requests: no course ${group.code}`);
    const offering = await CourseOffering.findOne({ courseId: course._id, termId, isPublished: true }).select('_id').lean();
    if (!offering) throw new Error(`Slot-change requests: no published ${group.code} offering in this term`);
    const existing = await Slot.findOne({ offeringId: offering._id, type: group.type, groupNumber: group.groupNumber }).lean();
    if (existing) throw new Error(`Slot-change requests: ${labelOf(group)} already exists`);
    await Slot.create({
      offeringId: offering._id,
      type: group.type,
      groupNumber: group.groupNumber,
      lectureGroup: group.lectureGroup,
      maxCapacity: group.maxCapacity,
      sessions: group.sessions,
    });
  }
};

const createReviewSchedule = async (termId, { studentId, groups }) => {
  const student = await findAdvisingStudent(studentId);
  if (await StudentSchedule.exists({ studentId: student._id, termId })) {
    throw new Error(`Slot-change requests: ${studentId} already has a schedule in this term`);
  }
  const slots = [];
  for (const group of groups) slots.push(await findSlot(termId, group));
  const fullSlotId = await takeSeats(slots.map((slot) => slot._id));
  if (fullSlotId) throw new Error(`Slot-change requests: group ${fullSlotId} is full`);
  const courseIds = await CourseOffering.find({ _id: { $in: slots.map((slot) => slot.offeringId) } }).distinct('courseId');
  await StudentSchedule.create({
    studentId: student._id,
    termId,
    slotIds: slots.map((slot) => slot._id),
    status: 'Ready for Student Review', courseIds, createdAt: new Date(Date.now() - 30 * DAY_MS),
  });
};

// Req 48: the approved example has already exchanged the two groups and their seats.
const applyMove = async (termId, { studentId, from, to }) => {
  const student = await findAdvisingStudent(studentId);
  const fromSlot = await findSlot(termId, from);
  const toSlot = await findSlot(termId, to);
  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId }).select('slotIds').lean();
  if (!schedule?.slotIds.some((slotId) => String(slotId) === String(fromSlot._id))) {
    throw new Error(`Slot-change requests: ${studentId} is not assigned to ${from}`);
  }
  const fullSlotId = await takeSeats([toSlot._id]);
  if (fullSlotId) throw new Error(`Slot-change requests: ${to} has no seat for ${studentId}`);
  const slotIds = schedule.slotIds.map((slotId) => (String(slotId) === String(fromSlot._id) ? toSlot._id : slotId));
  const updated = await StudentSchedule.updateOne({ _id: schedule._id, slotIds: fromSlot._id }, { $set: { slotIds } });
  if (!updated.matchedCount) {
    await releaseSeats([toSlot._id]);
    throw new Error(`Slot-change requests: could not move ${studentId} from ${from} to ${to}`);
  }
  await releaseSeats([fromSlot._id]);
};

// Req 40-48. Slot changes follow the current term, which is Winter, so this opens that term's
// advising deadline. seed.js leaves it closed so Spring stays the open term for the other features.
export const seedSlotChangeRequests = async ({ coordinatorId }) => {
  const term = await AcademicTerm.findOne({ season: 'Winter' }).sort({ termStart: -1 }).lean();
  if (!term) throw new Error('Slot-change requests: no Winter term');
  await AcademicTerm.updateOne({ _id: term._id }, { $set: { advisingDeadline: term.termEnd } });

  await createExtraGroups(term._id);
  for (const schedule of reviewSchedules) await createReviewSchedule(term._id, schedule);
  for (const move of appliedMoves) await applyMove(term._id, move);

  for (const row of slotChangeRequests) {
    const student = await findAdvisingStudent(row.studentId);
    if (!student.advisorId) throw new Error(`Slot-change requests: ${row.studentId} has no advisor`);
    const currentSlot = await findSlot(term._id, row.group);
    const replacementSlot = row.replacement ? await findSlot(term._id, row.replacement) : null;
    if (row.status === 'Approved' && !replacementSlot) {
      throw new Error(`Slot-change requests: approved request for ${row.studentId} needs a replacement`);
    }
    const createdAt = new Date(Date.now() - row.daysAgo * DAY_MS - 60000);
    const decided = row.status === 'Approved' || row.status === 'Rejected';
    const decidedAt = decided ? new Date(createdAt.getTime() + DAY_MS) : null;
    const updatedAt = decidedAt ?? (row.status === 'Withdrawn' ? new Date(createdAt.getTime() + 60000) : createdAt);
    const [request] = await SlotChangeRequest.create([{
      studentId: student._id,
      termId: term._id,
      currentSlotId: currentSlot._id,
      replacementSlotId: replacementSlot?._id ?? null,
      note: row.note,
      status: row.status,
      responseNote: row.responseNote ?? '',
      decidedBy: decided ? (row.decidedBy === 'coordinator' ? coordinatorId : student.advisorId) : null,
      decidedAt,
      createdAt,
      updatedAt,
    }], { timestamps: false });

    const event = {
      studentId: student._id,
      termId: term._id,
      scope: 'changeRequest',
      referenceId: String(request._id),
    };
    await StudentWorkflowEvent.create({ ...event, state: 'Pending', createdAt });
    if (row.status !== 'Pending') await StudentWorkflowEvent.create({ ...event, state: 'Resolved', createdAt: updatedAt });
  }

  return `Seeded ${slotChangeRequests.length} slot-change requests. Winter advising is open through the term end.`;
};

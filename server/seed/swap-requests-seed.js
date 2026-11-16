import AcademicTerm from '../models/academic-term.js';
import CourseOffering from '../models/course-offering.js';
import Notification from '../models/notification.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest from '../models/swap-request.js';
import { releaseSeats, takeSeats } from '../utils/seats.js';
import { buildStudyGroupSchedule } from '../utils/template-rules.js';
import { SWAP_WINDOW_DAYS, groupThreeSlots, swapPlacements, swapRequests, swapStudents } from './data/swap-requests.js';

const DAY = 86400000;
const MAJOR = 'CS';
const SEMESTER = 5;
const SWAP_MESSAGE = /^Your swap request /;

const findStudent = async (studentId) => {
  const student = await Student.findOne({ studentId, studentType: 'Normal' });
  if (!student) throw new Error(`Swap requests: no normal student with ID ${studentId}`);
  return student;
};

const groupName = (studyGroup) => `${MAJOR} semester ${SEMESTER}, study group ${studyGroup}`;

// Every seeded account shares one password, so new students reuse an existing hash. Safe to repeat.
const ensureSwapStudents = async () => {
  const { passwordHash } = await Student.findOne({ studentType: 'Normal' }).select('+passwordHash').lean();
  for (const student of swapStudents) {
    if (!(await Student.exists({ studentId: student.studentId }))) {
      await Student.create({ ...student, studentType: 'Normal', passwordHash });
    }
  }
};

// Puts a student in a group, moving their seats like req 30 does: take the new seats, then give back the old ones
const placeStudent = async (student, termId, template) => {
  const existing = await StudentSchedule.findOne({ studentId: student._id, termId });
  if (existing && String(existing.templateId) === String(template._id) && existing.status === 'Processed') return;
  const fullSlotId = await takeSeats(template.slotIds);
  if (fullSlotId) throw new Error(`Swap requests: group ${fullSlotId} is full`);
  if (existing) {
    await releaseSeats(existing.slotIds);
    existing.set({ templateId: template._id, slotIds: template.slotIds, status: 'Processed' });
    await existing.save();
  } else {
    await StudentSchedule.create({ studentId: student._id, termId, templateId: template._id, slotIds: template.slotIds, status: 'Processed' });
  }
};

// Places the swap students and writes the sample requests, with the events and notifications the API writes.
// Removes earlier swap data first, so it can run again at any time.
const seedSwapScenarios = async ({ termId, templateByGroup }) => {
  await AcademicTerm.updateOne({ _id: termId }, { $set: { swapDeadline: new Date(Date.now() + SWAP_WINDOW_DAYS * DAY) } });
  await ensureSwapStudents();

  const swapStudentIds = await Student.find({ studentType: 'Normal' }).distinct('_id');
  await SwapRequest.deleteMany({});
  await StudentWorkflowEvent.deleteMany({ scope: 'swap' });
  await Notification.deleteMany({ userId: { $in: swapStudentIds }, message: SWAP_MESSAGE });

  for (const { studyGroup, students } of swapPlacements) {
    const template = await ScheduleTemplate.findById(templateByGroup.get(studyGroup)).lean();
    for (const studentId of students) await placeStudent(await findStudent(studentId), termId, template);
  }

  for (const { studentId, currentGroup, desiredGroups, status, completedBy, completedGroup, daysAgo = 0 } of swapRequests) {
    const student = await findStudent(studentId);
    const createdAt = new Date(Date.now() - daysAgo * DAY);
    const closedAt = status === 'Open' ? null : new Date(createdAt.getTime() + DAY);
    const completer = completedBy ? await findStudent(completedBy) : null;
    const [request] = await SwapRequest.insertMany([{
      studentId: student._id,
      termId,
      currentTemplateId: templateByGroup.get(currentGroup),
      desiredTemplateIds: desiredGroups.map((group) => templateByGroup.get(group)),
      status,
      completedBy: completer?._id ?? null,
      // The group the requester moved into, which the completer left
      completedTemplateId: completer ? templateByGroup.get(completedGroup) : null,
      completedAt: completer ? closedAt : null,
      closedAt,
      createdAt,
      updatedAt: closedAt ?? createdAt,
    }], { timestamps: false });

    const event = { termId, scope: 'swap', referenceId: String(request._id) };
    await StudentWorkflowEvent.create({ ...event, studentId: student._id, state: status });
    if (completer) {
      await StudentWorkflowEvent.create({ ...event, studentId: completer._id, state: 'Completed' });
      await Notification.create({ userId: student._id, message: `Your swap request was completed. You are now in ${groupName(completedGroup)}.` });
    }
    if (status === 'Expired') {
      await Notification.create({ userId: student._id, message: 'Your swap request expired because the swap deadline passed.' });
    }
  }

  const counts = swapRequests.reduce((all, { status }) => ({ ...all, [status]: (all[status] ?? 0) + 1 }), {});
  return `${swapRequests.length} swap requests ${JSON.stringify(counts)}`;
};

const findGroups = async () => {
  const templates = await ScheduleTemplate.find({ major: MAJOR, semester: SEMESTER, studyGroup: { $in: [1, 2, 3] } }).lean();
  return new Map(templates.map((template) => [template.studyGroup, template]));
};

// Req 35-39: study groups 2 and 3, the swap students and sample requests. Run after seedSchedules.
// Returns a one-line summary for the seed log.
export const seedSwapRequests = async ({ coordinatorId }) => {
  const groups = await findGroups();
  const groupOne = groups.get(1);
  if (!groupOne) throw new Error('Swap requests: seed the CS semester 5 study group 1 first');
  const termId = groupOne.termId;

  const offerings = await CourseOffering.find({ termId, eligibleGroups: { $elemMatch: { major: MAJOR, semester: SEMESTER } } })
    .populate('courseId')
    .lean();
  const offeringByCode = new Map(offerings.map((offering) => [offering.courseId.code, offering]));
  await Slot.insertMany(groupThreeSlots.map(({ code, ...slot }) => {
    const offering = offeringByCode.get(code);
    if (!offering) throw new Error(`Swap requests: no ${code} offering for group 3`);
    return { ...slot, offeringId: offering._id };
  }));
  const slots = await Slot.find({ offeringId: { $in: offerings.map((offering) => offering._id) } });

  // Built with the req 28 study-group rule, like the Coordinator's page
  const templateByGroup = new Map([[1, groupOne._id]]);
  for (const studyGroup of [2, 3]) {
    const built = buildStudyGroupSchedule({ offerings, slots, studyGroup });
    if (built.problems.length > 0) throw new Error(`Swap requests: group ${studyGroup}: ${built.problems.join('; ')}`);
    const template = await ScheduleTemplate.create({
      termId, major: MAJOR, semester: SEMESTER, studyGroup, slotIds: built.slots.map((slot) => slot._id), isPublished: true, createdBy: coordinatorId,
    });
    templateByGroup.set(studyGroup, template._id);
  }

  const summary = await seedSwapScenarios({ termId, templateByGroup });
  return `Seeded swap requests: CS 5 study groups 2-3, ${swapStudents.length} new students, ${summary}`;
};

// `npm run seed:swaps`: puts every swap student back in their group and recreates the sample requests,
// leaving the rest of the database alone. Needs a database seeded with `npm run seed` first.
export const resetSwapRequests = async () => {
  const groups = await findGroups();
  if (groups.size !== 3) throw new Error('Swap requests: run `npm run seed` first (CS semester 5 study groups 1-3 are missing)');
  const templateByGroup = new Map([...groups].map(([studyGroup, template]) => [studyGroup, template._id]));
  const summary = await seedSwapScenarios({ termId: groups.get(1).termId, templateByGroup });
  return `Reset swap data: ${summary}`;
};

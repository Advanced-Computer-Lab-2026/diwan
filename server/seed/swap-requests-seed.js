import AcademicTerm from '../models/academic-term.js';
import CourseOffering from '../models/course-offering.js';
import Notification from '../models/notification.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest from '../models/swap-request.js';
import { MESSAGES } from '../utils/notification-messages.js';
import { schedulePage } from '../utils/notifications.js';
import { releaseSeats, takeSeats } from '../utils/seats.js';
import { buildGroupSchedule } from '../utils/template-rules.js';
import { EXPIRED_AFTER_DAYS_AGO, SWAP_WINDOW_DAYS, swapPlacements, swapRequests, swapStudents, tutorialFourSlots } from './data/swap-requests.js';

const DAY = 86400000;
const MAJOR = 'CS';
const SEMESTER = 5;
// Every swap notification (req 117), so a reset removes them before writing them again
const SWAP_MESSAGE = /^Your (whole-schedule )?swap|^A whole-schedule swap into your group/;

const findStudent = async (studentId) => {
  const student = await Student.findOne({ studentId, studentType: 'Normal' });
  if (!student) throw new Error(`Swap requests: no normal student with ID ${studentId}`);
  return student;
};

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
  const participants = await Student.find({ studentId: { $in: swapPlacements.flatMap(({ students }) => students) } }).distinct('_id');
  await Notification.deleteMany({ userId: { $in: swapStudentIds }, message: SWAP_MESSAGE });
  await Notification.deleteMany({ userId: { $in: participants }, link: schedulePage(termId), message: /^You were (assigned to|moved from)/ });

  for (const { tutorialGroup, students } of swapPlacements) {
    const template = templateByGroup.get(tutorialGroup);
    for (const studentId of students) await placeStudent(await findStudent(studentId), termId, template);
  }

  // Req 117: the notifications the API sends, dated like their request
  const notifications = [];
  const notify = (userId, { message }, link, at) => notifications.push({ userId, message, link, isRead: false, createdAt: at, updatedAt: at });
  const studentsIn = async (group) => (await StudentSchedule.find({ termId, templateId: templateByGroup.get(group)._id, status: 'Processed' })
    .select('studentId').lean()).map(({ studentId }) => studentId);

  const term = await AcademicTerm.findById(termId).lean();
  const ordered = [...swapRequests].sort((a, b) => b.daysAgo - a.daysAgo);
  for (const placement of swapPlacements) {
    for (const studentId of placement.students) {
      const first = ordered.find((row) => row.studentId === studentId || row.completedBy === studentId);
      const group = first?.studentId === studentId ? first.currentGroup : first?.completedGroup ?? placement.tutorialGroup;
      const assignedAt = new Date(Math.min(term.termStart.getTime(), Date.now() - ((first?.daysAgo ?? 0) + 1) * DAY));
      notify((await findStudent(studentId))._id, MESSAGES.studyGroupAssigned({ group: templateByGroup.get(group) }), schedulePage(termId), assignedAt);
    }
  }
  for (const { studentId, currentGroup, desiredGroups, status, completedBy, completedGroup, daysAgo = 0 } of swapRequests) {
    const student = await findStudent(studentId);
    const createdAt = new Date(Date.now() - daysAgo * DAY);
    // An expired request closes the day after the first window's deadline; the others a day after they opened
    const closedAt = status === 'Open' ? null
      : new Date(status === 'Expired' ? Date.now() - (EXPIRED_AFTER_DAYS_AGO - 1) * DAY : createdAt.getTime() + DAY);
    const completer = completedBy ? await findStudent(completedBy) : null;
    const [request] = await SwapRequest.insertMany([{
      studentId: student._id,
      termId,
      currentTemplateId: templateByGroup.get(currentGroup)._id,
      desiredTemplateIds: desiredGroups.map((group) => templateByGroup.get(group)._id),
      status,
      completedBy: completer?._id ?? null,
      // The group the requester moved into, which the completer left
      completedTemplateId: completer ? templateByGroup.get(completedGroup)._id : null,
      completedAt: completer ? closedAt : null,
      closedAt,
      createdAt,
      updatedAt: closedAt ?? createdAt,
    }], { timestamps: false });

    const event = { termId, scope: 'swap', referenceId: String(request._id), createdAt: closedAt ?? createdAt };
    await StudentWorkflowEvent.create({ ...event, studentId: student._id, state: status });
    if (completer) {
      await StudentWorkflowEvent.create({ ...event, studentId: completer._id, state: 'Completed' });
      // Each student hears their own new group: the requester's wanted group, and the completer the requester's old one
      notify(student._id, MESSAGES.swapCompleted({ newGroup: templateByGroup.get(completedGroup) }), schedulePage(termId), closedAt);
      notify(completer._id, MESSAGES.swapCompleted({ newGroup: templateByGroup.get(currentGroup) }), schedulePage(termId), closedAt);
    }
    if (status === 'Expired') notify(student._id, MESSAGES.swapExpired(), '/swaps', closedAt);
    if (status === 'Open') {
      // The requester's confirmation, and the students in the wanted groups who can complete it (req 36)
      notify(student._id, MESSAGES.swapRequestOpened(), '/swaps', createdAt);
      for (const group of desiredGroups) {
        for (const audience of await studentsIn(group)) {
          if (String(audience) !== String(student._id)) notify(audience, MESSAGES.swapIntoYourGroupOpened(), '/swaps', createdAt);
        }
      }
    }
  }
  // timestamps: false keeps each notification's date the same as its request's
  await Notification.insertMany(notifications, { timestamps: false });

  const counts = swapRequests.reduce((all, { status }) => ({ ...all, [status]: (all[status] ?? 0) + 1 }), {});
  return `${swapRequests.length} swap requests ${JSON.stringify(counts)}`;
};

// The swap groups by tutorial number: Tutorials 1 and 22 come from seedSchedules, Tutorial 4 from here
const TUTORIALS = [1, 22, 4];
const findGroups = async () => {
  const templates = await ScheduleTemplate.find({ major: MAJOR, semester: SEMESTER, tutorialGroup: { $in: TUTORIALS } }).lean();
  return new Map(templates.map((template) => [template.tutorialGroup, template]));
};

// Req 35-39: Group 1 · Tutorial 4, the swap students and sample requests. Run after seedSchedules.
// Returns a one-line summary for the seed log.
export const seedSwapRequests = async ({ coordinatorId }) => {
  const groups = await findGroups();
  const groupOne = groups.get(1);
  if (!groupOne || !groups.get(22)) throw new Error('Swap requests: seed CS semester 5 Tutorials 1 and 22 first');
  const termId = groupOne.termId;

  const offerings = await CourseOffering.find({ termId, eligibleGroups: { $elemMatch: { major: MAJOR, semester: SEMESTER } } })
    .populate('courseId')
    .lean();
  const offeringByCode = new Map(offerings.map((offering) => [offering.courseId.code, offering]));
  await Slot.insertMany(tutorialFourSlots.map(({ code, ...slot }) => {
    const offering = offeringByCode.get(code);
    if (!offering) throw new Error(`Swap requests: no ${code} offering for Tutorial 4`);
    return { ...slot, offeringId: offering._id };
  }));
  const slots = await Slot.find({ offeringId: { $in: offerings.map((offering) => offering._id) } });

  // Built with the req 28 group rule, like the Coordinator's page: it also works out the lecture group (1)
  const tutorialGroup = 4;
  const built = buildGroupSchedule({ offerings, slots, tutorialGroup });
  if (built.problems.length > 0) throw new Error(`Swap requests: Tutorial ${tutorialGroup}: ${built.problems.join('; ')}`);
  const template = await ScheduleTemplate.create({
    termId, major: MAJOR, semester: SEMESTER, lectureGroup: built.lectureGroup, tutorialGroup,
    slotIds: built.slots.map((slot) => slot._id), isPublished: true, createdBy: coordinatorId,
  });
  const templateByGroup = new Map([...groups, [tutorialGroup, template.toObject()]]);

  const summary = await seedSwapScenarios({ termId, templateByGroup });
  return `Seeded swap requests: CS 5 Group 1 · Tutorial 4, ${swapStudents.length} new students, ${summary}`;
};

// `npm run seed:swaps`: puts every swap student back in their group and recreates the sample requests,
// leaving the rest of the database alone. Needs a database seeded with `npm run seed` first.
export const resetSwapRequests = async () => {
  const groups = await findGroups();
  if (groups.size !== TUTORIALS.length) throw new Error('Swap requests: run `npm run seed` first (CS semester 5 Tutorials 1, 22 and 4 are missing)');
  const summary = await seedSwapScenarios({ termId: groups.get(1).termId, templateByGroup: groups });
  return `Reset swap data: ${summary}`;
};

import { eligibleGroupsOf } from './eligible-groups.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { takeSeats } from '../utils/seats.js';
import { buildGroupSchedule } from '../utils/template-rules.js';
import { advisingSchedules, instructors, offerings, templates, term } from './data/schedules.js';

const findStudent = async (studentId) => {
  const student = await Student.findOne({ studentId });
  if (!student) throw new Error(`Schedules: no student with ID ${studentId}`);
  return student;
};

// Creates the student's schedule and takes one seat in each of its groups, like req 30 does
const createSchedule = async (schedule) => {
  const fullSlotId = await takeSeats(schedule.slotIds);
  if (fullSlotId) throw new Error(`Schedules: group ${fullSlotId} is full`);
  const now = new Date();
  await StudentSchedule.insertMany([{ createdAt: now, updatedAt: now, ...schedule }], { timestamps: false });
};

// Reqs 31-33: published offerings with their groups, a template and student schedules in the Winter term.
// Returns a one-line summary for the seed log.
export const seedSchedules = async ({ adminId, coordinatorId }) => {
  // Drops indexes the model no longer has (the old studyGroup one), so old databases can be reseeded
  await ScheduleTemplate.syncIndexes();

  // seed.js already creates this year's terms; only one Winter per year is allowed, so reuse it
  const termDoc = (await AcademicTerm.findOne({ season: term.season }).sort({ termStart: -1 }))
    ?? (await AcademicTerm.create({ ...term, createdBy: adminId }));

  const instructorDocs = await Instructor.insertMany(instructors);
  const instructorIdByEmail = new Map(instructorDocs.map((instructor) => [instructor.email, instructor._id]));

  const codes = offerings.map((offering) => offering.code);
  const courseByCode = new Map((await Course.find({ code: { $in: codes } })).map((course) => [course.code, course]));

  // "<course code> <type> <group number>" -> slot, so advising schedules can name their groups
  const slotByLabel = new Map();
  const created = [];

  for (const { code, instructors: emails, slots } of offerings) {
    const course = courseByCode.get(code);
    if (!course) throw new Error(`Schedules: no course ${code} in the catalogue`);

    const offering = await CourseOffering.create({
      courseId: course._id,
      termId: termDoc._id,
      instructorIds: emails.map((email) => instructorIdByEmail.get(email)),
      eligibleGroups: eligibleGroupsOf(course, termDoc.season),
      isPublished: true,
      createdBy: adminId,
    });
    const slotDocs = await Slot.insertMany(slots.map((slot) => ({ ...slot, offeringId: offering._id })));
    slotDocs.forEach((slot) => slotByLabel.set(`${code} ${slot.type} ${slot.groupNumber}`, slot));
    created.push({ offering, course, slotDocs });
  }

  // Templates use the req 28 group rule, so they match what the Coordinator's page would build
  for (const { major, semester, tutorialGroup, students } of templates) {
    const group = created.filter(({ offering }) =>
      offering.eligibleGroups.some((eligible) => eligible.major === major && eligible.semester === semester)
    );
    const { slots, lectureGroup, problems } = buildGroupSchedule({
      offerings: group.map(({ offering, course }) => ({ _id: offering._id, courseId: course })),
      slots: group.flatMap(({ slotDocs }) => slotDocs),
      tutorialGroup,
    });
    if (problems.length > 0) throw new Error(`Schedules: ${major} ${semester} Tutorial ${tutorialGroup}: ${problems.join('; ')}`);

    const template = await ScheduleTemplate.create({
      termId: termDoc._id,
      major,
      semester,
      lectureGroup,
      tutorialGroup,
      slotIds: slots.map((slot) => slot._id),
      isPublished: true,
      createdBy: coordinatorId,
    });

    for (const studentId of students) {
      const student = await findStudent(studentId);
      await createSchedule({
        studentId: student._id,
        termId: termDoc._id,
        templateId: template._id,
        slotIds: template.slotIds,
        status: 'Processed',
      });
    }
  }

  for (const { studentId, status, groups, processedDaysAgo } of advisingSchedules) {
    const student = await findStudent(studentId);
    const slotIds = groups.map((label) => {
      const slot = slotByLabel.get(label);
      if (!slot) throw new Error(`Schedules: ${studentId}: no group ${label}`);
      return slot._id;
    });
    const courseIds = created.filter(({ slotDocs }) => slotDocs.some((slot) => slotIds.some((id) => id.equals(slot._id))))
      .map(({ course }) => course._id);
    await createSchedule({
      studentId: student._id, termId: termDoc._id, slotIds, courseIds, status,
      createdAt: new Date(Date.now() - 30 * 86400000),
      ...(processedDaysAgo && { updatedAt: new Date(Date.now() - processedDaysAgo * 86400000) }),
    });
  }

  const slotCount = created.reduce((total, { slotDocs }) => total + slotDocs.length, 0);
  const normalCount = templates.reduce((total, template) => total + template.students.length, 0);
  return (
    `Seeded schedules: ${termDoc.season} ${termDoc.academicYear}, ${created.length} offerings, ${slotCount} groups, ` +
    `${templates.length} templates, ${normalCount} normal + ${advisingSchedules.length} advising schedules`
  );
};

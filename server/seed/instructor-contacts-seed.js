import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { groupStaff, offices, teachingAssistants, termOfStudent } from './data/instructor-contacts.js';

// "CSEN 501 Lab 1" -> { code: 'CSEN 501', type: 'Lab', groupNumber: 1 }
const parseGroup = (label) => {
  const [, code, type, groupNumber] = label.match(/^(.+) (Lecture|Tutorial|Lab) (\d+)$/);
  return { code, type, groupNumber: Number(groupNumber) };
};

// Sprint 3: offices, TAs and each group's own lecturer or TA. Returns a one-line summary for the seed log.
export const seedInstructorContacts = async () => {
  for (const { email, office } of offices) {
    const updated = await Instructor.updateOne({ email }, { $set: { office } });
    if (!updated.matchedCount) throw new Error(`Instructor contacts: no instructor ${email}`);
  }
  await Instructor.insertMany(teachingAssistants);

  // Later seed steps add future terms, so the demo term is found through a seeded schedule
  const student = await Student.findOne({ studentId: termOfStudent }).select('_id').lean();
  const schedule = student && await StudentSchedule.findOne({ studentId: student._id }).select('termId').lean();
  if (!schedule) throw new Error(`Instructor contacts: no schedule for ${termOfStudent}`);
  const { termId } = schedule;
  const idByEmail = new Map((await Instructor.find().select('email').lean()).map((instructor) => [instructor.email, instructor._id]));
  for (const { group, instructors } of groupStaff) {
    const { code, type, groupNumber } = parseGroup(group);
    const course = await Course.findOne({ code }).select('_id').lean();
    const offering = course && await CourseOffering.findOne({ courseId: course._id, termId }).select('_id').lean();
    if (!offering) throw new Error(`Instructor contacts: no ${code} offering in the demo term`);
    const instructorIds = instructors.map((email) => {
      if (!idByEmail.has(email)) throw new Error(`Instructor contacts: no instructor ${email}`);
      return idByEmail.get(email);
    });
    const updated = await Slot.updateOne({ offeringId: offering._id, type, groupNumber }, { $set: { instructorIds } });
    if (!updated.matchedCount) throw new Error(`Instructor contacts: no group ${group}`);
  }
  return `Seeded ${offices.length} offices, ${teachingAssistants.length} TAs and ${groupStaff.length} group instructors`;
};

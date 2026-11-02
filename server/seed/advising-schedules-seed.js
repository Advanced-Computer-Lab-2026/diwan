import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { drafts, offerings } from './data/advising-schedules.js';

// Req 62-63: drafts use the Spring term, which is the one still open for advising after seeding.
// Returns a one-line summary for the seed log.
export const seedAdvisingSchedules = async ({ adminId }) => {
  const term = await AcademicTerm.findOne({ season: 'Spring' }).sort({ termStart: -1 }).lean();
  if (!term) throw new Error('Advising schedules: no Spring term');

  const courseIdByCode = new Map();
  for (const { code, instructorEmail, eligibleGroups, slots } of offerings) {
    const course = await Course.findOne({ code }).select('_id').lean();
    if (!course) throw new Error(`Advising schedules: no course ${code}`);
    const instructor = await Instructor.findOne({ email: instructorEmail }).select('_id').lean();
    if (!instructor) throw new Error(`Advising schedules: no instructor ${instructorEmail}`);
    const offering = await CourseOffering.create({
      courseId: course._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups, isPublished: true, createdBy: adminId,
    });
    await Slot.insertMany(slots.map((slot) => ({ ...slot, offeringId: offering._id })));
    courseIdByCode.set(code, course._id);
  }

  for (const { studentId, courses } of drafts) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('_id').lean();
    if (!student) throw new Error(`Advising schedules: no advising student with ID ${studentId}`);
    await StudentSchedule.create({
      studentId: student._id, termId: term._id, courseIds: courses.map((code) => courseIdByCode.get(code)),
    });
  }
  return `Seeded ${offerings.length} Spring offering and ${drafts.length} draft schedules`;
};

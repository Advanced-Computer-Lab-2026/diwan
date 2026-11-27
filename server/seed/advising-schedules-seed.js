import { eligibleGroupsOf } from './eligible-groups.js';
import { currentSeedTerms } from './current-terms.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { drafts, offerings } from './data/advising-schedules.js';

// Req 62-63, 60: advising offerings, drafts, and an optional bachelor-project selection.
// Returns a one-line summary for the seed log.
export const seedAdvisingSchedules = async ({ adminId }) => {
  const terms = await currentSeedTerms();

  const courseIdByCode = new Map();
  for (const { code, instructorEmail, slots, season = 'Spring' } of offerings) {
    const term = terms[season];
    const course = await Course.findOne({ code }).select('code studyPlan offeringSeasons').lean();
    if (!course) throw new Error(`Advising schedules: no course ${code}`);
    const instructor = await Instructor.findOne({ email: instructorEmail }).select('_id').lean();
    if (!instructor) throw new Error(`Advising schedules: no instructor ${instructorEmail}`);
    const offering = await CourseOffering.create({
      courseId: course._id, termId: term._id, instructorIds: [instructor._id], eligibleGroups: eligibleGroupsOf(course, term.season), isPublished: true, createdBy: adminId,
    });
    await Slot.insertMany(slots.map((slot) => ({ ...slot, offeringId: offering._id })));
    courseIdByCode.set(code, course._id);
  }

  let bachelorCount = 0;
  for (const { studentId, courses, bachelorProject = false, season = 'Spring' } of drafts) {
    const term = terms[season];
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('_id advisorId').lean();
    if (!student) throw new Error(`Advising schedules: no advising student with ID ${studentId}`);
    const courseIds = [];
    for (const code of courses) {
      let courseId = courseIdByCode.get(code);
      if (!courseId) {
        const course = await Course.findOne({ code }).select('_id').lean();
        if (!course) throw new Error(`Advising schedules: no course ${code}`);
        courseId = course._id;
        courseIdByCode.set(code, courseId);
      }
      courseIds.push(courseId);
    }
    const bachelor = bachelorProject
      ? { selectedBy: student.advisorId ?? adminId, selectedAt: new Date() }
      : null;
    if (bachelor) bachelorCount += 1;
    await StudentSchedule.create({
      studentId: student._id, termId: term._id, courseIds, bachelorProject: bachelor,
    });
  }
  return `Seeded ${offerings.length} advising offerings, ${drafts.length} draft schedules`
    + (bachelorCount ? `, ${bachelorCount} with bachelor project` : '');
};

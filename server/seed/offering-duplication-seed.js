import { eligibleGroupsOf } from './eligible-groups.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { takeSeats } from '../utils/seats.js';
import { pastSpringOfferings, pastSummerOfferings } from './data/offering-duplication.js';

// Req 24: last year's Spring term with published offerings Mona can duplicate into the current Spring.
// Returns a one-line summary for the seed log.
export const seedOfferingDuplication = async ({ adminId }) => {
  const currentSpring = await AcademicTerm.findOne({ season: 'Spring' }).sort({ termStart: -1 }).lean();
  if (!currentSpring) throw new Error('Offering duplication: no current Spring term');

  const [startYear] = currentSpring.academicYear.split('/').map(Number);
  const pastYear = `${startYear - 1}/${startYear}`;
  const pastTerm = (season, termStart, termEnd) => {
    const closed = new Date(termStart.getTime() - 86400000);
    return { season, academicYear: pastYear, termStart, termEnd, teachingStart: termStart,
      teachingEnd: termEnd, advisingDeadline: closed, swapDeadline: closed, createdBy: adminId };
  };
  const [spring, summer] = await AcademicTerm.create([
    pastTerm('Spring', new Date(startYear, 1, 1), new Date(startYear, 6, 30)),
    pastTerm('Summer', new Date(startYear, 7, 1), new Date(startYear, 8, 30)),
  ]);
  const createOffering = async (term, { code, instructorEmail, slots, reviewStudentId }) => {
    const course = await Course.findOne({ code }).select('code studyPlan offeringSeasons').lean();
    if (!course) throw new Error(`Offering duplication: no course ${code}`);
    const instructor = await Instructor.findOne({ email: instructorEmail }).select('_id').lean();
    if (!instructor) throw new Error(`Offering duplication: no instructor ${instructorEmail}`);
    const offering = await CourseOffering.create({
      courseId: course._id,
      termId: term._id,
      instructorIds: [instructor._id],
      eligibleGroups: eligibleGroupsOf(course, term.season),
      isPublished: true,
      createdBy: adminId,
    });
    const groups = await Slot.insertMany(slots.map((slot) => ({ ...slot, offeringId: offering._id })));
    if (reviewStudentId) {
      const student = await Student.findOne({ studentId: reviewStudentId }).orFail();
      const slotIds = groups.map((group) => group._id);
      if (await takeSeats(slotIds)) throw new Error(`Offering duplication: no seat for ${reviewStudentId} in ${code}`);
      await StudentSchedule.create({ studentId: student._id, termId: term._id, status: 'Ready for Student Review',
        courseIds: [course._id], slotIds, createdAt: term.advisingDeadline, updatedAt: term.advisingDeadline });
    }
  };
  for (const row of pastSpringOfferings) await createOffering(spring, row);
  for (const row of pastSummerOfferings) await createOffering(summer, row);
  return `Seeded Spring and Summer ${pastYear} with historical offerings for duplication (req 24)`;
};

import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import { pastSpringOfferings } from './data/offering-duplication.js';

// Req 24: last year's Spring term with published offerings Mona can duplicate into the current Spring.
// Returns a one-line summary for the seed log.
export const seedOfferingDuplication = async ({ adminId }) => {
  const currentSpring = await AcademicTerm.findOne({ season: 'Spring' }).sort({ termStart: -1 }).lean();
  if (!currentSpring) throw new Error('Offering duplication: no current Spring term');

  const [startYear] = currentSpring.academicYear.split('/').map(Number);
  const pastYear = `${startYear - 1}/${startYear}`;
  const termStart = new Date(startYear - 1, 1, 1);
  const termEnd = new Date(startYear - 1, 6, 30);
  const closed = new Date(termStart.getTime() - 86400000);

  const term = await AcademicTerm.create({
    season: 'Spring',
    academicYear: pastYear,
    termStart,
    termEnd,
    teachingStart: termStart,
    teachingEnd: termEnd,
    advisingDeadline: closed,
    swapDeadline: closed,
    createdBy: adminId,
  });

  for (const { code, instructorEmail, eligibleGroups, slots } of pastSpringOfferings) {
    const course = await Course.findOne({ code }).select('_id').lean();
    if (!course) throw new Error(`Offering duplication: no course ${code}`);
    const instructor = await Instructor.findOne({ email: instructorEmail }).select('_id').lean();
    if (!instructor) throw new Error(`Offering duplication: no instructor ${instructorEmail}`);
    const offering = await CourseOffering.create({
      courseId: course._id,
      termId: term._id,
      instructorIds: [instructor._id],
      eligibleGroups,
      isPublished: true,
      createdBy: adminId,
    });
    await Slot.insertMany(slots.map((slot) => ({ ...slot, offeringId: offering._id })));
  }

  return `Seeded past Spring ${pastYear} with ${pastSpringOfferings.length} offerings for duplication (req 24)`;
};

import { eligibleGroupsOf } from './eligible-groups.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import { planOfferings } from './data/graduation-plans.js';

// Reqs 103, 107-108: the next Summer and the following Winter, so graduation plans have a next term in
// every season. Runs after the seeds that pick "the latest Winter", so they keep using the current one.
// Publish the groups used by complete graduation plans. CSEN 605 and CSEN 503 stay unavailable for exit exams.
// Returns a one-line summary for the seed log.
export const seedFutureTerms = async ({ adminId }) => {
  const spring = await AcademicTerm.findOne({ season: 'Spring' }).sort({ termStart: -1 }).lean();
  if (!spring) throw new Error('Future terms: no current Spring term');
  const [startYear] = spring.academicYear.split('/').map(Number);
  const nextYear = startYear + 1;

  const term = (season, academicYear, termStart, termEnd) => {
    // Advising closes the day before the term starts, far from the 7-day reminder window
    const deadline = new Date(termStart.getTime() - 86400000);
    return {
      season, academicYear, termStart, termEnd, teachingStart: termStart, teachingEnd: termEnd,
      advisingDeadline: deadline, swapDeadline: termStart, createdBy: adminId,
    };
  };
  const terms = await AcademicTerm.create([
    term('Summer', spring.academicYear, new Date(nextYear, 7, 1), new Date(nextYear, 8, 30)),
    term('Winter', `${nextYear}/${nextYear + 1}`, new Date(nextYear, 10, 1), new Date(nextYear + 1, 0, 31)),
  ]);
  const bySeason = new Map([spring, ...terms].map((item) => [item.season, item]));
  const instructor = await Instructor.findOne({ email: 'nadia.samir@guc.edu.eg' }).orFail();
  for (const [code, season, day, time] of planOfferings) {
    const course = await Course.findOne({ code }).orFail();
    const offering = await CourseOffering.create({
      courseId: course._id, termId: bySeason.get(season)._id, instructorIds: [instructor._id],
      eligibleGroups: eligibleGroupsOf(course, season),
      isPublished: true, createdBy: adminId,
    });
    const periods = time === 'early' ? [['08:15', '09:45'], ['10:00', '11:30']] : [['13:45', '15:15'], ['15:45', '17:15']];
    const sessions = periods.map(([startTime, endTime]) => ({ day, startTime, endTime, room: course.labHours ? 'C7.405' : 'C6.405' }));
    const groups = course.labHours
      ? [{ type: 'Lab', sessions }]
      : [{ type: 'Lecture', sessions: [sessions[0]] }, { type: 'Tutorial', lectureGroup: 1, sessions: [sessions[1]] }];
    await Slot.insertMany(groups.map((group) => ({ ...group, groupNumber: 1, maxCapacity: 30, offeringId: offering._id })));
  }
  return `Seeded future terms: ${terms.map(({ season, academicYear }) => `${season} ${academicYear}`).join(', ')}`;
};

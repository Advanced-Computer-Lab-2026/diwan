import AcademicRecord from '../models/academic-record.js';
import { pricePerHour } from '../utils/extra-hours-pricing.js';
import { latestCourseRecords } from '../utils/mandatory-courses.js';

export const extraHoursCourse = async (studentId, courseId, creditHours) => {
  const attempts = await AcademicRecord.find({ studentId, courseId }).select('courseId academicYear season result').lean();
  const [latest] = latestCourseRecords(attempts);
  const isRepeated = ['failed', 'unattended'].includes(latest?.result);
  return { courseId, creditHours, isRepeated, pricePerHour: pricePerHour(isRepeated) };
};

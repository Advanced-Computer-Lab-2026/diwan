import AcademicRecord from '../models/academic-record.js';
import Course from '../models/course.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import AppError from '../utils/app-error.js';
import { bachelorEligibility } from '../utils/bachelor-project.js';
import { getAllowance } from '../utils/credit-hours.js';
import { advisingTerm } from '../utils/scheduling-preferences.js';

// Req 59
export const getAdvisingDetails = async (req, res) => {
  const student = await Student.findOne({
    studentId: req.validated.studentId,
    studentType: 'Advising',
  }).lean();
  if (!student) throw new AppError(404, 'Advising student not found');

  const [courses, records, term] = await Promise.all([
    Course.find().select('code name creditHours type studyPlan').lean(),
    AcademicRecord.find({ studentId: student._id })
      .select('courseId academicYear season result grade')
      .lean(),
    advisingTerm(),
  ]);

  const schedule = term
    ? await StudentSchedule.findOne({ studentId: student._id, termId: term._id })
      .select('status')
      .lean()
    : null;

  const academicStanding = student.gpa == null
    ? 'Not available'
    : student.gpa >= 3.7
      ? 'Probation'
      : 'Good';

  return res.json({
    student: {
      studentId: student.studentId,
      fullName: student.fullName,
      major: student.major ?? null,
      currentSemester: student.currentSemester ?? null,
      academicStanding,
    },
    advisingReasons: student.advisingReasons ?? [],
    creditHours: getAllowance(student),
    scheduleStatus: schedule?.status ?? 'Not Started',
    bachelorEligibility: bachelorEligibility({
      major: student.major,
      courses,
      records,
    }),
  });
};

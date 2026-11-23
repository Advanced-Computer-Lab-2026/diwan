import AcademicRecord from '../models/academic-record.js';
import Course from '../models/course.js';
import Student from '../models/student.js';
import AppError from '../utils/app-error.js';
import { bachelorEligibility } from '../utils/bachelor-project.js';
import { getAllowance } from '../utils/credit-hours.js';
import { workflowStatusFor } from '../utils/student-directory.js';

// Req 59
export const getAdvisingDetails = async (req, res) => {
  const student = await Student.findOne({
    studentId: req.validated.studentId,
    studentType: 'Advising',
  }).lean();
  if (!student) throw new AppError(404, 'Advising student not found');

  const [courses, records, workflowStatus] = await Promise.all([
    Course.find().select('code name creditHours type studyPlan').lean(),
    AcademicRecord.find({ studentId: student._id })
      .select('courseId academicYear season result grade')
      .lean(),
    // Req 59: derived from the draft, pending approvals, settlement and processing (never stored),
    // the same status the student list and the details page show
    workflowStatusFor(student._id),
  ]);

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
    scheduleStatus: workflowStatus ?? 'Not Started',
    bachelorEligibility: bachelorEligibility({
      major: student.major,
      courses,
      records,
    }),
  });
};

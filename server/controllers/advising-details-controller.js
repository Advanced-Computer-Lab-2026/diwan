import AcademicRecord from '../models/academic-record.js';
import Course from '../models/course.js';
import Student from '../models/student.js';
import AppError from '../utils/app-error.js';
import { bachelorEligibility } from '../utils/bachelor-project.js';
import { getAllowance } from '../utils/credit-hours.js';
import { advisingTerm } from '../utils/scheduling-preferences.js';
import { loadDirectoryRows } from '../utils/student-directory.js';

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
  // Req 59: the status of the schedule being advised, derived from its draft, pending approvals,
  // settlement and processing (never stored), with the same rules as the student list
  const [row] = term ? await loadDirectoryRows({ _id: student._id }, term) : [];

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
    scheduleStatus: row?.workflowStatus ?? 'Not Started',
    scheduleTerm: term ? { season: term.season, academicYear: term.academicYear } : null,
    bachelorEligibility: bachelorEligibility({
      major: student.major,
      courses,
      records,
    }),
  });
};

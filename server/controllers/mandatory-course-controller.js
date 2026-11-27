import Student from '../models/student.js';
import AcademicRecord from '../models/academic-record.js';
import { candidateDto, mandatoryCandidates } from '../utils/mandatory-courses.js';
import { loadRemovedCourseIds } from '../utils/mandatory-course-removals.js';
import { advisingTerm } from '../utils/scheduling-preferences.js';

export const getMandatoryCourses = async (req, res) => {
  if (!/^\d+-\d+$/.test(req.params.studentId)) {
    return res.status(400).json({ message: 'Enter a student ID like 64-12345.' });
  }
  try {
    const student = await Student.findOne({
      studentId: req.params.studentId,
      studentType: 'Advising',
    }).select('_id studentId fullName major').lean();
    if (!student) return res.status(404).json({ message: 'Advising student not found' });

    const records = await AcademicRecord.find({ studentId: student._id })
      .populate('courseId')
      .lean();
    // Req 69: an approved removal takes the course off the list for its term
    const approvedRemovals = await loadRemovedCourseIds(student._id, await advisingTerm());
    const courses = mandatoryCandidates(records.filter((record) => record.courseId))
      .map((record) => candidateDto(record, student.major))
      .filter(({ course }) => !approvedRemovals.includes(course.id))
      .sort((left, right) => left.course.code.localeCompare(right.course.code));

    return res.status(200).json({
      student: {
        id: String(student._id),
        studentId: student.studentId,
        fullName: student.fullName,
      },
      courses,
      approvedRemovals,
    });
  } catch {
    return res.status(500).json({ message: 'Could not load mandatory courses' });
  }
};

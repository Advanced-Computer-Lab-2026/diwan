import Student from '../models/student.js';
import AcademicRecord from '../models/academic-record.js';
import { candidateDto, mandatoryCandidates } from '../utils/mandatory-courses.js';

export const getMandatoryCourses = async (req, res) => {
  if (!/^\d+-\d+$/.test(req.params.studentId)) {
    return res.status(400).json({ message: 'Use a public student ID' });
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
    const courses = mandatoryCandidates(records.filter((record) => record.courseId))
      .map((record) => candidateDto(record, student.major))
      .sort((left, right) => left.course.code.localeCompare(right.course.code));

    // TODO: mandatory unless an approved removal applies is not built yet.
    return res.status(200).json({
      student: {
        id: String(student._id),
        studentId: student.studentId,
        fullName: student.fullName,
      },
      courses,
      approvedRemovals: [],
    });
  } catch {
    return res.status(500).json({ message: 'Could not load mandatory courses' });
  }
};

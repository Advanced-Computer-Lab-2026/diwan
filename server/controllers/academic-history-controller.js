import Student from '../models/student.js';
import { buildAcademicHistory } from '../utils/academic-history.js';

const STUDENT_ID = /^\d+-\d+$/;

async function findAdvisingStudent(req, res) {
  const { studentId } = req.params;
  if (!STUDENT_ID.test(studentId)) {
    res.status(400).json({ message: 'Student IDs look like 64-12345' });
    return null;
  }
  if (req.user.role === 'student' && (req.user.studentType !== 'Advising' || req.user.studentId !== studentId)) {
    res.status(403).json({ message: 'You can only view your own academic history.' });
    return null;
  }
  if (!['student', 'advisor', 'coordinator'].includes(req.user.role)) {
    res.status(403).json({ message: 'Academic history is limited to advising students, advisors and coordinators.' });
    return null;
  }
  const student = await Student.findOne({ studentId, studentType: 'Advising' }).populate('advisorId', 'fullName email');
  if (!student) {
    res.status(404).json({ message: 'No advising student has this student ID.' });
    return null;
  }
  return student;
}

export async function getAcademicHistory(req, res) {
  try {
    const student = await findAdvisingStudent(req, res);
    if (!student) return;
    res.json(await buildAcademicHistory(student));
  } catch {
    res.status(500).json({ message: 'Could not load academic history.' });
  }
}

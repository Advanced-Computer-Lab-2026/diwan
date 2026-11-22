import SemesterGpa from '../models/semester-gpa.js';
import Student from '../models/student.js';
import AppError from '../utils/app-error.js';
import { notifyProbationWarning } from '../utils/notifications.js';
import { isLatestSemester, isProbationGpa, isProbationWarningDue, previousSemester, sortBySemester } from '../utils/probation.js';

const semesterGpaDto = (record) => ({
  id: String(record._id),
  academicYear: record.academicYear,
  season: record.season,
  gpa: record.gpa,
  standing: isProbationGpa(record.gpa) ? 'Probation' : 'Good',
  probationWarningSentAt: record.probationWarningSentAt,
  updatedAt: record.updatedAt,
});

const findStudent = async (studentId) => {
  const student = await Student.findOne({ studentId }).select('fullName studentId studentType isActive').lean();
  if (!student) throw new AppError(404, 'No student has this student ID');
  return student;
};

const studentDto = (student) => ({ studentId: student.studentId, fullName: student.fullName, studentType: student.studentType });

// Req 118: a student's recorded semester GPAs, oldest first
export const listSemesterGpas = async (req, res) => {
  const student = await findStudent(req.validated.studentId);
  const records = sortBySemester(await SemesterGpa.find({ studentId: student._id }).lean());
  return res.json({ student: studentDto(student), items: records.map(semesterGpaDto) });
};

// Req 118: records (or corrects) one semester's cumulative GPA. The latest semester's GPA becomes the
// student's current GPA. An advising student's second probation semester in a row sends the warning once
export const recordSemesterGpa = async (req, res) => {
  const student = await findStudent(req.params.studentId);
  const { academicYear, season, gpa } = req.body;

  const upsert = () => SemesterGpa.findOneAndUpdate(
    { studentId: student._id, academicYear, season },
    { $set: { gpa, recordedBy: req.user._id } },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  let saved;
  try {
    saved = await upsert();
  } catch (error) {
    // Two saves of a new semester at once: the loser retries as an update
    if (error.code !== 11000) throw error;
    saved = await upsert();
  }
  const records = await SemesterGpa.find({ studentId: student._id }).lean();
  if (isLatestSemester(records, saved)) {
    await Student.updateOne({ _id: student._id }, { $set: { gpa } });
  }

  let record = saved;
  let warningSent = false;
  let warningFailed = false;
  if (student.studentType === 'Advising' && student.isActive && isProbationWarningDue(records, saved)) {
    // Claiming the semester first means a repeated or concurrent save cannot warn twice
    const claimed = await SemesterGpa.findOneAndUpdate(
      { _id: saved._id, probationWarningSentAt: null },
      { $set: { probationWarningSentAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (claimed) {
      warningSent = await notifyProbationWarning({ student: student._id, previous: previousSemester(records, saved), current: saved });
      if (warningSent) {
        record = claimed;
      } else {
        // Req 118: the email is required, so a failed one is released and saving the semester again retries it
        await SemesterGpa.updateOne({ _id: saved._id }, { $set: { probationWarningSentAt: null } });
        warningFailed = true;
      }
    }
  }

  const { gpa: currentGpa } = await Student.findById(student._id).select('gpa').lean();
  return res.json({
    student: { ...studentDto(student), gpa: currentGpa, academicStanding: currentGpa == null ? 'Not available' : isProbationGpa(currentGpa) ? 'Probation' : 'Good' },
    semesterGpa: semesterGpaDto(record),
    warningSent,
    warningFailed,
  });
};

import User from '../models/user-model.js';
import SchedulingPreference from '../models/scheduling-preference-model.js';
import AppError from '../utils/app-error.js';
import { getAdvisingDeadline } from '../utils/advising-deadline.js';
import { ROLES, STUDENT_TYPES } from '../config/constants.js';

const ADVISING_STUDENT = { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING };

function assertAdvisingStudent(user) {
  if (user.role !== ROLES.STUDENT || user.student?.studentType !== STUDENT_TYPES.ADVISING) {
    throw new AppError(403, 'This action is available only to advising students.', { code: 'NOT_ADVISING_STUDENT' });
  }
}

function responseData(preference, student = null) {
  const deadline = getAdvisingDeadline();
  return {
    ...(student && {
      student: { id: student._id, fullName: student.fullName, studentId: student.student.studentId },
    }),
    entries: preference?.entries || [],
    note: preference?.note || null,
    updatedAt: preference?.updatedAt || null,
    deadline,
    canEdit: deadline === null || new Date() < new Date(deadline),
  };
}

export async function getMyPreferences(req, res) {
  assertAdvisingStudent(req.user);
  const preference = await SchedulingPreference.findOne({ student: req.user._id });
  res.json({ data: responseData(preference) });
}

export async function updateMyPreferences(req, res) {
  assertAdvisingStudent(req.user);
  const deadline = getAdvisingDeadline();
  if (deadline && new Date() >= new Date(deadline)) {
    throw new AppError(403, 'The advising deadline has passed.', { code: 'ADVISING_DEADLINE_PASSED' });
  }

  const { entries, note } = req.validated.body;
  const preference = await SchedulingPreference.findOneAndUpdate(
    { student: req.user._id },
    { $set: { entries, note: note || null } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  res.json({ data: responseData(preference) });
}

export async function getStudentPreferences(req, res) {
  const student = await User.findOne({
    ...ADVISING_STUDENT,
    'student.studentId': req.validated.params.studentId,
  });
  if (!student) {
    throw new AppError(404, 'No advising student has this student ID.', { code: 'STUDENT_NOT_FOUND' });
  }

  const preference = await SchedulingPreference.findOne({ student: student._id });
  res.json({ data: responseData(preference, student) });
}

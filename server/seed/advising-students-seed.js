import User from '../models/user-model.js';
import { ROLES, STUDENT_TYPES, ACADEMIC_STANDINGS, ADVISING_REASONS } from '../config/constants.js';

// Derived from existing fields only, so every seed run gives the same data.
function reasonFor(student) {
  if (student.academicStanding === ACADEMIC_STANDINGS.PROBATION) return ADVISING_REASONS.PROBATION;
  if (student.currentSemester >= 7) return ADVISING_REASONS.GRADUATION_CHECK;
  return ADVISING_REASONS.GENERAL;
}

// Gives every advising student a reason so the Req 52 filter has data to show.
export default async function seedAdvisingStudents() {
  const students = await User.find({ role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING });
  const counts = {};
  for (const user of students) {
    const reason = reasonFor(user.student);
    await User.updateOne({ _id: user._id }, { $set: { 'student.advisingReason': reason } });
    counts[reason] = (counts[reason] || 0) + 1;
  }
  console.log(`Set advising reasons for ${students.length} advising students`, counts);
}
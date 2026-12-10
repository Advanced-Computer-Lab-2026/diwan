import AdvisingFeedback from '../models/advising-feedback.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { advisingFeedback } from './data/advising-feedback.js';

// Sprint 3: sample ratings, each for a processed schedule and the student's assigned advisor.
// Returns a one-line summary for the seed log.
export const seedAdvisingFeedback = async () => {
  const docs = [];
  for (const { studentId, rating, comment } of advisingFeedback) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('advisorId').lean();
    if (!student?.advisorId) throw new Error(`Advising feedback: no advising student with an advisor and ID ${studentId}`);
    const schedule = await StudentSchedule.findOne({ studentId: student._id, status: 'Processed' }).select('termId').lean();
    if (!schedule) throw new Error(`Advising feedback: ${studentId} has no processed schedule`);
    docs.push({ studentId: student._id, termId: schedule.termId, advisorId: student.advisorId, rating, comment });
  }
  await AdvisingFeedback.insertMany(docs);
  return `Seeded ${docs.length} advising ratings`;
};

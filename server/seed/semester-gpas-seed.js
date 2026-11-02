import SemesterGpa from '../models/semester-gpa.js';
import Student from '../models/student.js';
import { semesterGpas } from './data/semester-gpas.js';

// Req 118: semester GPA history for the probation-warning demo. `firstYear` is the first year of the
// seeded Winter term's academic year. Returns a one-line summary for the seed log.
export const seedSemesterGpas = async ({ adminId, firstYear }) => {
  const docs = [];
  for (const { studentId, yearsAgo, season, gpa, warned = false } of semesterGpas) {
    const student = await Student.findOne({ studentId });
    if (!student) throw new Error(`Semester GPAs: no student with ID ${studentId}`);
    const start = firstYear - yearsAgo;
    docs.push({
      studentId: student._id, academicYear: `${start}/${start + 1}`, season, gpa, recordedBy: adminId,
      probationWarningSentAt: warned ? new Date() : null,
    });
  }
  await SemesterGpa.insertMany(docs);
  return `Seeded ${docs.length} semester GPAs`;
};

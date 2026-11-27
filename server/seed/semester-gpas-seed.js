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
    const recordedAt = new Date(Date.UTC(start + 1, { Winter: 0, Spring: 6, Summer: 8 }[season], 28, 12));
    docs.push({
      studentId: student._id, academicYear: `${start}/${start + 1}`, season, gpa, recordedBy: adminId,
      createdAt: recordedAt, updatedAt: recordedAt, probationWarningSentAt: warned ? recordedAt : null,
    });
  }
  await SemesterGpa.insertMany(docs, { timestamps: false });
  return `Seeded ${docs.length} semester GPAs`;
};

import mongoose from 'mongoose';
import { SEMESTER_SEASONS } from '../utils/probation.js';

const { ObjectId } = mongoose.Schema.Types;

// Req 118: a student's cumulative GPA at the end of one semester, recorded by an Administrator
const semesterGpaSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    // Same format as AcademicTerm: Winter 2025, Spring 2026 and Summer 2026 belong to "2025/2026"
    academicYear: {
      type: String,
      required: true,
      match: [/^\d{4}\/\d{4}$/, 'Academic year must look like 2025/2026'],
      validate: {
        validator: (v) => Number(v.slice(5)) === Number(v.slice(0, 4)) + 1,
        message: 'The second year must be the first year + 1, e.g. 2025/2026',
      },
    },
    season: { type: String, enum: SEMESTER_SEASONS, required: true },
    // GUC scale: 0.7 is the best grade, 5.0 the worst
    gpa: { type: Number, min: 0.7, max: 5.0, required: true },
    recordedBy: { type: ObjectId, ref: 'Admin', required: true },
    // Set once, when the probation warning for this semester was sent
    probationWarningSentAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// One GPA per student per semester; recording it again corrects it
semesterGpaSchema.index({ studentId: 1, academicYear: 1, season: 1 }, { unique: true });

const SemesterGpa = mongoose.model('SemesterGpa', semesterGpaSchema);

export default SemesterGpa;

import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const academicRecordSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    courseId: { type: ObjectId, ref: 'Course', required: true },
    // Same format as AcademicTerm, e.g. "2025/2026"
    academicYear: {
      type: String,
      required: true,
      match: [/^\d{4}\/\d{4}$/, 'Academic year must look like 2025/2026'],
    },
    season: {
      type: String,
      enum: ['Winter', 'Spring', 'Summer', 'Makeup 1', 'Makeup 2'],
      required: true,
    },
    grade: { type: String, trim: true, default: null },
    result: { type: String, enum: ['passed', 'failed', 'unattended', 'current'], required: true },
  },
  { timestamps: true }
);

// The same course can't be recorded twice in the same season
academicRecordSchema.index({ studentId: 1, courseId: 1, academicYear: 1, season: 1 }, { unique: true });

// Passed and failed courses need a grade
academicRecordSchema.pre('validate', function () {
  if (['passed', 'failed'].includes(this.result) && !this.grade) {
    this.invalidate('grade', 'A passed or failed course needs a grade');
  }
});

const AcademicRecord = mongoose.model('AcademicRecord', academicRecordSchema);

export default AcademicRecord;
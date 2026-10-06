import mongoose from 'mongoose';

const academicTermSchema = new mongoose.Schema(
  {
    season: { type: String, enum: ['Winter', 'Spring', 'Summer'], required: true },
    // e.g. "2025/2026": Winter 2025, Spring 2026 and Summer 2026 all belong to it
    academicYear: {
      type: String,
      required: true,
      match: [/^\d{4}\/\d{4}$/, 'Academic year must look like 2025/2026'],
      validate: {
        validator: (v) => Number(v.slice(5)) === Number(v.slice(0, 4)) + 1,
        message: 'The second year must be the first year + 1, e.g. 2025/2026',
      },
    },
    termStart: { type: Date, required: true },
    termEnd: { type: Date, required: true },
    teachingStart: { type: Date, required: true },
    teachingEnd: { type: Date, required: true },
    advisingDeadline: { type: Date, required: true },
    swapDeadline: { type: Date, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
  },
  { timestamps: true }
);

// Only one Winter 2026, one Spring 2026, etc.
academicTermSchema.index({ season: 1, academicYear: 1 }, { unique: true });

// Dates must be in a sensible order
academicTermSchema.pre('validate', function () {
  if (this.termEnd <= this.termStart) {
    this.invalidate('termEnd', 'Term end must be after term start');
  }
  if (this.teachingEnd <= this.teachingStart) {
    this.invalidate('teachingEnd', 'Teaching end must be after teaching start');
  }
  if (this.teachingStart < this.termStart || this.teachingEnd > this.termEnd) {
    this.invalidate('teachingStart', 'Teaching period must be inside the term');
  }
});

const AcademicTerm = mongoose.model('AcademicTerm', academicTermSchema);

export default AcademicTerm;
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
const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
academicTermSchema.pre('validate', function () {
  const days = Object.fromEntries(['termStart', 'termEnd', 'teachingStart', 'teachingEnd'].map((path) => [
    path, this[path] instanceof Date && !Number.isNaN(this[path].getTime()) ? cairoDay.format(this[path]) : undefined,
  ]));
  if (days.termStart && days.termEnd && days.termEnd <= days.termStart) {
    this.invalidate('termEnd', 'Term end must be after term start.');
  }
  if (days.teachingStart && days.teachingEnd && days.teachingEnd <= days.teachingStart) {
    this.invalidate('teachingEnd', 'Teaching end must be after teaching start.');
  }
  if (days.teachingStart && days.termStart && days.teachingStart < days.termStart) {
    this.invalidate('teachingStart', 'Teaching start must be on or after term start.');
  }
  if (days.teachingEnd && days.termEnd && days.teachingEnd > days.termEnd) {
    this.invalidate('teachingEnd', 'Teaching end must be on or before term end.');
  }
});

const AcademicTerm = mongoose.model('AcademicTerm', academicTermSchema);

export default AcademicTerm;

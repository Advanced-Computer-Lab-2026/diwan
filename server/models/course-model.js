import mongoose from 'mongoose';
import { COURSE_TYPES, COURSE_CODE_PATTERN, MAJORS, SEASONS, SEMESTER_RANGE } from '../config/constants.js';

const { ObjectId } = mongoose.Schema.Types;

const sessionHours = (label) => ({
  type: Number,
  default: 0,
  min: [0, `${label} cannot be negative.`],
  validate: { validator: Number.isInteger, message: `${label} must be a whole number.` },
});

// Where the course sits in a major's study plan. Shared courses can differ per major,
// e.g. DMET 502 is semester 5 for DMET and semester 7 for CSEN.
const studyPlanEntrySchema = new mongoose.Schema(
  {
    major: { type: String, required: true, enum: { values: MAJORS, message: 'Major must be CSEN or DMET.' } },
    semester: {
      type: Number,
      required: true,
      min: [SEMESTER_RANGE.MIN, `Semester must be between ${SEMESTER_RANGE.MIN} and ${SEMESTER_RANGE.MAX}.`],
      max: [SEMESTER_RANGE.MAX, `Semester must be between ${SEMESTER_RANGE.MIN} and ${SEMESTER_RANGE.MAX}.`],
    },
  },
  { _id: false },
);

const hasNoRepeats = (values) => new Set(values.map(String)).size === values.length;

// One course in the catalogue (reqs 18-21). Offerings, schedules and study plans reference it.
const courseSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: [true, 'Course code is required.'],
      trim: true,
      match: [COURSE_CODE_PATTERN, 'Course codes look like CSEN 301.'],
    },
    // Uppercase copy of code, so "csen 301" and "CSEN 301" count as the same course.
    codeKey: { type: String, select: false },
    name: { type: String, required: [true, 'Course name is required.'], trim: true, maxlength: 120 },
    // The curriculum sheet's "Total Hours" column.
    creditHours: {
      type: Number,
      required: [true, 'Credit hours are required.'],
      min: [1, 'Credit hours must be between 1 and 12.'],
      max: [12, 'Credit hours must be between 1 and 12.'],
      validate: { validator: Number.isInteger, message: 'Credit hours must be a whole number.' },
    },
    // Optional breakdown; 2 hours = 1 weekly session, which tells offerings how many slots to create.
    lectureHours: sessionHours('Lecture hours'),
    tutorialHours: sessionHours('Tutorial hours'),
    labHours: sessionHours('Lab hours'),
    type: {
      type: String,
      required: [true, 'Course type is required.'],
      enum: { values: Object.values(COURSE_TYPES), message: 'Course type must be core, elective or huma.' },
    },
    studyPlan: {
      type: [studyPlanEntrySchema],
      validate: [
        { validator: (plan) => plan.length > 0, message: 'Choose at least one major.' },
        { validator: (plan) => hasNoRepeats(plan.map((entry) => entry.major)), message: 'Each major can appear only once.' },
      ],
    },
    offeringSeasons: {
      type: [{ type: String, enum: { values: SEASONS, message: 'Season must be Winter, Spring or Summer.' } }],
      validate: [
        { validator: (seasons) => seasons.length > 0, message: 'Choose at least one offering season.' },
        { validator: hasNoRepeats, message: 'Each season can appear only once.' },
      ],
    },
    prerequisites: {
      type: [{ type: ObjectId, ref: 'Course' }],
      validate: { validator: hasNoRepeats, message: 'A prerequisite can appear only once.' },
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true, versionKey: false },
    toObject: { virtuals: true },
  },
);

courseSchema.index({ codeKey: 1 }, { unique: true });
courseSchema.index({ 'studyPlan.major': 1, 'studyPlan.semester': 1 });
courseSchema.index({ type: 1 });
courseSchema.index({ prerequisites: 1 });

courseSchema.pre('validate', function () {
  if (this.code) this.codeKey = this.code.toUpperCase();

  const breakdown = (this.lectureHours ?? 0) + (this.tutorialHours ?? 0) + (this.labHours ?? 0);
  if (breakdown > 0 && this.creditHours && breakdown !== this.creditHours) {
    this.invalidate(
      'creditHours',
      `Lecture, tutorial and lab hours add up to ${breakdown}, but credit hours are ${this.creditHours}.`,
    );
  }

  if (this.prerequisites.some((id) => id.equals(this._id))) {
    this.invalidate('prerequisites', 'A course cannot be its own prerequisite.');
  }
});

const Course = mongoose.model('Course', courseSchema);

export default Course;

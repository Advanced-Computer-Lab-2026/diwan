import mongoose from 'mongoose';

export const SLOT_TYPES = ['lecture', 'tutorial', 'lab'];
export const SEASONS = ['Winter', 'Spring', 'Summer'];
// GUC teaching week runs Saturday to Thursday.
export const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];

// 24-hour "HH:mm", zero-padded so times compare correctly as strings.
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const slotSchema = new mongoose.Schema(
  {
    type: { type: String, enum: SLOT_TYPES, required: true },
    groupNumber: { type: Number, required: true, min: 1 },
    day: { type: String, enum: DAYS, required: true },
    startTime: { type: String, required: true, match: TIME_PATTERN },
    endTime: {
      type: String,
      required: true,
      match: TIME_PATTERN,
      validate: {
        validator: function (endTime) {
          return !this.startTime || endTime > this.startTime;
        },
        message: 'endTime must be after startTime',
      },
    },
    room: { type: String, required: true, trim: true },
    maxCapacity: { type: Number, required: true, min: 1 },
    assignedCount: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: function (assignedCount) {
          return this.maxCapacity == null || assignedCount <= this.maxCapacity;
        },
        message: 'assignedCount cannot exceed maxCapacity',
      },
    },
  },
  { toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// Calculated on read, never stored, so it can't drift from assignedCount.
slotSchema.virtual('remainingCapacity').get(function () {
  return this.maxCapacity - this.assignedCount;
});

const eligibleGroupSchema = new mongoose.Schema(
  {
    major: { type: String, required: true, trim: true },
    semester: { type: Number, required: true, min: 1, max: 10 },
  },
  { _id: false }
);

const courseOfferingSchema = new mongoose.Schema(
  {
    course: { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true },
    term: { type: mongoose.Schema.Types.ObjectId, ref: 'Term', required: true },
    academicYear: { type: String, required: true, trim: true, match: /^\d{4}\/\d{4}$/ },
    season: { type: String, enum: SEASONS, required: true },
    instructors: {
      type: [{ type: String, trim: true }],
      validate: {
        validator: (instructors) => instructors.length > 0,
        message: 'At least one instructor is required',
      },
    },
    eligibleGroups: { type: [eligibleGroupSchema], default: [] },
    isPublished: { type: Boolean, default: false },
    slots: {
      type: [slotSchema],
      default: [],
      validate: {
        validator: (slots) => {
          const keys = slots.map((slot) => `${slot.type}-${slot.groupNumber}`);
          return new Set(keys).size === keys.length;
        },
        message: 'Each slot type can only use a group number once per offering',
      },
    },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// A course can be offered at most once per term.
courseOfferingSchema.index({ course: 1, term: 1 }, { unique: true });
courseOfferingSchema.index({ term: 1, isPublished: 1 });

const CourseOffering = mongoose.model('CourseOffering', courseOfferingSchema);

export default CourseOffering;
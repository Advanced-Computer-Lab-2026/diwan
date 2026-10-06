import mongoose from 'mongoose';

const slotSchema = new mongoose.Schema(
  {
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    type: { type: String, enum: ['Lecture', 'Tutorial', 'Lab'], required: true },
    groupNumber: { type: Number, required: true, min: 1 },
    // GUC week: Saturday to Thursday
    day: {
      type: String,
      enum: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'],
      required: true,
    },
    // 24-hour "HH:mm", e.g. "08:15"
    startTime: { type: String, required: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm'] },
    endTime: { type: String, required: true, match: [/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm'] },
    room: { type: String, required: true, trim: true },
    maxCapacity: { type: Number, required: true, min: 1 },
    // Only change this with $inc (see the capacity rule) — never set it directly
    assignedCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

// One "Tutorial group 3" per offering
slotSchema.index({ offeringId: 1, type: 1, groupNumber: 1 }, { unique: true });

// Not stored: always maxCapacity − assignedCount (your ERD note)
slotSchema.virtual('remainingCapacity').get(function () {
  return this.maxCapacity - this.assignedCount;
});

slotSchema.pre('validate', function () {
  if (this.endTime <= this.startTime) {
    this.invalidate('endTime', 'End time must be after start time');
  }
  // Req 25: capacity can't be reduced below the students already assigned
  if (this.assignedCount > this.maxCapacity) {
    this.invalidate('maxCapacity', 'Capacity cannot be less than the assigned-student count');
  }
});

const Slot = mongoose.model('Slot', slotSchema);

export default Slot;
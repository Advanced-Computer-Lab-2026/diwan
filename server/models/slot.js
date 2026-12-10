import mongoose from 'mongoose';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const TIME = [/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm'];

// One weekly meeting of a group (2 hours = 1 session, per the curriculum sheet)
const sessionSchema = new mongoose.Schema(
  {
    day: { type: String, enum: DAYS, required: true },
    // 24-hour "HH:mm", e.g. "08:15"
    startTime: { type: String, required: true, match: TIME },
    endTime: { type: String, required: true, match: TIME },
    room: { type: String, required: true, trim: true },
  },
  { _id: false }
);

// A slot is one group of an offering, e.g. "Lecture group 1" or "Tutorial group 7"
const slotSchema = new mongoose.Schema(
  {
    offeringId: { type: mongoose.Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    type: { type: String, enum: ['Lecture', 'Tutorial', 'Lab'], required: true },
    // Lecture: the lecture group number. Tutorial/Lab: the tutorial group number
    groupNumber: { type: Number, required: true, min: 1, validate: [Number.isSafeInteger, 'Group number must be an integer'] },
    // Tutorial/Lab only: the lecture group this tutorial group belongs to.
    // Empty for courses with no lectures (lab-only courses like CHEMp 102)
    lectureGroup: { type: Number, min: 1, default: null, validate: [(v) => v == null || Number.isSafeInteger(v), 'Lecture group must be an integer'] },
    sessions: {
      type: [sessionSchema],
      validate: [(v) => Array.isArray(v) && v.length > 0 && v.every(Boolean), 'A group needs valid sessions'],
    },
    maxCapacity: { type: Number, required: true, min: 1, validate: [Number.isSafeInteger, 'Capacity must be an integer'] },
    // Only change this with $inc (see the capacity rule) — never set it directly
    assignedCount: { type: Number, default: 0, min: 0, validate: [Number.isSafeInteger, 'Assigned count must be an integer'] },
    // Sprint 3: who teaches this group (lecturer for a lecture, TA for a tutorial or lab).
    // Empty means the offering's instructors teach it.
    instructorIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Instructor' }],
      default: [],
      validate: [(v) => Array.isArray(v) && new Set(v.map(String)).size === v.length, 'Group instructors must not repeat'],
    },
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
  if (this.type === 'Lecture' && this.lectureGroup != null) {
    this.invalidate('lectureGroup', 'A lecture group does not belong to another lecture group');
  }

  (this.sessions ?? []).forEach((session, i) => {
    if (!session) return;
    if (session.endTime <= session.startTime) {
      this.invalidate(`sessions.${i}.endTime`, 'End time must be after start time');
    }
    // A group can't meet twice at overlapping times on the same day
    this.sessions.slice(i + 1).forEach((other) => {
      if (other && other.day === session.day && other.startTime < session.endTime && session.startTime < other.endTime) {
        this.invalidate('sessions', `Two sessions overlap on ${session.day}`);
      }
    });
  });

  // Req 25: capacity can't be reduced below the students already assigned
  if (this.assignedCount > this.maxCapacity) {
    this.invalidate('maxCapacity', 'Capacity cannot be less than the assigned-student count');
  }
});

const Slot = mongoose.model('Slot', slotSchema);

export default Slot;

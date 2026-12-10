import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// Sprint 3: one office-hour slot an advisor publishes. Its advising students can book it.
// The status (Free, Booked, Ended) is worked out from the times and bookedBy, never stored.
const officeHourSchema = new mongoose.Schema(
  {
    advisorId: { type: ObjectId, ref: 'Advisor', required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    location: { type: String, trim: true, maxlength: 200, required: true },
    // Set when an advising student books the slot; cleared when they cancel
    bookedBy: { type: ObjectId, ref: 'Student', default: null },
    bookedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

officeHourSchema.index({ advisorId: 1, startsAt: 1 });
officeHourSchema.index({ bookedBy: 1, endsAt: 1 });

const OfficeHour = mongoose.model('OfficeHour', officeHourSchema);

export default OfficeHour;

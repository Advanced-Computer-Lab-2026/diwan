import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// Req 121: one row per advising-deadline reminder sent, so no one is reminded twice
const advisingReminderSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: 'User', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    daysBefore: { type: Number, enum: [7, 3, 1], required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Creating the row claims the reminder; a second attempt fails on this index
advisingReminderSchema.index({ userId: 1, termId: 1, daysBefore: 1 }, { unique: true });

const AdvisingReminder = mongoose.model('AdvisingReminder', advisingReminderSchema);

export default AdvisingReminder;

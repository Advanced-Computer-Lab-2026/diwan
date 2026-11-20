import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const SCHEDULE_ACTIVITY_ACTIONS = ['Processed', 'Reopened'];

// Req 123: an automatically recorded schedule processing or reopening action
const scheduleActivitySchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    action: { type: String, enum: SCHEDULE_ACTIVITY_ACTIONS, required: true },
    scheduleVersion: { type: Number, min: 1, required: true },
    performedBy: { type: ObjectId, ref: 'User', default: null },
    reason: {
      type: String,
      trim: true,
      maxlength: 500,
      required() {
        return this.action === 'Reopened';
      },
      default: null,
    },
  },
  { timestamps: true },
);

scheduleActivitySchema.index({ createdAt: -1 });
scheduleActivitySchema.index({ studentId: 1, createdAt: -1 });

const ScheduleActivity = mongoose.model('ScheduleActivity', scheduleActivitySchema);

export default ScheduleActivity;

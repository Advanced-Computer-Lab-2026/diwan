import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const TIME = [/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm'];

// Req 57 says time *ranges*, e.g. { start: '08:15', end: '11:30' }
const timeRangeSchema = new mongoose.Schema(
  {
    start: { type: String, required: true, match: TIME },
    end: { type: String, required: true, match: TIME },
  },
  { _id: false }
);

const schedulingPreferenceSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    preferredDays: [{ type: String, enum: DAYS }],
    avoidedDays: [{ type: String, enum: DAYS }],
    preferredTimes: [timeRangeSchema],
    avoidedTimes: [timeRangeSchema],
    preferredGroups: [{ type: Number, min: 1 }],
    daysOff: [{ type: String, enum: DAYS }],
    // The student ranks which preferences matter most, first = most important
    priorityOrder: [
      {
        type: String,
        enum: ['preferredDays', 'avoidedDays', 'preferredTimes', 'avoidedTimes', 'preferredGroups', 'daysOff'],
      },
    ],
    note: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true }
);

// One set of preferences per student per term (req 57: submit *or update*)
schedulingPreferenceSchema.index({ studentId: 1, termId: 1 }, { unique: true });

const SchedulingPreference = mongoose.model('SchedulingPreference', schedulingPreferenceSchema);

export default SchedulingPreference;
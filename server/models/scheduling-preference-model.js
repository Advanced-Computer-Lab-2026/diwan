import mongoose from 'mongoose';
import { PREFERENCE_DAYS, PREFERENCE_KINDS } from '../config/constants.js';

const { ObjectId } = mongoose.Schema.Types;
const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

const preferenceEntrySchema = new mongoose.Schema(
  {
    kind: { type: String, enum: PREFERENCE_KINDS, required: true },
    day: { type: String, enum: PREFERENCE_DAYS },
    startTime: { type: String, match: timePattern },
    endTime: { type: String, match: timePattern },
    group: { type: String, trim: true },
  },
  { _id: false },
);

const schedulingPreferenceSchema = new mongoose.Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true, unique: true },
    entries: { type: [preferenceEntrySchema], required: true, default: [] },
    note: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true },
);

const SchedulingPreference = mongoose.model('SchedulingPreference', schedulingPreferenceSchema);

export default SchedulingPreference;

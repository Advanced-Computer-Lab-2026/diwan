import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const studentScheduleSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    // Normal students: the group they're in. Advising students: null
    templateId: { type: ObjectId, ref: 'ScheduleTemplate', default: null },
    // Course selection survives incomplete drafts without assigned teaching slots.
    courseIds: [{ type: ObjectId, ref: 'Course' }],
    slotIds: [{ type: ObjectId, ref: 'Slot' }],
    // The parent term supplies the project's Winter/Spring season and academic year.
    bachelorProject: {
      type: new mongoose.Schema({
        selectedBy: { type: ObjectId, ref: 'User', required: true },
        selectedAt: { type: Date, required: true },
      }, { _id: false }),
      default: null,
    },
    // Req 82: every reopening of a processed schedule, with its required reason; never removed
    reopenHistory: {
      type: [new mongoose.Schema({
        reason: { type: String, required: true, trim: true, maxlength: 500 },
        reopenedBy: { type: ObjectId, ref: 'User', required: true },
        reopenedAt: { type: Date, required: true },
      }, { _id: false })],
      default: [],
    },
    // Stored schedule state. The wider workflow status (req 6) is calculated, not stored here
    status: {
      type: String,
      enum: ['Draft', 'Ready for Student Review', 'Processed'],
      default: 'Draft',
    },
  },
  { timestamps: true }
);

// One schedule per student per term
studentScheduleSchema.index({ studentId: 1, termId: 1 }, { unique: true });

const StudentSchedule = mongoose.model('StudentSchedule', studentScheduleSchema);

export default StudentSchedule;

import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const studentScheduleSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    // Normal students: the group they're in. Advising students: null
    templateId: { type: ObjectId, ref: 'ScheduleTemplate', default: null },
    slotIds: [{ type: ObjectId, ref: 'Slot' }],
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
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const scheduleTemplateSchema = new mongoose.Schema(
  {
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    major: { type: String, enum: ['CS', 'DMET'], required: true },
    semester: { type: Number, min: 1, max: 10, required: true },
    studyGroup: { type: Number, min: 1, required: true },
    slotIds: [{ type: ObjectId, ref: 'Slot' }],
    // Req 30: students' schedules are created only from published templates
    isPublished: { type: Boolean, default: false },
    createdBy: { type: ObjectId, ref: 'Coordinator', required: true },
  },
  { timestamps: true }
);

// One "CS semester 5 group 3" per term
scheduleTemplateSchema.index({ termId: 1, major: 1, semester: 1, studyGroup: 1 }, { unique: true });

const ScheduleTemplate = mongoose.model('ScheduleTemplate', scheduleTemplateSchema);

export default ScheduleTemplate;
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const scheduleTemplateSchema = new mongoose.Schema(
  {
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    major: { type: String, enum: ['CS', 'DMET'], required: true },
    semester: { type: Number, min: 1, max: 10, required: true },
    // GUC groups: the lecture group (Group 1) and one of its tutorial groups (Tutorial 8).
    // Lab N always goes with Tutorial N, and tutorial numbers are unique across lecture groups
    lectureGroup: { type: Number, min: 1, required: true },
    tutorialGroup: { type: Number, min: 1, required: true },
    slotIds: [{ type: ObjectId, ref: 'Slot' }],
    // Req 30: students' schedules are created only from published templates
    isPublished: { type: Boolean, default: false },
    createdBy: { type: ObjectId, ref: 'Coordinator', required: true },
  },
  { timestamps: true }
);

// One "CS semester 5, Group 1 · Tutorial 8" per term (a tutorial belongs to exactly one lecture group)
scheduleTemplateSchema.index({ termId: 1, major: 1, semester: 1, tutorialGroup: 1 }, { unique: true });

const ScheduleTemplate = mongoose.model('ScheduleTemplate', scheduleTemplateSchema);

export default ScheduleTemplate;
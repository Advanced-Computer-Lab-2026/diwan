import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// Draft: private to its Advisor (req 106). Submitted: read-only, waiting for the Coordinator (req 107).
// Accepted: final, shown to the student (reqs 113-114). A rejected plan goes back to Draft (req 113).
export const GRADUATION_PLAN_STATUSES = ['Draft', 'Submitted', 'Accepted'];

// Req 103: one remaining course placed in one of the next Winter, Spring or Summer terms
const entrySchema = new mongoose.Schema(
  {
    courseId: { type: ObjectId, ref: 'Course', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
  },
  { _id: false },
);

// Req 113: every submission and decision is kept, so a returned plan shows why
const historyEntrySchema = new mongoose.Schema(
  {
    action: { type: String, enum: ['Submitted', 'Accepted', 'Rejected'], required: true },
    actor: { type: ObjectId, ref: 'User', required: true },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const graduationPlanSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    createdBy: { type: ObjectId, ref: 'Advisor', required: true },
    entries: [entrySchema],
    status: { type: String, enum: GRADUATION_PLAN_STATUSES, default: 'Draft' },
    submittedAt: { type: Date, default: null },
    // Req 113: the latest decision
    decidedBy: { type: ObjectId, ref: 'Coordinator', default: null },
    decidedAt: { type: Date, default: null },
    responseNote: { type: String, trim: true, maxlength: 500, default: '' },
    history: [historyEntrySchema],
  },
  { timestamps: true },
);

// Req 103: one graduation plan per student, so two clicks cannot create two
graduationPlanSchema.index({ studentId: 1 }, { unique: true });
graduationPlanSchema.index({ status: 1, submittedAt: -1 });
graduationPlanSchema.index({ createdBy: 1, updatedAt: -1 });

const GraduationPlan = mongoose.model('GraduationPlan', graduationPlanSchema);

export default GraduationPlan;

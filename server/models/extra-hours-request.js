import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const EXTRA_HOURS_REQUEST_STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];
export const SETTLEMENT_OPTIONS = ['Pay Now', 'Next Installment'];
// Req 95: set to the first label on approval; the payment feature sets the others
export const SETTLEMENT_STATUSES = ['Awaiting Payment Choice', 'Paid', 'Deferred to Next Installment', 'Failed', 'Cancelled', 'Refunded'];

// Req 83: hours and price per hour are kept as requested, so an approved cost cannot change later
const requestedCourseSchema = new mongoose.Schema(
  {
    courseId: { type: ObjectId, ref: 'Course', required: true },
    creditHours: { type: Number, required: true, min: 0 },
    isRepeated: { type: Boolean, required: true },
    pricePerHour: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

// Req 95: one entry per status change
const historyEntrySchema = new mongoose.Schema(
  {
    status: { type: String, enum: [...EXTRA_HOURS_REQUEST_STATUSES, ...SETTLEMENT_STATUSES], required: true },
    actor: { type: ObjectId, ref: 'User', default: null },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

// Req 83: an Advisor asks for extra credit hours for an advising student
const extraHoursRequestSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    requestedBy: { type: ObjectId, ref: 'Advisor', required: true },
    courses: { type: [requestedCourseSchema], validate: [(v) => v.length > 0, 'A request needs at least one course'] },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    status: { type: String, enum: EXTRA_HOURS_REQUEST_STATUSES, default: 'Pending' },
    // Req 87: set when the Coordinator decides
    decidedBy: { type: ObjectId, ref: 'Coordinator', default: null },
    decidedAt: { type: Date, default: null },
    responseNote: { type: String, trim: true, maxlength: 500, default: '' },
    // Req 86: filled in by the payment feature
    settlementOption: { type: String, enum: [...SETTLEMENT_OPTIONS, null], default: null },
    settlementStatus: { type: String, enum: [...SETTLEMENT_STATUSES, null], default: null },
    history: [historyEntrySchema],
  },
  { timestamps: true },
);

// Req 83: one pending request per student and term, so two requests cannot both pass the hour limit
extraHoursRequestSchema.index(
  { studentId: 1, termId: 1 },
  { unique: true, partialFilterExpression: { status: 'Pending' } },
);
extraHoursRequestSchema.index({ status: 1, createdAt: -1 });
extraHoursRequestSchema.index({ requestedBy: 1, createdAt: -1 });

const ExtraHoursRequest = mongoose.model('ExtraHoursRequest', extraHoursRequestSchema);

export default ExtraHoursRequest;

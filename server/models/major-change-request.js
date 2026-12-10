import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const MAJOR_CHANGE_REQUEST_STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];

// Sprint 3: a student asks to switch between CS and DMET, or to declare a first major.
// A Coordinator decides. Not tied to a term: the change lasts for the rest of the degree.
const majorChangeRequestSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    // The major when the request was sent; null means the student was undeclared
    fromMajor: { type: String, enum: ['CS', 'DMET', null], default: null },
    toMajor: { type: String, enum: ['CS', 'DMET'], required: true },
    reason: { type: String, trim: true, maxlength: 500, required: true },
    status: { type: String, enum: MAJOR_CHANGE_REQUEST_STATUSES, default: 'Pending' },
    // Set when the Coordinator decides
    decidedBy: { type: ObjectId, ref: 'Coordinator', default: null },
    decidedAt: { type: Date, default: null },
    responseNote: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true },
);

// One pending request per student, so two clicks cannot create two
majorChangeRequestSchema.index({ studentId: 1 }, { unique: true, partialFilterExpression: { status: 'Pending' } });
majorChangeRequestSchema.index({ studentId: 1, createdAt: -1 });
majorChangeRequestSchema.index({ status: 1, createdAt: -1 });

const MajorChangeRequest = mongoose.model('MajorChangeRequest', majorChangeRequestSchema);

export default MajorChangeRequest;

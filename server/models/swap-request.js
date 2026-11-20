import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const SWAP_REQUEST_STATUSES = ['Open', 'Completed', 'Withdrawn', 'Expired'];

// Req 35-39: a normal student offers their whole group (Group 1 · Tutorial 8) in exchange for one of the desired groups
const swapRequestSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    // Req 35: copied from the processed schedule when the request is submitted; never from the client
    currentTemplateId: { type: ObjectId, ref: 'ScheduleTemplate', required: true },
    desiredTemplateIds: [{ type: ObjectId, ref: 'ScheduleTemplate', required: true }],
    status: { type: String, enum: SWAP_REQUEST_STATUSES, default: 'Open' },
    // Req 37: set when another student completes the swap
    completedBy: { type: ObjectId, ref: 'Student', default: null },
    completedTemplateId: { type: ObjectId, ref: 'ScheduleTemplate', default: null },
    completedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Req 35: one active (Open) swap request per student
swapRequestSchema.index({ studentId: 1 }, { unique: true, partialFilterExpression: { status: 'Open' } });
swapRequestSchema.index({ studentId: 1, createdAt: -1 });
swapRequestSchema.index({ termId: 1, status: 1, desiredTemplateIds: 1 });

const SwapRequest = mongoose.model('SwapRequest', swapRequestSchema);

export default SwapRequest;

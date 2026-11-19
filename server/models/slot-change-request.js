import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const SLOT_CHANGE_REQUEST_STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];

// Req 40: an advising student requests a change to one assigned group.
const slotChangeRequestSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    currentSlotId: { type: ObjectId, ref: 'Slot', required: true },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    status: { type: String, enum: SLOT_CHANGE_REQUEST_STATUSES, default: 'Pending' },
    replacementSlotId: { type: ObjectId, ref: 'Slot', default: null },
    decidedBy: { type: ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    responseNote: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true },
);

slotChangeRequestSchema.index({ studentId: 1, termId: 1, createdAt: -1 });
slotChangeRequestSchema.index({ status: 1, createdAt: -1 });

const SlotChangeRequest = mongoose.model('SlotChangeRequest', slotChangeRequestSchema);

export default SlotChangeRequest;

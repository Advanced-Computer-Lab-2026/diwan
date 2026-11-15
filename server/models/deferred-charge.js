import mongoose from 'mongoose';
import { reversalSchema } from './payment.js';

const { ObjectId } = mongoose.Schema.Types;

export const DEFERRED_CHARGE_STATUSES = ['Deferred to Next Installment', 'Cancelled'];

// Req 92: an approved extra-hours amount added to the student's next university installment
const deferredChargeSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    requestId: { type: ObjectId, ref: 'ExtraHoursRequest', required: true },
    amount: { type: Number, required: true, min: 0 },
    // Req 92: the installment the amount is added to
    installment: {
      season: { type: String, enum: ['Winter', 'Spring'], required: true },
      academicYear: { type: String, required: true },
    },
    status: { type: String, enum: DEFERRED_CHARGE_STATUSES, default: 'Deferred to Next Installment' },
    // Req 99: the deferred-charge reference
    reference: { type: String, required: true, unique: true },
    confirmedAt: { type: Date, required: true },
    reversal: { type: reversalSchema, default: null },
  },
  { timestamps: true },
);

// Req 92: a request is deferred at most once
deferredChargeSchema.index({ requestId: 1 }, { unique: true });
deferredChargeSchema.index({ studentId: 1, createdAt: -1 });
deferredChargeSchema.index({ status: 1, createdAt: -1 });

const DeferredCharge = mongoose.model('DeferredCharge', deferredChargeSchema);

export default DeferredCharge;

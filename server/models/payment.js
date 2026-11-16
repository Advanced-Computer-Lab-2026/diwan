import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const PAYMENT_METHODS = ['Wallet', 'Gateway'];
export const PAYMENT_STATUSES = ['Pending', 'Paid', 'Failed', 'Cancelled', 'Refunded'];

// Req 102: the Advisor asks for the reversal; a Coordinator or Administrator carries it out
export const reversalSchema = new mongoose.Schema(
  {
    requestedBy: { type: ObjectId, ref: 'User', required: true },
    requestedAt: { type: Date, required: true },
    note: { type: String, trim: true, maxlength: 500, required: true },
    decidedBy: { type: ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    responseNote: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { _id: false },
);

// Req 91: one attempt to pay an approved extra-hours request now. Card details never reach this server.
const paymentSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    requestId: { type: ObjectId, ref: 'ExtraHoursRequest', required: true },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    amount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'Pending' },
    // Req 94: Diwan's transaction reference, shown on the receipt
    reference: { type: String, required: true, unique: true },
    // Req 91: the gateway's checkout session and its own reference once paid
    gatewaySessionId: { type: String, default: null },
    gatewayReference: { type: String, default: null },
    paidAt: { type: Date, default: null },
    reversal: { type: reversalSchema, default: null },
  },
  { timestamps: true },
);

// Req 91: one payment in progress per request, so two clicks cannot charge twice
paymentSchema.index({ requestId: 1 }, { unique: true, partialFilterExpression: { status: 'Pending' } });
paymentSchema.index({ studentId: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });

const Payment = mongoose.model('Payment', paymentSchema);

export default Payment;

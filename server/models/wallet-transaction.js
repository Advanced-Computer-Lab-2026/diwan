import mongoose from 'mongoose';

const walletTransactionSchema = new mongoose.Schema(
  {
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    // credit = money in (refund), debit = money out (payment)
    type: { type: String, enum: ['credit', 'debit'], required: true },
    amount: { type: Number, required: true, min: 0.01 },
    // The related request or payment (req 89)
    reference: { type: String, trim: true, required: true },
    balanceAfter: { type: Number, required: true, min: 0 },
  },
  // A transaction never changes after it's created, so no updatedAt
  { timestamps: { createdAt: true, updatedAt: false } }
);

walletTransactionSchema.index({ studentId: 1, createdAt: -1 });

const WalletTransaction = mongoose.model('WalletTransaction', walletTransactionSchema);

export default WalletTransaction;
import mongoose from 'mongoose';

// One document per password-reset attempt (Req 2). Only hashes are stored, never the
// code or the reset token. Flow: code sent -> code verified (resetTokenHash set) -> used.
const passwordResetSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    verifiedAt: { type: Date, default: null },
    resetTokenHash: { type: String, default: null, index: true },
    usedAt: { type: Date, default: null },
    // Deadline for the current step (entering the code, then setting the new password).
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// MongoDB deletes the record once it expires.
passwordResetSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const PasswordReset = mongoose.model('PasswordReset', passwordResetSchema);

export default PasswordReset;

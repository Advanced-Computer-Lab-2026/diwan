import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@(student\.)?guc\.edu\.eg$/, 'Email must be a GUC email'],
    },
    passwordHash: { type: String, required: true, select: false },
    isActive: { type: Boolean, default: true },
    // Store the OTP hashed, never in plain text
    resetOtp: { type: String, select: false },
    resetOtpExpiry: { type: Date, select: false },
  },
  {
    discriminatorKey: 'role',
    collection: 'users',
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

const User = mongoose.model('User', userSchema);

export default User;
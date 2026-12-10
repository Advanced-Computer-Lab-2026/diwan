import mongoose from 'mongoose';

const instructorSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@guc\.edu\.eg$/, 'Instructor email must be a GUC staff email'],
    },
    // Sprint 3: shown to students with the email, e.g. "C7.214"
    office: { type: String, trim: true, maxlength: 100, default: '' },
  },
  { timestamps: true }
);

const Instructor = mongoose.model('Instructor', instructorSchema);

export default Instructor;
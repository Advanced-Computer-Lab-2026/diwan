import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import {
  ROLES,
  STAFF_ROLES,
  STUDENT_TYPES,
  MAJORS,
  ACADEMIC_STANDINGS,
  ADVISING_REASONS,
  GPA_RANGE,
  STAFF_EMAIL_PATTERN,
  STUDENT_EMAIL_PATTERN,
  STUDENT_ID_PATTERN,
} from '../config/constants.js';

const SALT_ROUNDS = 10;

// Present only on users whose role is "student".
const studentSchema = new mongoose.Schema(
  {
    studentId: {
      type: String,
      required: true,
      trim: true,
      match: [STUDENT_ID_PATTERN, 'Student ID must use the XX-XXXXX format, e.g. 64-12345'],
    },
    studentType: { type: String, enum: Object.values(STUDENT_TYPES), required: true },
    major: { type: String, enum: MAJORS, required: true },
    currentSemester: { type: Number, required: true, min: 1 },
    academicStanding: {
      type: String,
      enum: Object.values(ACADEMIC_STANDINGS),
      default: ACADEMIC_STANDINGS.GOOD,
    },
    gpa: { type: Number, min: GPA_RANGE.MIN, max: GPA_RANGE.MAX },
    completedHours: { type: Number, min: 0, default: 0 },
    assignedAdvisor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    advisingReason: { type: String, enum: Object.values(ADVISING_REASONS) },
  },
  { _id: false },
);

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    password: { type: String, required: true, minlength: 8, select: false },
    role: { type: String, enum: Object.values(ROLES), required: true },
    // Deactivation blocks login but keeps all academic, scheduling and audit history.
    isActive: { type: Boolean, default: true },
    // Advisors only: whether the Coordinator has added them to the advising system.
    isAdvisingMember: { type: Boolean, default: false },
    student: { type: studentSchema, default: undefined },
    passwordChangedAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform: (doc, ret) => {
        delete ret.password;
        return ret;
      },
    },
  },
);

userSchema.index(
  { 'student.studentId': 1 },
  { unique: true, partialFilterExpression: { 'student.studentId': { $exists: true } } },
);
userSchema.index({ role: 1, isActive: 1 });
userSchema.index({ 'student.assignedAdvisor': 1 });

// The hooks below run on create() and save() only. Update queries (updateOne,
// findByIdAndUpdate) skip them, so always change email, role or password via save().

// Staff use @guc.edu.eg and students use @student.guc.edu.eg; only students have student details.
userSchema.pre('validate', function validateRoleShape() {
  if (this.role === ROLES.STUDENT) {
    if (!STUDENT_EMAIL_PATTERN.test(this.email)) {
      this.invalidate('email', 'Student emails must end in @student.guc.edu.eg');
    }
    if (!this.student) {
      this.invalidate('student', 'Student details are required for student accounts');
    }
  } else if (STAFF_ROLES.includes(this.role)) {
    if (!STAFF_EMAIL_PATTERN.test(this.email)) {
      this.invalidate('email', 'Staff emails must end in @guc.edu.eg');
    }
    if (this.student) {
      this.invalidate('student', 'Only student accounts can have student details');
    }
  }
});

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, SALT_ROUNDS);
  if (!this.isNew) this.passwordChangedAt = new Date();
});

// Requires the document to be loaded with .select('+password').
userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

const User = mongoose.model('User', userSchema);

export default User;

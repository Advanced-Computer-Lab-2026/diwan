import mongoose from 'mongoose';
import User from './user.js';

const { ObjectId } = mongoose.Schema.Types;

const studentSchema = new mongoose.Schema({
  // sparse: other roles have no studentId, so the unique index skips them
  studentId: {
    type: String,
    required: true,
    unique: true,
    sparse: true,
    trim: true,
    match: [/^\d+-\d+$/, 'Student ID must look like 64-12345'],
  },
  studentType: { type: String, enum: ['Normal', 'Advising'], required: true },
  // Not required: an undeclared major is itself an advising reason
  major: { type: String, enum: ['CS', 'DMET'], default: null },
  currentSemester: { type: Number, required: true, min: 1 },
  // GUC scale: 0.7 is the best grade, 5.0 the worst
  gpa: { type: Number, min: 0.7, max: 5.0, default: null },
  completedHours: { type: Number, default: 0, min: 0 },

  // Advising students
  advisingReasons: [
    {
      type: String,
      enum: ['probation', 'failedCourses', 'unattendedCourses', 'undeclaredMajor', 'transfer'],
    },
  ],
  advisorId: { type: ObjectId, ref: 'Advisor', default: null },
  assignedBy: { type: ObjectId, ref: 'Coordinator', default: null },
    // Req 14: every assignment is kept, the newest is also in advisorId
  advisorHistory: [
    {
      _id: false,
      advisorId: { type: ObjectId, ref: 'Advisor', required: true },
      assignedBy: { type: ObjectId, ref: 'Coordinator', required: true },
      assignedAt: { type: Date, default: Date.now },
    },
  ],
  // Only change this with $inc so concurrent payments can't corrupt it
  walletBalance: { type: Number, default: 0, min: 0 },

  // Normal students
  scheduleTemplateId: { type: ObjectId, ref: 'ScheduleTemplate', default: null },
});

// Probation is GPA 3.70 or above (req 59)
studentSchema.virtual('academicStanding').get(function () {
  return this.gpa != null && this.gpa >= 3.7 ? 'Probation' : 'Good';
});

const Student = User.discriminator('Student', studentSchema, 'student');

export default Student;
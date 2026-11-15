import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const MANDATORY_COURSE_REMOVAL_STATUSES = ['Pending', 'Approved', 'Rejected'];
export const MANDATORY_COURSE_REMOVAL_REASONS = [
  'First-makeup eligibility',
  'Second-makeup eligibility',
  'Completed more than 157 hours',
  'Restricted course pair',
];

// Req 64: an Advisor asks to remove one mandatory course from a student's list for a term
const mandatoryCourseRemovalSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    courseId: { type: ObjectId, ref: 'Course', required: true },
    requestedBy: { type: ObjectId, ref: 'Advisor', required: true },
    reason: { type: String, enum: MANDATORY_COURSE_REMOVAL_REASONS, required: true },
    note: { type: String, trim: true, maxlength: 500, required: true },
    status: { type: String, enum: MANDATORY_COURSE_REMOVAL_STATUSES, default: 'Pending' },
    // Req 69: set when the Coordinator decides
    decidedBy: { type: ObjectId, ref: 'Coordinator', default: null },
    decidedAt: { type: Date, default: null },
    responseNote: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true },
);

// One open or approved request per student, course and term
mandatoryCourseRemovalSchema.index(
  { studentId: 1, termId: 1, courseId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ['Pending', 'Approved'] } } },
);
mandatoryCourseRemovalSchema.index({ status: 1, createdAt: -1 });
mandatoryCourseRemovalSchema.index({ requestedBy: 1, createdAt: -1 });

const MandatoryCourseRemoval = mongoose.model('MandatoryCourseRemoval', mandatoryCourseRemovalSchema);

export default MandatoryCourseRemoval;

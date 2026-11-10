import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const EXIT_EXAM_REQUEST_STATUSES = ['Pending'];

// Req 108: an Advisor asks for an exit exam for a student's one remaining failed course
const exitExamRequestSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    courseId: { type: ObjectId, ref: 'Course', required: true },
    requestedBy: { type: ObjectId, ref: 'Advisor', required: true },
    // Req 108: why the course cannot be placed in the next Winter, Spring or Summer term
    reason: { type: String, trim: true, maxlength: 500, required: true },
    status: { type: String, enum: EXIT_EXAM_REQUEST_STATUSES, default: 'Pending' },
  },
  { timestamps: true },
);

// Req 108: one pending request per student, so two clicks cannot create two
exitExamRequestSchema.index({ studentId: 1 }, { unique: true, partialFilterExpression: { status: 'Pending' } });

const ExitExamRequest = mongoose.model('ExitExamRequest', exitExamRequestSchema);

export default ExitExamRequest;
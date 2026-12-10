import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const ADVISING_FEEDBACK_RATINGS = [1, 2, 3, 4, 5];

// Sprint 3: an advising student rates the advising behind one processed schedule
const advisingFeedbackSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    // The advisor assigned when the student first rated; a later reassignment never moves it
    advisorId: { type: ObjectId, ref: 'Advisor', required: true },
    rating: { type: Number, enum: ADVISING_FEEDBACK_RATINGS, required: true },
    comment: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true },
);

// One rating per student per term
advisingFeedbackSchema.index({ studentId: 1, termId: 1 }, { unique: true });
advisingFeedbackSchema.index({ advisorId: 1, termId: 1, updatedAt: -1 });

const AdvisingFeedback = mongoose.model('AdvisingFeedback', advisingFeedbackSchema);

export default AdvisingFeedback;

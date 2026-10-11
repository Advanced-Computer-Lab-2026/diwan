import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const workflowEventSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true, index: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true, index: true },
    scope: {
      type: String,
      enum: [
        'swap',
        'changeRequest',
        'approval',
        'paymentChoice',
        'studentReview',
        'scheduleLifecycle',
        'validation',
      ],
      required: true,
    },
    // Request scopes use their request ID to keep separate requests independent.
    referenceId: { type: String, trim: true, default: null },
    state: {
      type: String,
      enum: [
        'Open',
        'Completed',
        'Withdrawn',
        'Expired',
        'Pending',
        'Resolved',
        'Awaiting Payment Choice',
        'Deferred to Next Installment',
        'Reviewed',
        'Not Reviewed',
        'Reopened',
        'Valid',
        'Invalid',
      ],
      required: true,
    },
  },
  { timestamps: true },
);

workflowEventSchema.index({ studentId: 1, termId: 1, scope: 1, createdAt: -1 });

workflowEventSchema.pre('validate', function validateWorkflowEvent() {
  const requestScopes = ['swap', 'changeRequest', 'approval', 'paymentChoice'];
  if (requestScopes.includes(this.scope) && !this.referenceId) {
    this.invalidate('referenceId', 'Request workflow events need a request ID');
  }
});

const StudentWorkflowEvent = mongoose.model('StudentWorkflowEvent', workflowEventSchema);

export default StudentWorkflowEvent;

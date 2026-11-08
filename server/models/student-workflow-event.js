import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const SCOPES = ['swap', 'changeRequest', 'approval', 'paymentChoice', 'validation', 'scheduleLifecycle'];
const STATES = [
  'Open',
  'Completed',
  'Withdrawn',
  'Expired',
  'Pending',
  'Resolved',
  'Awaiting Payment Choice',
  'Deferred to Next Installment',
  'Valid',
  'Invalid',
  'Reopened',
];

const studentWorkflowEventSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    scope: { type: String, enum: SCOPES, required: true },
    state: { type: String, enum: STATES, required: true },
    referenceId: { type: String, default: null },
  },
  { timestamps: true },
);

studentWorkflowEventSchema.index({ studentId: 1, termId: 1, createdAt: -1 });
studentWorkflowEventSchema.index({ scope: 1, referenceId: 1, createdAt: -1 });

const StudentWorkflowEvent = mongoose.model('StudentWorkflowEvent', studentWorkflowEventSchema);

export default StudentWorkflowEvent;

import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// One document per period an advisor was assigned to an advising student (req 14).
// Reassignment ends the open period and starts a new one, so the advisor history is kept.
// The student's current advisor is also stored on the user (student.assignedAdvisor) for fast reads.
const advisorAssignmentSchema = new mongoose.Schema(
  {
    student: { type: ObjectId, ref: 'User', required: true },
    advisor: { type: ObjectId, ref: 'User', required: true },
    assignedBy: { type: ObjectId, ref: 'User', default: null },
    assignedAt: { type: Date, required: true, default: Date.now },
    endedAt: { type: Date, default: null },
    endedBy: { type: ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

advisorAssignmentSchema.index({ student: 1, assignedAt: -1 });
advisorAssignmentSchema.index({ advisor: 1, endedAt: 1 });

const AdvisorAssignment = mongoose.model('AdvisorAssignment', advisorAssignmentSchema);

export default AdvisorAssignment;

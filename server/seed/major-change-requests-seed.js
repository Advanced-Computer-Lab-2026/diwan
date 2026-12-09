import MajorChangeRequest from '../models/major-change-request.js';
import Student from '../models/student.js';
import { majorChangeRequests } from './data/major-change-requests.js';

const DAY = 86400000;

// Sprint 3: sample major-change requests. Returns a one-line summary for the seed log.
export const seedMajorChangeRequests = async ({ coordinatorId }) => {
  const docs = [];
  for (const { studentId, daysAgo, ...request } of majorChangeRequests) {
    const student = await Student.findOne({ studentId }).select('major').lean();
    if (!student) throw new Error(`Major-change requests: no student with ID ${studentId}`);
    // Keep the demo consistent with the student's stored major
    const expected = request.status === 'Approved' ? request.toMajor : request.fromMajor;
    if ((student.major ?? null) !== expected) throw new Error(`Major-change requests: ${studentId} is not in ${expected ?? 'no major'}`);
    const decided = ['Approved', 'Rejected'].includes(request.status);
    const createdAt = new Date(Date.now() - daysAgo * DAY);
    const decidedAt = decided ? new Date(createdAt.getTime() + 2 * DAY) : null;
    docs.push({
      ...request, studentId: student._id, decidedBy: decided ? coordinatorId : null, decidedAt,
      createdAt, updatedAt: decidedAt ?? createdAt,
    });
  }
  await MajorChangeRequest.insertMany(docs, { timestamps: false });
  return `Seeded ${docs.length} major-change requests`;
};

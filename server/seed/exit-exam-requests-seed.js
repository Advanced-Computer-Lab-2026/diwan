import Course from '../models/course.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import Student from '../models/student.js';
import { exitExamRequests } from './data/exit-exam-requests.js';

// Req 108-109: sample exit-exam requests. Returns a one-line summary for the seed log.
export const seedExitExamRequests = async ({ coordinatorId }) => {
  for (const { studentId, courseCode, reason, status, responseNote = '' } of exitExamRequests) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('advisorId').lean();
    if (!student?.advisorId) throw new Error(`Exit-exam requests: no assigned advising student ${studentId}`);
    const course = await Course.findOne({ code: courseCode }).select('_id').lean();
    if (!course) throw new Error(`Exit-exam requests: no course ${courseCode}`);
    const decided = status !== 'Pending';
    const createdAt = new Date(Date.now() - 12 * 86400000);
    const decidedAt = decided ? new Date(Date.now() - 10 * 86400000) : null;
    await ExitExamRequest.insertMany([{
      studentId: student._id, courseId: course._id, requestedBy: student.advisorId, reason, status, responseNote,
      decidedBy: decided ? coordinatorId : null, decidedAt, createdAt, updatedAt: decidedAt ?? createdAt,
    }], { timestamps: false });
  }
  return `Seeded ${exitExamRequests.length} exit-exam requests`;
};

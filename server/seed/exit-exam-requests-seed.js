import Course from '../models/course.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import Student from '../models/student.js';
import { exitExamRequests } from './data/exit-exam-requests.js';

// Req 108: sample exit-exam requests. Returns a one-line summary for the seed log.
export const seedExitExamRequests = async () => {
  for (const { studentId, courseCode, reason } of exitExamRequests) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('advisorId').lean();
    if (!student?.advisorId) throw new Error(`Exit-exam requests: no assigned advising student ${studentId}`);
    const course = await Course.findOne({ code: courseCode }).select('_id').lean();
    if (!course) throw new Error(`Exit-exam requests: no course ${courseCode}`);
    await ExitExamRequest.create({ studentId: student._id, courseId: course._id, requestedBy: student.advisorId, reason });
  }
  return `Seeded ${exitExamRequests.length} exit-exam request`;
};

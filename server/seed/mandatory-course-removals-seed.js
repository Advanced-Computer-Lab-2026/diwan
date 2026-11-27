import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import Student from '../models/student.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import { mandatoryCourseRemovals } from './data/mandatory-course-removals.js';

// Req 64-69: sample requests in the term open for advising. Returns a one-line summary for the seed log.
export const seedMandatoryCourseRemovals = async ({ coordinatorId }) => {
  const term = await AcademicTerm.findOne({ season: 'Spring' }).sort({ termStart: -1 }).lean();
  if (!term) throw new Error('Mandatory-course removals: no Spring term');

  for (const { studentId, courseCode, status, responseNote = '', ...request } of mandatoryCourseRemovals) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('advisorId').lean();
    if (!student?.advisorId) throw new Error(`Mandatory-course removals: no assigned advising student ${studentId}`);
    const course = await Course.findOne({ code: courseCode }).select('_id').lean();
    if (!course) throw new Error(`Mandatory-course removals: no course ${courseCode}`);
    const decided = status !== 'Pending';
    const createdAt = new Date(Date.now() - (decided ? 10 : 1) * 86400000);
    const decidedAt = decided ? new Date(createdAt.getTime() + 3600000) : null;
    const [removal] = await MandatoryCourseRemoval.insertMany([{
      ...request,
      status,
      responseNote,
      studentId: student._id,
      termId: term._id,
      courseId: course._id,
      requestedBy: student.advisorId,
      decidedBy: decided ? coordinatorId : null,
      createdAt, updatedAt: decidedAt ?? createdAt, decidedAt,
    }], { timestamps: false });
    await StudentWorkflowEvent.create({
      studentId: student._id, termId: term._id, scope: 'approval', referenceId: String(removal._id), state: decided ? 'Resolved' : 'Pending', createdAt: decidedAt ?? createdAt,
    });
  }
  return `Seeded ${mandatoryCourseRemovals.length} mandatory-course removal requests`;
};

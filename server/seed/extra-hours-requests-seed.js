import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import Student from '../models/student.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import { pricePerHour } from '../utils/extra-hours-pricing.js';
import { extraHoursRequests } from './data/extra-hours-requests.js';

// Req 83-87, 95-96: sample requests in the term open for advising. Returns a one-line summary for the seed log.
export const seedExtraHoursRequests = async ({ coordinatorId }) => {
  const term = await AcademicTerm.findOne({ season: 'Spring' }).sort({ termStart: -1 }).lean();
  if (!term) throw new Error('Extra-hours requests: no Spring term');

  for (const { studentId, courseCode, courseCodes = [courseCode], note, status, responseNote = '' } of extraHoursRequests) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('advisorId').lean();
    if (!student?.advisorId) throw new Error(`Extra-hours requests: no assigned advising student ${studentId}`);
    const courses = [];
    for (const code of courseCodes) {
      const course = await Course.findOne({ code }).select('creditHours').lean();
      if (!course) throw new Error(`Extra-hours requests: no course ${code}`);
      const isRepeated = Boolean(await AcademicRecord.exists({
        studentId: student._id, courseId: course._id, result: { $in: ['failed', 'unattended'] },
      }));
      courses.push({ courseId: course._id, creditHours: course.creditHours, isRepeated, pricePerHour: pricePerHour(isRepeated) });
    }
    const decided = ['Approved', 'Rejected'].includes(status);
    const submittedAt = new Date(Date.now() - (status === 'Pending' ? 1 : 23) * 86400000);
    const resolvedAt = new Date(submittedAt.getTime() + 3600000);
    const updatedAt = status === 'Pending' ? submittedAt : resolvedAt;
    const history = [
      { status: 'Pending', actor: student.advisorId, note, at: submittedAt },
      ...(status === 'Withdrawn' ? [{ status, actor: student.advisorId, at: resolvedAt }] : []),
      ...(decided ? [{ status, actor: coordinatorId, note: responseNote, at: resolvedAt }] : []),
      ...(status === 'Approved' ? [{ status: 'Awaiting Payment Choice', at: resolvedAt }] : []),
    ];
    const [request] = await ExtraHoursRequest.insertMany([{
      studentId: student._id,
      termId: term._id,
      requestedBy: student.advisorId,
      courses,
      note,
      status,
      responseNote,
      decidedBy: decided ? coordinatorId : null,
      decidedAt: decided ? resolvedAt : null, createdAt: submittedAt, updatedAt,
      settlementStatus: status === 'Approved' ? 'Awaiting Payment Choice' : null,
      history,
    }], { timestamps: false });
    const base = { studentId: student._id, termId: term._id, referenceId: String(request._id) };
    await StudentWorkflowEvent.create({ ...base, scope: 'approval', state: 'Pending', createdAt: submittedAt });
    if (status !== 'Pending') await StudentWorkflowEvent.create({ ...base, scope: 'approval', state: 'Resolved', createdAt: resolvedAt });
    if (status === 'Approved') await StudentWorkflowEvent.create({ ...base, scope: 'paymentChoice', state: 'Awaiting Payment Choice', createdAt: resolvedAt });
  }
  return `Seeded ${extraHoursRequests.length} extra-hours requests`;
};

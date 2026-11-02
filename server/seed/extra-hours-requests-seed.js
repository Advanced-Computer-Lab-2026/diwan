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

  for (const { studentId, courseCode, note, status, responseNote = '' } of extraHoursRequests) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).select('advisorId').lean();
    if (!student?.advisorId) throw new Error(`Extra-hours requests: no assigned advising student ${studentId}`);
    const course = await Course.findOne({ code: courseCode }).select('creditHours').lean();
    if (!course) throw new Error(`Extra-hours requests: no course ${courseCode}`);
    const isRepeated = Boolean(await AcademicRecord.exists({ studentId: student._id, courseId: course._id, result: { $in: ['failed', 'unattended'] } }));
    const decided = ['Approved', 'Rejected'].includes(status);
    const history = [
      { status: 'Pending', actor: student.advisorId, note },
      ...(status === 'Withdrawn' ? [{ status, actor: student.advisorId }] : []),
      ...(decided ? [{ status, actor: coordinatorId, note: responseNote }] : []),
      ...(status === 'Approved' ? [{ status: 'Awaiting Payment Choice' }] : []),
    ];
    const request = await ExtraHoursRequest.create({
      studentId: student._id,
      termId: term._id,
      requestedBy: student.advisorId,
      courses: [{ courseId: course._id, creditHours: course.creditHours, isRepeated, pricePerHour: pricePerHour(isRepeated) }],
      note,
      status,
      responseNote,
      decidedBy: decided ? coordinatorId : null,
      decidedAt: decided ? new Date() : null,
      settlementStatus: status === 'Approved' ? 'Awaiting Payment Choice' : null,
      history,
    });
    const base = { studentId: student._id, termId: term._id, referenceId: String(request._id) };
    await StudentWorkflowEvent.create({ ...base, scope: 'approval', state: status === 'Pending' ? 'Pending' : 'Resolved' });
    if (status === 'Approved') await StudentWorkflowEvent.create({ ...base, scope: 'paymentChoice', state: 'Awaiting Payment Choice' });
  }
  return `Seeded ${extraHoursRequests.length} extra-hours requests`;
};

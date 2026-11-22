import AcademicTerm from '../models/academic-term.js';
import GraduationPlan from '../models/graduation-plan.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import Student from '../models/student.js';
import { buildAcademicHistory } from '../utils/academic-history.js';
import { nextTerms } from '../utils/exit-exam.js';
import { graduationPlans } from './data/graduation-plans.js';

// Req 103-114: sample graduation plans. Returns a one-line summary for the seed log.
// Each remaining course goes to the first next term in one of its offering seasons.
export const seedGraduationPlans = async ({ coordinatorId }) => {
  const terms = nextTerms(await AcademicTerm.find().select('season academicYear termStart').lean());
  for (const { studentId, status, returned = false, responseNote = '' } of graduationPlans) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).lean();
    if (!student?.advisorId) throw new Error(`Graduation plans: no assigned advising student ${studentId}`);
    const { remaining } = await buildAcademicHistory(student);
    const exitExam = await ExitExamRequest.findOne({ studentId: student._id, status: 'Approved' }).select('courseId').lean();
    const entries = remaining.filter((course) => String(course.id) !== String(exitExam?.courseId)).flatMap((course) => {
      const term = terms.find(({ season }) => course.offeringSeasons.includes(season));
      return term ? [{ courseId: course.id, termId: term._id }] : [];
    });
    const submittedAt = status !== 'Draft' || returned ? new Date() : null;
    const decided = status === 'Accepted' || returned;
    const history = [
      ...(submittedAt ? [{ action: 'Submitted', actor: student.advisorId, at: submittedAt }] : []),
      ...(decided ? [{ action: returned ? 'Rejected' : 'Accepted', actor: coordinatorId, note: responseNote, at: new Date() }] : []),
    ];
    await GraduationPlan.create({
      studentId: student._id, createdBy: student.advisorId, entries, status, submittedAt, history, responseNote,
      decidedBy: decided ? coordinatorId : null, decidedAt: decided ? new Date() : null,
    });
  }
  return `Seeded ${graduationPlans.length} graduation plans`;
};

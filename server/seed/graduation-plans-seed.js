import AcademicTerm from '../models/academic-term.js';
import Advisor from '../models/advisor.js';
import GraduationPlan from '../models/graduation-plan.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import Student from '../models/student.js';
import { buildAcademicHistory } from '../utils/academic-history.js';
import { getAllowance } from '../utils/credit-hours.js';
import { nextTerms } from '../utils/exit-exam.js';
import { planIssues } from '../utils/graduation-plan.js';
import { graduationPlans } from './data/graduation-plans.js';

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (n) => new Date(Date.now() - n * DAY);
const idOf = (value) => String(value?._id ?? value?.id ?? value);

// Places each remaining course in the earliest next term that offers its season, comes after its
// remaining prerequisites and still has room under the allowance. A course that fits nowhere goes to
// its first season term anyway, so a draft still lists it (planIssues then reports the problem).
const placeCourses = (remaining, terms, limit) => {
  const ordered = [...terms].sort((left, right) => new Date(left.termStart) - new Date(right.termStart));
  const remainingIds = new Set(remaining.map(idOf));
  const position = new Map();
  const hours = new Map(ordered.map((term) => [idOf(term), 0]));
  const pending = [...remaining];
  const entries = [];
  while (pending.length) {
    // Next course whose remaining prerequisites are all placed
    const index = pending.findIndex((course) => (course.prerequisites ?? [])
      .every((prerequisite) => !remainingIds.has(idOf(prerequisite)) || position.has(idOf(prerequisite))));
    const [course] = pending.splice(index === -1 ? 0 : index, 1);
    const after = Math.max(-1, ...(course.prerequisites ?? []).map((prerequisite) => position.get(idOf(prerequisite)) ?? -1));
    const seasonal = ordered.map((term, at) => ({ term, at })).filter(({ term }) => course.offeringSeasons.includes(term.season));
    const fit = seasonal.find(({ term, at }) => at > after && (limit == null || hours.get(idOf(term)) + course.creditHours <= limit))
      ?? seasonal.find(({ at }) => at > after) ?? seasonal[0];
    if (!fit) continue;
    position.set(idOf(course), fit.at);
    hours.set(idOf(fit.term), hours.get(idOf(fit.term)) + course.creditHours);
    entries.push({ courseId: course.id, termId: fit.term._id });
  }
  return entries;
};

// Req 103-114: sample graduation plans. Returns a one-line summary for the seed log.
// createdByEmail: optional; used when the draft's creator is not the student's current Advisor
// (reassignment handoff, reqs 14 and 106).
export const seedGraduationPlans = async ({ coordinatorId }) => {
  const terms = nextTerms(await AcademicTerm.find().select('season academicYear termStart').lean());
  const notAcceptable = [];
  for (const {
    studentId, status, returned = false, responseNote = '', submittedDaysAgo = 1, decidedDaysAgo = 0,
    createdByEmail = null, unplacedCourseCode = null, readyForSubmission = false,
  } of graduationPlans) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' }).lean();
    if (!student?.advisorId && !createdByEmail) {
      throw new Error(`Graduation plans: no assigned advising student ${studentId}`);
    }
    const creator = createdByEmail
      ? await Advisor.findOne({ email: createdByEmail }).select('_id').lean()
      : null;
    if (createdByEmail && !creator) throw new Error(`Graduation plans: no advisor ${createdByEmail}`);
    const createdBy = creator?._id ?? student.advisorId;
    const { remaining } = await buildAcademicHistory(student);
    const exitExam = await ExitExamRequest.findOne({ studentId: student._id, status: 'Approved' }).select('courseId').lean();
    const exitExamCourseId = exitExam && remaining.some((course) => idOf(course) === idOf(exitExam.courseId)) ? idOf(exitExam.courseId) : null;
    const allowance = getAllowance(student);
    const planned = remaining.filter((course) => idOf(course) !== exitExamCourseId && course.code !== unplacedCourseCode);
    const entries = placeCourses(planned, terms, allowance);
    if (status !== 'Draft' || readyForSubmission) {
      const limits = Object.fromEntries(terms.map((term) => [idOf(term), allowance]));
      if (planIssues({ remaining, terms, entries, limits, exitExamCourseId }).length) notAcceptable.push(studentId);
    }
    const submittedAt = status !== 'Draft' || returned ? daysAgo(submittedDaysAgo) : null;
    const decided = status === 'Accepted' || returned;
    // Decision is after submit, never the same instant (history "When" must read as a real review)
    const decidedAt = decided ? daysAgo(Math.min(decidedDaysAgo, Math.max(submittedDaysAgo - 1, 0))) : null;
    const history = [
      ...(submittedAt ? [{ action: 'Submitted', actor: createdBy, at: submittedAt }] : []),
      ...(decided ? [{ action: returned ? 'Rejected' : 'Accepted', actor: coordinatorId, note: responseNote, at: decidedAt }] : []),
    ];
    await GraduationPlan.insertMany([{
      studentId: student._id, createdBy, entries, status, submittedAt, history, responseNote,
      createdAt: daysAgo(submittedDaysAgo + 1), updatedAt: decidedAt ?? submittedAt ?? new Date(),
      decidedBy: decided ? coordinatorId : null, decidedAt,
    }], { timestamps: false });
  }
  if (notAcceptable.length) {
    throw new Error(`Graduation plans: submitted plans fail the Accept rules: ${notAcceptable.join(', ')}`);
  }
  return `Seeded ${graduationPlans.length} graduation plans`;
};

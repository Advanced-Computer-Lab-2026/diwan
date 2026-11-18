import AcademicRecord from '../models/academic-record.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import { candidateDto, mandatoryCandidates } from './mandatory-courses.js';

// Req 69: the courses an approved removal takes off this student's mandatory list for this term
export const loadRemovedCourseIds = async (studentId, term) => {
  if (!term) return [];
  const ids = await MandatoryCourseRemoval.find({ studentId, termId: term._id, status: 'Approved' }).distinct('courseId');
  return ids.map(String);
};

// Req 61, 69: failed and unattended courses, unless an approved removal applies
export const loadMandatoryCourses = async (student, term) => {
  const records = await AcademicRecord.find({ studentId: student._id })
    .populate('courseId', 'code name creditHours studyPlan')
    .lean();
  const removedIds = await loadRemovedCourseIds(student._id, term);
  return mandatoryCandidates(records.filter((record) => record.courseId))
    .map((record) => candidateDto(record, student.major))
    .filter(({ course }) => !removedIds.includes(course.id))
    .sort((left, right) => left.course.code.localeCompare(right.course.code));
};

// Req 64: returns why this reason cannot apply to the student, or null when it can.
// Everyone gets a first makeup; the restricted-pair reason is for the Coordinator to judge from the note.
export const removalReasonIssue = ({ reason, completedHours, failedCourseCount }) => {
  if (reason === 'Completed more than 157 hours' && !(completedHours > 157)) {
    return 'This student has not completed more than 157 hours';
  }
  if (reason === 'Second-makeup eligibility' && ![1, 2].includes(failedCourseCount)) {
    return 'A second makeup is available only with one or two failed courses';
  }
  return null;
};

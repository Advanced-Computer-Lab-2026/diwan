// Req 64-69: one request in every status
export const mandatoryCourseRemovals = [
  { studentId: '64-11872', courseCode: 'MATH 301', reason: 'Second-makeup eligibility', note: 'The student has two failed courses and is eligible for a second makeup.', status: 'Pending' },
  { studentId: '61-13390', courseCode: 'CSEN 301', reason: 'Completed more than 157 hours', note: 'The student has completed 158 hours, so this course can be deferred.', status: 'Approved', responseNote: 'Deferral approved.' },
  { studentId: '61-10561', courseCode: 'CSEN 401', reason: 'Restricted course pair', note: 'This course cannot be taken with a restricted pair this term.', status: 'Rejected', responseNote: 'This pair is allowed, so the course stays mandatory.' },
];

// Req 83-87, 95-96: one request in every status this feature sets. The payment feature adds the others.
export const extraHoursRequests = [
  { studentId: '64-14421', courseCode: 'CSEN 401', note: 'The student needs this course to stay on track.', status: 'Pending' },
  { studentId: '61-13390', courseCode: 'CSEN 401', note: 'The student has room for one more course.', status: 'Approved', responseNote: 'Eligibility and cost confirmed.' },
  { studentId: '64-11872', courseCode: 'CSEN 401', note: 'The student asked for a heavier term.', status: 'Rejected', responseNote: 'The student should clear the failed courses first.' },
  { studentId: '67-12045', courseCode: 'CSEN 401', note: 'The student changed their mind.', status: 'Withdrawn' },
];

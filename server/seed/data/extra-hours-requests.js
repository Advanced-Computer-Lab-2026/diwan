// Req 83-87, 95-96: one request in every status this feature sets. The payment feature adds the others.
// Nour (Rania) has Pending + Withdrawn + Rejected so her advisor list is complete without switching accounts.
export const extraHoursRequests = [
  { studentId: '58-18101', courseCodes: ['CSEN 401', 'MNGT 601'], note: 'Repeat Computer Programming and take Introduction to Management.', status: 'Pending' },
  { studentId: '64-14421', courseCode: 'MNGT 601', note: 'The student needs this course to stay on track.', status: 'Pending' },
  { studentId: '61-13390', courseCode: 'CSEN 401', note: 'The student has room for one more course.', status: 'Approved', responseNote: 'Eligibility and cost confirmed.' },
  { studentId: '64-11872', courseCode: 'CSEN 401', note: 'The student asked for a heavier term.', status: 'Rejected', responseNote: 'The student should clear the failed courses first.' },
  { studentId: '64-11872', courseCode: 'MNGT 601', note: 'Introduction to Management fits the remaining allowance.', status: 'Pending' },
  { studentId: '64-11872', courseCode: 'ELCT 401', note: 'The student changed their mind about Electric Circuits II.', status: 'Withdrawn' },
  { studentId: '67-12045', courseCode: 'CSEN 401', note: 'The student changed their mind.', status: 'Withdrawn' },
];

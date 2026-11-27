// Req 83-87, 95-96: one request in every status this feature sets. The payment feature adds the others.
// Nour (Rania) has Pending + Withdrawn + Rejected so her advisor list is complete without switching accounts.
export const extraHoursRequests = [
  { studentId: '58-18101', courseCodes: ['CSEN 401', 'MNGT 601'], note: 'Repeat Computer Programming and take Introduction to Management.', status: 'Pending' },
  { studentId: '64-14421', courseCode: 'MNGT 601', note: 'The student needs this course to stay on track.', status: 'Pending' },
  { studentId: '61-13390', courseCode: 'CSEN 401', note: 'The student has room for one more course.', status: 'Approved', responseNote: 'Eligibility and cost confirmed.' },
  { studentId: '64-11872', season: 'Winter', courseCode: 'PHYSp 301', note: 'The student asked for a heavier term.', status: 'Rejected', responseNote: 'The student should clear the failed courses first.' },
  { studentId: '64-11872', season: 'Winter', courseCode: 'CPS 402', note: 'Communication and Presentation Skills fits the remaining allowance.', status: 'Pending' },
  { studentId: '64-11872', season: 'Winter', courseCode: 'AS 102', note: 'The student changed their mind about English for Academic Purposes.', status: 'Withdrawn' },
  { studentId: '58-10321', season: 'Winter', courseCode: 'CSEN 901', note: 'The student changed their mind.', status: 'Withdrawn' },
];

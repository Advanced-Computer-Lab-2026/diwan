// Req 64-69: one request in every status. Nour also has Rejected + Approved history for her advisor list.
export const mandatoryCourseRemovals = [
  // Older Rejected first so Nour's history is not only the live Pending row (First-makeup on Rania's roster)
  {
    studentId: '64-11872', season: 'Winter', courseCode: 'MATH 301', reason: 'First-makeup eligibility',
    note: 'The student asked to sit the first makeup instead of retaking Mathematics III.',
    status: 'Rejected', responseNote: 'The student already used the first makeup for this course.',
  },
  {
    studentId: '64-11872', season: 'Winter', courseCode: 'MATH 301', reason: 'Second-makeup eligibility',
    note: 'The student has two failed courses and is eligible for a second makeup.',
    status: 'Pending',
  },
  {
    studentId: '64-11872', season: 'Winter', courseCode: 'DE 303', reason: 'First-makeup eligibility',
    note: 'The student will sit the first makeup for German.',
    status: 'Approved', responseNote: 'First-makeup eligibility confirmed.',
  },
  { studentId: '61-13390', courseCode: 'DE 303', reason: 'Completed more than 157 hours', note: 'The student has completed more than 157 hours and is requesting deferral.', status: 'Approved', responseNote: 'Deferral approved.' },
  { studentId: '61-10561', courseCode: 'CSEN 401', reason: 'Restricted course pair', note: 'This course cannot be taken with a restricted pair this term.', status: 'Rejected', responseNote: 'This pair is allowed, so the course stays mandatory.' },
];

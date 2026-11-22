// Seed academic records. Course codes are resolved to ids in seed.js.
export const academicRecords = [
  // Nour: two failed courses
  { studentId: '64-11872', courseCode: 'MATH 301', academicYear: '2023/2024', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '64-11872', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },

  // Youssef: a retaken course passed later, plus one still failed
  { studentId: '61-10561', courseCode: 'CSEN 301', academicYear: '2023/2024', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '61-10561', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'passed', grade: '2.3' },
  { studentId: '61-10561', courseCode: 'CSEN 401', academicYear: '2024/2025', season: 'Spring', result: 'failed', grade: '5.0' },

  // Req 108 exit exams (all Sherif Galal's students):
  // Hussein: one failed course not offered in the next terms; his request was rejected, so a new one can be sent
  { studentId: '61-18102', courseCode: 'MATH 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  // Yara: the same, with a request already pending (seed/data/exit-exam-requests.js)
  { studentId: '58-10321', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  // Nada: the same, with an approved request
  { studentId: '58-10765', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '58-18202', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  // Tamer: two failed courses, so no exit exam
  { studentId: '58-10654', courseCode: 'MATH 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '58-10654', courseCode: 'CSEN 301', academicYear: '2023/2024', season: 'Winter', result: 'failed', grade: '5.0' },

  // Karim: unattended courses
  { studentId: '61-13390', courseCode: 'MATH 301', academicYear: '2023/2024', season: 'Winter', result: 'unattended' },
  { studentId: '61-13390', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'unattended' },

  // Mariam: one failed and one unattended course
  { studentId: '67-15563', courseCode: 'MATH 301', academicYear: '2024/2025', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '67-15563', courseCode: 'CSEN 202', academicYear: '2024/2025', season: 'Spring', result: 'unattended' },

  // Farida: unattended course
  { studentId: '61-17834', courseCode: 'CSEN 501', academicYear: '2024/2025', season: 'Winter', result: 'unattended' },

  // Abdelrahman: two failed courses
  { studentId: '58-18101', courseCode: 'CSEN 301', academicYear: '2023/2024', season: 'Winter', result: 'failed', grade: '5.0' },
  { studentId: '58-18101', courseCode: 'CSEN 401', academicYear: '2024/2025', season: 'Spring', result: 'failed', grade: '5.0' },

  // Omar: passed history and one current course, so no candidates
  { studentId: '64-10234', courseCode: 'CSEN 301', academicYear: '2023/2024', season: 'Winter', result: 'passed', grade: '1.7' },
  { studentId: '64-10234', courseCode: 'CSEN 401', academicYear: '2024/2025', season: 'Spring', result: 'passed', grade: '2.3' },
  { studentId: '64-10234', courseCode: 'CSEN 501', academicYear: '2026/2027', season: 'Winter', result: 'current' },

  // Ahmed Makhlouf: unattended courses
  { studentId: '58-18103', courseCode: 'CSEN 301', academicYear: '2024/2025', season: 'Winter', result: 'unattended' },
  { studentId: '58-18103', courseCode: 'CSEN 401', academicYear: '2024/2025', season: 'Spring', result: 'unattended' },
];

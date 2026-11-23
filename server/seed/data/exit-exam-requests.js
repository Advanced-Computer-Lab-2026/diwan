// Req 108-109: one request in every status for Sherif Galal's students, and Rania Fouad's showcase set
export const exitExamRequests = [
  { studentId: '58-10321', courseCode: 'CSEN 301', reason: 'CSEN 301 is not offered in the next Winter, Spring or Summer term before graduation.', status: 'Pending' },
  { studentId: '58-10765', courseCode: 'CSEN 301', reason: 'CSEN 301 is not offered in any term before the student graduates.', status: 'Approved', responseNote: 'Confirmed: no offering before graduation.' },
  { studentId: '61-18102', courseCode: 'MATH 301', reason: 'MATH 301 cannot fit the remaining schedule before graduation.', status: 'Rejected', responseNote: 'The reason is not specific enough. Explain why MATH 301 cannot be placed before graduation.' },
  // Rania Fouad: Pending / Approved / Rejected under one advisor (reqs 108-109, 115)
  { studentId: '58-18201', courseCode: 'CSEN 605', reason: 'CSEN 605 is not offered in the next Winter, Spring or Summer term before graduation.', status: 'Pending' },
  { studentId: '58-18202', courseCode: 'CSEN 605', reason: 'CSEN 605 is not offered in the next Winter, Spring or Summer term before graduation.', status: 'Approved', responseNote: 'Confirmed: no offering before graduation, so the exit exam covers it.' },
  { studentId: '58-18203', courseCode: 'CSEN 703', reason: 'CSEN 703 cannot fit the remaining schedule before graduation.', status: 'Rejected', responseNote: 'The reason is not specific enough. Explain why CSEN 703 cannot be placed before graduation.' },
];

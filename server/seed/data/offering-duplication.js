// Req 24: a previous Spring term with offerings so Mona can duplicate into the current Spring.
// CSEN 401 and CSEN 403 are already offered in the current Spring (advising-schedules seed), so
// duplication copies CSEN 602 and MATH 401 and skips the other two as "Already offered".

const at = (day, startTime, endTime, room) => ({ day, startTime, endTime, room });

export const pastSpringOfferings = [
  {
    code: 'CSEN 401',
    instructorEmail: 'amr.fathy@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 4 }, { major: 'DMET', semester: 4 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Sunday', '08:15', '09:45', 'H14')] },
      { type: 'Lab', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: [at('Monday', '10:00', '11:30', 'C7.301')] },
    ],
  },
  {
    code: 'CSEN 403',
    instructorEmail: 'amr.fathy@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 4 }, { major: 'DMET', semester: 4 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Saturday', '10:00', '11:30', 'H13')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Monday', '08:15', '09:45', 'C6.201')] },
    ],
  },
  {
    code: 'CSEN 602', reviewStudentId: '61-19101',
    instructorEmail: 'hesham.kamel@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 6 }, { major: 'DMET', semester: 6 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Tuesday', '10:00', '11:30', 'H15')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Wednesday', '10:00', '11:30', 'C6.205')] },
    ],
  },
  {
    code: 'MATH 401',
    instructorEmail: 'nadia.samir@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 4 }, { major: 'DMET', semester: 4 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Thursday', '08:15', '09:45', 'H13')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Thursday', '10:00', '11:30', 'C6.210')] },
    ],
  },
];

export const pastSummerOfferings = [{
  code: 'CHEMt 102',
  instructorEmail: 'nadia.samir@guc.edu.eg',
  eligibleGroups: [{ major: 'CS', semester: 1 }, { major: 'DMET', semester: 1 }],
  slots: [
    { type: 'Lecture', groupNumber: 1, maxCapacity: 50, sessions: [at('Sunday', '08:15', '09:45', 'H13')] },
    { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: [at('Monday', '10:00', '11:30', 'C6.210')] },
  ],
}];

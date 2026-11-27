// Req 62-63: Spring offerings for advising drafts, Nour's settled extra-hours courses, and
// Dalia's bachelor-project draft (req 60).
const at = (day, startTime, endTime, room) => ({ day, startTime, endTime, room });

export const offerings = [
  {
    code: 'CSEN 401',
    instructorEmail: 'amr.fathy@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 4 }, { major: 'DMET', semester: 4 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Sunday', '08:15', '09:45', 'H14')] },
      { type: 'Lab', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: [at('Monday', '10:00', '11:30', 'C7.301')] },
    ],
  },
  // Nour's settled Spring courses (so Rania can assign groups on her draft)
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
    code: 'DMET 601',
    instructorEmail: 'rana.adly@guc.edu.eg',
    eligibleGroups: [{ major: 'DMET', semester: 6 }, { major: 'CS', semester: 6 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Tuesday', '08:15', '09:45', 'H15')] },
      { type: 'Lab', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: [at('Wednesday', '10:00', '11:30', 'C7.302')] },
    ],
  },
  {
    code: 'DMET 603',
    instructorEmail: 'hesham.kamel@guc.edu.eg',
    eligibleGroups: [{ major: 'DMET', semester: 6 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Thursday', '10:00', '11:30', 'H14')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Thursday', '13:45', '15:15', 'C6.204')] },
    ],
  },
  {
    code: 'DE 404', instructorEmail: 'amr.fathy@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 4 }, { major: 'DMET', semester: 4 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 100, sessions: [
        at('Thursday', '08:15', '09:45', 'H20'), at('Thursday', '10:00', '11:30', 'H20'),
      ] },
    ],
  },
  ...[
    ['CSIS 402', 'Wednesday', 'H21'],
    ['ELCT 401', 'Tuesday', 'H22'],
  ].map(([code, day, room]) => ({
    code, instructorEmail: 'amr.fathy@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 4 }, { major: 'DMET', semester: 4 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 100, sessions: [at(day, '08:15', '09:45', room)] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at(day, '10:00', '11:30', room)] },
      ...(code === 'ELCT 401' ? [{ type: 'Lab', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: [at(day, '11:45', '13:15', room)] }] : []),
    ],
  })),
  {
    code: 'HUMA 1001',
    instructorEmail: 'nadia.samir@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 10 }, { major: 'DMET', semester: 10 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Wednesday', '08:15', '09:45', 'H20')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Wednesday', '10:00', '11:30', 'C6.214')] },
    ],
  },
  // Bachelor companions for Dalia (req 60)
  {
    code: 'MNGT 601',
    instructorEmail: 'nadia.samir@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 6 }, { major: 'DMET', semester: 6 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Sunday', '10:00', '11:30', 'H13')] },
    ],
  },
  {
    code: 'CSEN 1001',
    instructorEmail: 'amr.fathy@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 10 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Monday', '13:45', '15:15', 'H15')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Wednesday', '13:45', '15:15', 'C6.206')] },
    ],
  },
];

export const drafts = [
  { studentId: '58-18103', courses: ['CSEN 401'] },
  // Empty drafts so extra-hours settlement (Req 91-92) has an unprocessed schedule to activate onto
  { studentId: '61-13390', courses: [] },
  { studentId: '58-10654', courses: [] },
  // Dalia: bachelor project + one humanities and one core companion (req 60)
  { studentId: '58-18204', courses: [], bachelorProject: true },
];

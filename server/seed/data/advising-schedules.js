// Req 62-63: Advising offerings, Nour's Winter groups, and
// Dalia's bachelor-project draft (req 60).
const at = (day, startTime, endTime, room) => ({ day, startTime, endTime, room });

const winterGroup = (type, sessions, lectureGroup) => ({
  type, groupNumber: 1, maxCapacity: type === 'Lecture' ? 100 : 20, sessions, ...(lectureGroup && { lectureGroup }),
});

export const offerings = [
  {
    code: 'MATH 301', season: 'Winter', instructorEmail: 'hesham.kamel@guc.edu.eg',
    slots: [
      winterGroup('Lecture', [at('Wednesday', '08:15', '09:45', 'H23'), at('Wednesday', '10:00', '11:30', 'H23')]),
      winterGroup('Tutorial', [at('Thursday', '08:15', '09:45', 'C6.223'), at('Thursday', '10:00', '11:30', 'C6.223')], 1),
    ],
  },
  ...[
    ['PHYSp 301', 'Lab', 'Tuesday'], ['CHEMp 102', 'Lab', 'Saturday'],
    ['AS 102', 'Lecture', 'Sunday'], ['CPS 402', 'Lecture', 'Thursday'],
  ].map(([code, type, day]) => ({
    code, season: 'Winter', instructorEmail: 'nadia.samir@guc.edu.eg',
    slots: [winterGroup(type, [at(day, '11:45', '13:15', type === 'Lab' ? 'C7.310' : 'H23')])],
  })),
  ...[['CHEMt 102', 'Sunday'], ['CSEN 901', 'Thursday']].map(([code, day]) => ({
    code, season: 'Winter', instructorEmail: 'rana.adly@guc.edu.eg',
    slots: [
      winterGroup('Lecture', [at(day, '13:45', '15:15', 'H23')]),
      winterGroup('Tutorial', [at(day, '15:45', '17:15', 'C6.223')], 1),
    ],
  })),
  {
    code: 'CSEN 401',
    instructorEmail: 'amr.fathy@guc.edu.eg',
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Sunday', '08:15', '09:45', 'H14')] },
      { type: 'Lab', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: [at('Monday', '10:00', '11:30', 'C7.301')] },
    ],
  },
  // Spring settlement courses
  {
    code: 'CSEN 403',
    instructorEmail: 'amr.fathy@guc.edu.eg',
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Saturday', '10:00', '11:30', 'H13')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Monday', '08:15', '09:45', 'C6.201')] },
    ],
  },
  {
    code: 'DMET 601',
    instructorEmail: 'rana.adly@guc.edu.eg',
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Tuesday', '08:15', '09:45', 'H15')] },
      { type: 'Lab', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: [at('Wednesday', '10:00', '11:30', 'C7.302')] },
    ],
  },
  {
    code: 'DMET 603',
    instructorEmail: 'hesham.kamel@guc.edu.eg',
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Thursday', '10:00', '11:30', 'H14')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Thursday', '13:45', '15:15', 'C6.204')] },
    ],
  },
  {
    code: 'DE 404', instructorEmail: 'amr.fathy@guc.edu.eg',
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
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 100, sessions: [at(day, '08:15', '09:45', room)] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at(day, '10:00', '11:30', room)] },
      ...(code === 'ELCT 401' ? [{ type: 'Lab', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: [at(day, '11:45', '13:15', room)] }] : []),
    ],
  })),
  {
    code: 'HUMA 1001',
    instructorEmail: 'nadia.samir@guc.edu.eg',
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Wednesday', '08:15', '09:45', 'H20')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Wednesday', '10:00', '11:30', 'C6.214')] },
    ],
  },
  // Bachelor companions for Dalia (req 60)
  {
    code: 'MNGT 601',
    instructorEmail: 'nadia.samir@guc.edu.eg',
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Sunday', '10:00', '11:30', 'H13')] },
    ],
  },
  {
    code: 'CSEN 1001',
    instructorEmail: 'amr.fathy@guc.edu.eg',
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [at('Monday', '13:45', '15:15', 'H15')] },
      { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, maxCapacity: 25, sessions: [at('Wednesday', '13:45', '15:15', 'C6.206')] },
    ],
  },
];

// Settlement supplies the paid/deferred courses. DMET 501 has groups available for manual assignment.
export const settledDraftGroups = [{
  studentId: '64-11872', season: 'Winter',
  groups: [
    ['MATH 301', 'Lecture', 1], ['MATH 301', 'Tutorial', 1], ['PHYSp 301', 'Lab', 1],
    ['MATH 501', 'Lecture', 1], ['MATH 501', 'Tutorial', 1], ['CSEN 605', 'Lecture', 1], ['CSEN 605', 'Tutorial', 1],
  ],
}];

export const drafts = [
  { studentId: '64-11872', season: 'Winter', courses: ['MATH 301'] },
  // A payment attempt needs an existing unprocessed draft in the request's term (Req 91-92).
  { studentId: '58-18103', courses: [] },
  { studentId: '58-18101', courses: [] },
  { studentId: '64-14421', courses: [] },
  { studentId: '58-10321', season: 'Winter', courses: [] },
  { studentId: '58-10765', season: 'Winter', courses: [] },
  { studentId: '61-13390', courses: [] },
  { studentId: '58-10654', season: 'Winter', courses: [] },
  // Dalia: bachelor project + one humanities and one core companion (req 60)
  { studentId: '58-18204', courses: [], bachelorProject: true },
];

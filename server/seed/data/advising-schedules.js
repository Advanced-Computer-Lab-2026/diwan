// Req 62-63: the Spring offering that makes the seeded mandatory CSEN 401 selectable, and one open draft
export const offerings = [
  {
    code: 'CSEN 401',
    instructorEmail: 'amr.fathy@guc.edu.eg',
    eligibleGroups: [{ major: 'CS', semester: 4 }, { major: 'DMET', semester: 4 }],
    slots: [
      { type: 'Lecture', groupNumber: 1, maxCapacity: 120, sessions: [{ day: 'Sunday', startTime: '08:15', endTime: '09:45', room: 'H14' }] },
      { type: 'Lab', groupNumber: 1, lectureGroup: 1, maxCapacity: 20, sessions: [{ day: 'Monday', startTime: '10:00', endTime: '11:30', room: 'C7.301' }] },
    ],
  },
];

export const drafts = [
  { studentId: '58-18103', courses: ['CSEN 401'] },
  // Empty drafts so extra-hours settlement (Req 91-92) has an unprocessed schedule to activate onto
  { studentId: '61-13390', courses: [] },
  { studentId: '58-10654', courses: [] },
];

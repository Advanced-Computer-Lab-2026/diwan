export const schedulingPreferences = [
  {
    studentId: '58-10987',
    preferredDays: ['Sunday', 'Tuesday'],
    avoidedDays: ['Thursday'],
    preferredTimes: [{ start: '09:00', end: '12:00' }],
    preferredGroups: [1, 3],
    priorityOrder: ['preferredDays', 'preferredTimes', 'preferredGroups', 'avoidedDays'],
    note: 'Prefers morning sessions.',
  },
  {
    studentId: '61-10561',
    preferredDays: ['Monday', 'Wednesday'],
    avoidedTimes: [{ start: '14:00', end: '17:00' }],
    daysOff: ['Saturday'],
    priorityOrder: ['daysOff', 'preferredDays', 'avoidedTimes'],
    note: 'Avoids late afternoon sessions.',
  },
  {
    studentId: '61-13390',
    preferredTimes: [{ start: '10:00', end: '13:00' }],
    preferredGroups: [2, 4],
    priorityOrder: ['preferredGroups', 'preferredTimes'],
    note: 'Group 2 is preferred when available.',
  },
  {
    studentId: '64-10234',
    avoidedDays: ['Thursday'],
    avoidedTimes: [{ start: '08:00', end: '10:00' }],
    priorityOrder: ['avoidedDays', 'avoidedTimes'],
    note: 'Cannot attend early Thursday classes.',
  },
  {
    studentId: '64-11872',
    preferredDays: ['Sunday'],
    daysOff: ['Saturday'],
    priorityOrder: ['preferredDays', 'daysOff'],
    note: 'Sunday is the preferred attendance day.',
  },
];


import User from '../models/user-model.js';
import SchedulingPreference from '../models/scheduling-preference-model.js';
import { ROLES, STUDENT_TYPES } from '../config/constants.js';

const seededPreferences = [
  {
    entries: [
      { kind: 'preferred_day', day: 'Saturday' },
      { kind: 'preferred_time', startTime: '10:00', endTime: '12:00' },
    ],
    note: 'Prefer morning classes at the start of the week.',
  },
  {
    entries: [
      { kind: 'avoided_day', day: 'Thursday' },
      { kind: 'day_off', day: 'Sunday' },
      { kind: 'preferred_group', group: 'G1' },
    ],
  },
  {
    entries: [
      { kind: 'preferred_time', startTime: '12:00', endTime: '14:00' },
      { kind: 'avoided_time', startTime: '08:00', endTime: '10:00' },
    ],
    note: 'Avoid the earliest teaching slot.',
  },
  {
    entries: [
      { kind: 'preferred_day', day: 'Monday' },
      { kind: 'preferred_day', day: 'Wednesday' },
      { kind: 'preferred_group', group: 'G2' },
      { kind: 'avoided_time', startTime: '14:00', endTime: '16:00' },
    ],
  },
  {
    entries: [
      { kind: 'day_off', day: 'Tuesday' },
      { kind: 'preferred_time', startTime: '16:00', endTime: '18:00' },
    ],
    note: 'An afternoon preference works best.',
  },
];

export default async function seedSchedulingPreferences() {
  await SchedulingPreference.deleteMany({});
  const students = await User.find({ role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING })
    .sort({ 'student.studentId': 1 })
    .select('_id student.studentId');

  const documents = students.slice(0, seededPreferences.length).map((student, index) => ({
    student: student._id,
    ...seededPreferences[index],
  }));

  if (documents.length > 0) await SchedulingPreference.insertMany(documents);
  console.log(`Seeded scheduling preferences for ${documents.length} advising students`);
}

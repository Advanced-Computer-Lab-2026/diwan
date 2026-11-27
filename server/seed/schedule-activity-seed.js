import ScheduleActivity from '../models/schedule-activity.js';
import Student from '../models/student.js';
import User from '../models/user.js';
import { scheduleActivity } from './data/schedule-activity.js';
import { recordScheduleActivity } from '../utils/schedule-activity.js';

// Req 123-126: sample history for advising students
export const seedScheduleActivity = async ({ termId }) => {
  let count = 0;
  for (const entry of scheduleActivity) {
    const student = await Student.findOne({ studentId: entry.studentId, studentType: 'Advising' });
    if (!student) throw new Error(`Schedule activity: no advising student with ID ${entry.studentId}`);
    const staff = await User.findOne({ email: entry.staffEmail });
    if (!staff) throw new Error(`Schedule activity: no staff with email ${entry.staffEmail}`);

    const activity = await recordScheduleActivity({
      studentId: student._id,
      termId,
      action: entry.action,
      staffId: staff._id,
      reason: entry.reason ?? null,
    });
    const date = new Date(entry.date);
    // createdAt is read-only in Mongoose (timestamps), so write the sample date to the collection directly
    await ScheduleActivity.collection.updateOne(
      { _id: activity._id },
      { $set: { createdAt: date, updatedAt: date } },
    );
    count += 1;
  }
  return `Seeded ${count} schedule activity entries`;
};

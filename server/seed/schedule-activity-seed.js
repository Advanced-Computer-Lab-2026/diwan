import ScheduleActivity from '../models/schedule-activity.js';
import StudentSchedule from '../models/student-schedule.js';
import { recordScheduleActivity } from '../utils/schedule-activity.js';
import { scheduleActivity } from './data/schedule-activity.js';

export const seedScheduleActivity = async (filter = {}) => {
  let count = 0;
  const schedules = await StudentSchedule.find({ ...filter, templateId: null }).populate('studentId', 'advisorId advisorHistory').lean();
  for (const schedule of schedules) {
    for (const { date, ...entry } of scheduleActivity(schedule)) {
      const activity = await recordScheduleActivity({
        ...entry, studentId: schedule.studentId._id, termId: schedule.termId,
      });
      await ScheduleActivity.collection.updateOne({ _id: activity._id }, { $set: { createdAt: date, updatedAt: date } });
      count += 1;
    }
  }
  return `Seeded ${count} schedule activity entries`;
};

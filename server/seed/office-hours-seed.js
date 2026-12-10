import Advisor from '../models/advisor.js';
import OfficeHour from '../models/office-hour.js';
import Student from '../models/student.js';
import { cairoDateTime } from '../utils/office-hours.js';
import { officeHours } from './data/office-hours.js';

const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });
const dayFromToday = (offset) => cairoDay.format(new Date(Date.now() + offset * 86400000));

// Sprint 3: sample office hours (free, booked and past). Returns a one-line summary for the seed log.
export const seedOfficeHours = async () => {
  const docs = [];
  for (const { advisorEmail, dayOffset, startTime, endTime, location, bookedBy } of officeHours) {
    const advisor = await Advisor.findOne({ email: advisorEmail, inAdvisingSystem: true }).select('_id').lean();
    if (!advisor) throw new Error(`Office hours: no advisor in the advising system with email ${advisorEmail}`);
    const student = bookedBy ? await Student.findOne({ studentId: bookedBy, advisorId: advisor._id }).select('_id').lean() : null;
    if (bookedBy && !student) throw new Error(`Office hours: ${bookedBy} is not assigned to ${advisorEmail}`);
    const day = dayFromToday(dayOffset);
    const startsAt = cairoDateTime(day, startTime);
    docs.push({
      advisorId: advisor._id, startsAt, endsAt: cairoDateTime(day, endTime), location,
      bookedBy: student?._id ?? null, bookedAt: student ? new Date(startsAt.getTime() - 3 * 86400000) : null,
    });
  }
  await OfficeHour.insertMany(docs);
  return `Seeded ${docs.length} office hours`;
};

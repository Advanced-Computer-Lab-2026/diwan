import Advisor from '../models/advisor.js';
import OfficeHour from '../models/office-hour.js';
import AppError from '../utils/app-error.js';
import { notify } from '../utils/notify.js';
import {
  BOOKING_NOTICE_HOURS,
  bookingBlocker,
  bookingCutoff,
  cairoDateTime,
  earliestBookableStart,
  isWithinNotice,
  newSlotProblem,
  officeHourMessages,
  slotStatus,
} from '../utils/office-hours.js';

const PAGE_SIZE = 25;
const ADVISOR_PAGE = '/office-hours';
const TOO_LATE = `Office hours must be booked or cancelled at least ${BOOKING_NOTICE_HOURS} hours before they start.`;

// The advisor's view: who booked each slot
const officeHourDto = (slot, now = new Date()) => ({
  id: String(slot._id),
  startsAt: slot.startsAt,
  endsAt: slot.endsAt,
  location: slot.location,
  status: slotStatus(slot, now),
  bookedBy: slot.bookedBy ? { studentId: slot.bookedBy.studentId, fullName: slot.bookedBy.fullName, email: slot.bookedBy.email } : null,
  bookedAt: slot.bookedAt,
});

// The student's view: never another student's identity, plus when booking or cancelling closes
const studentSlotDto = (slot, extra = {}) => ({
  id: String(slot._id),
  startsAt: slot.startsAt,
  endsAt: slot.endsAt,
  location: slot.location,
  bookingClosesAt: bookingCutoff(slot.startsAt),
  ...extra,
});

// Sprint 3: office hours are for advising students with an advisor still in the advising system
const loadStudentAdvisor = async (student) => {
  if (student.studentType !== 'Advising') throw new AppError(403, 'Office hours are only for advising students');
  if (!student.advisorId) return null;
  const advisor = await Advisor.findById(student.advisorId).select('fullName email inAdvisingSystem isActive').lean();
  return advisor?.inAdvisingSystem && advisor.isActive ? advisor : null;
};

const upcomingBookingOf = (studentId, now) => OfficeHour.findOne({ bookedBy: studentId, endsAt: { $gt: now } }).sort({ startsAt: 1 }).lean();

const tellAdvisor = (slot, student, kind) => {
  const { subject, message } = officeHourMessages[kind]({ student, slot });
  return notify(slot.advisorId, message, { email: subject, link: ADVISOR_PAGE });
};

// Sprint 3: the student's advisor, their upcoming booking, the advisor's free upcoming slots and past bookings
export const getMyOfficeHours = async (req, res) => {
  const student = req.user;
  const advisor = await loadStudentAdvisor(student);
  const now = new Date();
  const [booking, past] = await Promise.all([
    upcomingBookingOf(student._id, now),
    OfficeHour.find({ bookedBy: student._id, endsAt: { $lte: now } }).sort({ startsAt: -1 }).limit(10).lean(),
  ]);
  const free = advisor
    ? await OfficeHour.find({ advisorId: advisor._id, bookedBy: null, startsAt: { $gt: now } }).sort({ startsAt: 1 }).limit(100).lean()
    : [];
  return res.json({
    advisor: advisor && { fullName: advisor.fullName, email: advisor.email },
    noticeHours: BOOKING_NOTICE_HOURS,
    booking: booking && studentSlotDto(booking, { canCancel: !isWithinNotice(booking.startsAt, now) }),
    items: free.map((slot) => {
      const blocker = bookingBlocker({ slot, hasUpcomingBooking: Boolean(booking), now });
      return studentSlotDto(slot, { bookable: !blocker, unavailableReason: blocker });
    }),
    past: past.map((slot) => studentSlotDto(slot)),
  });
};

// Sprint 3: instant booking. The claim is one conditional update, so two students cannot get the same slot.
export const bookOfficeHour = async (req, res) => {
  const student = req.user;
  const advisor = await loadStudentAdvisor(student);
  if (!advisor) throw new AppError(409, 'You need an assigned advisor to book office hours');
  const now = new Date();
  if (await upcomingBookingOf(student._id, now)) {
    throw new AppError(409, 'You already have an upcoming office hour. Cancel it to book another one.');
  }

  const slot = await OfficeHour.findOneAndUpdate(
    { _id: req.validated.id, advisorId: advisor._id, bookedBy: null, startsAt: { $gte: earliestBookableStart(now) } },
    { $set: { bookedBy: student._id, bookedAt: now } },
    { returnDocument: 'after' },
  ).lean();
  if (!slot) {
    const existing = await OfficeHour.findOne({ _id: req.validated.id, advisorId: advisor._id }).lean();
    if (!existing) throw new AppError(404, 'Office hour not found');
    if (existing.bookedBy) throw new AppError(409, 'This office hour was just booked by someone else. Choose another one.');
    throw new AppError(409, TOO_LATE);
  }

  // Sprint 3: one upcoming booking per student. Two bookings sent at once can both claim a slot;
  // whichever sees two gives its slot back, so the student never ends up holding two.
  if (await OfficeHour.countDocuments({ bookedBy: student._id, endsAt: { $gt: now } }) > 1) {
    await OfficeHour.updateOne({ _id: slot._id, bookedBy: student._id }, { $set: { bookedBy: null, bookedAt: null } });
    throw new AppError(409, 'You already have an upcoming office hour. Cancel it to book another one.');
  }

  await tellAdvisor(slot, student, 'booked');
  return res.json({ booking: studentSlotDto(slot, { canCancel: true }) });
};

// Sprint 3: the student cancels their own booking, at least 12 hours before it starts
export const cancelOfficeHourBooking = async (req, res) => {
  const student = req.user;
  if (student.studentType !== 'Advising') throw new AppError(403, 'Office hours are only for advising students');
  const now = new Date();
  const slot = await OfficeHour.findOneAndUpdate(
    { _id: req.validated.id, bookedBy: student._id, startsAt: { $gte: earliestBookableStart(now) } },
    { $set: { bookedBy: null, bookedAt: null } },
    { returnDocument: 'after' },
  ).lean();
  if (!slot) {
    const existing = await OfficeHour.findOne({ _id: req.validated.id, bookedBy: student._id }).lean();
    if (!existing) throw new AppError(409, 'Only your own bookings can be cancelled');
    throw new AppError(409, TOO_LATE);
  }
  await tellAdvisor(slot, student, 'cancelled');
  return res.json({ officeHour: studentSlotDto(slot) });
};

// Sprint 3: the advisor's own slots
export const listOfficeHours = async (req, res) => {
  const { when, page } = req.validated;
  const now = new Date();
  const filter = { advisorId: req.user._id, endsAt: when === 'upcoming' ? { $gt: now } : { $lte: now } };
  const [items, total] = await Promise.all([
    OfficeHour.find(filter)
      .sort({ startsAt: when === 'upcoming' ? 1 : -1, _id: 1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .populate('bookedBy', 'studentId fullName email')
      .lean(),
    OfficeHour.countDocuments(filter),
  ]);
  return res.json({ items: items.map((slot) => officeHourDto(slot, now)), total, page, pageSize: PAGE_SIZE });
};

// Sprint 3: a new slot, in Cairo time, that does not overlap the advisor's other slots
export const createOfficeHour = async (req, res) => {
  const { date, startTime, endTime, location } = req.body;
  const startsAt = cairoDateTime(date, startTime);
  const endsAt = cairoDateTime(date, endTime);
  if (Number.isNaN(startsAt.getTime())) throw new AppError(400, 'Choose a valid date.');
  const problem = newSlotProblem({ startsAt, endsAt });
  if (problem) throw new AppError(400, problem);
  if (await OfficeHour.exists({ advisorId: req.user._id, startsAt: { $lt: endsAt }, endsAt: { $gt: startsAt } })) {
    throw new AppError(409, 'This time overlaps one of your other office hours.');
  }
  const slot = await OfficeHour.create({ advisorId: req.user._id, startsAt, endsAt, location });
  return res.status(201).json({ officeHour: officeHourDto(slot.toObject()) });
};

// Sprint 3: only a free slot can be deleted (advisors cannot cancel a student's booking)
export const deleteOfficeHour = async (req, res) => {
  const deleted = await OfficeHour.findOneAndDelete({ _id: req.validated.id, advisorId: req.user._id, bookedBy: null });
  if (!deleted) {
    const existing = await OfficeHour.findOne({ _id: req.validated.id, advisorId: req.user._id }).lean();
    if (!existing) throw new AppError(404, 'Office hour not found');
    throw new AppError(409, 'A booked office hour cannot be deleted.');
  }
  return res.json({ officeHour: officeHourDto(deleted.toObject()) });
};

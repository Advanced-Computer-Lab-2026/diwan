import { randomBytes, timingSafeEqual } from 'node:crypto';
import AcademicTerm from '../models/academic-term.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import { buildGoogleAuthUrl, exchangeGoogleCode, syncGoogleEvents } from '../services/google-calendar.js';
import AppError from '../utils/app-error.js';
import { buildCalendarEvents } from '../utils/calendar-events.js';
import { buildScheduleView, pickCurrentTerm } from '../utils/schedule-view.js';
import { canDownloadSchedule } from '../utils/schedule-visibility.js';

const STATE_COOKIE = 'calendarOauthState';
const TEN_MINUTES_MS = 10 * 60 * 1000;
// lax: the browser still sends it when Google redirects the student back
const stateCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  path: '/api/calendar',
};

const sameText = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

// Req 116: only the student's own processed schedule is synchronized
const loadProcessedSchedule = async (student, termId) => {
  const term = termId ? await AcademicTerm.findById(termId).lean() : pickCurrentTerm(await AcademicTerm.find().lean());
  if (!term) throw new AppError(404, 'Academic term not found', { code: 'TERM_NOT_FOUND' });
  const termName = `${term.season} ${term.academicYear}`;

  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean();
  if (!schedule) throw new AppError(404, `There is no schedule for ${termName} yet`, { code: 'SCHEDULE_NOT_FOUND' });
  if (!canDownloadSchedule(schedule)) {
    throw new AppError(409, `Your ${termName} schedule can be added to your calendar once it is processed`, {
      code: 'SCHEDULE_NOT_PROCESSED',
    });
  }
  return { term, schedule, termName };
};

// POST /api/calendar/google/connect: checks the schedule, then gives the page Google's sign-in link
export const startGoogleSync = async (req, res) => {
  const { term } = await loadProcessedSchedule(req.user);
  const state = randomBytes(32).toString('hex');
  const authUrl = buildGoogleAuthUrl(state);

  // Proves on the way back that this student started the connection from Diwan (CSRF protection)
  res.cookie(STATE_COOKIE, [state, term._id, req.user._id].join('.'), { ...stateCookieOptions, maxAge: TEN_MINUTES_MS });
  return res.json({ authUrl });
};

// Only fixed codes and a number go in the address, never message text, so nobody can craft a link
// that makes Diwan display words of their choosing
const backToSchedule = (res, params) => res.redirect(`/schedule?${new URLSearchParams(params)}`);

// GET /api/calendar/google/callback: Google sends the student's browser here after the consent page.
// It is a page visit, not an API call, so every outcome redirects to the schedule page with a result code.
export const finishGoogleSync = async (req, res) => {
  const [state = '', termId, userId] = String(req.cookies?.[STATE_COOKIE] ?? '').split('.');
  res.clearCookie(STATE_COOKIE, stateCookieOptions);

  try {
    const { code, state: returnedState = '', error } = req.validated;
    if (!state || !sameText(state, returnedState) || userId !== String(req.user._id)) {
      throw new AppError(400, 'This calendar connection has expired. Please try again', { code: 'CONNECTION_EXPIRED' });
    }
    if (error || !code) throw new AppError(400, 'Google Calendar was not connected, so nothing was added', { code: 'CONNECTION_CANCELLED' });

    const { term, schedule } = await loadProcessedSchedule(req.user, termId);
    const accessToken = await exchangeGoogleCode(code);

    const slots = await Slot.find({ _id: { $in: schedule.slotIds } })
      .populate({
        path: 'offeringId',
        select: 'courseId instructorIds',
        populate: [
          { path: 'courseId', select: 'code name creditHours' },
          { path: 'instructorIds', select: 'fullName' },
        ],
      })
      .lean();
    const { courses } = buildScheduleView({ student: req.user, term, schedule, slots });
    const events = buildCalendarEvents({ scheduleId: schedule._id, term, courses });
    const { synced } = await syncGoogleEvents(accessToken, schedule._id, events);

    return backToSchedule(res, { calendarSync: 'success', events: synced });
  } catch (err) {
    if (!(err instanceof AppError)) console.error(err);
    return backToSchedule(res, { calendarSync: 'error', reason: err instanceof AppError ? err.code : 'SYNC_FAILED' });
  }
};

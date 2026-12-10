import AcademicTerm from '../models/academic-term.js';
import Advisor from '../models/advisor.js';
import AdvisingFeedback from '../models/advising-feedback.js';
import StudentSchedule from '../models/student-schedule.js';
import AppError from '../utils/app-error.js';
import { ADVISOR_VIEW_MIN_RATINGS, canAdvisorSeeFeedback, ratingBlocker, summarizeRatings } from '../utils/advising-feedback.js';

const PAGE_SIZE = 25;
const TERM_FIELDS = 'season academicYear termStart';

const termDto = (term) => (term ? { id: String(term._id), season: term.season, academicYear: term.academicYear } : null);
const advisorDto = (advisor) => (advisor ? { id: String(advisor._id), fullName: advisor.fullName, email: advisor.email, inAdvisingSystem: Boolean(advisor.inAdvisingSystem) } : null);

// Anonymous on purpose: staff never see which student wrote a rating
const feedbackDto = (feedback) => ({
  id: String(feedback._id),
  rating: feedback.rating,
  comment: feedback.comment,
  term: termDto(feedback.termId),
  createdAt: feedback.createdAt,
  updatedAt: feedback.updatedAt,
});

const summaryDto = (feedback) => {
  const { average, count, latestAt } = summarizeRatings(feedback);
  return { average, count, latestAt };
};

const byNewestTerm = (a, b) => new Date(b.term.termStart) - new Date(a.term.termStart);

// The assigned advisor, if they still exist; ratings need someone to count toward
const loadAssignedAdvisor = async (student) => (student.advisorId ? Advisor.findById(student.advisorId).select('fullName email inAdvisingSystem').lean() : null);

const assertAdvisingStudent = (student) => {
  if (student.studentType !== 'Advising') throw new AppError(403, 'Advising feedback is only for advising students');
};

// Terms that have any feedback, newest first, for the Coordinator's term filter
const feedbackTerms = async () => {
  const termIds = await AdvisingFeedback.distinct('termId');
  const terms = await AcademicTerm.find({ _id: { $in: termIds } }).select(TERM_FIELDS).sort({ termStart: -1 }).lean();
  return terms.map(termDto);
};

// Sprint 3: one entry per processed schedule, or per term the student already rated
export const getMyAdvisingFeedback = async (req, res) => {
  const student = req.user;
  assertAdvisingStudent(student);
  const [advisor, schedules, feedback] = await Promise.all([
    loadAssignedAdvisor(student),
    StudentSchedule.find({ studentId: student._id }).select('termId status').populate('termId', TERM_FIELDS).lean(),
    AdvisingFeedback.find({ studentId: student._id }).populate('termId', TERM_FIELDS).populate('advisorId', 'fullName email inAdvisingSystem').lean(),
  ]);
  const feedbackByTerm = new Map(feedback.map((item) => [String(item.termId._id), item]));
  const items = schedules
    .filter((schedule) => schedule.termId && (schedule.status === 'Processed' || feedbackByTerm.has(String(schedule.termId._id))))
    .map((schedule) => {
      const existing = feedbackByTerm.get(String(schedule.termId._id)) ?? null;
      const blocker = ratingBlocker({ schedule, advisorId: advisor?._id ?? null, existing });
      return {
        term: schedule.termId,
        scheduleStatus: schedule.status,
        canRate: !blocker,
        blocker,
        // The advisor this rating counts toward: the frozen one, or who would be rated now
        advisor: advisorDto(existing?.advisorId ?? advisor),
        feedback: existing ? feedbackDto(existing) : null,
      };
    })
    .sort(byNewestTerm)
    .map(({ term, ...item }) => ({ term: termDto(term), ...item }));
  return res.json({ advisor: advisorDto(advisor), items });
};

// Sprint 3: the first rating for a processed term; the assigned advisor is stored with it
export const createAdvisingFeedback = async (req, res) => {
  const student = req.user;
  assertAdvisingStudent(student);
  const { termId, rating, comment = '' } = req.body;
  const [term, schedule, existing, advisor] = await Promise.all([
    AcademicTerm.findById(termId).select(TERM_FIELDS).lean(),
    StudentSchedule.findOne({ studentId: student._id, termId }).select('status').lean(),
    AdvisingFeedback.exists({ studentId: student._id, termId }),
    loadAssignedAdvisor(student),
  ]);
  if (!term) throw new AppError(404, 'Academic term not found');
  if (existing) throw new AppError(409, 'You already rated the advising for this term. Update your rating instead.');
  const blocker = ratingBlocker({ schedule, advisorId: advisor?._id ?? null });
  if (blocker) throw new AppError(409, blocker);
  let feedback;
  await AdvisingFeedback.init(); // The unique student/term index must be ready on a fresh database.
  try {
    feedback = await AdvisingFeedback.create({ studentId: student._id, termId, advisorId: advisor._id, rating, comment });
  } catch (error) {
    // Two submissions at once: the unique index lets only the first one in
    if (error?.code === 11000) throw new AppError(409, 'You already rated the advising for this term. Update your rating instead.');
    throw error;
  }
  return res.status(201).json({ feedback: feedbackDto({ ...feedback.toObject(), termId: term }) });
};

// Sprint 3: change the stars or comment; the advisor it counts toward never changes
export const updateAdvisingFeedback = async (req, res) => {
  const student = req.user;
  assertAdvisingStudent(student);
  const existing = await AdvisingFeedback.findOne({ _id: req.params.id, studentId: student._id }).lean();
  if (!existing) throw new AppError(404, 'Rating not found');
  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: existing.termId }).select('status').lean();
  const blocker = ratingBlocker({ schedule, advisorId: existing.advisorId, existing });
  if (blocker) throw new AppError(409, blocker);
  const updated = await AdvisingFeedback.findOneAndUpdate(
    { _id: existing._id, studentId: student._id },
    { $set: req.body },
    { returnDocument: 'after', runValidators: true },
  ).populate('termId', TERM_FIELDS).lean();
  if (!updated) throw new AppError(404, 'Rating not found');
  return res.json({ feedback: feedbackDto(updated) });
};

// Sprint 3: the advisor's own average and comments, hidden until enough students rated them
export const getReceivedAdvisingFeedback = async (req, res) => {
  const feedback = await AdvisingFeedback.find({ advisorId: req.user._id }).sort({ updatedAt: -1, _id: 1 }).populate('termId', TERM_FIELDS).lean();
  const summary = summaryDto(feedback);
  const studentCount = new Set(feedback.map((item) => String(item.studentId))).size;
  const visible = canAdvisorSeeFeedback(studentCount);
  return res.json({
    minimumRatings: ADVISOR_VIEW_MIN_RATINGS,
    visible,
    summary: visible ? summary : { average: null, count: studentCount, latestAt: null },
    items: visible ? feedback.map(feedbackDto) : [],
  });
};

// Sprint 3: every advisor in the advising system, plus removed ones who were rated
export const listAdvisingFeedback = async (req, res) => {
  const { term, page } = req.validated;
  const filter = term ? { termId: term } : {};
  const feedback = await AdvisingFeedback.find(filter).select('advisorId rating updatedAt').lean();
  const byAdvisor = new Map();
  for (const item of feedback) {
    const key = String(item.advisorId);
    if (!byAdvisor.has(key)) byAdvisor.set(key, []);
    byAdvisor.get(key).push(item);
  }
  const advisors = await Advisor.find({ $or: [{ inAdvisingSystem: true }, { _id: { $in: [...byAdvisor.keys()] } }] })
    .select('fullName email inAdvisingSystem').sort({ fullName: 1, _id: 1 }).lean();
  const rows = advisors.map((advisor) => ({ advisor: advisorDto(advisor), ...summaryDto(byAdvisor.get(String(advisor._id)) ?? []) }));
  return res.json({
    items: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: rows.length,
    page,
    pageSize: PAGE_SIZE,
    filterOptions: { terms: await feedbackTerms() },
  });
};

// Sprint 3: one advisor's average and anonymous comments
export const getAdvisorFeedback = async (req, res) => {
  const { term, page } = req.validated;
  const advisor = await Advisor.findById(req.params.advisorId).select('fullName email inAdvisingSystem').lean();
  if (!advisor) throw new AppError(404, 'Advisor not found');
  const filter = { advisorId: advisor._id, ...(term ? { termId: term } : {}) };
  const [all, items] = await Promise.all([
    AdvisingFeedback.find(filter).select('rating updatedAt').lean(),
    AdvisingFeedback.find(filter).sort({ updatedAt: -1, _id: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).populate('termId', TERM_FIELDS).lean(),
  ]);
  return res.json({
    advisor: advisorDto(advisor),
    summary: summaryDto(all),
    items: items.map(feedbackDto),
    total: all.length,
    page,
    pageSize: PAGE_SIZE,
    filterOptions: { terms: await feedbackTerms() },
  });
};

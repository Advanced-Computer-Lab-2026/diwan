import AcademicTerm from '../models/academic-term.js';
import AppError from '../utils/app-error.js';
import { assertTermRules, isDeadlineOpen, readObjectId, readTermBody, termsOverlap } from '../validators/catalogue-validators.js';

const termExists = (season, academicYear) =>
  new AppError(409, `${season} ${academicYear} already exists.`, {
    code: 'TERM_EXISTS',
    details: [{ path: 'season', message: `${season} ${academicYear} already exists.` }],
  });

function toTermResponse(term) {
  return {
    id: term._id,
    season: term.season,
    academicYear: term.academicYear,
    name: `${term.season} ${term.academicYear}`,
    termStart: term.termStart,
    termEnd: term.termEnd,
    teachingStart: term.teachingStart,
    teachingEnd: term.teachingEnd,
    advisingDeadline: term.advisingDeadline,
    swapDeadline: term.swapDeadline,
    isAdvisingOpen: isDeadlineOpen(term.advisingDeadline),
    isSwapOpen: isDeadlineOpen(term.swapDeadline),
    createdAt: term.createdAt,
    updatedAt: term.updatedAt,
  };
}

async function findTerm(termId) {
  const term = await AcademicTerm.findById(readObjectId(termId, 'term ID'));
  if (!term) throw new AppError(404, 'No academic term has this ID.', { code: 'TERM_NOT_FOUND' });
  return term;
}

async function assertNoOverlap(term) {
  const others = await AcademicTerm.find({ _id: { $ne: term._id } });
  const overlap = others.find((other) => termsOverlap(term, other));
  if (overlap) {
    throw new AppError(409, `These dates overlap ${overlap.season} ${overlap.academicYear}.`, {
      code: 'TERM_OVERLAP',
      details: [{ path: 'termStart', message: `These dates overlap ${overlap.season} ${overlap.academicYear}.` }],
    });
  }
}

async function saveTerm(term) {
  assertTermRules(term);
  await term.validate();
  await assertNoOverlap(term);
  try {
    await term.save();
  } catch (error) {
    if (error?.code === 11000) throw termExists(term.season, term.academicYear);
    throw error;
  }
}

export async function listTerms(req, res) {
  const terms = await AcademicTerm.find().sort({ termStart: -1 });
  res.json({ data: terms.map(toTermResponse), total: terms.length });
}

export async function getTerm(req, res) {
  res.json({ data: toTermResponse(await findTerm(req.params.termId)) });
}

export async function createTerm(req, res) {
  const fields = readTermBody(req.body);
  const existing = await AcademicTerm.findOne({ season: fields.season, academicYear: fields.academicYear });
  if (existing) throw termExists(fields.season, fields.academicYear);

  const term = new AcademicTerm({ ...fields, createdBy: req.user._id });
  await saveTerm(term);
  res.status(201).json({ data: toTermResponse(term) });
}

export async function updateTerm(req, res) {
  const term = await findTerm(req.params.termId);
  const fields = readTermBody(req.body, { partial: true });
  const nextSeason = fields.season || term.season;
  const nextYear = fields.academicYear || term.academicYear;
  if (fields.season || fields.academicYear) {
    const existing = await AcademicTerm.findOne({
      _id: { $ne: term._id },
      season: nextSeason,
      academicYear: nextYear,
    });
    if (existing) throw termExists(nextSeason, nextYear);
  }
  term.set(fields);
  await saveTerm(term);
  res.json({ data: toTermResponse(term) });
}

import AcademicTerm from '../models/academic-term.js';
import AppError from '../utils/app-error.js';
import { isDeadlineOpen, readObjectId, validateTermBody } from '../validators/catalogue-validators.js';

const termExists = (season, academicYear) =>
  new AppError(409, `${season} ${academicYear} already exists.`, {
    code: 'TERM_EXISTS',
    details: ['season', 'academicYear'].map((path) => ({ path, message: `${season} ${academicYear} already exists.` })),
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

async function saveTerm(body, { term, createdBy } = {}) {
  const others = await AcademicTerm.find(term ? { _id: { $ne: term._id } } : {}).sort({ termStart: 1, _id: 1 });
  const { fields, details, conflictCode } = validateTermBody(body, { existing: term, terms: others });
  if (details.length > 0) {
    const message = conflictCode === 'TERM_EXISTS' ? `${fields.season} ${fields.academicYear} already exists.`
      : conflictCode ? details[0].message : 'Some of the submitted information is invalid.';
    throw new AppError(conflictCode ? 409 : 400, message, {
      code: conflictCode || 'VALIDATION_ERROR',
      details,
    });
  }
  if (term) term.set(fields);
  else term = new AcademicTerm({ ...fields, createdBy });
  try {
    await term.save();
  } catch (error) {
    if (error?.code === 11000) throw termExists(term.season, term.academicYear);
    throw error;
  }
  return term;
}

export async function listTerms(req, res) {
  const terms = await AcademicTerm.find().sort({ termStart: -1 });
  res.json({ data: terms.map(toTermResponse), total: terms.length });
}

export async function getTerm(req, res) {
  res.json({ data: toTermResponse(await findTerm(req.params.termId)) });
}

export async function createTerm(req, res) {
  const term = await saveTerm(req.body, { createdBy: req.user._id });
  res.status(201).json({ data: toTermResponse(term) });
}

export async function updateTerm(req, res) {
  const term = await saveTerm(req.body, { term: await findTerm(req.params.termId) });
  res.json({ data: toTermResponse(term) });
}

import Term from '../models/term-model.js';
import AppError from '../utils/app-error.js';

async function findTermById(termId) {
  const term = await Term.findById(termId);
  if (!term) throw new AppError(404, 'No academic term has this ID.', { code: 'TERM_NOT_FOUND' });
  return term;
}

// Gives a readable message instead of the generic duplicate-key one. The unique index still
// catches two admins creating the same term at the same moment.
async function assertTermIsUnique({ academicYear, season }, exceptId) {
  const exists = await Term.exists({ academicYear, season, _id: { $ne: exceptId } });
  if (exists) {
    throw new AppError(409, `${season} ${academicYear} already exists.`, {
      code: 'TERM_EXISTS',
      details: [{ path: 'season', message: `${season} ${academicYear} already exists.` }],
    });
  }
}

// GET /api/terms - newest terms first.
export async function listTerms(req, res) {
  const { page, limit } = req.validated.query;

  const [terms, total] = await Promise.all([
    Term.find()
      .sort({ startDate: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Term.countDocuments(),
  ]);

  res.json({ data: terms, page, limit, total });
}

// GET /api/terms/current - the running term, or the next one (see Term.findCurrent).
export async function getCurrentTerm(req, res) {
  const term = await Term.findCurrent();
  if (!term) throw new AppError(404, 'No current or upcoming academic term exists.', { code: 'TERM_NOT_FOUND' });
  res.json({ data: term });
}

// GET /api/terms/:termId
export async function getTerm(req, res) {
  res.json({ data: await findTermById(req.validated.params.termId) });
}

// POST /api/terms - creates a term with its dates and deadlines (req 16).
export async function createTerm(req, res) {
  const fields = req.validated.body;
  await assertTermIsUnique(fields);

  const term = await Term.create(fields);
  res.status(201).json({ data: term });
}

// PATCH /api/terms/:termId - updates any of the term's details (req 17).
// set() + save() validates the whole merged document, so new dates are checked against stored ones.
export async function updateTerm(req, res) {
  const term = await findTermById(req.validated.params.termId);
  term.set(req.validated.body);

  if (term.isModified('academicYear') || term.isModified('season')) {
    await assertTermIsUnique(term, term._id);
  }

  await term.save();
  res.json({ data: term });
}

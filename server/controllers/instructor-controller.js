import Instructor from '../models/instructor.js';
import AppError from '../utils/app-error.js';

const PAGE_SIZE = 25;
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// List and detail responses use the same shape
const instructorDto = (instructor) => ({
  id: String(instructor._id),
  fullName: instructor.fullName,
  email: instructor.email,
  office: instructor.office || '',
  createdAt: instructor.createdAt,
  updatedAt: instructor.updatedAt,
});

// Emails are unique; a clear message beats the generic duplicate error
const assertEmailFree = async (email, exceptId = null) => {
  if (!email) return;
  const taken = await Instructor.exists({ email: email.toLowerCase(), ...(exceptId ? { _id: { $ne: exceptId } } : {}) });
  if (taken) throw new AppError(409, 'Another instructor already uses this email.', { code: 'DUPLICATE', details: [{ path: 'email', message: 'This email is already in use.' }] });
};

// Sprint 3: search by name, email or office
export const listInstructors = async (req, res) => {
  const { q, page } = req.validated;
  const filter = {};
  if (q) {
    const pattern = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ fullName: pattern }, { email: pattern }, { office: pattern }];
  }
  const [items, total] = await Promise.all([
    Instructor.find(filter).sort({ fullName: 1, _id: 1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
    Instructor.countDocuments(filter),
  ]);
  return res.json({ items: items.map(instructorDto), total, page, pageSize: PAGE_SIZE });
};

export const getInstructor = async (req, res) => {
  const instructor = await Instructor.findById(req.validated.id).lean();
  if (!instructor) throw new AppError(404, 'Instructor not found');
  return res.json({ instructor: instructorDto(instructor) });
};

export const createInstructor = async (req, res) => {
  const { fullName, email, office = '' } = req.body;
  await assertEmailFree(email);
  const instructor = await Instructor.create({ fullName, email, office });
  return res.status(201).json({ instructor: instructorDto(instructor) });
};

// Sprint 3: there is no delete, because offerings and groups keep pointing at their instructors
export const updateInstructor = async (req, res) => {
  await assertEmailFree(req.body.email, req.params.id);
  const instructor = await Instructor.findByIdAndUpdate(req.params.id, { $set: req.body }, { returnDocument: 'after', runValidators: true }).lean();
  if (!instructor) throw new AppError(404, 'Instructor not found');
  return res.json({ instructor: instructorDto(instructor) });
};

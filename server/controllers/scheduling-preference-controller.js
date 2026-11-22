import AcademicTerm from '../models/academic-term.js';
import Student from '../models/student.js';
import SchedulingPreference from '../models/scheduling-preference.js';
import {
  advisingTerm, isAdvisingOpen, parsePreferenceBody, preferenceDto,
} from '../utils/scheduling-preferences.js';
import { termDto } from '../utils/student-directory.js';

const response = (doc, term) => ({
  preferences: preferenceDto(doc),
  term: termDto(term),
});

const loadPreferences = async (studentId, term) => term
  ? SchedulingPreference.findOne({ studentId, termId: term._id }).lean()
  : null;

export const getMine = async (req, res) => {
  if (req.user.studentType !== 'Advising') {
    return res.status(403).json({ message: 'Scheduling preferences are only available to advising students' });
  }
  try {
    const term = await advisingTerm();
    const doc = await loadPreferences(req.user._id, term);
    res.status(200).json({ ...response(doc, term), canEdit: isAdvisingOpen(term) });
  } catch {
    res.status(500).json({ message: 'Could not load scheduling preferences' });
  }
};

export const saveMine = async (req, res) => {
  if (req.user.studentType !== 'Advising') {
    return res.status(403).json({ message: 'Scheduling preferences are only available to advising students' });
  }
  let preferences;
  try {
    preferences = parsePreferenceBody(req.body);
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
  try {
    const term = await advisingTerm();
    if (!term || !isAdvisingOpen(term)) return res.status(409).json({ message: 'The advising period is closed' });
    const filter = { studentId: req.user._id, termId: term._id };
    const update = { $set: { ...preferences, studentId: req.user._id, termId: term._id } };
    const options = { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true };
    let doc;
    try {
      doc = await SchedulingPreference.findOneAndUpdate(filter, update, options).lean();
    } catch (error) {
      if (error.code !== 11000) throw error;
      doc = await SchedulingPreference.findOneAndUpdate(filter, update, options).lean();
    }
    res.status(200).json({ ...response(doc, term), canEdit: true });
  } catch {
    res.status(500).json({ message: 'Could not save scheduling preferences' });
  }
};

export const getStudent = async (req, res) => {
  if (!/^\d+-\d+$/.test(req.params.studentId)) {
    return res.status(400).json({ message: 'Enter a student ID like 64-12345.' });
  }
  if (req.query.termId !== undefined && !/^[a-f\d]{24}$/i.test(String(req.query.termId))) {
    return res.status(400).json({ message: 'Use a valid academic term ID' });
  }
  if (req.user.role === 'advisor' && !req.user.inAdvisingSystem) {
    return res.status(403).json({ message: 'You do not have permission to view scheduling preferences' });
  }
  try {
    const student = await Student.findOne({ studentId: req.params.studentId, studentType: 'Advising' })
      .select('_id studentId fullName').lean();
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    // Sprint 1 feedback: staff see preferences while viewing or updating any schedule, not only
    // before the advising deadline. ?termId= picks the schedule's term; otherwise the open advising
    // term, or the student's latest preferences once advising has closed.
    let term = req.query.termId ? await AcademicTerm.findById(req.query.termId).select('_id season academicYear advisingDeadline').lean() : await advisingTerm();
    if (req.query.termId && !term) return res.status(404).json({ message: 'Academic term not found' });
    let doc = await loadPreferences(student._id, term);
    if (!doc && !req.query.termId && !term) {
      doc = await SchedulingPreference.findOne({ studentId: student._id }).sort({ updatedAt: -1 }).lean();
      term = doc ? await AcademicTerm.findById(doc.termId).select('_id season academicYear advisingDeadline').lean() : null;
    }
    res.status(200).json({
      student: { id: String(student._id), studentId: student.studentId, fullName: student.fullName },
      ...response(doc, term),
    });
  } catch {
    res.status(500).json({ message: 'Could not load scheduling preferences' });
  }
};

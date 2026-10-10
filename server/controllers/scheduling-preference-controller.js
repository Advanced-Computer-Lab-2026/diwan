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
    return res.status(400).json({ message: 'Use a public student ID' });
  }
  if (req.user.role === 'advisor' && !req.user.inAdvisingSystem) {
    return res.status(403).json({ message: 'You do not have permission to view scheduling preferences' });
  }
  try {
    const student = await Student.findOne({ studentId: req.params.studentId, studentType: 'Advising' })
      .select('_id studentId fullName').lean();
    if (!student) return res.status(404).json({ message: 'Advising student not found' });
    const term = await advisingTerm();
    const doc = await loadPreferences(student._id, term);
    res.status(200).json({
      student: { id: String(student._id), studentId: student.studentId, fullName: student.fullName },
      ...response(doc, term),
    });
  } catch {
    res.status(500).json({ message: 'Could not load scheduling preferences' });
  }
};

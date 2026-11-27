import mongoose from 'mongoose';
import AcademicTerm from '../models/academic-term.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import AppError from '../utils/app-error.js';
import { getDraftSaveMetadata } from '../utils/draft-save-metadata.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

// Req 74: read-only resumption; draft creation and mandatory selection belong to Group 3.
export const getStudentDrafts = async (req, res) => {
  const student = await Student.findOne({ studentId: req.params.studentId.trim(), studentType: 'Advising' })
    .select('_id studentId fullName').lean();
  if (!student) throw new AppError(404, 'Advising student not found');
  const schedules = await StudentSchedule.find({ studentId: student._id, status: 'Draft' })
    .select('termId status __v updatedAt').sort({ updatedAt: -1, _id: 1 }).lean();
  const terms = await AcademicTerm.find({ _id: { $in: schedules.map(({ termId }) => termId).filter(mongoose.isObjectIdOrHexString) } })
    .select('season academicYear advisingDeadline').lean();
  const termsById = new Map(terms.map((term) => [String(term._id), term]));
  const items = schedules.map((schedule) => {
    const term = termsById.get(String(schedule.termId).toLowerCase());
    const version = Number.isSafeInteger(schedule.__v) && schedule.__v >= 0 && schedule.__v < Number.MAX_SAFE_INTEGER ? schedule.__v : null;
    const deadlineValue = term?.advisingDeadline;
    const deadline = deadlineValue instanceof Date || typeof deadlineValue === 'string' ? new Date(deadlineValue) : null;
    const editBlockingReasons = [];
    if (!term) editBlockingReasons.push('The saved academic term is not available.');
    else if (!deadline || !Number.isFinite(deadline.getTime())) editBlockingReasons.push('A valid advising deadline is required.');
    else if (!isDeadlineOpen(deadline)) editBlockingReasons.push('The advising period is closed. This draft remains available to view.');
    if (version === null) editBlockingReasons.push('The stored schedule version must be repaired before editing.');
    return {
      ...getDraftSaveMetadata(schedule), status: schedule.status,
      term: term ? { id: String(term._id), season: term.season, academicYear: term.academicYear } : null,
      version,
      canEdit: editBlockingReasons.length === 0, editBlockingReasons,
    };
  });
  items.sort((left, right) => {
    const leftTime = left.lastSavedAt === null ? -Infinity : Date.parse(left.lastSavedAt);
    const rightTime = right.lastSavedAt === null ? -Infinity : Date.parse(right.lastSavedAt);
    return rightTime - leftTime || left.id.localeCompare(right.id);
  });
  return res.json({ student: { studentId: student.studentId, fullName: student.fullName }, items });
};

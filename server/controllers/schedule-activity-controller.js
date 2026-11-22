import ScheduleActivity from '../models/schedule-activity.js';
import Student from '../models/student.js';
import AppError from '../utils/app-error.js';
import {
  activityDto,
  matchesScheduleActivityFilters,
  scheduleActivityCsv,
} from '../utils/schedule-activity.js';

const PAGE_SIZE = 25;
const ENTRY_POPULATION = [
  { path: 'studentId', select: 'studentId fullName studentType' },
  { path: 'performedBy', select: 'fullName email role' },
];

const loadEntries = async (filters) => {
  const advisingIds = await Student.find({ studentType: 'Advising' }).distinct('_id');
  const entries = await ScheduleActivity.find({
    studentId: { $in: advisingIds },
    ...(filters.action && { action: filters.action }),
  })
    .sort({ createdAt: -1, _id: -1 })
    .populate(ENTRY_POPULATION)
    .lean();

  return entries
    .map(activityDto)
    .filter((entry) => {
      const source = {
        studentId: { studentId: entry.student.studentId, fullName: entry.student.fullName },
        performedBy: entry.staff,
        action: entry.action,
        createdAt: new Date(entry.createdAt),
      };
      return matchesScheduleActivityFilters(source, filters);
    });
};

// Req 123-125
export const listScheduleActivities = async (req, res) => {
  const entries = await loadEntries(req.validated);
  const { page } = req.validated;
  return res.json({
    items: entries.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    total: entries.length,
    page,
    pageSize: PAGE_SIZE,
    filterOptions: { actions: ['Processed', 'Reopened'] },
  });
};

// Req 126
export const exportScheduleActivities = async (req, res) => {
  const entries = await loadEntries(req.validated);
  res.attachment(`diwan-schedule-activity-${new Date().toISOString().slice(0, 10)}.csv`);
  return res.type('text/csv').send(scheduleActivityCsv(entries));
};

// Req 123
export const getStudentScheduleActivities = async (req, res) => {
  const student = await Student.findOne({
    studentId: req.validated.studentId,
    studentType: 'Advising',
  }).lean();
  if (!student) throw new AppError(404, 'Advising student not found');

  const entries = await ScheduleActivity.find({ studentId: student._id })
    .sort({ createdAt: -1, _id: -1 })
    .populate(ENTRY_POPULATION)
    .lean();
  return res.json({ items: entries.map(activityDto) });
};

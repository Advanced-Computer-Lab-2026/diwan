import ExtraHoursRequest from '../models/extra-hours-request.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import GraduationPlan from '../models/graduation-plan.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest from '../models/swap-request.js';
import { getWorkflowContext, getWorkflowStatus } from '../services/student-workflow.js';
import { advisingTerm } from '../utils/scheduling-preferences.js';
import { currentTerm, termDto } from '../utils/student-directory.js';
import {
  buildAwaitingRequests,
  filterWorkflowDashboardRows,
  groupWorkflowDashboard,
  workflowDashboardTotals,
} from '../utils/workflow-dashboard.js';

const PAGE_SIZE = 25;

const loadAwaitingRequests = async (student, term) => {
  const termFilter = term ? { termId: term._id } : {};
  const [swapRequests, slotChanges, extraHours, mandatoryRemovals, exitExams, graduationPlans] =
    await Promise.all([
      SwapRequest.find({ studentId: student._id, ...termFilter, status: 'Open' })
        .select('status createdAt')
        .lean(),
      SlotChangeRequest.find({ studentId: student._id, ...termFilter, status: 'Pending' })
        .select('status createdAt')
        .lean(),
      ExtraHoursRequest.find({
        studentId: student._id,
        ...termFilter,
        $or: [
          { status: 'Pending' },
          { status: 'Approved', settlementStatus: 'Awaiting Payment Choice' },
        ],
      }).select('status settlementStatus decidedAt updatedAt createdAt').lean(),
      MandatoryCourseRemoval.find({ studentId: student._id, ...termFilter, status: 'Pending' })
        .select('status createdAt')
        .lean(),
      ExitExamRequest.find({ studentId: student._id, status: 'Pending' })
        .select('status createdAt')
        .lean(),
      GraduationPlan.find({ studentId: student._id, status: 'Submitted' })
        .select('status submittedAt updatedAt createdAt')
        .lean(),
    ]);
  return buildAwaitingRequests({
    swapRequests,
    slotChanges,
    extraHours,
    mandatoryRemovals,
    exitExams,
    graduationPlans,
  });
};

export const getWorkflowDashboard = async (req, res) => {
  const term = await advisingTerm() ?? await currentTerm();
  const students = await Student.find({ role: 'student' })
    .select('studentId fullName studentType advisorId')
    .populate('advisorId', 'fullName')
    .lean();

  const schedules = term
    ? await StudentSchedule.find({
      termId: term._id,
      studentId: { $in: students.map((student) => student._id) },
    }).lean()
    : [];
  const schedulesByStudent = new Map(
    schedules.map((schedule) => [String(schedule.studentId), schedule]),
  );
  const events = term
    ? await StudentWorkflowEvent.find({
      termId: term._id,
      studentId: { $in: students.map((student) => student._id) },
    }).lean()
    : [];
  const eventsByStudent = new Map();
  for (const event of events) {
    const key = String(event.studentId);
    if (!eventsByStudent.has(key)) eventsByStudent.set(key, []);
    eventsByStudent.get(key).push(event);
  }

  const rows = [];
  for (const student of students) {
    const schedule = schedulesByStudent.get(String(student._id)) ?? null;
    const workflowEvents = eventsByStudent.get(String(student._id)) ?? [];
    const awaiting = await loadAwaitingRequests(student, term);
    const syntheticEvents = awaiting.map((request) => {
      if (request.type === 'Swap') {
        return { scope: 'swap', state: 'Open', referenceId: `swap:${student.studentId}`, createdAt: request.date };
      }
      if (request.type === 'Slot change') {
        return { scope: 'changeRequest', state: 'Pending', referenceId: `change:${student.studentId}`, createdAt: request.date };
      }
      if (request.type === 'Extra-hours approval' || request.type === 'Mandatory-course removal') {
        return { scope: 'approval', state: 'Pending', referenceId: `approval:${student.studentId}`, createdAt: request.date };
      }
      if (request.type === 'Extra-hours payment') {
        return {
          scope: 'paymentChoice',
          state: 'Awaiting Payment Choice',
          referenceId: `payment:${student.studentId}`,
          createdAt: request.date,
        };
      }
      return null;
    }).filter(Boolean);
    const derived = getWorkflowStatus(
      student,
      schedule,
      getWorkflowContext([...workflowEvents, ...syntheticEvents], schedule),
    );
    rows.push({
      studentId: student.studentId,
      fullName: student.fullName,
      studentType: student.studentType,
      advisor: student.advisorId ? { fullName: student.advisorId.fullName } : null,
      workflowStatus: derived.workflowStatus,
      blockingStep: derived.blockingStep,
      awaiting,
    });
  }
  rows.sort((first, second) =>
    first.fullName.localeCompare(second.fullName, 'en', { sensitivity: 'base' }) ||
    first.studentId.localeCompare(second.studentId)
  );

  const { q, status, requestType, page } = req.validated;
  const filteredRows = filterWorkflowDashboardRows(rows, { q, status, requestType });
  const allGroups = groupWorkflowDashboard(filteredRows);
  const paged = filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  return res.json({
    term: term ? termDto(term) : null,
    items: paged,
    groups: allGroups,
    totals: workflowDashboardTotals(filteredRows),
    total: filteredRows.length,
    page,
    pageSize: PAGE_SIZE,
  });
};

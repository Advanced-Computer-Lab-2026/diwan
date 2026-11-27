import AcademicTerm from '../models/academic-term.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import GraduationPlan from '../models/graduation-plan.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import SwapRequest from '../models/swap-request.js';
import { PAYABLE_SETTLEMENT_STATUSES } from '../utils/extra-hours-activation.js';
import AppError from '../utils/app-error.js';
import { currentTerm, loadDirectoryRows, studentScope, termDto } from '../utils/student-directory.js';
import {
  buildAwaitingRequests,
  filterWorkflowDashboardRows,
  groupWorkflowDashboard,
  workflowDashboardTotals,
} from '../utils/workflow-dashboard.js';

const TERM_FIELDS = '_id season academicYear termStart termEnd advisingDeadline swapDeadline';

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
          { status: 'Approved', settlementStatus: { $in: PAYABLE_SETTLEMENT_STATUSES } },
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

// Req 122: every student's derived status and requests awaiting action in one term.
// The Coordinator picks the term; it opens on the term whose classes are running.
export const getWorkflowDashboard = async (req, res) => {
  const { termId, q, status, requestType, page } = req.validated;
  const [terms, term] = await Promise.all([
    AcademicTerm.find().select(TERM_FIELDS).sort({ termStart: 1 }).lean(),
    termId
      ? AcademicTerm.findById(termId).select(TERM_FIELDS).lean()
      : currentTerm(),
  ]);
  if (termId && !term) throw new AppError(404, 'Academic term not found');

  // The same derived status as the student list and the advising summary (never stored)
  const students = await loadDirectoryRows(studentScope('coordinator'), term);
  const rows = [];
  for (const student of students) {
    rows.push({
      studentId: student.studentId,
      fullName: student.fullName,
      studentType: student.studentType,
      advisor: student.advisor ? { fullName: student.advisor.fullName } : null,
      workflowStatus: student.workflowStatus,
      blockingStep: student.blockingStep,
      awaiting: await loadAwaitingRequests(student, term),
    });
  }
  rows.sort((first, second) =>
    first.fullName.localeCompare(second.fullName, 'en', { sensitivity: 'base' }) ||
    first.studentId.localeCompare(second.studentId)
  );

  const filteredRows = filterWorkflowDashboardRows(rows, { q, status, requestType });
  return res.json({
    term: termDto(term),
    terms: terms.map(termDto),
    items: filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    groups: groupWorkflowDashboard(filteredRows),
    totals: workflowDashboardTotals(filteredRows),
    total: filteredRows.length,
    page,
    pageSize: PAGE_SIZE,
  });
};

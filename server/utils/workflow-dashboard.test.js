import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAwaitingRequests,
  filterWorkflowDashboardRows,
  groupWorkflowDashboard,
  workflowDashboardTotals,
} from './workflow-dashboard.js';

test('awaiting logic recognizes only real pending and payment-choice statuses', () => {
  const awaiting = buildAwaitingRequests({
    swapRequests: [{ status: 'Open', createdAt: '2026-11-01T10:00:00.000Z' }],
    slotChanges: [{ status: 'Pending', createdAt: '2026-11-02T10:00:00.000Z' }],
    extraHours: [
      { status: 'Pending', createdAt: '2026-11-03T10:00:00.000Z' },
      { status: 'Approved', settlementStatus: 'Awaiting Payment Choice', decidedAt: '2026-11-04T10:00:00.000Z' },
      { status: 'Approved', settlementStatus: 'Paid', decidedAt: '2026-11-05T10:00:00.000Z' },
    ],
    mandatoryRemovals: [{ status: 'Pending', createdAt: '2026-11-06T10:00:00.000Z' }],
    exitExams: [{ status: 'Pending', createdAt: '2026-11-07T10:00:00.000Z' }],
    graduationPlans: [{ status: 'Submitted', submittedAt: '2026-11-08T10:00:00.000Z' }],
  });
  assert.deepEqual(awaiting.map(({ type, status }) => [type, status]), [
    ['Graduation plan', 'Submitted'],
    ['Exit exam', 'Pending'],
    ['Mandatory-course removal', 'Pending'],
    ['Extra-hours payment', 'Awaiting Payment Choice'],
    ['Extra-hours approval', 'Pending'],
    ['Slot change', 'Pending'],
    ['Swap', 'Open'],
  ]);
});

test('dashboard groups count students by type, request type and advisor', () => {
  const students = [
    { studentId: '64-1', studentType: 'Advising', advisor: { fullName: 'Rania' }, awaiting: [{ type: 'Swap' }] },
    { studentId: '64-2', studentType: 'Advising', advisor: null, awaiting: [{ type: 'Slot change' }, { type: 'Extra-hours approval' }] },
    { studentId: '67-1', studentType: 'Normal', advisor: null, awaiting: [] },
  ];
  assert.deepEqual(groupWorkflowDashboard(students), {
    studentType: [
      { key: 'Advising', count: 2, studentIds: ['64-1', '64-2'], awaitingCount: 2 },
      { key: 'Normal', count: 1, studentIds: ['67-1'], awaitingCount: 0 },
    ],
    requestType: [
      { key: 'Extra-hours approval', count: 1, studentIds: ['64-2'], awaitingCount: 1 },
      { key: 'Slot change', count: 1, studentIds: ['64-2'], awaitingCount: 1 },
      { key: 'Swap', count: 1, studentIds: ['64-1'], awaitingCount: 1 },
    ],
    advisor: [
      { key: 'Rania', count: 1, studentIds: ['64-1'], awaitingCount: 1 },
      { key: 'Unassigned', count: 2, studentIds: ['64-2', '67-1'], awaitingCount: 1 },
    ],
  });
  assert.deepEqual(workflowDashboardTotals(students), { students: 3, awaitingRequests: 3 });
});

test('dashboard filtering applies search, status and request type to computed rows', () => {
  const students = [
    { studentId: '64-10001', fullName: 'Sara [Alpha]', workflowStatus: 'Pending Approval', awaiting: [{ type: 'Extra-hours approval' }] },
    { studentId: '67-20002', fullName: 'Omar Beta', workflowStatus: 'Swap Request Open', awaiting: [{ type: 'Swap' }] },
  ];
  assert.deepEqual(filterWorkflowDashboardRows(students, { q: '  [ALPHA]  ' }).map((row) => row.studentId), ['64-10001']);
  assert.deepEqual(filterWorkflowDashboardRows(students, { status: 'Swap Request Open' }).map((row) => row.studentId), ['67-20002']);
  assert.deepEqual(filterWorkflowDashboardRows(students, { requestType: 'Extra-hours approval' }).map((row) => row.studentId), ['64-10001']);
});

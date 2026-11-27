import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest from '../models/swap-request.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import {
  BLOCKING_STEPS, WORKFLOW_STATUSES, getWorkflowContext, getWorkflowStatus,
} from '../services/student-workflow.js';
import { buildFilterOptions, filterOptions, loadDirectoryRows } from '../utils/student-directory.js';

const DAY = 86400000;
const openTerm = { advisingDeadline: new Date(Date.now() + 7 * DAY), swapDeadline: new Date(Date.now() + 7 * DAY) };
const closedTerm = { advisingDeadline: new Date(Date.now() - 7 * DAY), swapDeadline: new Date(Date.now() - 7 * DAY) };
const at = (minutes) => new Date(Date.UTC(2026, 0, 1, 0, minutes));
const event = (scope, state, minutes, referenceId = 'request-1') => ({ scope, state, referenceId, createdAt: at(minutes) });
const assigned = { status: 'Processed' };

const resolve = (studentType, schedule, events = [], term = openTerm, advisorId = 'advisor') => {
  const { workflowStatus, blockingStep } = getWorkflowStatus(
    { studentType, advisorId }, schedule, getWorkflowContext(events, schedule, term),
  );
  return [workflowStatus, blockingStep];
};

test('Req 6: every Normal-student status comes from the schedule and swap events', () => {
  const groupSchedule = { status: 'Ready for Student Review', templateId: 'template', slotIds: ['slot'] };
  const cases = [
    [null, [], openTerm, 'Not Assigned', BLOCKING_STEPS.assignGroup],
    [assigned, [], openTerm, 'Schedule Assigned', BLOCKING_STEPS.none],
    [groupSchedule, [], openTerm, 'Schedule Assigned', BLOCKING_STEPS.none],
    [assigned, [event('swap', 'Open', 1)], openTerm, 'Swap Request Open', BLOCKING_STEPS.swapMatch],
    [assigned, [event('swap', 'Open', 1), event('swap', 'Completed', 2)], openTerm, 'Swap Completed', BLOCKING_STEPS.none],
    [assigned, [event('swap', 'Open', 1), event('swap', 'Withdrawn', 2)], openTerm, 'Swap Withdrawn', BLOCKING_STEPS.none],
    [assigned, [event('swap', 'Open', 1), event('swap', 'Expired', 2)], openTerm, 'Swap Expired', BLOCKING_STEPS.none],
    // Req 38: past the swap deadline an open request is expired before any endpoint records it
    [assigned, [event('swap', 'Open', 1)], closedTerm, 'Swap Expired', BLOCKING_STEPS.none],
    // A newer request replaces the outcome of an older one
    [assigned, [event('swap', 'Withdrawn', 1, 'a'), event('swap', 'Open', 2, 'b')], openTerm, 'Swap Request Open', BLOCKING_STEPS.swapMatch],
    [{ status: 'Draft', templateId: 'template', slotIds: ['slot'] }, [], openTerm, null, null],
    [{ status: 'Ready for Student Review' }, [], openTerm, null, null],
  ];
  for (const [schedule, events, term, status, step] of cases) {
    assert.deepEqual(resolve('Normal', schedule, events, term), [status, step], `${status} ${JSON.stringify(events)}`);
  }
});

test('Req 6: every Advising-student status comes from the schedule and workflow events', () => {
  const draft = { status: 'Draft' };
  const review = { status: 'Ready for Student Review' };
  const cases = [
    [null, [], openTerm, 'Not Started', BLOCKING_STEPS.courseSelection],
    [draft, [], openTerm, 'Draft', BLOCKING_STEPS.courseSelection],
    [review, [event('validation', 'Valid', 1, null)], openTerm, 'Ready for Student Review', BLOCKING_STEPS.studentReview],
    [review, [event('changeRequest', 'Pending', 1)], openTerm, 'Change Request Pending', BLOCKING_STEPS.slotChangeDecision],
    [review, [event('changeRequest', 'Pending', 1), event('changeRequest', 'Resolved', 2)], openTerm, 'Ready for Student Review', BLOCKING_STEPS.studentReview],
    [draft, [event('approval', 'Pending', 1)], openTerm, 'Pending Approval', BLOCKING_STEPS.coordinatorApproval],
    [draft, [event('approval', 'Pending', 1), event('approval', 'Resolved', 2), event('paymentChoice', 'Awaiting Payment Choice', 3)],
      openTerm, 'Awaiting Payment Choice', BLOCKING_STEPS.paymentChoice],
    [review, [event('paymentChoice', 'Awaiting Payment Choice', 1), event('paymentChoice', 'Deferred to Next Installment', 2)],
      openTerm, 'Deferred to Next Installment', BLOCKING_STEPS.studentReview],
    [review, [event('paymentChoice', 'Deferred to Next Installment', 1)], closedTerm, 'Deferred to Next Installment', BLOCKING_STEPS.processing],
    [review, [event('paymentChoice', 'Awaiting Payment Choice', 1), event('paymentChoice', 'Resolved', 2)], openTerm, 'Ready for Student Review', BLOCKING_STEPS.studentReview],
    // Req 6: once the advising deadline day has passed, student review is over
    [review, [], closedTerm, 'Ready to Process', BLOCKING_STEPS.processing],
    [review, [event('studentReview', 'Reviewed', 1, null)], openTerm, 'Ready to Process', BLOCKING_STEPS.processing],
    [{ status: 'Processed' }, [event('changeRequest', 'Pending', 1)], openTerm, 'Processed', BLOCKING_STEPS.none],
    [draft, [event('validation', 'Valid', 1, null), event('scheduleLifecycle', 'Reopened', 2, null)], openTerm, 'Reopened', BLOCKING_STEPS.courseSelection],
    // Req 82: Reopened lasts through edits until the draft is validated again
    [draft, [event('scheduleLifecycle', 'Reopened', 1, null), event('validation', 'Valid', 2, null)], openTerm, 'Draft', BLOCKING_STEPS.courseSelection],
    [{ status: 'Unknown' }, [], openTerm, null, null],
  ];
  for (const [schedule, events, term, status, step] of cases) {
    assert.deepEqual(resolve('Advising', schedule, events, term), [status, step], `${status} ${JSON.stringify(events)}`);
  }
  assert.deepEqual(resolve('Advising', null, [], openTerm, null), ['Not Started', BLOCKING_STEPS.assignAdvisor]);
  const reached = new Set([
    ...cases.map((row) => row[3]), 'Processed',
  ]);
  for (const status of WORKFLOW_STATUSES.Advising) assert.ok(reached.has(status), status);
});

test('Req 6, 52: the directory reads events and pending requests from the current term only', async (t) => {
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  // Only disposable test data; never use the application's database or seed.
  await mongoose.connect(mongo.getUri('student_workflow_test'));
  const term = { _id: new mongoose.Types.ObjectId(), ...openTerm };
  const otherTermId = new mongoose.Types.ObjectId();
  const userTime = new Date('2026-01-01');
  const scheduleTime = new Date('2026-02-01');
  const eventTime = new Date('2026-03-01');
  const make = (n, studentType, extra = {}) => ({
    _id: new mongoose.Types.ObjectId(), role: 'student', studentType, fullName: `Student ${n}`,
    email: `workflow${n}@student.guc.edu.eg`, studentId: `64-${10000 + n}`,
    createdAt: userTime, updatedAt: userTime, ...extra,
  });
  const normal = make(0, 'Normal');
  const advising = make(1, 'Advising', { advisorId: new mongoose.Types.ObjectId() });
  const quiet = make(2, 'Advising');
  await Student.collection.insertMany([normal, advising, quiet]);
  await StudentSchedule.collection.insertMany([
    { studentId: normal._id, termId: term._id, status: 'Processed', updatedAt: scheduleTime },
    { studentId: advising._id, termId: term._id, status: 'Ready for Student Review', updatedAt: scheduleTime },
  ]);
  const swapId = new mongoose.Types.ObjectId();
  const extraId = new mongoose.Types.ObjectId();
  await StudentWorkflowEvent.collection.insertMany([
    { studentId: normal._id, termId: term._id, scope: 'swap', state: 'Open', referenceId: String(swapId), createdAt: eventTime },
    { studentId: advising._id, termId: term._id, scope: 'paymentChoice', state: 'Awaiting Payment Choice', referenceId: String(extraId), createdAt: eventTime },
    // Another term's events never change this term's status
    { studentId: quiet._id, termId: otherTermId, scope: 'approval', state: 'Pending', referenceId: 'old', createdAt: eventTime },
  ]);
  await SwapRequest.collection.insertOne({ _id: swapId, studentId: normal._id, termId: term._id, status: 'Open' });
  await ExtraHoursRequest.collection.insertMany([
    { _id: extraId, studentId: advising._id, termId: term._id, status: 'Approved', settlementStatus: 'Awaiting Payment Choice' },
    { studentId: quiet._id, termId: otherTermId, status: 'Pending' },
  ]);
  await SlotChangeRequest.collection.insertOne({ studentId: advising._id, termId: term._id, status: 'Pending' });
  await MandatoryCourseRemoval.collection.insertOne({ studentId: advising._id, termId: term._id, status: 'Rejected' });
  await ExitExamRequest.collection.insertOne({ studentId: advising._id, status: 'Pending' });

  const byId = async (currentTerm = term) => new Map(
    (await loadDirectoryRows({ role: 'student' }, currentTerm)).map((row) => [String(row._id), row]),
  );
  let rows = await byId();
  const normalRow = rows.get(String(normal._id));
  assert.deepEqual([normalRow.workflowStatus, normalRow.blockingStep], ['Swap Request Open', BLOCKING_STEPS.swapMatch]);
  assert.deepEqual(normalRow.pendingRequestTypes, ['swap']);
  assert.deepEqual(normalRow.lastUpdated, eventTime);
  const advisingRow = rows.get(String(advising._id));
  assert.equal(advisingRow.workflowStatus, 'Awaiting Payment Choice');
  assert.deepEqual(advisingRow.pendingRequestTypes.sort(), ['exitExam', 'paymentChoice', 'slotChange']);
  const quietRow = rows.get(String(quiet._id));
  assert.deepEqual([quietRow.workflowStatus, quietRow.blockingStep], ['Not Started', BLOCKING_STEPS.assignAdvisor]);
  assert.deepEqual(quietRow.pendingRequestTypes, []);
  assert.deepEqual(quietRow.lastUpdated, userTime);

  // Req 38: past the swap deadline the open request no longer counts as pending
  rows = await byId({ ...term, swapDeadline: closedTerm.swapDeadline });
  assert.equal(rows.get(String(normal._id)).workflowStatus, 'Swap Expired');
  assert.deepEqual(rows.get(String(normal._id)).pendingRequestTypes, []);

  // Without a term only the term-less exit exam is pending and no workflow is available
  rows = await byId(null);
  for (const row of rows.values()) assert.equal(row.workflowStatus, null);
  assert.deepEqual(rows.get(String(advising._id)).pendingRequestTypes, ['exitExam']);

  const options = await filterOptions({ role: 'student' }, term);
  assert.deepEqual(options.workflowStatus.map(({ value }) => value).sort(), [
    '', ...WORKFLOW_STATUSES.Normal, ...WORKFLOW_STATUSES.Advising, 'not-available',
  ].sort());
  assert.deepEqual(options.pendingRequestType.map(({ value }) => value).sort(), [
    '', 'exitExam', 'extraHours', 'mandatoryCourseRemoval', 'none', 'paymentChoice', 'slotChange', 'swap',
  ]);
  const advisingOnly = buildFilterOptions([...(await byId()).values()].filter((row) => row.studentType === 'Advising'));
  assert.equal(advisingOnly.pendingRequestType.some(({ value }) => value === 'swap'), false);
  assert.equal(advisingOnly.workflowStatus.some(({ value }) => value === 'Swap Request Open'), false);
});

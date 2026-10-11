import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import { getSprintOneWorkflowStages, sprintOneWorkflowStates } from '../services/student-workflow.js';
import { directoryPipeline, filterOptions, workflowMatch } from '../utils/student-directory.js';

test('Sprint 1 directory uses shared schedule-only stages and ignores Sprint 2 events', async (t) => {
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  // Only disposable test data; never use the application's database or seed.
  await mongoose.connect(mongo.getUri('student_workflow_test'));
  const term = { _id: new mongoose.Types.ObjectId() };
  const userTime = new Date('2026-01-01');
  const scheduleTime = new Date('2026-02-01');
  const fixtures = [
    ['Normal', null, 'Not Assigned', 'Coordinator must assign a group'],
    ['Normal', { status: 'Draft', templateId: new mongoose.Types.ObjectId(), slotIds: [new mongoose.Types.ObjectId()] }, null, null],
    ['Normal', { status: 'Ready for Student Review' }, null, null],
    ['Normal', { status: 'Ready for Student Review', templateId: new mongoose.Types.ObjectId() }, null, null],
    ['Normal', { status: 'Ready for Student Review', templateId: new mongoose.Types.ObjectId(), slotIds: [new mongoose.Types.ObjectId()] }, 'Schedule Assigned', 'None'],
    ['Normal', { status: 'Processed' }, 'Schedule Assigned', 'None'],
    ['Advising', null, 'Not Started', 'Advisor assignment'],
    ['Advising', null, 'Not Started', 'Advisor course selection', new mongoose.Types.ObjectId()],
    ['Advising', { status: 'Draft' }, 'Draft', 'Advisor course selection'],
    ['Advising', { status: 'Ready for Student Review' }, 'Ready for Student Review', 'Student review'],
    ['Advising', { status: 'Processed' }, 'Processed', 'None'],
    ['Advising', { status: 'Pending Approval' }, null, null],
    ['Normal', { status: 'Unknown' }, null, null],
  ];
  const students = fixtures.map(([studentType, , , , advisorId], index) => ({
    _id: new mongoose.Types.ObjectId(), role: 'student', studentType, advisorId,
    email: `workflow${index}@student.guc.edu.eg`,
    studentId: `64-${10000 + index}`, createdAt: userTime, updatedAt: userTime,
  }));
  await Student.collection.insertMany(students);
  await StudentSchedule.collection.insertMany(fixtures.flatMap(([, schedule], index) => schedule ? [{
    ...schedule, studentId: students[index]._id, termId: term._id, updatedAt: scheduleTime,
  }] : []));
  const scope = { role: 'student' };
  assert.deepEqual(directoryPipeline(scope, term).slice(-2), getSprintOneWorkflowStages(true));
  assert.deepEqual(directoryPipeline(scope, null).slice(-2), getSprintOneWorkflowStages(false));
  const read = (currentTerm = term) => Student.aggregate(directoryPipeline(scope, currentTerm));
  const before = await read();
  await StudentWorkflowEvent.collection.insertMany(students.flatMap((student) => [
    ['swap', 'Open'], ['changeRequest', 'Pending'], ['approval', 'Pending'],
    ['paymentChoice', 'Awaiting Payment Choice'], ['studentReview', 'Reviewed'],
    ['scheduleLifecycle', 'Reopened'], ['validation', 'Valid'],
  ].map(([eventScope, state]) => ({
    studentId: student._id, termId: term._id, scope: eventScope, state,
    referenceId: 'test-request', createdAt: new Date('2099-01-01'),
  }))));
  const after = await read();
  assert.deepEqual(after, before);
  for (let index = 0; index < fixtures.length; index++) {
    const row = after.find((student) => student._id.equals(students[index]._id));
    assert.deepEqual([row.workflowStatus, row.blockingStep], fixtures[index].slice(2, 4));
    assert.deepEqual(row.lastUpdated, fixtures[index][1] ? scheduleTime : userTime);
  }
  const options = await filterOptions(scope, term);
  assert.deepEqual(options.workflowStatus.map(({ value }) => value).sort(), [
    '', ...Object.values(sprintOneWorkflowStates).flat(), 'not-available',
  ].sort());
  const knownNone = await Student.aggregate([
    ...directoryPipeline(scope, term), { $match: workflowMatch({ blockingStep: 'None' }) },
  ]);
  const unavailable = await Student.aggregate([
    ...directoryPipeline(scope, term), { $match: workflowMatch({ blockingStep: 'not-available' }) },
  ]);
  assert.equal(knownNone.length, 3);
  assert.equal(unavailable.length, 5);
  for (const row of await read(null)) {
    assert.equal(row.workflowStatus, null);
    assert.equal(row.blockingStep, null);
    assert.deepEqual(row.lastUpdated, userTime);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Advisor from '../models/advisor.js';
import StudentSchedule from '../models/student-schedule.js';
import ScheduleActivity from '../models/schedule-activity.js';
import Student from '../models/student.js';
import { seedScheduleActivity } from '../seed/schedule-activity-seed.js';

// Req 123-126: the sample history keeps the dates in the data file, so the date filter (req 124) can be tried.
// createdAt is read-only in Mongoose, so a plain Model.updateOne would silently keep the seeding time.
test('schedule activity seed keeps each entry on its own date', async (t) => {
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('schedule_activity_seed_test'));

  const advisor = await Advisor.create({ fullName: 'Advisor', email: 'advisor@guc.edu.eg', passwordHash: 'test' });
  const student = await Student.create({
    fullName: 'Student', email: 'student@student.guc.edu.eg', passwordHash: 'test', studentId: '64-19017',
    advisorId: advisor._id, studentType: 'Advising', currentSemester: 5,
  });
  const termId = new mongoose.Types.ObjectId();
  const reopenedAt = new Date('2026-10-12T11:00:00Z');
  const finalDate = new Date('2026-10-14T13:00:00Z');
  await StudentSchedule.insertMany([{
    studentId: student._id, termId, status: 'Processed', createdAt: new Date('2026-10-01'), updatedAt: finalDate,
    reopenHistory: [{ reopenedAt, reopenedBy: advisor._id, reason: 'Tutorial moved' }],
  }], { timestamps: false });
  await seedScheduleActivity({ termId });
  const saved = await ScheduleActivity.find().sort({ createdAt: 1 }).lean();
  assert.deepEqual(saved.map((row) => [row.action, row.scheduleVersion]), [['Processed', 1], ['Reopened', 1], ['Processed', 2]]);
  assert.deepEqual(saved[1].createdAt, reopenedAt);
  assert.deepEqual(saved[2].createdAt, finalDate);
  assert.equal(saved[1].reason, 'Tutorial moved');
  assert.ok(saved.every((row) => row.studentId.equals(student._id) && row.performedBy.equals(advisor._id)));
});

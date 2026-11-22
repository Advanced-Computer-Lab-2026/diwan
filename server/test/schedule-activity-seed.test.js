import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import ScheduleActivity from '../models/schedule-activity.js';
import Student from '../models/student.js';
import { scheduleActivity } from '../seed/data/schedule-activity.js';
import { seedScheduleActivity } from '../seed/schedule-activity-seed.js';

// Req 123-126: the sample history keeps the dates in the data file, so the date filter (req 124) can be tried.
// createdAt is read-only in Mongoose, so a plain Model.updateOne would silently keep the seeding time.
test('schedule activity seed keeps each entry on its own date', async (t) => {
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('schedule_activity_seed_test'));

  const passwordHash = 'not-used';
  for (const studentId of new Set(scheduleActivity.map((entry) => entry.studentId))) {
    await Student.create({
      fullName: `Student ${studentId}`, email: `s${studentId}@student.guc.edu.eg`, passwordHash, studentId,
      studentType: 'Advising', major: 'CS', currentSemester: 5, isActive: true,
    });
  }
  for (const email of new Set(scheduleActivity.map((entry) => entry.staffEmail))) {
    const Model = email.startsWith('tarek.') ? Coordinator : Advisor;
    await Model.create({ fullName: email.split('@')[0], email, passwordHash });
  }

  assert.match(await seedScheduleActivity({ termId: new mongoose.Types.ObjectId() }), new RegExp(`${scheduleActivity.length} schedule activity`));
  const saved = await ScheduleActivity.find().sort({ createdAt: 1 }).lean();
  assert.deepEqual(saved.map((entry) => entry.createdAt.toISOString()), scheduleActivity.map((entry) => entry.date).sort());
  assert.ok(new Set(saved.map((entry) => entry.createdAt.toISOString().slice(0, 10))).size > 1, 'entries are spread over several days');
});

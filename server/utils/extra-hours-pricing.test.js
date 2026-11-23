import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import GraduationPlan from '../models/graduation-plan.js';
import {
  getExtraHoursLimit, getStudentExtraHoursLimit, isGraduatingWithinYear, isProbation, priceExtraHours,
} from './extra-hours-pricing.js';

test('not graduating within a year: at most three hours above the standard allowance', () => {
  assert.equal(getExtraHoursLimit({ currentSemester: 7, gpa: 2 }), 31);
  assert.equal(getExtraHoursLimit({ currentSemester: 9, gpa: 2 }), 27);
});

test('graduating within a year: up to 34 total hours', () => {
  assert.equal(getExtraHoursLimit({ currentSemester: 3, gpa: 2 }), 34);
  assert.equal(getExtraHoursLimit({ currentSemester: 9, gpa: 2 }, { graduatingWithinYear: true }), 34);
  assert.equal(getExtraHoursLimit({ currentSemester: 7, gpa: 2 }, { graduatingWithinYear: true }), 34);
});

test('probation students cannot get an increase, even when graduating', () => {
  assert.equal(isProbation({ gpa: 3.7 }), true);
  assert.equal(isProbation({ gpa: 3.69 }), false);
  assert.equal(isProbation({ gpa: null }), false);
  assert.equal(getExtraHoursLimit({ currentSemester: 7, gpa: 3.7 }, { graduatingWithinYear: true }), 21);
});

test('an Accepted graduation plan marks the student as graduating within a year (reqs 83, 113)', async (t) => {
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('extra_hours_graduating_test'));
  const studentId = new mongoose.Types.ObjectId();
  const advisorId = new mongoose.Types.ObjectId();
  assert.equal(await isGraduatingWithinYear(studentId), false);
  assert.equal(await getStudentExtraHoursLimit({ _id: studentId, currentSemester: 9, gpa: 2 }), 27);

  const plan = await GraduationPlan.create({
    studentId, createdBy: advisorId, status: 'Draft', entries: [],
  });
  assert.equal(await isGraduatingWithinYear(studentId), false);

  await GraduationPlan.updateOne({ _id: plan._id }, { $set: { status: 'Accepted', submittedAt: new Date() } });
  assert.equal(await isGraduatingWithinYear(studentId), true);
  assert.equal(await getStudentExtraHoursLimit({ _id: studentId, currentSemester: 9, gpa: 2 }), 34);
});

test('a semester without an allowance has no limit to give', () => {
  assert.equal(getExtraHoursLimit({ currentSemester: 2, gpa: 2 }), null);
});

test('repeated hours cost EGP 1,000 each and new hours EGP 800 each', () => {
  const { items, totalHours, totalCost } = priceExtraHours([
    { creditHours: 4, isRepeated: true },
    { creditHours: 2, isRepeated: false },
  ]);
  assert.deepEqual(items.map(({ pricePerHour: price, subtotal }) => [price, subtotal]), [[1000, 4000], [800, 1600]]);
  assert.equal(totalHours, 6);
  assert.equal(totalCost, 5600);
});

test('a price already recorded on a request is kept', () => {
  assert.equal(priceExtraHours([{ creditHours: 2, isRepeated: true, pricePerHour: 500 }]).totalCost, 1000);
});

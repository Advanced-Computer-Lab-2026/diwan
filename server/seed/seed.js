import dotenv from 'dotenv';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import connectDB from '../config/db.js';

// Importing every model registers its collection, so the wipe below clears all of them
import '../models/index.js';
import '../models/academic-term.js';
import AcademicRecord from '../models/academic-record.js';
import '../models/course-offering.js';
import '../models/instructor.js';
import '../models/notification.js';
import '../models/schedule-template.js';
import '../models/scheduling-preference.js';
import '../models/slot.js';
import '../models/student-schedule.js';
import WalletTransaction from '../models/wallet-transaction.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Course from '../models/course.js';
import Student from '../models/student.js';
import User from '../models/user.js';
import AcademicTerm from '../models/academic-term.js';
import SchedulingPreference from '../models/scheduling-preference.js';
import { seedNotifications } from './notifications-seed.js';

import { admin, coordinator, otherCoordinators, advisors, advisingStudents, normalStudents } from './data/users.js';
import { courses } from './data/courses.js';
import { academicRecords } from './data/academic-records.js';
import { walletTransactions } from './data/wallet.js';
import { schedulingPreferences } from './data/scheduling-preferences.js';
import { seedSchedules } from './schedules-seed.js';
import { seedAdvisingSchedules } from './advising-schedules-seed.js';
import { seedMandatoryCourseRemovals } from './mandatory-course-removals-seed.js';
import { seedExtraHoursRequests } from './extra-hours-requests-seed.js';
import { seedExitExamRequests } from './exit-exam-requests-seed.js';
import { seedSemesterGpas } from './semester-gpas-seed.js';
import { seedPayments } from './payments-seed.js';
import { seedSwapRequests } from './swap-requests-seed.js';
import { seedSlotChangeRequests } from './slot-change-requests-seed.js';
import { seedScheduleActivity } from './schedule-activity-seed.js';
import { seedGraduationPlans } from './graduation-plans-seed.js';
import { seedScheduleLifecycle } from './schedule-lifecycle-seed.js';
import { seedOfferingDuplication } from './offering-duplication-seed.js';
import { seedFutureTerms } from './future-terms-seed.js';

dotenv.config();

const seed = async () => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to seed a production database');
  }
  if (!process.env.SEED_PASSWORD) {
    throw new Error('Set SEED_PASSWORD in server/.env');
  }

  await connectDB();

  // 1. Start from an empty database, so running the seed twice gives the same result
  for (const collection of Object.values(mongoose.connection.collections)) {
    await collection.deleteMany({});
  }

  // 2. Every seeded account shares one password, stored hashed
  const passwordHash = await bcrypt.hash(process.env.SEED_PASSWORD, 10);

  // 3. Staff
  const adminDoc = await Admin.create({ ...admin, passwordHash });
  const coordinatorDoc = await Coordinator.create({ ...coordinator, passwordHash });
  await Coordinator.insertMany(otherCoordinators.map((other) => ({ ...other, passwordHash })));

  if (!(await AcademicTerm.countDocuments())) {
    const now = new Date();
    // Req 121: 7 days away so advising stays open a week; notifications-seed writes the in-app
    // reminders and claims AdvisingReminder rows (no emails on seed or first server start)
    const springDeadline = new Date(now.getTime() + 7 * 86400000);
    const winterStart = new Date(now.getFullYear(), 10, 1);
    const winterEnd = new Date(now.getFullYear() + 1, 0, 31);
    const springStart = new Date(now.getFullYear() + 1, 1, 1);
    const springEnd = new Date(now.getFullYear() + 1, 6, 30);
    await AcademicTerm.create([
      {
        season: 'Winter', academicYear: `${now.getFullYear()}/${now.getFullYear() + 1}`,
        termStart: winterStart, termEnd: winterEnd, teachingStart: winterStart,
        teachingEnd: winterEnd, advisingDeadline: new Date(now.getTime() - 86400000),
        swapDeadline: winterStart, createdBy: adminDoc._id,
      },
      {
        season: 'Spring', academicYear: `${now.getFullYear()}/${now.getFullYear() + 1}`,
        termStart: springStart, termEnd: springEnd, teachingStart: springStart,
        teachingEnd: springEnd, advisingDeadline: springDeadline,
        swapDeadline: springStart, createdBy: adminDoc._id,
      },
    ]);
  }

  const advisorDocs = await Advisor.insertMany(
    advisors.map(({ wasRemoved = false, ...advisor }) => ({
      ...advisor,
      passwordHash,
      // wasRemoved: added then removed (addedBy stays); Heba was never added
      addedBy: advisor.inAdvisingSystem || wasRemoved ? coordinatorDoc._id : null,
      addedAt: advisor.inAdvisingSystem || wasRemoved ? new Date(Date.now() - 90 * 86400000) : null,
    }))
  );
  const advisorIdByEmail = new Map(advisorDocs.map((advisor) => [advisor.email, advisor._id]));

  // 4. Students. advisorEmail in the data becomes the advisor's real _id.
  // previousAdvisorEmail / advisorRemoved build reassignment and removal history (reqs 12, 14).
  await Student.insertMany(
    advisingStudents.map(({
      advisorEmail, previousAdvisorEmail = null, advisorRemoved = false, ...student
    }) => {
      const advisorId = advisorEmail ? advisorIdByEmail.get(advisorEmail) : null;
      if (advisorEmail && !advisorId) {
        throw new Error(`${student.fullName}: no advisor with email ${advisorEmail}`);
      }
      const previousAdvisorId = previousAdvisorEmail ? advisorIdByEmail.get(previousAdvisorEmail) : null;
      if (previousAdvisorEmail && !previousAdvisorId) {
        throw new Error(`${student.fullName}: no previous advisor with email ${previousAdvisorEmail}`);
      }
      const assignedAt = new Date(Date.now() - 60 * 86400000);
      const reassignedAt = new Date(Date.now() - 20 * 86400000);
      const removedAt = new Date(Date.now() - 10 * 86400000);
      let advisorHistory = [];
      if (previousAdvisorId && advisorId) {
        advisorHistory = [
          { advisorId: previousAdvisorId, assignedBy: coordinatorDoc._id, assignedAt, endedAt: reassignedAt, endReason: 'reassigned' },
          { advisorId, assignedBy: coordinatorDoc._id, assignedAt: reassignedAt },
        ];
      } else if (previousAdvisorId && advisorRemoved) {
        advisorHistory = [
          { advisorId: previousAdvisorId, assignedBy: coordinatorDoc._id, assignedAt, endedAt: removedAt, endReason: 'advisorRemoved' },
        ];
      } else if (advisorId) {
        advisorHistory = [{ advisorId, assignedBy: coordinatorDoc._id, assignedAt }];
      }
      return {
        ...student,
        studentType: 'Advising',
        passwordHash,
        advisorId,
        assignedBy: advisorId || previousAdvisorId ? coordinatorDoc._id : null,
        advisorRemovedAt: advisorRemoved ? removedAt : null,
        advisorHistory,
      };
    })
  );
  await Student.insertMany(
    normalStudents.map((student) => ({ ...student, studentType: 'Normal', passwordHash }))
  );

  const springTerm = await AcademicTerm.findOne({ season: 'Spring' }).lean();
  const advisingStudentDocs = await Student.find({ studentType: 'Advising' }).select('_id studentId').lean();
  const studentById = new Map(advisingStudentDocs.map((student) => [student.studentId, student._id]));
  await SchedulingPreference.insertMany(
    schedulingPreferences.map(({ studentId, ...preference }) => ({
      ...preference, studentId: studentById.get(studentId), termId: springTerm._id,
    }))
  );

  // 5. Courses. Give every course its _id up front, so prerequisites (codes) can become ids
  const courseIdByCode = new Map(courses.map((course) => [course.code, new mongoose.Types.ObjectId()]));

  await Course.insertMany(
    courses.map((course) => ({
      ...course,
      _id: courseIdByCode.get(course.code),
      prerequisites: course.prerequisites.map((code) => {
        const id = courseIdByCode.get(code);
        if (!id) throw new Error(`${course.code}: unknown prerequisite ${code}`);
        return id;
      }),
      createdBy: adminDoc._id,
    }))
  );

  const academicRecordDocs = academicRecords.map(({ studentId, courseCode, ...record }) => {
    const student = studentById.get(studentId);
    const courseId = courseIdByCode.get(courseCode);
    if (!student) throw new Error(`Academic record: no student with ID ${studentId}`);
    if (!courseId) throw new Error(`Academic record: no course with code ${courseCode}`);
    return { ...record, studentId: student, courseId };
  });
  await AcademicRecord.insertMany(academicRecordDocs);
  const recordsByResult = Object.fromEntries(
    ['passed', 'failed', 'unattended', 'current'].map((result) => [
      result, academicRecordDocs.filter((record) => record.result === result).length,
    ])
  );
  console.log(`Seeded academic records: ${JSON.stringify(recordsByResult)}`);

  // 6. Wallet history (req 89). Keep a running balance, so balanceAfter and walletBalance always match
  const balances = new Map();
  const walletDocs = [];
  for (const { studentEmail, type, amount, reference, date } of walletTransactions) {
    const student = await Student.findOne({ email: studentEmail, studentType: 'Advising' });
    if (!student) throw new Error(`Wallet: no advising student with email ${studentEmail}`);
    const balanceAfter = (balances.get(studentEmail) ?? 0) + (type === 'credit' ? amount : -amount);
    if (balanceAfter < 0) throw new Error(`Wallet: ${studentEmail} would go below zero`);
    balances.set(studentEmail, balanceAfter);
    walletDocs.push({ studentId: student._id, type, amount, reference, balanceAfter, createdAt: new Date(date) });
  }
  // timestamps: false keeps the sample dates instead of stamping everything with "now"
  await WalletTransaction.insertMany(walletDocs, { timestamps: false });
  for (const [email, walletBalance] of balances) {
    await Student.updateOne({ email }, { walletBalance });
  }

  console.log(
    `Seeded: 1 admin, ${1 + otherCoordinators.length} coordinators, ${advisorDocs.length} advisors, ` +
      `${advisingStudents.length} advising + ${normalStudents.length} normal students, ${courses.length} courses, ` +
      `${walletDocs.length} wallet transactions`
  );

  // 7. Schedule views (reqs 31-33): CS semester 5 offerings in the Winter term from step 3, a template and student schedules
  console.log(await seedSchedules({ adminId: adminDoc._id, coordinatorId: coordinatorDoc._id }));
  console.log(await seedAdvisingSchedules({ adminId: adminDoc._id }));
  console.log(await seedMandatoryCourseRemovals({ coordinatorId: coordinatorDoc._id }));
  console.log(await seedExtraHoursRequests({ coordinatorId: coordinatorDoc._id }));
  console.log(await seedExitExamRequests({ coordinatorId: coordinatorDoc._id }));
  // 8. Semester GPA history (req 118), the year before the seeded Winter term
  const winterTerm = await AcademicTerm.findOne({ season: 'Winter' }).sort({ termStart: -1 }).lean();
  console.log(await seedSemesterGpas({ adminId: adminDoc._id, firstYear: Number(winterTerm.academicYear.slice(0, 4)) }));
  console.log(await seedPayments({ coordinatorId: coordinatorDoc._id }));
  console.log(await seedSwapRequests({ coordinatorId: coordinatorDoc._id }));
  console.log(await seedSlotChangeRequests({ coordinatorId: coordinatorDoc._id }));
  console.log(await seedScheduleActivity({ termId: springTerm._id }));
  // After every seed that picks the latest Winter, before graduation plans need the next terms
  console.log(await seedFutureTerms({ adminId: adminDoc._id }));
  console.log(await seedGraduationPlans({ coordinatorId: coordinatorDoc._id }));
  console.log(await seedScheduleLifecycle({ adminId: adminDoc._id, coordinatorId: coordinatorDoc._id }));
  console.log(await seedOfferingDuplication({ adminId: adminDoc._id }));
  // 9. Notifications (reqs 5, 117-121), built from the records seeded above
  console.log(await seedNotifications());
};

seed()
  .catch((error) => {
    console.error(`Seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import User from '../models/user.js';
import { WEEK_DAYS } from '../utils/schedule-view.js';
import { validateTermBody } from '../validators/catalogue-validators.js';
import {
  advisingDraftQaInstructor, advisingDraftQaPeriods, advisingDraftQaStudents, advisingDraftQaTerm,
} from './data/advising-draft-qa.js';
import { courses as curriculum } from '../seed/data/courses.js';
import { admin, advisors, coordinator } from '../seed/data/users.js';

const COMPONENTS = { Lecture: 'lectureHours', Tutorial: 'tutorialHours', Lab: 'labHours' };
const ENGLISH_CODES = ['AS 102', 'SM 101', 'CPS 402', 'RPW 401'];
const qaId = (label) => new mongoose.Types.ObjectId(createHash('sha256')
  .update(`diwan:req73-74:advising-draft-qa:v1:${label}`).digest('hex').slice(0, 24));
const fail = (message) => { throw new Error(`Advising QA: ${message}`); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const identityMatches = (doc, identity) => Object.entries(identity).every(([key, value]) => same(doc[key], value));
const identityFilter = (identity) => ({ $or: [
  { _id: identity._id }, Object.fromEntries(Object.entries(identity).filter(([key]) => key !== '_id')),
] });
const PRIVATE_FIELDS = { passwordHash: 0, resetOtp: 0, resetOtpExpiry: 0, resetOtpSentAt: 0, resetOtpAttempts: 0, tokenVersion: 0 };

// Req 73-74: tests simulate persisted Group 3 output; there is no application or manual seed entry point.
export const createAdvisingDraftFixtures = async ({ password } = {}) => {
  if (process.env.NODE_ENV !== 'test') fail('fixture creation is test-only; NODE_ENV must be test.');
  if (typeof password !== 'string' || !password.trim()) fail('a fixture password is required.');
  if (mongoose.connection.readyState !== 1) fail('connect the isolated test database first.');

  const actorSpecs = [
    { ...admin, role: 'admin' }, { ...coordinator, role: 'coordinator' },
    { ...advisors.find(({ email }) => email === 'rania.fouad@guc.edu.eg'), role: 'advisor' },
  ];
  const actors = [];
  for (const spec of actorSpecs) {
    const matches = await User.find({ $or: [{ email: spec.email }, { fullName: spec.fullName }] })
      .select('_id fullName email role isActive inAdvisingSystem').lean();
    if (matches.length !== 1 || !identityMatches(matches[0], spec) || matches[0].isActive !== true ||
        (spec.role === 'advisor' && matches[0].inAdvisingSystem !== true)) {
      fail(`expected active ${spec.fullName} (${spec.role}) with the seed email and advising membership.`);
    }
    actors.push(matches[0]);
  }
  const [mona, tarek, rania] = actors;
  const termId = qaId('term:Winter:2030/2031');
  const terms = await AcademicTerm.find().lean();
  const existingTerm = terms.find(({ _id }) => String(_id) === String(termId));
  const termBody = Object.fromEntries(Object.entries(advisingDraftQaTerm)
    .map(([key, value]) => [key, value instanceof Date ? value.toISOString().slice(0, 10) : value]));
  const termValidation = validateTermBody(termBody, { terms: terms.filter(({ _id }) => String(_id) !== String(termId)) });
  if (termValidation.details.length) fail(`QA term is unavailable: ${termValidation.details.map(({ message }) => message).join(' ')}`);
  if (existingTerm && (existingTerm.season !== advisingDraftQaTerm.season || existingTerm.academicYear !== advisingDraftQaTerm.academicYear)) {
    fail('QA term identity collision.');
  }

  const catalogue = await Course.find().lean();
  const byCode = new Map(catalogue.map((course) => [course.code, course]));
  const selectedCodes = [...new Set(advisingDraftQaStudents.flatMap(({ selected }) => selected))];
  const requiredCodes = new Set([
    ...catalogue.filter(({ studyPlan }) => studyPlan?.some(({ major, semester }) => major === 'CS' && semester <= 6)).map(({ code }) => code),
    ...ENGLISH_CODES, ...selectedCodes, ...advisingDraftQaStudents.flatMap(({ additionalPassed = [] }) => additionalPassed),
  ]);
  for (const code of requiredCodes) {
    const course = byCode.get(code);
    if (!course) fail(`required catalogue course ${code} is missing.`);
    if (catalogue.filter((entry) => entry.code === code).length !== 1) fail(`ambiguous catalogue code ${code}.`);
    const plan = course.studyPlan?.find(({ major }) => major === 'CS');
    if (!Number.isFinite(course.creditHours) || course.creditHours < 0 ||
        (!plan && !ENGLISH_CODES.includes(code)) ||
        (plan && (!Number.isInteger(plan.semester) || plan.semester < 1 || plan.semester > 10))) {
      fail(`invalid live credit hours or CS study plan for ${code}.`);
    }
    // Only selected offerings must retain the assumptions behind the manual QA hour profiles.
    if (selectedCodes.includes(code)) {
      const expected = curriculum.find((entry) => entry.code === code);
      if (plan.semester !== expected.studyPlan.find(({ major }) => major === 'CS').semester ||
          course.creditHours !== expected.creditHours) fail(`catalogue profile for ${code} differs from the QA curriculum.`);
    }
  }

  const now = new Date();
  const plans = [];
  const add = async (Model, label, values, keys) => {
    const doc = new Model({ ...values, _id: qaId(label), createdAt: now, updatedAt: now, __v: 0 });
    await doc.validate();
    const raw = doc.toObject({ virtuals: false });
    const identity = Object.fromEntries(['_id', ...keys].map((key) => [key, raw[key]]));
    plans.push({ Model, doc: raw, identity });
    return raw;
  };
  const term = await add(AcademicTerm, 'term:Winter:2030/2031', { ...advisingDraftQaTerm, createdBy: mona._id }, ['season', 'academicYear']);
  const instructor = await add(Instructor, 'instructor', advisingDraftQaInstructor, ['email']);
  const passwordHash = await bcrypt.hash(password, 10);
  for (const profile of advisingDraftQaStudents) {
    const history = catalogue.filter(({ code, studyPlan }) => profile.additionalPassed?.includes(code) ||
      (profile.bachelorProject && ENGLISH_CODES.includes(code)) ||
      studyPlan?.some(({ major, semester }) => major === 'CS' && semester <= profile.completedThrough));
    const completedHours = history.filter(({ code }) => !profile.failed?.includes(code))
      .reduce((total, course) => total + course.creditHours, 0);
    const student = await add(Student, `student:${profile.studentId}`, {
      fullName: profile.fullName, email: profile.email, studentId: profile.studentId,
      studentType: 'Advising', major: 'CS', currentSemester: profile.currentSemester, gpa: profile.gpa,
      passwordHash, completedHours, advisorId: rania._id, assignedBy: tarek._id,
      advisingReasons: profile.gpa >= 3.7 ? ['probation'] : ['transfer'],
      advisorHistory: [{ advisorId: rania._id, assignedBy: tarek._id, assignedAt: now }],
    }, ['email', 'studentId', 'role', 'studentType']);
    for (const course of history) {
      const semester = course.studyPlan?.find(({ major }) => major === 'CS')?.semester ??
        course.studyPlan?.find(({ semester }) => Number.isInteger(semester) && semester >= 1 && semester <= 10)?.semester ??
        curriculum.find(({ code }) => code === course.code).studyPlan.find(({ major }) => major === 'CS').semester;
      const year = 2022 + Math.floor((semester - 1) / 2);
      const failed = profile.failed?.includes(course.code) === true;
      await add(AcademicRecord, `record:${profile.studentId}:${course.code}`, {
        studentId: student._id, courseId: course._id, academicYear: `${year}/${year + 1}`,
        season: semester % 2 ? 'Winter' : 'Spring', result: failed ? 'failed' : 'passed', grade: failed ? '5.0' : '2.0',
      }, ['studentId', 'courseId', 'academicYear', 'season']);
    }
    // Req 73: the overbudget profile is a persisted invalid draft for repair, not a bypass in the add API.
    await add(StudentSchedule, `schedule:${profile.studentId}`, {
      studentId: student._id, termId, status: 'Draft', slotIds: [],
      selectedCourseIds: profile.selected.map((code) => byCode.get(code)._id),
      bachelorProject: profile.bachelorProject ? { selectedBy: rania._id, selectedAt: now } : null,
    }, ['studentId', 'termId']);
  }

  let sessionIndex = 0;
  const offerings = [];
  for (const code of selectedCodes) {
    const course = byCode.get(code);
    const semester = course.studyPlan.find(({ major }) => major === 'CS').semester;
    const offeringId = qaId(`offering:${code}`);
    if (!course.offeringSeasons.includes('Winter')) fail(`${code} is not a Winter course.`);
    if (!Object.values(COMPONENTS).some((field) => course[field] > 0)) fail(`${code} has no teaching components.`);
    for (const [type, field] of Object.entries(COMPONENTS)) {
      const hours = course[field];
      if (!Number.isSafeInteger(hours) || hours < 0 || hours % 2) fail(`${code} ${type} hours must be a multiple of two.`);
      if (!hours) continue;
      const sessions = Array.from({ length: hours / 2 }, () => {
        const index = sessionIndex++;
        const day = WEEK_DAYS[Math.floor(index / advisingDraftQaPeriods.length)];
        if (!day) fail('QA sessions exceed the available nonoverlapping GUC periods.');
        const [startTime, endTime] = advisingDraftQaPeriods[index % advisingDraftQaPeriods.length];
        return { day, startTime, endTime, room: `QA-DRAFT-${index + 1}` };
      });
      await add(Slot, `slot:${code}:${type}`, {
        offeringId, type, groupNumber: 1, lectureGroup: type !== 'Lecture' && course.lectureHours > 0 ? 1 : null,
        sessions, maxCapacity: 20, assignedCount: 0,
      }, ['offeringId', 'type', 'groupNumber']);
    }
    offerings.push({ code, course, semester });
  }
  // Insert complete groups before exposing their new published offering; never update publication on reruns.
  for (const { code, course, semester } of offerings) {
    await add(CourseOffering, `offering:${code}`, {
      courseId: course._id, termId, instructorIds: [instructor._id], createdBy: mona._id, isPublished: true,
      eligibleGroups: [5, 9].filter((cohort) => semester <= cohort).map((cohort) => ({ major: 'CS', semester: cohort })),
    }, ['courseId', 'termId']);
  }

  const warnings = [];
  for (const plan of plans) {
    const { Model, doc, identity } = plan;
    // Public ID and email must each independently resolve to exactly our student, including across roles.
    const filter = Model === Student ? { $or: [{ _id: doc._id }, { email: doc.email }, { studentId: doc.studentId }] } : identityFilter(identity);
    const matches = await Model.collection.find(filter, { projection: PRIVATE_FIELDS }).toArray();
    if (matches.some((existing) => !identityMatches(existing, identity)) || matches.length > 1) {
      fail(`identity collision in ${Model.collection.name} for ${doc.studentId ?? doc._id}.`);
    }
    plan.existing = matches[0];
    if (plan.existing && Object.keys(doc).some((key) =>
      !['_id', '__v', 'createdAt', 'updatedAt', 'passwordHash', ...Object.keys(PRIVATE_FIELDS)].includes(key) &&
      !same(doc[key], plan.existing[key]) && key !== 'advisorHistory' && key !== 'bachelorProject')) {
      warnings.push(`Preserved existing QA edits in ${Model.collection.name} (${doc.studentId ?? doc._id}).`);
    }
  }

  const counts = {};
  if (plans.some(({ existing }) => existing)) {
    warnings.push('Existing QA records were preserved, including manual states and timestamps; fixture defaults were not reapplied.');
  }
  for (const { Model, doc, identity } of plans) {
    // Raw writes bypass Mongoose's automatic updatedAt and discriminator/default update behavior.
    let inserted = false;
    try {
      const result = await Model.collection.updateOne(identity, { $setOnInsert: doc }, { upsert: true });
      inserted = result.upsertedCount === 1;
    } catch (error) {
      if (error.code !== 11000) throw error;
      // A concurrent insert may win after preflight; accept only its exact immutable identity.
      if (!await Model.collection.findOne(identity, { projection: { _id: 1 } })) {
        fail(`concurrent identity collision in ${Model.collection.name}.`);
      }
    }
    const count = counts[Model.collection.name] ??= { inserted: 0, preserved: 0 };
    count[inserted ? 'inserted' : 'preserved']++;
  }
  const actualTerm = await AcademicTerm.findById(term._id).select('season academicYear').lean();
  const students = await Student.find({ _id: { $in: advisingDraftQaStudents.map(({ studentId }) => qaId(`student:${studentId}`)) } })
    .select('studentId fullName email').sort({ studentId: 1 }).lean();
  return {
    term: { id: String(actualTerm._id), name: `${actualTerm.season} ${actualTerm.academicYear} (QA)` },
    students: students.map(({ studentId, fullName, email }) => ({
      studentId, fullName, email, editableUrl: `/eligible-courses/${studentId}?termId=${termId}`,
    })),
    offeringsUrl: `/course-offerings?term=${termId}`, counts, warnings,
    notes: [
      'QA drafts have selected courses but no assigned slots; no seats or financial activation were applied.',
      'The overbudget draft deliberately requires repair; bachelor companions require all 12 hours through extra-hours settlement.',
      'Existing matching QA records, passwords, timestamps and manual states are never reset.',
    ],
  };
};

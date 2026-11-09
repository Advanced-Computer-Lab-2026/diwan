import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { formatCreditHours, formatDateTime } from '../utils/format.js';

// Run from client: DOTENV_CONFIG_PATH=/dev/null node src/test/draft-course-removal.browser.js
// Real Express/Vite/UI authentication and isolated transactional MongoDB, not API mocks or a dev database.
process.env.DOTENV_CONFIG_PATH = '/dev/null';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(32).toString('hex');

const require = createRequire(new URL('../../../server/package.json', import.meta.url));
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
let mongo, server, vite, browser, failure, gate;
let scenarioCount = 0;
const failures = [];
const pageErrors = [];
const apiFailures = [];
const apiRequests = [];
const heldRequests = new Set();

async function scenario(name, check) {
  try {
    await check();
    scenarioCount += 1;
    console.log(`PASS ${scenarioCount}: ${name}`);
  } catch (error) {
    failures.push(new Error(name, { cause: error }));
    console.error(`FAIL: ${name}\n${error.stack ?? error}`);
  }
}

try {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(mongo.getUri(`draft_removal_browser_${randomUUID().replaceAll('-', '')}`));
  expect((await mongoose.connection.db.admin().command({ hello: 1 })).setName).toBeTruthy();
  const { default: app } = await import('../../../server/app.js');
  const [Admin, Advisor, Coordinator, Student, Instructor, Course, CourseOffering, Slot,
    AcademicRecord, AcademicTerm, StudentSchedule, WalletTransaction, StudentWorkflowEvent] = await Promise.all([
    'admin', 'advisor', 'coordinator', 'student', 'instructor', 'course', 'course-offering', 'slot',
    'academic-record', 'academic-term', 'student-schedule', 'wallet-transaction', 'student-workflow-event',
  ].map(async (name) => (await import(`../../../server/models/${name}.js`)).default));
  for (const model of [Student, Course, Slot, StudentSchedule]) expect(model.base).toBe(mongoose);
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

  const password = 'isolated-removal-browser-password';
  const passwordHash = await bcrypt.hash(password, 4);
  const staff = (fullName, email) => ({ fullName, email, passwordHash, isActive: true });
  const admin = await Admin.create(staff('Removal Admin', 'removal-admin@guc.edu.eg'));
  const coordinator = await Coordinator.create(staff('Removal Coordinator', 'removal-coordinator@guc.edu.eg'));
  const advisor = await Advisor.create({
    ...staff('Removal Advisor', 'removal-advisor@guc.edu.eg'), inAdvisingSystem: true,
    addedBy: coordinator._id, addedAt: new Date(),
  });
  const students = Object.fromEntries(await Promise.all([
    'main', 'stale', 'cleanup', 'unknownGpa', 'overBudget', 'bachelor', 'ready', 'processed', 'shared', 'otherGroup', 'normal',
  ].map(async (key, index) => [key, await Student.create({
    studentId: `64-${73001 + index}`, fullName: `Removal Browser ${key}`,
    email: `removal-${key.toLowerCase()}@student.guc.edu.eg`, passwordHash, isActive: true,
    studentType: key === 'normal' ? 'Normal' : 'Advising', major: 'CS', currentSemester: 7,
    gpa: key === 'unknownGpa' ? null : 2, advisorId: advisor._id, walletBalance: 245,
    advisingReasons: key === 'normal' ? [] : ['failedCourses'],
  })])));
  const student = students.main;
  await WalletTransaction.create({ studentId: student._id, type: 'credit', amount: 245,
    reference: 'Isolated removal fixture credit', balanceAfter: 245 });
  const instructor = await Instructor.create({ fullName: 'Removal Instructor', email: 'removal-instructor@guc.edu.eg' });
  const now = new Date();
  const year = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const academicYear = `${year}/${year + 1}`;
  const previousYear = `${year - 1}/${year}`;
  const day = (offset) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset, 12));
  const [winter, summer, closed] = await AcademicTerm.create([
    { season: 'Winter', academicYear, start: -60, end: 60, deadline: 25 },
    { season: 'Summer', academicYear, start: 180, end: 240, deadline: 190 },
    { season: 'Winter', academicYear: previousYear, start: -420, end: -300, deadline: -390 },
  ].map(({ season, academicYear: termYear, start, end, deadline }) => ({
    season, academicYear: termYear, termStart: day(start), termEnd: day(end), teachingStart: day(start + 7),
    teachingEnd: day(end - 7), advisingDeadline: day(deadline), swapDeadline: day(deadline + 5), createdBy: admin._id,
  })));
  const definitions = {
    mandatory: { code: 'CSEN 301', name: 'Latest Failed Mandatory', creditHours: 4 },
    unattended: { code: 'CSEN 303', name: 'Latest Unattended Mandatory', creditHours: 3 },
    completed: { code: 'CSEN 401', name: 'Latest Passed Cleanup', creditHours: 3 },
    unpublished: { code: 'CSEN 403', name: 'Unpublished Cleanup', creditHours: 4 },
    ambiguous: { code: 'CSEN 405', name: 'Unknown Historical Result', creditHours: 2 },
    base: { code: 'CSEN 601', name: 'Unrelated Existing Selection', creditHours: 2 },
    assigned: { code: 'CSEN 701', name: 'Assigned Computing Course', creditHours: 6 },
    spare: { code: 'CSEN 703', name: 'Available Computing Course', creditHours: 3 },
    large: { code: 'CSEN 705', name: 'Over Budget Cleanup', creditHours: 35 },
  };
  const courses = Object.fromEntries(await Promise.all(Object.entries(definitions).map(async ([key, entry]) => [key,
    await Course.create({ ...entry, type: 'core', studyPlan: [{ major: 'CS', semester: 7 }],
      offeringSeasons: ['Winter', 'Summer'], prerequisites: [], lectureHours: 2, createdBy: admin._id }),
  ])));
  const orphanId = new mongoose.Types.ObjectId();
  const protectedStudents = ['main', 'stale', 'cleanup', 'unknownGpa', 'overBudget'];
  await AcademicRecord.create(Object.entries(students).flatMap(([key, target]) => [
    ...(protectedStudents.includes(key) ? [
      // Newest attempts first: neither insertion order nor any older pass can unlock removal.
      ['mandatory', 'failed', 'Makeup 2'], ['mandatory', 'passed', 'Winter'],
      ['unattended', 'unattended', 'Makeup 1'], ['unattended', 'passed', 'Spring'],
    ] : []),
    ['completed', 'passed', 'Makeup 2'], ['completed', 'failed', 'Winter'],
  ].map(([course, result, season]) => ({
    studentId: target._id, courseId: courses[course]._id, academicYear: previousYear, season,
    result, grade: result === 'failed' ? 'F' : result === 'passed' ? 'B' : null,
  }))));
  // Deliberately persisted legacy result: the DTO must expose null, not guess non-mandatory.
  await AcademicRecord.collection.insertOne({ studentId: students.cleanup._id, courseId: courses.ambiguous._id,
    academicYear: previousYear, season: 'Spring', result: 'legacy-unknown' });
  const offerings = new Map();
  for (const [key, course] of Object.entries(courses)) {
    offerings.set(key, await CourseOffering.create({ courseId: course._id, termId: winter._id,
      instructorIds: [instructor._id], isPublished: key !== 'unpublished',
      eligibleGroups: [{ major: 'CS', semester: 7 }], createdBy: admin._id }));
  }
  const assignedSlots = await Slot.create(['Lecture', 'Tutorial', 'Lab'].map((type, index) => ({
    offeringId: offerings.get('assigned')._id, type, groupNumber: 1, lectureGroup: type === 'Lecture' ? null : 1,
    maxCapacity: 2, assignedCount: 2,
    sessions: ['Monday', 'Thursday'].map((day) => ({ day, startTime: `${8 + index * 2}:15`.padStart(5, '0'),
      endTime: `${10 + index * 2}:15`, room: `Removal ${type}` })),
  })));
  const [baseSlot, otherGroupSlot, unrelatedSlot] = await Slot.create([
    { offeringId: offerings.get('base')._id, type: 'Lecture', groupNumber: 1, assignedCount: 1 },
    { offeringId: offerings.get('assigned')._id, type: 'Lecture', groupNumber: 2, assignedCount: 1 },
    { offeringId: offerings.get('spare')._id, type: 'Lecture', groupNumber: 1, assignedCount: 1 },
  ].map((entry) => ({ ...entry, maxCapacity: 10,
    sessions: [{ day: 'Tuesday', startTime: '14:15', endTime: '16:15', room: 'Unrelated Hall' }] })));
  const protectedIds = [courses.mandatory._id, courses.unattended._id];
  const selections = {
    main: [...protectedIds, courses.assigned._id, courses.assigned._id, courses.base._id],
    stale: [...protectedIds, courses.assigned._id, courses.base._id],
    cleanup: [...protectedIds, courses.completed._id, courses.unpublished._id, courses.ambiguous._id, orphanId],
    unknownGpa: [...protectedIds, courses.base._id],
    overBudget: [...protectedIds, courses.large._id, courses.base._id],
    bachelor: [courses.completed._id, courses.unpublished._id],
    ready: [courses.base._id], processed: [courses.base._id], shared: [], otherGroup: [],
  };
  await StudentSchedule.create([
    ...Object.entries(selections).map(([key, selectedCourseIds]) => ({
      studentId: students[key]._id, termId: winter._id, selectedCourseIds,
      status: key === 'ready' ? 'Ready for Student Review' : key === 'processed' ? 'Processed' : 'Draft',
      slotIds: key === 'main' ? [...assignedSlots.flatMap(({ _id }) => [_id, _id]), baseSlot._id]
        : key === 'shared' ? assignedSlots.map(({ _id }) => _id)
          : key === 'otherGroup' ? [otherGroupSlot._id, unrelatedSlot._id] : [],
      bachelorProject: ['cleanup', 'bachelor'].includes(key) ? { selectedBy: advisor._id, selectedAt: day(-1) } : null,
      createdAt: day(-2), updatedAt: day(-1),
    })),
    { studentId: student._id, termId: closed._id, status: 'Draft', selectedCourseIds: [courses.base._id],
      slotIds: [], createdAt: day(-400), updatedAt: day(-399) },
  ]);
  await StudentSchedule.collection.updateMany({}, { $set: { __v: 4 } });
  await StudentSchedule.collection.updateOne({ studentId: students.stale._id }, { $set: { __v: 9 } });
  await StudentWorkflowEvent.create([
    { studentId: student._id, termId: winter._id, scope: 'validation', state: 'Valid' },
    { studentId: students.bachelor._id, termId: winter._id, scope: 'paymentChoice', referenceId: 'fixture-payment', state: 'Pending' },
  ]);

  async function snapshot() {
    const collections = await mongoose.connection.db.listCollections().toArray();
    const data = await Promise.all(collections.sort((a, b) => a.name.localeCompare(b.name)).map(async ({ name }) => [
      name, await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray(),
    ]));
    return JSON.parse(JSON.stringify(Object.fromEntries(data)));
  }
  const initialDb = await snapshot();
  let expectedDb = structuredClone(initialDb);
  const committedWrites = [];
  console.log('Fixture: isolated one-node replica set, duplicate course/slot references, six assigned sessions, shared seats, legacy selections and financial/workflow controls.');

  server = createHttpServer((req, res) => {
    if (req.url.startsWith('/api/')) {
      const entry = { method: req.method, path: req.url, status: null };
      apiRequests.push(entry);
      res.once('finish', () => {
        entry.status = res.statusCode;
        if (res.statusCode >= 500) apiFailures.push(`${req.method} ${req.url}: ${res.statusCode}`);
      });
    }
    if (gate && req.method === 'DELETE' && req.url === gate.path) {
      const pending = gate;
      gate = null;
      pending.received = true;
      req.pause();
      // Transport delay before Express dispatch; no replacement handler, response or database behavior.
      pending.wait.then(() => {
        heldRequests.delete(pending.release);
        app(req, res);
        req.resume();
      });
    } else app(req, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const apiBase = `http://127.0.0.1:${server.address().port}`;
  vite = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)), configFile: false, envDir: false,
    plugins: [react()], server: { host: '127.0.0.1', port: 0, proxy: { '/api': { target: apiBase, changeOrigin: true } } },
  });
  await vite.listen();
  const base = vite.resolvedUrls.local[0];
  console.log(`Servers: Express ${apiBase}; Vite ${base}`);
  browser = await chromium.launch({ headless: true });
  async function newPage() {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
    context.on('page', (page) => page.on('pageerror', (error) => pageErrors.push(error.message)));
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    return page;
  }
  const page = await newPage();
  const coordinatorPage = await newPage();
  const returnTo = '/students?q=Removal&studentType=Advising&major=CS&currentSemester=7&page=2';
  const eligibleApi = (target) => `/api/eligible-courses/students/${target.studentId}`;
  const mutationApi = (target) => `/api/schedules/students/${target.studentId}/courses`;
  const courseUrl = (target, term = winter) => `${base}eligible-courses/${target.studentId}?${new URLSearchParams({ termId: String(term._id), returnTo })}`;
  const selectedTable = (target) => target.getByRole('table', { name: 'Selected courses', exact: true });
  const eligibleTable = (target) => target.getByRole('table', { name: 'Other eligible courses', exact: true });
  const codeFor = (key) => key === 'orphan' ? String(orphanId) : courses[key].code;
  const removeButton = (target, key) => selectedTable(target).getByRole('button', { name: `Remove ${codeFor(key)} from draft`, exact: true });
  const addButton = (target, key) => eligibleTable(target).getByRole('button', { name: `Add ${codeFor(key)} to draft`, exact: true });
  const dialog = (target) => target.getByRole('dialog', { name: 'Remove course from draft?', exact: true });
  const writes = () => apiRequests.filter(({ method, path }) => method !== 'GET' && path !== '/api/auth/login');
  const reads = (target) => apiRequests.filter(({ method, path }) => method === 'GET' && path.startsWith(`${eligibleApi(target)}?`));
  const storedSchedule = (target, term = winter) => expectedDb[StudentSchedule.collection.name]
    .find(({ studentId, termId }) => studentId === String(target._id) && termId === String(term._id));

  async function login(target, actor) {
    await target.goto(`${base}login`);
    await target.getByLabel('GUC email').fill(actor.email);
    await target.getByLabel('Password', { exact: true }).fill(password);
    const [response] = await Promise.all([
      target.waitForResponse((response) => new URL(response.url()).pathname === '/api/auth/login' && response.request().method() === 'POST'),
      target.getByRole('button', { name: 'Sign in', exact: true }).click(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    expect((await response.json()).user.role).toBe(actor.role);
    await expect(target).toHaveURL(base);
    expect((await target.context().cookies(base)).find(({ name }) => name === 'token')?.httpOnly).toBe(true);
  }

  function validateDto(data, actor, term = winter) {
    expect(Object.keys(data).sort()).toEqual(['bachelorProjectSelected', 'courses', 'draft', 'selectedCourses', 'selectionIssues', 'student', 'term', 'unavailableReasons']);
    expect(data.student).toEqual({ studentId: actor.studentId, fullName: actor.fullName, major: 'CS', currentSemester: 7 });
    expect(data.term).toEqual({ id: String(term._id), season: term.season, academicYear: term.academicYear });
    expect(Object.keys(data.draft).sort()).toEqual(['activatedExtraCreditHours', 'allowedCreditHours', 'blockingReasons', 'canAdd', 'canRemove',
      'extraCreditHoursRequired', 'extraHoursUnavailableReason', 'id', 'lastSavedAt', 'remainingCreditHours', 'removalBlockingReasons', 'selectedCreditHours', 'status', 'version']);
    expect(data.draft.canAdd).toBe(data.draft.blockingReasons.length === 0);
    expect(data.draft.canRemove).toBe(data.draft.removalBlockingReasons.length === 0);
    for (const reasons of [data.selectionIssues, data.unavailableReasons, data.draft.blockingReasons, data.draft.removalBlockingReasons]) {
      expect(Array.isArray(reasons)).toBe(true);
      for (const reason of reasons) expect(typeof reason === 'string' && reason.trim().length > 0).toBe(true);
    }
    const schedule = storedSchedule(actor, term);
    expect(data.draft).toMatchObject({ id: schedule?._id ?? null, lastSavedAt: schedule?.updatedAt ?? null,
      activatedExtraCreditHours: null, extraHoursUnavailableReason: 'Extra-hours activation is not integrated.' });
    expect(data.draft.version).toBe(schedule?.__v ?? null);
    expect(data.draft.status).toBe(schedule?.status ?? null);
    expect(data.bachelorProjectSelected).toBe(Boolean(schedule?.bachelorProject));
    const slotIds = new Set(schedule?.slotIds ?? []);
    const slots = expectedDb[Slot.collection.name].filter(({ _id }) => slotIds.has(_id));
    const courseSlots = (id) => slots.filter(({ offeringId }) => expectedDb[CourseOffering.collection.name]
      .find(({ _id }) => _id === offeringId)?.courseId === id);
    const selectedIds = new Set([...(schedule?.selectedCourseIds ?? []), ...slots.map(({ offeringId }) =>
      expectedDb[CourseOffering.collection.name].find(({ _id }) => _id === offeringId).courseId)]);
    const expectedSelected = [...selectedIds].map((id) => {
      const course = Object.values(courses).find(({ _id }) => String(_id) === id);
      const mandatory = id === String(courses.ambiguous._id) && actor === students.cleanup ? null
        : protectedStudents.some((key) => students[key] === actor) && protectedIds.some((ref) => String(ref) === id);
      const blockingReasons = [...data.draft.removalBlockingReasons];
      if (mandatory === true) blockingReasons.push('Mandatory courses with a latest failed or unattended result cannot be removed.');
      if (mandatory === null) blockingReasons.push('The latest academic-record result is unknown or invalid; mandatory status cannot be determined.');
      return { id, code: course?.code ?? null, name: course?.name ?? null, creditHours: course?.creditHours ?? null,
        explicitlySelected: schedule.selectedCourseIds.includes(id), assignedSlotCount: courseSlots(id).length,
        mandatory, canRemove: blockingReasons.length === 0, blockingReasons };
    }).sort((a, b) => a.code === null ? 1 : b.code === null ? -1 : a.code.localeCompare(b.code) || a.id.localeCompare(b.id));
    expect(data.selectedCourses).toEqual(expectedSelected);
    const selectedHours = expectedSelected.some(({ creditHours }) => creditHours === null) ? null
      : expectedSelected.reduce((sum, { creditHours }) => sum + creditHours, 0);
    const allowance = actor.gpa === null ? null : 28;
    expect(data.draft).toMatchObject({ selectedCreditHours: selectedHours, allowedCreditHours: allowance,
      extraCreditHoursRequired: selectedHours === null ? null : schedule?.bachelorProject ? selectedHours
        : allowance === null ? null : Math.max(0, selectedHours - allowance),
      remainingCreditHours: selectedHours === null || allowance === null ? null : Math.max(0, allowance - selectedHours) });
    expect(data.selectionIssues).toEqual(selectedIds.has(String(orphanId)) ? [`Selected course ${orphanId} is missing from the catalogue.`] : []);
    for (const course of data.courses) {
      expect(Object.keys(course).sort()).toEqual(['blockingReasons', 'canAdd', 'code', 'creditHours', 'id', 'name', 'offeringId', 'offeringSeasons', 'plannedSemester', 'prerequisites', 'requiresExtraHours', 'selected', 'type']);
      expect(course.selected).toBe(selectedIds.has(course.id));
      expect(course.canAdd).toBe(data.draft.canAdd && course.blockingReasons.length === 0);
      expect(course.blockingReasons).toEqual(expect.arrayContaining(data.draft.blockingReasons));
    }
  }

  async function expectHours(target, data) {
    const panel = target.getByRole('region', { name: 'Draft course addition', exact: true });
    for (const [key, label] of [['selectedCreditHours', 'Selected credit hours'], ['allowedCreditHours', 'Allowed standard credit hours'], ['remainingCreditHours', 'Remaining standard credit hours']]) {
      await expect(panel.locator('.detail-item').filter({ has: target.getByText(label, { exact: true }) }).locator('dd'))
        .toHaveText(data.draft[key] === null ? 'Not available' : formatCreditHours(data.draft[key]));
    }
  }

  async function expectView(target, data) {
    await expect(target.getByRole('heading', { name: data.student.fullName, exact: true })).toBeVisible();
    await expect(target.getByLabel('Academic term', { exact: true })).toHaveValue(data.term.id);
    await expectHours(target, data);
    const indicator = target.getByText(/Changes are saved automatically/);
    await expect(indicator).toContainText(data.draft.id === null ? 'No saved draft.'
      : `Saved. Last saved: ${formatDateTime(data.draft.lastSavedAt)}. Revision: ${data.draft.version}.`);
    if (data.draft.id !== null) await expect(indicator.locator('time')).toHaveAttribute('datetime', data.draft.lastSavedAt);
    if (data.selectedCourses.length) {
      await expect(selectedTable(target).locator('tbody tr')).toHaveCount(data.selectedCourses.length);
      await expect(selectedTable(target).locator('tbody tr td:first-child')).toHaveText(data.selectedCourses.map(({ code, id }) => code ?? id));
      for (const course of data.selectedCourses) {
        const remove = selectedTable(target).getByRole('button', { name: `Remove ${course.code ?? course.id} from draft`, exact: true });
        if (course.canRemove) await expect(remove).toBeEnabled();
        else await expect(remove).toBeDisabled();
      }
    } else {
      await expect(selectedTable(target)).toHaveCount(0);
      await expect(target.getByText('No selected courses.', { exact: true })).toBeVisible();
    }
    if (data.unavailableReasons.length) {
      await expect(eligibleTable(target)).toHaveCount(0);
      await expect(target.getByRole('heading', { name: 'Eligibility unavailable', exact: true })).toBeVisible();
    } else if (data.courses.length) {
      await expect(eligibleTable(target).locator('tbody tr td:first-child')).toHaveText(data.courses.map(({ code }) => code));
      for (const course of data.courses.filter(({ selected }) => !selected)) {
        const add = eligibleTable(target).getByRole('button', { name: `Add ${course.code} to draft`, exact: true });
        if (course.canAdd) await expect(add).toBeEnabled();
        else await expect(add).toBeDisabled();
      }
    }
  }

  async function readCourses(target, actor, term = winter, navigate = () => target.goto(courseUrl(actor, term))) {
    const before = writes().length;
    const [response] = await Promise.all([
      target.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === eligibleApi(actor) && url.searchParams.get('termId') === String(term._id) && response.request().method() === 'GET';
      }), navigate(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    const data = await response.json();
    validateDto(data, actor, term);
    await expectView(target, data);
    expect(writes()).toHaveLength(before);
    expect(await snapshot()).toEqual(expectedDb);
    return data;
  }

  async function expectMutationOnly(actor, key, method, data) {
    const after = await snapshot();
    const next = structuredClone(expectedDb);
    const previous = storedSchedule(actor);
    const current = after[StudentSchedule.collection.name].find(({ _id }) => _id === previous._id);
    const id = key === 'orphan' ? String(orphanId) : String(courses[key]._id);
    const released = method === 'DELETE' ? expectedDb[Slot.collection.name].filter(({ _id, offeringId }) =>
      previous.slotIds.includes(_id) && expectedDb[CourseOffering.collection.name].find((entry) => entry._id === offeringId)?.courseId === id) : [];
    expect(Date.parse(current.updatedAt)).toBeGreaterThan(Date.parse(previous.updatedAt));
    next[StudentSchedule.collection.name][next[StudentSchedule.collection.name].findIndex(({ _id }) => _id === previous._id)] = {
      ...previous, selectedCourseIds: method === 'POST' ? [...previous.selectedCourseIds, id] : previous.selectedCourseIds.filter((ref) => ref !== id),
      slotIds: previous.slotIds.filter((ref) => !released.some(({ _id }) => _id === ref)),
      __v: previous.__v + 1, updatedAt: current.updatedAt,
    };
    for (const slot of released) {
      const index = next[Slot.collection.name].findIndex(({ _id }) => _id === slot._id);
      const saved = after[Slot.collection.name][index];
      expect(Date.parse(saved.updatedAt)).toBeGreaterThanOrEqual(Date.parse(slot.updatedAt));
      next[Slot.collection.name][index] = { ...slot, assignedCount: slot.assignedCount - 1, updatedAt: saved.updatedAt };
    }
    expect(after).toEqual(next);
    expectedDb = next;
    validateDto(data, actor);
    committedWrites.push({ method, path: mutationApi(actor), status: 200 });
  }

  async function openRemoval(target, key, assigned = false) {
    await removeButton(target, key).click();
    await expect(dialog(target)).toBeVisible();
    await expect(dialog(target)).toContainText(`Remove ${codeFor(key)} - ${key === 'orphan' ? 'Unavailable course' : courses[key].name} from this draft?`);
    await expect(dialog(target).getByRole('button', { name: 'Remove course', exact: true })).toBeEnabled();
    await expect(dialog(target).getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
    if (assigned) await expect(dialog(target)).toContainText('This removes its lecture/tutorial/lab slots and releases seats.');
    else await expect(dialog(target)).not.toContainText('releases seats');
    await expect(dialog(target)).not.toContainText(/refund|wallet|payment/i);
  }

  async function mutate(target, actor, key, method, version, initiate = async () => {
    if (method === 'DELETE') {
      await openRemoval(target, key);
      await dialog(target).getByRole('button', { name: 'Remove course', exact: true }).click();
    } else await addButton(target, key).click();
  }) {
    const readsBefore = reads(actor).length;
    const writesBefore = writes().length;
    const [response] = await Promise.all([
      target.waitForResponse((response) => new URL(response.url()).pathname === mutationApi(actor) && response.request().method() === method),
      initiate(),
    ]);
    expect(response.request().postDataJSON()).toEqual({ termId: String(winter._id), courseId: key === 'orphan' ? String(orphanId) : String(courses[key]._id), version });
    expect(response.status(), await response.text()).toBe(200);
    const data = await response.json();
    await expectMutationOnly(actor, key, method, data);
    await expect(dialog(target)).toHaveCount(0);
    await expect(target.getByRole('status').filter({ hasText: `${codeFor(key)} ${method === 'POST' ? 'added to' : 'removed from'} the draft.` })).toBeVisible();
    await expectView(target, data);
    expect(reads(actor)).toHaveLength(readsBefore);
    expect(writes()).toHaveLength(writesBefore + 1);
    return data;
  }

  await scenario('Advisor and Coordinator authenticate through actual UI logins and separate httpOnly-cookie sessions', async () => {
    await login(page, advisor);
    await login(coordinatorPage, coordinator);
    expect(await snapshot()).toEqual(initialDb);
  });
  await scenario('Selected DTO deduplicates explicit IDs, three assigned slots and six sessions without losing the unrelated selection', async () => {
    const data = await readCourses(page, student);
    expect(data.draft).toMatchObject({ version: 4, canAdd: true, canRemove: true, selectedCreditHours: 15, remainingCreditHours: 13 });
    expect(data.selectedCourses.find(({ code }) => code === courses.assigned.code)).toMatchObject({ explicitlySelected: true, assignedSlotCount: 3, canRemove: true });
    expect(assignedSlots.map(({ sessions, assignedCount, maxCapacity }) => [sessions.length, assignedCount, maxCapacity])).toEqual([[2, 2, 2], [2, 2, 2], [2, 2, 2]]);
    await expect(addButton(page, 'spare')).toBeEnabled();
    expect(writes()).toEqual([]);
  });
  await scenario('Latest failed and unattended results stay Protected; an unknown legacy result is Undetermined, never removable', async () => {
    const data = await readCourses(page, students.cleanup);
    for (const key of ['mandatory', 'unattended', 'ambiguous']) {
      await expect(removeButton(page, key)).toBeDisabled();
      await removeButton(page, key).evaluate((button) => button.click());
    }
    expect(data.selectedCourses.find(({ code }) => code === courses.completed.code)).toMatchObject({ mandatory: false, canRemove: true });
    expect(data.selectedCourses.find(({ code }) => code === courses.ambiguous.code)).toMatchObject({ mandatory: null, canRemove: false });
    await expect(selectedTable(page).getByRole('cell', { name: 'Protected', exact: true })).toHaveCount(2);
    await expect(selectedTable(page).getByRole('cell', { name: 'Undetermined', exact: true })).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(writes()).toEqual([]);
    expect(await snapshot()).toEqual(initialDb);
  });
  await scenario('Unpublished, completed and orphan selections remain visible above unavailable eligibility with nullable orphan summaries', async () => {
    const data = await readCourses(page, students.cleanup);
    expect(data.unavailableReasons).toContain('A companion course is null or unresolved.');
    for (const key of ['unpublished', 'completed', 'orphan']) await expect(removeButton(page, key)).toBeEnabled();
    expect(data.selectedCourses.find(({ id }) => id === String(orphanId))).toEqual({ id: String(orphanId), code: null, name: null,
      creditHours: null, explicitlySelected: true, assignedSlotCount: 0, mandatory: false, canRemove: true, blockingReasons: [] });
    const orphanRow = selectedTable(page).getByRole('row').filter({ has: page.getByRole('cell', { name: String(orphanId), exact: true }) });
    await expect(orphanRow.getByRole('cell')).toHaveText([String(orphanId), 'Unavailable course', 'Unavailable', 'Non-mandatory', '0', 'Remove']);
    expect(await page.evaluate(() => document.querySelector('table').compareDocumentPosition(
      [...document.querySelectorAll('h2')].find((heading) => heading.textContent === 'Eligibility unavailable')) & Node.DOCUMENT_POSITION_FOLLOWING)).toBeTruthy();
    expect(writes()).toEqual([]);
  });
  await scenario('Assigned and slotless removals both require confirmation; Cancel and Escape restore focus without DELETE', async () => {
    const before = writes().length;
    for (const [actor, key, assigned] of [[student, 'assigned', true], [students.cleanup, 'completed', false]]) {
      await readCourses(page, actor);
      for (const escape of [false, true]) {
        await openRemoval(page, key, assigned);
        if (escape) await page.keyboard.press('Escape');
        else await dialog(page).getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(dialog(page)).toHaveCount(0);
        await expect(removeButton(page, key)).toBeFocused();
      }
    }
    expect(writes()).toHaveLength(before);
    expect(await snapshot()).toEqual(expectedDb);
  });
  let removedDto;
  await scenario('Pending real DELETE shows Removing..., guards duplicate/cross-action requests and navigation, then atomically releases one seat per unique slot', async () => {
    await readCourses(page, student);
    const pending = Promise.withResolvers();
    const transport = { path: mutationApi(student), wait: pending.promise, release: pending.resolve, received: false };
    gate = transport;
    heldRequests.add(transport.release);
    const before = await snapshot();
    const writesBefore = writes().length;
    const url = page.url();
    try {
      removedDto = await mutate(page, student, 'assigned', 'DELETE', 4, async () => {
        await openRemoval(page, 'assigned', true);
        await dialog(page).getByRole('button', { name: 'Remove course', exact: true }).evaluate((button) => { button.click(); button.click(); });
        await expect.poll(() => transport.received).toBe(true);
        await expect(removeButton(page, 'assigned')).toHaveText('Removing...');
        await expect(removeButton(page, 'assigned')).toHaveAttribute('aria-busy', 'true');
        await expect(removeButton(page, 'assigned')).toHaveAttribute('aria-label', `Remove ${courses.assigned.code} from draft`);
        await expect(page.locator('button[aria-label^="Add "]:enabled, button[aria-label^="Remove "]:enabled')).toHaveCount(0);
        await expect(page.getByLabel('Academic term', { exact: true })).toBeDisabled();
        await expect(dialog(page)).toHaveAttribute('aria-busy', 'true');
        await expect(dialog(page).getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toBeVisible();
        await page.locator('button[aria-label^="Add "], button[aria-label^="Remove "]').evaluateAll((buttons) => {
          for (const button of buttons) { button.click(); button.click(); }
        });
        await page.getByLabel('Academic term', { exact: true }).evaluate((picker) => {
          picker.value = picker.options[2].value;
          picker.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await expect(page).toHaveURL(url);
        expect(writes()).toHaveLength(writesBefore + 1);
        expect(await snapshot()).toEqual(before);
        expect(await page.evaluate(() => {
          const event = new Event('beforeunload', { cancelable: true });
          window.dispatchEvent(event);
          return event.defaultPrevented;
        })).toBe(true);
        await page.getByRole('link', { name: 'Back to student details', exact: true }).evaluate((link) => link.click());
        const guard = page.getByRole('dialog', { name: 'Save in progress', exact: true });
        await expect(guard).toBeVisible();
        await expect(guard).toContainText('Leaving or refreshing does not cancel a request already sent to the server.');
        await expect(guard.getByRole('button', { name: 'Discard changes', exact: true })).toHaveCount(0);
        await expect(page).toHaveURL(url);
        await guard.getByRole('button', { name: 'Keep editing', exact: true }).click();
        transport.release();
      });
    } finally { transport.release(); }
    expect(removedDto.draft).toMatchObject({ version: 5, selectedCreditHours: 9, remainingCreditHours: 19, canAdd: true });
    await expect(removeButton(page, 'assigned')).toHaveCount(0);
    expect(storedSchedule(student).selectedCourseIds).not.toContain(String(courses.assigned._id));
    expect(storedSchedule(student).slotIds).toEqual([String(baseSlot._id)]);
    for (const slot of assignedSlots) expect(expectedDb[Slot.collection.name].find(({ _id }) => _id === String(slot._id)).assignedCount).toBe(1);
    await expect(page.getByLabel('Academic term', { exact: true })).toBeEnabled();
    expect(await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    })).toBe(false);
  });
  await scenario('Reload persists the full removal DTO and refreshed hours while preserving other student seats, offerings and unrelated groups', async () => {
    expect(await readCourses(page, student, winter, () => page.reload())).toEqual(removedDto);
    await expect(addButton(page, 'assigned')).toBeEnabled();
    for (const target of [students.shared, students.otherGroup]) {
      expect(storedSchedule(target)).toEqual(initialDb[StudentSchedule.collection.name].find(({ studentId }) => studentId === String(target._id)));
    }
    for (const slot of [baseSlot, otherGroupSlot, unrelatedSlot]) {
      expect(expectedDb[Slot.collection.name].find(({ _id }) => _id === String(slot._id)))
        .toEqual(initialDb[Slot.collection.name].find(({ _id }) => _id === String(slot._id)));
    }
  });
  await scenario('Re-add uses the DELETE-returned revision and standard Add gates without reacquiring slots or seats', async () => {
    const data = await mutate(page, student, 'assigned', 'POST', 5);
    expect(data.draft).toMatchObject({ version: 6, selectedCreditHours: 15, remainingCreditHours: 13 });
    expect(data.selectedCourses.find(({ code }) => code === courses.assigned.code)).toMatchObject({ explicitlySelected: true, assignedSlotCount: 0 });
    await expect(addButton(page, 'large')).toBeDisabled();
    expect(storedSchedule(student).slotIds).toEqual([String(baseSlot._id)]);
  });
  await scenario('Slotless re-removal confirms without a seat warning and consumes the POST-returned revision, completing remove/add/remove', async () => {
    const data = await mutate(page, student, 'assigned', 'DELETE', 6);
    expect(data.draft.version).toBe(7);
    expect(data.draft.selectedCreditHours).toBe(9);
    expect(await readCourses(page, student, winter, () => page.reload())).toEqual(data);
  });
  await scenario('Slotless orphan cleanup works with unavailable eligibility and null hours, then refreshes known hours and selection issues', async () => {
    await readCourses(page, students.cleanup);
    const data = await mutate(page, students.cleanup, 'orphan', 'DELETE', 4);
    expect(data.selectionIssues).toEqual([]);
    expect(data.draft.selectedCreditHours).toBe(16);
    expect(data.unavailableReasons).toContain('At most two core courses may accompany the bachelor project.');
    expect(await readCourses(page, students.cleanup, winter, () => page.reload())).toEqual(data);
  });
  await scenario('Unknown GPA blocks Add and leaves allowance unavailable but does not prevent cleanup', async () => {
    const before = await readCourses(page, students.unknownGpa);
    expect(before.draft).toMatchObject({ canAdd: false, canRemove: true, allowedCreditHours: null, remainingCreditHours: null });
    expect(before.draft.blockingReasons).toContain('A finite GPA between 0.7 and 5 is required to determine the credit-hour allowance.');
    const data = await mutate(page, students.unknownGpa, 'base', 'DELETE', 4);
    expect(data.draft).toMatchObject({ selectedCreditHours: 7, allowedCreditHours: null, remainingCreditHours: null });
  });
  await scenario('Over-budget drafts permit cleanup, refreshing 44 hours to 9 and restoring standard Add availability', async () => {
    const before = await readCourses(page, students.overBudget);
    expect(before.draft).toMatchObject({ canAdd: false, canRemove: true, selectedCreditHours: 44, remainingCreditHours: 0 });
    const data = await mutate(page, students.overBudget, 'large', 'DELETE', 4);
    expect(data.draft).toMatchObject({ canAdd: true, selectedCreditHours: 9, remainingCreditHours: 19 });
    await expect(addButton(page, 'assigned')).toBeEnabled();
    await expect(addButton(page, 'large')).toBeDisabled();
  });
  await scenario('Completed and unpublished bachelor companions can be removed without payment, approval or bachelor-project changes', async () => {
    const before = await readCourses(page, students.bachelor);
    expect(before.draft.blockingReasons).toContain('Bachelor-project companions require approved extra hours and financial settlement. Extra-hours activation is unavailable.');
    expect(before.draft.canRemove).toBe(true);
    await mutate(page, students.bachelor, 'completed', 'DELETE', 4);
    const data = await mutate(page, students.bachelor, 'unpublished', 'DELETE', 5);
    expect(data.bachelorProjectSelected).toBe(true);
    expect(data.selectedCourses).toEqual([]);
    expect(data.draft).toMatchObject({ version: 6, canAdd: false, canRemove: true, selectedCreditHours: 0 });
    expect(await readCourses(page, students.bachelor, winter, () => page.reload())).toEqual(data);
  });
  await scenario('Other staff live API removal causes a real stale DELETE 409; all actions lock with generic change copy and no replay', async () => {
    const actor = students.stale;
    await readCourses(page, actor);
    const live = await coordinatorPage.context().request.delete(`${apiBase}${mutationApi(actor)}`, {
      data: { termId: String(winter._id), courseId: String(courses.base._id), version: 9 },
    });
    expect(live.status(), await live.text()).toBe(200);
    await expectMutationOnly(actor, 'base', 'DELETE', await live.json());
    const writesBefore = writes().length;
    const readsBefore = reads(actor).length;
    await openRemoval(page, 'assigned');
    const [conflict] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === mutationApi(actor) && response.request().method() === 'DELETE'),
      dialog(page).getByRole('button', { name: 'Remove course', exact: true }).click(),
    ]);
    expect(conflict.request().postDataJSON()).toEqual({ termId: String(winter._id), courseId: String(courses.assigned._id), version: 9 });
    expect(conflict.status()).toBe(409);
    expect(await conflict.json()).toEqual({ message: 'The schedule changed. Reload courses before removing again.' });
    await expect(page.getByRole('alert')).toContainText('The server may already have applied this change. Reload courses before making another change; the request will not be replayed.');
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.locator('button[aria-label^="Add "]:enabled, button[aria-label^="Remove "]:enabled')).toHaveCount(0);
    await expect(page.getByLabel('Academic term', { exact: true })).toBeEnabled();
    await expectHours(page, { draft: { selectedCreditHours: 15, allowedCreditHours: 28, remainingCreditHours: 13 } });
    await expect(removeButton(page, 'base')).toBeDisabled();
    await removeButton(page, 'assigned').evaluate((button) => button.click());
    await addButton(page, 'spare').evaluate((button) => button.click());
    await page.waitForTimeout(200);
    expect(reads(actor)).toHaveLength(readsBefore);
    expect(writes()).toHaveLength(writesBefore + 1);
    expect(await snapshot()).toEqual(expectedDb);
    const url = page.url();
    const refreshed = await readCourses(page, actor, winter, () => page.getByRole('button', { name: 'Reload courses', exact: true }).click());
    expect(refreshed.draft.version).toBe(10);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page).toHaveURL(url);
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
    expect(reads(actor)).toHaveLength(readsBefore + 1);
    expect(writes()).toHaveLength(writesBefore + 1);
    await mutate(page, actor, 'assigned', 'DELETE', 10);
  });
  await scenario('Ready/Processed schedules and closed Drafts retain selected rows but disable removal; absent drafts are never created', async () => {
    const writesBefore = writes().length;
    for (const [actor, term, reason] of [
      [students.ready, winter, 'Only a Draft schedule can be edited.'],
      [students.processed, winter, 'Only a Draft schedule can be edited.'],
      [student, closed, 'The advising period is closed.'],
    ]) {
      const data = await readCourses(page, actor, term);
      expect(data.draft.canRemove).toBe(false);
      expect(data.draft.removalBlockingReasons).toEqual([reason]);
      await expect(selectedTable(page)).toBeVisible();
      await expect(removeButton(page, 'base')).toBeDisabled();
      await removeButton(page, 'base').evaluate((button) => button.click());
      await expect(dialog(page)).toHaveCount(0);
    }
    const absent = await readCourses(page, student, summer);
    expect(absent.draft).toMatchObject({ status: null, version: null, canRemove: false,
      removalBlockingReasons: ['An existing Draft schedule is required. Create the draft before removing courses.'] });
    expect(await StudentSchedule.countDocuments({ termId: summer._id })).toBe(0);
    expect(writes()).toHaveLength(writesBefore);
  });
  await scenario('Admin and both student types are denied UI and live removal API access without exposing selected courses', async () => {
    for (const actor of [admin, student, students.normal]) {
      const denied = await newPage();
      await login(denied, actor);
      const readsBefore = reads(student).length;
      await denied.goto(courseUrl(student));
      await expect(denied.getByRole('heading', { name: 'This page is not available to your role.', exact: true })).toBeVisible();
      await expect(selectedTable(denied)).toHaveCount(0);
      await expect(denied.locator('button[aria-label^="Remove "]')).toHaveCount(0);
      expect(reads(student)).toHaveLength(readsBefore);
      const response = await denied.context().request.delete(`${apiBase}${mutationApi(student)}`, {
        data: { termId: String(winter._id), courseId: String(courses.base._id), version: 7 },
      });
      expect(response.status()).toBe(403);
      expect(await response.json()).toEqual({ message: 'You do not have permission to perform this action' });
      expect(await snapshot()).toEqual(expectedDb);
      await denied.context().close();
    }
  });
  await scenario('1440px desktop and 390px mobile contain both keyboard-scrollable tables and the assigned-removal confirmation dialog', async () => {
    for (const width of [1440, 390]) {
      await coordinatorPage.setViewportSize({ width, height: 960 });
      await readCourses(coordinatorPage, students.shared);
      await coordinatorPage.evaluate(async () => { await document.fonts.ready; });
      expect(await coordinatorPage.evaluate(() => [document.documentElement.scrollWidth, document.body.scrollWidth, innerWidth])).toEqual([width, width, width]);
      for (const name of ['Selected courses', 'Other eligible courses']) {
        const region = coordinatorPage.getByRole('region', { name, exact: true });
        await expect(region).toHaveAttribute('tabindex', '0');
        const bounds = await region.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return { left: box.left, right: box.right, client: element.clientWidth, scroll: element.scrollWidth, overflow: getComputedStyle(element).overflowX };
        });
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(width);
        expect(bounds.overflow).toBe('auto');
        if (width === 390) {
          expect(bounds.scroll).toBeGreaterThan(bounds.client);
          await region.focus();
          await expect(region).toBeFocused();
          await region.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
          expect(await region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
        }
      }
      await openRemoval(coordinatorPage, 'assigned', true);
      const box = await dialog(coordinatorPage).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(960);
      expect(await dialog(coordinatorPage).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await coordinatorPage.keyboard.press('Escape');
      await expect(dialog(coordinatorPage)).toHaveCount(0);
    }
  });
  await scenario('Only intentional schedule revisions and unique-slot decrements persist; finance, academics, workflow and every unrelated document stay exact', async () => {
    expect(await snapshot()).toEqual(expectedDb);
    expect(await StudentSchedule.countDocuments()).toBe(11);
    expect(await StudentSchedule.countDocuments({ termId: summer._id })).toBe(0);
    expect(writes().filter(({ status }) => status === 200)).toEqual(committedWrites);
    expect(committedWrites).toHaveLength(10);
    expect(writes().filter(({ status }) => status !== 200)).toEqual([
      { method: 'DELETE', path: mutationApi(students.stale), status: 409 },
      ...Array.from({ length: 3 }, () => ({ method: 'DELETE', path: mutationApi(student), status: 403 })),
    ]);
    expect(apiRequests.filter(({ path, method }) => path === '/api/auth/login' && method === 'POST')).toHaveLength(5);
    expect(pageErrors).toEqual([]);
    expect(apiFailures).toEqual([]);
    expect(heldRequests.size).toBe(0);
  });
  if (failures.length) failure = new AggregateError(failures, `${failures.length} requirement 72 scenarios failed`);
} catch (error) {
  failure = failures.length ? new AggregateError([...failures, error], 'Requirement 72 browser run failed') : error;
} finally {
  for (const release of heldRequests) release();
  const cleanupErrors = [];
  for (const close of [
    () => browser?.close(),
    () => vite?.close(),
    () => server && new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
    () => mongoose.disconnect(),
    () => mongo?.stop(),
  ]) {
    try { await close(); } catch (error) { cleanupErrors.push(error); }
  }
  if (cleanupErrors.length) failure = new AggregateError([...(failure ? [failure] : []), ...cleanupErrors], 'Browser cleanup failed');
}

if (failure) {
  console.error(`FAIL: ${scenarioCount} passed; ${failures.length} failed scenarios. Pageerrors: ${JSON.stringify(pageErrors)}; API 5xx: ${JSON.stringify(apiFailures)}`);
  throw failure;
}
console.log(`Chromium passed: ${scenarioCount} real fullstack requirement 72 scenarios; one-node replica set; 1440px and 390px; no API mocks; only intended schedule/counter changes; all resources closed.`);

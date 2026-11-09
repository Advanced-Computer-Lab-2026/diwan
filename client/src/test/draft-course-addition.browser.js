import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { formatCreditHours, formatDateTime } from '../utils/format.js';

// Run from client: DOTENV_CONFIG_PATH=/dev/null node src/test/draft-course-addition.browser.js
// Actual Express, Vite and isolated MongoDB; no .env, application seeder or API mocks.
process.env.DOTENV_CONFIG_PATH = '/dev/null';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(32).toString('hex');

const require = createRequire(new URL('../../../server/package.json', import.meta.url));
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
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
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(`draft_addition_browser_${randomUUID().replaceAll('-', '')}`));
  const { default: app } = await import('../../../server/app.js');
  const [Admin, Advisor, Coordinator, Student, Instructor, Course, CourseOffering, Slot,
    AcademicRecord, AcademicTerm, StudentSchedule, WalletTransaction, StudentWorkflowEvent] = await Promise.all([
    'admin', 'advisor', 'coordinator', 'student', 'instructor', 'course', 'course-offering', 'slot',
    'academic-record', 'academic-term', 'student-schedule', 'wallet-transaction', 'student-workflow-event',
  ].map(async (name) => (await import(`../../../server/models/${name}.js`)).default));
  for (const model of [Student, Course, Slot, StudentSchedule]) expect(model.base).toBe(mongoose);
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

  const password = 'isolated-draft-browser-password';
  const passwordHash = await bcrypt.hash(password, 4);
  const staff = (fullName, email) => ({ fullName, email, passwordHash, isActive: true });
  const admin = await Admin.create(staff('Draft Admin', 'draft-admin@guc.edu.eg'));
  const coordinator = await Coordinator.create(staff('Draft Coordinator', 'draft-coordinator@guc.edu.eg'));
  const advisor = await Advisor.create({
    ...staff('Draft Advisor', 'draft-advisor@guc.edu.eg'), inAdvisingSystem: true,
    addedBy: coordinator._id, addedAt: new Date(),
  });
  const students = Object.fromEntries(await Promise.all([
    'main', 'coordinator', 'stale', 'mandatoryMissing', 'unknownGpa', 'processed', 'project',
  ].map(async (key, index) => [key, await Student.create({
    studentId: `64-${72001 + index}`, fullName: `Draft Browser ${key}`, email: `draft-${key.toLowerCase()}@student.guc.edu.eg`,
    passwordHash, isActive: true, studentType: 'Advising', major: 'CS', currentSemester: 7,
    gpa: key === 'unknownGpa' ? null : 2, advisorId: advisor._id, walletBalance: key === 'main' ? 0 : 245,
    advisingReasons: key === 'project' ? [] : ['failedCourses', 'unattendedCourses'],
  })])));
  const student = students.main;
  await WalletTransaction.create([
    { studentId: student._id, type: 'credit', amount: 245, reference: 'Isolated fixture credit', balanceAfter: 245 },
    { studentId: student._id, type: 'debit', amount: 245, reference: 'Isolated fixture debit', balanceAfter: 0 },
  ]);
  const instructor = await Instructor.create({ fullName: 'Draft Instructor', email: 'draft-instructor@guc.edu.eg' });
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
    mandatory: { code: 'CSEN 301', name: 'Latest Failed Mandatory', creditHours: 4, semester: 3 },
    slotOnly: { code: 'CSEN 302', name: 'Slot Only Unattended Mandatory', creditHours: 3, semester: 3 },
    recovered: { code: 'CSEN 201', name: 'Latest Passed Prerequisite', creditHours: 4, semester: 2 },
    base: { code: 'CSEN 601', name: 'Existing Explicit Selection', creditHours: 5, semester: 6 },
    a: { code: 'CSEN 701', name: 'Advanced Computing', creditHours: 6, prerequisite: 'recovered' },
    b: { code: 'CSEN 703', name: 'Distributed Computing', creditHours: 3 },
    c: { code: 'CSEN 705', name: 'Larger Computing Course', creditHours: 8 },
    small: { code: 'CSEN 707', name: 'Small Computing Course', creditHours: 2 },
    expensive: { code: 'CSEN 709', name: 'Over Budget Computing Course', creditHours: 22 },
  };
  const ids = new Map(Object.keys(definitions).map((key) => [key, new mongoose.Types.ObjectId()]));
  const courses = Object.fromEntries(await Promise.all(Object.entries(definitions).map(async ([key, entry]) => [key,
    await Course.create({
      _id: ids.get(key), code: entry.code, name: entry.name, creditHours: entry.creditHours, type: 'core',
      studyPlan: [{ major: 'CS', semester: entry.semester ?? 7 }], offeringSeasons: ['Winter', 'Summer'],
      prerequisites: entry.prerequisite ? [ids.get(entry.prerequisite)] : [], lectureHours: 2, createdBy: admin._id,
    }),
  ])));
  await AcademicRecord.create(Object.entries(students).flatMap(([key, target]) => [
    // The latest attempts are inserted first so insertion order cannot select the result.
    ...(key === 'project' ? [] : [
      ['mandatory', 'failed', 'Makeup 2'], ['mandatory', 'passed', 'Winter'], ['slotOnly', 'unattended', 'Spring'],
    ]),
    ['recovered', 'passed', 'Makeup 2'], ['recovered', 'failed', 'Winter'],
  ].map(([course, result, season]) => ({
    studentId: target._id, courseId: courses[course]._id, academicYear: previousYear, season,
    result, grade: result === 'failed' ? 'F' : result === 'passed' ? 'B' : null,
  }))));
  const offerings = new Map();
  const slots = new Map();
  for (const term of [winter, summer, closed]) {
    for (const key of Object.keys(definitions).filter((key) => key !== 'recovered')) {
      const offering = await CourseOffering.create({
        courseId: courses[key]._id, termId: term._id, instructorIds: [instructor._id], isPublished: true,
        eligibleGroups: [{ major: 'CS', semester: 7 }], createdBy: admin._id,
      });
      const slot = await Slot.create({
        offeringId: offering._id, type: 'Lecture', groupNumber: 1, maxCapacity: 10, assignedCount: 10,
        sessions: [{ day: 'Monday', startTime: '08:15', endTime: '10:15', room: 'Isolated Draft Hall' }],
      });
      offerings.set(`${term._id}:${key}`, offering);
      slots.set(`${term._id}:${key}`, slot);
    }
  }
  const tutorial = await Slot.create({
    offeringId: offerings.get(`${winter._id}:slotOnly`)._id, type: 'Tutorial', groupNumber: 1, lectureGroup: 1,
    maxCapacity: 10, assignedCount: 10,
    sessions: [{ day: 'Tuesday', startTime: '10:15', endTime: '12:15', room: 'Isolated Draft Tutorial' }],
  });
  const mandatorySlot = slots.get(`${winter._id}:mandatory`);
  const unattendedSlot = slots.get(`${winter._id}:slotOnly`);
  // Persisted Group 3 output, not a mandatory-selection UI or automatic-draft workflow.
  await StudentSchedule.create([
    ...Object.entries(students).map(([key, target]) => ({
      studentId: target._id, termId: winter._id,
      status: key === 'processed' ? 'Processed' : 'Draft',
      selectedCourseIds: key === 'project' ? [] : [courses.mandatory._id, courses.base._id],
      slotIds: key === 'project' ? [] : key === 'mandatoryMissing' ? [mandatorySlot._id]
        : [mandatorySlot._id, unattendedSlot._id, tutorial._id],
      bachelorProject: key === 'project' ? { selectedBy: advisor._id, selectedAt: day(-1) } : null,
      createdAt: day(-2), updatedAt: day(-1),
    })),
    { studentId: student._id, termId: closed._id, status: 'Draft',
      selectedCourseIds: [courses.mandatory._id, courses.slotOnly._id, courses.base._id], slotIds: [],
      createdAt: day(-400), updatedAt: day(-399) },
  ]);
  // Mongoose create initializes __v to zero; these drafts represent prior persisted selections.
  await StudentSchedule.collection.bulkWrite([
    { updateMany: { filter: { termId: winter._id }, update: { $set: { __v: 4 } } } },
    { updateOne: { filter: { studentId: students.coordinator._id, termId: winter._id }, update: { $set: { __v: 9 } } } },
    { updateOne: { filter: { studentId: student._id, termId: closed._id }, update: { $set: { __v: 2 } } } },
  ]);
  await StudentWorkflowEvent.create({ studentId: student._id, termId: winter._id, scope: 'validation', state: 'Valid' });

  async function snapshot() {
    const collections = await mongoose.connection.db.listCollections().toArray();
    const data = await Promise.all(collections.sort((a, b) => a.name.localeCompare(b.name)).map(async ({ name }) => [
      name, await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray(),
    ]));
    return JSON.parse(JSON.stringify(Object.fromEntries(data)));
  }
  const initialDb = await snapshot();
  let expectedDb = structuredClone(initialDb);
  console.log('Fixture: seven advising students, eight persisted schedules, latest mandatory attempts, full slots, wallet history; fresh isolated MongoDB.');

  server = createHttpServer((req, res) => {
    if (req.url.startsWith('/api/')) {
      const entry = { method: req.method, path: req.url, status: null };
      apiRequests.push(entry);
      res.once('finish', () => {
        entry.status = res.statusCode;
        if (res.statusCode >= 500) apiFailures.push(`${req.method} ${req.url}: ${res.statusCode}`);
      });
    }
    if (gate && req.method === 'POST' && req.url === gate.path) {
      const pending = gate;
      gate = null;
      pending.received = true;
      req.pause();
      // Delay transport only. Express still authenticates, validates, writes and serializes the response.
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
    plugins: [react()], server: {
      host: '127.0.0.1', port: 0, proxy: { '/api': { target: apiBase, changeOrigin: true } },
    },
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
  const returnTo = '/students?q=Draft&studentType=Advising&major=CS&currentSemester=7&page=2';
  const eligibleApi = (target) => `/api/eligible-courses/students/${target.studentId}`;
  const additionApi = (target) => `/api/schedules/students/${target.studentId}/courses`;
  const courseUrl = (target, term = winter) => `${base}eligible-courses/${target.studentId}?${new URLSearchParams({ termId: String(term._id), returnTo })}`;
  const table = (target) => target.getByRole('table', { name: 'Other eligible courses', exact: true });
  const row = (target, key) => table(target).getByRole('row').filter({ has: target.getByRole('cell', { name: courses[key].code, exact: true }) });
  const addButton = (target, key = 'a') => table(target).getByRole('button', { name: `Add ${courses[key].code} to draft`, exact: true });
  const writes = () => apiRequests.filter(({ method, path }) => method !== 'GET' && path !== '/api/auth/login');
  const reads = (target) => apiRequests.filter(({ method, path }) => method === 'GET' && path.startsWith(`${eligibleApi(target)}?`));
  const candidateKeys = ['base', 'a', 'b', 'c', 'small', 'expensive'];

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

  async function readCourses(target, actor, term = winter, navigate = () => target.goto(courseUrl(actor, term))) {
    const [response] = await Promise.all([
      target.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === eligibleApi(actor) && url.searchParams.get('termId') === String(term._id) && response.request().method() === 'GET';
      }),
      navigate(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    const data = await response.json();
    expect(Object.keys(data).sort()).toEqual(['bachelorProjectSelected', 'courses', 'draft', 'selectedCourses', 'selectionIssues', 'student', 'term', 'unavailableReasons']);
    expect(Object.keys(data.draft).sort()).toEqual([
      'activatedExtraCreditHours', 'allowedCreditHours', 'blockingReasons', 'canAdd', 'canRemove', 'extraCreditHoursRequired',
      'extraHoursUnavailableReason', 'id', 'lastSavedAt', 'remainingCreditHours', 'removalBlockingReasons', 'selectedCreditHours', 'status', 'version',
    ]);
    const stored = await StudentSchedule.findOne({ studentId: actor._id, termId: term._id }).lean();
    expect(data.draft).toMatchObject({ id: stored ? String(stored._id) : null, lastSavedAt: stored?.updatedAt.toISOString() ?? null,
      version: stored?.__v ?? null, activatedExtraCreditHours: null, extraHoursUnavailableReason: 'Extra-hours activation is not integrated.' });
    expect(typeof data.draft.canRemove).toBe('boolean');
    expect(Array.isArray(data.draft.removalBlockingReasons)).toBe(true);
    expect(data.selectionIssues).toEqual([]);
    for (const course of data.selectedCourses) {
      expect(Object.keys(course).sort()).toEqual(['assignedSlotCount', 'blockingReasons', 'canRemove', 'code', 'creditHours', 'explicitlySelected', 'id', 'mandatory', 'name']);
      const remove = target.getByRole('table', { name: 'Selected courses', exact: true })
        .getByRole('button', { name: `Remove ${course.code ?? course.id} from draft`, exact: true });
      if (course.canRemove) await expect(remove).toBeEnabled();
      else await expect(remove).toBeDisabled();
    }
    for (const course of data.courses) {
      expect(typeof course.canAdd).toBe('boolean');
      expect(Array.isArray(course.blockingReasons)).toBe(true);
    }
    await expect(target.getByRole('heading', { name: actor.fullName, exact: true })).toBeVisible();
    await expect(target.getByLabel('Academic term', { exact: true })).toHaveValue(String(term._id));
    await expect(table(target).locator('tbody tr')).toHaveCount(data.courses.length);
    await expect(table(target).locator('tbody tr td:first-child')).toHaveText(data.courses.map(({ code }) => code));
    await expect(target.getByRole('button', { name: /save|pay|extra hours/i })).toHaveCount(0);
    return data;
  }

  async function expectedView(target, version, added = []) {
    const selectedCreditHours = 12 + added.reduce((sum, key) => sum + courses[key].creditHours, 0);
    const stored = await StudentSchedule.findOne({ studentId: target._id, termId: winter._id }).lean();
    return {
      student: { studentId: target.studentId, fullName: target.fullName, major: 'CS', currentSemester: 7 },
      term: { id: String(winter._id), season: 'Winter', academicYear }, bachelorProjectSelected: false, unavailableReasons: [],
      draft: { status: 'Draft', version, canAdd: true, blockingReasons: [], canRemove: true, removalBlockingReasons: [], selectedCreditHours,
        allowedCreditHours: 28, remainingCreditHours: 28 - selectedCreditHours, id: String(stored._id), lastSavedAt: stored.updatedAt.toISOString(),
        extraCreditHoursRequired: 0, activatedExtraCreditHours: null, extraHoursUnavailableReason: 'Extra-hours activation is not integrated.' },
      selectionIssues: [],
      selectedCourses: ['mandatory', 'slotOnly', 'base', ...added].map((key) => {
        const course = courses[key];
        const mandatory = ['mandatory', 'slotOnly'].includes(key);
        return { id: String(course._id), code: course.code, name: course.name, creditHours: course.creditHours,
          explicitlySelected: key !== 'slotOnly', assignedSlotCount: key === 'mandatory' ? 1 : key === 'slotOnly' ? 2 : 0,
          mandatory, canRemove: !mandatory, blockingReasons: mandatory ? [
            'Mandatory courses with a latest failed or unattended result cannot be removed.',
            'Removing assigned slots requires a replica-set MongoDB transaction.',
          ] : [] };
      }).sort((a, b) => a.code.localeCompare(b.code)),
      courses: candidateKeys.map((key) => {
        const course = courses[key];
        const selected = key === 'base' || added.includes(key);
        const blockingReasons = [];
        if (selected) blockingReasons.push('The course is already selected.');
        if (selectedCreditHours + course.creditHours > 28) blockingReasons.push('Adding the course would exceed the allowed credit hours.');
        return {
          id: String(course._id), offeringId: String(offerings.get(`${winter._id}:${key}`)._id),
          code: course.code, name: course.name, type: 'core', creditHours: course.creditHours,
          plannedSemester: course.studyPlan[0].semester, offeringSeasons: ['Winter', 'Summer'],
          prerequisites: key === 'a' ? [{ id: String(courses.recovered._id), code: courses.recovered.code, name: courses.recovered.name }] : [],
          selected, requiresExtraHours: false, canAdd: blockingReasons.length === 0, blockingReasons,
        };
      }),
    };
  }

  async function expectHours(target, selected, allowed, remaining) {
    const panel = target.getByRole('region', { name: 'Draft course addition', exact: true });
    for (const [label, value] of [['Selected credit hours', selected], ['Allowed standard credit hours', allowed], ['Remaining standard credit hours', remaining]]) {
      await expect(panel.locator('.detail-item').filter({ has: target.getByText(label, { exact: true }) }).locator('dd'))
        .toHaveText(value === null ? 'Not available' : formatCreditHours(value));
    }
  }

  async function expectAdditionOnly(target, key, dto) {
    const after = await snapshot();
    const collection = StudentSchedule.collection.name;
    const index = expectedDb[collection].findIndex((entry) => entry.studentId === String(target._id) && entry.termId === String(winter._id));
    const previous = expectedDb[collection][index];
    const current = after[collection].find(({ _id }) => _id === previous._id);
    expect(Date.parse(current.updatedAt)).toBeGreaterThan(Date.parse(previous.updatedAt));
    const expected = { ...previous, selectedCourseIds: [...previous.selectedCourseIds, String(courses[key]._id)],
      __v: previous.__v + 1, updatedAt: current.updatedAt };
    expect(current).toEqual(expected);
    const next = structuredClone(expectedDb);
    next[collection][index] = expected;
    expect(after).toEqual(next);
    expect(dto.draft.version).toBe(current.__v);
    expect(dto.draft.lastSavedAt).toBe(current.updatedAt);
    expectedDb = next;
  }

  async function addCourse(target, actor, key, version, selected, initiate = () => addButton(target, key).click()) {
    const readsBefore = reads(actor).length;
    const writesBefore = writes().length;
    const [response] = await Promise.all([
      target.waitForResponse((response) => new URL(response.url()).pathname === additionApi(actor) && response.request().method() === 'POST'),
      initiate(),
    ]);
    expect(response.request().postDataJSON()).toEqual({ termId: String(winter._id), courseId: String(courses[key]._id), version });
    expect(response.status(), await response.text()).toBe(200);
    const dto = await response.json();
    expect(dto).toEqual(await expectedView(actor, version + 1, selected));
    await expect(target.getByRole('status')).toHaveText(`${courses[key].code} added to the draft.`);
    for (const selectedKey of selected) {
      await expect(row(target, selectedKey).getByRole('cell', { name: 'Already selected', exact: true })).toBeVisible();
      await expect(row(target, selectedKey).getByRole('cell', { name: 'Selected in schedule', exact: true })).toBeVisible();
      await expect(addButton(target, selectedKey)).toHaveCount(0);
    }
    await expectHours(target, dto.draft.selectedCreditHours, 28, dto.draft.remainingCreditHours);
    expect(reads(actor)).toHaveLength(readsBefore);
    expect(writes()).toHaveLength(writesBefore + 1);
    await expectAdditionOnly(actor, key, dto);
    const indicator = target.getByText(/Changes are saved automatically/);
    await expect(indicator).toContainText(`Saved. Last saved: ${formatDateTime(dto.draft.lastSavedAt)}. Revision: ${dto.draft.version}.`);
    await expect(indicator.locator('time')).toHaveAttribute('datetime', dto.draft.lastSavedAt);
    return dto;
  }

  async function expectBlocked(target, actor, term, reason) {
    const before = await snapshot();
    const writesBefore = writes().length;
    const dto = await readCourses(target, actor, term);
    expect(dto.draft.canAdd).toBe(false);
    expect(dto.draft.blockingReasons).toContain(reason);
    await expect(target.getByRole('region', { name: 'Draft course addition' }).locator('.notice')
      .filter({ has: target.getByRole('heading', { name: 'Adding courses is unavailable', exact: true }) })
      .getByText(reason, { exact: true })).toBeVisible();
    await expect(row(target, 'a')).toBeVisible();
    for (const course of dto.courses) {
      expect(course.canAdd).toBe(false);
      expect(course.blockingReasons).toEqual(expect.arrayContaining(dto.draft.blockingReasons));
      if (!course.selected) await expect(table(target).getByRole('button', { name: `Add ${course.code} to draft`, exact: true })).toBeDisabled();
    }
    await expect(target.locator('button[aria-label^="Add "]:enabled')).toHaveCount(0);
    await addButton(target).evaluate((button) => button.click());
    expect(writes()).toHaveLength(writesBefore);
    expect(await snapshot()).toEqual(before);
    return dto;
  }

  async function assertLayout(target, width) {
    await target.evaluate(async () => { await document.fonts.ready; });
    expect(await target.evaluate(() => ({
      html: document.documentElement.scrollWidth, body: document.body.scrollWidth, viewport: window.innerWidth,
    }))).toEqual({ html: width, body: width, viewport: width });
    const region = target.getByRole('region', { name: 'Other eligible courses', exact: true });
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
      await region.evaluate((element) => { element.scrollLeft = 0; });
    }
  }

  await scenario('Advisor signs in through the actual UI with an httpOnly cookie', () => login(page, advisor));
  await scenario('Persisted Draft deduplicates explicit and slot-only mandatory selections into 12 hours; latest passed prerequisite unlocks A', async () => {
    const dto = await readCourses(page, student);
    expect(dto).toEqual(await expectedView(student, 4));
    await expectHours(page, 12, 28, 16);
    await expect(row(page, 'base').getByRole('cell', { name: 'Already selected', exact: true })).toBeVisible();
    for (const key of ['mandatory', 'slotOnly', 'recovered']) await expect(row(page, key)).toHaveCount(0);
    await expect(addButton(page)).toBeEnabled();
    await expect(addButton(page, 'b')).toBeEnabled();
    await expect(addButton(page, 'expensive')).toBeDisabled();
    await expect(row(page, 'expensive').getByText('Adding the course would exceed the allowed credit hours.', { exact: true })).toBeVisible();
    await expect(table(page).getByRole('columnheader')).toHaveText([
      'Code', 'Course', 'Credit hours', 'Type', 'Planned semester', 'Prerequisites', 'Status', 'Extra hours', 'Actions',
    ]);
    expect(await snapshot()).toEqual(initialDb);
    expect(writes()).toEqual([]);
  });
  await scenario('Pending real HTTP add A shows Adding... with stable Add aria-label, locks writes and term/navigation, then commits only course IDs', async () => {
    const pending = Promise.withResolvers();
    const transport = { path: additionApi(student), wait: pending.promise, release: pending.resolve, received: false };
    gate = transport;
    heldRequests.add(transport.release);
    const before = await snapshot();
    const url = page.url();
    try {
      await addCourse(page, student, 'a', 4, ['a'], async () => {
        await addButton(page).click();
        await expect.poll(() => transport.received).toBe(true);
        await expect(addButton(page)).toHaveText('Adding...');
        await expect(addButton(page)).toHaveAttribute('aria-busy', 'true');
        await expect(addButton(page)).toHaveAttribute('aria-label', 'Add CSEN 701 to draft');
        await expect(addButton(page)).toBeDisabled();
        await expect(addButton(page, 'b')).toBeDisabled();
        await expect(page.locator('button[aria-label^="Remove "]:enabled')).toHaveCount(0);
        await page.getByRole('button', { name: `Remove ${courses.base.code} from draft`, exact: true }).evaluate((button) => button.click());
        await expect(page.getByRole('dialog', { name: 'Remove course from draft?', exact: true })).toHaveCount(0);
        await expect(page.getByLabel('Academic term', { exact: true })).toBeDisabled();
        await expectHours(page, 12, 28, 16);
        await expect(row(page, 'a').getByRole('cell', { name: 'Already selected', exact: true })).toHaveCount(0);
        await addButton(page).evaluate((button) => { button.click(); button.click(); });
        await addButton(page, 'b').evaluate((button) => button.click());
        expect(await snapshot()).toEqual(before);
        await page.getByRole('link', { name: 'Back to student details', exact: true }).click();
        const dialog = page.getByRole('dialog', { name: 'Save in progress', exact: true });
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText('Leaving or refreshing does not cancel a request already sent to the server.');
        await expect(dialog.getByRole('button', { name: 'Discard changes', exact: true })).toHaveCount(0);
        await expect(page).toHaveURL(url);
        await dialog.getByRole('button', { name: 'Keep editing', exact: true }).click();
        expect(await page.evaluate(() => {
          const event = new Event('beforeunload', { cancelable: true });
          window.dispatchEvent(event);
          return event.defaultPrevented;
        })).toBe(true);
        transport.release();
      });
    } finally { transport.release(); }
    await expect(page.getByLabel('Academic term', { exact: true })).toBeEnabled();
    await expect(addButton(page, 'b')).toBeEnabled();
    await expect(addButton(page, 'b')).toHaveAttribute('aria-busy', 'false');
    expect(await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    })).toBe(false);
  });
  await scenario('Advisor adds B using POST-returned version 5 without a GET; full 21-hour snapshot now disables larger C', async () => {
    await addCourse(page, student, 'b', 5, ['a', 'b']);
    await expect(addButton(page, 'c')).toBeDisabled();
    await expect(row(page, 'c').getByText('Adding the course would exceed the allowed credit hours.', { exact: true })).toBeVisible();
    await expect(addButton(page, 'small')).toBeEnabled();
  });
  await scenario('Reload persists A and B without assigning any new slots or consuming full seats; completed navigation is unlocked', async () => {
    const dto = await readCourses(page, student, winter, () => page.reload());
    expect(dto).toEqual(await expectedView(student, 6, ['a', 'b']));
    for (const key of ['a', 'b']) await expect(row(page, key).getByRole('cell', { name: 'Already selected', exact: true })).toBeVisible();
    const stored = await StudentSchedule.findOne({ studentId: student._id, termId: winter._id }).lean();
    expect(stored.slotIds.map(String)).toEqual([mandatorySlot, unattendedSlot, tutorial].map(({ _id }) => String(_id)));
    expect(stored.slotIds.map(String)).not.toContain(String(slots.get(`${winter._id}:a`)._id));
    expect(stored.slotIds.map(String)).not.toContain(String(slots.get(`${winter._id}:b`)._id));
    expect(await snapshot()).toEqual(expectedDb);
    await page.getByRole('link', { name: 'Back to student details', exact: true }).click();
    await expect(page).toHaveURL(`${base}students/${student.studentId}?${new URLSearchParams({ returnTo })}`);
    await expect(page.getByRole('dialog', { name: 'Save in progress', exact: true })).toHaveCount(0);
  });
  await scenario('Separately UI-authenticated student cannot see their Draft, selected course IDs or download controls', async () => {
    const studentPage = await newPage();
    await login(studentPage, student);
    const [response] = await Promise.all([
      studentPage.waitForResponse((response) => new URL(response.url()).pathname === '/api/schedules/me'),
      studentPage.goto(`${base}schedule`),
    ]);
    expect(response.status()).toBe(404);
    const message = `Your Winter ${academicYear} schedule is not ready yet. It appears here once your advisor completes it`;
    expect(await response.json()).toEqual({ message });
    await expect(studentPage.getByRole('heading', { name: 'Schedule not available', exact: true })).toBeVisible();
    await expect(studentPage.getByText(message, { exact: true })).toBeVisible();
    await expect(studentPage.getByRole('table')).toHaveCount(0);
    await expect(studentPage.getByRole('button', { name: 'Download PDF', exact: true })).toHaveCount(0);
    const explicit = await studentPage.context().request.get(`${apiBase}/api/schedules/me?termId=${winter._id}`);
    expect(explicit.status()).toBe(404);
    expect(await explicit.json()).toEqual({ message });
    await studentPage.context().close();
  });
  await scenario('Open Summer without a draft remains readable, blocks Add and never auto-creates mandatory selections or schedules', async () => {
    const dto = await expectBlocked(page, student, summer, 'An existing Draft schedule is required. Create the draft before adding courses.');
    expect(dto.draft).toMatchObject({ status: null, version: null, selectedCreditHours: 0, allowedCreditHours: 28, remainingCreditHours: 28 });
    expect(dto.courses.map(({ id }) => id)).toEqual(candidateKeys.map((key) => String(courses[key]._id)));
    expect(await StudentSchedule.countDocuments({ termId: summer._id })).toBe(0);
  });
  await scenario('Missing latest unattended mandatory selection blocks all additions without automatically selecting it', async () => {
    const dto = await expectBlocked(page, students.mandatoryMissing, winter, 'All mandatory courses must be selected before adding other courses.');
    expect(dto.draft).toMatchObject({ status: 'Draft', version: 4, selectedCreditHours: 9, allowedCreditHours: 28, remainingCreditHours: 19 });
  });
  await scenario('Unknown GPA blocks UI with unavailable allowance, not a fabricated numeric budget', async () => {
    const dto = await expectBlocked(page, students.unknownGpa, winter, 'A finite GPA between 0.7 and 5 is required to determine the credit-hour allowance.');
    expect(dto.draft).toMatchObject({ selectedCreditHours: 12, allowedCreditHours: null, remainingCreditHours: null });
    await expectHours(page, 12, null, null);
  });
  await scenario('Closed Cairo deadline and Processed status each keep courses readable but separately block additions', async () => {
    const closedDto = await expectBlocked(page, student, closed, 'The advising period is closed.');
    expect(closedDto.draft).toMatchObject({ status: 'Draft', version: 2 });
    expect(closedDto.draft.blockingReasons).toEqual(['The advising period is closed.']);
    const processedDto = await expectBlocked(page, students.processed, winter, 'Only a Draft schedule can be edited.');
    expect(processedDto.draft.status).toBe('Processed');
    expect(processedDto.draft.blockingReasons).toEqual(['Only a Draft schedule can be edited.']);
  });
  await scenario('Selected bachelor project exposes companions but blocks unavailable extra-hour approval and financial settlement', async () => {
    const dto = await expectBlocked(page, students.project, winter,
      'Bachelor-project companions require approved extra hours and financial settlement. Extra-hours activation is unavailable.');
    expect(dto.bachelorProjectSelected).toBe(true);
    expect(dto.courses.every(({ requiresExtraHours }) => requiresExtraHours)).toBe(true);
    await expect(row(page, 'a').getByRole('cell', { name: 'Approval and settlement required', exact: true })).toBeVisible();
    await expectHours(page, 0, 28, 28);
  });
  await scenario('Coordinator authenticates through a separate real UI session and adds A then B using returned versions 10 and 11', async () => {
    await login(coordinatorPage, coordinator);
    expect(await readCourses(coordinatorPage, students.coordinator)).toEqual(await expectedView(students.coordinator, 9));
    await addCourse(coordinatorPage, students.coordinator, 'a', 9, ['a']);
    await addCourse(coordinatorPage, students.coordinator, 'b', 10, ['a', 'b']);
    expect(await readCourses(coordinatorPage, students.coordinator, winter, () => coordinatorPage.reload()))
      .toEqual(await expectedView(students.coordinator, 11, ['a', 'b']));
  });
  await scenario('Other staff live API write creates stale UI; real 409 locks every Add with explicit reload and no replay', async () => {
    const actor = students.stale;
    expect(await readCourses(page, actor)).toEqual(await expectedView(actor, 4));
    const response = await coordinatorPage.context().request.post(`${apiBase}${additionApi(actor)}`, {
      data: { termId: String(winter._id), courseId: String(courses.a._id), version: 4 },
    });
    expect(response.status(), await response.text()).toBe(200);
    const committed = await response.json();
    expect(committed).toEqual(await expectedView(actor, 5, ['a']));
    await expectAdditionOnly(actor, 'a', committed);
    await expect(addButton(page)).toBeEnabled();
    await expectHours(page, 12, 28, 16);
    const readsBefore = reads(actor).length;
    const writesBefore = writes().length;
    const [conflict] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === additionApi(actor) && response.request().method() === 'POST'),
      addButton(page, 'b').click(),
    ]);
    expect(conflict.request().postDataJSON()).toEqual({ termId: String(winter._id), courseId: String(courses.b._id), version: 4 });
    expect(conflict.status()).toBe(409);
    expect(await conflict.json()).toEqual({ message: 'The schedule changed. Reload courses before adding again.' });
    await expect(page.getByRole('alert')).toContainText('The server may already have applied this change. Reload courses before making another change; the request will not be replayed.');
    await expect(page.getByRole('button', { name: 'Reload courses', exact: true })).toBeEnabled();
    for (const key of ['a', 'b', 'c', 'small', 'expensive']) await expect(addButton(page, key)).toBeDisabled();
    await expect(page.getByLabel('Academic term', { exact: true })).toBeEnabled();
    await expectHours(page, 12, 28, 16);
    await expect(row(page, 'a').getByRole('cell', { name: 'Already selected', exact: true })).toHaveCount(0);
    await addButton(page, 'b').evaluate((button) => button.click());
    await page.waitForTimeout(200);
    expect(reads(actor)).toHaveLength(readsBefore);
    expect(writes()).toHaveLength(writesBefore + 1);
    expect(await snapshot()).toEqual(expectedDb);
  });
  await scenario('Explicit Reload courses reads the committed full snapshot without replay, preserves context and unlocks a fresh version-5 write', async () => {
    const actor = students.stale;
    const url = page.url();
    const writesBefore = writes().length;
    const readsBefore = reads(actor).length;
    const dto = await readCourses(page, actor, winter, () => page.getByRole('button', { name: 'Reload courses', exact: true }).click());
    expect(dto).toEqual(await expectedView(actor, 5, ['a']));
    await expect(page).toHaveURL(url);
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(row(page, 'a').getByRole('cell', { name: 'Already selected', exact: true })).toBeVisible();
    await expectHours(page, 18, 28, 10);
    await expect(addButton(page, 'b')).toBeEnabled();
    expect(reads(actor)).toHaveLength(readsBefore + 1);
    expect(writes()).toHaveLength(writesBefore);
    expect(await snapshot()).toEqual(expectedDb);
    await addCourse(page, actor, 'b', 5, ['a', 'b']);
  });
  await scenario('1440px desktop and 390px mobile contain the document and keep the nine-column table keyboard-scrollable', async () => {
    await readCourses(page, student);
    await assertLayout(page, 1440);
    await page.setViewportSize({ width: 390, height: 960 });
    expect(await readCourses(page, student, winter, () => page.reload())).toEqual(await expectedView(student, 6, ['a', 'b']));
    await assertLayout(page, 390);
    await page.getByRole('region', { name: 'Other eligible courses', exact: true }).evaluate((element) => { element.scrollLeft = element.scrollWidth; });
    await expect(addButton(page, 'small')).toBeEnabled();
    await expect(row(page, 'a').getByRole('cell', { name: 'Already selected', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /save|pay/i })).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 960 });
  });
  await scenario('Only six intentional additions and one stale POST occurred; seats, wallets, records, workflow and all other persisted fields are unchanged', async () => {
    expect(await snapshot()).toEqual(expectedDb);
    expect(await StudentSchedule.countDocuments()).toBe(8);
    expect(await StudentSchedule.countDocuments({ termId: summer._id })).toBe(0);
    const mutations = writes();
    expect(mutations.map(({ method, path, status }) => ({ method, path, status }))).toEqual([
      ...[student, student, students.coordinator, students.coordinator, students.stale].map((target) => ({ method: 'POST', path: additionApi(target), status: 200 })),
      { method: 'POST', path: additionApi(students.stale), status: 409 },
      { method: 'POST', path: additionApi(students.stale), status: 200 },
    ]);
    expect(apiRequests.filter(({ path, method }) => path === '/api/auth/login' && method === 'POST')).toHaveLength(3);
    expect(pageErrors).toEqual([]);
    expect(apiFailures).toEqual([]);
    expect(heldRequests.size).toBe(0);
  });
  if (failures.length) failure = new AggregateError(failures, `${failures.length} requirement 71 scenarios failed`);
} catch (error) {
  failure = failures.length ? new AggregateError([...failures, error], 'Requirement 71 browser run failed') : error;
} finally {
  // Release transport and attempt every close even after startup, scenario or cleanup failures.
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
console.log(`Chromium passed: ${scenarioCount} real fullstack requirement 71 scenarios; 1440px and 390px; no API mocks; only selected IDs, versions and timestamps changed; all resources closed.`);

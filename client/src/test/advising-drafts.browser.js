import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { formatCreditHours, formatDateTime } from '../utils/format.js';

// Run from client: DOTENV_CONFIG_PATH=/dev/null node src/test/advising-drafts.browser.js
// Req 73-74 only: real UI/API, standalone memory MongoDB, no .env, development records or API mocks.
process.env.DOTENV_CONFIG_PATH = '/dev/null';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(32).toString('hex');

const require = createRequire(new URL('../../../server/package.json', import.meta.url));
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const DRAFT_KEYS = ['activatedExtraCreditHours', 'allowedCreditHours', 'blockingReasons', 'canAdd', 'canRemove',
  'extraCreditHoursRequired', 'extraHoursUnavailableReason', 'id', 'lastSavedAt', 'remainingCreditHours',
  'removalBlockingReasons', 'selectedCreditHours', 'status', 'version'];
const METRICS = { selectedCreditHours: 'Selected credit hours', allowedCreditHours: 'Allowed standard credit hours',
  extraCreditHoursRequired: 'Extra credit hours required', activatedExtraCreditHours: 'Activated extra credit hours',
  remainingCreditHours: 'Remaining standard credit hours' };
const UNAVAILABLE = 'Extra-hours activation is not integrated.';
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
  const uri = mongo.getUri(`advising_drafts_browser_${randomUUID().replaceAll('-', '')}`);
  await mongoose.connect(uri);
  expect(mongoose.connection.host).toBe('127.0.0.1');
  expect((await mongoose.connection.db.admin().command({ hello: 1 })).setName).toBeUndefined();
  const { default: app } = await import('../../../server/app.js');
  const [Admin, Advisor, Coordinator, Student, Course, CourseOffering, Slot, AcademicRecord, AcademicTerm,
    StudentSchedule, WalletTransaction, StudentWorkflowEvent] = await Promise.all([
    'admin', 'advisor', 'coordinator', 'student', 'course', 'course-offering', 'slot', 'academic-record',
    'academic-term', 'student-schedule', 'wallet-transaction', 'student-workflow-event',
  ].map(async (name) => (await import(`../../../server/models/${name}.js`)).default));
  for (const model of [Student, Course, StudentSchedule]) expect(model.base).toBe(mongoose);
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

  const password = 'isolated-advising-drafts-browser-password';
  const passwordHash = await bcrypt.hash(password, 4);
  const { admin: adminSpec, coordinator: coordinatorSpec, advisors } = await import('../../../server/seed/data/users.js');
  const mona = await Admin.create({ ...adminSpec, passwordHash, isActive: true });
  const tarek = await Coordinator.create({ ...coordinatorSpec, passwordHash, isActive: true });
  const rania = await Advisor.create({ ...advisors.find(({ email }) => email === 'rania.fouad@guc.edu.eg'),
    passwordHash, isActive: true, addedBy: tarek._id, addedAt: new Date() });
  const { courses: catalogue } = await import('../../../server/seed/data/courses.js');
  const courseIds = new Map(catalogue.map(({ code }) => [code, new mongoose.Types.ObjectId()]));
  await Course.create(catalogue.map((course) => ({ ...course, _id: courseIds.get(course.code), createdBy: mona._id,
    prerequisites: course.prerequisites.map((code) => {
      expect(courseIds.has(code), `Unresolved prerequisite ${code}`).toBe(true);
      return courseIds.get(code);
    }) })));
  // Arrange existing drafts with test-only fixtures after our own memory connection and test environment exist.
  const { createAdvisingDraftFixtures } = await import('../../../server/test-support/advising-draft-fixtures.js');
  const report = await createAdvisingDraftFixtures({ password });
  const winter = await AcademicTerm.findById(report.term.id).lean();
  const students = await Student.find({ studentId: { $in: report.students.map(({ studentId }) => studentId) } }).sort({ studentId: 1 });
  const [primary, probation, overbudget, bachelor, missingGpa] = students;
  const now = new Date();
  const day = (offset) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset, 12));
  const current = await AcademicTerm.create({ season: 'Winter', academicYear: '2026/2027', createdBy: mona._id,
    termStart: day(-60), teachingStart: day(-50), teachingEnd: day(50), termEnd: day(60),
    advisingDeadline: day(25), swapDeadline: day(30) });
  const closed = await AcademicTerm.create({ season: 'Winter', academicYear: '2024/2025', createdBy: mona._id,
    termStart: '2024-09-01', teachingStart: '2024-09-15', teachingEnd: '2025-01-15', termEnd: '2025-01-31',
    advisingDeadline: '2024-09-30', swapDeadline: '2024-10-15' });
  const missingTerm = new mongoose.Types.ObjectId();
  await StudentSchedule.create([
    { studentId: primary._id, termId: closed._id, selectedCourseIds: [courseIds.get('MATH 501')], slotIds: [],
      status: 'Draft', createdAt: '2024-09-10T09:00:00Z', updatedAt: '2024-09-10T10:15:00Z' },
    { studentId: primary._id, termId: missingTerm, selectedCourseIds: [], slotIds: [],
      status: 'Draft', createdAt: '2024-09-01T09:00:00Z', updatedAt: '2024-09-01T10:15:00Z' },
  ]);
  const normal = await Student.create({ studentId: '99-73999', fullName: 'QA Normal Draft Access Control',
    email: 'qa.normal.draft-access@student.guc.edu.eg', studentType: 'Normal', major: 'CS', currentSemester: 5,
    gpa: 2, passwordHash, isActive: true });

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
  console.log('Fixture: Mona/Tarek/Rania, 75 catalogue courses, five labelled QA drafts, 13 published Winter 2030/2031 offerings; standalone memory database only.');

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
      // Delay transport, not application behavior: Express still handles the real request and response.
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
  const returnTo = '/students?q=QA&studentType=Advising&advisor=all&major=CS&page=2';
  const detailPath = (actor) => `students/${actor.studentId}?${new URLSearchParams({ returnTo })}`;
  const coursePath = (actor, term = winter) => `eligible-courses/${actor.studentId}?${new URLSearchParams({ termId: String(term._id), returnTo })}`;
  const listApi = (actor) => `/api/saved-drafts/students/${actor.studentId}`;
  const eligibleApi = (actor) => `/api/eligible-courses/students/${actor.studentId}`;
  const mutationApi = (actor) => `/api/schedules/students/${actor.studentId}/courses`;
  const savedTable = (target) => target.getByRole('table', { name: 'Saved drafts', exact: true });
  const selectedTable = (target) => target.getByRole('table', { name: 'Selected courses', exact: true });
  const eligibleTable = (target) => target.getByRole('table', { name: 'Other eligible courses', exact: true });
  const hoursPanel = (target) => target.getByRole('region', { name: 'Draft course addition', exact: true });
  const saveIndicator = (target) => hoursPanel(target).getByText(/Changes are saved automatically/);
  const add = (target, code) => eligibleTable(target).getByRole('button', { name: `Add ${code} to draft`, exact: true });
  const remove = (target, code) => selectedTable(target).getByRole('button', { name: `Remove ${code} from draft`, exact: true });
  const writes = () => apiRequests.filter(({ method, path }) => method !== 'GET' && path !== '/api/auth/login');
  const stored = (actor, term = winter) => expectedDb[StudentSchedule.collection.name]
    .find(({ studentId, termId }) => studentId === String(actor._id) && termId === String(term._id));

  async function login(target, actor) {
    await target.goto(`${base}login`);
    await target.getByLabel('GUC email').fill(actor.email);
    await target.getByLabel('Password', { exact: true }).fill(password);
    const [response] = await Promise.all([
      target.waitForResponse((response) => new URL(response.url()).pathname === '/api/auth/login' && response.request().method() === 'POST'),
      target.getByRole('button', { name: 'Sign in', exact: true }).click(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    expect((await response.json()).user).toMatchObject({ role: actor.role, fullName: actor.fullName, email: actor.email });
    await expect(target).toHaveURL(base);
    expect((await target.context().cookies(base)).find(({ name }) => name === 'token')?.httpOnly).toBe(true);
  }

  function validateDraft(data, actor, term = winter) {
    expect(Object.keys(data).sort()).toEqual(['bachelorProjectSelected', 'courses', 'draft', 'selectedCourses', 'selectionIssues', 'student', 'term', 'unavailableReasons']);
    expect(Object.keys(data.draft).sort()).toEqual(DRAFT_KEYS);
    expect(data.student).toEqual({ studentId: actor.studentId, fullName: actor.fullName, major: 'CS', currentSemester: actor.currentSemester });
    expect(data.term).toEqual({ id: String(term._id), season: term.season, academicYear: term.academicYear });
    const schedule = stored(actor, term);
    const ids = new Set(schedule?.selectedCourseIds ?? []);
    const selectedHours = [...ids].reduce((sum, id) => sum + initialDb[Course.collection.name].find(({ _id }) => _id === id).creditHours, 0);
    const allowance = actor.gpa === null ? null : actor.currentSemester === 5 ? actor.gpa >= 3.7 ? 23 : 30 : 24;
    expect(data.draft).toMatchObject({ id: schedule?._id ?? null, status: schedule?.status ?? null,
      version: schedule?.__v ?? null, lastSavedAt: schedule?.updatedAt ?? null, selectedCreditHours: selectedHours,
      allowedCreditHours: allowance, extraCreditHoursRequired: schedule?.bachelorProject ? selectedHours
        : allowance === null ? null : Math.max(0, selectedHours - allowance),
      activatedExtraCreditHours: null, extraHoursUnavailableReason: UNAVAILABLE,
      remainingCreditHours: allowance === null ? null : Math.max(0, allowance - selectedHours) });
    expect(data.bachelorProjectSelected).toBe(Boolean(schedule?.bachelorProject));
    expect(data.draft.canAdd).toBe(data.draft.blockingReasons.length === 0);
    expect(data.draft.canRemove).toBe(data.draft.removalBlockingReasons.length === 0);
    expect(data.selectedCourses.map(({ id }) => id).sort()).toEqual([...ids].sort());
    for (const course of data.selectedCourses) expect(course).toMatchObject({ assignedSlotCount: 0, explicitlySelected: true });
    expect(data.selectionIssues).toEqual([]);
  }

  async function expectView(target, data) {
    await expect(target.getByLabel('Academic term', { exact: true })).toHaveValue(data.term.id);
    for (const [key, label] of Object.entries(METRICS)) {
      await expect(hoursPanel(target).locator('.detail-item').filter({ has: target.getByText(label, { exact: true }) }).locator('dd'))
        .toHaveText(data.draft[key] === null ? 'Not available' : formatCreditHours(data.draft[key]));
    }
    await expect(hoursPanel(target).getByText(UNAVAILABLE, { exact: true })).toBeVisible();
    await expect(saveIndicator(target)).toHaveAttribute('aria-live', 'polite');
    await expect(saveIndicator(target)).toContainText(data.draft.id === null ? 'No saved draft.'
      : `Saved. Last saved: ${formatDateTime(data.draft.lastSavedAt)}. Revision: ${data.draft.version}.`);
    if (data.draft.id !== null) {
      await expect(saveIndicator(target).locator('time')).toHaveAttribute('datetime', data.draft.lastSavedAt);
      await expect(saveIndicator(target).locator('time')).toHaveText(formatDateTime(data.draft.lastSavedAt));
    }
    await expect(target.getByRole('button', { name: /save draft|assign slots|pay|activate/i })).toHaveCount(0);
    if (data.selectedCourses.length) {
      await expect(selectedTable(target).locator('tbody tr td:first-child')).toHaveText(data.selectedCourses.map(({ code }) => code));
    } else {
      await expect(selectedTable(target)).toHaveCount(0);
      await expect(target.getByText('No selected courses.', { exact: true })).toBeVisible();
    }
  }

  async function readCourses(target, actor, term = winter, navigate = () => target.goto(`${base}${coursePath(actor, term)}`)) {
    const before = writes().length;
    const [response] = await Promise.all([
      target.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === eligibleApi(actor) && url.searchParams.get('termId') === String(term._id) && response.request().method() === 'GET';
      }), navigate(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    const data = await response.json();
    validateDraft(data, actor, term);
    await expectView(target, data);
    expect(writes()).toHaveLength(before);
    expect(await snapshot()).toEqual(expectedDb);
    return data;
  }

  async function readList(target, actor, navigate = () => target.goto(`${base}${detailPath(actor)}`)) {
    const before = writes().length;
    const [response] = await Promise.all([
      target.waitForResponse((response) => new URL(response.url()).pathname === listApi(actor) && response.request().method() === 'GET'), navigate(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    const data = await response.json();
    const schedules = expectedDb[StudentSchedule.collection.name].filter(({ studentId, status }) => studentId === String(actor._id) && status === 'Draft')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a._id.localeCompare(b._id));
    expect(data).toEqual({ student: { studentId: actor.studentId, fullName: actor.fullName }, items: schedules.map((schedule) => {
      const term = expectedDb[AcademicTerm.collection.name].find(({ _id }) => _id === schedule.termId);
      const editBlockingReasons = !term ? ['The saved academic term is not available.']
        : term._id === String(closed._id) ? ['The advising period is closed. This draft remains available to view.'] : [];
      return { id: schedule._id, status: 'Draft', term: term ? { id: term._id, season: term.season, academicYear: term.academicYear } : null,
        version: schedule.__v, lastSavedAt: schedule.updatedAt, canEdit: editBlockingReasons.length === 0, editBlockingReasons };
    }) });
    await expect(savedTable(target).locator('tbody tr')).toHaveCount(data.items.length);
    for (const [index, item] of data.items.entries()) {
      const row = savedTable(target).locator('tbody tr').nth(index);
      await expect(row.getByRole('cell').nth(0)).toHaveText(item.term ? `${item.term.season} ${item.term.academicYear}` : 'Not available');
      await expect(row.getByRole('cell').nth(1)).toHaveText('Draft');
      await expect(row.getByRole('cell').nth(2)).toHaveText(String(item.version));
      await expect(row.locator('time')).toHaveAttribute('datetime', item.lastSavedAt);
      await expect(row.locator('time')).toHaveText(formatDateTime(item.lastSavedAt));
      const link = row.getByRole('link', { name: item.canEdit ? 'Continue draft' : 'View draft', exact: true });
      if (item.term) await expect(link).toHaveAttribute('href', `/eligible-courses/${actor.studentId}?${new URLSearchParams({ termId: item.term.id, returnTo })}`);
      else {
        await expect(link).toHaveAttribute('aria-disabled', 'true');
        expect(await link.getAttribute('href')).toBeNull();
        await expect(row).toContainText('The saved term is unavailable. This draft cannot be opened.');
      }
    }
    expect(writes()).toHaveLength(before);
    expect(await snapshot()).toEqual(expectedDb);
    return data;
  }

  async function expectMutationOnly(actor, code, method, data) {
    const after = await snapshot();
    const previous = stored(actor);
    const current = after[StudentSchedule.collection.name].find(({ _id }) => _id === previous._id);
    const id = String(courseIds.get(code));
    expect(Date.parse(current.updatedAt)).toBeGreaterThan(Date.parse(previous.updatedAt));
    const next = structuredClone(expectedDb);
    next[StudentSchedule.collection.name][next[StudentSchedule.collection.name].findIndex(({ _id }) => _id === previous._id)] = {
      ...previous, selectedCourseIds: method === 'POST' ? [...previous.selectedCourseIds, id] : previous.selectedCourseIds.filter((ref) => ref !== id),
      __v: previous.__v + 1, updatedAt: current.updatedAt,
    };
    expect(after).toEqual(next);
    expectedDb = next;
    validateDraft(data, actor);
    committedWrites.push({ method, path: mutationApi(actor), status: 200 });
  }

  async function mutate(target, actor, code, method, initiate = async () => {
    if (method === 'POST') await add(target, code).click();
    else {
      await remove(target, code).click();
      const dialog = target.getByRole('dialog', { name: 'Remove course from draft?', exact: true });
      await expect(dialog).not.toContainText('releases seats');
      await dialog.getByRole('button', { name: 'Remove course', exact: true }).click();
    }
  }) {
    const version = stored(actor).__v;
    const readsBefore = apiRequests.filter(({ method }) => method === 'GET').length;
    const writesBefore = writes().length;
    const [response] = await Promise.all([
      target.waitForResponse((response) => new URL(response.url()).pathname === mutationApi(actor) && response.request().method() === method), initiate(),
    ]);
    expect(response.request().postDataJSON()).toEqual({ termId: String(winter._id), courseId: String(courseIds.get(code)), version });
    expect(response.status(), await response.text()).toBe(200);
    const data = await response.json();
    await expectMutationOnly(actor, code, method, data);
    await expectView(target, data);
    await expect(target.getByRole('status').filter({ hasText: `${code} ${method === 'POST' ? 'added to' : 'removed from'} the draft.` })).toBeVisible();
    expect(apiRequests.filter(({ method }) => method === 'GET')).toHaveLength(readsBefore);
    expect(writes()).toHaveLength(writesBefore + 1);
    return data;
  }

  await scenario('Rania and Tarek sign in through actual UI logins and separate httpOnly sessions', async () => {
    await login(page, rania);
    await login(coordinatorPage, tarek);
    expect(await snapshot()).toEqual(initialDb);
  });
  await scenario('Test-only existing-draft fixtures are published and slotless; selected/standard/required/activated/remaining values match all five profiles', async () => {
    expect(await Course.countDocuments()).toBe(75);
    expect(students.map(({ studentId }) => studentId)).toEqual(['99-73001', '99-73002', '99-73003', '99-73004', '99-73005']);
    expect(await CourseOffering.countDocuments({ termId: winter._id, isPublished: true })).toBe(13);
    expect(await Slot.countDocuments({ assignedCount: { $ne: 0 } })).toBe(0);
    const expected = [[4, 30, 0, null, 26], [18, 23, 0, null, 5], [28, 24, 4, null, 0], [12, 24, 12, null, 12], [4, null, null, null, null]];
    for (const [index, actor] of students.entries()) {
      const data = await readCourses(page, actor);
      expect(Object.keys(METRICS).map((key) => data.draft[key])).toEqual(expected[index]);
      expect(stored(actor)).toMatchObject({ status: 'Draft', slotIds: [], __v: 0, templateId: null });
    }
    expect(writes()).toEqual([]);
  });
  await scenario('Saved drafts lists actual metadata and Continue opens QA Winter 2030, not the running 2026 term', async () => {
    const list = await readList(page, primary);
    expect(list.items[0].term).toEqual({ id: String(winter._id), season: 'Winter', academicYear: '2030/2031' });
    const data = await readCourses(page, primary, winter, () => savedTable(page).getByRole('link', { name: 'Continue draft', exact: true }).click());
    expect(data.draft).toMatchObject({ version: 0, selectedCreditHours: 4, allowedCreditHours: 30, extraCreditHoursRequired: 0, remainingCreditHours: 26 });
    await expect(page).toHaveURL(`${base}${coursePath(primary)}`);
    expect(new URL(page.url()).searchParams.get('termId')).not.toBe(String(current._id));
    await expect(add(page, 'CSEN 501')).toBeEnabled();
  });
  await scenario('Pending real HTTP Add shows Saving, never Saved or a fabricated timestamp; full POST confirms revision 1 and 10/30/0/20', async () => {
    const pending = Promise.withResolvers();
    const transport = { path: mutationApi(primary), wait: pending.promise, release: pending.resolve, received: false };
    gate = transport;
    heldRequests.add(transport.release);
    const before = await snapshot();
    try {
      const data = await mutate(page, primary, 'CSEN 501', 'POST', async () => {
        await add(page, 'CSEN 501').click();
        await expect.poll(() => transport.received).toBe(true);
        await expect(saveIndicator(page)).toContainText('Saving...');
        await expect(saveIndicator(page)).not.toContainText('Saved.');
        await expect(saveIndicator(page).locator('time')).toHaveCount(0);
        await expect(page.getByLabel('Academic term', { exact: true })).toBeDisabled();
        await expect(add(page, 'CSEN 501')).toBeDisabled();
        await expect(remove(page, 'MATH 501')).toBeDisabled();
        expect(await snapshot()).toEqual(before);
        transport.release();
      });
      expect(data.draft).toMatchObject({ version: 1, selectedCreditHours: 10, allowedCreditHours: 30,
        extraCreditHoursRequired: 0, activatedExtraCreditHours: null, remainingCreditHours: 20 });
      expect(stored(primary).slotIds).toEqual([]);
    } finally { transport.release(); }
  });
  await scenario('In-app back, Saved drafts resume, F5 and a fresh authenticated browser context persist exact term, filters and metadata', async () => {
    await expect(page.getByRole('link', { name: 'Back to student details', exact: true })).toHaveAttribute('href', `/${detailPath(primary)}`);
    const list = await readList(page, primary, () => page.getByRole('link', { name: 'Back to student details', exact: true }).click());
    expect(list.items[0]).toMatchObject({ version: 1, lastSavedAt: stored(primary).updatedAt });
    await expect(page.getByRole('link', { name: 'Back to student results', exact: true })).toHaveAttribute('href', returnTo);
    const resumed = await readCourses(page, primary, winter, () => savedTable(page).getByRole('link', { name: 'Continue draft', exact: true }).click());
    expect(await readCourses(page, primary, winter, () => page.reload())).toEqual(resumed);
    const fresh = await newPage();
    await login(fresh, rania);
    expect(await readCourses(fresh, primary)).toEqual(resumed);
    expect(new URL(fresh.url()).searchParams.get('returnTo')).toBe(returnTo);
    await fresh.context().close();
  });
  await scenario('Saved incomplete courses still lack required teaching slots, remain Draft and cannot be seen or downloaded by the student', async () => {
    for (const code of ['MATH 501', 'CSEN 501']) {
      const course = await Course.findById(courseIds.get(code)).lean();
      expect(course.lectureHours + course.tutorialHours + course.labHours).toBeGreaterThan(0);
    }
    expect(stored(primary)).toMatchObject({ status: 'Draft', slotIds: [], templateId: null });
    const studentPage = await newPage();
    await login(studentPage, primary);
    const [response] = await Promise.all([
      studentPage.waitForResponse((response) => new URL(response.url()).pathname === '/api/schedules/me'), studentPage.goto(`${base}schedule`),
    ]);
    expect(response.status()).toBe(404);
    await expect(studentPage.getByRole('heading', { name: 'Schedule not available', exact: true })).toBeVisible();
    await expect(studentPage.getByRole('table')).toHaveCount(0);
    await expect(studentPage.getByRole('button', { name: 'Download PDF', exact: true })).toHaveCount(0);
    const explicit = await studentPage.context().request.get(`${apiBase}/api/schedules/me?termId=${winter._id}`);
    expect(explicit.status()).toBe(404);
    expect(await explicit.json()).toEqual({ message: 'Your Winter 2030/2031 schedule is not ready yet. It appears here once your advisor completes it' });
    await studentPage.context().close();
    expect(await snapshot()).toEqual(expectedDb);
  });
  await scenario('Removing every final course retains an empty saved Draft with actual DELETE timestamps, revisions and a Continue link', async () => {
    await readCourses(page, primary);
    await mutate(page, primary, 'CSEN 501', 'DELETE');
    const empty = await mutate(page, primary, 'MATH 501', 'DELETE');
    expect(empty.draft).toMatchObject({ version: 3, status: 'Draft', selectedCreditHours: 0, remainingCreditHours: 30, extraCreditHoursRequired: 0 });
    expect(stored(primary)).toMatchObject({ selectedCourseIds: [], slotIds: [], status: 'Draft' });
    const list = await readList(page, primary);
    expect(list.items[0]).toMatchObject({ id: empty.draft.id, version: 3, canEdit: true, lastSavedAt: empty.draft.lastSavedAt });
    expect(await readCourses(page, primary, winter, () => savedTable(page).getByRole('link', { name: 'Continue draft', exact: true }).click())).toEqual(empty);
    expect(await readCourses(page, primary, winter, () => page.reload())).toEqual(empty);
  });
  await scenario('Probation uses ceil(30 * .75) = 23 standard hours, showing 18 selected and 5 remaining without extra activation', async () => {
    expect(probation.gpa).toBeGreaterThanOrEqual(3.7);
    await readList(coordinatorPage, probation);
    const data = await readCourses(coordinatorPage, probation, winter,
      () => savedTable(coordinatorPage).getByRole('link', { name: 'Continue draft', exact: true }).click());
    expect(data.draft).toMatchObject({ selectedCreditHours: 18, allowedCreditHours: 23, extraCreditHoursRequired: 0,
      activatedExtraCreditHours: null, remainingCreditHours: 5 });
  });
  await scenario('Persisted overbudget draft resumes for repair, exposes its 4-hour shortfall alongside zero remaining and never hides it as settled', async () => {
    await readList(page, overbudget);
    const data = await readCourses(page, overbudget, winter, () => savedTable(page).getByRole('link', { name: 'Continue draft', exact: true }).click());
    expect(data.draft).toMatchObject({ selectedCreditHours: 28, allowedCreditHours: 24, extraCreditHoursRequired: 4,
      remainingCreditHours: 0, activatedExtraCreditHours: null, canAdd: false, canRemove: true });
    await expect(hoursPanel(page).getByText(/This selection requires 4 credit hours beyond the standard allowance/))
      .toContainText('approval and successful payment or confirmed installment deferral');
    await expect(page.locator('button[aria-label^="Add "]:enabled')).toHaveCount(0);
  });
  await scenario('Bachelor companions require all 12 extra hours even below 24 standard; unavailable activation and financial Add gate remain truthful', async () => {
    await readList(page, bachelor);
    const data = await readCourses(page, bachelor, winter, () => savedTable(page).getByRole('link', { name: 'Continue draft', exact: true }).click());
    expect(data.bachelorProjectSelected).toBe(true);
    expect(data.draft).toMatchObject({ selectedCreditHours: 12, allowedCreditHours: 24, extraCreditHoursRequired: 12,
      remainingCreditHours: 12, activatedExtraCreditHours: null, canAdd: false });
    expect(data.draft.blockingReasons).toContain('Bachelor-project companions require approved extra hours and financial settlement. Extra-hours activation is unavailable.');
    await expect(page.getByText(/The bachelor project is selected\. Accompanying courses/)).toContainText('even below the standard allowance');
    await expect(page.locator('button[aria-label^="Add "]:enabled')).toHaveCount(0);
  });
  await scenario('Missing GPA does not prevent resumption or cleanup; allowance, required and remaining hours stay unknown, not zero', async () => {
    const list = await readList(page, missingGpa);
    expect(list.items[0].canEdit).toBe(true);
    const data = await readCourses(page, missingGpa, winter, () => savedTable(page).getByRole('link', { name: 'Continue draft', exact: true }).click());
    expect(data.draft).toMatchObject({ selectedCreditHours: 4, allowedCreditHours: null, extraCreditHoursRequired: null,
      remainingCreditHours: null, activatedExtraCreditHours: null, canAdd: false, canRemove: true });
    expect(data.draft.blockingReasons).toContain('A finite GPA between 0.7 and 5 is required to determine the credit-hour allowance.');
    await expect(hoursPanel(page)).not.toContainText('null credit');
    await expect(page.locator('button[aria-label^="Add "]:enabled')).toHaveCount(0);
    await expect(remove(page, 'MATH 501')).toBeEnabled();
  });
  await scenario('Closed historical Draft offers View draft and opens its exact term read-only rather than silently choosing the next open term', async () => {
    await readList(page, primary);
    const row = savedTable(page).getByRole('row').filter({ has: page.getByRole('cell', { name: 'Winter 2024/2025', exact: true }) });
    await expect(row).toContainText('The advising period is closed. This draft remains available to view.');
    await expect(row.getByRole('link', { name: 'Continue draft', exact: true })).toHaveCount(0);
    const data = await readCourses(page, primary, closed, () => row.getByRole('link', { name: 'View draft', exact: true }).click());
    expect(data.draft).toMatchObject({ canAdd: false, canRemove: false, selectedCreditHours: 4 });
    expect(data.draft.blockingReasons).toContain('The advising period is closed.');
    expect(data.draft.removalBlockingReasons).toEqual(['The advising period is closed.']);
    await expect(remove(page, 'MATH 501')).toBeDisabled();
    await expect(page).toHaveURL(`${base}${coursePath(primary, closed)}`);
    expect(await readCourses(page, primary, closed, () => page.reload())).toEqual(data);
  });
  await scenario('Missing saved term stays listed with an explicitly disabled View link and no active destination', async () => {
    const data = await readList(page, primary);
    expect(data.items.find(({ term }) => term === null)).toMatchObject({ status: 'Draft', canEdit: false,
      editBlockingReasons: ['The saved academic term is not available.'] });
    const row = savedTable(page).getByRole('row').filter({ has: page.getByRole('cell', { name: 'Not available', exact: true }) });
    const before = apiRequests.length;
    const url = page.url();
    await row.getByRole('link', { name: 'View draft', exact: true }).evaluate((link) => link.click());
    await expect(page).toHaveURL(url);
    expect(apiRequests).toHaveLength(before);
  });
  let committed;
  await scenario('Real other-staff edit causes 409, Save unconfirmed and locked writes without pretending stale metadata is Saved or replaying', async () => {
    await readCourses(page, primary);
    const before = structuredClone(stored(primary));
    const live = await coordinatorPage.context().request.post(`${apiBase}${mutationApi(primary)}`, {
      data: { termId: String(winter._id), courseId: String(courseIds.get('CSEN 501')), version: before.__v },
    });
    expect(live.status(), await live.text()).toBe(200);
    committed = await live.json();
    await expectMutationOnly(primary, 'CSEN 501', 'POST', committed);
    expect(committed.draft.version).toBe(4);
    await expect(saveIndicator(page).locator('time')).toHaveAttribute('datetime', before.updatedAt);
    const readsBefore = apiRequests.filter(({ method }) => method === 'GET').length;
    const writesBefore = writes().length;
    const [conflict] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === mutationApi(primary) && response.request().method() === 'POST'),
      add(page, 'MATH 501').click(),
    ]);
    expect(conflict.request().postDataJSON()).toEqual({ termId: String(winter._id), courseId: String(courseIds.get('MATH 501')), version: 3 });
    expect(conflict.status()).toBe(409);
    expect(await conflict.json()).toEqual({ message: 'The schedule changed. Reload courses before adding again.' });
    await expect(page.getByRole('alert')).toContainText('Save unconfirmed. The server may already have applied this change.');
    await expect(saveIndicator(page)).toContainText('Save unconfirmed. Reload courses');
    await expect(saveIndicator(page)).not.toContainText('Saved.');
    await expect(saveIndicator(page).locator('time')).toHaveCount(0);
    await expect(page.locator('button[aria-label^="Add "]:enabled, button[aria-label^="Remove "]:enabled')).toHaveCount(0);
    await add(page, 'MATH 501').evaluate((button) => { button.click(); button.click(); });
    await page.waitForTimeout(200);
    expect(apiRequests.filter(({ method }) => method === 'GET')).toHaveLength(readsBefore);
    expect(writes()).toHaveLength(writesBefore + 1);
    expect(await snapshot()).toEqual(expectedDb);
  });
  await scenario('Explicit Reload courses confirms the committed database timestamp and revision without replay and retains term/results context', async () => {
    const before = writes().length;
    const url = page.url();
    const data = await readCourses(page, primary, winter, () => page.getByRole('button', { name: 'Reload courses', exact: true }).click());
    expect(data).toEqual(committed);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page).toHaveURL(url);
    await expect(add(page, 'MATH 501')).toBeEnabled();
    expect(writes()).toHaveLength(before);
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
  });
  await scenario('Administrators and both student types cannot fetch Saved drafts; normal-student details expose no Saved panel or draft creator', async () => {
    for (const actor of [mona, primary, normal]) {
      const denied = await newPage();
      await login(denied, actor);
      const readsBefore = apiRequests.filter(({ path }) => path === listApi(primary)).length;
      await denied.goto(`${base}${detailPath(primary)}`);
      await expect(denied.getByRole('heading', { name: actor === mona ? primary.fullName : 'This page is not available to your role.', exact: true })).toBeVisible();
      await expect(denied.getByRole('region', { name: 'Saved drafts', exact: true })).toHaveCount(0);
      expect(apiRequests.filter(({ path }) => path === listApi(primary))).toHaveLength(readsBefore);
      const response = await denied.context().request.get(`${apiBase}${listApi(primary)}`);
      expect(response.status()).toBe(403);
      expect(await response.json()).toEqual({ message: 'You do not have permission to perform this action' });
      await denied.context().close();
    }
    await coordinatorPage.goto(`${base}${detailPath(normal)}`);
    await expect(coordinatorPage.getByRole('heading', { name: normal.fullName, exact: true })).toBeVisible();
    await expect(coordinatorPage.getByRole('region', { name: 'Saved drafts', exact: true })).toHaveCount(0);
    expect(apiRequests.filter(({ path }) => path === listApi(normal))).toEqual([]);
    await expect(coordinatorPage.getByRole('button', { name: /create draft|save draft/i })).toHaveCount(0);
    expect(await snapshot()).toEqual(expectedDb);
  });
  await scenario('1440px desktop and 390px mobile contain Saved drafts, all hour metrics and both named keyboard-scrollable course tables', async () => {
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 960 });
      await readList(page, primary);
      for (const name of ['Saved drafts', 'Selected courses', 'Other eligible courses']) {
        if (name === 'Selected courses') await readCourses(page, primary, winter,
          () => savedTable(page).getByRole('link', { name: 'Continue draft', exact: true }).click());
        const region = page.getByRole('region', { name, exact: true }).and(page.locator('.table-scroll'));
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
        await page.evaluate(async () => { await document.fonts.ready; });
        expect(await page.evaluate(() => [document.documentElement.scrollWidth, document.body.scrollWidth, innerWidth])).toEqual([width, width, width]);
      }
      expect(await hoursPanel(page).evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
    }
  });
  await scenario('All reads are inert and only four intended course revisions persist: no save endpoint, assigned seats, wallet, academics, workflow or lifecycle writes', async () => {
    expect(await snapshot()).toEqual(expectedDb);
    expect(committedWrites).toHaveLength(4);
    expect(writes().filter(({ status }) => status === 200)).toEqual(committedWrites);
    expect(writes().filter(({ status }) => status !== 200)).toEqual([{ method: 'POST', path: mutationApi(primary), status: 409 }]);
    expect(await StudentSchedule.countDocuments()).toBe(7);
    expect(await StudentSchedule.countDocuments({ termId: current._id })).toBe(0);
    expect(await StudentSchedule.countDocuments({ status: { $ne: 'Draft' } })).toBe(0);
    expect(await Slot.countDocuments({ assignedCount: { $ne: 0 } })).toBe(0);
    expect(await WalletTransaction.countDocuments()).toBe(0);
    expect(await StudentWorkflowEvent.countDocuments()).toBe(0);
    expect(await AcademicRecord.countDocuments()).toBe(175);
    expect(pageErrors).toEqual([]);
    expect(apiFailures).toEqual([]);
    expect(heldRequests.size).toBe(0);
  });
  if (failures.length) failure = new AggregateError(failures, `${failures.length} requirements 73-74 scenarios failed`);
} catch (error) {
  failure = failures.length ? new AggregateError([...failures, error], 'Requirements 73-74 browser run failed') : error;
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
console.log(`Chromium passed: ${scenarioCount} real fullstack requirements 73-74 scenarios; standalone memory MongoDB; 1440px and 390px; no API mocks; only intentional course revisions changed; all resources closed.`);

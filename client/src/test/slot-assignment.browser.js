import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer as createHttpServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';
import { formatCreditHours, formatDateTime } from '../utils/format.js';

// Run from client: NODE_ENV=test DOTENV_CONFIG_PATH=/dev/null node src/test/slot-assignment.browser.js
// Req 75-78: real Express/Vite, disposable replica set, existing Draft fixtures only; never server.js or runtime seed.
process.env.NODE_ENV = 'test';
process.env.DOTENV_CONFIG_PATH = '/dev/null';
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
const unexpectedOrigins = [];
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
  await mongoose.connect(mongo.getUri(`slot_assignment_browser_${randomUUID().replaceAll('-', '')}`));
  expect(mongoose.connection.host).toBe('127.0.0.1');
  expect((await mongoose.connection.db.admin().command({ hello: 1 })).setName).toBeTruthy();
  const { default: app } = await import('../../../server/app.js');
  const [Admin, Advisor, Coordinator, Student, Instructor, Course, CourseOffering, Slot, AcademicTerm, StudentSchedule] = await Promise.all([
    'admin', 'advisor', 'coordinator', 'student', 'instructor', 'course', 'course-offering', 'slot', 'academic-term', 'student-schedule',
  ].map(async (name) => (await import(`../../../server/models/${name}.js`)).default));
  for (const Model of [Student, Course, Slot, StudentSchedule]) expect(Model.base).toBe(mongoose);
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

  const password = 'isolated-slot-assignment-password';
  const passwordHash = await bcrypt.hash(password, 4);
  const staff = (name) => ({ fullName: `Slot ${name}`, email: `slot-${name.toLowerCase()}@guc.edu.eg`, passwordHash, isActive: true });
  const admin = await Admin.create(staff('Admin'));
  const coordinator = await Coordinator.create(staff('Coordinator'));
  const advisor = await Advisor.create({ ...staff('Advisor'), inAdvisingSystem: true, addedBy: coordinator._id, addedAt: new Date() });
  const students = Object.fromEntries(await Promise.all(['main', 'recovery', 'raceA', 'raceB', 'normal'].map(async (key, index) => [key,
    await Student.create({ studentId: `64-${75001 + index}`, fullName: `Slot Browser ${key}`,
      email: `slot-${key.toLowerCase()}@student.guc.edu.eg`, passwordHash, isActive: true,
      studentType: key === 'normal' ? 'Normal' : 'Advising', major: 'CS', currentSemester: 7, gpa: 2,
      advisingReasons: key === 'normal' ? [] : ['transfer'], advisorId: advisor._id, walletBalance: 245 }),
  ])));
  const student = students.main;
  const instructor = await Instructor.create({ fullName: 'Slot Instructor', email: 'slot-instructor@guc.edu.eg' });
  const now = new Date();
  const year = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const day = (offset) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset, 12));
  const term = await AcademicTerm.create({ season: 'Winter', academicYear: `${year}/${year + 1}`, createdBy: admin._id,
    termStart: day(-60), termEnd: day(60), teachingStart: day(-50), teachingEnd: day(50), advisingDeadline: day(25), swapDeadline: day(30) });
  const courses = Object.fromEntries(await Promise.all(Object.entries({
    main: { code: 'CSEN 701', name: 'Whole Weekly Computing', creditHours: 6, lectureHours: 4, tutorialHours: 2, labHours: 2 },
    base: { code: 'CSEN 703', name: 'Retained Computing', creditHours: 3, lectureHours: 2 },
    eligible: { code: 'CSEN 705', name: 'Final Seat Computing', creditHours: 3, lectureHours: 2 },
  }).map(async ([key, definition]) => [key, await Course.create({ ...definition, type: 'core',
    studyPlan: [{ major: 'CS', semester: 7 }], offeringSeasons: ['Winter'], prerequisites: [], createdBy: admin._id })])));
  const offerings = Object.fromEntries(await Promise.all(Object.entries(courses).map(async ([key, course]) => [key,
    await CourseOffering.create({ courseId: course._id, termId: term._id, instructorIds: [instructor._id],
      eligibleGroups: [{ major: 'CS', semester: 7 }], isPublished: true, createdBy: admin._id }),
  ])));
  const meeting = (day, startTime = '08:00', endTime = '10:00') => ({ day, startTime, endTime, room: 'Isolated Hall' });
  const slots = Object.fromEntries(await Promise.all(Object.entries({
    lecture1: { type: 'Lecture', groupNumber: 1, sessions: [meeting('Sunday'), meeting('Thursday')] },
    lecture2: { type: 'Lecture', groupNumber: 2, sessions: [meeting('Sunday', '10:00', '12:00'), meeting('Thursday', '10:00', '12:00')] },
    full: { type: 'Lecture', groupNumber: 3, assignedCount: 2, sessions: [meeting('Saturday')] },
    clash: { type: 'Lecture', groupNumber: 4, sessions: [meeting('Sunday', '12:00', '14:00'), meeting('Tuesday', '15:00', '17:00')] },
    tutorial1: { type: 'Tutorial', groupNumber: 1, lectureGroup: 1, sessions: [meeting('Monday')] },
    tutorial2: { type: 'Tutorial', groupNumber: 2, lectureGroup: 1, sessions: [meeting('Wednesday')] },
    lab1: { type: 'Lab', groupNumber: 1, lectureGroup: 1, sessions: [meeting('Saturday', '10:00', '12:00')] },
    base: { offeringId: offerings.base._id, type: 'Lecture', groupNumber: 1, assignedCount: 1, sessions: [meeting('Tuesday', '14:00', '16:00')] },
    final: { offeringId: offerings.eligible._id, type: 'Lecture', groupNumber: 1, maxCapacity: 1, sessions: [meeting('Wednesday', '12:00', '14:00')] },
  }).map(async ([key, definition]) => [key, await Slot.create({ offeringId: offerings.main._id, maxCapacity: 2, assignedCount: 0, ...definition })])));
  // Persist the upstream draft boundary directly; no draft creation, Group3, or lifecycle flow is exercised.
  await StudentSchedule.create(['main', 'recovery', 'raceA', 'raceB'].map((key) => ({
    studentId: students[key]._id, termId: term._id, status: 'Draft',
    selectedCourseIds: key === 'main' ? [courses.main._id, courses.base._id]
      : [courses[key === 'recovery' ? 'main' : 'eligible']._id],
    slotIds: key === 'main' ? [slots.base._id] : [], createdAt: day(-2), updatedAt: day(-1),
  })));

  async function snapshot() {
    const collections = await mongoose.connection.db.listCollections().toArray();
    return JSON.parse(JSON.stringify(Object.fromEntries(await Promise.all(collections.sort((a, b) => a.name.localeCompare(b.name)).map(async ({ name }) => [
      name, await mongoose.connection.db.collection(name).find().sort({ _id: 1 }).toArray(),
    ])))));
  }
  const initialDb = await snapshot();
  let expectedDb = structuredClone(initialDb);
  const committedWrites = [];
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
      // Hold only transport: the unchanged Express handler performs the real transaction after release.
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
  expect(new URL(base).port).toBe(String(vite.httpServer.address().port));
  console.log(`Isolated replica set; Express ${apiBase}; Vite ${base}; four existing Drafts, three courses, nine groups.`);
  browser = await chromium.launch({ headless: true });
  async function newPage() {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, serviceWorkers: 'block' });
    await context.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === new URL(base).origin) return route.continue();
      unexpectedOrigins.push(route.request().url());
      return route.abort('blockedbyclient');
    });
    context.on('page', (page) => page.on('pageerror', (error) => pageErrors.push(error.message)));
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    return page;
  }
  const page = await newPage();
  const coordinatorPage = await newPage();
  const returnTo = '/students?q=Slot&studentType=Advising&major=CS&page=2';
  const courseUrl = (target) => `${base}eligible-courses/${target.studentId}?${new URLSearchParams({ termId: String(term._id), returnTo })}`;
  const workspacePath = (target) => `/api/eligible-courses/students/${target.studentId}`;
  const slotPath = (target, key = 'main') => `/api/slot-assignments/students/${target.studentId}/courses/${courses[key]._id}`;
  const selectedTable = (target) => target.getByRole('table', { name: 'Selected courses', exact: true });
  const eligibleTable = (target) => target.getByRole('table', { name: 'Other eligible courses', exact: true });
  const slotTable = (target) => target.getByRole('table', { name: 'Course slot groups', exact: true });
  const indicator = (target) => target.getByText(/Changes are saved automatically/);
  const actionButton = (target, action, key) => slotTable(target).getByRole('button', { name: `${action} ${slots[key].type} ${slots[key].groupNumber}`, exact: true });
  const dialog = (target, action) => target.getByRole('dialog', { name: `${action} this group?`, exact: true });
  const writes = () => apiRequests.filter(({ method, path }) => method !== 'GET' && path !== '/api/auth/login');
  const reads = () => apiRequests.filter(({ method, path }) => method === 'GET' && /eligible-courses|slot-assignments/.test(path));
  const stored = (target) => expectedDb[StudentSchedule.collection.name].find(({ studentId }) => studentId === String(target._id));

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

  function validateWorkspace(data, target) {
    const schedule = stored(target);
    expect(data.student).toEqual({ studentId: target.studentId, fullName: target.fullName, major: 'CS', currentSemester: 7 });
    expect(data.term).toEqual({ id: String(term._id), season: term.season, academicYear: term.academicYear });
    const selectedHours = schedule.selectedCourseIds.reduce((sum, id) => sum + Object.values(courses).find(({ _id }) => String(_id) === id).creditHours, 0);
    expect(data.draft).toMatchObject({ id: schedule._id, status: 'Draft', version: schedule.__v, lastSavedAt: schedule.updatedAt,
      selectedCreditHours: selectedHours, allowedCreditHours: 28, remainingCreditHours: 28 - selectedHours,
      extraCreditHoursRequired: 0, activatedExtraCreditHours: null });
    expect(data.selectedCourses.map(({ id }) => id).sort()).toEqual([...schedule.selectedCourseIds].sort());
    for (const course of data.selectedCourses) {
      const offering = expectedDb[CourseOffering.collection.name].find(({ courseId }) => courseId === course.id);
      const assigned = expectedDb[Slot.collection.name].filter(({ _id, offeringId }) => schedule.slotIds.includes(_id) && offeringId === offering._id);
      expect(course).toMatchObject({ explicitlySelected: true, assignedSlotCount: assigned.length });
    }
    expect(data.unavailableReasons).toEqual([]);
    expect(data.selectionIssues).toEqual([]);
  }

  async function expectWorkspace(target, data) {
    await expect(target.getByRole('heading', { name: data.student.fullName, exact: true })).toBeVisible();
    await expect(target.getByLabel('Academic term', { exact: true })).toHaveValue(data.term.id);
    await expect(indicator(target)).toContainText(`Saved. Last saved: ${formatDateTime(data.draft.lastSavedAt)}. Revision: ${data.draft.version}.`);
    await expect(indicator(target).locator('time')).toHaveAttribute('datetime', data.draft.lastSavedAt);
    const panel = target.getByRole('region', { name: 'Draft course addition', exact: true });
    for (const [key, label] of [['selectedCreditHours', 'Selected credit hours'], ['remainingCreditHours', 'Remaining standard credit hours']]) {
      await expect(panel.locator('.detail-item').filter({ has: target.getByText(label, { exact: true }) }).locator('dd')).toHaveText(formatCreditHours(data.draft[key]));
    }
    await expect(selectedTable(target).locator('tbody tr')).toHaveCount(data.selectedCourses.length);
    for (const course of data.selectedCourses) {
      const row = selectedTable(target).getByRole('row').filter({ has: target.getByRole('cell', { name: course.code, exact: true }) });
      await expect(row.getByRole('cell').nth(4)).toHaveText(String(course.assignedSlotCount));
    }
  }

  async function readWorkspace(target, actor, navigate = () => target.goto(courseUrl(actor))) {
    const before = writes().length;
    const [response] = await Promise.all([
      target.waitForResponse((response) => new URL(response.url()).pathname === workspacePath(actor) && response.request().method() === 'GET'), navigate(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    const data = await response.json();
    validateWorkspace(data, actor);
    await expectWorkspace(target, data);
    expect(writes()).toHaveLength(before);
    expect(await snapshot()).toEqual(expectedDb);
    return data;
  }

  function validateSlots(data, actor, key = 'main') {
    validateWorkspace(data.workspace, actor);
    expect(Object.keys(data).sort()).toEqual(['blockingReasons', 'course', 'groups', 'transactionsSupported', 'workspace']);
    expect(data.transactionsSupported).toBe(true);
    expect(data.course).toEqual({ id: String(courses[key]._id), code: courses[key].code, name: courses[key].name,
      selected: stored(actor).selectedCourseIds.includes(String(courses[key]._id)),
      requiredTypes: key === 'main' ? ['Lecture', 'Tutorial', 'Lab'] : ['Lecture'] });
    const definitions = expectedDb[Slot.collection.name].filter(({ offeringId }) => offeringId === String(offerings[key]._id));
    expect(data.groups.map(({ id }) => id).sort()).toEqual(definitions.map(({ _id }) => _id).sort());
    for (const group of data.groups) {
      const definition = definitions.find(({ _id }) => _id === group.id);
      expect(group).toMatchObject({ type: definition.type, groupNumber: definition.groupNumber, lectureGroup: definition.lectureGroup,
        sessions: definition.sessions, maxCapacity: definition.maxCapacity, assignedCount: definition.assignedCount,
        remainingCapacity: definition.maxCapacity - definition.assignedCount, assigned: stored(actor).slotIds.includes(group.id) });
      expect(group.definitionToken).toMatch(/^[a-f\d]{64}$/);
    }
  }

  async function expectSlots(target, data) {
    await expectWorkspace(target, data.workspace);
    await expect(slotTable(target).locator('tbody tr')).toHaveCount(data.groups.length);
    for (const [index, group] of data.groups.entries()) {
      const row = slotTable(target).locator('tbody tr').nth(index);
      await expect(row.getByRole('cell').nth(0)).toHaveText(`${group.type} ${group.groupNumber}${group.assigned ? 'Assigned' : 'Not assigned'}`);
      await expect(row.getByRole('cell').nth(3)).toHaveText(`${group.remainingCapacity}Capacity: ${group.maxCapacity}; assigned: ${group.assignedCount}`);
      await expect(row.locator('.slot-assignment-sessions li')).toHaveText(group.sessions.map((session) => `${session.day} ${session.startTime} to ${session.endTime}, ${session.room}`));
      const allowed = group.assigned ? group.canRemove : group.currentSlotId === null ? group.canAssign : group.canChange;
      if (allowed) await expect(row.getByRole('button')).toBeEnabled();
      else await expect(row.getByRole('button')).toBeDisabled();
    }
  }

  async function preview(target, actor, key = 'main') {
    const before = writes().length;
    const table = key === 'eligible' && !stored(actor).selectedCourseIds.includes(String(courses[key]._id)) ? eligibleTable(target) : selectedTable(target);
    const [response] = await Promise.all([
      target.waitForResponse((response) => new URL(response.url()).pathname === slotPath(actor, key) && response.request().method() === 'GET'),
      table.getByRole('button', { name: `Preview slots for ${courses[key].code}`, exact: true }).click(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    const data = await response.json();
    validateSlots(data, actor, key);
    await expectSlots(target, data);
    expect(writes()).toHaveLength(before);
    expect(await snapshot()).toEqual(expectedDb);
    return data;
  }

  async function openConfirmation(target, action, key) {
    await actionButton(target, action, key).click();
    const modal = dialog(target, action);
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('including all its weekly sessions?');
    await expect(modal.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
    await expect(modal.getByRole('button', { name: `${action} group`, exact: true })).toHaveClass(action === 'Remove' ? /button-danger/ : /button-primary/);
    return modal;
  }

  async function expectMutationOnly(actor, staffActor, key, slotKey, action, data) {
    const after = await snapshot();
    const next = structuredClone(expectedDb);
    const previous = stored(actor);
    const targetId = String(slots[slotKey]._id);
    const outgoing = action === 'Remove' ? targetId : action === 'Change' ? previous.slotIds.find((id) => {
      const slot = expectedDb[Slot.collection.name].find(({ _id }) => _id === id);
      return slot.offeringId === String(offerings[key]._id) && slot.type === slots[slotKey].type;
    }) : null;
    const pinned = new Map();
    const pin = (Model, id) => {
      const name = Model.collection.name;
      if (!pinned.has(name)) pinned.set(name, new Set());
      pinned.get(name).add(String(id));
    };
    pin(Student, actor._id);
    pin(Student, staffActor._id);
    pin(AcademicTerm, term._id);
    pin(CourseOffering, offerings[key]._id);
    pin(Slot, targetId);
    for (const id of previous.slotIds) {
      pin(Slot, id);
      pin(CourseOffering, expectedDb[Slot.collection.name].find(({ _id }) => _id === id).offeringId);
    }
    if (action !== 'Remove') for (const id of previous.selectedCourseIds) pin(Course, id);
    // The authoritative service pins observed rule documents. Only their metadata may change.
    for (const [name, ids] of pinned) for (const id of ids) {
      const index = next[name].findIndex(({ _id }) => _id === id);
      const current = after[name].find(({ _id }) => _id === id);
      expect(current.__v).toBe(next[name][index].__v + 1);
      expect(Date.parse(current.updatedAt)).toBeGreaterThanOrEqual(Date.parse(next[name][index].updatedAt));
      next[name][index] = { ...next[name][index], __v: current.__v, updatedAt: current.updatedAt };
    }
    for (const slot of next[Slot.collection.name]) {
      if (slot._id === outgoing) slot.assignedCount -= 1;
      if (action !== 'Remove' && slot._id === targetId) slot.assignedCount += 1;
    }
    const index = next[StudentSchedule.collection.name].findIndex(({ _id }) => _id === previous._id);
    const saved = after[StudentSchedule.collection.name].find(({ _id }) => _id === previous._id);
    const slotIds = previous.slotIds.filter((id) => id !== outgoing);
    if (action !== 'Remove') slotIds.push(targetId);
    expect(Date.parse(saved.updatedAt)).toBeGreaterThan(Date.parse(previous.updatedAt));
    next[StudentSchedule.collection.name][index] = { ...previous, slotIds, __v: previous.__v + 1, updatedAt: saved.updatedAt };
    expect(after).toEqual(next);
    expectedDb = next;
    validateSlots(data, actor, key);
    committedWrites.push({ method: { Assign: 'POST', Change: 'PATCH', Remove: 'DELETE' }[action], path: slotPath(actor, key), status: 200 });
  }

  async function mutate(target, actor, staffActor, slotKey, action = 'Assign', initiate) {
    const method = { Assign: 'POST', Change: 'PATCH', Remove: 'DELETE' }[action];
    const previous = structuredClone(stored(actor));
    const readsBefore = reads().length;
    const writesBefore = writes().length;
    const [response] = await Promise.all([
      target.waitForResponse((response) => new URL(response.url()).pathname === slotPath(actor) && response.request().method() === method),
      initiate ? initiate() : (async () => {
        const modal = await openConfirmation(target, action, slotKey);
        await modal.getByRole('button', { name: `${action} group`, exact: true }).click();
      })(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    expect(response.request().postDataJSON()).toMatchObject({ termId: String(term._id), version: previous.__v, slotId: String(slots[slotKey]._id) });
    expect(response.request().postDataJSON().definitionToken).toMatch(/^[a-f\d]{64}$/);
    if (action === 'Change') expect(previous.slotIds).toContain(response.request().postDataJSON().currentSlotId);
    const data = await response.json();
    await expectMutationOnly(actor, staffActor, 'main', slotKey, action, data);
    await expect(dialog(target, action)).toHaveCount(0);
    await expect(target.getByRole('status').filter({ hasText: `${courses.main.code} ${slots[slotKey].type} ${slots[slotKey].groupNumber} ${action === 'Assign' ? 'assigned' : action === 'Change' ? 'changed' : 'removed'};` })).toBeVisible();
    await expectSlots(target, data);
    expect(reads()).toHaveLength(readsBefore);
    expect(writes()).toHaveLength(writesBefore + 1);
    return data;
  }

  await scenario('Advisor and Coordinator use real UI login, distinct httpOnly sessions and only ephemeral test servers', async () => {
    await login(page, advisor);
    await login(coordinatorPage, coordinator);
    expect(await snapshot()).toEqual(initialDb);
    expect(process.env.NODE_ENV).toBe('test');
    expect(process.env.DOTENV_CONFIG_PATH).toBe('/dev/null');
  });
  await scenario('Selected-course preview shows all weekly meetings, required components and live global capacities without writes', async () => {
    await readWorkspace(page, student);
    const data = await preview(page, student);
    expect(data.groups).toHaveLength(7);
    expect(data.groups.find(({ id }) => id === String(slots.lecture1._id)).sessions).toHaveLength(2);
    await expect(page.getByText('Required components: Lecture, Tutorial, Lab.', { exact: true })).toBeVisible();
    expect(writes()).toEqual([]);
  });
  await scenario('Eligible-course preview is read-only, never auto-adds a course or creates a draft, and Back preserves context', async () => {
    const url = page.url();
    const data = await preview(page, student, 'eligible');
    expect(data.course.selected).toBe(false);
    await expect(page.getByText(/Preview only\. Add this course explicitly/)).toBeVisible();
    await expect(actionButton(page, 'Assign', 'final')).toBeDisabled();
    await actionButton(page, 'Assign', 'final').evaluate((button) => button.click());
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to courses', exact: true }).click();
    await expect(slotTable(page)).toHaveCount(0);
    await expect(page).toHaveURL(url);
    expect(await snapshot()).toEqual(initialDb);
    expect(writes()).toEqual([]);
  });
  await scenario('Full and second-session-clashing alternatives remain visible but disabled; children require their matching lecture', async () => {
    const data = await preview(page, student);
    expect(data.groups.find(({ id }) => id === String(slots.full._id))).toMatchObject({ remainingCapacity: 0, canAssign: false });
    for (const [key, reason] of [
      ['full', 'This group has no remaining seats.'], ['clash', 'This group overlaps another assigned group.'],
      ['tutorial1', 'Assign the matching Lecture group before assigning this child group.'],
      ['lab1', 'Assign the matching Lecture group before assigning this child group.'],
    ]) {
      await expect(actionButton(page, 'Assign', key)).toBeDisabled();
      await expect(slotTable(page).getByRole('row').filter({ has: page.getByRole('button', { name: `Assign ${slots[key].type} ${slots[key].groupNumber}`, exact: true }) })).toContainText(reason);
      await actionButton(page, 'Assign', key).evaluate((button) => button.click());
    }
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(writes()).toEqual([]);
    expect(await snapshot()).toEqual(initialDb);
  });
  await scenario('Assign confirmation describes the whole immediate group; Cancel and Escape restore focus without reserving seats', async () => {
    for (const escape of [false, true]) {
      const modal = await openConfirmation(page, 'Assign', 'lecture1');
      await expect(modal).toContainText('takes one seat');
      await expect(modal).toContainText('cannot be undone by closing this panel');
      if (escape) await page.keyboard.press('Escape');
      else await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(modal).toHaveCount(0);
      await expect(actionButton(page, 'Assign', 'lecture1')).toBeFocused();
    }
    expect(writes()).toEqual([]);
    expect(await snapshot()).toEqual(initialDb);
  });
  await scenario('Pending lecture assignment locks all shared actions, duplicate clicks, term changes and navigation until one real transaction saves', async () => {
    const pending = Promise.withResolvers();
    const transport = { path: slotPath(student), wait: pending.promise, release: pending.resolve, received: false };
    gate = transport;
    heldRequests.add(transport.release);
    const before = await snapshot();
    const beforeWrites = writes().length;
    const url = page.url();
    try {
      await mutate(page, student, advisor, 'lecture1', 'Assign', async () => {
        const modal = await openConfirmation(page, 'Assign', 'lecture1');
        await modal.getByRole('button', { name: 'Assign group', exact: true }).evaluate((button) => { button.click(); button.click(); });
        await expect.poll(() => transport.received).toBe(true);
        await expect(indicator(page)).toContainText('Saving...');
        await expect(indicator(page).locator('time')).toHaveCount(0);
        await expect(page.getByLabel('Academic term', { exact: true })).toBeDisabled();
        await expect(page.getByRole('button', { name: 'Back to courses', exact: true })).toBeDisabled();
        await expect(modal).toHaveAttribute('aria-busy', 'true');
        await expect(modal.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
        await expect(page.locator('button[aria-label^="Preview slots"]:enabled, button[aria-label^="Add "]:enabled, button[aria-label^="Remove "]:enabled')).toHaveCount(0);
        await expect(slotTable(page).locator('button:enabled')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(modal).toBeVisible();
        await page.locator('button[aria-label^="Preview slots"], button[aria-label^="Add "], button[aria-label^="Remove "]').evaluateAll((buttons) => buttons.forEach((button) => button.click()));
        expect(await page.evaluate(() => {
          const event = new Event('beforeunload', { cancelable: true });
          window.dispatchEvent(event);
          return event.defaultPrevented;
        })).toBe(true);
        await page.getByRole('link', { name: 'Back to student details', exact: true }).evaluate((link) => link.click());
        const guard = page.getByRole('dialog', { name: 'Save in progress', exact: true });
        await expect(guard).toBeVisible();
        await guard.getByRole('button', { name: 'Keep editing', exact: true }).click();
        await expect(page).toHaveURL(url);
        expect(writes()).toHaveLength(beforeWrites + 1);
        expect(await snapshot()).toEqual(before);
        transport.release();
      });
    } finally { transport.release(); }
    expect(stored(student).slotIds).toEqual([String(slots.base._id), String(slots.lecture1._id)]);
    expect(expectedDb[Slot.collection.name].find(({ _id }) => _id === String(slots.lecture1._id)).assignedCount).toBe(1);
  });
  await scenario('Tutorial and Lab assign independently after their lecture, reserving one seat per complete weekly group', async () => {
    await mutate(page, student, advisor, 'tutorial1');
    await mutate(page, student, advisor, 'lab1');
    expect(stored(student).__v).toBe(3);
    expect(stored(student).slotIds).toHaveLength(4);
  });
  await scenario('Coordinator changes only the Tutorial and releases its old seat without changing its Lecture or Lab', async () => {
    await readWorkspace(coordinatorPage, student);
    await preview(coordinatorPage, student);
    const data = await mutate(coordinatorPage, student, coordinator, 'tutorial2', 'Change');
    expect(data.groups.filter(({ assigned }) => assigned).map(({ id }) => id).sort()).toEqual([slots.lecture1, slots.tutorial2, slots.lab1].map(({ _id }) => String(_id)).sort());
    expect(expectedDb[Slot.collection.name].find(({ _id }) => _id === String(slots.tutorial1._id)).assignedCount).toBe(0);
  });
  await scenario('Lecture change and removal are blocked until each dependent child is explicitly removed, with no cascade', async () => {
    await readWorkspace(page, student);
    await preview(page, student);
    const before = writes().length;
    for (const [action, key] of [['Remove', 'lecture1'], ['Change', 'lecture2']]) {
      await expect(actionButton(page, action, key)).toBeDisabled();
      await actionButton(page, action, key).evaluate((button) => button.click());
    }
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(writes()).toHaveLength(before);
    await mutate(page, student, advisor, 'tutorial2', 'Remove');
    await expect(actionButton(page, 'Change', 'lecture2')).toBeDisabled();
    await expect(actionButton(page, 'Remove', 'lab1')).toBeEnabled();
    await mutate(page, student, advisor, 'lab1', 'Remove');
    await mutate(page, student, advisor, 'lecture2', 'Change');
    expect(stored(student).slotIds).toEqual([String(slots.base._id), String(slots.lecture2._id)]);
  });
  await scenario('Last component removal keeps the course selected and its hours, advances revision, and survives an actual page reload', async () => {
    const modal = await openConfirmation(page, 'Remove', 'lecture2');
    await expect(modal).toContainText('Its seat will be released and the course stays selected.');
    await modal.getByRole('button', { name: 'Cancel', exact: true }).click();
    const data = await mutate(page, student, advisor, 'lecture2', 'Remove');
    expect(data.workspace.draft).toMatchObject({ version: 8, selectedCreditHours: 9, remainingCreditHours: 19 });
    expect(stored(student)).toMatchObject({ selectedCourseIds: [String(courses.main._id), String(courses.base._id)], slotIds: [String(slots.base._id)], status: 'Draft' });
    expect(await readWorkspace(page, student, () => page.reload())).toEqual(data.workspace);
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
  });
  await scenario('Lost committed response locks all writes as Save unconfirmed; only explicit Reload confirms it without replay', async () => {
    const actor = students.recovery;
    await readWorkspace(page, actor);
    await preview(page, actor);
    const beforeWrites = writes().length;
    const beforeReads = reads().length;
    const url = page.url();
    let committed;
    const matcher = (url) => url.pathname === slotPath(actor);
    const loseResponse = async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      // The real server commits first. Lose only delivery, not the request or application behavior.
      const response = await route.fetch();
      expect(response.status(), await response.text()).toBe(200);
      committed = await response.json();
      await route.abort('failed');
    };
    await page.route(matcher, loseResponse);
    try {
      const modal = await openConfirmation(page, 'Assign', 'lecture1');
      await modal.getByRole('button', { name: 'Assign group', exact: true }).click();
      await expect(page.getByRole('alert')).toContainText('Save unconfirmed. The server may already have applied this change.');
      await expectMutationOnly(actor, advisor, 'main', 'lecture1', 'Assign', committed);
      await expect(indicator(page)).not.toContainText('Saved.');
      await expect(indicator(page).locator('time')).toHaveCount(0);
      await expect(slotTable(page)).toHaveCount(0);
      await expect(page.locator('button[aria-label^="Preview slots"]:enabled, button[aria-label^="Add "]:enabled, button[aria-label^="Remove "]:enabled')).toHaveCount(0);
      await page.locator('button[aria-label^="Add "], button[aria-label^="Remove "]').evaluateAll((buttons) => buttons.forEach((button) => button.click()));
      expect(writes()).toHaveLength(beforeWrites + 1);
      expect(reads()).toHaveLength(beforeReads);
    } finally { await page.unroute(matcher, loseResponse); }
    const refreshed = await readWorkspace(page, actor, () => page.getByRole('button', { name: 'Reload courses', exact: true }).click());
    expect(refreshed).toEqual(committed.workspace);
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page).toHaveURL(url);
    expect(writes()).toHaveLength(beforeWrites + 1);
    expect(reads()).toHaveLength(beforeReads + 1);
    await preview(page, actor);
    await mutate(page, actor, advisor, 'lecture1', 'Remove');
  });
  await scenario('Two real authenticated API clients compete for one final seat: one 200, one 409, no losing revision or partial claim', async () => {
    const actors = [students.raceA, students.raceB];
    const clients = [page, coordinatorPage];
    const previews = await Promise.all(actors.map(async (actor, index) => {
      const response = await clients[index].context().request.get(`${apiBase}${slotPath(actor, 'eligible')}?termId=${term._id}`);
      expect(response.status(), await response.text()).toBe(200);
      const data = await response.json();
      validateSlots(data, actor, 'eligible');
      return data;
    }));
    const results = await Promise.all(actors.map((actor, index) => clients[index].context().request.post(`${apiBase}${slotPath(actor, 'eligible')}`, {
      data: { termId: String(term._id), version: previews[index].workspace.draft.version, slotId: String(slots.final._id), definitionToken: previews[index].groups[0].definitionToken },
    })));
    expect(results.map((response) => response.status()).sort()).toEqual([200, 409]);
    const winner = results.findIndex((response) => response.status() === 200);
    await expectMutationOnly(actors[winner], winner === 0 ? advisor : coordinator, 'eligible', 'final', 'Assign', await results[winner].json());
    expect(stored(actors[1 - winner])).toMatchObject({ __v: 0, slotIds: [] });
    expect(await StudentSchedule.countDocuments({ slotIds: slots.final._id })).toBe(1);
    expect((await Slot.findById(slots.final._id).lean()).assignedCount).toBe(1);
  });
  await scenario('Normal and advising students and Administrators are denied the UI and every live slot API method without exposing groups', async () => {
    for (const actor of [students.normal, student, admin]) {
      const denied = await newPage();
      try {
        await login(denied, actor);
        const before = reads().length;
        await denied.goto(courseUrl(student));
        await expect(denied.getByRole('heading', { name: 'This page is not available to your role.', exact: true })).toBeVisible();
        await expect(slotTable(denied)).toHaveCount(0);
        expect(reads()).toHaveLength(before);
        for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
          const response = await denied.context().request.fetch(`${apiBase}${slotPath(student)}${method === 'GET' ? `?termId=${term._id}` : ''}`, {
            method, ...(method === 'GET' ? {} : { data: { termId: String(term._id), version: 8, slotId: String(slots.lecture1._id), definitionToken: 'a'.repeat(64),
              ...(method === 'PATCH' ? { currentSlotId: String(slots.lecture2._id) } : {}) } }),
          });
          expect(response.status(), await response.text()).toBe(403);
          expect(await response.json()).toEqual({ message: 'You do not have permission to perform this action' });
        }
        expect(await snapshot()).toEqual(expectedDb);
      } finally { await denied.context().close(); }
    }
  });
  await scenario('1440px desktop and 390px mobile contain scrollable course/slot tables and a keyboard-operable confirmation', async () => {
    const layoutIssues = [];
    for (const width of [1440, 390]) {
      await coordinatorPage.setViewportSize({ width, height: 960 });
      await readWorkspace(coordinatorPage, student);
      const beforePreview = await coordinatorPage.evaluate(() => document.documentElement.scrollWidth);
      await preview(coordinatorPage, student);
      await coordinatorPage.evaluate(async () => { await document.fonts.ready; });
      const dimensions = await coordinatorPage.evaluate(() => [document.documentElement.scrollWidth, document.body.scrollWidth, innerWidth]);
      if (dimensions.some((value) => value !== width)) layoutIssues.push({ width, beforePreview, dimensions,
        slotPanels: await coordinatorPage.locator('.slot-assignment-stack > .panel').evaluateAll((panels) => panels.map((panel) => ({
          width: panel.getBoundingClientRect().width, minWidth: getComputedStyle(panel).minWidth,
        }))),
      });
      for (const name of ['Selected courses', 'Other eligible courses', 'Course slot groups']) {
        const region = coordinatorPage.getByRole('region', { name, exact: true }).and(coordinatorPage.locator('.table-scroll'));
        await expect(region).toHaveAttribute('tabindex', '0');
        const bounds = await region.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return { left: box.left, right: box.right, client: element.clientWidth, scroll: element.scrollWidth, overflow: getComputedStyle(element).overflowX };
        });
        if (bounds.left < 0 || bounds.right > width) layoutIssues.push({ width, table: name, bounds });
        expect(bounds.overflow).toBe('auto');
        if (width === 390) {
          if (bounds.scroll <= bounds.client) layoutIssues.push({ width, table: name, issue: 'Wide table does not scroll within its region', bounds });
          await region.focus();
          await expect(region).toBeFocused();
          await region.evaluate((element) => { element.scrollLeft = element.scrollWidth; });
          if (await region.evaluate((element) => element.scrollLeft) === 0) layoutIssues.push({ width, table: name, issue: 'Horizontal scroll did not move' });
        }
      }
      const before = writes().length;
      const modal = await openConfirmation(coordinatorPage, 'Assign', 'lecture1');
      const box = await modal.boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(960);
      expect(await modal.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
      await coordinatorPage.keyboard.press('Tab');
      await expect(modal.getByRole('button', { name: 'Assign group', exact: true })).toBeFocused();
      await coordinatorPage.keyboard.press('Escape');
      await expect(modal).toHaveCount(0);
      await expect(actionButton(coordinatorPage, 'Assign', 'lecture1')).toBeFocused();
      expect(writes()).toHaveLength(before);
    }
    expect(layoutIssues, 'Preview must stay within the viewport, with overflow confined to each named table region').toEqual([]);
  });
  await scenario('Only intended group transactions and rule metadata persist; no course/lifecycle/finance/workflow writes or dev origins', async () => {
    expect(await snapshot()).toEqual(expectedDb);
    expect(committedWrites).toHaveLength(11);
    expect(writes().filter(({ status }) => status === 200)).toEqual(committedWrites);
    expect(writes().filter(({ status }) => status === 409)).toHaveLength(1);
    expect(writes().filter(({ status }) => status === 403)).toHaveLength(9);
    expect(writes()).toHaveLength(21);
    expect(await StudentSchedule.countDocuments()).toBe(4);
    expect(await StudentSchedule.countDocuments({ status: { $ne: 'Draft' } })).toBe(0);
    expect(await Slot.countDocuments({ assignedCount: { $gt: 0 } })).toBe(3);
    expect(pageErrors).toEqual([]);
    expect(apiFailures).toEqual([]);
    expect(unexpectedOrigins).toEqual([]);
    expect(heldRequests.size).toBe(0);
  });
  if (failures.length) failure = new AggregateError(failures, `${failures.length} requirements 75-78 scenarios failed`);
} catch (error) {
  failure = failures.length ? new AggregateError([...failures, error], 'Requirements 75-78 browser run failed') : error;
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
console.log(`Chromium passed: ${scenarioCount} real fullstack requirements 75-78 scenarios; disposable replica set; 1440px and 390px; no API mocks or dev access; all resources closed.`);

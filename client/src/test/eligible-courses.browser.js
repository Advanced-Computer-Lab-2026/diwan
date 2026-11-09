import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

// Run from client: DOTENV_CONFIG_PATH=/dev/null node src/test/eligible-courses.browser.js
// Real UI and API, isolated MongoDB, no application seeder, .env, or API interception.
process.env.DOTENV_CONFIG_PATH = '/dev/null';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(32).toString('hex');

const require = createRequire(new URL('../../../server/package.json', import.meta.url));
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
let mongo, server, vite, browser, failure;
let scenarioCount = 0;
const failures = [];
const pageErrors = [];
const apiFailures = [];
const apiRequests = [];
const postLoginWrites = [];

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
  await mongoose.connect(mongo.getUri(`eligible_browser_${randomUUID().replaceAll('-', '')}`));
  const { default: app } = await import('../../../server/app.js');
  const [Admin, Advisor, Coordinator, Student, Instructor, Course, CourseOffering, Slot,
    AcademicRecord, AcademicTerm, StudentSchedule, WalletTransaction] = await Promise.all([
    'admin', 'advisor', 'coordinator', 'student', 'instructor', 'course', 'course-offering', 'slot',
    'academic-record', 'academic-term', 'student-schedule', 'wallet-transaction',
  ].map(async (name) => (await import(`../../../server/models/${name}.js`)).default));
  for (const model of [Student, Course, CourseOffering, Slot, StudentSchedule]) expect(model.base).toBe(mongoose);
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

  const password = 'isolated-eligible-browser-password';
  const passwordHash = await bcrypt.hash(password, 4);
  const staff = (fullName, email) => ({ fullName, email, passwordHash, isActive: true });
  const admin = await Admin.create(staff('Eligibility Admin', 'eligibility-admin@guc.edu.eg'));
  const coordinator = await Coordinator.create(staff('Eligibility Coordinator', 'eligibility-coordinator@guc.edu.eg'));
  const advisor = await Advisor.create({
    ...staff('Eligibility Advisor', 'eligibility-advisor@guc.edu.eg'), inAdvisingSystem: true,
    addedBy: coordinator._id, addedAt: new Date(),
  });
  const [student, normal] = await Student.create([
    { studentId: '64-71001', fullName: 'Eligible Browser Student', studentType: 'Advising', walletBalance: 245,
      email: 'eligibility-advising@student.guc.edu.eg', advisorId: advisor._id },
    { studentId: '64-71002', fullName: 'Normal Browser Student', studentType: 'Normal',
      email: 'eligibility-normal@student.guc.edu.eg' },
  ].map((entry) => ({ ...entry, passwordHash, isActive: true, major: 'CS', currentSemester: 5, gpa: 2 })));
  await WalletTransaction.create({ studentId: student._id, type: 'credit', amount: 245,
    reference: 'Isolated browser fixture credit', balanceAfter: 245 });
  const instructor = await Instructor.create({ fullName: 'Eligibility Instructor', email: 'eligibility-instructor@guc.edu.eg' });

  const now = new Date();
  const year = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const academicYear = `${year}/${year + 1}`;
  const previousYear = `${year - 1}/${year}`;
  const day = (offset) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset, 12));
  const [oldWinter, winter, spring, summer] = await AcademicTerm.create([
    { season: 'Winter', academicYear: previousYear, start: -420, end: -300, deadline: -390 },
    { season: 'Winter', academicYear, start: -60, end: 60, deadline: 25 },
    { season: 'Spring', academicYear, start: 70, end: 170, deadline: 90 },
    { season: 'Summer', academicYear, start: 180, end: 240, deadline: 190 },
  ].map(({ season, academicYear: termYear, start, end, deadline }) => ({
    season, academicYear: termYear, createdBy: admin._id, termStart: day(start), termEnd: day(end),
    teachingStart: day(start + 7), teachingEnd: day(end - 7), advisingDeadline: day(deadline), swapDeadline: day(deadline + 5),
  })));

  const definitions = {
    foundation: { code: 'CSEN 101', name: 'Passed Computing Foundations', semester: 1 },
    currentPrerequisite: { code: 'CSEN 102', name: 'Current Is Not Passed', semester: 1 },
    earlier: { code: 'CSEN 301', name: 'Earlier Planned Computing Elective', semester: 3, type: 'elective', prerequisite: 'foundation' },
    current: { code: 'CSEN 302', name: 'Current Result Remains Eligible', semester: 3 },
    archived: { code: 'CSEN 303', name: 'Previous Winter Only', semester: 3 },
    completed: { code: 'CSEN 401', name: 'Completed Course Control' },
    failed: { code: 'CSEN 402', name: 'Failed Mandatory Control' },
    unattended: { code: 'CSEN 403', name: 'Unattended Mandatory Control' },
    unmet: { code: 'CSEN 404', name: 'Unmet Prerequisite Control', prerequisite: 'currentPrerequisite' },
    unpublished: { code: 'CSEN 405', name: 'Unpublished Offering Control' },
    wrongMajor: { code: 'CSEN 406', name: 'Wrong Major Control' },
    wrongSemester: { code: 'CSEN 407', name: 'Wrong Semester Control' },
    splitCohort: { code: 'CSEN 408', name: 'Major And Semester Must Match Together' },
    wrongSeason: { code: 'CSEN 409', name: 'Spring Catalogue With Winter Offering Control', seasons: ['Spring'] },
    spring: { code: 'CSEN 410', name: 'Published Spring Course', seasons: ['Spring'], prerequisite: 'foundation' },
    summer: { code: 'CSEN 411', name: 'Published Summer Course', seasons: ['Spring', 'Summer'] },
    noOffering: { code: 'CSEN 412', name: 'No Offering Control' },
    selected: { code: 'CSEN 501', name: 'Explicit Schedule Selection', seasons: ['Winter', 'Summer'] },
    slotOnly: { code: 'HUMA 501', name: 'Slot Only Schedule Selection', type: 'huma', prerequisite: 'foundation' },
    later: { code: 'CSEN 601', name: 'Later Planned Semester Control', semester: 6 },
  };
  const ids = new Map(Object.keys(definitions).map((key) => [key, new mongoose.Types.ObjectId()]));
  const courses = Object.fromEntries(await Promise.all(Object.entries(definitions).map(async ([key, entry]) => [key,
    await Course.create({
      _id: ids.get(key), code: entry.code, name: entry.name, creditHours: entry.type === 'huma' ? 2 : 4,
      type: entry.type ?? 'core', studyPlan: [{ major: 'CS', semester: entry.semester ?? 5 }],
      offeringSeasons: entry.seasons ?? ['Winter'], prerequisites: entry.prerequisite ? [ids.get(entry.prerequisite)] : [],
      lectureHours: 2, createdBy: admin._id,
    }),
  ])));
  await AcademicRecord.create([
    ['foundation', 'passed'], ['currentPrerequisite', 'current'], ['current', 'current'],
    ['completed', 'passed'], ['failed', 'failed'], ['unattended', 'unattended'],
  ].map(([key, result]) => ({
    studentId: student._id, courseId: courses[key]._id, academicYear: previousYear, season: 'Spring',
    result, grade: result === 'passed' ? 'B' : result === 'failed' ? 'F' : null,
  })));

  const offeringDefinitions = [
    ...['foundation', 'earlier', 'current', 'selected', 'slotOnly', 'completed', 'failed', 'unattended',
      'unmet', 'unpublished', 'wrongMajor', 'wrongSemester', 'splitCohort', 'later', 'wrongSeason'].map((key) => [winter, key]),
    [oldWinter, 'archived'], [oldWinter, 'selected'], [spring, 'spring'], [summer, 'summer'], [summer, 'selected'],
  ];
  const slots = new Map();
  const offerings = new Map();
  for (const [term, key] of offeringDefinitions) {
    const offering = await CourseOffering.create({
      courseId: courses[key]._id, termId: term._id, instructorIds: [instructor._id], createdBy: admin._id,
      isPublished: key !== 'unpublished', eligibleGroups: key === 'wrongMajor' ? [{ major: 'DMET', semester: 5 }]
        : key === 'wrongSemester' ? [{ major: 'CS', semester: 4 }]
          : key === 'splitCohort' ? [{ major: 'CS', semester: 4 }, { major: 'DMET', semester: 5 }]
            : [{ major: 'CS', semester: 5 }],
    });
    const slot = await Slot.create({
      offeringId: offering._id, type: 'Lecture', groupNumber: 1, maxCapacity: key === 'slotOnly' ? 1 : 30,
      sessions: [{ day: 'Monday', startTime: '08:15', endTime: '10:15', room: 'Browser Hall' }],
    });
    offerings.set(`${term._id}:${key}`, offering);
    slots.set(`${term._id}:${key}`, slot);
  }
  const slotOnly = slots.get(`${winter._id}:slotOnly`);
  const processedSlot = slots.get(`${oldWinter._id}:selected`);
  await Slot.updateMany({ _id: { $in: [slotOnly._id, processedSlot._id] } }, { $inc: { assignedCount: 1 } });
  await StudentSchedule.create([
    { studentId: student._id, termId: winter._id, status: 'Draft', selectedCourseIds: [courses.selected._id], slotIds: [slotOnly._id] },
    { studentId: student._id, termId: oldWinter._id, status: 'Processed', selectedCourseIds: [], slotIds: [processedSlot._id] },
  ]);
  async function snapshot() {
    const [schedules, storedSlots, balances, transactions] = await Promise.all([
      StudentSchedule.find().sort({ _id: 1 }).lean(), Slot.find().sort({ _id: 1 }).lean(),
      Student.find().select('_id walletBalance').sort({ _id: 1 }).lean(), WalletTransaction.find().sort({ _id: 1 }).lean(),
    ]);
    return JSON.stringify({ schedules, slots: storedSlots, balances, transactions });
  }
  const before = await snapshot();
  console.log(`Fixture: ${Object.keys(courses).length} courses, ${offerings.size} actual offerings and slots, four terms, two schedules; fresh isolated MongoDB.`);

  server = app.listen(0, '127.0.0.1');
  server.prependListener('request', (req, res) => {
    if (!req.url.startsWith('/api/')) return;
    const entry = { method: req.method, path: req.url, status: null };
    apiRequests.push(entry);
    res.once('finish', () => {
      entry.status = res.statusCode;
      if (res.statusCode >= 500) apiFailures.push(`${req.method} ${req.url}: ${res.statusCode}`);
    });
  });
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
    let authenticated = false;
    context.on('page', (page) => page.on('pageerror', (error) => pageErrors.push(error.message)));
    context.on('response', (response) => {
      if (new URL(response.url()).pathname === '/api/auth/login' && response.request().method() === 'POST' && response.status() === 200) {
        authenticated = true;
      }
    });
    context.on('request', (request) => {
      if (authenticated && new URL(request.url()).pathname.startsWith('/api/') && request.method() !== 'GET') {
        postLoginWrites.push(`${request.method()} ${new URL(request.url()).pathname}`);
      }
    });
    return context.newPage();
  }
  const page = await newPage();
  const returnTo = '/students?q=Eligible&studentType=Advising&major=CS&currentSemester=5&page=2';
  const detailsPath = `/students/${student.studentId}?${new URLSearchParams({ returnTo })}`;
  const eligiblePath = `/eligible-courses/${student.studentId}`;
  const eligibleApi = `/api/eligible-courses/students/${student.studentId}`;
  const courseUrl = (term) => `${base.slice(0, -1)}${eligiblePath}?${new URLSearchParams({ termId: String(term._id), returnTo })}`;
  const table = (target) => target.getByRole('table', { name: 'Other eligible courses', exact: true });
  const row = (target, key) => table(target).getByRole('row').filter({ has: target.getByRole('cell', { name: courses[key].code, exact: true }) });
  const expected = new Map([
    [String(winter._id), [['earlier', false], ['current', false], ['selected', true], ['slotOnly', true]]],
    [String(oldWinter._id), [['archived', false], ['selected', true]]],
    [String(spring._id), [['spring', false]]],
    [String(summer._id), [['summer', false], ['selected', false]]],
  ]);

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

  async function readCourses(target, term, navigate) {
    const [response] = await Promise.all([
      target.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === eligibleApi && url.searchParams.get('termId') === String(term._id) && response.request().method() === 'GET';
      }),
      navigate(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    const data = await response.json();
    expect(Object.keys(data).sort()).toEqual(['bachelorProjectSelected', 'courses', 'draft', 'selectedCourses', 'selectionIssues', 'student', 'term', 'unavailableReasons']);
    expect(data.student).toEqual({ studentId: student.studentId, fullName: student.fullName, major: 'CS', currentSemester: 5 });
    expect(data.term).toEqual({ id: String(term._id), season: term.season, academicYear: term.academicYear });
    expect(data.unavailableReasons).toEqual([]);
    expect(data.bachelorProjectSelected).toBe(false);
    expect(Object.keys(data.draft).sort()).toEqual([
      'activatedExtraCreditHours', 'allowedCreditHours', 'blockingReasons', 'canAdd', 'canRemove', 'extraCreditHoursRequired',
      'extraHoursUnavailableReason', 'id', 'lastSavedAt', 'remainingCreditHours', 'removalBlockingReasons', 'selectedCreditHours', 'status', 'version',
    ]);
    const stored = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean();
    expect(data.draft).toMatchObject({ id: stored ? String(stored._id) : null, lastSavedAt: stored?.updatedAt.toISOString() ?? null,
      version: stored?.__v ?? null, extraCreditHoursRequired: 0, activatedExtraCreditHours: null,
      extraHoursUnavailableReason: 'Extra-hours activation is not integrated.' });
    const isWinter = String(term._id) === String(winter._id);
    const isOldWinter = String(term._id) === String(oldWinter._id);
    const removalBlockingReasons = isWinter ? [] : isOldWinter
      ? ['Only a Draft schedule can be edited.', 'The advising period is closed.']
      : ['An existing Draft schedule is required. Create the draft before removing courses.'];
    expect(data.draft.canRemove).toBe(isWinter);
    expect(data.draft.removalBlockingReasons).toEqual(removalBlockingReasons);
    expect(data.selectionIssues).toEqual([]);
    expect(data.selectedCourses).toEqual((isWinter ? ['selected', 'slotOnly'] : isOldWinter ? ['selected'] : []).map((key) => {
      const assignedSlotCount = key === 'slotOnly' || isOldWinter ? 1 : 0;
      const blockingReasons = [...removalBlockingReasons,
        ...(assignedSlotCount ? ['Removing assigned slots requires a replica-set MongoDB transaction.'] : [])];
      return { id: String(courses[key]._id), code: courses[key].code, name: courses[key].name, creditHours: courses[key].creditHours,
        explicitlySelected: isWinter && key === 'selected', assignedSlotCount, mandatory: false,
        canRemove: blockingReasons.length === 0, blockingReasons };
    }));
    expect(data.draft.canAdd).toBe(false);
    expect(data.draft.blockingReasons.length).toBeGreaterThan(0);
    if (String(term._id) === String(winter._id)) {
      expect(data.draft.blockingReasons).toContain('All mandatory courses must be selected before adding other courses.');
    }
    for (const course of data.courses) {
      expect(course.canAdd).toBe(false);
      expect(course.blockingReasons).toEqual(expect.arrayContaining(data.draft.blockingReasons));
    }
    expect(data.courses.map(({ canAdd, blockingReasons, ...course }) => {
      expect(canAdd).toBe(false);
      expect(blockingReasons.length).toBeGreaterThan(0);
      return course;
    })).toEqual(expected.get(String(term._id)).map(([key, selected]) => ({
      id: String(courses[key]._id), offeringId: String(offerings.get(`${term._id}:${key}`)._id),
      code: courses[key].code, name: courses[key].name, type: courses[key].type,
      creditHours: courses[key].creditHours, plannedSemester: courses[key].studyPlan[0].semester,
      offeringSeasons: [...courses[key].offeringSeasons], selected, requiresExtraHours: false,
      prerequisites: definitions[key].prerequisite ? [{ id: String(courses.foundation._id), code: courses.foundation.code, name: courses.foundation.name }] : [],
    })));
    await expect(target.getByRole('heading', { name: student.fullName, exact: true })).toBeVisible();
    await expect(target.getByLabel('Academic term', { exact: true })).toHaveValue(String(term._id));
    const region = target.getByRole('region', { name: 'Student eligible courses', exact: true });
    for (const [label, value] of [['Major', 'CS'], ['Recorded semester', '5'], ['Selected term', `${term.season} ${term.academicYear}`]]) {
      await expect(region.locator('.detail-item').filter({ has: target.getByText(label, { exact: true }) }).locator('dd')).toHaveText(value);
    }
    await expect(table(target).locator('tbody tr')).toHaveCount(data.courses.length);
    await expect(table(target).locator('tbody tr td:first-child')).toHaveText(data.courses.map(({ code }) => code));
    await expect(region.getByRole('checkbox')).toHaveCount(0);
    await expect(region.getByRole('button', { name: /save/i })).toHaveCount(0);
    for (const course of data.selectedCourses) {
      const remove = region.getByRole('table', { name: 'Selected courses', exact: true })
        .getByRole('button', { name: `Remove ${course.code} from draft`, exact: true });
      if (course.canRemove) await expect(remove).toBeEnabled();
      else await expect(remove).toBeDisabled();
    }
    await expect(region.locator('button[aria-label^="Add "]:enabled')).toHaveCount(0);
    return data;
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

  await scenario('Advisor authenticates through the actual UI POST login and httpOnly cookie', () => login(page, advisor));
  await scenario('Student-details action opens current Winter with context, four distinct term IDs and preserved returnTo', async () => {
    await page.goto(`${base.slice(0, -1)}${detailsPath}`);
    const link = page.getByRole('link', { name: 'Eligible courses', exact: true });
    await expect(link).toHaveAttribute('href', `${eligiblePath}?${new URLSearchParams({ returnTo })}`);
    await readCourses(page, winter, () => link.click());
    await expect(page.getByLabel('Academic term').locator('option')).toHaveText([
      `Winter ${previousYear}`, `Winter ${academicYear}`, `Spring ${academicYear}`, `Summer ${academicYear}`,
    ]);
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
    await expect(page.getByText(/Closed advising deadlines do not hide this read-only list/)).toBeVisible();
    await assertLayout(page, 1440);
  });
  await scenario('Exact CS5 publication, plan and passed-prerequisite filtering excludes every negative control', async () => {
    await readCourses(page, winter, () => page.goto(courseUrl(winter)));
    await expect(table(page).getByRole('columnheader')).toHaveText([
      'Code', 'Course', 'Credit hours', 'Type', 'Planned semester', 'Prerequisites', 'Status', 'Extra hours', 'Actions',
    ]);
    await expect(row(page, 'earlier').locator('td:nth-child(-n+7)')).toHaveText([
      courses.earlier.code, courses.earlier.name, '4', 'Elective', '3',
      `${courses.foundation.code} - ${courses.foundation.name}`, 'Eligible',
    ]);
    const excluded = ['foundation', 'currentPrerequisite', 'completed', 'failed', 'unattended', 'unmet', 'unpublished',
      'wrongMajor', 'wrongSemester', 'splitCohort', 'later', 'wrongSeason', 'noOffering', 'spring', 'summer', 'archived'];
    for (const key of excluded) await expect(table(page).getByRole('cell', { name: courses[key].code, exact: true })).toHaveCount(0);
  });
  await scenario('Explicit selectedCourseIds and a full-capacity slot-only selection both show Selected in schedule', async () => {
    await readCourses(page, winter, () => page.goto(courseUrl(winter)));
    for (const key of ['selected', 'slotOnly']) await expect(row(page, key).getByRole('cell', { name: 'Selected in schedule', exact: true })).toBeVisible();
    await expect(table(page).getByRole('cell', { name: 'Selected in schedule', exact: true })).toHaveCount(2);
    await expect(row(page, 'current').getByRole('cell', { name: 'Eligible', exact: true })).toBeVisible();
  });
  await scenario('Generic extra hours remain subject to hour allowance, never claimed to be not required', async () => {
    await readCourses(page, winter, () => page.goto(courseUrl(winter)));
    await expect(table(page).getByRole('cell', { name: 'Subject to hour allowance', exact: true })).toHaveCount(4);
    await expect(table(page).getByRole('cell', { name: 'Not required', exact: true })).toHaveCount(0);
  });
  await scenario('Switch to published Spring uses the selected term ID without projecting a new cohort', async () => {
    await readCourses(page, spring, () => page.getByLabel('Academic term').selectOption(String(spring._id)));
    expect(new URL(page.url()).searchParams.get('termId')).toBe(String(spring._id));
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
  });
  await scenario('Summer is a separate published term, selections do not leak across terms, and reload preserves it', async () => {
    await readCourses(page, summer, () => page.getByLabel('Academic term').selectOption(String(summer._id)));
    await expect(row(page, 'selected').getByRole('cell', { name: 'Eligible', exact: true })).toBeVisible();
    await readCourses(page, summer, () => page.reload());
    expect(await StudentSchedule.countDocuments({ studentId: student._id, termId: summer._id })).toBe(0);
  });
  await scenario('Previous Winter remains readable after its deadline with Processed slot-only selection and no year leakage', async () => {
    const [termsResponse] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === '/api/terms'),
      readCourses(page, oldWinter, () => page.goto(courseUrl(oldWinter))),
    ]);
    const terms = await termsResponse.json();
    expect(terms.data.find(({ id }) => id === String(oldWinter._id)).isAdvisingOpen).toBe(false);
    expect((await StudentSchedule.findOne({ studentId: student._id, termId: oldWinter._id }).lean()).status).toBe('Processed');
    await expect(row(page, 'selected').getByRole('cell', { name: 'Selected in schedule', exact: true })).toBeVisible();
    await expect(table(page).getByRole('cell', { name: 'Selected in draft', exact: true })).toHaveCount(0);
  });
  await scenario('Explicit deep link survives reload and back navigation preserves the encoded student-result filters', async () => {
    await readCourses(page, winter, () => page.goto(courseUrl(winter)));
    await readCourses(page, winter, () => page.reload());
    expect(new URL(page.url()).searchParams.get('termId')).toBe(String(winter._id));
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
    const back = page.getByRole('link', { name: 'Back to student details', exact: true });
    await expect(back).toHaveAttribute('href', detailsPath);
    await back.click();
    const results = page.getByRole('link', { name: 'Back to student results', exact: true });
    await expect(results).toHaveAttribute('href', returnTo);
    await results.click();
    await expect(page).toHaveURL(`${base.slice(0, -1)}${returnTo}`);
    await expect(page.getByRole('heading', { name: 'Advising students', exact: true })).toBeVisible();
  });
  await scenario('390px mobile keeps document contained and the keyboard-focusable table horizontally scrollable', async () => {
    await page.setViewportSize({ width: 390, height: 960 });
    await readCourses(page, winter, () => page.goto(courseUrl(winter)));
    await assertLayout(page, 390);
    await readCourses(page, summer, () => page.getByLabel('Academic term').selectOption(String(summer._id)));
    await readCourses(page, summer, () => page.reload());
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
    await assertLayout(page, 390);
    await page.setViewportSize({ width: 1440, height: 960 });
  });
  await scenario('Unknown explicit term is not silently defaulted and the real picker recovers without losing returnTo', async () => {
    const unknown = new mongoose.Types.ObjectId();
    const requestsBefore = apiRequests.filter(({ path }) => path.startsWith(eligibleApi)).length;
    await page.goto(`${base}eligible-courses/${student.studentId}?${new URLSearchParams({ termId: String(unknown), returnTo })}`);
    await expect(page.getByRole('alert')).toContainText('The selected term is unavailable.');
    await expect(page.getByLabel('Academic term')).toHaveValue(String(unknown));
    expect(apiRequests.filter(({ path }) => path.startsWith(eligibleApi))).toHaveLength(requestsBefore);
    await readCourses(page, spring, () => page.getByLabel('Academic term').selectOption(String(spring._id)));
    expect(new URL(page.url()).searchParams.get('returnTo')).toBe(returnTo);
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
  const coordinatorPage = await newPage();
  await scenario('Coordinator authenticates through the actual UI with a separate session', () => login(coordinatorPage, coordinator));
  await scenario('Normal student has no eligibility action and a direct eligibility route returns a real 404', async () => {
    await coordinatorPage.goto(`${base}students/${normal.studentId}`);
    await expect(coordinatorPage.getByRole('heading', { name: normal.fullName, exact: true })).toBeVisible();
    await expect(coordinatorPage.getByRole('link', { name: 'Eligible courses', exact: true })).toHaveCount(0);
    const [response] = await Promise.all([
      coordinatorPage.waitForResponse((response) => new URL(response.url()).pathname === `/api/eligible-courses/students/${normal.studentId}`),
      coordinatorPage.goto(`${base}eligible-courses/${normal.studentId}?termId=${winter._id}`),
    ]);
    expect(response.status()).toBe(404);
    expect(await response.json()).toEqual({ message: 'Advising student not found' });
    await expect(coordinatorPage.getByRole('alert')).toContainText('Advising student not found');
    await expect(table(coordinatorPage)).toHaveCount(0);
  });
  await scenario('Coordinator can enter from details, review both Winter years, Spring and Summer, and return to details', async () => {
    await coordinatorPage.goto(`${base.slice(0, -1)}${detailsPath}`);
    await readCourses(coordinatorPage, winter, () => coordinatorPage.getByRole('link', { name: 'Eligible courses', exact: true }).click());
    for (const term of [oldWinter, spring, summer]) {
      await readCourses(coordinatorPage, term, () => coordinatorPage.getByLabel('Academic term').selectOption(String(term._id)));
    }
    await readCourses(coordinatorPage, summer, () => coordinatorPage.reload());
    await assertLayout(coordinatorPage, 1440);
    await coordinatorPage.getByRole('link', { name: 'Back to student details', exact: true }).click();
    await expect(coordinatorPage.getByRole('link', { name: 'Back to student results', exact: true })).toHaveAttribute('href', returnTo);
  });
  await scenario('All schedules, selected IDs, slot counters, wallet balances and transactions are unchanged; reads create no drafts', async () => {
    expect(await snapshot()).toBe(before);
    expect(await StudentSchedule.countDocuments()).toBe(2);
    expect(await StudentSchedule.countDocuments({ termId: { $in: [spring._id, summer._id] } })).toBe(0);
  });
  await scenario('No browser pageerrors, API 5xx, or writes after either actual POST login', async () => {
    expect(pageErrors).toEqual([]);
    expect(apiFailures).toEqual([]);
    expect(postLoginWrites).toEqual([]);
    expect(apiRequests.filter(({ method }) => method !== 'GET')).toEqual([
      { method: 'POST', path: '/api/auth/login', status: 200 },
      { method: 'POST', path: '/api/auth/login', status: 200 },
    ]);
    expect(apiRequests.filter(({ path, status }) => path.startsWith(eligibleApi) && status === 200).length).toBeGreaterThanOrEqual(16);
  });
  if (failures.length) failure = new AggregateError(failures, `${failures.length} requirement 70 scenarios failed`);
} catch (error) {
  failure = failures.length ? new AggregateError([...failures, error], 'Requirement 70 browser run failed') : error;
} finally {
  // Attempt every close even if startup, a scenario, or an earlier close fails.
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
console.log(`Chromium passed: ${scenarioCount} real fullstack requirement 70 scenarios; 1440px and 390px; no API mocks or database mutations; all resources closed.`);

import { randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, expect, request } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

// Run from client: DOTENV_CONFIG_PATH=/dev/null node src/test/bachelor-project.browser.js
// No API interception, development database, application seeder, or .env loading.
process.env.DOTENV_CONFIG_PATH = '/dev/null';
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(32).toString('hex');

const require = createRequire(new URL('../../../server/package.json', import.meta.url));
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryReplSet } = require('mongodb-memory-server');
let mongo, server, vite, browser, studentRequest, failure;
let scenarioCount = 0;
const pageErrors = [];
const apiFailures = [];

async function scenario(name, check) {
  await check();
  scenarioCount += 1;
  console.log(`PASS ${scenarioCount}: ${name}`);
}

try {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(mongo.getUri(`bachelor_browser_${randomUUID().replaceAll('-', '')}`));
  const { default: app } = await import('../../../server/app.js');
  const [Admin, Advisor, Coordinator, Student, Course, AcademicRecord, AcademicTerm, StudentSchedule] =
    await Promise.all(['admin', 'advisor', 'coordinator', 'student', 'course', 'academic-record', 'academic-term', 'student-schedule']
      .map(async (name) => (await import(`../../../server/models/${name}.js`)).default));
  expect(Course.base).toBe(mongoose);
  expect(Student.base).toBe(mongoose);
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

  const password = 'isolated-bachelor-browser-password';
  const passwordHash = await bcrypt.hash(password, 4);
  const staff = (fullName, email) => ({ fullName, email, passwordHash, isActive: true });
  const admin = await Admin.create(staff('Browser Admin', 'browser-admin@guc.edu.eg'));
  const coordinator = await Coordinator.create(staff('Browser Coordinator', 'browser-coordinator@guc.edu.eg'));
  const advisor = await Advisor.create({
    ...staff('Browser Advisor', 'browser-advisor@guc.edu.eg'), inAdvisingSystem: true,
    addedBy: coordinator._id, addedAt: new Date(),
  });
  const [eligible, ineligible] = await Student.create([
    ['64-61001', 'Eligible Browser Student', 'browser-eligible@student.guc.edu.eg'],
    ['64-61002', 'Missing RPW Browser Student', 'browser-ineligible@student.guc.edu.eg'],
  ].map(([studentId, fullName, email]) => ({
    studentId, fullName, email, passwordHash, isActive: true, studentType: 'Advising',
    major: 'CS', currentSemester: 8, gpa: 1.7, advisorId: advisor._id,
  })));

  const { courses: catalogue } = await import('../../../server/seed/data/courses.js');
  const courseIds = new Map(catalogue.map(({ code }) => [code, new mongoose.Types.ObjectId()]));
  const courses = await Course.create(catalogue.map((course) => ({
    ...course, _id: courseIds.get(course.code), createdBy: admin._id,
    prerequisites: course.prerequisites.map((code) => {
      expect(courseIds.has(code), `Unresolved prerequisite ${code}`).toBe(true);
      return courseIds.get(code);
    }),
  })));
  const now = new Date();
  const year = now.getUTCMonth() >= 8 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const academicYear = `${year}/${year + 1}`;
  const earlyCourses = courses.filter(({ studyPlan }) => studyPlan.some((plan) =>
    plan.major === 'CS' && plan.semester >= 1 && plan.semester <= 6));
  expect(earlyCourses.some(({ code }) => code === 'RPW 401')).toBe(true);
  await AcademicRecord.create([eligible, ineligible].flatMap((student) => earlyCourses
    .filter((course) => student === eligible || course.code !== 'RPW 401')
    .map((course) => {
      const semester = course.studyPlan.find(({ major }) => major === 'CS').semester;
      const recordYear = year - 3 + Math.floor((semester - 1) / 2);
      return {
        studentId: student._id, courseId: course._id, result: 'passed', grade: 'B',
        academicYear: `${recordYear}/${recordYear + 1}`, season: semester % 2 ? 'Winter' : 'Spring',
      };
    })));

  // Relative dates keep Winter running, Spring future, and both deadlines open on every run.
  const day = (offset) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + offset, 12));
  const [winter, spring] = await AcademicTerm.create([
    { season: 'Winter', termStart: day(-60), teachingStart: day(-50), teachingEnd: day(50), termEnd: day(60), advisingDeadline: day(30), swapDeadline: day(35) },
    { season: 'Spring', termStart: day(70), teachingStart: day(80), teachingEnd: day(160), termEnd: day(170), advisingDeadline: day(90), swapDeadline: day(95) },
  ].map((term) => ({ ...term, academicYear, createdBy: admin._id })));
  console.log(`Fixture: ${courses.length} catalogue courses with resolved prerequisites; ${earlyCourses.length} CS semester 1-6 passes; second student missing only RPW; fresh isolated MongoDB.`);

  server = app.listen(0, '127.0.0.1');
  server.prependListener('request', (req, res) => {
    res.once('finish', () => {
      if (req.url.startsWith('/api/') && res.statusCode >= 500) {
        apiFailures.push(`${req.method} ${req.url}: ${res.statusCode}`);
      }
    });
  });
  await once(server, 'listening');
  const apiBase = `http://127.0.0.1:${server.address().port}`;
  vite = await createServer({
    root: fileURLToPath(new URL('../../', import.meta.url)), configFile: false, envDir: false,
    plugins: [react()], server: {
      host: '127.0.0.1', port: 0,
      proxy: { '/api': { target: apiBase, changeOrigin: true } },
    },
  });
  await vite.listen();
  const base = vite.resolvedUrls.local[0];
  console.log(`Servers: Express ${apiBase}; Vite ${base}`);
  browser = await chromium.launch({ headless: true });
  const trackPage = (page) => page.on('pageerror', (error) => pageErrors.push(error.message));
  const advisorContext = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  advisorContext.on('page', trackPage);
  const page = await advisorContext.newPage();
  const detailPath = `students/${eligible.studentId}`;
  const projectPath = `/api/bachelor-projects/students/${eligible.studentId}`;
  const panel = (target) => target.getByRole('region', { name: 'Bachelor project', exact: true });

  async function login(target, actor) {
    await target.goto(`${base}login`);
    await target.getByLabel('GUC email').fill(actor.email);
    await target.getByLabel('Password', { exact: true }).fill(password);
    const [response] = await Promise.all([
      target.waitForResponse((response) =>
        new URL(response.url()).pathname === '/api/auth/login' && response.request().method() === 'POST'),
      target.getByRole('button', { name: 'Sign in', exact: true }).click(),
    ]);
    expect(response.status(), await response.text()).toBe(200);
    expect((await response.json()).user.role).toBe(actor.role);
    await expect(target).toHaveURL(base);
    const cookie = (await target.context().cookies(base)).find(({ name }) => name === 'token');
    expect(cookie?.httpOnly).toBe(true);
  }

  async function toggleProject(target, term, selected, actor) {
    const project = panel(target);
    await expect(project.getByRole('heading', { name: 'Eligible for the bachelor project', exact: true })).toBeVisible();
    await project.getByLabel('Bachelor-project term').selectOption(String(term._id));
    const before = await StudentSchedule.findOne({ studentId: eligible._id, termId: term._id }).lean();
    const [response] = await Promise.all([
      target.waitForResponse((response) =>
        new URL(response.url()).pathname === projectPath && response.request().method() === 'PUT'),
      project.getByRole('button', { name: selected ? 'Add bachelor project' : 'Remove bachelor project', exact: true }).click(),
    ]);
    expect(response.request().postDataJSON()).toEqual({ termId: String(term._id), selected, version: before?.__v ?? null });
    expect(response.status(), await response.text()).toBe(200);
    const dto = await response.json();
    const row = dto.terms.find(({ id }) => id === String(term._id));
    expect(row).toMatchObject({ selected, status: 'Draft', canEdit: true });
    await expect(project.getByRole('status')).toHaveText(`Bachelor project ${selected ? 'added to' : 'removed from'} ${term.season} ${academicYear}.`);
    const stored = await StudentSchedule.findOne({ studentId: eligible._id, termId: term._id }).lean();
    expect(stored.status).toBe('Draft');
    expect(stored.__v).toBe(row.version);
    expect(stored.slotIds).toEqual([]);
    expect(stored.courseIds).toEqual([]);
    expect(stored.templateId).toBeNull();
    if (selected) {
      expect(String(stored.bachelorProject.selectedBy)).toBe(String(actor._id));
      expect(stored.bachelorProject.selectedAt.toISOString()).toBe(row.selectedAt);
    } else {
      expect(stored.bachelorProject).toBeNull();
    }
    await target.reload();
    await expect(project.getByRole('heading', { name: 'Eligible for the bachelor project', exact: true })).toBeVisible();
    await project.getByLabel('Bachelor-project term').selectOption(String(term._id));
    await expect(project.getByText(selected ? 'Selected' : 'Not selected', { exact: true })).toBeVisible();
    await expect(project.getByRole('button', { name: selected ? 'Remove bachelor project' : 'Add bachelor project', exact: true })).toBeEnabled();
    const saved = target.getByRole('table', { name: 'Saved drafts', exact: true }).getByRole('row')
      .filter({ has: target.getByRole('cell', { name: `${term.season} ${academicYear}`, exact: true }) });
    await expect(saved.locator('time')).toHaveAttribute('datetime', stored.updatedAt.toISOString());
    await expect(saved.getByRole('cell').nth(2)).toHaveText(String(stored.__v));
    await expect(saved.getByRole('link', { name: 'Continue draft', exact: true }))
      .toHaveAttribute('href', `/eligible-courses/${eligible.studentId}?${new URLSearchParams({ termId: String(term._id), returnTo: '/students?page=1' })}`);
  }

  await scenario('Advisor signs in through /login with a real httpOnly session cookie', () => login(page, advisor));

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 960 });
    await scenario(`${width}px: eligible student detail, Winter/Spring options, no horizontal overflow`, async () => {
      await page.goto(`${base}${detailPath}`);
      const project = panel(page);
      await expect(page.getByRole('heading', { name: eligible.fullName, exact: true })).toBeVisible();
      await expect(project.getByRole('heading', { name: 'Eligible for the bachelor project', exact: true })).toBeVisible();
      await expect(project.getByLabel('Bachelor-project term').locator('option')).toHaveText([
        `Winter ${academicYear}`, `Spring ${academicYear}`,
      ]);
      await expect(project.getByRole('button', { name: 'Add bachelor project', exact: true })).toBeEnabled();
      await page.evaluate(async () => { await document.fonts.ready; });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });

    for (const term of [winter, spring]) {
      await scenario(`${width}px: advisor saves ${term.season}; database attribution and reload persistence`, () =>
        toggleProject(page, term, true, advisor));

      if (term === winter) {
        await scenario(`${width}px: current Winter project appears separately in the staff weekly schedule`, async () => {
          const [response] = await Promise.all([
            page.waitForResponse((response) =>
              new URL(response.url()).pathname === `/api/schedules/students/${eligible.studentId}`),
            page.getByRole('region', { name: 'Student details', exact: true }).getByRole('link', { name: 'Weekly schedule', exact: true }).click(),
          ]);
          expect(response.status(), await response.text()).toBe(200);
          expect(await response.json()).toMatchObject({
            term: { id: String(winter._id), season: 'Winter', academicYear }, status: 'Draft',
            bachelorProject: { season: 'Winter', academicYear }, totalCreditHours: 0, courses: [], calendar: [], canDownload: false,
          });
          await expect(page.getByText(`Bachelor project: Winter ${academicYear}. This separate activity is not included in course credit hours or the weekly calendar.`, { exact: true })).toBeVisible();
          await expect(page.getByRole('heading', { name: 'Weekly calendar', exact: true })).toBeVisible();
          await expect(page.getByRole('button', { name: 'Download PDF', exact: true })).toHaveCount(0);
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        });

        await scenario(`${width}px: separately authenticated student cannot read their own Winter Draft`, async () => {
          if (!studentRequest) {
            studentRequest = await request.newContext({ baseURL: base });
            const loginResponse = await studentRequest.post('/api/auth/login', { data: { email: eligible.email, password } });
            expect(loginResponse.status(), await loginResponse.text()).toBe(200);
          }
          const me = await studentRequest.get('/api/auth/me');
          expect(me.status(), await me.text()).toBe(200);
          expect((await me.json()).user).toMatchObject({ role: 'student', studentId: eligible.studentId });
          for (const path of ['/api/schedules/me', `/api/schedules/me?termId=${winter._id}`]) {
            const response = await studentRequest.get(path);
            expect(response.status(), await response.text()).toBe(404);
            expect(await response.json()).toEqual({
              message: `Your Winter ${academicYear} schedule is not ready yet. It appears here once your advisor completes it`,
            });
          }
        });
        await page.goto(`${base}${detailPath}`);
      }

      await scenario(`${width}px: advisor removes ${term.season}; removal survives reload`, () =>
        toggleProject(page, term, false, advisor));
    }

    await scenario(`${width}px: missing RPW history explains ineligibility and disables both terms`, async () => {
      await page.goto(`${base}students/${ineligible.studentId}`);
      const project = panel(page);
      await expect(project.getByRole('heading', { name: 'Not eligible for the bachelor project', exact: true })).toBeVisible();
      await expect(project.getByText('All four English courses, including RPW, must be passed.', { exact: true })).toBeVisible();
      await project.getByText('Incomplete English courses (including RPW) (1)', { exact: true }).click();
      await expect(project.getByText('RPW 401 - Research Paper Writing', { exact: true })).toBeVisible();
      for (const term of [winter, spring]) {
        await project.getByLabel('Bachelor-project term').selectOption(String(term._id));
        await expect(project.getByRole('button', { name: 'Add bachelor project', exact: true })).toBeDisabled();
      }
      expect(await StudentSchedule.countDocuments({ studentId: ineligible._id })).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    });
    // Restore the eligible detail without changing fixture data between viewport runs.
    await page.goto(`${base}${detailPath}`);
  }

  const coordinatorContext = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  coordinatorContext.on('page', trackPage);
  const coordinatorPage = await coordinatorContext.newPage();
  await scenario('Coordinator signs in through /login with a separate real session', () => login(coordinatorPage, coordinator));
  await coordinatorPage.goto(`${base}${detailPath}`);
  for (const term of [winter, spring]) {
    await scenario(`Coordinator sees eligible detail, saves ${term.season}, and reloads persisted selection`, () =>
      toggleProject(coordinatorPage, term, true, coordinator));
    await scenario(`Coordinator removes ${term.season} and reloads persisted removal`, () =>
      toggleProject(coordinatorPage, term, false, coordinator));
  }
  await scenario('No browser pageerrors, no API 5xx, no duplicate or ineligible schedules', async () => {
    expect(pageErrors).toEqual([]);
    expect(apiFailures).toEqual([]);
    expect(await StudentSchedule.countDocuments()).toBe(2);
    expect(await StudentSchedule.countDocuments({ bachelorProject: { $ne: null } })).toBe(0);
  });
} catch (error) {
  failure = error;
} finally {
  // Attempt every close even if startup, Chromium launch, or an earlier close fails.
  const cleanupErrors = [];
  for (const close of [
    () => studentRequest?.dispose(),
    () => browser?.close(),
    () => vite?.close(),
    () => server && new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
    () => mongoose.disconnect(),
    () => mongo?.stop(),
  ]) {
    try { await close(); } catch (error) { cleanupErrors.push(error); }
  }
  if (cleanupErrors.length) failure = new AggregateError([...(failure ? [failure] : []), ...cleanupErrors], 'Browser smoke cleanup failed');
}

if (failure) {
  console.error(`FAIL after ${scenarioCount} passed scenarios. Pageerrors: ${JSON.stringify(pageErrors)}; API 5xx: ${JSON.stringify(apiFailures)}`);
  throw failure;
}
console.log(`Chromium passed: ${scenarioCount} real fullstack requirement 60 scenarios; desktop 1440px and mobile 390px; no API mocks; all resources closed.`);

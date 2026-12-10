import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium, expect } from '@playwright/test';

const serverRequire = createRequire(new URL('../../../server/package.json', import.meta.url));
const { MongoMemoryServer } = serverRequire('mongodb-memory-server');
const mongoose = serverRequire('mongoose');
const express = serverRequire('express');
const password = randomBytes(24).toString('hex');
let mongo, server, browser, origin;

before(async () => {
  mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri('sprint_three_browser');
  const seedPath = fileURLToPath(new URL('../../../server/seed/seed.js', import.meta.url));
  // The real seed clears its target and loads .env from its working directory.
  // Keep its working directory outside the repo, alongside the disposable database.
  await promisify(execFile)(process.execPath, [seedPath], {
    cwd: mongo.instanceInfo.dbPath,
    env: { NODE_ENV: 'test', DOTENV_CONFIG_PATH: '/dev/null', SEED_PASSWORD: password, MONGODB_URI: uri },
  });

  process.env.NODE_ENV = 'test';
  process.env.DOTENV_CONFIG_PATH = '/dev/null';
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  delete process.env.SMTP_HOST;
  await mongoose.connect(uri);
  const { default: api } = await import('../../../server/app.js');
  const dist = fileURLToPath(new URL('../../dist/', import.meta.url));
  const site = express();
  site.use(api);
  site.use(express.static(dist));
  site.get('/{*path}', (_req, res) => res.sendFile('index.html', { root: dist }));
  server = site.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});

after(async () => {
  try {
    await browser?.close();
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    try {
      await mongoose.disconnect();
    } finally {
      await mongo?.stop();
    }
  }
});

async function signIn(t, email) {
  const context = await browser.newContext({ baseURL: origin });
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.goto('/login');
  await page.getByLabel('GUC email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.waitForURL(origin + '/');
  return page;
}

function confirm(page, name) {
  return page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
}

test('GPA selections are temporary across reloads for a seeded advising student', async (t) => {
  const page = await signIn(t, 'omar.hassan@student.guc.edu.eg');
  await page.goto('/gpa-calculator');
  const course = page.getByLabel('Expected grade for CSEN 501', { exact: true });
  await course.selectOption('1');
  await page.getByRole('button', { name: 'Calculate GPA' }).click();
  const result = page.getByRole('region', { name: 'Your projected GPA' });
  await expect(result).toContainText('Projected standing');
  await expect(result).toContainText('Allowance in semester');
  await page.reload();
  await expect(course).toHaveValue('');
  await expect(result).toHaveCount(0);
});

test('after a CS to DMET switch the coordinator can assign an advisor and the student can book with them', async (t) => {
  const student = await signIn(t, 'jana.ehab@student.guc.edu.eg');
  const coordinator = await signIn(t, 'tarek.hosny@guc.edu.eg');
  await student.goto('/my-major-change-requests');
  await expect(student.getByRole('table', { name: 'New courses needed in DMET' })).toBeVisible();
  await student.getByLabel('Why do you want DMET?').fill('I want to study media engineering.');
  await student.getByRole('button', { name: 'Send request' }).click();
  await confirm(student, 'Send request');
  await expect(student.getByText(/Your request was sent/)).toBeVisible();

  await coordinator.goto('/major-change-requests');
  const pending = coordinator.getByRole('row').filter({ hasText: 'Jana Ehab' }).filter({ hasText: 'Pending' });
  await pending.getByRole('link', { name: 'Open the major-change request from Jana Ehab' }).click();
  await coordinator.getByRole('button', { name: 'Approve request' }).click();
  await confirm(coordinator, 'Approve request');
  await expect(coordinator.getByText('Approved', { exact: true })).toBeVisible();
  await coordinator.goto('/advisor-assignments');
  await coordinator.getByLabel('Search advising students').fill('67-10845');
  await coordinator.getByRole('button', { name: 'Assign advisor for Jana Ehab' }).click();
  const assignment = coordinator.getByRole('dialog');
  await assignment.getByRole('combobox').selectOption('rania.fouad@guc.edu.eg');
  await assignment.getByRole('button', { name: 'Assign advisor', exact: true }).click();
  await expect(coordinator.getByRole('row').filter({ hasText: 'Jana Ehab' })).toContainText('Rania Fouad');
  const response = await student.request.get('/api/gpa-calculator/me');
  expect(response.ok()).toBe(true);
  const calculator = await response.json();
  assert.equal(calculator.student.studentType, 'Advising');
  assert.ok(calculator.projection.otherAdvisingReasons.includes('transfer'));
  await student.goto('/my-office-hours');
  const slots = student.getByRole('table', { name: 'Free office hours with Rania Fouad' });
  await slots.getByRole('button', { name: /^Book the office hour/ }).first().click();
  await confirm(student, 'Book office hour');
  await expect(student.getByRole('button', { name: 'Cancel booking' })).toBeVisible();
});

test('booking and cancellation update both the advisor roster and notifications', async (t) => {
  const advisor = await signIn(t, 'rania.fouad@guc.edu.eg');
  const student = await signIn(t, 'omar.hassan@student.guc.edu.eg');
  const location = 'Sprint QA room';
  await advisor.goto('/office-hours');
  await advisor.getByLabel('Date', { exact: true }).fill(new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10));
  await advisor.getByLabel('Start time').fill('10:00');
  await advisor.getByLabel('End time').fill('10:30');
  await advisor.getByLabel('Location').fill(location);
  await advisor.getByRole('button', { name: 'Add office hour' }).click();
  const slot = advisor.getByRole('row').filter({ hasText: location });
  await expect(slot).toContainText('Free');

  await student.goto('/my-office-hours');
  await student.getByRole('row').filter({ hasText: location }).getByRole('button').click();
  await confirm(student, 'Book office hour');
  await expect(student.getByRole('button', { name: 'Cancel booking' })).toBeVisible();
  await advisor.reload();
  await expect(slot).toContainText('Omar Hassan');
  await student.getByRole('button', { name: 'Cancel booking' }).click();
  await confirm(student, 'Cancel booking');
  await expect(student.getByText(/Your booking was cancelled/)).toBeVisible();
  await advisor.reload();
  await expect(slot).toContainText('Free');
  await advisor.goto('/notifications');
  await expect(advisor.getByText(/Omar Hassan .* booked your office hour .*Sprint QA room/)).toBeVisible();
  await expect(advisor.getByText(/Omar Hassan .* cancelled their booking .*Sprint QA room/)).toBeVisible();
});

test('editing a group TA’s office updates the contact on the seeded weekly schedule', async (t) => {
  const admin = await signIn(t, 'mona.abdelrahman@guc.edu.eg');
  const student = await signIn(t, 'omar.hassan@student.guc.edu.eg');
  await admin.goto('/instructors');
  await admin.getByText('youssef.nabil@guc.edu.eg', { exact: true }).click();
  await admin.getByLabel('Office (optional)').fill('C7.120');
  await admin.getByRole('button', { name: 'Save changes' }).click();
  await expect(admin.getByText('C7.120', { exact: true })).toBeVisible();

  // This group is seeded in Winter even when another term is current.
  const account = await mongoose.model('Student').findOne({ studentId: '64-10234' });
  const schedules = await mongoose.model('StudentSchedule').find({ studentId: account._id }).populate('termId');
  const winter = schedules.find((schedule) => schedule.termId.season === 'Winter' && schedule.slotIds.length);
  assert.ok(winter, 'Omar has a seeded Winter schedule with assigned groups');
  await student.goto('/schedule?termId=' + winter.termId._id);
  const course = student.getByRole('row').filter({ hasText: 'CSEN 501' });
  await course.getByRole('button', { name: 'View details' }).click();
  const group = student.getByRole('list', { name: /Who teaches tutorial group/i });
  await expect(group).toContainText('TA');
  await expect(group).toContainText('Office C7.120');
  await expect(group.getByRole('link', { name: 'youssef.nabil@guc.edu.eg' })).toHaveAttribute('href', 'mailto:youssef.nabil@guc.edu.eg');
});

test('Ziad rates from his processed schedule, edits, and the coordinator sees the new comment', async (t) => {
  const student = await signIn(t, 'ziad.fouad@student.guc.edu.eg');
  const coordinator = await signIn(t, 'tarek.hosny@guc.edu.eg');
  const response = await student.request.get('/api/advising-feedback/me');
  expect(response.ok()).toBe(true);
  const { items } = await response.json();
  const processed = items.find((item) => item.scheduleStatus === 'Processed' && item.canRate && !item.feedback);
  assert.ok(processed, 'Ziad has an unrated processed schedule');
  await student.goto('/schedule?termId=' + processed.term.id);
  await student.getByRole('link', { name: 'Rate the advising you got' }).click();
  await student.getByTitle('Excellent', { exact: true }).click();
  await student.getByLabel('Comment (optional)').fill('The course plan was clear.');
  await student.getByRole('button', { name: 'Submit rating' }).click();
  await student.getByRole('button', { name: 'Edit rating' }).click();
  await student.getByTitle('Very good', { exact: true }).click();
  await student.getByLabel('Comment (optional)').fill('The revised course plan was clear.');
  await student.getByRole('button', { name: 'Update rating' }).click();
  await expect(student.getByRole('img', { name: 'You rated 4 out of 5 stars' })).toBeVisible();

  await coordinator.goto('/advising-feedback');
  await coordinator.getByRole('combobox').selectOption(processed.term.id);
  await coordinator.getByRole('link', { name: 'Open the feedback for ' + processed.advisor.fullName }).click();
  const comments = coordinator.getByRole('table');
  await expect(comments).toContainText('The revised course plan was clear.');
  await expect(comments).not.toContainText('The course plan was clear.');
  await expect(comments).not.toContainText(/Ziad Fouad|64-19017/);
});

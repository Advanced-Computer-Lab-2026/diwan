import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MESSAGES } from '../utils/notification-messages.js';

const run = promisify(execFile);
const serverDir = fileURLToPath(new URL('..', import.meta.url));

// The API each notification link's page loads
const apiFor = ({ link, message }) => {
  const [path, query] = link.split('?');
  const id = path.split('/').pop();
  if (path === '/schedule') return { api: `/schedules/me${query ? `?${query}` : ''}` };
  if (path === '/slot-change-requests') return { api: '/slot-change-requests/me', nonEmpty: true };
  // The swaps page lists the student's own requests and the open ones they can accept (req 36)
  if (path === '/swaps') return { api: /^A whole-schedule swap into your group/.test(message) ? '/swaps/open' : '/swaps/me', nonEmpty: true };
  if (path === '/my-exit-exam-requests') return { api: '/exit-exam-requests/me', nonEmpty: true };
  if (path === '/my-graduation-plan') return { api: '/graduation-plans/me' };
  if (path.startsWith('/my-extra-hours-requests/')) return { api: '/extra-hours-requests/me', contains: id };
  if (path.startsWith('/my-payments/')) return { api: `/payments/me/${id}`, contains: id };
  if (path.startsWith('/students/') || path.startsWith('/academic-history/')) return { api: path };
  return { api: path, contains: id };
};

// How to recognise each notification type (utils/notification-messages.js) in a saved message
const TYPE_PATTERNS = {
  swapRequestOpened: /^Your whole-schedule swap request is open/,
  swapIntoYourGroupOpened: /^A whole-schedule swap into your group is open/,
  swapCompleted: /^Your whole-schedule swap is complete/,
  swapExpired: /^Your whole-schedule swap request expired/,
  studyGroupAssigned: /^You were (assigned to|moved from) .* weekly schedule is ready/,
  scheduleReadyForReview: /^Your advising schedule is ready for your review/,
  slotChangeDecided: /^Your slot-change request for .* was (approved|rejected)/,
  slotChangeWithdrawnByStudent: /^Your slot-change request for .* was withdrawn/,
  scheduleProcessed: /^Your advising schedule was processed/,
  scheduleReopened: /^Your advising schedule was reopened/,
  extraHoursDecided: /^Your extra-hours request for/,
  paymentSucceeded: /^Your payment of .* was successful/,
  paymentFailed: /^Your payment of .* did not go through/,
  deferredChargeConfirmed: /^EGP .* will be added to /,
  deferredChargeCancelled: /^The deferred charge of /,
  refundIssued: /^EGP .* was refunded to your wallet/,
  graduationPlanAccepted: /^Your graduation plan was accepted/,
  graduationPlanReturned: /^Your graduation plan was returned/,
  exitExamDecided: /^Your exit-exam request for/,
  probationWarning: /^You have been on academic probation/,
  advisorAssigned: /^You were assigned .* as an advising student/,
  studentPaidForAdvisor: /\) paid EGP .* for extra hours/,
  studentDeferredForAdvisor: /\) added EGP .* for extra hours to /,
  slotChangeSubmitted: /\) requested a slot change for /,
  slotChangeWithdrawn: /\) withdrew their slot-change request for /,
  graduationPlanDecided: /^The graduation plan for .* was (accepted|returned)/,
  graduationPlanSubmitted: / submitted a graduation plan for /,
  exitExamRequested: / requested an exit exam in /,
  mandatoryRemovalRequested: / requested removing .* from the mandatory courses of /,
  extraHoursRequested: / requested .* of extra hours for /,
  advisingDeadlineForAdvisor: / of your assigned students still ha/,
  advisingDeadlineForCoordinator: / advising schedules? (is|are) still open/,
  financialReversalRequested: / needs your action\.$/,
};

// Reqs 5, 117-121: every notification type is seeded, and every "Open" link shows its record to its recipient
test('seeded notifications open their records', { timeout: 180000 }, async (t) => {
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  process.env.MONGODB_URI = mongo.getUri('notifications_seed_test');
  process.env.JWT_SECRET = 'notifications-seed-test';
  await run('node', ['seed/seed.js'], {
    cwd: serverDir, maxBuffer: 1 << 24,
    env: { ...process.env, DOTENV_CONFIG_PATH: '/dev/null', NODE_ENV: 'test', SEED_PASSWORD: 'Seed-test-1', SMTP_HOST: '' },
  });

  await mongoose.connect(process.env.MONGODB_URI);
  const { default: app } = await import('../app.js');
  const server = app.listen(0);
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const Notification = mongoose.model('Notification');
  const User = mongoose.model('User');
  // Req 121: seed already wrote in-app reminders and claimed AdvisingReminder rows, so the hourly
  // job (and a first server start) must not email anyone for the same 7-day reminder
  t.mock.method(console, 'log', () => {});
  const { sendAdvisingReminders } = await import('../services/advising-reminders.js');
  assert.equal(await sendAdvisingReminders(), 0, 'seeded deadline reminders are claimed; no emails on start');

  assert.deepEqual(Object.keys(TYPE_PATTERNS).sort(), Object.keys(MESSAGES).sort(), 'every notification type has a pattern');
  const messages = (await Notification.find().select('message').lean()).map(({ message }) => message);
  const missing = Object.entries(TYPE_PATTERNS).filter(([, pattern]) => !messages.some((message) => pattern.test(message))).map(([type]) => type);
  assert.deepEqual(missing, [], 'every notification type is seeded');

  const demoAccounts = ['64-11872', '64-18105', 'rania.fouad@guc.edu.eg', 'tarek.hosny@guc.edu.eg'];
  for (const account of demoAccounts) {
    const user = await User.findOne(account.includes('@') ? { email: account } : { studentId: account }).lean();
    assert.ok(await Notification.exists({ userId: user._id }), `${account} has seeded notifications`);
  }

  // Mohamed Asser's notifications tell his story in order: first group, expired request, completed swap, open swaps
  const asser = await User.findOne({ studentId: '64-18105' }).lean();
  const story = (await Notification.find({ userId: asser._id }).sort({ createdAt: 1 }).lean()).map(({ message }) => message);
  assert.match(story[0], /^You were assigned to CS semester 5, Group 1 · Tutorial 1\./);
  assert.match(story[1], /^Your whole-schedule swap request expired/);
  assert.match(story[2], /^Your whole-schedule swap is complete\. You are now in CS semester 5, Group 2 · Tutorial 22/);
  assert.ok(story.slice(3).every((message) => /^A whole-schedule swap into your group/.test(message)), story.join(' | '));

  const problems = [];
  for (const notification of await Notification.find({ link: { $ne: null } }).populate('userId').lean()) {
    const { api, contains, nonEmpty } = apiFor(notification);
    const token = jwt.sign({ id: notification.userId._id }, process.env.JWT_SECRET);
    const response = await fetch(base + api, { headers: { Cookie: `token=${token}` } });
    const body = await response.json().catch(() => ({}));
    // Req 82: a reopened schedule is hidden again, and the page says so
    const hiddenReopened = response.status === 404 && /not ready yet/.test(body.message ?? '');
    const opens = response.status === 200 && (!contains || JSON.stringify(body).includes(contains)) && (!nonEmpty || body.items?.length > 0);
    if (!opens && !hiddenReopened) problems.push(`${notification.userId.studentId ?? notification.userId.email} ${notification.link}: ${response.status}`);
  }
  assert.deepEqual(problems, []);
});

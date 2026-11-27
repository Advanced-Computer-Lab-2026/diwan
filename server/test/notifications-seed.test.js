import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { findInstructorClashes, findSessionClash } from '../utils/slot-clash.js';
import { dueReminder } from '../utils/advising-reminders.js';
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

  const accounts = await User.find().lean();
  const guide = await readFile(new URL('../../docs/demo-accounts.md', import.meta.url), 'utf8');
  const primary = [...guide.split('## Primary logins')[1].split('Companions')[0].matchAll(/`([^`]+@[^\s`]+)`/g)]
    .map((match) => match[1]);
  assert.equal(primary.length, 5);
  const cookies = new Map();
  for (const user of accounts) {
    const response = await fetch(base + '/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: user.email, password: 'Seed-test-1' }),
    });
    assert.equal(response.status, user.isActive ? 200 : 403, user.email);
    if (user.isActive) cookies.set(user.email, response.headers.get('set-cookie').split(';')[0]);
  }
  const get = async (email, path, expected = 200) => {
    const response = await fetch(base + path, { headers: { Cookie: cookies.get(email) } });
    assert.equal(response.status, expected, `${email} ${path}`);
    return response.json();
  };
  for (const email of primary) {
    assert.ok(cookies.has(email), `guide login ${email}`);
    assert.ok((await get(email, '/notifications')).notifications.length, `inbox ${email}`);
  }

  await t.test('only due reminders are claimed and no inbox entry is future dated', async () => {
    assert.equal(await Notification.countDocuments({ createdAt: { $gt: new Date() } }), 0);
    for (const claim of await mongoose.model('AdvisingReminder').find().populate('termId').lean()) {
      assert.equal(claim.daysBefore, dueReminder(claim.termId.advisingDeadline)?.daysBefore);
    }
  });

  await t.test('transcripts, weekly schedules and completed hours agree', async () => {
    const winter = await mongoose.model('AcademicTerm').findOne({ season: 'Winter' }).sort({ termStart: 1 }).lean();
    for (const user of accounts.filter((item) => item.isActive && item.studentType === 'Advising')) {
      const history = await get(user.email, `/academic-history/${user.studentId}`);
      const passed = new Map(history.completed.filter((row) => row.result === 'passed').map((row) => [row.code, row.creditHours]));
      assert.equal(history.student.completedHours, [...passed.values()].reduce((sum, n) => sum + n, 0), user.email);
      const schedule = await mongoose.model('StudentSchedule').findOne({ studentId: user._id, termId: winter._id }).lean();
      if (!schedule) continue;
      if (schedule.status === 'Draft') {
        await get(user.email, `/schedules/me?termId=${winter._id}`, 404);
        assert.deepEqual(history.current, [], user.email);
        continue;
      }
      const weekly = await get(user.email, `/schedules/me?termId=${winter._id}`);
      assert.deepEqual(weekly.courses.map((row) => row.code).sort(), history.current.map((row) => row.code).sort(), user.email);
      for (const request of (await get(user.email, '/slot-change-requests/me')).items.filter((row) => row.termId === String(winter._id))) {
        if (request.status === 'Approved') {
          assert.ok(schedule.slotIds.some((id) => id.equals(request.replacementSlotId)), request.id);
          assert.ok(!schedule.slotIds.some((id) => id.equals(request.currentSlotId)), request.id);
        } else if (request.status === 'Pending') {
          assert.equal(weekly.status, 'Ready for Student Review', request.id);
          assert.ok(schedule.slotIds.some((id) => id.equals(request.currentSlotId)), request.id);
        }
      }
    }
    for (const slot of await mongoose.model('Slot').find().lean()) {
      assert.equal(slot.assignedCount, await mongoose.model('StudentSchedule').countDocuments({ slotIds: slot._id }));
      assert.ok(slot.assignedCount <= slot.maxCapacity);
    }
  });

  await t.test('offerings use catalogue seasons and rooms and lecturers are free', async () => {
    for (const term of await mongoose.model('AcademicTerm').find().lean()) {
      const offerings = await mongoose.model('CourseOffering').find({ termId: term._id }).populate('courseId').lean();
      const slots = await mongoose.model('Slot').find({ offeringId: { $in: offerings.map((row) => row._id) } }).lean();
      for (const row of offerings) {
        assert.deepEqual(row.eligibleGroups, row.courseId.studyPlan.map(({ major, semester }) => ({ major, semester })), row.courseId.code);
        assert.ok(row.courseId.offeringSeasons.includes(term.season), `${row.courseId.code} in ${term.season}`);
      }
      for (const [index, slot] of slots.entries()) {
        assert.ok(slots.slice(index + 1).every((other) => !findSessionClash(slot, other)), `room clash for ${slot._id}`);
      }
      assert.deepEqual(findInstructorClashes(offerings.map((row) => ({
        ...row, code: row.courseId.code, slots: slots.filter((slot) => slot.offeringId.equals(row._id)),
      }))), []);
    }
  });

  await t.test('student receipts, staff financial records, requests and wallet postings reconcile', async () => {
    for (const user of accounts.filter((item) => item.isActive && item.studentType === 'Advising')) {
      const { items: records } = await get(user.email, '/payments/me');
      const { items: requests } = await get(user.email, '/extra-hours-requests/me');
      const { balance, transactions } = await get(user.email, '/wallet');
      const expectedWallet = [];
      for (const record of records) {
        const request = requests.find((row) => row.id === record.request.id);
        assert.ok(request && request.totalCost === record.amount, record.reference);
        assert.equal(record.student.studentId, user.studentId);
        assert.equal(record.request.settlementStatus, request.settlementStatus);
        assert.equal(request.settlementStatus, ['Pending', 'Cancelled'].includes(record.status) && record.kind === 'Payment'
          ? 'Awaiting Payment Choice' : record.status);
        assert.ok(request.createdAt <= request.decidedAt && request.decidedAt <= record.date, record.reference);
        for (const email of ['mona.abdelrahman@guc.edu.eg', 'tarek.hosny@guc.edu.eg']) {
          assert.deepEqual((await get(email, `/financial-records/${record.id}`)).record, record);
        }
        const draft = await mongoose.model('StudentSchedule').findOne({ studentId: user._id, termId:
          (await mongoose.model('ExtraHoursRequest').findById(request.id)).termId }).lean();
        if (['Paid', 'Deferred to Next Installment'].includes(record.status)) {
          assert.ok(request.courses.every((course) => draft.courseIds.some((id) => id.equals(course.id))), record.reference);
        }
        if (record.method === 'Wallet') expectedWallet.push(['debit', record.amount, record.reference, record.date]);
        if (record.status === 'Refunded') expectedWallet.push(['credit', record.amount, record.reference, record.reversal.decidedAt]);
      }
      assert.equal(transactions.length, expectedWallet.length, user.email);
      let running = 0;
      for (const row of transactions.reverse()) {
        assert.ok(expectedWallet.some(([type, amount, ref, date]) =>
          row.type === type && row.amount === amount && row.reference.includes(ref) && row.createdAt === date), row.reference);
        running += row.type === 'credit' ? row.amount : -row.amount;
        assert.equal(row.balanceAfter, running);
      }
      assert.equal(balance, running, user.email);
    }
  });

  // Mohamed Asser's notifications tell his story in order: first group, expired request, completed swap, open swaps
  const asser = await User.findOne({ studentId: '64-18105' }).lean();
  const story = (await Notification.find({ userId: asser._id }).sort({ createdAt: 1 }).lean()).map(({ message }) => message);
  assert.match(story[0], /^You were assigned to CS semester 5, Group 1 · Tutorial 1\./);
  assert.match(story[1], /^Your whole-schedule swap request expired/);
  assert.match(story[2], /^Your whole-schedule swap is complete\. You are now in CS semester 5, Group 2 · Tutorial 22/);
  assert.ok(story.slice(3).every((message) => /^A whole-schedule swap into your group/.test(message)), story.join(' | '));

  const checkLinks = async () => {
    const problems = [];
    for (const notification of await Notification.find({ link: { $ne: null } }).populate('userId').lean()) {
      const { api, contains, nonEmpty } = apiFor(notification);
      const response = await fetch(base + api, { headers: { Cookie: cookies.get(notification.userId.email) } });
      const body = await response.json().catch(() => ({}));
      // Req 82: a reopened schedule is hidden again, and the page says so
      const linkedTerm = notification.link.startsWith('/schedule?') && new URLSearchParams(notification.link.split('?')[1]).get('termId');
      const hiddenReopened = response.status === 404 && linkedTerm && /not ready yet/.test(body.message ?? '')
        && await mongoose.model('StudentSchedule').exists({ studentId: notification.userId._id, termId: linkedTerm, status: 'Draft', 'reopenHistory.0': { $exists: true } });
      if (api === '/slot-change-requests/me') {
        const matchesMessage = body.items?.some((request) => {
          const courseCode = request.currentSlot.course.code;
          if (request.status === 'Withdrawn') return notification.message === MESSAGES.slotChangeWithdrawnByStudent({ courseCode }).message;
          const slot = request.replacementSlot;
          return ['Approved', 'Rejected'].includes(request.status) && notification.message === MESSAGES.slotChangeDecided({
            courseCode, decision: request.status, responseNote: request.responseNote,
            replacement: slot && `${slot.type} group ${slot.groupNumber}`,
          }).message;
        });
        assert.ok(matchesMessage, notification.message);
      }
      const opens = response.status === 200 && (!contains || JSON.stringify(body).includes(contains)) && (!nonEmpty || body.items?.length > 0);
      if (!opens && !hiddenReopened) problems.push(`${notification.userId.studentId ?? notification.userId.email} ${notification.link}: ${response.status}`);
    }
    assert.deepEqual(problems, []);
  };
  await t.test('every inbox link opens for its recipient on a fresh seed', checkLinks);
  await t.test('partial resets rebuild staff links and preserve notification counts', async () => {
    const before = await Notification.countDocuments();
    for (const script of ['reset-schedule-lifecycle.js', 'reset-swap-requests.js']) {
      await run('node', [`seed/${script}`], {
        cwd: serverDir, env: { ...process.env, DOTENV_CONFIG_PATH: '/dev/null', NODE_ENV: 'test', SMTP_HOST: '' },
      });
    }
    assert.equal(await Notification.countDocuments(), before);
    await checkLinks();
  });
});

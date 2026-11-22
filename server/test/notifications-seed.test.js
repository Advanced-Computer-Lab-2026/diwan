import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

const run = promisify(execFile);
const serverDir = fileURLToPath(new URL('..', import.meta.url));

// The API each notification link's page loads
const apiFor = (link) => {
  const [path, query] = link.split('?');
  const id = path.split('/').pop();
  if (path === '/schedule') return { api: `/schedules/me${query ? `?${query}` : ''}` };
  if (path === '/slot-change-requests') return { api: '/slot-change-requests/me', nonEmpty: true };
  if (path === '/swaps') return { api: '/swaps/open', nonEmpty: true };
  if (path.startsWith('/my-extra-hours-requests/')) return { api: '/extra-hours-requests/me', contains: id };
  if (path.startsWith('/my-payments/')) return { api: `/payments/me/${id}`, contains: id };
  if (path.startsWith('/students/') || path.startsWith('/academic-history/')) return { api: path };
  return { api: path, contains: id };
};

// Reqs 5, 117-121: every seeded notification's "Open" link shows the record it is about, for its recipient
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

  const demoAccounts = ['64-11872', '64-18105', 'rania.fouad@guc.edu.eg', 'tarek.hosny@guc.edu.eg'];
  for (const account of demoAccounts) {
    const user = await User.findOne(account.includes('@') ? { email: account } : { studentId: account }).lean();
    assert.ok(await Notification.exists({ userId: user._id }), `${account} has seeded notifications`);
  }

  const problems = [];
  for (const notification of await Notification.find({ link: { $ne: null } }).populate('userId').lean()) {
    const { api, contains, nonEmpty } = apiFor(notification.link);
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

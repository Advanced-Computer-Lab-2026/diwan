import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Advisor from '../models/advisor.js';
import Coordinator from '../models/coordinator.js';
import Notification from '../models/notification.js';
import { notify } from '../utils/notify.js';

// Req 5 and 117-121: the notifications list, links and mark as read
test('notification API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('notification_api_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, actor) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: actor ? { Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}` } : {},
    });
    return { status: response.status, body: await response.json() };
  };

  const passwordHash = 'not-used';
  const advisor = await Advisor.create({ fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', passwordHash, inAdvisingSystem: true });
  const coordinator = await Coordinator.create({ fullName: 'Coordinator', email: 'coordinator@guc.edu.eg', passwordHash });
  const older = await notify(advisor._id, 'Older message');
  await Notification.updateOne({ _id: older._id }, { createdAt: new Date('2026-01-01') }, { timestamps: false });
  const linked = await notify(advisor._id, 'Sara Ali (64-12345) requested a slot change.', { link: '/slot-change-requests/abc' });
  const othersNotification = await notify(coordinator._id, 'Not for the advisor');

  await t.test('requires a login', async () => {
    assert.equal((await call('GET', '/api/notifications')).status, 401);
    assert.equal((await call('GET', '/api/notifications/unread-count')).status, 401);
  });

  await t.test('counts only my own unread notifications', async () => {
    assert.deepEqual((await call('GET', '/api/notifications/unread-count', advisor)).body, { unreadCount: 2 });
    assert.deepEqual((await call('GET', '/api/notifications/unread-count', coordinator)).body, { unreadCount: 1 });
  });

  await t.test('lists only my notifications, newest first, with their link', async () => {
    const { status, body } = await call('GET', '/api/notifications', advisor);
    assert.equal(status, 200);
    assert.deepEqual(body.notifications.map((n) => n.message), ['Sara Ali (64-12345) requested a slot change.', 'Older message']);
    assert.equal(body.notifications[0].link, '/slot-change-requests/abc');
    assert.equal(body.notifications[1].link, null);
    assert.equal(body.notifications[0].isRead, false);
  });

  await t.test('links must be in-app paths', async () => {
    for (const link of ['https://example.com', '//example.com', 'slot-change-requests', '/with space']) {
      await assert.rejects(notify(advisor._id, 'Bad link', { link }), /in-app path/, link);
    }
  });

  await t.test('marks only my own notification as read', async () => {
    assert.equal((await call('PATCH', `/api/notifications/${othersNotification._id}/read`, advisor)).status, 404);
    assert.equal((await call('PATCH', '/api/notifications/not-an-id/read', advisor)).status, 404);
    const { status, body } = await call('PATCH', `/api/notifications/${linked._id}/read`, advisor);
    assert.equal(status, 200);
    assert.equal(body.notification.isRead, true);
    assert.equal(body.notification.link, '/slot-change-requests/abc');
    assert.equal((await call('GET', '/api/notifications/unread-count', advisor)).body.unreadCount, 1);
  });

  await t.test('marks all of my notifications as read and no one else\'s', async () => {
    const { status, body } = await call('PATCH', '/api/notifications/read-all', advisor);
    assert.equal(status, 200);
    assert.equal(body.updated, 1);
    assert.equal((await Notification.findById(othersNotification._id)).isRead, false);
    assert.equal((await call('GET', '/api/notifications/unread-count', advisor)).body.unreadCount, 0);
    assert.equal((await call('GET', '/api/notifications/unread-count', coordinator)).body.unreadCount, 1);
  });
});

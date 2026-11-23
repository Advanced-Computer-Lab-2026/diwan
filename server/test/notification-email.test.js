import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Advisor from '../models/advisor.js';
import Notification from '../models/notification.js';
import { notify } from '../utils/notify.js';

// Sprint 1 feedback: every notification is in-app; only important ones are also emailed
test('notification emails are opt-in', async (t) => {
  delete process.env.SMTP_HOST;
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('notification_email_test'));
  const advisor = await Advisor.create({ fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', passwordHash: 'not-used' });

  // Without SMTP the email helper prints the email, so the printed text shows what would be sent
  const printed = [];
  t.mock.method(console, 'log', (text) => printed.push(String(text)));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

  await t.test('a plain notification is saved but not emailed', async () => {
    await notify(advisor._id, 'Sara Ali (64-12345) paid for extra hours.');
    await settle();
    assert.equal(await Notification.countDocuments({ userId: advisor._id }), 1);
    assert.equal(printed.length, 0);
  });

  await t.test('an important notification is saved and emailed with its subject', async () => {
    await notify(advisor._id, 'Sara Ali (64-12345) requested a slot change.', { email: 'A slot-change request needs your decision' });
    await settle();
    assert.equal(await Notification.countDocuments({ userId: advisor._id }), 2);
    assert.equal(printed.length, 1);
    assert.match(printed[0], /To: rania\.fouad@guc\.edu\.eg/);
    assert.match(printed[0], /Subject: Diwan: A slot-change request needs your decision/);
    assert.match(printed[0], /Hello Rania Fouad,/);
    assert.match(printed[0], /requested a slot change/);
  });
});

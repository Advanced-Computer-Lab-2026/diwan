import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Advisor from '../models/advisor.js';
import { emailNotification, emailText } from './notification-emails.js';

test('emails greet the person and say where to open the notification', () => {
  assert.equal(
    emailText({ fullName: 'Sara Ali', message: 'Your schedule was processed.', url: 'http://127.0.0.1:5173/schedule' }),
    'Hello Sara Ali,\n\nYour schedule was processed.\n\nOpen it in Diwan: http://127.0.0.1:5173/schedule',
  );
  assert.equal(emailText({ fullName: 'Sara Ali', message: 'Done.', url: null }), 'Hello Sara Ali,\n\nDone.\n\nLog in to Diwan to see the details.');
});

test('emailNotification edge cases', async (t) => {
  delete process.env.SMTP_HOST;
  process.env.CLIENT_URL = 'http://diwan.test/';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('notification_emails_edge_test'));

  const printed = [];
  t.mock.method(console, 'log', (text) => printed.push(String(text)));
  const errors = [];
  t.mock.method(console, 'error', (text) => errors.push(String(text)));

  const advisor = await Advisor.create({
    fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', passwordHash: 'not-used',
  });

  await t.test('returns false when the user is missing', async () => {
    printed.length = 0;
    assert.equal(await emailNotification(new mongoose.Types.ObjectId(), 'Subject', 'Message', '/schedule'), false);
    assert.equal(printed.length, 0);
  });

  await t.test('prefixes Diwan, strips a trailing slash from CLIENT_URL and includes the link', async () => {
    printed.length = 0;
    assert.equal(await emailNotification(advisor._id, 'Your schedule was processed', 'Your advising schedule was processed.', '/schedule'), true);
    assert.equal(printed.length, 1);
    assert.match(printed[0], /To: rania\.fouad@guc\.edu\.eg/);
    assert.match(printed[0], /Subject: Diwan: Your schedule was processed/);
    assert.match(printed[0], /Open it in Diwan: http:\/\/diwan\.test\/schedule/);
  });

  await t.test('a notification without a link tells the reader to log in', async () => {
    printed.length = 0;
    assert.equal(await emailNotification(advisor._id, 'A plan was returned', 'The plan is a draft again.'), true);
    assert.match(printed[0], /Log in to Diwan to see the details\./);
  });
});

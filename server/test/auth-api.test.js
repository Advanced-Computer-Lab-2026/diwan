import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../models/user.js';
import Admin from '../models/admin.js';
import Advisor from '../models/advisor.js';
import Student from '../models/student.js';
import {
  checkResetSource, clearResetLimits, getResetLimit, MAX_RESET_SOURCE_REQUESTS,
  OTP_TTL_MS, RESEND_COOLDOWN_MS, RESET_SOURCE_WINDOW_MS,
} from '../utils/auth-reset-limits.js';

test('auth endpoints use only an isolated disposable MongoDB', async (t) => {
  t.beforeEach(clearResetLimits);
  t.after(clearResetLimits);
  process.env.JWT_SECRET = 'isolated-auth-test-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  delete process.env.SMTP_HOST;
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  // No app/server/config imports, environment files, seed data, or external DB URI.
  await mongoose.connect(mongo.getUri('auth_test'));
  await User.init();
  const { default: authRoutes } = await import('../routes/auth-routes.js');
  const app = express();
  // Exercise controller body-shape validation rather than the parser's strict mode.
  app.use(express.json({ strict: false }));
  app.use(cookieParser());
  app.use('/api/auth', authRoutes);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}/api/auth`;
  const emails = [];
  t.mock.method(console, 'log', (...args) => emails.push(args.join(' ')));
  let nextOtp = 7;
  t.mock.method(crypto, 'randomInt', () => nextOtp++);
  const password = 'fixture-password-only';
  const passwordHash = await bcrypt.hash(password, 4);
  let sequence = 0;
  const fixture = async (extra = {}) => {
    sequence += 1;
    return Admin.create({ fullName: 'Auth Fixture', email: `auth${sequence}@guc.edu.eg`, passwordHash, ...extra });
  };
  const request = async (path, body, cookie, headers = {}) => {
    const response = await fetch(`${base}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: response.status, body: await response.json(), headers: response.headers };
  };
  const forgot = (email) => request('/forgot-password', { email });
  const reset = (email, otp, newPassword = 'new-fixture-password') => request('/reset-password', { email, otp, newPassword });
  const login = (email, value = password) => request('/login', { email, password: value });
  const cookieOf = (response) => response.headers.get('set-cookie')?.split(';')[0];
  const stateOf = (actor) => User.findById(actor._id)
    .select('+passwordHash +resetOtp +resetOtpExpiry +resetOtpSentAt +resetOtpAttempts +tokenVersion');
  const otpFor = (email) => {
    const log = emails.findLast((entry) => entry.includes(`To: ${email}\n`));
    const match = log?.match(/reset code is: (\d{6})/);
    assert.ok(match, 'Local email delivery was captured');
    return match[1];
  };
  const issue = async (actor) => {
    const response = await forgot(actor.email);
    assert.equal(response.status, 200);
    assert.equal(response.body.cooldownSeconds, 60);
    assert.deepEqual(Object.keys(response.body).sort(), ['cooldownSeconds', 'message']);
    return otpFor(actor.email);
  };
  const rateResponse = (response) => {
    assert.equal(response.status, 429);
    assert.deepEqual(Object.keys(response.body).sort(), ['message', 'retryAfterSeconds']);
    assert.ok(Number.isInteger(response.body.retryAfterSeconds) && response.body.retryAfterSeconds > 0);
    assert.equal(response.headers.get('retry-after'), String(response.body.retryAfterSeconds));
  };
  const ageCode = async (actor, milliseconds = RESEND_COOLDOWN_MS + 1000) => {
    await User.updateOne({ _id: actor._id }, { $set: { resetOtpSentAt: new Date(Date.now() - milliseconds) } });
    getResetLimit(actor.email).cooldownUntil = Date.now() - 1;
  };

  await t.test('login/logout keep their contract and me stays a self allowlist', async () => {
    const advisor = await Advisor.create({ fullName: 'Fixture Advisor', email: 'fixture-advisor@guc.edu.eg', passwordHash });
    const student = await Student.create({
      fullName: 'Fixture Student', email: 'fixture-student@student.guc.edu.eg', passwordHash,
      studentId: '64-98765', studentType: 'Advising', currentSemester: 3, gpa: 2, advisorId: advisor._id,
      resetOtp: await bcrypt.hash('123456', 4), resetOtpExpiry: new Date(Date.now() + OTP_TTL_MS),
      resetOtpSentAt: new Date(), resetOtpAttempts: 2, walletBalance: 500,
    });
    assert.equal((await login('nobody@guc.edu.eg')).status, 401);
    assert.equal((await login(student.email, 'incorrect')).status, 401);
    const inactive = await fixture({ isActive: false });
    assert.equal((await login(inactive.email)).status, 403);
    const signedIn = await login(`  ${student.email.toUpperCase()}  `);
    assert.equal(signedIn.status, 200);
    assert.equal(signedIn.body.message, 'Logged in');
    assert.equal(signedIn.body.user.role, 'student');
    assert.doesNotMatch(JSON.stringify(signedIn.body), /passwordHash|resetOtp|tokenVersion/);
    const cookie = cookieOf(signedIn);
    const claims = jwt.verify(cookie.slice('token='.length), process.env.JWT_SECRET);
    assert.equal(claims.tokenVersion, 0);
    assert.equal(claims.exp - claims.iat, 86400);
    assert.match(signedIn.headers.get('set-cookie'), /HttpOnly/);
    assert.match(signedIn.headers.get('set-cookie'), /SameSite=Lax/);
    assert.match(signedIn.headers.get('set-cookie'), /Max-Age=86400/);
    const me = await request('/me', undefined, cookie);
    assert.equal(me.status, 200);
    assert.equal(me.body.user.id, String(student._id));
    assert.equal(me.body.user.advisor.id, String(advisor._id));
    assert.doesNotMatch(JSON.stringify(me.body), /passwordHash|resetOtp|tokenVersion|walletBalance|advisorHistory/);
    const loggedOut = await request('/logout', {}, cookie);
    assert.equal(loggedOut.status, 200);
    assert.ok(cookieOf(loggedOut) === 'token=');
    assert.equal((await request('/me')).status, 401);
  });

  // Req 1: staff use @guc.edu.eg; students use @student.guc.edu.eg; other domains are refused
  await t.test('login accepts only GUC staff and student email domains', async () => {
    const staff = await Advisor.create({ fullName: 'Staff Login', email: 'staff.login@guc.edu.eg', passwordHash });
    const learner = await Student.create({
      fullName: 'Learner Login', email: 'learner.login@student.guc.edu.eg', passwordHash,
      studentId: '64-11111', studentType: 'Normal', currentSemester: 3, gpa: 2,
    });
    assert.equal((await login(staff.email)).status, 200);
    assert.equal((await login(learner.email)).status, 200);
    assert.equal((await login('x@example.com')).status, 400);
    assert.equal((await login('staff.login@student.guc.edu.eg')).status, 401);
  });

  await t.test('leading-zero code has a ten-minute expiry, is hashed, and is not returned', async () => {
    const actor = await fixture();
    nextOtp = 7;
    const before = Date.now();
    const otp = await issue(actor);
    assert.ok(otp === '000007', 'The leading zeros are preserved');
    const stored = await stateOf(actor);
    assert.ok(stored.resetOtp !== otp);
    assert.ok(await bcrypt.compare(otp, stored.resetOtp));
    assert.equal(stored.resetOtpAttempts, 0);
    assert.equal(stored.resetOtpExpiry.getTime() - stored.resetOtpSentAt.getTime(), OTP_TTL_MS);
    assert.ok(stored.resetOtpSentAt.getTime() >= before);
    assert.equal((await reset(actor.email, otp, '12345678')).status, 200);
    assert.equal((await login(actor.email, '12345678')).status, 200);
  });

  await t.test('unknown and inactive requests/resets are neutral, including cooldowns and failure caps', async () => {
    const inactive = await fixture({ isActive: false });
    const active = await fixture();
    const unknown = 'unknown-neutral@guc.edu.eg';
    const logCount = emails.length;
    const unknownResponse = await forgot(unknown);
    const inactiveResponse = await forgot(inactive.email);
    const activeResponse = await forgot(active.email);
    assert.deepEqual(unknownResponse.body, activeResponse.body);
    assert.deepEqual(inactiveResponse.body, activeResponse.body);
    assert.equal(unknownResponse.status, 200);
    assert.equal(inactiveResponse.status, 200);
    assert.equal(emails.length, logCount + 1);
    for (const email of [unknown, inactive.email, active.email]) rateResponse(await forgot(email));
    for (let attempt = 1; attempt <= 5; attempt += 1) {
      const responses = await Promise.all([unknown, inactive.email, active.email].map((email) => reset(email, '999999')));
      assert.ok(responses.every((response) => response.status === (attempt < 5 ? 400 : 429)));
      assert.ok(responses.every((response) => response.body.message === responses[0].body.message));
      if (attempt === 5) responses.forEach(rateResponse);
    }
    const untouched = await stateOf(inactive);
    assert.ok(!untouched.resetOtp && !untouched.resetOtpSentAt);
    assert.equal(untouched.tokenVersion, 0);
    assert.ok(await bcrypt.compare(password, untouched.passwordHash));
    assert.equal(await User.countDocuments({ email: unknown }), 0);
  });

  await t.test('concurrent resends have one winner, and the DB cooldown survives a fresh process cache', async () => {
    const actor = await fixture();
    const logCount = emails.length;
    const responses = await Promise.all(Array.from({ length: 8 }, () => forgot(actor.email)));
    assert.equal(responses.filter((response) => response.status === 200).length, 1);
    responses.filter((response) => response.status !== 200).forEach(rateResponse);
    assert.equal(emails.length, logCount + 1);
    const stored = await stateOf(actor);
    getResetLimit(actor.email).cooldownUntil = 0;
    rateResponse(await forgot(actor.email));
    assert.ok((await stateOf(actor)).resetOtp === stored.resetOtp, 'A refused resend cannot overwrite the code');
    await ageCode(actor, RESEND_COOLDOWN_MS - 1500);
    const almost = await forgot(actor.email);
    rateResponse(almost);
    assert.ok(almost.body.retryAfterSeconds <= 2);
    await ageCode(actor);
    const newOtp = await issue(actor);
    assert.ok(await bcrypt.compare(newOtp, (await stateOf(actor)).resetOtp));
    assert.ok((await stateOf(actor)).resetOtp !== stored.resetOtp);
  });

  await t.test('the database allows only one issuance when two workers pass their local cooldown', async (t) => {
    const actor = await fixture();
    const logCount = emails.length;
    let firstEntered;
    let secondEntered;
    let release;
    const firstStarted = new Promise((resolve) => { firstEntered = resolve; });
    const secondStarted = new Promise((resolve) => { secondEntered = resolve; });
    const wait = new Promise((resolve) => { release = resolve; });
    let calls = 0;
    const originalHash = bcrypt.hash;
    t.mock.method(bcrypt, 'hash', async (value, rounds) => {
      if (/^\d{6}$/.test(value)) {
        calls += 1;
        if (calls === 1) firstEntered();
        else secondEntered();
        await wait;
      }
      return originalHash(value, rounds);
    });
    const first = forgot(actor.email);
    await firstStarted;
    // Simulate a second worker with no knowledge of the first worker's reservation.
    getResetLimit(actor.email).cooldownUntil = 0;
    const second = forgot(actor.email);
    await secondStarted;
    release();
    const results = await Promise.all([first, second]);
    assert.equal(results.filter((result) => result.status === 200).length, 1);
    rateResponse(results.find((result) => result.status !== 200));
    assert.equal(emails.length, logCount + 1);
    assert.ok(await bcrypt.compare(otpFor(actor.email), (await stateOf(actor)).resetOtp));
  });

  await t.test('five incorrect attempts cap atomically under concurrency and resend restores eligibility', async () => {
    const actor = await fixture();
    const otp = await issue(actor);
    const before = await stateOf(actor);
    const failures = await Promise.all(Array.from({ length: 12 }, () => reset(actor.email, '999999')));
    assert.equal(failures.filter((response) => response.status === 400).length, 4);
    failures.filter((response) => response.status !== 400).forEach(rateResponse);
    const locked = await stateOf(actor);
    assert.equal(locked.resetOtpAttempts, 5);
    assert.equal(locked.tokenVersion, 0);
    assert.ok(locked.passwordHash === before.passwordHash);
    rateResponse(await reset(actor.email, otp));
    await ageCode(actor);
    const replacement = await issue(actor);
    assert.equal((await stateOf(actor)).resetOtpAttempts, 0);
    assert.equal((await reset(actor.email, otp)).status, 400);
    assert.equal((await reset(actor.email, replacement)).status, 200);
  });

  await t.test('expired and unissued codes cannot change the password', async () => {
    const expired = await fixture();
    const otp = await issue(expired);
    await User.updateOne({ _id: expired._id }, { $set: { resetOtpExpiry: new Date(Date.now() - 1) } });
    const unissued = await fixture();
    const results = await Promise.all([reset(expired.email, otp), reset(unissued.email, otp), reset('missing-expiry@guc.edu.eg', otp)]);
    assert.ok(results.every((response) => response.status === 400));
    assert.deepEqual(results[0].body, results[1].body);
    assert.deepEqual(results[0].body, results[2].body);
    for (const actor of [expired, unissued]) {
      const state = await stateOf(actor);
      assert.equal(state.tokenVersion, 0);
      assert.ok(await bcrypt.compare(password, state.passwordHash));
    }
  });

  await t.test('concurrent consumption has one winner, replay fails, and every old session is revoked', async () => {
    const actor = await fixture();
    // Simulate a shipped document and its one-day tokens, with no migration.
    await User.collection.updateOne({ _id: actor._id }, { $unset: { tokenVersion: 1, resetOtpAttempts: 1 } });
    const legacyCookie = `token=${jwt.sign({ id: actor.id }, process.env.JWT_SECRET, { expiresIn: '1d' })}`;
    assert.equal((await request('/me', undefined, legacyCookie)).status, 200);
    const oldSession = cookieOf(await login(actor.email));
    const anotherSession = cookieOf(await login(actor.email));
    const otp = await issue(actor);
    const outcomes = await Promise.all(Array.from({ length: 8 }, (_, n) => reset(actor.email, otp, `winner-password-${n}`)));
    const winner = outcomes.findIndex((outcome) => outcome.status === 200);
    assert.equal(outcomes.filter((outcome) => outcome.status === 200).length, 1);
    assert.ok(outcomes.filter((outcome) => outcome.status !== 200).every((outcome) => outcome.status === 400));
    assert.ok(cookieOf(outcomes[winner]) === 'token=', 'Reset clears the cookie instead of logging in');
    const consumed = await stateOf(actor);
    assert.equal(consumed.tokenVersion, 1);
    assert.ok(!consumed.resetOtp && !consumed.resetOtpExpiry);
    assert.ok(await bcrypt.compare(`winner-password-${winner}`, consumed.passwordHash));
    assert.equal((await reset(actor.email, otp, 'replayed-password')).status, 400);
    assert.ok((await stateOf(actor)).passwordHash === consumed.passwordHash);
    for (const cookie of [legacyCookie, oldSession, anotherSession]) {
      assert.equal((await request('/me', undefined, cookie)).status, 401);
    }
    assert.equal((await login(actor.email)).status, 401);
    const newSession = await login(actor.email, `winner-password-${winner}`);
    assert.equal(newSession.status, 200);
    assert.equal((await request('/me', undefined, cookieOf(newSession))).status, 200);
    await ageCode(actor);
    const next = await issue(actor);
    assert.equal((await reset(actor.email, next)).status, 200);
    assert.equal((await request('/me', undefined, cookieOf(newSession))).status, 401);
    assert.equal((await stateOf(actor)).tokenVersion, 2);
    assert.equal((await request('/me', undefined, cookieOf(await login(actor.email, 'new-fixture-password')))).status, 200);
  });

  await t.test('a replacement code wins against old valid/invalid verification in flight', async (t) => {
    for (const valid of [true, false]) {
      const actor = await fixture();
      const otp = await issue(actor);
      const oldState = await stateOf(actor);
      await ageCode(actor);
      let entered;
      let release;
      const started = new Promise((resolve) => { entered = resolve; });
      const wait = new Promise((resolve) => { release = resolve; });
      const originalCompare = bcrypt.compare;
      const mock = t.mock.method(bcrypt, 'compare', async (value, hash) => {
        if (hash === oldState.resetOtp) { entered(); await wait; }
        return originalCompare(value, hash);
      });
      const pending = reset(actor.email, valid ? otp : '999999');
      await started;
      const replacement = await issue(actor);
      const replacementState = await stateOf(actor);
      release();
      const stale = await pending;
      mock.mock.restore();
      assert.equal(stale.status, 400);
      const after = await stateOf(actor);
      assert.ok(after.resetOtp === replacementState.resetOtp);
      assert.equal(after.resetOtpAttempts, 0);
      assert.equal(after.tokenVersion, 0);
      assert.ok(after.passwordHash === oldState.passwordHash);
      assert.equal((await reset(actor.email, replacement)).status, 200);
    }
  });

  await t.test('expiry and attempt lock are rechecked after password hashing', async (t) => {
    for (const expire of [true, false]) {
      const actor = await fixture();
      const otp = await issue(actor);
      const before = await stateOf(actor);
      let entered;
      let release;
      const started = new Promise((resolve) => { entered = resolve; });
      const wait = new Promise((resolve) => { release = resolve; });
      const originalHash = bcrypt.hash;
      const mock = t.mock.method(bcrypt, 'hash', async (value, rounds) => {
        if (value === 'delayed-password') { entered(); await wait; }
        return originalHash(value, rounds);
      });
      const pending = reset(actor.email, otp, 'delayed-password');
      await started;
      await User.updateOne({ _id: actor._id }, { $set: expire
        ? { resetOtpExpiry: new Date(Date.now() - 1) } : { resetOtpAttempts: 5 } });
      release();
      const outcome = await pending;
      mock.mock.restore();
      if (expire) assert.equal(outcome.status, 400);
      else rateResponse(outcome);
      const after = await stateOf(actor);
      assert.ok(after.passwordHash === before.passwordHash);
      assert.equal(after.tokenVersion, 0);
    }
  });

  await t.test('a delayed email failure cannot clear a newer code and failure stays neutral', async (t) => {
    const actor = await fixture();
    process.env.SMTP_HOST = 'smtp.invalid';
    let entered;
    let release;
    const started = new Promise((resolve) => { entered = resolve; });
    const wait = new Promise((resolve) => { release = resolve; });
    let sends = 0;
    const delivered = [];
    t.mock.method(nodemailer, 'createTransport', () => ({
      sendMail: async (mail) => {
        sends += 1;
        if (sends === 1) { entered(); await wait; throw new Error('Synthetic delivery failure'); }
        delivered.push(mail);
      },
    }));
    const older = forgot(actor.email);
    await started;
    await ageCode(actor);
    assert.equal((await forgot(actor.email)).status, 200);
    const newer = await stateOf(actor);
    release();
    const failed = await older;
    assert.equal(failed.status, 200);
    assert.deepEqual(failed.body, (await forgot('missing-delivery@guc.edu.eg')).body);
    assert.ok((await stateOf(actor)).resetOtp === newer.resetOtp);
    const replacement = delivered[0].text.match(/reset code is: (\d{6})/)[1];
    assert.equal((await reset(actor.email, replacement)).status, 200);
    const failedActor = await fixture();
    t.mock.method(nodemailer, 'createTransport', () => ({ sendMail: async () => { throw new Error('Synthetic failure'); } }));
    assert.equal((await forgot(failedActor.email)).status, 200);
    assert.ok(!(await stateOf(failedActor)).resetOtp);
    delete process.env.SMTP_HOST;
  });

  await t.test('production without SMTP never prints reset secrets', async () => {
    process.env.NODE_ENV = 'production';
    const actor = await fixture();
    const logCount = emails.length;
    assert.equal((await forgot(actor.email)).status, 200);
    assert.equal(emails.length, logCount);
    assert.ok(!(await stateOf(actor)).resetOtp);
    process.env.NODE_ENV = 'test';
  });

  await t.test('body shapes, domains, lengths and types are validated before account writes', async () => {
    const actor = await fixture();
    const otp = await issue(actor);
    const before = await stateOf(actor);
    for (const body of [null, [], 'text', 42, {}, { email: { $ne: null } }, { email: 'x@example.com' }, { email: 'x'.repeat(255) }]) {
      for (const path of ['/login', '/forgot-password', '/reset-password']) {
        assert.equal((await request(path, body)).status, 400);
      }
    }
    for (const value of [null, [], {}, 123456, '', '12345', '1234567', 'abcdef', '0'.repeat(10000)]) {
      assert.equal((await reset(actor.email, value)).status, 400);
    }
    for (const value of [null, [], {}, 12345678, 'short', 'x'.repeat(1025)]) {
      assert.equal((await reset(actor.email, otp, value)).status, 400);
    }
    for (const value of [null, [], {}, 12345678, '', 'x'.repeat(1025)]) {
      assert.equal((await login(actor.email, value)).status, 400);
    }
    const after = await stateOf(actor);
    assert.ok(after.passwordHash === before.passwordHash && after.resetOtp === before.resetOtp);
    assert.equal(after.resetOtpAttempts, 0);
    assert.equal(after.tokenVersion, 0);
    for (const version of [null, -1, 0.5, '0']) {
      const cookie = `token=${jwt.sign({ id: actor.id, tokenVersion: version }, process.env.JWT_SECRET)}`;
      assert.equal((await request('/me', undefined, cookie)).status, 401);
    }
    const malformedId = `token=${jwt.sign({ id: { $ne: null } }, process.env.JWT_SECRET)}`;
    assert.equal((await request('/me', undefined, malformedId)).status, 401);
    const longActor = await fixture();
    const longOtp = await issue(longActor);
    const longPassword = 'p'.repeat(1024);
    assert.equal((await reset(longActor.email, longOtp, longPassword)).status, 200);
    assert.equal((await login(longActor.email, longPassword)).status, 200);
  });

  await t.test('a full anonymous cache cannot deny a persisted valid code or bypass its attempt cap', async () => {
    const eligible = await fixture();
    const eligibleOtp = await issue(eligible);
    const capped = await fixture();
    const cappedOtp = await issue(capped);
    const before = await stateOf(capped);
    clearResetLimits();
    // Synthetic distributed unknown-address flood; no extra database fixtures.
    for (let n = 0; n < 5000; n += 1) assert.ok(getResetLimit(`flood-${n}@guc.edu.eg`));
    assert.equal(getResetLimit(eligible.email), null);
    assert.equal(getResetLimit(capped.email), null);
    assert.equal((await reset(eligible.email, eligibleOtp)).status, 200);
    assert.equal((await stateOf(eligible)).tokenVersion, 1);
    const failures = await Promise.all(Array.from({ length: 8 }, () => reset(capped.email, '999999')));
    failures.forEach(rateResponse);
    const unknown = await reset('uncached-unknown@guc.edu.eg', '999999');
    rateResponse(unknown);
    assert.ok(failures.every((response) => response.body.message === unknown.body.message));
    const locked = await stateOf(capped);
    assert.equal(locked.resetOtpAttempts, 5);
    assert.equal(locked.tokenVersion, 0);
    assert.ok(locked.passwordHash === before.passwordHash);
    rateResponse(await reset(capped.email, cappedOtp));
    assert.equal((await stateOf(capped)).tokenVersion, 0);
    assert.equal(getResetLimit('uncached-unknown@guc.edu.eg'), null);
  });

  await t.test('IP throttling blocks unknown-address flooding before allocation and ignores spoofed forwarding headers', async (t) => {
    const actor = await fixture();
    const otp = await issue(actor);
    const before = await stateOf(actor);
    clearResetLimits();
    const logCount = emails.length;
    const originalHash = bcrypt.hash;
    let hashes = 0;
    t.mock.method(bcrypt, 'hash', async (...args) => { hashes += 1; return originalHash(...args); });
    // Fresh unknown identities exercise the shared budget without creating accounts.
    for (let n = 0; n < MAX_RESET_SOURCE_REQUESTS; n += 1) {
      const email = `source-flood-${n}@guc.edu.eg`;
      const response = await request(n % 2 ? '/reset-password' : '/forgot-password',
        n % 2 ? { email, otp: '999999', newPassword: 'fixture-password' } : { email }, undefined,
        { 'X-Forwarded-For': `198.51.100.${n + 1}` });
      assert.equal(response.status, n % 2 ? 400 : 200);
    }
    for (const email of ['source-overflow@guc.edu.eg', actor.email]) {
      const refused = await request('/forgot-password', { email }, undefined, { 'X-Forwarded-For': '203.0.113.2' });
      rateResponse(refused);
      assert.equal(refused.body.message, 'Please try again later');
    }
    rateResponse(await reset(actor.email, otp));
    assert.equal(hashes, Math.ceil(MAX_RESET_SOURCE_REQUESTS / 2));
    assert.equal(emails.length, logCount);
    const after = await stateOf(actor);
    assert.ok(after.resetOtp === before.resetOtp && after.passwordHash === before.passwordHash);
    assert.equal(after.resetOtpAttempts, 0);
    // Blocked requests did not allocate these identities. Fill every remaining slot.
    for (let n = MAX_RESET_SOURCE_REQUESTS; n < 5000; n += 1) assert.ok(getResetLimit(`source-flood-${n}@guc.edu.eg`));
    assert.equal(getResetLimit('source-overflow@guc.edu.eg'), null);
    clearResetLimits();
    assert.equal((await reset(actor.email, otp)).status, 200);
  });
});

test('anonymous reset limits have a bounded cache and a ten-minute TTL', (t) => {
  clearResetLimits();
  t.after(clearResetLimits);
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const first = getResetLimit('ttl-fixture@guc.edu.eg');
  first.attempts = 5;
  first.cooldownUntil = Date.now() + RESEND_COOLDOWN_MS;
  assert.ok(getResetLimit('ttl-fixture@guc.edu.eg') === first);
  for (let n = 0; n < 5000; n += 1) getResetLimit(`bounded-${n}@guc.edu.eg`);
  assert.equal(getResetLimit('overflow@guc.edu.eg'), null);
  t.mock.timers.tick(OTP_TTL_MS);
  const expired = getResetLimit('ttl-fixture@guc.edu.eg');
  assert.ok(expired !== first);
  assert.equal(expired.attempts, 0);
  assert.equal(expired.cooldownUntil, 0);
  assert.ok(getResetLimit('overflow@guc.edu.eg'));
});

test('source limits expire, isolate IPs, and stay bounded without global cache lockout', (t) => {
  clearResetLimits();
  t.after(clearResetLimits);
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  for (let n = 0; n < MAX_RESET_SOURCE_REQUESTS; n += 1) assert.equal(checkResetSource('192.0.2.1'), 0);
  assert.equal(checkResetSource('192.0.2.1'), Date.now() + RESET_SOURCE_WINDOW_MS);
  assert.equal(checkResetSource('192.0.2.2'), 0);
  t.mock.timers.tick(RESET_SOURCE_WINDOW_MS - 1);
  assert.equal(checkResetSource('192.0.2.1'), Date.now() + 1);
  t.mock.timers.tick(1);
  assert.equal(checkResetSource('192.0.2.1'), 0);
  for (let n = 0; n < 5000; n += 1) assert.equal(checkResetSource(`synthetic-source-${n}`), 0);
  assert.equal(checkResetSource('fresh-legitimate-source'), 0);
  for (let n = 1; n < MAX_RESET_SOURCE_REQUESTS; n += 1) assert.equal(checkResetSource('fresh-legitimate-source'), 0);
  assert.ok(checkResetSource('fresh-legitimate-source') > Date.now());
  clearResetLimits();
  assert.equal(checkResetSource('fresh-legitimate-source'), 0);
});

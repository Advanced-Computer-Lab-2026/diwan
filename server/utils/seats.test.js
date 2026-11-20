import test from 'node:test';
import assert from 'node:assert/strict';
import Slot from '../models/slot.js';
import { releaseSeats, takeSeats } from './seats.js';

test('legacy multi-group claims compensate a full group and return its id', async (t) => {
  const claims = [];
  const releases = [];
  t.mock.method(Slot, 'findOneAndUpdate', async (filter, update, options) => {
    claims.push(filter._id);
    assert.deepEqual(filter.$expr, { $lt: ['$assignedCount', '$maxCapacity'] });
    assert.deepEqual(update, { $inc: { assignedCount: 1 } });
    assert.equal(options.session, null);
    return filter._id === 'full' ? null : {};
  });
  t.mock.method(Slot, 'updateOne', async (filter, update) => {
    releases.push(filter._id);
    assert.deepEqual(filter.assignedCount, { $gt: 0 });
    assert.deepEqual(update, { $inc: { assignedCount: -1 } });
    return { matchedCount: 1 };
  });
  assert.equal(await takeSeats(['first', 'second', 'full', 'never']), 'full');
  assert.deepEqual(claims, ['first', 'second', 'full']);
  assert.deepEqual(releases, ['first', 'second']);
});

test('legacy releases tolerate missing/empty groups without underflow', async (t) => {
  const calls = [];
  t.mock.method(Slot, 'updateOne', async (filter) => {
    calls.push(filter);
    return { matchedCount: 0 };
  });
  await releaseSeats(['missing', 'empty']);
  assert.deepEqual(calls, ['missing', 'empty'].map((_id) => ({ _id, assignedCount: { $gt: 0 } })));
});

test('strict transactional claims propagate the session and leave rollback to the transaction', async (t) => {
  const session = {};
  const releases = t.mock.method(Slot, 'updateOne');
  t.mock.method(Slot, 'findOneAndUpdate', async (filter, update, options) => {
    assert.equal(options.session, session);
    return filter._id === 'full' ? null : {};
  });
  assert.equal(await takeSeats(['first'], { session, strict: true }), null);
  await assert.rejects(takeSeats(['first', 'full'], { session, strict: true }), { statusCode: 409 });
  assert.equal(releases.mock.callCount(), 0);
});

test('strict releases check the atomic result and require a session before touching any seats', async (t) => {
  const session = {};
  const release = t.mock.method(Slot, 'updateOne', async (filter, update, options) => {
    assert.equal(options.session, session);
    return { matchedCount: 0 };
  });
  const claim = t.mock.method(Slot, 'findOneAndUpdate');
  await assert.rejects(releaseSeats(['first'], { strict: true }), { statusCode: 503 });
  await assert.rejects(takeSeats(['first'], { strict: true }), { statusCode: 503 });
  assert.equal(release.mock.callCount(), 0);
  assert.equal(claim.mock.callCount(), 0);
  await assert.rejects(releaseSeats(['first'], { session, strict: true }), { statusCode: 409 });
});

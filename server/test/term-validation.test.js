import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AcademicTerm from '../models/academic-term.js';
import { createTerm, updateTerm } from '../controllers/term-controller.js';
import errorHandler from '../middleware/error-handler.js';
import { validateTermBody } from '../validators/catalogue-validators.js';

const fields = ['academicYear', 'season', 'termStart', 'termEnd', 'teachingStart', 'teachingEnd', 'advisingDeadline', 'swapDeadline'];
const termBody = (changes = {}) => ({
  academicYear: '2026/2027', season: 'Winter',
  termStart: '2026-11-01', termEnd: '2027-01-31',
  teachingStart: '2026-11-01', teachingEnd: '2027-01-31',
  advisingDeadline: '2026-11-15', swapDeadline: '2026-11-01',
  ...changes,
});
const messages = (result, path) => result.details.filter((detail) => detail.path === path).map((detail) => detail.message);
const assertUnique = (details) => assert.equal(new Set(details.map((detail) => JSON.stringify(detail))).size, details.length);

test('term validation reports every missing field and rejects non-object bodies', () => {
  assert.deepEqual(validateTermBody({}).details.map(({ path }) => path), fields);
  for (const body of [null, undefined, [], 'term']) {
    assert.deepEqual(validateTermBody(body).details, [{ path: '', message: 'Send the term as JSON.' }]);
  }
  const existing = validateTermBody(termBody()).fields;
  assert.deepEqual(validateTermBody({ ignored: true }, { existing }).details, [{ path: '', message: 'Send at least one field to update.' }]);
});

test('all six dates require exact YYYY-MM-DD calendar-day round trips', () => {
  for (const path of fields.slice(2)) {
    for (const value of ['2027-02-30', '2026-02-29', '2026-04-31', '2026-9-01', '2026-11-01T00:00:00Z', ' 2026-11-01 ', '', null, 1]) {
      const result = validateTermBody(termBody({ [path]: value }));
      assert.equal(result.fields[path], undefined, `${path}: ${value}`);
      assert.equal(messages(result, path).length, 1, `${path}: ${value}`);
    }
  }
  const leap = validateTermBody(termBody({
    season: 'Spring', academicYear: '2027/2028',
    termStart: '2028-02-01', termEnd: '2028-06-01',
    teachingStart: '2028-02-01', teachingEnd: '2028-06-01',
    advisingDeadline: '2028-02-29', swapDeadline: '2028-02-29',
  }));
  assert.deepEqual(leap.details, []);
});

test('date order, boundaries, year and deadlines accumulate with multiple reasons on one field', () => {
  const result = validateTermBody(termBody({
    termStart: '2027-04-01', termEnd: '2027-02-01',
    teachingStart: '2027-03-01', teachingEnd: '2027-02-15',
    advisingDeadline: '2027-03-01', swapDeadline: '2027-03-01',
  }));
  assert.deepEqual(result.details, [
    { path: 'termStart', message: 'Winter 2026/2027 must start in 2026.' },
    { path: 'termEnd', message: 'Term end must be after term start.' },
    { path: 'teachingEnd', message: 'Teaching end must be after teaching start.' },
    { path: 'teachingStart', message: 'Teaching start must be on or after term start.' },
    { path: 'teachingEnd', message: 'Teaching end must be on or before term end.' },
    { path: 'advisingDeadline', message: 'The advising deadline must be on or before the term end.' },
    { path: 'swapDeadline', message: 'The swap deadline must be on or before the term end.' },
  ]);
  assert.equal(result.conflictCode, undefined);
  assertUnique(result.details);
});

test('Winter uses the first year; Spring and Summer use the second, independently of consecutive-year validation', () => {
  for (const season of ['Winter', 'Spring', 'Summer']) {
    const expected = season === 'Winter' ? 2026 : 2027;
    const result = validateTermBody(termBody({ season, termStart: '2028-01-01' }));
    assert.deepEqual(messages(result, 'termStart'), [`${season} 2026/2027 must start in ${expected}.`]);
  }
  const result = validateTermBody(termBody({ season: 'Spring', academicYear: '2026/2028', termStart: '2027-01-01' }));
  assert.deepEqual(messages(result, 'academicYear'), ['The second year must be the first year + 1.']);
  assert.deepEqual(messages(result, 'termStart'), ['Spring 2026/2028 must start in 2028.']);
});

test('invalid dates suppress only rules that depend on those dates', () => {
  const result = validateTermBody(termBody({
    termStart: '2027-02-30', teachingStart: 'not-a-date',
    teachingEnd: '2027-02-01', advisingDeadline: '2027-02-01', swapDeadline: '2027-02-01',
  }));
  assert.deepEqual(result.details.map(({ path }) => path), ['termStart', 'teachingStart', 'teachingEnd', 'advisingDeadline', 'swapDeadline']);
  const invalidEnd = validateTermBody(termBody({ termEnd: 'invalid', teachingEnd: '2026-10-01' }));
  assert.deepEqual(invalidEnd.details.map(({ path }) => path), ['termEnd', 'teachingEnd']);
  assert.deepEqual(messages(invalidEnd, 'teachingEnd'), ['Teaching end must be after teaching start.']);
  const invalidDeadline = validateTermBody(termBody({ advisingDeadline: 'invalid', swapDeadline: '2027-02-01' }));
  assert.deepEqual(invalidDeadline.details.map(({ path }) => path), ['advisingDeadline', 'swapDeadline']);
});

test('partial updates merge omitted fields but never fall back for invalid supplied fields', () => {
  const existing = { ...validateTermBody(termBody()).fields, _id: 'edited' };
  const duplicate = { ...existing, _id: 'other' };
  for (const path of ['academicYear', 'season', 'termStart']) {
    for (const value of ['', null, undefined, 'invalid']) {
      const result = validateTermBody({ [path]: value, swapDeadline: '2027-02-01' }, { existing, terms: [existing, duplicate] });
      assert.equal(result.fields[path], undefined);
      assert.equal(messages(result, path).filter((message) => /already exists|must start in/.test(message)).length, 0);
      assert.ok(messages(result, 'swapDeadline').includes('The swap deadline must be on or before the term end.'));
      assert.equal(result.conflictCode, undefined);
    }
  }
  assert.equal(existing.season, 'Winter');
  assert.equal(existing.termStart.toISOString(), '2026-11-01T00:00:00.000Z');
});

test('duplicates name both identity fields, overlaps name both endpoints and all conflicting terms, without repeated reasons', () => {
  const winter = { ...validateTermBody(termBody()).fields, _id: 'winter' };
  const spring = {
    ...winter, _id: 'spring', season: 'Spring',
    termStart: new Date('2027-02-01T00:00:00Z'), termEnd: new Date('2027-05-31T00:00:00Z'),
  };
  const result = validateTermBody(termBody({ termEnd: '2027-06-01' }), { terms: [spring, winter, winter] });
  assert.equal(result.conflictCode, 'TERM_EXISTS');
  assert.deepEqual(messages(result, 'season'), ['Winter 2026/2027 already exists.']);
  assert.deepEqual(messages(result, 'academicYear'), ['Winter 2026/2027 already exists.']);
  for (const path of ['termStart', 'termEnd']) {
    assert.deepEqual(messages(result, path), ['These dates overlap Spring 2026/2027.', 'These dates overlap Winter 2026/2027.']);
  }
  assertUnique(result.details);
  assert.deepEqual(validateTermBody({ swapDeadline: '2026-11-20' }, { existing: winter, terms: [winter] }).details, []);
});

test('Cairo calendar days govern year, boundaries and deadlines without adding deadline lower bounds', () => {
  const existing = validateTermBody(termBody({
    academicYear: '2027/2028', termStart: '2027-01-01', termEnd: '2027-04-01',
    teachingStart: '2027-01-01', teachingEnd: '2027-04-01',
  })).fields;
  existing.termStart = new Date('2026-12-31T22:00:00Z');
  existing.termEnd = new Date('2027-03-31T22:00:00Z');
  const result = validateTermBody({ advisingDeadline: '2027-04-01', swapDeadline: '2026-01-01' }, { existing });
  assert.deepEqual(result.details, []);
});

test('schema date-order guard uses Cairo days and associates teaching-end overflow with teachingEnd', async () => {
  const term = new AcademicTerm({ ...validateTermBody(termBody()).fields, createdBy: new mongoose.Types.ObjectId() });
  term.teachingStart = new Date('2026-10-31T22:00:00Z');
  term.termEnd = new Date('2027-01-30T22:00:00Z');
  await term.validate();
  term.teachingEnd = new Date('2027-02-01T00:00:00Z');
  await assert.rejects(term.validate(), (error) => {
    assert.deepEqual(Object.keys(error.errors), ['teachingEnd']);
    assert.equal(error.errors.teachingEnd.message, 'Teaching end must be on or before term end.');
    return true;
  });
});

test('term create/update error envelopes against an isolated memory database', async (t) => {
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('term_validation_test'));
  await AcademicTerm.init();
  const actorId = new mongoose.Types.ObjectId();
  // Exercise term controllers and the shared error handler without auth or dotenv configuration.
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => { req.user = { _id: actorId }; next(); });
  app.post('/api/terms', createTerm);
  app.patch('/api/terms/:termId', updateTerm);
  app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const send = async (method, path, body) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const winterDates = validateTermBody(termBody()).fields;
  for (const path of fields.slice(2)) winterDates[path] = new Date(`${termBody()[path]}T00:00:00+02:00`);
  const winter = await AcademicTerm.create({ ...winterDates, createdBy: actorId });
  const spring = await AcademicTerm.create({
    ...validateTermBody(termBody({
      season: 'Spring', termStart: '2027-02-01', termEnd: '2027-05-31',
      teachingStart: '2027-02-01', teachingEnd: '2027-05-31',
    })).fields, createdBy: actorId,
  });
  await AcademicTerm.create({
    ...validateTermBody(termBody({
      season: 'Summer', termStart: '2027-06-01', termEnd: '2027-08-31',
      teachingStart: '2027-06-01', teachingEnd: '2027-08-31',
    })).fields, createdBy: actorId,
  });

  await t.test('create returns errors for all eight fields including every overlap and performs no write', async () => {
    const result = await send('POST', '/api/terms', termBody({
      termStart: '2027-01-15', termEnd: '2027-07-31',
      teachingStart: '2027-01-01', teachingEnd: '2027-08-01',
      advisingDeadline: '2027-08-01', swapDeadline: '2027-02-30',
    }));
    assert.equal(result.status, 400);
    assert.equal(result.body.code, 'VALIDATION_ERROR');
    assert.equal(result.body.message, 'Some of the submitted information is invalid.');
    assert.deepEqual(Object.keys(result.body).sort(), ['code', 'details', 'message']);
    assert.deepEqual([...new Set(result.body.details.map(({ path }) => path))].sort(), [...fields].sort());
    assert.equal(messages(result.body, 'termStart').length, 4);
    for (const path of ['termStart', 'termEnd']) {
      assert.deepEqual(messages(result.body, path).filter((message) => message.startsWith('These dates overlap')), [
        'These dates overlap Winter 2026/2027.', 'These dates overlap Spring 2026/2027.', 'These dates overlap Summer 2026/2027.',
      ]);
    }
    assertUnique(result.body.details);
    assert.equal(await AcademicTerm.countDocuments(), 3);
  });

  await t.test('partial update collects all eight fields, excludes itself and leaves stored data unchanged', async () => {
    const before = await AcademicTerm.findById(spring._id).lean();
    const result = await send('PATCH', `/api/terms/${spring._id}`, {
      season: 'Winter', termStart: '2026-12-01', teachingStart: '2026-11-01',
      teachingEnd: '2027-06-01', advisingDeadline: '2027-02-30', swapDeadline: '2027-06-15',
    });
    assert.equal(result.status, 400);
    assert.equal(result.body.code, 'VALIDATION_ERROR');
    assert.deepEqual([...new Set(result.body.details.map(({ path }) => path))].sort(), [...fields].sort());
    assert.deepEqual(messages(result.body, 'termStart'), ['These dates overlap Winter 2026/2027.']);
    assertUnique(result.body.details);
    assert.deepEqual(await AcademicTerm.findById(spring._id).lean(), before);
  });

  await t.test('invalid supplied dates do not use stored dates or hide independently late deadlines', async () => {
    const result = await send('PATCH', `/api/terms/${spring._id}`, {
      termStart: '2027-02-30', teachingStart: 'invalid', advisingDeadline: '2027-06-01', swapDeadline: '2027-06-01',
    });
    assert.equal(result.status, 400);
    assert.deepEqual(result.body.details.map(({ path }) => path), ['termStart', 'teachingStart', 'advisingDeadline', 'swapDeadline']);
    const invalidSeason = await send('PATCH', `/api/terms/${spring._id}`, { season: '', termStart: '2027-01-31' });
    assert.equal(invalidSeason.status, 400);
    assert.deepEqual(messages(invalidSeason.body, 'season'), ['Season must be Winter, Spring or Summer.']);
    assert.deepEqual(messages(invalidSeason.body, 'termStart'), ['These dates overlap Winter 2026/2027.']);
  });

  await t.test('conflict-only responses remain 409 with TERM_EXISTS taking priority over overlaps', async () => {
    const duplicate = await send('POST', '/api/terms', termBody());
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, 'TERM_EXISTS');
    assert.equal(duplicate.body.message, 'Winter 2026/2027 already exists.');
    assert.deepEqual(duplicate.body.details.map(({ path }) => path), ['season', 'academicYear', 'termStart', 'termEnd']);
    const overlap = await send('POST', '/api/terms', termBody({
      academicYear: '2027/2028', termStart: '2027-01-31', termEnd: '2027-08-01',
      teachingStart: '2027-01-31', teachingEnd: '2027-08-01',
    }));
    assert.equal(overlap.status, 409);
    assert.equal(overlap.body.code, 'TERM_OVERLAP');
    assert.equal(overlap.body.details.length, 6);
    assert.ok(messages(overlap.body, 'termStart').includes('These dates overlap Winter 2026/2027.'));
    const laterDuplicate = await send('POST', '/api/terms', termBody({
      season: 'Summer', termStart: '2027-01-31', termEnd: '2027-08-01',
      teachingStart: '2027-01-31', teachingEnd: '2027-08-01',
    }));
    assert.equal(laterDuplicate.status, 409);
    assert.equal(laterDuplicate.body.code, 'TERM_EXISTS');
    assert.equal(laterDuplicate.body.message, 'Summer 2026/2027 already exists.');
    assert.equal(laterDuplicate.body.details.length, 8);
    const updateDuplicate = await send('PATCH', `/api/terms/${spring._id}`, { season: 'Summer' });
    assert.equal(updateDuplicate.status, 409);
    assert.equal(updateDuplicate.body.code, 'TERM_EXISTS');
    assert.deepEqual(updateDuplicate.body.details.map(({ path }) => path), ['season', 'academicYear']);
  });

  await t.test('valid partial updates preserve response fields and allow equal Cairo boundary days', async () => {
    const result = await send('PATCH', `/api/terms/${winter._id}`, {
      termStart: '2026-11-01', teachingEnd: '2027-01-31', advisingDeadline: '2027-01-31', swapDeadline: '2027-01-31',
    });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.data.name, 'Winter 2026/2027');
    for (const path of fields) assert.ok(result.body.data[path]);
    assert.equal(typeof result.body.data.isAdvisingOpen, 'boolean');
    assert.equal(typeof result.body.data.isSwapOpen, 'boolean');
    const late = await send('PATCH', `/api/terms/${winter._id}`, { advisingDeadline: '2027-02-01' });
    assert.equal(late.status, 400);
    assert.deepEqual(late.body.details, [{ path: 'advisingDeadline', message: 'The advising deadline must be on or before the term end.' }]);
  });

  await t.test('empty patches and invalid/missing term IDs retain their public status codes', async () => {
    const empty = await send('PATCH', `/api/terms/${spring._id}`, {});
    assert.equal(empty.status, 400);
    assert.deepEqual(empty.body.details, [{ path: '', message: 'Send at least one field to update.' }]);
    assert.equal((await send('PATCH', '/api/terms/invalid', {})).status, 400);
    assert.equal((await send('PATCH', `/api/terms/${new mongoose.Types.ObjectId()}`, {})).status, 404);
  });

  await t.test('valid create retains 201 and the existing body/response contract', async () => {
    const result = await send('POST', '/api/terms', termBody({
      academicYear: '2027/2028', termStart: '2027-11-01', termEnd: '2028-01-31',
      teachingStart: '2027-11-01', teachingEnd: '2028-01-31', advisingDeadline: '2027-11-15', swapDeadline: '2027-11-01',
    }));
    assert.equal(result.status, 201, JSON.stringify(result.body));
    assert.equal(result.body.data.name, 'Winter 2027/2028');
    assert.equal(await AcademicTerm.countDocuments(), 4);
  });

  await t.test('unique-index errors remain a final 409 guard with both identity fields', async (t) => {
    t.mock.method(AcademicTerm.prototype, 'save', async () => { throw Object.assign(new Error('duplicate key'), { code: 11000 }); });
    const result = await send('POST', '/api/terms', termBody({
      academicYear: '2028/2029', termStart: '2028-11-01', termEnd: '2029-01-31',
      teachingStart: '2028-11-01', teachingEnd: '2029-01-31', advisingDeadline: '2028-11-15', swapDeadline: '2028-11-01',
    }));
    assert.equal(result.status, 409);
    assert.equal(result.body.code, 'TERM_EXISTS');
    assert.deepEqual(result.body.details, ['season', 'academicYear'].map((path) => ({ path, message: 'Winter 2028/2029 already exists.' })));
    assert.equal(await AcademicTerm.countDocuments(), 4);
  });
});

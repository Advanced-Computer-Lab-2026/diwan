import test from 'node:test';
import assert from 'node:assert/strict';
import { financialRecordsCsv, makeReference, matchesFinancialRecordFilters, nextInstallment } from './financial-records.js';

const record = (extra = {}) => ({
  id: 'r1', kind: 'Payment', reference: 'PAY-0000000001', gatewayReference: 'pi_123',
  student: { studentId: '64-12345', fullName: 'Sara Ali' },
  request: { id: '6650aa000000000000000001', courses: [{ code: 'CSEN 401' }, { code: 'CSEN 402' }] },
  amount: 2800, settlementOption: 'Pay Now', method: 'Gateway', installment: null, status: 'Paid',
  date: '2026-11-03T12:00:00.000Z', createdAt: '2026-11-03T12:00:00.000Z', ...extra,
});

test('references use the end of the record id in capitals', () => {
  assert.equal(makeReference('PAY', '6650aa1b2c3d4e5f60718293'), 'PAY-5F60718293');
  assert.equal(makeReference('DEF', '1234567890abcdef'), 'DEF-7890ABCDEF');
});

test('the next installment follows the term order', () => {
  assert.deepEqual(nextInstallment({ season: 'Winter', academicYear: '2026/2027' }), { season: 'Spring', academicYear: '2026/2027' });
  assert.deepEqual(nextInstallment({ season: 'Spring', academicYear: '2026/2027' }), { season: 'Winter', academicYear: '2027/2028' });
  assert.deepEqual(nextInstallment({ season: 'Summer', academicYear: '2026/2027' }), { season: 'Winter', academicYear: '2027/2028' });
});

test('search matches student ID, request ID and both references, ignoring case', () => {
  assert.equal(matchesFinancialRecordFilters(record(), { q: '64-123' }), true);
  assert.equal(matchesFinancialRecordFilters(record(), { q: '6650AA' }), true);
  assert.equal(matchesFinancialRecordFilters(record(), { q: 'pay-0000' }), true);
  assert.equal(matchesFinancialRecordFilters(record(), { q: 'PI_123' }), true);
  assert.equal(matchesFinancialRecordFilters(record(), { q: 'Sara' }), false);
  assert.equal(matchesFinancialRecordFilters(record({ gatewayReference: null }), { q: 'pi_' }), false);
  assert.equal(matchesFinancialRecordFilters(record(), {}), true);
});

test('date filters use Cairo calendar days on the displayed date and include both ends', () => {
  // 23:30 UTC on 2 Nov is already 3 Nov in Cairo
  const late = record({ date: '2026-11-02T23:30:00.000Z', createdAt: '2026-11-01T12:00:00.000Z' });
  assert.equal(matchesFinancialRecordFilters(late, { from: '2026-11-03', to: '2026-11-03' }), true);
  assert.equal(matchesFinancialRecordFilters(late, { to: '2026-11-02' }), false);
  assert.equal(matchesFinancialRecordFilters(late, { from: '2026-11-04' }), false);
});

test('the CSV has a header, one row per record and safe cells', () => {
  const csv = financialRecordsCsv([
    record(),
    record({ reference: 'DEF-0000000002', kind: 'Deferred charge', settlementOption: 'Next Installment', method: null, gatewayReference: null,
      installment: { season: 'Winter', academicYear: '2027/2028' }, status: 'Deferred to Next Installment', student: { studentId: '64-1', fullName: '=HYPERLINK("x")' } }),
  ]);
  const lines = csv.split('\r\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^Reference,Record type,Student ID/);
  assert.equal(lines[1], 'PAY-0000000001,Payment,64-12345,Sara Ali,6650aa000000000000000001,CSEN 401 CSEN 402,2800.00,Pay Now,Gateway,pi_123,,Paid,2026-11-03');
  assert.match(lines[2], /"'=HYPERLINK\(""x""\)"/);
  assert.match(lines[2], /Winter 2027\/2028,Deferred to Next Installment/);
  assert.equal(financialRecordsCsv([]).split('\r\n').length, 1);
});

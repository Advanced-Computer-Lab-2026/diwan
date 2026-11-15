const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' });

// Req 94, 99: a short reference people can read out, e.g. PAY-6F2A91C0D4
export const makeReference = (prefix, id) => `${prefix}-${String(id).slice(-10).toUpperCase()}`;

// Req 92: Winter is followed by Spring of the same academic year; Spring and Summer by the next Winter
export const nextInstallment = ({ season, academicYear }) => {
  if (season === 'Winter') return { season: 'Spring', academicYear };
  const firstYear = Number(academicYear.slice(0, 4)) + 1;
  return { season: 'Winter', academicYear: `${firstYear}/${firstYear + 1}` };
};

// Req 99-100: search by student ID, request ID, transaction or deferred-charge reference; dates are Cairo days
export const matchesFinancialRecordFilters = (record, { q = '', from, to } = {}) => {
  // Use the same date the UI/CSV show (paidAt / confirmedAt), not createdAt
  const day = cairoDay.format(new Date(record.date));
  if (from && day < from) return false;
  if (to && day > to) return false;
  const search = q.trim().toLowerCase();
  if (!search) return true;
  return [record.student.studentId, record.request.id, record.reference, record.gatewayReference]
    .some((value) => value && String(value).toLowerCase().includes(search));
};

// Spreadsheet apps run a cell that starts with = + - @ as a formula, so those are quoted
const csvCell = (value) => {
  const text = value == null ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

const CSV_COLUMNS = [
  ['Reference', (record) => record.reference],
  ['Record type', (record) => record.kind],
  ['Student ID', (record) => record.student.studentId],
  ['Student name', (record) => record.student.fullName],
  ['Request ID', (record) => record.request.id],
  ['Courses', (record) => record.request.courses.map(({ code }) => code).join(' ')],
  ['Amount (EGP)', (record) => record.amount.toFixed(2)],
  ['Settlement option', (record) => record.settlementOption],
  ['Payment method', (record) => record.method ?? ''],
  ['Gateway reference', (record) => record.gatewayReference ?? ''],
  ['Installment', (record) => (record.installment ? `${record.installment.season} ${record.installment.academicYear}` : '')],
  ['Status', (record) => record.status],
  ['Date (Cairo)', (record) => cairoDay.format(new Date(record.date))],
];

// Req 127: the filtered financial records as CSV, one row per record
export const financialRecordsCsv = (records) => [
  CSV_COLUMNS.map(([header]) => header),
  ...records.map((record) => CSV_COLUMNS.map(([, value]) => value(record))),
].map((row) => row.map(csvCell).join(',')).join('\r\n');

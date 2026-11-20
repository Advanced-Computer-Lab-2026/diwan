import { DEFERRED_CHARGE_STATUSES } from '../models/deferred-charge.js';
import { PAYMENT_STATUSES } from '../models/payment.js';
import {
  financialRecordDto,
  findFinancialRecord,
  findFinancialRecords,
  loadScopedRequest,
  requestReversal,
  reverseCharge,
} from '../services/extra-hours-settlement.js';
import AppError from '../utils/app-error.js';
import { financialRecordsCsv, matchesFinancialRecordFilters } from '../utils/financial-records.js';

const PAGE_SIZE = 25;

// Req 100: the settlement option picks the collection; a status only one kind can have skips the other
const collectionFilters = ({ status, settlementOption }) => {
  const byStatus = status ? { status } : {};
  return {
    paymentFilter: settlementOption === 'Next Installment' || (status && !PAYMENT_STATUSES.includes(status)) ? null : byStatus,
    deferredFilter: settlementOption === 'Pay Now' || (status && !DEFERRED_CHARGE_STATUSES.includes(status)) ? null : byStatus,
  };
};

// Req 99-100: search and date filters run on the joined records (one record per settlement attempt)
const loadFilteredRecords = async (query) => (await findFinancialRecords(collectionFilters(query)))
  .map(financialRecordDto)
  .filter((record) => matchesFinancialRecordFilters(record, query));

// Req 98-100
export const listFinancialRecords = async (req, res) => {
  const { page } = req.validated;
  const records = await loadFilteredRecords(req.validated);
  return res.json({ items: records.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: records.length, page, pageSize: PAGE_SIZE });
};

// Req 127: the same filters as the list, every matching record
export const exportFinancialRecords = async (req, res) => {
  const records = await loadFilteredRecords(req.validated);
  res.attachment(`diwan-financial-records-${new Date().toISOString().slice(0, 10)}.csv`);
  return res.type('text/csv').send(financialRecordsCsv(records));
};

// Req 101
export const getFinancialRecord = async (req, res) => {
  const record = await findFinancialRecord(req.validated.id);
  if (!record) throw new AppError(404, 'Financial record not found');
  return res.json({ record: financialRecordDto(record) });
};

// Req 95, 102: the payments and deferred charges of one extra-hours request
export const listRequestFinancialRecords = async (req, res) => {
  await loadScopedRequest(req.user, req.validated.requestId);
  const ofRequest = { requestId: req.validated.requestId };
  const records = await findFinancialRecords({ paymentFilter: ofRequest, deferredFilter: ofRequest });
  return res.json({ items: records.map(financialRecordDto) });
};

// Req 102: the Advisor asks for a paid or deferred charge to be reversed
export const createReversalRequest = async (req, res) => {
  const id = await requestReversal(req.user, req.body.requestId, req.body.note);
  return res.status(201).json({ record: financialRecordDto(await findFinancialRecord(id)) });
};

// Req 102: a Coordinator or Administrator refunds the payment or cancels the deferred charge
export const reverseFinancialRecord = async (req, res) => {
  const id = await reverseCharge(req.user, req.params.id, req.body.responseNote);
  return res.json({ record: financialRecordDto(await findFinancialRecord(id)) });
};

import {
  closeOpenGatewayPayment,
  deferRequest,
  financialRecordDto,
  findFinancialRecord,
  findFinancialRecords,
  loadPayableRequest,
  payFromWallet,
  startGatewayPayment,
  syncGatewayPayment,
} from '../services/extra-hours-settlement.js';
import AppError from '../utils/app-error.js';
import { completeSimulatedSession, getSimulatedSession, isStripeEnabled } from '../utils/payment-gateway.js';

const assertAdvisingStudent = (user) => {
  if (user.studentType !== 'Advising') throw new AppError(403, 'Extra hours are only available to advising students');
};

// Req 94, 97: one of the logged-in student's own payments or deferred charges
const loadOwnRecord = async (user, id) => {
  assertAdvisingStudent(user);
  const record = await findFinancialRecord(id);
  if (!record) throw new AppError(404, 'Payment record not found');
  if (String(record.studentId._id) !== String(user._id)) throw new AppError(403, 'This payment record belongs to another student');
  return record;
};

// Req 97
export const getMyPayments = async (req, res) => {
  assertAdvisingStudent(req.user);
  const own = { studentId: req.user._id };
  const records = await findFinancialRecords({ paymentFilter: own, deferredFilter: own });
  return res.json({ items: records.map(financialRecordDto) });
};

// Req 94: a paid receipt or a deferred-payment confirmation
export const getMyPayment = async (req, res) => {
  const record = await loadOwnRecord(req.user, req.validated.id);
  return res.json({ record: financialRecordDto(record) });
};

// Req 90-93: pay now from the wallet or the gateway, or add the amount to the next installment
export const createPayment = async (req, res) => {
  const { requestId, settlementOption, method } = req.body;
  let payable = await loadPayableRequest(req.user, requestId);
  // Req 93: an earlier gateway checkout left open is closed (or recorded as paid) first
  if (await closeOpenGatewayPayment(payable.request._id)) payable = await loadPayableRequest(req.user, requestId);

  let id;
  let checkoutUrl = null;
  if (settlementOption === 'Next Installment') id = await deferRequest(req.user, payable);
  else if (method === 'Wallet') id = await payFromWallet(req.user, payable);
  else ({ paymentId: id, checkoutUrl } = await startGatewayPayment(req.user, payable));

  return res.status(201).json({ record: financialRecordDto(await findFinancialRecord(id)), checkoutUrl });
};

// Req 91, 93: back from the gateway, record what the gateway says happened
export const confirmPayment = async (req, res) => {
  const record = await loadOwnRecord(req.user, req.validated.id);
  if (record.kind === 'Payment') await syncGatewayPayment(record._id);
  const updated = await findFinancialRecord(record._id);
  if (updated.status === 'Pending') throw new AppError(409, 'The payment is not finished yet. Complete it on the gateway page or cancel it.');
  return res.json({ record: financialRecordDto(updated) });
};

// Req 93: close an unfinished gateway checkout so the student can retry or choose another option
export const cancelPayment = async (req, res) => {
  const record = await loadOwnRecord(req.user, req.validated.id);
  if (record.kind === 'Payment') await syncGatewayPayment(record._id, { cancelIfOpen: true });
  return res.json({ record: financialRecordDto(await findFinancialRecord(record._id)) });
};

// Req 91: the sandbox gateway page, used only when Stripe is not configured
const loadSimulatedSession = (user, sessionId) => {
  const session = isStripeEnabled() ? null : getSimulatedSession(sessionId);
  if (!session || session.studentId !== String(user._id)) throw new AppError(404, 'Payment session not found');
  return session;
};

const sessionDto = ({ id, paymentId, amount, description, status }) => ({ id, paymentId, amount, description, status });

export const getSimulatedGatewaySession = async (req, res) => {
  const session = loadSimulatedSession(req.user, req.validated.sessionId);
  return res.json({ session: sessionDto(session) });
};

export const updateSimulatedGatewaySession = async (req, res) => {
  loadSimulatedSession(req.user, req.params.sessionId);
  const session = completeSimulatedSession(req.params.sessionId, req.body.action);
  if (!session) throw new AppError(409, 'This payment session is already finished');
  return res.json({ session: sessionDto(session) });
};

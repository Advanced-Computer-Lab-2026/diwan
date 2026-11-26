import { ApiError, request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Req 98-100
export function listFinancialRecords(user, filters, options) {
  return request(`/financial-records?${toQuery(filters)}`, options);
}

// Req 101
export function getFinancialRecord(user, recordId, options) {
  return request(`/financial-records/${encodeURIComponent(recordId)}`, options);
}

// Req 95, 102: the payments and deferred charges of one extra-hours request
export function listRequestFinancialRecords(user, requestId, options) {
  return request(`/financial-records/requests/${encodeURIComponent(requestId)}`, options);
}

// Req 102: the Advisor asks for a reversal. body { requestId, note }
export function createReversalRequest(user, body) {
  return request('/financial-records/reversal-requests', { method: 'POST', body });
}

// Req 102: refund the payment or cancel the deferred charge
export function reverseFinancialRecord(user, recordId, body) {
  return request(`/financial-records/${encodeURIComponent(recordId)}/reversal`, { method: 'PATCH', body });
}

// Req 127: downloads the filtered records as a CSV file
export async function exportFinancialRecords(user, filters) {
  // The export is every matching record, so the page number is dropped
  const response = await fetch(`/api/financial-records/export?${toQuery({ ...filters, page: '' })}`, { credentials: 'include' });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status === 401) window.dispatchEvent(new Event('diwan:session-expired'));
    throw new ApiError(data?.message || `Request failed (${response.status}).`, response.status);
  }
  const name = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1] ?? 'diwan-financial-records.csv';
  const url = URL.createObjectURL(await response.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}

export function financialRecordStatus(record) {
  if (!record.canReverse) return record.status;
  return record.kind === 'Payment' ? 'Refund requested' : 'Cancellation requested';
}

export function financialRecordsReturnPath(value) {
  return typeof value === 'string' && value.startsWith('/financial-records?') ? value : '/financial-records';
}

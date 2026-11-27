import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const student = { _id: 'student-id', role: 'student', studentType: 'Advising', studentId: '61-1234', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' };
const coordinator = { _id: 'coordinator-id', role: 'coordinator', fullName: 'Tarek Hosny', email: 'tarek.hosny@guc.edu.eg' };
const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true };

const course = { id: 'course-1', code: 'CSEN 401', name: 'Programming Lab', creditHours: 2, isRepeated: false, pricePerHour: 800, subtotal: 1600 };
const approved = {
  id: 'request-1', status: 'Approved', note: '', responseNote: 'Confirmed.', decidedBy: 'Tarek Hosny', decidedAt: '2026-11-02T10:00:00.000Z',
  settlementOption: null, settlementStatus: 'Awaiting Payment Choice',
  student: { studentId: '61-1234', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' },
  term: { season: 'Spring', academicYear: '2026/2027' },
  requestedBy: { id: 'advisor-id', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' },
  courses: [course], totalHours: 2, totalCost: 1600,
  eligibility: { isProbation: false, standardAllowance: 28, graduatingWithinYear: false, maximumHours: 31 },
  history: [{ status: 'Approved', actor: 'Tarek Hosny', note: 'Confirmed.', at: '2026-11-02T10:00:00.000Z' }],
  createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-02T10:00:00.000Z',
};
const record = (fields = {}) => ({
  id: 'payment-1', kind: 'Payment', reference: 'PAY-00000000A1', gatewayReference: null,
  student: approved.student,
  request: { id: 'request-1', term: approved.term, courses: [course], totalHours: 2, settlementStatus: 'Paid' },
  amount: 1600, settlementOption: 'Pay Now', method: 'Wallet', installment: null, status: 'Paid',
  date: '2026-11-03T10:00:00.000Z', reversal: null, canReverse: false,
  createdAt: '2026-11-03T10:00:00.000Z', updatedAt: '2026-11-03T10:00:00.000Z', ...fields,
});
const deferred = record({
  id: 'deferred-1', kind: 'Deferred charge', reference: 'DEF-00000000B2', settlementOption: 'Next Installment', method: null,
  installment: { season: 'Winter', academicYear: '2027/2028' }, status: 'Deferred to Next Installment',
});
const page = (items) => ({ items, total: items.length, page: 1, pageSize: 25 });

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// routes: { 'GET /api/...': (options) => response(...) }
function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => {
  const router = createMemoryRouter([{ path: '*', element: <AuthProvider><App /></AuthProvider> }], { initialEntries: [path] });
  return render(<RouterProvider router={router} />);
};

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 88, 90-94, 97
describe('extra-hours payments', () => {
  it('pays an approved request from the wallet after confirmation and shows the receipt', async () => {
    const fetch = mockApi(student, {
      'GET /api/extra-hours-requests/me': () => response({ items: [approved] }),
      'GET /api/wallet': () => response({ balance: 5000, transactions: [] }),
      'POST /api/payments/me': () => response({ record: record(), checkoutUrl: null }, 201),
      'GET /api/payments/me/payment-1': () => response({ record: record() }),
    });
    mount('/my-extra-hours-requests/request-1/payment');
    expect(await screen.findByRole('heading', { name: 'Settle extra hours' })).toBeInTheDocument();
    expect((await screen.findAllByText('EGP 1,600.00')).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText(/Pay now from my wallet/));
    fireEvent.click(screen.getByRole('button', { name: 'Continue to payment' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Pay from wallet' }));
    expect(await screen.findByRole('heading', { name: 'Payment receipt' })).toBeInTheDocument();
    expect(screen.getByText(/You paid EGP 1,600.00 from your wallet/)).toBeInTheDocument();
    expect(screen.getByText('PAY-00000000A1')).toBeInTheDocument();
    const [, options] = fetch.mock.calls.find(([path, init]) => path === '/api/payments/me' && init?.method === 'POST');
    expect(JSON.parse(options.body)).toEqual({ requestId: 'request-1', settlementOption: 'Pay Now', method: 'Wallet' });
  });

  it('does not offer the wallet when the balance is too low', async () => {
    mockApi(student, {
      'GET /api/extra-hours-requests/me': () => response({ items: [approved] }),
      'GET /api/wallet': () => response({ balance: 100, transactions: [] }),
    });
    mount('/my-extra-hours-requests/request-1/payment');
    expect(await screen.findByLabelText(/Pay now from my wallet/)).toBeDisabled();
    expect(screen.getByLabelText(/Add it to my next installment/)).toBeEnabled();
  });

  it('labels a deferral as a confirmation, never as a paid receipt', async () => {
    mockApi(student, { 'GET /api/payments/me/deferred-1': () => response({ record: deferred }) });
    mount('/my-payments/deferred-1');
    expect(await screen.findByRole('heading', { name: 'Deferred-payment confirmation' })).toBeInTheDocument();
    expect(screen.queryByText('Payment receipt')).not.toBeInTheDocument();
    expect(screen.getByText('Winter 2027/2028 installment')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download PDF' })).toBeInTheDocument();
  });

  it('records the gateway result when the student returns from it', async () => {
    const fetch = mockApi(student, {
      'PATCH /api/payments/me/payment-1/confirm': () => response({ record: record({ method: 'Gateway', gatewayReference: 'SIM-1A2B3C4D' }) }),
      'GET /api/payments/me/payment-1': () => response({ record: record({ method: 'Gateway', gatewayReference: 'SIM-1A2B3C4D' }) }),
    });
    mount('/my-payments/payment-1?return=done');
    expect(await screen.findByText('Your payment succeeded. Your extra hours are now active.')).toBeInTheDocument();
    expect(await screen.findByText('SIM-1A2B3C4D')).toBeInTheDocument();
    expect(fetch.mock.calls.filter(([path]) => path === '/api/payments/me/payment-1/confirm')).toHaveLength(1);
  });

  it('offers a retry after a failed gateway payment', async () => {
    mockApi(student, {
      'GET /api/payments/me/payment-1': () => response({ record: record({ method: 'Gateway', status: 'Failed', request: { ...record().request, settlementStatus: 'Failed' } }) }),
    });
    mount('/my-payments/payment-1');
    expect(await screen.findByRole('link', { name: 'Retry payment' })).toHaveAttribute('href', '/my-extra-hours-requests/request-1/payment');
  });

  it('opens payment history from the wallet balance and returns to the wallet', async () => {
    mockApi(student, {
      'GET /api/wallet': () => response({ balance: 1200, transactions: [] }),
      'GET /api/payments/me': () => response({ items: [] }),
      'GET /api/extra-hours-requests/me': () => response({ items: [] }),
    });
    mount('/wallet');
    fireEvent.click(await screen.findByRole('link', { name: 'View payments' }));
    expect(await screen.findByRole('heading', { name: 'My payments' })).toBeVisible();
    fireEvent.click(within(screen.getByRole('main')).getByRole('link', { name: 'My wallet' }));
    expect(await screen.findByText('EGP 1,200.00')).toBeVisible();
  });

  it('lists the payment history and what still waits for a choice', async () => {
    mockApi(student, {
      'GET /api/payments/me': () => response({ items: [record(), deferred] }),
      'GET /api/extra-hours-requests/me': () => response({ items: [{ ...approved, id: 'request-2' }] }),
    });
    mount('/my-payments');
    expect(await screen.findByText('PAY-00000000A1')).toBeInTheDocument();
    expect(screen.getByText('DEF-00000000B2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Choose how to pay for CSEN 401/ })).toHaveAttribute('href', '/my-extra-hours-requests/request-2/payment');
  });

  it('links the approved request to its payment page', async () => {
    mockApi(student, { 'GET /api/extra-hours-requests/me': () => response({ items: [approved] }) });
    mount('/my-extra-hours-requests/request-1');
    expect(await screen.findByRole('link', { name: 'Choose how to pay' })).toHaveAttribute('href', '/my-extra-hours-requests/request-1/payment');
  });
});

// Req 98-102, 127
describe('extra-hours financial records', () => {
  it('lists records and sends the filters to the server', async () => {
    const fetch = mockApi(coordinator, {
      'GET /api/financial-records?page=1': () => response(page([record({ canReverse: true }), deferred])),
      'GET /api/financial-records?settlementOption=Next+Installment&page=1': () => response(page([deferred])),
    });
    mount('/financial-records');
    expect(await screen.findByText('PAY-00000000A1')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Refund requested')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).queryByText('Paid')).not.toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Deferred to Next Installment')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Financial record pages' }).compareDocumentPosition(screen.getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Settlement option'), { target: { value: 'Next Installment' } });
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/financial-records?settlementOption=Next+Installment&page=1', expect.anything()));
  });

  it('hides request information for an ordinary paid record and keeps the filtered return path', async () => {
    mockApi(coordinator, { 'GET /api/financial-records/payment-1': () => response({ record: record() }) });
    const returnTo = '/financial-records?status=Paid&page=2';
    mount(`/financial-records/payment-1?${new URLSearchParams({ returnTo })}`);
    expect(await screen.findByText('Paid')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Request info' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to financial records' })).toHaveAttribute('href', returnTo);
  });

  it('pages through filtered financial records and returns from the detail to the same page', async () => {
    mockApi(coordinator, {
      'GET /api/financial-records?status=Paid&page=1': () => response({ items: [record()], total: 26, page: 1, pageSize: 25 }),
      'GET /api/financial-records?status=Paid&page=2': () => response({ items: [record({ id: 'payment-2', reference: 'PAY-2' })], total: 26, page: 2, pageSize: 25 }),
      'GET /api/financial-records/payment-2': () => response({ record: record({ id: 'payment-2', reference: 'PAY-2' }) }),
    });
    mount('/financial-records?status=Paid');
    fireEvent.click(await screen.findByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('Page 2 of 2')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
    fireEvent.click(screen.getByRole('link', { name: 'Open PAY-2 for Sara Ali' }));
    await screen.findByRole('heading', { name: 'PAY-2 for Sara Ali' });
    fireEvent.click(screen.getByRole('link', { name: 'Back to financial records' }));
    expect(await screen.findByText('Page 2 of 2')).toBeVisible();
    expect(screen.getByLabelText('Status')).toHaveValue('Paid');
    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(await screen.findByText('Page 1 of 2')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();
  });

  it('recovers a bookmarked financial results page after the number of matching records falls', async () => {
    mockApi(coordinator, {
      'GET /api/financial-records?status=Paid&page=3': () => response({ items: [], total: 26, pageSize: 25, page: 3 }),
      'GET /api/financial-records?status=Paid&page=2': () => response({ items: [record()], total: 26, pageSize: 25, page: 2 }),
    });
    mount('/financial-records?status=Paid&page=3');
    expect(await screen.findByText('PAY-00000000A1')).toBeVisible();
    expect(screen.getByText('Page 2 of 2')).toBeVisible();
    expect(screen.getByLabelText('Status')).toHaveValue('Paid');
  });

  it('refunds a charge whose cancellation was requested, after confirmation', async () => {
    const requested = record({ canReverse: true, reversal: { requestedBy: 'Rania Fouad', requestedAt: '2026-11-04T10:00:00.000Z', note: 'Dropped.', decidedBy: null, decidedAt: null, responseNote: '' } });
    const fetch = mockApi(coordinator, {
      'GET /api/financial-records/payment-1': () => response({ record: requested }),
      'PATCH /api/financial-records/payment-1/reversal': () => response({ record: { ...requested, status: 'Refunded', canReverse: false } }),
    });
    mount('/financial-records/payment-1');
    await screen.findByRole('heading', { name: 'Request info' });
    expect(screen.getByText('Refund requested')).toBeInTheDocument();
    expect(screen.queryByText('Paid')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Refund payment' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Refund payment' }).at(-1));
    expect(await screen.findByText(/was refunded to the student's wallet/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/financial-records/payment-1/reversal', expect.objectContaining({ method: 'PATCH' }));
  });

  it('lets the Advisor ask for a cancellation from the request page', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/extra-hours-requests/request-1': () => response({ request: { ...approved, settlementStatus: 'Paid', settlementOption: 'Pay Now' } }),
      'GET /api/financial-records/requests/request-1': () => response({ items: [record()] }),
      'POST /api/financial-records/reversal-requests': () => response({ record: record({ reversal: { requestedBy: 'Rania Fouad' } }) }, 201),
    });
    mount('/extra-hours-requests/request-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Request cancellation' }));
    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'The student dropped the course.' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Request cancellation' }).at(-1));
    expect(await screen.findByText(/The cancellation was requested/)).toBeInTheDocument();
    const [, options] = fetch.mock.calls.find(([path]) => path === '/api/financial-records/reversal-requests');
    expect(JSON.parse(options.body)).toEqual({ requestId: 'request-1', note: 'The student dropped the course.' });
  });

  it('denies students the financial records', async () => {
    mockApi(student);
    mount('/financial-records');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });
});

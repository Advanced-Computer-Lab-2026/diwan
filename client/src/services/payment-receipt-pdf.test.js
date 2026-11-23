import { describe, expect, it } from 'vitest';
import { receiptRows, receiptTitle, reversalNote } from './payment-receipt-pdf.js';

const paid = {
  kind: 'Payment',
  status: 'Paid',
  amount: 1600,
  method: 'Wallet',
  reference: 'PAY-1',
  gatewayReference: null,
  date: '2026-01-15T10:00:00.000Z',
  student: { fullName: 'Sara Ali', studentId: '64-12345' },
  request: {
    totalHours: 2,
    term: { season: 'Spring', academicYear: '2025/2026' },
    courses: [{ code: 'CSEN 401', name: 'Computer Architecture', creditHours: 2, pricePerHour: 800, subtotal: 1600 }],
  },
};

const deferred = {
  ...paid,
  kind: 'Deferred charge',
  status: 'Deferred to Next Installment',
  method: null,
  reference: 'DEF-1',
  installment: { season: 'Fall', academicYear: '2026/2027' },
};

describe('payment receipt PDF helpers', () => {
  it('labels a deferral as a confirmation, never as a paid receipt', () => {
    expect(receiptTitle(paid)).toBe('Payment receipt');
    expect(receiptTitle(deferred)).toBe('Deferred-payment confirmation');
    expect(receiptTitle(deferred)).not.toMatch(/receipt/i);
  });

  it('includes method and transaction reference on a paid receipt', () => {
    const rows = Object.fromEntries(receiptRows(paid));
    expect(rows['Payment method']).toBe('Wallet');
    expect(rows['Transaction reference']).toBe('PAY-1');
    expect(rows['Amount paid']).toBe('EGP 1,600.00');
  });

  it('includes installment, amount due and confirmation date on a deferral', () => {
    const rows = Object.fromEntries(receiptRows(deferred));
    expect(rows['Related installment']).toBe('Fall 2026/2027 installment');
    expect(rows['Amount due']).toBe('EGP 1,600.00');
    expect(rows['Confirmation date']).toBeTruthy();
    expect(rows['Deferred-charge reference']).toBe('DEF-1');
  });

  it('describes a refunded or cancelled charge the same way as the payment page', () => {
    expect(reversalNote({
      ...paid,
      status: 'Refunded',
      reversal: { decidedAt: '2026-02-01T10:00:00.000Z', decidedBy: 'Coord One', responseNote: 'Refunded to the wallet.' },
    })).toBe('Refunded to your wallet by Coord One. Refunded to the wallet.');

    expect(reversalNote({
      ...deferred,
      status: 'Cancelled',
      reversal: { decidedAt: '2026-02-01T10:00:00.000Z', decidedBy: 'Coord One', responseNote: 'Removed from the next installment.' },
    })).toBe('Cancelled by Coord One. Removed from the next installment.');

    expect(reversalNote({
      ...paid,
      reversal: { note: 'The student dropped the course.' },
    })).toBe('Your Advisor asked for this charge to be cancelled: The student dropped the course.');

    expect(reversalNote(paid)).toBeNull();
  });
});

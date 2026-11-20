import { formatCreditHours, formatDateTime, formatEgp } from '../utils/format.js';

// Req 94: a paid receipt shows the method and transaction reference; a deferral is a confirmation, never a receipt
export const receiptTitle = (record) => (record.kind === 'Deferred charge' ? 'Deferred-payment confirmation' : 'Payment receipt');

export const receiptRows = (record) => [
  ['Student', `${record.student.fullName} (${record.student.studentId})`],
  ['Term', `${record.request.term.season} ${record.request.term.academicYear}`],
  ['Courses', record.request.courses.map(({ code }) => code).join(', ')],
  ['Extra hours', formatCreditHours(record.request.totalHours)],
  ...(record.kind === 'Deferred charge'
    ? [
      ['Related installment', `${record.installment.season} ${record.installment.academicYear} installment`],
      ['Amount due', formatEgp(record.amount)],
      ['Confirmation date', formatDateTime(record.date)],
      ['Deferred-charge reference', record.reference],
    ]
    : [
      ['Amount paid', formatEgp(record.amount)],
      ['Payment method', record.method === 'Wallet' ? 'Wallet' : 'Payment gateway (sandbox)'],
      ['Transaction reference', record.reference],
      ...(record.gatewayReference ? [['Gateway reference', record.gatewayReference]] : []),
      ['Payment date', formatDateTime(record.date)],
    ]),
  ['Status', record.status],
];

export async function downloadPaymentReceipt(record) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const navy = [24, 43, 67];
  const teal = [22, 104, 110];
  const warmWhite = [249, 248, 244];
  const margin = 16;
  const title = receiptTitle(record);

  doc.setProperties({ title: `Diwan ${title.toLowerCase()} | ${record.reference}`, subject: title, author: 'Diwan', creator: 'Diwan' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...teal);
  doc.setFontSize(10);
  doc.text('DIWAN / EXTRA HOURS', margin, 18);
  doc.setTextColor(...navy);
  doc.setFontSize(21);
  doc.text(title, margin, 30);
  autoTable(doc, {
    startY: 42,
    margin: { left: margin, right: margin },
    theme: 'plain',
    body: receiptRows(record),
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 2.5, textColor: navy, fillColor: warmWhite, overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold' } },
  });
  if (record.kind === 'Deferred charge') {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('This confirms an amount added to your next installment. It is not a receipt: nothing has been paid yet.', margin, doc.lastAutoTable.finalY + 10);
  }
  doc.save(`diwan-${record.kind === 'Deferred charge' ? 'deferral' : 'receipt'}-${record.reference}.pdf`);
}

import { formatCreditHours, formatDateTime, formatEgp } from '../utils/format.js';

// Req 94: a paid receipt shows the method and transaction reference; a deferral is a confirmation, never a receipt
export const receiptTitle = (record) => (record.kind === 'Deferred charge' ? 'Deferred-payment confirmation' : 'Payment receipt');

export const reversalNote = (record) => {
  const reversal = record?.reversal;
  if (!reversal) return null;
  if (reversal.decidedAt) {
    return record.status === 'Refunded'
      ? `Refunded to your wallet by ${reversal.decidedBy}. ${reversal.responseNote ?? ''}`.trim()
      : `Cancelled by ${reversal.decidedBy}. ${reversal.responseNote ?? ''}`.trim();
  }
  if (reversal.note) return `Your Advisor asked for this charge to be cancelled: ${reversal.note}`;
  return null;
};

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
  const muted = [92, 105, 119];
  const margin = 16;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const title = receiptTitle(record);
  const note = reversalNote(record);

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
    margin: { top: 28, bottom: 22, left: margin, right: margin },
    theme: 'plain',
    body: receiptRows(record),
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 2.5, textColor: navy, fillColor: warmWhite, overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold' } },
  });

  let nextY = doc.lastAutoTable.finalY + 8;
  if (note) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...muted);
    doc.text(note, margin, nextY, { maxWidth: pageWidth - margin * 2 });
    nextY += 12;
  }

  autoTable(doc, {
    startY: nextY,
    margin: { top: 28, bottom: 22, left: margin, right: margin },
    theme: 'striped',
    head: [['Code', 'Course', 'Credit hours', 'Price per hour', 'Subtotal']],
    body: record.request.courses.map((course) => [
      course.code,
      course.name,
      String(course.creditHours),
      formatEgp(course.pricePerHour),
      formatEgp(course.subtotal),
    ]),
    foot: [['', '', '', 'Total', formatEgp(record.amount)]],
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.5, textColor: navy, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: teal, textColor: [255, 255, 255] },
    footStyles: { fillColor: warmWhite, textColor: navy, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: warmWhite },
    rowPageBreak: 'avoid',
  });

  if (record.kind === 'Deferred charge') {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...navy);
    doc.text(
      'This confirms an amount added to your next installment. It is not a receipt: nothing has been paid yet.',
      margin,
      doc.lastAutoTable.finalY + 10,
      { maxWidth: pageWidth - margin * 2 },
    );
  }

  const pageCount = doc.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    if (page > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...teal);
      doc.text('DIWAN / EXTRA HOURS', margin, 14);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...navy);
      doc.setFontSize(9);
      doc.text(`${title} | ${record.reference}`, margin, 20);
    }
    doc.setDrawColor(...teal);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 9, { align: 'right' });
  }

  doc.save(`diwan-${record.kind === 'Deferred charge' ? 'deferral' : 'receipt'}-${record.reference}.pdf`);
}

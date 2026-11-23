import { DAYS, PERIODS, periodOf } from '../components/weekly-grid.jsx';

// Req 49: the processed schedule as an A4 landscape PDF with the weekly timetable and the registered courses
export async function createSchedulePdf(view) {
  if (!view?.canDownload) throw new Error('Only a processed schedule can be downloaded.');

  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const navy = [24, 43, 67];
  const teal = [22, 104, 110];
  const warmWhite = [249, 248, 244];
  const muted = [92, 105, 119];
  const margin = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const { student, term } = view;
  const termName = `${term.season} ${term.academicYear}`;

  doc.setProperties({ title: `Diwan schedule | ${student.fullName} | ${termName}`, author: 'Diwan', creator: 'Diwan' });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...teal);
  doc.setFontSize(10);
  doc.text('DIWAN / WEEKLY SCHEDULE', margin, 16);
  doc.setTextColor(...navy);
  doc.setFontSize(19);
  doc.text(`${student.fullName} (${student.studentId})`, margin, 26);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`${termName} | ${student.major ?? 'No major'}, semester ${student.currentSemester} | ${view.status}`, margin, 33);

  const cell = (day, period) => view.calendar
    .filter((entry) => entry.day === day && periodOf(entry.startTime) === period)
    .map((entry) => `${entry.code} ${entry.type} ${entry.groupNumber}\n${entry.room}`)
    .join('\n');

  autoTable(doc, {
    startY: 39,
    margin: { top: 28, bottom: 20, left: margin, right: margin },
    theme: 'grid',
    head: [['Day', ...PERIODS.map((period) => `${period.label} ${period.start}-${period.end}`)]],
    body: DAYS.map((day) => [
      view.daysOff.includes(day) ? `${day}\nDay off` : day,
      ...PERIODS.map((period) => cell(day, period)),
    ]),
    styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, textColor: navy, valign: 'top' },
    headStyles: { fillColor: navy, textColor: [255, 255, 255] },
    columnStyles: { 0: { cellWidth: 26, fontStyle: 'bold', fillColor: warmWhite } },
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 8,
    margin: { top: 28, bottom: 20, left: margin, right: margin },
    theme: 'striped',
    head: [['Course code', 'Course name', 'Credit hours', 'Groups']],
    body: view.courses.map((course) => [
      course.code,
      course.name,
      String(course.creditHours),
      course.groups.map((group) => `${group.type} ${group.groupNumber}`).join(', '),
    ]),
    foot: [['', 'Total registered credit hours', String(view.totalCreditHours), '']],
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.5, textColor: navy },
    headStyles: { fillColor: teal, textColor: [255, 255, 255] },
    footStyles: { fillColor: warmWhite, textColor: navy, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: warmWhite },
    rowPageBreak: 'avoid',
  });

  const pageCount = doc.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    if (page > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...teal);
      doc.text('DIWAN / WEEKLY SCHEDULE', margin, 14);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...navy);
      doc.setFontSize(9);
      doc.text(`Student ID: ${student.studentId} | ${termName}`, margin, 20);
    }
    doc.setDrawColor(...teal);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 9, { align: 'right' });
  }

  return doc;
}

export async function downloadSchedule(view) {
  const doc = await createSchedulePdf(view);
  doc.save(`diwan-schedule-${view.student.studentId}-${view.term.season}-${view.term.academicYear.replace('/', '-')}.pdf`);
}

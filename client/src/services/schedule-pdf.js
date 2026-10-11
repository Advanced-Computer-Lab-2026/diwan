import { DAYS, PERIODS } from '../components/weekly-grid.jsx';

// Same rule as the on-screen grid: a session sits in the period it starts in
const periodOf = (time) => PERIODS.find((period) => period.start <= time && time < period.end) ?? PERIODS.at(-1);

// Req 49: the processed schedule as an A4 landscape PDF with the weekly timetable and the registered courses
export async function createSchedulePdf(view) {
  if (!view?.canDownload) throw new Error('Only a processed schedule can be downloaded.');

  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const navy = [24, 43, 67];
  const teal = [22, 104, 110];
  const warmWhite = [249, 248, 244];
  const margin = 14;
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
    margin: { left: margin, right: margin },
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
    margin: { left: margin, right: margin },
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

  return doc;
}

export async function downloadSchedule(view) {
  const doc = await createSchedulePdf(view);
  doc.save(`diwan-schedule-${view.student.studentId}-${view.term.season}-${view.term.academicYear.replace('/', '-')}.pdf`);
}

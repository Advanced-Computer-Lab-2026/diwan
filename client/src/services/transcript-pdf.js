export async function createTranscriptPdf(transcript) {
  const student = transcript?.student;
  if (
    !student
    || !['fullName', 'studentId', 'email'].every((key) => typeof student[key] === 'string' && student[key].trim())
    || !/^[a-z0-9-]+$/i.test(student.studentId)
    || typeof transcript.academicYear !== 'string'
    || !/^\d{4}\/\d{4}$/.test(transcript.academicYear)
    || !Array.isArray(transcript.terms)
    || !transcript.terms.every((term) => (
      term && typeof term.name === 'string' && term.name.trim() && Array.isArray(term.courses)
      && term.courses.every((course) => (
        course && typeof course.code === 'string' && typeof course.name === 'string'
        && Number.isFinite(course.creditHours) && course.creditHours >= 0
      ))
    ))
  ) {
    throw new Error('A valid student, academic year and course results are required to create a transcript PDF.');
  }

  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const navy = [24, 43, 67];
  const teal = [22, 104, 110];
  const warmWhite = [249, 248, 244];
  const muted = [92, 105, 119];
  const margin = 16;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const tableWidth = pageWidth - margin * 2;

  doc.setProperties({
    title: `Diwan transcript | ${student.fullName} | ${transcript.academicYear}`,
    subject: 'Academic transcript',
    author: 'Diwan',
    creator: 'Diwan',
  });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...teal);
  doc.setFontSize(10);
  doc.text('DIWAN / ACADEMIC RECORDS', margin, 18);
  doc.setTextColor(...navy);
  doc.setFontSize(21);
  doc.text('Academic transcript', margin, 30);

  autoTable(doc, {
    startY: 44,
    margin: { top: 34, bottom: 25, left: margin, right: margin },
    theme: 'plain',
    body: [
      ['Student name', student.fullName],
      ['Student ID', student.studentId],
      ['Academic year', transcript.academicYear],
      ['GUC email', student.email],
      ['Major', student.major?.trim() || 'Undeclared'],
    ],
    styles: { font: 'helvetica', fontSize: 10, cellPadding: 2.5, textColor: navy, fillColor: warmWhite, overflow: 'linebreak' },
    columnStyles: { 0: { cellWidth: 36, fontStyle: 'bold' }, 1: { cellWidth: tableWidth - 36 } },
    rowPageBreak: 'avoid',
  });

  let nextY = doc.lastAutoTable.finalY + 10;
  for (const term of transcript.terms) {
    // Keeping the term name inside the table header repeats it across page breaks.
    const foot = [];
    if (term.gpa !== undefined) {
      foot.push([{ content: 'Semester GPA', colSpan: 4, styles: { halign: 'right' } }, { content: String(term.gpa), colSpan: 2 }]);
    }
    if (term.hoursPassed !== undefined) {
      foot.push([{ content: 'Hours passed', colSpan: 4, styles: { halign: 'right' } }, { content: String(term.hoursPassed), colSpan: 2 }]);
    }
    autoTable(doc, {
      startY: nextY,
      margin: { top: 34, bottom: 25, left: margin, right: margin },
      theme: 'striped',
      head: [
        [{ content: term.name, colSpan: 6, styles: { fillColor: teal, fontSize: 11, cellPadding: 3 } }],
        ['Course code', 'Course name', 'Credit hours', 'Grade', 'Numeric grade', 'Result'],
      ],
      body: term.courses.length
        ? term.courses.map((course) => [
          course.code, course.name, String(course.creditHours),
          String(course.grade ?? 'Not recorded'),
          String(course.numericGrade ?? '–'),
          String(course.result ?? 'Not recorded'),
        ])
        : [[{ content: 'No course results recorded for this term.', colSpan: 6 }]],
      ...(foot.length > 0 && { foot, showFoot: 'lastPage' }),
      footStyles: { fillColor: warmWhite, textColor: navy, fontStyle: 'bold' },
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.5, textColor: navy, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: navy, textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: warmWhite },
      columnStyles: {
        0: { cellWidth: 26 },
        1: { cellWidth: tableWidth - 118 },
        2: { cellWidth: 22 },
        3: { cellWidth: 17 },
        4: { cellWidth: 23 },
        5: { cellWidth: 30 },
      },
      showHead: 'everyPage',
      rowPageBreak: 'avoid',
    });
    nextY = doc.lastAutoTable.finalY + 9;
  }

  if (transcript.terms.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...muted);
    doc.text('No term results recorded for this academic year.', margin, nextY);
    nextY += 10;
  }

  const summary = transcript.summary;
  if (summary) {
    autoTable(doc, {
      startY: nextY,
      margin: { top: 34, bottom: 25, left: margin, right: margin },
      theme: 'plain',
      body: [
        ['Year GPA', summary.yearGpa],
        ['Cumulative GPA', summary.cumulativeGpa],
        ['Hours passed this year', String(summary.hoursPassed)],
      ],
      styles: { font: 'helvetica', fontSize: 10, cellPadding: 2.5, textColor: navy, fillColor: warmWhite, overflow: 'linebreak' },
      columnStyles: { 0: { cellWidth: 52, fontStyle: 'bold' }, 1: { cellWidth: tableWidth - 52 } },
      rowPageBreak: 'avoid',
    });
    nextY = doc.lastAutoTable.finalY + 8;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text(
      'GUC grading: 0.7 (A+) is the best grade and 5.0 (F) a fail. Cumulative GPA counts the latest attempt of a repeated course.',
      margin,
      nextY,
      { maxWidth: tableWidth },
    );
  }

  const pageCount = doc.internal.getNumberOfPages();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    if (page > 1) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...teal);
      doc.text('DIWAN / ACADEMIC TRANSCRIPT', margin, 16);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...navy);
      doc.setFontSize(9);
      doc.text(`Student ID: ${student.studentId} | Academic year: ${transcript.academicYear}`, margin, 23);
    }
    doc.setDrawColor(...teal);
    doc.setLineWidth(0.3);
    doc.line(margin, pageHeight - 21, pageWidth - margin, pageHeight - 21);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...muted);
    doc.text(`Page ${page} of ${pageCount}`, pageWidth - margin, pageHeight - 15, { align: 'right' });
  }
  return doc;
}

export async function downloadTranscript(transcript) {
  const doc = await createTranscriptPdf(transcript);
  doc.save(`diwan-transcript-${transcript.student.studentId}-${transcript.academicYear.replaceAll('/', '-')}.pdf`);
}

import { cumulativeGpa, formatGpa, gradeDetails, passedHours, weightedGpa } from '../utils/transcript.js';

const RESULT_LABELS = { passed: 'Passed', failed: 'Failed', unattended: 'Unattended', current: 'Current' };

function letterFor(course) {
  if (course.result === 'current') return 'In progress';
  if (course.result === 'unattended') return 'Unattended';
  return gradeDetails(course.grade)?.grade ?? course.grade ?? 'Not recorded';
}

function numericFor(course) {
  const details = gradeDetails(course.grade);
  return details && ['passed', 'failed'].includes(course.result) ? details.numericGrade.toFixed(1) : '–';
}

// One term column of the year, like the GUC portal: courses, letter and numeric grade, hours, semester GPA
function TranscriptTerm({ term }) {
  const gpa = weightedGpa(term.courses);
  const headingId = `transcript-${term.season.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <section className="transcript-term" aria-labelledby={headingId}>
      <h3 id={headingId}>{term.name}</h3>
      <div className="table-scroll" role="region" aria-label={`${term.name} results`} tabIndex={0}>
        <table className="transcript-table">
          <caption className="sr-only">{term.name} courses and grades</caption>
          <thead><tr><th scope="col">Course</th><th scope="col">Grade</th><th scope="col">Numeric grade</th><th scope="col">Hours</th></tr></thead>
          <tbody>
            {term.courses.length === 0 && <tr><td colSpan={4}>No courses recorded.</td></tr>}
            {term.courses.map((course) => (
              <tr key={course.id} className={course.result === 'failed' ? 'transcript-failed' : undefined}>
                <td><span className="course-code">{course.code}</span><span className="transcript-course-name">{course.name}</span></td>
                <td title={RESULT_LABELS[course.result]}>{letterFor(course)}</td>
                <td>{numericFor(course)}</td>
                <td>{course.creditHours}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th scope="row" colSpan={3}>Semester GPA</th><td>{formatGpa(gpa)}</td></tr>
            <tr><th scope="row" colSpan={3}>Hours passed</th><td>{passedHours(term.courses)}</td></tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}

// Sprint 1 feedback: the whole academic year at once, as on the GUC portal transcript
export function TranscriptYear({ transcripts, transcript }) {
  const courses = transcript.terms.flatMap((term) => term.courses);
  return (
    <>
      <div className="transcript-year">
        {transcript.terms.map((term) => <TranscriptTerm key={term.season} term={term} />)}
      </div>
      <dl className="metric-grid transcript-summary">
        <div className="metric"><dt className="detail-label">Year GPA</dt><dd>{formatGpa(weightedGpa(courses))}</dd></div>
        <div className="metric"><dt className="detail-label">Cumulative GPA</dt><dd>{formatGpa(cumulativeGpa(transcripts, transcript.academicYear))}</dd></div>
        <div className="metric"><dt className="detail-label">Hours passed this year</dt><dd>{passedHours(courses)}</dd></div>
      </dl>
      <p className="muted">GUC grading: 0.7 (A+) is the best grade and 5.0 (F) a fail. Cumulative GPA counts the latest attempt of a repeated course.</p>
    </>
  );
}

export default TranscriptYear;

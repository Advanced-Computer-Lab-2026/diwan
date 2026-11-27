import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { PageHeading } from '../components/page-heading.jsx';
import { useBackLink, useLinkFromHere } from '../hooks/use-back-link.js';
import { ResourceState } from '../components/resource-state.jsx';
import { TranscriptYear } from '../components/transcript-year.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getAcademicHistory } from '../services/academic-history-service.js';
import { safeResultsUrl, withResultsUrl } from '../services/student-service.js';
import { downloadTranscript } from '../services/transcript-pdf.js';
import {
  cumulativeGpa, formatGpa, letterGrade, numericGrade, passedHours, resultLabel, weightedGpa,
} from '../utils/transcript.js';
import '../styles/transcript.css';

// Long lists scroll inside their own section, with the column headings kept in view
function CourseTable({ courses, columns, label }) {
  if (courses.length === 0) return <p>None.</p>;
  return (
    <div className="table-scroll academic-history-scroll" role="region" aria-label={label} tabIndex={0}>
      <table>
        <thead><tr>{columns.map((column) => <th key={column.key}>{column.label}</th>)}</tr></thead>
        <tbody>{courses.map((course) => <tr key={course.id + (course.season ?? '') + (course.academicYear ?? '')}>
          {columns.map((column) => <td key={column.key}>{column.render(course)}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
  );
}

export default function AcademicHistoryPage({ transcript = false }) {
  const { user } = useAuth();
  const { studentId } = useParams();
  const [params] = useSearchParams();
  const returnTo = safeResultsUrl(params.get('returnTo'));
  const { data, status, error, retry } = useResource(getAcademicHistory, [studentId]);
  const [year, setYear] = useState('');
  const [downloadError, setDownloadError] = useState('');
  const base = `/academic-history/${encodeURIComponent(studentId)}`;
  const staff = ['advisor', 'coordinator'].includes(user.role);
  const fromHere = useLinkFromHere();
  const back = useBackLink(
    transcript ? withResultsUrl(base, returnTo) : staff ? returnTo : '/',
    transcript ? 'Back to academic history' : staff ? 'Back to student results' : 'Back to overview',
  );
  const student = data?.student;
  const selectedYear = data?.transcripts?.some((item) => item.academicYear === year)
    ? year
    : data?.transcripts?.[0]?.academicYear ?? '';
  const selectedTranscript = data?.transcripts?.find((item) => item.academicYear === selectedYear);

  async function handleDownload() {
    if (!student || !selectedTranscript) return;
    setDownloadError('');
    try {
      const yearCourses = selectedTranscript.terms.flatMap((term) => term.courses);
      await downloadTranscript({
        academicYear: selectedTranscript.academicYear,
        student: { ...student, major: student.major || 'Undeclared' },
        terms: selectedTranscript.terms.map((term) => ({
          name: term.name,
          gpa: formatGpa(weightedGpa(term.courses)),
          hoursPassed: passedHours(term.courses),
          courses: term.courses.map((course) => ({
            ...course,
            // Same letter / numeric / result labels as the on-screen transcript
            grade: letterGrade(course),
            numericGrade: numericGrade(course),
            result: resultLabel(course.result),
          })),
        })),
        summary: {
          yearGpa: formatGpa(weightedGpa(yearCourses)),
          cumulativeGpa: formatGpa(cumulativeGpa(data.transcripts, selectedTranscript.academicYear)),
          hoursPassed: passedHours(yearCourses),
        },
      });
    } catch (downloadFailure) {
      setDownloadError(downloadFailure.message);
    }
  }

  return <section className="page-stack" aria-label={transcript ? 'Student transcript' : 'Student academic history'}>
    <PageHeading eyebrow={staff ? 'Workspace' : 'Academic'} title={transcript ? 'Transcript' : 'Academic history'}
      description={transcript
        ? 'Every Winter, Spring, Summer and makeup result for one study year, with semester and cumulative GPA.'
        : 'Completed courses, courses being taken now, and courses still to pass.'}
      backTo={back.backTo}
      backLabel={back.backLabel}
      actions={!transcript && data ? <>
        <Link className="button button-primary" to={fromHere(withResultsUrl(`${base}/transcript`, returnTo))}>View transcript</Link>
        {staff && <>
          <Link className="button button-secondary" to={fromHere(withResultsUrl(`/scheduling-preferences/${encodeURIComponent(studentId)}`, returnTo))}>Scheduling preferences</Link>
          <Link className="button button-secondary" to={fromHere(withResultsUrl(`/mandatory-courses/${encodeURIComponent(studentId)}`, returnTo))}>Mandatory courses</Link>
        </>}
      </> : transcript && selectedTranscript ? <button className="button button-primary" type="button" onClick={handleDownload}><Download size={16} aria-hidden="true" />Download PDF</button> : null} />
    <ResourceState status={status} error={error} onRetry={retry}>
      {student && <>
        <section className="panel">
          <p className="eyebrow">Student {student.studentId}</p>
          <h2>{student.fullName}</h2>
          <dl className="detail-grid">
            <div className="detail-item"><dt className="detail-label">GUC email</dt><dd className="detail-value">{student.email}</dd></div>
            <div className="detail-item"><dt className="detail-label">Major</dt><dd className="detail-value">{student.major ?? 'Undeclared'}</dd></div>
            <div className="detail-item"><dt className="detail-label">GPA</dt><dd className="detail-value">{student.gpa?.toFixed(2) ?? 'Not available'}</dd></div>
            <div className="detail-item"><dt className="detail-label">Completed hours</dt><dd className="detail-value">{student.completedHours}</dd></div>
            <div className="detail-item"><dt className="detail-label">Current semester</dt><dd className="detail-value">{student.currentSemester}</dd></div>
            <div className="detail-item"><dt className="detail-label">Assigned advisor</dt><dd className="detail-value">{student.advisor ? `${student.advisor.fullName} (${student.advisor.email})` : 'Unassigned'}</dd></div>
          </dl>
        </section>
        {transcript ? <section className="panel" aria-labelledby="transcript-heading">
          <div className="panel-header transcript-header">
            <h2 id="transcript-heading">{selectedTranscript ? `Study year ${selectedTranscript.academicYear}` : 'Study year'}</h2>
            {data.transcripts.length > 0 && <div className="transcript-year-picker">
              <label htmlFor="transcript-year">Academic year</label>
              <select id="transcript-year" value={selectedYear} onChange={(event) => setYear(event.target.value)}>
                {data.transcripts.map((item) => <option key={item.academicYear}>{item.academicYear}</option>)}
              </select>
            </div>}
          </div>
          {data.transcripts.length === 0 ? <p>No results have been recorded.</p> : <>
            <TranscriptYear transcripts={data.transcripts} transcript={selectedTranscript} />
            {downloadError && <p className="form-error" role="alert">{downloadError}</p>}
          </>}
        </section> : <>
          <section className="panel" aria-labelledby="completed-heading">
            <h2 id="completed-heading">Completed courses</h2>
            <p className="muted">Passed and failed courses, with their grades. A failed course is also listed under remaining until it is passed.</p>
            <CourseTable label="Completed courses table" courses={data.completed} columns={[
              { key: 'code', label: 'Code', render: (course) => course.code },
              { key: 'name', label: 'Course', render: (course) => course.name },
              { key: 'creditHours', label: 'Credit hours', render: (course) => course.creditHours },
              { key: 'grade', label: 'Grade', render: (course) => course.grade ?? 'Not recorded' },
              { key: 'result', label: 'Result', render: (course) => resultLabel(course.result) },
              { key: 'term', label: 'Term', render: (course) => `${course.season} ${course.academicYear}` },
            ]} />
          </section>
          <section className="panel" aria-labelledby="current-heading">
            <h2 id="current-heading">Current courses</h2>
            <CourseTable label="Current courses table" courses={data.current} columns={[
              { key: 'code', label: 'Code', render: (course) => course.code },
              { key: 'name', label: 'Course', render: (course) => course.name },
              { key: 'creditHours', label: 'Credit hours', render: (course) => course.creditHours },
              { key: 'term', label: 'Term', render: (course) => `${course.season} ${course.academicYear}` },
            ]} />
          </section>
          <section className="panel" aria-labelledby="remaining-heading">
            <h2 id="remaining-heading">Remaining courses</h2>
            <p className="muted">Catalogue courses for this major that are not passed and are not being taken now.</p>
            <CourseTable label="Remaining courses table" courses={data.remaining} columns={[
              { key: 'code', label: 'Code', render: (course) => course.code },
              { key: 'name', label: 'Course', render: (course) => course.name },
              { key: 'creditHours', label: 'Credit hours', render: (course) => course.creditHours },
              { key: 'seasons', label: 'Offering season', render: (course) => course.offeringSeasons.join(', ') || 'Not recorded' },
              { key: 'prerequisites', label: 'Prerequisites', render: (course) => course.prerequisites.map((item) => item.code).join(', ') || 'None' },
            ]} />
          </section>
        </>}
      </>}
    </ResourceState>
  </section>;
}

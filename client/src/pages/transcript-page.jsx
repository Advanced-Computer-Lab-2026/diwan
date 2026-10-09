import { useEffect, useId, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { getGradeDetails } from '../config/grading.js';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getAcademicHistory, getTranscript } from '../services/academic-service.js';
import { downloadTranscript } from '../services/transcript-pdf.js';

export default function TranscriptPage() {
  const { studentId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: history, status, error, retry } = useResource(getAcademicHistory, [studentId]);
  const yearSelectId = useId();
  const academicYears = [...(history?.student.studentId === studentId ? history.academicYears : [])]
    .sort((first, second) => second.localeCompare(first));
  const requestedYear = searchParams.get('year');
  const selectedYear = requestedYear === null ? academicYears[0] : requestedYear;
  const isAvailableYear = academicYears.includes(selectedYear);
  const correctionParams = new URLSearchParams(searchParams);
  if (academicYears.length) correctionParams.set('year', academicYears[0]);

  return (
    <section className="page-stack" aria-label="Student transcript">
      <PageHeading
        eyebrow="Academic record"
        title="Transcript"
        description="Select an attended academic year to view its recorded results."
        backTo={`/academic-history/${encodeURIComponent(studentId)}`}
        backLabel="Back to academic history"
      />
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={status === 'success' && academicYears.length === 0}
        emptyTitle="No attended academic years"
        emptyDescription="No academic years are available for this student's transcript."
      >
        {status === 'success' && academicYears.length > 0 && (
          <>
            <div className="panel year-picker">
              <label className="detail-label" htmlFor={yearSelectId}>Academic year</label>
              <select
                id={yearSelectId}
                value={isAvailableYear ? selectedYear : ''}
                onChange={(event) => {
                  const year = event.target.value;
                  setSearchParams((current) => {
                    const next = new URLSearchParams(current);
                    next.set('year', year);
                    return next;
                  });
                }}
              >
                {!isAvailableYear && <option value="" disabled>Choose an attended academic year</option>}
                {academicYears.map((year) => <option key={year} value={year}>{year}</option>)}
              </select>
              <p className="muted">Only attended academic years are available. Results include makeup groups when recorded.</p>
            </div>
            {!isAvailableYear ? (
              <div className="notice notice-warning" role="alert">
                <p>The requested academic year {requestedYear ? `"${requestedYear}"` : '(empty)'} is not available for this student. No transcript has been loaded.</p>
                <Link
                  className="inline-link"
                  to={{ pathname: `/academic-history/${encodeURIComponent(studentId)}/transcript`, search: `?${correctionParams.toString()}` }}
                >
                  View the {academicYears[0]} transcript instead
                </Link>
              </div>
            ) : (
              <TranscriptContent key={`${studentId}:${selectedYear}`} studentId={studentId} academicYear={selectedYear} />
            )}
          </>
        )}
      </ResourceState>
    </section>
  );
}

function TranscriptContent({ studentId, academicYear }) {
  const { data: transcript, status, error, retry } = useResource(getTranscript, [studentId, academicYear]);
  const [downloadState, setDownloadState] = useState('idle');
  const downloadInProgress = useRef(false);
  const mounted = useRef(false);
  const feedbackId = useId();
  const isMatchingTranscript = status === 'success'
    && transcript?.student.studentId === studentId
    && transcript?.academicYear === academicYear;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function handleDownload() {
    if (!isMatchingTranscript || downloadInProgress.current) return;
    const displayedTranscript = transcript;
    downloadInProgress.current = true;
    setDownloadState('loading');
    try {
      await downloadTranscript(displayedTranscript);
      if (mounted.current) setDownloadState('success');
    } catch {
      if (mounted.current) setDownloadState('error');
    } finally {
      downloadInProgress.current = false;
    }
  }

  const columns = [
    { key: 'code', label: 'Course code', render: (course) => <span className="course-code">{course.code}</span> },
    { key: 'name', label: 'Course name', render: (course) => <span className="course-name">{course.name}</span> },
    { key: 'creditHours', label: 'Credit hours' },
    { key: 'grade', label: 'Grade', render: (course) => course.grade ?? 'Not recorded' },
    { key: 'numericGrade', label: 'Numeric grade', render: (course) => getGradeDetails(course.grade)?.numericGrade.toFixed(1) ?? 'Not recorded' },
    { key: 'result', label: 'Result', render: (course) => course.result ?? 'Not recorded' },
  ];

  return (
    <>
      <div className="panel transcript-download">
        <div>
          <p className="detail-label">PDF export</p>
          <p
            id={feedbackId}
            className={downloadState === 'error' ? 'notice notice-warning' : 'muted'}
            role={downloadState === 'error' ? 'alert' : 'status'}
          >
            {downloadState === 'loading' ? `Preparing the ${academicYear} PDF...`
              : downloadState === 'error' ? 'The PDF could not be prepared. Use Retry PDF download to try again.'
                : downloadState === 'success' ? `The ${academicYear} PDF has been prepared.`
                  : `Download includes only the displayed ${academicYear} transcript.`}
          </p>
        </div>
        <button
          className="button button-primary"
          type="button"
          disabled={!isMatchingTranscript || downloadState === 'loading'}
          aria-describedby={feedbackId}
          onClick={handleDownload}
        >
          {downloadState === 'loading' ? 'Preparing PDF...' : downloadState === 'error' ? 'Retry PDF download' : 'Download PDF'}
        </button>
      </div>
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={status === 'success' && !isMatchingTranscript}
        emptyTitle="Selected transcript unavailable"
        emptyDescription="The returned record does not match this student and academic year. No PDF can be downloaded."
      >
        {isMatchingTranscript && (
          <article className="transcript-paper" aria-labelledby={`${feedbackId}-heading`}>
            <header className="transcript-header">
              <p className="eyebrow">Diwan / Academic records</p>
              <h2 id={`${feedbackId}-heading`}>Transcript / {transcript.academicYear}</h2>
              <dl className="transcript-meta detail-grid">
                <div className="detail-item"><dt className="detail-label">Student name</dt><dd className="detail-value">{transcript.student.fullName}</dd></div>
                <div className="detail-item"><dt className="detail-label">Student ID</dt><dd className="detail-value">{transcript.student.studentId}</dd></div>
                <div className="detail-item"><dt className="detail-label">Academic year</dt><dd className="detail-value">{transcript.academicYear}</dd></div>
                <div className="detail-item"><dt className="detail-label">GUC email</dt><dd className="detail-value">{transcript.student.email}</dd></div>
                <div className="detail-item"><dt className="detail-label">Major</dt><dd className="detail-value">{transcript.student.major}</dd></div>
              </dl>
            </header>
            {transcript.terms.length === 0 && <p className="empty-state">No term results are recorded for this academic year.</p>}
            {transcript.terms.map((term, index) => (
              <section className="transcript-term" key={`${term.name}-${index}`} aria-labelledby={`${feedbackId}-term-${index}`}>
                <h3 id={`${feedbackId}-term-${index}`}>{term.name}</h3>
                <DataTable
                  columns={columns}
                  rows={term.courses}
                  rowKey="id"
                  caption={`${term.name} results for ${transcript.academicYear}`}
                  emptyTitle="No course results"
                  emptyDescription="No course results are recorded in this term or makeup group."
                />
              </section>
            ))}
          </article>
        )}
      </ResourceState>
    </>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { getById } from '../services/advising-student-service.js';

const formatDate = (value) => value
  ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  : '-';

const reasonLabel = { probation: 'Probation', graduation_check: 'Graduation check', general: 'General advising' };
const standingLabel = { good: 'Good standing', probation: 'Probation' };

export function AdvisingStudentDetailsPage() {
  const { studentId } = useParams();
  const [state, setState] = useState({ status: 'loading', student: null, error: null });

  const loadStudent = useCallback(async () => {
    setState((current) => ({ ...current, status: 'loading' }));
    try {
      const { data } = await getById(studentId);
      setState({ status: 'ready', student: data, error: null });
    } catch (error) {
      setState({ status: 'error', student: null, error });
    }
  }, [studentId]);

  useEffect(() => {
    loadStudent();
  }, [loadStudent]);

  const student = state.student;

  return (
    <div className="page-stack">
      <PageHeading backTo="/advising-students" backLabel="Back to advising students" eyebrow="Advising student" title={student?.fullName || 'Student details'} description={student ? `${student.studentId} · ${student.email}` : undefined} />
      <ResourceState status={state.status} error={state.error} onRetry={loadStudent}>
        {student && (
          <>
            <section className="panel" aria-labelledby="student-overview-heading">
              <div className="panel-header">
                <div>
                  <h2 id="student-overview-heading">Student overview</h2>
                  <p className="muted">Last updated {formatDate(student.lastUpdate)}</p>
                </div>
                <Badge tone={student.workflowStatus === 'Not Started' ? 'neutral' : 'info'}>{student.workflowStatus}</Badge>
              </div>
              <div className="detail-grid">
                <Detail label="Full name" value={student.fullName} />
                <Detail label="Student ID" value={student.studentId} />
                <Detail label="Email" value={<a className="inline-link" href={`mailto:${student.email}`}>{student.email}</a>} />
                <Detail label="Major" value={student.major} />
                <Detail label="Current semester" value={student.currentSemester} />
                <Detail label="Assigned advisor" value={student.assignedAdvisor?.fullName || 'Unassigned'} />
                <Detail label="Advising reason" value={reasonLabel[student.advisingReason] || student.advisingReason || '-'} />
                <Detail label="Blocking step" value={student.blockingStep || '-'} />
              </div>
            </section>
            <section className="panel" aria-labelledby="academic-heading">
              <div className="panel-header"><h2 id="academic-heading">Academic information</h2></div>
              <div className="detail-grid">
                <Detail label="GPA" value={student.gpa ?? '-'} />
                <Detail label="Completed hours" value={student.completedHours ?? '-'} />
                <Detail label="Academic standing" value={standingLabel[student.academicStanding] || student.academicStanding || '-'} />
              </div>
            </section>
          </>
        )}
      </ResourceState>
    </div>
  );
}

function Detail({ label, value }) {
  return <div className="detail-item"><p className="detail-label">{label}</p><p className="detail-value">{value}</p></div>;
}

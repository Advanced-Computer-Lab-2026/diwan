import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { PreferenceList } from '../components/preference-list.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { getById } from '../services/advising-student-service.js';
import { getForStudent } from '../services/scheduling-preference-service.js';

const formatDate = (value) => value
  ? new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })
  : '-';

const reasonLabel = { probation: 'Probation', graduation_check: 'Graduation check', general: 'General advising' };
const standingLabel = { good: 'Good standing', probation: 'Probation' };

export function AdvisingStudentDetailsPage() {
  const { studentId } = useParams();
  const [state, setState] = useState({ status: 'loading', student: null, error: null });
  const [preferenceState, setPreferenceState] = useState({ status: 'loading', preference: null, error: null });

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

  const loadPreferences = useCallback(async () => {
    setPreferenceState((current) => ({ ...current, status: 'loading' }));
    try {
      const { data } = await getForStudent(studentId);
      setPreferenceState({ status: 'ready', preference: data, error: null });
    } catch (error) {
      setPreferenceState({ status: 'error', preference: null, error });
    }
  }, [studentId]);

  useEffect(() => {
    loadPreferences();
  }, [loadPreferences]);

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
            <section className="panel" aria-labelledby="scheduling-preferences-heading">
              <div className="panel-header">
                <div>
                  <h2 id="scheduling-preferences-heading">Scheduling preferences</h2>
                  <p className="muted">The student's requested scheduling priorities.</p>
                </div>
              </div>
              <ResourceState status={preferenceState.status} error={preferenceState.error} onRetry={loadPreferences}>
                {preferenceState.preference && (
                  <>
                    <PreferenceList
                      entries={preferenceState.preference.entries}
                      emptyMessage="This student has not submitted preferences. A schedule can still be created."
                    />
                    {preferenceState.preference.note && (
                      <div className="notice"><strong>Note:</strong> {preferenceState.preference.note}</div>
                    )}
                    <p className="muted">
                      Last updated: {formatDate(preferenceState.preference.updatedAt)}
                    </p>
                  </>
                )}
              </ResourceState>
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

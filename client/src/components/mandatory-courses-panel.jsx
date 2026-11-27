import { useState } from 'react';
import { Send } from 'lucide-react';
import { NoteField } from './note-field.jsx';
import { Badge } from './badge.jsx';
import ConfirmationDialog from './confirmation-dialog.jsx';
import { ResourceState } from './resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { createMandatoryCourseRemoval } from '../services/mandatory-course-removal-service.js';
import { getStudentMandatoryCourses } from '../services/mandatory-course-service.js';
import '../styles/mandatory-course-removals.css';

const REMOVAL_REASONS = ['First-makeup eligibility', 'Second-makeup eligibility', 'Completed more than 157 hours', 'Restricted course pair'];

export default function MandatoryCoursesPanel({ studentId }) {
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getStudentMandatoryCourses, [studentId]);
  const [removing, setRemoving] = useState(null);
  const [reason, setReason] = useState(REMOVAL_REASONS[0]);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState(null);
  const courses = data?.courses ?? [];
  const totalCreditHours = courses.reduce((total, candidate) => total + candidate.course.creditHours, 0);
  const canRequestRemoval = user?.role === 'advisor';

  function openRemoval(course) {
    setMessage(null);
    setReason(REMOVAL_REASONS[0]);
    setNote('');
    setRemoving(course);
  }

  // Req 64
  async function submitRemoval() {
    if (!note.trim()) throw new Error('Explain the reason for this request.');
    await createMandatoryCourseRemoval(user, { studentId, courseId: removing.id, reason, note });
    setMessage(`The removal request for ${removing.code} was sent. The course stays mandatory until the Coordinator approves it.`);
    setRemoving(null);
  }

  return <section className="panel">
    <div className="panel-header"><h2>Mandatory courses</h2></div>
    {message && <div className="notice" role="status">{message}</div>}
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && (courses.length === 0 ? <p>This student has no failed or unattended courses.</p> : <>
        <div className="table-scroll" role="region" aria-label="Mandatory courses" tabIndex={0}>
          <table>
            <thead><tr><th>Code</th><th>Course</th><th>Credit hours</th><th>Status</th><th>Grade</th><th>Term</th><th>Planned semester</th>{canRequestRemoval && <th><span className="sr-only">Request removal</span></th>}</tr></thead>
            <tbody>{courses.map((candidate) => <tr key={candidate.course.id}>
              <td>{candidate.course.code}</td>
              <td>{candidate.course.name}</td>
              <td>{candidate.course.creditHours}</td>
              <td><Badge tone={candidate.reason === 'failed' ? 'warning' : 'info'}>{candidate.reason === 'failed' ? 'Failed' : 'Unattended'}</Badge></td>
              <td>{candidate.grade ?? '-'}</td>
              <td>{candidate.season} {candidate.academicYear}</td>
              <td>{candidate.plannedSemester ?? '-'}</td>
              {canRequestRemoval && <td><button type="button" className="button button-quiet" aria-label={`Request removal of ${candidate.course.code}`} onClick={() => openRemoval(candidate.course)}><Send size={15} aria-hidden="true" />Request removal</button></td>}
            </tr>)}</tbody>
          </table>
        </div>
        <p className="schedule-total">Total credit hours <strong>{totalCreditHours}</strong></p>
      </>)}
    </ResourceState>
    <p className="muted">These courses are mandatory unless an approved removal applies.</p>
    <ConfirmationDialog open={Boolean(removing)} title={`Request removal of ${removing?.code ?? 'this course'}?`} confirmLabel="Request removal" tone="primary" onCancel={() => setRemoving(null)} onConfirm={submitRemoval}>
      <p>The Coordinator decides this request. Only the student's assigned Advisor can send it.</p>
      <label htmlFor="removal-reason">Reason</label>
      <select id="removal-reason" value={reason} onChange={(event) => setReason(event.target.value)}>
        {REMOVAL_REASONS.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
      <NoteField
        id="removal-note"
        label="Explanation"
        placeholder="Explain how the selected reason applies to this course."
        required
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
    </ConfirmationDialog>
  </section>;
}

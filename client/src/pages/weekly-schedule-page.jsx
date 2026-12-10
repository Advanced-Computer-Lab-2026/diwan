import { useEffect, useId, useRef, useState } from 'react';
import { ArrowRight, CalendarSync, Download, Printer, Search } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import SchedulingPreferencesPanel from '../components/scheduling-preferences-panel.jsx';
import { WeeklyGrid } from '../components/weekly-grid.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { useBackLink, useLinkFromHere } from '../hooks/use-back-link.js';
import { getStudents } from '../services/student-service.js';
import { connectGoogleCalendar } from '../services/calendar-service.js';
import { downloadSchedule } from '../services/schedule-pdf.js';
import { getMySchedule, getMyTermSchedule, getStudentSchedule } from '../services/schedule-service.js';
import '../styles/schedule.css';

const STAFF_ROLES = ['advisor', 'coordinator', 'administrator'];
const PREFERENCE_ROLES = ['advisor', 'coordinator'];
const STATUS_TONES = { Processed: 'success', 'Ready for Student Review': 'info', Draft: 'warning' };
const TYPE_TONES = { Lecture: 'info', Tutorial: 'success', Lab: 'warning' };

// Req 116: the server returns from Google with a fixed code; the text lives here, never in the address
const CALENDAR_SYNC_ERRORS = {
  CONNECTION_CANCELLED: 'Google Calendar was not connected, so nothing was added.',
  CONNECTION_EXPIRED: 'This calendar connection has expired. Please try again.',
  CALENDAR_PERMISSION_DENIED: 'Please allow Diwan to manage your calendar events to sync your schedule.',
  SCHEDULE_NOT_PROCESSED: 'Your schedule can be added to your calendar once it is processed.',
};

function calendarSyncResult(params) {
  if (params.get('calendarSync') === 'success') {
    const events = Number.parseInt(params.get('events'), 10) || 0;
    return { ok: true, text: `Your schedule was added to Google Calendar as ${events} weekly ${events === 1 ? 'event' : 'events'}. Sync again after any schedule change.` };
  }
  if (params.get('calendarSync') === 'error') {
    return { ok: false, text: CALENDAR_SYNC_ERRORS[params.get('reason')] ?? 'Your schedule could not be added to Google Calendar. Please try again.' };
  }
  return null;
}

// /schedule: a student's own schedule, or the student lookup for staff (req 31)
// /students/:studentId/schedule: the staff view of one student's schedule (req 31)
export default function WeeklySchedulePage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const isStaff = STAFF_ROLES.includes(user.role);

  if (studentId && !isStaff) {
    return (
      <section className="page-stack" aria-label="Weekly schedule">
        <PageHeading eyebrow="Scheduling" title="Weekly schedule" backTo="/schedule" backLabel="Back to my schedule" />
        <ResourceState status="error" error={{ status: 403, message: 'Students can view only their own schedule.' }} />
      </section>
    );
  }
  if (!studentId && isStaff) return <StudentLookup />;
  return <ScheduleView key={studentId ?? 'me'} studentId={studentId} />;
}

function StudentLookup() {
  const navigate = useNavigate();
  const inputId = useId();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const fromHere = useLinkFromHere();

  function handleSubmit(event) {
    event.preventDefault();
    const studentId = value.trim();
    if (!/^\d+-\d+$/.test(studentId)) {
      setError('Enter a student ID like 64-12345.');
      return;
    }
    navigate(fromHere(`/students/${encodeURIComponent(studentId)}/schedule`));
  }

  return (
    <section className="page-stack schedule-page" aria-label="Find a student's schedule">
      <PageHeading
        eyebrow="Scheduling"
        title="Weekly schedule"
        description="Open a student's current weekly schedule, registered courses and course details."
        backTo="/"
        backLabel="Back to overview"
      />
      <form className="panel schedule-lookup" onSubmit={handleSubmit} noValidate>
        <div>
          <label htmlFor={inputId}>Student ID</label>
          <input
            id={inputId}
            value={value}
            placeholder="64-12345"
            autoComplete="off"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${inputId}-error` : undefined}
            onChange={(event) => { setValue(event.target.value); setError(''); }}
          />
        </div>
        <button className="button button-primary" type="submit"><Search size={16} aria-hidden="true" />Open schedule</button>
        {error && <p id={`${inputId}-error`} className="form-error" role="alert">{error}</p>}
      </form>
      <StudentPicker fromHere={fromHere} />
    </section>
  );
}

// The students the staff member can see, so a schedule opens without knowing the student ID.
// Search and page live in the URL.
function StudentPicker({ fromHere }) {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const query = new URLSearchParams();
  if (params.get('q')) query.set('q', params.get('q'));
  query.set('page', /^[1-9]\d*$/.test(params.get('page') ?? '') ? params.get('page') : '1');
  const { data, status, error, retry } = useResource(getStudents, [query.toString()]);
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const scheduleUrl = (student) => fromHere(`/students/${encodeURIComponent(student.studentId)}/schedule`);

  function change(key, value) {
    const next = new URLSearchParams(query);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.set('page', '1');
    setParams(next, { replace: key === 'q' });
  }

  const columns = [
    { key: 'student', label: 'Student', render: (student) => <>
      <Link className="inline-link" to={scheduleUrl(student)}>{student.fullName}</Link>
      <div className="schedule-picker-secondary">{student.studentId} <span>{student.email}</span></div>
    </> },
    { key: 'academics', label: 'Academics', render: (student) => <>
      <span>{student.major ?? 'Undeclared'}</span>
      <div className="schedule-picker-secondary">Semester {student.currentSemester ?? 'not available'}</div>
    </> },
    ...(user.role === 'advisor' ? [] : [{ key: 'studentType', label: 'Student type', render: (student) => <Badge>{student.studentType}</Badge> }]),
    { key: 'workflowStatus', label: user.role === 'advisor' ? 'Schedule status' : 'Workflow', render: (student) => <StatusBadge status={student.workflowStatus} /> },
    { key: 'open', label: <span className="sr-only">Open</span>, render: (student) => (
      <Link className="button button-quiet" to={scheduleUrl(student)} aria-label={`Open ${student.fullName}'s schedule`}>Open schedule<ArrowRight size={15} aria-hidden="true" /></Link>
    ) },
  ];

  return (
    <section className="panel" aria-labelledby="schedule-picker-heading">
      <h2 id="schedule-picker-heading">{user.role === 'advisor' ? 'Advising students' : 'Students'}</h2>
      <p className="muted">Or pick a student from the list to open their schedule.</p>
      <FilterBar search={params.get('q') ?? ''} onSearch={(value) => change('q', value)} searchLabel="Search students" placeholder="Name, student ID or GUC email" onClear={params.get('q') ? () => setParams({ page: '1' }) : undefined} />
      <ResourceState status={status} error={error} onRetry={retry}>
        {data && <>
          <div className="schedule-picker-summary">
            <p className="muted" role="status">Showing {data.students.length} of {data.total} students.</p>
            <nav className="pagination" aria-label="Student pages">
              <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change('page', String(data.page - 1))}>Previous page</button>
              <span>Page {data.page} of {pageCount}</span>
              <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change('page', String(data.page + 1))}>Next page</button>
            </nav>
          </div>
          <DataTable columns={columns} rows={data.students} rowTo={scheduleUrl} caption="Students whose schedule can be opened" emptyTitle={params.get('q') ? 'No students match this search' : 'No students yet'} emptyDescription={params.get('q') ? 'Try a different search or clear it.' : 'Students appear here once their accounts exist.'} />
        </>}
      </ResourceState>
    </section>
  );
}

const OBJECT_ID = /^[a-f\d]{24}$/i;

function ScheduleView({ studentId }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const back = useBackLink(studentId ? '/schedule' : '/', studentId ? 'Back to student lookup' : 'Back to overview');
  // A notification can link to another term's schedule, e.g. next term's advising schedule
  const termId = !studentId && OBJECT_ID.test(searchParams.get('termId') ?? '') ? searchParams.get('termId') : null;
  const { data: view, status, error, retry } = useResource(
    studentId ? getStudentSchedule : termId ? getMyTermSchedule : getMySchedule,
    studentId ? [studentId] : termId ? [termId] : [],
  );
  const [selectedCode, setSelectedCode] = useState(null);
  const [pdfState, setPdfState] = useState('idle');
  const { user } = useAuth();
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');
  // Read once, so the message stays on screen after the result code is removed from the address
  const [syncResult, setSyncResult] = useState(() => (studentId ? null : calendarSyncResult(searchParams)));
  const details = useRef(null);
  const courseTrigger = useRef(null);
  const loaded = status === 'success' && view;

  // Req 116: drop the result code from the address, so a refresh does not show the message again
  useEffect(() => {
    if (!searchParams.has('calendarSync')) return;
    const next = new URLSearchParams(searchParams);
    ['calendarSync', 'events', 'reason'].forEach((key) => next.delete(key));
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (selectedCode) details.current?.focus();
  }, [selectedCode]);

  function selectCourse(code, trigger) {
    if (code && code !== selectedCode) {
      courseTrigger.current = trigger;
      setSelectedCode(code);
    } else {
      setSelectedCode(null);
      (trigger ?? courseTrigger.current)?.focus();
    }
  }

  async function handleDownload() {
    setPdfState('loading');
    try {
      await downloadSchedule(view);
      setPdfState('idle');
    } catch {
      setPdfState('error');
    }
  }

  // Req 116: the student signs in on Google's own page; Diwan never sees the password
  async function handleCalendarSync() {
    setSyncing(true);
    setSyncError('');
    setSyncResult(null);
    try {
      const { authUrl } = await connectGoogleCalendar(user);
      window.location.assign(authUrl);
    } catch (err) {
      setSyncError(err.message);
      setSyncing(false);
    }
  }

  let body;
  if (status === 'error' && error.status === 404) {
    body = <ResourceState status="success" empty emptyTitle="Schedule not available" emptyDescription={error.message} />;
  } else {
    body = (
      <ResourceState status={status} error={error} onRetry={retry}>
        {loaded && (
          <ScheduleContent view={view} isStaffView={Boolean(studentId)} canRequest={user.role === 'advising-student' && !studentId && view.status === 'Ready for Student Review' && (view.canRequestSlotChange ?? !termId)} selectedCode={selectedCode} onSelect={selectCourse} details={details} />
        )}
      </ResourceState>
    );
  }

  return (
    <section className="page-stack schedule-page" aria-label="Weekly schedule">
      <PageHeading
        eyebrow="Scheduling"
        title={studentId ? `Schedule of ${loaded ? view.student.fullName : studentId}` : 'My weekly schedule'}
        description={studentId
          ? `Student ${studentId}'s schedule for the current term. View only.`
          : `Your lectures, tutorials and labs for ${termId && loaded ? `${view.term.season} ${view.term.academicYear}` : 'the current term'}, with your registered courses and days off.`}
        backTo={back.backTo}
        backLabel={back.backLabel}
        actions={loaded && view.canDownload && (
          <>
            <button type="button" className="button button-secondary" onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" />Print
            </button>
            {!studentId && (
              <button type="button" className="button button-secondary" onClick={handleCalendarSync} disabled={syncing}>
                <CalendarSync size={16} aria-hidden="true" />{syncing ? 'Opening Google...' : 'Sync to Google Calendar'}
              </button>
            )}
            <button type="button" className="button button-primary" onClick={handleDownload} disabled={pdfState === 'loading'}>
              <Download size={16} aria-hidden="true" />{pdfState === 'loading' ? 'Preparing PDF...' : 'Download PDF'}
            </button>
          </>
        )}
      />
      {pdfState === 'error' && <p className="notice notice-warning" role="alert">The PDF could not be prepared. Please try again.</p>}
      {syncError && <div className="form-error" role="alert">{syncError}</div>}
      {/* Sprint 3: a processed schedule can be rated */}
      {loaded && !studentId && user.role === 'advising-student' && view.status === 'Processed' && (
        <p className="notice">Your schedule is processed. <Link className="inline-link" to="/my-advising-feedback">Rate the advising you got</Link></p>
      )}
      {syncResult?.ok && <div className="notice" role="status">{syncResult.text}</div>}
      {syncResult && !syncResult.ok && <div className="form-error" role="alert">{syncResult.text}</div>}
      {body}
    </section>
  );
}

function statusNotice(status, isStaffView) {
  if (status === 'Draft') return 'This draft is still being built. The student cannot see it until it is marked Ready for Student Review.';
  if (status === 'Ready for Student Review') {
    return isStaffView
      ? 'The student can review this schedule. Download and print become available once it is processed.'
      : 'Your advisor completed this schedule for your review. You can download and print it once it is processed.';
  }
  return null;
}

function ScheduleContent({ view, isStaffView, canRequest, selectedCode, onSelect, details }) {
  const headingId = useId();
  const { user } = useAuth();
  const selected = view.courses.find((course) => course.code === selectedCode) ?? null;
  const notice = statusNotice(view.status, isStaffView);
  // Sprint 1 feedback: Advisors and Coordinators see the student's preferences beside the schedule
  const showPreferences = isStaffView && view.student.studentType === 'Advising' && PREFERENCE_ROLES.includes(user?.role);

  const boxes = view.calendar.map((entry) => ({
    key: `${entry.code}-${entry.type}-${entry.groupNumber}-${entry.day}-${entry.startTime}`,
    day: entry.day,
    startTime: entry.startTime,
    group: `${entry.type} ${entry.groupNumber}`,
    course: entry.code,
    room: entry.room,
    // WeeklyGrid turns state into a grid-box-<state> class: the selected course, otherwise its type colour (schedule.css)
    state: entry.code === selectedCode ? 'selected' : entry.type.toLowerCase(),
    onClick: (event) => onSelect(entry.code, event.currentTarget),
  }));

  const columns = [
    { key: 'code', label: 'Course code', render: (course) => <span className="course-code">{course.code}</span> },
    { key: 'name', label: 'Course name', render: (course) => <span className="course-name">{course.name}</span> },
    { key: 'creditHours', label: 'Credit hours' },
    { key: 'groups', label: 'Groups', render: (course) => course.groups.map((group) => `${group.type} ${group.groupNumber}`).join(' · ') },
    {
      key: 'details',
      label: 'Details',
      render: (course) => (
        <button
          type="button"
          className="button button-quiet schedule-no-print"
          aria-pressed={course.code === selectedCode}
          onClick={(event) => onSelect(course.code, event.currentTarget)}
        >
          View details
        </button>
      ),
    },
  ];

  return (
    <>
      <section className="panel" aria-labelledby={`${headingId}-summary`}>
        <div className="student-banner">
          <div>
            <p className="eyebrow">{view.term.season} {view.term.academicYear} · Student {view.student.studentId}</p>
            <h2 id={`${headingId}-summary`}>{view.student.fullName}</h2>
            <p className="muted">
              {view.student.studentType} student · {view.student.major ?? 'Undeclared major'} · Semester {view.student.currentSemester}
            </p>
          </div>
          <Badge tone={STATUS_TONES[view.status] ?? 'neutral'}>{view.status}</Badge>
        </div>
        <dl className="metric-grid schedule-metrics">
          <div className="metric"><dt className="detail-label">Registered courses</dt><dd>{view.courses.length}</dd></div>
          <div className="metric"><dt className="detail-label">Total credit hours</dt><dd>{view.totalCreditHours}</dd></div>
          <div className="metric"><dt className="detail-label">Classes per week</dt><dd>{view.calendar.length}</dd></div>
          <div className="metric">
            <dt className="detail-label">Days off</dt>
            <dd className="schedule-days-off">
              {view.daysOff.length > 0 ? view.daysOff.map((day) => <Badge key={day}>{day}</Badge>) : 'None'}
            </dd>
          </div>
        </dl>
        {notice && <p className="notice">{notice}</p>}
        {canRequest && <Link className="button button-secondary schedule-no-print" to="/slot-change-requests">Request a slot change</Link>}
        {view.bachelorProject && <p className="notice">Bachelor project: {view.bachelorProject.season} {view.bachelorProject.academicYear}. This separate activity is not included in course credit hours or the weekly calendar.</p>}
      </section>

      <section className="panel" aria-labelledby={`${headingId}-calendar`}>
        <div className="panel-header">
          <div>
            <h2 id={`${headingId}-calendar`}>Weekly calendar</h2>
            <p className="muted">Select a class to see its course details. Select it again to clear the selection.</p>
          </div>
          <div className="schedule-legend" aria-hidden="true">
            <span className="legend-lecture">Lecture</span>
            <span className="legend-tutorial">Tutorial</span>
            <span className="legend-lab">Lab</span>
          </div>
        </div>
        <WeeklyGrid boxes={boxes} caption={`Weekly schedule of ${view.student.fullName}`} />
      </section>

      <div className="schedule-columns">
        <section className="panel" aria-labelledby={`${headingId}-courses`}>
          <div className="panel-header">
            <h2 id={`${headingId}-courses`}>Registered courses</h2>
          </div>
          <DataTable
            columns={columns}
            rows={view.courses}
            rowKey="code"
            caption="Registered courses and their credit hours"
            emptyTitle="No registered courses"
            emptyDescription="No courses have been added to this schedule yet."
          />
          <p className="schedule-total">Total registered credit hours <strong>{view.totalCreditHours}</strong></p>
        </section>

        <section className="panel schedule-details schedule-no-print" ref={details} tabIndex={-1} aria-labelledby={`${headingId}-details`} aria-live="polite">
          {selected ? (
            <CourseDetails course={selected} headingId={`${headingId}-details`} onClose={() => onSelect(null)} />
          ) : (
            <>
              <h2 id={`${headingId}-details`}>Course details</h2>
              <p className="muted">Select a course in the table or a class in the calendar to see its lecture, tutorial and lab groups.</p>
            </>
          )}
        </section>
      </div>
      {showPreferences && <SchedulingPreferencesPanel studentId={view.student.studentId} termId={view.term.id} />}
    </>
  );
}

// Req 33: a registered course's lecture, tutorial and lab groups, instructors, days, times and rooms
function CourseDetails({ course, headingId, onClose }) {
  return (
    <>
      <div className="panel-header">
        <div>
          <p className="eyebrow">Course details</p>
          <h2 id={headingId}><span className="course-code">{course.code}</span> {course.name}</h2>
          <p className="muted">{course.creditHours} credit hours</p>
        </div>
        <button type="button" className="button button-quiet" onClick={onClose}>Close</button>
      </div>
      <ul className="schedule-groups">
        {course.groups.map((group) => (
          <li key={`${group.type}-${group.groupNumber}`}>
            <div className="schedule-group-title">
              <Badge tone={TYPE_TONES[group.type]}>{group.type}</Badge>
              <strong>Group {group.groupNumber}</strong>
              {group.lectureGroup && <span className="muted">Belongs to lecture group {group.lectureGroup}</span>}
            </div>
            <p className="muted">Instructors: {group.instructors.length > 0 ? group.instructors.join(', ') : 'Not assigned yet'}</p>
            <ul className="schedule-sessions">
              {group.sessions.map((session) => (
                <li key={`${session.day}-${session.startTime}`}>
                  {session.day}, {session.startTime}–{session.endTime}, room {session.room}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}

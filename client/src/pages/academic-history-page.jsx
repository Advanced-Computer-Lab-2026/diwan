import { useId, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { getGradeDetails } from '../config/grading.js';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getAcademicHistory } from '../services/academic-service.js';

const courseTabs = [
  { key: 'completedCourses', label: 'Completed' },
  { key: 'currentCourses', label: 'Current' },
  { key: 'remainingCourses', label: 'Remaining' },
];

export default function AcademicHistoryPage() {
  const { studentId } = useParams();
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getAcademicHistory, [studentId]);
  const [activeTab, setActiveTab] = useState('completedCourses');
  const tabId = useId();
  const tabButtons = useRef([]);
  const isStaff = user?.role === 'advisor' || user?.role === 'coordinator';
  const student = data?.student;
  const baseColumns = [
    { key: 'code', label: 'Course code', render: (course) => <span className="course-code">{course.code}</span> },
    { key: 'name', label: 'Course name', render: (course) => <span className="course-name">{course.name}</span> },
    { key: 'creditHours', label: 'Credit hours' },
  ];

  function handleTabKeyDown(event, index) {
    let nextIndex;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % courseTabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + courseTabs.length) % courseTabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = courseTabs.length - 1;
    else return;
    event.preventDefault();
    setActiveTab(courseTabs[nextIndex].key);
    tabButtons.current[nextIndex].focus();
  }

  return (
    <section className="page-stack" aria-label="Student academic history">
      <PageHeading
        eyebrow="Academic record"
        title="Academic history"
        description="Completed, current and remaining courses."
        backTo={isStaff ? '/students' : '/'}
        backLabel={isStaff ? 'Back to advising students' : 'Back to overview'}
        actions={status === 'success' && student && (
          <Link className="button button-primary" to={`/academic-history/${encodeURIComponent(studentId)}/transcript`}>
            View transcript
          </Link>
        )}
      />
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={status === 'success' && !data}
        emptyTitle="Academic history unavailable"
        emptyDescription="There is no academic record for this student."
      >
        {student && (
          <>
            <section className="panel" aria-labelledby="history-student-heading">
              <div className="student-banner">
                <div>
                  <p className="eyebrow">Student {student.studentId}</p>
                  <h2 id="history-student-heading">{student.fullName}</h2>
                  <a className="inline-link" href={`mailto:${student.email}`}>{student.email}</a>
                </div>
                <Badge tone="info">{student.scheduleStatus}</Badge>
              </div>
              <dl className="metric-grid">
                <div className="metric"><dt className="detail-label">Major</dt><dd>{student.major}</dd></div>
                <div className="metric"><dt className="detail-label">GPA</dt><dd>{student.gpa.toFixed(2)}</dd></div>
                <div className="metric"><dt className="detail-label">Completed hours</dt><dd>{student.completedHours}</dd></div>
                <div className="metric"><dt className="detail-label">Current semester</dt><dd>{student.currentSemester}</dd></div>
              </dl>
              <dl className="detail-grid">
                <div className="detail-item">
                  <dt className="detail-label">Assigned advisor</dt>
                  <dd className="detail-value">
                    {student.advisor ? (
                      <>
                        <span>{student.advisor.fullName}</span>
                        <div><a className="inline-link" href={`mailto:${student.advisor.email}`}>{student.advisor.email}</a></div>
                      </>
                    ) : 'Not assigned'}
                  </dd>
                </div>
                <div className="detail-item">
                  <dt className="detail-label">Academic standing</dt>
                  <dd className="detail-value">{student.academicStanding}</dd>
                </div>
                <div className="detail-item">
                  <dt className="detail-label">Academic status</dt>
                  <dd className="detail-value"><Badge tone={student.academicStatus === 'Probation' ? 'warning' : 'success'}>{student.academicStatus}</Badge></dd>
                </div>
                <div className="detail-item">
                  <dt className="detail-label">Scheduling workflow</dt>
                  <dd className="detail-value">{student.scheduleStatus}</dd>
                </div>
              </dl>
            </section>

            <section className="panel" aria-labelledby="history-courses-heading">
              <div className="panel-header"><h2 id="history-courses-heading">Course history</h2></div>
              <div className="tabs" role="tablist" aria-label="Course history categories">
                {courseTabs.map((tab, index) => (
                  <button
                    key={tab.key}
                    className="tab-button"
                    type="button"
                    role="tab"
                    id={`${tabId}-tab-${tab.key}`}
                    aria-controls={`${tabId}-panel-${tab.key}`}
                    aria-selected={activeTab === tab.key}
                    tabIndex={activeTab === tab.key ? 0 : -1}
                    ref={(element) => { tabButtons.current[index] = element; }}
                    onClick={() => setActiveTab(tab.key)}
                    onKeyDown={(event) => handleTabKeyDown(event, index)}
                  >
                    {tab.label} ({data[tab.key].length})
                  </button>
                ))}
              </div>
              {courseTabs.map((tab) => {
                const columns = tab.key === 'completedCourses'
                  ? [...baseColumns,
                    { key: 'grade', label: 'Grade', render: (course) => course.grade ?? 'Not recorded' },
                    { key: 'numericGrade', label: 'Numeric grade', render: (course) => getGradeDetails(course.grade)?.numericGrade.toFixed(1) ?? 'Not recorded' },
                    { key: 'result', label: 'Result', render: (course) => course.result ?? 'Not recorded' }]
                  : tab.key === 'remainingCourses'
                    ? [...baseColumns,
                      { key: 'prerequisites', label: 'Prerequisites', render: (course) => course.prerequisites.length ? course.prerequisites.join(', ') : 'None' },
                      { key: 'offeringSeason', label: 'Offering season' }]
                    : baseColumns;

                return (
                  <section
                    key={tab.key}
                    role="tabpanel"
                    id={`${tabId}-panel-${tab.key}`}
                    aria-labelledby={`${tabId}-tab-${tab.key}`}
                    hidden={activeTab !== tab.key}
                    tabIndex={0}
                  >
                    {tab.key === 'remainingCourses' && (
                      <p className="notice">Offering seasons describe the curriculum. They do not confirm a published course offering or registration eligibility.</p>
                    )}
                    <DataTable
                      columns={columns}
                      rows={data[tab.key]}
                      rowKey="id"
                      caption={`${tab.label} courses for ${student.fullName}`}
                      emptyTitle={`No ${tab.label.toLowerCase()} courses`}
                      emptyDescription="No courses are recorded in this category."
                    />
                  </section>
                );
              })}
            </section>
          </>
        )}
      </ResourceState>
    </section>
  );
}

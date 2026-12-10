import { useEffect, useRef, useState } from 'react';
import { Calculator, Eraser } from 'lucide-react';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { getMyGpaCalculator, previewMyGpa } from '../services/gpa-calculator-service.js';
import { ADVISING_REASON_LABELS, formatCreditHours } from '../utils/format.js';
import '../styles/gpa-calculator.css';

const formatGpa = (gpa) => (gpa == null ? 'Not available' : gpa.toFixed(2));
const formatAllowance = (hours) => (hours == null ? 'Not available' : formatCreditHours(hours));
const gradeLabel = ({ grade, letter }) => `${grade.toFixed(1)} (${letter})`;

const courseKind = (course) => {
  if (course.previousGrade != null) return `Retake (failed with ${course.previousGrade.toFixed(1)})`;
  return course.current ? 'Current course' : 'New course';
};

// What the projected GPA means for probation and advising, in plain sentences
function outcomeMessages({ projection, studentType }) {
  const { current, projected } = projection;
  const messages = [];
  if (current.standing === 'Probation' && projected.standing === 'Good') {
    messages.push({ tone: 'notice', text: `You would leave probation, and next semester's allowance would rise to ${formatAllowance(projected.allowance)}.` });
    if (studentType === 'Advising' && projection.otherAdvisingReasons.length === 0) {
      messages.push({ tone: 'notice', text: 'Probation would no longer be a reason for advising. Your advisor confirms any change to your advising status.' });
    }
  } else if (current.standing !== 'Probation' && projected.standing === 'Probation') {
    messages.push({ tone: 'notice notice-warning', text: `These grades would put you on probation (GPA 3.70 or above), and next semester's allowance would drop to ${formatAllowance(projected.allowance)}.${studentType === 'Normal' ? ' Probation is a reason for advising.' : ''}` });
  } else if (projected.standing === 'Probation') {
    messages.push({ tone: 'notice notice-warning', text: 'You would stay on probation. To leave it, your GPA must go below 3.70.' });
  } else {
    messages.push({ tone: 'notice', text: 'You would stay in good standing.' });
  }
  if (studentType === 'Advising' && projection.otherAdvisingReasons.length > 0) {
    messages.push({ tone: 'notice notice-warning', text: `You would still be in advising because of: ${projection.otherAdvisingReasons.map((reason) => ADVISING_REASON_LABELS[reason] ?? reason).join(', ')}.` });
  }
  return messages;
}

function CourseTable({ caption, courses, grades, selected, onChange }) {
  const columns = [
    {
      key: 'code',
      label: 'Course',
      render: (course) => <><span className="course-code">{course.code}</span><span className="gpa-calculator-course-name">{course.name}</span></>,
    },
    { key: 'creditHours', label: 'Credit hours', render: (course) => formatCreditHours(course.creditHours) },
    { key: 'kind', label: 'Type', render: courseKind },
    {
      key: 'grade',
      label: 'Expected grade',
      render: (course) => (
        <>
          <label className="sr-only" htmlFor={`grade-${course.id}`}>Expected grade for {course.code}</label>
          <select id={`grade-${course.id}`} className="gpa-calculator-grade" value={selected[course.id] ?? ''} onChange={(event) => onChange(course.id, event.target.value)}>
            <option value="">No grade</option>
            {grades.map((grade) => <option key={grade.grade} value={grade.grade}>{gradeLabel(grade)}</option>)}
          </select>
        </>
      ),
    },
  ];
  return <DataTable caption={caption} columns={columns} rows={courses} emptyTitle="No courses here" emptyDescription="Courses appear here once they are in your study plan or academic record." />;
}

export default function GpaCalculatorPage() {
  const { data, status, error, retry } = useResource(getMyGpaCalculator);
  const [selected, setSelected] = useState({});
  const [result, setResult] = useState(null);
  const [submitError, setSubmitError] = useState('');
  const [calculating, setCalculating] = useState(false);
  const timer = useRef(null);
  const version = useRef(0);

  useEffect(() => () => {
    clearTimeout(timer.current);
    version.current += 1;
  }, []);

  function changeGrade(courseId, grade) {
    const next = { ...selected };
    if (grade === '') delete next[courseId];
    else next[courseId] = Number(grade);
    setSelected(next);
    clearTimeout(timer.current);
    version.current += 1;
    setCalculating(false);
    setResult(null);
    setSubmitError('');
    if (Object.keys(next).length) {
      timer.current = setTimeout(() => calculate(next), 150);
    }
  }

  function clearGrades() {
    clearTimeout(timer.current);
    version.current += 1;
    setCalculating(false);
    setSelected({});
    setResult(null);
    setSubmitError('');
  }

  async function calculate(grades) {
    clearTimeout(timer.current);
    const requestVersion = ++version.current;
    const courses = Object.entries(grades).map(([courseId, grade]) => ({ courseId, grade }));
    if (courses.length === 0) {
      setSubmitError('Choose an expected grade for at least one course.');
      return;
    }
    setCalculating(true);
    setSubmitError('');
    try {
      const { projection } = await previewMyGpa(null, { courses });
      if (version.current === requestVersion) setResult(projection);
    } catch (requestError) {
      if (version.current === requestVersion) setSubmitError(requestError.message);
    } finally {
      if (version.current === requestVersion) setCalculating(false);
    }
  }

  const currentCourses = data?.courses.filter((course) => course.current) ?? [];
  const otherCourses = data?.courses.filter((course) => !course.current) ?? [];
  const missingGpa = data && data.student.gpa == null && data.student.completedHours > 0;

  return (
    <section className="page-stack" aria-label="GPA calculator">
      <PageHeading
        eyebrow="Academic"
        title="GPA calculator"
        description="Choose the grades you expect to see your new GPA. On the GUC scale 0.7 is the best grade and probation starts at 3.70. Nothing is saved."
        backTo="/"
      />
      <ResourceState status={status} error={error} onRetry={retry}>
        {data && (
          <>
            <section className="panel" aria-labelledby="gpa-current-heading">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Now</p>
                  <h2 id="gpa-current-heading">Your current standing</h2>
                </div>
              </div>
              <dl className="metric-grid">
                <div className="metric"><dt className="detail-label">GPA</dt><dd>{formatGpa(data.student.gpa)}</dd></div>
                <div className="metric"><dt className="detail-label">Standing</dt><dd><StatusBadge status={data.projection.current.standing} /></dd></div>
                <div className="metric"><dt className="detail-label">Completed hours</dt><dd>{data.student.completedHours}</dd></div>
                <div className="metric"><dt className="detail-label">Allowance in semester {data.projection.nextSemester}</dt><dd>{formatAllowance(data.projection.current.allowance)}</dd></div>
              </dl>
              {missingGpa && <div className="notice notice-warning" role="status">Your GPA has not been recorded yet, so it cannot be projected. It appears here once the administration records it.</div>}
            </section>

            <form className="panel" aria-labelledby="gpa-grades-heading" onSubmit={(event) => { event.preventDefault(); calculate(selected); }} noValidate>
              <div className="panel-header">
                <div>
                  <p className="eyebrow">What if</p>
                  <h2 id="gpa-grades-heading">Expected grades</h2>
                </div>
              </div>
              <div className="gpa-calculator-section">
                <h3>This semester</h3>
                <CourseTable caption="Current courses" courses={currentCourses} grades={data.grades} selected={selected} onChange={changeGrade} />
              </div>
              <div className="gpa-calculator-section">
                <h3>Retakes and later courses</h3>
                <p className="page-description">A retake replaces the failed grade. A new course adds its credit hours to your GPA.</p>
                <CourseTable caption="Retakes and later courses" courses={otherCourses} grades={data.grades} selected={selected} onChange={changeGrade} />
              </div>
              {submitError && <div className="form-error" role="alert">{submitError}</div>}
              <div className="gpa-calculator-actions">
                <button type="button" className="button button-secondary" onClick={clearGrades} disabled={Object.keys(selected).length === 0}><Eraser size={16} aria-hidden="true" />Clear grades</button>
                <button type="submit" className="button button-primary" disabled={calculating}><Calculator size={16} aria-hidden="true" />{calculating ? 'Calculating...' : 'Calculate GPA'}</button>
              </div>
            </form>

            {result && (
              <section className="panel" aria-labelledby="gpa-result-heading">
                <div className="panel-header">
                  <div>
                    <p className="eyebrow">Estimate</p>
                    <h2 id="gpa-result-heading">Your projected GPA</h2>
                  </div>
                </div>
                <dl className="metric-grid">
                  <div className="metric"><dt className="detail-label">Projected GPA</dt><dd>{formatGpa(result.projected.gpa)}<span className="gpa-calculator-change">Now {formatGpa(result.current.gpa)}</span></dd></div>
                  <div className="metric"><dt className="detail-label">Projected standing</dt><dd><StatusBadge status={result.projected.standing} /></dd></div>
                  <div className="metric"><dt className="detail-label">Courses graded</dt><dd>{Object.keys(selected).length}</dd></div>
                  <div className="metric"><dt className="detail-label">Allowance in semester {result.nextSemester}</dt><dd>{formatAllowance(result.projected.allowance)}<span className="gpa-calculator-change">Now {formatAllowance(result.current.allowance)}</span></dd></div>
                </dl>
                <div className="gpa-calculator-messages" role="status">
                  {outcomeMessages({ projection: result, studentType: data.student.studentType }).map((message) => <div key={message.text} className={message.tone}>{message.text}</div>)}
                  <p className="page-description">This is an estimate from your recorded GPA. Your official GPA is calculated by the university.</p>
                </div>
              </section>
            )}
          </>
        )}
      </ResourceState>
    </section>
  );
}

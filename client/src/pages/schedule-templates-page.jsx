import { useState } from 'react';
import { Badge } from '../components/badge.jsx';
import { DataTable } from '../components/data-table.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { WeeklyGrid } from '../components/weekly-grid.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import {
  assignTemplateStudents,
  createScheduleTemplate,
  getAcademicTerms,
  getScheduleTemplatePreview,
  getStudyGroups,
  getTemplateStudents,
  refreshScheduleTemplate,
  setTemplatePublished,
} from '../services/schedule-template-service.js';

const MAJORS = ['CS', 'DMET'];
const SEMESTERS = [1, 2, 3, 4, 5, 6, 7, 9, 10]; // semester 8 is the bachelor project
const LETTER = { Lecture: 'L', Tutorial: 'T', Lab: 'P' }; // GUC style: L001, T005, P008
const SHORT = { Lecture: 'Lecture', Tutorial: 'Tut', Lab: 'Lab' };

// Reqs 28-30: Coordinator creates, updates and publishes the standard schedule template of a study group,
// and assigns normal students to it.
// Study group N takes Tutorial N, Lab N and their lecture group; the times come from the offerings (req 22).
export default function ScheduleTemplatesPage() {
  const { data: terms, status, error, retry } = useResource(getAcademicTerms);
  // studyGroup: null until the coordinator picks one; kept after saving so the page stays on it
  const [choice, setChoice] = useState({ termId: '', major: 'CS', semester: 5, studyGroup: null });
  const [message, setMessage] = useState(null);
  const [reloads, setReloads] = useState(0);

  // Until the coordinator picks a term, use the newest one (the list comes newest first)
  const termId = choice.termId || terms?.[0]?._id || '';

  function change(field, value) {
    // A different term, major or semester has different study groups, so the pick starts over
    setChoice({ ...choice, termId, studyGroup: null, [field]: value });
    setMessage(null);
  }

  // details: optional extra lines, e.g. one result per assigned student
  function handleSaved(text, studyGroup, details = []) {
    setMessage({ text, details });
    setChoice({ ...choice, termId, studyGroup }); // stay on the study group that was just saved
    setReloads(reloads + 1); // reload, so the dropdown and the preview show the change
  }

  return (
    <section className="page-stack" aria-label="Schedule templates">
      <PageHeading
        eyebrow="Scheduling"
        title="Schedule templates"
        description="Create the standard weekly schedule of a study group. Study group N takes Tutorial N, Lab N and the lecture group they belong to, at the times set in the course offerings."
      />
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={status === 'success' && terms.length === 0}
        emptyTitle="No academic terms"
        emptyDescription="An administrator has to create a term first."
      >
        {terms && terms.length > 0 && (
          <>
            <section className="panel" aria-label="Which semester">
              <div className="filter-bar">
                <div className="filter-select">
                  <label htmlFor="template-term">Term</label>
                  <select id="template-term" value={termId} onChange={(event) => change('termId', event.target.value)}>
                    {terms.map((term) => (
                      <option key={term._id} value={term._id}>{term.season} {term.academicYear}</option>
                    ))}
                  </select>
                </div>
                <div className="filter-select">
                  <label htmlFor="template-major">Major</label>
                  <select id="template-major" value={choice.major} onChange={(event) => change('major', event.target.value)}>
                    {MAJORS.map((major) => <option key={major} value={major}>{major}</option>)}
                  </select>
                </div>
                <div className="filter-select">
                  <label htmlFor="template-semester">Semester</label>
                  <select id="template-semester" value={choice.semester} onChange={(event) => change('semester', Number(event.target.value))}>
                    {SEMESTERS.map((semester) => <option key={semester} value={semester}>Semester {semester}</option>)}
                  </select>
                </div>
              </div>
              {message && (
                <div className="notice" role="status">
                  <p>{message.text}</p>
                  {message.details.length > 0 && <ul>{message.details.map((line) => <li key={line}>{line}</li>)}</ul>}
                </div>
              )}
            </section>
            {/* The key reloads the study groups whenever the choice changes or a template is saved */}
            <SemesterTemplates
              key={`${termId}-${choice.major}-${choice.semester}-${reloads}`}
              termId={termId}
              major={choice.major}
              semester={choice.semester}
              picked={choice.studyGroup}
              onPick={(studyGroup) => setChoice({ ...choice, termId, studyGroup })}
              onSaved={handleSaved}
            />
          </>
        )}
      </ResourceState>
    </section>
  );
}

// The study group dropdown for one term + major + semester
function SemesterTemplates({ termId, major, semester, picked, onPick, onSaved }) {
  const { data: groups, status, error, retry } = useResource(getStudyGroups, [termId, major, semester]);

  // Until the coordinator picks one, show the first study group without a template
  const studyGroup = picked ?? (groups?.find((group) => !group.hasTemplate) ?? groups?.[0])?.number;

  return (
    <ResourceState
      status={status}
      error={error}
      onRetry={retry}
      empty={status === 'success' && groups.length === 0}
      emptyTitle="No study groups"
      emptyDescription={`There are no published offerings with tutorial or lab groups for ${major} semester ${semester} in this term.`}
    >
      {groups && groups.length > 0 && (
        <>
          <section className="panel" aria-label="Study group">
            <div className="filter-bar">
              <div className="filter-select template-group-input">
                <label htmlFor="template-study-group">Study group</label>
                <select id="template-study-group" value={studyGroup} onChange={(event) => onPick(Number(event.target.value))}>
                  {groups.map((group) => (
                    <option key={group.number} value={group.number}>
                      Group {group.number}{group.hasTemplate ? (group.isPublished ? ' (published)' : ' (draft)') : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>
          <StudyGroupPreview
            key={studyGroup}
            termId={termId}
            major={major}
            semester={semester}
            studyGroup={studyGroup}
            onSaved={onSaved}
          />
        </>
      )}
    </ResourceState>
  );
}

// Study group N's week, its problems, Create (req 28) or Update / Publish (req 29), and its students (req 30)
function StudyGroupPreview({ termId, major, semester, studyGroup, onSaved }) {
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getScheduleTemplatePreview, [termId, major, semester, studyGroup]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const slots = data?.slots ?? [];
  const problems = data?.problems ?? [];
  const template = data?.template;
  const name = `${major} semester ${semester}, study group ${studyGroup}`;

  const boxes = slots.flatMap((slot) => slot.sessions.map((session, index) => ({
    key: `${slot._id}-${index}`,
    day: session.day,
    startTime: session.startTime,
    group: `${LETTER[slot.type]}${slot.groupNumber}`,
    course: `${slot.code} ${SHORT[slot.type]}`,
    room: session.room,
    state: 'selected',
  })));

  // Runs one save action; on success the page reloads and shows the message
  async function run(action, successMessage) {
    setSaving(true);
    setSaveError(null);
    try {
      await action();
      onSaved(successMessage, studyGroup);
    } catch (problem) {
      setSaveError(problem);
      setSaving(false);
    }
  }

  const create = () => run(
    () => createScheduleTemplate(user, { termId, major, semester, studyGroup }),
    `Template for ${name} created. It stays unpublished until you publish it.`,
  );
  const refresh = () => run(
    () => refreshScheduleTemplate(user, template._id),
    `Template for ${name} updated to the current offerings.`,
  );
  const publish = (isPublished) => run(
    () => setTemplatePublished(user, template._id, isPublished),
    `Template for ${name} ${isPublished ? 'published' : 'unpublished'}.`,
  );

  const hasProblems = problems.length > 0;
  const hasStudents = template?.assignedStudents > 0;

  return (
    <ResourceState status={status} error={error} onRetry={retry}>
      {data && (
        <>
          <section className="panel" aria-labelledby="template-grid-heading">
            <div className="panel-header">
              <h2 id="template-grid-heading">Study group {studyGroup}: weekly schedule</h2>
              <span className="muted">{slots.length} groups</span>
            </div>
            <WeeklyGrid boxes={boxes} caption={name} />
          </section>

          <section className="panel" aria-labelledby="template-save-heading">
            <div className="panel-header">
              <h2 id="template-save-heading">{template ? 'Template' : 'Create the template'}</h2>
              {template && (
                <Badge tone={template.isPublished ? 'success' : 'neutral'}>{template.isPublished ? 'Published' : 'Draft'}</Badge>
              )}
            </div>

            {hasProblems && (
              <div className="notice notice-warning" role="alert">
                <p>{template ? 'This study group has problems:' : "This study group can't be saved yet:"}</p>
                <ul>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>
              </div>
            )}

            {template?.outOfDate && (
              <div className="notice notice-warning" role="alert">
                <p>The offerings changed since this template was saved. Update it to use the current groups.</p>
                <ul>
                  {template.added.map((group) => <li key={`added-${group}`}>Added: {group}</li>)}
                  {template.removed.map((group) => <li key={`removed-${group}`}>Removed: {group}</li>)}
                </ul>
              </div>
            )}

            {!hasProblems && !template && (
              <p className="notice">No clashes and nothing missing. The template will be created unpublished.</p>
            )}
            {!hasProblems && template && !template.outOfDate && (
              <p className="notice">Up to date with the current offerings.</p>
            )}
            {hasStudents && (
              <p className="muted">
                {template.assignedStudents} student(s) are assigned to this study group, so it can't be updated or unpublished.
              </p>
            )}

            {saveError && (
              <div className="notice notice-warning" role="alert">
                <p>{saveError.message}</p>
                {saveError.errors?.length > 0 && <ul>{saveError.errors.map((problem) => <li key={problem}>{problem}</li>)}</ul>}
              </div>
            )}

            <div className="template-actions">
              {!template && (
                <button type="button" className="button button-primary" onClick={create} disabled={hasProblems || saving}>
                  {saving ? 'Creating…' : `Create template for study group ${studyGroup}`}
                </button>
              )}
              {template?.outOfDate && (
                <button type="button" className="button button-primary" onClick={refresh} disabled={hasProblems || hasStudents || saving}>
                  Update template
                </button>
              )}
              {template && !template.isPublished && (
                <button type="button" className="button button-primary" onClick={() => publish(true)} disabled={hasProblems || template.outOfDate || saving}>
                  Publish
                </button>
              )}
              {template?.isPublished && (
                <button type="button" className="button button-secondary" onClick={() => publish(false)} disabled={hasStudents || saving}>
                  Unpublish
                </button>
              )}
            </div>
          </section>

          {template?.isPublished && (
            <TemplateStudents templateId={template._id} studyGroup={studyGroup} name={name} onSaved={onSaved} />
          )}
        </>
      )}
    </ResourceState>
  );
}

// Req 30: the students in this study group, and the ones who can be assigned (or moved) to it
function TemplateStudents({ templateId, studyGroup, name, onSaved }) {
  const { user } = useAuth();
  const { data: students, status, error, retry } = useResource(getTemplateStudents, [templateId]);
  const [selected, setSelected] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const inGroup = (students ?? []).filter((student) => student.studyGroup === studyGroup);
  const others = (students ?? []).filter((student) => student.studyGroup !== studyGroup);

  function toggle(id) {
    setSelected(selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id]);
  }

  async function assign() {
    setSaving(true);
    setSaveError(null);
    try {
      const results = await assignTemplateStudents(user, templateId, selected);
      const assigned = results.filter((result) => result.ok).length;
      onSaved(`${assigned} of ${results.length} student(s) assigned to ${name}.`, studyGroup, results.map((result) => result.message));
    } catch (problem) {
      setSaveError(problem);
      setSaving(false);
    }
  }

  const studentColumns = [
    { key: 'fullName', label: 'Student' },
    { key: 'studentId', label: 'Student ID' },
    { key: 'email', label: 'GUC email' },
  ];
  const otherColumns = [
    {
      key: 'select',
      label: 'Select',
      render: (student) => (
        <input
          type="checkbox"
          className="table-checkbox"
          checked={selected.includes(student._id)}
          onChange={() => toggle(student._id)}
          aria-label={`Select ${student.fullName}`}
        />
      ),
    },
    ...studentColumns,
    {
      key: 'studyGroup',
      label: 'Current study group',
      render: (student) => (student.studyGroup ? `Group ${student.studyGroup}` : <span className="muted">Not assigned</span>),
    },
  ];

  return (
    <ResourceState status={status} error={error} onRetry={retry}>
      {students && (
        <section className="panel" aria-labelledby="template-students-heading">
          <div className="panel-header">
            <h2 id="template-students-heading">Students</h2>
            <span className="muted">{inGroup.length} in study group {studyGroup}</span>
          </div>

          <h3 className="template-subheading">In study group {studyGroup}</h3>
          <DataTable
            columns={studentColumns}
            rows={inGroup}
            rowKey="_id"
            caption={`Students in study group ${studyGroup}`}
            emptyTitle="No students yet"
            emptyDescription="Assign students from the list below."
          />

          <h3 className="template-subheading">Assign or move students</h3>
          <p className="muted">Active normal students of this major and semester. Students in another group are moved here.</p>
          <DataTable
            columns={otherColumns}
            rows={others}
            rowKey="_id"
            caption="Students who can be assigned"
            emptyTitle="No other students"
            emptyDescription="Every eligible student is already in this study group."
          />

          {saveError && <p className="notice notice-warning" role="alert">{saveError.message}</p>}
          <div className="template-actions">
            <button type="button" className="button button-primary" onClick={assign} disabled={selected.length === 0 || saving}>
              {saving ? 'Assigning…' : `Assign ${selected.length} student(s) to study group ${studyGroup}`}
            </button>
          </div>
        </section>
      )}
    </ResourceState>
  );
}

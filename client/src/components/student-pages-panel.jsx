import { ArrowRight, BookOpen, FolderKanban, CalendarCheck, CalendarDays, CalendarRange, GraduationCap, ListChecks, Send, SquareCheckBig } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLinkFromHere } from '../hooks/use-back-link.js';
import { withResultsUrl } from '../services/student-service.js';
import '../styles/student-pages.css';

// The pages about one advising student, opened from the student's details. Each link
// remembers this page, so its back link returns here.
export default function StudentPagesPanel({ user, studentId, returnTo }) {
  const fromHere = useLinkFromHere();
  const id = encodeURIComponent(studentId);
  const pages = [
    { to: `/academic-history/${id}`, title: 'Academic history', description: 'Completed, current and remaining courses, and the transcript.', icon: BookOpen },
    { to: `/students/${id}/schedule`, title: 'Weekly schedule', description: 'The timetable for the current term.', icon: CalendarDays },
    { to: `/mandatory-courses/${id}`, title: 'Mandatory courses', description: 'Failed and unattended courses that may need registration.', icon: ListChecks },
    { to: `/eligible-courses/${id}`, title: 'Eligible courses', description: 'Courses the student can take next, with their groups.', icon: SquareCheckBig },
    { to: `/students/${id}/advising-schedule`, title: 'Draft schedule', description: 'The advising schedule draft for the next term.', icon: CalendarRange },
    { to: `/students/${id}/bachelor-project`, title: 'Bachelor project', description: 'Eligibility, the Winter or Spring term, and accompanying courses.', icon: FolderKanban },
  ].map((page) => ({ ...page, to: withResultsUrl(page.to, returnTo) }));
  if (user.role === 'advisor') {
    pages.push(
      { to: `/students/${id}/exit-exam-requests/new`, title: 'Request exit exam', description: 'Ask the Coordinator for an exit exam for this student.', icon: Send },
      { to: `/students/${id}/graduation-plan`, title: 'Graduation plan', description: 'The remaining terms until graduation.', icon: GraduationCap },
    );
  }
  return (
    <section className="panel" aria-labelledby="student-pages-heading">
      <h2 id="student-pages-heading">Student pages</h2>
      <div className="workspace-links student-pages-links">
        {pages.map(({ to, title, description, icon: Icon }) => (
          <Link className="workspace-link" key={title} to={fromHere(to)} aria-label={title} aria-describedby={`student-page-${title.replaceAll(' ', '-')}`}>
            <Icon size={18} aria-hidden="true" />
            <div><h3>{title}</h3><p id={`student-page-${title.replaceAll(' ', '-')}`}>{description}</p></div>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>
        ))}
        {user.role === 'coordinator' && (
          <button className="workspace-link student-pages-button" type="button" aria-label="Schedule activity" onClick={() => document.getElementById('schedule-activity')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            <CalendarCheck size={18} aria-hidden="true" />
            <div><h3>Schedule activity</h3><p>Every schedule change, further down this page.</p></div>
          </button>
        )}
      </div>
    </section>
  );
}

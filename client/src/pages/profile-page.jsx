import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { ROLE_LABELS } from '../services/access.js';

export default function ProfilePage() {
  // The account the server returned at login.
  const { user: profile } = useAuth();
  const initials = profile
    ? profile.fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
    : '';

  return (
    <section className="page-stack" aria-label="My profile">
      <PageHeading
        eyebrow="Your account"
        title="My profile"
        description="Your account and academic information, available only to you."
        backTo="/"
        backLabel="Back to overview"
      />
      {profile && (
        <>
          <section className="panel" aria-labelledby="profile-account-heading">
            <div className="student-banner">
              <span className="avatar" aria-hidden="true">{initials}</span>
              <div>
                <p className="eyebrow">Account details</p>
                <h2 id="profile-account-heading">{profile.fullName}</h2>
                <Badge tone="info">{ROLE_LABELS[profile.role] ?? profile.role}</Badge>
              </div>
            </div>
            <dl className="detail-grid">
              <div className="detail-item">
                <dt className="detail-label">Full name</dt>
                <dd className="detail-value">{profile.fullName}</dd>
              </div>
              <div className="detail-item">
                <dt className="detail-label">GUC email</dt>
                <dd className="detail-value">
                  <a className="inline-link" href={`mailto:${profile.email}`}>{profile.email}</a>
                </dd>
              </div>
              <div className="detail-item">
                <dt className="detail-label">Role</dt>
                <dd className="detail-value">{ROLE_LABELS[profile.role] ?? profile.role}</dd>
              </div>
            </dl>
          </section>

          {profile.studentId && (
            <section className="panel" aria-labelledby="profile-student-heading">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Student record</p>
                  <h2 id="profile-student-heading">Academic details</h2>
                </div>
              </div>
              <dl className="detail-grid">
                <div className="detail-item">
                  <dt className="detail-label">Student ID</dt>
                  <dd className="detail-value">{profile.studentId}</dd>
                </div>
                <div className="detail-item">
                  <dt className="detail-label">Student type</dt>
                  <dd className="detail-value">{profile.studentType}</dd>
                </div>
                <div className="detail-item">
                  <dt className="detail-label">Major</dt>
                  <dd className="detail-value">{profile.major ?? 'Not declared'}</dd>
                </div>
                <div className="detail-item">
                  <dt className="detail-label">Current semester</dt>
                  <dd className="detail-value">{profile.currentSemester}</dd>
                </div>
                <div className="detail-item">
                  <dt className="detail-label">GPA</dt>
                  <dd className="detail-value">{profile.gpa != null ? profile.gpa.toFixed(2) : 'Not recorded'}</dd>
                </div>
                <div className="detail-item">
                  <dt className="detail-label">Completed credit hours</dt>
                  <dd className="detail-value">{profile.completedHours ?? 0}</dd>
                </div>
                {profile.academicStanding && (
                  <div className="detail-item">
                    <dt className="detail-label">Academic standing</dt>
                    <dd className="detail-value"><Badge tone={profile.academicStanding === 'Probation' ? 'warning' : 'success'}>{profile.academicStanding}</Badge></dd>
                  </div>
                )}
                {profile.studentType === 'Advising' && (
                  <div className="detail-item">
                    <dt className="detail-label">Assigned advisor</dt>
                    <dd className="detail-value">{profile.advisorId ? 'Assigned' : 'Not assigned yet'}</dd>
                  </div>
                )}
              </dl>
            </section>
          )}
        </>
      )}
    </section>
  );
}

import { AppearancePanel } from '../components/appearance-panel.jsx';
import { Badge } from '../components/badge.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { useResource } from '../hooks/use-resource.js';
import { ROLE_LABELS } from '../services/access.js';
import { getMyProfile } from '../services/auth-service.js';

export default function ProfilePage() {
  const { data: profile, status, error, retry } = useResource(getMyProfile);
  const initials = profile
    ? profile.fullName.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
    : '';

  return (
    <section className="page-stack" aria-label="My profile">
      <PageHeading
        eyebrow="Workspace"
        title="My profile"
        description="Your account, academic information, and appearance settings, available only to you."
        backTo="/"
        backLabel="Back to overview"
      />
      <ResourceState
        status={status}
        error={error}
        onRetry={retry}
        empty={status === 'success' && !profile}
        emptyTitle="Profile unavailable"
        emptyDescription="There is no profile information for this account."
      >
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
                    <dd className="detail-value">{profile.major ?? 'Undeclared'}</dd>
                  </div>
                  <div className="detail-item">
                    <dt className="detail-label">Current semester</dt>
                    <dd className="detail-value">{profile.currentSemester ?? 'Not available'}</dd>
                  </div>
                  <div className="detail-item">
                    <dt className="detail-label">Academic standing</dt>
                    <dd className="detail-value">{profile.academicStanding}</dd>
                  </div>
                  <div className="detail-item">
                    <dt className="detail-label">GPA</dt>
                    <dd className="detail-value">{profile.gpa?.toFixed(2) ?? 'Not available'}</dd>
                  </div>
                  {profile.studentType === 'Normal' && <div className="detail-item"><dt className="detail-label">Assigned advisor</dt><dd className="detail-value">Not applicable</dd></div>}
                  <div className="detail-item">
                    <dt className="detail-label">Schedule status</dt>
                    <dd className="detail-value">{profile.workflowStatus ?? 'Not available'}</dd>
                  </div>
                </dl>
              </section>
            )}
            {profile.role === 'advising-student' && (
              <section className="panel" aria-labelledby="profile-advisor-heading">
                <div className="panel-header"><h2 id="profile-advisor-heading">My advisor</h2></div>
                <dl className="detail-grid">
                  <div className="detail-item"><dt className="detail-label">Assigned advisor</dt><dd className="detail-value">{profile.advisor?.fullName ?? (profile.advisorId === null ? 'Unassigned' : 'Not available')}</dd></div>
                  {profile.advisor && (
                    <div className="detail-item"><dt className="detail-label">GUC email</dt><dd className="detail-value"><a className="inline-link" href={`mailto:${profile.advisor.email}`}>{profile.advisor.email}</a></dd></div>
                  )}
                </dl>
                {!profile.advisor && (
                  <p className="muted">{profile.advisorRemoved
                    ? 'Your advisor is being changed. Your coordinator will assign a new advisor.'
                    : profile.advisorId === null ? 'Your coordinator has not assigned you an advisor yet.' : 'Your advisor’s contact information is not available.'}</p>
                )}
              </section>
            )}
          </>
        )}
      </ResourceState>
      <AppearancePanel />
    </section>
  );
}

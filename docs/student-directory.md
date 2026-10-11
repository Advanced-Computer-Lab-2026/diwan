# Student Directory: Requirements 6-9

## Scope and Permissions

- Administrator and Coordinator: all Normal and Advising Students, including inactive accounts.
- Advisor: all Advising Students, including students assigned to other Advisors.
- Student: no directory or general student-detail API access.
- Inactive actors cannot authenticate or use protected routes.
- `/students` is the shared directory. Administrator/Coordinator/Advisor selection opens `/students/:studentId`.
- Advisors retain academic-history links. Coordinator academic links are limited to Advising Students.
- Administrator academic-history/transcript access remains denied.
- Academic history and transcripts are loaded from academic records.
- General details are read-only; account activation and other workflow actions are outside this change.

Browser-only sample identities, fixture authentication/data, and simulated data
controls were removed. Database accounts created by the existing seed are retained.
Sessions are verified by the backend JWT cookie and restored through `GET /api/auth/me`.

## Directory Behavior

Rows show full name, GUC email, student ID, student type, major, current semester,
assigned Advisor when applicable, workflow status, blocking step, and last update.
Academic standing and account status are also visible.

Search matches literal case-insensitive substrings in student ID, full name, or
email. All selected filters combine with AND, and apply to the entire permitted
dataset before pagination. Pages contain at most 25 students, ordered by full name,
student ID, and internal ID. The total match count is shown.

Search, filters, and page are stored in the URL. Student details and academic links
preserve a validated directory-return URL. Changing a search/filter resets page 1.

Filter options cover the entire permitted dataset, not just the visible page or
current search. Unassigned Advisor matches only Advising Students without an
assignment; Normal Students display Not applicable. Missing major is Undeclared.
Standing is Good below GPA 3.70, Probation at or above 3.70, and Not available when
GPA is absent. This directory rule does not change the shared model virtual.

## Workflow and Time

The source term is the one the weekly schedule uses: the term running today,
otherwise the next term to start, otherwise the most recently started term. When
two terms are running, the one that started later is used. A schedule from another
term is not substituted.

With a current term, Advising Students without a schedule are Not Started. Their
blocking step is Advisor assignment or Advisor course selection. Existing Draft,
Ready for Student Review, and Processed schedules are mapped to their corresponding
statuses. Normal Students are Schedule Assigned only when the current schedule is
Processed or has a review-ready template with assigned slots; Draft is not assignment.
Missing source data is displayed as Not available, never as a completed action.

Swap, change-request, approval, payment, deferral, and reopening workflow sources
do not exist yet. Their statuses are not fabricated or advertised as supported
filter choices. The API accepts canonical requirement-6 workflow filters, but
unsupported states currently return no matches. Full requirement-6 workflow
coverage remains incomplete until those features provide authoritative records.

Last update is the latest student creation/update or relevant current-term schedule
update. Student-record timestamps include authentication/password-reset changes.
API timestamps are UTC ISO strings; the UI formats them explicitly in Africa/Cairo,
including daylight-saving adjustments.

## API Contract

All student routes require `protect` and the appropriate staff role. Backend roles
are `admin`, `coordinator`, and `advisor`; frontend role normalization is not an
authorization boundary. List/detail responses use an explicit field allowlist and
do not expose passwords, reset codes, wallet balances, or assignment history.

`GET /api/students` accepts these single-value query parameters:

| Parameter | Values |
| --- | --- |
| `q` | Literal substring, trimmed, at most 200 characters |
| `studentType` | `Normal`, `Advising` |
| `advisor` | Advisor ObjectId, `me` (advisors only), or `unassigned` |
| `major` | `CS`, `DMET`, `undeclared` |
| `advisingReason` | `probation`, `failedCourses`, `unattendedCourses`, `undeclaredMajor`, `transfer` |
| `pendingRequestType` | `none` |
| `currentSemester` | Positive integer |
| `academicStanding` | `Good`, `Probation`, `not-available` |
| `workflowStatus` | Canonical requirement-6 label or `not-available` |
| `blockingStep` | `Advisor assignment`, `Advisor course selection`, `Student review`, `None`, `not-available` |
| `accountStatus` | `active`, `inactive` |
| `page` | Positive integer; defaults to 1 |

Unknown, malformed, repeated, or structured parameters are rejected with 400.
Empty filter values mean no restriction. The response is:

```js
{
  students: [student],
  total: 28,
  page: 1,
  pageSize: 25,
  filterOptions: {
    studentType: [{ value: '', label: 'All student types' } /* ... */],
    advisor: [], major: [], currentSemester: [], academicStanding: [],
    workflowStatus: [], blockingStep: [], accountStatus: [],
    advisingReason: [], pendingRequestType: []
  },
  term: null // or { id, season, academicYear }
}
```

Every filter option array begins with an empty-value All option. Student fields are:

```js
{
  id, studentId, fullName, email, studentType, major, currentSemester,
  advisor, // null or { id, fullName, email }
  advisingReasons, // array of advising reason values
  academicStanding, accountStatus,
  workflowStatus, blockingStep, // null when unavailable
  lastUpdated // UTC ISO string, or null
}
```

`GET /api/students/:studentId` uses the public student ID, such as `64-12345`, not
the MongoDB ObjectId, and returns `{ student, term }`. Invalid IDs/query parameters
return 400; nonexistent or out-of-scope students return 404. Unauthenticated access
returns 401, and disallowed roles return 403. Advisors outside the advising system are
denied list and detail access. Read-only routes do not modify records.

## Verification

Backend tests use isolated MongoDB fixtures for permissions, inactive accounts,
eight combined filters, search escaping, query validation, pagination, term and
workflow mapping, timestamps, session fields, cookie security, and secret exclusion.
Frontend tests cover real session transport, permissions, filtering, navigation
restoration, unknown data, and unsupported academic/workflow states.

Live local checks confirmed Administrator/Coordinator access to 28 seeded students,
Advisor access to 14 Advising Students, and student directory denial. Browser checks
covered real login/logout, reload, student routes, preserved results, and mobile
layout, without modifying database records.

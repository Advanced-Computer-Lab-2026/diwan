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

Status is derived on every read by `getWorkflowStatus` in
`services/student-workflow.js` from the current-term schedule and the append-only
`StudentWorkflowEvent` rows (AGENTS.md section 8). It is never stored.

- Normal Students: Not Assigned without a schedule; Schedule Assigned once the schedule
  is Processed or has a review-ready template with assigned slots (Draft is not
  assignment); then Swap Request Open, Swap Completed, Swap Withdrawn or Swap Expired
  from the latest swap request. An open request past the swap deadline day reads as
  Swap Expired.
- Advising Students: Not Started without a schedule, then Draft, Ready for Student
  Review, Change Request Pending, Pending Approval, Awaiting Payment Choice, Deferred
  to Next Installment, Ready to Process, Processed and Reopened. Precedence is Processed,
  Reopened, Change Request Pending, Pending Approval, Awaiting Payment Choice, Deferred,
  then the schedule's own state. Decision: a Ready for Student Review schedule becomes
  Ready to Process once the advising deadline day has passed (student review and
  slot-change requests close then). Reopened lasts until the draft is validated again.

Blocking steps: Coordinator must assign a group, Swap acceptance by a matching student,
Advisor assignment, Advisor course selection, Student review, Slot-change decision,
Coordinator approval, Student payment choice, Schedule processing, None. Missing source
data is displayed as Not available, never as a completed action.

Pending request types (req 52) are read from the request collections: pending
slot-change, extra-hours and mandatory-course-removal requests and extra-hours payment
choices in the current term, pending exit-exam requests, and open swap requests before
the swap deadline. Options list only the types of the student types in scope.

Last update is the latest student creation/update, current-term schedule update or
current-term workflow event. Student-record timestamps include authentication/password-reset changes.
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
| `pendingRequestType` | `slotChange`, `extraHours`, `mandatoryCourseRemoval`, `paymentChoice`, `exitExam`, `swap`, `none` |
| `currentSemester` | Positive integer |
| `academicStanding` | `Good`, `Probation`, `not-available` |
| `workflowStatus` | Canonical requirement-6 label or `not-available` |
| `blockingStep` | A blocking-step label above, or `not-available` |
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

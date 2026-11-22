# Draft Course Addition (Requirement 71)

Advisors in the advising system and Coordinators can add a course from the
existing **Eligible courses** page. The action selects the course only: it does
not assign lecture/tutorial/lab groups, reserve seats, or process the schedule.

## Preconditions

- An advising student's schedule must already exist for the selected term and
  have status `Draft`. This feature does not create or reopen a schedule.
- The selected term's advising deadline must remain open under the inclusive
  Cairo-calendar-day policy. Closed-term eligibility reads remain available.
- All current failed/unattended mandatory candidates must already be selected,
  using the existing latest-result policy. Unoffered candidates are not silently
  waived. Mandatory selection and approved-removal workflows remain owned by
  requirements 63 and 64-69; no approval is fabricated when they are unavailable.
- Eligibility is recomputed on the server for every addition, using requirement
  70's confirmed exact-major/semester cohort rule and published term offering,
  season, prerequisites, completion, and curriculum progression checks.
- The prospective selection must fit the server-calculated standard allowance.
  Semesters 3-4 allow 34 hours, 5-6 allow 30, semester 7 allows 28, and semester 8
  onward allows 24. GPA at or above 3.70 reduces that allowance by 25%, rounded up.
- Missing/invalid GPA, unspecified semester-1/2 allowances, unresolved selections,
  invalid credit hours, and malformed schedule revisions block writes with an
  explanation instead of granting an assumed allowance.

Hour totals count each course once across explicit `selectedCourseIds` and
courses reached through same-term `slotIds`. Mandatory selections consume the
same budget. The bachelor project itself has no invented credit-hour value.

## Financial Boundary

Only the standard-allowance path is available in this implementation. There is
not yet an authoritative extra-hours activation model. Over-budget additions and
all bachelor-project companion additions remain blocked, even when a companion
would fit inside the ordinary allowance.

Coordinator approval alone, wallet history, workflow events, and client-supplied
approval/payment fields never establish usable extra hours. The extra-hours
owners must supply course-specific, term-specific activation after successful
payment or confirmed installment deferral before this path can be extended.

## API

```http
POST /api/schedules/students/:studentId/courses
Content-Type: application/json
```

```json
{
  "termId": "<academic-term-ObjectId>",
  "courseId": "<course-ObjectId>",
  "version": 4
}
```

The body accepts only those three fields. IDs and the non-null revision are
validated without coercion. Successful writes return 200 with the complete,
refreshed eligible-course DTO, including selection flags, the new revision, and
standard-hour context. Missing resources return 404; stale revisions, duplicates,
non-editable drafts, and unmet addition rules return 409. Invalid input returns
400. Administrators and students have no write access.

The read DTO now also includes:

- `draft`: status, revision, overall editability, blocking reasons, selected
  hours, allowed standard hours, and remaining standard hours. Unknown values
  remain `null`, not zero.
- `courses[].canAdd` and `courses[].blockingReasons`: candidate-specific action
  availability. A course can remain academically eligible while adding it is
  blocked by the draft, mandatory-first gate, or budget.

## Concurrency

Course additions, bachelor-project edits, and offering mutations share a
per-term queue in the same API process. Each addition also uses a conditional
MongoDB update matching the schedule revision, status, timestamp, and selection
snapshots. Successful writes increment `__v`; concurrent clients must reload
rather than overwrite another editor's work.

After writing, the server rechecks the selected course, deadline, and budget.
If these changed during a cross-process write, it conditionally restores only
its own selection change. The rollback requires the exact expected selection,
revision, status, and slot/project context. If another writer changed that
state, it preserves the other writer's work and reports a conflict requiring
draft review rather than blindly reverting it.

Offering deletion and unpublication guards now recognize explicit slotless
course selections as dependencies, as well as assigned teaching slots. Their
existing post-write dependency checks remain in place.

This follows the repository's standalone-MongoDB deployment. The queue is not a
distributed lock and the compensation protocol is not a multi-document
transaction. Lifecycle validation must still recheck academic, offering, hour,
and financial rules before review or processing. Future schedule writers must
participate in the shared revision protocol.

## Frontend

The existing term picker and results-navigation context are preserved. Each
unselected eligible row has an Add action; selected rows show **Already
selected**. Blocked additions show server-provided reasons without hiding the
academic list. Selections and hour totals update only after server confirmation.

While adding, all Add actions and the term picker are disabled, navigation is
blocked, and refreshing triggers the existing pending-save warning. A failed or
uncertain response locks additions until an explicit **Reload courses** read
succeeds; it never automatically replays the write.

## Verification

From `server/`:

```sh
DOTENV_CONFIG_PATH=/dev/null npm test
```

From `client/`:

```sh
npm test
npm run lint
npm run build
DOTENV_CONFIG_PATH=/dev/null node src/test/draft-course-addition.browser.js
DOTENV_CONFIG_PATH=/dev/null node src/test/eligible-courses.browser.js
DOTENV_CONFIG_PATH=/dev/null node src/test/bachelor-project.browser.js
```

The browser fixtures represent drafts and mandatory selections already persisted
by the upstream workflow. They use real login, Express, Vite, and disposable
MongoDB without mocked APIs, application seeding, development `.env` access, or
development-data writes. They do not create a substitute draft-creation UI.

Approved mandatory removals are loaded for the current student and term before
course and slot validation. They no longer block other course additions. Pending,
rejected, other-student and other-term removals grant no exemption; full academic
history remains available for prerequisites and completed-course filtering.

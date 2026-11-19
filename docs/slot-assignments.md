# Slot Assignments (Requirements 75-78)

Active advising-member Advisors and Coordinators open a selected or eligible
course's slots from **Eligible courses** (the calendar icon). This opens its own
page, `/eligible-courses/:studentId/courses/:courseId/slots?termId=`, with every
group placed on the Saturday–Thursday × five-period `WeeklyGrid` (assigned groups
filled, available ones in their type colour, blocked ones faded). Clicking a box
shows its sessions, remaining seats, lecture group and blocking reasons, and its
one action: assign, change, or remove that Lecture, Tutorial, or Lab component.
Previewing an unselected course never selects it, creates a draft, or reserves a
seat.

## Rules

- Writes require an existing Draft, its exact revision, and an open advising
  deadline. The deadline day is inclusive in Cairo.
- Every group includes all its weekly sessions and consumes exactly one seat.
  Required components and session counts follow the current catalogue hours.
- All groups remain visible, including assigned, full, clashing, and incompatible
  groups. Remaining capacity is the global count, including zero for a student's
  own full group. Invalid stored metadata is diagnostic, not permission to write.
- Assignment and replacement revalidate publication, exact cohort, progression,
  prerequisites, mandatory selections, credit allowance, and every retained
  timetable session. Replacement excludes its outgoing group from clash checks.
- A Tutorial or Lab of a lecture-bearing course requires its matching assigned
  lecture. Lecture-free courses do not need an artificial parent.
- Remove dependent children before replacing or removing their lecture. There is
  no automatic cascade or selection of replacement groups.
- Removal retains the course selection, even after its final legacy slot is
  removed. Mandatory courses can lose an individual slot without losing their
  protected course selection. Incomplete schedules stay Drafts.
- Cleanup does not require GPA, publication, prerequisites, or financial
  entitlement, but ownership, revision, deadline, parent safety, and valid seat
  counters must still permit it.
- Extra-hours activation is not integrated. Approval, wallet balance, and fake
  persisted entitlement fields do not authorize over-budget acquisitions or
  bachelor-project companion slots.

## Atomicity

All slot writes require MongoDB replica-set or sharded transaction support.
Standalone MongoDB supports read-only previews; mutations return 503 without
changing any records. Nothing starts, converts, migrates, or seeds a database.

The transaction reloads the draft and rules, conditionally claims the new seat
before releasing the old one, and updates the schedule with revision and raw
snapshot checks. The whole operation commits or rolls back. Duplicate clicks
and stale revisions cannot release or reserve a second seat. Competing students
cannot exceed a group's final available seat.

Observed actor, student, term, offering, catalogue, academic-record, and slot
dependencies are conditionally touched in the transaction to prevent concurrent
metadata updates from committing against an unchecked snapshot. These touches
advance their `updatedAt` and, where present, safe `__v` values; no academic,
identity, financial, or workflow values are changed by those guards.

A late primary/majority read also detects changes to academic-record membership
since the transaction snapshot. There is currently no runtime academic-record
import endpoint. Any future importer must update the Student revision in the
same transaction, including for inserted/deleted records, to serialize the final
commit window. Arbitrary direct database writes after the late check are not
serialized by this feature.

## API

All methods use `/api/slot-assignments/students/:studentId/courses/:courseId`.
The student identifier is public; course, term, and slot identifiers are MongoDB
ObjectIds. Students and Administrators have no access to this staff API.

| Method | Input | Action |
| --- | --- | --- |
| `GET` | Query `termId` | Preview course groups and the workspace |
| `POST` | `termId`, `version`, `slotId`, `definitionToken` | Assign an unassigned component |
| `PATCH` | POST fields plus `currentSlotId` | Replace that component's current group |
| `DELETE` | `termId`, `version`, `slotId`, `definitionToken` | Remove one assigned group |

Bodies reject unknown fields, coercion, identity overrides, and client-provided
capacity or status values. The server-issued definition token detects changes
to the group's confirmed definition, but excludes ordinary seat-count changes.

Success returns 200 with `workspace`, `course`, `transactionsSupported`,
`blockingReasons`, and `groups`. The workspace is the existing selected/eligible
course DTO, including authoritative hours, draft revision, and save timestamp.
Group DTOs expose sessions, parent requirements, actual capacity, assignment
state, action permissions, and separate acquisition/removal reasons.

Invalid input returns 400, authentication/authorization failures 401/403, missing
resources 404, stale or blocked actions 409, and unsupported transactions 503.

## Workflow Boundary

No draft creation, mandatory selection, or removal workflow is added or modified.
Slot assignment reads and writes the draft's shared `courseIds` list (the same list
used by mandatory-course selection and course addition/removal). Removing a course's
last slot keeps the course in `courseIds` (Req 78).

Every slot mutation has a confirmation dialog. Course and slot actions share one
in-flight lock and navigation guard. A successful response replaces the full
workspace. An uncertain or inconsistent response requires explicit **Reload
courses**, invalidates the preview, and is never automatically replayed.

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
NODE_ENV=test DOTENV_CONFIG_PATH=/dev/null node src/test/slot-assignment.browser.js
```

API tests use disposable standalone and replica-set memory deployments. Browser
tests use a disposable replica set, ephemeral Express/Vite ports, and isolated
persisted Draft fixtures. No development database, development API, environment
file, runtime seed, or Group 3 creation action is used.

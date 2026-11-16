# Draft Course Removal (Requirement 72)

Advisors in the advising system and Coordinators can remove selected
non-mandatory courses from an existing Draft using **Eligible courses**.
The separate **Selected courses** table includes mandatory, slot-only,
unpublished, completed, and currently ineligible selections. Academic eligibility
being unavailable does not hide the selected list.

## Removal Rules

- The selected term must exist, the schedule must remain a Draft with the exact
  submitted revision, and its inclusive Cairo-day advising deadline must be open.
- Latest failed/unattended results make a course mandatory and protect it from
  removal. Latest-year/makeup ordering is shared with the existing mandatory
  candidate workflow. Unknown results block removal rather than imply a waiver.
- Removal does not require a known GPA, a valid allowance, all other mandatory
  courses selected, publication, prerequisites, bachelor eligibility, or finance
  activation. It remains possible to repair an invalid or over-budget draft.
- Each course is listed once across explicit selections and assigned slots.
  Removal deletes every explicit occurrence and every assigned group belonging
  to that course, without deleting catalogue courses or academic results.
- Valid orphan catalogue IDs remain visible with unavailable summary fields and
  may be removed when their identity and mandatory status are unambiguous.
- Missing slots/offerings and wrong-term slot relationships block unsafe cleanup
  with diagnostic reasons. Invalid counters prevent releasing unconfirmed seats.
- No refunds, payment decisions, approval overrides, or workflow events are
  invented. Future activated extra-hours cancellation must use its authoritative
  finance integration rather than infer entitlement from wallet history.

## Atomic Seat Release

Courses with assigned lecture/tutorial/lab slots are removed in a MongoDB
transaction. The schedule revision and selection/slot references, plus one
`assignedCount` decrement per distinct assigned slot, commit or abort together.
Duplicate references and multiple weekly sessions do not release extra seats.
Unrelated groups and other students' assignments are untouched.

The transaction reloads authoritative inputs using its session, performs queries
sequentially, and uses conditional writes. Driver write-conflict retries reload
the snapshot and do not double-release seats. Counter edits use `$inc`; they do
not restore old counter snapshots over another student's concurrent reservation.

On standalone MongoDB, assigned-slot removal is explicitly disabled and the API
returns 503 without making changes. Slotless removal needs only one schedule
document and remains available with revision/snapshot guards. Its deadline and
mandatory status are rechecked after writing; conditional compensation preserves
intervening changes and reports review-required conflicts instead of blind
rollback. Future academic-record/lifecycle writers must coordinate with the
shared schedule-revision protocol.

## Optional Local Replica Set

The existing local database is not converted, restarted, migrated, or reseeded by
this feature. The optional Compose service creates a **separate** development
database on port **27018**, with its own volume. The supplied configuration is
for a Node API running on the host and is not production deployment guidance.

From the repository root, with Docker Compose available:

```sh
docker compose -f compose.mongo-rs.yml up -d --wait
```

To use that separate instance, configure the API's database connection as:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27018/diwan?replicaSet=diwan-rs
```

Restart the API after changing its connection. This instance begins empty; your
existing port-27017 data and login accounts are not copied. Import data only
through a deliberate migration process. The application seeder is destructive
and is appropriate only for intentionally disposable data.

To stop the optional service without removing its volume:

```sh
docker compose -f compose.mongo-rs.yml down
```

No Compose service is started automatically by the application or tests.

## API And UI

```http
DELETE /api/schedules/students/:studentId/courses
Content-Type: application/json
```

```json
{
  "termId": "<academic-term-ObjectId>",
  "courseId": "<selected-course-ObjectId>",
  "version": 4
}
```

The body accepts only these fields, without coercion or approval/capacity
overrides. Success returns 200 with the refreshed eligible/selected lists, hour
totals, and revision. Invalid requests return 400; missing students/terms return
404; stale, protected, or unselected targets return 409. Administrators and
students have no mutation permission.

GET and successful mutation DTOs now include `selectedCourses`, `selectionIssues`,
and independent `draft.canRemove` / `draft.removalBlockingReasons`. The selected
rows expose mandatory classification, assigned-slot count, removal availability,
and blocking reasons. Unknown catalogue fields remain `null`, not invented
values or zero-hour courses.

Every removal uses a confirmation dialog. Assigned-slot removals warn about
removing the teaching groups and releasing seats. While a request is pending,
Add/Remove actions, term changes, and route navigation are blocked. The UI never
optimistically deletes rows. A failed or uncertain response closes confirmation
and requires explicit **Reload courses** before either type of write can resume;
the request is not automatically replayed.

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
DOTENV_CONFIG_PATH=/dev/null node src/test/draft-course-removal.browser.js
DOTENV_CONFIG_PATH=/dev/null node src/test/draft-course-addition.browser.js
DOTENV_CONFIG_PATH=/dev/null node src/test/eligible-courses.browser.js
DOTENV_CONFIG_PATH=/dev/null node src/test/bachelor-project.browser.js
```

Removal API/browser tests use isolated `MongoMemoryReplSet` fixtures to verify
real transactions, rollback after a partial counter update, concurrent seat
changes, stale revisions, and exactly-once release. Standalone fixtures verify
slotless cleanup and refusal of assigned-slot removal. Browser flows use real
login, Express, and Vite without mocked APIs or development-data changes.

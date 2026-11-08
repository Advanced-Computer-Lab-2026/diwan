# Eligible Courses (Requirement 70)

Advisors in the advising system and Coordinators can open **Eligible courses**
from an advising student's details page. Requirement 70 supplies the read-only
academic list; [requirement 71](draft-course-addition.md) adds guarded actions for
existing editable drafts on the same page.

## Eligibility Rules

- An actual published offering must exist in the selected term, and the course's
  catalogue offering seasons must include that term's Winter, Spring, or Summer.
- The offering must contain one `eligibleGroups` entry matching both the student's
  declared major and exact recorded current semester. Earlier-cohort membership
  alone is insufficient. This policy was explicitly confirmed for requirement 70.
- The course's study-plan entry for that major must be at or below the student's
  recorded semester. Selecting a future term does not automatically advance it.
- Completion and prerequisites use `latestCourseRecords`, the ordering already
  shared by mandatory candidates and bachelor eligibility: academic year first,
  then Winter, Spring, Summer, Makeup 1, Makeup 2. These are current-record checks,
  not a reconstruction of historical eligibility as of a selected past term.
- Latest-passed courses are completed and excluded. Latest-failed/unattended
  courses belong to the separate mandatory-course list and are also excluded.
  A latest `current` result is not completion; an otherwise eligible current
  course may appear, but never satisfies a prerequisite.
- Every prerequisite must resolve to a catalogue course with a latest `passed`
  result. Selecting it in this or another draft does not satisfy it.
- A missing major or invalid semester returns explicit unavailability reasons
  rather than guessing eligibility. Missing or invalid course references cannot
  satisfy prerequisites or create synthetic course entries.
- Existing selections are marked using the union of `selectedCourseIds` and
  assigned slots in the selected term. They are not silently added or removed.
- When a bachelor project is selected, the existing shared companion policy also
  applies: at most two core and two permitted humanities, four total. Candidates
  violating those limits are excluded. Invalid existing companion selections
  return explanatory unavailability reasons.

## API

```http
GET /api/eligible-courses/students/:studentId?termId=<academic-term-ObjectId>
```

The public student ID and the single required `termId` are validated. Unknown
query fields are rejected. Administrators, students, and Advisors removed from
the advising system cannot access this endpoint. Active advising staff may view
any advising student, not just their assigned students.

The response contains the safe student summary, selected term, project-selection
flag, unavailability reasons, and a course-code-sorted list. Each course includes
its ID, offering ID, code, name, hours, type, planned semester, offering seasons,
prerequisite summaries, existing-selection flag, and bachelor-extra-hours flag.
Requirement 71 adds draft/revision/hour context and candidate-specific `canAdd`
and `blockingReasons` fields; a blocked write does not hide academic eligibility.
Requirement 72 adds an independent selected-course list and removal availability,
including cleanup of courses that no longer appear in the academic list. See
[course removal and transaction setup](draft-course-removal.md).

Missing students or terms return 404, invalid requests return 400, and a valid
context with no matching courses returns 200 with an empty list.

## UI And Boundaries

The page is `/eligible-courses/:studentId`. Its `termId` query parameter preserves
explicit term selection across reloads and browser navigation, while `returnTo`
preserves the student-directory filters. Without an explicit selection, it picks
the running term using inclusive Cairo calendar days, otherwise the next term,
otherwise the latest past term.
Summer and closed advising periods remain available because this is a read.

Reads never create a draft or alter selected courses, slots, capacities, wallets,
or workflow state. Full teaching slots do not make a course academically
ineligible; availability and atomic seat assignment belong to requirements 75-78.

The list does not grant extra hours or establish final affordability. Bachelor
companions still require approval and successful payment or confirmed installment
deferral. Other courses remain subject to the student's hour allowance. Course
additions revalidate these rules at write time and preserve mandatory selection,
credit-hour, bachelor, and finance constraints.

Approved mandatory-course removals are not implemented yet; this list does not
invent waivers or override the existing mandatory candidate policy.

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
DOTENV_CONFIG_PATH=/dev/null node src/test/eligible-courses.browser.js
DOTENV_CONFIG_PATH=/dev/null node src/test/bachelor-project.browser.js
```

The browser scripts use real login, Express, and Vite on ephemeral ports with
disposable MongoDB fixtures. They do not mock APIs, read development `.env`
secrets, run the application seeder, or modify the development database. The
eligible-course scenarios cover both staff roles, Winter/Spring/Summer and two
academic years, academic filters, selection labels, read-only persistence,
navigation, and desktop/mobile layouts.

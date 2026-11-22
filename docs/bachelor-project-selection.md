# Bachelor Project Selection (Requirement 60)

Advisors in the advising system and Coordinators can manage the bachelor project
from an advising student's details page. Administrators and students cannot edit it.

## Behaviour

- The project is a separate activity on an actual Winter or Spring schedule. Its
  season and academic year come from that schedule's term. No course code, credit
  hours, or teaching slots are invented for it.
- Req 60 decision: one project selection per student and academic year, in Winter
  or Spring. Remove the existing selection before choosing the other season.
  Existing duplicate selections remain visible and can be removed individually;
  no automatic cleanup deletes a draft or its courses.
- Writes use a MongoDB transaction and serialize on the student document, so
  simultaneous selections in different terms cannot both succeed. They require
  replica-set or sharded transaction support, as do slot writes. Standalone reads
  still work; standalone writes return 503 without changing selections. Student
  and term guard revisions/timestamps may advance; academic values do not change.
- Selection creates a minimal Draft if one does not already exist. Removing the
  project preserves the draft, selected courses, and assigned slots.
- Edits require an open advising deadline, using the existing Cairo-day policy,
  and a Draft schedule. Drafts remain hidden from students.
- Eligibility uses the latest academic result per course, sharing the ordering
  used by mandatory-course candidates. All semester 1-6 courses for the declared
  major must be passed, except at most two failed non-English courses. All four
  English courses, including RPW, must be passed. Missing academic evidence blocks
  eligibility rather than inferring completion from semester or completed hours.
- Existing companion courses are counted once across `selectedCourseIds` and
  assigned slots. The limits are two core, two permitted humanities, and four
  total. Other humanities and electives are rejected. Permitted humanities are
  the catalogue's German courses, Seminar, Introduction to Management, and Project
  Management. Seminar uses an exact, case-insensitive name because the supplied
  curriculum has no concrete course code for it.

## API

`GET /api/bachelor-projects/students/:studentId` returns eligibility, explanatory
course lists, and all Winter/Spring terms with their selection, draft version,
editability, companion counts, and validation issues. Reads do not create drafts.

`PUT /api/bachelor-projects/students/:studentId` accepts only:

```json
{
  "termId": "<academic term ObjectId>",
  "selected": true,
  "version": null
}
```

Use `version: null` only when no schedule exists; otherwise send the version from
the latest response. Set `selected: false` to undo. A concurrent or stale edit
returns 409; reload before retrying. The response has the same shape as GET.

## Integration Boundaries

- `StudentSchedule.selectedCourseIds` is the shared course-selection list for
  incomplete drafts. Requirements 63 and 70-74 should reuse it rather than create
  a separate bachelor-companion list. Existing slot-based schedules remain valid.
- Subsequent course writers must call `bachelorCompanions` when a project is
  selected and use conditional writes that respect the schedule revision.
- [Requirement 71](draft-course-addition.md) supplies standard-budget course
  additions. Bachelor-companion additions remain blocked until extra-hours
  activation is integrated; this panel does not introduce a competing picker.
- Every accompanying course requires extra-hours approval and successful payment
  or confirmed installment deferral. This endpoint never approves requests,
  activates extra hours, charges a wallet, or adds usable courses. The finance and
  schedule-lifecycle owners must enforce authoritative activation before review
  and processing. Approval alone is insufficient.
- The default seed has incomplete academic histories, so it does not establish
  bachelor eligibility for a positive manual demo. Do not relax eligibility or
  reseed development data to work around this; the browser test below supplies
  complete, disposable fixtures.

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
npx playwright install chromium --only-shell
DOTENV_CONFIG_PATH=/dev/null node src/test/bachelor-project.browser.js
```

The browser script starts the real API and frontend on ephemeral ports with an
isolated disposable MongoDB. It verifies real login, eligibility, Winter/Spring
selection, removal and reload persistence, Coordinator access, student Draft
visibility, the weekly schedule summary, and desktop/mobile layouts without API
mocks or development-database writes.

# Advising Hours And Draft Resumption (Requirements 73-74)

This change implements only requirements 73 and 74. It consumes existing draft
schedules. Group 3 owns draft creation (62), mandatory-course selection (63),
and mandatory-removal requests/decisions (64-69). No Group 3 feature branch is
merged, and no builder, creation endpoint, mandatory-selection endpoint, or
manual draft-seeding command is added. Requirement 75 is excluded.

## Credit Hours

The existing Eligible courses page shows server-calculated values:

| Value | Meaning |
| --- | --- |
| Selected | Each distinct selected course once, including slotless and slot-backed selections |
| Allowed standard | Semester allowance, reduced for probation where applicable |
| Extra required | Ordinary selections above the effective standard allowance; all bachelor-companion hours when the project is selected |
| Activated extra | Not available until an authoritative payment/deferral activation integration exists |
| Remaining standard | `max(0, allowed standard - selected)`; an excess warning remains visible separately |

Required extra hours are not approval, payment, deferral, or usable entitlement.
The existing addition gates remain unchanged. Pending/approved request totals,
wallet balances, and workflow events never increase the allowance here.

Standard semester allowances are 34 for semesters 3-4, 30 for 5-6, 28 for 7,
and 24 from semester 8 onward. GPA at or above 3.70 receives
`ceil(standard * 0.75)`. The shared `credit-hours.js` helper preserves the
existing stricter behavior: missing/invalid GPA and unspecified semester-1/2
allowances remain unknown rather than granting assumed hours. This deliberately
differs from the example template's missing-GPA fallback.

Unresolved selections and invalid course hours produce unknown totals, not zero.
For a bachelor student, known selected companion hours still determine the
required extra-hour load even when the ordinary allowance is unknown.

## Immediate Saving

The agreed interaction keeps existing Add/Remove actions immediately persisted
after server confirmation. There is no decorative Save draft button, no new
bulk-save operation, and no second browser-only selection store.

The page shows Saving while a request is pending, Saved after confirmation,
the persisted last-save timestamp, and the returned revision. Uncertain writes
show Save unconfirmed and retain the existing explicit-reload barrier; no write
is automatically replayed. Reads never update timestamps or revisions.

The last-save value comes only from the stored schedule timestamp. Invalid
scalar values and impossible calendar strings remain unavailable instead of
becoming a fabricated current or epoch date.

Incomplete drafts may retain missing teaching components, partial selections,
or existing invalid work awaiting repair. Saving an allowed change does not
validate the whole draft, publish it to the student, process it, reserve seats,
or activate financial courses. Those workflows remain separate.

## Resume Existing Drafts

Advisors and Coordinators see a Saved drafts panel on an advising student's
details page. Continue draft opens the exact saved student/term in Eligible
courses. Closed-term drafts remain readable through View draft; their existing
write-deadline restrictions still apply. A missing term is shown with a reason,
not silently replaced with another term.

Saved drafts are ordered by normalized last-save time, then ID. The panel
refreshes after a confirmed bachelor-project edit on the same details page.

The independent read-only endpoint is:

```http
GET /api/saved-drafts/students/:studentId
```

It returns the student summary and Draft records with term, revision, persisted
timestamp, and editability reasons. Administrators, students, and Advisors
outside the advising system cannot access it. Active advising staff retain the
existing any-advising-student scope. Reads with no drafts return an empty list
without creating anything.

This endpoint and its `saved-draft-*` files are deliberately separate from
Group 3's `/api/advising-schedules` builder and files. The user's ownership
boundary takes precedence over placing the new read inside that namespace.

The existing read/mutation DTO gains:

```text
draft.id
draft.lastSavedAt
draft.extraCreditHoursRequired
draft.activatedExtraCreditHours
draft.extraHoursUnavailableReason
```

The current persisted selection contract remains `StudentSchedule.selectedCourseIds`
plus assigned slots, with `__v` revision checks. Aligning a neighboring builder's
different storage contract is an integration task for its owner, not a reason
to introduce dual-writing or change Group 3's implementation here.

## Manual Verification

No QA students or drafts were added to the development database. The proposed
manual setup stopped during preflight before any write and was then removed
from runtime scope. Isolated test factories live under `server/test-support/`,
refuse non-test environments, and never load `.env` or connect themselves.

For a read-only check using the existing seed, log in as an advising-system
Advisor or Coordinator and open Hassan Tarek (`58-10987`). His saved Winter
2026/2027 Draft remains viewable after its deadline; use Saved drafts to preserve
that exact term. Verify its hours against the current selected catalogue courses
and recorded semester/GPA. Do not assume that a closed Draft can be edited.

For positive manual save/resume testing, Group 3 must provide an existing Draft
in an open term with the required mandatory selections and suitable published
offerings. Then:

1. Open it through Saved drafts and record its revision and last-save time.
2. Add an allowed optional course; check the returned totals and save metadata.
3. Return to student details, continue the same draft, and refresh the browser.
4. Confirm selections, missing slots, revision, and timestamp survived without
   changing status or student visibility.
5. Repeat with two staff sessions; a stale mutation must conflict and require
   explicit reload rather than overwrite the newer state.

## Checks

From `server/`:

```sh
DOTENV_CONFIG_PATH=/dev/null npm test
```

From `client/`:

```sh
npm test
npm run lint
npm run build
DOTENV_CONFIG_PATH=/dev/null node src/test/advising-drafts.browser.js
```

The browser check starts real Express/Vite/login on temporary ports and uses
an isolated MongoDB with test-only examples of persisted upstream draft output.
It verifies hours, automatic persistence, empty/incomplete resumption,
closed-term identity, stale-response recovery, student Draft hiding, and
desktop/mobile layouts. It does not implement or execute Group 3's creation
or mandatory workflows and never changes development data.

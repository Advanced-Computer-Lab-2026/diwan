# AGENTS.md: rules for AI-written code in Diwan

All code here is written by AI agents working in parallel. Goals: one consistent style, few merge
conflicts, correct the first time.

- A person's instruction beats this file (say so). If `staging` code contradicts this file, the
  code wins; report the difference.
- Do not invent a style. **Every new file starts from its template in `docs/ai-templates.md`**
  (read it before creating files). Every screen follows section 9. When this file is silent, copy
  the nearest existing file. When it offers options, take the first.

## 1. Before coding

1. `git fetch origin && git switch staging && git pull && git switch -c feature/<name>`. Never
   build on an old branch.
2. Read your rows in `docs/functional_requirements.md`, including *Depends on* and *Extra
   comments* (graded rules), and the rows they depend on.
3. Grep before creating. Extend the existing model, helper, or page; never make a second version.
4. Use the names in section 4.
5. Ambiguous rule: choose the stricter server-side reading, add `// Req N: <decision>` at the rule,
   and list it under **Decisions** in the PR. Never invent a feature, status, or field.
6. Depends on an unbuilt feature: build only your part and leave a labelled gap (empty state in the
   UI, 409 on the server).

Sources: `functional_requirements.md` (what to build), `non-functional_requirements.md` (UI/UX
grading), `server/seed/data/courses.js` (the curriculum: courses, hours, prerequisites; the raw
`MET_and_DMET_curriculum.md` is a huge, garbled conversion, so only grep it), `ACL Course
Information.md` (deadlines, Git rules), `student-directory.md` and `sprint-one-admin-updates.md`
(Sprint 1 decisions).

## 2. Stack and commands

Server: Node 22.12+, Express 5 (ES modules), Mongoose 9, Joi, JWT in httpOnly `token` cookie,
Nodemailer. Client: React 19, React Router 7, Vite, `lucide-react`, plain CSS with tokens. MongoDB
is **standalone: no transactions**. Tests: `node:test` + `mongodb-memory-server`; Vitest + Testing
Library. No new dependency unless the requirement needs one (say why in the PR); never a second
library for something the stack does.

```sh
# server/ (copy .env.example to .env)
npm ci; npm run dev                    # port 5001
npm run seed                           # WIPES the dev database
DOTENV_CONFIG_PATH=/dev/null npm test
# client/
npm ci; npm run dev                    # 127.0.0.1:5173, proxies /api
npm test; npm run lint; npm run build
```

If server tests fail with `Instance closed unexpectedly with code "48"` in an AI sandbox, rerun
outside the sandbox; do not change the tests.

## 3. Layout and shared files

Server: `models/` (one model per file), `validators/<feature>-validators.js` (Joi),
`routes/<resource>-routes.js`, `controllers/<resource>-controller.js`, `utils/` (pure rules),
`services/student-workflow.js`, `middleware/` (`protect`, `authorize`, `validate`,
`requireAdvisingMember`, `errorHandler`), `seed/`, `test/`.
Client: `pages/<feature>-page.jsx`, `components/`, `services/<feature>-service.js`, `hooks/`
(`useResource`, `useUnsavedChanges`), `config/`, `styles/<feature>.css`, `utils/format.js`, `test/`.

Shared files cause almost all merge conflicts. Allowed edits only:

| File | Allowed edit |
| --- | --- |
| `server/app.js` | One import at the end of route imports; one `app.use('/api/...')` at the end of mounts |
| `server/models/index.js` | One `import './<model>.js';` at the end |
| `server/seed/seed.js` | One import and one call at the end of `seed()`; logic in `seed/<feature>-seed.js` |
| `client/src/app.jsx` | One page import at the end. Routes go in the `RoleGuard` group with exactly your roles; if none, a new group directly above `modules/:moduleId` |
| `client/src/config/navigation.js` | One entry at the end of the matching role `if` block (or a new `if` block above the `plannedModules` push); remove your `plannedModules` placeholder. Do not edit `SECTION_ORDER` |
| `client/src/services/access.js` | One new `canX(user)` at the end |
| `client/src/config/statuses.js` | One line per new status label; never recolor an existing one |
| `client/src/utils/format.js`, `components/status-badge.jsx` | Use only; a new formatter goes at the end of `format.js` with a test |
| `styles/app.css`, `styles/tokens.css` | Never edit |
| `services/student-workflow.js`, `models/student-workflow-event.js` | Only in a separate small PR |
| `models/student.js`, `user.js`, `slot.js`, `student-schedule.js` | Add fields only; never rename, remove, or change |

Also: new behavior goes in new files; append, never reorder or reformat; no drive-by refactors
(report bugs instead); never move or rename a file or export; small branches; merge `staging` into
your branch before the PR.

## 4. Feature names (Sprint 2)

Use these paths and file names. "New" means not yet created; if it exists when you start, use it.

| Reqs | Feature | API | Server | Client |
| --- | --- | --- | --- | --- |
| 24 | Duplicate offerings | `/api/course-offerings/duplicate` | `course-offering-*` | `course-offerings-page.jsx` |
| 34–39 | Whole-schedule swaps | `/api/swaps` | `swap-*`, `models/swap-request.js` | `swap-groups-page.jsx` with `components/swap-request-lists.jsx` |
| 40–48 | Slot-change requests | `/api/slot-change-requests` | new `slot-change-request` model, validators, route, controller | new service and pages |
| 59–60, 62–63, 70–82 | Advising schedule builder | `/api/advising-schedules` | new `advising-schedule-*`; reuses `StudentSchedule` | new `advising-schedule-page.jsx` |
| 64–69 | Mandatory-course removals | `/api/mandatory-course-removals` | new `models/mandatory-course-removal.js` | extends `mandatory-courses-panel.jsx` |
| 83–88, 95–96 | Extra-hours requests | `/api/extra-hours-requests` | new `models/extra-hours-request.js` | new `extra-hours-service.js`, pages |
| 89–94, 97 | Wallet, gateway, deferral, receipts | `/api/wallet` (exists), `/api/payments` | new `models/payment.js`, `models/deferred-charge.js` | `wallet-page.jsx`; new payment pages |
| 98–102, 127 | Financial records, refunds, export | `/api/financial-records` | new route, controller | new `financial-records-page.jsx` |
| 103–115 | Graduation plans, exit exams | `/api/graduation-plans`, `/api/exit-exam-requests` | new `models/graduation-plan.js`, `models/exit-exam-request.js` | new pages |
| 116 | Calendar sync (OAuth) | `/api/calendar` | new route, controller, `utils/calendar-events.js` | button on `weekly-schedule-page.jsx` |
| 117, 119–120 | Notifications | none | call the `notify<Event>` functions in `utils/notifications.js` (exist) | `notifications-page.jsx` |
| 118 | Probation warning | `/api/semester-gpas` (exists) | `semester-gpa-*`, `utils/probation.js` | `semester-gpa-panel.jsx` on student details |
| 121 | Advising-deadline reminders | none | `services/advising-reminders.js` (exists, runs hourly) | `notifications-page.jsx` |
| 122 | Pending-work dashboard (not built; `plannedModules` placeholder) | `/api/workflow-dashboard` | reuse `loadDirectoryRows` | new `workflow-dashboard-page.jsx` |
| 123–126 | Schedule activity history | `/api/schedule-activity` | new `models/schedule-activity.js` | new `schedule-activity-page.jsx` |

One rule, one function, one file. Import it; never re-implement a rule. If missing, create it here
with a unit test beside it:

| Rule | File | Export |
| --- | --- | --- |
| Current term | `server/utils/schedule-view.js` | `pickCurrentTerm(terms, now)` |
| Deadline still open (deadline day counts, Cairo) | `server/validators/catalogue-validators.js` | `isDeadlineOpen(date)` |
| Schedule calendar, courses, hours, days off | `server/utils/schedule-view.js` | `buildScheduleView`, `WEEK_DAYS` |
| Who may see a schedule | `server/utils/schedule-visibility.js` | `getScheduleAccess`, `canDownloadSchedule` |
| Seats | `server/utils/seats.js` | `takeSeats(slotIds)`, `releaseSeats(slotIds)` |
| Clashes | `server/utils/slot-clash.js` | `findSessionClash`, `findRoomClashes`, `findScheduleClashes` |
| Mandatory candidates | `server/utils/mandatory-courses.js` | `mandatoryCandidates`, `candidateDto` |
| Credit-hour allowance | `server/utils/credit-hours.js` | `getStandardAllowance(semester)`, `getAllowance(student)` |
| Extra-hours limit and price | `server/utils/extra-hours-pricing.js` | `getExtraHoursLimit`, `priceExtraHours` |
| Bachelor eligibility and companions | `server/utils/bachelor-project.js` | `bachelorEligibility({ major, courses, records })`, `bachelorCompanions(courses)` |
| Course eligibility for a term | `server/utils/eligible-courses.js` | `getEligibleCourses` |
| Notifications for reqs 117–121 (in-app; important ones also emailed) | `server/utils/notifications.js` | `notifySwapRequestOpened`, `notifySlotChangeDecided`, `notifyExtraHoursRequested`, ... |
| Notification wording | `server/utils/notification-messages.js` | `MESSAGES` |
| Probation and semester order | `server/utils/probation.js` | `isProbationGpa`, `probationStreak`, `isProbationWarningDue` |
| Low-level in-app notification (and its email, if important) | `server/utils/notify.js` | `notify(userId, message, { email: subject, link })` |
| Notification email and which ones are emailed | `server/utils/notification-emails.js` | `emailNotification(userId, subject, message, link)` |
| Low-level email | `server/utils/send-email.js` | default `sendEmail({ to, subject, text })` |
| GUC teaching slots (client) | `client/src/config/guc-slots.js` | `GUC_SLOTS`, `gucSlotFor`, `formatTimeRange` |
| Workflow status, blocking step, pending request types (reqs 6, 52, 122) | `server/utils/student-directory.js` (rules in `services/student-workflow.js`) | `loadDirectoryRows(scope, term)`, `PENDING_REQUEST_TYPES` |
| Client formats | `client/src/utils/format.js` | `formatDate`, `formatDateTime`, `formatEgp`, `formatCreditHours` |
| Client status badge | `client/src/components/status-badge.jsx` | `StatusBadge` |

## 5. Domain rules (graded)

- **GPA scale is inverted:** 0.7 best, 5.0 worst. Probation = GPA ≥ 3.70. Standing is the
  `Student.academicStanding` virtual; never store it.
- **Allowance:** semesters 3–4: 34, 5–6: 30, 7: 28, 8+: 24. Probation: `Math.ceil(standard * 0.75)`,
  never extra hours.
- **Extra hours:** max 34 total; not graduating within a year: at most +3 over standard. EGP 1,000
  per repeated-course hour, EGP 800 per new-course hour. Approval alone activates nothing; hours
  and courses activate only after payment succeeds or deferral is confirmed.
- **Deferral** activates immediately, never also charges wallet or gateway, and its confirmation
  is never labelled a paid receipt. **Gateway** is a sandbox: never store card numbers, CVVs, or
  passwords. **Refunds** credit the wallet once, revoke the hours and unapplied additions, and keep
  the reversal history.
- **Accounts** (req 1): staff emails end in `@guc.edu.eg`, students' in `@student.guc.edu.eg`; no
  sign-up; only active accounts log in.
- **Mandatory courses:** failed and unattended, unless an approved removal applies; they use
  allowance first. Everyone gets a first makeup; a second only with one or two failed courses.
  Removal reasons (req 64, `MANDATORY_COURSE_REMOVAL_REASONS`): first- or second-makeup
  eligibility, more than 157 completed hours, or a restricted CS, Math or Physics pair in one term.
- **Bachelor project:** all semester 1–6 courses and all English including RPW; one or two failed
  semester 1–6 courses still allowed if English is complete. Up to 4 companions: max 2 core and 2
  humanities (German, Seminar, Introduction to Management, Project Management), via extra hours.
  The project is taken in Winter or Spring, once per academic year (req 60).
- **Processing** (req 81) is blocked while a slot-change request is Pending or a required approval
  or payment choice is unresolved; after it the student can download the schedule but cannot ask
  for a slot change. Reopening needs a reason and hides the schedule again (req 82).
- **Graduation-plan rules** (reqs 103, 107–108, `utils/graduation-plan.js`): every remaining course
  in the next Winter, Spring or Summer term, respecting offering seasons, prerequisite order and each
  term's standard or approved credit limit. Submission needs every course placed, except one failed
  course covered by an approved exit exam; an exit exam is only for exactly one remaining failed
  course that cannot be repeated before graduation.
- **Probation warning** (req 118, `utils/probation.js`): emailed once, at the second probation
  semester in a row. A recorded Summer counts as a semester; an unrecorded Summer is skipped
  (decision), and a missing Winter or Spring breaks the run.
- **Seasons:** Winter **or** Spring, never both, optionally Summer. Only **published** offerings
  can be scheduled, planned, or used for slot changes.
- **Capacity:** remaining = `maxCapacity - assignedCount` (virtual, never stored); capacity never
  below `assignedCount`; no deleting an offering or slot that has students.
- **Slots:** `type` (`Lecture`, `Tutorial`, `Lab`), `groupNumber`, optional `lectureGroup`, and
  `sessions[]` of `{ day, startTime, endTime, room }`. Week is Saturday–Thursday; times `"HH:mm"`.
- **Swaps:** same term, identical course-code set, one active request per student, other student
  stays anonymous, revalidate everything before completion, first valid completion wins, never
  partial.
- **Visibility:** advising students see a schedule only from `Ready for Student Review`; only
  `Processed` can be downloaded; Administrators view schedules read-only (req 31), though they
  manage accounts, terms, the catalogue, offerings and financial records (reqs 10, 16–27, 102, 128).
- **Graduation plans:** a draft is visible only to the student's current Advisor: its creator,
  until a reassignment hands it to the new Advisor (reqs 14, 106; decision). An Advisor lists the
  plans they submitted plus those of their assigned students (req 110); a Coordinator never sees
  drafts (reqs 110–111); the student sees only an accepted plan (req 114). Decisions are
  `'Accepted' | 'Rejected'`, and a rejection returns the plan to Draft (req 113).
- **Deadlines** (`advisingDeadline`, `swapDeadline`) are Cairo calendar days and the deadline day
  is still open. Check only with `isDeadlineOpen(date)`; never `new Date() > deadline`. Enforce on
  the server.
- **Advisors** see and open every advising student (reqs 50–54), but list and decide slot-change
  requests only for their assigned students (req 43). A removed Advisor can log in but not act:
  `requireAdvisingMember` after `authorize` on every advisor action.
- Reassignment and removal never delete history.

## 6. Backend

- **Routes:** `router.use(protect)`, then per route `authorize(...)`, `requireAdvisingMember` (advisor
  actions), `validate(params)`, `validate(query or body)`, handler. Static paths (`/me`) before
  `/:id`. A `// Req N` comment per route group. End with `router.use(errorHandler)`.
- **Standard paths:** student `GET /me`, `POST /me`, `PATCH /me/:id/withdraw`; staff `GET /`,
  `GET /:id`, `PATCH /:id/decision` with `{ decision: 'Approved' | 'Rejected', responseNote }`
  (graduation plans: `'Accepted' | 'Rejected'`, reqs 113–114). When
  an Advisor creates the request: `POST /` with the student's `studentId` in the body,
  `PATCH /:id/withdraw`.
- **Roles (server):** `'admin'`, `'coordinator'`, `'advisor'`, `'student'`; student kind is
  `req.user.studentType` (`'Normal'` / `'Advising'`). `authorize` checks role only: the controller
  checks ownership and scope (403 not yours, 404 missing).
- **Ids in URLs:** students by public `studentId` (`64-12345`); everything else by Mongo `_id`.
- **Validation:** Joi in `validators/<feature>-validators.js`; ObjectId is
  `Joi.string().hex().length(24)`. Read `req.validated` or `req.body`, never raw `req.query`. Each
  `validate` overwrites `req.validated`: params + body → `req.params.id` and `req.body`; params +
  query → `req.validated` is the query. Never accept identity, ownership, prices, totals, statuses,
  or counts from the client.
- **Errors:** throw `new AppError(status, message)`; no `try`/`catch` unless compensating. Messages
  are plain language for the user. 400 invalid, 401 not logged in, 403 not allowed, 404 missing, 409
  conflict or wrong state (already decided, seat taken, past deadline). Field errors:
  `AppError(400, msg, { code: 'VALIDATION_ERROR', details: [{ path, message }] })`.
- **Responses:** explicit allowlist DTO function reused by list and detail; ids as string `id`;
  dates ISO UTC; never `passwordHash`, `resetOtp*`, `tokenVersion`, or others' wallet or history.
  Keys: one record `{ <thing> }`; paginated `{ items, total, page, pageSize[, filterOptions] }`; own
  short list `{ items }`. Page size 25. Query params: `q`, `status`, `advisor`, `from`, `to`, `page`.
  `.lean()` reads with `select`/`populate` of needed fields only.
- **Models:** kebab-case file, PascalCase model, `{ timestamps: true }`, `enum` for every status with
  the exact requirement labels, exported as `<THING>_STATUSES`. Indexes for your queries; unique
  indexes for one-per rules. Never store derived values. Decision requests have `studentId`,
  `termId`, `status`, `note`, `decidedBy`, `decidedAt`, `responseNote`, plus `requestedBy` (ref
  `'Advisor'`) only when an Advisor creates them.
- **Handler names:** `list<Things>`, `getMy<Things>`, `get<Thing>`, `create<Thing>`,
  `update<Thing>`, `delete<Thing>`, `decide<Thing>`, `withdraw<Thing>`. Clients use the same verbs.
- **Notify** after the write succeeds by calling the matching function in `utils/notifications.js`
  (for example `await notifySlotChangeDecided({ student, decision, courseCode, responseNote })`).
  It always sends in-app and loads and checks the recipients itself (active, right student type,
  assigned advisor, every coordinator). Never call `notify()` or `sendEmail()` directly for a
  117–121 event. A missing event gets one new `MESSAGES` entry (one sentence: to students
  `Your ...`, to staff `Sara Ali (64-12345) ...`; a short email `subject` only if it is important)
  and one `notify<Event>` function, both with tests. Pass `link` for your own page; links must be
  in-app paths. A notification outside reqs 117–121 (for example a lecture-pairing conflict) calls
  `notify(userId, message, { email, link })` directly.
- **Email** only (a) where a requirement says so (req 2 reset code, req 13 advisor membership,
  req 118 probation warning), with templates in `utils/<feature>-emails.js` like
  `utils/advisor-emails.js` (subject names Diwan, text starts `Hello <name>,`), or through
  `notifyProbationWarning`, which waits for the email so a failed one can be retried; or (b) for an
  **important** notification, through notify's `{ email: '<short subject>' }` (the `MESSAGES`
  `subject`). Important means: a decision on the recipient's own request, their schedule or advisor
  changing, money moving, or something that needs the recipient's action. Not important (in-app
  only): confirmations of the user's own action and for-your-information updates. Keep the
  per-persona table in `utils/notification-emails.js` current:

  | Recipient | Emailed | In-app only |
  | --- | --- | --- |
  | Student | schedule assigned, moved, ready for review, processed or reopened; swap completed or expired; new advisor; slot-change / extra-hours / graduation-plan / exit-exam decisions; payments, refunds, cancelled or deferred charges; probation warning (req 118) | own submissions and withdrawals; a swap opened into their group; a failed payment |
  | Advisor | assigned a student; a student's request that needs a decision; a decision on a graduation plan they submitted; advising-deadline reminder (req 121) | a student paid or deferred; a student withdrew a slot-change request |
  | Coordinator | a request that needs action (req 120); advising-deadline reminder (req 121) | |
  | Administrator | a lecture-pairing time conflict | |

  A failed email is `console.error`-logged and never fails the request.
- **Style:** ES modules, async/await, 2 spaces, single quotes, semicolons, trailing commas.
  Controllers stay thin; any rule longer than a few lines is a pure function in `utils/` with a test.
  Comments: one short line of *why* or `// Req N`; never narrate. No `console.log` outside
  `server.js`, seed, and the email fallback.

## 7. Concurrency (no transactions)

- Every racy write is one conditional atomic update, with compensation if a later step fails.
- **State changes** put the expected state in the filter:
  `findOneAndUpdate({ _id, status: 'Pending' }, { $set: ... }, { returnDocument: 'after' })`; `null`
  → `throw new AppError(409, 'This request is no longer pending')`.
- **Seats** only via `takeSeats` / `releaseSeats` (all or nothing). Take new seats first, then
  release old ones; release what you took if a later write fails.
- **Wallet:** `findOneAndUpdate({ _id, walletBalance: { $gte: amount } }, { $inc: { walletBalance:
  -amount } }, { returnDocument: 'after' })`, then `WalletTransaction` with that `balanceAfter`.
- Pay, refund, swap completion, and processing must be safe to click twice (the conditional filter
  guarantees it). Swaps: claim the request, swap both schedules conditionally on `templateId`, undo
  and reopen on failure.
- Revalidate deadline, status, capacity, clashes, prerequisites, and allowance on the server right
  before every final action.

## 8. Workflow status (reqs 6, 122)

Never stored or set by hand. `StudentSchedule.status` is only `Draft`, `Ready for Student Review`,
`Processed`. Every other step is an append-only `StudentWorkflowEvent` written after the main write,
read by `getWorkflowStatus(student, schedule, getWorkflowContext(events, schedule, term))`:

| Action | `scope` | `state` | `referenceId` |
| --- | --- | --- | --- |
| Swap opened / completed / withdrawn / expired | `swap` | `Open` / `Completed` / `Withdrawn` / `Expired` | swap request id |
| Slot-change created; then decided or withdrawn | `changeRequest` | `Pending`; then `Resolved` | request id |
| Extra-hours or mandatory-removal request awaiting Coordinator; then decided or withdrawn | `approval` | `Pending`; then `Resolved` | request id |
| Approved extra hours awaiting choice; deferred; paid, cancelled, or refunded | `paymentChoice` | `Awaiting Payment Choice`; `Deferred to Next Installment`; `Resolved` | extra-hours request id |
| Draft validated | `validation` | `Valid` / `Invalid` | `null` |
| Processed schedule reopened | `scheduleLifecycle` | `Reopened` | `null` |

Graduation plans and exit exams write no events; the dashboard reads their collections. New
`scope`/`state` values only in a separate small PR. The statuses per student type are
`WORKFLOW_STATUSES` and the blocking-step labels are `BLOCKING_STEPS`, both in
`services/student-workflow.js`. `getWorkflowContext(events, schedule, term)` also takes the term: an
open swap past the swap deadline day reads as `Swap Expired`, and a `Ready for Student Review`
schedule reads as `Ready to Process` once the advising deadline day has passed. The student
directory (reqs 6, 50–53) and the session's `workflowStatus` read it through `loadDirectoryRows` in
`utils/student-directory.js`, which also derives each student's pending request types (req 52).
Reuse that loader; never compute status another way. Nothing writes the model's `studentReview`
scope or the `validation` state `Invalid`; no requirement has a student review action, so do not
add one to reach `Ready to Process`.

## 9. Frontend and UI theme

- **Roles (client):** `'normal-student'`, `'advising-student'`, `'advisor'`, `'coordinator'`,
  `'administrator'` (from `normalizeUser`). Checks in `services/access.js` or `RoleGuard`; the
  server is the real boundary.
- **Services:** `<feature>-service.js` using `request` (or `requestWithDetails` for field errors).
  First argument is `user`; read functions end with `options` (abort signal), write functions take
  the body. Never `fetch` in a page, never hardcode a host; encode with `URLSearchParams` and
  `encodeURIComponent`.
- **Pages:** default-exported `<Feature>Page` in `<feature>-page.jsx`. Load with
  `useResource(fn, [args])` and render through `ResourceState`; handle loading, error, empty, 403,
  404 (a "nothing yet" 404 is an empty state). Search, filters, and page live in the URL. Disable a
  submit while in flight; show the server's `message`; keep the input.
- **Routes** are kebab-case plurals matching the API (`/slot-change-requests/:requestId`); one
  student's pages use `/students/:studentId/...`. Sidebar sections: `Workspace`, `Academic`,
  `Advising system`, `Scheduling`, `Requests`, `Finance`, `Graduation`, `Administration`. The
  eyebrow is the page's section.
- **Layout:** `<section className="page-stack" aria-label>` → `PageHeading` (eyebrow, title,
  one-sentence description with the key rule, `backTo`, actions) → `<section className="panel">`
  blocks. No nested panels; outside panels only a page-level `.notice` / `.form-error` under the
  heading. Every page has an in-app way back; **never rely on the browser back button** (graded).
  Page types: list (FilterBar, DataTable, pagination), detail (`detail-grid`, related tables,
  dialogs), form (copy `term-form-page.jsx`), action (explain, summarize, choose, confirm).
- **Reuse:** `DataTable`, `FilterBar`, `StatusBadge`, `ConfirmationDialog` (every approve, reject,
  withdraw, pay, refund, process, reopen, delete), `WeeklyGrid`, `UnsavedChangesGuard`,
  `detail-grid`, `metric-grid`, `tabs`, `notice`, `form-error`. No UI library; no new component for
  something listed.
- **Styling:** only token variables (`--navy`, `--teal`, `--teal-hover`, `--teal-light`, `--surface`,
  `--text`, `--muted`, `--border`, `--warning`, `--warning-light`, `--danger`; never `--gold` or hex),
  spacing `--space-1`…`--space-7` only, font sizes 10–13 px and radii as in `app.css`. Feature CSS in
  `styles/<feature>.css`, classes prefixed with the feature, one rule per line, responsive at 850 and
  600 px. `button-danger` lives in `catalogue.css`, `advisors.css`, `confirmation-dialog.css` and
  `course-offerings.css`. Headings: `h1` only via
  `PageHeading`, `h2` panel title, `h3` sub-title. Course codes:
  `<span className="course-code">`.
- **Buttons:** at most one `button-primary` per panel and per heading, placed last;
  `button-secondary` for cancel and secondary actions; `button-quiet` in table rows. Text is verb +
  noun in sentence case (`Approve request`; `Approving...` while running). Dialog `tone="danger"`
  for reject, withdraw, delete, deactivate, cancel charge, refund, reopen, unpublish;
  `tone="primary"` for approve, submit, pay, defer, process, publish, activate. Dialog title is a
  question, the body says what happens and what cannot be undone, and confirm repeats the verb.
- **Icons** (`lucide-react`, `aria-hidden`, 16 px in buttons, 15 px in rows, before text except
  `ArrowRight` after): add `Plus`, edit `Pencil`, save `Save`, delete `Trash2`, open `ArrowRight`,
  download `Download`, print `Printer`, reopen `RotateCcw`, approve `CircleCheck`, reject `CircleX`,
  withdraw `Undo2`, submit `Send`, pay `CreditCard`, refund `Banknote`, process `CalendarCheck`.
- **Values:** statuses only via `<StatusBadge status>` (colors in `config/statuses.js`); dates,
  money, and hours only via `utils/format.js` inside `<time dateTime>`; missing values show
  `Not available`. Status labels exactly as in the requirements.
- **Messages:** success is one sentence in `<div className="notice" role="status">` saying what
  happened and what is next; errors show the server message in
  `<div className="form-error" role="alert">`. Empty: `No <things> yet` plus when they appear;
  filtered: `No <things> match these filters` / `Try a different search or clear the filters.`
- **Accessibility:** `label htmlFor` on every input, `aria-label` on icon-only buttons, table
  captions, `role="status"` / `role="alert"`, full keyboard use.

## 10. Tests, seed, Git, done

- **Tests ship with the feature.** API: `server/test/<feature>-api.test.js` (copy
  `swap-api.test.js`): happy path, 401/403 roles, ownership, every graded rule, deadline, and a
  `Promise.all` race where only one succeeds. Pure helpers: `server/utils/<helper>.test.js`. Client:
  `client/src/test/<feature>.test.jsx` through `App` with mocked `fetch`. Never use the dev database.
  Before finishing, run the four commands in section 2 and report the results.
- **Seed:** data in `seed/data/<feature>.js` (people by email or student ID, courses by code),
  logic in `seed/<feature>-seed.js`, one call in `seed.js`; demo every status.
- **Git:** `feature/`, `fix/`, `docs/` branches from `staging`; never commit to `staging` or `main`.
  Conventional Commits with the requirement (`feat: let students withdraw a pending slot-change
  request (Req 42)`). Never commit `.env`, secrets, `node_modules`, `dist`, `.DS_Store`.
- **PR to `staging`**, one reviewer, headings in order: Requirements, API, Shared files, Decisions,
  How to test, Checks, Not done.
- **Done when:** server enforces and tests every rule; UI mirrors them with a back path; role,
  ownership, scope, membership, and deadlines (via `isDeadlineOpen`) are checked; no double booking,
  charging, or deciding; derived values computed; workflow events per section 8; allowlisted DTOs;
  only append-only shared-file edits; files match templates and screens match section 9; all checks
  pass; seed demos the feature; no unrelated changes.

References: Joi router `schedule-template-routes.js`; `AppError` router `course-routes.js`;
advisor membership `mandatory-course-routes.js`; seats and notify
`schedule-template-controller.js`; pure helper `schedule-visibility.js`; API test
`swap-api.test.js`; service `schedule-template-service.js`; states page `swap-groups-page.jsx`;
URL filters `student-directory-page.jsx`; form `term-form-page.jsx`; confirmation
`user-accounts-page.jsx`.

## 11. Known inconsistencies (do not fix in a feature branch)

- Older controllers return `res.status().json({ message })` and validate by hand; new code throws
  `AppError` and uses Joi. Two error shapes exist (`{ message, errors }` from `validate`,
  `{ message, code, details }` from `errorHandler`); `errorHandler` is per router.
- Deadline helpers exist twice (`isDeadlineOpen`, and `isAdvisingOpen` in
  `utils/scheduling-preferences.js`); use `isDeadlineOpen`.
- The directory shows missing-GPA standing as `Not available`; the model virtual returns `Good`.
- Older pages format dates and color badges locally; new pages use `format.js` and `StatusBadge`.
- `.button-danger` is duplicated in `catalogue.css`, `advisors.css`, `confirmation-dialog.css` and
  `course-offerings.css`.
- The student directory (`GET /api/students`) returns `{ students, total, page, pageSize,
  filterOptions, term }`, not `items`; newer lists use `items`.

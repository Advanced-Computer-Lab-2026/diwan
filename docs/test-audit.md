# Sprint 2 test audit

- **Date:** 2026-11-25
- **Code audited:** `staging` at `2e8f8ee` (Merge PR #58)
- **Scope:** the 82 Sprint 2 functional requirements in `docs/functional_requirements.md`
  (Sprint 1 is known and out of scope)
- **Mode:** report only. Nothing in the app was changed.

## 1. Summary

Sprint 2 is built, wired into the UI and covered by tests. **All 82 requirements work when
MongoDB runs as a replica set** (verified live on 2026-11-25). On the default standalone setup,
77 of 82 work. The main risk is **not a missing feature but the database setup**:

> **Five graded features need a replica-set MongoDB.** Slot assignment, slot change and slot
> removal (Req 76–78), bachelor-project selection (Req 60), and removing a course that already
> has slots (part of Req 72) use MongoDB **transactions**, which only exist on a **replica set**.
> The default `.env` and `.env.example` point to a **standalone** MongoDB, where these actions
> return **HTTP 503**. After switching Bassel's laptop to a single-node replica set, all of them
> returned 200 live (see F1). Every automated test passes either way, because those test files
> start their own in-memory replica set. **Every teammate's machine and the demo machine must
> use a replica set.**

| Result | Count | Requirements |
| --- | --- | --- |
| ✅ Works and is tested | 77 | everything not listed below |
| 🔴 Broken on the default setup (503); **work on a replica set** | 4 | 60, 76, 77, 78 |
| 🟠 Partly broken on the default setup; **works on a replica set** | 1 | 72 (on standalone, works only when the course has no slots yet) |
| 🟡 Minor rule issue | 2 | 45, 67 (date filter uses UTC days, not Cairo days) |
| 🟡 Demo-data gap | — | 76, 77 (the seed has almost no assignable group, F6) |
| 🔵 Needs a manual check | 2 | 116 (real Google OAuth), 91 (real Stripe sandbox) |

Req 45 and 67 are counted in the 77 because they work, apart from a date edge case.

### Test suite health on `staging`

| Check | Result |
| --- | --- |
| Server tests (`npm test`) | **965 / 966 pass. 1 fails**: see finding F2 |
| Client tests (`npm test`) | 466 / 467 in the full run. The failure is **flaky**: it passes 3/3 when run alone (finding F4) |
| Client lint | ✅ clean |
| Client build | ✅ builds. Warning: main JS chunk is 780 kB (finding U3) |
| CI | ⚠️ there is no `.github/workflows`, so nothing warns the team when tests go red |

## 2. How this was tested

1. **Ran every automated suite** (server, client, lint, build) on `staging`.
2. **Matched each requirement to its rule.** For each requirement, I compared the *Extra comments*
   (graded rules) with the server code and with the test titles that cover them.
3. **Checked the UI wiring.** Every Sprint 2 server endpoint has a client service function, and
   each one is used by a page.
4. **Ran live checks against the real dev server.** I ran `npm run seed`, then `npm run dev`, then
   throwaway scripts (kept outside the repo, never committed). They log in as Admin, Coordinator,
   Advisor, an Advising student and a Normal student, call every Sprint 2 list/detail endpoint,
   check role refusals, and try the transaction-dependent writes. SMTP was not configured, so no
   email left the machine.

## 3. Findings (most severe first)

### F1 🔴 Slot writes and bachelor selection return 503 on standalone MongoDB (Req 60, 72, 76, 77, 78)

**What happens.** As Advisor Rania on the seeded database:

```
DELETE /api/slot-assignments/students/64-19002/courses/<id>  -> 503 "Group changes require a replica-set MongoDB deployment. No assignments were changed."
DELETE /api/schedules/students/64-19002/courses               -> 503 "Removing assigned slots requires a MongoDB replica set. ..."
PUT    /api/bachelor-projects/students/58-18204               -> 503 "Bachelor-project changes require a MongoDB replica set. ..."
GET    /api/slot-assignments/...                              -> 200, with "transactionsSupported": false
```

Assigning a slot (POST) and changing one (PATCH) go through the same service
(`server/services/slot-assignment-service.js:17`), so they fail the same way.

**Why the tests don't catch it.** `slot-assignment-api.test.js`, `bachelor-project-api.test.js`
and `draft-course-removal-api.test.js` start a `MongoMemoryReplSet`. Every other API test uses a
standalone in-memory server.

**Why it matters.** Req 76, 77, 78 and 60 are each worth 4 marks. Building a schedule is the
core advising flow. If the demo machine uses the default `MONGODB_URI`, an Advisor can't give
any student a lecture, tutorial or lab.

**The contradiction in the docs.** `AGENTS.md` §1 and §7 and `CLAUDE.md` say *"MongoDB is
standalone: no transactions"*, but these three features *require* transactions. The replica set
exists only as an opt-in: `compose.mongo-rs.yml`, a commented line in `server/.env.example`, and
`README.md` lines 37–40.

**Confirmed fix (2026-11-25, Bassel's laptop).** I switched the local MongoDB to a single-node
replica set (`replSetName: rs0` in `mongod.cfg`, then `rs.initiate` with host `127.0.0.1:27017`,
and `MONGODB_URI=mongodb://127.0.0.1:27017/diwan?replicaSet=rs0`). After that, these all
return 200 live: assign a group (seats 0 → 1), remove a group (14 → 13), remove a course
that has a group (seat given back), and bachelor unselect and select. Change group (77) could not
be run live because of F6. It shares the code path, and its tests pass. **The code is fine; the
risk is purely the setup.**

**Options for the team (a decision, not a fix I made):**
- **A. Make the replica set the default** for every dev and demo machine. The simplest way is the
  one used on Bassel's laptop: add `replication: replSetName: rs0` to the existing `mongod`
  config, run `rs.initiate` with host `127.0.0.1:27017`, and use `?replicaSet=rs0`. It keeps
  existing data and needs no Docker. The alternative is the repo's Docker setup,
  `compose.mongo-rs.yml` (port 27018, `diwan-rs`). Pick one, make it the default in
  `.env.example` and the README, and update AGENTS.md and CLAUDE.md. No code change is needed.
- **B. Rewrite those writes standalone-safe**, using the conditional `findOneAndUpdate` plus
  compensation pattern from AGENTS.md §7 (the way swap completion and slot-change approval
  already work). This needs more code, but it removes the setup dependency.

### F2 🟠 A seed-data test fails on `staging`

`test/academic-records-seed-data.test.js` fails with:
`AssertionError: MATH 301 is not offered in Makeup 1`. The record is in
`server/seed/data/academic-records.js:67` (Nour, MATH 301, 2025/2026 Makeup 1). It came from
commit `045a8f5` (PR #58). The data and its catalogue season need to agree: either change the
record's season, or add Makeup 1 to the course's offered seasons if that's intended.

### F3 🟡 Two date filters use UTC days instead of Cairo days (Req 45, 67)

- `server/controllers/slot-change-request-controller.js` (`listSlotChangeRequests`) builds the
  `to` bound with `setUTCHours(23, 59, 59, 999)`.
- `server/controllers/mandatory-course-removal-controller.js` (`listMandatoryCourseRemovals`)
  uses `to + DAY_MS` from UTC midnight.

Graduation plans, schedule activity and financial records all use Cairo calendar days. The
result: a request submitted between 00:00 and 02:00/03:00 Cairo time shows under the
**previous** day in these two filters. This is low severity, but it's inconsistent and a grader
could spot it.

### F4 🟡 Flaky client test

`client/src/test/extra-hours-requests.test.jsx > "sends the filters to the server"` failed once
in the full `npm test` run (1.9 s), then passed 3/3 when run alone. It's probably a
`findBy…`/`waitFor` timeout under load. It should be stabilized so it doesn't block a merge at
the wrong moment.

### F5 ℹ️ Local branches can be far behind `staging`

My local `feature/schedule-activity` checkout was **93 commits behind** `origin/staging`. A first
pass on that checkout flagged Req 59, 83, 117–122 as missing, and all of them turned out to be
done on `staging`. Before any demo or test session, everyone should run
`git switch staging && git pull`.

### F6 🟡 The seed has almost nothing an Advisor can assign groups for (demo risk for Req 76–77)

On a replica set, I searched every seeded advising draft. The app lists **one** eligible
course in total (MNGT 601 for Laila `64-14421`), and it has a single lecture group. Most courses
already in seeded drafts are refused with *"This course is not eligible for this student"*,
because the seed puts them straight into drafts outside the student's study plan (118 groups).
The app is right to refuse them. Result: "assign a group" can be shown only once, and **"change
group" (77) can't be demonstrated with seed data at all**. The seed should include at least one
advising student with an eligible course that has two or more groups per component.

## 4. Requirement by requirement

Legend: **T** = covered by automated tests · **L** = checked live on the dev server ·
**C** = checked by reading the code against the rule.

### Course offerings
| Req | Status | Evidence |
| --- | --- | --- |
| 24 Duplicate offerings | ✅ | T: copies as unpublished drafts, fresh capacity, skips existing, flags room and instructor conflicts, concurrency |

### Normal-student swaps
| Req | Status | Evidence |
| --- | --- | --- |
| 35 Submit swap | ✅ | T: group comes from the processed schedule, one open request, deadline. L |
| 36 View open swaps | ✅ | T: same course set, term, processed. L: no name, email or student ID leaked |
| 37 Complete swap | ✅ | T: revalidation, first completion wins, whole schedule exchanged, rollback |
| 38 My swaps + statuses | ✅ | T, L |
| 39 Withdraw swap | ✅ | T: only Open, withdraw vs. complete race |

### Slot-change requests
| Req | Status | Evidence |
| --- | --- | --- |
| 40 Request a slot change | ✅ | T: only while Ready for Student Review and before the deadline |
| 41 My requests + response | ✅ | T: includes the approved replacement slot. L |
| 42 Withdraw pending | ✅ | T: only Pending, concurrent withdraw |
| 43 Staff list | ✅ | T: Advisor scoped to assigned students. L: Admin refused |
| 44 Search | ✅ | T |
| 45 Filter | 🟡 | T. Works, but the date bound uses UTC days (F3) |
| 46 Open details | ✅ | T |
| 47 Compare alternatives | ✅ | T: seats and clashes |
| 48 Approve / reject | ✅ | T: last-seat and clash recheck, capacities updated once, schedule not processed |

### Advising details and schedule building
| Req | Status | Evidence |
| --- | --- | --- |
| 59 Advising details | ✅ | T. L: reasons, allowance (`creditHours`), derived schedule status and bachelor eligibility, for Admin, Coordinator and Advisor |
| 60 Add bachelor project | 🔴 standalone / ✅ replica set | T. **L: 503 on standalone**, 200 on a replica set (F1) |
| 62 Create draft | ✅ | T: preferences optional, one create wins |
| 63 Mandatory courses first | ✅ | T: they consume the allowance |
| 64 Request mandatory removal | ✅ | T: graded reason rules (157 hours, second makeup) |
| 65–68 Removal list, search, filter, details | ✅ (67 🟡) | T. 67's date bound uses UTC days (F3) |
| 69 Decide removal | ✅ | T: approval removes from list and draft, gives seats back |
| 70 Eligible courses | ✅ | T: completed, prerequisites, season and publication excluded |
| 71 Add course | ✅ | T. L: 200 on standalone |
| 72 Remove course | 🟠 standalone / ✅ replica set | T. L: slotless works anywhere. With slots: **503 on standalone**, 200 on a replica set, seat given back (F1) |
| 73 Hour totals | ✅ | T |
| 74 Save draft | ✅ | T |
| 75 View slots + capacity | ✅ | T. L: GET works on standalone |
| 76 Assign slot | 🔴 standalone / ✅ replica set | T. **L: 503 on standalone**, 200 on a replica set, one seat taken (F1, F6) |
| 77 Change slot | 🔴 standalone / ✅ T | Same service as 76. Not run live: no seeded course has two groups (F1, F6) |
| 78 Remove slot | 🔴 standalone / ✅ replica set | **L: 503 on standalone**, 200 on a replica set, one seat released (F1) |
| 79 Validation issues | ✅ | T: every category |
| 80 Ready for review | ✅ | T: blocked by issues, single success |
| 81 Process | ✅ | T: blocked by pending requests and unresolved approvals or payments |
| 82 Reopen | ✅ | T: reason required, hidden again, history kept |

### Extra hours and payments
| Req | Status | Evidence |
| --- | --- | --- |
| 83 Request extra hours | ✅ | T: probation refused, +3 / 34 caps, server-side pricing. C: "graduating within one year" now comes from an Accepted graduation plan |
| 84–86 List, search, filter | ✅ | T. L |
| 87 Decide | ✅ | T: approval activates nothing and waits for a payment choice |
| 88 Student views approved request | ✅ | T. L |
| 90 Pay now or defer | ✅ | T |
| 91 Wallet or gateway | ✅ / 🔵 | T: simulated gateway. A real Stripe key is set in `.env`, so try one sandbox payment by hand |
| 92 Defer to installment | ✅ | T: nothing charged, hours activated |
| 93 Retry gateway | ✅ | T: declined and cancelled can be retried |
| 94 Receipt / deferral confirmation | ✅ | T. C: the deferral PDF says "not a receipt" |
| 95 Status history | ✅ | T |
| 96 Advisor withdraws | ✅ | T |
| 97 Student payment history | ✅ | T. L |
| 98–101 Financial records list, search, filter, details | ✅ | T. L: Coordinator and Admin, Advisor refused |
| 102 Refund / cancel deferred | ✅ | T: refund once, no wallet credit for deferred, hours revoked |
| 127 Export financial records | ✅ | T: CSV with formula neutralization. L |

### Graduation plans and exit exams
| Req | Status | Evidence |
| --- | --- | --- |
| 103 Create plan | ✅ | T: season, prerequisites, per-term limit |
| 104 / 105 Update / delete draft | ✅ | T: submitted is read-only |
| 106 Private draft | ✅ | T |
| 107 Submit | ✅ | T: all placed, or an approved exit exam |
| 108 Request exit exam | ✅ | T: exactly one failed course that can't be placed |
| 109 Decide exit exam | ✅ | T: rechecks on approval |
| 110–112 List, filter, search plans | ✅ | T: drafts excluded, Cairo dates |
| 113 Accept / reject plan | ✅ | T: rejection returns a private draft |
| 114 Student sees accepted plan | ✅ | T. L: 404 until accepted |
| 115 Student sees exit-exam status | ✅ | T. L |

### Calendar, notifications, dashboard, history
| Req | Status | Evidence |
| --- | --- | --- |
| 116 Google Calendar sync | ✅ / 🔵 | T: OAuth state, recurring events in Cairo time, no duplicates. Needs one real Google sign-in by hand |
| 117 Student notifications | ✅ | C: every listed event has a message and a sender (swap opened/completed/expired, review, slot decision, process, reopen, extra-hours decision, payment, deferral, refund, plan, exit exam). T |
| 118 Probation warning email | ✅ | T. C: sent when a second consecutive probation semester GPA is recorded. Needs SMTP for a live demo |
| 119 Advisor notifications | ✅ | C, T: assigned, slot change submitted and withdrawn |
| 120 Coordinator notifications | ✅ | C, T: plan submitted, exit exam, mandatory removal, extra hours, reversal |
| 121 Deadline reminders | ✅ | T. C: hourly check from `server.js`, 7/3/1 days, deduplicated |
| 122 Pending-work dashboard | ✅ | T. L: Coordinator 200, Advisor and Admin refused |
| 123–126 Schedule activity, filter, search, export | ✅ | T. L |

## 5. Manual checks still worth doing before the demo

1. **Click through one full advising flow in the browser** on a replica set: create the draft,
   add courses, assign groups, mark ready, student requests a change, approve, process, reopen.
   The API steps for assign, remove and bachelor were verified live; the browser flow was not.
2. **Google Calendar (116):** connect one real Google account and sync a processed schedule.
3. **Stripe sandbox (91, 93):** pay one request with a test card, then decline one and retry.
4. **Emails (2, 118, 121):** set SMTP and send to a team inbox, not the seeded team members,
   unless they agree.

## 6. UI/UX notes noticed along the way (for the UX pass)

- **U1, design for errors:** the 503 from F1 shows the raw text *"requires a replica-set MongoDB
  deployment"* to the Advisor. Users should never see infrastructure wording.
- **U2:** `/graduation-plans/me` answers 404 when there's no accepted plan yet. Check that the
  page shows a friendly empty state and not an error.
- **U3, performance:** the main JS chunk is 780 kB (208 kB gzip) and jsPDF is 400 kB. Lazy-loading
  jsPDF and the staff-only pages would speed up the first load.

## 7. How to reproduce

```sh
git switch staging && git pull --ff-only
cd server && DOTENV_CONFIG_PATH=/dev/null npm test          # F2 shows up here
npm run seed && npm run dev
# on a STANDALONE MongoDB: log in as rania.fouad@guc.edu.eg (SEED_PASSWORD), open
# Students -> Rana Samy (64-19002) -> Draft schedule -> remove a group: F1 (503)
# on a REPLICA SET (?replicaSet=rs0): the same action succeeds
# assignable demo case: Laila (64-14421) -> eligible MNGT 601 -> select it -> assign Lecture 1
cd ../client && npm test && npm run lint && npm run build
```

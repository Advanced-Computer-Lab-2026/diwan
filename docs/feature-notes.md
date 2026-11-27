# Diwan feature notes and demo walkthroughs

Detailed notes moved here from the old README. The main README is at [../README.md](../README.md).

## Local Development

Use Node.js 22.12 or newer and a running MongoDB instance. Configure `server/.env`
using the settings documented in `server/.env.example`. Keep credentials out of Git.
The API defaults to port 5001; the Vite development proxy forwards `/api` there.

In `server/`:

```sh
npm ci
npm run dev
```

In a second terminal, from `client/`:

```sh
npm ci
npm run dev
```

Open the frontend URL printed by Vite, normally `http://127.0.0.1:5173`.
Login uses accounts in MongoDB, not browser fixtures. For disposable development
databases, `npm run seed` in `server/` creates accounts using `SEED_PASSWORD`.
**Seeding clears existing application collections. Do not run it on real data.**
Seed staff identities are defined in `server/seed/data/users.js`. The last entries of its
student lists use the team's real GUC inboxes, so password-reset codes can be demoed to a real
email.

Authentication (`/api/auth`): `POST /login` sets an httpOnly `token` cookie (JWT, one day);
`POST /logout` clears it; `GET /me` restores the session; `POST /forgot-password` and
`POST /reset-password` handle the six-digit email code.

Course removal works on standalone MongoDB for slotless selections. Removing a
course with assigned teaching slots requires replica-set transactions so that
schedule changes and seat releases commit together. An optional isolated local
setup is provided in `compose.mongo-rs.yml`; it does not convert the existing
database. See [requirement 72 and setup](draft-course-removal.md).

## Student Directory

Requirements 6-9 now use authenticated student list/detail APIs, search, all eight
filters, 25-row pagination, and role-scoped routes. Administrators and Coordinators
see both student types; Advisors retain their advising-only directory.

Workflow is calculated only from available current-term schedule records. Swap,
request, approval, payment, and reopening sources are not implemented here, so
full requirement-6 workflow coverage remains incomplete. Academic history and
transcripts show an explicit unavailable state rather than fictional records.

See [directory behavior and API contract](student-directory.md).

## Sprint 1 Admin Updates

The login page now links to a public forgot-password flow. Development OTP emails
are printed in the backend terminal when SMTP is not configured. Codes expire
after ten minutes, have five incorrect attempts, and a 60-second resend cooldown.
A successful reset invalidates prior sessions and returns the user to login.

Account activation/deactivation and catalogue deletion use confirmation dialogs.
Term forms display all applicable reasons beneath the corresponding fields.
Offerings use dedicated draft/group forms, tabbed details, explicit publication
targets, and course-aware readiness checks.

See [scope, checks, and remaining limitations](sprint-one-admin-updates.md).

## Notifications (Requirements 117-121)

Every notification is shown in-app (Notifications page, with an **Open** link to the related page).
Only important ones are also emailed to the user's GUC address (the table in
`server/utils/notification-emails.js`); without SMTP the email is printed in the server terminal.
Events are sent through `server/utils/notifications.js`, so features only call one function.
After `npm run seed`, every notification type is already on the demo accounts, built from seeded
records, so **Open** shows the payment, request, plan or schedule each one is about. Nour Adel
(64-11872) holds the advising-student ones (review, slot-change decision and withdrawal, extra-hours
decisions, a failed payment, a deferred charge later cancelled), Mohamed Asser (64-18105) the swap ones
(open swaps he can accept, his expired and completed requests), Rania Fouad the advisor ones, and Tarek
Hosny and Amira Saleh the coordinator ones. Companions hold what the rules keep off those accounts: Omar
Elsawaf (64-18106) an open swap request (Mohamed must stay free to accept, scenario A), Omar Hassan
(64-10234) the probation warning, Abdelrahman Wasfy (58-18101) a payment and a refund, Sara Nabil
(58-18202, Rania's) an approved exit exam and an accepted graduation plan, and the lifecycle students
(64-190xx) processed and reopened schedules. A schedule notification opens the term it is about
(`/schedule?termId=...`). The advising-deadline reminders arrive on the server's first start.
Administrators receive no notification type on this branch.

Try each one (seeded password for every account; all emails end in `guc.edu.eg`):

| Event | Log in as | Do | Who is notified (✉ = also emailed) |
| --- | --- | --- | --- |
| Swap opened (117) | a CS semester 5 normal student without an open request | Schedule swaps → request a swap | you (in-app); students in the groups you chose (in-app) |
| Swap completed (117) | a student in a desired group of an open request | Schedule swaps → complete it | both students ✉ |
| Swap expired (117) | Administrator | set the Winter swap deadline to yesterday, then open Schedule swaps as a student | the requester ✉ |
| Study group assigned (117) | Coordinator | Schedule templates → assign a normal student | the student ✉ |
| Ready for review / processed / reopened (117) | Advisor | a student's advising schedule → mark ready, process, reopen | the student ✉ |
| Slot change submitted / withdrawn (119) | an advising student with a schedule ready for review | Slot-change requests → request, then withdraw | the assigned advisor (✉ on submit only); you (in-app) |
| Slot change decided (117) | Advisor or Coordinator | Slot-change requests → approve or reject a pending one | the student ✉ |
| Advisor assigned (119) | Coordinator | Advisor assignments → assign Ahmed Samir or Bassel Abouyoussef | the advisor ✉ |
| Exit-exam / removal / extra-hours requested (120) | Advisor | a student's page → new request | every active Coordinator ✉ (Wael Sobhy is deactivated and is skipped) |
| Decisions on those (117) | Coordinator (Tarek Hosny or Amira Saleh) | decide a pending request | the student ✉ |
| Paid / deferred / payment failed (117) | an advising student with an approved request awaiting payment | My payments → pay or defer | you ✉ (a failed payment is in-app only); your advisor (in-app) |
| Refund or cancellation requested / done (117, 120) | Advisor, then Coordinator | Financial records | every Coordinator ✉; then the student ✉ |
| Graduation plan submitted (120) | Advisor with a draft plan | submit it | every active Coordinator ✉ |
| Graduation plan decided (117) | Coordinator | accept or return the submitted plan | the student ✉ (a returned plan only says it is being revised); the submitting advisor ✉ |

- **121 reminders:** the server checks at startup and every hour. 7, 3 and 1 Cairo days before a
  term's advising deadline, each Advisor is reminded of their assigned students whose schedule is not
  Processed, and each Coordinator gets the totals. A missed reminder is caught up once; no reminder
  is sent twice. After `npm run seed` the Spring advising deadline is 7 days away, so `npm run dev`
  sends the 7-day reminders immediately; reseed after a week to keep the Spring advising period open.
- **118 probation warning:** as an Administrator, open a student's details and record a semester's
  cumulative GPA under **Semester GPAs**. The second probation semester in a row (GPA 3.70 or above)
  emails an advising student a warning, once. A recorded Summer counts as a semester; a Summer with no
  GPA is skipped, so Spring and the next Winter are consecutive; a missing Winter or Spring breaks the
  run. The email is required, so if it fails the panel says so and saving the semester again retries
  it. Demo: record Summer of last academic year (or Winter of this one) with 3.80 for Hussein Elrayes
  (61-18102), whose Spring was his first probation semester. Cases that must **not** warn: Omar Hassan (64-10234) is already on his third
  probation semester and was warned at the second; Hassan Tarek (58-10987) has no Spring GPA, so his
  run is broken (recording that Spring does not warn, as it is not his latest semester); recording a
  probation GPA for Nour Adel (64-11872) is only her first; Youssef Kamal (61-10561) was already warned.

## Checks

From `server/`, run `npm test`. API tests use a disposable in-memory MongoDB
instance and do not seed or modify the development database. The first test run
may download a MongoDB test binary.

From `client/`, run `npm test`, `npm run lint`, and `npm run build`.
Production hosting must route `/api` to the backend and serve `index.html` for
frontend deep links; the Vite development proxy is not a production proxy.

## Advising Hours And Saved Drafts

Requirements 73-74 add the credit-hour breakdown and resumption of existing,
automatically persisted drafts. Required extra hours remain separate from
unavailable financial activation. Draft creation and mandatory selection remain
Group 3's responsibility; no development-data seeding command is included.
See [behavior, ownership boundaries, and checks](advising-hours-drafts.md).

## Extra-Hours Payments
Requirements 88, 90-94 and 97-102, 127 let advising students pay approved extra hours
from their wallet or a sandbox payment gateway, or add them to their next installment,
and let Coordinators and Administrators search, export, refund and cancel the charges.
The gateway is Stripe test mode when `STRIPE_SECRET_KEY` is set in `server/.env`, and a
simulated in-app gateway otherwise. Card details are entered only on the gateway, never in Diwan.

## License
The payment gateway uses [Stripe](https://stripe.com) in test mode through its public API.
Stripe's client libraries are released under the Apache License 2.0.

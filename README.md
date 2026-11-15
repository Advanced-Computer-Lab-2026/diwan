# diwan

University scheduling and advising system with an Express/MongoDB API and React frontend.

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
database. See [requirement 72 and setup](docs/draft-course-removal.md).

## Student Directory

Requirements 6-9 now use authenticated student list/detail APIs, search, all eight
filters, 25-row pagination, and role-scoped routes. Administrators and Coordinators
see both student types; Advisors retain their advising-only directory.

Workflow is calculated only from available current-term schedule records. Swap,
request, approval, payment, and reopening sources are not implemented here, so
full requirement-6 workflow coverage remains incomplete. Academic history and
transcripts show an explicit unavailable state rather than fictional records.

See [directory behavior and API contract](docs/student-directory.md).

## Sprint 1 Admin Updates

The login page now links to a public forgot-password flow. Development OTP emails
are printed in the backend terminal when SMTP is not configured. Codes expire
after ten minutes, have five incorrect attempts, and a 60-second resend cooldown.
A successful reset invalidates prior sessions and returns the user to login.

Account activation/deactivation and catalogue deletion use confirmation dialogs.
Term forms display all applicable reasons beneath the corresponding fields.
Offerings use dedicated draft/group forms, tabbed details, explicit publication
targets, and course-aware readiness checks.

See [scope, checks, and remaining limitations](docs/sprint-one-admin-updates.md).

## Notifications (Requirements 117-121)

Every notification is shown in-app (Notifications page, with an **Open** link to the related page)
and emailed to the user's GUC address; without SMTP the email is printed in the server terminal.
Events are sent through `server/utils/notifications.js`, so features only call one function.

- **121 reminders:** the server checks at startup and every hour. 7, 3 and 1 Cairo days before a
  term's advising deadline, each Advisor is reminded of their assigned students whose schedule is not
  Processed, and each Coordinator gets the totals. A missed reminder is caught up once; no reminder
  is sent twice. After `npm run seed` the Spring advising deadline is 7 days away, so `npm run dev`
  sends the 7-day reminders immediately; reseed after a week to keep the Spring advising period open.
- **118 probation warning:** as an Administrator, open a student's details and record a semester's
  cumulative GPA under **Semester GPAs**. The second probation semester in a row (GPA 3.70 or above;
  Winter, Spring and Summer count) emails an advising student a warning, once. Demo: record
  Summer of last academic year with 3.80 for Hussein Elrayes (61-18102), whose Spring was his first
  probation semester.
- **117, 119, 120:** already sent: advisor assignment and study groups; every Coordinator when an
  Advisor submits an exit-exam, mandatory-course removal or extra-hours request, or asks for a
  financial reversal; the advising student when an extra-hours or exit-exam request is decided, and
  when a payment succeeds or fails, a charge is deferred, a refund is issued, or a deferred charge
  is cancelled. The other events (swaps, slot changes, graduation plans) are ready for their features to call.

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
See [behavior, ownership boundaries, and checks](docs/advising-hours-drafts.md).

## Extra-Hours Payments
Requirements 88, 90-94 and 97-102, 127 let advising students pay approved extra hours
from their wallet or a sandbox payment gateway, or add them to their next installment,
and let Coordinators and Administrators search, export, refund and cancel the charges.
The gateway is Stripe test mode when `STRIPE_SECRET_KEY` is set in `server/.env`, and a
simulated in-app gateway otherwise. Card details are entered only on the gateway, never in Diwan.

## License
The payment gateway uses [Stripe](https://stripe.com) in test mode through its public API.
Stripe's client libraries are released under the Apache License 2.0.

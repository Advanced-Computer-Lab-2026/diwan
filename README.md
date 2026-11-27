# Diwan: GUC Scheduling and Advising System

Diwan is a web application for the German University in Cairo (GUC) that builds and manages
student timetables. Administrators set up terms, the course catalogue and course offerings; the
Coordinator assigns study groups and advisors; Advisors build personal schedules for advising
students; and students view their schedules, request changes, pay for extra hours and track their
requests. It is a MERN application (MongoDB, Express, React, Node.js) built for the Advanced
Computer Lab course (Winter 2026).

> Detailed demo walkthroughs (notifications, payments, seeded accounts per case) are in
> [docs/feature-notes.md](docs/feature-notes.md). Demo accounts are listed in
> [docs/demo-accounts.md](docs/demo-accounts.md).

## Table of contents

- [Motivation](#motivation)
- [Build status](#build-status)
- [Code style](#code-style)
- [Screenshots](#screenshots)
- [Tech/Framework used](#techframework-used)
- [Features](#features)
- [Code examples](#code-examples)
- [Installation](#installation)
- [How to use](#how-to-use)
- [API reference](#api-reference)
- [Tests](#tests)
- [Contribute](#contribute)
- [Credits](#credits)
- [License](#license)

## Motivation

Scheduling at the GUC involves thousands of students, hundreds of lecture, tutorial and lab groups,
and several people who must agree on each timetable. Normal students follow a fixed study-group
timetable, but *advising students* (on probation, with failed or unattended courses, an undeclared
major, or transferring) need a personal schedule built by an Advisor, within a credit-hour allowance,
without timetable clashes and without overfilling any group.

Doing this with spreadsheets and emails is slow and error-prone: two advisors can give away the same
last seat, a deadline can pass unnoticed, and nobody knows which step a student is stuck on. Diwan
puts the whole process in one place: the rules are enforced by the server (prerequisites, clashes,
capacity, deadlines, credit hours), every step has a clear status, and every person sees only what
their role allows.

## Build status

The project is feature-complete for Sprint 1 and Sprint 2 and all automated checks pass:
**987 server tests** and **498 client tests**, lint clean, production build succeeds
(November 2026). It is **not** a perfect project. Known issues and limitations:

- **Mandatory course not offered this term blocks a draft schedule (bug, open).** The rule
  "all mandatory courses must be selected before adding other courses"
  (`server/utils/draft-course-policy.js`) also counts mandatory courses that are not offered in the
  term, which cannot be selected. A student in that situation cannot get any other course added.
  The validation panel treats the same case as a non-blocking note, so the two disagree.
- **Removing a course that already has assigned groups needs MongoDB transactions.** On a
  standalone MongoDB the server answers `503` for that action; it works on a replica set
  (an optional local setup is in `compose.mongo-rs.yml`). See
  [docs/draft-course-removal.md](docs/draft-course-removal.md).
- **No transactions elsewhere.** Racy writes use single conditional `findOneAndUpdate` calls with
  compensation instead of transactions; this is tested, but a server crash between two steps could
  still leave a seat count to correct by hand.
- **Desktop only.** The interface is designed and checked for desktop browsers. Narrow (phone)
  screens are not supported and some pages scroll sideways.
- **Payments are test mode only.** Stripe runs in test mode (`sk_test_` keys); without a key a
  simulated gateway is used. No real money can be taken.
- **Google Calendar sync is limited to test users.** The Google OAuth app is in testing mode, so
  only Google accounts added as test users in Google Cloud Console can connect.
- **Slow machines:** the full client test suite can time out when run with full parallelism; run it
  with `npx vitest run --maxWorkers=2` if that happens.
- **Dense pages:** the Eligible courses and Course slots pages show a lot of information at once and
  still need a design pass.
- **No production deployment.** The Vite proxy is for development only; production hosting must
  route `/api` to the backend and serve `index.html` for client routes.

## Code style

The whole team (including the AI coding agents used on the project) follows one written contract,
[AGENTS.md](AGENTS.md), and the templates in [docs/ai-templates.md](docs/ai-templates.md).

- **Language:** modern JavaScript (ES modules, `async`/`await`) on both server and client.
- **Naming conventions:**
  - Files and folders: `kebab-case` (`slot-change-request-controller.js`, `student-directory-page.jsx`).
  - React components: `PascalCase` (`DataTable`, `StudentPagesPanel`), one page per
    `<feature>-page.jsx` file with a default export.
  - Functions and variables: `camelCase` (`takeSeats`, `getWorkflowStatus`); permission checks
    are `canX(user)`.
  - API routes: kebab-case plural nouns under `/api` (`/api/slot-change-requests/:id`).
  - Mongoose models: singular `PascalCase` (`StudentSchedule`, `SlotChangeRequest`).
  - CSS: one file per feature in `client/src/styles/`, classes prefixed with the feature name
    (`slot-change-option`), colours only through design tokens (`var(--teal)`), never hex values.
- **Server layering:** `route → protect → authorize(role) → validate(Joi schema) → controller`.
  Business rules live in pure functions in `server/utils/` so they can be unit tested.
- **Errors:** controllers throw `AppError(status, message)`; a single error handler formats them.
- **Linting:** ESLint (`npm run lint` in `client/`) with the React Hooks plugin.
- **Git:** feature branches from `staging` (`feature/…`, `fix/…`, `docs/…`), pull requests into
  `staging`, and [Conventional Commits](https://www.conventionalcommits.org/) that name the
  requirement, for example `feat: let students withdraw a pending slot-change request (Req 42)`.
  See [PROJECT_CONVENTIONS.md](PROJECT_CONVENTIONS.md).

## Screenshots

**1. Sign in**
![Sign-in page](docs/screenshots/01-login.png)

**2. Advisor overview**
![Advisor overview with the role-based sidebar](docs/screenshots/02-advisor-overview.png)

**3. Building an advising student's draft schedule, step by step**
![Draft schedule with mandatory courses, groups and validation steps](docs/screenshots/03-draft-schedule.png)

**4. Assigning lecture, tutorial and lab groups on the weekly grid**
![Course slots page with the weekly grid and the group inspector](docs/screenshots/04-assign-groups.png)

**5. Reviewing a slot-change request: current group, available and unavailable alternatives**
![Slot-change request review](docs/screenshots/05-slot-change-review.png)

**6. A student's weekly schedule**
![Weekly schedule of a student](docs/screenshots/06-student-weekly-schedule.png)

**7. Bachelor-project selection**
![Bachelor project page](docs/screenshots/07-bachelor-project.png)

## Tech/Framework used

**MERN stack**

| Layer | Technology |
| --- | --- |
| Database | [MongoDB](https://www.mongodb.com/) with [Mongoose 9](https://mongoosejs.com/) (models, discriminators for user roles) |
| Server | [Node.js 22](https://nodejs.org/) and [Express 5](https://expressjs.com/) (ES modules) |
| Client | [React 19](https://react.dev/) with [React Router 7](https://reactrouter.com/), built with [Vite](https://vite.dev/) |

**Other libraries and services**

- [Joi](https://joi.dev/): request validation on every route.
- [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken) and [bcryptjs](https://github.com/dcodeIO/bcrypt.js): JWT sessions in an httpOnly cookie and password hashing.
- [Nodemailer](https://nodemailer.com/): password-reset codes and notification emails.
- [Stripe](https://stripe.com/) (test mode): the extra-hours payment gateway.
- [Google Calendar API](https://developers.google.com/calendar): exporting a schedule to Google Calendar.
- [jsPDF](https://github.com/parallax/jsPDF) and jspdf-autotable: transcript, schedule and receipt PDFs.
- [lucide-react](https://lucide.dev/): icons.
- Plain CSS with design tokens (no UI library).
- Testing: Node's built-in test runner with [mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server) (server), [Vitest](https://vitest.dev/) and [Testing Library](https://testing-library.com/) (client), [Playwright](https://playwright.dev/) (browser checks).
- [Postman](https://www.postman.com/) collections for manual API testing (`postman/`).

## Features

Every user signs in with their GUC email. The sidebar, pages and API access depend on the role.

**Everyone**
- Sign in, sign out, and reset a forgotten password with a six-digit email code.
- View their profile and in-app notifications (important ones are also emailed).
- Top-bar breadcrumb and back links that always go one level up.

**Administrator**
- Manage academic terms with their swap, advising and payment deadlines.
- Manage the course catalogue, including CSV import with row-by-row error reports.
- Create course offerings with lecture, tutorial and lab groups (rooms, times, capacities), and
  publish or unpublish them.
- Activate or deactivate user accounts; record semester GPAs (with a probation warning).
- View schedule activity, financial records and lecture pairings.

**Coordinator**
- Search and filter all students and see each one's calculated workflow status and blocking step.
- Manage advisors and assign or reassign advisors to advising students.
- Assign study-group schedule templates to normal students.
- Decide mandatory-course removals, extra-hours requests, exit exams and graduation plans.
- A pending-work dashboard of everything waiting for a decision.
- Refund or cancel extra-hours charges.

**Advisor** (Coordinators can do the same for any advising student)
- Search all advising students; filter to "My assigned students".
- See a student's academic history, transcript (with PDF download), advising reasons,
  credit-hour allowance and scheduling preferences.
- Build the draft schedule: mandatory courses first, then eligible courses, then lecture,
  tutorial and lab groups on a weekly grid, with live credit-hour totals and clash checks.
- Validate the draft, mark it ready for student review, process it, and reopen it with a reason.
- Review slot-change requests by comparing the current group with available alternatives.
- Add the bachelor project in Winter or Spring with its accompanying courses.
- Request extra hours, mandatory-course removals and exit exams; prepare graduation plans.

**Normal student**
- View their weekly schedule and download it as a PDF.
- Request a group swap with matching students before the swap deadline.

**Advising student**
- View their academic history and transcript; submit scheduling preferences.
- See their schedule once it is ready for review, and request a slot change or withdraw it.
- Pay approved extra hours from their wallet or the payment gateway, or defer them to the next
  installment, and download receipts.
- View their graduation plan, and sync their schedule to Google Calendar.

## Code examples

**1. Taking seats safely without transactions** (`server/utils/seats.js`). Each seat is taken
with one conditional update ("+1 only if not full"), so two advisors can never take the same last
seat. If one group is full, the seats already taken are given back.

```js
export const takeSeats = async (slotIds, { session = null, strict = false } = {}) => {
  if (strict && !session) throw new AppError(503, 'Strict seat changes require a MongoDB transaction');
  const taken = [];
  for (const id of slotIds) {
    const slot = await Slot.findOneAndUpdate(
      { _id: id, $expr: { $lt: ['$assignedCount', '$maxCapacity'] } },
      { $inc: { assignedCount: 1 } },
      { session },
    );
    if (!slot) {
      if (strict) throw new AppError(409, 'This group has no remaining seats. Reload before trying again.');
      await releaseSeats(taken, { session });
      return id;
    }
    taken.push(id);
  }
  return null;
};
```

**2. The credit-hour allowance** (`server/utils/credit-hours.js`). The allowance depends on the
semester; students on probation (GPA 3.70 or above on the GUC scale) get 25% fewer hours, rounded up.

```js
const STANDARD_ALLOWANCE = [
  { fromSemester: 8, hours: 24 },
  { fromSemester: 7, hours: 28 },
  { fromSemester: 5, hours: 30 },
  { fromSemester: 3, hours: 34 },
];

export const getStandardAllowance = (semester) => {
  if (!Number.isInteger(semester) || semester < 3) return null;
  return STANDARD_ALLOWANCE.find(({ fromSemester }) => semester >= fromSemester).hours;
};

export const getAllowance = (student) => {
  if (getAllowanceIssues(student).length > 0) return null;
  const standard = getStandardAllowance(student.currentSemester);
  return student.gpa >= 3.7 ? Math.ceil(standard * 0.75) : standard;
};
```

**3. Timetable clash detection** (`server/utils/slot-clash.js`). A group can meet several times a
week; two groups clash when any of their sessions overlap on the same day.

```js
// Adjacent meetings do not overlap, regardless of room.
const timesClash = (a, b) =>
  a.day === b.day &&
  a.startTime < b.endTime &&
  b.startTime < a.endTime;

export const findSessionClash = (a, b, roomOnly = true) => {
  for (const sessionA of a.sessions ?? []) {
    for (const sessionB of b.sessions ?? []) {
      if (sessionA && sessionB && timesClash(sessionA, sessionB)
        && (!roomOnly || normalizeRoom(sessionA.room) === normalizeRoom(sessionB.room))) return [sessionA, sessionB];
    }
  }
  return null;
};
```

**4. Deadlines in Cairo time** (`server/validators/catalogue-validators.js`). A deadline stays
open for the whole deadline day in Africa/Cairo, whatever the server's time zone is.

```js
export function isDeadlineOpen(date) {
  return cairoDay.format(new Date()) <= cairoDay.format(date);
}
```

**5. A calculated workflow status** (`server/services/student-workflow.js`). The status shown to
staff is never stored; it is derived from the schedule and the history of events, so it cannot get
out of date.

```js
export function getWorkflowStatus(student, schedule, workflow = {}) {
  if (student.studentType === 'Normal') {
    if (!schedule) return status('Not Assigned', BLOCKING_STEPS.assignGroup);
    if (!hasAssignedGroup(schedule)) return UNAVAILABLE;
    return swapWorkflowStatuses[workflow.swapRequest?.status]
      ?? status('Schedule Assigned', BLOCKING_STEPS.none);
  }
  if (!schedule) {
    return status('Not Started', student.advisorId ? BLOCKING_STEPS.courseSelection : BLOCKING_STEPS.assignAdvisor);
  }
  if (schedule.status === 'Processed') return status('Processed', BLOCKING_STEPS.none);
  if (workflow.wasReopened) return status('Reopened', BLOCKING_STEPS.courseSelection);
  if (workflow.changeRequestStatus === 'Pending') {
    return status('Change Request Pending', BLOCKING_STEPS.slotChangeDecision);
  }
  // … pending approval, payment choice, then the schedule's own step
}
```

**6. The client's only `fetch` wrapper** (`client/src/services/api.js`). Every request goes to the
relative `/api`, sends the session cookie, and turns errors into one `ApiError` type. A `401` tells
the app the session expired.

```js
export async function request(path, { body, expireSession = true, ...options } = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'include',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && expireSession) window.dispatchEvent(new Event('diwan:session-expired'));
    throw new ApiError(data?.message || `Request failed (${response.status}).`, response.status, Array.isArray(data?.errors) ? data.errors : []);
  }
  return data;
}
```

## Installation

**Requirements**

- [Node.js](https://nodejs.org/) **22.12 or newer** (includes npm)
- [MongoDB](https://www.mongodb.com/try/download/community) running locally (or a MongoDB Atlas URI)
- [Git](https://git-scm.com/)
- Optional: a Stripe test key, SMTP credentials, and a Google OAuth client (see below)

**Steps**

```sh
git clone https://github.com/Advanced-Computer-Lab-2026/diwan.git
cd diwan

# Server
cd server
npm ci
cp .env.example .env        # then fill in the values (see the table below)
npm run seed                # WIPES the database and creates demo data and accounts
npm run dev                 # API on http://localhost:5001

# Client (second terminal)
cd client
npm ci
npm run dev                 # http://127.0.0.1:5173, proxies /api to port 5001
```

**`server/.env` settings** (all documented in `server/.env.example`)

| Variable | Needed | Purpose |
| --- | --- | --- |
| `PORT`, `NODE_ENV` | yes | API port (5001 by default) and environment |
| `MONGODB_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | Secret for signing session tokens (a long random string) |
| `CLIENT_URL` | yes | The React app's origin, allowed to send the login cookie |
| `SEED_PASSWORD` | for seeding | Password given to every demo account |
| `SMTP_*`, `MAIL_FROM` | optional | Real email; leave `SMTP_HOST` empty to print emails in the server terminal |
| `STRIPE_SECRET_KEY` | optional | Stripe **test** key; empty uses the simulated payment gateway |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | optional | Google Calendar sync; empty turns it off |

Never commit `.env`.

## How to use

1. Open `http://127.0.0.1:5173` and sign in with a demo account from
   [docs/demo-accounts.md](docs/demo-accounts.md) using the `SEED_PASSWORD` you chose.
   For example: Mona (Administrator), Tarek Hosny (Coordinator), Rania Fouad (Advisor).
2. **Build a schedule as an Advisor:** Advising students → open a student → **Draft schedule**:
   create the draft, save the mandatory courses (step 1), open **Add courses and assign groups**
   (step 2), assign each course's groups on the weekly grid, then **Mark ready for review** and
   **Process schedule** (step 3).
3. **Review a change as an Advisor:** Slot-change requests → open a request → choose an available
   group → Approve.
4. Every page has a back link and a breadcrumb; nothing relies on the browser's back button.

## API reference

All routes are under `/api`, take and return JSON, and (except sign-in and password reset) need the
`token` session cookie set by `POST /api/auth/login`. Errors return `{ "message": "..." }` with the
HTTP status (`400` invalid input, `401` not signed in, `403` wrong role or not the assigned advisor,
`404` not found, `409` conflict such as a full group or a passed deadline). There are 32 resource
routers in `server/app.js`; the main routes are:

| Method | Route | Roles | Description |
| --- | --- | --- | --- |
| `POST` | `/api/auth/login` | public | Body `{ email, password }`. Sets the session cookie and returns the user. |
| `POST` | `/api/auth/logout` | signed in | Clears the session cookie. |
| `GET` | `/api/auth/me` | signed in | Returns the current user (used to restore the session). |
| `POST` | `/api/auth/forgot-password` | public | Body `{ email }`. Emails a six-digit reset code. |
| `POST` | `/api/auth/reset-password` | public | Body `{ email, otp, newPassword }` (6-digit code, password of 8+ characters). Sets the new password and ends old sessions. |
| `GET` | `/api/students?q=&page=&major=…` | Admin, Coordinator, Advisor | Paged student search (25 per page) with filters and workflow status. |
| `GET` | `/api/students/:studentId` | Admin, Coordinator, Advisor | One student's details. |
| `POST` | `/api/advising-schedules` | Advisor, Coordinator | Body `{ studentId }`. Creates the draft schedule for the advising term. |
| `GET` | `/api/advising-schedules/:studentId` | Advisor, Coordinator | The draft, its term, credit hours and mandatory courses. |
| `PATCH` | `/api/advising-schedules/:studentId/mandatory-courses` | Advisor, Coordinator | Body `{ courseIds: [...] }`. Saves the chosen mandatory courses. |
| `GET` | `/api/advising-schedules/:studentId/lifecycle` | Advisor, Coordinator | Validation issues and whether it can be marked ready or processed. |
| `PATCH` | `/api/advising-schedules/:studentId/ready` | Advisor, Coordinator | Marks a complete, valid draft Ready for Student Review. |
| `PATCH` | `/api/advising-schedules/:studentId/process` | Advisor, Coordinator | Finalizes the schedule (blocked by pending requests). |
| `PATCH` | `/api/advising-schedules/:studentId/reopen` | Advisor, Coordinator | Body `{ reason }` (5–500 characters). Returns it to Draft. |
| `GET` | `/api/eligible-courses/students/:studentId?termId=` | Advisor, Coordinator | Courses the student can take in the term, with reasons when one cannot be added. |
| `POST` / `PATCH` / `DELETE` | `/api/slot-assignments/students/:studentId/courses/:courseId` | Advisor, Coordinator | Assign, change or remove a group. Body `{ termId, version, slotId, definitionToken }` (+ `currentSlotId` to change). |
| `POST` | `/api/slot-change-requests/me` | Advising student | Body `{ currentSlotId, note }`. Requests a different group. |
| `PATCH` | `/api/slot-change-requests/me/:id/withdraw` | Advising student | Withdraws a pending request. |
| `GET` | `/api/slot-change-requests?status=&course=&advisor=&from=&to=` | Advisor, Coordinator | Searchable, filterable list of requests. |
| `PATCH` | `/api/slot-change-requests/:id/decision` | Advisor, Coordinator | Body `{ decision: "Approved" \| "Rejected", replacementSlotId?, responseNote? }`. |
| `GET` / `PUT` | `/api/bachelor-projects/students/:studentId` | Advisor, Coordinator | Read or set the bachelor project. Body `{ termId, selected, version }`. |
| `GET` | `/api/swaps/open` · `POST /api/swaps/me` | Normal student | Open swap requests, and request a group swap. |
| `GET` | `/api/workflow-dashboard` | Coordinator | Pending work grouped by status, request type and advisor. |

Example:

```sh
curl -c cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"rania.fouad@guc.edu.eg","password":"<SEED_PASSWORD>"}' \
  http://localhost:5001/api/auth/login

curl -b cookies.txt "http://localhost:5001/api/slot-change-requests?status=Pending"
```

The `postman/` folder has ready-made Postman collections for these routes.

## Tests

**How to run**

```sh
cd server && DOTENV_CONFIG_PATH=/dev/null npm test   # 987 API and unit tests (in-memory MongoDB)
cd client && npm test                                # 498 component and page tests (Vitest)
cd client && npm run lint && npm run build
```

Server API tests start a fresh in-memory MongoDB for each file, so they never touch the
development database. Client tests render the real `App` with a mocked `fetch`. Results of the
latest full run (November 2026):

```text
server  ℹ tests 987   ℹ pass 987   ℹ fail 0
client  Tests 498 passed (498)
```

**Example tests** (58 server API test files, 27 server unit test files and 40 client test files; some snippets below are shortened)

1. **Two advisors, one seat** (`server/test/slot-assignment-api.test.js`). Two staff members
   assign the same group at the same moment; exactly one succeeds, and the seat count goes up once.

   ```js
   await t.test('same-version writes and double-click removal have one winner and no double decrement', async () => {
     let body = await f.body();
     let results = await Promise.all([f.call('POST', f.path(), body), f.call('POST', f.path(), body, f.coordinator)]);
     assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
     assert.equal(await f.count(), 1);
   });
   ```

2. **Credit-hour allowance by semester** (`server/utils/credit-hours.test.js`).

   ```js
   test('standard allowance follows every semester band and remains known after semester eight', () => {
     for (const [semester, expected] of [[3, 34], [4, 34], [5, 30], [6, 30], [7, 28],
       [8, 24], [9, 24], [10, 24], [12, 24]]) {
       assert.equal(getStandardAllowance(semester), expected);
     }
   });
   ```

3. **Probation rounding** (`server/utils/credit-hours.test.js`): a GPA of 3.70 or above gives 25%
   fewer hours, rounded up, in every semester band.

   ```js
   test('allowance is a number with probation rounding at GPA 3.70 across every band', () => {
     for (const [currentSemester, standard, probation] of [[3, 34, 26], [5, 30, 23], [7, 28, 21], [8, 24, 18]]) {
       for (const [gpa, expected] of [[3.699999, standard], [3.7, probation]]) {
         assert.equal(getAllowance({ currentSemester, gpa }), expected);
       }
     }
   });
   ```

4. **Hiding a useless filter** (`client/src/test/slot-change-requests.test.jsx`): an advisor only
   sees their own students' requests, so the Advisor filter is hidden for them and ignored in the URL.

   ```js
   it('hides the Advisor filter from an Advisor, ignores it in the URL, and shows Course in the main row', async () => {
     const fetch = mockList(advisor);
     mount('/slot-change-requests?advisor=other-advisor');
     expect(await screen.findByLabelText('Course')).toBeVisible();
     expect(screen.queryByLabelText('Advisor')).not.toBeInTheDocument();
   });
   ```

5. **Safe back links** (`client/src/utils/page-trail.test.js`): the "page you came from" stored in
   the URL is only followed when it is a path inside Diwan, never another website.

   ```js
   it('follows only same-app paths', () => {
     expect(safeBackUrl('/students/64-1?x=1')).toBe('/students/64-1?x=1');
     for (const value of ['https://evil.example/', '//evil.example', '/\\evil', 'students', null]) {
       expect(safeBackUrl(value)).toBeNull();
     }
   });
   ```

6. **Draft schedule steps** (`client/src/test/advising-schedule.test.jsx`): step 2 links to the
   eligible courses of the draft's term and comes back to the draft.

   ```js
   it('links step 2 to the eligible courses of the draft term, returning to the draft', async () => {
     mockApi({ 'GET /api/advising-schedules/58-18101': () => response(view(draft)) });
     mount();
     const link = await screen.findByRole('link', { name: 'Add courses and assign groups' });
     const url = new URL(link.getAttribute('href'), 'https://diwan.test');
     expect(url.searchParams.get('termId')).toBe('term-1');
   });
   ```

## Contribute

Contributions are welcome, and there is plenty left to improve (see [Build status](#build-status)):

1. Read [AGENTS.md](AGENTS.md) (coding rules) and [PROJECT_CONVENTIONS.md](PROJECT_CONVENTIONS.md).
2. Create a branch from `staging`: `feature/<name>`, `fix/<name>` or `docs/<name>`.
3. Keep changes small, add tests for every rule you add or change, and run the server tests and the
   client tests, lint and build before opening a pull request.
4. Open the pull request into `staging` (never `main`), name the requirement number(s), and fill in
   the sections Requirements, API, Shared files, Decisions, How to test, Checks and Not done.

Good first issues: the mandatory-course bug above, a design pass on the Eligible courses page, and
phone layouts.

## Credits

- The team: see the repository's contributors list on GitHub.
- Official documentation: [MDN Web Docs](https://developer.mozilla.org/), [React](https://react.dev/learn),
  [React Router](https://reactrouter.com/), [Express](https://expressjs.com/),
  [Mongoose](https://mongoosejs.com/docs/), [MongoDB](https://www.mongodb.com/docs/),
  [Joi](https://joi.dev/api/), [Vite](https://vite.dev/guide/), [Vitest](https://vitest.dev/guide/),
  [Testing Library](https://testing-library.com/docs/), [Playwright](https://playwright.dev/docs/intro),
  [Node.js test runner](https://nodejs.org/api/test.html).
- Integrations: [Stripe API docs](https://docs.stripe.com/api) (test mode),
  [Google Calendar API](https://developers.google.com/calendar/api/guides/overview),
  [Nodemailer](https://nodemailer.com/).
- Icons by [Lucide](https://lucide.dev/).
- AI coding assistants (Claude Code and others) were used to write and review code, following the
  rules in [AGENTS.md](AGENTS.md); every change was reviewed and tested by the team.
- The GUC MET and DMET curriculum for course data, and the course's functional requirements.

## License

This project was built for an academic course at the German University in Cairo. The project's own
code has no open-source license yet; all rights are reserved by the team.

Third-party software keeps its own license:

- **Stripe**: the payment gateway uses the Stripe API in test mode. Stripe's client libraries are
  released under the **[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)**.
- **MIT**: React, React Router, Express, Mongoose, jsonwebtoken, Vite, Vitest, jsPDF,
  mongodb-memory-server. **MIT-0**: Nodemailer.
- **ISC**: lucide-react. **BSD-3-Clause**: bcryptjs, Joi.
- Google Calendar API use is subject to the [Google APIs Terms of Service](https://developers.google.com/terms).

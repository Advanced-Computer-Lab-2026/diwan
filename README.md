# Diwan

**Diwan** is a university scheduling and advising system for the GUC Faculty of Media
Engineering and Technology (MET and DMET). Administrators, Coordinators, Advisors and students
use one web app to manage terms, the course catalogue and teaching groups, build and process
student schedules, swap or change groups, request and pay for extra credit hours, and plan
graduation.

![Weekly schedule](docs/screenshots/02-weekly-schedule.png)

## Table of contents

- [Motivation](#motivation)
- [Build Status](#build-status)
- [Code Style](#code-style)
- [Screenshots](#screenshots)
- [Tech/Framework Used](#techframework-used)
- [Features](#features)
- [Code Examples](#code-examples)
- [Installation](#installation)
- [API Reference](#api-reference)
- [Tests](#tests)
- [How to Use](#how-to-use)
- [Contribute](#contribute)
- [Credits](#credits)
- [License](#license)

## Motivation

At the GUC, each semester's schedule is put together through spreadsheets, emails and office
visits. Students wait to hear which groups they got, Advisors check credit-hour and prerequisite
rules by hand, and Coordinators chase approvals and payments across several systems. Mistakes
such as double-booked seats, clashing slots and over-limit credit hours are found late.

Diwan puts that whole workflow in one place. The rules are enforced on the server: credit-hour
allowance, probation, prerequisites, seat capacity, clashes and deadlines. Each person sees only
what their role allows, and every step leaves a history. We built it as the Advanced Computer
Lab (ACL) 2026 project to practise building a full MERN application as a Scrum team.

## Build Status

![Node](https://img.shields.io/badge/node-%3E%3D22.12-339933?logo=node.js&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-8-47A248?logo=mongodb&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Sprint](https://img.shields.io/badge/sprint-2-blue)

Sprints 1 and 2 are complete and merged into `staging`. Each requirement ships with server API
tests and client tests. Known issues:

- **Some features need a MongoDB replica set.** Assigning, changing or removing a student's group
  (reqs 76–78), selecting the bachelor project (req 60), and removing a course that already has
  groups (part of req 72) use MongoDB transactions. On a standalone MongoDB these actions return
  HTTP 503 with the message *"requires a replica-set MongoDB deployment"*. Use the replica-set setup
  under [Installation](#installation).
- **Two date filters use UTC days instead of Cairo days.** The slot-change request list (req 45)
  and the mandatory-course removal list (req 67) can show a request made between midnight and
  about 2 a.m. Cairo time under the previous day. Every other list uses Cairo days.
- **There is no CI pipeline.** There is no `.github/workflows`, so tests run only when a developer
  runs them locally.
- **Some client tests are timing-sensitive.** When the client suite runs at the same time as the
  server suite, a few UI tests can time out. They pass when run alone.
- **Two API error shapes.** Older controllers return `{ message, errors }` and newer ones return
  `{ message, code, details }`. The student directory returns `students` instead of the newer
  `items` key.
- **The main JavaScript bundle is large** (about 780 kB before gzip), mostly because of the PDF
  library. Lazy-loading it would speed up the first page load.
- **External services need real credentials.** Without `STRIPE_SECRET_KEY` the payment gateway is
  a simulated in-app sandbox; without Google OAuth keys, calendar sync is turned off; without SMTP,
  emails are printed in the server terminal instead of being sent.

## Code Style

The full rules are in [`AGENTS.md`](AGENTS.md) and [`PROJECT_CONVENTIONS.md`](PROJECT_CONVENTIONS.md).

- **Language:** JavaScript ES modules with `async`/`await`; 2-space indent, single quotes,
  semicolons, trailing commas. The client is checked with ESLint (`npm run lint`).
- **Naming:**
  - Variables and functions use `camelCase` (`getAllowance`).
  - React components use `PascalCase` (`WeeklyGrid`).
  - Files use `kebab-case` (`slot-change-request-controller.js`).
  - API paths are kebab-case plurals (`/api/slot-change-requests`).
  - Mongoose models are PascalCase in kebab-case files (`models/extra-hours-request.js` exports `ExtraHoursRequest`).
  - Status lists are exported as `<THING>_STATUSES`.
- **Handler names:** `list<Things>`, `getMy<Things>`, `get<Thing>`, `create<Thing>`,
  `update<Thing>`, `delete<Thing>`, `decide<Thing>`, `withdraw<Thing>`.
- **Server layout:** `routes/` → `middleware/` (`protect`, `authorize`, `validate`) →
  `controllers/` (kept thin) → `utils/` (pure business rules, each with a unit test).
  Every request body is validated with Joi, and errors are thrown as `AppError(status, message)`.
- **Client layout:** `pages/<feature>-page.jsx`, `services/<feature>-service.js` (the only
  place that calls the API), `components/` for reusable UI, `styles/<feature>.css` using only the
  design tokens in `tokens.css`. No UI library.
- **Git:** branches `feature/…`, `fix/…`, `docs/…` from `staging`; [Conventional
  Commits](https://www.conventionalcommits.org/) such as
  `feat: let students withdraw a pending slot-change request (Req 42)`; every PR goes into `staging`
  and needs one reviewer.

## Screenshots

| | |
| --- | --- |
| **Login** (accounts are pre-provisioned, no sign-up) ![Login](docs/screenshots/01-login.png) | **Weekly schedule** with print, PDF download and Google Calendar sync ![Weekly schedule](docs/screenshots/02-weekly-schedule.png) |
| **Schedule swaps** for normal students (anonymous, whole-group swaps) ![Schedule swaps](docs/screenshots/03-schedule-swaps.png) | **Advising schedule builder** with validation and processing steps ![Advising schedule](docs/screenshots/04-advising-schedule.png) |
| **My payments**: pay approved extra hours by wallet or gateway, or defer them ![My payments](docs/screenshots/05-my-payments.png) | **Notifications** with links to the related record ![Notifications](docs/screenshots/06-notifications.png) |
| **Slot-change requests** with search, filters and pagination ![Slot-change requests](docs/screenshots/07-slot-change-requests.png) | **Pending work** dashboard with derived workflow status ![Pending work](docs/screenshots/08-pending-work.png) |
| **Financial records** with export, refunds and cancellations ![Financial records](docs/screenshots/09-financial-records.png) | **Course offerings**: draft, publish and duplicate teaching groups ![Course offerings](docs/screenshots/10-course-offerings.png) |

## Tech/Framework Used

Diwan uses the **MERN** stack: MongoDB, Express, React and Node.js.

| Layer | Technology | Used for |
| --- | --- | --- |
| Database | [MongoDB](https://www.mongodb.com/) + [Mongoose 9](https://mongoosejs.com/) | Data models, discriminator-based user roles, conditional atomic updates |
| Backend | [Node.js 22](https://nodejs.org/) + [Express 5](https://expressjs.com/) | REST API (ES modules) |
| Validation | [Joi](https://joi.dev/) | Request validation for every route |
| Auth | [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken), [bcryptjs](https://github.com/dcodeIO/bcrypt.js), [cookie-parser](https://github.com/expressjs/cookie-parser) | JWT in an httpOnly cookie, password hashing |
| Email | [Nodemailer](https://nodemailer.com/) | Password-reset codes, important notifications, probation warnings |
| Payments | [Stripe](https://stripe.com/docs/api) (test mode) | Sandbox payment gateway for extra hours |
| Calendar | [Google Calendar API](https://developers.google.com/calendar) (OAuth 2.0) | Syncing a student's weekly schedule |
| Frontend | [React 19](https://react.dev/) + [React Router 7](https://reactrouter.com/) + [Vite](https://vite.dev/) | Single-page app |
| UI | Plain CSS with design tokens, [lucide-react](https://lucide.dev/) icons | Consistent theme without a UI library |
| PDF | [jsPDF](https://github.com/parallax/jsPDF) + jspdf-autotable | Schedule PDFs and payment receipts |
| Testing | `node:test` + [mongodb-memory-server](https://github.com/typegoose/mongodb-memory-server), [Vitest](https://vitest.dev/) + [Testing Library](https://testing-library.com/), [Playwright](https://playwright.dev/), [Postman](https://www.postman.com/) | API, unit, UI and manual tests |
| Tooling | ESLint, nodemon, Docker Compose (optional replica set) | Linting, live reload, local MongoDB replica set |

## Features

**Everyone**
- Log in with a GUC email (staff `@guc.edu.eg`, students `@student.guc.edu.eg`); only active
  accounts can log in, and there is no sign-up.
- Reset a forgotten password with a six-digit email code (10-minute expiry, 5 attempts,
  60-second resend cooldown); a reset signs out every other session.
- In-app notifications with links to the related record; important ones are also emailed.

**Administrator**
- Activate and deactivate user accounts.
- Manage academic terms (Winter, Spring, Summer) with advising and swap deadlines.
- Manage the course catalogue, including CSV import with row-by-row error reporting.
- Build course offerings with lecture, tutorial and lab groups; publish or unpublish them;
  duplicate a past term's offerings.
- Check lecture pairings for time conflicts.
- Search, filter and export financial records; view schedule activity history.
- Record semester GPAs, which can trigger the probation warning email.

**Coordinator**
- Add and remove Advisors from the advising system, and assign or reassign students (history is kept).
- Create schedule templates and assign normal students to study groups.
- Decide slot-change, extra-hours, mandatory-course-removal and exit-exam requests.
- Accept or reject graduation plans.
- Refund payments or cancel deferred charges, and export financial records as CSV.
- Pending-work dashboard: every student's derived workflow status, blocking step and awaiting requests.
- Search the student directory with eight filters and 25-row pages.

**Advisor**
- See every advising student, with academic history, transcript and advising details.
- Build a student's schedule: mandatory courses first, then eligible courses (prerequisites,
  season and publication checked), then lecture, tutorial and lab groups with live seat counts.
- Validate the draft, mark it ready for student review, process it, and reopen it with a reason.
- Add the bachelor project and up to four companion courses.
- Request extra hours, mandatory-course removals and exit exams for assigned students.
- Create, edit and submit graduation plans that respect seasons, prerequisites and credit limits.
- Decide slot-change requests from assigned students.

**Advising student**
- View the schedule once it is ready for review; download it as a PDF only after it is processed.
- Request a change of one group, and withdraw it while it is pending.
- Pay approved extra hours from the wallet or the payment gateway, or defer them to the next
  installment; download receipts and deferral confirmations.
- See the wallet balance, payment history, exit-exam status and an accepted graduation plan.
- Receive a probation warning email at the second probation semester in a row.

**Normal student**
- View the processed weekly schedule; print it, download it as a PDF or sync it to Google Calendar.
- Request a whole-group swap with another group that has exactly the same courses; accept another
  student's open request; the other student's identity stays hidden. The first valid completion wins.
- Save scheduling preferences (days off and preferred times).

## Code Examples

**1. Taking seats without overbooking (`server/utils/seats.js`).** MongoDB runs without
transactions, so each seat is taken with a conditional atomic update, and a failure gives back the
seats already taken.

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

**2. Credit-hour allowance and probation (`server/utils/credit-hours.js`).** The GUC GPA scale is
inverted (0.7 is best), so probation means a GPA of 3.70 or above.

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

// Probation students get 25% fewer hours, rounded up
export const getAllowance = (student) => {
  if (getAllowanceIssues(student).length > 0) return null;
  const standard = getStandardAllowance(student.currentSemester);
  return student.gpa >= 3.7 ? Math.ceil(standard * 0.75) : standard;
};
```

**3. Extra-hours limit and pricing (`server/utils/extra-hours-pricing.js`).** The server always
computes the price; the client never sends it.

```js
export const getExtraHoursLimit = ({ currentSemester, gpa }, { graduatingWithinYear = false } = {}) => {
  const standard = getStandardAllowance(currentSemester);
  if (standard == null) return null;
  if (isProbation({ gpa })) return getAllowance({ currentSemester, gpa });
  return graduatingWithinYear ? MAXIMUM_TOTAL_HOURS : Math.min(standard + HOURS_ABOVE_STANDARD, MAXIMUM_TOTAL_HOURS);
};

export const pricePerHour = (isRepeated) => (isRepeated ? REPEATED_PRICE_PER_HOUR : NEW_PRICE_PER_HOUR);

export const priceExtraHours = (courses) => {
  const items = courses.map((course) => {
    const hourPrice = course.pricePerHour ?? pricePerHour(course.isRepeated);
    return { ...course, pricePerHour: hourPrice, subtotal: course.creditHours * hourPrice };
  });
  return {
    items,
    totalHours: items.reduce((total, item) => total + item.creditHours, 0),
    totalCost: items.reduce((total, item) => total + item.subtotal, 0),
  };
};
```

**4. Deadlines in Cairo time (`server/validators/catalogue-validators.js`).** The deadline day itself
is still open, whatever the server's time zone.

```js
export function isDeadlineOpen(date) {
  return cairoDay.format(new Date()) <= cairoDay.format(date);
}
```

**5. Authentication middleware (`server/middleware/auth-middleware.js`).** Every request reloads
the user, so a deactivated account or a password reset signs the user out immediately.

```js
export const protect = async (req, res, next) => {
  let claims;
  try {
    claims = jwt.verify(req.cookies?.token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Please log in to continue' });
  }
  const user = await User.findById(claims.id).select('+tokenVersion');
  if (!user || !user.isActive) {
    return res.status(401).json({ message: 'Your account is not active. Please log in again' });
  }
  if ((claims.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
    return res.status(401).json({ message: 'Please log in again' });
  }
  req.user = user;
  next();
};

export const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user?.role)) {
    return res.status(403).json({ message: 'You do not have permission to perform this action' });
  }
  next();
};
```

**6. A route file (`server/routes/slot-change-request-routes.js`).** Each route runs
authentication, role check, advising-membership check and Joi validation before the controller.

```js
const router = Router();
const staff = [authorize('advisor', 'coordinator'), requireAdvisingMember];

router.use(protect);

// Req 40: an advising student requests a change to one assigned slot
router.post('/me', authorize('student'), validate(createSchema), createSlotChangeRequest);

// Reqs 41-42: an advising student views and withdraws their own requests
router.get('/me', authorize('student'), getMySlotChangeRequests);
router.patch('/me/:id/withdraw', authorize('student'), validate(idSchema, 'params'), withdrawSlotChangeRequest);

// Reqs 43-48: advisor-scoped and coordinator-wide request review
router.get('/', ...staff, validate(listQuerySchema, 'query'), listSlotChangeRequests);
router.get('/:id', ...staff, validate(idSchema, 'params'), getSlotChangeRequest);
router.patch('/:id/decision', ...staff, validate(idSchema, 'params'), validate(decisionSchema), decideSlotChangeRequest);

router.use(errorHandler);
```

**7. The client's only `fetch` wrapper (`client/src/services/api.js`).**

```js
export async function request(path, { body, expireSession = true, ...options } = {}) {
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'include',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => null);
  if (options.signal?.aborted) throw new DOMException('Request aborted', 'AbortError');
  if (!response.ok) {
    if (response.status === 401 && expireSession) window.dispatchEvent(new Event('diwan:session-expired'));
    throw new ApiError(data?.message || `Request failed (${response.status}).`, response.status, Array.isArray(data?.errors) ? data.errors : []);
  }
  return data;
}
```

**8. Loading page data in React (`client/src/hooks/use-resource.js`).** Requests are cancelled
when the page changes, and an old response never shows on a new page.

```js
export function useResource(method, args = []) {
  const { user } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const argsKey = JSON.stringify(args);
  const key = `${method.name}:${user?.id}:${attempt}:${argsKey}`;

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    method(user, ...JSON.parse(argsKey), { signal: controller.signal }).then(
      (data) => { if (active) setResult({ key, data, status: 'success', error: null }); },
      (error) => {
        if (active && error.name !== 'AbortError') setResult({ key, data: null, status: 'error', error });
      },
    );
    return () => { active = false; controller.abort(); };
  }, [method, user, argsKey, key]);

  return {
    ...(result?.key === key ? result : { data: null, status: 'loading', error: null }),
    retry: () => setAttempt((current) => current + 1),
  };
}
```

## Installation

**Prerequisites:** [Node.js 22.12+](https://nodejs.org/), [MongoDB 7+](https://www.mongodb.com/try/download/community)
running as a **replica set** (see step 3), and Git. Docker is optional.

1. **Clone the repository**

   ```sh
   git clone https://github.com/Advanced-Computer-Lab-2026/diwan.git
   cd diwan
   ```

2. **Install dependencies** (two separate packages)

   ```sh
   cd server && npm ci
   cd ../client && npm ci
   ```

3. **Start MongoDB as a replica set.** This is needed for group assignment and bachelor-project
   selection. Either use the included Docker service (port 27018):

   ```sh
   docker compose -f compose.mongo-rs.yml up -d --wait
   ```

   or turn your local `mongod` into a single-node replica set: add `replication: { replSetName: rs0 }`
   to `mongod.cfg`, restart it, and run `mongosh --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'127.0.0.1:27017'}]})"`.

4. **Configure the server**

   ```sh
   cd server
   cp .env.example .env
   ```

   Then edit `.env`:

   | Variable | Value |
   | --- | --- |
   | `MONGODB_URI` | `mongodb://127.0.0.1:27018/diwan?replicaSet=diwan-rs` (Docker) or `mongodb://127.0.0.1:27017/diwan?replicaSet=rs0` (local) |
   | `JWT_SECRET` | A long random string: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
   | `SEED_PASSWORD` | Password for every seeded account (example `Diwan@2026`) |
   | `SMTP_*`, `MAIL_FROM` | Optional. Leave `SMTP_HOST` empty to print emails in the terminal |
   | `STRIPE_SECRET_KEY` | Optional `sk_test_…` key. Leave empty for the simulated gateway |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional, for Google Calendar sync |

5. **Seed demo data.** This **wipes** the configured database.

   ```sh
   npm run seed
   ```

6. **Run the app** in two terminals:

   ```sh
   # terminal 1, in server/  (API on http://localhost:5001)
   npm run dev
   # terminal 2, in client/  (app on http://127.0.0.1:5173, proxies /api to 5001)
   npm run dev
   ```

7. Open <http://127.0.0.1:5173> and log in with an account from [How to Use](#how-to-use).

## API Reference

The base URL is `http://localhost:5001/api`. Every route except login, logout and password reset
needs the `token` cookie set by `POST /auth/login`. Requests and responses are JSON. Errors use
`{ "message": "..." }` with status 400 (invalid), 401 (not logged in), 403 (not allowed),
404 (not found) or 409 (wrong state, such as already decided, no seats left or past the deadline).
List endpoints accept `q`, `status`, `from`, `to` and `page` and return
`{ items, total, page, pageSize }` with 25 items per page.

**Authentication**

| Method | Route | Who | Description |
| --- | --- | --- | --- |
| POST | `/auth/login` | Anyone | Body `{ email, password }`. Sets the httpOnly JWT cookie (one day) |
| POST | `/auth/logout` | Anyone | Clears the cookie |
| GET | `/auth/me` | Logged in | Returns the current user and their workflow status |
| POST | `/auth/forgot-password` | Anyone | Body `{ email }`. Emails a six-digit reset code |
| POST | `/auth/reset-password` | Anyone | Body `{ email, otp, newPassword }`. Signs out every session |

**Catalogue, terms and offerings**

| Method | Route | Who | Description |
| --- | --- | --- | --- |
| GET | `/terms` | Logged in | List terms with advising and swap deadlines |
| POST | `/terms` | Admin | Create a term |
| GET | `/courses` | Logged in | List catalogue courses |
| POST | `/courses/import` | Admin | Import courses from a CSV body (`text/csv`) |
| POST | `/course-offerings/:id/slots` | Admin | Add a lecture, tutorial or lab group |
| PATCH | `/course-offerings/publish` | Admin | Publish or unpublish offerings |
| POST | `/course-offerings/duplicate` | Admin | Copy a past term's offerings as drafts |

**Users, students and advisors**

| Method | Route | Who | Description |
| --- | --- | --- | --- |
| GET | `/users` | Admin | List user accounts |
| PATCH | `/users/:userId/status` | Admin | Activate or deactivate an account |
| GET | `/students` | Admin, Coordinator, Advisor | Student directory with search and filters |
| GET | `/students/:studentId` | Admin, Coordinator, Advisor | Student details |
| PUT | `/advisors/assignments/:studentId` | Coordinator | Assign or reassign a student's Advisor |

**Schedules and swaps**

| Method | Route | Who | Description |
| --- | --- | --- | --- |
| GET | `/schedules/me` | Student | My weekly schedule for a term |
| POST | `/advising-schedules` | Advisor, Coordinator | Create a student's draft schedule |
| GET | `/advising-schedules/:studentId` | Advisor, Coordinator | Draft schedule with hours and issues |
| PATCH | `/advising-schedules/:studentId/process` | Advisor, Coordinator | Process a schedule (blocked by pending requests or unpaid hours) |
| PATCH | `/advising-schedules/:studentId/reopen` | Advisor, Coordinator | Reopen with `{ reason }` |
| POST | `/slot-assignments/students/:studentId/courses/:courseId` | Advisor, Coordinator | Assign a group (takes a seat) |
| POST | `/swaps/me` | Normal student | Open a swap request for chosen groups |
| PATCH | `/swaps/:id/complete` | Normal student | Accept a swap; the first valid completion wins |

**Requests**

| Method | Route | Who | Description |
| --- | --- | --- | --- |
| POST | `/slot-change-requests/me` | Advising student | Request a different group for one course |
| PATCH | `/slot-change-requests/me/:id/withdraw` | Advising student | Withdraw a pending request |
| PATCH | `/slot-change-requests/:id/decision` | Advisor, Coordinator | `{ decision: 'Approved' \| 'Rejected', responseNote }` |
| POST | `/extra-hours-requests` | Advisor | Request extra hours for a student (priced by the server) |
| PATCH | `/extra-hours-requests/:id/decision` | Coordinator | Approve or reject |
| POST | `/mandatory-course-removals` | Advisor | Request removing a mandatory course, with a reason |
| POST | `/exit-exam-requests` | Advisor | Request an exit exam for one failed course |
| PATCH | `/graduation-plans/:id/submit` | Advisor | Submit a graduation plan |
| PATCH | `/graduation-plans/:id/decision` | Coordinator | `{ decision: 'Accepted' \| 'Rejected' }` |

**Payments and finance**

| Method | Route | Who | Description |
| --- | --- | --- | --- |
| GET | `/wallet` | Student | Wallet balance and transactions |
| POST | `/payments/me` | Advising student | Pay by wallet or gateway, or defer to the next installment |
| PATCH | `/payments/me/:id/confirm` | Advising student | Confirm a gateway checkout |
| GET | `/financial-records` | Admin, Coordinator | Search and filter payments and deferred charges |
| GET | `/financial-records/export` | Admin, Coordinator | Download the filtered records as CSV |
| PATCH | `/financial-records/:id/reversal` | Admin, Coordinator | Refund to wallet or cancel a deferred charge |

**Other**

| Method | Route | Who | Description |
| --- | --- | --- | --- |
| GET | `/notifications` | Logged in | My notifications |
| PATCH | `/notifications/read-all` | Logged in | Mark all as read |
| GET | `/workflow-dashboard` | Coordinator | Pending-work dashboard |
| GET | `/schedule-activity` | Admin, Coordinator | Schedule processed and reopened history |
| PUT | `/semester-gpas/students/:studentId` | Admin | Record a semester GPA (may send the probation warning) |
| POST | `/calendar/google/connect` | Student | Start Google Calendar sync |

Example:

```sh
curl -i -c cookies.txt -H "Content-Type: application/json" \
  -d '{"email":"nour.adel@student.guc.edu.eg","password":"Diwan@2026"}' \
  http://localhost:5001/api/auth/login

curl -b cookies.txt http://localhost:5001/api/slot-change-requests/me
# 200 { "items": [ { "id": "...", "status": "Pending", "courseCode": "CSEN 501", ... } ] }
```

## Tests

| Suite | Tool | Location | Run |
| --- | --- | --- | --- |
| Server API tests | `node:test` + `mongodb-memory-server` | `server/test/*-api.test.js` (59 files) | `cd server && npm test` |
| Server rule unit tests | `node:test` | `server/utils/*.test.js` (26 files) | included in `npm test` |
| Client UI tests | Vitest + Testing Library | `client/src/test/*.test.jsx` (40 files, about 500 tests) | `cd client && npm test` |
| Browser tests | Playwright | `client/src/test/*.browser.js` | `cd client && npm run test:e2e` |
| Manual API tests | Postman | `postman/schedules.postman_collection.json` | Import into Postman |

The latest server run passed all 987 tests. Every API test starts its own in-memory MongoDB, so it never touches the development database.
The first run downloads a MongoDB binary. To run one file:
`DOTENV_CONFIG_PATH=/dev/null node --test test/swap-api.test.js`.

**Example test cases**

| # | File | Test | What it proves |
| --- | --- | --- | --- |
| 1 | `payment-api.test.js` | two payments at once: only one succeeds and the wallet is charged once | No double charging under a race |
| 2 | `payment-api.test.js` | deferring creates a deferred charge, activates the hours and charges nothing now | Deferral never charges the wallet or gateway |
| 3 | `swap-request-api.test.js` | two completions at once: only the first succeeds and both whole schedules are exchanged | First valid swap wins; never partial |
| 4 | `swap-request-api.test.js` | open requests are shown only to students in a desired group, without the requester identity | Swaps stay anonymous |
| 5 | `slot-change-request-api.test.js` | Req 48 rechecks clashes and the last seat, updates both capacities once | Seats and clashes revalidated on approval |
| 6 | `extra-hours-request-api.test.js` | a probation student cannot receive extra hours | Graded probation rule |
| 7 | `auth-api.test.js` | login accepts only GUC staff and student email domains | Account rule (req 1) |
| 8 | `auth-api.test.js` | concurrent consumption has one winner, replay fails, and every old session is revoked | Password-reset code is single-use |

Example (`server/test/payment-api.test.js`):

```js
await t.test('two payments at once: only one succeeds and the wallet is charged once', async () => {
  const student = await makeStudent();
  const request = await approve(student);
  const results = await Promise.all([pay(student, request), pay(student, request), pay(student, request)]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409, 409]);
  assert.equal(await balanceOf(student), 3400);
  assert.equal(await WalletTransaction.countDocuments({ studentId: student._id }), 1);
  assert.equal(await Payment.countDocuments({ requestId: request._id, status: 'Paid' }), 1);
});
```

**Postman collection** (`postman/schedules.postman_collection.json`, reqs 31–33): logs in as a
normal student, an advising student and an Advisor; checks that a student sees only their own
processed schedule, that a draft stays hidden until it is ready for review, that staff can open a
student's draft, and that invalid or unknown student IDs and logged-out requests are refused.

## How to Use

After `npm run seed`, every account uses the `SEED_PASSWORD` from `server/.env`.

| Role | Email | What to try |
| --- | --- | --- |
| Administrator | `mona.abdelrahman@guc.edu.eg` | Terms, catalogue, course offerings, financial records |
| Coordinator | `tarek.hosny@guc.edu.eg` | Pending work, decide requests, assign advisors |
| Advisor | `rania.fouad@guc.edu.eg` | Advising students → open a student → build the schedule |
| Advising student | `nour.adel@student.guc.edu.eg` | My payments, wallet, requests, notifications |
| Normal student | `mohamed.mohamedasser@student.guc.edu.eg` | Weekly schedule, schedule swaps |

[`docs/demo-accounts.md`](docs/demo-accounts.md) lists the seeded case for each feature, and
[`docs/demo-requirements.md`](docs/demo-requirements.md) walks through all 128 requirements.

## Contribute

We welcome contributions. Areas that need help now:

- Make the transaction-based writes (group assignment, bachelor selection) work on a standalone
  MongoDB using conditional updates with compensation, like swaps already do.
- Switch the slot-change and mandatory-removal date filters to Cairo days.
- Add a GitHub Actions workflow that runs the server tests, client tests, lint and build on every PR.
- Lazy-load the PDF library and staff-only pages to shrink the main bundle.
- Stabilize the timing-sensitive client tests.

To contribute:

1. Fork the repository and create a branch from `staging` (`feature/<name>`, `fix/<name>` or `docs/<name>`).
2. Follow [`AGENTS.md`](AGENTS.md) and [`PROJECT_CONVENTIONS.md`](PROJECT_CONVENTIONS.md), and start new
   files from [`docs/ai-templates.md`](docs/ai-templates.md).
3. Add tests for your change and run `npm test` in `server/`, then `npm test`, `npm run lint` and
   `npm run build` in `client/`.
4. Use a Conventional Commit message that names the requirement, such as `fix: use Cairo days in the slot-change date filter (Req 45)`.
5. Open a pull request into `staging` (never `main`) with the sections Requirements, API, Shared
   files, Decisions, How to test, Checks and Not done. One reviewer must approve it.

Report bugs and ideas in [GitHub Issues](https://github.com/Advanced-Computer-Lab-2026/diwan/issues).

## Credits

- The [contributors](https://github.com/Advanced-Computer-Lab-2026/diwan/graphs/contributors) of
  the Diwan team, and the ACL 2026 teaching team at the German University in Cairo.
- Documentation: [Express](https://expressjs.com/en/guide/routing.html),
  [Mongoose](https://mongoosejs.com/docs/guide.html),
  [MongoDB atomic updates](https://www.mongodb.com/docs/manual/core/write-operations-atomicity/),
  [React](https://react.dev/learn), [React Router](https://reactrouter.com/home),
  [Vite](https://vite.dev/guide/), [Joi](https://joi.dev/api/),
  [JSON Web Tokens](https://jwt.io/introduction), [Nodemailer](https://nodemailer.com/about/),
  [Stripe Checkout](https://docs.stripe.com/payments/checkout),
  [Google Calendar API](https://developers.google.com/calendar/api/guides/overview),
  [Vitest](https://vitest.dev/guide/), [Testing Library](https://testing-library.com/docs/react-testing-library/intro/),
  [Node.js test runner](https://nodejs.org/api/test.html),
  [mongodb-memory-server](https://typegoose.github.io/mongodb-memory-server/).
- [README template](https://medium.com/@meakaakka/a-beginners-guide-to-writing-a-kickass-readme-7ac01da88ab3)
  by Akash Nimare, and [Shields.io](https://shields.io/) badges.
- Icons by [Lucide](https://lucide.dev/).

## License

This project is licensed under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0).

The payment gateway uses [Stripe](https://stripe.com) in test mode through its API; Stripe is used
under the Apache License 2.0 as required by the course. Third-party packages keep their own
licenses: Express, Mongoose, React, React Router, Vite, Vitest, jsPDF, jsonwebtoken, cors,
cookie-parser and mongodb-memory-server are MIT; Joi and bcryptjs are BSD-3-Clause; dotenv is
BSD-2-Clause; Nodemailer is MIT-0; lucide-react is ISC; Playwright is Apache 2.0.

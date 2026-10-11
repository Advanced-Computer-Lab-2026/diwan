# Diwan

Diwan is the university scheduling and advising workspace for the GUC Media Engineering and Technology faculty. Students, advisors, coordinators, and administrators use one system for the course catalogue, academic terms, schedules, and advising records.

## Motivation

Advising at the GUC still depends on scattered sheets and paper for schedules, course choices, and deadlines. Diwan keeps those records in one place so a student can see a schedule, an advisor can see who they are responsible for, and an administrator can keep the catalogue and the term dates consistent. The project is the Sprint work for Advanced Computer Lab (CSEN 704 / DMET 706).

## Build Status

The Sprint 1 flows below run against a seeded local database. These limits are still open:

- Workflow status is calculated only from schedule records that exist today. The list can show Not Assigned, Schedule Assigned, Not Started, Draft, Ready for Student Review, and Processed. Swap, change-request, approval, payment, and reopened statuses are named in requirement 6 and are not produced yet, because the actions that create them are later requirements.
- A student with no major still sees attempted courses they have not passed under Remaining courses. That list should be empty when there is no major.
- The pending-request filter only offers “No pending request”. No request records exist yet, so that choice matches every advising student.
- The seed publishes one study-group template. A normal student in that group therefore sees an empty eligible-swap list until a second template with the same courses exists. The matching rule itself is covered by tests.
- Updating a slot rejects two groups in the same room at overlapping times. It does not reject the same instructor in two groups at once. Requirement 24, which is Sprint 2, is the one that names instructor conflicts.
- Password-reset and advisor emails are printed in the API console unless `SMTP_HOST` is set.
- Sidebar entries marked Soon are placeholders. Submitting a swap, duplicating offerings, extra hours, and graduation plans are not Sprint 1.

## Code Style

Conventions are in [PROJECT_CONVENTIONS.md](PROJECT_CONVENTIONS.md).

- JavaScript variables and functions are `camelCase`.
- React components are `PascalCase`. Files are `kebab-case`.
- MongoDB collections are plural lowercase names. API paths are `kebab-case`.
- The client and the server are ES modules.
- Routes that need a login use `protect`, then `authorize` with the role names stored in the database: `admin`, `coordinator`, `advisor`, `student`.

## Screenshots

Sign in. There is no sign-up. Accounts already exist in the database.

![Sign in to Diwan](docs/screenshots/diwan-login.png)

A coordinator’s home page. Pages that are not built yet are marked Soon.

![Coordinator overview](docs/screenshots/diwan-overview.png)

The student list, with search, filters, workflow status, and the source term.

![Student directory](docs/screenshots/diwan-students.png)

Nour Adel’s academic history: completed courses with grades, current courses, and remaining courses.

![Academic history](docs/screenshots/diwan-academic-history.png)

Ziad Hesham’s processed weekly schedule, with credit hours, days off, and print or PDF.

![Weekly schedule](docs/screenshots/diwan-weekly-schedule.png)

The administrator’s course catalogue, including CSV import.

![Course catalogue](docs/screenshots/diwan-catalogue.png)

## Tech/Framework used

The stack is MERN.

- MongoDB, accessed with Mongoose.
- Express 5 on Node.js, with a JWT stored in an HttpOnly cookie.
- React 19 and React Router, built with Vite.
- Nodemailer for password-reset and advisor emails.
- jsPDF for schedule and transcript downloads.
- Vitest and Testing Library on the client. Node’s built-in test runner and `mongodb-memory-server` on the server.

Node.js 22.12 or newer is required.

## Features

Sprint 1, as implemented on this branch:

- Log in, log out, and reset a password with a one-time code sent to a GUC email. Only an active account can log in.
- Each person sees their own profile. A student profile includes schedule status.
- In-app notifications can be marked read.
- Coordinators and administrators search and filter every student. Advisors see advising students only, including students assigned to other advisors, and can filter by advising reason or “My assigned students”.
- Administrators activate and deactivate accounts without deleting history.
- Coordinators add or remove advisors by GUC email, and assign or reassign an advisor. The student sees that advisor’s name and email.
- Administrators create and update academic terms, with term dates, teaching dates, and the advising and swap deadlines.
- Administrators create, view, update, delete, and CSV-import catalogue courses. One invalid row imports nothing.
- Administrators create and view course offerings and their lecture, tutorial, and lab slots, and publish or unpublish them. A slot cannot overlap another group in the same room, and capacity cannot drop below the number of students already assigned.
- Coordinators create and update standard schedule templates and assign normal students to a study group.
- A weekly calendar shows the current schedule, registered courses, credit hours, and days off. An incomplete advising draft stays hidden from the student. Only a processed schedule can be printed or downloaded.
- A normal student can view eligible swap groups whose courses match exactly.
- An advising student submits scheduling preferences before the advising deadline. Advisors and coordinators can read them.
- Advisors and coordinators see failed and unattended courses as mandatory-course candidates.
- An advising student sees a wallet balance and transaction history.
- Academic history, a year-by-year transcript, and a transcript PDF.

## Code Examples

The login check reads the cookie, rejects a deactivated account, and then lets the route name the allowed roles.

```js
export const protect = async (req, res, next) => {
  let userId;
  try {
    userId = jwt.verify(req.cookies?.token, process.env.JWT_SECRET).id;
  } catch {
    return res.status(401).json({ message: 'Please log in to continue' });
  }
  const user = await User.findById(userId);
  if (!user || !user.isActive) {
    return res.status(401).json({ message: 'Your account is not active. Please log in again' });
  }
  req.user = user;
  next();
};
```

The student list and the weekly schedule share one rule for which term is current.

```js
export function pickCurrentTerm(terms, now = new Date()) {
  const byStart = [...terms].sort((a, b) => new Date(a.termStart) - new Date(b.termStart));
  const started = byStart.filter((term) => new Date(term.termStart) <= now);
  const running = started.filter((term) => now <= new Date(term.termEnd)).at(-1);
  const upcoming = byStart.find((term) => new Date(term.termStart) > now);
  return running ?? upcoming ?? started.at(-1) ?? null;
}
```

Course codes typed without a space still match the catalogue.

```js
export function normalizeCourseCode(raw) {
  const compact = String(raw ?? '').trim().replace(/\s+/g, ' ');
  const match = compact.match(/^([A-Za-z]+) ?(\d+)$/);
  if (!match) return compact;
  const [, prefix, number] = match;
  return `${prefix === prefix.toLowerCase() ? prefix.toUpperCase() : prefix} ${number}`;
}
```

A student sees only their own schedule, and only once it is ready. Staff can read any status.

```js
export function getScheduleAccess(viewer, student, schedule) {
  if (STAFF_ROLES.includes(viewer?.role)) return 'allowed';
  if (viewer?.role !== 'student' || String(viewer._id) !== String(student?._id)) return 'forbidden';
  const visibleStatuses = STUDENT_VISIBLE_STATUSES[student.studentType] ?? [];
  return visibleStatuses.includes(schedule?.status) ? 'allowed' : 'not-ready';
}
```

The latest attempt at a course decides whether it is still remaining. A later pass removes it. A current registration removes it. A failure does not.

```js
const remaining = [...courses.values()].filter((course) => {
  const record = latest.get(String(course._id));
  return !record || !['passed', 'current'].includes(record.result);
});
```

## Installation

1. Install Node.js 22.12 or newer and run MongoDB on your machine.
2. From the repository root, install both apps and create the API environment file.

```sh
cd server && npm ci && cp .env.example .env
cd ../client && npm ci
```

3. Set `JWT_SECRET` in `server/.env` to a long random string. Leave `SMTP_HOST` empty to print emails in the API terminal. `SEED_PASSWORD` is the password given to every seeded account.
4. Start the API from `server/`:

```sh
npm run dev
```

5. In a second terminal, from `client/`:

```sh
npm run dev
```

6. Open the URL Vite prints, normally `http://127.0.0.1:5173`.

Seed the database once, from `server/`:

```sh
npm run seed
```

Seeding deletes the data already in the local `diwan` database. Do not run it against a database you need to keep. After seeding, sign in as `mona.abdelrahman@guc.edu.eg` (administrator) or `tarek.hosny@guc.edu.eg` (coordinator). The password is the value of `SEED_PASSWORD`. Other accounts are listed in `server/seed/data/users.js`.

The API listens on port 5001. Vite proxies `/api` to that port. A production host must proxy `/api` to the API and must serve `index.html` for frontend routes. The Vite proxy is only for development.

## API References

All of these routes require the login cookie except login, logout, and the password-reset routes.

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | `/api/auth/login` | Public | Sign in with a GUC email and password |
| GET | `/api/auth/me` | Any signed-in user | Own profile, including a student’s schedule status |
| GET | `/api/students` | Admin, coordinator, advisor | Search and filter the student directory |
| POST | `/api/courses/import` | Admin | Import a CSV catalogue file, or reject the whole file |
| GET | `/api/schedules/me` | Student | Own weekly schedule for the current term |
| GET | `/api/swaps/eligible-groups` | Normal student | Swap groups with the same courses |
| PUT | `/api/scheduling-preferences/me` | Advising student | Save preferences before the advising deadline |
| GET | `/api/academic-history/:studentId` | Advising student (own), advisor, coordinator | Completed, current, and remaining courses, plus transcript years |
| GET | `/api/wallet` | Advising student | Balance and transaction history |

More of the directory contract is in [docs/student-directory.md](docs/student-directory.md).

## Tests

From `server/`, `npm test` runs the API tests in a disposable in-memory MongoDB. It does not touch the development database. The first run may download a MongoDB binary. The suite includes:

- `server/test/student-api.test.js` covers login scope, search, filters, workflow status, and account access.
- `server/test/catalogue-api.test.js` covers terms, courses, prerequisite loops, and CSV import.
- `server/test/academic-history-api.test.js` covers who may open a history, and where a failed course appears.
- `server/test/swap-api.test.js` covers eligible groups with an exact course match.
- `server/test/scheduling-preference-api.test.js` covers saving preferences and the closed advising deadline.

From `client/`:

```sh
npm test
npm run lint
npm run build
```

`client/src/test/student-workspace.test.jsx` covers the directory, advising details, academic history, and the transcript page.

## Contribute

Branch from an up-to-date `staging`. Use `feature/short-name` for a requirement and `fix/short-name` for a bug. Open a pull request into `staging`, not into `main`. Name the requirement number in the pull request and say how to test it. At least one other teammate reviews it before it is merged.

Commits follow the form in PROJECT_CONVENTIONS.md: `feat:`, `fix:`, `docs:`, `refactor:`, or `style:`, with a message that says why. Do not commit `.env`. Do not force-push `main` or `staging`.

Weekly Scrum reports go on the `Reports` branch. If you are blocked for more than two hours, say so in the team chat.

## Credits

The application is built on the public libraries listed under Tech/Framework used. Their documentation is the reference for how each one is called:

- [React](https://react.dev/)
- [Express](https://expressjs.com/)
- [Mongoose](https://mongoosejs.com/)
- [Vite](https://vite.dev/)
- [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken)
- [Nodemailer](https://nodemailer.com/)
- [jsPDF](https://github.com/parallax/jsPDF)

Course rules and the requirement sheet come from the Advanced Computer Lab materials for Winter 2026. Teammates should add any article or video they actually used, in this section, before the Sprint 2 README grade. Nothing should be listed here that the team did not use.

## License

`server/package.json` declares the ISC license. There is no root `LICENSE` file yet. The project does not use a payment SDK, so no third-party payment license applies. If one is added later, its license belongs in this section.

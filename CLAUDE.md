# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview
Diwan is a university scheduling and advising system. It manages course catalogues, course offerings, and student schedules. The system supports two primary student workflows:
- **Normal Students**: Assigned to standard schedule templates with a mechanism for whole-schedule swaps.
- **Advising Students**: Require personalized schedules created by Advisors/Coordinators, involving mandatory course selection, credit-hour allowance management, extra-hour requests (with payment processing), and graduation planning.

## Architecture & Structure
- `docs/`: Contains the core specifications of the system.
 - `functional_requirements.md`: Detailed list of all system requirements, including user roles (Student, Advisor, Coordinator, Administrator) and their specific actions.
 - `non-functional_requirements.md`: System constraints and quality attributes.
 - `MET_and_DMET_curriculum.md`: Curriculum details for the MET and DMET majors.
 - `ACL Course Information.md`: Course rules, deadlines and grading.
- `server/`: Express 5 + Mongoose 9 API (ES modules).
- `client/`: React 19 + Vite frontend (shared UI components in `client/src/components/`).

## Backend Structure (`server/`)
- `server.js`: entry point. `import 'dotenv/config'` must stay the first import (ESM imports are hoisted).
- `app.js`: Express app (helmet, CORS with credentials for `CLIENT_URL`, JSON body, cookies, `/api` routes, 404 + error handler).
- `config/env.js`: validates env vars at startup with zod; import `env` from here instead of reading `process.env`.
- `config/constants.js`: shared enums and patterns (`ROLES`, `STUDENT_TYPES`, `MAJORS`, `ACADEMIC_STANDINGS`, `GPA_RANGE`, email and student ID patterns). Use these instead of string literals.
- `models/user-model.js`: one `users` collection for all roles (`student`, `advisor`, `coordinator`, `admin`).
  - Normal vs. advising is `student.studentType`, not a role. Student-only fields live in the `student` subdocument.
  - `isActive` controls login (deactivation keeps history). `isAdvisingMember` marks advisors added to the advising system.
  - Staff emails must end in `@guc.edu.eg`, student emails in `@student.guc.edu.eg`. Student IDs match `XX-XXXX` or `XX-XXXXX`.
  - `password` is `select: false` and is hashed in a pre-save hook. The model's hooks run only on `create()`/`save()`: change email, role or password via `save()`, never `updateOne`/`findByIdAndUpdate`. `insertMany` also skips hashing.
- `models/session-model.js`: one document per login (TTL-indexed on `expiresAt`). Logout sets `revokedAt`.
- `models/password-reset-model.js`: one document per reset attempt. Only HMAC hashes of the code and reset token are stored (TTL-indexed).
- `routes/index.js`: mounts every feature router once under `/api`. Each feature area owns its own `routes/<area>-routes.js` file; add routes there rather than editing `app.js` or `index.js`.
- `controllers/<area>-controller.js`: request handlers. `validators/<area>-validators.js`: the zod schemas passed to `validate`.
- `middleware/`: `require-auth.js` (sets `req.user`, `req.authSession`), `require-role.js`, `require-advising-member.js`, `validate.js`, `rate-limit.js`, `error-handler.js`, `not-found.js`.
- `utils/`: `app-error.js`, `auth-token.js` (JWT + cookie helpers), `access.js` (`assertSelfOrRole`), `send-email.js` + `email-templates.js` (see Email below).
- `seed/index.js`: `npm run seed` wipes and recreates demo data, needed because evaluators cannot edit the DB. It runs the seeders in the `seeders` array in order. Each feature adds its own `seed/<area>-seed.js` and registers it there. `users-seed.js` creates 29 accounts (all roles, inactive ones, advisors in and not yet in the advising system, normal/advising/probation students, plus 8 student accounts using the team members' real GUC emails so emailed features can be demoed live), all with password `SEED_DEFAULT_PASSWORD` (default `Diwan@2026`). Refuses to run when `NODE_ENV=production`.

## Auth API (`/api/auth`)
- `POST /login` `{ email, password }`: sets the `diwan_token` cookie and returns `{ data: { user } }`. Errors: 400 `VALIDATION_ERROR` (non-GUC email etc.), 401 `INVALID_CREDENTIALS` (same response for an unknown email or a wrong password), 403 `ACCOUNT_INACTIVE` (only after a correct password).
- `POST /logout`: revokes the session in MongoDB and clears the cookie. Always returns 200.
- `GET /me`: the logged-in user (`requireAuth`).
- Password reset (Req 2), three steps:
  1. `POST /password-reset/request` `{ email }`: emails a 6-digit code, valid for `OTP_TTL_MINUTES` (default 10). Always returns the same 200, so it cannot reveal which emails exist. Inactive accounts get no email. A new code can be requested only after 60 seconds.
  2. `POST /password-reset/verify` `{ email, otp }`: returns `{ resetToken }`. A code works once, and 5 wrong attempts lock it (`OTP_LOCKED`).
  3. `POST /password-reset/confirm` `{ resetToken, newPassword }`: the password needs 8+ characters, a letter and a number, and must differ from the current one. Success logs the user out on all devices and sends a "password changed" email.
- Rate limits (per IP + email, 15 minutes): 10 failed logins, 5 reset requests, 15 failed code checks. Exceeding them returns 429 `TOO_MANY_REQUESTS`.
- Postman: `postman/auth.postman_collection.json` and `postman/password-reset.postman_collection.json` (run `npm run seed` first, then run each collection top to bottom; the reset collection explains where to paste the code). Add each feature's requests as its own `postman/<area>.postman_collection.json`.

## Advisors API (`/api/advisors`)
Coordinator only (`requireAuth` + `requireRole(ROLES.COORDINATOR)`) unless stated. Advisor accounts already exist; adding or removing only changes `isAdvisingMember`, so the account and its history are never deleted.
- `GET /`: advisors in the advising system with their `assignedStudentCount`. Paginated (`page`, `limit` up to 100).
- `GET /lookup?email=`: the advisor's `fullName`, `isActive` and `isAdvisingMember`, shown before adding (Req 11). 404 `ADVISOR_NOT_FOUND` when no advisor account uses the email.
- `POST /` `{ email }`: adds the advisor (Req 11). 409 `ACCOUNT_INACTIVE` or `ADVISOR_ALREADY_ADDED`.
- `DELETE /:email`: removes the advisor (Req 12). 409 `ADVISOR_NOT_IN_SYSTEM`, or `ADVISOR_HAS_STUDENTS` while advising students are still assigned to them (reassign first).
- Adding and removing email the advisor (Req 13, `advisorAddedEmail` / `advisorRemovedEmail`). A failed email is logged and does not fail the request.
- `requireAdvisingMember` (after `requireAuth`) returns 403 `NOT_ADVISING_MEMBER` for an advisor who was removed from the advising system. Put it on every advisor-only route.
- Assignments (Req 14), Coordinator only. The current advisor is `student.assignedAdvisor`; `models/advisor-assignment-model.js` keeps one document per assignment period (`assignedAt`, `endedAt`, `assignedBy`), so reassignment preserves the advisor history and never touches schedules, requests or plans. `seed/advisor-assignments-seed.js` creates the open periods for seeded students.
  - `GET /assignments?search=&status=all|assigned|unassigned`: advising students with their current advisor. `search` matches student ID, name or email.
  - `PUT /assignments/:studentId` `{ advisorEmail }`: assigns or reassigns. 404 `STUDENT_NOT_FOUND` (not an advising student) or `ADVISOR_NOT_FOUND`; 409 `ADVISOR_NOT_AVAILABLE` (inactive or not in the advising system), `ALREADY_ASSIGNED`, or `ASSIGNMENT_CHANGED` when another Coordinator changed it at the same moment.
  - `GET /assignments/:studentId/history`: every advisor the student has had, newest first.
- `GET /my-advisor` (Req 15), students only: `{ advisor: { fullName, email } | null }`. 403 `NOT_ADVISING_STUDENT` for normal students.

## Users API (`/api/users`)
- Account status (Req 10), Administrator only. Code in `controllers/user-account-controller.js` and `validators/user-validators.js` (the same router will also hold Req 4's profile routes).
  - `GET /?search=&role=all|student|advisor|coordinator|admin&status=all|active|inactive`: every account. `search` matches name, email or student ID.
  - `PATCH /:userId/status` `{ isActive }`: activates or deactivates. Only `isActive` changes, so no history is lost; deactivating also revokes the user's open sessions. 409 `OWN_ACCOUNT` for the admin's own account, 404 `USER_NOT_FOUND`.

## Terms API (`/api/terms`)
Reqs 16-17. Full integration guide for features that depend on terms: `docs/academic-terms-integration.md`.
- `models/term-model.js` (`Term`, collection `terms`): `academicYear` (`2026/2027`), `season` (`SEASONS`), `startDate`, `endDate`, `teachingStartDate`, `teachingEndDate`, `advisingDeadline`, `swapDeadline`. Unique per `academicYear` + `season`. Date order, the start year (Winter in the first year, Spring/Summer in the second) and no overlap between terms are checked in a `pre('validate')` hook, so update with `set()` + `save()`.
- Virtuals `name`, `isAdvisingOpen`, `isSwapOpen`: deadlines are inclusive by calendar day in `Africa/Cairo`. Use these instead of comparing dates yourself. `Term.findCurrent()` returns the running term, else the next one.
- `GET /`, `GET /current`, `GET /:termId`: any logged-in user. `POST /` and `PATCH /:termId`: Administrator only. 404 `TERM_NOT_FOUND`, 409 `TERM_EXISTS`.
- `seed/terms-seed.js` recreates four terms on every seed; seeders that reference terms must run after it and look terms up by `academicYear` + `season`.

## Courses API (`/api/courses`)
Reqs 18-21. Full integration guide, including the Req 128 CSV import design: `docs/course-catalogue-integration.md`.
- `models/course-model.js` (`Course`, collection `courses`): `code` (`CSEN 301`, unique ignoring case through the hidden `codeKey`), `name`, `creditHours` (1-12, the sheet's total), optional `lectureHours`/`tutorialHours`/`labHours` (must add up to `creditHours` when set), `type` (`COURSE_TYPES`: core, elective, huma), `studyPlan` (`[{ major, semester }]`, the major and recommended semester), `offeringSeasons` (`SEASONS`), `prerequisites` (course IDs). Update with `set()` + `save()` so the hook runs.
- The API takes prerequisites as **codes** and returns `[{ id, code, name }]`. Loops are rejected across the whole catalogue.
- `utils/course-catalogue.js`: `normalizeCourseCode`, `toCodeKey`, `resolvePrerequisites`, `findPrerequisiteCycle`, `findCourseUsage`. Features that store course references add a check to `USAGE_CHECKS` there, so a used course cannot be deleted.
- `GET /` (filters `search`, `major`, `semester`, `type`, `season`; sorted by code) and `GET /:courseId` (adds `requiredBy`): any logged-in user. `POST /`, `PATCH /:courseId`, `DELETE /:courseId`: Administrator only. 404 `COURSE_NOT_FOUND`, 409 `COURSE_EXISTS`, 409 `COURSE_IN_USE` (blockers in `details`).
- `seed/courses-seed.js` recreates the 76-course MET/DMET catalogue (curriculum sheet plus 10 electives); look courses up by code, never by ID.

## Frontend Services
- `client/src/services/api-client.js`: `request(path, options)` calls the API with the auth cookie (`credentials: 'include'`) and throws an `Error` carrying `status`, `code` and `details` from the API's error shape. Feature services (`<area>-service.js`) build on it. The base URL is `VITE_API_URL`, defaulting to `http://127.0.0.1:5001/api`.

## Backend Conventions
- **Auth**: a JWT holding the session id is sent in the httpOnly cookie `diwan_token` (a `Bearer` header also works, for Postman). `requireAuth` reloads the user and session on every request, so deactivation and logout take effect immediately (401 = not logged in or session invalid, 403 `ACCOUNT_INACTIVE` = deactivated).
- **Protecting routes**: `router.get('/', requireAuth, requireRole(ROLES.ADMIN), handler)`. For "users may only view their own X", use `assertSelfOrRole(req.user, targetUserId, ...allowedRoles)`.
- **Validation**: every endpoint uses `validate({ params, query, body })` with zod schemas, and controllers read `req.validated.<part>`. Express 5 makes `req.query` read-only, so never write back to it.
- **Errors**: throw `new AppError(status, message, { code, details })`. Express 5 forwards async errors automatically, so no try/catch or async wrapper is needed. Mongoose validation, cast, duplicate-key and body-parser errors are mapped automatically.
- **Response shape**: success `{ data }`, lists `{ data, page, limit, total }`, errors `{ error: { message, code, details } }`.
- **Files**: kebab-case with a role suffix (`term-model.js`, `term-controller.js`, `term-routes.js`).
- **Email**: `await sendEmail({ to, ...someTemplate({ ... }) })` from `utils/send-email.js`, with templates added to `utils/email-templates.js` (each returns `{ subject, text, html }`). Without `SMTP_HOST` in `.env`, emails are printed in the server console instead of sent. `MAIL_OVERRIDE_TO` redirects every email to one inbox, for demo accounts that have no real mailbox.

## Development Commands
From `server/` (copy `.env.example` to `.env` first and set `MONGODB_URI` and a `JWT_SECRET` of at least 32 characters; the server refuses to start without them):
- `npm install`: install dependencies.
- `npm run dev`: start the API with auto-reload (nodemon).
- `npm start`: start the API.
- `npm run seed`: reset the database to the demo data (deletes existing users, sessions and password resets).

## Development Standards
All code changes must strictly adhere to the conventions defined in `PROJECT_CONVENTIONS.md`. This includes:
- Git branching and commit message formats.
- MERN stack naming conventions and project structure.
- Quality and security standards.
Always reference `PROJECT_CONVENTIONS.md` before suggesting or implementing code changes.

## Key Domain Concepts
- **Workflow Statuses**: System-calculated states for students (e.g., `Ready for Student Review`, `Pending Approval`, `Processed`).
- **Course Offering**: A specific instance of a catalogue course in a term, consisting of lecture, tutorial, and lab slots.
- **Credit Hour Allowance**: Rules governing how many hours a student can register for based on their semester and academic standing (e.g., probation).
- **Extra Hours**: A process for requesting additional credit hours, requiring Coordinator approval and financial settlement (via wallet or payment gateway).
- **Graduation Plan**: A long-term mapping of remaining courses to future terms, submitted by Advisors and approved by Coordinators.

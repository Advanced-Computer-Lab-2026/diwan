# Academic Terms (Reqs 16-17): Integration Guide

Reqs 16 and 17 let the Administrator create academic terms and update their dates and deadlines.
Almost every later feature belongs to a term (offerings, templates, schedules, swaps, advising,
graduation plans, calendar sync), so this guide explains what the feature provides and how to build on it.

Branch: `feature/academic-terms` (off `staging`). Owner slot: F.

## 1. What this work depends on

Nothing here depends on another feature's data. It only uses the shared foundation already on `staging`:

| Dependency | Used for |
|---|---|
| Req 1 auth: `middleware/require-auth.js`, `middleware/require-role.js` | Reading terms needs a logged-in user; creating and updating need `ROLES.ADMIN`. |
| `middleware/validate.js` + zod | Request validation (`validators/term-validators.js`). |
| `utils/app-error.js`, `middleware/error-handler.js` | `TERM_NOT_FOUND`, `TERM_EXISTS` and Mongoose validation errors in the shared `{ error: { message, code, details } }` shape. |
| `config/constants.js` | `ROLES`, plus the new `SEASONS`, `ACADEMIC_YEAR_PATTERN`, `UNIVERSITY_TIMEZONE` added by this work. |
| `seed/index.js` | `seedTerms` is registered after the user seeders. |
| Client: `services/api-client.js`, `PageHeading`, `DataTable`, `ResourceState`, `Badge`, `styles/app.css` | The two admin pages. |

## 2. Files

Server:
- `server/models/term-model.js`: the `Term` model (collection `terms`).
- `server/validators/term-validators.js`: zod schemas.
- `server/controllers/term-controller.js`: request handlers.
- `server/routes/term-routes.js`: the routes (the router was already mounted at `/api/terms` in `routes/index.js`).
- `server/seed/terms-seed.js`: demo terms.
- `server/config/constants.js` (edited): `SEASONS`, `ACADEMIC_YEAR_PATTERN`, `UNIVERSITY_TIMEZONE`.

Client:
- `client/src/services/term-service.js`: `listTerms`, `getCurrentTerm`, `getTerm`, `createTerm`, `updateTerm`.
- `client/src/pages/terms-page.jsx`: `TermsPage`, the list.
- `client/src/pages/term-form-page.jsx`: `TermFormPage`, create and edit.
- `client/src/styles/terms.css`.

Postman: `postman/terms.postman_collection.json` (16 requests, all with tests).

## 3. The `Term` model

Register references as `ref: 'Term'`. Import it with `import Term from '../models/term-model.js'`.

| Field | Type | Rules |
|---|---|---|
| `academicYear` | String | `"2026/2027"` format (`ACADEMIC_YEAR_PATTERN`, years 20xx); second year = first + 1. Winter 2026, Spring 2027 and Summer 2027 all belong to `2026/2027`. |
| `season` | String | One of `SEASONS`: `Winter`, `Spring`, `Summer`. |
| `startDate`, `endDate` | Date | The whole term. End after start. Winter starts in the first year (2026), Spring and Summer in the second (2027). Terms cannot overlap (not even by one day). |
| `teachingStartDate`, `teachingEndDate` | Date | Inside the term. Teaching end after teaching start. |
| `advisingDeadline` | Date | On or before the term end. May be before the term starts (advising happens before teaching). |
| `swapDeadline` | Date | Normal-student whole-schedule swap deadline. On or before the term end. |
| `createdAt`, `updatedAt` | Date | Automatic. |

- **Unique** on `{ academicYear, season }`: there is only one Winter 2026/2027.
- Dates are stored as **UTC midnight of the chosen day** (`"2026-09-12"` → `2026-09-12T00:00:00.000Z`). Compare days, not times.
- The date-order, start-year and no-overlap rules live in the model's `pre('validate')` hook, so they also apply to seeders and to any code that calls `save()`. Update terms with `term.set(changes); await term.save()`, never `updateOne`/`findByIdAndUpdate` (those skip the hook).

Computed on every read (virtuals, never stored, included in JSON):

| Virtual | Meaning |
|---|---|
| `name` | `"Winter 2026/2027"`. Use it in messages and UI. |
| `isAdvisingOpen` | `true` until the end of the advising deadline day, Cairo time. |
| `isSwapOpen` | `true` until the end of the swap deadline day, Cairo time. |

Static: `await Term.findCurrent()` returns the term running today, or if none, the next term to start; `null` if neither exists.

Exported helpers: `isDeadlineOpen(date)` and `todayKey()` (today as `"YYYY-MM-DD"` in Cairo), for deadlines that are not on the term.

### Deadline rule (applies to every feature)

Deadlines are **inclusive** and use the **university timezone** (`Africa/Cairo`): an action is allowed on the deadline
day itself and blocked from the next day. Do not compare `new Date() < term.swapDeadline` yourself (that blocks the
deadline day and uses the server's timezone). Use the virtuals:

```js
import Term from '../models/term-model.js';
import AppError from '../utils/app-error.js';

const term = await Term.findById(termId);
if (!term) throw new AppError(404, 'No academic term has this ID.', { code: 'TERM_NOT_FOUND' });
if (!term.isSwapOpen) {
  throw new AppError(409, `The swap deadline for ${term.name} has passed.`, { code: 'SWAP_DEADLINE_PASSED' });
}
```

Re-check the deadline at the moment of the action (submit, complete, approve), not only when the page loads.

## 4. API (`/api/terms`)

All responses follow the team shape. Reading requires login (any role); writing requires `ROLES.ADMIN`.

| Method and path | Who | Body / query | Success | Errors |
|---|---|---|---|---|
| `GET /` | Logged in | `page`, `limit` (max 100) | `{ data: Term[], page, limit, total }`, newest `startDate` first | 401 |
| `GET /current` | Logged in | - | `{ data: Term }` (see `findCurrent`) | 401, 404 `TERM_NOT_FOUND` |
| `GET /:termId` | Logged in | - | `{ data: Term }` | 400 `VALIDATION_ERROR` (bad ID), 404 `TERM_NOT_FOUND` |
| `POST /` | Admin | All 8 fields, dates as `"YYYY-MM-DD"` | 201 `{ data: Term }` | 400 `VALIDATION_ERROR`, 403, 409 `TERM_EXISTS` |
| `PATCH /:termId` | Admin | Any subset of the 8 fields (at least one) | `{ data: Term }` | 400, 403, 404, 409 `TERM_EXISTS` |

- Unknown body keys are dropped by zod, so `_id`, `createdAt` and so on can never be written.
- Validation happens in two steps: zod first (missing fields, formats, season, year), then the model (date order,
  start year, no overlap with another term; checked against the stored values for a PATCH). Both return 400 `VALIDATION_ERROR` with `details: [{ path, message }]`,
  where `path` is the field name, so a form can show each message under its input.
- There is no `DELETE`: the requirements do not ask for it, and offerings and schedules will reference terms.

A term in JSON:

```json
{
  "id": "6ac3...", "_id": "6ac3...",
  "academicYear": "2026/2027", "season": "Winter", "name": "Winter 2026/2027",
  "startDate": "2026-09-12T00:00:00.000Z", "endDate": "2027-01-30T00:00:00.000Z",
  "teachingStartDate": "2026-09-19T00:00:00.000Z", "teachingEndDate": "2026-12-24T00:00:00.000Z",
  "advisingDeadline": "2026-09-05T00:00:00.000Z", "swapDeadline": "2026-12-17T00:00:00.000Z",
  "isAdvisingOpen": false, "isSwapOpen": true,
  "createdAt": "...", "updatedAt": "..."
}
```

## 5. How later requirements use terms

| Reqs | What to use |
|---|---|
| 22-27 Course offerings | Store `term: { type: ObjectId, ref: 'Term', required: true }`. Validate that the term exists (`Term.exists`). Offer a term picker from `GET /api/terms`. Req 24 (duplicate): the Administrator picks the source by `academicYear` + `season` (`Term.findOne({ academicYear, season })`) and an existing target term. Req 27 publishes per term. |
| 28-33 Schedule templates and normal-student schedules | Reference `term` the same way. |
| 34-39 Whole-schedule swaps | Block submit (35) and complete (37) when `!term.isSwapOpen`. Req 38's **Expired** status: an `Open` request whose term has `isSwapOpen === false`. Compute it when reading, or close requests when the deadline passes. Req 39 cannot withdraw an expired request. |
| 40, 57 Slot-change requests, scheduling preferences | Allowed only while `term.isAdvisingOpen`. |
| 6, 122 Workflow statuses | `Swap Expired` and other deadline-driven statuses come from `isSwapOpen` / `isAdvisingOpen`. |
| 70, 103, 107, 108 Seasons | Use `SEASONS` from `config/constants.js` (do not redeclare it). "Next Winter, Spring or Summer term" = terms with `startDate` after today, sorted by `startDate`. |
| 116 Calendar sync | Recurring events run from `teachingStartDate` to `teachingEndDate` in `UNIVERSITY_TIMEZONE`. |
| 121 Advising reminders | Remind while `isAdvisingOpen` and the deadline is near (compare `todayKey()` with the deadline day). |

## 6. Notes for branches that already exist

- **`feature/course-offerings`**: `ref: 'Term'` already matches. Import `SEASONS` from `config/constants.js` instead of
  declaring it in the model. The offering also stores its own `academicYear` and `season`. Terms are editable (Req 17),
  so these copies can go stale; prefer reading them from the term (`.populate('term')`), or copy them from the term on
  the server rather than trusting the request body.
- **`feature/db-schema`**: its `server/models/academic-term.js` is replaced by `term-model.js` and should be deleted
  before merging. It used different field names (`termStart`, `termEnd`, `teachingStart`, `teachingEnd`), a model named
  `AcademicTerm`, and `createdBy: ref 'Admin'`, but `staging` keeps every role in the single `User` model.
- **`feature/scheduling-preferences`**: `utils/advising-deadline.js` can now read the term. Note that **which** term
  matters: during Winter, students are advised for Spring, while `Term.findCurrent()` returns the running Winter term.
  For advising, either take the term the student is planning for (preferred: the `termId` the schedule belongs to), or
  pick the next term whose advising is still open:

  ```js
  import Term, { todayKey } from '../models/term-model.js';

  export async function getAdvisingTerm() {
    const today = new Date(`${todayKey()}T00:00:00.000Z`);
    return Term.findOne({ advisingDeadline: { $gte: today } }).sort({ advisingDeadline: 1 });
  }
  ```

## 7. Frontend

`staging` has no `client/src/main.jsx` / `App.jsx` (the app shell) yet. Whoever owns it should register:

```jsx
import { TermsPage } from './pages/terms-page.jsx';
import { TermFormPage } from './pages/term-form-page.jsx';

<Route path="/admin/terms" element={<TermsPage />} />
<Route path="/admin/terms/new" element={<TermFormPage />} />
<Route path="/admin/terms/:termId/edit" element={<TermFormPage />} />
```

Add an "Academic terms" sidebar link for the Administrator only. The pages link to each other with these exact paths.
After a save, the form navigates to `/admin/terms` with `state: { message }`, which the list shows as a notice.

Other pages can use `term-service.js`:
- `listTerms()` for a term picker (offerings, templates, duplication).
- `getCurrentTerm()` for the sidebar term badge (`.sidebar-term` in `app.css`) or a student's deadline banner.

Display dates with `timeZone: 'UTC'` (as `terms-page.jsx` does), otherwise users west of UTC would see the previous day.

## 8. Seed data (`npm run seed`)

| Term | Term dates | Advising deadline | Swap deadline | State during Sprint 1-3 evaluations |
|---|---|---|---|---|
| Winter 2025/2026 | 13 Sep 2025 - 31 Jan 2026 | 6 Sep 2025 | 2 Oct 2025 | Past |
| Spring 2025/2026 | 7 Feb 2026 - 27 Jun 2026 | 24 Jan 2026 | 26 Feb 2026 | Past |
| Winter 2026/2027 | 12 Sep 2026 - 30 Jan 2027 | 5 Sep 2026 | 17 Dec 2026 | Running; swaps open |
| Spring 2026/2027 | 6 Feb 2027 - 26 Jun 2027 | 23 Jan 2027 | 25 Feb 2027 | Upcoming; advising open |

Seed your offerings, templates and schedules against Winter 2026/2027 (normal students, swaps) and Spring 2026/2027
(advising). Look terms up by `academicYear` + `season` in your seeder, never by hard-coded IDs; `seedTerms` deletes and
recreates them on every run, so add your seeder **after** `seedTerms` in `seed/index.js`.

## 9. Known limitations

- Editing a term that offerings or schedules already use is allowed (moving a deadline is the point of Req 17).
  Changing its season or year is also allowed; features that copy those values must handle it (see section 6).
- The overlap check is a query before saving, so two admins saving overlapping terms at the exact same moment could
  both succeed (the unique index only covers `academicYear` + `season`). Acceptable for a single Administrator.
- `Term.findCurrent()` is "running, else next". Features that need "the term being advised" should use the term the
  record belongs to or the query in section 6.
- The pages assume the app shell restricts `/admin/terms*` to the Administrator. The API enforces it either way (403).

## 10. Testing

1. `cd server && npm run seed && npm run dev`.
2. Postman: import `postman/terms.postman_collection.json` and run it top to bottom (re-seed before re-running).
3. UI: log in as `mona.hassan@guc.edu.eg` / `Diwan@2026` and open `/admin/terms`.

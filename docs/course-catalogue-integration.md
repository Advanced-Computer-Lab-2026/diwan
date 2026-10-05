# Course Catalogue (Reqs 18-21): Integration Guide

Reqs 18-21 let the Administrator create, view, update and delete courses in the catalogue. Offerings, templates,
schedules, academic history, eligibility and graduation plans all point at catalogue courses, so this guide explains
what the feature provides and how to build on it. It also contains the design for the CSV import (Req 128), which
reuses the same validation and prerequisite logic.

Branch: `feature/course-catalogue`. It is stacked on `feature/academic-terms` (it needs `SEASONS`), so merge the terms
PR into `staging` first. Owner slot: F.

## 1. What this work depends on

| Dependency | Used for |
|---|---|
| Req 1 auth: `middleware/require-auth.js`, `middleware/require-role.js` | Reading the catalogue needs a logged-in user; writing needs `ROLES.ADMIN`. |
| `middleware/validate.js` + zod | Request validation (`validators/course-validators.js`). |
| `utils/app-error.js`, `middleware/error-handler.js` | `COURSE_NOT_FOUND`, `COURSE_EXISTS`, `COURSE_IN_USE` and validation errors in the shared `{ error: { message, code, details } }` shape. |
| `config/constants.js` | `ROLES`, `MAJORS`, `SEASONS` (Reqs 16-17), plus the new `COURSE_TYPES`, `COURSE_CODE_PATTERN`, `SEMESTER_RANGE`. |
| `seed/index.js` | `seedCourses` runs after `seedTerms`. |
| Client: `services/api-client.js`, `PageHeading`, `DataTable`, `FilterBar`, `ResourceState`, `Badge`, `styles/app.css`, `styles/advisors.css` (confirm box, `button-danger`), `styles/terms.css` (form layout) | The three admin pages. |

## 2. Files

Server:
- `server/models/course-model.js`: the `Course` model (collection `courses`).
- `server/utils/course-catalogue.js`: shared logic (code normalization, prerequisite lookup by code, cycle detection, delete-usage checks). Used by the API and the seed; Req 128 reuses it.
- `server/validators/course-validators.js`: zod schemas, including `courseRecordSchema` for one course (form or CSV row).
- `server/controllers/course-controller.js`: request handlers.
- `server/routes/course-routes.js`: the routes (the router was already mounted at `/api/courses` in `routes/index.js`).
- `server/seed/courses-seed.js`: the MET/DMET curriculum plus 10 electives (76 courses).
- `server/config/constants.js` (edited): `COURSE_TYPES`, `COURSE_CODE_PATTERN`, `SEMESTER_RANGE`.

Client:
- `client/src/services/course-service.js`: `listCourses`, `getCourse`, `createCourse`, `updateCourse`, `deleteCourse`.
- `client/src/utils/course-format.js`: `MAJORS`, `SEASONS`, `SEMESTERS`, type labels and tones, `formatStudyPlan`.
- `client/src/pages/courses-page.jsx`: `CoursesPage`, the catalogue with filters and pagination.
- `client/src/pages/course-detail-page.jsx`: `CourseDetailPage`, one course, its prerequisites, "Required by", and Delete.
- `client/src/pages/course-form-page.jsx`: `CourseFormPage`, create and edit.
- `client/src/styles/courses.css`.

Postman: `postman/courses.postman_collection.json` (21 requests, all with tests; safe to re-run without re-seeding).

## 3. The `Course` model

Register references as `ref: 'Course'`. Import it with `import Course from '../models/course-model.js'`.

| Field | Type | Rules |
|---|---|---|
| `code` | String | Looks like `CSEN 301` (`COURSE_CODE_PATTERN`: 2-5 letters, one space, 3-4 digits). Unique **ignoring case**. The API normalizes input (`csen301` → `CSEN 301`) but keeps mixed-case prefixes from the sheet (`CHEMp 102`, `PHYSt 301`). |
| `name` | String | Required, at most 120 characters. |
| `creditHours` | Number | Integer 1-12. The sheet's "Total Hours" column. Use this for every credit-hour rule. |
| `lectureHours`, `tutorialHours`, `labHours` | Number | Integers ≥ 0, default 0. If any is set, the three must add up to `creditHours`. All 0 means "breakdown unknown" (the English and German courses). |
| `type` | String | One of `COURSE_TYPES`: `core`, `elective`, `huma`. |
| `studyPlan` | `[{ major, semester }]` | The faculty/major **and** recommended semester. `major` is one of `MAJORS` (`CSEN`, `DMET`), `semester` 1-10. At least one entry, each major at most once. Shared courses can differ per major: DMET 502 is `[{ DMET, 5 }, { CSEN, 7 }]`. |
| `offeringSeasons` | `[String]` | One or more of `SEASONS`, no repeats. |
| `prerequisites` | `[ObjectId ref Course]` | No repeats, never the course itself, and no loops (A needs B, B needs A), checked across the whole catalogue. |
| `createdAt`, `updatedAt` | Date | Automatic. |

- `codeKey` is a hidden (`select: false`) uppercase copy of `code` with the unique index. It is set by a
  `pre('validate')` hook. Look courses up by code with `toCodeKey(code)`: `Course.findOne({ codeKey: toCodeKey('csen 301') })`.
- The hook also checks the hour breakdown and self-prerequisites, so create and update with `new Course()` / `set()` + `save()`, never `updateOne` / `findByIdAndUpdate` / `insertMany` (they skip it).
- Prerequisites are stored as IDs, so changing a course's code never breaks the links.

## 4. API (`/api/courses`)

Reading requires login (any role); writing requires `ROLES.ADMIN`.

| Method and path | Who | Body / query | Success | Errors |
|---|---|---|---|---|
| `GET /` | Logged in | `page`, `limit` (max 100), `search` (code or name), `major`, `semester`, `type`, `season` | `{ data: Course[], page, limit, total }`, sorted by code (`CSEN 102` before `CSEN 1001`) | 400, 401 |
| `GET /:courseId` | Logged in | - | `{ data: Course & { requiredBy } }` | 400 (bad ID), 404 `COURSE_NOT_FOUND` |
| `POST /` | Admin | All fields; `prerequisites` as **codes** (optional, default `[]`) | 201 `{ data: Course }` | 400 `VALIDATION_ERROR`, 403, 409 `COURSE_EXISTS` |
| `PATCH /:courseId` | Admin | Any subset of the fields (at least one) | `{ data: Course }` | 400, 403, 404, 409 `COURSE_EXISTS` |
| `DELETE /:courseId` | Admin | - | `{ data: { id, code, name } }` | 403, 404, 409 `COURSE_IN_USE` |

- When `major` and `semester` are both given, they must match the **same** study-plan entry (`$elemMatch`): CSEN semester 7 includes DMET 502, DMET semester 7 does not.
- Errors carry `details: [{ path, message }]` with `path` = the field name (`code`, `creditHours`, `studyPlan`, `prerequisites`, ...), so a form can show each message under its input. Unknown prerequisite codes: `"Not in the catalogue: CSEN 999."`. A loop: `"This would create a prerequisite loop: CSEN 102 → CSEN 985 → CSEN 301 → CSEN 102."`.
- `COURSE_IN_USE` puts the blockers in `details: [{ source, id, label }]` (see section 6).
- Unknown body keys are dropped by zod, so `_id`, `codeKey`, `createdAt` and so on can never be written.

A course in JSON:

```json
{
  "id": "6ac3...",
  "code": "DMET 502", "name": "Computer Graphics",
  "creditHours": 6, "lectureHours": 2, "tutorialHours": 2, "labHours": 2,
  "type": "core",
  "studyPlan": [{ "major": "DMET", "semester": 5 }, { "major": "CSEN", "semester": 7 }],
  "offeringSeasons": ["Winter"],
  "prerequisites": [{ "id": "6ac3...", "code": "CSEN 202", "name": "Introduction to Computer Programming" }],
  "requiredBy": [{ "id": "6ac3...", "code": "DMET 702", "name": "Visualization and Animation" }],
  "createdAt": "...", "updatedAt": "..."
}
```

`requiredBy` is only on `GET /:courseId`.

## 5. Shared logic (`server/utils/course-catalogue.js`)

These functions **report** problems instead of throwing, so the CSV import can collect row-level errors first.

| Function | Returns |
|---|---|
| `normalizeCourseCode(raw)` | `"csen301"` → `"CSEN 301"`; anything that cannot be normalized is returned as typed, so the pattern check rejects it. |
| `toCodeKey(code)` | The uppercase key used for uniqueness and lookups. |
| `resolvePrerequisites(codes, pending?)` | `{ ids, unknown }`. `pending` is a `Map(codeKey → id)` of courses being created in the same batch. |
| `findPrerequisiteCycle(changes)` | `changes` is `[{ id, code, prerequisites: ids }]`, laid over the stored catalogue. Returns the loop as codes, or `null`. |
| `findCourseUsage(courseId)` | `[{ source, id, label }]`: everything that would break if the course were deleted. |

## 6. Deleting courses and the usage hook (Req 21)

Deleting is a real delete, and it is **blocked** (409 `COURSE_IN_USE`) while anything still uses the course. Today
the only check is "another course lists it as a prerequisite". Every feature that stores a course reference must add
its own check to `USAGE_CHECKS` in `utils/course-catalogue.js`, or deleting a course would leave broken references:

```js
import CourseOffering from '../models/course-offering-model.js';

const USAGE_CHECKS = [
  // ...the prerequisite check...
  async (courseId) => {
    const offerings = await CourseOffering.find({ course: courseId }).populate('term', 'academicYear season');
    return offerings.map((offering) => ({
      source: 'offering',
      id: offering._id,
      label: `Offered in ${offering.term.season} ${offering.term.academicYear}`,
    }));
  },
];
```

The detail page already lists every blocker, and links the `prerequisite` ones to their course.

## 7. How later requirements use courses

| Reqs | What to use |
|---|---|
| 22-27 Course offerings | `course: { type: ObjectId, ref: 'Course', required: true }`. Only offer a course in a term whose season is in `course.offeringSeasons`. The number of sessions is `lectureHours / 2`, `tutorialHours / 2`, `labHours / 2` (2 hours = 1 weekly session). Add an offering usage check (section 6). |
| 28-33 Templates and schedules | Reference offerings, not courses directly. Credit totals come from `course.creditHours`. |
| 54 Academic history | Remaining courses = the courses in the student's major's `studyPlan`, minus completed ones. Show `creditHours`, `prerequisites` (populated) and `offeringSeasons`. Add a usage check if history stores course IDs. |
| 58-62 Credit-hour allowance, extra hours | Sum `creditHours`. Never use the breakdown for totals. |
| 60 Bachelor project | "Humanities" (German, Seminar, Introduction to Management, Project Management) = `type: 'huma'`. |
| 70 Eligibility | A course is eligible when all `prerequisites` are completed and the term's season is in `offeringSeasons`. Use `Course.find({ 'studyPlan.major': major })` for the major's courses. |
| 103 Graduation plan | Respect `offeringSeasons` per term and prerequisite order (prerequisites in an earlier term). The catalogue is guaranteed loop-free, so a topological order always exists. |
| 128 CSV import | See section 9. |

To find a course by code anywhere: `Course.findOne({ codeKey: toCodeKey(code) })`. To show prerequisites:
`.populate('prerequisites', 'code name')`.

## 8. Notes for branches that already exist

- **`feature/course-offerings`**: `ref: 'Course'` already matches. Use `SEASONS` from `config/constants.js` and check the season against `course.offeringSeasons`.
- **`feature/db-schema`**: its `server/models/course.js` is replaced by `course-model.js` and should be deleted before merging. Differences:
  - It uses the major `CS`; `staging` uses `CSEN` (`MAJORS`).
  - It requires `createdBy: ref 'Admin'`, but `staging` keeps every role in the single `User` model, and the seed and CSV import have no creator.
  - It forbids offering a course in both Winter and Spring. The requirements do not say this, so `course-model.js` accepts any non-empty set of seasons. If the team agrees on that rule, add it to `offeringSeasons`' validators in the model and to `courseFields.offeringSeasons` in the validators.
  - It allowed `creditHours: 0` and had no breakdown-sum check.

## 9. Req 128: CSV import design

Req 128: "validates the required columns and values and shows row-level errors. New course codes are created and
existing course codes are updated without creating duplicates. If any row is invalid, no rows are imported."

### Columns

```csv
code,name,creditHours,type,studyPlan,offeringSeasons,prerequisites,lectureHours,tutorialHours,labHours
CSEN 301,Data Structures and Algorithms,6,core,CSEN:3;DMET:3,Winter,CSEN 102;CSEN 202,2,2,2
DMET 502,Computer Graphics,6,core,DMET:5;CSEN:7,Winter,CSEN 202;CSEN 301,2,2,2
CSEN 951,Machine Learning,4,elective,CSEN:9;DMET:9,Winter;Summer,CSEN 301;MATH 401,,,
```

- Required: `code`, `name`, `creditHours`, `type`, `studyPlan`, `offeringSeasons`. Optional: `prerequisites`, `lectureHours`, `tutorialHours`, `labHours`.
- Lists use `;`. `studyPlan` entries are `MAJOR:semester`.

### Plan (`POST /api/courses/import`, Admin only)

1. **Parse** the file (for example `multer` memory storage plus `csv-parse`). Reject a missing required column with one file-level error.
2. **Convert** each row to the JSON shape (`"CSEN:3;DMET:3"` → `[{ major: 'CSEN', semester: 3 }, ...]`, numbers with `Number()`) and validate it with `courseRecordSchema.safeParse(row)`. Collect `{ row, path, message }` errors; don't stop at the first one.
3. **Duplicates in the file**: two rows with the same `toCodeKey(code)` is an error on the second row.
4. **Upsert key**: look up existing courses by `codeKey`. Existing → update, otherwise create. Pre-generate an `_id` for each new course (`new mongoose.Types.ObjectId()`) and put it in a `pending` map, so a row can depend on a course added further down the file.
5. **Prerequisites**: `resolvePrerequisites(row.prerequisites, pending)` per row; `unknown` codes are row errors.
6. **Loops**: one `findPrerequisiteCycle(allRowChanges)` call over every row together. A loop is reported on the rows involved.
7. **Model rules**: build each document (`new Course(...)` or the existing one with `set()`) and call `await doc.validate()` to run the hour-breakdown and other model checks without saving.
8. If **any** error was collected, return 400 `{ error: { code: 'IMPORT_INVALID', details: [{ row, path, message }] } }` and write nothing.
9. Otherwise write everything at once with `Course.bulkWrite([...])` (`insertOne` for new courses with their pre-generated `_id`, `updateOne` with `$set` for existing ones, keyed on `_id`), including `codeKey` because `bulkWrite` skips the hook. Return `{ data: { created, updated } }`.

The local and evaluation MongoDB is a standalone server, which has **no transactions**. That is why "nothing is
imported if any row is invalid" is achieved by validating everything in memory first (steps 2-8) and then making one
`bulkWrite`, instead of saving row by row and rolling back.

## 10. Frontend

`staging` has no `client/src/main.jsx` / `App.jsx` (the app shell) yet. Whoever owns it should register:

```jsx
import { CoursesPage } from './pages/courses-page.jsx';
import { CourseDetailPage } from './pages/course-detail-page.jsx';
import { CourseFormPage } from './pages/course-form-page.jsx';

<Route path="/admin/courses" element={<CoursesPage />} />
<Route path="/admin/courses/new" element={<CourseFormPage />} />
<Route path="/admin/courses/:courseId" element={<CourseDetailPage />} />
<Route path="/admin/courses/:courseId/edit" element={<CourseFormPage />} />
```

Add a "Course catalogue" sidebar link for the Administrator only. The pages link to each other with these exact paths.
After a create or delete, the app navigates to `/admin/courses` with `state: { message }`; after an edit, to the
course's detail page. Both pages show the message once.

Other pages can use `course-service.js`:
- `listCourses({ search, major, semester, type, season, page, limit })` for course pickers (offerings, eligibility).
- `getCourse(id)` for a course's details and `requiredBy`.

`utils/course-format.js` has `formatStudyPlan(studyPlan)` (`"CSEN 7 · DMET 5"`) and the type labels, so every page shows courses the same way.

## 11. Seed data (`npm run seed`)

`seed/courses-seed.js` recreates 76 courses on every run, inserting all courses first, then linking prerequisites by code.

- Every course in `docs/MET_and_DMET_curriculum.md`, with the breakdown and study plan. Courses listed without a major are in both majors.
- Seasons follow the semester: odd = Winter, even = Spring. English and German take their semester from the code (`DE 303` → semester 3).
- Types: German, Seminar, MNGT 601 and HUMA 1001 are `huma`; the 10 electives are `elective`; everything else is `core`.
- Fixes to the sheet: DMET 502's total of 0 is 6 (2+2+2); the prerequisite `DMET603` is `DMET 603`; Seminar (no code) is `HUMA 1002`; the "Elective I/II" slots are not courses.
- 10 electives in semesters 9-10 (`CSEN 951-955`, `DMET 951-955`), some offered in Summer. They are placeholders, since the sheet names none.
- The bachelor project (semester 8) is not a catalogue course.

Seeders that reference courses must run after `seedCourses` and look courses up by code (`toCodeKey`), never by hard-coded IDs.

## 12. Known limitations

- Two admins saving changes that together form a prerequisite loop at the exact same moment could both succeed (each check sees the other's old value). Acceptable for a single Administrator. Duplicate codes are safe either way (unique index).
- Until offerings, history and plans add their usage checks (section 6), deleting a course only checks prerequisites.
- The pages assume the app shell restricts `/admin/courses*` to the Administrator. The API enforces writes either way (403); reading is open to every logged-in role on purpose.

## 13. Testing

1. `cd server && npm run seed && npm run dev`.
2. Postman: import `postman/courses.postman_collection.json` and run it top to bottom.
3. UI: log in as `mona.hassan@guc.edu.eg` / `Diwan@2026` and open `/admin/courses`.

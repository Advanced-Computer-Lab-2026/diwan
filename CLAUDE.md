# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Read `AGENTS.md` before writing any code: it is the contract for all AI-written code in this
repository (shared-file edit rules, feature names, graded domain rules, concurrency, UI theme,
tests). New files start from the templates in `docs/ai-templates.md`. This file only adds what
AGENTS.md does not cover; when they disagree, AGENTS.md wins.

## Commands

Two independent npm packages, `server/` and `client/` (no root package). Node 22.12+.

```sh
# server/  (copy .env.example to .env; needs a running MongoDB)
npm run dev                                             # nodemon, port 5001
npm run seed                                            # WIPES the dev database
DOTENV_CONFIG_PATH=/dev/null npm test                   # all API tests (in-memory MongoDB)
DOTENV_CONFIG_PATH=/dev/null node --test test/swap-api.test.js   # one test file
# `node --test` also picks up pure-helper tests in utils/*.test.js

# client/
npm run dev                                             # 127.0.0.1:5173, proxies /api -> 5001
npm test                                                # Vitest, all
npx vitest run src/utils/format.test.js                 # one test file
npm run lint
npm run build
```

The `DOTENV_CONFIG_PATH=/dev/null` form works in the Bash tool (Git Bash) on this Windows machine.
The first server test run downloads a MongoDB binary. Before finishing a task, run the server
tests and the client test, lint, and build, then report the results.

## Architecture

**Server request flow:** `server.js` connects Mongo and starts `app.js`. `app.js` mounts one
router per resource under `/api/<kebab-plural>`. Each router runs
`protect` → `authorize(role…)` → (`requireAdvisingMember`) → `validate(Joi schema)` →
controller, and ends with `errorHandler`. New controllers throw `AppError(status, message)`;
older ones still return `res.status().json({ message })` (two error shapes, see AGENTS.md §11).

**Auth and users:** a JWT sits in an httpOnly `token` cookie. `protect` loads the user on every
request and rejects inactive accounts or a stale `tokenVersion` (bumped on password reset).
`User` is a Mongoose discriminator base: `Admin`, `Coordinator`, `Advisor`, and `Student` are
role models stored in the same collection. The discriminator key is `role`, so `User.findById`
returns the role-specific document. Students also have `studentType` (`Normal` / `Advising`).

**No transactions:** MongoDB runs standalone. Racy writes are single conditional
`findOneAndUpdate` calls with compensation (AGENTS.md §7). Shared rules live as pure functions in
`server/utils/` (seats, slot clashes, schedule view, visibility). The deadline check is
`isDeadlineOpen` in `server/validators/catalogue-validators.js`. Import them; never reimplement them.

**Workflow status** is never stored. It is derived from `StudentSchedule.status` plus append-only
`StudentWorkflowEvent` rows through `services/student-workflow.js` (AGENTS.md §8).

**Client:** `services/api.js` `request()` is the only `fetch` wrapper. It always hits the relative
`/api`, sends cookies, throws `ApiError(message, status, errors)`, and fires the
`diwan:session-expired` event on a 401. `context/auth-context.jsx` holds the session.
Per-feature `services/*-service.js` wrap `request`. Pages load data with `hooks/use-resource.js`
and render through `components/resource-state.jsx`. `app.jsx` defines all routes inside
`RoleGuard` groups. `config/navigation.js` builds the role-based sidebar.
`services/access.js` holds the client-side `canX(user)` checks; the server is the real access
check.

**Tests:** server API tests (`server/test/*-api.test.js`) each start a `MongoMemoryServer`, set
`JWT_SECRET`, dynamically import `app.js`, listen on port 0, and sign their own JWTs per actor.
Copy `swap-api.test.js`. Client tests render `App` with a mocked `fetch`
(`client/src/test/`).

## Reference material

- `docs/functional_requirements.md`: requirement rows (graded rules are in *Extra comments*).
- `docs/non-functional_requirements.md`: UI/UX grading.
- `server/seed/data/courses.js`: the curriculum source of truth. `docs/MET_and_DMET_curriculum.md`
  is a huge, garbled conversion, so grep it and never read it whole.
- `csv-examples/`: course-import CSV fixtures (`works/` and `issues/`).
- `postman/`: manual API collections.
- Git flow (PROJECT_CONVENTIONS.md): branch from `staging` (`feature/…`, `fix/…`, `docs/…`).
  Open PRs into `staging`, never `main`. Use Conventional Commit messages. Each PR names its
  requirement number(s).

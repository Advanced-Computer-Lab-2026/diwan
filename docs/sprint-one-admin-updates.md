# Sprint 1 Admin Updates

## Scope

Work is on `feature/front-end`. Existing `staging` commits were fast-forwarded into
the feature branch; no new changes were committed, pushed, or made to `staging`.
Implementation and verification did not migrate, seed, or write test records to
the existing application database, or alter MongoDB/SMTP configuration.

## Password Recovery

- Public `/forgot-password` is available from the login page for every account role.
- Request a code with the GUC email, then submit the six-digit OTP and new password.
- Leading zeros are preserved. New passwords require eight characters and matching confirmation.
- Codes expire after ten minutes. Resend is limited to 60 seconds by the backend.
- Five incorrect attempts invalidate verification for that code; a new code is required.
- Conditional database writes prevent concurrent consumption and old-code/resend races.
- A reset revokes previously issued sessions and clears the local session; it does not automatically log in.
- Unknown and inactive accounts receive neutral responses. OTPs and password hashes are never API payloads.
- Without SMTP in development, the code appears in the backend terminal. Production cannot use console OTP delivery.

Public requests use `POST /api/auth/forgot-password` and `POST /api/auth/reset-password`.
Successful issuance includes `cooldownSeconds: 60`; throttled requests return 429,
`retryAfterSeconds`, and `Retry-After`. Source throttling is bounded and process-local;
known-account code cooldown/attempt/consumption safeguards are persisted and conditional.
Real inbox delivery remains outside the chosen local-terminal setup.

## Confirmations And Forms

Administrator activation/deactivation is confirmed in User Accounts and selected
student details. The popup identifies the account, explains the action, and keeps
history intact. Catalogue and offering/group deletion retain their existing usage
restrictions. Failed actions keep their popup open with specific reasons.

Native modal dialogs provide keyboard containment, safe initial focus, Escape and
focus restoration. Pending requests cannot be submitted twice or falsely discarded.

Term create/update returns every independently evaluable basic, domain, duplicate,
and overlap error, grouped beneath the corresponding field. Multiple reasons for
one field remain visible. Errors appear on submit, then affected/dependent rules
are rechecked on blur. Changed duplicate/overlap inputs need a subsequent server
check rather than being silently declared valid. Invalid dates suppress only checks
that depend on them. Invalid fields do not fall back to stored values on updates.

Unsaved term and offering forms warn during navigation and browser unload. Failed
saves retain input. In-flight saves block discard/navigation, and late unmounted
handlers cannot redirect the user.

## Course Offerings

Only requirements 22, 23, 25, 26, and 27 are included; duplication requirement 24
is not part of this UI change.

- Start with a term-filtered list and create unpublished offering metadata first.
- Use dedicated forms for metadata and teaching groups rather than inline editors.
- Details have Overview, Lectures, Tutorials, and Labs tabs with numbered groups.
- Each group shows maximum, assigned, and calculated remaining capacity.
- Forms use catalogue study-plan/component/season data and existing-lecture selectors.
- Lecture-based tutorial/lab groups require an existing parent lecture; lecture-free courses do not.
- Publishing checks required components/session counts, season, metadata, references, times, capacities, and room clashes.
- Published edits cannot introduce new readiness failures. Existing invalid offerings can be repaired incrementally.
- Slot edits check room collisions and overlaps with other slots in referencing schedules/templates.
- Lecture edits cannot strand dependent groups; assigned/in-use deletion and capacity reduction remain blocked.
- Publish/unpublish uses an explicit offering or selected IDs, with scope confirmation. Filters never broaden it to the entire term.
- Readiness is computed, not stored: `publicationReadiness: { ready, blockers }` and `expectedSessionCounts` are additive response fields.

## Workflow Boundary

Requirements 6 and 8 use shared Sprint 1 schedule-derived workflow stages for
list/detail output, filter matching/options, and relevant update timestamps.
Known no-blocker is `None`; unavailable source data remains null and is displayed
as Not available. Missing/overlapping current terms and unknown schedule states
do not manufacture progress.

The wider legacy resolver and event model are not used to pretend Sprint 2 actions
exist. Swap, change-request, approval, payment, deferral, processing, and reopening
action implementation remains outside this change. Full requirement-6 coverage
is still dependent on those authoritative source features.

## Remaining Limits

MongoDB remains standalone. Offering writes serialize within the current process,
use conditional writes/revalidation, and compensate detected conflicts. They are
not multi-document transactions: other processes/writers, crashes, or compensation
failure can still produce partial or inconsistent state. No configuration change
or stronger atomicity guarantee is implied.

Catalogue updates can still change the requirements of already-published offerings.
Readiness is recalculated and repair is supported, but that existing catalogue-edit
path does not gain a cross-feature publication guard in this change.

## Verification

Backend tests use disposable standalone MongoDB fixtures, not the development
database. Frontend tests and browser checks intercept APIs with synthetic fixtures.

```sh
# From server/
DOTENV_CONFIG_PATH=/dev/null npm test

# From client/
npm test
npm run lint
npm run build
node src/test/core-frontend.browser.js
```

The browser check requires a locally installed Playwright Chromium binary.
The production build reports a non-blocking bundle-size warning; it still succeeds.

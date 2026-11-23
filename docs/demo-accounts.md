# Demo accounts

Every seeded account uses the password in `server/.env` (`SEED_PASSWORD`, example `Diwan@2026`).
Run `npm run seed` in `server/` first (it wipes the local database).

## Primary logins

| Role | Email | Student ID |
| --- | --- | --- |
| Administrator | `mona.abdelrahman@guc.edu.eg` | — |
| Coordinator | `tarek.hosny@guc.edu.eg` | — |
| Advisor | `rania.fouad@guc.edu.eg` | — |
| Advising student | `nour.adel@student.guc.edu.eg` | `64-11872` |
| Normal student | `mohamed.mohamedasser@student.guc.edu.eg` | `64-18105` |

Companions (same password): Omar `64-10234` (probation), Sara Nabil `58-18202` (Accepted graduation plan), Abdelrahman `58-18101` (reassigned draft + payments), Dalia `58-18204` (bachelor project + Submitted plan), Ali `67-10112` (no group), Ahmed Samir `64-16702` (advisor removed), lifecycle `64-190xx`.

---

## Mona (Administrator)

| Feature | Case | Where |
| --- | --- | --- |
| User accounts | Active and inactive users; Yasmine Nabil (removed advisor) | Administration → User accounts |
| Terms | Current Winter + Spring; past Spring for duplication | Administration → Terms |
| Catalogue | Full course set | Administration → Catalogue |
| Course offerings / duplicate (req 24) | Duplicate past Spring → current Spring: copies CSEN 602, MATH 401; skips CSEN 401 and CSEN 403 ("Already offered") | Course offerings → Duplicate |
| Financial records | Paid, Failed, Cancelled, Refunded, Deferred, Pending gateway, pending refund | Finance → Financial records |
| Schedule activity | Processed and Reopened rows | Administration → Schedule activity |

Live only: create/edit terms, publish offerings, CSV import, activate/deactivate accounts, calendar OAuth (none).

---

## Tarek (Coordinator)

| Feature | Case | Where |
| --- | --- | --- |
| Advisors | In-system advisors; Heba (never added); Yasmine (removed — can log in, cannot act) | Advisors |
| Assignments | Unassigned Bassel `64-18104`; Ahmed Samir `64-16702` flagged after Yasmine's removal; reassign either | Advisor assignments |
| Assignment history | Abdelrahman: Dina → Rania; Ahmed Samir: Yasmine then removed | Student → assignment history |
| Slot-change requests | Pending / Approved / Rejected / Withdrawn (incl. Khaled's Hassan Pending) | Slot-change requests |
| Mandatory-course removals | Pending (Nour), Approved, Rejected; First-makeup on Nour's Rejected history | Mandatory-course removals |
| Extra-hours requests | Pending (Nour MNGT 601 + Laila), Approved, Rejected, Withdrawn | Extra-hours requests |
| Exit-exam requests | Pending (Mahmoud `58-18201` + Yara), Approved, Rejected | Exit-exam requests |
| Graduation plans | Submitted: Dalia `58-18204` and Ahmed Makhlouf `58-18103` (both pass every rule, so Accept or Reject either) | Graduation plans |
| Terms for plans | Next Spring 2026/2027, Summer 2026/2027 and Winter 2027/2028 (no offerings in the future terms) | Graduation plan editor |
| Financial reversals | Pending refund (Nour CSEN 403 + Nada) | Financial records |
| Templates | Create Tutorial 2 for CS semester 5 (left empty on purpose) | Schedule templates |
| Notifications | Pending actions + 7-day advising deadline; Open links to real rows. Seed sends no emails | Notifications |

Live only: decide Pending rows, process/reopen schedules, add/remove advisors, Pending-work dashboard (still planned). Live decisions still email when SMTP is set.

---

## Rania (Advisor)

Open **Advising students**, then the student named below.

| Feature | Case | Student |
| --- | --- | --- |
| Student list / detail | Probation | Omar `64-10234` |
| | Failed courses, money flows, Spring draft with offerings | Nour `64-11872` |
| | Reassigned from Dina; returned draft created by Dina | Abdelrahman `58-18101` |
| Schedule builder | Ready for Student Review | Omar |
| | Draft with bachelor project + companions | Dalia `58-18204` |
| | Draft / Ready / Processed / blockers | Lifecycle `64-190xx` (cases A–Q) |
| Slot-change requests | Pending to decide (Omar, Nour); full history | Slot-change requests |
| Mandatory removals | First-makeup Rejected, Second-makeup Pending/Approved | Nour |
| Extra hours | Pending MNGT 601; Rejected / Withdrawn; settlements | Nour (Omar blocked by probation) |
| Exit exams | Pending / Approved / Rejected | Mahmoud, Sara, Kareem |
| Graduation plans | Draft (Mahmoud + Abdelrahman handoff) / Accepted / Submitted | Mahmoud, Sara, Dalia, Abdelrahman |
| Payments | Repeated CSEN 401 (EGP 1,000/h); new-course rates; pending refund | Nour |

Log in as **Khaled** `khaled.zaki@guc.edu.eg` for a Pending slot-change on Hassan `58-10987`.

---

## Nour Adel (Advising student) — `64-11872`

| Feature | Case | Where |
| --- | --- | --- |
| Academic history | DMET semesters 1-4 passed; MATH 301, CSEN 301 and CSEN 401 failed | Academic history |
| Schedule | Ready for Student Review (Winter) | Weekly schedule |
| Slot-change requests | Pending, Approved, Rejected, Withdrawn | Slot-change requests |
| Extra-hours / payments | Pending MNGT 601; Paid (new + repeated CSEN 401 at EGP 1,000/h), Deferred, Failed, Refunded, Pending gateway, Awaiting choice | Extra-hours / My payments |
| Wallet | Balance + history | Wallet |
| Notifications | Every seeded action that notifies (schedule, slot-change, payments, refunds, deferrals, …); Open links to real rows. Seed does not send emails | Notifications |

Companions:

| Need | Login |
| --- | --- |
| Probation / Ready schedule | Omar `omar.hassan@student.guc.edu.eg` |
| Accepted graduation plan | Sara `sara.nabil@student.guc.edu.eg` |
| Bachelor project on draft | Dalia `dalia.mounir@student.guc.edu.eg` (as advisor Rania) |
| Draft / Processed / blockers | Lifecycle under Rania (`64-190xx`) |

---

## Mohamed Asser (Normal student) — `64-18105`

| Feature | Case | Where |
| --- | --- | --- |
| Schedule | Processed group (Tutorial 22) | Weekly schedule |
| Swaps — accept | Sees Ziad's Open request | Schedule swaps |
| Swaps — history | Expired, Completed, Withdrawn | My requests |

Companion: Ali `ali.mahmoud@student.guc.edu.eg` — "No group yet". Scenarios A–J in `server/seed/data/swap-requests.js`.

---

## Reset commands

```sh
cd server
npm run seed              # full wipe + reseed
npm run seed:swaps        # reset swap requests only
npm run seed:lifecycle    # reset schedule lifecycle cases only
```

---

## Live-only (cannot fully pre-seed)

- Password-reset email (req 2)
- Calendar OAuth (req 116)
- Deadline expiry by waiting or moving deadlines as Admin
- Pending-work dashboard (req 122) — still a planned module in the sidebar
- Most create / decide / pay / process actions (seed leaves Pending rows for those)

## Known limits

- **Extra-hours limit for students graduating within a year (34) is not shown.** The server always applies the +3 limit (`extra-hours-request-controller.js` leaves graduating-within-a-year to a later feature), so no seed can demo the difference.
- One advising student cannot hold Draft + Ready + Processed schedules, or probation + approved extra hours, at the same time. Use the companions above.

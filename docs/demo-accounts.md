# Demo accounts

Every seeded account uses the password in `server/.env` (`SEED_PASSWORD`, example `Diwan@2026`).
Run `npm run seed` in `server/` first (it wipes the local database).

Use the [requirement-by-requirement guide](demo-requirements.md) for starting accounts, boundary cases and expected results for all 128 requirements.

## Primary logins

| Role | Email | Student ID |
| --- | --- | --- |
| Administrator | `mona.abdelrahman@guc.edu.eg` | — |
| Coordinator | `tarek.hosny@guc.edu.eg` | — |
| Advisor | `rania.fouad@guc.edu.eg` | — |
| Advising student | `nour.adel@student.guc.edu.eg` | `64-11872` |
| Normal student | `mohamed.mohamedasser@student.guc.edu.eg` | `64-18105` |

### Companions

These students use the same seed password. Find their login email by student ID in the directory.

| Student | ID | Starting case |
| --- | --- | --- |
| Karim Mostafa | `61-13390` | EGP 3,200 wallet balance and a payable approval for exactly that amount |
| Rima Amin | `61-19101` | Exactly 157 completed hours, three unresolved failures and a past Spring schedule ready to process |
| Yasmin Sami | `61-19102` | GPA 3.69 and bachelor eligibility with two failed non-English courses |
| Kareem Fawzy | `58-18203` | Complete graduation draft with courses in the next Spring, Summer and Winter |
| Omar Hassan | `64-10234` | Probation and a review-ready schedule |
| Sara Nabil | `58-18202` | Accepted graduation plan and approved exit exam |
| Abdelrahman Wasfy | `58-18101` | Reassigned private draft and a pending request with new and repeated course prices |
| Dalia Mounir | `58-18204` | Bachelor project, settled companions and a Submitted graduation plan |
| Ali Mahmoud | `67-10112` | Normal student without an assigned group |
| Ahmed Samir | `64-16702` | Former advisor’s schedule activity is retained after removal |
| Ahmed Makhlouf | `58-18103` | Pending cancellation of an unpaid deferred charge |
| Amr Gamal and Nadine Sherif | `64-19013`, `64-19010` | Editable Spring schedules that can compete for the last seat in COMM 401 Lab 4 |

---

## Mona (Administrator)

| Feature | Case | Where |
| --- | --- | --- |
| User accounts | Active and inactive users; Yasmine Nabil (removed advisor) | Administration → User accounts |
| Terms | Winter teaching term, upcoming Spring advising term, and past Spring and Summer terms for duplication | Administration → Terms |
| Catalogue | Full course set | Administration → Catalogue |
| Course offerings / duplicate (req 24) | Duplicate past Spring → current Spring: copies CSEN 602, MATH 401; skips CSEN 401 and CSEN 403 ("Already offered") | Course offerings → Duplicate |
| Lecture pairing conflict | CSEN 502 Tutorial 3 in Winter and COMM 401 Lab 2 in Spring each clash with their paired lecture | Notifications → Open, or Lecture pairing in the relevant term |
| Financial records | Paid, Failed, Cancelled, Refunded, Deferred, Pending gateway, pending refund | Finance → Financial records |
| Schedule activity | Processed and Reopened rows | Administration → Schedule activity |
| Notifications | Lecture-pairing time conflict with a link to the offering | Notifications |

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
| Extra-hours requests | Pending (Nour CPS 402 + Laila), Approved, Rejected, Withdrawn | Extra-hours requests |
| Exit-exam requests | Pending (Mahmoud `58-18201` + Yara), Approved, Rejected | Exit-exam requests |
| Graduation plans | Submitted: Dalia `58-18204` and Ahmed Makhlouf `58-18103` (both pass every rule, so Accept or Reject either) | Graduation plans |
| Terms for plans | Next Spring 2026/2027, Summer 2026/2027 and Winter 2027/2028 with published offerings for the complete plans | Graduation plan editor |
| Financial reversals | Pending refund (Nour MATH 501 + Nada) and pending unpaid deferral cancellation (Ahmed Makhlouf) | Financial records |
| Templates | Create Tutorial 2 for CS semester 5 (left empty on purpose) | Schedule templates |
| Notifications | Pending actions + advising deadline reminders (7-day reminder on a fresh seed, with the 3-day and 1-day reminders due later); Open links to real rows. Seed sends no emails | Notifications |
| Lecture pairing | CSEN 502 Tutorial 3 time conflict with Lecture 1 (Winter); lifecycle COMM 401 Lab 2 clash (Spring) | Lecture pairing |
| Pending work (req 122) | Select Winter for swaps, slot changes and Nour’s advising and payment cases. Spring includes the lifecycle and bachelor drafts. | Pending work |

Live only: decide Pending rows, process/reopen schedules, add/remove advisors. Live decisions still email when SMTP is set.

---

## Rania (Advisor)

Open **Advising students**, then the student named below.

| Feature | Case | Student |
| --- | --- | --- |
| Student list / detail | Probation | Omar `64-10234` |
| | Failed courses, money flows, Winter draft with one paid course awaiting groups | Nour `64-11872` |
| | Reassigned from Dina; returned draft created by Dina | Abdelrahman `58-18101` |
| Weekly schedule | Ready for Student Review in Winter | Omar |
| Spring schedule builder | Draft with bachelor project and settled HUMA 1001 and CSEN 1001 companions | Dalia `58-18204` |
| | Draft / Ready / Processed / blockers | Lifecycle `64-190xx` (cases A–Q) |
| Slot-change requests | Omar has pending requests and examples of all four statuses | Slot-change requests |
| Mandatory removals | First-makeup Rejected (MATH 301) and Approved (DE 303), second-makeup Pending (MATH 301) | Nour |
| Extra hours | Pending CPS 402; Rejected / Withdrawn; settlements | Nour (Omar blocked by probation) |
| Extra-hours limit (req 83) | Accepted plan → maximum 34; plan only Submitted → 24 + 3 = 27; semester 5 → 30 + 3 = 33 | Sara `58-18202`, Dalia `58-18204`, Nour (Request extra hours form) |
| Exit exams | Pending / Approved / Rejected | Mahmoud, Sara, Kareem |
| Graduation plans | Draft (Mahmoud + Abdelrahman handoff) / Accepted / Submitted | Mahmoud, Sara, Dalia, Abdelrahman |
| Payments | Repeated PHYSp 301 (EGP 1,000/h); new-course rates; pending refund | Nour |

Log in as **Khaled** `khaled.zaki@guc.edu.eg` for a Pending slot-change on Hassan `58-10987`.

---

## Nour Adel (Advising student) — `64-11872`

| Feature | Case | Where |
| --- | --- | --- |
| Academic history | DMET transcript through semester 4 with failures in MATH 301 and PHYSp 301 and an unattended DE 303 | Academic history |
| Schedule | Winter draft. Rania can assign the available DMET 501 lecture and tutorial. MATH 301, PHYSp 301, MATH 501 and CSEN 605 already have groups. | Advising schedule as Rania |
| Slot-change companion | Omar Hassan (64-10234) has a Winter schedule ready for review and all four request statuses. | Slot-change requests as Omar |
| Extra-hours / payments | Pending CPS 402; Paid (new + repeated PHYSp 301 at EGP 1,000/h), Deferred, Failed, Refunded, Pending gateway, Awaiting choice | Extra-hours / My payments |
| Winter payments | MATH 501 wallet payment, PHYSp 301 and DMET 501 gateway payments, CSEN 605 deferral. AS 102 has a failed attempt, CHEMt 102 a cancelled checkout and CHEMp 102 a pending checkout. | My payments |
| Wallet | EGP 3,200 refund followed by an EGP 3,200 wallet payment. Closing balance EGP 0. | Wallet |
| Notifications | Payment, refund, deferral and advisor notifications open their records. Seed does not send emails | Notifications |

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
- Most create / decide / pay / process actions (seed leaves Pending rows for those)

## Known limits

- One advising student cannot hold Draft + Ready + Processed schedules, or probation + approved extra hours, at the same time. Use the companions above.

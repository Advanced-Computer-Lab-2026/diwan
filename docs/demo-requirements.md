# Testing the seeded demo against the functional requirements

Start with the five logins in [Demo accounts](demo-accounts.md). The numbers below match [Functional requirements](functional_requirements.md). A student ID identifies a record in staff search. For a companion login, their email is in the student detail or the seed. “Spring” means the upcoming advising term, “Winter” the teaching term, and “past Spring” the earlier closed term. Select the term shown in each row.

Use a fresh disposable copy for decisions, deletions, deadline changes, or competing outcomes. Seeds can represent a pending request or a finished one. To test both decisions on the same request, restore the starting copy between runs. The full seed erases the configured database. The automated suites use their own MongoDB instances.

## Accounts, directory and catalogue

| Req | Start and action | Expected result and cases to compare |
| --- | --- | --- |
| 1 | Sign in with each primary account. Try inactive coordinator Wael Sobhy, a wrong password and an unknown email. | Each primary login opens its own role. The other attempts are refused. Staff and student logins use their respective GUC domains. |
| 2 | Use Forgot password with an active inbox you control. Request a second code and try the old one before using the latest code. | A valid unexpired code resets the password once. Wrong, superseded, expired and reused codes are covered in the auth tests. Actual delivery requires an inbox. |
| 3 | Sign out as Nour and reopen her wallet using the same session. | Private pages require login again. |
| 4 | Open Profile for each primary role. Compare Nour, unassigned Bassel and normal student Mohamed Asser. | Identity and role match the login. Student type, semester, standing, schedule status and advisor match the directory where applicable. |
| 5 | Open Nour’s inbox, follow a payment link and mark an unread entry as read. Reopen the inbox and compare another login. | The record belongs to Nour, the read state persists and the other account’s inbox is independent. |
| 6 | As Mona or Tarek open Students. Compare Mohamed Asser, Ziad Hesham, Omar Hassan and an unassigned student. | Rows show identity, type, advisor, derived workflow, blocking step and last update. Use the term-selectable dashboard for the full status set in row 122. |
| 7 | Search Students separately for 64-11872, Nour Adel and her full email, then an unknown ID. | The first three return Nour. The last returns no matches. |
| 8 | Combine advising type, probation and Rania for Omar. Compare undeclared Salma Fathy, inactive Mariam Sherif and normal Ali Mahmoud with no group. | Type, advisor, major, semester, account, standing, workflow and blocking filters can narrow or empty the results. |
| 9 | Open Nour from the filtered result and return to Students. | Her public ID, identity and role-specific details match the selected row. |
| 10 | As Mona deactivate an active companion, try login, then reactivate and inspect their academic and audit records. | Access follows account status. History survives the round trip. An inactive account is already available for read-only inspection. |
| 11 | As Tarek add Heba Lotfy using heba.lotfy@guc.edu.eg. Also try an unknown address and an existing member. | The lookup shows her name, addition enables advising membership and duplicate or invalid additions are refused. |
| 12 | Inspect Yasmine Nabil and Ahmed Samir. Search Schedule activity for 64-16702. On a fresh copy remove an assigned advisor. | Yasmine can log in but cannot act. Her earlier processing entry remains attributed to her. Affected students appear for reassignment. |
| 13 | Add and remove a demo advisor using a controlled test mail transport. | The membership email reaches the affected advisor for both transitions. The isolated advisor tests exercise the mail integration. |
| 14 | As Tarek assign Bassel 64-18104, reassign an assigned student and inspect Abdelrahman 58-18101’s existing Dina-to-Rania handoff. | Assignment history, requests, schedule and private plan survive. The new advisor can continue the draft. |
| 15 | Open the student profiles of Nour and Bassel before and after assignment. | Nour sees Rania’s name and email. Bassel moves from unassigned to his selected advisor. |
| 16 | As Mona create a new unused academic year/season. Enter registration, teaching and deadline dates. Try an invalid range and duplicate season/year. | The valid term appears in the selector. Invalid dates and duplicate terms are refused. |
| 17 | In a disposable copy move an open deadline to yesterday, today and tomorrow. Reopen the affected preference, swap or advising action after each change. | The term shows the edit. Yesterday closes the action and the Cairo deadline day remains usable. |
| 18 | As Mona create a new elective with a unique code, major, semester, hours, prerequisites and Winter plus optional Summer. Try the same code twice. | The catalogue stores the full definition and rejects duplicates. |
| 19 | Compare CSEN 503, a German course, a curriculum elective and CHEMt 102 in Catalogue. | Details cover core, humanities and elective types, their hours, seasons, study plans and prerequisites. CHEMt 102 also allows Summer. |
| 20 | Edit the test elective from row 18, then try a self-prerequisite and conflicting Winter/Spring seasons. | A valid change appears on reopening the course. Invalid definitions are refused. |
| 21 | Delete the newly created unused elective. Try deleting CSEN 503, which has offerings and assignments. | The unused course disappears. References protect the in-use course. |
| 22 | Create an offering for an unused catalogue course in its matching term. Add lecture, tutorial and lab groups with rooms, instructors and capacities. | Groups display the supplied sessions and full remaining capacity before assignment. Invalid seasons, times and clashes can be tried independently. |
| 23 | Open Winter CSEN 503 and Spring COMM 401. | Details include the cohort, instructors, publication state, sessions, maximum, assigned and remaining seats. CSEN 503 tutorials 3 and 5 begin full and empty respectively. |
| 24 | Duplicate past Spring into Spring. Also try past Summer into next Summer, and teaching Winter into the following Winter. Repeat an import. | Spring copies CSEN 602 and MATH 401 and skips existing CSEN 401 and CSEN 403. Copies are unpublished with zero assignments. The occupied historical CSEN 602 source retains its student. Summer skips the existing CHEMt 102. Select a new empty Summer target to copy it. |
| 25 | Edit an empty slot. On Winter CSEN 503 try reducing an occupied slot below its assigned count or moving it into an occupied room and time. | Valid changes persist. Invalid capacity and timetable changes are refused. |
| 26 | Delete an unused slot and offering created in row 22. Try the same on an occupied Winter group. | Only unassigned records can be removed. |
| 27 | Publish an unpublished duplicate from row 24, then unpublish before assignment. Compare an occupied offering and Spring’s unpublished ENGD 301. | Publication controls availability. Unpublishing that would invalidate an active schedule is refused. |
| 28 | As Tarek create the missing CS semester-5 Tutorial 2 template in Winter. | Published course groups make up the template. Existing Tutorials 1, 4 and 22 provide comparison cases. |
| 29 | Open the new template, change a group and save. Compare with an occupied template. | The detail shows the saved groups. Validation checks incompatible or conflicting groups. |
| 30 | As Tarek assign an eligible CS semester-5 normal student to a published group and then move them to another. | Their processed schedule, template, seat counts and notifications agree after each move. |

## Weekly schedules, swaps and slot changes

| Req | Start and action | Expected result and cases to compare |
| --- | --- | --- |
| 31 | Open Mohamed Asser’s Winter schedule and Omar Hassan’s Winter review schedule. Try Amr Gamal’s Spring Draft as student and as staff. | The first two students see their own calendars and days off. Staff can inspect the hidden draft. Mona has read-only access. |
| 32 | As Mohamed Asser open registered courses in his Winter schedule. | Course hours add to the displayed total. Multiple weekly sessions do not duplicate course credits. |
| 33 | Select CSEN 501 in Mohamed Asser’s Winter schedule. | Lecture, tutorial and lab details match his group’s calendar, instructors and rooms. |
| 34 | As Farida Ashraf 64-18124 browse Winter swap destinations. Compare Ali Mahmoud with no group. | Farida can preview other matching groups and their full schedules. Ali has no processed group to swap. |
| 35 | As Farida request one or more eligible groups. As Omar Elsawaf 64-18106 try opening another request. | The source is the processed schedule, and only one open request is allowed. Close the swap deadline on a copy to test expiry. |
| 36 | Compare Mohamed Asser (Tutorial 22), Hassan Fathy (4) and Malak Ayman (1). | Each sees offers requesting their current group and matching subjects. The requester stays anonymous. |
| 37 | In two signed-in sessions have Mohamed Asser and Farida accept Ziad Hesham’s same open offer. | One acceptance succeeds. Both winning participants exchange their full schedules. The losing student retains the original schedule. |
| 38 | Compare Mohamed Asser’s expired, completed and withdrawn rows with Ziad’s open row and Youssef Tarek’s accepted history. | Both participants’ completed histories reflect their final groups and the appropriate direction of the swap. |
| 39 | As Omar Elsawaf withdraw his open request. Refresh the destination group’s open list and try a second withdrawal. | The offer disappears, Withdrawn remains in history and the second attempt cannot change it. |
| 40 | As Youssef Nabil 64-19003 select a Spring assigned slot on his Ready schedule. Submit with or without a preference note. Compare Omar Fathy’s Processed schedule. | A request attaches to the selected slot of the Ready schedule. Processed schedules and duplicate pending requests are blocked. |
| 41 | As Omar Hassan view Winter slot-change history. | Pending, Approved, Rejected and Withdrawn rows show the submitted slot and any response. The approved move matches the weekly schedule. |
| 42 | As Omar Hassan withdraw his Pending slot-change request. Try a decided one and check Rania’s inbox. | Only the pending request can be withdrawn. Its status and the assigned advisor’s notification update. |
| 43 | Compare Rania’s and Khaled’s review lists against Tarek’s combined list. | Rania sees Omar Hassan and Mai Hossam. Khaled sees Hassan Tarek. Tarek can review all of them. |
| 44 | As Tarek search first by 64-10234, then Omar Hassan, then CSEN 503. | The results match the student or course entered. An unknown search yields an empty list. |
| 45 | Filter by Pending, Rania, course and submission date. Try an empty date range and clear the filters. | Rows span several submission dates, statuses and advisors, producing distinct subsets. |
| 46 | Open Omar’s Pending CSEN 503 tutorial request from the filtered list. | The detail identifies his original group, note, schedule status and available replacements. |
| 47 | Compare Winter CSEN 503 Tutorial 3 (full) and Tutorial 5 (one free seat). Compare Omar’s separate CSEN 501 Tutorial and Lab requests. | The UI distinguishes a full alternative, a free one, and a clash against another assigned component. |
| 48 | As Tarek approve Omar’s and Hassan Tarek’s Pending CSEN 503 requests into Tutorial 5. On a fresh copy reject one with a note. | The first approval takes the last seat. A competing approval is refused with no partial move. Rejection keeps the original group and records the response. |
| 49 | As Mohamed Asser download or print Winter. As Omar Fathy 64-19006 try Spring. Compare a Ready or Draft student. | Both processed schedules can be exported. Review-ready and hidden drafts cannot be downloaded. |

## Advising and schedule building

| Req | Start and action | Expected result and cases to compare |
| --- | --- | --- |
| 50 | As Rania open Advising students and locate Hassan Tarek, who is assigned to Khaled. | The academic directory includes other advisors’ students. Request-decision scope is narrower in row 43. |
| 51 | Search the advising list by Nour’s name, full email and public ID. | Each search identifies the same student and opens the same detail. |
| 52 | Combine advisor, major, advising reason, schedule state and pending-request filters. Compare Omar and Nour, then an unmatched combination. | Results identify the selected kinds of work and preserve the corresponding student and advisor. |
| 53 | Open Omar from the advising list, then Hassan from another advisor’s roster. | Each detail shows the selected student’s own academic and advising data. |
| 54 | Compare Nour’s passed, failed and unattended records with Omar Hassan’s current courses. Open Rima Amin 61-19101 with three failed courses in one Winter. | Latest attempts determine remaining courses. Completed hours count each passed course once. Current Winter courses agree with the weekly schedule. |
| 55 | Open Youssef Kamal 61-10561’s CSEN 301 year and Salma Fathy 67-12045’s CHEMt 102 year. | Youssef failed Winter and Makeup 1, then passed Makeup 2. Salma passed a Summer repeat after a Winter failure. Spring entries appear in the yearly transcripts as applicable. |
| 56 | Select one of those years and download its transcript. As a student try another student’s transcript. | The PDF corresponds to the selected student and year. Student access is limited to their own transcript. |
| 57 | Edit Omar’s Spring preferences. Add a preferred day, avoided range and ordered priorities. Try again after closing the deadline on a copy. | An open submission replaces the stored preferences. The closed deadline blocks changes. |
| 58 | As Rania inspect Youssef Kamal’s submitted Spring priorities and a lifecycle student without preferences. | Ranked preferences and update time appear when supplied. A student without preferences can still have a draft. |
| 59 | Compare Salma Fathy (undeclared, semester 3), Omar (semester 5 on probation), Yasmin Sami 61-19102 (semester 7, GPA 3.69), Hussein Elrayes (3.70), Dalia Mounir (semester 11) and Rima (unrecorded GPA). | The standard limits are 34, 30, 28 and 24 by semester band. At 3.70 probation applies and the allowance is 75 percent rounded up. Rima’s transcript supports her three-failure reason. |
| 60 | As Rania select a Spring bachelor project for Yasmin with two failed non-English courses. Try the other season in the same year. Compare Rima, undeclared Salma and Dalia’s settled companions. | The single-year selection works for Yasmin. Three failures, incomplete English or missing major block eligibility. Companion rules allow up to two core and two permitted humanities. |
| 61 | Inspect Nour’s failed MATH 301 and approved DE 303 removal. Compare Karim Mostafa’s unattended history with Youssef Kamal’s recovered CSEN 301. | Latest unresolved failures and unattended courses appear. Passing a repeat and an approved term removal take courses off the candidate list. |
| 62 | As Rania create a Spring draft for Yasmin before the bachelor exercise. Reopen it. | A single editable draft exists for that student and term. The student cannot view it until marked ready. |
| 63 | Open Hana Wael 64-19008 in Spring. Select offered mandatory DE 202 before adding an optional course. Compare missing CPS 402. | Mandatory selections consume the available budget first. The builder distinguishes a mandatory course with no offering. |
| 64 | As Rania request a restricted-pair review for Rima’s CSEN 501 and CSEN 503. Try the 157-hour and second-makeup reasons. Compare Karim’s approved >157-hour case and Nour’s two failures. | Rima has exactly 157 hours and three unresolved failures. Both automatic exceptions are refused. The restricted pair can be submitted for Coordinator judgment. |
| 65 | As Tarek list mandatory removals. | Nour’s Pending second makeup, Approved DE 303 and Rejected first makeup appear. |
| 66 | Search for Nour’s ID, MATH 301, Rania or Rania’s email. | Matches are tied to the relevant student, course or requesting advisor. |
| 67 | Filter removal requests by Rania, status and submission dates. | Pending, Approved and Rejected can be separated. A nonmatching range returns no rows. |
| 68 | Open Nour’s Pending MATH 301 from a filtered list. | The detail shows the selected student, course, reason, note and decision state. |
| 69 | Approve Nour’s Pending removal and recheck her mandatory list and draft. On another copy reject it with a note. | Approval removes the obligation and unapplied draft selection. Rejection leaves it mandatory. A second decision is refused. |
| 70 | Open Amr Gamal 64-19013’s eligible courses in Spring, then Salma Fathy’s. Compare terms and published state. | Amr can choose COMM 401. Completed courses, missing prerequisites, mismatched cohorts and unpublished offerings are excluded. Salma has no declared major. |
| 71 | Add COMM 401 to Amr’s empty Spring draft. Try adding it again or resubmitting with a stale version. | Credits and selection update once. Duplicate or stale writes are refused. |
| 72 | Remove the course from Amr’s draft before assigning groups. Repeat after assigning groups on a replica set. | The course disappears and all its occupied seats are released. A mandatory selection has different removal rules. |
| 73 | Compare Tarek Mansour 64-19011 with Laila Samir 64-19012. Both have the same heavy draft. | The approved but unpaid hours do not raise Tarek’s usable limit. Laila’s deferral raises hers. Selected, allowed, extra and remaining hours explain the difference. |
| 74 | Add a course to Amr’s empty draft, save it without completing its groups, leave and reopen. | Selections persist across visits. The incomplete draft stays private to staff. |
| 75 | Inspect Spring COMM 401 on an editable draft. | The groups show linked lecture, tutorial or lab, sessions and remaining capacity. Lab 2 overlaps Lecture 1 and Lab 3 is full. |
| 76 | After row 71 assign Lecture 1, Tutorial 1 and Lab 1 to Amr on a replica set. For a last-seat race, give Amr and Nadine Tutorial 4, then assign both to its paired Lab 4. | Only one student gets the final lab seat. A refused assignment leaves both schedule and counts intact. |
| 77 | With Lab 1 assigned, try switching Amr to Tutorial 2. Remove Lab 1, then try the tutorial switch again. | The paired-number rule blocks the first switch. The valid switch releases the old seat and takes the new one. |
| 78 | Remove an assigned group from Amr while keeping the course selected. Reload the schedule and offering. | The course remains on the draft, the group disappears and its seat is released once. |
| 79 | Validate Spring cases A–H under Rania. Start with Mostafa 64-19001, Hana 64-19008 and Nadine 64-19010. | The cases cover missing mandatory courses, required groups, an occupied lab, the base allowance before payment, activated deferred hours, empty drafts and advisory notes. |
| 80 | Mark Rana Samy 64-19002’s valid Spring draft ready. Compare invalid Mostafa and note-only Dalia Hesham 64-19014. | A valid or note-only schedule becomes visible to its student. Blocking issues keep the draft private. |
| 81 | Process Youssef Nabil 64-19003. Compare Mai 64-19004, Karim Wahba 64-19005, Fady 64-19015 and Reem 64-19016. | Processing succeeds for Youssef. The others exercise a pending slot change, unpaid choice, outstanding approval and an omitted mandatory course. A processed student can download but cannot submit a new change. |
| 82 | Reopen Omar Fathy 64-19006’s processed schedule, first with an empty reason and then a reason. Compare Salma Adel 64-19007 and Ziad Fouad 64-19017. | A reason is required. Reopening hides the schedule. History preserves reopening and subsequent processing versions. |

## Extra hours, payments and financial records

| Req | Start and action | Expected result and cases to compare |
| --- | --- | --- |
| 83 | As Rania compare Nour, probation student Omar, Sara Nabil with an Accepted plan, and Dalia Mounir with a Submitted plan. Select new and repeated courses. | Omar cannot receive an increase. Nour’s maximum is 33, Sara’s 34 and Dalia’s 27. New hours are EGP 800 each and repeated hours EGP 1,000. |
| 84 | As Tarek open Abdelrahman’s Pending request for CSEN 401 and MNGT 601, then compare Nour’s single-course requests. | Abdelrahman’s repeated and new course lines cost EGP 4,000 and EGP 1,600. The request total is EGP 5,600. Both decisions and settlements retain their history. |
| 85 | Search extra-hours requests for 64-11872 and then an unknown ID. | Nour’s requests appear for her ID. The other search returns no rows. |
| 86 | Combine advisor, decision, settlement option and status. Compare Pay Now, Next Installment and Awaiting Payment Choice. | Matching payments and deferrals are distinguishable from decisions awaiting the student. |
| 87 | Approve Nour’s Winter Pending CPS 402, inspect her draft and ask her to choose payment. On a fresh copy reject it with a note. | Approval records the price and makes the request payable. Activation requires a successful settlement. Rejection and its reason appear to the student. |
| 88 | As Karim Mostafa (karim.mostafa@student.guc.edu.eg) open approved CSEN 401. Compare Nour’s repeated PHYSp 301. | Karim sees four new hours at EGP 800, total EGP 3,200. Nour’s two repeated hours cost EGP 2,000. |
| 89 | Compare Nour, Abdelrahman and Karim’s wallets. Open Karim’s refund before row 91. | Each refund or payment references a real request, with date and resulting balance. Karim starts at EGP 3,200. Nour’s refund and debit net to zero. |
| 90 | As Karim open his unsettled approval and inspect Pay Now and Next Installment. Leave before confirming and reopen. | The request remains Awaiting Payment Choice. Use separate copies for the two settlement choices. |
| 91 | Pay Karim’s EGP 3,200 from his wallet. Compare an insufficient wallet using Nour’s failed request, then try the simulated gateway. | Karim’s balance reaches exactly zero, with one debit, one receipt and course activation. Insufficient funds cannot partially pay. The isolated gateway supports success, decline and cancellation. |
| 92 | On a fresh copy defer Karim’s approval. Inspect his Spring draft, wallet and financial history. | One outstanding next-installment charge activates the course immediately. His EGP 3,200 wallet balance stays intact. |
| 93 | As Nour retry the failed AS 102 or cancelled CHEMt 102 payment. Also open and cancel the pending CHEMp 102 checkout. | The student can start another attempt after failure or cancellation. Earlier attempts remain in payment history. |
| 94 | As Nour open a paid PHYSp 301 receipt and CSEN 605 deferral confirmation. Download each. | The receipt shows payment method and reference. The deferral shows installment, amount due and date. Compare a failed attempt with no paid receipt. |
| 95 | As Rania inspect Nour’s request history for approval, settlement, failed attempt, deferral, refund and cancellation. | Request and financial detail agree on the current state and retain their dated history. |
| 96 | As Rania withdraw Nour’s Winter Pending CPS 402, then try her approved PHYSp 301. | Only the pending request can be withdrawn. A settled charge uses the reversal flow. |
| 97 | As Nour open My payments. Compare Karim’s history before and after payment. | Student history contains only their own attempts and charges, with settlement option and status. |
| 98 | As Mona and Tarek open Financial records. | Payments and deferred charges show student, request, amount, reference, date, method and status. |
| 99 | Copy a real request ID, PAY reference and DEF reference from Financial records. Search for each, then for the student ID. | Each exact reference leads back to the correct charge. A student search may return several records. |
| 100 | Use a narrow date range, settlement option and status. Compare Nour’s recent failed payment with her older refund. | The results distinguish date, option and status. A range outside the seeded history returns none. |
| 101 | From the filtered results open an individual paid record and a deferral for the same student. | Reference, cost, settlement status and installment or payment method agree with the student’s view. |
| 102 | Refund Nour’s pending paid reversal. Separately cancel Ahmed Makhlouf 58-18103’s pending unpaid deferral. Repeat each decision. | Refund credits once. Cancelling Ahmed’s deferral removes the installment charge without crediting his wallet. Revoked hours and unapplied additions are removed, with reversal history retained. |

## Graduation, notifications and exports

| Req | Start and action | Expected result and cases to compare |
| --- | --- | --- |
| 103 | As Rania start a plan for a student without one, such as Yasmin. Compare Kareem Fawzy 58-18203’s complete draft with Sherif’s unfinished draft for Tamer Adel 58-10654. | The editor exposes remaining courses and upcoming terms. Wrong season, prerequisite order, unplaced courses and limits produce validation issues. |
| 104 | Edit Sherif’s draft for Tamer. Compare Rania’s Submitted plan for Dalia. | Draft changes persist. A submitted plan is read-only. |
| 105 | Delete Tamer’s draft as Sherif on a disposable copy. Try deleting Dalia’s Submitted plan as Rania. | Only the editable private draft can be deleted. |
| 106 | Save Tamer’s draft with CSEN 605 unplaced. Compare Sherif, another advisor, Coordinator and student. Also inspect Abdelrahman’s handed-off draft as Rania. | The unfinished draft can be resumed by its advisor. The student and Coordinator cannot see it. After reassignment, the new assigned advisor can continue the private draft. |
| 107 | As Rania submit Kareem’s complete draft. As Sherif try submitting Tamer’s incomplete one. Compare Sara’s plan with an approved exit exam. | Kareem’s submission becomes read-only and enters the Coordinator queue. Tamer’s identifies unplaced CSEN 605. The approved exit-exam course can be the sole exception. |
| 108 | As Sherif start a new request for Hussein’s single failed CSEN 503 after his earlier rejection. Compare Tamer with two failures, Salma with no unresolved failures and an existing pending request. | Only an eligible single course with a placement explanation can be submitted. Duplicate pending requests are refused. |
| 109 | As Tarek approve Mahmoud Reda’s Pending CSEN 605 exam. On a separate copy reject it with a response. | Approval covers the course in his plan. After rejection it must be placed in a valid term. |
| 110 | Compare Rania’s graduation-plan list with Tarek’s. | Tarek sees submitted and decided plans. Private drafts stay scoped to their advisor. |
| 111 | As Tarek filter by Submitted, advisor and dates. Use Dalia under Rania and Ahmed Makhlouf under Dina. | Filters separate both submissions and exclude private drafts. |
| 112 | Search by Dalia’s ID 58-18204, Rania’s name and her email. | Each search returns matching plans visible to the signed-in reviewer. |
| 113 | Accept Dalia’s Submitted plan. On another copy reject Ahmed’s with a reason and reopen it as Dina. | Acceptance confirms completion within one year. Rejection returns the plan to a private editable draft and preserves the response. |
| 114 | Log in as Sara Nabil 58-18202 and view her Accepted plan. Compare Dalia before acceptance and Kareem after row 107 and acceptance. | A student sees their own plan once accepted. |
| 115 | Compare Mahmoud (Pending), Sara (Approved) and Kareem (Rejected) in their exit-exam views. | Each sees their own course, status and available Coordinator response. |
| 116 | As Mohamed Asser select his processed Winter schedule. Connect a test Google account, sync twice, then disconnect. Compare a review-ready student. | Authorized sync creates recurring Cairo-time events during teaching dates with course, group, room and instructor. Real consent and delivery require a configured provider. The calendar API suite exercises provider responses and access rules. |
| 117 | Compare Mohamed Asser’s swap inbox with Nour’s finance inbox, Omar Hassan’s schedule and slot-change inbox, and the graduation companions’ inboxes. Follow a notice to its underlying record. | Events go to the appropriate student. The full-seed test opens links under each recipient’s own session, including a schedule subsequently reopened and hidden. |
| 118 | Hussein has one probation semester at exactly 3.70. Record a subsequent Summer GPA of 3.70 using a test mail transport. Compare Youssef Kamal (already warned), Omar (third semester) and Hassan Tarek (missing Spring). | A second consecutive probation semester triggers one warning. The third semester does not repeat it. A missing Winter or Spring breaks the streak. |
| 119 | Inspect Rania’s inbox after assignment and Omar Hassan’s Winter request/withdrawal. Compare Khaled’s inbox for Hassan. | The assigned advisor receives the student-specific events and can open the corresponding work. |
| 120 | Compare active coordinators Tarek and Amira Saleh. Inspect a submitted plan, pending extra-hours or exit-exam request, mandatory removal and Ahmed’s pending reversal. | Both active coordinators receive the action notification. Inactive Wael receives none. |
| 121 | On a fresh seed open Spring reminders as Rania and Tarek. Use the reminder suite to advance the clock to the 3-day and 1-day boundaries and rerun the job. | The 7-day reminder is already present. Later reminders are due on their respective days. Repeated job runs cannot duplicate a claimed reminder. |
| 122 | As Tarek switch Pending work between Winter, Spring and past Spring. In past Spring search Rima 61-19101. | The term-specific rows and groups show swaps, requests, payment choices, deferral, drafts, review, processing and reopening. Rima shows Ready to Process after her deadline. All defined workflow statuses are present across the seed. |
| 123 | As Mona or Tarek compare Ziad Fouad 64-19017’s student-specific and global activity. Search for removed advisor Yasmine on Ahmed Samir. | The processed, reopened and reprocessed versions name the actor, time and reopening reason. Historical actions survive advisor removal. |
| 124 | Filter Schedule activity by Reopened and recent dates. Compare a range including Ziad’s earlier processing with a range outside it. | Action and date filters narrow the list and can return an empty result. |
| 125 | Search activity by 64-16702, Yasmine Nabil and yasmine.nabil@guc.edu.eg. | Each search finds the historical processing action by the removed advisor. |
| 126 | Export the Reopened filter from row 124. Compare student IDs, versions, reasons and dates with the filtered list. | The downloaded CSV contains the matching history, including matches across list pages. |
| 127 | Export Financial records filtered to Next Installment. Compare the references with the same list filter. | The CSV contains the matching deferred records and excludes Pay Now transactions. |
| 128 | As Mona upload the mixed-invalid sample first, then the valid sample. Repeat the valid import. | The invalid file reports line 3 and imports no rows. The valid file updates CSEN 102 and creates CSEN 981. Repeating it updates both without duplicates. [Valid CSV](demo-catalogue.csv) · [Mixed-invalid CSV](demo-catalogue-invalid.csv) |

## Running the checks

From `server/`, run `DOTENV_CONFIG_PATH=/dev/null npm test`. The [seed consistency suite](../server/test/notifications-seed.test.js) reconciles actual logins, notifications, transcripts, seats, requests, wallets and receipts. The [demo scenario suite](../server/test/demo-requirements-api.test.js) starts a one-node test replica set, seeds it and drives the documented boundary cases through HTTP. The feature-specific API and client suites cover additional permutations, including authorization, stale submissions, invalid input, provider failures and simultaneous actions.

For hands-on testing of bachelor selection, slot assignment, slot changes/removal in the draft builder, and deleting a course with assigned slots, use the repository’s [replica-set setup](../README.md). The current application requires MongoDB transactions for those writes. A standalone server can display the fixtures but returns 503 for those operations. A separate application check for requirement 27 fails on an edited plan. On a disposable copy, unpublish Kareem’s Summer CHEMt 102 offering and submit his draft. The submission succeeds because the graduation validator checks catalogue seasons and omits the term’s publication flag. The seeded complete, Submitted and Accepted plans all have published offerings.

Real mail delivery, Google consent, a hosted payment sandbox, browser printing and downloaded-file rendering require their respective external or browser environments.

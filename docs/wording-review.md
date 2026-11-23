# Wording review — proposed changes

Nothing here has been changed yet. Approve all, or list item numbers to skip or adjust
(for example "approve all except 14 and 52").

**Updated after merging the latest `staging` (22 Nov 2026).** Every item was re-checked against the
exact current text. What staging changed:
- **Reworded by staging:** items 3, 6 and 37 now show staging's new text (the templates page says
  "group" instead of "study group"). Item 80 is now a screen-reader label, not a visible heading.
- **Fixed or removed by staging:** item 50 (the "coming soon" graduation text was replaced by the
  real Graduation plans pages).
- **Grown by staging:** items 3, 79 and 93 also cover new pages and messages.
- **New:** section G (items 101–115) covers the pages staging added, and section H (items 116–122)
  the server messages it added.
- **Unchanged:** all other items still match the code word for word.

Scope: every user-visible string in `client/src` (pages, components, sidebar), plus the server error
messages the UI shows word for word. Status labels from the requirements (`Pay Now`,
`Next Installment`, `Ready for Student Review`, …) are **not** touched: AGENTS.md requires them exactly.

Main problems found:
- **Developer language shown to users**: "database fields", "metadata", "the server refuses…",
  "sandbox", "MongoDB replica set", "cohort", "lectureGroup".
- **"Slot" now means two things**: a GUC time slot (Slot 1–5) *and* a lecture/tutorial/lab group on
  the slot-change pages. Proposed: keep "slot" for times, use "group" for groups.
- **Inconsistent patterns**: empty states, pagination labels, button text, "…" vs "...", "(s)" plurals,
  and capital "Advisor/Coordinator" in some sentences but not others.

---

## A. Global consistency rules (applied everywhere they occur)

| # | Rule | Current examples | Proposed |
|---|---|---|---|
| 1 | Roles are lowercase inside sentences (capitalised only as labels, e.g. in a Role column) | "Your Advisor requests…", "The Coordinator will review it", "Ask the Administrator to add one" vs "your advisor" elsewhere | "your advisor", "the coordinator", "the administrator" (about 45 strings) |
| 2 | One ellipsis style | "Creating…", "Assigning…" (schedule-templates) vs "Saving..." everywhere else | "Creating...", "Assigning..." |
| 3 | Real plurals instead of "(s)" | "Assign 3 student(s) to Group 1 · Tutorial 8", "advising student(s)", "weekly session(s)", "teaching group(s)", and from staging "4 offering(s) copied to Winter 2026/2027 as drafts" | "Assign 3 students…", "4 offerings copied…", "1 student" / "2 students" etc. |
| 4 | Pagination buttons always say "page" | Catalogue: "Previous" / "Next" | "Previous page" / "Next page" (as on every other list) |
| 5 | Filtered empty state always the same | "No advising students found", "No matching courses" + "Try another search or clear the filters.", "No accounts found", "No matching offerings", "No matching students" + "…clear the combined filters." | "No <things> match these filters" + "Try a different search or clear the filters." |
| 6 | Unfiltered empty state always ends in "yet" | "No advisor history", "No academic terms", "No groups" (schedule templates), "No exit-exam requests", "No registered courses", "No remaining courses", "No alternative slots" | "No advisor history yet", "No academic terms yet", "No groups yet", "No exit-exam requests yet", "No registered courses yet", "No remaining courses", *(kept: it means "all done")*, "No other groups yet" |
| 7 | "GUC email" in search placeholders | "Name, student ID or email" (students, directory) | "Name, student ID or GUC email" |
| 8 | Page eyebrow = its sidebar section (AGENTS.md section 9) | "Your account" (profile, notifications), "Advising student" (preferences), "Advising" (my advisor), "Student workspace" / "Student record" (directory, student pages), "Academic record" (history, transcript) | "Workspace" for profile, notifications, directory and student pages; "Academic" for preferences, my advisor, academic history and transcript |

## B. Developer and internal language

| # | Where | Current | Proposed |
|---|---|---|---|
| 9 | Academic terms page, description | Dates use the database fields term start, term end, teaching start and teaching end. Deadlines stay open through the deadline day in Cairo. | Set each term's dates, teaching period and deadlines. A deadline stays open until the end of the deadline day, Cairo time. |
| 10 | Course catalogue, description | Courses already in the database, using the catalogue's CS and DMET majors. A course is offered in Winter or Spring, and may also be offered in Summer. | All courses for the CS and DMET majors. Each course is offered in Winter or Spring, and can also be offered in Summer. |
| 11 | Course form, description | The catalogue stores the computer-science major as CS. A course is offered in Winter or Spring, not both, and Summer can be added to either. | A course is offered in Winter or Spring, not both, and can also be offered in Summer. |
| 12 | Course form, major hint | CS is the computer-science major in this database. DMET is Digital Media Engineering. | CS is Computer Science. DMET is Digital Media Engineering and Technology. |
| 13 | Course form, hours hint | Leave all three at 0 when the sheet has no breakdown. | Leave all three at 0 if the course has no weekly breakdown. |
| 14 | Offering page button, form button, form title, success notice | Edit metadata / Save metadata / Edit offering metadata / Offering metadata saved. | Edit details / Save details / Edit offering details / Offering details saved. |
| 15 | Offering preview box heading | Course metadata | Course details |
| 16 | Offering overview note | Course and term are fixed. Add lecture, tutorial and lab groups on the Schedule. Editing does not automatically unpublish an offering; the server refuses changes that would break schedules. | The course and term can't be changed. Add lecture, tutorial and lab groups on the Schedule tab. Editing keeps the offering published, and changes that would break students' schedules are refused. |
| 17 | Unpublish dialog | The server refuses unpublishing when students, schedules or templates use these groups. | You can't unpublish while students, schedules or templates use these groups. |
| 18 | Delete-offering dialog | No assigned groups are removed. The server refuses the entire deletion if students, schedules or templates use the offering. | If any students, schedules or templates use this offering, nothing is deleted. |
| 19 | Publish confirmation (list page) | Students will see these offerings. The server validates all selected items before changing any. | Students will see these offerings. If any of them isn't ready, none are published. |
| 20 | Readiness box title + text | Publication readiness / The server checks readiness when you publish. Known missing information is listed below. | Ready to publish? / Everything is checked again when you publish. Anything missing is listed below. |
| 21 | Teaching-groups empty state | …Course-specific required components appear under publication readiness. | …The groups this course needs are listed under "Ready to publish?". |
| 22 | Teaching-groups note | Capacity is shown for each group, not summed across different teaching components. | Capacity is shown per group. |
| 23 | Offerings list, under term picker | Drafts are private until published. Changing the term clears row selection. | Students can't see a draft until you publish it. |
| 24 | Offerings list, selection note | Selection is cleared whenever the term, search or filters change. Publication never applies to unselected rows. | Changing the term, search or filters clears your selection. Only selected offerings are published or unpublished. |
| 25 | Offerings list, blocker heading | Selected draft blockers | Why some selected drafts can't be published |
| 26 | Offerings list, description | Build a term's teaching groups, then publish the exact offerings students should see. | Add each course's teaching groups for a term, then publish the offerings students should see. |
| 27 | New offering, description | Create a private draft with basic metadata. Add teaching groups after saving. | Create a draft that students can't see yet. Add its teaching groups after saving. |
| 28 | Edit offering, description | Update instructors and eligibility. Course, term and publication status remain unchanged. | Change the instructors and eligible groups. The course, term and published status stay the same. |
| 29 | Teaching-group form, description | `Tutorial` type is fixed for this form. Assigned counts are read-only; saves preserve publication status. | Set the group number, capacity and weekly sessions. Saving keeps the offering's published status. |
| 30 | Instructor picker, missing instructor | Unavailable instructor (64f1c2…) *(shows a database ID)* | Instructor no longer available |
| 31 | Eligible courses, save error | Save unconfirmed. The server may already have applied this change. Reload courses before making another change; the request will not be replayed. | We couldn't confirm that this change was saved. Reload the courses to check before making another change. |
| 32 | Eligible courses, hours note | Hour values are supplied by the server for this term. Standard hours exclude activated extra hours. Required extra hours are not an activated or usable allowance. | Standard hours don't include activated extra hours. Required extra hours can't be used until they're approved and settled. |
| 33 | Eligible courses, saved-draft hint | Use Back to student details to find Saved drafts and continue this student's exact term later. | To continue later, go back to the student's details and open Saved drafts. |
| 34 | Eligible courses, blocked list | The student record or existing selections prevent an eligible-course list. | Eligible courses can't be listed for this student right now. |
| 35 | Eligible courses, panel heading | Draft course addition | Add courses to the draft |
| 36 | Eligible courses, remove dialog | This removes its lecture/tutorial/lab slots and releases seats. | This removes its lecture, tutorial and lab groups from the draft and frees their seats. |
| 37 | Eligible courses page, description | Review selected and eligible courses and preview their weekly slot groups in any term; permitted course and slot changes save immediately in an existing Draft. | See the selected and eligible courses for any term, and preview their weekly groups. While advising is open, changes to the student's draft save straight away. |
| 38 | Eligible courses page, rules note | Eligibility uses published offerings in the selected season and the student's exact recorded major and semester cohort. No promotion to a future cohort is assumed. Closed advising deadlines do not hide this read-only list. | Only courses published for this term, for the student's current major and semester, are listed. The list stays visible after the advising deadline. |
| 39 | Eligible courses page, term hint | All academic terms are available for read-only review, including Summer. | You can view any term, including Summer. |
| 40 | Eligible courses page, load error | The server returned an invalid academic-term list. | The academic terms couldn't be loaded. Please try again. |
| 41 | Student directory, notes | Workflow information is read-only. Timestamps use Africa/Cairo. / Workflow reflects available schedule records only. Swap, request, approval, payment and reopening status data is not yet connected. | Workflow status is read-only. Times are Cairo time. / Workflow status currently comes from schedules only; swaps, requests, approvals, payments and reopening aren't included yet. |
| 42 | Student directory, no term | Source term unavailable / No source term is available. Workflow status and blocking step are not available. | No current term / Workflow status appears once an academic term exists. |
| 43 | Student directory, description | Search student ID, name or email and combine filters to find a student. | Search by student ID, name or GUC email, and narrow the list with filters. |
| 44 | Deactivate dialog (user accounts and student details) | Their next protected request will be blocked and they will be unable to log in. All academic, scheduling and audit history is retained. | They will be signed out and won't be able to log in until the account is activated again. All their academic, scheduling and history records are kept. |
| 45 | Unsaved-changes dialog (save in progress) | A save is in progress. Stay on this page until it finishes. Leaving or refreshing does not cancel a request already sent to the server. | Your changes are being saved. Please stay on this page until it finishes. |
| 46 | Login page footnote | Accounts are pre-provisioned. There is no sign-up. | Accounts are created by the university. There is no sign-up. |
| 47 | Access-denied page eyebrow | Permission boundary | Access denied |
| 48 | Test payment page title, eyebrow, back label | Sandbox payment gateway / This stands in for a third-party payment gateway. No card details are asked for or stored. | Test payment gateway / This test page stands in for a real payment provider. No card details are asked for or stored. |
| 49 | Payment option and gateway dialogs | You continue on the sandbox payment gateway… / The sandbox gateway approves… / rejects… | …test payment gateway… (3 strings) |
| ~~50~~ | ~~Sidebar "coming soon": Graduation plans~~ | *No longer applies: staging replaced this placeholder with the real Graduation plans pages.* | — |
| 51 | Sidebar "coming soon": Pending work | The coordinator workflow dashboard will show system-derived blocking steps and requests awaiting action. | See which students are blocked and which requests need your action. Coming soon. |
| 52 | Sidebar footer note (leftover scaffold text) | A foundation to build on / Your academic year, a little more organized. | GUC academic workspace / Your academic year, a little more organized. |
| 53 | Overview page, page-card text | Every page without its own text shows: "Academic records will be available when connected." (wrong for most pages, e.g. Slot-change requests, Wallet) | Use each page's own one-line description; fall back to "Open {page name}." |

## C. "Slot" vs "group" (slot-change pages)

"Slot" now means a time slot (Slot 1–5). Keep the feature name *Slot-change requests* (it comes from
the requirements), but say "group" for the lecture/tutorial/lab being changed.

| # | Where | Current | Proposed |
|---|---|---|---|
| 54 | Student page, description | Choose one assigned slot and add an optional preference note. An Advisor or Coordinator chooses the replacement slot. | Choose the lecture, tutorial or lab group you want changed, and add a note if you have a preference. Your advisor or the coordinator chooses the new group. |
| 55 | Student page, schedule hint | Select the assigned slot you want changed. | Select the group you want changed. |
| 56 | Staff list, column | Slot | Group |
| 57 | Staff detail, labels (5 places) | Original slot / Replacement slot / Assigned slots | Current group / New group / Assigned groups |
| 58 | Staff detail, description | Compare the original slot with the available alternatives, remaining seats and timetable clashes. | Compare the current group with other groups: their seats left and any timetable clashes. |
| 59 | Staff detail, section text | Original slot and alternatives / The original slot is the one the student asked to change. The replacement slot appears on the weekly schedule after you select an alternative. | Current group and alternatives / The current group is the one the student asked to change. Select another group to see it on the weekly schedule. |
| 60 | Staff detail, empty alternatives | No alternative slots / There are no other published slots for this component. | No other groups yet / There are no other published groups for this lecture, tutorial or lab. |
| 61 | Staff detail, approve hint | Choose a replacement slot with a seat and no timetable clash. | Choose a new group with a free seat and no timetable clash. |
| 62 | Staff detail, can't-approve notice | The schedule is no longer ready for review or the original slot is no longer assigned. You can reject this request, but cannot approve it. | The schedule is no longer ready for review, or the student no longer has this group. You can reject this request but not approve it. |
| 63 | Approve success | The request was approved and the student schedule was updated. | The request was approved and the student's schedule was updated. |

## D. Buttons (verb + noun, AGENTS.md section 9)

| # | Where | Current | Proposed |
|---|---|---|---|
| 64 | Advisor assignments, row and popup buttons | Assign / Reassign | Assign advisor / Reassign advisor |
| 65 | Course import | Import | Import courses |
| 66 | Settle extra hours | Continue | Continue to payment |
| 67 | My payments, row button | Settle | Choose payment |
| 68 | Eligible courses, row button | Remove | Remove course |
| 69 | User accounts, row button | Activate | Activate account |
| 70 | Error panel button | Retry | Try again |
| 71 | Bachelor project panel | Reload project | Reload bachelor project |
| 72 | Offering publish dialogs (detail and list) | Confirm publication / Confirm unpublish | Publish offering(s) / Unpublish offering(s) |

## E. Other clarity fixes

| # | Where | Current | Proposed |
|---|---|---|---|
| 73 | Forgot password, sent notice | If this email belongs to an eligible account, a reset code has been sent. Check your inbox. | If this email belongs to an active Diwan account, we've sent it a reset code. Check your inbox. |
| 74 | Forgot password, step 2 text | Enter the code and your new password together. Codes expire after 10 minutes; five incorrect attempts invalidate the code. | Enter the code from your email and choose a new password. The code expires after 10 minutes and stops working after 5 wrong tries. |
| 75 | Teaching-group form errors | Enter a positive whole group number. / Enter a whole capacity of at least 1. / Choose an existing parent lecture group. | Enter a group number of 1 or more. / Enter a whole-number capacity of at least 1. / Choose the lecture group these students attend. |
| 76 | Teaching-group form label | Parent lecture group (required/optional) / No parent lecture group | Lecture group (required/optional) / No lecture group *(matches "With Lecture group 1" and the pairing page)* |
| 77 | Scheduling preferences errors | Preferred groups must be positive integers. / must not contain duplicates. | Enter a group number of 1 or more. / This group is already in your list. |
| 78 | Scheduling preferences, priority hint | Categories with values are ranked from most to least important. | Put the preferences that matter most at the top. |
| 79 | Schedule templates and course-slots page, type label | Tut | Tutorial |
| 80 | Schedule templates, semester section label (read by screen readers) / no-terms text | Which semester / An administrator has to create a term first. | Choose a semester / Terms appear here once the administrator adds them. |
| 81 | Bachelor project, read-only notice | This term is read-only. Changes require an open advising period before student review. | You can change this term only while advising is open and before the schedule goes to the student. |
| 82 | Financial record, labels | Done by / Done on / Not yet | Completed by / Completed on / Not yet |
| 83 | Weekly schedule (staff), description | Student 64-12345. Current term, read-only. | Student 64-12345's schedule for the current term. View only. |
| 84 | Transcript, description | Winter, Spring, Summer and makeup results for one academic year. | Every Winter, Spring, Summer and makeup result for one study year, with semester and cumulative GPA. |
| 85 | Transcript, column | Numeric | Numeric grade |
| 86 | Advising schedule badge vs bachelor panel | "Not Started" vs "Not started" | "Not Started" (the requirement's status label) in both |
| 87 | Access-denied / planned page | …Return to your home page to continue. / …from your home page. | …Go back to the overview to continue. / …from the overview. |

## F. Server messages shown to users

| # | Current | Proposed |
|---|---|---|
| 88 | Invalid course offering data | Some offering details are invalid. Check the highlighted fields. |
| 89 | Tutorial group 2 needs a lectureGroup for this course | Tutorial group 2 needs a lecture group for this course. |
| 90 | Timetable clash detected | These times clash with other groups. See the details below. |
| 91 | Concurrent changes prevented rollback. Reload and review the slot / new slot / offering / selected offerings. (4 messages) | Someone else changed this at the same time. Reload the page and check it. |
| 92 | Offering dependencies changed while saving / Publication dependencies changed while saving | The offering changed while you were saving. Reload the page and try again. |
| 93 | Removing assigned slots requires a MongoDB replica set… / Assigned-slot removal requires a MongoDB transaction / …replica-set MongoDB deployment, and from staging: Bachelor-project changes require a MongoDB replica set. No selections were changed. / Group changes require a replica-set MongoDB deployment. No assignments were changed. / Strict seat changes require a MongoDB transaction (7 messages) | This change isn't available on this server yet, so nothing was changed. Ask the system administrator. |
| 94 | Failed to process course offering request | The offering couldn't be saved. Please try again. |
| 95 | Slot not found / This slot is in use, so it cannot be deleted yet | This group no longer exists. / Students or schedules use this group, so it can't be deleted. |
| 96 | Invalid id / Invalid user ID / Use a valid academic term ID | This link isn't valid. |
| 97 | Use a public student ID / …without query parameters | Enter a student ID like 64-12345. |
| 98 | isActive must be true or false / status must be one of: … / Invalid value for <field>. | Choose Active or Deactivated. / Choose a valid status. / One of the values isn't valid. |
| 99 | The course references could not be removed safely | The course couldn't be deleted. Please try again. |
| 100 | An assigned slot changed. Reload courses before removing again. | One of the student's groups changed. Reload the courses and try again. |

## G. Pages added by the latest staging

| # | Where | Current | Proposed |
|---|---|---|---|
| 101 | Course-slots page title, heading and eligible-courses link (same "slot" vs "group" issue as section C) | Course slots / Slots for CSEN 301 / Open slots for CSEN 301 | Course groups / Groups for CSEN 301 / Open groups for CSEN 301 |
| 102 | Course-slots page, save error and button | The slot change could not be confirmed. / The server may already have saved this change. Reload the slots before making another change. / Reload slots | We couldn't confirm this change was saved. / Reload the groups to check before making another change. / Reload groups |
| 103 | Course-slots page, read-only notice | Slot changes are read-only on this server: MongoDB must run as a replica set. | Groups can't be changed on this server yet. Ask the system administrator. |
| 104 | Course-slots page, help text (keyboard users can't "click") | Click a group on the calendar to see its seats, then assign, change or remove it… / Click a box on the calendar to see that group's seats and what you can do with it. | Select a group on the calendar to see its seats, then assign, change or remove it… / Select a group on the calendar to see its seats and what you can do with it. |
| 105 | Course-slots page, action buttons | Assign / Change / Remove | Assign group / Change group / Remove group |
| 106 | Course-slots page, lecture-group cell | Belongs to Lecture 1 / This is a lecture | With Lecture group 1 / This is a lecture group *(matches the offering and pairing pages)* |
| 107 | Swaps page, buttons | Add / Preview / Refresh | Add group / Preview group / Refresh requests |
| 108 | Swap requests table, button | Review / Reviewing | Review request / Reviewing request |
| 109 | Swap status, deadline hint | (open, the deadline day counts) | (open until the end of this day) |
| 110 | Schedule activity, reason column | No reason (not a reopening) | Not a reopening |
| 111 | Schedule activity page, description | View automatically recorded schedule processing and reopening actions. | Every schedule processing and reopening, recorded automatically. |
| 112 | Course offerings, copy button vs dialog | Duplicate offerings (button) / Copy offerings (dialog) | Copy offerings (both) |
| 113 | Course offerings, copy dialog | …are copied as unpublished drafts with full capacity. | …are copied as unpublished drafts, with all seats free. |
| 114 | Graduation plan, Coordinator returned note | The Coordinator returned this plan on … | The coordinator returned this plan on … *(rule 1)* |
| 115 | Google Calendar sync, wrong-permission message | Please allow Diwan to manage your calendar events to sync your schedule. | To sync your schedule, allow Diwan to manage your calendar events. |

## H. Server messages added by the latest staging

| # | Current | Proposed |
|---|---|---|
| 116 | Fix the blocking validation issues first | Fix the issues listed under Validation and processing first. |
| 117 | The template is not valid | This template has problems. Fix them before saving it. |
| 118 | The group definition changed. Reload and confirm its current details. | This group was changed by someone else. Reload the page to see the latest details. |
| 119 | You are not currently authorized to edit advising schedules | You're no longer in the advising system, so you can't change schedules. |
| 120 | `The schedule cannot be processed yet: <reasons>` / `Only a draft can be marked ready; this schedule is <status>` | The schedule can't be processed yet: <reasons>. / Only a draft can be marked ready. This schedule is <status>. |
| 121 | Please allow Diwan to manage your calendar events to sync your schedule *(server copy of item 115)* | To sync your schedule, allow Diwan to manage your calendar events. |
| 122 | Messages end with and without a full stop (e.g. "The swap deadline has passed", "The advising period is closed" and "The advising period is closed." both exist) | Every message shown to users ends with a full stop. *(Applies to new messages and to the messages in items 88–100 and 116–121.)* |

Not included: grade standings (`Excellent`, `Very Good`, …) and status labels, which follow the
GUC regulations and the requirements word for word.

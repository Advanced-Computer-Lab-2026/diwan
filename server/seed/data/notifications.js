// Sample in-app notifications (reqs 5, 117-121): at least one of every MESSAGES event, for every role,
// so the Notifications page can be checked without triggering each action first. The wording comes
// from utils/notification-messages.js (`event` + `input`), so it always matches what the app sends.
// userEmail must match a user in users.js; daysAgo keeps the dates recent; `link` is the page it opens.
const omar = { fullName: 'Omar Hassan', studentId: '64-10234' };
const nour = { fullName: 'Nour Adel', studentId: '64-11872' };
const youssef = { fullName: 'Youssef Kamal', studentId: '61-10561' };
const laila = { fullName: 'Laila Ibrahim', studentId: '64-14421' };
const karim = { fullName: 'Karim Mostafa', studentId: '61-13390' };
const rania = { fullName: 'Rania Fouad' };
const sherif = { fullName: 'Sherif Galal' };
const dina = { fullName: 'Dina Mansour' };
const spring = { season: 'Spring', academicYear: '2026/2027' };
const group = (tutorialGroup) => ({ major: 'CS', semester: 5, lectureGroup: 1, tutorialGroup });

export const notifications = [
  // Normal students (req 117)
  { userEmail: 'ziad.hesham@student.guc.edu.eg', event: 'swapRequestOpened', input: {}, link: '/swaps', isRead: true, daysAgo: 9 },
  { userEmail: 'malak.ayman@student.guc.edu.eg', event: 'swapIntoYourGroupOpened', input: {}, link: '/swaps', isRead: false, daysAgo: 9 },
  { userEmail: 'ziad.hesham@student.guc.edu.eg', event: 'swapCompleted', input: { newGroup: group(5) }, link: '/schedule', isRead: false, daysAgo: 6 },
  { userEmail: 'ali.mahmoud@student.guc.edu.eg', event: 'swapExpired', input: {}, link: '/swaps', isRead: false, daysAgo: 3 },
  { userEmail: 'ali.mahmoud@student.guc.edu.eg', event: 'studyGroupAssigned', input: { group: { major: 'CS', semester: 3, lectureGroup: 1, tutorialGroup: 2 } }, link: '/schedule', isRead: true, daysAgo: 20 },
  { userEmail: 'malak.ayman@student.guc.edu.eg', event: 'studyGroupAssigned', input: { group: group(4), fromGroup: 'Group 1 · Tutorial 5' }, link: '/schedule', isRead: false, daysAgo: 12 },

  // Advising students (reqs 117, 118)
  { userEmail: 'nour.adel@student.guc.edu.eg', event: 'scheduleReadyForReview', input: {}, link: '/schedule', isRead: false, daysAgo: 2 },
  { userEmail: 'nour.adel@student.guc.edu.eg', event: 'slotChangeDecided', input: { decision: 'Approved', courseCode: 'CSEN 501', replacement: 'Tutorial group 7' }, link: '/slot-change-requests', isRead: false, daysAgo: 1 },
  { userEmail: 'nour.adel@student.guc.edu.eg', event: 'slotChangeDecided', input: { decision: 'Rejected', courseCode: 'DMET 501', responseNote: 'That group is full.' }, link: '/slot-change-requests', isRead: true, daysAgo: 4 },
  { userEmail: 'nour.adel@student.guc.edu.eg', event: 'slotChangeWithdrawnByStudent', input: { courseCode: 'CSEN 503' }, link: '/slot-change-requests', isRead: true, daysAgo: 5 },
  { userEmail: 'omar.hassan@student.guc.edu.eg', event: 'scheduleProcessed', input: {}, link: '/schedule', isRead: false, daysAgo: 1 },
  { userEmail: 'omar.hassan@student.guc.edu.eg', event: 'scheduleReopened', input: { reason: 'A lab moved to a clashing time' }, link: '/schedule', isRead: true, daysAgo: 8 },
  { userEmail: 'omar.hassan@student.guc.edu.eg', event: 'extraHoursDecided', input: { decision: 'Approved', hours: 4, total: 3200 }, link: '/my-extra-hours-requests', isRead: false, daysAgo: 3 },
  { userEmail: 'omar.hassan@student.guc.edu.eg', event: 'extraHoursDecided', input: { decision: 'Rejected', hours: 6, responseNote: 'Probation students cannot take extra hours.' }, link: '/my-extra-hours-requests', isRead: true, daysAgo: 15 },
  { userEmail: 'omar.hassan@student.guc.edu.eg', event: 'paymentSucceeded', input: { amount: 3200, method: 'wallet' }, link: '/my-payments', isRead: false, daysAgo: 2 },
  { userEmail: 'omar.hassan@student.guc.edu.eg', event: 'paymentFailed', input: { amount: 3200 }, link: '/my-payments', isRead: true, daysAgo: 2 },
  { userEmail: 'laila.ibrahim@student.guc.edu.eg', event: 'deferredChargeConfirmed', input: { amount: 1600, installment: 'the Spring 2026/2027 installment' }, link: '/my-payments', isRead: false, daysAgo: 4 },
  { userEmail: 'laila.ibrahim@student.guc.edu.eg', event: 'deferredChargeCancelled', input: { amount: 800 }, link: '/my-payments', isRead: true, daysAgo: 10 },
  { userEmail: 'laila.ibrahim@student.guc.edu.eg', event: 'refundIssued', input: { amount: 2400 }, link: '/wallet', isRead: false, daysAgo: 7 },
  { userEmail: 'laila.ibrahim@student.guc.edu.eg', event: 'graduationPlanReturned', input: {}, link: null, isRead: true, daysAgo: 11 },
  { userEmail: 'youssef.kamal@student.guc.edu.eg', event: 'graduationPlanAccepted', input: {}, link: '/my-graduation-plan', isRead: false, daysAgo: 5 },
  { userEmail: 'youssef.kamal@student.guc.edu.eg', event: 'exitExamDecided', input: { decision: 'Approved', courseCode: 'MATH 401' }, link: '/my-exit-exam-requests', isRead: false, daysAgo: 6 },
  { userEmail: 'youssef.kamal@student.guc.edu.eg', event: 'exitExamDecided', input: { decision: 'Rejected', courseCode: 'PHYS 401', responseNote: 'The course has a lab.' }, link: '/my-exit-exam-requests', isRead: true, daysAgo: 14 },
  {
    userEmail: 'youssef.kamal@student.guc.edu.eg', event: 'probationWarning', link: '/academic-history/61-10561', isRead: false, daysAgo: 30,
    input: { previous: { season: 'Spring', academicYear: '2025/2026', gpa: 3.8 }, current: { season: 'Summer', academicYear: '2025/2026', gpa: 3.9 } },
  },

  // Advisors (reqs 119, 121)
  { userEmail: 'rania.fouad@guc.edu.eg', event: 'advisorAssigned', input: { student: nour }, link: '/students/64-11872', isRead: true, daysAgo: 25 },
  { userEmail: 'rania.fouad@guc.edu.eg', event: 'slotChangeSubmitted', input: { student: nour, courseCode: 'CSEN 501' }, link: '/slot-change-requests', isRead: false, daysAgo: 1 },
  { userEmail: 'rania.fouad@guc.edu.eg', event: 'slotChangeWithdrawn', input: { student: nour, courseCode: 'CSEN 503' }, link: '/students/64-11872', isRead: true, daysAgo: 5 },
  { userEmail: 'rania.fouad@guc.edu.eg', event: 'studentPaidForAdvisor', input: { student: omar, amount: 3200, method: 'wallet' }, link: '/students/64-10234', isRead: false, daysAgo: 2 },
  { userEmail: 'dina.mansour@guc.edu.eg', event: 'studentDeferredForAdvisor', input: { student: laila, amount: 1600, installment: 'the Spring 2026/2027 installment' }, link: '/students/64-14421', isRead: false, daysAgo: 4 },
  { userEmail: 'dina.mansour@guc.edu.eg', event: 'graduationPlanDecided', input: { student: laila, decision: 'Rejected', responseNote: 'Move CSEN 603 to Summer.' }, link: '/graduation-plans', isRead: false, daysAgo: 11 },
  { userEmail: 'sherif.galal@guc.edu.eg', event: 'graduationPlanDecided', input: { student: youssef, decision: 'Accepted' }, link: '/graduation-plans', isRead: true, daysAgo: 5 },
  {
    userEmail: 'sherif.galal@guc.edu.eg', event: 'advisingDeadlineForAdvisor', link: '/students?advisor=me', isRead: false, daysAgo: 0,
    input: { term: spring, days: 3, deadlineInDays: 3, students: [youssef, { fullName: 'Salma Fathy', studentId: '67-12045' }] },
  },

  // Coordinators (reqs 120, 121)
  { userEmail: 'tarek.hosny@guc.edu.eg', event: 'graduationPlanSubmitted', input: { student: karim, advisor: dina }, link: '/graduation-plans', isRead: false, daysAgo: 2 },
  { userEmail: 'tarek.hosny@guc.edu.eg', event: 'exitExamRequested', input: { student: youssef, advisor: sherif, courseCode: 'MATH 401' }, link: '/exit-exam-requests', isRead: false, daysAgo: 3 },
  { userEmail: 'tarek.hosny@guc.edu.eg', event: 'mandatoryRemovalRequested', input: { student: nour, advisor: rania, courseCode: 'PHYS 101' }, link: '/mandatory-course-removals', isRead: true, daysAgo: 6 },
  { userEmail: 'tarek.hosny@guc.edu.eg', event: 'extraHoursRequested', input: { student: omar, advisor: rania, hours: 4 }, link: '/extra-hours-requests', isRead: false, daysAgo: 4 },
  { userEmail: 'tarek.hosny@guc.edu.eg', event: 'financialReversalRequested', input: { student: laila, kind: 'refund', amount: 2400 }, link: '/financial-records', isRead: true, daysAgo: 8 },
  { userEmail: 'tarek.hosny@guc.edu.eg', event: 'financialReversalRequested', input: { student: laila, kind: 'cancellation', amount: 800 }, link: '/financial-records', isRead: true, daysAgo: 10 },
  {
    userEmail: 'tarek.hosny@guc.edu.eg', event: 'advisingDeadlineForCoordinator', link: '/students?studentType=Advising', isRead: false, daysAgo: 0,
    input: { term: spring, days: 3, deadlineInDays: 3, openCount: 15, unassignedCount: 2 },
  },
  { userEmail: 'amira.saleh@guc.edu.eg', event: 'extraHoursRequested', input: { student: omar, advisor: rania, hours: 4 }, link: '/extra-hours-requests', isRead: false, daysAgo: 4 },

  // Administrator: no notification event targets admins yet, so a plain sample keeps the page from being empty
  { userEmail: 'mona.abdelrahman@guc.edu.eg', message: 'Welcome to Diwan. Course offerings for the Winter term are ready to publish.', link: '/course-offerings', isRead: false, daysAgo: 20 },
];

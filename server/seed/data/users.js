// Seed users. Every account gets the same password, set in seed.js.
//
// Primary demos (password = SEED_PASSWORD): Mona (admin), Tarek (coordinator), Rania (advisor),
// Nour Adel 64-11872 (advising student), Mohamed Asser 64-18105 (normal student).
// Companions: Omar (probation + Ready schedule), Sara Nabil 58-18202 (Accepted graduation plan),
// Abdelrahman (payments + returned plan), Ali 67-10112 (no group), lifecycle 64-190xx.
// Guide: docs/demo-accounts.md

export const admin = {
  fullName: 'Mona Abdelrahman',
  email: 'mona.abdelrahman@guc.edu.eg',
};

export const coordinator = {
  fullName: 'Tarek Hosny',
  email: 'tarek.hosny@guc.edu.eg',
};

// Req 120: requests that need action go to every active coordinator, so a second one shows that and
// a deactivated one shows who is skipped
export const otherCoordinators = [
  { fullName: 'Amira Saleh', email: 'amira.saleh@guc.edu.eg', isActive: true },
  { fullName: 'Wael Sobhy', email: 'wael.sobhy@guc.edu.eg', isActive: false },
];

// Heba was never added (req 11). Yasmine was added then removed (reqs 12-14): she can log in but
// cannot act, and her former student is flagged for reassignment.
export const advisors = [
  { fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg', inAdvisingSystem: true },
  { fullName: 'Sherif Galal', email: 'sherif.galal@guc.edu.eg', inAdvisingSystem: true },
  { fullName: 'Dina Mansour', email: 'dina.mansour@guc.edu.eg', inAdvisingSystem: true },
  { fullName: 'Khaled Zaki', email: 'khaled.zaki@guc.edu.eg', inAdvisingSystem: true },
  { fullName: 'Heba Lotfy', email: 'heba.lotfy@guc.edu.eg', inAdvisingSystem: false },
  { fullName: 'Yasmine Nabil', email: 'yasmine.nabil@guc.edu.eg', inAdvisingSystem: false, wasRemoved: true },
];

// Evaluation DB: 10 advising students
// gpa >= 3.7 means Probation, so those students have the 'probation' reason
// advisorEmail: null = not assigned yet, to test req 14
export const advisingStudents = [
  { fullName: 'Omar Hassan', email: 'omar.hassan@student.guc.edu.eg', studentId: '64-10234', major: 'CS', currentSemester: 5, gpa: 3.85, advisingReasons: ['probation'], advisorEmail: 'rania.fouad@guc.edu.eg', isActive: true },
  { fullName: 'Nour Adel', email: 'nour.adel@student.guc.edu.eg', studentId: '64-11872', major: 'DMET', currentSemester: 5, gpa: 2.4, advisingReasons: ['failedCourses'], advisorEmail: 'rania.fouad@guc.edu.eg', isActive: true },
  { fullName: 'Youssef Kamal', email: 'youssef.kamal@student.guc.edu.eg', studentId: '61-10561', major: 'CS', currentSemester: 7, gpa: 3.9, advisingReasons: ['probation', 'failedCourses'], advisorEmail: 'sherif.galal@guc.edu.eg', isActive: true },
  { fullName: 'Salma Fathy', email: 'salma.fathy@student.guc.edu.eg', studentId: '67-12045', major: null, currentSemester: 3, gpa: 2.1, advisingReasons: ['undeclaredMajor'], advisorEmail: 'sherif.galal@guc.edu.eg', isActive: true },
  { fullName: 'Karim Mostafa', email: 'karim.mostafa@student.guc.edu.eg', studentId: '61-13390', major: 'DMET', currentSemester: 7, gpa: 2.9, advisingReasons: ['unattendedCourses'], advisorEmail: 'dina.mansour@guc.edu.eg', isActive: true },
  { fullName: 'Laila Ibrahim', email: 'laila.ibrahim@student.guc.edu.eg', studentId: '64-14421', major: 'CS', currentSemester: 6, gpa: 1.9, advisingReasons: ['transfer'], advisorEmail: 'dina.mansour@guc.edu.eg', isActive: true },
  { fullName: 'Hassan Tarek', email: 'hassan.tarek@student.guc.edu.eg', studentId: '58-10987', major: 'CS', currentSemester: 11, gpa: 3.75, advisingReasons: ['probation'], advisorEmail: 'khaled.zaki@guc.edu.eg', isActive: true },
  { fullName: 'Mariam Sherif', email: 'mariam.sherif@student.guc.edu.eg', studentId: '67-15563', major: 'DMET', currentSemester: 4, gpa: 2.6, advisingReasons: ['failedCourses', 'unattendedCourses'], advisorEmail: 'khaled.zaki@guc.edu.eg', isActive: false },
  // Was Yasmine's student; her removal left him flagged for reassignment (reqs 12, 14)
  { fullName: 'Ahmed Samir', email: 'ahmed.samir@student.guc.edu.eg', studentId: '64-16702', major: 'DMET', currentSemester: 6, gpa: 3.2, advisingReasons: ['transfer'], advisorEmail: null, previousAdvisorEmail: 'yasmine.nabil@guc.edu.eg', advisorRemoved: true, isActive: true },
  { fullName: 'Farida Nabil', email: 'farida.nabil@student.guc.edu.eg', studentId: '61-17834', major: 'CS', currentSemester: 8, gpa: 2.3, advisingReasons: ['unattendedCourses'], advisorEmail: null, isActive: false },
  // Team members' real GUC inboxes, so emailed features (e.g. the req 2 reset code) can be demoed live
  // Reassigned from Dina to Rania; his returned graduation draft still has Dina as createdBy (reqs 14, 106)
  { fullName: 'Abdelrahman Wasfy', email: 'abdelrahman.wasfy@student.guc.edu.eg', studentId: '58-18101', major: 'CS', currentSemester: 7, gpa: 2.3, advisingReasons: ['failedCourses'], advisorEmail: 'rania.fouad@guc.edu.eg', previousAdvisorEmail: 'dina.mansour@guc.edu.eg', isActive: true },
  { fullName: 'Hussein Elrayes', email: 'hussein.elrayes@student.guc.edu.eg', studentId: '61-18102', major: 'DMET', currentSemester: 6, gpa: 3.70, advisingReasons: ['probation'], advisorEmail: 'sherif.galal@guc.edu.eg', isActive: true },
  { fullName: 'Ahmed Makhlouf', email: 'ahmed.ahmedmakhlouf@student.guc.edu.eg', studentId: '58-18103', major: 'CS', currentSemester: 11, gpa: 2.0, advisingReasons: ['unattendedCourses'], advisorEmail: 'dina.mansour@guc.edu.eg', isActive: true },
  { fullName: 'Bassel Abouyoussef', email: 'bassel.abouyoussef@student.guc.edu.eg', studentId: '64-18104', major: 'DMET', currentSemester: 4, gpa: 2.8, advisingReasons: ['transfer'], advisorEmail: null, isActive: true },
  // Req 108 exit-exam demo: with Youssef, Salma and Hussein, every case is under one Advisor (Sherif Galal)
  { fullName: 'Yara Mostafa', email: 'yara.mostafa@student.guc.edu.eg', studentId: '58-10321', major: 'CS', currentSemester: 9, gpa: 2.2, advisingReasons: ['failedCourses'], advisorEmail: 'sherif.galal@guc.edu.eg', isActive: true },
  { fullName: 'Tamer Adel', email: 'tamer.adel@student.guc.edu.eg', studentId: '58-10654', major: 'CS', currentSemester: 9, gpa: 2.6, advisingReasons: ['failedCourses'], advisorEmail: 'sherif.galal@guc.edu.eg', isActive: true },
  { fullName: 'Nada Hamed', email: 'nada.hamed@student.guc.edu.eg', studentId: '58-10765', major: 'CS', currentSemester: 9, gpa: 2.4, advisingReasons: ['failedCourses'], advisorEmail: 'sherif.galal@guc.edu.eg', isActive: true },
  { fullName: 'Rima Amin', email: 'rima.amin@student.guc.edu.eg', studentId: '61-19101', major: 'CS', currentSemester: 7, gpa: null, advisingReasons: ['failedCourses'], advisorEmail: 'rania.fouad@guc.edu.eg', isActive: true },
  { fullName: 'Yasmin Sami', email: 'yasmin.sami@student.guc.edu.eg', studentId: '61-19102', major: 'CS', currentSemester: 7, gpa: 3.69, advisingReasons: ['failedCourses'], advisorEmail: 'rania.fouad@guc.edu.eg', isActive: true },
  // Rania Fouad's semester-11 showcase (reqs 103-115): exit exams and graduation plans that pass Accept
  { fullName: 'Mahmoud Reda', email: 'mahmoud.reda@student.guc.edu.eg', studentId: '58-18201', major: 'CS', currentSemester: 11, gpa: 2.4, advisingReasons: ['failedCourses'], advisorEmail: 'rania.fouad@guc.edu.eg', isActive: true },
  { fullName: 'Sara Nabil', email: 'sara.nabil@student.guc.edu.eg', studentId: '58-18202', major: 'CS', currentSemester: 11, gpa: 2.4, advisingReasons: ['failedCourses'], advisorEmail: 'rania.fouad@guc.edu.eg', isActive: true },
  { fullName: 'Kareem Fawzy', email: 'kareem.fawzy@student.guc.edu.eg', studentId: '58-18203', major: 'CS', currentSemester: 11, gpa: 2.3, advisingReasons: ['failedCourses'], advisorEmail: 'rania.fouad@guc.edu.eg', isActive: true },
  { fullName: 'Dalia Mounir', email: 'dalia.mounir@student.guc.edu.eg', studentId: '58-18204', major: 'CS', currentSemester: 11, gpa: 2.1, advisingReasons: ['transfer'], advisorEmail: 'rania.fouad@guc.edu.eg', isActive: true },
];

// 10 normal students, for reqs 30-34 (templates, schedules, swaps)
// Pairs in the same major + semester so swaps (req 34) have someone to swap with
export const normalStudents = [
  { fullName: 'Ali Mahmoud', email: 'ali.mahmoud@student.guc.edu.eg', studentId: '67-10112', major: 'CS', currentSemester: 3, gpa: 1.7, completedHours: 56, isActive: true },
  { fullName: 'Jana Ehab', email: 'jana.ehab@student.guc.edu.eg', studentId: '67-10845', major: 'CS', currentSemester: 3, gpa: 2.0, completedHours: 56, isActive: true },
  { fullName: 'Mohamed Wael', email: 'mohamed.wael@student.guc.edu.eg', studentId: '67-11376', major: 'DMET', currentSemester: 3, gpa: 1.5, completedHours: 56, isActive: true },
  { fullName: 'Hana Yasser', email: 'hana.yasser@student.guc.edu.eg', studentId: '67-11903', major: 'DMET', currentSemester: 3, gpa: 2.3, completedHours: 56, isActive: true },
  { fullName: 'Ziad Hesham', email: 'ziad.hesham@student.guc.edu.eg', studentId: '64-10458', major: 'CS', currentSemester: 5, gpa: 1.3, completedHours: 110, isActive: true },
  { fullName: 'Malak Ayman', email: 'malak.ayman@student.guc.edu.eg', studentId: '64-10972', major: 'CS', currentSemester: 5, gpa: 2.7, completedHours: 110, isActive: true },
  { fullName: 'Adam Reda', email: 'adam.reda@student.guc.edu.eg', studentId: '64-11524', major: 'DMET', currentSemester: 5, gpa: 1.9, completedHours: 110, isActive: true },
  { fullName: 'Lina Essam', email: 'lina.essam@student.guc.edu.eg', studentId: '64-12087', major: 'DMET', currentSemester: 5, gpa: 2.2, completedHours: 110, isActive: true },
  { fullName: 'Seif Amr', email: 'seif.amr@student.guc.edu.eg', studentId: '61-12650', major: 'CS', currentSemester: 7, gpa: 2.5, completedHours: 154, isActive: true },
  { fullName: 'Habiba Nader', email: 'habiba.nader@student.guc.edu.eg', studentId: '61-13218', major: 'CS', currentSemester: 7, gpa: 1.8, completedHours: 154, isActive: false },
  // Team members' real GUC inboxes, in swap pairs like the accounts above
  { fullName: 'Mohamed Asser', email: 'mohamed.mohamedasser@student.guc.edu.eg', studentId: '64-18105', major: 'CS', currentSemester: 5, gpa: 1.7, completedHours: 110, isActive: true },
  { fullName: 'Omar Elsawaf', email: 'omar.elsawaf@student.guc.edu.eg', studentId: '64-18106', major: 'CS', currentSemester: 5, gpa: 1.6, completedHours: 110, isActive: true },
  { fullName: 'Mohammad Haggag', email: 'mohammad.haggag@student.guc.edu.eg', studentId: '64-18107', major: 'DMET', currentSemester: 5, gpa: 2.2, completedHours: 110, isActive: true },
  { fullName: 'Marawan Mohamed', email: 'marawan.mohamed@student.guc.edu.eg', studentId: '64-18108', major: 'DMET', currentSemester: 5, gpa: 2.5, completedHours: 110, isActive: true },
];
import User from '../models/user-model.js';
import Session from '../models/session-model.js';
import PasswordReset from '../models/password-reset-model.js';
import env from '../config/env.js';
import { ROLES, STUDENT_TYPES, ACADEMIC_STANDINGS } from '../config/constants.js';

const { ADMIN, COORDINATOR, ADVISOR, STUDENT } = ROLES;
const { NORMAL, ADVISING } = STUDENT_TYPES;
const { GOOD, PROBATION } = ACADEMIC_STANDINGS;

const staff = [
  { fullName: 'Mona Hassan', email: 'mona.hassan@guc.edu.eg', role: ADMIN },
  { fullName: 'Karim Fawzy', email: 'karim.fawzy@guc.edu.eg', role: ADMIN, isActive: false },
  { fullName: 'Hoda Mansour', email: 'hoda.mansour@guc.edu.eg', role: COORDINATOR },
  { fullName: 'Tarek Samir', email: 'tarek.samir@guc.edu.eg', role: COORDINATOR },
  // Advisors already added to the advising system.
  { fullName: 'Ahmed Zaki', email: 'ahmed.zaki@guc.edu.eg', role: ADVISOR, isAdvisingMember: true },
  { fullName: 'Nour El-Sayed', email: 'nour.elsayed@guc.edu.eg', role: ADVISOR, isAdvisingMember: true },
  { fullName: 'Yasmine Adel', email: 'yasmine.adel@guc.edu.eg', role: ADVISOR, isAdvisingMember: true },
  // Advisors not yet added, so the Coordinator can add them (Req 11).
  { fullName: 'Omar Khaled', email: 'omar.khaled@guc.edu.eg', role: ADVISOR },
  { fullName: 'Laila Farouk', email: 'laila.farouk@guc.edu.eg', role: ADVISOR },
  { fullName: 'Sherif Nabil', email: 'sherif.nabil@guc.edu.eg', role: ADVISOR, isAdvisingMember: true, isActive: false },
];

// `advisor` is the email of the assigned advisor, resolved to an id below.
const students = [
  // Normal students
  { fullName: 'Salma Wael', email: 'salma.wael@student.guc.edu.eg', student: { studentId: '61-12210', studentType: NORMAL, major: 'CSEN', currentSemester: 3, gpa: 1.3, completedHours: 64 } },
  { fullName: 'Ali Mostafa', email: 'ali.mostafa@student.guc.edu.eg', student: { studentId: '61-12398', studentType: NORMAL, major: 'DMET', currentSemester: 3, gpa: 2.4, completedHours: 64 } },
  { fullName: 'Mariam Ashraf', email: 'mariam.ashraf@student.guc.edu.eg', student: { studentId: '58-11201', studentType: NORMAL, major: 'CSEN', currentSemester: 5, gpa: 1.8, completedHours: 128 } },
  { fullName: 'Youssef Hany', email: 'youssef.hany@student.guc.edu.eg', student: { studentId: '58-11345', studentType: NORMAL, major: 'DMET', currentSemester: 5, gpa: 2.1, completedHours: 128 } },
  { fullName: 'Hana Sherif', email: 'hana.sherif@student.guc.edu.eg', student: { studentId: '55-14410', studentType: NORMAL, major: 'CSEN', currentSemester: 7, gpa: 1.9, completedHours: 188 } },
  { fullName: 'Khaled Samy', email: 'khaled.samy@student.guc.edu.eg', isActive: false, student: { studentId: '58-11999', studentType: NORMAL, major: 'CSEN', currentSemester: 5, gpa: 2.7, completedHours: 128 } },
  // Advising students (GUC scale: GPA 3.70 or above means probation)
  { fullName: 'Mohamed Reda', email: 'mohamed.reda@student.guc.edu.eg', advisor: 'ahmed.zaki@guc.edu.eg', student: { studentId: '55-13021', studentType: ADVISING, major: 'CSEN', currentSemester: 7, gpa: 3.85, academicStanding: PROBATION, completedHours: 160 } },
  { fullName: 'Farida Kamal', email: 'farida.kamal@student.guc.edu.eg', advisor: 'nour.elsayed@guc.edu.eg', student: { studentId: '58-11702', studentType: ADVISING, major: 'DMET', currentSemester: 5, gpa: 3.72, academicStanding: PROBATION, completedHours: 104 } },
  { fullName: 'Ziad Emad', email: 'ziad.emad@student.guc.edu.eg', advisor: 'ahmed.zaki@guc.edu.eg', student: { studentId: '52-10915', studentType: ADVISING, major: 'CSEN', currentSemester: 9, gpa: 2.6, completedHours: 226 } },
  { fullName: 'Omar Tamer', email: 'omar.tamer@student.guc.edu.eg', advisor: 'yasmine.adel@guc.edu.eg', student: { studentId: '49-11188', studentType: ADVISING, major: 'CSEN', currentSemester: 10, gpa: 2.2, completedHours: 250 } },
  { fullName: 'Nada Hesham', email: 'nada.hesham@student.guc.edu.eg', student: { studentId: '61-12876', studentType: ADVISING, major: 'DMET', currentSemester: 3, gpa: 2.9, completedHours: 52 } },
  // Team members' real GUC inboxes, so emailed features (e.g. password reset codes) can be demoed live.
  { fullName: 'Abdelrahman Wasfy', email: 'abdelrahman.wasfy@student.guc.edu.eg', advisor: 'ahmed.zaki@guc.edu.eg', student: { studentId: '55-15101', studentType: ADVISING, major: 'CSEN', currentSemester: 7, gpa: 2.3, completedHours: 176 } },
  { fullName: 'Hussein Elrayes', email: 'hussein.elrayes@student.guc.edu.eg', advisor: 'nour.elsayed@guc.edu.eg', student: { studentId: '58-15102', studentType: ADVISING, major: 'DMET', currentSemester: 6, gpa: 3.75, academicStanding: PROBATION, completedHours: 130 } },
  { fullName: 'Ahmed Makhlouf', email: 'ahmed.ahmedmakhlouf@student.guc.edu.eg', advisor: 'yasmine.adel@guc.edu.eg', student: { studentId: '52-15103', studentType: ADVISING, major: 'CSEN', currentSemester: 9, gpa: 2.0, completedHours: 230 } },
  { fullName: 'Bassel Abouyoussef', email: 'bassel.abouyoussef@student.guc.edu.eg', student: { studentId: '61-15104', studentType: ADVISING, major: 'DMET', currentSemester: 4, gpa: 2.8, completedHours: 80 } },
  { fullName: 'Mohamed Asser', email: 'mohamed.mohamedasser@student.guc.edu.eg', student: { studentId: '58-15105', studentType: NORMAL, major: 'CSEN', currentSemester: 5, gpa: 1.7, completedHours: 128 } },
  { fullName: 'Mohammad Haggag', email: 'mohammad.haggag@student.guc.edu.eg', student: { studentId: '58-15106', studentType: NORMAL, major: 'DMET', currentSemester: 5, gpa: 2.2, completedHours: 128 } },
  { fullName: 'Omar Elsawaf', email: 'omar.elsawaf@student.guc.edu.eg', student: { studentId: '55-15107', studentType: NORMAL, major: 'CSEN', currentSemester: 7, gpa: 1.6, completedHours: 188 } },
  { fullName: 'Marawan Mohamed', email: 'marawan.mohamed@student.guc.edu.eg', student: { studentId: '61-15108', studentType: NORMAL, major: 'DMET', currentSemester: 3, gpa: 2.5, completedHours: 64 } },
];

export default async function seedUsers() {
  await PasswordReset.deleteMany({});
  await Session.deleteMany({});
  await User.deleteMany({});

  const password = env.SEED_DEFAULT_PASSWORD;

  // create() runs the save hooks, so passwords are hashed (insertMany would skip them).
  const staffUsers = await User.create(staff.map((user) => ({ ...user, password })));
  const idByEmail = new Map(staffUsers.map((user) => [user.email, user._id]));

  const studentUsers = await User.create(
    students.map(({ advisor, ...user }) => ({
      ...user,
      password,
      role: STUDENT,
      student: { ...user.student, assignedAdvisor: advisor ? idByEmail.get(advisor) : null },
    })),
  );

  const all = [...staffUsers, ...studentUsers];
  console.log(`Seeded ${all.length} users (password for all: ${password})`);
  console.table(
    all.map((user) => ({
      email: user.email,
      role: user.role,
      type: user.student?.studentType ?? '',
      active: user.isActive,
      advisingMember: user.role === ADVISOR ? user.isAdvisingMember : '',
    })),
  );
}

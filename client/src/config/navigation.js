import { Bell, BookOpen, BriefcaseBusiness, CalendarDays, CalendarRange, CircleUserRound, CreditCard, Files, GraduationCap, LayoutDashboard, ListChecks, SlidersHorizontal, UserRoundCheck, UsersRound, Wallet } from 'lucide-react';

const studentRoles = ['normal-student', 'advising-student'];
const academicStaff = ['advisor', 'coordinator'];

export const plannedModules = [
  { id: 'schedule', title: 'Weekly schedule', icon: CalendarDays, roles: [...studentRoles, ...academicStaff, 'administrator'], description: 'Published schedules, course slots and days off will be connected here by the scheduling team.' },
  { id: 'swaps', title: 'Schedule swaps', icon: ListChecks, roles: ['normal-student'], description: 'Eligible group schedules and whole-schedule swap requests belong to the scheduling module.' },
  { id: 'requests', title: 'Advising requests', icon: ListChecks, roles: ['advising-student', ...academicStaff], description: 'Slot changes and advising approval flows will be implemented by their assigned owners.' },
  { id: 'finance', title: 'Extra hours & wallet', icon: CreditCard, roles: ['advising-student', 'coordinator', 'administrator'], description: 'Extra-hours requests, wallet transactions and payment settlement will be connected here.' },
  { id: 'graduation', title: 'Graduation plans', icon: GraduationCap, roles: ['advising-student', ...academicStaff], description: 'Private draft plans, coordinator decisions and accepted student plans will be added by the graduation-planning team.' },
  { id: 'workflow', title: 'Pending work', icon: LayoutDashboard, roles: ['coordinator'], description: 'The coordinator workflow dashboard will show system-derived blocking steps and requests awaiting action.' },
  { id: 'offerings', title: 'Course offerings', icon: Files, roles: ['administrator'], description: 'Term offerings, lecture/tutorial/lab slots, and publication controls will be connected here.' },
];

// The sidebar prints a heading whenever the section changes, so each section is
// listed here once, in the order it should appear.
const SECTION_ORDER = ['Workspace', 'Academic', 'Advising system', 'Scheduling', 'Administration', 'Planned modules'];

export function getNavigation(user) {
  const navigation = [
    { to: '/', title: 'Overview', icon: LayoutDashboard, section: 'Workspace' },
    { to: '/profile', title: 'My profile', icon: CircleUserRound, section: 'Workspace' },
    { to: '/notifications', title: 'Notifications', icon: Bell, section: 'Workspace' },
  ];
  if ([...academicStaff, 'administrator'].includes(user.role)) {
    navigation.push({ to: '/students', title: user.role === 'advisor' ? 'Advising students' : 'Students', icon: UsersRound, section: 'Workspace' });
  }
  if (user.role === 'advising-student') {
    navigation.push(
      { to: `/academic-history/${user.studentId}`, title: 'Academic history', icon: BookOpen, section: 'Academic' },
      { to: '/my-advisor', title: 'My advisor', icon: UserRoundCheck, section: 'Academic' },
      { to: '/scheduling-preferences', title: 'Scheduling preferences', icon: SlidersHorizontal, section: 'Academic' },
      { to: '/wallet', title: 'My wallet', icon: Wallet, section: 'Academic' },
    );
  }
  if (user.role === 'coordinator') {
    navigation.push(
      { to: '/advisors', title: 'Advisors', icon: BriefcaseBusiness, section: 'Advising system' },
      { to: '/advisor-assignments', title: 'Advisor assignments', icon: UserRoundCheck, section: 'Advising system' },
      { to: '/schedule-templates', title: 'Schedule templates', icon: CalendarRange, section: 'Scheduling' },
    );
  }
  if (user.role === 'administrator') {
    navigation.push(
      { to: '/terms', title: 'Academic terms', icon: CalendarDays, section: 'Administration' },
      { to: '/catalogue', title: 'Course catalogue', icon: BookOpen, section: 'Administration' },
      { to: '/user-accounts', title: 'User accounts', icon: UsersRound, section: 'Administration' },
    );
  }
  navigation.push(...plannedModules.filter((module) => module.roles.includes(user.role)).map((module) => ({ ...module, to: `/modules/${module.id}`, section: 'Planned modules', planned: true })));
  return navigation.sort((a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section));
}

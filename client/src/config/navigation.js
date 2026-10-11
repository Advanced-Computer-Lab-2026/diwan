
import { Bell, BookOpen, BriefcaseBusiness, CalendarDays, CalendarRange, CircleUserRound, CreditCard, Files, GraduationCap, LayoutDashboard, ListChecks, SlidersHorizontal, UserRoundCheck, UsersRound, Wallet } from 'lucide-react';
import { canManageCourseOfferings } from '../services/access.js';

const studentRoles = ['normal-student', 'advising-student'];
const academicStaff = ['advisor', 'coordinator'];

export const plannedModules = [
  { id: 'schedule', title: 'Weekly schedule', icon: CalendarDays, roles: [...studentRoles, ...academicStaff, 'administrator'], description: 'Published schedules, course slots and days off will be connected here by the scheduling team.' },
  { id: 'swaps', title: 'Schedule swaps', icon: ListChecks, roles: ['normal-student'], description: 'Eligible group schedules and whole-schedule swap requests belong to the scheduling module.' },
  { id: 'requests', title: 'Advising requests', icon: ListChecks, roles: ['advising-student', ...academicStaff], description: 'Slot changes and advising approval flows will be implemented by their assigned owners.' },
  { id: 'finance', title: 'Extra hours & wallet', icon: CreditCard, roles: ['advising-student', 'coordinator', 'administrator'], description: 'Extra-hours requests, wallet transactions and payment settlement will be connected here.' },
  { id: 'graduation', title: 'Graduation plans', icon: GraduationCap, roles: ['advising-student', ...academicStaff], description: 'Private draft plans, coordinator decisions and accepted student plans will be added by the graduation-planning team.' },
  { id: 'workflow', title: 'Pending work', icon: LayoutDashboard, roles: ['coordinator'], description: 'The coordinator workflow dashboard will show system-derived blocking steps and requests awaiting action.' },
  { id: 'catalogue', title: 'Course catalogue', icon: BookOpen, roles: ['administrator'], description: 'Catalogue management and CSV import will be implemented by the administration team.' },
  { id: 'terms', title: 'Academic terms', icon: CalendarDays, roles: ['administrator'], description: 'Term dates, teaching periods and registration deadlines will be managed here.' },
];

export function getNavigation(user) {
  const navigation = [
    { to: '/', title: 'Overview', icon: LayoutDashboard, section: 'Workspace' },
    { to: '/profile', title: 'My profile', icon: CircleUserRound, section: 'Workspace' },
    { to: '/notifications', title: 'Notifications', icon: Bell, section: 'Workspace' },
  ];
  if (user.role === 'advising-student') navigation.push({ to: `/academic-history/${user.studentId}`, title: 'Academic history', icon: BookOpen, section: 'Academic' });
  if (user.role === 'advising-student') navigation.push({ to: '/my-advisor', title: 'My advisor', icon: UserRoundCheck, section: 'Academic' });
  if (user.role === 'administrator') navigation.push({ to: '/user-accounts', title: 'User accounts', icon: UsersRound, section: 'Administration' });
  if (canManageCourseOfferings(user)) navigation.push({ to: '/course-offerings', title: 'Course offerings', icon: Files, section: 'Administration' });
  if (user.role === 'coordinator') {
    navigation.push(
      { to: '/advisors', title: 'Advisors', icon: BriefcaseBusiness, section: 'Advising system' },
      { to: '/advisor-assignments', title: 'Advisor assignments', icon: UserRoundCheck, section: 'Advising system' },
    );
  }
  if (user.role === 'coordinator') navigation.push({ to: '/schedule-templates', title: 'Schedule templates', icon: CalendarRange, section: 'Scheduling' });
  if (user.role === 'advising-student') navigation.push({ to: '/wallet', title: 'My wallet', icon: Wallet, section: 'Academic' });
  if (user.role === 'advising-student') navigation.push({ to: '/scheduling-preferences', title: 'Scheduling preferences', icon: SlidersHorizontal, section: 'Academic' });
  if ([...academicStaff, 'administrator'].includes(user.role)) navigation.push({ to: '/students', title: user.role === 'advisor' ? 'Advising students' : 'Students', icon: UsersRound, section: 'Workspace' });
  
  navigation.push(...plannedModules.filter((module) => module.roles.includes(user.role)).map((module) => ({ ...module, to: `/modules/${module.id}`, section: 'Planned modules', planned: true })));
  return navigation;
}

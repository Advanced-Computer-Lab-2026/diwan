import { Calculator, Clock, Contact, Star, ArrowLeftRight, BookOpen, BriefcaseBusiness, CalendarDays, CalendarRange, CalendarCheck, CalendarClock, CreditCard, Files, GraduationCap, LayoutDashboard, ListChecks, Shuffle, SlidersHorizontal, UserRoundCheck, UsersRound, Wallet } from 'lucide-react';

const academicStaff = ['advisor', 'coordinator'];

export const plannedModules = [];

// The sidebar prints a heading whenever the section changes, so each section is
// listed here once, in the order it should appear.
const SECTION_ORDER = ['Workspace', 'Academic', 'Advising system', 'Scheduling', 'Requests', 'Finance', 'Graduation', 'Administration', 'Planned modules'];

export function getNavigation(user) {
  const navigation = [
    { to: '/', title: 'Overview', icon: LayoutDashboard, section: 'Workspace' },
  ];
  navigation.push({ to: '/schedule', title: 'Weekly schedule', icon: CalendarDays, section: 'Workspace' });
  if ([...academicStaff, 'administrator'].includes(user.role)) {
    navigation.push({ to: '/students', title: user.role === 'advisor' ? 'Advising students' : 'Students', icon: UsersRound, section: 'Workspace' });
  }
  if (academicStaff.includes(user.role)) {
    navigation.push({ to: '/slot-change-requests', title: 'Slot-change requests', icon: ListChecks, section: 'Requests' });
  }
  if (user.role === 'advising-student') {
    navigation.push(
      { to: `/academic-history/${user.studentId}`, title: 'Academic history', icon: BookOpen, section: 'Academic' },
      { to: '/scheduling-preferences', title: 'Scheduling preferences', icon: SlidersHorizontal, section: 'Academic' },
      { to: '/wallet', title: 'My wallet', icon: Wallet, section: 'Finance' },
    );
    navigation.push({ to: '/my-requests', title: 'My requests', icon: ListChecks, section: 'Requests' });
  }
  if (user.role === 'normal-student') {
    navigation.push({ to: '/swaps', title: 'Schedule swaps', icon: ArrowLeftRight, section: 'Scheduling' });
  }
  if (user.role === 'coordinator') {
    navigation.push(
      { to: '/advisors', title: 'Advisors', icon: BriefcaseBusiness, section: 'Advising system' },
      { to: '/advisor-assignments', title: 'Advisor assignments', icon: UserRoundCheck, section: 'Advising system' },
      { to: '/schedule-templates', title: 'Schedule templates', icon: CalendarRange, section: 'Scheduling' },
      { to: '/mandatory-course-removals', title: 'Mandatory-course removals', icon: ListChecks, section: 'Requests' },
      { to: '/schedule-activity', title: 'Schedule activity', icon: CalendarCheck, section: 'Scheduling' },
      { to: '/workflow-dashboard', title: 'Pending work', icon: LayoutDashboard, section: 'Workspace' },
      { to: '/lecture-pairings', title: 'Lecture pairing', icon: CalendarRange, section: 'Scheduling' },
      { to: '/major-change-requests', title: 'Major-change requests', icon: Shuffle, section: 'Requests' },
    );
  }
  if (user.role === 'administrator') {
    navigation.push(
      { to: '/terms', title: 'Academic terms', icon: CalendarDays, section: 'Administration' },
      { to: '/catalogue', title: 'Course catalogue', icon: BookOpen, section: 'Administration' },
      { to: '/course-offerings', title: 'Course offerings', icon: Files, section: 'Administration' },
      { to: '/user-accounts', title: 'User accounts', icon: UsersRound, section: 'Administration' },
      { to: '/schedule-activity', title: 'Schedule activity', icon: CalendarCheck, section: 'Scheduling' },
      { to: '/lecture-pairings', title: 'Lecture pairing', icon: CalendarRange, section: 'Scheduling' },
      { to: '/instructors', title: 'Instructors', icon: Contact, section: 'Administration' },
    );
  }
  if (academicStaff.includes(user.role)) {
    navigation.push({ to: '/extra-hours-requests', title: 'Extra-hours requests', icon: Clock, section: 'Requests' });
  }
  if (user.role === 'advising-student') {
    navigation.push({ to: '/my-graduation-plan', title: 'My graduation plan', icon: GraduationCap, section: 'Graduation' });
  }
  if (user.role === 'coordinator') {
    navigation.push({ to: '/exit-exam-requests', title: 'Exit-exam requests', icon: GraduationCap, section: 'Graduation' });
    navigation.push({ to: '/graduation-plans', title: 'Graduation plans', icon: GraduationCap, section: 'Graduation' });
    navigation.push({ to: '/advising-feedback', title: 'Advising feedback', icon: Star, section: 'Advising system' });
  }
  if (user.role === 'advisor') {
    navigation.push({ to: '/graduation-plans', title: 'Graduation plans', icon: GraduationCap, section: 'Graduation' });
    navigation.push({ to: '/office-hours', title: 'Office hours', icon: CalendarClock, section: 'Advising system' });
    navigation.push({ to: '/received-advising-feedback', title: 'My feedback', icon: Star, section: 'Advising system' });
  }
  if (user.role === 'advising-student') {
    navigation.push({ to: '/my-payments', title: 'My payments', icon: CreditCard, section: 'Finance' });
    navigation.push({ to: '/my-office-hours', title: 'Office hours', icon: CalendarClock, section: 'Advising system' });
    navigation.push({ to: '/my-advising-feedback', title: 'Rate my advising', icon: Star, section: 'Advising system' });
  }
  if (['coordinator', 'administrator'].includes(user.role)) {
    navigation.push({ to: '/financial-records', title: 'Financial records', icon: Files, section: 'Finance' });
  }
  if (['normal-student', 'advising-student'].includes(user.role)) {
    navigation.push({ to: '/gpa-calculator', title: 'GPA calculator', icon: Calculator, section: 'Academic' });
    navigation.push({ to: '/my-major-change-requests', title: 'Change major', icon: Shuffle, section: 'Academic' });
    navigation.push({ to: '/my-instructors', title: 'My instructors', icon: Contact, section: 'Academic' });
  }
  navigation.push(...plannedModules.filter((module) => module.roles.includes(user.role)).map((module) => ({ ...module, to: `/modules/${module.id}`, section: 'Planned modules', planned: true })));
  return navigation.sort((a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section));
}

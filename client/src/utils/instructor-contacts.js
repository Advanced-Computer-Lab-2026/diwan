// Sprint 3: everyone who teaches the student this term, built from the weekly-schedule response.
// One entry per person, with every course group they teach the student.

const ROLE_ORDER = ['Lecturer', 'Course instructor', 'TA'];

export function contactsFromSchedule(courses = []) {
  const people = new Map();
  for (const course of courses) {
    for (const group of course.groups ?? []) {
      for (const person of group.staff ?? []) {
        // `role` is per group; a person keeps every role they have across groups
        const { role, ...details } = person;
        if (!people.has(person.id)) people.set(person.id, { ...details, roles: [], teaches: [] });
        const entry = people.get(person.id);
        if (!entry.roles.includes(role)) entry.roles.push(role);
        entry.teaches.push({ code: course.code, name: course.name, type: group.type, groupNumber: group.groupNumber });
      }
    }
  }
  const firstRole = (entry) => Math.min(...entry.roles.map((role) => ROLE_ORDER.indexOf(role)));
  return [...people.values()]
    .map((entry) => ({ ...entry, roles: [...entry.roles].sort((a, b) => ROLE_ORDER.indexOf(a) - ROLE_ORDER.indexOf(b)) }))
    .sort((a, b) => firstRole(a) - firstRole(b) || a.fullName.localeCompare(b.fullName));
}

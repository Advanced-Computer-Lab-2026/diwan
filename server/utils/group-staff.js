// Sprint 3: who teaches one lecture, tutorial or lab group, with their contact details.
// Plain values only, so the rule is easy to test.

export const STAFF_ROLES = { lecturer: 'Lecturer', ta: 'TA', course: 'Course instructor' };

// A lecture group is taught by a lecturer; a tutorial or lab group by a TA
export const groupRole = (type) => (type === 'Lecture' ? STAFF_ROLES.lecturer : STAFF_ROLES.ta);

// Only populated instructors carry contact details; bare ids are skipped
const populated = (instructors) => (instructors ?? []).filter((instructor) => instructor && typeof instructor === 'object' && instructor.fullName);

const staffDto = (instructor, role) => ({
  id: String(instructor._id),
  fullName: instructor.fullName,
  email: instructor.email ?? null,
  office: instructor.office || null,
  role,
});

// The group's own teachers when the Administrator set them; otherwise the offering's instructors,
// who teach the whole course
export function groupStaff({ type, instructorIds }, offeringInstructors) {
  const own = populated(instructorIds);
  if (own.length > 0) return own.map((instructor) => staffDto(instructor, groupRole(type)));
  return populated(offeringInstructors).map((instructor) => staffDto(instructor, STAFF_ROLES.course));
}

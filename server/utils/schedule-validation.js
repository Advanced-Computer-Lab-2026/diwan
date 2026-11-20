import { findSessionClash } from './slot-clash.js';

// Req 79: the validation categories, in the order the Advisor reads them
export const VALIDATION_CATEGORIES = [
  'Mandatory course',
  'Missing slot',
  'Prerequisite',
  'Unpublished offering',
  'Clash',
  'Capacity',
  'Credit hours',
];

const COMPONENTS = [
  { type: 'Lecture', hours: 'lectureHours' },
  { type: 'Tutorial', hours: 'tutorialHours' },
  { type: 'Lab', hours: 'labHours' },
];

const idOf = (value) => String(value?._id ?? value?.id ?? value);
const slotLabel = (slot, code) => `${code ?? 'Unknown course'} ${slot.type} ${slot.groupNumber}`;

// Req 79: every validation issue of an advising draft. Plain values only (no models), so it is tested on its own.
//   courseIds, slots: what the draft holds; slots carry offeringId, type, groupNumber, lectureGroup, sessions,
//     assignedCount and maxCapacity
//   courses: the catalogue entries of the selected courses (code, creditHours, lecture/tutorial/labHours, prerequisites)
//   offerings: the term's offerings of the selected and assigned courses ({ id, courseId, isPublished })
//   offeredSlotTypes: offering id -> the slot types that offering has (Lecture, Tutorial, Lab)
//   passedCourseIds: courses the student has passed; codeOf: course id -> code, for prerequisite messages
//   mandatory: the student's mandatory courses ({ course: { id, code }, isOffered })
//   allowance: allowed credit hours (null when unknown); activatedExtraHours: paid or deferred extra hours
// Returns [{ category, message, blocking }]. Blocking issues stop Ready for Student Review and processing.
export function validateAdvisingSchedule({
  courseIds, slots, courses, offerings, offeredSlotTypes, passedCourseIds, codeOf, mandatory, allowance, activatedExtraHours = 0,
}) {
  const issues = [];
  const add = (category, message, blocking = true) => issues.push({ category, message, blocking });
  const selected = new Set(courseIds.map(idOf));
  const courseById = new Map(courses.map((course) => [idOf(course), course]));
  const offeringByCourse = new Map(offerings.map((offering) => [idOf(offering.courseId), offering]));
  const offeringById = new Map(offerings.map((offering) => [idOf(offering), offering]));
  const passed = new Set([...passedCourseIds].map(idOf));
  const codeOfCourse = (id) => courseById.get(idOf(id))?.code ?? codeOf.get(idOf(id)) ?? 'Unknown course';
  const courseOfSlot = (slot) => offeringById.get(idOf(slot.offeringId))?.courseId;

  if (selected.size === 0) add('Missing slot', 'The draft has no courses yet');

  // Failed and unattended courses must be taken when offered, unless an approved removal applies (req 61, 69)
  for (const { course, isOffered } of mandatory) {
    if (selected.has(idOf(course.id))) continue;
    if (isOffered) add('Mandatory course', `${course.code} is a mandatory course and is offered this term, but it is not in the draft`);
    else add('Mandatory course', `${course.code} is a mandatory course but is not offered this term`, false);
  }

  for (const id of selected) {
    const course = courseById.get(id);
    const code = codeOfCourse(id);
    const offering = offeringByCourse.get(id);
    if (!offering) {
      add('Unpublished offering', `${code} has no offering in this term`);
      continue;
    }
    const missingPrerequisites = (course?.prerequisites ?? []).filter((prerequisite) => !passed.has(idOf(prerequisite)));
    if (missingPrerequisites.length) {
      add('Prerequisite', `${code} needs ${missingPrerequisites.map(codeOfCourse).join(', ')} passed first`);
    }
    // Its groups cannot be judged until the offering is published
    if (!offering.isPublished) {
      add('Unpublished offering', `${code} is not published for this term`);
      continue;
    }

    // Every component the course teaches needs one assigned group (req 80: "every required ... slot")
    const assigned = slots.filter((slot) => idOf(courseOfSlot(slot)) === id);
    for (const { type, hours } of COMPONENTS) {
      const needed = (course?.[hours] ?? 0) > 0 && (offeredSlotTypes.get(idOf(offering))?.has(type) ?? false);
      const count = assigned.filter((slot) => slot.type === type).length;
      if (needed && count === 0) add('Missing slot', `${code} has no ${type.toLowerCase()} group assigned`);
      if (count > 1) add('Missing slot', `${code} has ${count} ${type.toLowerCase()} groups assigned; keep only one`);
    }
    // A tutorial or lab belongs to one lecture group; it must be the lecture the student attends
    const lecture = assigned.find((slot) => slot.type === 'Lecture');
    for (const slot of assigned.filter((s) => s.type !== 'Lecture' && s.lectureGroup != null)) {
      if (lecture && lecture.groupNumber !== slot.lectureGroup) {
        add('Missing slot', `${slotLabel(slot, code)} belongs to Lecture ${slot.lectureGroup}, but Lecture ${lecture.groupNumber} is assigned`);
      }
    }
  }

  for (const slot of slots) {
    const offering = offeringById.get(idOf(slot.offeringId));
    const code = offering ? codeOfCourse(offering.courseId) : null;
    if (!offering) {
      add('Unpublished offering', `${slotLabel(slot, code)} is not part of this term's offerings`);
      continue;
    }
    if (!selected.has(idOf(offering.courseId))) add('Missing slot', `${slotLabel(slot, code)} is assigned but ${code} is not in the draft`);
    if (!offering.isPublished && selected.has(idOf(offering.courseId))) continue; // already reported for the course
    if (slot.assignedCount > slot.maxCapacity) {
      add('Capacity', `${slotLabel(slot, code)} has ${slot.assignedCount} students but only ${slot.maxCapacity} ${slot.maxCapacity === 1 ? 'seat' : 'seats'}`);
    }
  }

  for (let i = 0; i < slots.length; i += 1) {
    for (let j = i + 1; j < slots.length; j += 1) {
      const clash = findSessionClash(slots[i], slots[j], false);
      if (!clash) continue;
      const [a, b] = [slots[i], slots[j]].map((slot) => slotLabel(slot, codeOfCourse(courseOfSlot(slot))));
      add('Clash', `${a} and ${b} both meet on ${clash[0].day} at ${clash[0].startTime}`);
    }
  }

  const hours = [...selected].reduce((total, id) => total + (courseById.get(id)?.creditHours ?? 0), 0);
  if (allowance == null) {
    add('Credit hours', 'The credit-hour allowance is unknown for this student (check the semester and GPA)');
  } else if (hours > allowance + activatedExtraHours) {
    const limit = allowance + activatedExtraHours;
    add('Credit hours', `The draft has ${hours} credit hours but the student may take ${limit}`
      + (activatedExtraHours ? ` (${allowance} allowed + ${activatedExtraHours} paid or deferred extra hours)` : ''));
  }

  return issues.sort((a, b) => VALIDATION_CATEGORIES.indexOf(a.category) - VALIDATION_CATEGORIES.indexOf(b.category));
}

export const hasBlockingIssues = (issues) => issues.some((issue) => issue.blocking);

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Req 81: what still has to be resolved before a schedule can be processed, as messages for the Advisor
export function findProcessBlockers({ pendingSlotChanges = 0, pendingApprovals = 0, awaitingPaymentChoices = 0 }) {
  const blockers = [];
  if (pendingSlotChanges) blockers.push(`${plural(pendingSlotChanges, 'slot-change request')} still pending`);
  if (pendingApprovals) blockers.push(`${plural(pendingApprovals, 'request')} still waiting for Coordinator approval`);
  if (awaitingPaymentChoices) blockers.push(`${plural(awaitingPaymentChoices, 'approved extra-hours request')} still waiting for the student's payment choice`);
  return blockers;
}

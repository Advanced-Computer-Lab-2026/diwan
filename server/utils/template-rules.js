// Works out a group's standard schedule (req 28, reused by req 29).
// GUC groups: Group N is lecture group N, and it contains tutorial groups (Group 1 · Tutorial 8).
// Tutorial group T takes, in every course: Tutorial T, Lab T, and the lecture group Tutorial T belongs to.
// The groups and their times come from the Administrator's offerings (req 22).

const label = (code, slot) => `${code} ${slot.type} ${slot.groupNumber}`;

const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// "Group 1 · Tutorial 8" (no lecture group: "Tutorial 8")
export const groupName = ({ lectureGroup, tutorialGroup }) =>
  (lectureGroup ? `Group ${lectureGroup} · Tutorial ${tutorialGroup}` : `Tutorial ${tutorialGroup}`);

// offerings: the published offerings this major + semester must take, with courseId populated
// slots: every group of those offerings
// Returns the groups (for the template), the lecture group they belong to, and a list of problems (empty = valid)
export const buildStudyGroupSchedule = ({ offerings, slots, tutorialGroup }) => {
  const problems = [];
  const courses = offerings.map((offering) => {
    const course = offering.courseId;
    const ofCourse = slots.filter((slot) => slot.offeringId.equals(offering._id));
    const find = (type, number) => ofCourse.find((slot) => slot.type === type && slot.groupNumber === number);
    // Tutorial T and Lab T, when the course has tutorials or labs
    const tutorial = course.tutorialHours > 0 ? find('Tutorial', tutorialGroup) : null;
    const lab = course.labHours > 0 ? find('Lab', tutorialGroup) : null;
    if (course.tutorialHours > 0 && !tutorial) problems.push(`${course.code} has no Tutorial ${tutorialGroup}`);
    if (course.labHours > 0 && !lab) problems.push(`${course.code} has no Lab ${tutorialGroup}`);
    return { course, ofCourse, find, tutorial, lab };
  });

  // 1. The lecture group Tutorial T (or Lab T) belongs to, in every course that has lectures
  const owners = [];
  for (const { course, tutorial, lab } of courses) {
    for (const owner of [tutorial, lab]) {
      if (!owner || !(course.lectureHours > 0)) continue;
      if (owner.lectureGroup === null) {
        problems.push(`${course.code} ${owner.type} ${tutorialGroup} doesn't say which lecture group it belongs to`);
      } else {
        owners.push({ code: course.code, owner });
      }
    }
  }
  const lectureGroups = [...new Set(owners.map(({ owner }) => owner.lectureGroup))];
  // Tutorial T must belong to the same lecture group in every course
  if (lectureGroups.length > 1) {
    problems.push(`Tutorial ${tutorialGroup} belongs to different lecture groups: ${owners
      .map(({ code, owner }) => `${owner.type} ${tutorialGroup} of ${code} is in Lecture ${owner.lectureGroup}`).join(', ')}`);
  }
  let lectureGroup = lectureGroups.length === 1 ? lectureGroups[0] : null;

  // 2. Each course's lecture: the one lecture of a lecture-only course, otherwise the student's lecture group
  const picked = [];
  for (const { course, ofCourse, find, tutorial, lab } of courses) {
    let lecture = null;
    if (course.lectureHours > 0) {
      const lectures = ofCourse.filter((slot) => slot.type === 'Lecture');
      const lectureOnly = !(course.tutorialHours > 0) && !(course.labHours > 0);
      if (lectures.length === 0) {
        problems.push(`${course.code} has no Lecture group`);
      } else if (lectureOnly && lectures.length === 1) {
        // A lecture-only course with a single lecture group: everyone attends it
        [lecture] = lectures;
      } else if (lectureGroup !== null) {
        lecture = find('Lecture', lectureGroup);
        if (!lecture) problems.push(`${course.code} has no Lecture ${lectureGroup} (Tutorial ${tutorialGroup} belongs to it)`);
      } else if (lectureOnly && lectureGroups.length === 0) {
        problems.push(`${course.code} has several lecture groups and no tutorial or lab to tell which one Tutorial ${tutorialGroup} attends`);
      }
      // Otherwise the lecture group is unknown, and the reason was already reported above
    }
    for (const slot of [lecture, tutorial, lab]) {
      if (slot) picked.push({ code: course.code, slot });
    }
  }
  // Only lecture-only courses: the one lecture they share is the group
  if (lectureGroup === null && lectureGroups.length === 0) {
    const numbers = [...new Set(picked.filter(({ slot }) => slot.type === 'Lecture').map(({ slot }) => slot.groupNumber))];
    if (numbers.length === 1) [lectureGroup] = numbers;
  }

  // No two classes of the group may meet at the same time
  const sessions = picked.flatMap(({ code, slot }) => slot.sessions.map((session) => ({ code, slot, session })));
  sessions.forEach((a, i) => {
    sessions.slice(i + 1).forEach((b) => {
      if (a.slot !== b.slot && overlaps(a.session, b.session)) {
        problems.push(`${label(a.code, a.slot)} clashes with ${label(b.code, b.slot)} on ${a.session.day}`);
      }
    });
  });

  return { slots: picked.map(({ slot }) => slot), lectureGroup, problems };
};

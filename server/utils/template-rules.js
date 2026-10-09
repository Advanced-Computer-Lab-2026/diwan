// Works out a study group's standard schedule (req 28, reused by req 29).
// Study group N takes, in every course: Tutorial N, Lab N, and the lecture group Tutorial N belongs to.
// The groups and their times come from the Administrator's offerings (req 22).

const label = (code, slot) => `${code} ${slot.type} ${slot.groupNumber}`;

const overlaps = (a, b) => a.day === b.day && a.startTime < b.endTime && b.startTime < a.endTime;

// offerings: the published offerings this major + semester must take, with courseId populated
// slots: every group of those offerings
// Returns the study group's groups (for the template) and a list of problems (empty = valid)
export const buildStudyGroupSchedule = ({ offerings, slots, studyGroup }) => {
  const picked = [];
  const problems = [];

  for (const offering of offerings) {
    const course = offering.courseId;
    const ofCourse = slots.filter((slot) => slot.offeringId.equals(offering._id));
    const find = (type, number) => ofCourse.find((slot) => slot.type === type && slot.groupNumber === number);

    // Tutorial N and Lab N, when the course has tutorials or labs
    const tutorial = course.tutorialHours > 0 ? find('Tutorial', studyGroup) : null;
    const lab = course.labHours > 0 ? find('Lab', studyGroup) : null;
    if (course.tutorialHours > 0 && !tutorial) problems.push(`${course.code} has no Tutorial ${studyGroup}`);
    if (course.labHours > 0 && !lab) problems.push(`${course.code} has no Lab ${studyGroup}`);

    // The lecture group is the one Tutorial N (or Lab N) belongs to
    let lecture = null;
    if (course.lectureHours > 0) {
      const owner = tutorial ?? lab;
      const lectures = ofCourse.filter((slot) => slot.type === 'Lecture');
      if (owner && owner.lectureGroup !== null) {
        lecture = find('Lecture', owner.lectureGroup);
        if (!lecture) problems.push(`${course.code} has no Lecture ${owner.lectureGroup} (${owner.type} ${studyGroup} belongs to it)`);
      } else if (owner) {
        problems.push(`${course.code} ${owner.type} ${studyGroup} doesn't say which lecture group it belongs to`);
      } else if (course.tutorialHours > 0 || course.labHours > 0) {
        // Tutorial N / Lab N is missing (already reported above), so the lecture group can't be known
      } else if (lectures.length === 1) {
        // A lecture-only course with a single lecture group: everyone attends it
        [lecture] = lectures;
      } else if (lectures.length === 0) {
        problems.push(`${course.code} has no Lecture group`);
      } else {
        problems.push(`${course.code} has several lecture groups and no tutorial or lab to tell which one study group ${studyGroup} attends`);
      }
    }

    for (const slot of [lecture, tutorial, lab]) {
      if (slot) picked.push({ code: course.code, slot });
    }
  }

  // No two classes of the study group may meet at the same time
  const sessions = picked.flatMap(({ code, slot }) => slot.sessions.map((session) => ({ code, slot, session })));
  sessions.forEach((a, i) => {
    sessions.slice(i + 1).forEach((b) => {
      if (a.slot !== b.slot && overlaps(a.session, b.session)) {
        problems.push(`${label(a.code, a.slot)} clashes with ${label(b.code, b.slot)} on ${a.session.day}`);
      }
    });
  });

  return { slots: picked.map(({ slot }) => slot), problems };
};
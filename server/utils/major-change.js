// Major changes (Sprint 3): what a student keeps, loses and still needs when moving between the
// CS and DMET study plans, and when a switch is allowed. Plain values only, so it is easy to test.

export const MAJORS = ['CS', 'DMET'];
// Sprint 3 decision: the curricula split from semester 5, so switching stops after semester 6.
// Declaring a first major (undeclared students) has no semester limit.
export const LAST_SWITCH_SEMESTER = 6;

const planSemester = (course, major) => course.studyPlan?.find((plan) => plan.major === major)?.semester ?? null;

const courseRow = (course, major) => ({
  id: String(course._id),
  code: course.code,
  name: course.name,
  creditHours: course.creditHours,
  semester: planSemester(course, major),
});

const bySemesterThenCode = (a, b) => (a.semester ?? 99) - (b.semester ?? 99) || a.code.localeCompare(b.code);
const sumHours = (rows) => rows.reduce((total, row) => total + row.creditHours, 0);

// A course counts as passed once any attempt passed. A student with no academic record at all
// (most seeded normal students) is assumed to have passed their own plan below their semester,
// like the GPA calculator does.
export const passedCourseIds = ({ records = [], courses = [], major = null, currentSemester = 1 }) => {
  if (records.length > 0) {
    return new Set(records.filter((record) => record.result === 'passed').map((record) => String(record.courseId)));
  }
  if (!major) return new Set();
  return new Set(courses
    .filter((course) => {
      const semester = planSemester(course, major);
      return semester != null && semester < currentSemester;
    })
    .map((course) => String(course._id)));
};

// Compares the student's current plan with the target plan. fromMajor is null when declaring.
export const compareMajors = ({ courses = [], passedIds = new Set(), fromMajor = null, toMajor }) => {
  const inPlan = (course, major) => major != null && planSemester(course, major) != null;
  const passed = courses.filter((course) => passedIds.has(String(course._id)));

  const kept = passed.filter((course) => inPlan(course, toMajor)).map((course) => courseRow(course, toMajor)).sort(bySemesterThenCode);
  const lost = passed.filter((course) => !inPlan(course, toMajor)).map((course) => courseRow(course, fromMajor)).sort(bySemesterThenCode);
  const added = courses
    .filter((course) => inPlan(course, toMajor) && !inPlan(course, fromMajor) && !passedIds.has(String(course._id)))
    .map((course) => courseRow(course, toMajor))
    .sort(bySemesterThenCode);
  const dropped = courses
    .filter((course) => inPlan(course, fromMajor) && !inPlan(course, toMajor) && !passedIds.has(String(course._id)))
    .map((course) => courseRow(course, fromMajor))
    .sort(bySemesterThenCode);
  const remainingIn = (major) => (major == null ? null : sumHours(courses
    .filter((course) => inPlan(course, major) && !passedIds.has(String(course._id)))
    .map((course) => courseRow(course, major))));

  return {
    fromMajor,
    toMajor,
    kept,
    lost,
    added,
    dropped,
    keptHours: sumHours(kept),
    lostHours: sumHours(lost),
    remainingHours: { current: remainingIn(fromMajor), target: remainingIn(toMajor) },
  };
};

// Why the student cannot ask for this major, or null when they can. forStaff words it for a Coordinator.
export const requestBlocker = ({ student, toMajor, forStaff = false }) => {
  const subject = forStaff ? 'The student is' : 'You are';
  if (!MAJORS.includes(toMajor)) return 'Choose CS or DMET.';
  if (student.major === toMajor) return `${subject} already in ${toMajor}.`;
  // Sprint 3 decision: no switching after semester 6 (declaring a first major is always allowed)
  if (student.major && student.currentSemester > LAST_SWITCH_SEMESTER) {
    return `Switching majors is only possible up to semester ${LAST_SWITCH_SEMESTER}. ${subject} in semester ${student.currentSemester}.`;
  }
  return null;
};

// Why a Coordinator cannot approve the request now, or null when they can
export const approvalBlocker = ({ student, request, hasScheduleThisTerm }) => {
  if ((student.major ?? null) !== (request.fromMajor ?? null)) {
    return "The student's major changed after this request was sent.";
  }
  const blocker = requestBlocker({ student, toMajor: request.toMajor, forStaff: true });
  if (blocker) return blocker;
  // Sprint 3 decision: a schedule this term was built for the old major, so wait until the term ends
  if (hasScheduleThisTerm) return 'The student already has a schedule this term. Approve the change after the term ends.';
  return null;
};

// The student update an approval makes. Switching makes the student an advising student with the
// transfer reason (req 59); declaring only removes the undeclared-major reason.
export const approvalUpdate = ({ fromMajor, toMajor }) => (fromMajor
  ? { $set: { major: toMajor, studentType: 'Advising' }, $addToSet: { advisingReasons: 'transfer' } }
  : { $set: { major: toMajor }, $pull: { advisingReasons: 'undeclaredMajor' } });

const describe = ({ fromMajor, toMajor }) => (fromMajor ? `switch from ${fromMajor} to ${toMajor}` : `declare ${toMajor} as your major`);
const withNote = (message, note) => (note ? `${message} Note: ${note}` : message);

// Notification wording. These are not req 117-121 events, so they go through notify() directly.
export const majorChangeMessages = {
  requested: ({ student, fromMajor, toMajor }) => ({
    subject: 'A major-change request needs your decision',
    message: fromMajor
      ? `${student.fullName} (${student.studentId}) asked to switch from ${fromMajor} to ${toMajor}.`
      : `${student.fullName} (${student.studentId}) asked to declare ${toMajor} as their major.`,
  }),
  decided: ({ decision, fromMajor, toMajor, responseNote }) => ({
    subject: `Your major-change request was ${decision.toLowerCase()}`,
    message: withNote(
      decision === 'Approved'
        ? `Your request to ${describe({ fromMajor, toMajor })} was approved. Your major is now ${toMajor}.${fromMajor ? ' You are now an advising student, and a coordinator will assign you an advisor.' : ''}`
        : `Your request to ${describe({ fromMajor, toMajor })} was rejected. Your major stays ${fromMajor ?? 'undeclared'}.`,
      responseNote,
    ),
  }),
};

export const SEASON_ORDER = ['Winter', 'Spring', 'Summer', 'Makeup 1', 'Makeup 2'];

const courseKey = (record) => {
  const course = record.courseId ?? record.course;
  return String(course?._id ?? course?.id ?? course);
};

const recordOrder = (record) => {
  const year = Number.parseInt(String(record.academicYear).slice(0, 4), 10);
  return [year, SEASON_ORDER.indexOf(record.season)];
};

const isLater = (candidate, current) => {
  const [candidateYear, candidateSeason] = recordOrder(candidate);
  const [currentYear, currentSeason] = recordOrder(current);
  return candidateYear > currentYear ||
    (candidateYear === currentYear && candidateSeason > currentSeason);
};

export const latestCourseRecords = (records) => {
  const latestByCourse = new Map();
  for (const record of records) {
    const current = latestByCourse.get(courseKey(record));
    if (!current || isLater(record, current)) latestByCourse.set(courseKey(record), record);
  }
  return [...latestByCourse.values()];
};

export const mandatoryCandidates = (records, removedCourseIds = []) => {
  const removed = new Set(removedCourseIds.map((id) => String(id).toLowerCase()));
  return latestCourseRecords(records).filter((record) =>
    ['failed', 'unattended'].includes(record.result) && !removed.has(courseKey(record).toLowerCase()));
};

export const candidateDto = (record, major) => {
  const course = record.courseId ?? record.course;
  const plan = course.studyPlan?.find(({ major: planMajor }) => planMajor === major);
  return {
    course: {
      id: String(course._id ?? course.id),
      code: course.code,
      name: course.name,
      creditHours: course.creditHours,
    },
    reason: record.result,
    grade: record.grade ?? null,
    academicYear: record.academicYear,
    season: record.season,
    plannedSemester: plan?.semester ?? null,
  };
};

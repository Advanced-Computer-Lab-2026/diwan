export const MAJORS = ['CSEN', 'DMET'];
export const SEASONS = ['Winter', 'Spring', 'Summer'];
export const SEMESTERS = Array.from({ length: 10 }, (_, index) => index + 1);
export const COURSE_TYPE_LABELS = { core: 'Core', elective: 'Elective', huma: 'Humanities' };

// Badge tones per type, so electives and humanities stand out in long lists.
export const COURSE_TYPE_TONES = { core: 'neutral', elective: 'info', huma: 'warning' };

// [{ major: 'DMET', semester: 5 }, { major: 'CSEN', semester: 7 }] -> "CSEN 7 · DMET 5"
export const formatStudyPlan = (studyPlan) =>
  [...studyPlan]
    .sort((a, b) => a.major.localeCompare(b.major))
    .map(({ major, semester }) => `${major} ${semester}`)
    .join(' · ');

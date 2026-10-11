// Staging's course model uses CS, not CSEN, as the computer-science major.
export const MAJORS = ['CS', 'DMET'];
export const SEASONS = ['Winter', 'Spring', 'Summer'];
export const SEMESTERS = Array.from({ length: 10 }, (_, index) => index + 1);
export const COURSE_TYPE_LABELS = { core: 'Core', elective: 'Elective', huma: 'Humanities' };
export const COURSE_TYPE_TONES = { core: 'neutral', elective: 'info', huma: 'warning' };

export const formatStudyPlan = (studyPlan) =>
  [...studyPlan]
    .sort((a, b) => a.major.localeCompare(b.major))
    .map(({ major, semester }) => `${major} ${semester}`)
    .join(' · ');

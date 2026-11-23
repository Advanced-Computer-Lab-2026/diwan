import AcademicTerm from '../models/academic-term.js';

// Reqs 103, 107-108: the next Summer and the following Winter, so graduation plans have a next term in
// every season. Runs after the seeds that pick "the latest Winter", so they keep using the current one.
// No offerings: a failed course still has no upcoming offering, so exit exams stay valid.
// Returns a one-line summary for the seed log.
export const seedFutureTerms = async ({ adminId }) => {
  const spring = await AcademicTerm.findOne({ season: 'Spring' }).sort({ termStart: -1 }).lean();
  if (!spring) throw new Error('Future terms: no current Spring term');
  const [startYear] = spring.academicYear.split('/').map(Number);
  const nextYear = startYear + 1;

  const term = (season, academicYear, termStart, termEnd) => {
    // Advising closes the day before the term starts, far from the 7-day reminder window
    const deadline = new Date(termStart.getTime() - 86400000);
    return {
      season, academicYear, termStart, termEnd, teachingStart: termStart, teachingEnd: termEnd,
      advisingDeadline: deadline, swapDeadline: termStart, createdBy: adminId,
    };
  };
  const terms = await AcademicTerm.create([
    term('Summer', spring.academicYear, new Date(nextYear, 7, 1), new Date(nextYear, 8, 30)),
    term('Winter', `${nextYear}/${nextYear + 1}`, new Date(nextYear, 10, 1), new Date(nextYear + 1, 0, 31)),
  ]);
  return `Seeded future terms: ${terms.map(({ season, academicYear }) => `${season} ${academicYear}`).join(', ')}`;
};

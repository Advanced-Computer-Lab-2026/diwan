import Term from '../models/term-model.js';

// Two past terms, the term running during the Sprint 1-3 evaluations, and the next one.
// Winter 2026/2027's swap deadline and Spring 2026/2027's advising deadline stay open
// until after the last evaluation (10/12/2026) so swaps and advising can be demoed.
const TERMS = [
  {
    academicYear: '2025/2026',
    season: 'Winter',
    startDate: '2025-09-13',
    endDate: '2026-01-31',
    teachingStartDate: '2025-09-20',
    teachingEndDate: '2025-12-25',
    advisingDeadline: '2025-09-06',
    swapDeadline: '2025-10-02',
  },
  {
    academicYear: '2025/2026',
    season: 'Spring',
    startDate: '2026-02-07',
    endDate: '2026-06-27',
    teachingStartDate: '2026-02-14',
    teachingEndDate: '2026-05-28',
    advisingDeadline: '2026-01-24',
    swapDeadline: '2026-02-26',
  },
  {
    academicYear: '2026/2027',
    season: 'Winter',
    startDate: '2026-09-12',
    endDate: '2027-01-30',
    teachingStartDate: '2026-09-19',
    teachingEndDate: '2026-12-24',
    advisingDeadline: '2026-09-05',
    swapDeadline: '2026-12-17',
  },
  {
    academicYear: '2026/2027',
    season: 'Spring',
    startDate: '2027-02-06',
    endDate: '2027-06-26',
    teachingStartDate: '2027-02-13',
    teachingEndDate: '2027-05-27',
    advisingDeadline: '2027-01-23',
    swapDeadline: '2027-02-25',
  },
];

export default async function seedTerms() {
  await Term.deleteMany({});
  // create() (not insertMany) so every term passes the model's date-order checks.
  await Term.create(TERMS);
  console.log(`Seeded ${TERMS.length} academic terms`);
}

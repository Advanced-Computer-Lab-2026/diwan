import { mandatoryCandidates } from './mandatory-courses.js';

const SEASONS = ['Winter', 'Spring', 'Summer'];

// Req 108: an exit exam is only for a student whose one remaining unpassed course is a failed one.
// Returns that course's latest record, or null when the student has none or more than one.
export const exitExamRecord = (records) => {
  const remaining = mandatoryCandidates(records);
  return remaining.length === 1 && remaining[0].result === 'failed' ? remaining[0] : null;
};

// Req 108: the next Winter, Spring and Summer terms (the first of each season that has not started yet)
export const nextTerms = (terms, now = new Date()) => {
  const upcoming = terms
    .filter((term) => new Date(term.termStart) > now)
    .sort((left, right) => new Date(left.termStart) - new Date(right.termStart));
  return SEASONS.map((season) => upcoming.find((term) => term.season === season)).filter(Boolean);
};
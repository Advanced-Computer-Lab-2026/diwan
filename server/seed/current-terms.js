import AcademicTerm from '../models/academic-term.js';

// Before future and historical terms are seeded, these are the year's teaching terms.
export const currentSeedTerms = async () => {
  const spring = await AcademicTerm.findOne({ season: 'Spring' }).sort({ termStart: -1 }).orFail().lean();
  const winter = await AcademicTerm.findOne({ season: 'Winter', academicYear: spring.academicYear }).orFail().lean();
  return { Spring: spring, Winter: winter };
};

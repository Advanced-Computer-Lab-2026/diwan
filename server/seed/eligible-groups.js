// Req 22: offerings inherit both the season and the cohorts from the catalogue.
export const eligibleGroupsOf = (course, season) => {
  if (season !== undefined && !course.offeringSeasons.includes(season)) throw new Error(`Cannot offer ${course.code} in ${season}`);
  return course.studyPlan.map(({ major, semester }) => ({ major, semester }));
};

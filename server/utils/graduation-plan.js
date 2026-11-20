const idOf = (value) => String(value?._id ?? value?.id ?? value);

// Req 103: entries must name a remaining course and one of the next terms, each course at most once.
// Drafts (req 106) are still refused when anything here fails.
export const entryProblems = ({ remaining, terms, entries }) => {
  const codes = new Map(remaining.map((course) => [idOf(course), course.code]));
  const termIds = new Set(terms.map(idOf));
  const seen = new Set();
  const problems = [];
  for (const entry of entries) {
    const courseId = idOf(entry.courseId);
    const code = codes.get(courseId);
    if (!code) problems.push("A course in this plan is no longer one of the student's remaining courses. Reload the page and save again.");
    if (!termIds.has(idOf(entry.termId))) problems.push(`${code ?? 'A course'} is planned in a term that is not one of the next Winter, Spring or Summer terms. Reload the page and choose another term.`);
    if (seen.has(courseId)) problems.push(`${code ?? 'A course'} is assigned more than once.`);
    seen.add(courseId);
  }
  return problems;
};

// Req 103: a saved draft can go out of date, when a course is passed or being taken or a planned term starts.
// entries are populated: [{ courseId: { _id, code }, termId: { _id, season, academicYear } }]
export const staleEntryIssues = ({ remaining, terms, entries }) => {
  const courseIds = new Set(remaining.map(idOf));
  const termIds = new Set(terms.map(idOf));
  const issues = [];
  for (const { courseId, termId } of entries) {
    const code = courseId?.code ?? 'A course';
    if (!courseIds.has(idOf(courseId))) {
      issues.push({ courseId: idOf(courseId), message: `${code} is no longer a remaining course. Save the draft to remove it from the plan.` });
    } else if (!termIds.has(idOf(termId))) {
      const term = termId?.season ? `${termId.season} ${termId.academicYear}` : 'its term';
      issues.push({ courseId: idOf(courseId), message: `${code} was planned in ${term}, which is no longer a next term. Choose another term and save the draft.` });
    }
  }
  return issues;
};

// Reqs 103 and 107: the rules a plan must pass before it can be submitted.
// remaining: [{ id, code, creditHours, offeringSeasons, prerequisites: [{ id, code }] }]
// terms: [{ id, season, academicYear, termStart }], limits: { [termId]: hours or null }
// exitExamCourseId: the one failed course covered by an approved exit exam, or null
export const planIssues = ({ remaining, terms, entries, limits, exitExamCourseId = null }) => {
  const issues = [];
  const courses = new Map(remaining.map((course) => [idOf(course), course]));
  const ordered = [...terms].sort((left, right) => new Date(left.termStart) - new Date(right.termStart));
  const termById = new Map(ordered.map((term) => [idOf(term), term]));
  const position = new Map(ordered.map((term, index) => [idOf(term), index]));
  const placed = new Map(entries.map((entry) => [idOf(entry.courseId), idOf(entry.termId)]));
  const termName = (term) => `${term.season} ${term.academicYear}`;
  const exitExamId = exitExamCourseId && idOf(exitExamCourseId);

  // Every remaining course is assigned, except the one an approved exit exam replaces
  for (const [courseId, course] of courses) {
    if (!placed.has(courseId) && courseId !== exitExamId) {
      issues.push({ courseId, message: `${course.code} is not assigned to a term.` });
    }
  }

  for (const [courseId, termId] of placed) {
    const course = courses.get(courseId);
    const term = termById.get(termId);
    if (!course || !term) continue;
    // Offering seasons
    if (!(course.offeringSeasons ?? []).includes(term.season)) {
      issues.push({ courseId, termId, message: `${course.code} is not offered in ${term.season}.` });
    }
    // Prerequisite order: a remaining prerequisite must be placed in an earlier term
    for (const prerequisite of course.prerequisites ?? []) {
      const prerequisiteId = idOf(prerequisite);
      if (!courses.has(prerequisiteId) || prerequisiteId === exitExamId) continue;
      const prerequisiteTerm = placed.get(prerequisiteId);
      if (!prerequisiteTerm || position.get(prerequisiteTerm) >= position.get(termId)) {
        issues.push({ courseId, termId, message: `${course.code} needs ${prerequisite.code} in an earlier term.` });
      }
    }
  }

  // Credit-hour limit for each term
  for (const term of ordered) {
    const termId = idOf(term);
    const hours = [...placed].filter(([, placedTerm]) => placedTerm === termId)
      .reduce((sum, [courseId]) => sum + (courses.get(courseId)?.creditHours ?? 0), 0);
    if (hours === 0) continue;
    const limit = limits[termId];
    if (limit == null) {
      issues.push({ termId, message: `The credit-hour limit for ${termName(term)} is not available.` });
    } else if (hours > limit) {
      issues.push({ termId, message: `${termName(term)} has ${hours} credit hours, over the limit of ${limit}.` });
    }
  }
  return issues;
};

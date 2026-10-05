import Course from '../models/course-model.js';

// Shared by the course API, the seed and the CSV import (req 128). These functions report problems
// instead of throwing, so the import can collect row-level errors before writing anything.

// "csen301" -> "CSEN 301", "DMET603" -> "DMET 603", " CSEN   301 " -> "CSEN 301".
// Mixed-case prefixes such as CHEMp are kept as typed; uniqueness ignores case anyway.
export function normalizeCourseCode(raw) {
  const compact = String(raw ?? '').trim().replace(/\s+/g, ' ');
  const match = compact.match(/^([A-Za-z]+) ?(\d+)$/);
  if (!match) return compact;
  const [, prefix, number] = match;
  return `${prefix === prefix.toLowerCase() ? prefix.toUpperCase() : prefix} ${number}`;
}

export const toCodeKey = (code) => normalizeCourseCode(code).toUpperCase();

// Turns prerequisite codes into course ids. `pending` maps codeKey -> id for courses that are being
// created in the same batch (a CSV can add a course and its prerequisite together).
export async function resolvePrerequisites(codes, pending = new Map()) {
  // codeKey -> the code as typed, so unknown codes are reported the way the admin wrote them.
  const codeByKey = new Map();
  for (const code of codes) {
    if (!codeByKey.has(toCodeKey(code))) codeByKey.set(toCodeKey(code), normalizeCourseCode(code));
  }
  const found = await Course.find({ codeKey: { $in: [...codeByKey.keys()] } }).select('+codeKey');
  const idByKey = new Map(found.map((course) => [course.codeKey, course._id]));

  const ids = [];
  const unknown = [];
  for (const [key, code] of codeByKey) {
    const id = idByKey.get(key) ?? pending.get(key);
    if (id) ids.push(id);
    else unknown.push(code);
  }
  return { ids, unknown };
}

// `changes` is [{ id, code, prerequisites: ids }] for the courses being created or updated. They are
// laid over the stored catalogue, so a cycle through existing courses is also caught.
// Returns the cycle as codes (e.g. ["CSEN 301", "CSEN 202", "CSEN 301"]) or null.
export async function findPrerequisiteCycle(changes) {
  const stored = await Course.find().select('code prerequisites').lean();
  const graph = new Map(stored.map((course) => [String(course._id), course.prerequisites.map(String)]));
  const codeById = new Map(stored.map((course) => [String(course._id), course.code]));
  for (const change of changes) {
    graph.set(String(change.id), change.prerequisites.map(String));
    codeById.set(String(change.id), change.code);
  }

  const VISITING = 1;
  const DONE = 2;
  const state = new Map();
  const path = [];

  function visit(id) {
    if (state.get(id) === DONE) return null;
    if (state.get(id) === VISITING) return [...path.slice(path.indexOf(id)), id];
    state.set(id, VISITING);
    path.push(id);
    for (const next of graph.get(id) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    path.pop();
    state.set(id, DONE);
    return null;
  }

  for (const change of changes) {
    const cycle = visit(String(change.id));
    if (cycle) return cycle.map((id) => codeById.get(id) ?? id);
  }
  return null;
}

// Everything that would break if the course were deleted (req 21). Features that reference courses
// (offerings, schedules, academic history, graduation plans) add a check here returning
// [{ source, id, label }].
const USAGE_CHECKS = [
  async (courseId) => {
    const dependents = await Course.find({ prerequisites: courseId }).select('code name').sort({ code: 1 });
    return dependents.map((course) => ({
      source: 'prerequisite',
      id: course._id,
      label: `${course.code} ${course.name}`,
    }));
  },
];

export async function findCourseUsage(courseId) {
  const results = await Promise.all(USAGE_CHECKS.map((check) => check(courseId)));
  return results.flat();
}

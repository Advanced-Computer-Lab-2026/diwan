import mongoose from 'mongoose';
import Course from '../models/course.js';
import AppError from './app-error.js';
import { parseCsv } from './csv.js';
import { findPrerequisiteCycle, normalizeCourseCode } from './course-catalogue.js';
import { readCourseBody } from '../validators/catalogue-validators.js';

const REQUIRED = ['code', 'name', 'creditHours', 'type', 'studyPlan', 'offeringSeasons'];
const OPTIONAL = ['prerequisites', 'lectureHours', 'tutorialHours', 'labHours'];
const KNOWN = new Set([...REQUIRED, ...OPTIONAL]);
const SEASONS = { winter: 'Winter', spring: 'Spring', summer: 'Summer' };
const HOUR_FIELDS = ['lectureHours', 'tutorialHours', 'labHours'];

const codeKey = (code) => normalizeCourseCode(code).toUpperCase();

const rowError = (line, column, message) => ({ line, column, message });

function columnOf(path) {
  return path?.split('.')[0] || '';
}

function headerErrors(header) {
  const errors = [];
  const seen = new Set();
  for (const name of header) {
    if (!name) errors.push(rowError(1, '', 'The header has an empty column name.'));
    else if (!KNOWN.has(name)) errors.push(rowError(1, name, `Unknown column "${name}".`));
    else if (seen.has(name)) errors.push(rowError(1, name, `Column "${name}" appears twice.`));
    seen.add(name);
  }
  for (const name of REQUIRED) {
    if (!header.includes(name)) errors.push(rowError(1, name, `Missing required column "${name}".`));
  }
  return errors;
}

function wholeNumber(cell) {
  if (!/^\d+$/.test(cell)) return undefined;
  return Number(cell);
}

function cellsToBody(cells, index, line, errors) {
  const cell = (name) => (index[name] === undefined ? '' : (cells[index[name]] ?? '').trim());
  const body = {};

  body.code = cell('code');
  body.name = cell('name');
  body.type = cell('type');

  const credit = wholeNumber(cell('creditHours'));
  if (credit === undefined) errors.push(rowError(line, 'creditHours', 'Credit hours must be a whole number.'));
  else body.creditHours = credit;

  for (const name of HOUR_FIELDS) {
    const value = cell(name);
    if (value === '') {
      body[name] = 0;
      continue;
    }
    const hours = wholeNumber(value);
    if (hours === undefined) errors.push(rowError(line, name, 'Hours must be a whole number.'));
    else body[name] = hours;
  }

  const planCell = cell('studyPlan');
  if (!planCell) errors.push(rowError(line, 'studyPlan', 'Choose at least one major.'));
  else {
    body.studyPlan = planCell.split(';').map((entry) => entry.trim()).filter(Boolean).map((entry) => {
      const [major, semester] = entry.split(':').map((part) => part.trim());
      const parsed = wholeNumber(semester ?? '');
      if (!major || parsed === undefined) {
        errors.push(rowError(line, 'studyPlan', `"${entry}" must look like CS:3.`));
        return null;
      }
      return { major: major.toUpperCase(), semester: parsed };
    }).filter(Boolean);
  }

  const seasonCell = cell('offeringSeasons');
  body.offeringSeasons = seasonCell
    ? seasonCell.split(';').map((season) => season.trim()).filter(Boolean).map((season) => SEASONS[season.toLowerCase()] ?? season)
    : [];

  body.prerequisites = cell('prerequisites').split(';').map((code) => code.trim()).filter(Boolean);
  return body;
}

function hoursError(fields) {
  const total = (fields.lectureHours ?? 0) + (fields.tutorialHours ?? 0) + (fields.labHours ?? 0);
  if (total > 0 && total !== fields.creditHours) {
    return `Lecture, tutorial and lab hours add up to ${total}, but credit hours are ${fields.creditHours}.`;
  }
  return '';
}

// Checks the whole file in memory. Nothing is written here.
export async function checkImport(text, adminId) {
  const parsed = parseCsv(text);
  if (parsed.error) return { errors: [parsed.error], plan: [] };

  const columns = headerErrors(parsed.header);
  if (columns.length > 0) return { errors: columns, plan: [] };
  if (parsed.rows.length === 0) {
    return { errors: [rowError(1, '', 'The file has no course rows.')], plan: [] };
  }

  const index = Object.fromEntries(parsed.header.map((name, position) => [name, position]));
  const width = parsed.header.length;
  const drafts = [];

  for (const { line, cells } of parsed.rows) {
    const errors = [];
    if (cells.length > width) {
      errors.push(rowError(line, '', `This row has ${cells.length} values but the header has ${width} columns.`));
    }
    const body = cellsToBody(cells, index, line, errors);
    let fields = null;
    try {
      fields = readCourseBody(body);
    } catch (error) {
      if (error instanceof AppError) {
        for (const detail of error.details ?? []) errors.push(rowError(line, columnOf(detail.path), detail.message));
      } else throw error;
    }
    drafts.push({ line, fields, errors });
  }

  const seen = new Map();
  for (const draft of drafts) {
    if (!draft.fields?.code) continue;
    const key = codeKey(draft.fields.code);
    if (seen.has(key)) {
      draft.errors.push(rowError(draft.line, 'code', `${draft.fields.code} appears more than once in the file.`));
    } else seen.set(key, draft);
  }

  const stored = await Course.find().select('code');
  const idByKey = new Map(stored.map((course) => [codeKey(course.code), course._id]));

  for (const draft of drafts) {
    const code = draft.fields?.code;
    if (!code || draft.errors.some((error) => error.column === 'code' && error.message.includes('more than once'))) continue;
    const key = codeKey(code);
    draft.id = idByKey.get(key) ?? new mongoose.Types.ObjectId();
    draft.action = idByKey.has(key) ? 'update' : 'create';
    idByKey.set(key, draft.id);
  }

  for (const draft of drafts) {
    if (!draft.fields || !draft.id) continue;
    const ids = [];
    const unknown = [];
    for (const code of draft.fields.prerequisites ?? []) {
      const id = idByKey.get(codeKey(code));
      if (!id) unknown.push(normalizeCourseCode(code));
      else if (String(id) === String(draft.id)) {
        draft.errors.push(rowError(draft.line, 'prerequisites', 'A course cannot be its own prerequisite.'));
      } else ids.push(id);
    }
    if (unknown.length > 0) {
      draft.errors.push(rowError(draft.line, 'prerequisites', `Not in the catalogue or this file: ${unknown.join(', ')}.`));
    }
    draft.prerequisiteIds = ids;

    const hours = hoursError(draft.fields);
    if (hours) draft.errors.push(rowError(draft.line, 'creditHours', hours));
  }

  for (const draft of drafts) {
    if (!draft.fields || draft.errors.length > 0 || !draft.id) continue;
    const course = new Course({
      ...draft.fields,
      prerequisites: draft.prerequisiteIds,
      createdBy: adminId,
      _id: draft.id,
    });
    try {
      await course.validate();
    } catch (error) {
      if (error instanceof mongoose.Error.ValidationError) {
        for (const item of Object.values(error.errors)) {
          draft.errors.push(rowError(draft.line, columnOf(item.path), item.message));
        }
      } else throw error;
    }
  }

  const ready = drafts.filter((draft) => draft.fields && draft.errors.length === 0 && draft.id);
  if (ready.length > 0) {
    const cycle = await findPrerequisiteCycle(ready.map((draft) => ({
      id: draft.id,
      code: draft.fields.code,
      prerequisites: draft.prerequisiteIds,
    })));
    if (cycle) {
      const involved = new Set(cycle.map(codeKey));
      for (const draft of ready) {
        if (involved.has(codeKey(draft.fields.code))) {
          draft.errors.push(rowError(draft.line, 'prerequisites', `This would create a prerequisite loop: ${cycle.join(' → ')}.`));
        }
      }
    }
  }

  const errors = drafts.flatMap((draft) => draft.errors);
  if (errors.length > 0) return { errors, plan: [] };

  const plan = ready.map((draft) => ({
    line: draft.line,
    action: draft.action,
    id: draft.id,
    code: draft.fields.code,
    name: draft.fields.name,
    fields: {
      code: draft.fields.code,
      name: draft.fields.name,
      creditHours: draft.fields.creditHours,
      lectureHours: draft.fields.lectureHours ?? 0,
      tutorialHours: draft.fields.tutorialHours ?? 0,
      labHours: draft.fields.labHours ?? 0,
      type: draft.fields.type,
      studyPlan: draft.fields.studyPlan,
      offeringSeasons: draft.fields.offeringSeasons,
      prerequisites: draft.prerequisiteIds,
    },
  }));
  return { errors: [], plan };
}

export async function applyImport(plan, adminId) {
  await Course.bulkWrite(plan.map((row) => (
    row.action === 'create'
      ? { insertOne: { document: { _id: row.id, ...row.fields, createdBy: adminId } } }
      : { updateOne: { filter: { _id: row.id }, update: { $set: row.fields } } }
  )));
  return {
    created: plan.filter((row) => row.action === 'create').length,
    updated: plan.filter((row) => row.action === 'update').length,
  };
}

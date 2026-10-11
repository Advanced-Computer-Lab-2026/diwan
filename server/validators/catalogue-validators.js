import AppError from '../utils/app-error.js';
import { normalizeCourseCode } from '../utils/course-catalogue.js';

// These checks mirror staging's Course and AcademicTerm schemas. The schemas stay unchanged;
// the API rejects a value here so the message names the field, before Mongoose sees it.

const MAJORS = ['CS', 'DMET'];
const SEASONS = ['Winter', 'Spring', 'Summer'];
const TYPES = ['core', 'elective', 'huma'];
const CODE_PATTERN = /^[A-Za-z]+ \d{3,4}$/;
const YEAR_PATTERN = /^\d{4}\/\d{4}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

const invalid = (details) =>
  new AppError(400, 'Some of the submitted information is invalid.', { code: 'VALIDATION_ERROR', details });

const isWholeNumber = (value) => typeof value === 'number' && Number.isInteger(value);

function push(details, path, message) {
  details.push({ path, message });
}

function readCode(value, path, details) {
  if (typeof value !== 'string') {
    push(details, path, 'Course code must be text.');
    return undefined;
  }
  const code = normalizeCourseCode(value);
  if (!code) push(details, path, 'Course code is required.');
  else if (!CODE_PATTERN.test(code)) push(details, path, 'Course code must look like CSEN 301.');
  return code;
}

function readSeasons(value, details) {
  if (!Array.isArray(value) || value.length === 0) {
    push(details, 'offeringSeasons', 'Choose at least one offering season.');
    return undefined;
  }
  if (value.some((season) => !SEASONS.includes(season))) {
    push(details, 'offeringSeasons', 'Season must be Winter, Spring or Summer.');
  }
  if (new Set(value).size !== value.length) push(details, 'offeringSeasons', 'Each season can appear only once.');
  if (!value.includes('Winter') && !value.includes('Spring')) {
    push(details, 'offeringSeasons', 'A course must be offered in Winter or Spring.');
  }
  if (value.includes('Winter') && value.includes('Spring')) {
    push(details, 'offeringSeasons', 'A course cannot be offered in both Winter and Spring.');
  }
  return value;
}

function readStudyPlan(value, details) {
  if (!Array.isArray(value) || value.length === 0) {
    push(details, 'studyPlan', 'Choose at least one major.');
    return undefined;
  }
  value.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object' || !MAJORS.includes(entry.major)) {
      push(details, `studyPlan.${index}.major`, 'Major must be CS or DMET.');
    }
    if (!isWholeNumber(entry?.semester) || entry.semester < 1 || entry.semester > 10) {
      push(details, `studyPlan.${index}.semester`, 'Semester must be a whole number from 1 to 10.');
    }
  });
  if (new Set(value.map((entry) => entry?.major)).size !== value.length) {
    push(details, 'studyPlan', 'Each major can appear only once.');
  }
  return value.map((entry) => ({ major: entry.major, semester: entry.semester }));
}

function readPrerequisites(value, details) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    push(details, 'prerequisites', 'Prerequisites must be a list of course codes.');
    return undefined;
  }
  if (value.length > 10) push(details, 'prerequisites', 'A course can have at most 10 prerequisites.');
  const codes = value.map((code, index) => {
    if (typeof code !== 'string') {
      push(details, `prerequisites.${index}`, 'Prerequisite must be text.');
      return '';
    }
    return normalizeCourseCode(code);
  });
  const keys = codes.map((code) => code.toUpperCase());
  if (new Set(keys).size !== keys.length) push(details, 'prerequisites', 'A prerequisite can appear only once.');
  return codes;
}

function readHours(value, path, label, details, { min, max, required }) {
  if (value === undefined || value === '') {
    if (required) push(details, path, `${label} are required.`);
    return undefined;
  }
  if (!isWholeNumber(value) || value < min || value > max) {
    push(details, path, `${label} must be a whole number from ${min} to ${max}.`);
    return undefined;
  }
  return value;
}

const COURSE_FIELDS = ['code', 'name', 'creditHours', 'lectureHours', 'tutorialHours', 'labHours', 'type', 'studyPlan', 'offeringSeasons', 'prerequisites'];

export function readCourseBody(body, { partial = false } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid([{ path: '', message: 'Send the course as JSON.' }]);
  const details = [];
  const fields = {};

  if (!partial || body.code !== undefined) fields.code = readCode(body.code, 'code', details);
  if (!partial || body.name !== undefined) {
    if (typeof body.name !== 'string' || !body.name.trim()) push(details, 'name', 'Course name is required.');
    else if (body.name.trim().length > 120) push(details, 'name', 'Course name cannot exceed 120 characters.');
    else fields.name = body.name.trim();
  }
  if (!partial || body.creditHours !== undefined) {
    fields.creditHours = readHours(body.creditHours, 'creditHours', 'Credit hours', details, { min: 1, max: 12, required: true });
  }
  for (const [path, label] of [['lectureHours', 'Lecture hours'], ['tutorialHours', 'Tutorial hours'], ['labHours', 'Lab hours']]) {
    if (body[path] !== undefined) fields[path] = readHours(body[path], path, label, details, { min: 0, max: 12, required: false });
  }
  if (!partial || body.type !== undefined) {
    if (!TYPES.includes(body.type)) push(details, 'type', 'Course type must be core, elective or huma.');
    else fields.type = body.type;
  }
  if (!partial || body.studyPlan !== undefined) fields.studyPlan = readStudyPlan(body.studyPlan, details);
  if (!partial || body.offeringSeasons !== undefined) fields.offeringSeasons = readSeasons(body.offeringSeasons, details);
  if (!partial || body.prerequisites !== undefined) fields.prerequisites = readPrerequisites(body.prerequisites, details);

  if (partial && !COURSE_FIELDS.some((field) => body[field] !== undefined)) {
    push(details, '', 'Send at least one field to update.');
  }
  if (details.length > 0) throw invalid(details);
  return fields;
}

export function readCourseQuery(query) {
  const details = [];
  const page = query.page === undefined ? 1 : Number(query.page);
  const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (!Number.isInteger(page) || page < 1) push(details, 'page', 'Page must be a whole number of at least 1.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) push(details, 'limit', 'Limit must be a whole number from 1 to 100.');

  const filters = { page, limit };
  if (query.search) {
    if (typeof query.search !== 'string' || query.search.length > 100) push(details, 'search', 'Search must be at most 100 characters.');
    else filters.search = query.search.trim();
  }
  if (query.major) {
    if (!MAJORS.includes(query.major)) push(details, 'major', 'Major must be CS or DMET.');
    else filters.major = query.major;
  }
  if (query.semester) {
    const semester = Number(query.semester);
    if (!Number.isInteger(semester) || semester < 1 || semester > 10) push(details, 'semester', 'Semester must be a whole number from 1 to 10.');
    else filters.semester = semester;
  }
  if (query.type) {
    if (!TYPES.includes(query.type)) push(details, 'type', 'Course type must be core, elective or huma.');
    else filters.type = query.type;
  }
  if (query.season) {
    if (!SEASONS.includes(query.season)) push(details, 'season', 'Season must be Winter, Spring or Summer.');
    else filters.season = query.season;
  }
  if (details.length > 0) throw invalid(details);
  return filters;
}

export function readObjectId(value, label) {
  if (!OBJECT_ID_PATTERN.test(String(value || ''))) {
    throw invalid([{ path: 'id', message: `Invalid ${label}.` }]);
  }
  return String(value);
}

function readDate(value, path, label, details) {
  if (typeof value !== 'string' || !value.trim()) {
    push(details, path, `${label} is required.`);
    return undefined;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!DATE_PATTERN.test(value) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    push(details, path, `${label} must be a date like 2026-09-12.`);
    return undefined;
  }
  return date;
}

const TERM_FIELDS = ['academicYear', 'season', 'termStart', 'termEnd', 'teachingStart', 'teachingEnd', 'advisingDeadline', 'swapDeadline'];

export function validateTermBody(body, { existing, terms = [] } = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { fields: {}, details: [{ path: '', message: 'Send the term as JSON.' }] };
  }
  const partial = existing !== undefined;
  const details = [];
  const fields = partial ? Object.fromEntries(TERM_FIELDS.map((path) => [path, existing[path]])) : {};

  if (!partial || Object.hasOwn(body, 'academicYear')) {
    fields.academicYear = undefined;
    if (typeof body.academicYear !== 'string' || !YEAR_PATTERN.test(body.academicYear)) {
      push(details, 'academicYear', 'Academic year must look like 2026/2027.');
    } else {
      fields.academicYear = body.academicYear;
      if (Number(body.academicYear.slice(5)) !== Number(body.academicYear.slice(0, 4)) + 1) {
        push(details, 'academicYear', 'The second year must be the first year + 1.');
      }
    }
  }
  if (!partial || Object.hasOwn(body, 'season')) {
    fields.season = undefined;
    if (!SEASONS.includes(body.season)) push(details, 'season', 'Season must be Winter, Spring or Summer.');
    else fields.season = body.season;
  }
  for (const [path, label] of [
    ['termStart', 'Term start'],
    ['termEnd', 'Term end'],
    ['teachingStart', 'Teaching start'],
    ['teachingEnd', 'Teaching end'],
    ['advisingDeadline', 'Advising deadline'],
    ['swapDeadline', 'Swap deadline'],
  ]) {
    if (!partial || Object.hasOwn(body, path)) fields[path] = readDate(body[path], path, label, details);
  }
  if (partial && !TERM_FIELDS.some((field) => Object.hasOwn(body, field))) {
    push(details, '', 'Send at least one field to update.');
  }

  const days = Object.fromEntries(TERM_FIELDS.slice(2).map((path) => [path, termDay(fields[path])]));
  if (days.termStart && YEAR_PATTERN.test(fields.academicYear) && SEASONS.includes(fields.season)) {
    const expected = Number(fields.academicYear.split('/')[fields.season === 'Winter' ? 0 : 1]);
    if (Number(days.termStart.slice(0, 4)) !== expected) {
      push(details, 'termStart', `${fields.season} ${fields.academicYear} must start in ${expected}.`);
    }
  }
  if (days.termStart && days.termEnd && days.termEnd <= days.termStart) {
    push(details, 'termEnd', 'Term end must be after term start.');
  }
  if (days.teachingStart && days.teachingEnd && days.teachingEnd <= days.teachingStart) {
    push(details, 'teachingEnd', 'Teaching end must be after teaching start.');
  }
  if (days.teachingStart && days.termStart && days.teachingStart < days.termStart) {
    push(details, 'teachingStart', 'Teaching start must be on or after term start.');
  }
  if (days.teachingEnd && days.termEnd && days.teachingEnd > days.termEnd) {
    push(details, 'teachingEnd', 'Teaching end must be on or before term end.');
  }
  if (days.advisingDeadline && days.termEnd && days.advisingDeadline > days.termEnd) {
    push(details, 'advisingDeadline', 'The advising deadline must be on or before the term end.');
  }
  if (days.swapDeadline && days.termEnd && days.swapDeadline > days.termEnd) {
    push(details, 'swapDeadline', 'The swap deadline must be on or before the term end.');
  }

  const hasValidationErrors = details.length > 0;
  let conflictCode;
  for (const other of terms) {
    if (existing?._id != null && String(other._id) === String(existing._id)) continue;
    if (fields.season && fields.academicYear && other.season === fields.season && other.academicYear === fields.academicYear) {
      const message = `${fields.season} ${fields.academicYear} already exists.`;
      push(details, 'season', message);
      push(details, 'academicYear', message);
      conflictCode = 'TERM_EXISTS';
    }
    if (termsOverlap(fields, other)) {
      const message = `These dates overlap ${other.season} ${other.academicYear}.`;
      push(details, 'termStart', message);
      push(details, 'termEnd', message);
      conflictCode ||= 'TERM_OVERLAP';
    }
  }

  const seen = new Set();
  return {
    fields,
    details: details.filter(({ path, message }) => {
      const key = `${path}\0${message}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
    conflictCode: hasValidationErrors ? undefined : conflictCode,
  };
}

export const UNIVERSITY_TIMEZONE = 'Africa/Cairo';

// Stored Cairo midnight and submitted UTC midnight represent the same university day.
const cairoDay = new Intl.DateTimeFormat('en-CA', { timeZone: UNIVERSITY_TIMEZONE });
const termDay = (date) => date instanceof Date && !Number.isNaN(date.getTime()) ? cairoDay.format(date) : undefined;

export function termsOverlap(a, b) {
  const startA = termDay(a.termStart);
  const endA = termDay(a.termEnd);
  const startB = termDay(b.termStart);
  const endB = termDay(b.termEnd);
  return Boolean(startA && endA && startB && endB && startA <= endB && startB <= endA);
}

export function isDeadlineOpen(date) {
  return cairoDay.format(new Date()) <= cairoDay.format(date);
}

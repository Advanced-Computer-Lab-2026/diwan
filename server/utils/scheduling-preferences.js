import AcademicTerm from '../models/academic-term.js';

const DAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const CATEGORIES = ['preferredDays', 'avoidedDays', 'preferredTimes', 'avoidedTimes', 'preferredGroups', 'daysOff'];
const DEFAULTS = {
  preferredDays: [],
  avoidedDays: [],
  preferredTimes: [],
  avoidedTimes: [],
  preferredGroups: [],
  daysOff: [],
  priorityOrder: [],
  note: '',
};

const cairoFormatter = new Intl.DateTimeFormat('en', {
  timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
});
const cairoDay = (date) => {
  const parts = Object.fromEntries(cairoFormatter.formatToParts(date)
    .filter(({ type }) => ['year', 'month', 'day'].includes(type))
    .map(({ type, value }) => [type, value]));
  return `${parts.year}${parts.month}${parts.day}`;
};

const error = (message) => { throw new Error(message); };

const arrayOfDays = (value, key) => {
  if (!Array.isArray(value) || value.some((day) => typeof day !== 'string' || !DAYS.includes(day))) {
    error(`${key} must contain valid days`);
  }
  if (new Set(value).size !== value.length) error(`${key} must not contain duplicate days`);
  return [...value];
};

const timeRanges = (value, key) => {
  if (!Array.isArray(value) || value.length > 10) error(`${key} must contain at most 10 ranges`);
  return value.map((range) => {
    if (!range || typeof range !== 'object' || Array.isArray(range) ||
        Object.keys(range).some((name) => !['start', 'end'].includes(name)) ||
        typeof range.start !== 'string' || typeof range.end !== 'string' ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(range.start) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(range.end) ||
        range.start >= range.end) {
      error(`${key} must contain valid time ranges`);
    }
    return { start: range.start, end: range.end };
  });
};

export const advisingTerm = async () => {
  const today = cairoDay(new Date());
  const terms = await AcademicTerm.find().select('_id season academicYear advisingDeadline').lean();
  return terms
    .filter((term) => cairoDay(new Date(term.advisingDeadline)) >= today)
    .sort((a, b) => new Date(a.advisingDeadline) - new Date(b.advisingDeadline))[0] ?? null;
};

export const isAdvisingOpen = (term) => Boolean(term && cairoDay(new Date(term.advisingDeadline)) >= cairoDay(new Date()));

export const parsePreferenceBody = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) error('Request body must be an object');
  if (Object.keys(body).some((key) => ![...CATEGORIES, 'priorityOrder', 'note'].includes(key))) {
    error('Request body contains an unknown field');
  }
  const parsed = { ...DEFAULTS };
  for (const key of ['preferredDays', 'avoidedDays', 'daysOff']) {
    parsed[key] = arrayOfDays(body[key] === undefined ? [] : body[key], key);
  }
  for (const key of ['preferredTimes', 'avoidedTimes']) {
    parsed[key] = timeRanges(body[key] === undefined ? [] : body[key], key);
  }
  const groups = body.preferredGroups === undefined ? [] : body.preferredGroups;
  if (!Array.isArray(groups) || groups.length > 20 ||
      groups.some((group) => !Number.isSafeInteger(group) || group < 1)) {
    error('preferredGroups must contain unique positive integers, at most 20');
  }
  parsed.preferredGroups = [...groups];
  if (new Set(parsed.preferredGroups).size !== parsed.preferredGroups.length) {
    error('preferredGroups must contain unique positive integers, at most 20');
  }
  const priorityOrder = body.priorityOrder === undefined ? [] : body.priorityOrder;
  if (!Array.isArray(priorityOrder) ||
      priorityOrder.some((category) => !CATEGORIES.includes(category)) ||
      new Set(priorityOrder).size !== priorityOrder.length) {
    error('priorityOrder must contain unique known categories');
  }
  parsed.priorityOrder = [...priorityOrder];
  const nonEmpty = new Set(CATEGORIES.filter((key) => parsed[key].length));
  if (parsed.priorityOrder.some((key) => !nonEmpty.has(key)) ||
      parsed.priorityOrder.length !== nonEmpty.size) {
    error('priorityOrder must list exactly the categories with values');
  }
  if (parsed.preferredDays.some((day) => parsed.avoidedDays.includes(day))) {
    error('A day cannot be both preferred and avoided');
  }
  if (parsed.daysOff.some((day) => parsed.preferredDays.includes(day))) {
    error('A day cannot be both off and preferred');
  }
  if (body.note !== undefined && typeof body.note !== 'string') error('note must be a string');
  parsed.note = (body.note ?? '').trim();
  if (parsed.note.length > 500) error('note must be at most 500 characters');
  return parsed;
};

export const preferenceDto = (doc) => ({
  id: doc?._id ? String(doc._id) : null,
  updatedAt: doc?.updatedAt ? new Date(doc.updatedAt).toISOString() : null,
  ...DEFAULTS,
  ...(doc ? {
    preferredDays: [...(doc.preferredDays ?? [])],
    avoidedDays: [...(doc.avoidedDays ?? [])],
    preferredTimes: (doc.preferredTimes ?? []).map(({ start, end }) => ({ start, end })),
    avoidedTimes: (doc.avoidedTimes ?? []).map(({ start, end }) => ({ start, end })),
    preferredGroups: [...(doc.preferredGroups ?? [])],
    daysOff: [...(doc.daysOff ?? [])],
    priorityOrder: [...(doc.priorityOrder ?? [])],
    note: doc.note ?? '',
  } : {}),
});

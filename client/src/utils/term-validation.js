export const TERM_SEASONS = ['Winter', 'Spring', 'Summer'];
export const TERM_DATE_FIELDS = [
  { name: 'termStart', label: 'Term start' },
  { name: 'termEnd', label: 'Term end' },
  { name: 'teachingStart', label: 'Teaching start' },
  { name: 'teachingEnd', label: 'Teaching end' },
  { name: 'advisingDeadline', label: 'Advising deadline' },
  { name: 'swapDeadline', label: 'Whole-schedule swap deadline' },
];

export function groupTermErrors(details = []) {
  const errors = {};
  for (const { path, message } of details) {
    if (!path || typeof message !== 'string') continue;
    errors[path] ??= [];
    if (!errors[path].includes(message)) errors[path].push(message);
  }
  return errors;
}

export function validateTerm(values) {
  const details = [];
  const add = (path, message) => details.push({ path, message });
  const yearFormatValid = /^\d{4}\/\d{4}$/.test(values.academicYear);
  const yearValid = yearFormatValid && Number(values.academicYear.slice(5)) === Number(values.academicYear.slice(0, 4)) + 1;
  if (!yearFormatValid) add('academicYear', 'Academic year must look like 2026/2027.');
  else if (!yearValid) add('academicYear', 'The second year must be the first year + 1.');
  const seasonValid = TERM_SEASONS.includes(values.season);
  if (!seasonValid) add('season', 'Season must be Winter, Spring or Summer.');
  const validDates = {};
  for (const { name, label } of TERM_DATE_FIELDS) {
    const value = values[name];
    if (!value) add(name, `${label} is required.`);
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) add(name, `${label} must be a valid calendar date.`);
    else validDates[name] = value;
  }
  const { termStart, termEnd, teachingStart, teachingEnd, advisingDeadline, swapDeadline } = validDates;
  if (yearFormatValid && seasonValid && termStart) {
    const expected = Number(values.academicYear.slice(values.season === 'Winter' ? 0 : 5, values.season === 'Winter' ? 4 : 9));
    if (Number(termStart.slice(0, 4)) !== expected) add('termStart', `${values.season} ${values.academicYear} must start in ${expected}.`);
  }
  if (termStart && termEnd && termEnd <= termStart) add('termEnd', 'Term end must be after term start.');
  if (teachingStart && teachingEnd && teachingEnd <= teachingStart) add('teachingEnd', 'Teaching end must be after teaching start.');
  if (teachingStart && termStart && teachingStart < termStart) add('teachingStart', 'Teaching start must be on or after term start.');
  if (teachingEnd && termEnd && teachingEnd > termEnd) add('teachingEnd', 'Teaching end must be on or before term end.');
  if (advisingDeadline && termEnd && advisingDeadline > termEnd) add('advisingDeadline', 'The advising deadline must be on or before the term end.');
  if (swapDeadline && termEnd && swapDeadline > termEnd) add('swapDeadline', 'The swap deadline must be on or before the term end.');
  return groupTermErrors(details);
}

export const TERM_DEPENDENT_FIELDS = {
  academicYear: ['academicYear', 'termStart'], season: ['season', 'termStart'],
  termStart: ['termStart', 'termEnd', 'teachingStart'],
  termEnd: ['termEnd', 'teachingEnd', 'advisingDeadline', 'swapDeadline'],
  teachingStart: ['teachingStart', 'teachingEnd'], teachingEnd: ['teachingEnd', 'teachingStart'],
  advisingDeadline: ['advisingDeadline'], swapDeadline: ['swapDeadline'],
};

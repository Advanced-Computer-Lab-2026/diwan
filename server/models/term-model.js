import mongoose from 'mongoose';
import { SEASONS, ACADEMIC_YEAR_PATTERN, UNIVERSITY_TIMEZONE } from '../config/constants.js';

// Dates are stored as UTC midnight of the chosen day, so the first 10 ISO characters are the day.
const toDateKey = (date) => date.toISOString().slice(0, 10);

export const todayKey = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: UNIVERSITY_TIMEZONE }).format(new Date());

// Deadlines are inclusive: an action is still allowed on the deadline day itself.
export const isDeadlineOpen = (deadline) => Boolean(deadline) && todayKey() <= toDateKey(deadline);

// Each rule requires `later` to come after `earlier`; the error is reported on `field`.
// The model checks these (not zod) because a PATCH changes some dates and keeps the stored ones.
const DATE_ORDER_RULES = [
  { field: 'endDate', earlier: 'startDate', later: 'endDate', message: 'The term must end after it starts.' },
  { field: 'teachingStartDate', earlier: 'startDate', later: 'teachingStartDate', allowEqual: true, message: 'Teaching cannot start before the term starts.' },
  { field: 'teachingEndDate', earlier: 'teachingStartDate', later: 'teachingEndDate', message: 'Teaching must end after it starts.' },
  { field: 'teachingEndDate', earlier: 'teachingEndDate', later: 'endDate', allowEqual: true, message: 'Teaching cannot end after the term ends.' },
  { field: 'advisingDeadline', earlier: 'advisingDeadline', later: 'endDate', allowEqual: true, message: 'The advising deadline cannot be after the term ends.' },
  { field: 'swapDeadline', earlier: 'swapDeadline', later: 'endDate', allowEqual: true, message: 'The swap deadline cannot be after the term ends.' },
];

const requiredDate = (label) => ({ type: Date, required: [true, `${label} is required.`] });

// One academic term (reqs 16-17). Offerings, templates, schedules and deadlines all hang off a term.
const termSchema = new mongoose.Schema(
  {
    academicYear: {
      type: String,
      required: [true, 'Academic year is required.'],
      trim: true,
      match: [ACADEMIC_YEAR_PATTERN, 'Academic years look like 2026/2027.'],
      validate: {
        validator: (value) => Number(value.slice(5)) === Number(value.slice(0, 4)) + 1,
        message: 'The second year must directly follow the first, e.g. 2026/2027.',
      },
    },
    season: {
      type: String,
      required: [true, 'Season is required.'],
      enum: { values: SEASONS, message: 'Season must be Winter, Spring or Summer.' },
    },
    startDate: requiredDate('Term start date'),
    endDate: requiredDate('Term end date'),
    teachingStartDate: requiredDate('Teaching start date'),
    teachingEndDate: requiredDate('Teaching end date'),
    advisingDeadline: requiredDate('Advising deadline'),
    swapDeadline: requiredDate('Swap deadline'),
  },
  {
    timestamps: true,
    toJSON: { virtuals: true, versionKey: false },
    toObject: { virtuals: true },
  },
);

// Only one Winter 2026/2027, one Spring 2026/2027, etc.
termSchema.index({ academicYear: 1, season: 1 }, { unique: true });
termSchema.index({ startDate: -1 });

const formatDay = (date) =>
  date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

termSchema.pre('validate', async function () {
  let hasOrderError = false;
  for (const rule of DATE_ORDER_RULES) {
    const earlier = this[rule.earlier];
    const later = this[rule.later];
    if (!earlier || !later) continue;

    const isValid = rule.allowEqual ? later >= earlier : later > earlier;
    if (!isValid) {
      this.invalidate(rule.field, rule.message);
      hasOrderError = true;
    }
  }

  if (!this.startDate || !this.endDate || hasOrderError) return;

  // Winter starts in the first year of the academic year; Spring and Summer in the second.
  if (this.academicYear && SEASONS.includes(this.season)) {
    const [firstYear, secondYear] = this.academicYear.split('/').map(Number);
    const expectedYear = this.season === 'Winter' ? firstYear : secondYear;
    if (this.startDate.getUTCFullYear() !== expectedYear) {
      this.invalidate('startDate', `${this.season} ${this.academicYear} must start in ${expectedYear}.`);
      return;
    }
  }

  // Two terms cannot share a day, so "the term running today" is never ambiguous.
  const overlapping = await this.constructor.findOne({
    _id: { $ne: this._id },
    startDate: { $lte: this.endDate },
    endDate: { $gte: this.startDate },
  });
  if (overlapping) {
    this.invalidate(
      'startDate',
      `These dates overlap ${overlapping.name} (${formatDay(overlapping.startDate)} to ${formatDay(overlapping.endDate)}).`,
    );
  }
});

termSchema.virtual('name').get(function () {
  return `${this.season} ${this.academicYear}`;
});

termSchema.virtual('isAdvisingOpen').get(function () {
  return isDeadlineOpen(this.advisingDeadline);
});

termSchema.virtual('isSwapOpen').get(function () {
  return isDeadlineOpen(this.swapDeadline);
});

// The term running today, or else the next one to start (advising happens before a term starts).
// Returns null when no current or upcoming term exists.
termSchema.statics.findCurrent = async function () {
  const today = new Date(`${todayKey()}T00:00:00.000Z`);
  const running = await this.findOne({ startDate: { $lte: today }, endDate: { $gte: today } });
  if (running) return running;
  return this.findOne({ startDate: { $gt: today } }).sort({ startDate: 1 });
};

const Term = mongoose.model('Term', termSchema);

export default Term;

import GraduationPlan from '../models/graduation-plan.js';
import { getAllowance, getStandardAllowance } from './credit-hours.js';

const MAXIMUM_TOTAL_HOURS = 34;
const HOURS_ABOVE_STANDARD = 3;
const REPEATED_PRICE_PER_HOUR = 1000;
const NEW_PRICE_PER_HOUR = 800;

export const isProbation = ({ gpa }) => gpa != null && gpa >= 3.7;

// Req 83 / 113: an Accepted graduation plan is the Coordinator's confirmation that the student can
// finish within one year, so the 34-hour total applies instead of the +3-over-standard cap.
export const isGraduatingWithinYear = async (studentId) =>
  Boolean(await GraduationPlan.exists({ studentId: studentId?._id ?? studentId, status: 'Accepted' }));

// Req 83: the most hours a student may reach in total. Probation students cannot get an increase.
export const getExtraHoursLimit = ({ currentSemester, gpa }, { graduatingWithinYear = false } = {}) => {
  const standard = getStandardAllowance(currentSemester);
  if (standard == null) return null;
  if (isProbation({ gpa })) return getAllowance({ currentSemester, gpa });
  return graduatingWithinYear ? MAXIMUM_TOTAL_HOURS : Math.min(standard + HOURS_ABOVE_STANDARD, MAXIMUM_TOTAL_HOURS);
};

// Loads the Accepted-plan flag, then applies getExtraHoursLimit
export const getStudentExtraHoursLimit = async (student) =>
  getExtraHoursLimit(student, { graduatingWithinYear: await isGraduatingWithinYear(student._id) });

export const pricePerHour = (isRepeated) => (isRepeated ? REPEATED_PRICE_PER_HOUR : NEW_PRICE_PER_HOUR);

// Req 83-84: the itemized cost of a request
export const priceExtraHours = (courses) => {
  const items = courses.map((course) => {
    const hourPrice = course.pricePerHour ?? pricePerHour(course.isRepeated);
    return { ...course, pricePerHour: hourPrice, subtotal: course.creditHours * hourPrice };
  });
  return {
    items,
    totalHours: items.reduce((total, item) => total + item.creditHours, 0),
    totalCost: items.reduce((total, item) => total + item.subtotal, 0),
  };
};

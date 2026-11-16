// Req 90-93: an approved request can still be settled while it awaits a choice or after a failed gateway payment
export const PAYABLE_SETTLEMENT_STATUSES = Object.freeze(['Awaiting Payment Choice', 'Failed']);

// Req 87, 91-92: approval alone activates nothing; the hours count once paid or deferred
export const ACTIVE_SETTLEMENT_STATUSES = Object.freeze(['Paid', 'Deferred to Next Installment']);

export const isExtraHoursPayable = ({ status, settlementStatus }) =>
  status === 'Approved' && PAYABLE_SETTLEMENT_STATUSES.includes(settlementStatus);

export const isExtraHoursActive = ({ status, settlementStatus }) =>
  status === 'Approved' && ACTIVE_SETTLEMENT_STATUSES.includes(settlementStatus);

const idOf = (courseId) => String(courseId?._id ?? courseId);

// Req 91-92: the extra hours and courses a student's requests have activated (for the draft-course and slot rules)
export const getActivatedExtraHours = (requests) => {
  const courses = requests.filter(isExtraHoursActive).flatMap((request) => request.courses);
  return {
    creditHours: courses.reduce((total, course) => total + course.creditHours, 0),
    courseIds: [...new Set(courses.map((course) => idOf(course.courseId)))],
  };
};

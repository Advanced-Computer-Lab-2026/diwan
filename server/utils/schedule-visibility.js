// Req 31: which schedule statuses a student may see of their own schedule.
// Normal students only ever have processed schedules (built from a published template).
// Advising students see a completed draft once it is Ready for Student Review; incomplete drafts stay hidden.
export const STUDENT_VISIBLE_STATUSES = Object.freeze({
  Normal: ['Processed'],
  Advising: ['Ready for Student Review', 'Processed'],
});

// Advisors, Coordinators and Administrators may view any student's schedule in any status.
// Administrators get read-only access, which holds because every schedule-view route is a GET.
const STAFF_ROLES = ['advisor', 'coordinator', 'admin'];

// Returns 'allowed', 'forbidden' (someone else's schedule) or 'not-ready' (own schedule, not visible yet).
export function getScheduleAccess(viewer, student, schedule) {
  if (STAFF_ROLES.includes(viewer?.role)) return 'allowed';
  if (viewer?.role !== 'student' || String(viewer._id) !== String(student?._id)) return 'forbidden';

  const visibleStatuses = STUDENT_VISIBLE_STATUSES[student.studentType] ?? [];
  return visibleStatuses.includes(schedule?.status) ? 'allowed' : 'not-ready';
}

// Req 49: only the final, processed schedule can be downloaded or printed.
export const canDownloadSchedule = (schedule) => schedule?.status === 'Processed';

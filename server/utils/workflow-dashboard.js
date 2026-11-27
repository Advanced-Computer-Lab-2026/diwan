import { isExtraHoursPayable } from './extra-hours-activation.js';

export const awaitingRequestDto = (type, label, status, date, id) => ({
  ...(id ? { id: String(id) } : {}),
  type,
  label,
  status,
  date: date ? new Date(date).toISOString() : null,
});

export const awaitingRequestTypes = [
  'Swap',
  'Slot change',
  'Extra-hours approval',
  'Extra-hours payment',
  'Mandatory-course removal',
  'Exit exam',
  'Graduation plan',
];

export const buildAwaitingRequests = ({
  swapRequests = [],
  slotChanges = [],
  extraHours = [],
  mandatoryRemovals = [],
  exitExams = [],
  graduationPlans = [],
} = {}) => {
  const awaiting = [];
  for (const request of swapRequests) {
    if (request.status === 'Open') {
      awaiting.push(awaitingRequestDto('Swap', 'Open schedule swap', 'Open', request.createdAt));
    }
  }
  for (const request of slotChanges) {
    if (request.status === 'Pending') {
      awaiting.push(awaitingRequestDto('Slot change', 'Pending slot-change request', 'Pending', request.createdAt, request._id));
    }
  }
  for (const request of extraHours) {
    if (request.status === 'Pending') {
      awaiting.push(awaitingRequestDto('Extra-hours approval', 'Pending extra-hours request', 'Pending', request.createdAt, request._id));
    } else if (isExtraHoursPayable(request)) {
      awaiting.push(awaitingRequestDto(
        'Extra-hours payment',
        'Extra-hours payment choice',
        request.settlementStatus,
        request.decidedAt ?? request.updatedAt ?? request.createdAt,
        request._id,
      ));
    }
  }
  for (const request of mandatoryRemovals) {
    if (request.status === 'Pending') {
      awaiting.push(awaitingRequestDto(
        'Mandatory-course removal',
        'Pending mandatory-course removal',
        'Pending',
        request.createdAt,
        request._id,
      ));
    }
  }
  for (const request of exitExams) {
    if (request.status === 'Pending') {
      awaiting.push(awaitingRequestDto('Exit exam', 'Pending exit-exam request', 'Pending', request.createdAt, request._id));
    }
  }
  for (const request of graduationPlans) {
    if (request.status === 'Submitted') {
      awaiting.push(awaitingRequestDto(
        'Graduation plan',
        'Graduation plan awaiting Coordinator decision',
        'Submitted',
        request.submittedAt ?? request.updatedAt ?? request.createdAt,
        request._id,
      ));
    }
  }
  return awaiting.sort((first, second) => {
    const firstDate = first.date ? new Date(first.date).getTime() : 0;
    const secondDate = second.date ? new Date(second.date).getTime() : 0;
    return secondDate - firstDate || first.type.localeCompare(second.type);
  });
};

const grouped = (items, keyOf) => {
  const map = new Map();
  for (const item of items) {
    const key = keyOf(item);
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(item.studentId);
  }
  return [...map.entries()].map(([key, ids]) => ({
    key,
    count: ids.size,
    studentIds: [...ids].sort(),
  })).sort((first, second) => first.key.localeCompare(second.key));
};

export const groupWorkflowDashboard = (students) => {
  const studentType = grouped(
    students.map((student) => ({ studentId: student.studentId, key: student.studentType })),
    (item) => item.key,
  ).map((group) => ({
    ...group,
    awaitingCount: students.filter((student) =>
      student.studentType === group.key && student.awaiting.length > 0
    ).length,
  }));
  const advisor = grouped(
    students.map((student) => ({
      studentId: student.studentId,
      key: student.advisor?.fullName ?? 'Unassigned',
    })),
    (item) => item.key,
  ).map((group) => ({
    ...group,
    awaitingCount: students.filter((student) =>
      (student.advisor?.fullName ?? 'Unassigned') === group.key && student.awaiting.length > 0
    ).length,
  }));
  const requests = students.flatMap((student) =>
    student.awaiting.map((request) => ({ studentId: student.studentId, key: request.type }))
  );
  const requestType = grouped(requests, (item) => item.key).map((group) => ({
    ...group,
    awaitingCount: group.studentIds.length,
  }));
  return { studentType, requestType, advisor };
};

export const workflowDashboardTotals = (students) => ({
  students: students.length,
  awaitingRequests: students.reduce((total, student) => total + student.awaiting.length, 0),
});

export const filterWorkflowDashboardRows = (students, { q = '', status = '', requestType = '' } = {}) => {
  const query = q.trim().toLowerCase();
  return students.filter((student) => {
    if (query && !student.studentId.toLowerCase().includes(query) &&
      !student.fullName.toLowerCase().includes(query)) return false;
    if (status && student.workflowStatus !== status) return false;
    if (requestType && !student.awaiting.some((request) => request.type === requestType)) return false;
    return true;
  });
};

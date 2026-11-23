import mongoose from 'mongoose';
import Student from '../models/student.js';
import Advisor from '../models/advisor.js';
import StudentSchedule from '../models/student-schedule.js';
import AcademicTerm from '../models/academic-term.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import SwapRequest from '../models/swap-request.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import ExtraHoursRequest from '../models/extra-hours-request.js';
import MandatoryCourseRemoval from '../models/mandatory-course-removal.js';
import ExitExamRequest from '../models/exit-exam-request.js';
import {
  BLOCKING_STEPS, WORKFLOW_STATUSES, getWorkflowContext, getWorkflowLastUpdated, getWorkflowStatus,
} from '../services/student-workflow.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';
import { PAYABLE_SETTLEMENT_STATUSES } from './extra-hours-activation.js';
import { pickCurrentTerm } from './schedule-view.js';

export const workflowStates = [...new Set(Object.values(WORKFLOW_STATUSES).flat())];
export const blockingSteps = Object.values(BLOCKING_STEPS);

// Req 52: requests still waiting on someone, and the student type that can have each one
export const PENDING_REQUEST_TYPES = Object.freeze([
  { value: 'slotChange', label: 'Slot-change request', studentType: 'Advising' },
  { value: 'extraHours', label: 'Extra-hours request', studentType: 'Advising' },
  { value: 'mandatoryCourseRemoval', label: 'Mandatory-course removal', studentType: 'Advising' },
  { value: 'paymentChoice', label: 'Extra-hours payment choice', studentType: 'Advising' },
  { value: 'exitExam', label: 'Exit-exam request', studentType: 'Advising' },
  { value: 'swap', label: 'Swap request', studentType: 'Normal' },
]);

const filterKeys = [
  'studentType', 'advisor', 'major', 'currentSemester', 'academicStanding',
  'workflowStatus', 'blockingStep', 'accountStatus', 'advisingReason', 'pendingRequestType',
];
const advisingReasonValues = Student.schema.path('advisingReasons').embeddedSchemaType.enumValues;

export const parseStudentQuery = (query) => {
  for (const [key, value] of Object.entries(query)) {
    if (!['q', 'page', ...filterKeys].includes(key) || typeof value !== 'string') {
      throw new Error('Query parameters must be known, single string values');
    }
  }
  const parsed = { ...query, q: (query.q ?? '').trim(), page: 1 };
  if (parsed.q.length > 200) throw new Error('Search must be at most 200 characters');
  if (query.page !== undefined) {
    if (!/^[1-9]\d*$/.test(query.page) || !Number.isSafeInteger(Number(query.page)) ||
        !Number.isSafeInteger((Number(query.page) - 1) * 25)) {
      throw new Error('Page must be a positive integer');
    }
    parsed.page = Number(query.page);
  }
  const enums = {
    studentType: ['Normal', 'Advising'],
    major: ['CS', 'DMET', 'undeclared'],
    academicStanding: ['Good', 'Probation', 'not-available'],
    workflowStatus: [...workflowStates, 'not-available'],
    blockingStep: [...blockingSteps, 'not-available'],
    accountStatus: ['active', 'inactive'],
    pendingRequestType: [...PENDING_REQUEST_TYPES.map((type) => type.value), 'none'],
  };
  for (const [key, values] of Object.entries(enums)) {
    if (parsed[key] && !values.includes(parsed[key])) throw new Error(`Invalid ${key}`);
  }
  if (parsed.advisor && parsed.advisor !== 'unassigned' && parsed.advisor !== 'me' &&
      !/^[a-f\d]{24}$/i.test(parsed.advisor)) {
    throw new Error('Advisor must be an ObjectId, me, or unassigned');
  }
  if (parsed.advisingReason && !advisingReasonValues.includes(parsed.advisingReason)) {
    throw new Error('Invalid advisingReason');
  }
  if (parsed.currentSemester && (!/^[1-9]\d*$/.test(parsed.currentSemester) ||
      !Number.isSafeInteger(Number(parsed.currentSemester)))) {
    throw new Error('Current semester must be a positive integer');
  }
  return parsed;
};

// The same term the weekly schedule uses: the one running today, otherwise the next
// one to start, otherwise the most recently started. A term that has not started yet
// still has schedules, so it is the source of the workflow status.
export const currentTerm = async () => {
  const terms = await AcademicTerm.find()
    .select('_id season academicYear termStart termEnd advisingDeadline swapDeadline').lean();
  return pickCurrentTerm(terms);
};

// Req 52: the pending request types of each student, keyed by student id. Term requests come from
// the current term; exit exams belong to no term.
export const pendingRequestTypesByStudent = async (studentIds, term) => {
  const student = { studentId: { $in: studentIds } };
  const inTerm = term ? { ...student, termId: term._id } : null;
  // Req 38: an open swap past the swap deadline day is already expired
  const swapOpen = term && isDeadlineOpen(term.swapDeadline);
  const sources = [
    ['exitExam', ExitExamRequest, { ...student, status: 'Pending' }],
    ...(inTerm ? [
      ['slotChange', SlotChangeRequest, { ...inTerm, status: 'Pending' }],
      ['extraHours', ExtraHoursRequest, { ...inTerm, status: 'Pending' }],
      ['mandatoryCourseRemoval', MandatoryCourseRemoval, { ...inTerm, status: 'Pending' }],
      ['paymentChoice', ExtraHoursRequest, {
        ...inTerm, status: 'Approved', settlementStatus: { $in: PAYABLE_SETTLEMENT_STATUSES },
      }],
      ...(swapOpen ? [['swap', SwapRequest, { ...inTerm, status: 'Open' }]] : []),
    ] : []),
  ];
  const results = await Promise.all(sources.map(([, Model, filter]) => Model.distinct('studentId', filter)));
  const byStudent = new Map();
  sources.forEach(([type], index) => {
    for (const id of results[index]) {
      const key = String(id);
      if (!byStudent.has(key)) byStudent.set(key, new Set());
      byStudent.get(key).add(type);
    }
  });
  return byStudent;
};

export const termDto = (term) => term ? {
  id: String(term._id), season: term.season, academicYear: term.academicYear,
} : null;

export const studentScope = (role) => ({
  role: 'student', ...(role === 'advisor' ? { studentType: 'Advising' } : {}),
});

export const directoryPipeline = (scope, term) => [
  { $match: scope },
  // Explicit projection also prevents aggregation (which ignores select:false) leaking secrets.
  { $project: {
    studentId: 1, fullName: 1, email: 1, studentType: 1, major: 1, currentSemester: 1,
    advisingReasons: 1,
    advisorId: 1, gpa: 1, isActive: 1, updatedAt: 1, createdAt: 1,
  } },
  ...(term ? [{ $lookup: {
    from: StudentSchedule.collection.name,
    let: { student: '$_id' },
    pipeline: [
      { $match: { termId: term._id, $expr: { $eq: ['$studentId', '$$student'] } } },
      { $project: { status: 1, templateId: 1, slotIds: 1, updatedAt: 1 } },
    ],
    as: 'schedules',
  } }, { $set: { schedule: { $arrayElemAt: ['$schedules', 0] } } }] : []),
  { $lookup: {
    from: Advisor.collection.name,
    let: { advisor: '$advisorId' },
    pipeline: [
      { $match: { role: 'advisor', $expr: { $eq: ['$_id', '$$advisor'] } } },
      { $project: { _id: 0, id: { $toString: '$_id' }, fullName: 1, email: 1 } },
    ],
    as: 'advisors',
  } },
  { $set: {
    advisor: { $ifNull: [{ $arrayElemAt: ['$advisors', 0] }, null] },
    academicStanding: { $cond: [
      { $eq: [{ $ifNull: ['$gpa', null] }, null] }, 'Not available',
      { $cond: [{ $gte: ['$gpa', 3.7] }, 'Probation', 'Good'] },
    ] },
  } },
];

const latestDate = (...values) => {
  const times = values.filter(Boolean).map((value) => new Date(value).getTime());
  return times.length ? new Date(Math.max(...times)) : null;
};

// Req 6: each student in scope with the workflow status, blocking step and last update derived
// from the current term's schedule and workflow events, plus their pending request types (req 52)
export const loadDirectoryRows = async (scope, term) => {
  const students = await Student.aggregate(directoryPipeline(scope, term));
  const ids = students.map((student) => student._id);
  const [events, pending] = await Promise.all([
    term ? StudentWorkflowEvent.find({ termId: term._id, studentId: { $in: ids } })
      .select('studentId scope state referenceId createdAt').lean() : [],
    pendingRequestTypesByStudent(ids, term),
  ]);
  const eventsByStudent = new Map();
  for (const event of events) {
    const key = String(event.studentId);
    if (!eventsByStudent.has(key)) eventsByStudent.set(key, []);
    eventsByStudent.get(key).push(event);
  }
  return students.map((student) => {
    const own = eventsByStudent.get(String(student._id)) ?? [];
    const schedule = student.schedule ?? null;
    const workflow = term
      ? getWorkflowStatus(student, schedule, getWorkflowContext(own, schedule, term))
      : { workflowStatus: null, blockingStep: null };
    return {
      ...student,
      ...workflow,
      pendingRequestTypes: [...(pending.get(String(student._id)) ?? [])],
      lastUpdated: latestDate(student.updatedAt, student.createdAt, getWorkflowLastUpdated(schedule, own)),
    };
  });
};

export async function workflowStatusFor(studentId) {
  const [student] = await loadDirectoryRows({ _id: studentId }, await currentTerm());
  return student?.workflowStatus ?? null;
}

export const studentMatch = (query) => {
  const match = {};
  if (query.q) {
    const literal = query.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    match.$or = ['fullName', 'email', 'studentId'].map((key) => ({
      [key]: { $regex: literal, $options: 'i' },
    }));
  }
  if (query.studentType) match.studentType = query.studentType;
  if (query.advisor) {
    if (query.advisor === 'unassigned') {
      match.studentType = 'Advising';
      match.advisorId = null;
      // Preserve AND semantics for the contradictory Normal + unassigned filters.
      if (query.studentType === 'Normal') match._id = { $exists: false };
    } else match.advisorId = new mongoose.Types.ObjectId(query.advisor);
  }
  if (query.major) match.major = query.major === 'undeclared' ? null : query.major;
  if (query.advisingReason) match.advisingReasons = { $in: [query.advisingReason] };
  if (query.currentSemester) match.currentSemester = Number(query.currentSemester);
  if (query.accountStatus) match.isActive = query.accountStatus === 'active';
  if (query.academicStanding === 'not-available') match.gpa = null;
  if (query.academicStanding === 'Probation') match.gpa = { $gte: 3.7 };
  if (query.academicStanding === 'Good') match.gpa = { $ne: null, $lt: 3.7 };
  return match;
};

// Filters on derived values, applied to rows from loadDirectoryRows
export const matchesWorkflowFilters = (row, query) => {
  for (const key of ['workflowStatus', 'blockingStep']) {
    if (query[key] && row[key] !== (query[key] === 'not-available' ? null : query[key])) return false;
  }
  if (query.pendingRequestType === 'none') return row.pendingRequestTypes.length === 0;
  if (query.pendingRequestType) return row.pendingRequestTypes.includes(query.pendingRequestType);
  return true;
};

export const compareDirectoryRows = (a, b) => {
  const nameA = (a.fullName ?? '').toLowerCase();
  const nameB = (b.fullName ?? '').toLowerCase();
  if (nameA !== nameB) return nameA < nameB ? -1 : 1;
  if (a.studentId !== b.studentId) return (a.studentId ?? '') < (b.studentId ?? '') ? -1 : 1;
  return String(a._id) < String(b._id) ? -1 : 1;
};

export const studentDto = (student) => ({
  id: String(student._id),
  studentId: student.studentId,
  fullName: student.fullName,
  email: student.email,
  studentType: student.studentType,
  major: student.major ?? null,
  currentSemester: student.currentSemester,
  advisingReasons: student.advisingReasons ?? [],
  advisor: student.advisor ?? null,
  academicStanding: student.academicStanding,
  accountStatus: student.isActive ? 'Active' : 'Inactive',
  workflowStatus: student.workflowStatus ?? null,
  blockingStep: student.blockingStep ?? null,
  lastUpdated: student.lastUpdated ? new Date(student.lastUpdated).toISOString() : null,
});

const advisingReasonLabels = {
  probation: 'Probation',
  failedCourses: 'Failed courses',
  unattendedCourses: 'Unattended courses',
  undeclaredMajor: 'Undeclared major',
  transfer: 'Transfer',
};
const labels = {
  studentType: 'student types', advisor: 'advisors', major: 'majors', currentSemester: 'semesters',
  academicStanding: 'academic standings', workflowStatus: 'workflow statuses',
  blockingStep: 'blocking steps', accountStatus: 'account statuses',
  advisingReason: 'advising reasons', pendingRequestType: 'pending request types',
};
const distinct = (values) => {
  const seen = new Map();
  for (const value of values) seen.set(JSON.stringify(value ?? null), value ?? null);
  return [...seen.values()];
};

// Options come from every row in the caller's scope, so they do not shrink with the filters
export const buildFilterOptions = (rows, user = null) => {
  const studentTypes = distinct(rows.map((row) => row.studentType));
  return Object.fromEntries(filterKeys.map((key) => {
    let options;
    if (key === 'advisor') {
      const advisors = new Map(rows.filter((row) => row.advisor).map((row) => [row.advisor.id, row.advisor]));
      options = [...advisors.values()].map((advisor) => ({ value: advisor.id, label: advisor.fullName }));
      if (rows.some((row) => row.studentType === 'Advising' && !row.advisorId)) {
        options.push({ value: 'unassigned', label: 'Unassigned' });
      }
    } else if (key === 'pendingRequestType') {
      options = [
        ...PENDING_REQUEST_TYPES.filter((type) => studentTypes.includes(type.studentType))
          .map(({ value, label }) => ({ value, label })),
        { value: 'none', label: 'No pending request' },
      ];
    } else if (key === 'advisingReason') {
      options = distinct(rows.flatMap((row) => row.advisingReasons ?? [])).filter(Boolean).map((value) => ({
        value, label: advisingReasonLabels[value] ?? value,
      }));
    } else {
      const values = key === 'workflowStatus'
        ? [...studentTypes.flatMap((type) => WORKFLOW_STATUSES[type] ?? []), null]
        : distinct(rows.map((row) => key === 'accountStatus' ? (row.isActive ? 'Active' : 'Inactive') : row[key]));
      options = values.map((value) => ({
        value: value == null ? (key === 'major' ? 'undeclared' : 'not-available') :
          value === 'Not available' ? 'not-available' :
          key === 'accountStatus' ? value.toLowerCase() : String(value),
        label: value == null ? (key === 'major' ? 'Undeclared' : 'Not available') : String(value),
      }));
    }
    options.sort((a, b) => key === 'currentSemester' ? Number(a.value) - Number(b.value) :
      a.label.localeCompare(b.label, 'en', { sensitivity: 'base' }) || a.value.localeCompare(b.value));
    if (key === 'advisor' && user?.role === 'advisor') {
      options.unshift({ value: 'me', label: 'My assigned students' });
    }
    return [key, [{ value: '', label: `All ${labels[key]}` }, ...options]];
  }));
};

export const filterOptions = async (scope, term, user = null) => buildFilterOptions(
  await loadDirectoryRows(scope, term), user,
);

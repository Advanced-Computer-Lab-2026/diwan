import mongoose from 'mongoose';
import Student from '../models/student.js';
import Advisor from '../models/advisor.js';
import StudentSchedule from '../models/student-schedule.js';
import AcademicTerm from '../models/academic-term.js';
import { pickCurrentTerm } from './schedule-view.js';

export const workflowStates = [
  'Not Assigned', 'Schedule Assigned', 'Swap Request Open', 'Swap Completed', 'Swap Withdrawn', 'Swap Expired',
  'Not Started', 'Draft', 'Ready for Student Review', 'Change Request Pending', 'Pending Approval',
  'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process', 'Processed', 'Reopened',
];
export const blockingSteps = [
  'Coordinator must assign a group', 'Advisor must start the draft',
  'Advisor assignment', 'Advisor course selection', 'Student review', 'None',
];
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
  if (parsed.pendingRequestType && parsed.pendingRequestType !== 'none') {
    throw new Error('Invalid pendingRequestType');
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
  const terms = await AcademicTerm.find().select('_id season academicYear termStart termEnd').lean();
  return pickCurrentTerm(terms);
};

// Sprint 1 stores no pending requests. Sprint 2 fills this with the students who have one,
// and "No pending request" then excludes them.
export const studentsWithPendingRequests = async () => [];

export async function workflowStatusFor(studentId) {
  const [student] = await Student.aggregate(directoryPipeline({ _id: studentId }, await currentTerm()));
  return student?.workflowStatus ?? null;
}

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
    workflowStatus: term ? { $switch: {
      branches: [
        { case: { $and: [
          { $eq: ['$studentType', 'Normal'] },
          { $eq: [{ $ifNull: ['$schedule', null] }, null] },
        ] }, then: 'Not Assigned' },
        { case: { $and: [
          { $eq: ['$studentType', 'Advising'] },
          { $eq: [{ $ifNull: ['$schedule', null] }, null] },
        ] }, then: 'Not Started' },
        { case: { $eq: ['$studentType', 'Advising'] }, then: { $switch: {
          branches: ['Draft', 'Ready for Student Review', 'Processed'].map((status) => ({
              case: { $eq: ['$schedule.status', status] }, then: status,
            })),
          default: null,
        } } },
        { case: { $and: [
          { $eq: ['$studentType', 'Normal'] },
          { $or: [
            { $eq: ['$schedule.status', 'Processed'] },
            { $and: [
              { $eq: ['$schedule.status', 'Ready for Student Review'] },
              { $ne: [{ $ifNull: ['$schedule.templateId', null] }, null] },
              { $gt: [{ $size: { $ifNull: ['$schedule.slotIds', []] } }, 0] },
            ] },
          ] },
        ] }, then: 'Schedule Assigned' },
      ], default: null,
    } } : null,
    lastUpdated: { $max: ['$updatedAt', '$createdAt', ...(term ? ['$schedule.updatedAt'] : [])] },
  } },
  { $set: {
    blockingStep: { $switch: {
      branches: [
        { case: { $eq: ['$workflowStatus', 'Not Assigned'] }, then: 'Coordinator must assign a group' },
        { case: { $eq: ['$workflowStatus', 'Not Started'] }, then: { $cond: [
          { $eq: [{ $ifNull: ['$advisorId', null] }, null] }, 'Advisor assignment', 'Advisor course selection',
        ] } },
        { case: { $eq: ['$workflowStatus', 'Draft'] }, then: 'Advisor course selection' },
        { case: { $eq: ['$workflowStatus', 'Ready for Student Review'] }, then: 'Student review' },
        { case: { $in: ['$workflowStatus', ['Processed', 'Schedule Assigned']] }, then: 'None' },
      ], default: null,
    } },
  } },
];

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

export const workflowMatch = (query) => Object.fromEntries(
  ['workflowStatus', 'blockingStep'].filter((key) => query[key]).map((key) => [
    key, query[key] === 'not-available' ? null : query[key],
  ])
);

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

export const filterOptions = async (scope, term, user = null) => {
  const [metadata = {}] = await Student.aggregate([
    ...directoryPipeline(scope, term),
    { $group: {
      _id: null,
      studentType: { $addToSet: '$studentType' },
      advisor: { $addToSet: '$advisor' },
      advisingReason: { $addToSet: '$advisingReasons' },
      unassigned: { $max: { $cond: [{ $and: [
        { $eq: ['$studentType', 'Advising'] }, { $eq: [{ $ifNull: ['$advisorId', null] }, null] },
      ] }, 1, 0] } },
      major: { $addToSet: { $ifNull: ['$major', null] } },
      currentSemester: { $addToSet: '$currentSemester' },
      academicStanding: { $addToSet: '$academicStanding' },
      blockingStep: { $addToSet: '$blockingStep' },
      accountStatus: { $addToSet: { $cond: ['$isActive', 'Active', 'Inactive'] } },
    } },
  ]);
  const labels = {
    studentType: 'student types', advisor: 'advisors', major: 'majors', currentSemester: 'semesters',
    academicStanding: 'academic standings', workflowStatus: 'workflow statuses',
    blockingStep: 'blocking steps', accountStatus: 'account statuses',
    advisingReason: 'advising reasons', pendingRequestType: 'pending request types',
  };
  const advisingReasonLabels = {
    probation: 'Probation',
    failedCourses: 'Failed courses',
    unattendedCourses: 'Unattended courses',
    undeclaredMajor: 'Undeclared major',
    transfer: 'Transfer',
  };
  return Object.fromEntries(filterKeys.map((key) => {
    let options;
    if (key === 'advisor') {
      options = (metadata.advisor ?? []).filter(Boolean).map((advisor) => ({
        value: advisor.id, label: advisor.fullName,
      }));
      if (metadata.unassigned) options.push({ value: 'unassigned', label: 'Unassigned' });
    } else if (key === 'pendingRequestType') {
      // TODO: Add request types when request features (Sprint 2) provide real records.
      options = [{ value: 'none', label: 'No pending request' }];
    } else if (key === 'advisingReason') {
      options = [...new Set((metadata.advisingReason ?? []).flat().filter(Boolean))].map((value) => ({
        value, label: advisingReasonLabels[value] ?? value,
      }));
    } else {
      const values = key === 'workflowStatus' ? [
        ...((metadata.studentType ?? []).includes('Advising') ?
          ['Not Started', 'Draft', 'Ready for Student Review', 'Processed'] : []),
        ...((metadata.studentType ?? []).includes('Normal') ? ['Not Assigned', 'Schedule Assigned'] : []),
        null,
      ] : metadata[key] ?? [];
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

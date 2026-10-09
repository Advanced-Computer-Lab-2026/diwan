import mongoose from 'mongoose';
import AcademicTerm from '../models/academic-term.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import '../models/advisor.js';
import { getWorkflowContext, getWorkflowLastUpdated, getWorkflowStatus } from '../services/student-workflow.js';

const STUDENT_TYPES = ['Normal', 'Advising'];
const MAJORS = ['CS', 'DMET'];
const STANDINGS = ['Probation', 'Good Standing'];
const ACCOUNT_STATUSES = ['Active', 'Inactive'];

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readChoice(value, allowedValues, label) {
  if (value === undefined) return undefined;
  if (!allowedValues.includes(value)) {
    throw Object.assign(new Error(`Invalid ${label} filter.`), { status: 400 });
  }
  return value;
}

function readSemester(value) {
  if (value === undefined) return undefined;
  const semester = Number(value);
  if (!Number.isInteger(semester) || semester < 1 || semester > 10) {
    throw Object.assign(new Error('Semester must be an integer from 1 to 10.'), { status: 400 });
  }
  return semester;
}

async function getCurrentTerm() {
  const today = new Date();
  return AcademicTerm.findOne({
    termStart: { $lte: today },
    termEnd: { $gte: today },
  }).sort({ termStart: -1 }).select('_id').lean();
}

async function getCurrentTermWorkflowRecords(students) {
  const term = await getCurrentTerm();
  if (!term || students.length === 0) {
    return { schedules: new Map(), events: new Map() };
  }

  const query = {
    termId: term._id,
    studentId: { $in: students.map((student) => student._id) },
  };
  const [scheduleRecords, eventRecords] = await Promise.all([
    StudentSchedule.find(query).lean(),
    StudentWorkflowEvent.find(query).sort({ createdAt: -1 }).lean(),
  ]);

  const schedules = new Map(scheduleRecords.map((schedule) => [String(schedule.studentId), schedule]));
  const events = new Map();
  eventRecords.forEach((event) => {
    const studentKey = String(event.studentId);
    if (!events.has(studentKey)) events.set(studentKey, []);
    events.get(studentKey).push(event);
  });

  return { schedules, events };
}

function serializeStudent(student, schedule, events = []) {
  const record = student.toObject();
  const workflow = getWorkflowStatus(record, schedule, getWorkflowContext(events, schedule));
  const academicStanding = record.gpa == null
    ? null
    : record.gpa >= 3.7 ? 'Probation' : 'Good Standing';

  return {
    id: String(record._id),
    fullName: record.fullName,
    email: record.email,
    studentId: record.studentId,
    studentType: record.studentType,
    major: record.major,
    currentSemester: record.currentSemester,
    gpa: record.gpa,
    academicStanding,
    advisor: record.advisorId
      ? {
          id: String(record.advisorId._id),
          fullName: record.advisorId.fullName,
          email: record.advisorId.email,
        }
      : null,
    accountStatus: record.isActive ? 'Active' : 'Inactive',
    workflowStatus: workflow.workflowStatus,
    blockingStep: workflow.blockingStep,
    lastUpdated: getWorkflowLastUpdated(schedule, events),
  };
}

function matchesWorkflowFilters(student, workflowStatus, blockingStep) {
  return (!workflowStatus || student.workflowStatus === workflowStatus)
    && (!blockingStep || (student.blockingStep ?? 'None') === blockingStep);
}

export async function listStudents(req, res) {
  try {
    const {
      q,
      studentType,
      advisorId,
      major,
      semester,
      academicStanding,
      workflowStatus,
      blockingStep,
      accountStatus,
    } = req.query;

    const filter = {};
    if (q !== undefined) {
      if (typeof q !== 'string' || q.trim().length > 100) {
        return res.status(400).json({ message: 'Search must be 100 characters or fewer.' });
      }
      const search = new RegExp(escapeRegex(q.trim()), 'i');
      filter.$or = [
        { studentId: search },
        { fullName: search },
        { email: search },
      ];
    }

    const type = readChoice(studentType, STUDENT_TYPES, 'student type');
    if (type) filter.studentType = type;

    const selectedMajor = readChoice(major, [...MAJORS, 'Undeclared'], 'major');
    if (selectedMajor) filter.major = selectedMajor === 'Undeclared' ? null : selectedMajor;

    const selectedSemester = readSemester(semester);
    if (selectedSemester !== undefined) filter.currentSemester = selectedSemester;

    if (advisorId !== undefined) {
      if (advisorId === 'unassigned') filter.advisorId = null;
      else if (mongoose.isValidObjectId(advisorId)) filter.advisorId = advisorId;
      else return res.status(400).json({ message: 'Invalid advisor ID.' });
    }

    const standing = readChoice(academicStanding, STANDINGS, 'academic standing');
    if (standing === 'Probation') filter.gpa = { $gte: 3.7 };
    if (standing === 'Good Standing') filter.gpa = { $lt: 3.7 };

    const account = readChoice(accountStatus, ACCOUNT_STATUSES, 'account status');
    if (account) filter.isActive = account === 'Active';

    const workflow = readChoice(workflowStatus, [
      'Not Assigned', 'Schedule Assigned', 'Swap Request Open', 'Swap Completed',
      'Swap Withdrawn', 'Swap Expired', 'Not Started', 'Draft',
      'Ready for Student Review', 'Change Request Pending', 'Pending Approval',
      'Awaiting Payment Choice', 'Deferred to Next Installment', 'Ready to Process',
      'Processed', 'Reopened',
    ], 'workflow status');
    if (blockingStep !== undefined && (typeof blockingStep !== 'string' || blockingStep.length > 120)) {
      return res.status(400).json({ message: 'Blocking step must be 120 characters or fewer.' });
    }

    const records = await Student.find(filter)
      .select('fullName email isActive studentId studentType major currentSemester gpa advisorId updatedAt')
      .populate('advisorId', 'fullName email')
      .sort({ fullName: 1 });
    const currentTermData = await getCurrentTermWorkflowRecords(records);
    const students = records
      .map((student) => {
        const studentId = String(student._id);
        return serializeStudent(
          student,
          currentTermData.schedules.get(studentId),
          currentTermData.events.get(studentId) ?? [],
        );
      })
      .filter((student) => matchesWorkflowFilters(student, workflow, blockingStep));

    return res.status(200).json({ students });
  } catch (error) {
    return res.status(error.status ?? 500).json({ message: error.message });
  }
}

export async function getStudent(req, res) {
  try {
    const student = await Student.findOne({ studentId: req.params.studentId })
      .select('fullName email isActive studentId studentType major currentSemester gpa advisorId updatedAt')
      .populate('advisorId', 'fullName email');

    if (!student) return res.status(404).json({ message: 'Student not found.' });

    const currentTermData = await getCurrentTermWorkflowRecords([student]);
    const key = String(student._id);
    return res.status(200).json({
      student: serializeStudent(
        student,
        currentTermData.schedules.get(key),
        currentTermData.events.get(key) ?? [],
      ),
    });
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
}

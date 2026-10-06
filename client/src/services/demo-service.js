import {
  academicHistories,
  advisingStudents,
  demoAccounts,
  DEMO_PASSWORD,
  inactiveDemoAccount,
  transcripts,
} from '../data/demo-data.js';
import { canViewAcademicHistory, canViewStudentDirectory } from './access.js';

export { demoAccounts, DEMO_PASSWORD } from '../data/demo-data.js';

function demoError(message, status) {
  return Object.assign(new Error(message), { status });
}

export function getSessionUser(userId) {
  const account = demoAccounts.find((record) => record.id === userId);
  return account ? structuredClone(account) : null;
}

function requireUser(user) {
  // Mock identity only: trust fixture identity, never caller-supplied role/profile fields.
  const account = getSessionUser(user?.id);
  if (!account) throw demoError('Sign in with an active account to continue.', 401);
  return account;
}

function requireStudent(user, studentId) {
  if (!canViewAcademicHistory(user, studentId)) {
    throw demoError('You do not have permission to view this academic record.', 403);
  }
  const student = advisingStudents.find((record) => record.studentId === studentId);
  if (!student) {
    if (demoAccounts.some((record) => record.role === 'normal-student' && record.studentId === studentId)) {
      throw demoError('Academic history is available only for advising students.', 403);
    }
    throw demoError('The requested student was not found.', 404);
  }
  return student;
}

function respond(data, { scenario = 'normal', signal } = {}, emptyData = null) {
  if (signal?.aborted) return Promise.reject(new DOMException('Request aborted.', 'AbortError'));
  if (!['normal', 'empty', 'error', 'loading'].includes(scenario)) {
    return Promise.reject(demoError('Unknown data scenario.', 400));
  }
  return new Promise((resolve, reject) => {
    let timer;
    function cleanup() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
    function abort() {
      cleanup();
      reject(new DOMException('Request aborted.', 'AbortError'));
    }
    signal?.addEventListener('abort', abort, { once: true });
    if (scenario === 'loading') return;
    timer = setTimeout(() => {
      cleanup();
      if (scenario === 'error') {
        reject(demoError('Account service temporarily unavailable. Please try again.', 503));
      } else {
        resolve(structuredClone(scenario === 'empty' ? emptyData : data));
      }
    }, 180);
  });
}

export async function login(email, password, { signal } = {}) {
  if (signal?.aborted) throw new DOMException('Request aborted.', 'AbortError');
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@(student\.)?guc\.edu\.eg$/.test(normalizedEmail)) {
    throw demoError('Use a GUC institutional email ending in @student.guc.edu.eg or @guc.edu.eg.', 400);
  }
  const account = [...demoAccounts, inactiveDemoAccount].find(
    (record) => record.email === normalizedEmail,
  );
  if (!account || password !== DEMO_PASSWORD) {
    throw demoError('The email or password is incorrect.', 401);
  }
  if (account.active === false) {
    throw demoError('This account is inactive. Choose an active account.', 403);
  }
  return respond(getSessionUser(account.id), { signal });
}

export async function getMyProfile(user, options) {
  const account = requireUser(user);
  const profile = advisingStudents.find((student) => student.id === account.id) ?? account;
  return respond(profile, options);
}

export async function getAdvisingStudents(user, options) {
  const account = requireUser(user);
  if (!canViewStudentDirectory(account)) {
    throw demoError('Only Advisors and Coordinators may view the advising student directory.', 403);
  }
  return respond(advisingStudents, options, []);
}

export async function getAcademicHistory(user, studentId, options) {
  const account = requireUser(user);
  const student = requireStudent(account, studentId);
  return respond(academicHistories[student.studentId], options, {
    student,
    completedCourses: [],
    currentCourses: [],
    remainingCourses: [],
    academicYears: [],
  });
}

export async function getTranscript(user, studentId, academicYear, options) {
  const account = requireUser(user);
  const student = requireStudent(account, studentId);
  const record = typeof academicYear === 'string' && Object.hasOwn(transcripts[student.studentId], academicYear)
    ? transcripts[student.studentId][academicYear]
    : null;
  if (!record) throw demoError('The requested academic year was not found.', 404);
  return respond(record, options, { student, academicYear, terms: [] });
}

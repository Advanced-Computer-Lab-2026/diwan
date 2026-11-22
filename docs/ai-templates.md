# File templates

Every new file starts from its template here (rules: `AGENTS.md`). All templates build one example,
**slot-change requests** (reqs 40–48). Rename every form consistently — `slot-change-request`
(files, URLs, CSS prefix), `slotChangeRequest` (variables), `SlotChangeRequest` (models,
components), "slot-change request" (UI text) — and replace fields and rules with your requirement's.
Keep the section order (imports, constants, helpers, exports) and the import order (packages,
models/components, middleware/hooks, services/utils, styles).

## Model: `server/models/slot-change-request.js`

```js
import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const SLOT_CHANGE_REQUEST_STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];

// Req 40: an advising student asks to change one assigned lecture, tutorial or lab group
const slotChangeRequestSchema = new mongoose.Schema(
  {
    studentId: { type: ObjectId, ref: 'Student', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    currentSlotId: { type: ObjectId, ref: 'Slot', required: true },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    status: { type: String, enum: SLOT_CHANGE_REQUEST_STATUSES, default: 'Pending' },
    // Req 48: set when an Advisor or Coordinator decides
    replacementSlotId: { type: ObjectId, ref: 'Slot', default: null },
    decidedBy: { type: ObjectId, ref: 'User', default: null },
    decidedAt: { type: Date, default: null },
    responseNote: { type: String, trim: true, maxlength: 500, default: '' },
  },
  { timestamps: true },
);

slotChangeRequestSchema.index({ studentId: 1, termId: 1, createdAt: -1 });
slotChangeRequestSchema.index({ status: 1, createdAt: -1 });

const SlotChangeRequest = mongoose.model('SlotChangeRequest', slotChangeRequestSchema);

export default SlotChangeRequest;
```

Register it: `import './slot-change-request.js';` at the end of `server/models/index.js`.

## Validators: `server/validators/slot-change-request-validators.js`

```js
import Joi from 'joi';
import { SLOT_CHANGE_REQUEST_STATUSES } from '../models/slot-change-request.js';

const objectId = Joi.string().hex().length(24);
const note = Joi.string().trim().max(500).allow('');

export const idSchema = Joi.object({ id: objectId.required() });

// Req 44-45
export const listQuerySchema = Joi.object({
  q: Joi.string().trim().max(200).allow(''),
  status: Joi.string().valid(...SLOT_CHANGE_REQUEST_STATUSES),
  advisor: objectId,
  from: Joi.date().iso(),
  to: Joi.date().iso().min(Joi.ref('from')),
  page: Joi.number().integer().min(1).default(1),
});

// Req 40
export const createSchema = Joi.object({
  currentSlotId: objectId.required(),
  note,
});

// Req 48
export const decisionSchema = Joi.object({
  decision: Joi.string().valid('Approved', 'Rejected').required(),
  replacementSlotId: objectId.when('decision', { is: 'Approved', then: Joi.required(), otherwise: Joi.forbidden() }),
  responseNote: note,
});
```

## Router: `server/routes/slot-change-request-routes.js`

```js
import { Router } from 'express';
import {
  createSlotChangeRequest,
  decideSlotChangeRequest,
  getMySlotChangeRequests,
  getSlotChangeRequest,
  listSlotChangeRequests,
  withdrawSlotChangeRequest,
} from '../controllers/slot-change-request-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import requireAdvisingMember from '../middleware/require-advising-member.js';
import { validate } from '../middleware/validate.js';
import { createSchema, decisionSchema, idSchema, listQuerySchema } from '../validators/slot-change-request-validators.js';

const router = Router();
const staff = [authorize('advisor', 'coordinator'), requireAdvisingMember];

router.use(protect);

// Req 40-42: the logged-in advising student's own requests
router.get('/me', authorize('student'), getMySlotChangeRequests);
router.post('/me', authorize('student'), validate(createSchema), createSlotChangeRequest);
router.patch('/me/:id/withdraw', authorize('student'), validate(idSchema, 'params'), withdrawSlotChangeRequest);

// Req 43-48: Advisors and Coordinators
router.get('/', ...staff, validate(listQuerySchema, 'query'), listSlotChangeRequests);
router.get('/:id', ...staff, validate(idSchema, 'params'), getSlotChangeRequest);
router.patch('/:id/decision', ...staff, validate(idSchema, 'params'), validate(decisionSchema), decideSlotChangeRequest);

router.use(errorHandler);

export default router;
```

Register it: one import and `app.use('/api/slot-change-requests', slotChangeRequestRoutes);` at the
end of the lists in `server/app.js`.

## Controller: `server/controllers/slot-change-request-controller.js`

```js
import AcademicTerm from '../models/academic-term.js';
import Slot from '../models/slot.js';
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import StudentWorkflowEvent from '../models/student-workflow-event.js';
import AppError from '../utils/app-error.js';
import { notifySlotChangeDecided, notifySlotChangeSubmitted, notifySlotChangeWithdrawn } from '../utils/notifications.js';
import { pickCurrentTerm } from '../utils/schedule-view.js';
import { isDeadlineOpen } from '../validators/catalogue-validators.js';

const PAGE_SIZE = 25;
const STUDENT_FIELDS = 'studentId fullName email advisorId';

// List and detail responses use the same shape
const slotChangeRequestDto = (request) => ({
  id: String(request._id),
  student: {
    studentId: request.studentId.studentId,
    fullName: request.studentId.fullName,
    email: request.studentId.email,
  },
  currentSlotId: String(request.currentSlotId),
  replacementSlotId: request.replacementSlotId ? String(request.replacementSlotId) : null,
  note: request.note,
  status: request.status,
  responseNote: request.responseNote,
  decidedAt: request.decidedAt,
  createdAt: request.createdAt,
  updatedAt: request.updatedAt,
});

const loadCurrentTerm = async () => {
  const term = pickCurrentTerm(await AcademicTerm.find().lean());
  if (!term) throw new AppError(404, 'There is no current academic term');
  return term;
};

// The course code of a group, for notification messages
const courseCodeOf = async (slotId) => {
  const slot = await Slot.findById(slotId)
    .populate({ path: 'offeringId', select: 'courseId', populate: { path: 'courseId', select: 'code' } })
    .lean();
  return slot?.offeringId?.courseId?.code ?? 'a course';
};

const requestPage = (request) => `/slot-change-requests/${request._id}`;

// Req 43: an Advisor acts only on requests from students assigned to them; Coordinators on all
const assertInScope = (user, request) => {
  if (user.role === 'advisor' && String(request.studentId.advisorId) !== String(user._id)) {
    throw new AppError(403, 'This request belongs to a student assigned to another advisor');
  }
};

// Req 41
export const getMySlotChangeRequests = async (req, res) => {
  const items = await SlotChangeRequest.find({ studentId: req.user._id })
    .sort({ createdAt: -1, _id: 1 })
    .populate('studentId', STUDENT_FIELDS)
    .lean();
  return res.json({ items: items.map(slotChangeRequestDto) });
};

// Req 46
export const getSlotChangeRequest = async (req, res) => {
  const request = await SlotChangeRequest.findById(req.validated.id).populate('studentId', STUDENT_FIELDS).lean();
  if (!request) throw new AppError(404, 'Slot-change request not found');
  assertInScope(req.user, request);
  return res.json({ request: slotChangeRequestDto(request) });
};

// Req 42: only the owner, only while pending
export const withdrawSlotChangeRequest = async (req, res) => {
  const request = await SlotChangeRequest.findOneAndUpdate(
    { _id: req.validated.id, studentId: req.user._id, status: 'Pending' },
    { $set: { status: 'Withdrawn' } },
    { returnDocument: 'after' },
  ).populate('studentId', STUDENT_FIELDS);
  if (!request) throw new AppError(409, 'Only your own pending requests can be withdrawn');

  await StudentWorkflowEvent.create({
    studentId: req.user._id, termId: request.termId, scope: 'changeRequest', referenceId: String(request._id), state: 'Resolved',
  });
  // Req 119
  await notifySlotChangeWithdrawn({ student: req.user, courseCode: await courseCodeOf(request.currentSlotId), link: requestPage(request) });
  return res.json({ request: slotChangeRequestDto(request) });
};

// Req 40: only while the schedule is Ready for Student Review and before the advising deadline
export const createSlotChangeRequest = async (req, res) => {
  const student = req.user;
  if (student.studentType !== 'Advising') {
    throw new AppError(403, 'Only advising students can request a slot change');
  }
  const term = await loadCurrentTerm();
  if (!isDeadlineOpen(term.advisingDeadline)) {
    throw new AppError(409, 'The advising deadline has passed');
  }
  const schedule = await StudentSchedule.findOne({ studentId: student._id, termId: term._id }).lean();
  if (schedule?.status !== 'Ready for Student Review') {
    throw new AppError(409, 'You can request a change only while your schedule is ready for review');
  }
  if (!schedule.slotIds.some((id) => String(id) === req.body.currentSlotId)) {
    throw new AppError(400, 'This group is not in your schedule');
  }

  const request = await SlotChangeRequest.create({ ...req.body, studentId: student._id, termId: term._id });
  await StudentWorkflowEvent.create({
    studentId: student._id, termId: term._id, scope: 'changeRequest', referenceId: String(request._id), state: 'Pending',
  });
  // Req 119: the assigned advisor, if any
  await notifySlotChangeSubmitted({ student, courseCode: await courseCodeOf(request.currentSlotId), link: requestPage(request) });

  await request.populate('studentId', STUDENT_FIELDS);
  return res.status(201).json({ request: slotChangeRequestDto(request) });
};

// Req 43-45: Advisors see their assigned students; Coordinators see all
export const listSlotChangeRequests = async (req, res) => {
  const { q, status, from, to, page } = req.validated;
  const filter = {};
  if (status) filter.status = status;
  if (from || to) filter.createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };

  const studentFilter = req.user.role === 'advisor' ? { advisorId: req.user._id } : {};
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    studentFilter.$or = [{ studentId: pattern }, { fullName: pattern }, { email: pattern }];
  }
  if (Object.keys(studentFilter).length) {
    filter.studentId = { $in: await Student.find(studentFilter).distinct('_id') };
  }

  const [items, total] = await Promise.all([
    SlotChangeRequest.find(filter)
      .sort({ createdAt: -1, _id: 1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .populate('studentId', STUDENT_FIELDS)
      .lean(),
    SlotChangeRequest.countDocuments(filter),
  ]);
  return res.json({ items: items.map(slotChangeRequestDto), total, page, pageSize: PAGE_SIZE });
};

// Req 48: only the first decision on a pending request succeeds
export const decideSlotChangeRequest = async (req, res) => {
  const { decision, replacementSlotId = null, responseNote = '' } = req.body;
  const existing = await SlotChangeRequest.findById(req.params.id).populate('studentId', STUDENT_FIELDS).lean();
  if (!existing) throw new AppError(404, 'Slot-change request not found');
  assertInScope(req.user, existing);
  // Revalidate capacity and clashes here, and take the new seat with takeSeats() before approving

  const request = await SlotChangeRequest.findOneAndUpdate(
    { _id: req.params.id, status: 'Pending' },
    { $set: { status: decision, replacementSlotId, responseNote, decidedBy: req.user._id, decidedAt: new Date() } },
    { returnDocument: 'after' },
  ).populate('studentId', STUDENT_FIELDS);
  if (!request) throw new AppError(409, 'This request is no longer pending');

  await StudentWorkflowEvent.create({
    studentId: request.studentId._id, termId: request.termId, scope: 'changeRequest',
    referenceId: String(request._id), state: 'Resolved',
  });
  // Req 117
  await notifySlotChangeDecided({
    student: request.studentId._id, decision, courseCode: await courseCodeOf(request.currentSlotId), responseNote,
  });

  return res.json({ request: slotChangeRequestDto(request) });
};
```

## Pure helper: `server/utils/credit-hours.js` and `credit-hours.test.js`

Helpers take plain values (never `req`, `res`, or models) and get a test file beside them.

```js
// Req 59: standard credit-hour allowance by current semester
const STANDARD_ALLOWANCE = [
  { fromSemester: 8, hours: 24 },
  { fromSemester: 7, hours: 28 },
  { fromSemester: 5, hours: 30 },
  { fromSemester: 3, hours: 34 },
];

export const getStandardAllowance = (semester) =>
  STANDARD_ALLOWANCE.find(({ fromSemester }) => semester >= fromSemester)?.hours ?? null;

// Probation students get 25% fewer hours, rounded up (GPA 3.70 or above on the GUC scale)
export const getAllowance = ({ currentSemester, gpa }) => {
  const standard = getStandardAllowance(currentSemester);
  if (standard == null) return null;
  return gpa != null && gpa >= 3.7 ? Math.ceil(standard * 0.75) : standard;
};
```

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { getAllowance, getStandardAllowance } from './credit-hours.js';

test('standard allowance follows the semester bands', () => {
  assert.equal(getStandardAllowance(3), 34);
  assert.equal(getStandardAllowance(6), 30);
  assert.equal(getStandardAllowance(7), 28);
  assert.equal(getStandardAllowance(9), 24);
});

test('probation removes 25% of the hours, rounded up', () => {
  assert.equal(getAllowance({ currentSemester: 7, gpa: 3.7 }), 21);
  assert.equal(getAllowance({ currentSemester: 5, gpa: 4.2 }), 23);
  assert.equal(getAllowance({ currentSemester: 5, gpa: 2.1 }), 30);
});
```

## API test: `server/test/slot-change-request-api.test.js`

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Advisor from '../models/advisor.js';
import Student from '../models/student.js';
// ...the other models this feature needs

// Req 40-48: slot-change requests
test('slot-change request API', async (t) => {
  process.env.JWT_SECRET = 'isolated-test-signing-key-not-a-production-credential';
  process.env.NODE_ENV = 'test';
  const mongo = await MongoMemoryServer.create();
  t.after(async () => { await mongoose.disconnect(); await mongo.stop(); });
  await mongoose.connect(mongo.getUri('slot_change_request_test'));
  const { default: app } = await import('../app.js');
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, path, actor, body) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: {
        Cookie: `token=${jwt.sign({ id: String(actor._id) }, process.env.JWT_SECRET)}`,
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };

  // Arrange only the users, term, offering, slots and schedule this test needs.
  // Give term dates on different Cairo days (the term model compares calendar days).

  await t.test('an advising student creates a request for their own group', async () => { /* 201 */ });
  await t.test('a normal student and other roles are refused', async () => { /* 403 */ });
  await t.test('requests after the advising deadline day are refused', async () => { /* 409 */ });
  await t.test('an advisor sees only assigned students', async () => { /* list scope */ });
  await t.test('two decisions at once: only one succeeds', async () => {
    // const [first, second] = await Promise.all([call(...), call(...)]);
    // assert.deepEqual([first.status, second.status].sort(), [200, 409]);
  });
});
```

## Seed: `server/seed/data/slot-change-requests.js` and `server/seed/slot-change-requests-seed.js`

Use student IDs and course codes the existing seed creates; these values only show the shape.

```js
// Req 40-48: one request in every status
export const slotChangeRequests = [
  { studentId: '61-1234', group: 'CSEN 501 Tutorial 2', note: 'I prefer a Sunday tutorial.', status: 'Pending' },
  { studentId: '61-2345', group: 'MATH 501 Tutorial 1', note: '', status: 'Approved', responseNote: 'Moved to Tutorial 3.' },
  { studentId: '61-3456', group: 'CSEN 501 Lab 1', note: 'Clashes with my job.', status: 'Rejected', responseNote: 'No seats left.' },
];
```

```js
import SlotChangeRequest from '../models/slot-change-request.js';
import Student from '../models/student.js';
import { slotChangeRequests } from './data/slot-change-requests.js';

// Req 40-48: sample requests. Returns a one-line summary for the seed log.
export const seedSlotChangeRequests = async ({ termId, slotIdByLabel }) => {
  const docs = [];
  for (const { studentId, group, ...request } of slotChangeRequests) {
    const student = await Student.findOne({ studentId, studentType: 'Advising' });
    if (!student) throw new Error(`Slot-change requests: no advising student with ID ${studentId}`);
    const currentSlotId = slotIdByLabel.get(group);
    if (!currentSlotId) throw new Error(`Slot-change requests: no group ${group}`);
    docs.push({ ...request, studentId: student._id, termId, currentSlotId });
  }
  await SlotChangeRequest.insertMany(docs);
  return `Seeded ${docs.length} slot-change requests`;
};
```

Register it: one import and `console.log(await seedSlotChangeRequests(...));` at the end of `seed()`.

## Client service: `client/src/services/slot-change-request-service.js`

```js
import { request } from './api.js';

// The first argument is the logged-in user, because useResource passes it to every service
// function. It isn't used: the backend works out who you are itself.

// Drops empty filters so the URL only carries what the user chose
const toQuery = (filters) => new URLSearchParams(
  Object.entries(filters).filter(([, value]) => value !== '' && value != null),
);

// Req 41
export function getMySlotChangeRequests(user, options) {
  return request('/slot-change-requests/me', options);
}

// Req 40
export function createSlotChangeRequest(user, body) {
  return request('/slot-change-requests/me', { method: 'POST', body });
}

// Req 42
export function withdrawSlotChangeRequest(user, requestId) {
  return request(`/slot-change-requests/me/${encodeURIComponent(requestId)}/withdraw`, { method: 'PATCH' });
}

// Req 43-45
export function listSlotChangeRequests(user, filters, options) {
  return request(`/slot-change-requests?${toQuery(filters)}`, options);
}

// Req 46
export function getSlotChangeRequest(user, requestId, options) {
  return request(`/slot-change-requests/${encodeURIComponent(requestId)}`, options);
}

// Req 48
export function decideSlotChangeRequest(user, requestId, body) {
  return request(`/slot-change-requests/${encodeURIComponent(requestId)}/decision`, { method: 'PATCH', body });
}
```

## List page: `client/src/pages/slot-change-requests-page.jsx`

```jsx
import { ArrowRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { DataTable } from '../components/data-table.jsx';
import { FilterBar } from '../components/filter-bar.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useResource } from '../hooks/use-resource.js';
import { listSlotChangeRequests } from '../services/slot-change-request-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/slot-change-requests.css';

const STATUSES = ['Pending', 'Approved', 'Rejected', 'Withdrawn'];
const STATUS_OPTIONS = [{ value: '', label: 'All statuses' }, ...STATUSES.map((status) => ({ value: status, label: status }))];
const EMPTY_FILTERS = { q: '', status: '' };

const COLUMNS = [
  {
    key: 'student',
    label: 'Student',
    render: (row) => <><strong>{row.student.fullName}</strong><div className="muted">{row.student.studentId}</div></>,
  },
  { key: 'status', label: 'Status', render: (row) => <StatusBadge status={row.status} /> },
  { key: 'createdAt', label: 'Submitted', render: (row) => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time> },
  {
    key: 'open',
    label: <span className="sr-only">Open</span>,
    render: (row) => (
      <Link className="button button-quiet" to={`/slot-change-requests/${row.id}`} aria-label={`Open the request from ${row.student.fullName}`}>
        Open<ArrowRight size={15} aria-hidden="true" />
      </Link>
    ),
  },
];

// /slot-change-requests (req 43-46)
export default function SlotChangeRequestsPage() {
  const [params, setParams] = useSearchParams();
  const filters = { q: params.get('q') ?? '', status: params.get('status') ?? '', page: params.get('page') ?? '1' };
  const { data, status, error, retry } = useResource(listSlotChangeRequests, [filters]);

  function change(updates) {
    const next = { ...filters, page: '1', ...updates };
    setParams(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== '')), { replace: true });
  }

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <section className="page-stack" aria-label="Slot-change requests">
      <PageHeading
        eyebrow="Requests"
        title="Slot-change requests"
        description="Review requests from advising students to change one lecture, tutorial or lab group."
        backTo="/"
        backLabel="Back to overview"
      />
      <section className="panel">
        <FilterBar
          search={filters.q}
          onSearch={(q) => change({ q })}
          searchLabel="Search requests"
          placeholder="Student ID, name or course code"
          filters={[{ key: 'status', label: 'Status', value: filters.status, options: STATUS_OPTIONS }]}
          onFilterChange={(key, value) => change({ [key]: value })}
          onClear={() => change(EMPTY_FILTERS)}
        />
        <ResourceState status={status} error={error} onRetry={retry}>
          {data && (
            <>
              <p className="muted" role="status">{data.total} {data.total === 1 ? 'request' : 'requests'}</p>
              <DataTable
                columns={COLUMNS}
                rows={data.items}
                caption="Slot-change requests"
                emptyTitle="No requests match these filters"
                emptyDescription="Try a different search or clear the filters."
              />
              <nav className="pagination" aria-label="Request pages">
                <button type="button" className="button button-secondary" disabled={data.page <= 1} onClick={() => change({ page: String(data.page - 1) })}>Previous page</button>
                <span>Page {data.page} of {pageCount}</span>
                <button type="button" className="button button-secondary" disabled={data.page >= pageCount} onClick={() => change({ page: String(data.page + 1) })}>Next page</button>
              </nav>
            </>
          )}
        </ResourceState>
      </section>
    </section>
  );
}
```

## Detail page with an action: `client/src/pages/slot-change-request-detail-page.jsx`

`ConfirmationDialog` disables its buttons while `onConfirm` runs and shows a thrown error inside the
dialog, so the handler needs no `try`/`catch`.

```jsx
import { useState } from 'react';
import { CircleCheck, CircleX } from 'lucide-react';
import { useParams } from 'react-router-dom';
import ConfirmationDialog from '../components/confirmation-dialog.jsx';
import { PageHeading } from '../components/page-heading.jsx';
import { ResourceState } from '../components/resource-state.jsx';
import { StatusBadge } from '../components/status-badge.jsx';
import { useAuth } from '../context/auth-context.jsx';
import { useResource } from '../hooks/use-resource.js';
import { decideSlotChangeRequest, getSlotChangeRequest } from '../services/slot-change-request-service.js';
import { formatDateTime } from '../utils/format.js';
import '../styles/slot-change-requests.css';

// /slot-change-requests/:requestId (req 46-48)
export default function SlotChangeRequestDetailPage() {
  const { requestId } = useParams();
  const { user } = useAuth();
  const { data, status, error, retry } = useResource(getSlotChangeRequest, [requestId]);
  const [decision, setDecision] = useState(null);
  const [responseNote, setResponseNote] = useState('');
  const [message, setMessage] = useState(null);

  async function confirmDecision() {
    await decideSlotChangeRequest(user, requestId, { decision, responseNote });
    setMessage(`The request was ${decision.toLowerCase()}. The student has been notified.`);
    setDecision(null);
    retry();
  }

  const request = data?.request;
  const isPending = request?.status === 'Pending';

  return (
    <section className="page-stack" aria-label="Slot-change request">
      <PageHeading
        eyebrow="Requests"
        title={request ? `Request from ${request.student.fullName}` : 'Slot-change request'}
        description="Approve with a replacement group, or reject with a note. Only pending requests can be decided."
        backTo="/slot-change-requests"
        backLabel="Back to slot-change requests"
        actions={isPending && (
          <>
            <button type="button" className="button button-secondary" onClick={() => setDecision('Rejected')}><CircleX size={16} aria-hidden="true" />Reject request</button>
            <button type="button" className="button button-primary" onClick={() => setDecision('Approved')}><CircleCheck size={16} aria-hidden="true" />Approve request</button>
          </>
        )}
      />
      {message && <div className="notice" role="status">{message}</div>}
      <ResourceState status={status} error={error} onRetry={retry}>
        {request && (
          <section className="panel">
            <div className="panel-header"><h2>Request details</h2><StatusBadge status={request.status} /></div>
            <dl className="detail-grid">
              <div className="detail-item"><dt className="detail-label">Student ID</dt><dd className="detail-value">{request.student.studentId}</dd></div>
              <div className="detail-item"><dt className="detail-label">Submitted</dt><dd className="detail-value"><time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time></dd></div>
              <div className="detail-item"><dt className="detail-label">Student note</dt><dd className="detail-value">{request.note || 'Not available'}</dd></div>
            </dl>
          </section>
        )}
      </ResourceState>
      <ConfirmationDialog
        open={Boolean(decision)}
        title={decision === 'Approved' ? 'Approve this request?' : 'Reject this request?'}
        confirmLabel={decision === 'Approved' ? 'Approve request' : 'Reject request'}
        tone={decision === 'Approved' ? 'primary' : 'danger'}
        onCancel={() => setDecision(null)}
        onConfirm={confirmDecision}
      >
        <p>The student will be notified. A decided request cannot be changed.</p>
        <label htmlFor="response-note">Response note (optional)</label>
        <textarea id="response-note" className="slot-change-request-note" value={responseNote} maxLength={500} onChange={(event) => setResponseNote(event.target.value)} />
      </ConfirmationDialog>
    </section>
  );
}
```

## Form page

Copy `client/src/pages/term-form-page.jsx` exactly: `UnsavedChangesGuard`, `PageHeading` with
`backTo`, `<form className="panel course-form" noValidate>` with a `.form-error` summary, a
`.course-grid` of fields (`label`, input, `.field-error` list), and a `.course-form-actions` row
(secondary `Cancel` link, one primary submit). Import `../styles/catalogue.css`. On success
`navigate` to the list with `state: { message }`; on failure keep the input and show `details`
beside the fields.

## Client test: `client/src/test/slot-change-requests.test.jsx`

The mock throws on any request not listed in `routes`, so a wrong URL fails loudly.

```jsx
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app.jsx';
import { AuthProvider } from '../context/auth-context.jsx';

const advisor = { _id: 'advisor-id', role: 'advisor', fullName: 'Rania Fouad', email: 'rania.fouad@guc.edu.eg' };
const pending = {
  id: 'request-1', status: 'Pending', note: 'I prefer Sunday.', responseNote: '', decidedAt: null,
  student: { studentId: '61-1234', fullName: 'Sara Ali', email: 'sara.ali@student.guc.edu.eg' },
  currentSlotId: 'slot-1', replacementSlotId: null, createdAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-01T10:00:00.000Z',
};

const response = (data, status = 200) => ({ ok: status < 400, status, json: async () => data });

// routes: { 'GET /api/...': (options) => response(...) }
function mockApi(user, routes = {}) {
  const fetch = vi.fn(async (path, options = {}) => {
    const handler = routes[`${options.method ?? 'GET'} ${path}`];
    if (handler) return handler(options);
    if (path === '/api/auth/me') return response({ user });
    if (path === '/api/notifications') return response({ notifications: [] });
    throw new Error(`Unexpected request: ${options.method ?? 'GET'} ${path}`);
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

const mount = (path) => render(<MemoryRouter initialEntries={[path]}><AuthProvider><App /></AuthProvider></MemoryRouter>);

beforeEach(() => vi.stubGlobal('scrollTo', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

// Req 43-48
describe('slot-change requests', () => {
  it('lists requests with their status', async () => {
    mockApi(advisor, { 'GET /api/slot-change-requests?page=1': () => response({ items: [pending], total: 1, page: 1, pageSize: 25 }) });
    mount('/slot-change-requests');
    expect(await screen.findByText('Sara Ali')).toBeInTheDocument();
    // "Pending" is also a status filter option, so look inside the table
    expect(within(screen.getByRole('table')).getByText('Pending')).toBeInTheDocument();
  });

  it('shows the empty state when nothing matches', async () => {
    mockApi(advisor, { 'GET /api/slot-change-requests?page=1': () => response({ items: [], total: 0, page: 1, pageSize: 25 }) });
    mount('/slot-change-requests');
    expect(await screen.findByText('No requests match these filters')).toBeInTheDocument();
  });

  it('denies students the staff list', async () => {
    mockApi({ ...advisor, role: 'student', studentType: 'Normal', studentId: '61-9999' });
    mount('/slot-change-requests');
    expect(await screen.findByRole('heading', { name: 'This page is not available to your role.' })).toBeInTheDocument();
  });

  it('approves a pending request after confirmation', async () => {
    const fetch = mockApi(advisor, {
      'GET /api/slot-change-requests/request-1': () => response({ request: pending }),
      'PATCH /api/slot-change-requests/request-1/decision': () => response({ request: { ...pending, status: 'Approved' } }),
    });
    mount('/slot-change-requests/request-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Approve request' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve request' }).at(-1));
    expect(await screen.findByText(/The request was approved/)).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith('/api/slot-change-requests/request-1/decision', expect.objectContaining({ method: 'PATCH' }));
  });
});
```

## Stylesheet: `client/src/styles/slot-change-requests.css`

```css
/* Slot-change requests (pages/slot-change-requests-page.jsx, pages/slot-change-request-detail-page.jsx) */
.slot-change-request-note { width: 100%; min-height: 96px; padding: var(--space-2) var(--space-3); border: 1px solid var(--border); border-radius: 6px; background: var(--surface); color: var(--text); font: inherit; font-size: 12px; resize: vertical; }
.slot-change-request-compare { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-5); }
@media (max-width: 850px) { .slot-change-request-compare { grid-template-columns: 1fr; } }
```

## Route and sidebar registration

```jsx
// client/src/app.jsx: in the RoleGuard group with exactly these roles
<Route element={<RoleGuard roles={['advisor', 'coordinator']} />}>
  <Route path="slot-change-requests" element={<SlotChangeRequestsPage />} />
  <Route path="slot-change-requests/:requestId" element={<SlotChangeRequestDetailPage />} />
</Route>
```

```js
// client/src/config/navigation.js: at the end of the matching role block
navigation.push({ to: '/slot-change-requests', title: 'Slot-change requests', icon: ListChecks, section: 'Requests' });
```

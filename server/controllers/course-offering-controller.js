import mongoose from 'mongoose';
import Joi from 'joi';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';

import { findInstructorClashes, findMissingLectureGroups, findRoomClashes, findScheduleClashes } from '../utils/slot-clash.js';
import { withTermMutation } from '../services/term-mutation.js';
import { formatCount } from '../utils/plural.js';

const COURSE_FIELDS = 'code name creditHours offeringSeasons lectureHours tutorialHours labHours studyPlan';
const OFFERING_FIELDS = ['instructorIds', 'eligibleGroups'];
// Sprint 3: `instructorIds` is the group's own lecturer or TA; Req 24 copies it with the group
const SLOT_FIELDS = ['type', 'groupNumber', 'lectureGroup', 'sessions', 'maxCapacity', 'instructorIds'];
const COMPONENTS = { Lecture: 'lectureHours', Tutorial: 'tutorialHours', Lab: 'labHours' };
const idSchema = Joi.string().hex().length(24);
const integer = Joi.number().integer().min(1).max(Number.MAX_SAFE_INTEGER);
const sameId = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const metadata = {
  instructorIds: Joi.array().items(idSchema.required()).min(1).unique(sameId),
  eligibleGroups: Joi.array().items(Joi.object({
    major: Joi.string().valid('CS', 'DMET').required(),
    semester: integer.max(10).required(),
  })).min(1).unique((a, b) => a?.major === b?.major && a?.semester === b?.semester),
};
const slotFields = {
  type: Joi.string().valid('Lecture', 'Tutorial', 'Lab'),
  groupNumber: integer,
  lectureGroup: integer.allow(null),
  maxCapacity: integer,
  sessions: Joi.array().items(Joi.object({
    day: Joi.string().valid('Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday').required(),
    startTime: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
    endTime: Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).required(),
    room: Joi.string().pattern(/\S/).required(),
  })).min(1).unique(),
  // Sprint 3: empty clears the group's own teacher, so the offering's instructors teach it
  instructorIds: Joi.array().items(idSchema).unique(sameId),
};
const slotSchema = Joi.object(slotFields).fork(['type', 'groupNumber', 'maxCapacity', 'sessions'], (field) => field.required());
const createSchema = Joi.object({
  courseId: idSchema.required(), termId: idSchema.required(),
  ...metadata, slots: Joi.array().items(slotSchema),
}).fork(OFFERING_FIELDS, (field) => field.required());
const publicationSchema = Joi.object({
  termId: idSchema.required(), publish: Joi.boolean().required(),
  offeringIds: Joi.array().items(idSchema.required()).min(1).unique(sameId),
});

const fail = (status, message, details = []) => {
  const error = new Error(message);
  error.status = status;
  error.details = details.map((detail) => typeof detail === 'string' ? { path: '', message: detail } : detail);
  throw error;
};
const checkInput = (schema, value) => {
  const { error } = schema.required().validate(value, { convert: false, abortEarly: false });
  if (error) fail(400, 'Some offering details are invalid. Check the highlighted fields.', error.details.map((detail) => ({
    path: detail.path.join('.'), message: detail.message,
  })));
};
const checkIds = (values) => {
  for (const [path, value] of Object.entries(values)) {
    if (idSchema.validate(value, { convert: false }).error || value === undefined) {
      fail(400, 'This link isn\'t valid.', [{ path, message: 'Open it again from the course offerings list.' }]);
    }
  }
};
const validationDetails = async (doc, prefix = '') => {
  try {
    await doc.validate();
    return [];
  } catch (error) {
    if (!(error instanceof mongoose.Error.ValidationError)) throw error;
    return Object.values(error.errors).map((err) => ({ path: `${prefix}${err.path}`, message: err.message }));
  }
};
const validateDocuments = async (offering, slots = []) => {
  const details = offering ? await validationDetails(offering) : [];
  for (const [index, slot] of slots.entries()) details.push(...await validationDetails(slot, offering ? `slots.${index}.` : ''));
  if (details.length) fail(400, 'Some offering details are invalid. Check the highlighted fields.', details);
};
const handle = (handler) => async (req, res) => {
  try {
    return await handler(req, res);
  } catch (error) {
    if (error.status) return res.status(error.status).json({
      message: error.message, errors: error.details.map((detail) => detail.message), details: error.details,
    });
    if (error instanceof mongoose.Error.ValidationError) return res.status(400).json({
      message: 'Some offering details are invalid. Check the highlighted fields.',
      errors: Object.values(error.errors).map((err) => err.message),
      details: Object.values(error.errors).map((err) => ({ path: err.path, message: err.message })),
    });
    if (error.code === 11000) return res.status(409).json({
      message: 'This offering or one of its slot groups already exists',
      errors: ['Course/term and slot type/group number must be unique'],
      details: [{ path: error.keyPattern?.courseId ? 'courseId' : 'groupNumber', message: 'The offering or group already exists' }],
    });
    console.error(error);
    return res.status(500).json({ message: 'The offering couldn\'t be saved. Please try again.' });
  }
};

const mutation = (schema, handler) => handle(async (req, res) => {
  if (schema) checkInput(schema, req.body);
  if (req.params.id) checkIds({ id: req.params.id });
  if (req.params.slotId) checkIds({ slotId: req.params.slotId });
  let termId = req.body?.termId;
  if (req.params.id) {
    const offering = await CourseOffering.findById(req.params.id).select('termId').lean();
    if (!offering) fail(404, 'Course offering not found');
    termId = offering.termId;
  }
  return withTermMutation(termId, () => handler(req, res));
});

const loadOffering = async (id) => {
  const offering = await CourseOffering.findById(id);
  if (!offering) fail(404, 'Course offering not found');
  return offering;
};
const snapshotFilter = (doc) => ({ _id: doc._id, __v: doc.__v, updatedAt: doc.updatedAt });
const changed = () => fail(409, 'The offering or slot changed while saving. Reload and try again.');
const pick = (body, fields) => Object.fromEntries(fields.filter((field) => body[field] !== undefined).map((field) => [field, body[field]]));
const missingInstructors = async (ids) => {
  const found = await Instructor.find({ _id: { $in: ids } }).select('_id').lean();
  const foundIds = new Set(found.map((instructor) => String(instructor._id)));
  return ids.filter((id) => !foundIds.has(String(id).toLowerCase()));
};
const checkReferences = async (offering) => {
  const [course, term, missing] = await Promise.all([
    Course.findById(offering.courseId).lean(), AcademicTerm.findById(offering.termId).lean(),
    missingInstructors(offering.instructorIds),
  ]);
  if (!course) fail(404, 'Course not found', [{ path: 'courseId', message: 'Course not found' }]);
  if (!term) fail(404, 'Academic term not found', [{ path: 'termId', message: 'Academic term not found' }]);
  if (missing.length) fail(404, 'Some instructors were not found', missing.map((id) => ({
    path: 'instructorIds', message: `Instructor ${id} was not found`,
  })));
  return { course, term };
};
// Sprint 3: every lecturer or TA picked for a group must exist
const checkSlotInstructors = async (slots) => {
  const ids = [...new Set(slots.flatMap((slot) => (slot.instructorIds ?? []).map(String)))];
  const missing = ids.length ? await missingInstructors(ids) : [];
  if (missing.length) fail(404, 'Some instructors were not found', missing.map((id) => ({
    path: 'instructorIds', message: `Instructor ${id} was not found`,
  })));
};
const slotsInUse = async (slotIds) => {
  const [assigned, schedules, templates] = await Promise.all([
    Slot.countDocuments({ _id: { $in: slotIds }, assignedCount: { $gt: 0 } }),
    StudentSchedule.countDocuments({ slotIds: { $in: slotIds } }),
    ScheduleTemplate.countDocuments({ slotIds: { $in: slotIds } }),
  ]);
  const reasons = [];
  if (assigned) reasons.push(`${formatCount(assigned, 'group')} ${assigned === 1 ? 'has' : 'have'} assigned students`);
  if (schedules) reasons.push(`${formatCount(schedules, 'student schedule')} ${schedules === 1 ? 'uses' : 'use'} them`);
  if (templates) reasons.push(`${formatCount(templates, 'schedule template')} ${templates === 1 ? 'uses' : 'use'} them`);
  return reasons;
};
const offeringInUse = async (offering, slotIds) => {
  const [reasons, selections] = await Promise.all([
    slotsInUse(slotIds),
    StudentSchedule.countDocuments({ termId: offering.termId, courseIds: offering.courseId }),
  ]);
  if (selections) reasons.push(`${formatCount(selections, 'student schedule')} ${selections === 1 ? 'selects' : 'select'} this course`);
  return reasons;
};
const checkGroups = (slots, course) => {
  const errors = findMissingLectureGroups(slots);
  const keys = slots.map((slot) => `${slot.type}-${slot.groupNumber}`);
  if (new Set(keys).size !== keys.length) errors.push('Each slot type can only use a group number once per offering');
  if (course?.lectureHours > 0) {
    for (const slot of slots) {
      if (slot.type !== 'Lecture' && slot.lectureGroup == null) {
        errors.push(`${slot.type} group ${slot.groupNumber} needs a lecture group for this course.`);
      }
    }
  }
  return errors;
};
const expectedSessionCounts = (course) => Object.fromEntries(
  Object.entries(COMPONENTS).map(([type, field]) => [type, (course?.[field] ?? 0) / 2])
);
const publicationReadiness = async (offering, slots) => {
  const blockers = [];
  const [course, term] = await Promise.all([
    Course.findById(offering.courseId).lean(), AcademicTerm.findById(offering.termId).lean(),
  ]);
  if (!course) blockers.push('Catalogue course no longer exists');
  if (!term) blockers.push('Academic term no longer exists');
  blockers.push(...(await validationDetails(new CourseOffering(offering.toObject ? offering.toObject() : offering))).map((detail) => detail.message));
  const missing = await missingInstructors(offering.instructorIds ?? []);
  if (missing.length) blockers.push('Some assigned instructors no longer exist');
  if (course && term && !course.offeringSeasons.includes(term.season)) {
    blockers.push(`This course is not offered in ${term.season}`);
  }
  if (!slots.length) blockers.push('Add at least one slot first');
  for (const [type, field] of Object.entries(COMPONENTS)) {
    const count = expectedSessionCounts(course)[type];
    if (course?.[field] > 0 && (!Number.isInteger(count) || count < 1)) {
      blockers.push(`${type} hours must describe a whole number of sessions (2 hours = 1 session)`);
    }
    if (count > 0 && !slots.some((slot) => slot.type === type)) blockers.push(`Add at least one ${type} group`);
    for (const slot of slots.filter((group) => group.type === type)) {
      if (count > 0 && slot.sessions?.length !== count) {
        blockers.push(`${type} group ${slot.groupNumber} needs ${count} sessions (${course[field]} course hours)`);
      }
    }
  }
  for (const slot of slots) {
    blockers.push(...(await validationDetails(new Slot(slot.toObject ? slot.toObject() : slot))).map((detail) => detail.message));
  }
  blockers.push(...checkGroups(slots, course));
  blockers.push(...await findRoomClashes(offering.termId, slots, slots.map((slot) => slot._id)));
  return { ready: blockers.length === 0, blockers: [...new Set(blockers)] };
};
const preservePublished = async (offering, slots, previousReadiness) => {
  if (!offering.isPublished) return;
  const readiness = await publicationReadiness(offering, slots);
  // Legacy/catalogue inconsistencies must be repairable group by group, even in use.
  const added = readiness.blockers.filter((blocker) => !previousReadiness?.blockers.includes(blocker));
  if (added.length || (!readiness.ready && readiness.blockers.length >= (previousReadiness?.blockers.length ?? 0))) {
    fail(409, 'A published offering must stay ready or strictly reduce existing blockers without adding new ones.',
      (added.length ? added : readiness.blockers).map((message) => ({ path: 'publicationReadiness', message })));
  }
};
const checkClashes = async (offering, slot, exclude = []) => {
  const errors = [
    ...await findRoomClashes(offering.termId, Array.isArray(slot) ? slot : [slot], exclude),
    ...(!Array.isArray(slot) && exclude.length ? await findScheduleClashes(slot) : []),
  ];
  if (errors.length) fail(409, 'These times clash with other groups. See the details below.', errors.map((message) => ({ path: 'sessions', message })));
};
const revalidateGroups = async (offering, previousReadiness) => {
  const { course } = await checkReferences(offering);
  const slots = await Slot.find({ offeringId: offering._id });
  const errors = checkGroups(slots, course);
  if (errors.length && !offering.isPublished) fail(409, 'The offering changed while you were saving. Reload the page and try again.', errors);
  await preservePublished(offering, slots, previousReadiness);
};

const withDetails = async (filter) => {
  const offerings = await CourseOffering.find(filter).sort({ createdAt: 1 });
  const slots = await Slot.find({ offeringId: { $in: offerings.map((offering) => offering._id) } }).sort({ type: 1, groupNumber: 1 });
  return Promise.all(offerings.map(async (offering) => {
    const groups = slots.filter((slot) => String(slot.offeringId) === String(offering._id));
    const readiness = await publicationReadiness(offering, groups);
    await offering.populate([
      { path: 'courseId', select: COURSE_FIELDS }, { path: 'termId', select: 'season academicYear' },
      { path: 'instructorIds', select: 'fullName email' },
    ]);
    return { ...offering.toJSON(), slots: groups.map((slot) => slot.toJSON()),
      expectedSessionCounts: expectedSessionCounts(offering.courseId), publicationReadiness: readiness };
  }));
};
const findOneWithDetails = async (id) => (await withDetails({ _id: id }))[0];

export const getOfferingOptions = handle(async (req, res) => {
  const [terms, courses, instructors] = await Promise.all([
    AcademicTerm.find().select('season academicYear termStart').sort({ termStart: -1 }).lean(),
    Course.find().select(COURSE_FIELDS).sort({ code: 1 }).lean(),
    Instructor.find().select('fullName email').sort({ fullName: 1 }).lean(),
  ]);
  return res.json({ terms, courses: courses.map((course) => ({ ...course, expectedSessionCounts: expectedSessionCounts(course) })), instructors });
});

// Metadata-only drafts are valid. Client publication/capacity counters are never writable.
export const createCourseOffering = mutation(createSchema, async (req, res) => {
  const offering = new CourseOffering({ ...pick(req.body, ['courseId', 'termId', ...OFFERING_FIELDS]), createdBy: req.user._id });
  const slots = (req.body.slots ?? []).map((slot) => new Slot({ ...slot, offeringId: offering._id }));
  await validateDocuments(offering, slots);
  const { course } = await checkReferences(offering);
  await checkSlotInstructors(slots);
  const errors = checkGroups(slots, course);
  if (errors.length) fail(400, 'Some offering details are invalid. Check the highlighted fields.', errors.map((message) => ({ path: 'slots', message })));
  await checkClashes(offering, slots);
  await offering.save();
  try {
    if (slots.length) await Slot.insertMany(slots);
    if (!(await CourseOffering.exists(snapshotFilter(offering)))) changed();
    await revalidateGroups(offering);
    await checkClashes(offering, slots, slots.map((slot) => slot._id));
  } catch (error) {
    // Compensate creation on standalone MongoDB. New drafts have no legitimate assignments.
    await Slot.deleteMany({ offeringId: offering._id, assignedCount: 0 });
    if (!(await Slot.exists({ offeringId: offering._id }))) await CourseOffering.deleteOne(snapshotFilter(offering));
    throw error;
  }
  return res.status(201).json(await findOneWithDetails(offering._id));
});

export const getCourseOfferings = handle(async (req, res) => {
  checkInput(Joi.object({ termId: idSchema.required(), isPublished: Joi.string().valid('true', 'false') }), req.query);
  const { isPublished } = req.query;
  return res.json(await withDetails({ termId: req.query.termId,
    ...(isPublished === undefined ? {} : { isPublished: isPublished === 'true' }) }));
});
export const getCourseOfferingById = handle(async (req, res) => {
  checkIds({ id: req.params.id });
  const offering = await findOneWithDetails(req.params.id);
  if (!offering) fail(404, 'Course offering not found');
  return res.json(offering);
});

export const updateCourseOffering = mutation(Joi.object(metadata).min(1), async (req, res) => {
  const offering = await loadOffering(req.params.id);
  const before = offering.toObject();
  const slots = await Slot.find({ offeringId: offering._id });
  const previousReadiness = offering.isPublished ? await publicationReadiness(offering, slots) : null;
  offering.set(req.body);
  await validateDocuments(offering);
  await checkReferences(offering);
  await preservePublished(offering, slots, previousReadiness);
  const saved = await CourseOffering.findOneAndUpdate(snapshotFilter(before),
    { $set: pick(req.body, OFFERING_FIELDS), $inc: { __v: 1 } }, { returnDocument: 'after', runValidators: true });
  if (!saved) changed();
  try {
    await revalidateGroups(saved, previousReadiness);
  } catch (error) {
    const restored = await CourseOffering.updateOne(snapshotFilter(saved),
      { $set: pick(before, OFFERING_FIELDS), $inc: { __v: 1 } });
    if (!restored.matchedCount) fail(409, 'Someone else changed this at the same time. Reload the page and check it.');
    throw error;
  }
  return res.json(await findOneWithDetails(offering._id));
});

export const addSlot = mutation(slotSchema, async (req, res) => {
  const offering = await loadOffering(req.params.id);
  const slot = new Slot({ ...req.body, offeringId: offering._id });
  await validateDocuments(null, [slot]);
  const { course } = await checkReferences(offering);
  await checkSlotInstructors([slot]);
  const existing = await Slot.find({ offeringId: offering._id });
  const previousReadiness = offering.isPublished ? await publicationReadiness(offering, existing) : null;
  const groups = [...existing, slot];
  const errors = checkGroups(groups, course);
  if (errors.length && !offering.isPublished) fail(400, 'Some offering details are invalid. Check the highlighted fields.', errors.map((message) => ({ path: 'lectureGroup', message })));
  await preservePublished(offering, groups, previousReadiness);
  await checkClashes(offering, slot);
  await slot.save();
  try {
    if (!(await CourseOffering.exists(snapshotFilter(offering)))) changed();
    await revalidateGroups(offering, previousReadiness);
    await checkClashes(offering, slot, [slot._id]);
  } catch (error) {
    const removed = await Slot.deleteOne({ ...snapshotFilter(slot), assignedCount: 0 });
    if (!removed.deletedCount) fail(409, 'Someone else changed this at the same time. Reload the page and check it.');
    throw error;
  }
  return res.status(201).json(await findOneWithDetails(offering._id));
});

export const updateSlot = mutation(Joi.object(slotFields).min(1), async (req, res) => {
  const offering = await loadOffering(req.params.id);
  const slot = await Slot.findOne({ _id: req.params.slotId, offeringId: offering._id });
  if (!slot) fail(404, 'Slot not found');
  const before = slot.toObject({ virtuals: false });
  slot.set(req.body);
  if (slot.maxCapacity < slot.assignedCount) fail(409, 'Capacity cannot be less than the assigned-student count',
    [{ path: 'maxCapacity', message: `At least ${slot.assignedCount} seats are required` }]);
  await validateDocuments(null, [slot]);
  const { course } = await checkReferences(offering);
  await checkSlotInstructors([slot]);
  const others = await Slot.find({ offeringId: offering._id, _id: { $ne: slot._id } });
  const previousReadiness = offering.isPublished ? await publicationReadiness(offering, [...others, before]) : null;
  // Validate the complete proposed graph, including children of a renamed/retyped lecture.
  const errors = checkGroups([...others, slot], course);
  if (errors.length && !offering.isPublished) fail(400, 'Some offering details are invalid. Check the highlighted fields.', errors.map((message) => ({ path: 'lectureGroup', message })));
  await preservePublished(offering, [...others, slot], previousReadiness);
  await checkClashes(offering, slot, [slot._id]);
  const saved = await Slot.findOneAndUpdate({ ...snapshotFilter(before), offeringId: offering._id,
    assignedCount: { $lte: slot.maxCapacity } },
  { $set: pick(req.body, SLOT_FIELDS), $inc: { __v: 1 } }, { returnDocument: 'after', runValidators: true });
  if (!saved) changed();
  try {
    if (!(await CourseOffering.exists(snapshotFilter(offering)))) changed();
    await revalidateGroups(offering, previousReadiness);
    await checkClashes(offering, saved, [slot._id]);
  } catch (error) {
    // Preserve concurrent seat changes; restore only fields this endpoint owns, if unchanged.
    const restored = await Slot.updateOne({ ...snapshotFilter(saved), assignedCount: { $lte: before.maxCapacity } },
      { $set: pick(before, SLOT_FIELDS), $inc: { __v: 1 } });
    if (!restored.matchedCount) fail(409, 'Someone else changed this at the same time. Reload the page and check it.');
    throw error;
  }
  return res.json(await findOneWithDetails(offering._id));
});

// Restore exact deleted documents on a failed conditional delete, without overwriting survivors.
const restoreSlots = async (slots) => {
  for (const slot of slots) await Slot.collection.updateOne({ _id: slot._id }, { $setOnInsert: slot }, { upsert: true });
};
export const deleteCourseOffering = mutation(null, async (req, res) => {
  const offering = await loadOffering(req.params.id);
  const before = offering.toObject();
  const slots = await Slot.find({ offeringId: offering._id }).lean();
  const ids = slots.map((slot) => slot._id);
  const reasons = await offeringInUse(offering, ids);
  if (reasons.length) fail(409, 'This offering is in use, so it cannot be deleted yet', reasons);
  const removed = [];
  let parentDeleted = false;
  try {
    for (const slot of slots) {
      const result = await Slot.deleteOne({ ...snapshotFilter(slot), assignedCount: 0 });
      if (!result.deletedCount) changed();
      removed.push(slot);
    }
    if ((await offeringInUse(offering, ids)).length || await Slot.exists({ offeringId: offering._id })) changed();
    const result = await CourseOffering.deleteOne(snapshotFilter(offering));
    if (!result.deletedCount) changed();
    parentDeleted = true;
    // Catch a late slot/reference writer before returning, restoring the parent as well.
    if ((await offeringInUse(offering, ids)).length || await Slot.exists({ offeringId: offering._id })) {
      changed();
    }
  } catch (error) {
    if (parentDeleted) await CourseOffering.collection.updateOne({ _id: before._id }, { $setOnInsert: before }, { upsert: true });
    await restoreSlots(removed);
    throw error;
  }
  return res.json({ message: 'Course offering deleted' });
});

export const deleteSlot = mutation(null, async (req, res) => {
  const offering = await loadOffering(req.params.id);
  const slot = await Slot.findOne({ _id: req.params.slotId, offeringId: offering._id }).lean();
  if (!slot) fail(404, 'Slot not found');
  const others = await Slot.find({ offeringId: offering._id, _id: { $ne: slot._id } });
  const previousReadiness = offering.isPublished ? await publicationReadiness(offering, [...others, slot]) : null;
  const course = await Course.findById(offering.courseId).lean();
  const errors = checkGroups(others, course);
  if (errors.length && !offering.isPublished) fail(409, 'This lecture group still has tutorials or labs', errors);
  const reasons = await slotsInUse([slot._id]);
  if (reasons.length) fail(409, 'This slot is in use, so it cannot be deleted yet', reasons);
  await preservePublished(offering, others, previousReadiness);
  const result = await Slot.deleteOne({ ...snapshotFilter(slot), assignedCount: 0 });
  if (!result.deletedCount) changed();
  try {
    if ((await slotsInUse([slot._id])).length || !(await CourseOffering.exists(snapshotFilter(offering)))) changed();
    const current = await Slot.find({ offeringId: offering._id });
    if (checkGroups(current, course).length && !offering.isPublished) changed();
    await preservePublished(offering, current, previousReadiness);
  } catch (error) {
    await restoreSlots([slot]);
    throw error;
  }
  return res.json({ message: 'Slot deleted' });
});

// Existing API contract: omitted offeringIds means all offerings in the term.
// Explicit IDs are exact targets, including on validation failures; never broaden them.
export const setPublication = mutation(publicationSchema, async (req, res) => {
  const { termId, publish, offeringIds } = req.body;
  const targets = await CourseOffering.find({ termId, ...(offeringIds ? { _id: { $in: offeringIds } } : {}) });
  if (offeringIds) {
    const found = new Set(targets.map((offering) => String(offering._id)));
    const missing = offeringIds.filter((id) => !found.has(id.toLowerCase()));
    if (missing.length) fail(404, 'Some offerings were not found in this term', missing.map((id) => ({
      path: 'offeringIds', message: `Offering ${id} was not found in this term`,
    })));
  }
  if (!targets.length) fail(404, 'This term has no course offerings');
  const toChange = targets.filter((offering) => offering.isPublished !== publish);
  const blockers = async (offerings) => {
    const details = [];
    for (const offering of offerings) {
      const slots = await Slot.find({ offeringId: offering._id });
      const reasons = publish ? (await publicationReadiness(offering, slots)).blockers : await offeringInUse(offering, slots.map((slot) => slot._id));
      const course = await Course.findById(offering.courseId).select('code').lean();
      details.push(...reasons.map((message) => ({ path: `offeringIds.${offering._id}`, message: `${course?.code ?? offering._id}: ${message}` })));
    }
    return details;
  };
  // Validate the entire requested batch before the first write, including already-published targets.
  const blocked = await blockers(publish ? targets : toChange);
  if (blocked.length) fail(409, publish ? 'Some offerings cannot be published yet' : 'Unpublishing would break existing schedules', blocked);
  const saved = [];
  try {
    for (const offering of toChange) {
      const updated = await CourseOffering.findOneAndUpdate({ ...snapshotFilter(offering), isPublished: !publish },
        { $set: { isPublished: publish }, $inc: { __v: 1 } }, { returnDocument: 'after' });
      if (!updated) changed();
      saved.push({ before: offering, after: updated });
    }
    const current = await CourseOffering.find({ _id: { $in: targets.map((offering) => offering._id) } });
    if (current.length !== targets.length || current.some((offering) => offering.isPublished !== publish)) changed();
    const changedIds = new Set(toChange.map((offering) => String(offering._id)));
    const lateBlockers = await blockers(publish ? current : current.filter((offering) => changedIds.has(String(offering._id))));
    if (lateBlockers.length) fail(409, 'The offering changed while you were saving. Reload the page and try again.', lateBlockers);
  } catch (error) {
    let restored = true;
    for (const entry of saved.reverse()) {
      const result = await CourseOffering.updateOne({ ...snapshotFilter(entry.after), isPublished: publish },
        { $set: { isPublished: entry.before.isPublished }, $inc: { __v: 1 } });
      restored = restored && result.matchedCount === 1;
    }
    if (!restored) fail(409, 'Someone else changed this at the same time. Reload the page and check it.');
    throw error;
  }
  return res.json({ message: `${formatCount(toChange.length, 'offering')} ${publish ? 'published' : 'unpublished'}`,
    changed: toChange.length, alreadyInState: targets.length - toChange.length });
});

// Req 24: the target term is sent as `termId` so `mutation` queues this behind other writes to that term.
const duplicateSchema = Joi.object({
  sourceAcademicYear: Joi.string().pattern(/^\d{4}\/\d{4}$/).required(),
  sourceSeason: Joi.string().valid('Winter', 'Spring', 'Summer').required(),
  termId: idSchema.required(),
});
const termName = (term) => `${term.season} ${term.academicYear}`;

// Req 24: copies offerings, instructors, eligible groups and slot structure only. Never students,
// counts, schedules, requests, publication or history. Copies are drafts; conflicts are reported, not blocked.
export const duplicateCourseOfferings = mutation(duplicateSchema, async (req, res) => {
  const { sourceAcademicYear, sourceSeason, termId } = req.body;
  const [source, target] = await Promise.all([
    AcademicTerm.findOne({ academicYear: sourceAcademicYear, season: sourceSeason }).lean(),
    AcademicTerm.findById(termId).lean(),
  ]);
  if (!source) fail(404, 'Source term not found', [{ path: 'sourceSeason', message: `There is no ${sourceSeason} ${sourceAcademicYear} term` }]);
  if (!target) fail(404, 'Academic term not found', [{ path: 'termId', message: 'Academic term not found' }]);
  // Req 24: "previous term" is read strictly: the source must start before the target.
  if (source.termStart >= target.termStart) {
    fail(400, 'Choose a source term that comes before the target term', [{ path: 'sourceSeason', message: `${termName(source)} does not come before ${termName(target)}` }]);
  }

  const sourceOfferings = await CourseOffering.find({ termId: source._id }).populate('courseId', 'code offeringSeasons').lean();
  if (!sourceOfferings.length) fail(404, `${termName(source)} has no course offerings to copy`);
  const sourceSlots = await Slot.find({ offeringId: { $in: sourceOfferings.map((offering) => offering._id) } }).lean();
  const alreadyOffered = new Set((await CourseOffering.find({ termId }).select('courseId').lean()).map((offering) => String(offering.courseId)));

  const created = [];
  const skipped = [];
  try {
    for (const offering of sourceOfferings) {
      const course = offering.courseId;
      const code = course?.code ?? String(offering._id);
      if (!course) {
        skipped.push({ code, reason: 'Its catalogue course no longer exists' });
        continue;
      }
      if (alreadyOffered.has(String(course._id))) {
        skipped.push({ code, reason: `Already offered in ${termName(target)}` });
        continue;
      }
      // Req 24 (pending PM confirmation): a course not offered in the target season is skipped, not copied.
      if (!course.offeringSeasons?.includes(target.season)) {
        skipped.push({ code, reason: `Not offered in ${target.season}` });
        continue;
      }
      const copy = new CourseOffering({
        courseId: course._id, termId, instructorIds: offering.instructorIds, eligibleGroups: offering.eligibleGroups, createdBy: req.user._id,
      });
      const slots = sourceSlots
        .filter((slot) => String(slot.offeringId) === String(offering._id))
        .map((slot) => new Slot({ ...pick(slot, SLOT_FIELDS), offeringId: copy._id }));
      const invalid = [...await validationDetails(copy), ...(await Promise.all(slots.map((slot) => validationDetails(slot)))).flat()];
      if (invalid.length) {
        skipped.push({ code, reason: `Its saved data is no longer valid: ${invalid[0].message}` });
        continue;
      }
      try {
        await copy.save();
      } catch (error) {
        // Another process copied or created this course in the target term first.
        if (error.code !== 11000) throw error;
        skipped.push({ code, reason: `Already offered in ${termName(target)}` });
        continue;
      }
      created.push({ copy, slots, code });
      if (slots.length) await Slot.insertMany(slots);
    }
  } catch (error) {
    // Compensate on standalone MongoDB: remove every draft this request made. They are unpublished, so no student uses them.
    const ids = created.map((entry) => entry.copy._id);
    await Slot.deleteMany({ offeringId: { $in: ids }, assignedCount: 0 });
    await CourseOffering.deleteMany({ _id: { $in: ids }, isPublished: false });
    throw error;
  }

  const conflicts = [];
  for (const { slots, code } of created) {
    const rooms = await findRoomClashes(termId, slots, slots.map((slot) => slot._id));
    conflicts.push(...rooms.map((message) => ({ code, type: 'Room', message })));
  }
  const createdIds = new Set(created.map((entry) => String(entry.copy._id)));
  const termOfferings = await CourseOffering.find({ termId }).populate('courseId', 'code').populate('instructorIds', 'fullName').lean();
  const termSlots = await Slot.find({ offeringId: { $in: termOfferings.map((offering) => offering._id) } }).lean();
  const withSlots = termOfferings.map((offering) => ({
    id: String(offering._id), code: offering.courseId?.code, instructorIds: offering.instructorIds,
    slots: termSlots.filter((slot) => String(slot.offeringId) === String(offering._id)),
  }));
  const copies = withSlots.filter((offering) => createdIds.has(offering.id));
  const existing = withSlots.filter((offering) => !createdIds.has(offering.id));
  // Each copy is checked against the existing offerings and the later copies, so every pair is reported once.
  copies.forEach((copy, index) => {
    for (const other of [...existing, ...copies.slice(index + 1)]) {
      conflicts.push(...findInstructorClashes([copy, other]).map((message) => ({ code: copy.code, type: 'Instructor', message })));
    }
  });

  return res.status(created.length ? 201 : 200).json({
    message: `${formatCount(created.length, 'offering')} copied to ${termName(target)} as drafts, ${skipped.length} skipped`,
    created: created.map(({ copy, code }) => ({ id: String(copy._id), code })),
    skipped,
    conflicts,
  });
});

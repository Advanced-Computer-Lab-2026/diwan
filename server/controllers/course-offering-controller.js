import mongoose from 'mongoose';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Instructor from '../models/instructor.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import StudentSchedule from '../models/student-schedule.js';
import { findMissingLectureGroups, findRoomClashes } from '../utils/slot-clash.js';

const { isValidObjectId } = mongoose;

// Only these fields can be set by the client. isPublished starts false (Req 27 publishes),
// createdBy comes from the logged-in admin, and assignedCount starts at 0.
const OFFERING_FIELDS = ['courseId', 'termId', 'instructorIds', 'eligibleGroups'];
const UPDATABLE_OFFERING_FIELDS = ['instructorIds', 'eligibleGroups'];
// A slot is one group; it meets once per session (2 hours = 1 session). Tutorials and labs say
// which lecture group they belong to, so study group N's schedule can be built (reqs 28-30).
const SLOT_FIELDS = ['type', 'groupNumber', 'lectureGroup', 'sessions', 'maxCapacity'];

const pick = (source, fields) =>
  Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]));

const validIds = (res, ...ids) => {
  if (ids.every((id) => isValidObjectId(id))) return true;
  res.status(400).json({ message: 'Invalid id' });
  return false;
};

const sendValidationError = (res, error) =>
  res.status(400).json({
    message: 'Invalid course offering data',
    errors: Object.values(error.errors).map((err) => err.message),
  });

// Runs Mongoose validation on each document and sends a 400 with every message if any fail.
const validateOrRespond = async (res, ...docs) => {
  const errors = [];
  for (const doc of docs) {
    try {
      await doc.validate();
    } catch (error) {
      if (!(error instanceof mongoose.Error.ValidationError)) throw error;
      errors.push(...Object.values(error.errors).map((err) => err.message));
    }
  }
  if (errors.length === 0) return true;
  res.status(400).json({ message: 'Invalid course offering data', errors: [...new Set(errors)] });
  return false;
};

const missingInstructors = async (instructorIds = []) => {
  if (!Array.isArray(instructorIds) || !instructorIds.every(isValidObjectId)) return instructorIds;
  const found = await Instructor.find({ _id: { $in: instructorIds } }).select('_id').lean();
  const foundIds = new Set(found.map((instructor) => String(instructor._id)));
  return instructorIds.filter((id) => !foundIds.has(String(id)));
};

// Slots are "in use" when students are assigned to them or a schedule or template points at them.
const slotsInUse = async (slotIds) => {
  const [assigned, schedules, templates] = await Promise.all([
    Slot.countDocuments({ _id: { $in: slotIds }, assignedCount: { $gt: 0 } }),
    StudentSchedule.countDocuments({ slotIds: { $in: slotIds } }),
    ScheduleTemplate.countDocuments({ slotIds: { $in: slotIds } }),
  ]);
  const reasons = [];
  if (assigned > 0) reasons.push(`${assigned} slot(s) have assigned students`);
  if (schedules > 0) reasons.push(`${schedules} student schedule(s) use them`);
  if (templates > 0) reasons.push(`${templates} schedule template(s) use them`);
  return reasons;
};

// Loads offerings with their course, term, instructors and slots, ready to send.
const withDetails = async (filter) => {
  const offerings = await CourseOffering.find(filter)
    .populate('courseId', 'code name creditHours')
    .populate('termId', 'season academicYear')
    .populate('instructorIds', 'fullName email')
    .sort({ createdAt: 1 });
  const slots = await Slot.find({ offeringId: { $in: offerings.map((offering) => offering._id) } }).sort({
    type: 1,
    groupNumber: 1,
  });

  return offerings.map((offering) => ({
    ...offering.toJSON(),
    slots: slots.filter((slot) => String(slot.offeringId) === String(offering._id)).map((slot) => slot.toJSON()),
  }));
};

const findOneWithDetails = async (id) => (await withDetails({ _id: id }))[0];

// GET /api/course-offerings/options
// The terms, courses and instructors an admin can pick from when creating or editing an offering.
export const getOfferingOptions = async (req, res) => {
  try {
    const [terms, courses, instructors] = await Promise.all([
      AcademicTerm.find().select('season academicYear termStart').sort({ termStart: -1 }).lean(),
      Course.find().select('code name creditHours offeringSeasons').sort({ code: 1 }).lean(),
      Instructor.find().select('fullName email').sort({ fullName: 1 }).lean(),
    ]);
    return res.status(200).json({ terms, courses, instructors });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to load course offering options' });
  }
};

// Body: { courseId, termId, instructorIds, eligibleGroups,
//   slots: [{ type, groupNumber, lectureGroup, maxCapacity, sessions: [{ day, startTime, endTime, room }] }] }
export const createCourseOffering = async (req, res) => {
  try {
    const body = req.body ?? {};

    if (!isValidObjectId(body.courseId) || !isValidObjectId(body.termId)) {
      return res.status(400).json({ message: 'A valid courseId and termId are required' });
    }
    if (body.slots !== undefined && !Array.isArray(body.slots)) {
      return res.status(400).json({ message: 'slots must be an array' });
    }

    const [courseExists, termExists, unknownInstructors] = await Promise.all([
      Course.exists({ _id: body.courseId }),
      AcademicTerm.exists({ _id: body.termId }),
      missingInstructors(body.instructorIds),
    ]);
    if (!courseExists) return res.status(404).json({ message: 'Course not found' });
    if (!termExists) return res.status(404).json({ message: 'Academic term not found' });
    if (unknownInstructors.length > 0) {
      return res.status(404).json({ message: 'Some instructors were not found', errors: unknownInstructors });
    }

    if (await CourseOffering.exists({ courseId: body.courseId, termId: body.termId })) {
      return res.status(409).json({ message: 'This course already has an offering in this term' });
    }

    const offering = new CourseOffering({ ...pick(body, OFFERING_FIELDS), createdBy: req.user._id });
    const slots = (body.slots ?? []).map(
      (slot) => new Slot({ ...pick(slot ?? {}, SLOT_FIELDS), offeringId: offering._id })
    );
    if (!(await validateOrRespond(res, offering, ...slots))) return;

    const groupKeys = slots.map((slot) => `${slot.type}-${slot.groupNumber}`);
    if (new Set(groupKeys).size !== groupKeys.length) {
      return res.status(400).json({ message: 'Each slot type can only use a group number once per offering' });
    }

    const missingLectures = findMissingLectureGroups(slots);
    if (missingLectures.length > 0) {
      return res.status(400).json({ message: 'Invalid course offering data', errors: missingLectures });
    }

    const clashes = await findRoomClashes(offering.termId, slots);
    if (clashes.length > 0) {
      return res.status(409).json({ message: 'Room clash detected', errors: clashes });
    }

    await offering.save();
    try {
      await Slot.insertMany(slots);
    } catch (error) {
      // No transactions on a standalone MongoDB, so undo the offering by hand.
      await Slot.deleteMany({ offeringId: offering._id });
      await CourseOffering.deleteOne({ _id: offering._id });
      throw error;
    }

    return res.status(201).json(await findOneWithDetails(offering._id));
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This offering or one of its slot groups already exists' });
    }
    console.error(error);
    return res.status(500).json({ message: 'Failed to create course offering' });
  }
};

// GET /api/course-offerings?termId=<id>&isPublished=true|false (Req 23)
export const getCourseOfferings = async (req, res) => {
  try {
    const { termId, isPublished } = req.query;

    if (!isValidObjectId(termId)) {
      return res.status(400).json({ message: 'A valid termId query parameter is required' });
    }
    if (isPublished !== undefined && !['true', 'false'].includes(isPublished)) {
      return res.status(400).json({ message: 'isPublished must be true or false' });
    }

    const filter = { termId };
    if (isPublished !== undefined) filter.isPublished = isPublished === 'true';

    return res.status(200).json(await withDetails(filter));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to load course offerings' });
  }
};

// GET /api/course-offerings/:id (Req 23)
export const getCourseOfferingById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validIds(res, id)) return;

    const offering = await findOneWithDetails(id);
    if (!offering) return res.status(404).json({ message: 'Course offering not found' });

    return res.status(200).json(offering);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to load course offering' });
  }
};

// PATCH /api/course-offerings/:id (Req 25)
// Course and term are fixed once created: create a new offering instead of moving one.
export const updateCourseOffering = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validIds(res, id)) return;

    const updates = pick(req.body ?? {}, UPDATABLE_OFFERING_FIELDS);
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: `Provide at least one of: ${UPDATABLE_OFFERING_FIELDS.join(', ')}` });
    }

    const offering = await CourseOffering.findById(id);
    if (!offering) return res.status(404).json({ message: 'Course offering not found' });

    if (updates.instructorIds !== undefined) {
      const unknownInstructors = await missingInstructors(updates.instructorIds);
      if (unknownInstructors.length > 0) {
        return res.status(404).json({ message: 'Some instructors were not found', errors: unknownInstructors });
      }
    }

    offering.set(updates);
    if (!(await validateOrRespond(res, offering))) return;
    await offering.save();

    return res.status(200).json(await findOneWithDetails(id));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to update course offering' });
  }
};

// POST /api/course-offerings/:id/slots (Req 25)
export const addSlot = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validIds(res, id)) return;

    const offering = await CourseOffering.findById(id);
    if (!offering) return res.status(404).json({ message: 'Course offering not found' });

    const slot = new Slot({ ...pick(req.body ?? {}, SLOT_FIELDS), offeringId: offering._id });
    if (!(await validateOrRespond(res, slot))) return;

    const missingLectures = findMissingLectureGroups([slot], await Slot.find({ offeringId: offering._id }).lean());
    if (missingLectures.length > 0) {
      return res.status(400).json({ message: 'Invalid course offering data', errors: missingLectures });
    }

    const clashes = await findRoomClashes(offering.termId, [slot]);
    if (clashes.length > 0) {
      return res.status(409).json({ message: 'Room clash detected', errors: clashes });
    }

    await slot.save();
    return res.status(201).json(await findOneWithDetails(id));
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This offering already has a slot with that type and group number' });
    }
    console.error(error);
    return res.status(500).json({ message: 'Failed to add slot' });
  }
};

// PATCH /api/course-offerings/:id/slots/:slotId (Req 25)
// Must not create a timetable clash or drop maxCapacity below the assigned-student count.
export const updateSlot = async (req, res) => {
  try {
    const { id, slotId } = req.params;
    if (!validIds(res, id, slotId)) return;

    const updates = pick(req.body ?? {}, SLOT_FIELDS);
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({ message: `Provide at least one of: ${SLOT_FIELDS.join(', ')}` });
    }

    const [offering, slot] = await Promise.all([
      CourseOffering.findById(id),
      Slot.findOne({ _id: slotId, offeringId: id }),
    ]);
    if (!offering) return res.status(404).json({ message: 'Course offering not found' });
    if (!slot) return res.status(404).json({ message: 'Slot not found' });

    if (updates.maxCapacity !== undefined && Number(updates.maxCapacity) < slot.assignedCount) {
      return res.status(409).json({
        message: `maxCapacity cannot be lower than the ${slot.assignedCount} students already assigned to this slot`,
      });
    }

    const oldGroupNumber = slot.groupNumber;
    slot.set(updates);
    if (!(await validateOrRespond(res, slot))) return;

    const others = await Slot.find({ offeringId: id, _id: { $ne: slot._id } }).lean();
    const missingLectures = findMissingLectureGroups([slot], others);
    // Renumbering a lecture group would leave its tutorials and labs pointing at nothing
    if (slot.type === 'Lecture' && slot.groupNumber !== oldGroupNumber
      && others.some((other) => other.type !== 'Lecture' && other.lectureGroup === oldGroupNumber)) {
      missingLectures.push(`Tutorials or labs still belong to Lecture group ${oldGroupNumber}, so it can't be renumbered`);
    }
    if (missingLectures.length > 0) {
      return res.status(400).json({ message: 'Invalid course offering data', errors: missingLectures });
    }

    const clashes = await findRoomClashes(offering.termId, [slot], [slot._id]);
    if (clashes.length > 0) {
      return res.status(409).json({ message: 'Room clash detected', errors: clashes });
    }

    // The capacity condition is part of the filter, so if students were assigned between
    // the read above and this write, the update is refused instead of overbooking the slot.
    const filter = { _id: slotId, offeringId: id };
    if (updates.maxCapacity !== undefined) filter.assignedCount = { $lte: slot.maxCapacity };
    const $set = Object.fromEntries(Object.keys(updates).map((field) => [field, slot[field]]));

    const updated = await Slot.findOneAndUpdate(filter, { $set });
    if (!updated) {
      return res.status(409).json({
        message: 'The slot changed while saving (students may have just been assigned). Reload and try again.',
      });
    }

    return res.status(200).json(await findOneWithDetails(id));
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This offering already has a slot with that type and group number' });
    }
    console.error(error);
    return res.status(500).json({ message: 'Failed to update slot' });
  }
};

// DELETE /api/course-offerings/:id (Req 26)
// Blocked while any of its slots has assigned students or is used by a schedule or template.
export const deleteCourseOffering = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validIds(res, id)) return;

    const offering = await CourseOffering.findById(id);
    if (!offering) return res.status(404).json({ message: 'Course offering not found' });

    const slotIds = (await Slot.find({ offeringId: id }).select('_id').lean()).map((slot) => slot._id);
    const reasons = await slotsInUse(slotIds);
    if (reasons.length > 0) {
      return res.status(409).json({
        message: 'This offering is in use, so it cannot be deleted yet',
        errors: reasons,
      });
    }

    await Slot.deleteMany({ offeringId: id, assignedCount: 0 });
    await CourseOffering.deleteOne({ _id: id });
    return res.status(200).json({ message: 'Course offering deleted' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to delete course offering' });
  }
};

// DELETE /api/course-offerings/:id/slots/:slotId (Req 26)
// Blocked while the slot has assigned students or is used by a schedule or template.
export const deleteSlot = async (req, res) => {
  try {
    const { id, slotId } = req.params;
    if (!validIds(res, id, slotId)) return;

    const slot = await Slot.findOne({ _id: slotId, offeringId: id });
    if (!slot) {
      return res.status(404).json({ message: 'Slot not found' });
    }

    // A lecture group can't be deleted while tutorials or labs still belong to it
    if (slot.type === 'Lecture' && (await Slot.exists({ offeringId: id, type: { $ne: 'Lecture' }, lectureGroup: slot.groupNumber }))) {
      return res.status(409).json({
        message: 'This lecture group still has tutorials or labs, so it cannot be deleted yet',
        errors: [`Move or delete the tutorials and labs of Lecture group ${slot.groupNumber} first`],
      });
    }

    const reasons = await slotsInUse([slotId]);
    if (reasons.length > 0) {
      return res.status(409).json({
        message: 'This slot is in use, so it cannot be deleted yet',
        errors: reasons,
      });
    }

    // assignedCount: 0 in the filter stops the delete if a student was assigned just now.
    const deleted = await Slot.findOneAndDelete({ _id: slotId, offeringId: id, assignedCount: 0 });
    if (!deleted) {
      return res.status(409).json({ message: 'A student was just assigned to this slot. Reload and try again.' });
    }
    return res.status(200).json({ message: 'Slot deleted' });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to delete slot' });
  }
};

// PATCH /api/course-offerings/publish (Req 27)
// Body: { termId, publish: true|false, offeringIds?: [...] }. Without offeringIds, every
// offering in the term is changed. The whole request is refused if any target can't change.
export const setPublication = async (req, res) => {
  try {
    const { termId, publish, offeringIds } = req.body ?? {};

    if (!isValidObjectId(termId)) {
      return res.status(400).json({ message: 'A valid termId is required' });
    }
    if (typeof publish !== 'boolean') {
      return res.status(400).json({ message: 'publish must be true or false' });
    }
    if (
      offeringIds !== undefined &&
      (!Array.isArray(offeringIds) || offeringIds.length === 0 || !offeringIds.every(isValidObjectId))
    ) {
      return res.status(400).json({ message: 'offeringIds must be a non-empty array of valid ids' });
    }

    const filter = { termId };
    if (offeringIds) filter._id = { $in: [...new Set(offeringIds.map(String))] };

    const targets = await CourseOffering.find(filter).populate('courseId', 'code');
    if (offeringIds) {
      const found = new Set(targets.map((offering) => String(offering._id)));
      const missing = filter._id.$in.filter((id) => !found.has(id));
      if (missing.length > 0) {
        return res.status(404).json({ message: 'Some offerings were not found in this term', errors: missing });
      }
    }
    if (targets.length === 0) {
      return res.status(404).json({ message: 'This term has no course offerings' });
    }

    const toChange = targets.filter((offering) => offering.isPublished !== publish);
    const label = (offering) => offering.courseId?.code ?? String(offering._id);
    const blocked = [];

    for (const offering of toChange) {
      const slotIds = (await Slot.find({ offeringId: offering._id }).select('_id').lean()).map((slot) => slot._id);
      if (publish && slotIds.length === 0) {
        // An offering with no slots can't be scheduled, so there is nothing to publish.
        blocked.push(`${label(offering)}: add at least one slot first`);
      }
      if (!publish) {
        // Unpublishing would invalidate the schedules built on these slots.
        const reasons = await slotsInUse(slotIds);
        if (reasons.length > 0) blocked.push(`${label(offering)}: ${reasons.join(', ')}`);
      }
    }
    if (blocked.length > 0) {
      return res.status(409).json({
        message: publish ? 'Some offerings cannot be published yet' : 'Unpublishing would break existing schedules',
        errors: blocked,
      });
    }

    const result = await CourseOffering.updateMany(
      { _id: { $in: toChange.map((offering) => offering._id) }, isPublished: { $ne: publish } },
      { $set: { isPublished: publish } }
    );

    return res.status(200).json({
      message: `${result.modifiedCount} offering(s) ${publish ? 'published' : 'unpublished'}`,
      changed: result.modifiedCount,
      alreadyInState: targets.length - toChange.length,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to change publication status' });
  }
};

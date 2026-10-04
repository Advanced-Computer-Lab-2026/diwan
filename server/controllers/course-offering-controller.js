import mongoose from 'mongoose';
import CourseOffering from '../models/course-offering.js';
import { findRoomClashes } from '../utils/slot-clash.js';

const { isValidObjectId } = mongoose;

// Only these fields can be set by the client. isPublished starts false (Req 27 publishes)
// and assignedCount starts at 0 (scheduling features change it).
const OFFERING_FIELDS = ['course', 'term', 'academicYear', 'season', 'instructors', 'eligibleGroups'];
const SLOT_FIELDS = ['type', 'groupNumber', 'day', 'startTime', 'endTime', 'room', 'maxCapacity'];

const pick = (source, fields) =>
  Object.fromEntries(fields.filter((field) => source[field] !== undefined).map((field) => [field, source[field]]));

// Looks documents up by collection name so this works with whichever Term and Course
// models the team defines, as long as they follow the plural lowercase convention.
const existsInCollection = async (collectionName, id) =>
  Boolean(await mongoose.connection.db.collection(collectionName).findOne({ _id: new mongoose.Types.ObjectId(id) }, { projection: { _id: 1 } }));

const attachCourseDetails = async (offerings) => {
  const courseIds = [...new Set(offerings.map((offering) => String(offering.course)))].map(
    (id) => new mongoose.Types.ObjectId(id)
  );
  const courses = await mongoose.connection.db
    .collection('courses')
    .find({ _id: { $in: courseIds } }, { projection: { code: 1, name: 1, creditHours: 1 } })
    .toArray();
  const coursesById = new Map(courses.map((course) => [String(course._id), course]));

  return offerings.map((offering) => {
    const json = offering.toJSON();
    json.course = coursesById.get(String(offering.course)) ?? { _id: offering.course };
    return json;
  });
};

const sendValidationError = (res, error) =>
  res.status(400).json({
    message: 'Invalid course offering data',
    errors: Object.values(error.errors).map((err) => err.message),
  });

// POST /api/course-offerings (Req 22)
export const createCourseOffering = async (req, res) => {
  try {
    const body = req.body ?? {};

    if (!isValidObjectId(body.course) || !isValidObjectId(body.term)) {
      return res.status(400).json({ message: 'A valid course and term id are required' });
    }
    if (body.slots !== undefined && !Array.isArray(body.slots)) {
      return res.status(400).json({ message: 'slots must be an array' });
    }

    const [courseExists, termExists] = await Promise.all([
      existsInCollection('courses', body.course),
      existsInCollection('terms', body.term),
    ]);
    if (!courseExists) return res.status(404).json({ message: 'Course not found' });
    if (!termExists) return res.status(404).json({ message: 'Term not found' });

    const offering = new CourseOffering({
      ...pick(body, OFFERING_FIELDS),
      slots: (body.slots ?? []).map((slot) => pick(slot ?? {}, SLOT_FIELDS)),
    });

    try {
      await offering.validate();
    } catch (error) {
      if (error instanceof mongoose.Error.ValidationError) return sendValidationError(res, error);
      throw error;
    }

    if (await CourseOffering.exists({ course: offering.course, term: offering.term })) {
      return res.status(409).json({ message: 'This course already has an offering in this term' });
    }

    const clashes = await findRoomClashes(offering.term, offering.slots);
    if (clashes.length > 0) {
      return res.status(409).json({ message: 'Room clash detected', errors: clashes });
    }

    await offering.save();
    const [created] = await attachCourseDetails([offering]);
    return res.status(201).json(created);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: 'This course already has an offering in this term' });
    }
    console.error(error);
    return res.status(500).json({ message: 'Failed to create course offering' });
  }
};

// GET /api/course-offerings?term=<termId>&isPublished=true|false (Req 23)
export const getCourseOfferings = async (req, res) => {
  try {
    const { term, isPublished } = req.query;

    if (!isValidObjectId(term)) {
      return res.status(400).json({ message: 'A valid term query parameter is required' });
    }
    if (isPublished !== undefined && !['true', 'false'].includes(isPublished)) {
      return res.status(400).json({ message: 'isPublished must be true or false' });
    }

    const filter = { term };
    if (isPublished !== undefined) filter.isPublished = isPublished === 'true';

    const offerings = await CourseOffering.find(filter).sort({ createdAt: 1 });
    return res.status(200).json(await attachCourseDetails(offerings));
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to load course offerings' });
  }
};

// GET /api/course-offerings/:id (Req 23)
export const getCourseOfferingById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!isValidObjectId(id)) {
      return res.status(400).json({ message: 'Invalid course offering id' });
    }

    const offering = await CourseOffering.findById(id);
    if (!offering) return res.status(404).json({ message: 'Course offering not found' });

    const [details] = await attachCourseDetails([offering]);
    return res.status(200).json(details);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to load course offering' });
  }
};

// Fields an existing offering can change. Course and term are fixed once created:
// create a new offering instead of moving one.
const UPDATABLE_OFFERING_FIELDS = ['academicYear', 'season', 'instructors', 'eligibleGroups'];

const validIds = (res, ...ids) => {
  if (ids.every((id) => isValidObjectId(id))) return true;
  res.status(400).json({ message: 'Invalid id' });
  return false;
};

const validateOrRespond = async (res, offering) => {
  try {
    await offering.validate();
    return true;
  } catch (error) {
    if (error instanceof mongoose.Error.ValidationError) {
      sendValidationError(res, error);
      return false;
    }
    throw error;
  }
};

// PATCH /api/course-offerings/:id (Req 25)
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

    offering.set(updates);
    if (!(await validateOrRespond(res, offering))) return;

    await offering.save();
    const [updated] = await attachCourseDetails([offering]);
    return res.status(200).json(updated);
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

    offering.slots.push(pick(req.body ?? {}, SLOT_FIELDS));
    const newSlot = offering.slots.at(-1);
    if (!(await validateOrRespond(res, offering))) return;

    const clashes = await findRoomClashes(offering.term, offering.slots, offering._id);
    if (clashes.length > 0) {
      return res.status(409).json({ message: 'Room clash detected', errors: clashes });
    }

    // $push instead of save() so a concurrent change to another slot isn't overwritten.
    const updated = await CourseOffering.findByIdAndUpdate(
      id,
      { $push: { slots: newSlot.toObject() } },
      { new: true }
    );
    if (!updated) return res.status(404).json({ message: 'Course offering not found' });

    const [details] = await attachCourseDetails([updated]);
    return res.status(201).json(details);
  } catch (error) {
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

    const offering = await CourseOffering.findById(id);
    if (!offering) return res.status(404).json({ message: 'Course offering not found' });
    const slot = offering.slots.id(slotId);
    if (!slot) return res.status(404).json({ message: 'Slot not found' });

    if (updates.maxCapacity !== undefined && Number(updates.maxCapacity) < slot.assignedCount) {
      return res.status(409).json({
        message: `maxCapacity cannot be lower than the ${slot.assignedCount} students already assigned to this slot`,
      });
    }

    slot.set(updates);
    if (!(await validateOrRespond(res, offering))) return;

    const clashes = await findRoomClashes(offering.term, offering.slots, offering._id);
    if (clashes.length > 0) {
      return res.status(409).json({ message: 'Room clash detected', errors: clashes });
    }

    // The capacity condition is part of the filter, so if students were assigned between
    // the read above and this write, the update is refused instead of overbooking the slot.
    const filter = { _id: id, slots: { $elemMatch: { _id: slotId } } };
    if (updates.maxCapacity !== undefined) {
      filter.slots.$elemMatch.assignedCount = { $lte: slot.maxCapacity };
    }
    const $set = Object.fromEntries(Object.keys(updates).map((field) => [`slots.$.${field}`, slot[field]]));

    const updated = await CourseOffering.findOneAndUpdate(filter, { $set }, { new: true });
    if (!updated) {
      return res.status(409).json({
        message: 'The slot changed while saving (students may have just been assigned). Reload and try again.',
      });
    }

    const [details] = await attachCourseDetails([updated]);
    return res.status(200).json(details);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to update slot' });
  }
};

// DELETE /api/course-offerings/:id (Req 26)
// Blocked while any of its slots still has assigned students.
export const deleteCourseOffering = async (req, res) => {
  try {
    const { id } = req.params;
    if (!validIds(res, id)) return;

    const deleted = await CourseOffering.findOneAndDelete({
      _id: id,
      slots: { $not: { $elemMatch: { assignedCount: { $gt: 0 } } } },
    });
    if (deleted) return res.status(200).json({ message: 'Course offering deleted' });

    const offering = await CourseOffering.findById(id);
    if (!offering) return res.status(404).json({ message: 'Course offering not found' });

    const assigned = offering.slots.reduce((total, slot) => total + slot.assignedCount, 0);
    return res.status(409).json({
      message: `This offering has ${assigned} assigned student seat(s). Move or remove those assignments before deleting it.`,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to delete course offering' });
  }
};

// DELETE /api/course-offerings/:id/slots/:slotId (Req 26)
// Blocked while the slot still has assigned students.
export const deleteSlot = async (req, res) => {
  try {
    const { id, slotId } = req.params;
    if (!validIds(res, id, slotId)) return;

    const result = await CourseOffering.updateOne(
      { _id: id, slots: { $elemMatch: { _id: slotId, assignedCount: 0 } } },
      { $pull: { slots: { _id: slotId } } }
    );
    if (result.modifiedCount === 1) return res.status(200).json({ message: 'Slot deleted' });

    const offering = await CourseOffering.findById(id);
    if (!offering) return res.status(404).json({ message: 'Course offering not found' });
    const slot = offering.slots.id(slotId);
    if (!slot) return res.status(404).json({ message: 'Slot not found' });

    return res.status(409).json({
      message: `This slot has ${slot.assignedCount} assigned student(s). Move or remove them before deleting it.`,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to delete slot' });
  }
};

const hasAssignedStudents = { slots: { $elemMatch: { assignedCount: { $gt: 0 } } } };

// PATCH /api/course-offerings/publish (Req 27)
// Body: { term, publish: true|false, offeringIds?: [...] }. Without offeringIds, every
// offering in the term is changed. The whole request is refused if any target can't change.
export const setPublication = async (req, res) => {
  try {
    const { term, publish, offeringIds } = req.body ?? {};

    if (!isValidObjectId(term)) {
      return res.status(400).json({ message: 'A valid term id is required' });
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

    const filter = { term };
    if (offeringIds) filter._id = { $in: [...new Set(offeringIds.map(String))] };

    const targets = await CourseOffering.find(filter);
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

    const withDetails = await attachCourseDetails(targets);
    const label = (offering) => offering.course.code ?? String(offering._id);

    if (publish) {
      // An offering with no slots can't be scheduled, so there is nothing to publish.
      const empty = withDetails.filter((offering) => offering.slots.length === 0);
      if (empty.length > 0) {
        return res.status(409).json({
          message: 'Add at least one slot before publishing these offerings',
          errors: empty.map(label),
        });
      }
    } else {
      // Sprint 1: assigned students stand in for active or processed schedules.
      // TODO: also check real schedules once the scheduling features are merged.
      const inUse = withDetails.filter((offering) => offering.slots.some((slot) => slot.assignedCount > 0));
      if (inUse.length > 0) {
        return res.status(409).json({
          message: 'These offerings have assigned students, so unpublishing would break their schedules',
          errors: inUse.map(label),
        });
      }
    }

    // Repeat the safety condition in the write so a student assigned since the check above
    // still blocks the unpublish. Offerings already in the requested state are left alone.
    const alreadyInState = targets.filter((offering) => offering.isPublished === publish).length;
    const writeFilter = {
      ...filter,
      isPublished: { $ne: publish },
      ...(publish ? { 'slots.0': { $exists: true } } : { $nor: [hasAssignedStudents] }),
    };
    const result = await CourseOffering.updateMany(writeFilter, { $set: { isPublished: publish } });

    const skipped = targets.length - alreadyInState - result.modifiedCount;
    return res.status(200).json({
      message: `${result.modifiedCount} offering(s) ${publish ? 'published' : 'unpublished'}`,
      changed: result.modifiedCount,
      alreadyInState,
      ...(skipped > 0 && { skipped, note: 'Some offerings changed while saving. Reload and try again.' }),
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: 'Failed to change publication status' });
  }
};

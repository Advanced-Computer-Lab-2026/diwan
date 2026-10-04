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
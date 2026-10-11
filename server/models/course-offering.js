import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const courseOfferingSchema = new mongoose.Schema(
  {
    courseId: { type: ObjectId, ref: 'Course', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    instructorIds: {
      type: [{ type: ObjectId, ref: 'Instructor' }],
      validate: [
        { validator: (v) => Array.isArray(v) && v.length > 0, message: 'An offering needs at least one instructor' },
        { validator: (v) => Array.isArray(v) && v.every(mongoose.isObjectIdOrHexString), message: 'Instructor ids must be valid' },
        { validator: (v) => Array.isArray(v) && new Set(v.map(String)).size === v.length, message: 'Instructors must not repeat' },
      ],
    },
    // Which major/semester groups can take it, e.g. [{ major: 'CS', semester: 3 }]
    eligibleGroups: {
      type: [
        {
          _id: false,
          major: { type: String, enum: ['CS', 'DMET'], required: true },
          semester: { type: Number, min: 1, max: 10, required: true, validate: [Number.isInteger, 'Semester must be an integer'] },
        },
      ],
      validate: [
        { validator: (v) => Array.isArray(v) && v.length > 0 && v.every(Boolean), message: 'An offering needs valid eligible groups' },
        {
          validator: (v) => Array.isArray(v) && new Set(v.map((group) => `${group?.major}-${group?.semester}`)).size === v.length,
          message: 'Eligible major/semester groups must not repeat',
        },
      ],
    },
    // Drafts (including duplicated ones, req 24) stay unpublished until the admin publishes them
    isPublished: { type: Boolean, default: false },
    createdBy: { type: ObjectId, ref: 'Admin', required: true },
  },
  { timestamps: true }
);

// A course can be offered only once per term (req 24: skip, don't overwrite)
courseOfferingSchema.index({ courseId: 1, termId: 1 }, { unique: true });

const CourseOffering = mongoose.model('CourseOffering', courseOfferingSchema);

export default CourseOffering;

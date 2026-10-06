import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const courseOfferingSchema = new mongoose.Schema(
  {
    courseId: { type: ObjectId, ref: 'Course', required: true },
    termId: { type: ObjectId, ref: 'AcademicTerm', required: true },
    instructorIds: {
      type: [{ type: ObjectId, ref: 'Instructor' }],
      validate: [(v) => v.length > 0, 'An offering needs at least one instructor'],
    },
    // Which major/semester groups can take it, e.g. [{ major: 'CS', semester: 3 }]
    eligibleGroups: {
      type: [
        {
          _id: false,
          major: { type: String, enum: ['CS', 'DMET'], required: true },
          semester: { type: Number, min: 1, max: 10, required: true },
        },
      ],
      validate: [(v) => v.length > 0, 'An offering needs at least one eligible group'],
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
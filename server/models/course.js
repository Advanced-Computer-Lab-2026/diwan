import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const courseSchema = new mongoose.Schema(
  {
    // e.g. CSEN 301, CHEMp 102 (not uppercased: the curriculum uses CHEMp / PHYSt)
    code: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      match: [/^[A-Za-z]+ \d{3}$/, 'Course code must look like CSEN 301'],
    },
    name: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 0 },
    // From the curriculum sheet: 2 hours = 1 session (lecture, tutorial or lab)
    lectureHours: { type: Number, default: 0, min: 0 },
    tutorialHours: { type: Number, default: 0, min: 0 },
    labHours: { type: Number, default: 0, min: 0 },
    type: { type: String, enum: ['core', 'elective', 'huma'], required: true },
    majors: {
      type: [{ type: String, enum: ['CS', 'DMET'] }],
      validate: [(v) => v.length > 0, 'A course must belong to at least one major'],
    },
    recommendedSemester: { type: Number, min: 1, max: 10 },
    // Winter or Spring, optionally plus Summer; never both Winter and Spring
    offeringSeasons: {
      type: [{ type: String, enum: ['Winter', 'Spring', 'Summer'] }],
      validate: [
        {
          validator: (v) => v.includes('Winter') || v.includes('Spring'),
          message: 'A course must be offered in Winter or Spring',
        },
        { validator: (v) => new Set(v).size === v.length, message: 'Seasons must not repeat' },
        {
          validator: (v) => !(v.includes('Winter') && v.includes('Spring')),
          message: 'A course cannot be offered in both Winter and Spring',
        },
      ],
    },
    prerequisites: [{ type: ObjectId, ref: 'Course' }],
    createdBy: { type: ObjectId, ref: 'Admin', required: true },
  },
  { timestamps: true }
);

const Course = mongoose.model('Course', courseSchema);

export default Course;
import mongoose from 'mongoose';
import AcademicRecord from '../models/academic-record.js';
import AcademicTerm from '../models/academic-term.js';
import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import { getDraftCoursePolicy } from '../utils/draft-course-policy.js';
import { getDraftCourseRemovalPolicy } from '../utils/draft-course-removal-policy.js';
import { getDraftSaveMetadata } from '../utils/draft-save-metadata.js';
import { getEligibleCourses } from '../utils/eligible-courses.js';

export const loadAdvisingDraft = async (studentId, termId, { session = null, transactionsSupported: supported } = {}) => {
  const run = async (queries) => {
    if (!session) return Promise.all(queries);
    // Operations sharing a transaction session must run sequentially.
    const results = [];
    for (const query of queries) results.push(await query);
    return results;
  };
  const [student, term] = await run([
    Student.findOne({ studentId: studentId.trim(), studentType: 'Advising' })
      .select('_id studentId studentType fullName major currentSemester gpa updatedAt __v').session(session).lean(),
    AcademicTerm.findById(termId).select('season academicYear advisingDeadline updatedAt __v').session(session).lean(),
  ]);
  if (!student || !term) return { student, term };

  const [courses, records, offerings, schedule] = await run([
    Course.find().select('code name creditHours lectureHours tutorialHours labHours type studyPlan offeringSeasons prerequisites updatedAt __v').session(session).lean(),
    AcademicRecord.find({ studentId: student._id }).select('studentId courseId result academicYear season updatedAt __v').session(session).lean(),
    CourseOffering.find({ termId: term._id, isPublished: true }).select('courseId termId isPublished eligibleGroups updatedAt __v').session(session).lean(),
    StudentSchedule.findOne({ studentId: student._id, termId: term._id }).session(session).lean(),
  ]);
  const selectedCourseIds = Array.isArray(schedule?.selectedCourseIds) ? [...schedule.selectedCourseIds] : [];
  if (schedule && schedule.selectedCourseIds !== undefined && !Array.isArray(schedule.selectedCourseIds)) selectedCourseIds.push(null);
  // Persisted Group3 selections are read from lean data, never added to its schema or dual-written.
  if (Array.isArray(schedule?.courseIds)) selectedCourseIds.push(...schedule.courseIds);
  else if (schedule?.courseIds !== undefined) selectedCourseIds.push(null);
  const slotIds = Array.isArray(schedule?.slotIds) ? schedule.slotIds : [];
  if (schedule && schedule.slotIds !== undefined && !Array.isArray(schedule.slotIds)) selectedCourseIds.push(null);
  let slots = [];
  let transactionsSupported = supported === true;
  if (slotIds.length) {
    const storedSlots = await Slot.find({ _id: { $in: slotIds.filter(mongoose.isObjectIdOrHexString) } })
      .select('offeringId assignedCount maxCapacity type groupNumber lectureGroup sessions updatedAt __v').session(session).lean();
    const assignedOfferings = await CourseOffering.find({ _id: {
      $in: storedSlots.map(({ offeringId }) => offeringId).filter(mongoose.isObjectIdOrHexString),
    } }).select('courseId termId isPublished eligibleGroups updatedAt __v').session(session).lean();
    const offeringMap = new Map(assignedOfferings.map((offering) => [String(offering._id), offering]));
    slots = storedSlots.map((slot) => ({
      ...slot, offeringReference: slot.offeringId,
      offeringId: offeringMap.get(String(slot.offeringId).toLowerCase()) ?? null,
    }));
    const slotMap = new Map(slots.map((slot) => [String(slot._id), slot]));
    for (const id of slotIds) {
      const offering = slotMap.get(String(id).toLowerCase())?.offeringId;
      selectedCourseIds.push(String(offering?.termId) === String(term._id) ? offering.courseId : null);
    }
    if (supported === undefined) {
      const hello = await StudentSchedule.db.db.admin().command({ hello: 1 });
      transactionsSupported = hello.logicalSessionTimeoutMinutes != null && Boolean(hello.setName || hello.msg === 'isdbgrid');
    }
  }
  const bachelorProjectSelected = Boolean(schedule?.bachelorProject);
  const eligibility = getEligibleCourses({ student, term, courses, offerings, records, selectedCourseIds, bachelorProjectSelected });
  const policy = getDraftCoursePolicy({ student, term, schedule, courses, records, selectedCourseIds, eligibility });
  const removalSchedule = schedule?.courseIds === undefined ? schedule : {
    ...schedule,
    selectedCourseIds: [
      ...(Array.isArray(schedule.selectedCourseIds) ? schedule.selectedCourseIds : schedule.selectedCourseIds === undefined ? [] : [null]),
      ...(Array.isArray(schedule.courseIds) ? schedule.courseIds : [null]),
    ],
  };
  const removal = getDraftCourseRemovalPolicy({ term, schedule: removalSchedule, courses, records, slots, transactionsSupported });
  // Req 72: the existing removal writer does not own upstream courseIds selections.
  const upstreamCourseIds = new Set((Array.isArray(schedule?.courseIds) ? schedule.courseIds : [])
    .filter(mongoose.isObjectIdOrHexString).map((id) => String(id).toLowerCase()));
  for (const course of removal.selectedCourses) {
    if (upstreamCourseIds.has(course.id)) {
      course.canRemove = false;
      course.blockingReasons.push('Course removal for upstream draft selections is not integrated; its slots can still be edited independently.');
    }
  }
  return {
    student, term, schedule, courses, records, offerings, selectedCourseIds, slots, transactionsSupported,
    view: {
      student: {
        studentId: student.studentId, fullName: student.fullName,
        major: ['CS', 'DMET'].includes(student.major) ? student.major : null,
        currentSemester: Number.isInteger(student.currentSemester) && student.currentSemester > 0 ? student.currentSemester : null,
      },
      term: { id: String(term._id), season: term.season, academicYear: term.academicYear },
      bachelorProjectSelected,
      unavailableReasons: eligibility.unavailableReasons,
      ...policy,
      draft: {
        ...policy.draft, ...removal.draft,
        ...getDraftSaveMetadata(schedule),
      },
      selectedCourses: removal.selectedCourses,
      selectionIssues: removal.selectionIssues,
    },
  };
};

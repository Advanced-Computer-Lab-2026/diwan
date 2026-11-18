import AcademicTerm from '../models/academic-term.js';
import CourseOffering from '../models/course-offering.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import '../models/course.js';
import { releaseSeats, takeSeats } from '../utils/seats.js';
import { buildStudyGroupSchedule } from '../utils/template-rules.js';
import { notify } from '../utils/notify.js';

const COURSE_FIELDS = 'code name lectureHours tutorialHours labHours';

// The published offerings a major + semester must take in a term
const requiredOfferings = ({ termId, major, semester }) => CourseOffering.find({
  termId,
  isPublished: true,
  eligibleGroups: { $elemMatch: { major, semester } },
});

// Loads the offerings a major + semester must take, and works out study group N's schedule
const loadStudyGroupSchedule = async ({ termId, major, semester, studyGroup }) => {
  const offerings = await requiredOfferings({ termId, major, semester }).populate('courseId', COURSE_FIELDS);
  offerings.sort((a, b) => a.courseId.code.localeCompare(b.courseId.code));

  const slots = await Slot.find({ offeringId: { $in: offerings.map((offering) => offering._id) } });
  const schedule = buildStudyGroupSchedule({ offerings, slots, studyGroup });
  return { offerings, ...schedule };
};

const alreadyExists = (major, semester, studyGroup) =>
  `${major} semester ${semester} study group ${studyGroup} already has a template this term`;


// Req 29: compares a saved template with study group N's current groups (after req 22/25/26 changes).
// codeOf(slot) gives the course code of one of the current groups
const describeTemplate = async (template, currentSlots, codeOf) => {
  const saved = template.slotIds.map(String);
  const current = currentSlots.map((slot) => slot.id);
  const addedIds = current.filter((id) => !saved.includes(id));
  const removedIds = saved.filter((id) => !current.includes(id));

  // Names of the groups that left the template (they may have been deleted by the Administrator)
  const removedSlots = await Slot.find({ _id: { $in: removedIds } })
    .populate({ path: 'offeringId', select: 'courseId', populate: { path: 'courseId', select: 'code' } });
  const name = (slot) => `${slot.offeringId?.courseId?.code ?? 'Unknown course'} ${slot.type} ${slot.groupNumber}`;
  const removed = removedSlots.map(name);
  const deleted = removedIds.length - removedSlots.length;
  if (deleted > 0) removed.push(`${deleted} group(s) the Administrator deleted`);

  return {
    _id: template._id,
    isPublished: template.isPublished,
    assignedStudents: await StudentSchedule.countDocuments({ templateId: template._id }),
    outOfDate: addedIds.length > 0 || removedIds.length > 0,
    added: currentSlots.filter((slot) => addedIds.includes(slot.id)).map((slot) => `${codeOf(slot)} ${slot.type} ${slot.groupNumber}`),
    removed,
  };
};

// Req 28: the study groups of a major + semester (the tutorial and lab group numbers the
// Administrator created in req 22), and whether each one already has a template
export const listStudyGroups = async (req, res) => {
  const { termId, major, semester } = req.validated;

  if (!(await AcademicTerm.exists({ _id: termId }))) {
    return res.status(404).json({ message: 'Academic term not found' });
  }

  const offeringIds = await requiredOfferings(req.validated).distinct('_id');
  const numbers = await Slot.distinct('groupNumber', { offeringId: { $in: offeringIds }, type: { $in: ['Tutorial', 'Lab'] } });
  const templates = await ScheduleTemplate.find({ termId, major, semester }).select('studyGroup isPublished');

  return res.json(numbers
    .sort((a, b) => a - b)
    .map((number) => {
      const template = templates.find((t) => t.studyGroup === number);
      return { number, hasTemplate: Boolean(template), isPublished: Boolean(template?.isPublished) };
    }));
};

// Req 28/29: study group N's weekly schedule (as the offerings are now), any problems,
// and, if a template already exists, how it compares
export const previewScheduleTemplate = async (req, res) => {
  const { termId, major, semester, studyGroup } = req.validated;

  const term = await AcademicTerm.findById(termId).select('season academicYear');
  if (!term) {
    return res.status(404).json({ message: 'Academic term not found' });
  }

  const { offerings, slots, problems } = await loadStudyGroupSchedule(req.validated);
  if (offerings.length === 0) {
    problems.push(`There are no published offerings for ${major} semester ${semester} in this term`);
  }
  const template = await ScheduleTemplate.findOne({ termId, major, semester, studyGroup });

  // Each group with its course code and name, so the page can label the boxes
  const courseOf = (slot) => offerings.find((offering) => offering._id.equals(slot.offeringId)).courseId;
    return res.json({
    term,
    slots: slots.map((slot) => ({ ...slot.toJSON(), code: courseOf(slot).code, name: courseOf(slot).name })),
    problems,
    template: template ? await describeTemplate(template, slots, (slot) => courseOf(slot).code) : null,
  });
};

// Req 28: Coordinator creates the standard schedule template for a major, semester and study group
export const createScheduleTemplate = async (req, res) => {
  const { termId, major, semester, studyGroup } = req.body;

  const term = await AcademicTerm.findById(termId);
  if (!term) {
    return res.status(404).json({ message: 'Academic term not found' });
  }

  if (await ScheduleTemplate.exists({ termId, major, semester, studyGroup })) {
    return res.status(409).json({ message: alreadyExists(major, semester, studyGroup) });
  }

  const { offerings, slots, problems } = await loadStudyGroupSchedule(req.body);
  if (offerings.length === 0) {
    return res.status(400).json({ message: `There are no published offerings for ${major} semester ${semester} in this term` });
  }
  if (problems.length > 0) {
    return res.status(400).json({ message: 'The template is not valid', errors: problems });
  }

  try {
    const template = await ScheduleTemplate.create({
      termId,
      major,
      semester,
      studyGroup,
      slotIds: slots.map((slot) => slot._id),
      createdBy: req.user._id,
    });
    return res.status(201).json(template);
  } catch (error) {
    // Two requests created the same group at the same moment: the unique index stops the second
    if (error.code === 11000) {
      return res.status(409).json({ message: alreadyExists(major, semester, studyGroup) });
    }
    throw error;
  }
};


// Req 29: brings a template up to date with the Administrator's current offerings
export const refreshScheduleTemplate = async (req, res) => {
  const template = await ScheduleTemplate.findById(req.params.id);
  if (!template) {
    return res.status(404).json({ message: 'Template not found' });
  }

  // Option A (until the PM decides): students' own schedules are copies, so don't change it under them
  const assigned = await StudentSchedule.countDocuments({ templateId: template._id });
  if (assigned > 0) {
    return res.status(409).json({ message: `Can't update: ${assigned} student(s) are already assigned to study group ${template.studyGroup}` });
  }

  const { slots, problems } = await loadStudyGroupSchedule(template);
  if (problems.length > 0) {
    return res.status(400).json({ message: 'The template is not valid', errors: problems });
  }

  template.slotIds = slots.map((slot) => slot._id);
  await template.save();
  return res.json(template);
};


// Req 29: publishes or unpublishes a template (req 30 only assigns students from published templates)
export const setTemplatePublished = async (req, res) => {
  const { isPublished } = req.body;
  const template = await ScheduleTemplate.findById(req.params.id);
  if (!template) {
    return res.status(404).json({ message: 'Template not found' });
  }

  if (isPublished) {
    // Only a valid, up-to-date template can be published
    const { slots, problems } = await loadStudyGroupSchedule(template);
    if (problems.length > 0) {
      return res.status(400).json({ message: 'The template is not valid', errors: problems });
    }
    const current = slots.map((slot) => slot.id).sort().join();
    if (current !== template.slotIds.map(String).sort().join()) {
      return res.status(400).json({ message: 'The offerings changed since this template was saved. Update it before publishing' });
    }
  } else {
    // Option A: students assigned from this template keep depending on it
    const assigned = await StudentSchedule.countDocuments({ templateId: template._id });
    if (assigned > 0) {
      return res.status(409).json({ message: `Can't unpublish: ${assigned} student(s) are already assigned to study group ${template.studyGroup}` });
    }
  }

  template.isPublished = isPublished;
  await template.save();
  return res.json(template);
};

// Req 30: the active Normal students of the template's major and semester, and the study group
// each one is in this term (null = not assigned yet)
export const listTemplateStudents = async (req, res) => {
  const template = await ScheduleTemplate.findById(req.params.id);
  if (!template) {
    return res.status(404).json({ message: 'Template not found' });
  }

  const students = await Student.find({
    studentType: 'Normal',
    isActive: true,
    major: template.major,
    currentSemester: template.semester,
  }).select('fullName email studentId').sort({ fullName: 1 });

  const schedules = await StudentSchedule.find({ termId: template.termId, studentId: { $in: students.map((student) => student._id) } })
    .populate('templateId', 'studyGroup');
  const studyGroupOf = (student) => schedules.find((schedule) => schedule.studentId.equals(student._id))?.templateId?.studyGroup ?? null;

  return res.json(students.map((student) => ({
    _id: student._id,
    fullName: student.fullName,
    email: student.email,
    studentId: student.studentId,
    studyGroup: studyGroupOf(student),
  })));
};

// Req 30: puts one student in the template's study group (or moves them from another one).
// Returns { ok, message }
const assignStudent = async (student, template) => {
  const group = `study group ${template.studyGroup}`;
  if (!student) return { ok: false, message: 'Student not found' };
  if (student.studentType !== 'Normal' || !student.isActive) {
    return { ok: false, message: `${student.fullName} is not an active normal student` };
  }
  if (student.major !== template.major || student.currentSemester !== template.semester) {
    return { ok: false, message: `${student.fullName} is not ${template.major} semester ${template.semester}` };
  }

  const existing = await StudentSchedule.findOne({ studentId: student._id, termId: template.termId }).populate('templateId', 'studyGroup');
  if (existing?.templateId?._id.equals(template._id)) {
    return { ok: false, message: `${student.fullName} is already in ${group}` };
  }

  // Groups shared by the old and new study group (e.g. the same lecture) keep their seat
  const oldIds = (existing?.slotIds ?? []).map(String);
  const newIds = template.slotIds.map(String);
  const toTake = newIds.filter((id) => !oldIds.includes(id));
  const toRelease = oldIds.filter((id) => !newIds.includes(id));

  // 1. Check first: nothing changes if a group is full
  const slots = await Slot.find({ _id: { $in: toTake } })
    .populate({ path: 'offeringId', select: 'courseId', populate: { path: 'courseId', select: 'code' } });
  const label = (slot) => `${slot.offeringId.courseId.code} ${slot.type} ${slot.groupNumber}`;
  if (slots.length !== toTake.length) {
    return { ok: false, message: `A group in ${group} no longer exists. Update the template first` };
  }
  const full = slots.filter((slot) => slot.assignedCount >= slot.maxCapacity);
  if (full.length > 0) {
    return { ok: false, message: `${student.fullName} can't join ${group}: ${full.map(label).join(', ')} is full` };
  }

  // 2. Take the seats, each "+1 only if not full" (undone if someone took the last seat meanwhile)
  const fullNow = await takeSeats(toTake);
  if (fullNow) {
    const slot = slots.find((s) => s.id === String(fullNow));
    return { ok: false, message: `${student.fullName} can't join ${group}: ${label(slot)} just became full` };
  }

  // 3. Give back the old group's seats and save the student's processed schedule
  await releaseSeats(toRelease);
  const from = existing?.templateId?.studyGroup;
  if (existing) {
    existing.templateId = template._id;
    existing.slotIds = template.slotIds;
    existing.status = 'Processed';
    await existing.save();
  } else {
    await StudentSchedule.create({
      studentId: student._id,
      termId: template.termId,
      templateId: template._id,
      slotIds: template.slotIds,
      status: 'Processed',
    });
  }
  const where = `${template.major} semester ${template.semester}, study group ${template.studyGroup}`;
  await notify(student._id, from
    ? `You were moved from study group ${from} to ${where}. Your new weekly schedule is ready.`
    : `You were assigned to ${where}. Your weekly schedule is ready.`, { email: 'Your weekly schedule is ready' });
  return { ok: true, message: from ? `${student.fullName} moved from study group ${from} to ${template.studyGroup}` : `${student.fullName} assigned to ${group}` };
};

// Req 30: assigns or reassigns Normal students to the template's study group.
// Each student is handled on their own, so one full group doesn't stop the others
export const assignTemplateStudents = async (req, res) => {
  const template = await ScheduleTemplate.findById(req.params.id);
  if (!template) {
    return res.status(404).json({ message: 'Template not found' });
  }
  if (!template.isPublished) {
    return res.status(400).json({ message: 'Publish the template before assigning students' });
  }

  const students = await Student.find({ _id: { $in: req.body.studentIds } });
  const results = [];
  for (const studentId of req.body.studentIds) {
    const student = students.find((s) => s.id === studentId);
    results.push({ studentId, ...(await assignStudent(student, template)) });
  }
  return res.json(results);
};

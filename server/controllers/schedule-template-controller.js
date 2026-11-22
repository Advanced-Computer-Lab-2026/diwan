import AcademicTerm from '../models/academic-term.js';
import CourseOffering from '../models/course-offering.js';
import ScheduleTemplate from '../models/schedule-template.js';
import Slot from '../models/slot.js';
import Student from '../models/student.js';
import StudentSchedule from '../models/student-schedule.js';
import '../models/course.js';
import { releaseSeats, takeSeats } from '../utils/seats.js';
import { buildGroupSchedule, groupName } from '../utils/template-rules.js';
import { notify } from '../utils/notify.js';
import { formatCount } from '../utils/plural.js';

const COURSE_FIELDS = 'code name lectureHours tutorialHours labHours';

// The published offerings a major + semester must take in a term
const requiredOfferings = ({ termId, major, semester }) => CourseOffering.find({
  termId,
  isPublished: true,
  eligibleGroups: { $elemMatch: { major, semester } },
});

// Loads the offerings a major + semester must take, and works out Tutorial T's schedule and lecture group
const loadGroupSchedule = async ({ termId, major, semester, tutorialGroup }) => {
  const offerings = await requiredOfferings({ termId, major, semester }).populate('courseId', COURSE_FIELDS);
  offerings.sort((a, b) => a.courseId.code.localeCompare(b.courseId.code));

  const slots = await Slot.find({ offeringId: { $in: offerings.map((offering) => offering._id) } });
  const schedule = buildGroupSchedule({ offerings, slots, tutorialGroup });
  return { offerings, ...schedule };
};

const alreadyExists = (major, semester, group) =>
  `${major} semester ${semester}, ${groupName(group)} already has a template this term`;


// Req 29: compares a saved template with Tutorial T's current groups (after req 22/25/26 changes).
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
  if (deleted > 0) removed.push(`${formatCount(deleted, 'group')} the administrator deleted`);

  return {
    _id: template._id,
    isPublished: template.isPublished,
    assignedStudents: await StudentSchedule.countDocuments({ templateId: template._id }),
    outOfDate: addedIds.length > 0 || removedIds.length > 0,
    added: currentSlots.filter((slot) => addedIds.includes(slot.id)).map((slot) => `${codeOf(slot)} ${slot.type} ${slot.groupNumber}`),
    removed,
  };
};

// Req 28: the groups of a major + semester: every tutorial (and lab) number the Administrator created
// in req 22, the lecture group it belongs to, and whether it already has a template
export const listGroups = async (req, res) => {
  const { termId, major, semester } = req.validated;

  if (!(await AcademicTerm.exists({ _id: termId }))) {
    return res.status(404).json({ message: 'Academic term not found' });
  }

  const offeringIds = await requiredOfferings(req.validated).distinct('_id');
  const children = await Slot.find({ offeringId: { $in: offeringIds }, type: { $in: ['Tutorial', 'Lab'] } })
    .select('groupNumber lectureGroup').lean();
  const templates = await ScheduleTemplate.find({ termId, major, semester }).select('tutorialGroup isPublished');

  // The lecture group of each tutorial number; null when the courses disagree (the preview explains why)
  const numbers = [...new Set(children.map((slot) => slot.groupNumber))];
  const lectureOf = (number) => {
    const groups = [...new Set(children.filter((slot) => slot.groupNumber === number && slot.lectureGroup != null).map((slot) => slot.lectureGroup))];
    return groups.length === 1 ? groups[0] : null;
  };

  return res.json(numbers
    .map((tutorialGroup) => {
      const template = templates.find((t) => t.tutorialGroup === tutorialGroup);
      return { lectureGroup: lectureOf(tutorialGroup), tutorialGroup, hasTemplate: Boolean(template), isPublished: Boolean(template?.isPublished) };
    })
    .sort((a, b) => (a.lectureGroup ?? Infinity) - (b.lectureGroup ?? Infinity) || a.tutorialGroup - b.tutorialGroup));
};

// Req 28/29: Tutorial T's weekly schedule (as the offerings are now), its lecture group, any problems,
// and, if a template already exists, how it compares
export const previewScheduleTemplate = async (req, res) => {
  const { termId, major, semester, tutorialGroup } = req.validated;

  const term = await AcademicTerm.findById(termId).select('season academicYear');
  if (!term) {
    return res.status(404).json({ message: 'Academic term not found' });
  }

  const { offerings, slots, lectureGroup, problems } = await loadGroupSchedule(req.validated);
  if (offerings.length === 0) {
    problems.push(`There are no published offerings for ${major} semester ${semester} in this term`);
  }
  const template = await ScheduleTemplate.findOne({ termId, major, semester, tutorialGroup });

  // Each group with its course code and name, so the page can label the boxes
  const courseOf = (slot) => offerings.find((offering) => offering._id.equals(slot.offeringId)).courseId;
    return res.json({
    term,
    lectureGroup,
    slots: slots.map((slot) => ({ ...slot.toJSON(), code: courseOf(slot).code, name: courseOf(slot).name })),
    problems,
    template: template ? await describeTemplate(template, slots, (slot) => courseOf(slot).code) : null,
  });
};

// Req 28: Coordinator creates the standard schedule template for a major, semester and tutorial group.
// The lecture group is worked out by the server from the offerings, never sent by the client
export const createScheduleTemplate = async (req, res) => {
  const { termId, major, semester, tutorialGroup } = req.body;

  const term = await AcademicTerm.findById(termId);
  if (!term) {
    return res.status(404).json({ message: 'Academic term not found' });
  }

  const { offerings, slots, lectureGroup, problems } = await loadGroupSchedule(req.body);
  if (await ScheduleTemplate.exists({ termId, major, semester, tutorialGroup })) {
    return res.status(409).json({ message: alreadyExists(major, semester, { lectureGroup, tutorialGroup }) });
  }
  if (offerings.length === 0) {
    return res.status(400).json({ message: `There are no published offerings for ${major} semester ${semester} in this term` });
  }
  if (lectureGroup === null) problems.push(`The lecture group of Tutorial ${tutorialGroup} cannot be worked out`);
  if (problems.length > 0) {
    return res.status(400).json({ message: 'The template is not valid', errors: [...new Set(problems)] });
  }

  try {
    const template = await ScheduleTemplate.create({
      termId,
      major,
      semester,
      lectureGroup,
      tutorialGroup,
      slotIds: slots.map((slot) => slot._id),
      createdBy: req.user._id,
    });
    return res.status(201).json(template);
  } catch (error) {
    // Two requests created the same group at the same moment: the unique index stops the second
    if (error.code === 11000) {
      return res.status(409).json({ message: alreadyExists(major, semester, { lectureGroup, tutorialGroup }) });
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
    return res.status(409).json({ message: `Can't update: ${formatCount(assigned, 'student')} ${assigned === 1 ? 'is' : 'are'} already assigned to ${groupName(template)}` });
  }

  const { slots, lectureGroup, problems } = await loadGroupSchedule(template);
  // Req 29: the Administrator moved Tutorial T to another lecture group; the template's group name would be wrong
  if (lectureGroup !== template.lectureGroup) {
    problems.push(`Tutorial ${template.tutorialGroup} now belongs to Lecture ${lectureGroup ?? '(unknown)'}, not Lecture ${template.lectureGroup}. Create a new template for it instead`);
  }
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
    const { slots, problems } = await loadGroupSchedule(template);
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
      return res.status(409).json({ message: `Can't unpublish: ${formatCount(assigned, 'student')} ${assigned === 1 ? 'is' : 'are'} already assigned to ${groupName(template)}` });
    }
  }

  template.isPublished = isPublished;
  await template.save();
  return res.json(template);
};

// Req 30: the active Normal students of the template's major and semester, and the group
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
    .populate('templateId', 'lectureGroup tutorialGroup');
  const templateOf = (student) => schedules.find((schedule) => schedule.studentId.equals(student._id))?.templateId;

  return res.json(students.map((student) => ({
    _id: student._id,
    fullName: student.fullName,
    email: student.email,
    studentId: student.studentId,
    lectureGroup: templateOf(student)?.lectureGroup ?? null,
    tutorialGroup: templateOf(student)?.tutorialGroup ?? null,
  })));
};

// Req 30: puts one student in the template's group (or moves them from another one).
// Returns { ok, message }
const assignStudent = async (student, template) => {
  const group = groupName(template);
  if (!student) return { ok: false, message: 'Student not found' };
  if (student.studentType !== 'Normal' || !student.isActive) {
    return { ok: false, message: `${student.fullName} is not an active normal student` };
  }
  if (student.major !== template.major || student.currentSemester !== template.semester) {
    return { ok: false, message: `${student.fullName} is not ${template.major} semester ${template.semester}` };
  }

  const existing = await StudentSchedule.findOne({ studentId: student._id, termId: template.termId }).populate('templateId', 'lectureGroup tutorialGroup');
  if (existing?.templateId?._id.equals(template._id)) {
    return { ok: false, message: `${student.fullName} is already in ${group}` };
  }

  // Slots shared by the old and new group (e.g. the same lecture) keep their seat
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
  const from = existing?.templateId ? groupName(existing.templateId) : null;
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
  const where = `${template.major} semester ${template.semester}, ${group}`;
  await notify(student._id, from
    ? `You were moved from ${from} to ${where}. Your new weekly schedule is ready.`
    : `You were assigned to ${where}. Your weekly schedule is ready.`, { email: 'Your weekly schedule is ready' });
  return { ok: true, message: from ? `${student.fullName} moved from ${from} to ${group}` : `${student.fullName} assigned to ${group}` };
};

// Req 30: assigns or reassigns Normal students to the template's group.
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

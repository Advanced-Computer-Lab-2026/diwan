import { getSlotAssignments, mutateSlotAssignment } from '../services/slot-assignment-service.js';

// Req 75: preview never creates a draft, selects a course or reserves a seat.
export const getStudentSlotAssignments = async (req, res) =>
  res.json(await getSlotAssignments(req.params.studentId, req.params.courseId, req.validated.termId));

export const createSlotAssignment = async (req, res) =>
  res.json(await mutateSlotAssignment(req.params.studentId, req.params.courseId, req.body, req.user, 'assign'));

export const updateSlotAssignment = async (req, res) =>
  res.json(await mutateSlotAssignment(req.params.studentId, req.params.courseId, req.body, req.user, 'change'));

export const deleteSlotAssignment = async (req, res) =>
  res.json(await mutateSlotAssignment(req.params.studentId, req.params.courseId, req.body, req.user, 'remove'));

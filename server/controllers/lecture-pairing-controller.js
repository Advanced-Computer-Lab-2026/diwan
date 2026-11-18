import Course from '../models/course.js';
import CourseOffering from '../models/course-offering.js';
import Slot from '../models/slot.js';
import User from '../models/user.js';
import AppError from '../utils/app-error.js';
import { notify } from '../utils/notify.js';
import { describePairingClash, findPairingClash } from '../utils/lecture-pairing.js';

// Sprint 1 feedback: a tutorial or lab can be paired with a lecture that meets at the same time,
// but every Administrator is told so they can move one of the groups.
// Runs before the shared slot update; the notice is sent only if that update succeeds.
export const prepareLecturePairing = async (req, res, next) => {
  const slot = await Slot.findOne({ _id: req.params.slotId, offeringId: req.params.id }).lean();
  if (!slot) throw new AppError(404, 'Slot not found');
  if (slot.type === 'Lecture') throw new AppError(400, 'Only tutorial and lab groups are paired with a lecture group');
  if (req.body.lectureGroup == null) return next();

  const lecture = await Slot.findOne({ offeringId: req.params.id, type: 'Lecture', groupNumber: req.body.lectureGroup }).lean();
  if (!lecture) throw new AppError(400, `Lecture group ${req.body.lectureGroup} does not exist in this offering`);

  const clash = findPairingClash(slot, lecture);
  if (clash) {
    res.on('finish', () => {
      if (res.statusCode < 400) notifyAdministrators(req.user, req.params.id, slot, lecture, clash);
    });
  }
  return next();
};

const notifyAdministrators = async (actor, offeringId, slot, lecture, clash) => {
  try {
    const offering = await CourseOffering.findById(offeringId).select('courseId').lean();
    const course = await Course.findById(offering?.courseId).select('code').lean();
    const message = `${actor.fullName} paired ${describePairingClash(course?.code, slot, lecture, clash)}. Please move one of these groups.`;
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id').lean();
    await Promise.all(admins.map((admin) => notify(admin._id, message, { email: 'Lecture pairing time conflict' })));
  } catch (error) {
    console.error(`Pairing conflict notice failed: ${error.message}`);
  }
};

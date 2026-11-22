import User from '../models/user.js';
import sendEmail from './send-email.js';

// Sprint 1 feedback: only important notifications are also emailed. The requirements ask for email only
// for the reset code (req 2), advisor membership (req 13) and the probation warning (req 118); every
// other notification is in-app (reqs 117, 119-121) and is emailed only when it is important:
//
// | Recipient   | Emailed                                                                | In-app only                        |
// | ----------- | ---------------------------------------------------------------------- | ---------------------------------- |
// | Student     | schedule assigned, moved, ready for review, processed or reopened;     | own slot-change withdrawal         |
// |             | swap completed or expired; new advisor; slot-change, exit-exam and     |                                    |
// |             | graduation-plan decisions; refund or cancelled charge                  |                                    |
// | Advisor     | assigned a student, a student's slot-change request (needs action),    | a student paid or deferred         |
// |             | a decision on a graduation plan they submitted                         |                                    |
// | Coordinator | a request that needs action (e.g. an extra-hours charge cancellation)  |                                    |
// | Admin       | a lecture-pairing time conflict                                        |                                    |
//
// The notification is already saved, so a failed email is logged and never fails the request.
export const emailNotification = async (userId, subject, message) => {
  try {
    const user = await User.findById(userId).select('fullName email').lean();
    if (!user?.email) return false;
    await sendEmail({
      to: user.email,
      subject: `Diwan: ${subject}`,
      text: `Hello ${user.fullName},\n\n${message}\n\nYou can see all your notifications on the Notifications page in Diwan.`,
    });
    return true;
  } catch (error) {
    console.error(`Notification email to user ${userId} failed: ${error.message}`);
    return false;
  }
};

import User from '../models/user.js';
import sendEmail from './send-email.js';

// Sprint 1 feedback: only important notifications are also emailed. The requirements ask for email only
// for the reset code (req 2), advisor membership (req 13) and the probation warning (req 118); every
// other notification is in-app (reqs 117, 119-121) and is emailed only when it is important:
//
// | Recipient   | Emailed                                                                | In-app only                        |
// | ----------- | ---------------------------------------------------------------------- | ---------------------------------- |
// | Student     | schedule assigned, moved, ready for review, processed or reopened;     | own swap request opened; a swap    |
// |             | swap completed or expired; new advisor; slot-change, extra-hours,      | into their group opened; a failed  |
// |             | exit-exam and graduation-plan decisions; payments, refunds, cancelled  | payment                            |
// |             | or deferred charges; probation warning (req 118)                       |                                    |
// | Advisor     | assigned a student, a student's slot-change request (needs action),    | a student withdrew a slot-change   |
// |             | advising-deadline reminder (req 121)                                   | request                            |
// | Coordinator | a request that needs action (req 120); advising-deadline reminder      |                                    |
//
// The notification is already saved, so a failed email is logged and never fails the request.

const appUrl = (link) => (link ? `${(process.env.CLIENT_URL || 'http://127.0.0.1:5173').replace(/\/$/, '')}${link}` : null);

// Every email: a greeting, the message, and where to open it in Diwan
export const emailText = ({ fullName, message, url }) =>
  `Hello ${fullName},\n\n${message}\n\n${url ? `Open it in Diwan: ${url}` : 'Log in to Diwan to see the details.'}`;

export const emailNotification = async (userId, subject, message, link = null) => {
  try {
    const user = await User.findById(userId).select('fullName email').lean();
    if (!user?.email) return false;
    await sendEmail({
      to: user.email,
      subject: `Diwan: ${subject}`,
      text: emailText({ fullName: user.fullName, message, url: appUrl(link) }),
    });
    return true;
  } catch (error) {
    console.error(`Notification email to user ${userId} failed: ${error.message}`);
    return false;
  }
};

import sendEmail from './send-email.js';

// Req 13: advisors are emailed when added to or removed from the advising system.
const templates = {
  added: ({ fullName, coordinatorName }) => ({
    subject: 'You have been added to the Diwan advising system',
    text: `Hello ${fullName},\n\n${coordinatorName} has added you to the Diwan advising system. You can now log in to view advising students and work on their schedules.`,
  }),
  removed: ({ fullName, coordinatorName }) => ({
    subject: 'You have been removed from the Diwan advising system',
    text: `Hello ${fullName},\n\n${coordinatorName} has removed you from the Diwan advising system, so you can no longer act as an advisor. Your account and your previous advising actions are kept.`,
  }),
};

// The membership change is already saved, so a failed email is logged instead of failing the request.
// Returns whether the email was sent.
export const notifyAdvisor = async (advisor, change, coordinator) => {
  try {
    await sendEmail({
      to: advisor.email,
      ...templates[change]({ fullName: advisor.fullName, coordinatorName: coordinator.fullName }),
    });
    return true;
  } catch (error) {
    console.error(`Advisor ${change} email to ${advisor.email} failed: ${error.message}`);
    return false;
  }
};

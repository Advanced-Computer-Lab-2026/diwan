import 'dotenv/config';
import sendEmail from '../utils/send-email.js';

// Checks the SMTP settings in server/.env by sending one email: npm run email:test -- someone@guc.edu.eg
const to = process.argv[2];

if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
  console.error('Usage: npm run email:test -- <recipient email>');
  process.exit(1);
}
if (!process.env.SMTP_HOST) {
  console.error('SMTP_HOST is not set in server/.env, so emails are only printed to the console.');
  process.exit(1);
}

try {
  await sendEmail({
    to,
    subject: 'Diwan test email',
    text: 'Hello,\n\nThis is a test email from Diwan. Reset codes and important notifications will be sent the same way.',
  });
  console.log(`Test email sent to ${to} through ${process.env.SMTP_HOST}.`);
} catch (error) {
  console.error(`The test email could not be sent: ${error.message}`);
  process.exit(1);
}

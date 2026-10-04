import nodemailer from 'nodemailer';
import env from '../config/env.js';

let transporter = null;

function getTransporter() {
  if (!env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
}

// Shared by every feature that emails users. Build the content with a template from
// email-templates.js:  await sendEmail({ to: user.email, ...passwordResetOtpEmail({ ... }) });
// Throws if the SMTP server rejects the message.
export default async function sendEmail({ to, subject, text, html }) {
  // Demo accounts have no real inbox, so MAIL_OVERRIDE_TO can redirect everything to one.
  const recipient = env.MAIL_OVERRIDE_TO || to;
  const finalSubject = env.MAIL_OVERRIDE_TO ? `[for ${to}] ${subject}` : subject;

  const smtp = getTransporter();
  if (!smtp) {
    console.log(`\n----- Email (not sent: SMTP_HOST is not set) -----\nTo: ${to}\nSubject: ${subject}\n\n${text}\n--------------------------------------------------\n`);
    return;
  }

  await smtp.sendMail({ from: env.MAIL_FROM, to: recipient, subject: finalSubject, text, html });
}

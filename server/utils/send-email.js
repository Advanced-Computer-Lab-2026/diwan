import nodemailer from 'nodemailer';

// Shared email helper (req 2 reset code, req 13 advisor emails, ...).
// Without SMTP_HOST in .env the email is printed to the console instead, so the
// app still works locally without a mail account.
const sendEmail = async ({ to, subject, text }) => {
  if (!process.env.SMTP_HOST) {
    console.log(`\n--- Email (SMTP_HOST not set) ---\nTo: ${to}\nSubject: ${subject}\n\n${text}\n--------------------------------\n`);
    return;
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });

  await transporter.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject, text });
};

export default sendEmail;

import app from './app.js';
import connectDB from './config/db.js';
import { startAdvisingReminders } from './services/advising-reminders.js';

// Connect to Database, then start the hourly advising-deadline reminders (req 121)
connectDB().then(startAdvisingReminders);

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
  // Reset codes and notifications are only emailed when SMTP is configured
  console.log(process.env.SMTP_HOST
    ? `Emails are sent through ${process.env.SMTP_HOST} as ${process.env.MAIL_FROM || process.env.SMTP_USER}`
    : 'SMTP_HOST is not set: emails are printed here instead of being sent. See server/.env.example.');
});

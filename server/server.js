import app from './app.js';
import connectDB from './config/db.js';
import { startAdvisingReminders } from './services/advising-reminders.js';

// Connect to Database, then start the hourly advising-deadline reminders (req 121)
connectDB().then(startAdvisingReminders);

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
  console.log(`Server running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
});

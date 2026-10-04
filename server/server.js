// Must be the first import: ES module imports are hoisted, so any module that
// reads process.env while loading would otherwise see undefined values.
import 'dotenv/config';
import env from './config/env.js';
import connectDB from './config/db.js';
import app from './app.js';

await connectDB();

app.listen(env.PORT, () => {
  console.log(`Server running in ${env.NODE_ENV} mode on port ${env.PORT}`);
});

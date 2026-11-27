import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import '../models/index.js';
import { resetScheduleLifecycle } from './schedule-lifecycle-seed.js';

// `npm run seed:lifecycle` (req 79-82): resets only the schedule-lifecycle demo students, so the
// lifecycle can be tested again without wiping the rest of the database. Run `npm run seed` once first.

dotenv.config();

const reset = async () => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to reset lifecycle data in a production database');
  }
  await connectDB();
  console.log(await resetScheduleLifecycle());
};

reset()
  .catch((error) => {
    console.error(`Lifecycle reset failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

import dotenv from 'dotenv';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import '../models/index.js';
import { resetSwapRequests } from './swap-requests-seed.js';

// `npm run seed:swaps` (req 35-39): resets only the swap demo data, so swaps can be tested again
// without wiping the rest of the database. Run `npm run seed` once before using it.

dotenv.config();

const reset = async () => {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to reset swap data in a production database');
  }
  await connectDB();
  console.log(await resetSwapRequests());
};

reset()
  .catch((error) => {
    console.error(`Swap reset failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());

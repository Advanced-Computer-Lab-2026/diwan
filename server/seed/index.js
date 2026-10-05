// Resets the database to the demo data used in evaluations: `npm run seed` (from server/).
import 'dotenv/config';
import mongoose from 'mongoose';
import env from '../config/env.js';
import connectDB from '../config/db.js';
import seedUsers from './users-seed.js';
import seedAdvisorAssignments from './advisor-assignments-seed.js';
import seedAdvisingStudents from './advising-students-seed.js';
import seedSchedulingPreferences from './scheduling-preferences-seed.js';
// Seeders run in this order, so later ones can look up records created by earlier ones.
// Add your feature's seeder here (e.g. seedCourses after seedUsers).
const seeders = [seedUsers, seedAdvisorAssignments, seedAdvisingStudents, seedSchedulingPreferences];
if (env.isProduction) {
  console.error('Refusing to seed: NODE_ENV is production.');
  process.exit(1);
}

await connectDB();

try {
  for (const seeder of seeders) {
    console.log(`\n> ${seeder.name}`);
    await seeder();
  }
  console.log('\nSeeding complete.');
} catch (error) {
  console.error('\nSeeding failed:', error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}

import User from '../models/user-model.js';
import AdvisorAssignment from '../models/advisor-assignment-model.js';
import { ROLES } from '../config/constants.js';

// Gives every seeded student with an assigned advisor an open history entry (req 14),
// so the first reassignment in a demo closes it instead of starting with no history.
export default async function seedAdvisorAssignments() {
  await AdvisorAssignment.deleteMany({});

  const assigned = await User.find({ role: ROLES.STUDENT, 'student.assignedAdvisor': { $ne: null } });
  await AdvisorAssignment.create(
    assigned.map((student) => ({ student: student._id, advisor: student.student.assignedAdvisor })),
  );

  console.log(`Seeded ${assigned.length} advisor assignments`);
}

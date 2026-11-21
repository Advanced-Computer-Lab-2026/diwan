// Loads every model once, so Mongoose knows all of them (including the User roles)
// before any request runs. Imported at the top of server.js.
import './user.js';
import './student.js';
import './advisor.js';
import './coordinator.js';
import './admin.js';
import './academic-term.js';
import './instructor.js';
import './course.js';
import './course-offering.js';
import './slot.js';
import './schedule-template.js';
import './student-schedule.js';
import './academic-record.js';
import './scheduling-preference.js';
import './wallet-transaction.js';
import './notification.js';
import './student-workflow-event.js';
import './mandatory-course-removal.js';
import './extra-hours-request.js';
import './exit-exam-request.js';
import './payment.js';
import './deferred-charge.js';
import './swap-request.js';
import './slot-change-request.js';
import './schedule-activity.js';
import './graduation-plan.js';

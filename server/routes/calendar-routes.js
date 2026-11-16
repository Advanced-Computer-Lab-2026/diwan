import { Router } from 'express';
import { finishGoogleSync, startGoogleSync } from '../controllers/calendar-controller.js';
import { authorize, protect } from '../middleware/auth-middleware.js';
import errorHandler from '../middleware/error-handler.js';
import { validate } from '../middleware/validate.js';
import { googleCallbackSchema } from '../validators/calendar-validators.js';

const router = Router();

// Req 116: Google sends the browser here, so a visitor without a login goes to the login page, not a JSON reply
const loginPageIfLoggedOut = (req, res, next) => (req.cookies?.token ? next() : res.redirect('/login'));

router.get('/google/callback', loginPageIfLoggedOut, protect, authorize('student'),
  validate(googleCallbackSchema, 'query'), finishGoogleSync);

router.use(protect);

// Req 116: a student syncs their own processed schedule to Google Calendar
router.post('/google/connect', authorize('student'), startGoogleSync);

router.use(errorHandler);

export default router;

import mongoose from 'mongoose';
import AppError from '../utils/app-error.js';

function normalizeError(err) {
  if (err instanceof AppError) return err;

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((error) => ({ path: error.path, message: error.message }));
    return new AppError(400, 'Some of the submitted information is invalid.', { code: 'VALIDATION_ERROR', details });
  }

  if (err instanceof mongoose.Error.CastError) {
    return new AppError(400, 'One of the values isn\'t valid.', { code: 'INVALID_ID' });
  }

  if (err?.code === 11000) {
    const fields = Object.keys(err.keyValue || {});
    return new AppError(409, `A record with this ${fields.join(', ') || 'value'} already exists.`, {
      code: 'DUPLICATE',
      details: fields.map((path) => ({ path })),
    });
  }

  if (err?.type === 'entity.too.large') {
    return new AppError(413, 'The file is larger than 1 MB.', { code: 'FILE_TOO_LARGE' });
  }

  return null;
}

// Mounted at the end of the catalogue and term routers. Replies with the team's `{ message }`
// shape and adds `code` and `details` for field and CSV row errors.
// eslint-disable-next-line no-unused-vars
export default function errorHandler(err, req, res, next) {
  const appError = normalizeError(err);
  if (!appError) {
    console.error(err);
    return res.status(500).json({ message: 'Something went wrong. Please try again.', code: 'INTERNAL_ERROR' });
  }
  return res.status(appError.statusCode).json({
    message: appError.message,
    code: appError.code,
    details: appError.details,
  });
}

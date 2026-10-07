import mongoose from 'mongoose';
import AppError from '../utils/app-error.js';

function normalizeError(err) {
  if (err instanceof AppError) return err;

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((error) => ({ path: error.path, message: error.message }));
    return new AppError(400, 'Some of the submitted information is invalid.', { code: 'VALIDATION_ERROR', details });
  }

  if (err instanceof mongoose.Error.CastError) {
    return new AppError(400, `Invalid value for ${err.path}.`, { code: 'INVALID_ID' });
  }

  if (err?.code === 11000) {
    const fields = Object.keys(err.keyValue || {});
    return new AppError(409, `A record with this ${fields.join(', ') || 'value'} already exists.`, {
      code: 'DUPLICATE',
      details: fields.map((path) => ({ path })),
    });
  }

  if (err?.type === 'entity.parse.failed') {
    return new AppError(400, 'The request body is not valid JSON.', { code: 'INVALID_JSON' });
  }

  if (err?.type === 'entity.too.large') {
    return new AppError(413, 'The file is larger than 1 MB.', { code: 'FILE_TOO_LARGE' });
  }

  return null;
}

// eslint-disable-next-line no-unused-vars
export default function errorHandler(err, req, res, next) {
  const appError = normalizeError(err);
  if (!appError) {
    console.error(err);
    return res.status(500).json({
      error: { message: 'Something went wrong. Please try again.', code: 'INTERNAL_ERROR' },
    });
  }
  return res.status(appError.statusCode).json({
    error: { message: appError.message, code: appError.code, details: appError.details },
  });
}

import mongoose from 'mongoose';
import env from '../config/env.js';
import AppError from '../utils/app-error.js';

// Converts known error types into AppErrors so every error response has the
// shape { error: { message, code, details } }.
function normalizeError(err) {
  if (err instanceof AppError) return err;

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
    return new AppError(400, 'Some of the submitted information is invalid.', {
      code: 'VALIDATION_ERROR',
      details,
    });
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

  // Malformed JSON body (thrown by express.json()).
  if (err?.type === 'entity.parse.failed') {
    return new AppError(400, 'The request body is not valid JSON.', { code: 'INVALID_JSON' });
  }

  // Other client errors raised by Express itself, e.g. 413 when the body exceeds the size limit.
  if (err?.expose && err.status >= 400 && err.status < 500) {
    return new AppError(err.status, err.message);
  }

  return null;
}

// eslint-disable-next-line no-unused-vars
export default function errorHandler(err, req, res, next) {
  const appError = normalizeError(err);

  if (!appError) {
    console.error(err);
    return res.status(500).json({
      error: {
        message: env.isProduction ? 'Something went wrong. Please try again.' : err.message,
        code: 'INTERNAL_ERROR',
      },
    });
  }

  return res.status(appError.statusCode).json({
    error: { message: appError.message, code: appError.code, details: appError.details },
  });
}

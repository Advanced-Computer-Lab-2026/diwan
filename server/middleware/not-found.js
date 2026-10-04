import AppError from '../utils/app-error.js';

export default function notFound(req, res) {
  throw new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`);
}

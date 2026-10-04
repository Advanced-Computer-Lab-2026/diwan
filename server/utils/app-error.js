// An expected, client-facing error. Throw it from controllers or middleware and
// the error handler turns it into { error: { message, code, details } }.
export default class AppError extends Error {
  constructor(statusCode, message, { code, details } = {}) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code || defaultCode(statusCode);
    this.details = details;
  }
}

function defaultCode(statusCode) {
  const codes = {
    400: 'BAD_REQUEST',
    401: 'UNAUTHENTICATED',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    409: 'CONFLICT',
    413: 'PAYLOAD_TOO_LARGE',
    429: 'TOO_MANY_REQUESTS',
  };
  return codes[statusCode] || 'ERROR';
}

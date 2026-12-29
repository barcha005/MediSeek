export function notFoundHandler(req, _res, next) {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.status = 404;
  error.code = 'NOT_FOUND';
  next(error);
}

export function errorHandler(error, _req, res, _next) {
  const code = error.code || '';
  const duplicateEmail = code === '23505' && error.constraint === 'users_email_unique';
  const csrfInvalid = code === 'CSRF_INVALID' || code === 'EBADCSRFTOKEN';
  const invalidJson = code === 'entity.parse.failed';
  const databaseConnectionCodes = new Set([
    'ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'ENOTFOUND', 'EAI_AGAIN', 'EACCES', 'EPERM',
    '57P01', '57P02', '57P03', '53300',
  ]);
  const databaseUnavailable = databaseConnectionCodes.has(code) || code.startsWith('08');
  const expectedClientError = csrfInvalid || invalidJson || (Number.isInteger(error.status) && error.status < 500);
  if ((databaseUnavailable || (Number.isInteger(error.status) ? error.status : 500) >= 500) && !expectedClientError) {
    const status = databaseUnavailable ? 503 : Number.isInteger(error.status) ? error.status : 500;
    console.error('[api-error]', {
      backendHttpStatus: status,
      backendErrorCode: code || 'INTERNAL_SERVER_ERROR',
      sanitizedMessage: databaseUnavailable ? 'Database connection unavailable.' : 'Internal server error; details omitted.',
    });
  }
  const status = duplicateEmail ? 409 : csrfInvalid ? 403 : invalidJson ? 400 : databaseUnavailable ? 503 : Number.isInteger(error.status) ? error.status : 500;
  const message = status >= 500 ? 'An unexpected server error occurred.' : csrfInvalid ? 'A valid CSRF token is required for this request.' : invalidJson ? 'The request body must contain valid JSON.' : error.message;
  res.status(status).json({
    error: {
      code: duplicateEmail ? 'EMAIL_ALREADY_REGISTERED' : csrfInvalid ? 'CSRF_INVALID' : invalidJson ? 'INVALID_JSON' : databaseUnavailable ? 'DATABASE_UNAVAILABLE' : status >= 500 ? 'INTERNAL_SERVER_ERROR' : code || 'INTERNAL_SERVER_ERROR',
      message: duplicateEmail ? 'An account with this email already exists. Please sign in.' : databaseUnavailable ? 'MediSeek could not reach its database. Try again in a moment.' : message,
      ...(error.issues ? { details: error.issues } : {}),
    },
  });
}

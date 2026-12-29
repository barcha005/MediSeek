const messages = {
  INVALID_CREDENTIALS: 'Email or password is incorrect.',
  CURRENT_PASSWORD_INVALID: 'Current password is incorrect.',
  AUTH_REQUIRED: 'Sign in to continue.',
  SESSION_INVALID: 'Your session expired. Sign in again.',
  FORBIDDEN: 'This account does not have access to this area.',
  EMAIL_ALREADY_REGISTERED: 'An account with this email already exists. Sign in or reset its password.',
  DATABASE_NOT_CONFIGURED: 'MediSeek authentication is not configured yet.',
  DATABASE_UNAVAILABLE: 'MediSeek could not reach its database. Try again later.',
  EMAIL_DELIVERY_UNAVAILABLE: 'Password recovery is temporarily unavailable. Contact MediSeek support.',
  RESET_TOKEN_INVALID: 'This password setup link is invalid or expired. Request a new one.',
  CSRF_INVALID: 'This form expired. Refresh the page and try again.',
  RATE_LIMITED: 'Too many attempts. Wait a little and try again.',
  VALIDATION_ERROR: 'Review the highlighted fields and try again.',
};

export function authErrorMessage(error) {
  if (error?.isAxiosError && !error.response) return 'Unable to connect to MediSeek. Check your internet connection.';
  const backendError = error?.response?.data?.error;
  if (backendError?.code && messages[backendError.code]) return messages[backendError.code];
  if (error?.response?.status >= 500) return 'MediSeek could not complete the request. Try again later.';
  if (backendError?.message) return backendError.message;
  return 'Unable to complete your request. Please try again.';
}

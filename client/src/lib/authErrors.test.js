import assert from 'node:assert/strict';
import test from 'node:test';
import { authErrorMessage } from './authErrors.js';

function backendError(code, status = 400, message = 'server detail') {
  return { response: { status, data: { error: { code, message } } } };
}

test('custom auth errors distinguish credentials, sessions, CSRF, and role failures', () => {
  assert.match(authErrorMessage(backendError('INVALID_CREDENTIALS', 401)), /Email or password is incorrect/i);
  assert.match(authErrorMessage(backendError('SESSION_INVALID', 401)), /session expired/i);
  assert.match(authErrorMessage(backendError('CSRF_INVALID', 403)), /form expired/i);
  assert.match(authErrorMessage(backendError('FORBIDDEN', 403)), /does not have access/i);
});

test('duplicate email, password recovery, and reset token errors are actionable', () => {
  assert.match(authErrorMessage(backendError('EMAIL_ALREADY_REGISTERED', 409)), /already exists/i);
  assert.match(authErrorMessage(backendError('EMAIL_DELIVERY_UNAVAILABLE', 503)), /recovery is temporarily unavailable/i);
  assert.match(authErrorMessage(backendError('RESET_TOKEN_INVALID', 400)), /invalid or expired/i);
});

test('database and network failures do not expose private details', () => {
  assert.match(authErrorMessage(backendError('DATABASE_UNAVAILABLE', 503)), /could not reach its database/i);
  assert.doesNotMatch(authErrorMessage(backendError('INTERNAL_SERVER_ERROR', 500)), /server detail/i);
  assert.match(authErrorMessage({ isAxiosError: true }), /Unable to connect/i);
});

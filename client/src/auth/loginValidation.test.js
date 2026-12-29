import assert from 'node:assert/strict';
import test from 'node:test';
import { validateLoginCredentials } from './loginValidation.js';

test('login accepts a non-empty existing password regardless of registration policy length', () => {
  assert.deepEqual(validateLoginCredentials('customer@example.com', 'short6'), {});
});

test('login still requires a valid email and a non-empty password', () => {
  assert.deepEqual(validateLoginCredentials('bad-email', ''), {
    email: 'Enter a valid email address.',
    password: 'Enter your password.',
  });
});

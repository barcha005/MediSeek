import assert from 'node:assert/strict';
import test from 'node:test';
import { getMailConfiguration, isMailConfigured, sendPasswordResetEmail } from '../src/auth/mailer.js';

const baseEnv = {
  NODE_ENV: 'development',
  SMTP_HOST: 'smtp.example.test',
  SMTP_PORT: '587',
  SMTP_SECURE: 'false',
  SMTP_USER: 'test-user',
  SMTP_PASS: 'test-only-value',
  MAIL_FROM: 'MediSeek <noreply@example.test>',
  PASSWORD_RESET_URL: 'http://127.0.0.1:5173/reset-password',
};

test('SMTP configuration is validated only when requested and requires complete settings', () => {
  assert.equal(isMailConfigured({ ...baseEnv, SMTP_PASS: '' }), false);
  assert.equal(isMailConfigured({ ...baseEnv, SMTP_PORT: 'not-a-port' }), false);
  assert.equal(isMailConfigured({ ...baseEnv, NODE_ENV: 'production' }), false, 'production reset URL must use HTTPS');
  assert.equal(isMailConfigured(baseEnv), true);
  assert.equal(getMailConfiguration(baseEnv).secure, false);
});

test('password reset email uses TLS settings, bounded timeouts, and the one-time link', async () => {
  let transportOptions;
  let message;
  await sendPasswordResetEmail({ email: 'account@example.test', token: 'a'.repeat(43) }, baseEnv, {
    createTransport(options) {
      transportOptions = options;
      return { async sendMail(value) { message = value; } };
    },
  });

  assert.equal(transportOptions.host, baseEnv.SMTP_HOST);
  assert.equal(transportOptions.port, 587);
  assert.equal(transportOptions.secure, false);
  assert.equal(transportOptions.requireTLS, true);
  assert.equal(transportOptions.connectionTimeout, 10000);
  assert.equal(transportOptions.disableFileAccess, true);
  assert.equal(message.to, 'account@example.test');
  assert.match(message.text, /expires in 30 minutes/);
  assert.equal(new URL(message.text.match(/http[^\s]+/)[0]).searchParams.get('token'), 'a'.repeat(43));
});

test('password reset mail rejects malformed tokens and production HTTP URLs', async () => {
  await assert.rejects(
    sendPasswordResetEmail({ email: 'account@example.test', token: 'short' }, baseEnv, { createTransport: () => { throw new Error('must not connect'); } }),
    (error) => error.code === 'RESET_TOKEN_INVALID',
  );
  await assert.rejects(
    sendPasswordResetEmail({ email: 'account@example.test', token: 'a'.repeat(43) }, { ...baseEnv, NODE_ENV: 'production' }, { createTransport: () => { throw new Error('must not connect'); } }),
    (error) => error.code === 'EMAIL_CONFIGURATION_INVALID',
  );
});

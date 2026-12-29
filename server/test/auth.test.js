import assert from 'node:assert/strict';
import test from 'node:test';
import { hashPassword, verifyPassword, passwordHashOptions } from '../src/auth/passwords.js';
import { assertSessionConfiguration } from '../src/middleware/session.js';
import { createRequireAuth, createRequireRole } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errors.js';

test('passwords use Argon2id with explicit resource parameters and verify correctly', async () => {
  const hash = await hashPassword('Correct Horse Battery Staple 84!');
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(passwordHashOptions.memoryCost, 65536);
  assert.equal(await verifyPassword(hash, 'Correct Horse Battery Staple 84!'), true);
  assert.equal(await verifyPassword(hash, 'wrong password'), false);
});

test('unknown accounts take the same password verification path and fail securely', async () => {
  assert.equal(await verifyPassword(null, 'not-a-real-password'), false);
});

test('session configuration requires a long secret and secure cross-site cookie settings', () => {
  assert.throws(() => assertSessionConfiguration({ DATABASE_URL: 'configured' }), { code: 'SESSION_SECRET_INVALID' });
  assert.throws(() => assertSessionConfiguration({ DATABASE_URL: 'configured', SESSION_SECRET: 'x'.repeat(32), COOKIE_SAME_SITE: 'none', NODE_ENV: 'development' }), { code: 'COOKIE_CONFIGURATION_INVALID' });
  assert.deepEqual(assertSessionConfiguration({ DATABASE_URL: 'configured', SESSION_SECRET: 'x'.repeat(32), COOKIE_SAME_SITE: 'none', NODE_ENV: 'production' }), { sameSite: 'none', secure: true });
  assert.deepEqual(assertSessionConfiguration({ DATABASE_URL: 'configured', SESSION_SECRET: 'x'.repeat(32), NODE_ENV: 'development' }), { sameSite: 'lax', secure: false });
});

test('session authentication reloads active user and role from PostgreSQL', async () => {
  let seenUserId;
  const authenticate = createRequireAuth(() => ({ query: async (_sql, params) => {
    seenUserId = params[0];
    return { rows: [{ id: '12', role: 'SELLER', accountStatus: 'ACTIVE' }] };
  } }));
  const req = { session: { userId: '12' } };
  let nextCalled = false;
  await authenticate(req, { status() { throw new Error('unexpected response'); } }, () => { nextCalled = true; });
  assert.equal(seenUserId, '12');
  assert.equal(req.user.role, 'SELLER');
  assert.equal(nextCalled, true);
});

test('missing, disabled, and stale sessions are rejected', async () => {
  const responseFor = () => ({ statusCode: 0, payload: null, status(code) { this.statusCode = code; return this; }, json(body) { this.payload = body; return this; } });
  let response = responseFor();
  await createRequireAuth(() => null)({}, response, () => assert.fail('missing session must stop'));
  assert.equal(response.statusCode, 401);
  assert.equal(response.payload.error.code, 'AUTH_REQUIRED');

  let destroyed = false;
  response = responseFor();
  const authenticate = createRequireAuth(() => ({ query: async () => ({ rows: [{ id: '13', role: 'ADMIN', accountStatus: 'PASSWORD_SETUP_REQUIRED' }] }) }));
  await authenticate({ session: { userId: '13', destroy: (callback) => { destroyed = true; callback(); } } }, response, () => assert.fail('inactive profile must stop'));
  assert.equal(response.statusCode, 401);
  assert.equal(response.payload.error.code, 'SESSION_INVALID');
  assert.equal(destroyed, true);
});

test('role middleware rejects role escalation from client supplied values', async () => {
  const authorize = createRequireRole()('ADMIN');
  const response = { statusCode: 0, payload: null, status(code) { this.statusCode = code; return this; }, json(body) { this.payload = body; return this; } };
  await authorize({ body: { role: 'ADMIN' }, user: { id: '14', role: 'CUSTOMER' } }, response, () => assert.fail('customer must not reach admin handler'));
  assert.equal(response.statusCode, 403);
  assert.equal(response.payload.error.code, 'FORBIDDEN');
});

test('structured error handler hides PostgreSQL details and classifies CSRF and JSON errors', () => {
  const response = { statusCode: 0, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  errorHandler(Object.assign(new Error('secret database detail'), { code: 'ECONNREFUSED' }), {}, response, () => {});
  assert.equal(response.statusCode, 503);
  assert.equal(response.body.error.code, 'DATABASE_UNAVAILABLE');
  assert.doesNotMatch(JSON.stringify(response.body), /secret database detail/);

  const csrfResponse = { ...response, statusCode: 0, body: null };
  errorHandler(Object.assign(new Error('bad token'), { code: 'CSRF_INVALID' }), {}, csrfResponse, () => {});
  assert.equal(csrfResponse.statusCode, 403);
  assert.equal(csrfResponse.body.error.code, 'CSRF_INVALID');

  const jsonResponse = { ...response, statusCode: 0, body: null };
  errorHandler(Object.assign(new Error('parse internals'), { code: 'entity.parse.failed' }), {}, jsonResponse, () => {});
  assert.equal(jsonResponse.statusCode, 400);
  assert.equal(jsonResponse.body.error.code, 'INVALID_JSON');
});

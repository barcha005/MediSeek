import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import session from 'express-session';
import test from 'node:test';
import { hashPassword } from '../src/auth/passwords.js';
import { createAuthRouter } from '../src/routes/auth.js';
import { createRequireAuth } from '../src/middleware/auth.js';
import { csrfSynchronisedProtection } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errors.js';

async function withLoginServer({ pool, mailConfigured = () => false }, run) {
  const app = express();
  app.use(express.json());
  app.use(session({
    name: 'mediseek.sid', secret: 'test-only-session-secret-which-is-long-enough',
    resave: false, saveUninitialized: false,
    cookie: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 8 * 60 * 60 * 1000 },
  }));
  app.use('/api', csrfSynchronisedProtection);
  app.use('/api/auth', createAuthRouter({ poolFactory: () => pool, authenticate: createRequireAuth(() => pool), mailConfigured }));
  app.use(errorHandler);
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

function extractCookie(response) {
  return response.headers.get('set-cookie')?.split(';', 1)[0] || '';
}

async function requestCsrf(baseUrl, cookie = '') {
  const response = await fetch(`${baseUrl}/api/auth/csrf`, { headers: cookie ? { Cookie: cookie } : {} });
  assert.equal(response.status, 200);
  return { token: (await response.json()).csrfToken, cookie: extractCookie(response) || cookie };
}

function makeLoginPool({ user, profile, throwOnQuery = false }) {
  const queries = [];
  return {
    queries,
    query: async (sql, params) => {
      queries.push({ sql, params });
      if (throwOnQuery) throw Object.assign(new Error('private database detail'), { code: 'ECONNREFUSED' });
      if (sql.includes('password_hash AS')) return { rows: user ? [{ id: user.id, email: user.email, passwordHash: user.passwordHash, accountStatus: user.accountStatus }] : [] };
      if (sql.includes('LEFT JOIN pharmacy_profiles')) return { rows: profile ? [profile] : [] };
      if (sql.includes('account_status AS')) return { rows: profile ? [{ id: profile.id, role: profile.role, accountStatus: profile.accountStatus }] : [] };
      return { rows: [] };
    },
  };
}

test('login rotates the anonymous session and restores the database-backed user profile', async () => {
  const passwordHash = await hashPassword('Correct Horse Battery Staple 84!');
  const profile = { id: '22', displayName: 'Test Admin', email: 'admin@example.test', phoneNumber: null, role: 'ADMIN', accountStatus: 'ACTIVE', createdAt: new Date().toISOString(), pharmacyId: null };
  const pool = makeLoginPool({ user: { id: '22', email: 'admin@example.test', passwordHash, accountStatus: 'ACTIVE' }, profile });
  await withLoginServer({ pool }, async (baseUrl) => {
    const csrf = await requestCsrf(baseUrl);
    assert.match(csrf.cookie, /^mediseek\.sid=/);
    const login = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token },
      body: JSON.stringify({ email: ' ADMIN@EXAMPLE.TEST ', password: 'Correct Horse Battery Staple 84!' }),
    });
    assert.equal(login.status, 200);
    assert.match(login.headers.get('set-cookie'), /HttpOnly/i);
    assert.match(login.headers.get('set-cookie'), /SameSite=Lax/i);
    const authenticatedCookie = extractCookie(login);
    assert.notEqual(authenticatedCookie, csrf.cookie, 'login must rotate the session ID');
    assert.deepEqual((await login.json()).profile, {
      id: profile.id, displayName: profile.displayName, email: profile.email, phoneNumber: null,
      role: 'ADMIN', accountStatus: 'ACTIVE', createdAt: profile.createdAt, pharmacy: null,
    });

    const currentUser = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: authenticatedCookie } });
    assert.equal(currentUser.status, 200);
    const currentUserBody = await currentUser.json();
    assert.equal(currentUserBody.profile.role, 'ADMIN');
    assert.equal(JSON.stringify(currentUserBody).includes('passwordHash'), false);
  });
  assert.equal(pool.queries[0].params[0], 'admin@example.test');
});

test('login rejects incorrect password and missing profile with the same generic response', async () => {
  const passwordHash = await hashPassword('Correct Horse Battery Staple 84!');
  const pool = makeLoginPool({ user: { id: '22', email: 'user@example.test', passwordHash, accountStatus: 'ACTIVE' }, profile: null });
  await withLoginServer({ pool }, async (baseUrl) => {
    const csrf = await requestCsrf(baseUrl);
    const wrong = await fetch(`${baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token }, body: JSON.stringify({ email: 'user@example.test', password: 'incorrect password' }) });
    assert.equal(wrong.status, 401);
    assert.equal((await wrong.json()).error.code, 'INVALID_CREDENTIALS');
  });
});

test('expired or disabled account sessions are rejected and destroyed', async () => {
  const passwordHash = await hashPassword('Correct Horse Battery Staple 84!');
  const profile = { id: '22', displayName: 'Test Admin', email: 'admin@example.test', role: 'ADMIN', accountStatus: 'ACTIVE', createdAt: new Date().toISOString(), pharmacyId: null };
  const user = { id: '22', email: 'admin@example.test', passwordHash, accountStatus: 'ACTIVE' };
  const pool = makeLoginPool({ user, profile });
  await withLoginServer({ pool }, async (baseUrl) => {
    const csrf = await requestCsrf(baseUrl);
    const login = await fetch(`${baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token }, body: JSON.stringify({ email: user.email, password: 'Correct Horse Battery Staple 84!' }) });
    const cookie = extractCookie(login);
    profile.accountStatus = 'DISABLED';
    const response = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'SESSION_INVALID');
  });
});

test('database connection failures return a safe structured 503', async () => {
  const pool = makeLoginPool({ user: null, profile: null, throwOnQuery: true });
  await withLoginServer({ pool }, async (baseUrl) => {
    const csrf = await requestCsrf(baseUrl);
    const response = await fetch(`${baseUrl}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token }, body: JSON.stringify({ email: 'user@example.test', password: 'test password' }) });
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.equal(body.error.code, 'DATABASE_UNAVAILABLE');
    assert.doesNotMatch(JSON.stringify(body), /private database detail/);
  });
});

test('cookie-authenticated state changes reject missing or invalid CSRF tokens', async () => {
  const pool = makeLoginPool({ user: null, profile: null });
  await withLoginServer({ pool }, async (baseUrl) => {
    const csrf = await requestCsrf(baseUrl);
    const response = await fetch(`${baseUrl}/api/auth/logout`, { method: 'POST', headers: { Cookie: csrf.cookie } });
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, 'CSRF_INVALID');
  });
});

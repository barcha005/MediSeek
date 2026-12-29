import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import session from 'express-session';
import test from 'node:test';
import { createAuthRouter } from '../src/routes/auth.js';
import { csrfSynchronisedProtection } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errors.js';

async function withRegistrationServer(poolFactory, run) {
  const app = express();
  app.use(express.json());
  app.use(session({ name: 'mediseek.sid', secret: 'test-only-session-secret-which-is-long-enough', resave: false, saveUninitialized: false }));
  app.use('/api', csrfSynchronisedProtection);
  app.use('/api/auth', createAuthRouter({ poolFactory }));
  app.use(errorHandler);
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

async function csrfFor(baseUrl) {
  const response = await fetch(`${baseUrl}/api/auth/csrf`);
  return { token: (await response.json()).csrfToken, cookie: response.headers.get('set-cookie').split(';', 1)[0] };
}

function validBody(role = 'CUSTOMER') {
  return {
    displayName: 'Test Account', email: 'TEST@EXAMPLE.TEST', password: 'Correct Horse Battery Staple 84!',
    confirmPassword: 'Correct Horse Battery Staple 84!', role,
    ...(role === 'SELLER' ? { pharmacy: { name: 'Test Pharmacy', city: 'Lahore', address: 'Test address, Lahore' } } : {}),
  };
}

function makePool({ pharmacyFailure = false, duplicateEmail = false } = {}) {
  const state = { queries: [], user: null, pharmacy: null, userInserts: 0, pharmacyInserts: 0, rollbacks: 0, releases: 0 };
  const pool = {
    async connect() {
      return {
        async query(sql, params = []) {
          state.queries.push({ sql, params });
          if (sql === 'BEGIN' || sql === 'COMMIT') return { rows: [] };
          if (sql === 'ROLLBACK') { state.rollbacks += 1; state.user = null; state.pharmacy = null; return { rows: [] }; }
          if (sql.includes('INSERT INTO users')) {
            state.userInserts += 1;
            if (duplicateEmail) throw Object.assign(new Error('private constraint detail'), { code: '23505', constraint: 'users_email_unique' });
            state.user = { id: '5', email: params[0], displayName: params[1], role: params[2], passwordHash: params[3], accountStatus: 'ACTIVE', createdAt: new Date().toISOString() };
            return { rows: [{ id: state.user.id }] };
          }
          if (sql.includes('INSERT INTO pharmacy_profiles')) {
            if (pharmacyFailure) throw Object.assign(new Error('private constraint detail'), { code: '23514' });
            state.pharmacyInserts += 1;
            state.pharmacy = { pharmacyId: '8', pharmacyName: params[1], pharmacyCity: params[2], pharmacyAddress: params[3], licenseNumber: params[4] || null, verificationStatus: 'PENDING' };
            return { rows: [] };
          }
          throw new Error('Unexpected test query.');
        },
        release() { state.releases += 1; },
      };
    },
    async query(sql) {
      state.queries.push({ sql, params: [] });
      if (sql.includes('LEFT JOIN pharmacy_profiles')) return { rows: state.user ? [{ ...state.user, ...(state.pharmacy || {}) }] : [] };
      return { rows: [] };
    },
  };
  return { pool, state };
}

test('CUSTOMER registration hashes a password and creates a MediSeek profile', async () => {
  const { pool, state } = makePool();
  await withRegistrationServer(() => pool, async (baseUrl) => {
    const csrf = await csrfFor(baseUrl);
    const response = await fetch(`${baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token }, body: JSON.stringify(validBody()) });
    assert.equal(response.status, 201);
    const profile = (await response.json()).profile;
    assert.equal(profile.role, 'CUSTOMER');
    assert.equal(profile.email, 'test@example.test');
    assert.equal(profile.accountStatus, 'ACTIVE');
    assert.equal(Object.hasOwn(profile, 'passwordHash'), false);
  });
  const inserted = state.queries.find((entry) => entry.sql.includes('INSERT INTO users'));
  assert.match(inserted.params[3], /^\$argon2id\$/);
  assert.notEqual(inserted.params[3], 'Correct Horse Battery Staple 84!');
  assert.equal(state.userInserts, 1);
  assert.equal(state.releases, 1);
});

test('SELLER registration creates an ACTIVE account and PENDING pharmacy in one transaction', async () => {
  const { pool, state } = makePool();
  await withRegistrationServer(() => pool, async (baseUrl) => {
    const csrf = await csrfFor(baseUrl);
    const response = await fetch(`${baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token }, body: JSON.stringify(validBody('SELLER')) });
    assert.equal(response.status, 201);
    const profile = (await response.json()).profile;
    assert.equal(profile.role, 'SELLER');
    assert.equal(profile.pharmacy.name, 'Test Pharmacy');
    assert.equal(profile.pharmacy.verificationStatus, 'PENDING');
  });
  assert.equal(state.userInserts, 1);
  assert.equal(state.pharmacyInserts, 1);
  assert.ok(state.queries.some(({ sql }) => sql === 'COMMIT'));
  assert.equal(state.releases, 1);
});

test('duplicate email returns 409 without exposing database details', async () => {
  const { pool } = makePool({ duplicateEmail: true });
  await withRegistrationServer(() => pool, async (baseUrl) => {
    const csrf = await csrfFor(baseUrl);
    const response = await fetch(`${baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token }, body: JSON.stringify(validBody()) });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.error.code, 'EMAIL_ALREADY_REGISTERED');
    assert.doesNotMatch(JSON.stringify(body), /private constraint detail/);
  });
});

test('invalid role, mismatched confirmation, and weak password fail before database access', async () => {
  let connectCalls = 0;
  const pool = { connect: async () => { connectCalls += 1; throw new Error('must not connect'); } };
  await withRegistrationServer(() => pool, async (baseUrl) => {
    const csrf = await csrfFor(baseUrl);
    for (const body of [
      { ...validBody(), role: 'ADMIN' },
      { ...validBody(), confirmPassword: 'different password' },
      { ...validBody(), password: 'short', confirmPassword: 'short' },
    ]) {
      const response = await fetch(`${baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token }, body: JSON.stringify(body) });
      assert.equal(response.status, 400);
    }
  });
  assert.equal(connectCalls, 0);
});

test('seller pharmacy failure rolls back the whole registration transaction', async () => {
  const { pool, state } = makePool({ pharmacyFailure: true });
  await withRegistrationServer(() => pool, async (baseUrl) => {
    const csrf = await csrfFor(baseUrl);
    const response = await fetch(`${baseUrl}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token }, body: JSON.stringify(validBody('SELLER')) });
    assert.equal(response.status, 500);
    const body = await response.json();
    assert.equal(body.error.code, 'INTERNAL_SERVER_ERROR');
    assert.doesNotMatch(JSON.stringify(body), /private constraint detail/);
  });
  assert.equal(state.rollbacks, 1);
  assert.equal(state.releases, 1);
});

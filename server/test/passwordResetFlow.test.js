import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import express from 'express';
import session from 'express-session';
import test from 'node:test';
import { createAuthRouter } from '../src/routes/auth.js';
import { csrfSynchronisedProtection } from '../src/middleware/csrf.js';
import { errorHandler } from '../src/middleware/errors.js';

const profile = {
  id: '42', displayName: 'Setup User', email: 'setup@example.test', phoneNumber: null,
  role: 'ADMIN', accountStatus: 'ACTIVE', createdAt: new Date().toISOString(), pharmacyId: null,
};

function makePool() {
  const state = { tokenHash: null, tokenUsed: false, rawToken: null, queries: [], userPasswordHash: null };
  const client = {
    async query(sql, params = []) {
      state.queries.push({ sql, params });
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id')) return { rows: [] };
      if (sql.includes('INSERT INTO password_reset_tokens')) {
        state.tokenHash = params[1];
        return { rows: [] };
      }
      if (sql.includes('SELECT user_id FROM password_reset_tokens')) {
        if (params[0] === state.tokenHash && !state.tokenUsed) return { rows: [{ user_id: '42' }] };
        return { rows: [] };
      }
      if (sql.includes('UPDATE users SET password_hash')) {
        state.userPasswordHash = params[1];
        return { rows: [{ id: '42' }] };
      }
      if (sql.includes('UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash')) {
        state.tokenUsed = true;
        return { rows: [] };
      }
      if (sql.includes("DELETE FROM user_sessions WHERE sess->>'userId'")) return { rows: [] };
      throw new Error('Unexpected transaction query.');
    },
    release() {},
  };
  const pool = {
    async connect() { return client; },
    async query(sql, params = []) {
      state.queries.push({ sql, params });
      if (sql.includes('SELECT id, email FROM users')) return { rows: [{ id: '42', email: profile.email }] };
      if (sql.includes('LEFT JOIN pharmacy_profiles')) return { rows: [profile] };
      if (sql.includes('UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash')) {
        state.tokenUsed = true;
        return { rows: [] };
      }
      throw new Error('Unexpected pool query.');
    },
  };
  return { pool, state };
}

async function withServer(pool, deliverResetEmail, run) {
  const app = express();
  app.use(express.json());
  app.use(session({ name: 'mediseek.sid', secret: 'test-only-session-secret-long-enough-for-tests', resave: false, saveUninitialized: false }));
  app.use('/api', csrfSynchronisedProtection);
  app.use('/api/auth', createAuthRouter({ poolFactory: () => pool, mailConfigured: () => true, deliverResetEmail }));
  app.use(errorHandler);
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

async function getCsrf(base) {
  const response = await fetch(`${base}/api/auth/csrf`);
  const body = await response.json();
  return { token: body.csrfToken, cookie: response.headers.get('set-cookie').split(';', 1)[0] };
}

test('password setup token is random, stored only as a hash, expires, and is single-use', async () => {
  const { pool, state } = makePool();
  let sentToken;
  await withServer(pool, async ({ token }) => { sentToken = token; }, async (base) => {
    const csrf = await getCsrf(base);
    const requested = await fetch(`${base}/api/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token },
      body: JSON.stringify({ email: 'SETUP@EXAMPLE.TEST' }),
    });
    assert.equal(requested.status, 200);
    assert.match(sentToken, /^[A-Za-z0-9_-]{43}$/);
    assert.notEqual(state.tokenHash, sentToken);
    assert.equal(state.tokenHash, createHash('sha256').update(sentToken).digest('hex'));
    const insert = state.queries.find(({ sql }) => sql.includes('INSERT INTO password_reset_tokens'));
    assert.match(insert.sql, /NOW\(\) \+ INTERVAL '30 minutes'/);
    assert.equal(insert.params[0], '42');

    const result = await fetch(`${base}/api/auth/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token },
      body: JSON.stringify({ token: sentToken, password: 'New Secure Password 27!', confirmPassword: 'New Secure Password 27!' }),
    });
    assert.equal(result.status, 200);
    assert.match(state.userPasswordHash, /^\$argon2id\$/);
    assert.equal(state.tokenUsed, true);

    const nextCsrf = await getCsrf(base);
    const replay = await fetch(`${base}/api/auth/password-reset/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: nextCsrf.cookie, 'X-CSRF-Token': nextCsrf.token },
      body: JSON.stringify({ token: sentToken, password: 'Another Secure Password 39!', confirmPassword: 'Another Secure Password 39!' }),
    });
    assert.equal(replay.status, 400);
    assert.equal((await replay.json()).error.code, 'RESET_TOKEN_INVALID');
  });
});

test('failed email delivery invalidates the issued token and keeps a generic response', async () => {
  const { pool, state } = makePool();
  await withServer(pool, async () => { throw Object.assign(new Error('private transport detail'), { code: 'EAUTH' }); }, async (base) => {
    const csrf = await getCsrf(base);
    const response = await fetch(`${base}/api/auth/password-reset/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: csrf.cookie, 'X-CSRF-Token': csrf.token },
      body: JSON.stringify({ email: 'setup@example.test' }),
    });
    assert.equal(response.status, 200);
    assert.match((await response.json()).message, /^If an account is eligible/);
    assert.equal(state.tokenUsed, true);
  });
});

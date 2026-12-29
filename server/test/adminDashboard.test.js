import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import test from 'node:test';
import { createAdminRouter } from '../src/routes/admin.js';
import { createRequireRole } from '../src/middleware/auth.js';
import { errorHandler } from '../src/middleware/errors.js';

async function withAdminServer(pool, run, role = 'ADMIN') {
  const app = express();
  app.use(express.json());
  app.use('/admin', createAdminRouter({
    poolFactory: () => pool,
    authenticate: (req, _res, next) => { req.user = { id: '5', role }; next(); },
    authorize: createRequireRole()('ADMIN'),
  }));
  app.use(errorHandler);
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try { await run(`http://127.0.0.1:${server.address().port}`); }
  finally { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); }
}

test('admin pharmacy list is backed by the joined pharmacy and seller query', async () => {
  const calls = [];
  const pool = { query: async (sql, params) => {
    calls.push({ sql, params });
    return { rows: [{ id: '7', name: 'Actual Pharmacy', sellerName: 'Actual Seller', verificationStatus: 'PENDING' }] };
  } };
  await withAdminServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/admin/pharmacies`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).pharmacies[0], { id: '7', name: 'Actual Pharmacy', sellerName: 'Actual Seller', verificationStatus: 'PENDING' });
  });
  assert.match(calls[0].sql, /JOIN users u ON u\.id = p\.user_id/);
  assert.match(calls[0].sql, /verification_status/);
});

test('admin can approve a pending pharmacy and persists the reviewer and timestamp', async () => {
  let update;
  const pool = { query: async (sql, params) => {
    update = { sql, params };
    return { rows: [{ id: '7', verificationStatus: 'VERIFIED', reviewReason: null }] };
  } };
  await withAdminServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/admin/pharmacies/7/review`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'VERIFIED' }) });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).pharmacy.verificationStatus, 'VERIFIED');
  });
  assert.match(update.sql, /reviewed_by_user_id/);
  assert.deepEqual(update.params, [7, 'VERIFIED', null, '5']);
});

test('admin rejection requires and persists a reason', async () => {
  let update;
  const pool = { query: async (sql, params) => {
    update = { sql, params };
    return { rows: [{ id: '7', verificationStatus: 'REJECTED', reviewReason: 'License is unreadable.' }] };
  } };
  await withAdminServer(pool, async (baseUrl) => {
    const missingReason = await fetch(`${baseUrl}/admin/pharmacies/7/review`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'REJECTED' }) });
    assert.equal(missingReason.status, 400);
    const response = await fetch(`${baseUrl}/admin/pharmacies/7/review`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'REJECTED', reason: 'License is unreadable.' }) });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).pharmacy.reviewReason, 'License is unreadable.');
  });
  assert.deepEqual(update.params, [7, 'REJECTED', 'License is unreadable.', '5']);
});

test('non-admin role cannot access a database-backed admin endpoint', async () => {
  const pool = { query: async () => ({ rows: [] }) };
  await withAdminServer(pool, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/admin/pharmacies`);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).error.code, 'FORBIDDEN');
  }, 'SELLER');
});

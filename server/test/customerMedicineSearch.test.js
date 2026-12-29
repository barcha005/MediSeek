import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import express from 'express';
import test, { after, before } from 'node:test';
import { createCustomerRouter } from '../src/routes/customer.js';
import { errorHandler } from '../src/middleware/errors.js';

let server;
let baseUrl;
const queries = [];
const mockPool = {
  async query(sql, params) {
    queries.push({ sql, params });
    if (sql.includes('SELECT m.name, m.generic_name')) {
      return { rows: [{ name: 'Sample tablet', generic_name: 'Sample ingredient', strength: '10 mg', dosage_form: 'tablet' }] };
    }
    return { rows: [{ pharmacyId: 7, pharmacyName: 'Demo Pharmacy', pricePkr: '25.00', stockQuantity: 4, locationStatus: 'APPROVED' }] };
  },
};

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/customer', createCustomerRouter({
    poolFactory: () => mockPool,
    authenticate: (req, _res, next) => { req.user = { id: 'customer-test-id', role: 'CUSTOMER' }; next(); },
    authorize: (_req, _res, next) => next(),
  }));
  app.use(errorHandler);
  server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('nearby search uses the selected catalog record and parameterized stock and approved-location filters', async () => {
  queries.length = 0;
  const response = await fetch(`${baseUrl}/api/customer/medicines/42/nearby?quantity=3&radiusKm=20&lat=33.7&lng=73.1&sort=DISTANCE`);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.pharmacies[0].pharmacyId, 7);
  assert.equal(body.sort, 'DISTANCE');
  const nearby = queries[1];
  assert.match(nearby.sql, /p\.verification_status = 'VERIFIED'/);
  assert.match(nearby.sql, /p\.location_status = 'APPROVED'/);
  assert.match(nearby.sql, /m\.stock_quantity >= \$4/);
  assert.match(nearby.sql, /LOWER\(m\.name\) = LOWER\(\$1\)/);
  assert.match(nearby.sql, /CASE WHEN \$10 = 'DISTANCE'/);
  assert.equal(nearby.params[3], 3);
  assert.equal(nearby.params[9], 'DISTANCE');
});

test('price sorting is validated and passed as a bound value', async () => {
  queries.length = 0;
  const response = await fetch(`${baseUrl}/api/customer/medicines/42/nearby?sort=PRICE_ASC`);
  assert.equal(response.status, 200);
  assert.equal(queries[1].params[9], 'PRICE_ASC');
  assert.match(queries[1].sql, /CASE WHEN \$10 = 'PRICE_ASC' THEN m\.price_pkr/);
});

test('invalid sort input is rejected before any database query', async () => {
  queries.length = 0;
  const response = await fetch(`${baseUrl}/api/customer/medicines/42/nearby?sort=PRICE_ASC%20DESC;DROP%20TABLE%20users`);
  assert.equal(response.status, 400);
  assert.equal(queries.length, 0);
});

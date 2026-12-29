import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';

test('API remains available for health checks when authentication dependencies are unavailable', async () => {
  const server = createServer(createApp({ authUnavailableCode: 'AUTH_DEPENDENCY_UNAVAILABLE' }));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).service, 'mediseek-api');

    for (const path of ['/api/auth/csrf', '/api/auth/me']) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error.code, 'AUTH_DEPENDENCY_UNAVAILABLE');
    }
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

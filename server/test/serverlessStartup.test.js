import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import {
  createApp,
  createRuntimeAppInitializer,
  createServerlessApp,
} from '../src/app.js';
import { startServer } from '../src/index.js';

async function listen(app) {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server;
}

async function close(server) {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

test('database initialization failure leaves health available and returns 503 on auth routes', async () => {
  const env = {};
  const initialize = createRuntimeAppInitializer({
    getPoolFn: () => null,
    assertSessionConfigurationFn: () => ({ sameSite: 'lax', secure: false }),
  });
  const server = await listen(createServerlessApp({ initialize, env }));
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
    await close(server);
  }
});

test('session initialization failure leaves health available and returns 503 on auth routes', async () => {
  const env = {};
  const initialize = createRuntimeAppInitializer({
    getPoolFn: () => ({ query: async () => ({ rows: [] }) }),
    assertSessionConfigurationFn: () => ({ sameSite: 'lax', secure: false }),
    verifyAuthSchemaFn: async () => {},
    createSessionMiddlewareFn: () => {
      throw Object.assign(new Error('session setup failed'), { code: 'SESSION_SECRET_INVALID' });
    },
  });
  const server = await listen(createServerlessApp({ initialize, env }));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);

    for (const path of ['/api/auth/csrf', '/api/auth/me']) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error.code, 'AUTH_CONFIGURATION_INVALID');
    }
  } finally {
    await close(server);
  }
});

test('serverless app activates session middleware after successful initialization', async () => {
  const env = {};
  const pool = { query: async () => ({ rows: [] }) };
  const initialize = createRuntimeAppInitializer({
    getPoolFn: () => pool,
    assertSessionConfigurationFn: () => ({ sameSite: 'lax', secure: false }),
    verifyAuthSchemaFn: async () => {},
    createSessionMiddlewareFn: () => (req, res, next) => {
      req.session = {};
      res.setHeader('x-test-session-middleware', 'active');
      next();
    },
  });
  const server = await listen(createServerlessApp({ initialize, env }));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const response = await fetch(`${base}/api/auth/me`);
    assert.equal(response.status, 401);
    assert.equal(response.headers.get('x-test-session-middleware'), 'active');
  } finally {
    await close(server);
  }
});

test('concurrent first requests initialize the serverless runtime once', async () => {
  let initializationCount = 0;
  let releaseInitialization;
  const initialize = () => {
    initializationCount += 1;
    return new Promise((resolve) => {
      releaseInitialization = () => resolve(createApp());
    });
  };
  const server = await listen(createServerlessApp({ initialize }));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const requests = Array.from({ length: 4 }, () => fetch(`${base}/`));
    while (!releaseInitialization) await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setTimeout(resolve, 25));
    releaseInitialization();
    const responses = await Promise.all(requests);

    assert.equal(initializationCount, 1);
    for (const response of responses) {
      assert.equal(response.status, 200);
      assert.equal((await response.json()).status, 'ok');
    }
  } finally {
    await close(server);
  }
});

test('rejected serverless initialization is forwarded to the Express error handler', async () => {
  const server = await listen(createServerlessApp({
    initialize: async () => { throw new Error('private startup detail'); },
  }));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const response = await fetch(`${base}/`);
    assert.equal(response.status, 500);
    const body = await response.json();
    assert.equal(body.error.code, 'INTERNAL_SERVER_ERROR');
    assert.doesNotMatch(JSON.stringify(body), /private startup detail/);
  } finally {
    await close(server);
  }
});

test('local startServer initializes the app before listening', async () => {
  let initializationCount = 0;
  const server = await startServer({
    env: { HOST: '127.0.0.1', PORT: '0', NODE_ENV: 'test' },
    initializeApp: async () => {
      initializationCount += 1;
      return createApp();
    },
    installShutdownHandlers: false,
  });
  if (!server.listening) {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
  }
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const response = await fetch(`${base}/`);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).message, 'MediSeek API is running');
    assert.equal(initializationCount, 1);
  } finally {
    await close(server);
  }
});

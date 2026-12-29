import 'dotenv/config';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createApp } from './app.js';
import { closePool, getPool } from './db/pool.js';
import { assertSessionConfiguration, createSessionMiddleware } from './middleware/session.js';

const requiredAuthTables = ['user_sessions', 'password_reset_tokens'];

async function verifyAuthSchema(pool) {
  const result = await pool.query(
    `SELECT to_regclass('public.user_sessions') IS NOT NULL AS has_sessions,
            to_regclass('public.password_reset_tokens') IS NOT NULL AS has_reset_tokens,
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'password_hash') AS has_password_hash,
            EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'account_status') AS has_account_status`,
  );
  const schema = result.rows[0];
  if (!schema?.has_sessions || !schema?.has_reset_tokens || !schema?.has_password_hash || !schema?.has_account_status) {
    throw Object.assign(new Error('Custom authentication database migration is required.'), { code: 'AUTH_MIGRATION_REQUIRED' });
  }
}

export async function startServer({ env = process.env } = {}) {
  let port;
  let host;
  let server;
  let shuttingDown = false;
  let pool;
  let sessionMiddleware = null;
  let authUnavailableCode = 'AUTH_NOT_READY';
  try {
    pool = getPool();
    const cookie = assertSessionConfiguration(env);
    if (!pool) throw Object.assign(new Error('Database pool is unavailable.'), { code: 'DATABASE_NOT_CONFIGURED' });
    await pool.query('SELECT 1');
    await verifyAuthSchema(pool);
    sessionMiddleware = createSessionMiddleware({ pool, env });
    authUnavailableCode = null;
    console.info('[api-auth-ready]', { sessionCookieSecure: cookie.secure, sessionCookieSameSite: cookie.sameSite });
  } catch (error) {
    authUnavailableCode = error?.code === 'AUTH_MIGRATION_REQUIRED'
      ? 'AUTH_MIGRATION_REQUIRED'
      : error?.code === 'SESSION_SECRET_INVALID' || error?.code === 'COOKIE_CONFIGURATION_INVALID'
        ? 'AUTH_CONFIGURATION_INVALID'
        : 'AUTH_DEPENDENCY_UNAVAILABLE';
    console.error('[api-auth-unavailable] API will serve health checks; auth routes return 503', {
      errorCode: error?.code || error?.name || 'UNKNOWN', requiredAuthTables,
    });
  }

  port = Number(env.PORT) || 5000;
  host = env.HOST || (env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  const app = createApp({ sessionMiddleware, authUnavailableCode: authUnavailableCode || undefined, env });
  server = app.listen(port, host);
  server.on('listening', () => console.info('[api-startup] MediSeek API listening', { host, port, authReady: Boolean(sessionMiddleware) }));
  server.on('error', (error) => {
    console.error('[api-startup-error] MediSeek API could not listen', { host, port, errorCode: error?.code || 'UNKNOWN' });
    void closePool().catch(() => {}).finally(() => { process.exitCode = 1; });
  });

  const shutdown = (reason, error) => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (error) console.error('[api-process-error]', { reason, errorCode: error?.code || error?.name || 'UNKNOWN' });
    else console.info('[api-shutdown]', { reason });
    const timeout = setTimeout(() => {
      console.error('[api-shutdown-timeout]', { reason });
      process.exit(1);
    }, 10000);
    timeout.unref();
    server.close(async (closeError) => {
      clearTimeout(timeout);
      try { await closePool(); }
      catch (poolError) { console.error('[api-shutdown-error]', { errorCode: poolError?.code || poolError?.name || 'UNKNOWN' }); }
      process.exitCode = error || closeError ? 1 : 0;
    });
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('uncaughtException', (error) => shutdown('uncaughtException', error));
  process.once('unhandledRejection', (error) => shutdown('unhandledRejection', error));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { await startServer(); }
  catch { process.exitCode = 1; }
}

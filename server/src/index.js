import 'dotenv/config';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { initializeRuntimeApp } from './app.js';
import { closePool } from './db/pool.js';

export async function startServer({
  env = process.env,
  initializeApp = initializeRuntimeApp,
  installShutdownHandlers = true,
} = {}) {
  let port;
  let host;
  let server;
  let shuttingDown = false;
  const configuredPort = env.PORT === undefined || env.PORT === '' ? Number.NaN : Number(env.PORT);
  port = Number.isFinite(configuredPort) && configuredPort >= 0 ? configuredPort : 5000;
  host = env.HOST || (env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
  const app = await initializeApp({ env });
  server = app.listen(port, host);
  server.on('listening', () => console.info('[api-startup] MediSeek API listening', {
    host, port: server.address()?.port, authReady: app.locals.authReady,
  }));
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
  if (installShutdownHandlers) {
    process.once('SIGTERM', () => shutdown('SIGTERM'));
    process.once('SIGINT', () => shutdown('SIGINT'));
    process.once('uncaughtException', (error) => shutdown('uncaughtException', error));
    process.once('unhandledRejection', (error) => shutdown('unhandledRejection', error));
  }
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { await startServer(); }
  catch { process.exitCode = 1; }
}

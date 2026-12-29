import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { healthRouter } from './routes/health.js';
import { authRouter } from './routes/auth.js';
import { adminRouter } from './routes/admin.js';
import { customerRouter } from './routes/customer.js';
import { sellerRouter } from './routes/seller.js';
import { csrfSynchronisedProtection } from './middleware/csrf.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { getPool } from './db/pool.js';
import { assertSessionConfiguration, createSessionMiddleware } from './middleware/session.js';

const requiredAuthTables = ['user_sessions', 'password_reset_tokens'];

function configuredOrigins(env) {
  return (env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
}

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

export function createApp({ sessionMiddleware = null, authUnavailableCode = 'AUTH_NOT_CONFIGURED', env = process.env } = {}) {
  const app = express();
  const allowedOrigins = configuredOrigins(env);

  app.locals.authReady = Boolean(sessionMiddleware);
  app.disable('x-powered-by');
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 240, standardHeaders: 'draft-7', legacyHeaders: false }));

  app.use('/api/health', healthRouter);
  if (sessionMiddleware) {
    app.use(sessionMiddleware);
    app.use('/api', (req, res, next) => {
      const origin = req.get('origin');
      if (origin && !allowedOrigins.includes(origin)) {
        return res.status(403).json({ error: { code: 'ORIGIN_FORBIDDEN', message: 'This request origin is not allowed.' } });
      }
      return next();
    });
    app.use('/api', csrfSynchronisedProtection);
  } else {
    app.use('/api', (_req, res) => res.status(503).json({
      error: { code: authUnavailableCode, message: 'Authentication is temporarily unavailable. Please try again shortly.' },
    }));
  }

  app.use('/api/auth', authRouter);
  app.use('/api/customer', customerRouter);
  app.use('/api/seller', sellerRouter);
  app.use('/api/admin', adminRouter);
  app.get('/', (_req, res) => res.status(200).json({
    status: 'ok',
    message: 'MediSeek API is running',
  }));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

export function createRuntimeAppInitializer({
  getPoolFn = getPool,
  assertSessionConfigurationFn = assertSessionConfiguration,
  createSessionMiddlewareFn = createSessionMiddleware,
  verifyAuthSchemaFn = verifyAuthSchema,
} = {}) {
  const runtimeAppPromises = new WeakMap();

  return function initializeRuntimeApp({ env = process.env } = {}) {
    let appPromise = runtimeAppPromises.get(env);
    if (!appPromise) {
      appPromise = (async () => {
        let sessionMiddleware = null;
        let authUnavailableCode = 'AUTH_NOT_READY';
        try {
          const pool = getPoolFn();
          const cookie = assertSessionConfigurationFn(env);
          if (!pool) throw Object.assign(new Error('Database pool is unavailable.'), { code: 'DATABASE_NOT_CONFIGURED' });
          await pool.query('SELECT 1');
          await verifyAuthSchemaFn(pool);
          sessionMiddleware = createSessionMiddlewareFn({ pool, env });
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

        return createApp({ sessionMiddleware, authUnavailableCode: authUnavailableCode || undefined, env });
      })();
      runtimeAppPromises.set(env, appPromise);
    }
    return appPromise;
  };
}

export const initializeRuntimeApp = createRuntimeAppInitializer();

export function createServerlessApp({ initialize = initializeRuntimeApp, env = process.env } = {}) {
  const app = express();
  let appPromise;

  app.use((req, res, next) => {
    appPromise ??= Promise.resolve().then(() => initialize({ env }));
    void appPromise.then((runtimeApp) => runtimeApp(req, res, next)).catch(next);
  });
  app.use(errorHandler);

  return app;
}

export default createServerlessApp();

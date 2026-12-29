import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { getPool } from '../db/pool.js';

const sessionMaxAgeMs = 8 * 60 * 60 * 1000;

export function assertSessionConfiguration(env = process.env) {
  if (!env.DATABASE_URL) throw Object.assign(new Error('DATABASE_URL is required for persistent sessions.'), { code: 'DATABASE_NOT_CONFIGURED' });
  if (!env.SESSION_SECRET || Buffer.byteLength(env.SESSION_SECRET) < 32) {
    throw Object.assign(new Error('SESSION_SECRET must contain at least 32 bytes.'), { code: 'SESSION_SECRET_INVALID' });
  }
  const sameSite = (env.COOKIE_SAME_SITE || 'lax').toLowerCase();
  if (!['lax', 'strict', 'none'].includes(sameSite)) {
    throw Object.assign(new Error('COOKIE_SAME_SITE must be lax, strict, or none.'), { code: 'COOKIE_CONFIGURATION_INVALID' });
  }
  if (sameSite === 'none' && env.NODE_ENV !== 'production') {
    throw Object.assign(new Error('Cross-site cookies require HTTPS production mode.'), { code: 'COOKIE_CONFIGURATION_INVALID' });
  }
  return { sameSite, secure: env.NODE_ENV === 'production' };
}

export function createSessionMiddleware({ pool = getPool(), env = process.env } = {}) {
  const cookieSettings = assertSessionConfiguration(env);
  if (!pool) throw Object.assign(new Error('Persistent session database is unavailable.'), { code: 'DATABASE_NOT_CONFIGURED' });

  const PgSessionStore = connectPgSimple(session);
  const store = new PgSessionStore({
    pool,
    tableName: 'user_sessions',
    createTableIfMissing: false,
    pruneSessionInterval: 900,
  });
  store.on('error', (error) => {
    console.error('[session-store-error]', { databaseErrorCode: error?.code || error?.name || 'UNKNOWN' });
  });

  return session({
    name: 'mediseek.sid',
    secret: env.SESSION_SECRET,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: cookieSettings.secure,
      sameSite: cookieSettings.sameSite,
      maxAge: sessionMaxAgeMs,
      path: '/',
    },
  });
}

export { sessionMaxAgeMs };

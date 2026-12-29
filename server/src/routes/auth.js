import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { hashPassword, verifyPassword } from '../auth/passwords.js';
import { isMailConfigured, sendPasswordResetEmail } from '../auth/mailer.js';
import { requireAuth } from '../middleware/auth.js';
import { generateCsrfToken } from '../middleware/csrf.js';
import { validate } from '../middleware/validate.js';

const passwordSchema = z.string().min(12).max(128).refine((value) => {
  const categories = [/[a-z]/.test(value), /[A-Z]/.test(value), /\d/.test(value), /[^A-Za-z0-9]/.test(value)];
  return categories.filter(Boolean).length >= 3;
}, { message: 'Use at least 12 characters and include three of: lowercase, uppercase, number, or symbol.' });
const emailSchema = z.string().trim().email().max(254).transform((email) => email.toLowerCase());
const credentialsSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
}).strict();
const registerSchema = z.object({
  displayName: z.string().trim().min(2).max(120),
  email: emailSchema,
  password: passwordSchema,
  confirmPassword: z.string().min(1).max(128),
  role: z.enum(['CUSTOMER', 'SELLER']),
  pharmacy: z.object({
    name: z.string().trim().min(2).max(160),
    city: z.string().trim().min(2).max(120),
    address: z.string().trim().min(5).max(500),
    licenseNumber: z.string().trim().max(120).optional().default(''),
  }).strict().optional(),
}).strict().superRefine((body, context) => {
  if (body.password !== body.confirmPassword) context.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match.' });
  if (body.role === 'SELLER' && !body.pharmacy) context.addIssue({ code: 'custom', path: ['pharmacy'], message: 'Pharmacy details are required for Seller registration.' });
  if (body.role === 'CUSTOMER' && body.pharmacy) context.addIssue({ code: 'custom', path: ['pharmacy'], message: 'Pharmacy details are only available for Seller registration.' });
});
const resetRequestSchema = z.object({ email: emailSchema }).strict();
const resetConfirmSchema = z.object({
  token: z.string().min(40).max(128),
  password: passwordSchema,
  confirmPassword: z.string().min(1).max(128),
}).strict().refine((body) => body.password === body.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' });
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  password: passwordSchema,
  confirmPassword: z.string().min(1).max(128),
}).strict().refine((body) => body.password === body.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match.' });
const profileUpdateSchema = z.object({ displayName: z.string().trim().min(2).max(120) }).strict();

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Wait a little and try again.' } } });
const registrationLimiter = rateLimit({ windowMs: 60 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many account creation attempts. Try again later.' } } });
const resetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'RATE_LIMITED', message: 'Too many recovery requests. Try again later.' } } });

function publicUser(row) {
  return {
    id: String(row.id),
    displayName: row.displayName,
    email: row.email,
    phoneNumber: row.phoneNumber,
    role: row.role,
    accountStatus: row.accountStatus,
    createdAt: row.createdAt,
    pharmacy: row.pharmacyId ? {
      id: String(row.pharmacyId),
      name: row.pharmacyName,
      city: row.pharmacyCity,
      address: row.pharmacyAddress,
      licenseNumber: row.licenseNumber,
      verificationStatus: row.verificationStatus,
      latitude: row.latitude,
      longitude: row.longitude,
      locationStatus: row.locationStatus,
    } : null,
  };
}

async function loadUser(queryable, userId) {
  const result = await queryable.query(
    `SELECT u.id, u.display_name AS "displayName", u.email,
            u.phone_number AS "phoneNumber", u.role, u.account_status AS "accountStatus", u.created_at AS "createdAt",
            p.id AS "pharmacyId", p.pharmacy_name AS "pharmacyName", p.city AS "pharmacyCity",
            p.address AS "pharmacyAddress", p.license_number AS "licenseNumber",
            p.verification_status AS "verificationStatus", p.latitude, p.longitude, p.location_status AS "locationStatus"
       FROM users u LEFT JOIN pharmacy_profiles p ON p.user_id = u.id
      WHERE u.id = $1 LIMIT 1`,
    [userId],
  );
  return result.rows[0] || null;
}

function regenerateSession(req, userId) {
  return new Promise((resolve, reject) => {
    if (!req.session?.regenerate) return reject(Object.assign(new Error('Session storage is unavailable.'), { code: 'SESSION_STORE_UNAVAILABLE' }));
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.userId = String(userId);
      req.session.save((saveError) => saveError ? reject(saveError) : resolve());
    });
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    if (!req.session) return resolve();
    req.session.destroy((error) => error ? reject(error) : resolve());
  });
}

function resetTokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function createAuthRouter({
  poolFactory = getPool,
  authenticate = requireAuth,
  mailConfigured = isMailConfigured,
  deliverResetEmail = sendPasswordResetEmail,
} = {}) {
  const router = Router();

  router.get('/csrf', (req, res) => res.json({ csrfToken: generateCsrfToken(req) }));

  router.post('/register', registrationLimiter, validate({ body: registerSchema }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Registration is temporarily unavailable.' } });
    const body = req.body;
    let client;
    try {
      const passwordHash = await hashPassword(body.password);
      client = await pool.connect();
      await client.query('BEGIN');
      const inserted = await client.query(
        `INSERT INTO users (email, display_name, role, password_hash, account_status)
         VALUES ($1, $2, $3, $4, 'ACTIVE')
         RETURNING id`,
        [body.email, body.displayName, body.role, passwordHash],
      );
      const userId = inserted.rows[0].id;
      if (body.role === 'SELLER') {
        await client.query(
          `INSERT INTO pharmacy_profiles (user_id, pharmacy_name, city, address, license_number, verification_status)
           VALUES ($1, $2, $3, $4, NULLIF($5, ''), 'PENDING')`,
          [userId, body.pharmacy.name, body.pharmacy.city, body.pharmacy.address, body.pharmacy.licenseNumber],
        );
      }
      await client.query('COMMIT');
      await regenerateSession(req, userId);
      const user = await loadUser(pool, userId);
      return res.status(201).json({ profile: publicUser(user) });
    } catch (error) {
      if (client) {
        try { await client.query('ROLLBACK'); } catch {}
      }
      return next(error);
    } finally {
      client?.release();
    }
  });

  router.post('/login', loginLimiter, validate({ body: credentialsSchema }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Sign-in is temporarily unavailable.' } });
    try {
      const result = await pool.query(
        `SELECT id, email, password_hash AS "passwordHash", account_status AS "accountStatus"
           FROM users WHERE LOWER(email) = $1 LIMIT 1`,
        [req.body.email],
      );
      const candidate = result.rows[0];
      const matches = await verifyPassword(candidate?.passwordHash, req.body.password);
      if (!candidate || candidate.accountStatus !== 'ACTIVE' || !matches) {
        return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } });
      }
      await regenerateSession(req, candidate.id);
      const user = await loadUser(pool, candidate.id);
      if (!user || user.accountStatus !== 'ACTIVE') {
        await destroySession(req);
        res.clearCookie('mediseek.sid', { path: '/' });
        return res.status(401).json({ error: { code: 'SESSION_INVALID', message: 'Your session is no longer valid. Sign in again.' } });
      }
      return res.json({ profile: publicUser(user) });
    } catch (error) { return next(error); }
  });

  router.post('/logout', async (req, res, next) => {
    try {
      await destroySession(req);
      res.clearCookie('mediseek.sid', { path: '/' });
      return res.json({ success: true });
    } catch (error) { return next(error); }
  });

  router.get('/me', authenticate, async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Your profile is temporarily unavailable.' } });
    try {
      const user = await loadUser(pool, req.user.id);
      if (!user || user.accountStatus !== 'ACTIVE') return res.status(401).json({ error: { code: 'SESSION_INVALID', message: 'Your session is no longer valid. Sign in again.' } });
      return res.json({ profile: publicUser(user) });
    } catch (error) { return next(error); }
  });

  router.patch('/profile', authenticate, validate({ body: profileUpdateSchema }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Profile settings are temporarily unavailable.' } });
    try {
      const result = await pool.query(
        `UPDATE users SET display_name = $2, updated_at = NOW()
          WHERE id = $1 AND account_status = 'ACTIVE'
          RETURNING id, display_name AS "displayName", email, phone_number AS "phoneNumber", role,
                    account_status AS "accountStatus", created_at AS "createdAt"`,
        [req.user.id, req.body.displayName],
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'PROFILE_NOT_FOUND', message: 'Your account profile was not found.' } });
      return res.json({ profile: publicUser(result.rows[0]) });
    } catch (error) { return next(error); }
  });

  router.post('/password-reset/request', resetLimiter, validate({ body: resetRequestSchema }), async (req, res, next) => {
    if (!mailConfigured()) return res.status(503).json({ error: { code: 'EMAIL_DELIVERY_UNAVAILABLE', message: 'Password recovery is temporarily unavailable.' } });
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Password recovery is temporarily unavailable.' } });
    try {
      const result = await pool.query(
        `SELECT id, email FROM users WHERE LOWER(email) = $1 AND account_status <> 'DISABLED' LIMIT 1`,
        [req.body.email],
      );
      const user = result.rows[0];
      if (user) {
        const token = randomBytes(32).toString('base64url');
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL', [user.id]);
          await client.query(
            `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
             VALUES ($1, $2, NOW() + INTERVAL '30 minutes')`,
            [user.id, resetTokenHash(token)],
          );
          await client.query('COMMIT');
        } catch (error) {
          try { await client.query('ROLLBACK'); } catch {}
          throw error;
        } finally { client.release(); }
        try {
          await deliverResetEmail({ email: user.email, token });
        } catch (error) {
          await pool.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash = $1 AND used_at IS NULL', [resetTokenHash(token)]).catch(() => {});
          console.error('[password-recovery-email-error]', { errorCode: error?.code || error?.name || 'UNKNOWN' });
        }
      }
      return res.json({ message: 'If an account is eligible, password setup instructions will be sent to its email address.' });
    } catch (error) { return next(error); }
  });

  router.post('/password-reset/confirm', resetLimiter, validate({ body: resetConfirmSchema }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Password setup is temporarily unavailable.' } });
    let client;
    let userId;
    try {
      const passwordHash = await hashPassword(req.body.password);
      client = await pool.connect();
      await client.query('BEGIN');
      const selected = await client.query(
        `SELECT user_id FROM password_reset_tokens
          WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
          FOR UPDATE`,
        [resetTokenHash(req.body.token)],
      );
      userId = selected.rows[0]?.user_id;
      if (!userId) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: { code: 'RESET_TOKEN_INVALID', message: 'This password setup link is invalid or expired. Request a new one.' } });
      }
      const updated = await client.query(
        `UPDATE users SET password_hash = $2, account_status = 'ACTIVE', updated_at = NOW()
          WHERE id = $1 AND account_status <> 'DISABLED' RETURNING id`,
        [userId, passwordHash],
      );
      if (!updated.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: { code: 'RESET_TOKEN_INVALID', message: 'This password setup link is invalid or expired. Request a new one.' } });
      }
      await client.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash = $1', [resetTokenHash(req.body.token)]);
      await client.query("DELETE FROM user_sessions WHERE sess->>'userId' = $1", [String(userId)]);
      await client.query('COMMIT');
      await regenerateSession(req, userId);
      const user = await loadUser(pool, userId);
      return res.json({ profile: publicUser(user) });
    } catch (error) {
      try { await client?.query('ROLLBACK'); } catch {}
      return next(error);
    } finally { client?.release(); }
  });

  router.post('/password/change', authenticate, validate({ body: changePasswordSchema }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_UNAVAILABLE', message: 'Password change is temporarily unavailable.' } });
    let client;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      const result = await client.query('SELECT password_hash FROM users WHERE id = $1 AND account_status = \'ACTIVE\' FOR UPDATE', [req.user.id]);
      const passwordHash = result.rows[0]?.password_hash;
      if (!passwordHash || !(await verifyPassword(passwordHash, req.body.currentPassword))) {
        await client.query('ROLLBACK');
        return res.status(401).json({ error: { code: 'CURRENT_PASSWORD_INVALID', message: 'Current password is incorrect.' } });
      }
      const nextHash = await hashPassword(req.body.password);
      await client.query('UPDATE users SET password_hash = $2, updated_at = NOW() WHERE id = $1', [req.user.id, nextHash]);
      await client.query("DELETE FROM user_sessions WHERE sess->>'userId' = $1", [String(req.user.id)]);
      await client.query('COMMIT');
      await regenerateSession(req, req.user.id);
      return res.json({ success: true });
    } catch (error) {
      try { await client?.query('ROLLBACK'); } catch {}
      return next(error);
    } finally { client?.release(); }
  });

  return router;
}

export const authRouter = createAuthRouter();

import { getPool } from '../db/pool.js';

export function createRequireAuth(getUserPool = getPool) {
  return async function requireAuth(req, res, next) {
    const userId = req.session?.userId;
    if (!userId) {
      return res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to continue.' } });
    }
    try {
      const pool = getUserPool();
      if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Authentication is temporarily unavailable.' } });
      const result = await pool.query(
        `SELECT id, display_name AS "displayName", email, phone_number AS "phoneNumber", role, account_status AS "accountStatus"
           FROM users WHERE id = $1 LIMIT 1`,
        [userId],
      );
      const user = result.rows[0];
      if (!user || user.accountStatus !== 'ACTIVE') {
        req.session.destroy(() => {});
        return res.status(401).json({ error: { code: 'SESSION_INVALID', message: 'Your session is no longer valid. Sign in again.' } });
      }
      req.user = user;
      return next();
    } catch (error) {
      return next(error);
    }
  }
}

export const requireAuth = createRequireAuth();

export function createRequireRole(_getUserPool = getPool) {
  return (...allowedRoles) => async (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: { code: 'FORBIDDEN', message: 'This account is not authorized for this resource.' } });
    }
    req.userRole = req.user.role;
    return next();
  };
}

const requireRoleMiddleware = createRequireRole();
export const requireRole = (...allowedRoles) => requireRoleMiddleware(...allowedRoles);

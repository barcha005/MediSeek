import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const userIdParams = z.object({ userId: z.coerce.number().int().positive() });
const pharmacyIdParams = z.object({ pharmacyId: z.coerce.number().int().positive() });
const pharmacyReviewBody = z.discriminatedUnion('status', [
  z.object({ status: z.literal('VERIFIED') }).strict(),
  z.object({ status: z.literal('REJECTED'), reason: z.string().trim().min(3).max(1000) }).strict(),
]);
const locationReviewBody = z.object({ status: z.enum(['APPROVED', 'REJECTED']) }).strict();
const roleGrantLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: { code: 'RATE_LIMITED', message: 'Too many administrator role changes. Try again later.' } },
});

export function createAdminRouter({
  poolFactory = getPool,
  authenticate = requireAuth,
  authorize = requireRole('ADMIN'),
} = {}) {
  const router = Router();
  router.get('/access', authenticate, authorize, (_req, res) => {
    res.json({ authorized: true, role: 'ADMIN' });
  });

  router.get('/overview', authenticate, authorize, async (_req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Admin dashboard data is unavailable.' } });
    try {
      const result = await pool.query(`SELECT
        (SELECT COUNT(*)::int FROM users) AS "totalUsers",
        (SELECT COUNT(*)::int FROM users WHERE role = 'CUSTOMER') AS customers,
        (SELECT COUNT(*)::int FROM users WHERE role = 'SELLER') AS sellers,
        (SELECT COUNT(*)::int FROM pharmacy_profiles) AS "totalPharmacies",
        (SELECT COUNT(*)::int FROM pharmacy_profiles WHERE verification_status = 'PENDING') AS "pendingPharmacies",
        (SELECT COUNT(*)::int FROM pharmacy_profiles WHERE verification_status = 'VERIFIED') AS "verifiedPharmacies",
        (SELECT COUNT(*)::int FROM pharmacy_profiles WHERE verification_status = 'REJECTED') AS "rejectedPharmacies",
        (SELECT COUNT(*)::int FROM medicines) AS "totalMedicines",
        (SELECT COUNT(*)::int FROM orders) AS "totalOrders",
        (SELECT COUNT(*)::int FROM orders WHERE status IN ('REQUESTED','ACCEPTED','PREPARING','READY','OUT_FOR_DELIVERY')) AS "activeOrders",
        (SELECT COUNT(*)::int FROM notifications) AS "totalNotifications"`);
      const recent = await pool.query(`SELECT p.id, p.pharmacy_name AS name, p.city, p.verification_status AS status,
        p.created_at AS "createdAt", u.display_name AS "sellerName"
        FROM pharmacy_profiles p JOIN users u ON u.id = p.user_id
        ORDER BY p.created_at DESC LIMIT 8`);
      return res.json({ summary: result.rows[0], recentPharmacies: recent.rows });
    } catch (error) { return next(error); }
  });

  router.get('/users', authenticate, authorize, async (_req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Users are unavailable.' } });
    try {
      const result = await pool.query(`SELECT u.id, u.display_name AS "displayName", u.email, u.phone_number AS "phoneNumber",
        u.role, u.created_at AS "createdAt", COUNT(o.id)::int AS "orderCount"
        FROM users u LEFT JOIN orders o ON o.customer_user_id = u.id
        GROUP BY u.id ORDER BY u.created_at DESC LIMIT 500`);
      return res.json({ users: result.rows });
    } catch (error) { return next(error); }
  });

  router.get('/pharmacies', authenticate, authorize, async (_req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Pharmacies are unavailable.' } });
    try {
      const result = await pool.query(`SELECT p.id, p.pharmacy_name AS name, p.city, p.address,
        p.license_number AS "licenseNumber", p.verification_status AS "verificationStatus",
        p.review_reason AS "reviewReason", p.created_at AS "createdAt", p.reviewed_at AS "reviewedAt",
        u.id AS "sellerId", u.display_name AS "sellerName", u.email AS "sellerEmail", u.phone_number AS "sellerPhone"
        FROM pharmacy_profiles p JOIN users u ON u.id = p.user_id
        ORDER BY CASE WHEN p.verification_status = 'PENDING' THEN 0 ELSE 1 END, p.created_at DESC LIMIT 500`);
      return res.json({ pharmacies: result.rows });
    } catch (error) { return next(error); }
  });

  router.get('/pharmacies/:pharmacyId', authenticate, authorize, validate({ params: pharmacyIdParams }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Pharmacy details are unavailable.' } });
    try {
      const result = await pool.query(`SELECT p.id, p.pharmacy_name AS name, p.city, p.address,
        p.license_number AS "licenseNumber", p.verification_status AS "verificationStatus",
        p.review_reason AS "reviewReason", p.created_at AS "createdAt", p.reviewed_at AS "reviewedAt",
        u.display_name AS "sellerName", u.email AS "sellerEmail", u.phone_number AS "sellerPhone"
        FROM pharmacy_profiles p JOIN users u ON u.id = p.user_id WHERE p.id = $1`, [req.params.pharmacyId]);
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'PHARMACY_NOT_FOUND', message: 'Pharmacy was not found.' } });
      return res.json({ pharmacy: result.rows[0] });
    } catch (error) { return next(error); }
  });

  router.patch('/pharmacies/:pharmacyId/review', authenticate, authorize, validate({ params: pharmacyIdParams, body: pharmacyReviewBody }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Pharmacy review is unavailable.' } });
    try {
      const result = await pool.query(`UPDATE pharmacy_profiles p SET verification_status = $2,
        review_reason = CASE WHEN $2 = 'REJECTED' THEN $3 ELSE NULL END,
        reviewed_at = NOW(), reviewed_by_user_id = $4,
        updated_at = NOW() WHERE p.id = $1 AND p.verification_status = 'PENDING'
        RETURNING p.id, p.verification_status AS "verificationStatus", p.review_reason AS "reviewReason", p.reviewed_at AS "reviewedAt"`,
      [req.params.pharmacyId, req.body.status, req.body.reason || null, req.user.id]);
      if (!result.rows[0]) return res.status(409).json({ error: { code: 'PHARMACY_NOT_PENDING', message: 'Only pending pharmacy submissions can be reviewed.' } });
      return res.json({ pharmacy: result.rows[0] });
    } catch (error) { return next(error); }
  });

  router.get('/medicines', authenticate, authorize, async (_req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Medicines are unavailable.' } });
    try {
      const result = await pool.query(`SELECT m.id, m.name, m.generic_name AS "genericName", m.category,
        m.stock_quantity AS "stockQuantity", m.price_pkr AS "pricePkr", m.is_listed AS "isListed",
        m.created_at AS "createdAt", p.pharmacy_name AS "pharmacyName", u.display_name AS "sellerName"
        FROM medicines m JOIN pharmacy_profiles p ON p.id = m.pharmacy_id JOIN users u ON u.id = p.user_id
        ORDER BY m.created_at DESC LIMIT 500`);
      return res.json({ medicines: result.rows });
    } catch (error) { return next(error); }
  });

  router.get('/orders', authenticate, authorize, async (_req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Orders are unavailable.' } });
    try {
      const result = await pool.query(`SELECT o.id, o.status, o.request_total_pkr AS "totalPkr", o.created_at AS "createdAt",
        o.delivery_address AS "deliveryAddress", o.delivery_phone AS "deliveryPhone",
        u.display_name AS "customerName", u.email AS "customerEmail", p.pharmacy_name AS "pharmacyName",
        COALESCE(json_agg(json_build_object('name', oi.medicine_name_snapshot, 'quantity', oi.quantity))
          FILTER (WHERE oi.id IS NOT NULL), '[]'::json) AS items
        FROM orders o JOIN users u ON u.id = o.customer_user_id JOIN pharmacy_profiles p ON p.id = o.pharmacy_id
        LEFT JOIN order_items oi ON oi.order_id = o.id GROUP BY o.id, u.id, p.id ORDER BY o.created_at DESC LIMIT 500`);
      return res.json({ orders: result.rows });
    } catch (error) { return next(error); }
  });

  router.get('/notifications', authenticate, authorize, async (_req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Notifications are unavailable.' } });
    try {
      const result = await pool.query(`SELECT n.id, n.notification_type AS type, n.title, n.message,
        n.read_at AS "readAt", n.created_at AS "createdAt", u.display_name AS "recipientName", u.email AS "recipientEmail"
        FROM notifications n JOIN users u ON u.id = n.user_id ORDER BY n.created_at DESC LIMIT 500`);
      return res.json({ notifications: result.rows });
    } catch (error) { return next(error); }
  });

  router.patch('/pharmacies/:pharmacyId/location', authenticate, authorize, validate({ params: pharmacyIdParams, body: locationReviewBody }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Location review is unavailable.' } });
    try {
      const result = await pool.query(`UPDATE pharmacy_profiles SET location_status = $2, updated_at = NOW() WHERE id = $1 AND verification_status = 'VERIFIED' AND latitude IS NOT NULL AND longitude IS NOT NULL RETURNING id, location_status AS "locationStatus"`, [req.params.pharmacyId, req.body.status]);
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'LOCATION_NOT_REVIEWABLE', message: 'Verified pharmacy coordinates were not found.' } });
      return res.json({ pharmacy: result.rows[0] });
    } catch (error) { return next(error); }
  });

  router.post('/users/:userId/grant-admin', authenticate, authorize, roleGrantLimiter, validate({ params: userIdParams }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Administrator provisioning is unavailable.' } });
    try {
      const result = await pool.query(
        "UPDATE users SET role = 'ADMIN', updated_at = NOW() WHERE id = $1 AND role IN ('CUSTOMER', 'SELLER', 'ADMIN') RETURNING role",
        [req.params.userId],
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'PROFILE_NOT_FOUND', message: 'That MediSeek profile was not found.' } });
      return res.json({ role: result.rows[0].role });
    } catch (error) { return next(error); }
  });

  return router;
}

export const adminRouter = createAdminRouter();

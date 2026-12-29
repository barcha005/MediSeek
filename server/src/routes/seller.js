import { Router } from 'express';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

const pharmacyBody = z.object({
  name: z.string().trim().min(2).max(160),
  city: z.string().trim().min(2).max(120),
  address: z.string().trim().min(5).max(500),
  licenseNumber: z.string().trim().max(120).optional().default(''),
  latitude: z.coerce.number().min(-90).max(90).nullable().optional(),
  longitude: z.coerce.number().min(-180).max(180).nullable().optional(),
}).strict().refine((body) => body.latitude === undefined || body.longitude !== undefined, { message: 'Latitude and longitude must be provided together.' }).refine((body) => body.longitude === undefined || body.latitude !== undefined, { message: 'Latitude and longitude must be provided together.' });
const medicineBody = z.object({
  name: z.string().trim().min(2).max(180),
  genericName: z.string().trim().max(180).optional().default(''),
  strength: z.string().trim().max(80).optional().default(''),
  dosageForm: z.string().trim().max(80).optional().default(''),
  category: z.string().trim().min(2).max(80),
  pricePkr: z.coerce.number().finite().min(0).max(99999999),
  stockQuantity: z.coerce.number().int().min(0).max(1000000),
  isListed: z.boolean().optional().default(true),
  prescriptionRequired: z.boolean().optional(),
  prescriptionStatus: z.enum(['UNKNOWN', 'REQUIRED', 'NOT_REQUIRED']).optional(),
}).strict();
const medicinePatchBody = medicineBody.partial().refine((body) => Object.keys(body).length > 0, { message: 'Provide at least one medicine field to update.' });
const medicineIdParams = z.object({ medicineId: z.coerce.number().int().positive() });
const orderIdParams = z.object({ orderId: z.coerce.number().int().positive() });
const orderUpdateBody = z.object({
  status: z.enum(['ACCEPTED', 'REJECTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED']),
  deliveryProvider: z.string().trim().max(120).optional().default(''),
  trackingReference: z.string().trim().max(160).optional().default(''),
  deliveryNotes: z.string().trim().max(500).optional().default(''),
}).strict();

const transitions = {
  REQUESTED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: ['PREPARING'],
  PREPARING: ['READY'],
  READY: ['OUT_FOR_DELIVERY', 'DELIVERED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [], REJECTED: [], CANCELLED: [],
};

async function findOwnedPharmacy(queryable, userId) {
  const result = await queryable.query(
    `SELECT p.id, p.pharmacy_name AS name, p.city, p.address, p.license_number AS "licenseNumber",
            p.verification_status AS "verificationStatus", p.created_at AS "createdAt"
       FROM pharmacy_profiles p JOIN users u ON u.id = p.user_id
      WHERE u.id = $1 AND u.role = 'SELLER' LIMIT 1`,
    [userId],
  );
  return result.rows[0] || null;
}

export function createSellerRouter({ poolFactory = getPool, authenticate = requireAuth, authorize = requireRole('SELLER') } = {}) {
  const router = Router();
  router.use(authenticate, authorize);

  router.get('/dashboard', async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Seller dashboard data is unavailable.' } });
    try {
      const pharmacy = await findOwnedPharmacy(pool, req.user.id);
      if (!pharmacy) return res.status(404).json({ error: { code: 'PHARMACY_PROFILE_NOT_FOUND', message: 'No pharmacy profile is linked to this seller account.' } });
      const counts = await pool.query(
        `SELECT (SELECT COUNT(*)::int FROM medicines WHERE pharmacy_id = $1 AND is_listed = TRUE) AS "listedMedicines",
                (SELECT COUNT(*)::int FROM orders WHERE pharmacy_id = $1 AND status = 'REQUESTED') AS "pendingRequests",
                (SELECT COUNT(*)::int FROM orders WHERE pharmacy_id = $1 AND status IN ('ACCEPTED','PREPARING','READY','OUT_FOR_DELIVERY')) AS "activeOrders",
                (SELECT COUNT(*)::int FROM orders WHERE pharmacy_id = $1 AND status = 'DELIVERED') AS "completedRequests"`,
        [pharmacy.id],
      );
      return res.json({ pharmacy, summary: counts.rows[0] });
    } catch (error) { return next(error); }
  });

  router.patch('/pharmacy', validate({ body: pharmacyBody }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Pharmacy settings are unavailable.' } });
    try {
      const result = await pool.query(
        `UPDATE pharmacy_profiles p SET pharmacy_name = $2, city = $3, address = $4,
                license_number = NULLIF($5, ''),
                latitude = COALESCE($6, p.latitude), longitude = COALESCE($7, p.longitude),
                location_status = CASE WHEN p.latitude IS DISTINCT FROM COALESCE($6, p.latitude) OR p.longitude IS DISTINCT FROM COALESCE($7, p.longitude) THEN 'PENDING' ELSE p.location_status END,
                verification_status = CASE
                  WHEN p.pharmacy_name IS DISTINCT FROM $2 OR p.city IS DISTINCT FROM $3
                    OR p.address IS DISTINCT FROM $4 OR p.license_number IS DISTINCT FROM NULLIF($5, '')
                  THEN 'PENDING' ELSE p.verification_status END,
                review_reason = CASE
                  WHEN p.pharmacy_name IS DISTINCT FROM $2 OR p.city IS DISTINCT FROM $3
                    OR p.address IS DISTINCT FROM $4 OR p.license_number IS DISTINCT FROM NULLIF($5, '')
                  THEN NULL ELSE p.review_reason END,
                reviewed_at = CASE
                  WHEN p.pharmacy_name IS DISTINCT FROM $2 OR p.city IS DISTINCT FROM $3
                    OR p.address IS DISTINCT FROM $4 OR p.license_number IS DISTINCT FROM NULLIF($5, '')
                  THEN NULL ELSE p.reviewed_at END,
                reviewed_by_user_id = CASE
                  WHEN p.pharmacy_name IS DISTINCT FROM $2 OR p.city IS DISTINCT FROM $3
                    OR p.address IS DISTINCT FROM $4 OR p.license_number IS DISTINCT FROM NULLIF($5, '')
                  THEN NULL ELSE p.reviewed_by_user_id END,
                updated_at = NOW()
          FROM users u WHERE p.user_id = u.id AND u.id = $1 AND u.role = 'SELLER'
          RETURNING p.id, p.pharmacy_name AS name, p.city, p.address, p.license_number AS "licenseNumber",
                    p.verification_status AS "verificationStatus", p.latitude, p.longitude, p.location_status AS "locationStatus"`,
        [req.user.id, req.body.name, req.body.city, req.body.address, req.body.licenseNumber, req.body.latitude ?? null, req.body.longitude ?? null],
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'PHARMACY_PROFILE_NOT_FOUND', message: 'No pharmacy profile is linked to this seller account.' } });
      return res.json({ pharmacy: result.rows[0] });
    } catch (error) { return next(error); }
  });

  router.get('/inventory', async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Inventory is unavailable.' } });
    try {
      const result = await pool.query(
        `SELECT m.id, m.name, m.generic_name AS "genericName", m.strength, m.dosage_form AS "dosageForm",
                m.category, m.price_pkr AS "pricePkr", m.stock_quantity AS "stockQuantity", m.is_listed AS "isListed", m.prescription_status AS "prescriptionStatus", (m.prescription_status = 'REQUIRED') AS "prescriptionRequired",
                m.created_at AS "createdAt", m.updated_at AS "updatedAt"
           FROM medicines m JOIN pharmacy_profiles p ON p.id = m.pharmacy_id JOIN users u ON u.id = p.user_id
          WHERE u.id = $1 AND u.role = 'SELLER' ORDER BY m.updated_at DESC LIMIT 500`,
        [req.user.id],
      );
      return res.json({ medicines: result.rows });
    } catch (error) { return next(error); }
  });

  router.post('/inventory', validate({ body: medicineBody }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Inventory is unavailable.' } });
    try {
      const pharmacy = await findOwnedPharmacy(pool, req.user.id);
      if (!pharmacy) return res.status(404).json({ error: { code: 'PHARMACY_PROFILE_NOT_FOUND', message: 'Create a pharmacy profile before adding inventory.' } });
      const body = req.body;
      const result = await pool.query(
        `INSERT INTO medicines (pharmacy_id, name, generic_name, strength, dosage_form, category, price_pkr, stock_quantity, is_listed, prescription_required, prescription_status)
         VALUES ($1, $2, NULLIF($3, ''), NULLIF($4, ''), NULLIF($5, ''), $6, $7, $8, $9,
                 CASE WHEN $10::text IS NOT NULL THEN $10::text = 'REQUIRED' WHEN $11::boolean IS NOT NULL THEN $11 ELSE FALSE END,
                 CASE WHEN $10::text IS NOT NULL THEN $10::text WHEN $11::boolean IS NULL THEN 'UNKNOWN' WHEN $11 THEN 'REQUIRED' ELSE 'NOT_REQUIRED' END)
         RETURNING id, name, generic_name AS "genericName", strength, dosage_form AS "dosageForm", category,
                   price_pkr AS "pricePkr", stock_quantity AS "stockQuantity", is_listed AS "isListed"`,
        [pharmacy.id, body.name, body.genericName, body.strength, body.dosageForm, body.category, body.pricePkr, body.stockQuantity, body.isListed, body.prescriptionStatus ?? null, body.prescriptionRequired ?? null],
      );
      return res.status(201).json({ medicine: result.rows[0] });
    } catch (error) { return next(error); }
  });

  router.patch('/inventory/:medicineId', validate({ params: medicineIdParams, body: medicinePatchBody }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Inventory is unavailable.' } });
    try {
      const result = await pool.query(
        `UPDATE medicines m SET name = COALESCE($3, m.name), generic_name = COALESCE($4, m.generic_name),
                strength = COALESCE($5, m.strength), dosage_form = COALESCE($6, m.dosage_form),
                category = COALESCE($7, m.category), price_pkr = COALESCE($8, m.price_pkr),
                stock_quantity = COALESCE($9, m.stock_quantity), is_listed = COALESCE($10, m.is_listed),
                prescription_required = CASE WHEN $11::text IS NOT NULL THEN $11 = 'REQUIRED' ELSE COALESCE($12, m.prescription_required) END,
                prescription_status = COALESCE($11::text, CASE WHEN $12::boolean IS NULL THEN m.prescription_status WHEN $12 THEN 'REQUIRED' ELSE 'NOT_REQUIRED' END), updated_at = NOW()
          FROM pharmacy_profiles p JOIN users u ON u.id = p.user_id
         WHERE m.pharmacy_id = p.id AND m.id = $1 AND u.id = $2 AND u.role = 'SELLER'
         RETURNING m.id, m.name, m.generic_name AS "genericName", m.strength, m.dosage_form AS "dosageForm",
                   m.category, m.price_pkr AS "pricePkr", m.stock_quantity AS "stockQuantity", m.is_listed AS "isListed", m.prescription_status AS "prescriptionStatus", (m.prescription_status = 'REQUIRED') AS "prescriptionRequired"`,
        [req.params.medicineId, req.user.id, req.body.name ?? null, req.body.genericName ?? null,
          req.body.strength ?? null, req.body.dosageForm ?? null, req.body.category ?? null,
          req.body.pricePkr ?? null, req.body.stockQuantity ?? null, req.body.isListed ?? null, req.body.prescriptionStatus ?? null, req.body.prescriptionRequired ?? null],
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'MEDICINE_NOT_FOUND', message: 'Medicine not found in your inventory.' } });
      return res.json({ medicine: result.rows[0] });
    } catch (error) { return next(error); }
  });

  router.delete('/inventory/:medicineId', validate({ params: medicineIdParams }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Inventory is unavailable.' } });
    try {
      const result = await pool.query(
        `UPDATE medicines m SET is_listed = FALSE, updated_at = NOW()
          FROM pharmacy_profiles p JOIN users u ON u.id = p.user_id
         WHERE m.pharmacy_id = p.id AND m.id = $1 AND u.id = $2 AND u.role = 'SELLER'
         RETURNING m.id`,
        [req.params.medicineId, req.user.id],
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'MEDICINE_NOT_FOUND', message: 'Medicine not found in your inventory.' } });
      return res.json({ removed: true, medicineId: result.rows[0].id });
    } catch (error) { return next(error); }
  });

  router.get('/orders', async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Seller orders are unavailable.' } });
    try {
      const result = await pool.query(
        `SELECT o.id, o.status, o.delivery_address AS "deliveryAddress", o.delivery_phone AS "deliveryPhone",
                o.delivery_notes AS "deliveryNotes", o.seller_delivery_provider AS "deliveryProvider",
                o.seller_tracking_reference AS "trackingReference", o.seller_delivery_notes AS "sellerDeliveryNotes",
                o.request_total_pkr AS "requestTotalPkr", o.created_at AS "createdAt", o.updated_at AS "updatedAt",
                u.display_name AS "customerName",
                COALESCE(json_agg(json_build_object('medicineId', oi.medicine_id, 'name', oi.medicine_name_snapshot,
                  'unitPricePkr', oi.unit_price_pkr, 'quantity', oi.quantity)) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
           FROM orders o JOIN pharmacy_profiles p ON p.id = o.pharmacy_id
           JOIN users owner ON owner.id = p.user_id JOIN users u ON u.id = o.customer_user_id
           LEFT JOIN order_items oi ON oi.order_id = o.id
          WHERE owner.id = $1 AND owner.role = 'SELLER'
          GROUP BY o.id, u.display_name, u.email ORDER BY o.created_at DESC LIMIT 200`,
        [req.user.id],
      );
      return res.json({ orders: result.rows });
    } catch (error) { return next(error); }
  });

  router.patch('/orders/:orderId', validate({ params: orderIdParams, body: orderUpdateBody }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Seller order updates are unavailable.' } });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const pharmacy = await findOwnedPharmacy(client, req.user.id);
      const order = pharmacy ? await client.query('SELECT id, status, customer_user_id FROM orders WHERE id = $1 AND pharmacy_id = $2 FOR UPDATE', [req.params.orderId, pharmacy.id]) : { rows: [] };
      if (!order.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: { code: 'ORDER_NOT_FOUND', message: 'Order request not found for your pharmacy.' } });
      }
      const currentStatus = order.rows[0].status;
      const nextStatus = req.body.status;
      if (!transitions[currentStatus]?.includes(nextStatus)) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: { code: 'INVALID_ORDER_TRANSITION', message: `Order status cannot move from ${currentStatus} to ${nextStatus}.` } });
      }
      if (nextStatus === 'ACCEPTED') {
        const items = await client.query('SELECT medicine_id, quantity FROM order_items WHERE order_id = $1 ORDER BY medicine_id', [order.rows[0].id]);
        for (const item of items.rows) {
          const reserved = await client.query(
            `UPDATE medicines SET stock_quantity = stock_quantity - $2, updated_at = NOW()
              WHERE id = $1 AND pharmacy_id = $3 AND is_listed = TRUE AND stock_quantity >= $2 RETURNING id`,
            [item.medicine_id, item.quantity, pharmacy.id],
          );
          if (!reserved.rows[0]) {
            await client.query('ROLLBACK');
            return res.status(409).json({ error: { code: 'MEDICINE_UNAVAILABLE', message: 'Stock changed before this request could be accepted.' } });
          }
        }
      }
      const updated = await client.query(
        `UPDATE orders SET status = $2,
                seller_delivery_provider = COALESCE(NULLIF($3, ''), seller_delivery_provider),
                seller_tracking_reference = COALESCE(NULLIF($4, ''), seller_tracking_reference),
                seller_delivery_notes = COALESCE(NULLIF($5, ''), seller_delivery_notes), updated_at = NOW()
          WHERE id = $1 RETURNING id, status, updated_at AS "updatedAt"`,
        [order.rows[0].id, nextStatus, req.body.deliveryProvider, req.body.trackingReference, req.body.deliveryNotes],
      );
      await client.query(
        `INSERT INTO notifications (user_id, notification_type, title, message, related_order_id)
         VALUES ($1, 'ORDER_STATUS', 'Order request updated', $2, $3)`,
        [order.rows[0].customer_user_id, `Order request #${order.rows[0].id} is now ${nextStatus.replaceAll('_', ' ').toLowerCase()}.`, order.rows[0].id],
      );
      await client.query('COMMIT');
      return res.json({ order: updated.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      return next(error);
    } finally { client.release(); }
  });

  return router;
}

export const sellerRouter = createSellerRouter();

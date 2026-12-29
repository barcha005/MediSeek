import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { getPool } from '../db/pool.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { detectEmergencySymptoms, emergencyResponse, generateMedicineAssistantTurn } from '../services/medicineAssistant.js';

const searchQuery = z.object({
  q: z.string().trim().max(120).optional().default(''),
  city: z.string().trim().max(120).optional().default(''),
  category: z.string().trim().max(80).optional().default(''),
  pharmacyId: z.coerce.number().int().positive().optional(),
  minPrice: z.coerce.number().finite().min(0).optional(),
  maxPrice: z.coerce.number().finite().min(0).optional(),
  inStock: z.enum(['true', 'false']).optional().default('true'),
  page: z.coerce.number().int().min(1).max(10000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
}).refine((query) => query.minPrice === undefined || query.maxPrice === undefined || query.minPrice <= query.maxPrice, { message: 'Minimum price cannot exceed maximum price.' });
const medicineSuggestionQuery = z.object({ q: z.string().trim().min(1).max(120), limit: z.coerce.number().int().min(1).max(20).optional().default(10) });
const nearbyMedicineParams = z.object({ medicineId: z.coerce.number().int().positive() });
const nearbyMedicineQuery = z.object({ city: z.string().trim().max(120).optional().default(''), area: z.string().trim().max(160).optional().default(''), quantity: z.coerce.number().int().min(1).max(50).optional().default(1), radiusKm: z.coerce.number().finite().min(1).max(500).optional().default(10), sort: z.enum(['DISTANCE', 'PRICE_ASC']).optional().default('DISTANCE'), lat: z.coerce.number().finite().min(-90).max(90).optional(), lng: z.coerce.number().finite().min(-180).max(180).optional(), page: z.coerce.number().int().min(1).max(10000).optional().default(1), limit: z.coerce.number().int().min(1).max(50).optional().default(20) }).refine((q) => (q.lat === undefined) === (q.lng === undefined), { message: 'Latitude and longitude must be provided together.' });
const pharmacyQuery = z.object({
  q: z.string().trim().max(120).optional().default(''),
  city: z.string().trim().max(120).optional().default(''),
  area: z.string().trim().max(160).optional().default(''),
  hasMedicines: z.enum(['true', 'false']).optional(),
  lat: z.coerce.number().finite().min(-90).max(90).optional(),
  lng: z.coerce.number().finite().min(-180).max(180).optional(),
  page: z.coerce.number().int().min(1).max(10000).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
}).refine((q) => (q.lat === undefined) === (q.lng === undefined), { message: 'Latitude and longitude must be provided together.' });
const pharmacyDetailQuery = z.object({ q: z.string().trim().max(120).optional().default(''), inStock: z.enum(['true', 'false']).optional().default('true'), page: z.coerce.number().int().min(1).max(10000).optional().default(1), limit: z.coerce.number().int().min(1).max(50).optional().default(20) });
const pharmacyIdParams = z.object({ pharmacyId: z.coerce.number().int().positive() });
const orderBody = z.object({
  pharmacyId: z.coerce.number().int().positive(),
  deliveryAddress: z.string().trim().min(5).max(500),
  deliveryPhone: z.string().trim().min(7).max(32),
  deliveryNotes: z.string().trim().max(500).optional().default(''),
  paymentPreference: z.enum(['CASH_ON_DELIVERY', 'CONTACT_BEFORE_DELIVERY']).default('CASH_ON_DELIVERY'),
  items: z.array(z.object({ medicineId: z.coerce.number().int().positive(), quantity: z.coerce.number().int().min(1).max(50) }).strict()).min(1).max(20),
}).strict().refine((body) => new Set(body.items.map((item) => item.medicineId)).size === body.items.length, {
  message: 'Each medicine can only appear once in an order request.',
  path: ['items'],
});
const orderIdParams = z.object({ orderId: z.coerce.number().int().positive() });
const notificationIdParams = z.object({ notificationId: z.coerce.number().int().positive() });
const addressBody = z.object({ label: z.string().trim().min(1).max(60), recipientName: z.string().trim().min(2).max(120), phone: z.string().trim().min(7).max(32), addressLine: z.string().trim().min(5).max(500), city: z.string().trim().min(2).max(120), isDefault: z.boolean().optional().default(false) }).strict();
const addressIdParams = z.object({ addressId: z.coerce.number().int().positive() });
const assistantBody = z.object({
  medicineName: z.string().trim().max(120).optional().default(''),
  strength: z.string().trim().max(80).optional().default(''),
  symptoms: z.string().trim().min(5).max(1000),
  duration: z.string().trim().max(160).optional().default(''),
  ageGroup: z.enum(['CHILD', 'TEEN', 'ADULT', 'OLDER_ADULT', 'UNSURE']).optional(),
  allergies: z.string().trim().max(300).optional().default(''),
  conditions: z.string().trim().max(500).optional().default(''),
  currentMedications: z.string().trim().max(500).optional().default(''),
  pregnancyBreastfeeding: z.enum(['NOT_APPLICABLE', 'PREGNANT', 'BREASTFEEDING', 'UNSURE', 'PREFER_NOT_TO_SAY']).optional(),
  followUp: z.string().trim().max(700).optional().default(''),
  consent: z.boolean().optional().default(false),
}).strict();
const assistantLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'ASSISTANT_RATE_LIMITED', message: 'Please wait before trying the assistant again.' } } });
const medicineSearchLimiter = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: { code: 'MEDICINE_SEARCH_RATE_LIMITED', message: 'Please wait a moment before searching again.' } } });

export function createCustomerRouter({ poolFactory = getPool, authenticate = requireAuth, authorize = requireRole('CUSTOMER'), assistantGenerator = generateMedicineAssistantTurn } = {}) {
  const router = Router();
  router.use(authenticate, authorize);

  router.get('/summary', async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Customer dashboard data is unavailable.' } });
    try {
      const result = await pool.query(
        `SELECT u.id AS user_id,
                (SELECT COUNT(*)::int FROM orders o WHERE o.customer_user_id = u.id) AS order_count,
                (SELECT COUNT(*)::int FROM orders o WHERE o.customer_user_id = u.id AND o.status IN ('REQUESTED','ACCEPTED','PREPARING','READY','OUT_FOR_DELIVERY')) AS active_order_count,
                (SELECT COUNT(*)::int FROM notifications n WHERE n.user_id = u.id AND n.read_at IS NULL) AS unread_notification_count
           FROM users u WHERE u.id = $1 AND u.role = 'CUSTOMER' LIMIT 1`,
        [req.user.id],
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'PROFILE_NOT_FOUND', message: 'Customer profile not found.' } });
      return res.json({ summary: result.rows[0] });
    } catch (error) { return next(error); }
  });

  router.post('/medicine-assistant', assistantLimiter, (req, res, next) => {
    const parsed = assistantBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Review the assistant form and remove any unsupported or oversized fields.' } });
    req.body = parsed.data;
    return next();
  }, async (req, res, next) => {
    const body = req.body;
    if (detectEmergencySymptoms(body.symptoms) || detectEmergencySymptoms(body.followUp)) return res.json(emergencyResponse());
    if (!body.medicineName || !body.duration || !body.ageGroup || !body.allergies || !body.pregnancyBreastfeeding) {
      return res.status(400).json({ error: { code: 'INTAKE_INCOMPLETE', message: 'Please complete the requested medicine, symptom duration, age group, allergy, and pregnancy or breastfeeding questions before continuing. You may answer “unsure” or “prefer not to say.”' } });
    }
    if (!body.consent) return res.status(400).json({ error: { code: 'CONSENT_REQUIRED', message: 'Please review and accept the privacy notice before sharing this information with Gemini.' } });
    try {
      const response = await assistantGenerator({
        medicineName: body.medicineName,
        strength: body.strength,
        symptoms: body.symptoms,
        duration: body.duration,
        ageGroup: body.ageGroup,
        allergies: body.allergies,
        conditions: body.conditions,
        currentMedications: body.currentMedications,
        pregnancyBreastfeeding: body.pregnancyBreastfeeding,
        followUp: body.followUp,
      });
      return res.json(response);
    } catch (error) {
      return res.status(error.status || 502).json({ error: { code: error.code || 'ASSISTANT_UNAVAILABLE', message: error.message || 'The assistant service is unavailable. No alternative was generated.' } });
    }
  });

  router.get('/medicines', validate({ query: searchQuery }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Medicine search is unavailable.' } });
    const { q, city, category, pharmacyId, minPrice, maxPrice, inStock, page, limit } = req.query;
    try {
      const result = await pool.query(
        `SELECT m.id, m.name, m.generic_name AS "genericName", m.strength, m.dosage_form AS "dosageForm",
                m.category, m.price_pkr AS "pricePkr", m.stock_quantity AS "stockQuantity", m.prescription_status AS "prescriptionStatus", (m.prescription_status = 'REQUIRED') AS "prescriptionRequired",
                p.id AS "pharmacyId", p.pharmacy_name AS "pharmacyName", p.city, p.address,
                COUNT(*) OVER ()::int AS "totalCount"
           FROM medicines m
           JOIN pharmacy_profiles p ON p.id = m.pharmacy_id
          WHERE m.is_listed = TRUE AND p.verification_status = 'VERIFIED'
            AND ($1 = '' OR m.name ILIKE '%' || $1 || '%' OR COALESCE(m.generic_name, '') ILIKE '%' || $1 || '%')
            AND ($2 = '' OR p.city ILIKE '%' || $2 || '%')
            AND ($3 = '' OR m.category ILIKE $3)
            AND ($4::bigint IS NULL OR p.id = $4)
            AND ($5::numeric IS NULL OR m.price_pkr >= $5)
            AND ($6::numeric IS NULL OR m.price_pkr <= $6)
            AND ($7::boolean IS NULL OR (m.stock_quantity > 0) = $7)
          ORDER BY m.name, p.pharmacy_name LIMIT $8 OFFSET $9`,
        [q, city, category, pharmacyId ?? null, minPrice ?? null, maxPrice ?? null, inStock === undefined ? null : inStock === 'true', limit, (page - 1) * limit],
      );
      return res.json({ medicines: result.rows, totalCount: result.rows[0]?.totalCount ?? 0, page, pageSize: limit });
    } catch (error) { return next(error); }
  });

  router.get('/medicines/suggestions', medicineSearchLimiter, validate({ query: medicineSuggestionQuery }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Medicine suggestions are unavailable.' } });
    try {
      const { q, limit } = req.query;
      const result = await pool.query(
        `SELECT MIN(m.id) AS "medicineId", m.name, m.generic_name AS "genericName", m.strength,
                m.dosage_form AS "dosageForm", m.category
           FROM medicines m JOIN pharmacy_profiles p ON p.id = m.pharmacy_id
          WHERE m.is_listed = TRUE AND p.verification_status = 'VERIFIED'
            AND (m.name ILIKE '%' || $1 || '%' OR COALESCE(m.generic_name, '') ILIKE '%' || $1 || '%'
                 OR COALESCE(m.strength, '') ILIKE '%' || $1 || '%' OR COALESCE(m.dosage_form, '') ILIKE '%' || $1 || '%')
          GROUP BY m.name, m.generic_name, m.strength, m.dosage_form, m.category
          ORDER BY m.name, m.strength NULLS LAST LIMIT $2`,
        [q, limit],
      );
      return res.json({ suggestions: result.rows });
    } catch (error) { return next(error); }
  });

  router.get('/medicines/:medicineId/nearby', medicineSearchLimiter, validate({ params: nearbyMedicineParams, query: nearbyMedicineQuery }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Nearby medicine search is unavailable.' } });
    try {
      const selected = await pool.query(
        `SELECT m.name, m.generic_name, m.strength, m.dosage_form FROM medicines m
           JOIN pharmacy_profiles p ON p.id = m.pharmacy_id
          WHERE m.id = $1 AND m.is_listed = TRUE AND p.verification_status = 'VERIFIED' LIMIT 1`,
        [req.params.medicineId],
      );
      if (!selected.rows[0]) return res.status(404).json({ error: { code: 'MEDICINE_NOT_FOUND', message: 'The selected medicine listing is unavailable.' } });
      const chosen = selected.rows[0]; const { city, area, quantity, radiusKm, sort, lat, lng, page, limit } = req.query;
      const result = await pool.query(
        `SELECT p.id AS "pharmacyId", p.pharmacy_name AS "pharmacyName", p.address, p.city, p.location_status AS "locationStatus",
                u.phone_number AS "contactPhone", m.id AS "medicineId", m.name, m.generic_name AS "genericName",
                m.strength, m.dosage_form AS "dosageForm", m.category, m.price_pkr AS "pricePkr",
                m.stock_quantity AS "stockQuantity", m.updated_at AS "stockUpdatedAt",
                m.prescription_status AS "prescriptionStatus",
                6371 * 2 * ASIN(SQRT(POWER(SIN(RADIANS(p.latitude - $7) / 2), 2) +
                  COS(RADIANS($7)) * COS(RADIANS(p.latitude)) * POWER(SIN(RADIANS(p.longitude - $8) / 2), 2))) AS "distanceKm",
                COUNT(*) OVER ()::int AS "totalCount"
           FROM medicines m JOIN pharmacy_profiles p ON p.id = m.pharmacy_id
           JOIN users u ON u.id = p.user_id AND u.role = 'SELLER'
          WHERE p.verification_status = 'VERIFIED' AND p.location_status = 'APPROVED'
            AND p.latitude BETWEEN -90 AND 90 AND p.longitude BETWEEN -180 AND 180
            AND m.is_listed = TRUE AND m.stock_quantity >= $4
            AND LOWER(m.name) = LOWER($1)
            AND m.strength IS NOT DISTINCT FROM $2 AND m.dosage_form IS NOT DISTINCT FROM $3
            AND ($5 = '' OR p.city ILIKE '%' || $5 || '%')
            AND ($6 = '' OR p.address ILIKE '%' || $6 || '%')
            AND ($7::double precision IS NULL OR
              6371 * 2 * ASIN(SQRT(POWER(SIN(RADIANS(p.latitude - $7) / 2), 2) +
                COS(RADIANS($7)) * COS(RADIANS(p.latitude)) * POWER(SIN(RADIANS(p.longitude - $8) / 2), 2))) <= $9)
          ORDER BY CASE WHEN $10 = 'PRICE_ASC' THEN m.price_pkr END ASC NULLS LAST,
                   CASE WHEN $10 = 'DISTANCE' THEN "distanceKm" END ASC NULLS LAST,
                   CASE WHEN $10 = 'DISTANCE' AND $7::double precision IS NOT NULL THEN m.price_pkr END ASC NULLS LAST,
                   p.pharmacy_name
          LIMIT $11 OFFSET $12`,
        [chosen.name, chosen.strength, chosen.dosage_form, quantity, city, area, lat ?? null, lng ?? null, radiusKm, sort, limit, (page - 1) * limit],
      );
      return res.json({ medicine: { name: chosen.name, genericName: chosen.generic_name, strength: chosen.strength, dosageForm: chosen.dosage_form }, pharmacies: result.rows, totalCount: result.rows[0]?.totalCount ?? 0, page, pageSize: limit, radiusKm, sort, locationUsed: lat !== undefined });
    } catch (error) { return next(error); }
  });

  router.get('/medicines/:medicineId', validate({ params: z.object({ medicineId: z.coerce.number().int().positive() }) }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Medicine details are unavailable.' } });
    try {
      const result = await pool.query(`SELECT m.id, m.name, m.generic_name AS "genericName", m.strength, m.dosage_form AS "dosageForm", m.category, m.price_pkr AS "pricePkr", m.stock_quantity AS "stockQuantity", m.prescription_status AS "prescriptionStatus", (m.prescription_status = 'REQUIRED') AS "prescriptionRequired", p.id AS "pharmacyId", p.pharmacy_name AS "pharmacyName", p.city, p.address FROM medicines m JOIN pharmacy_profiles p ON p.id = m.pharmacy_id WHERE m.id = $1 AND m.is_listed = TRUE AND p.verification_status = 'VERIFIED'`, [req.params.medicineId]);
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'MEDICINE_NOT_FOUND', message: 'This medicine listing is unavailable.' } });
      return res.json({ medicine: result.rows[0] });
    } catch (error) { return next(error); }
  });

  router.get('/pharmacies', validate({ query: pharmacyQuery }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Pharmacy search is unavailable.' } });
    const { q, city, area, hasMedicines, lat, lng, page, limit } = req.query;
    try {
      const result = await pool.query(
        `SELECT p.id, p.pharmacy_name AS name, p.city, p.address, u.phone_number AS "contactPhone",
                'VERIFIED'::text AS "approvalStatus",
                p.location_status AS "locationStatus",
                CASE WHEN p.location_status = 'APPROVED' THEN p.latitude END AS latitude,
                CASE WHEN p.location_status = 'APPROVED' THEN p.longitude END AS longitude,
                COUNT(m.id) FILTER (WHERE m.is_listed = TRUE AND m.stock_quantity > 0)::int AS "availableMedicineCount",
                CASE WHEN $5::double precision IS NOT NULL AND p.location_status = 'APPROVED'
                          AND p.latitude BETWEEN -90 AND 90 AND p.longitude BETWEEN -180 AND 180
                     THEN 6371 * 2 * ASIN(SQRT(
                       POWER(SIN(RADIANS(p.latitude - $5) / 2), 2) +
                       COS(RADIANS($5)) * COS(RADIANS(p.latitude)) *
                       POWER(SIN(RADIANS(p.longitude - $6) / 2), 2)))
                     ELSE NULL END AS "distanceKm",
                COUNT(*) OVER ()::int AS "totalCount"
           FROM pharmacy_profiles p
           JOIN users u ON u.id = p.user_id AND u.role = 'SELLER'
           LEFT JOIN medicines m ON m.pharmacy_id = p.id
          WHERE p.verification_status = 'VERIFIED'
            AND ($1 = '' OR p.pharmacy_name ILIKE '%' || $1 || '%')
            AND ($2 = '' OR p.city ILIKE '%' || $2 || '%')
            AND ($3 = '' OR p.address ILIKE '%' || $3 || '%')
          GROUP BY p.id, u.phone_number
         HAVING ($4::boolean IS NULL OR (COUNT(m.id) FILTER (WHERE m.is_listed = TRUE AND m.stock_quantity > 0) > 0) = $4)
          ORDER BY "distanceKm" ASC NULLS LAST, p.city, p.pharmacy_name
          LIMIT $7 OFFSET $8`,
        [q, city, area, hasMedicines === undefined ? null : hasMedicines === 'true', lat ?? null, lng ?? null, limit, (page - 1) * limit],
      );
      return res.json({ pharmacies: result.rows, totalCount: result.rows[0]?.totalCount ?? 0, page, pageSize: limit });
    } catch (error) { return next(error); }
  });

  router.get('/pharmacies/:pharmacyId', validate({ params: pharmacyIdParams, query: pharmacyDetailQuery }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Pharmacy details are unavailable.' } });
    try {
      const pharmacyResult = await pool.query(
        `SELECT p.id, p.pharmacy_name AS name, p.city, p.address, u.phone_number AS "contactPhone",
                'VERIFIED'::text AS "approvalStatus", p.location_status AS "locationStatus",
                CASE WHEN p.location_status = 'APPROVED' THEN p.latitude END AS latitude,
                CASE WHEN p.location_status = 'APPROVED' THEN p.longitude END AS longitude,
                COUNT(m.id) FILTER (WHERE m.is_listed = TRUE AND m.stock_quantity > 0)::int AS "availableMedicineCount"
           FROM pharmacy_profiles p JOIN users u ON u.id = p.user_id AND u.role = 'SELLER'
           LEFT JOIN medicines m ON m.pharmacy_id = p.id
          WHERE p.id = $1 AND p.verification_status = 'VERIFIED'
          GROUP BY p.id, u.phone_number`,
        [req.params.pharmacyId],
      );
      const pharmacy = pharmacyResult.rows[0];
      if (!pharmacy) return res.status(404).json({ error: { code: 'PHARMACY_NOT_FOUND', message: 'This verified pharmacy is unavailable.' } });
      const { q, inStock, page, limit } = req.query;
      const medicineResult = await pool.query(
        `SELECT m.id, m.name, m.generic_name AS "genericName", m.strength, m.dosage_form AS "dosageForm",
                m.category, m.price_pkr AS "pricePkr", m.stock_quantity AS "stockQuantity",
                m.prescription_status AS "prescriptionStatus", (m.prescription_status = 'REQUIRED') AS "prescriptionRequired",
                COUNT(*) OVER ()::int AS "totalCount"
           FROM medicines m
          WHERE m.pharmacy_id = $1 AND m.is_listed = TRUE
            AND ($2 = '' OR m.name ILIKE '%' || $2 || '%' OR COALESCE(m.generic_name, '') ILIKE '%' || $2 || '%')
            AND ($3::boolean IS NULL OR (m.stock_quantity > 0) = $3)
          ORDER BY m.name LIMIT $4 OFFSET $5`,
        [pharmacy.id, q, inStock === undefined ? null : inStock === 'true', limit, (page - 1) * limit],
      );
      return res.json({ pharmacy, medicines: medicineResult.rows, totalCount: medicineResult.rows[0]?.totalCount ?? 0, page, pageSize: limit });
    } catch (error) { return next(error); }
  });

  router.get('/addresses', async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Saved addresses are unavailable.' } });
    try {
      const result = await pool.query(`SELECT a.id, a.label, a.recipient_name AS "recipientName", a.phone, a.address_line AS "addressLine", a.city, a.is_default AS "isDefault" FROM customer_addresses a JOIN users u ON u.id = a.user_id WHERE u.id = $1 AND u.role = 'CUSTOMER' ORDER BY a.is_default DESC, a.created_at DESC`, [req.user.id]);
      return res.json({ addresses: result.rows });
    } catch (error) { return next(error); }
  });

  router.post('/addresses', validate({ body: addressBody }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Saved addresses are unavailable.' } });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const user = await client.query("SELECT id FROM users WHERE id = $1 AND role = 'CUSTOMER'", [req.user.id]);
      if (!user.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: { code: 'PROFILE_NOT_FOUND', message: 'Customer profile not found.' } }); }
      if (req.body.isDefault) await client.query('UPDATE customer_addresses SET is_default = FALSE WHERE user_id = $1', [user.rows[0].id]);
      const result = await client.query(`INSERT INTO customer_addresses (user_id, label, recipient_name, phone, address_line, city, is_default) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, label, recipient_name AS "recipientName", phone, address_line AS "addressLine", city, is_default AS "isDefault"`, [user.rows[0].id, req.body.label, req.body.recipientName, req.body.phone, req.body.addressLine, req.body.city, req.body.isDefault]);
      await client.query('COMMIT'); return res.status(201).json({ address: result.rows[0] });
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); return next(error); } finally { client.release(); }
  });

  router.patch('/addresses/:addressId', validate({ params: addressIdParams, body: addressBody }), async (req, res, next) => {
    const pool = poolFactory(); if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Saved addresses are unavailable.' } });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const user = await client.query("SELECT id FROM users WHERE id = $1 AND role = 'CUSTOMER'", [req.user.id]);
      if (!user.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: { code: 'PROFILE_NOT_FOUND', message: 'Customer profile not found.' } }); }
      if (req.body.isDefault) await client.query('UPDATE customer_addresses SET is_default = FALSE WHERE user_id = $1', [user.rows[0].id]);
      const b = req.body;
      const result = await client.query(`UPDATE customer_addresses SET label=$3, recipient_name=$4, phone=$5, address_line=$6, city=$7, is_default=$8, updated_at=NOW() WHERE id=$1 AND user_id=$2 RETURNING id, label, recipient_name AS "recipientName", phone, address_line AS "addressLine", city, is_default AS "isDefault"`, [req.params.addressId, user.rows[0].id, b.label, b.recipientName, b.phone, b.addressLine, b.city, b.isDefault]);
      if (!result.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: { code: 'ADDRESS_NOT_FOUND', message: 'Saved address not found.' } }); }
      await client.query('COMMIT'); return res.json({ address: result.rows[0] });
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); return next(error); } finally { client.release(); }
  });

  router.delete('/addresses/:addressId', validate({ params: addressIdParams }), async (req, res, next) => {
    const pool = poolFactory(); if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Saved addresses are unavailable.' } });
    try {
      const result = await pool.query(`DELETE FROM customer_addresses a USING users u WHERE a.id=$1 AND a.user_id=u.id AND u.id=$2 AND u.role='CUSTOMER' RETURNING a.id`, [req.params.addressId, req.user.id]);
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'ADDRESS_NOT_FOUND', message: 'Saved address not found.' } });
      return res.status(204).end();
    } catch (error) { return next(error); }
  });

  router.get('/orders', async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Order history is unavailable.' } });
    try {
      const result = await pool.query(
        `SELECT o.id, o.status, o.delivery_address AS "deliveryAddress", o.delivery_phone AS "deliveryPhone",
                o.delivery_notes AS "deliveryNotes", o.seller_delivery_provider AS "deliveryProvider",
                o.seller_tracking_reference AS "trackingReference", o.seller_delivery_notes AS "sellerDeliveryNotes",
                o.payment_preference AS "paymentPreference",
                o.request_total_pkr AS "requestTotalPkr", o.created_at AS "createdAt", o.updated_at AS "updatedAt",
                p.pharmacy_name AS "pharmacyName", p.city,
                COALESCE(json_agg(json_build_object('medicineId', oi.medicine_id, 'name', oi.medicine_name_snapshot,
                  'unitPricePkr', oi.unit_price_pkr, 'quantity', oi.quantity)) FILTER (WHERE oi.id IS NOT NULL), '[]') AS items
           FROM orders o
           JOIN users u ON u.id = o.customer_user_id AND u.id = $1
           JOIN pharmacy_profiles p ON p.id = o.pharmacy_id
           LEFT JOIN order_items oi ON oi.order_id = o.id
          GROUP BY o.id, p.pharmacy_name, p.city
          ORDER BY o.created_at DESC LIMIT 100`,
        [req.user.id],
      );
      return res.json({ orders: result.rows });
    } catch (error) { return next(error); }
  });

  router.post('/orders', validate({ body: orderBody }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Order requests are unavailable.' } });
    const body = req.body;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const customer = await client.query("SELECT id FROM users WHERE id = $1 AND role = 'CUSTOMER' LIMIT 1", [req.user.id]);
      const pharmacy = await client.query("SELECT p.id, p.user_id FROM pharmacy_profiles p WHERE p.id = $1 AND p.verification_status = 'VERIFIED' FOR SHARE", [body.pharmacyId]);
      if (!customer.rows[0] || !pharmacy.rows[0]) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: { code: 'PHARMACY_NOT_AVAILABLE', message: 'This verified pharmacy is not available for an order request.' } });
      }
      const selected = [];
      for (const item of body.items) {
        const medicine = await client.query(
          'SELECT id, name, price_pkr, stock_quantity FROM medicines WHERE id = $1 AND pharmacy_id = $2 AND is_listed = TRUE FOR SHARE',
          [item.medicineId, body.pharmacyId],
        );
        if (!medicine.rows[0] || medicine.rows[0].stock_quantity < item.quantity) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: { code: 'MEDICINE_UNAVAILABLE', message: 'A requested medicine or quantity is no longer available.' } });
        }
        selected.push({ ...medicine.rows[0], quantity: item.quantity });
      }
      const requestTotal = selected.reduce((sum, item) => sum + Number(item.price_pkr) * item.quantity, 0);
      const created = await client.query(
        `INSERT INTO orders (customer_user_id, pharmacy_id, delivery_address, delivery_phone, delivery_notes, request_total_pkr, payment_preference)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, status, created_at AS "createdAt", payment_preference AS "paymentPreference"`,
        [customer.rows[0].id, body.pharmacyId, body.deliveryAddress, body.deliveryPhone, body.deliveryNotes || null, requestTotal, body.paymentPreference],
      );
      for (const item of selected) {
        await client.query(
          `INSERT INTO order_items (order_id, medicine_id, medicine_name_snapshot, unit_price_pkr, quantity)
           VALUES ($1, $2, $3, $4, $5)`,
          [created.rows[0].id, item.id, item.name, item.price_pkr, item.quantity],
        );
      }
      await client.query(
        `INSERT INTO notifications (user_id, notification_type, title, message, related_order_id)
         VALUES ($1, 'ORDER_REQUEST', 'New order request', $2, $3)`,
        [pharmacy.rows[0].user_id, `A customer submitted order request #${created.rows[0].id}.`, created.rows[0].id],
      );
      await client.query('COMMIT');
      return res.status(201).json({ order: created.rows[0], message: 'Order request submitted. No payment was taken.' });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      return next(error);
    } finally { client.release(); }
  });

  router.patch('/orders/:orderId/cancel', validate({ params: orderIdParams }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Order updates are unavailable.' } });
    try {
      const result = await pool.query(
        `UPDATE orders o SET status = 'CANCELLED', updated_at = NOW()
          FROM users u
         WHERE o.id = $1 AND o.customer_user_id = u.id AND u.id = $2 AND o.status = 'REQUESTED'
         RETURNING o.id, o.status`,
        [req.params.orderId, req.user.id],
      );
      if (!result.rows[0]) return res.status(409).json({ error: { code: 'ORDER_CANNOT_BE_CANCELLED', message: 'Only a pending order request can be cancelled.' } });
      return res.json({ order: result.rows[0] });
    } catch (error) { return next(error); }
  });

  router.get('/notifications', async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Notifications are unavailable.' } });
    try {
      const result = await pool.query(
        `SELECT n.id, n.notification_type AS type, n.title, n.message, n.related_order_id AS "orderId",
                n.read_at AS "readAt", n.created_at AS "createdAt"
           FROM notifications n JOIN users u ON u.id = n.user_id
          WHERE u.id = $1 ORDER BY n.created_at DESC LIMIT 100`,
        [req.user.id],
      );
      return res.json({ notifications: result.rows });
    } catch (error) { return next(error); }
  });

  router.patch('/notifications/:notificationId/read', validate({ params: notificationIdParams }), async (req, res, next) => {
    const pool = poolFactory();
    if (!pool) return res.status(503).json({ error: { code: 'DATABASE_NOT_CONFIGURED', message: 'Notifications are unavailable.' } });
    try {
      const result = await pool.query(
        `UPDATE notifications n SET read_at = COALESCE(read_at, NOW())
          FROM users u WHERE n.id = $1 AND n.user_id = u.id AND u.id = $2
          RETURNING n.id, n.read_at AS "readAt"`,
        [req.params.notificationId, req.user.id],
      );
      if (!result.rows[0]) return res.status(404).json({ error: { code: 'NOTIFICATION_NOT_FOUND', message: 'Notification not found.' } });
      return res.json({ notification: result.rows[0] });
    } catch (error) { return next(error); }
  });

  return router;
}

export const customerRouter = createCustomerRouter();

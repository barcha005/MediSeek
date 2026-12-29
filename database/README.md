# Database

MediSeek uses Neon PostgreSQL through the server's `pg` pool. Migrations are additive and must be applied in order:

1. `migrations/001_auth_profiles.sql` creates the `users` and `pharmacy_profiles` tables.
2. `migrations/002_customer_seller_dashboards.sql` adds medicine listings, non-payment order requests and items, and user notifications.
3. `migrations/003_customer_marketplace.sql` adds customer saved addresses, medicine prescription flags, seller-entered pharmacy coordinates with admin approval state, and order payment preference. It is additive and preserves existing records.
4. `migrations/004_medicine_prescription_status.sql` adds an `UNKNOWN`/`REQUIRED`/`NOT_REQUIRED` classification. Existing listings remain `UNKNOWN` because their prescription status was not present in the previous schema.
5. `migrations/005_admin_pharmacy_review.sql` adds nullable pharmacy review reason, review time, and reviewing administrator references. It preserves existing pharmacy records and statuses.
6. `migrations/006_custom_auth_sessions.sql` preserves existing user IDs and roles, renames the old external identity column as legacy metadata, adds Argon2id password/account status fields, and creates PostgreSQL-backed sessions and single-use password setup tokens.

Migrations 003 and 004 were applied to the configured Neon database for this workspace and their new columns/table were verified. Migration 005 was applied to support pharmacy approval and rejection reasons. These migrations do not reset or remove existing data. Orders record customer requests and seller fulfillment updates only; they do not represent a charge or successful payment. Keep SQL data access on the server and use parameterized queries.

Migration 006 has not been applied to the live database. Existing accounts have no recoverable local password hashes and remain `PASSWORD_SETUP_REQUIRED` until each owner completes the one-time password setup email. Configure SMTP and verify the existing Super Admin recovery address before applying it to production.

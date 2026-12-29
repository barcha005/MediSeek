-- Additive Phase 5 customer marketplace fields. Existing records are preserved.
ALTER TABLE medicines
  ADD COLUMN IF NOT EXISTS prescription_required BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE pharmacy_profiles
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_status TEXT NOT NULL DEFAULT 'PENDING';

DO $$ BEGIN
  ALTER TABLE pharmacy_profiles ADD CONSTRAINT pharmacy_location_status_check
    CHECK (location_status IN ('PENDING', 'APPROVED', 'REJECTED'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE pharmacy_profiles ADD CONSTRAINT pharmacy_coordinates_pair_check
    CHECK ((latitude IS NULL AND longitude IS NULL) OR
      (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS customer_addresses (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  label TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address_line TEXT NOT NULL,
  city TEXT NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS customer_addresses_user_idx ON customer_addresses (user_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS customer_addresses_one_default_idx ON customer_addresses (user_id) WHERE is_default;

ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS payment_preference TEXT NOT NULL DEFAULT 'CASH_ON_DELIVERY';
DO $$ BEGIN
  ALTER TABLE orders ADD CONSTRAINT orders_payment_preference_check
    CHECK (payment_preference IN ('CASH_ON_DELIVERY', 'CONTACT_BEFORE_DELIVERY'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

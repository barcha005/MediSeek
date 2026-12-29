-- Phase 4 customer and seller dashboards.
-- Additive only: preserves all users and pharmacy profiles from migration 001.
-- Orders here are non-payment order requests; this schema does not represent a paid transaction.

CREATE TABLE IF NOT EXISTS medicines (
  id BIGSERIAL PRIMARY KEY,
  pharmacy_id BIGINT NOT NULL REFERENCES pharmacy_profiles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  generic_name TEXT,
  strength TEXT,
  dosage_form TEXT,
  category TEXT NOT NULL DEFAULT 'Other',
  price_pkr NUMERIC(12, 2) NOT NULL CHECK (price_pkr >= 0),
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  is_listed BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS medicines_pharmacy_listed_idx
  ON medicines (pharmacy_id, is_listed);
CREATE INDEX IF NOT EXISTS medicines_name_search_idx
  ON medicines (LOWER(name));

CREATE TABLE IF NOT EXISTS orders (
  id BIGSERIAL PRIMARY KEY,
  customer_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  pharmacy_id BIGINT NOT NULL REFERENCES pharmacy_profiles(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'ACCEPTED', 'REJECTED', 'PREPARING', 'READY', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')),
  delivery_address TEXT NOT NULL,
  delivery_phone TEXT NOT NULL,
  delivery_notes TEXT,
  seller_delivery_provider TEXT,
  seller_tracking_reference TEXT,
  seller_delivery_notes TEXT,
  request_total_pkr NUMERIC(14, 2) NOT NULL CHECK (request_total_pkr >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS orders_customer_created_idx
  ON orders (customer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_pharmacy_status_created_idx
  ON orders (pharmacy_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
  medicine_id BIGINT NOT NULL REFERENCES medicines(id) ON DELETE RESTRICT,
  medicine_name_snapshot TEXT NOT NULL,
  unit_price_pkr NUMERIC(12, 2) NOT NULL CHECK (unit_price_pkr >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  notification_type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  related_order_id BIGINT REFERENCES orders(id) ON DELETE RESTRICT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS notifications_user_created_idx
  ON notifications (user_id, created_at DESC);

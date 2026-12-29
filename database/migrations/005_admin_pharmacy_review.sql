-- Additive pharmacy review metadata for administrator decisions.
ALTER TABLE pharmacy_profiles
  ADD COLUMN IF NOT EXISTS review_reason TEXT,
  ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS reviewed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS pharmacy_profiles_reviewed_at_idx
  ON pharmacy_profiles (reviewed_at DESC);

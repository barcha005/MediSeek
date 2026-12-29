-- Existing Phase 4 listings had no prescription classification; preserve that uncertainty.
ALTER TABLE medicines
  ADD COLUMN IF NOT EXISTS prescription_status TEXT NOT NULL DEFAULT 'UNKNOWN';

DO $$ BEGIN
  ALTER TABLE medicines ADD CONSTRAINT medicines_prescription_status_check
    CHECK (prescription_status IN ('UNKNOWN', 'REQUIRED', 'NOT_REQUIRED'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

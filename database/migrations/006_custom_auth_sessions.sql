-- Custom authentication is additive and preserves every existing user ID,
-- account role, pharmacy, order, medicine, and user relationship.
-- Existing external identity values are retained as legacy metadata only.
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'users'
       AND column_name = 'firebase_uid'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema()
       AND table_name = 'users'
       AND column_name = 'legacy_auth_subject'
  ) THEN
    ALTER TABLE users RENAME COLUMN firebase_uid TO legacy_auth_subject;
  END IF;
END $$;

ALTER TABLE users ALTER COLUMN legacy_auth_subject DROP NOT NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'users'::regclass AND conname = 'users_firebase_uid_key')
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'users'::regclass AND conname = 'users_legacy_auth_subject_key') THEN
    ALTER TABLE users RENAME CONSTRAINT users_firebase_uid_key TO users_legacy_auth_subject_key;
  END IF;
END $$;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_hash TEXT,
  ADD COLUMN IF NOT EXISTS account_status TEXT NOT NULL DEFAULT 'PASSWORD_SETUP_REQUIRED';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'users'::regclass AND conname = 'users_account_status_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_account_status_check
      CHECK (account_status IN ('ACTIVE', 'PASSWORD_SETUP_REQUIRED', 'DISABLED'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'users'::regclass AND conname = 'users_active_password_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_active_password_check
      CHECK (account_status <> 'ACTIVE' OR password_hash IS NOT NULL);
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS user_sessions (
  sid VARCHAR NOT NULL PRIMARY KEY,
  sess JSON NOT NULL,
  expire TIMESTAMP(6) NOT NULL
);

CREATE INDEX IF NOT EXISTS user_sessions_expire_idx ON user_sessions (expire);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (used_at IS NULL OR used_at >= created_at)
);

CREATE INDEX IF NOT EXISTS password_reset_tokens_user_pending_idx
  ON password_reset_tokens (user_id, expires_at)
  WHERE used_at IS NULL;

COMMIT;

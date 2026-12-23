-- V12: Firebase Auth + Account Security (email verification, login method, nullable password_hash)

ALTER TABLE user_account
    ADD COLUMN IF NOT EXISTS firebase_uid VARCHAR(128) UNIQUE,
    ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS login_method VARCHAR(24) NOT NULL DEFAULT 'LEGACY_PASSWORD';

ALTER TABLE user_account
    ALTER COLUMN password_hash DROP NOT NULL;

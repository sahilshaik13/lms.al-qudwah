-- Run in Supabase SQL Editor to enable FastAPI JWT auth
-- Adds password column to existing users table

ALTER TABLE users
ADD COLUMN IF NOT EXISTS hashed_password TEXT;

-- Optional: remove Supabase auth FK if you no longer use auth.users
-- ALTER TABLE users DROP CONSTRAINT IF EXISTS users_id_fkey;

COMMENT ON COLUMN users.hashed_password IS 'bcrypt hash for FastAPI login';

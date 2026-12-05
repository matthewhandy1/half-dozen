// One-off database setup: creates/updates tables. Run after schema changes:
//   npx tsx --env-file=.env.local scripts/db-setup.ts
// (The app no longer runs this on every server start, so the database can sleep.)
import { db } from "@vercel/postgres";

async function main() {
  if (!process.env.POSTGRES_URL) throw new Error("POSTGRES_URL not set");
  console.log("Setting up database tables...");
  
  // Users table
  await db.sql`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT,
      google_id TEXT UNIQUE,
      name TEXT,
      avatar TEXT,
      is_premium BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `;

  // Migration for is_premium
  await db.sql`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='users' AND column_name='is_premium') THEN
        ALTER TABLE users ADD COLUMN is_premium BOOLEAN DEFAULT FALSE;
      END IF;
    END $$
  `;

  // One account per email, whatever the capitals (emails are stored lowercase since 2026-12-04)
  await db.sql`CREATE UNIQUE INDEX IF NOT EXISTS "IDX_users_email_lower" ON users (lower(email))`;

  // Supporter access (Ko-fi). founder = lifetime full access (accounts made before
  // MEMBERSHIP_LAUNCH count automatically; this column is for granting it by hand).
  await db.sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS founder BOOLEAN NOT NULL DEFAULT FALSE`;
  await db.sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS wrapped_opt_out BOOLEAN NOT NULL DEFAULT FALSE`;
  await db.sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS kofi_email TEXT`;
  await db.sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS kofi_pending_email TEXT`;
  await db.sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS kofi_pending_code TEXT`;
  await db.sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS kofi_pending_expires TIMESTAMPTZ`;
  await db.sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS kofi_pending_tries INTEGER NOT NULL DEFAULT 0`;
  await db.sql`
    CREATE TABLE IF NOT EXISTS supporters (
      email TEXT PRIMARY KEY,
      tier TEXT,
      last_payment_at TIMESTAMPTZ NOT NULL,
      active_until TIMESTAMPTZ NOT NULL
    )`;
  await db.sql`
    CREATE TABLE IF NOT EXISTS kofi_payments (
      id SERIAL PRIMARY KEY,
      transaction_id TEXT UNIQUE,
      email TEXT,
      type TEXT,
      tier TEXT,
      amount TEXT,
      currency TEXT,
      is_membership BOOLEAN NOT NULL DEFAULT FALSE,
      paid_at TIMESTAMPTZ NOT NULL,
      received_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`;

  // Sync data table
  await db.sql`
    CREATE TABLE IF NOT EXISTS sync_data (
      sync_id TEXT PRIMARY KEY,
      user_id INTEGER REFERENCES users(id),
      data JSONB NOT NULL,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `;

  // Migration
  await db.sql`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='sync_data' AND column_name='user_id') THEN
        ALTER TABLE sync_data ADD COLUMN user_id INTEGER REFERENCES users(id);
      END IF;
    END $$
  `;

  // Session table
  await db.sql`
    CREATE TABLE IF NOT EXISTS "session" (
      "sid" varchar NOT NULL COLLATE "default",
      "sess" json NOT NULL,
      "expire" timestamp(6) NOT NULL
    ) WITH (OIDS=FALSE)
  `;
  
  await db.sql`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'session_pkey') THEN
        ALTER TABLE "session" ADD CONSTRAINT "session_pkey" PRIMARY KEY ("sid") NOT DEFERRABLE INITIALLY IMMEDIATE;
      END IF;
    END $$
  `;
  
  await db.sql`
    CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire")
  `;

  // One saved record per account; version guards against stale overwrites
  await db.sql`
    CREATE TABLE IF NOT EXISTS user_data (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      data JSONB NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `;

  // Short share links: server-made random id, never edited after creation
  await db.sql`
    CREATE TABLE IF NOT EXISTS shared_items (
      id TEXT PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      name TEXT,
      data JSONB NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `;
  await db.sql`CREATE INDEX IF NOT EXISTS "IDX_shared_items_user" ON shared_items (user_id)`;

  // Shared Nuzlocke runs (/r/<id>): updated by whoever holds the token (only its hash is kept)
  await db.sql`
    CREATE TABLE IF NOT EXISTS run_shares (
      id TEXT PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      data JSONB NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `;
  await db.sql`CREATE INDEX IF NOT EXISTS "IDX_run_shares_user" ON run_shares (user_id)`;

  // Soul Link: two accounts' Nuzlocke runs; each side keeps its latest copy here
  await db.sql`
    CREATE TABLE IF NOT EXISTS soul_links (
      id TEXT PRIMARY KEY,
      invite_code TEXT UNIQUE,
      host_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      guest_user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      host_data JSONB NOT NULL,
      guest_data JSONB,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      host_updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
      guest_updated_at TIMESTAMP WITH TIME ZONE
    )
  `;
  await db.sql`CREATE INDEX IF NOT EXISTS "IDX_soul_links_host" ON soul_links (host_user_id)`;
  await db.sql`CREATE INDEX IF NOT EXISTS "IDX_soul_links_guest" ON soul_links (guest_user_id)`;

  // Half Dozen Wrapped: yearly counts per account (no event log)
  await db.sql`
    CREATE TABLE IF NOT EXISTS wrapped_stats (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      metric TEXT NOT NULL,
      key TEXT NOT NULL DEFAULT '',
      count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, year, metric, key)
    )
  `;

  // Password reset links: only a hash of the token is stored; one use, short expiry
  await db.sql`
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
      used_at TIMESTAMP WITH TIME ZONE,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
    )
  `;
  await db.sql`CREATE INDEX IF NOT EXISTS "IDX_password_resets_user" ON password_resets (user_id)`;

  // Copy each account's latest old-style sync record across. Rows still at
  // version 1 (never saved by the new system) take newer old-style saves.
  await db.sql`
    INSERT INTO user_data (user_id, data, version, updated_at)
    SELECT DISTINCT ON (user_id) user_id, data, 1, updated_at
    FROM sync_data
    WHERE user_id IS NOT NULL AND user_id IN (SELECT id FROM users)
    ORDER BY user_id, updated_at DESC
    ON CONFLICT (user_id) DO UPDATE
      SET data = EXCLUDED.data, updated_at = EXCLUDED.updated_at
      WHERE user_data.version = 1 AND EXCLUDED.updated_at > user_data.updated_at
  `;

  console.log("Database setup complete.");
}

main().then(() => process.exit(0)).catch((err) => {
  console.error("Database setup failed:", err);
  process.exit(1);
});

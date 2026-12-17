BEGIN;

-- Fire Counsel uses the existing Neon database. The single JSONB document is
-- the canonical persisted AppDatabase, so all application collections (and
-- especially exams, marking jobs/reports, and document metadata) commit in the
-- same PostgreSQL transaction. Uploaded originals remain on Render's mounted
-- .data disk; the database stores their metadata and storage paths.
CREATE SCHEMA IF NOT EXISTS fire_counsel;

CREATE TABLE IF NOT EXISTS fire_counsel.app_state (
  id text PRIMARY KEY CHECK (id = 'fire-counsel'),
  revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fire_counsel.schema_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT NOW()
);
INSERT INTO fire_counsel.schema_migrations (name)
VALUES ('001_exammark_neon')
ON CONFLICT (name) DO NOTHING;

COMMIT;

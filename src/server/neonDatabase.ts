import { Pool, type Pool as PgPool } from 'pg';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

export interface NeonQueryable {
  query<T = Record<string, unknown>>(text: string, values?: unknown[]): Promise<{
    rows: T[];
    rowCount: number | null;
  }>;
}

export interface StoredAppDatabase<T> {
  initialize(seed: T, legacyData?: T | (() => T | undefined)): Promise<T>;
  save(snapshot: T): Promise<void>;
  ping(): Promise<void>;
}

const MIGRATION_PATH = fileURLToPath(new URL('../../migrations/001_exammark_neon.sql', import.meta.url));
const STATE_ID = 'fire-counsel';
let pool: PgPool | undefined;
let poolUrl: string | undefined;

/** Normalize the common forms copied from Render/Neon dashboards without logging the value. */
export function normalizeDatabaseUrl(raw: string | undefined): string {
  let value = String(raw ?? '').trim();
  value = value.replace(/^(?:export\s+)?DATABASE_URL\s*=\s*/i, '').trim();
  value = value.replace(/^psql\s+/i, '').trim();
  while (/^(['"`]).*\1$/s.test(value)) value = value.slice(1, -1).trim();
  return value;
}

function validateDatabaseUrl(raw: string): string {
  const value = normalizeDatabaseUrl(raw);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL must use the PostgreSQL protocol.');
  }
  if (!url.hostname || !url.pathname || url.pathname === '/') {
    throw new Error('DATABASE_URL must include a database name and host.');
  }
  try {
    if (/^\*+$/.test(decodeURIComponent(url.password || ''))) {
      throw new Error('DATABASE_URL contains a masked password.');
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('masked password')) throw error;
    throw new Error('DATABASE_URL contains an invalid password encoding.');
  }
  // Do not let a copied sslmode=disable or sslmode=require weaken certificate
  // and hostname verification for the production Neon connection.
  url.searchParams.set('sslmode', 'verify-full');
  return url.toString();
}

export function databaseErrorCode(error: unknown): string {
  const candidate = error && typeof error === 'object' && 'code' in error
    ? String((error as { code?: unknown }).code ?? '')
    : '';
  const message = error instanceof Error ? error.message : '';
  if (/DATABASE_URL (?:is not configured|is required)/i.test(message)) return 'database_url_missing';
  if (/valid PostgreSQL URL|PostgreSQL protocol|database name and host|masked password|password encoding/i.test(message)) {
    return 'invalid_database_url';
  }
  if (candidate === '28P01' || candidate === '28000') return 'database_auth_failed';
  if (candidate === '3D000') return 'database_not_found';
  if (candidate === 'ENOTFOUND' || candidate === 'EAI_AGAIN') return 'database_host_not_found';
  if (candidate === 'ECONNREFUSED') return 'database_connection_refused';
  if (candidate === 'ETIMEDOUT' || /timeout/i.test(message)) return 'database_timeout';
  if (/certificate|self[- ]signed|SSL|TLS/i.test(message)) return 'database_tls_error';
  return candidate && /^[A-Z0-9_]+$/.test(candidate) ? candidate.toLowerCase() : 'database_connection_failed';
}

export function isDatabaseConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(normalizeDatabaseUrl(env.DATABASE_URL));
}

export function getNeonPool(env: NodeJS.ProcessEnv = process.env): PgPool {
  const raw = normalizeDatabaseUrl(env.DATABASE_URL);
  if (!raw) throw new Error('DATABASE_URL is not configured.');
  const connectionString = validateDatabaseUrl(raw);
  if (pool && poolUrl !== connectionString) {
    throw new Error('DATABASE_URL changed after the Neon pool was initialized.');
  }
  if (!pool) {
    pool = new Pool({
      connectionString,
      // Require certificate and hostname validation; do not fall back to plaintext.
      ssl: { rejectUnauthorized: true },
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: 'fire-counsel-social',
    });
    poolUrl = connectionString;
    pool.on('error', (error) => {
      console.error('Unexpected Fire Counsel Neon pool error:', databaseErrorCode(error));
    });
  }
  return pool;
}

export async function closeNeonPool(): Promise<void> {
  const current = pool;
  pool = undefined;
  poolUrl = undefined;
  if (current) await current.end();
}

export function createNeonAppDatabaseStore<T>(
  queryable: NeonQueryable,
  options: { migrationSql?: string } = {},
): StoredAppDatabase<T> {
  let migrationPromise: Promise<void> | undefined;
  let writeTail: Promise<void> = Promise.resolve();

  const migrate = async () => {
    if (!migrationPromise) {
      migrationPromise = (async () => {
        const sql = options.migrationSql ?? await readFile(MIGRATION_PATH, 'utf8');
        await queryable.query(sql);
      })().catch((error) => {
        migrationPromise = undefined;
        throw error;
      });
    }
    await migrationPromise;
  };

  const readStoredState = async (): Promise<T | undefined> => {
    const result = await queryable.query<{ payload: T }>(
      'SELECT payload FROM fire_counsel.app_state WHERE id = $1',
      [STATE_ID],
    );
    return result.rows[0]?.payload;
  };

  const save = (snapshot: T): Promise<void> => {
    // Serialize at call time so later in-memory mutations cannot alter the queued write.
    const payload = JSON.stringify(snapshot);
    const operation = writeTail.then(async () => {
      await migrate();
      await queryable.query(
        `INSERT INTO fire_counsel.app_state (id, revision, payload, updated_at)
         VALUES ($1, 1, $2::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE
         SET revision = fire_counsel.app_state.revision + 1,
             payload = EXCLUDED.payload,
             updated_at = NOW()`,
        [STATE_ID, payload],
      );
    });
    writeTail = operation.then(() => undefined, () => undefined);
    return operation;
  };

  return {
    async initialize(seed, legacyData) {
      await migrate();
      const existing = await readStoredState();
      if (existing !== undefined) return existing;

      // Only consult the previous disk snapshot if Neon has no canonical state.
      const legacy = typeof legacyData === 'function'
        ? (legacyData as () => T | undefined)()
        : legacyData;
      const initial = legacy ?? seed;
      const inserted = await queryable.query<{ payload: T }>(
        `INSERT INTO fire_counsel.app_state (id, revision, payload, updated_at)
         VALUES ($1, 1, $2::jsonb, NOW())
         ON CONFLICT (id) DO NOTHING
         RETURNING payload`,
        [STATE_ID, JSON.stringify(initial)],
      );
      if (inserted.rows[0]) return inserted.rows[0].payload;

      // Another app instance may have won the one-time bootstrap race.
      const winner = await readStoredState();
      if (winner !== undefined) return winner;
      throw new Error('Neon app state could not be initialized.');
    },
    save,
    async ping() {
      await queryable.query('SELECT 1');
    },
  };
}

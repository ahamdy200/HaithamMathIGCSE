import { Pool } from 'pg';
import { attachDatabasePool } from '@neon/functions';

let pool: Pool | null = null;
let pgReady = false;
let pgLastError: string | null = null;
let pgLastSavedAt: string | null = null;
let pgLastSyncedUpdatedAtMs = 0;
let lastSyncCheckMs = 0;

let pendingStateSnapshot: any = null;
let writeInFlight: Promise<void> | null = null;

function getPostgresUrl(): string {
  if (process.env.NODE_ENV === 'test' || process.env.npm_lifecycle_event === 'test') {
    return '';
  }
  return String(process.env.NETLIFY_DB_URL || process.env.DATABASE_URL || '').trim();
}

export function isPostgresConfigured(): boolean {
  const url = getPostgresUrl();
  return Boolean(url && (url.startsWith('postgres://') || url.startsWith('postgresql://')));
}

/**
 * PostgreSQL JSONB rejects NUL (\u0000) and lone UTF-16 surrogates with
 * "unsupported Unicode escape sequence". Sanitize string values before serializing.
 */
function serializeJsonForPostgres(value: unknown): string {
  return JSON.stringify(value, (_key, val) => {
    if (typeof val !== 'string') return val;
    const cleaned = val.includes('\u0000') ? val.replace(/\u0000/g, '') : val;
    return typeof (cleaned as any).toWellFormed === 'function'
      ? (cleaned as any).toWellFormed()
      : cleaned.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD');
  });
}

function getPool(): Pool | null {
  if (!isPostgresConfigured()) return null;
  if (!pool) {
    const connectionString = getPostgresUrl();
    const isLocal =
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1') ||
      connectionString.includes('.railway.internal');
    pool = new Pool({
      connectionString,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ...(isLocal ? {} : { ssl: { rejectUnauthorized: false } }),
    });
    attachDatabasePool(pool);
    pool.on('error', (err) => {
      pgLastError = err?.message || 'Postgres pool error';
      console.warn('[Postgres Pool Error]', pgLastError);
    });
  }
  return pool;
}

/**
 * Initialize PostgreSQL schema and hydrate initial PortalState.
 * If Postgres has no snapshot yet, seeds automatically from existing portal-state.json so zero data is lost.
 */
export async function initPostgresStateStore<T>(
  loadLocalJsonState: () => T
): Promise<T | null> {
  const db = getPool();
  if (!db) return null;

  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS portal_app_state (
        key TEXT PRIMARY KEY,
        state JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await db.query(`
      CREATE TABLE IF NOT EXISTS portal_files (
        key TEXT PRIMARY KEY,
        data BYTEA NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existing = await db.query<{ state: T; updated_at: Date }>(
      'SELECT state, updated_at FROM portal_app_state WHERE key = $1 LIMIT 1',
      ['primary']
    );

    if (existing.rows.length > 0 && existing.rows[0]?.state) {
      pgReady = true;
      pgLastError = null;
      pgLastSavedAt = existing.rows[0].updated_at
        ? new Date(existing.rows[0].updated_at).toISOString()
        : new Date().toISOString();
      console.log(`[Postgres] Hydrated portal state (last updated ${pgLastSavedAt})`);
      return existing.rows[0].state;
    }

    // First-time boot on Postgres: migrate existing JSON state automatically
    const localSeed = loadLocalJsonState();
    await db.query(
      `INSERT INTO portal_app_state (key, state, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()`,
      ['primary', serializeJsonForPostgres(localSeed)]
    );
    pgReady = true;
    pgLastError = null;
    pgLastSavedAt = new Date().toISOString();
    console.log('[Postgres] Migrated initial portal-state.json snapshot into PostgreSQL.');
    return localSeed;
  } catch (err: any) {
    pgReady = false;
    pgLastError = err?.message || 'Failed to initialize PostgreSQL state store';
    console.error('[Postgres Init Warning]', pgLastError);
    return null;
  }
}

/**
 * Coalesced, serialized async persistence to PostgreSQL.
 * Rapid bursts (e.g. 100 simultaneous submissions) coalesce to the latest snapshot without blocking Node's event loop.
 */
export function enqueuePostgresStateSave(state: unknown): void {
  if (!isPostgresConfigured()) return;
  pendingStateSnapshot = state;
  if (writeInFlight) return;

  writeInFlight = (async () => {
    const db = getPool();
    if (!db) return;
    while (pendingStateSnapshot !== null) {
      const snapshot = pendingStateSnapshot;
      pendingStateSnapshot = null;
      try {
        await db.query(
          `INSERT INTO portal_app_state (key, state, updated_at)
           VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (key) DO UPDATE SET state = EXCLUDED.state, updated_at = NOW()`,
          ['primary', serializeJsonForPostgres(snapshot)]
        );
        pgReady = true;
        pgLastError = null;
        pgLastSavedAt = new Date().toISOString();
        pgLastSyncedUpdatedAtMs = Date.now();
      } catch (err: any) {
        pgLastError = err?.message || 'Postgres write failed';
        console.warn('[Postgres Save Warning]', pgLastError);
      }
    }
  })().finally(() => {
    writeInFlight = null;
    if (pendingStateSnapshot !== null) {
      enqueuePostgresStateSave(pendingStateSnapshot);
    }
  });
}

export async function flushPostgresWrites(): Promise<void> {
  if (writeInFlight) {
    await writeInFlight;
  }
}

export function getPostgresStatus() {
  return {
    configured: isPostgresConfigured(),
    ready: pgReady,
    lastSavedAt: pgLastSavedAt,
    lastError: pgLastError,
  };
}

let filesTableEnsured = false;

async function ensurePortalFilesTable(db: Pool): Promise<void> {
  if (filesTableEnsured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS portal_files (
      key TEXT PRIMARY KEY,
      data BYTEA NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  filesTableEnsured = true;
}

export async function savePostgresFile(key: string, data: Buffer): Promise<boolean> {
  const db = getPool();
  if (!db || !key) return false;
  try {
    await ensurePortalFilesTable(db);
    await db.query(
      `INSERT INTO portal_files (key, data, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`,
      [key, data]
    );
    return true;
  } catch (err: any) {
    console.warn(`[Postgres File Save Warning] ${key}:`, err?.message || err);
    return false;
  }
}

export async function loadPostgresFile(key: string): Promise<Buffer | null> {
  const db = getPool();
  if (!db || !key) return null;
  try {
    await ensurePortalFilesTable(db);
    const res = await db.query<{ data: Buffer }>(
      'SELECT data FROM portal_files WHERE key = $1 LIMIT 1',
      [key]
    );
    const row = res.rows[0];
    if (!row?.data) return null;
    return Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
  } catch (err: any) {
    console.warn(`[Postgres File Load Warning] ${key}:`, err?.message || err);
    return null;
  }
}

export async function deletePostgresFile(key: string): Promise<void> {
  const db = getPool();
  if (!db || !key) return;
  try {
    await ensurePortalFilesTable(db);
    await db.query('DELETE FROM portal_files WHERE key = $1', [key]);
  } catch {
    // ignore delete errors
  }
}

export async function refreshPostgresStateIfNewer<T>(): Promise<T | null> {
  if (!isPostgresConfigured() || writeInFlight || pendingStateSnapshot !== null) return null;
  const now = Date.now();
  if (now - lastSyncCheckMs < 5000) return null;
  lastSyncCheckMs = now;
  const db = getPool();
  if (!db) return null;
  try {
    const meta = await db.query<{ updated_at: Date }>(
      'SELECT updated_at FROM portal_app_state WHERE key = $1 LIMIT 1',
      ['primary']
    );
    const updatedMs = meta.rows[0]?.updated_at ? new Date(meta.rows[0].updated_at).getTime() : 0;
    if (!updatedMs || updatedMs <= pgLastSyncedUpdatedAtMs) return null;
    const rowRes = await db.query<{ state: T; updated_at: Date }>(
      'SELECT state, updated_at FROM portal_app_state WHERE key = $1 LIMIT 1',
      ['primary']
    );
    const row = rowRes.rows[0];
    if (!row?.state) return null;
    pgLastSyncedUpdatedAtMs = new Date(row.updated_at).getTime();
    return row.state;
  } catch {
    return null;
  }
}

let rateTableEnsured = false;

export async function checkPostgresRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): Promise<{ allowed: true } | { allowed: false; waitSec: number } | null> {
  const db = getPool();
  if (!db || !key) return null;
  try {
    if (!rateTableEnsured) {
      await db.query(`
        CREATE TABLE IF NOT EXISTS portal_rate_limits (
          key TEXT PRIMARY KEY,
          count INT NOT NULL,
          reset_at TIMESTAMPTZ NOT NULL
        );
      `);
      rateTableEnsured = true;
    }
    const res = await db.query<{ count: number; reset_at: Date }>(
      `INSERT INTO portal_rate_limits (key, count, reset_at)
       VALUES ($1, 1, NOW() + ($2 || ' milliseconds')::interval)
       ON CONFLICT (key) DO UPDATE SET
         count = CASE WHEN portal_rate_limits.reset_at <= NOW() THEN 1 ELSE portal_rate_limits.count + 1 END,
         reset_at = CASE WHEN portal_rate_limits.reset_at <= NOW() THEN NOW() + ($2 || ' milliseconds')::interval ELSE portal_rate_limits.reset_at END
       RETURNING count, reset_at`,
      [key, String(windowMs)]
    );
    const row = res.rows[0];
    if (row && row.count > maxAttempts) {
      const waitSec = Math.max(1, Math.ceil((new Date(row.reset_at).getTime() - Date.now()) / 1000));
      return { allowed: false, waitSec };
    }
    return { allowed: true };
  } catch {
    return null;
  }
}

import pg from 'pg';
import { config } from './config.js';

// BIGINT columns hold Unix seconds, which are safe as JavaScript numbers.
pg.types.setTypeParser(20, Number);

const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 5, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 15_000 });
// Serverless Postgres closes idle connections; without this handler that would crash the process.
pool.on('error', error => console.error('Idle database connection closed:', error.message));

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  open_id TEXT NOT NULL UNIQUE,
  display_name TEXT,
  username TEXT,
  account_type TEXT NOT NULL CHECK(account_type IN ('creator','business')),
  scopes TEXT NOT NULL,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT NOT NULL,
  access_expires_at BIGINT NOT NULL,
  refresh_expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  account_type TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS publish_jobs (
  publish_id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  mode TEXT NOT NULL,
  title TEXT,
  created_at BIGINT NOT NULL
);`;

let ready: Promise<unknown> | undefined;
function ensureSchema() {
  // On failure, clear the cached promise so the next request tries again.
  ready ??= pool.query(SCHEMA).catch(error => { ready = undefined; throw error; });
  return ready;
}

export async function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  return (await pool.query(sql, params)).rows as T[];
}

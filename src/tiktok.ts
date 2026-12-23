import { config } from './config.js';
import { query } from './db.js';
import { decrypt, encrypt } from './crypto.js';

export type AccountType = 'creator' | 'business';
export interface AccountRow {
  id: string; open_id: string; display_name: string | null; username: string | null;
  account_type: AccountType; scopes: string; access_token_enc: string; refresh_token_enc: string;
  access_expires_at: number; refresh_expires_at: number; created_at: number; updated_at: number;
}
const now = () => Math.floor(Date.now() / 1000);
const refreshLocks = new Map<string, Promise<AccountRow>>();

export async function listAccountRows(): Promise<AccountRow[]> {
  return query<AccountRow>('SELECT * FROM accounts ORDER BY created_at');
}
export async function getAccountRow(id: string): Promise<AccountRow> {
  const [row] = await query<AccountRow>('SELECT * FROM accounts WHERE id = $1', [id]);
  if (!row) throw new Error(`No connected TikTok account found with id: ${id}`);
  return row;
}
export function publicAccount(row: AccountRow) {
  return { id: row.id, open_id: row.open_id, display_name: row.display_name, username: row.username,
    account_type: row.account_type, scopes: row.scopes.split(',').filter(Boolean),
    access_expires_at: new Date(row.access_expires_at * 1000).toISOString(),
    refresh_expires_at: new Date(row.refresh_expires_at * 1000).toISOString() };
}

async function tokenRequest(params: Record<string, string>) {
  const response = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: config.clientKey, client_secret: config.clientSecret, ...params })
  });
  const json: any = await response.json();
  if (!response.ok || json.error) throw new Error(`TikTok OAuth error: ${json.error_description ?? json.error ?? response.statusText}`);
  return json;
}

export async function exchangeCode(code: string, accountType: AccountType) {
  const token = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: config.redirectUri });
  const profile = await tiktokFetch(token.access_token, '/v2/user/info/', { fields: 'open_id,display_name,avatar_url', method: 'GET' });
  const user = profile.data?.user;
  if (!user?.open_id) throw new Error('TikTok did not return an open_id for this account.');
  const timestamp = now();
  const id = `tt_${user.open_id}`;
  await query(`INSERT INTO accounts (id,open_id,display_name,username,account_type,scopes,access_token_enc,refresh_token_enc,access_expires_at,refresh_expires_at,created_at,updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
    ON CONFLICT(open_id) DO UPDATE SET display_name=excluded.display_name, account_type=excluded.account_type, scopes=excluded.scopes,
    access_token_enc=excluded.access_token_enc, refresh_token_enc=excluded.refresh_token_enc,
    access_expires_at=excluded.access_expires_at, refresh_expires_at=excluded.refresh_expires_at, updated_at=excluded.updated_at`, [
      id, user.open_id, user.display_name ?? null, null, accountType, token.scope ?? '',
      encrypt(token.access_token), encrypt(token.refresh_token),
      timestamp + Number(token.expires_in ?? 7200), timestamp + Number(token.refresh_expires_in ?? 15552000), timestamp
    ]);
  return publicAccount(await getAccountRow(id));
}

async function refresh(row: AccountRow): Promise<AccountRow> {
  if (row.refresh_expires_at <= now()) throw new Error(`TikTok refresh token expired for ${row.id}; reconnect this account.`);
  const token = await tokenRequest({ grant_type: 'refresh_token', refresh_token: decrypt(row.refresh_token_enc) });
  const timestamp = now();
  await query(`UPDATE accounts SET access_token_enc=$1, refresh_token_enc=$2, access_expires_at=$3, refresh_expires_at=$4, updated_at=$5 WHERE id=$6`,
    [encrypt(token.access_token), encrypt(token.refresh_token), timestamp + Number(token.expires_in ?? 7200),
      timestamp + Number(token.refresh_expires_in ?? 15552000), timestamp, row.id]);
  return getAccountRow(row.id);
}

export async function accessToken(accountId: string): Promise<string> {
  let row = await getAccountRow(accountId);
  if (row.access_expires_at < now() + 300) {
    let pending = refreshLocks.get(accountId);
    if (!pending) {
      pending = refresh(row).finally(() => refreshLocks.delete(accountId));
      refreshLocks.set(accountId, pending);
    }
    row = await pending;
  }
  return decrypt(row.access_token_enc);
}

export async function tiktokFetch(token: string, endpoint: string, options: { fields?: string; body?: unknown; method?: string } = {}) {
  const url = new URL(`https://open.tiktokapis.com${endpoint}`);
  if (options.fields) url.searchParams.set('fields', options.fields);
  const response = await fetch(url, { method: options.method ?? 'POST', headers: {
    Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8'
  }, ...(options.method === 'GET' ? {} : { body: JSON.stringify(options.body ?? {}) }) });
  const json: any = await response.json().catch(() => ({}));
  if (!response.ok || (json.error && json.error.code !== 'ok')) {
    throw new Error(`TikTok API ${endpoint} failed (${response.status}): ${json.error?.message ?? response.statusText}; log_id=${json.error?.log_id ?? 'n/a'}`);
  }
  return json;
}

export async function disconnectAccount(accountId: string) {
  const row = await getAccountRow(accountId);
  const token = decrypt(row.access_token_enc);
  const response = await fetch('https://open.tiktokapis.com/v2/oauth/revoke/', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_key: config.clientKey, client_secret: config.clientSecret, token })
  });
  if (!response.ok) throw new Error(`TikTok token revocation failed: ${response.status}`);
  await query('DELETE FROM accounts WHERE id=$1', [accountId]);
  return { disconnected: true, account_id: accountId };
}

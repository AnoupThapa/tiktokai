import 'dotenv/config';
import { createHash } from 'node:crypto';

const env = (name: string) => (process.env[name] ?? '').trim();
// Render sets RENDER_EXTERNAL_URL automatically, so BASE_URL is optional there.
const baseUrl = (env('BASE_URL') || env('RENDER_EXTERNAL_URL') || 'http://localhost:8080').replace(/\/$/, '');

const REQUIRED = ['DATABASE_URL', 'TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET', 'TOKEN_ENCRYPTION_KEY', 'MCP_API_KEY'];
/** Names of required settings that are absent. The server starts without them but only serves /health. */
export const missingSettings = REQUIRED.filter(name => !env(name) || env(name).startsWith('replace-'));

function encryptionKey(raw: string): Buffer {
  if (/^[a-fA-F0-9]{64}$/.test(raw)) return Buffer.from(raw, 'hex');
  if (raw && raw.length < 32) throw new Error('TOKEN_ENCRYPTION_KEY must be 64 hexadecimal characters or a random string of at least 32 characters.');
  return createHash('sha256').update(raw).digest();
}

export const config = {
  port: Number(process.env.PORT ?? 8080),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  baseUrl,
  databaseUrl: env('DATABASE_URL'),
  clientKey: env('TIKTOK_CLIENT_KEY'),
  clientSecret: env('TIKTOK_CLIENT_SECRET'),
  redirectUri: env('TIKTOK_REDIRECT_URI') || `${baseUrl}/oauth/tiktok/callback`,
  encryptionKey: encryptionKey(env('TOKEN_ENCRYPTION_KEY')),
  mcpApiKey: env('MCP_API_KEY'),
  allowedOrigins: env('ALLOWED_ORIGINS').split(',').map(s => s.trim()).filter(Boolean)
};

if (config.mcpApiKey && config.mcpApiKey.length < 32) {
  throw new Error('MCP_API_KEY must be a random string of at least 32 characters.');
}

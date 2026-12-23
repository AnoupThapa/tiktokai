import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 8080),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  baseUrl: (process.env.BASE_URL ?? 'http://localhost:8080').replace(/\/$/, ''),
  clientKey: required('TIKTOK_CLIENT_KEY'),
  clientSecret: required('TIKTOK_CLIENT_SECRET'),
  redirectUri: required('TIKTOK_REDIRECT_URI'),
  encryptionKey: required('TOKEN_ENCRYPTION_KEY'),
  mcpApiKey: required('MCP_API_KEY'),
  databasePath: process.env.DATABASE_PATH ?? './data/tiktok-mcp.sqlite',
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean)
};

if (!/^[a-fA-F0-9]{64}$/.test(config.encryptionKey)) {
  throw new Error('TOKEN_ENCRYPTION_KEY must be exactly 64 hexadecimal characters (32 bytes).');
}
if (config.clientKey === 'replace-me' || config.mcpApiKey.length < 32) {
  throw new Error('Set real TikTok credentials and use a random MCP API key of at least 32 characters.');
}

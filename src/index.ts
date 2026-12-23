import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import { randomBytes } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { config, missingSettings } from './config.js';
import { query } from './db.js';
import { connectPage, privacyPage, termsPage } from './legal.js';
import { safeEqual } from './crypto.js';
import { MAX_VIDEO_BYTES, planUpload } from './upload.js';
import { accessToken, disconnectAccount, exchangeCode, listAccountRows, publicAccount, tiktokFetch, type AccountType } from './tiktok.js';

const app = express();
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && config.allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, MCP-Protocol-Version');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

function apiAuth(req: Request, res: Response, next: NextFunction) {
  const auth = req.header('authorization') ?? '';
  const key = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!key || !safeEqual(key, config.mcpApiKey)) return res.status(401).json({ error: 'Unauthorized. Supply the MCP API key as a Bearer token.' });
  next();
}


app.get('/health', (_req, res) => res.json({ ok: true, service: 'tiktok-ai-mcp', version: '1.2.0', ready: missingSettings.length === 0, missing_settings: missingSettings }));
app.get('/privacy', (_req, res) => res.type('html').send(privacyPage));
app.get('/terms', (_req, res) => res.type('html').send(termsPage));
app.use((_req, res, next) => {
  if (missingSettings.length) return res.status(503).json({ error: `Setup is not finished. Missing settings: ${missingSettings.join(', ')}` });
  next();
});
app.get('/oauth/tiktok/start', async (req, res) => {
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  const [saved] = await query<{ account_type: AccountType; created_at: number }>('SELECT account_type,created_at FROM oauth_states WHERE state=$1', [state]);
  if (!saved || saved.created_at < Math.floor(Date.now() / 1000) - 600) return res.status(401).send('Invalid or expired connection link. Generate a fresh link from /admin/connect-links.');
  const scopes = ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list', 'video.upload', 'video.publish'];
  const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
  url.search = new URLSearchParams({ client_key: config.clientKey, response_type: 'code', scope: scopes.join(','),
    redirect_uri: config.redirectUri, state }).toString();
  res.redirect(url.toString());
});
app.get('/oauth/tiktok/callback', async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';
  if (req.query.error) return res.status(400).send(`TikTok authorization failed: ${String(req.query.error_description ?? req.query.error)}`);
  if (!code || !state) return res.status(400).send('TikTok OAuth callback missing code or state.');
  const [saved] = await query<{ account_type: AccountType; created_at: number }>('DELETE FROM oauth_states WHERE state=$1 RETURNING account_type,created_at', [state]);
  if (!saved || saved.created_at < Math.floor(Date.now() / 1000) - 600) return res.status(400).send('Invalid or expired OAuth state. Restart account connection.');
  try {
    const account = await exchangeCode(code, saved.account_type);
    res.type('html').send(`<h2>TikTok account connected</h2><p>${escapeHtml(account.display_name ?? account.id)} (${account.account_type})</p><p>You can close this window and return to your AI client.</p>`);
  } catch (error) {
    console.error('OAuth callback failed', error);
    res.status(502).send(`Could not complete TikTok connection: ${escapeHtml(error instanceof Error ? error.message : 'Unknown error')}`);
  }
});
function escapeHtml(s: string) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }

function textResult(value: unknown) { return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] }; }
function makeMcpServer() {
  const server = new McpServer({ name: 'tiktok-ai-manager', version: '1.2.0' });

  server.registerTool('list_accounts', { description: 'List connected TikTok Creator and Business-labelled accounts. Account type is a workspace label; TikTok API permissions are determined by granted scopes.', inputSchema: {} }, async () => textResult((await listAccountRows()).map(publicAccount)));

  server.registerTool('get_profile', { description: 'Get the connected TikTok account profile and public account statistics. Requires user.info.basic and optionally user.info.profile/user.info.stats.', inputSchema: { account_id: z.string().describe('Connected account id from list_accounts') } }, async ({ account_id }) => {
    const token = await accessToken(account_id);
    return textResult(await tiktokFetch(token, '/v2/user/info/', { fields: 'open_id,display_name,avatar_url,bio_description,profile_deep_link,is_verified,follower_count,following_count,likes_count,video_count', method: 'GET' }));
  });

  server.registerTool('list_videos', { description: 'List a connected account’s recent public TikTok videos with available view, like, comment and share metrics.', inputSchema: {
    account_id: z.string(), max_count: z.number().int().min(1).max(20).default(20), cursor: z.number().int().nonnegative().optional()
  } }, async ({ account_id, max_count, cursor }) => {
    const token = await accessToken(account_id);
    return textResult(await tiktokFetch(token, '/v2/video/list/', { fields: 'id,title,video_description,create_time,cover_image_url,share_url,embed_link,duration,height,width,like_count,comment_count,share_count,view_count', body: { max_count, ...(cursor ? { cursor } : {}) } }));
  });

  server.registerTool('get_video_details', { description: 'Query metadata and available performance metrics for specific video IDs owned by the connected TikTok account.', inputSchema: {
    account_id: z.string(), video_ids: z.array(z.string()).min(1).max(20)
  } }, async ({ account_id, video_ids }) => {
    const token = await accessToken(account_id);
    return textResult(await tiktokFetch(token, '/v2/video/query/', { fields: 'id,title,video_description,create_time,cover_image_url,share_url,embed_link,duration,like_count,comment_count,share_count,view_count', body: { filters: { video_ids } } }));
  });

  server.registerTool('get_creator_posting_options', { description: 'Fetch TikTok’s current creator posting settings and allowed privacy levels. Required before direct publishing; show these options to the user before asking them to choose.', inputSchema: { account_id: z.string() } }, async ({ account_id }) => {
    const token = await accessToken(account_id);
    return textResult(await tiktokFetch(token, '/v2/post/publish/creator_info/query/'));
  });

  server.registerTool('upload_video_draft_from_url', { description: 'Send a video URL to the TikTok inbox as a draft. The video must be hosted on a domain or URL prefix verified in TikTok Developer Portal. User must finish editing and publish inside TikTok.', inputSchema: {
    account_id: z.string(), video_url: z.string().url(), title: z.string().max(2200).optional(), confirmed: z.literal(true).describe('Must be true only after the user explicitly confirms uploading this video to TikTok.')
  } }, async ({ account_id, video_url, title, confirmed }) => {
    if (!confirmed) throw new Error('Explicit user confirmation is required.');
    const token = await accessToken(account_id);
    const result = await tiktokFetch(token, '/v2/post/publish/inbox/video/init/', { body: { ...(title ? { post_info: { title } } : {}), source_info: { source: 'PULL_FROM_URL', video_url } } });
    if (result.data?.publish_id) await query('INSERT INTO publish_jobs(publish_id,account_id,mode,title,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(publish_id) DO NOTHING', [result.data.publish_id, account_id, 'draft', title ?? null, Math.floor(Date.now() / 1000)]);
    return textResult({ ...result, note: 'This is an inbox draft, not a published post. The account owner must open TikTok and finish posting.' });
  });

  server.registerTool('start_video_draft_upload', { description: 'Start sending a local video file to the TikTok inbox as a draft. No verified domain is needed. Returns a temporary TikTok upload_url and the parts to send: PUT each part of the file to upload_url, in order, with the returned headers. Then check get_publish_status. The user must finish editing and publish inside TikTok. Treat upload_url as a secret.', inputSchema: {
    account_id: z.string(), video_size: z.number().int().min(1).max(MAX_VIDEO_BYTES).describe('Exact file size in bytes'),
    content_type: z.enum(['video/mp4', 'video/quicktime', 'video/webm']).default('video/mp4'),
    confirmed: z.literal(true).describe('Must be true only after the user explicitly confirms uploading this video to TikTok.')
  } }, async ({ account_id, video_size, content_type, confirmed }) => {
    if (!confirmed) throw new Error('Explicit user confirmation is required.');
    const { parts, ...source } = planUpload(video_size);
    const token = await accessToken(account_id);
    const result = await tiktokFetch(token, '/v2/post/publish/inbox/video/init/', { body: { source_info: { source: 'FILE_UPLOAD', ...source } } });
    const { publish_id, upload_url } = result.data ?? {};
    if (!publish_id || !upload_url) throw new Error('TikTok did not return an upload URL.');
    await query('INSERT INTO publish_jobs(publish_id,account_id,mode,title,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(publish_id) DO NOTHING', [publish_id, account_id, 'draft', null, Math.floor(Date.now() / 1000)]);
    return textResult({ publish_id, upload_url, method: 'PUT',
      parts: parts.map(part => ({ 'Content-Type': content_type, 'Content-Length': part.content_length, 'Content-Range': part.content_range })),
      note: 'Nothing is uploaded until every part is sent. This creates an inbox draft, not a published post. The account owner must open TikTok and finish posting.' });
  });

  server.registerTool('publish_video_from_url', { description: 'Direct-publish a video from a URL. Requires video.publish, Content Posting API Direct Post enabled, an approved/audited app for public visibility, a verified media URL domain, fresh creator options and explicit user confirmation. Before using, call get_creator_posting_options and present available settings to the user.', inputSchema: {
    account_id: z.string(), video_url: z.string().url(), title: z.string().min(1).max(2200), privacy_level: z.enum(['PUBLIC_TO_EVERYONE','MUTUAL_FOLLOW_FRIENDS','FOLLOWER_OF_CREATOR','SELF_ONLY']),
    disable_comment: z.boolean().default(false), disable_duet: z.boolean().default(false), disable_stitch: z.boolean().default(false), confirmed: z.literal(true).describe('Must be true only after user explicitly confirms this exact video, caption, account and privacy choice.')
  } }, async ({ account_id, video_url, title, privacy_level, disable_comment, disable_duet, disable_stitch, confirmed }) => {
    if (!confirmed) throw new Error('Explicit user confirmation is required.');
    const token = await accessToken(account_id);
    const creator = await tiktokFetch(token, '/v2/post/publish/creator_info/query/');
    const allowed: string[] = creator.data?.privacy_level_options ?? [];
    if (!allowed.includes(privacy_level)) throw new Error(`Privacy level ${privacy_level} is not currently allowed for this account. Available: ${allowed.join(', ')}`);
    if (creator.data?.comment_disabled && !disable_comment) throw new Error('This creator has comments disabled; set disable_comment=true.');
    if (creator.data?.duet_disabled && !disable_duet) throw new Error('This creator has duet disabled; set disable_duet=true.');
    if (creator.data?.stitch_disabled && !disable_stitch) throw new Error('This creator has stitch disabled; set disable_stitch=true.');
    const result = await tiktokFetch(token, '/v2/post/publish/video/init/', { body: {
      post_info: { title, privacy_level, disable_comment, disable_duet, disable_stitch },
      source_info: { source: 'PULL_FROM_URL', video_url }
    } });
    if (result.data?.publish_id) await query('INSERT INTO publish_jobs(publish_id,account_id,mode,title,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(publish_id) DO NOTHING', [result.data.publish_id, account_id, 'direct', title, Math.floor(Date.now() / 1000)]);
    return textResult({ ...result, note: 'Publishing is asynchronous. Use get_publish_status with the returned publish_id. Un-audited TikTok apps are restricted to private visibility.' });
  });

  server.registerTool('get_publish_status', { description: 'Check the processing/publishing status of a video draft or direct post initialized by this MCP server.', inputSchema: { account_id: z.string(), publish_id: z.string() } }, async ({ account_id, publish_id }) => {
    const [job] = await query<{ account_id: string }>('SELECT account_id FROM publish_jobs WHERE publish_id=$1', [publish_id]);
    if (!job || job.account_id !== account_id) throw new Error('Unknown publish_id for this account.');
    const token = await accessToken(account_id);
    return textResult(await tiktokFetch(token, '/v2/post/publish/status/fetch/', { body: { publish_id } }));
  });

  server.registerTool('get_analytics_summary', { description: 'Summarise available performance metrics from the most recent public videos. This is a calculation over TikTok video.list results, not a full historical analytics export.', inputSchema: { account_id: z.string(), max_count: z.number().int().min(1).max(20).default(20) } }, async ({ account_id, max_count }) => {
    const token = await accessToken(account_id);
    const result = await tiktokFetch(token, '/v2/video/list/', { fields: 'id,title,create_time,like_count,comment_count,share_count,view_count', body: { max_count } });
    const videos = (result.data?.videos ?? []) as Array<Record<string, any>>;
    const sum = (key: string) => videos.reduce((n, v) => n + Number(v[key] ?? 0), 0);
    const totalViews = sum('view_count');
    return textResult({ videos_analysed: videos.length, totals: { views: totalViews, likes: sum('like_count'), comments: sum('comment_count'), shares: sum('share_count') },
      average_views_per_video: videos.length ? Math.round(totalViews / videos.length) : 0,
      engagement_actions: sum('like_count') + sum('comment_count') + sum('share_count'),
      top_videos_by_views: [...videos].sort((a,b) => Number(b.view_count ?? 0) - Number(a.view_count ?? 0)).slice(0,5) });
  });

  server.registerTool('disconnect_account', { description: 'Revoke TikTok authorization and remove the connected account and its locally stored tokens. This is destructive and requires explicit confirmation.', inputSchema: { account_id: z.string(), confirmed: z.literal(true) } }, async ({ account_id, confirmed }) => {
    if (!confirmed) throw new Error('Explicit confirmation required.');
    return textResult(await disconnectAccount(account_id));
  });

  return server;
}

app.post('/mcp', apiAuth, async (req, res) => {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  const server = makeMcpServer();
  res.on('close', () => { void transport.close(); void server.close(); });
  try { await server.connect(transport); await transport.handleRequest(req, res, req.body); }
  catch (error) { console.error('MCP request failed', error); if (!res.headersSent) res.status(500).json({ error: 'MCP request failed' }); }
});
app.get('/mcp', apiAuth, (_req, res) => res.status(405).set('Allow', 'POST').send('MCP Streamable HTTP endpoint. Send an authenticated POST request.'));
app.delete('/mcp', apiAuth, (_req, res) => res.status(405).send('Stateless MCP endpoint; no session to delete.'));

async function createConnectLink(type: AccountType) {
  const state = randomBytes(32).toString('hex');
  await query('INSERT INTO oauth_states(state,account_type,created_at) VALUES($1,$2,$3)', [state, type, Math.floor(Date.now() / 1000)]);
  return `${config.baseUrl}/oauth/tiktok/start?state=${encodeURIComponent(state)}`;
}
app.get('/admin/connect-links', apiAuth, async (_req, res) => {
  res.json({ creator: await createConnectLink('creator'), business: await createConnectLink('business'),
    warning: 'Treat these one-time URLs as secrets. Anyone with a link can authorize an account into this MCP workspace. Links expire after 10 minutes.' });
});
// Browser page for connecting an account without a command line. The key is sent in the POST body, never in a URL.
app.get('/connect', (_req, res) => res.type('html').send(connectPage()));
app.post('/connect', express.urlencoded({ extended: false, limit: '4kb' }), async (req, res) => {
  const key = typeof req.body?.key === 'string' ? req.body.key.trim() : '';
  if (!key || !safeEqual(key, config.mcpApiKey)) return res.status(401).type('html').send(connectPage('That key is not right. Copy MCP_API_KEY from Render and try again.'));
  res.redirect(303, await createConnectLink(req.body.type === 'business' ? 'business' : 'creator'));
});
app.get('/admin/accounts', apiAuth, async (_req, res) => res.json((await listAccountRows()).map(publicAccount)));

app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
  console.error('Request failed', error);
  if (res.headersSent) return next(error);
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(config.port, '0.0.0.0', () => console.log(`TikTok MCP listening on ${config.port}; MCP endpoint ${config.baseUrl}/mcp`));

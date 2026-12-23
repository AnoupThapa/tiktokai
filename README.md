# TikTok AI Manager — MCP Server

A cloud-hosted Model Context Protocol server for Claude and other MCP-compatible clients. It connects multiple TikTok accounts through TikTok Login Kit OAuth, encrypts tokens at rest, and exposes approved TikTok APIs as MCP tools.

## What it does

- Connect multiple accounts; each connection is labelled `creator` or `business` for workspace organisation. TikTok's actual capabilities are governed by the scopes and products approved for your developer app, not by this label.
- OAuth authorization-code exchange, rotating refresh-token storage, automatic access-token refresh, and revocation on disconnect.
- Profile and public video retrieval, available per-video metrics, and a simple recent-video analytics summary.
- Upload video by URL, or from a local file, as a TikTok inbox draft.
- Direct-post video by URL when TikTok has approved `video.publish` and Direct Post is enabled.
- Query post status.
- Stateless Streamable HTTP MCP endpoint at `/mcp`.

## Important TikTok limitations

1. Register an app at [TikTok for Developers](https://developers.tiktok.com/) and add Login Kit, TikTok API/Display API, and Content Posting API products as applicable.
2. Request the scopes you need: `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.list`, `video.upload`, and `video.publish`. TikTok must approve them, and each user must consent.
3. Direct Post requires the Content Posting API with Direct Post enabled. Until the app passes TikTok's Content Posting API audit, direct posts are restricted to private viewing.
4. For `PULL_FROM_URL`, the media URL must be on a domain or URL prefix verified in the TikTok Developer Portal. To send a local file without a verified domain, use `start_video_draft_upload`: it returns a temporary TikTok upload URL, and the client sends the file there directly.
5. Draft uploads are not published. The account owner must open TikTok and finish posting from the inbox notification. TikTok limits pending unposted drafts.
6. `creator` and `business` are connection labels, not a promise that every TikTok API is available to both account types. The same granted scopes and account eligibility determine access.
7. This starter does not provide general comment reading/replies, moderation, ad campaign management, or a native scheduler. TikTok does not expose a general-purpose comments-management API to ordinary Login Kit apps. Do not assume Research API access.
8. The analytics summary aggregates the most recent public videos returned by `video.list`; it is not a complete historical analytics product.

## Local development

Requirements: Node.js 20.11+ (Node 22 recommended).

```bash
cp .env.example .env
# Set TikTok credentials, exact callback URI, API key and encryption key
npm install
npm run build
npm start
```

Generate secrets:

```bash
openssl rand -hex 32  # TOKEN_ENCRYPTION_KEY (64 hex chars)
openssl rand -base64 48 # MCP_API_KEY
```

Tables are created automatically in the Postgres database at `DATABASE_URL`. Never commit `.env`.

## TikTok Developer Portal setup

1. Create a developer app and enable Login Kit (Web) and the API products needed.
2. Add this exact redirect URI: `https://YOUR_DOMAIN/oauth/tiktok/callback`.
3. Set `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET` from the app credentials.
4. Request the scopes listed above. TikTok review/approval may be required.
5. For direct posting, enable Direct Post and submit the app for Content Posting API audit. Until audit approval, public visibility is restricted.
6. Verify your media hosting domain/URL prefix for `PULL_FROM_URL` publishing.

## Deploy to Render (free) with a Neon database

`render.yaml` defines a free Render web service. Data is stored in Postgres, because free Render services have no persistent disk. Render generates `MCP_API_KEY` and `TOKEN_ENCRYPTION_KEY`.

1. Create a free Postgres database, for example on Neon.
2. In Render, create a Blueprint from this repository.
3. On the service's **Environment** page, add `DATABASE_URL`, `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET`.
4. In the TikTok Developer Portal, register `https://YOUR_HOST/oauth/tiktok/callback`.

`/health` lists the names of any settings that are still missing. Free services sleep after 15 minutes without traffic, so the first request afterwards is slow. Do not change `TOKEN_ENCRYPTION_KEY` after connecting accounts: stored logins could no longer be read.

The Dockerfile and `fly.toml` also work on Fly.io, with the same settings supplied as Fly secrets.

To connect an account in a browser, open `https://YOUR_HOST/connect` and enter `MCP_API_KEY`.

Check deployment:

```bash
curl https://YOUR_HOST/health
curl -H 'Authorization: Bearer YOUR_MCP_API_KEY' https://YOUR_HOST/admin/connect-links
```

The second command returns private Creator and Business OAuth links. Do not share these links publicly; anyone possessing one can connect an account to your workspace. Open the desired link, sign in to TikTok, and authorize. The callback confirms the connected account.

## Connect Claude / another MCP client

The remote endpoint is:

`https://YOUR_HOST/mcp`

Transport: Streamable HTTP. Authentication: HTTP Bearer token using `MCP_API_KEY`.

In an MCP client that supports remote Streamable HTTP servers, add:

- URL: `https://YOUR_HOST/mcp`
- Authorization header: `Bearer YOUR_MCP_API_KEY`

Claude Desktop's remote connector UI and supported plans/features can change. If your Claude client cannot configure a custom authorization header for a remote MCP server, use an MCP gateway/client that supports bearer headers, or deploy a local stdio bridge that securely forwards to this endpoint. Never put the API key in a public URL.

Example generic MCP client config (only if the client supports remote HTTP headers):

```json
{
  "mcpServers": {
    "tiktok": {
      "url": "https://YOUR_HOST/mcp",
      "headers": { "Authorization": "Bearer YOUR_MCP_API_KEY" }
    }
  }
}
```

## Available MCP tools

| Tool | Purpose |
|---|---|
| `list_accounts` | List linked TikTok accounts |
| `get_profile` | Profile and account statistics |
| `list_videos` | Recent public videos and available metrics |
| `get_video_details` | Query selected video metadata and metrics |
| `get_creator_posting_options` | Current allowed privacy/interactions before posting |
| `upload_video_draft_from_url` | Upload a draft to TikTok inbox |
| `start_video_draft_upload` | Get a temporary TikTok URL to send a local file as an inbox draft |
| `publish_video_from_url` | Direct post a video, with explicit confirmation |
| `get_publish_status` | Check async upload/post status |
| `get_analytics_summary` | Aggregate recent-video metrics |
| `disconnect_account` | Revoke and remove an account, with confirmation |

## Example prompts

- “List my connected TikTok accounts.”
- “Show profile statistics for account `tt_...`.”
- “Analyse the last 20 videos and rank them by views.”
- “Upload this video URL as a draft to account `tt_...`; ask me before submitting.”
- “Fetch the current creator posting options, show me the privacy choices, then ask for confirmation before publishing.”

## Security and operations

- MCP calls require a high-entropy Bearer API key.
- TikTok access and refresh tokens are encrypted with AES-256-GCM at rest.
- Refresh token rotation is persisted after each refresh.
- OAuth state is random, single-use, and expires after 10 minutes.
- HTTPS is mandatory in production. Restrict access to `/admin/*` and protect the connect URLs.
- Keep secrets in the hosting provider's secret manager. Rotate the MCP key if exposed.
- Use tenant-scoped API keys before offering this as a multi-customer SaaS. This starter is a single-workspace deployment.
- Add request logging/monitoring without logging bearer tokens, authorization codes, or OAuth secrets.

## API references

- [TikTok OAuth: get user access token](https://developers.tiktok.com/docs/en/oauth-get-user-access-token)
- [TikTok OAuth: refresh user access token](https://developers.tiktok.com/docs/en/oauth-refresh-a-user-access-token)
- [TikTok scopes](https://developers.tiktok.com/docs/en/tiktok-api-scopes)
- [TikTok Display API](https://developers.tiktok.com/docs/en/display-api-overview)
- [TikTok Content Posting API overview](https://developers.tiktok.com/docs/en/content-posting-api-overview)
- [Direct post guide](https://developers.tiktok.com/docs/en/content-posting-api-get-started)
- [MCP TypeScript SDK](https://ts.sdk.modelcontextprotocol.io/server)

## Claude plugin package

This repository also includes a Claude plugin wrapper:

- `.claude-plugin/plugin.json` — required plugin manifest.
- `skills/tiktok-ai-manager/SKILL.md` — skill instructions and supported workflows.
- `.mcp.json` — remote MCP connection using `TIKTOK_MCP_URL` and `TIKTOK_MCP_API_KEY` environment variables.
- `CLAUDE-INSTALL.md` — plugin installation and configuration instructions.

Deploy the server first, then set the two environment variables in the Claude Code environment. The plugin wrapper does not replace TikTok developer approval or server deployment.

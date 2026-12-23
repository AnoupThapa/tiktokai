# Install this as a Claude plugin

This package includes both the Claude plugin structure and the cloud MCP server source.

## 1. Deploy the MCP server first

Follow `README.md` and `DEPLOYMENT-CHECKLIST.md` to deploy the server. You need a working HTTPS endpoint ending in `/mcp` and the matching `MCP_API_KEY`.

## 2. Configure the Claude environment

Set these environment variables in the environment where Claude Code runs:

- `TIKTOK_MCP_URL=https://YOUR-APP.example.com/mcp`
- `TIKTOK_MCP_API_KEY=the-same-value-as-MCP_API_KEY-on-the-server`

The root `.mcp.json` uses these variables and sends the API key as a Bearer token. Do not commit real credentials or put the key in a public URL.

## 3. Install the plugin

In Claude Code, install the plugin from this directory or package using the plugin installation workflow supported by your Claude Code version. The plugin manifest is at `.claude-plugin/plugin.json`; the skill is at `skills/tiktok-ai-manager/SKILL.md`.

## 4. Verify

After enabling the plugin, check that the `tiktok` MCP server is connected. Ask Claude to list connected TikTok accounts. If it cannot connect, verify the endpoint, API key, network access, and server health endpoint before troubleshooting TikTok OAuth.

## Important

Installing this plugin does not itself create a TikTok developer app, deploy the cloud server, approve TikTok scopes, or grant account access. Those steps must be completed separately.

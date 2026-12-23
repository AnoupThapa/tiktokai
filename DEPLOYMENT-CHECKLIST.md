# Deployment checklist

- [ ] Create TikTok developer app and enable Login Kit (Web).
- [ ] Add exact OAuth redirect URI: `https://YOUR_HOST/oauth/tiktok/callback`.
- [ ] Request/obtain approval for user.info.basic, user.info.profile, user.info.stats, video.list, video.upload and video.publish as needed.
- [ ] Enable Content Posting API; enable Direct Post and complete audit if public direct posts are required.
- [ ] Verify the media hosting domain for TikTok `PULL_FROM_URL`.
- [ ] Set all environment secrets from `.env.example` in the hosting secret manager.
- [ ] Attach persistent storage at `/data`; take encrypted backups.
- [ ] Deploy and verify `/health`.
- [ ] Retrieve `/admin/connect-links` using the MCP API key and connect the accounts.
- [ ] Add the `/mcp` Streamable HTTP endpoint to Claude/another MCP client with Bearer authentication.
- [ ] Test `list_accounts`, `get_profile`, and `list_videos` before enabling posting scopes.
- [ ] Test draft upload first. Test direct posting only after explicit consent and TikTok audit approval.
- [ ] Rotate the MCP API key if a connect URL or credential is exposed.

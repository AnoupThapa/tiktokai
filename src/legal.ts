const CONTACT = '<a href="mailto:anoupthapa@gmail.com">anoupthapa@gmail.com</a>';

function page(title: string, paragraphs: string[], body = `<p>Last updated: 23 December 2026</p>${paragraphs.map(p => `<p>${p}</p>`).join('')}`) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} - tiktok01</title>
<style>body{font:17px/1.6 system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:0 1.25rem;color:#1c2733;background:#fff}h1{font-size:1.8rem;line-height:1.2}a{color:#1f5fa8}label{display:block;margin:1rem 0 .3rem;font-weight:600}input,select,button{font:inherit;padding:.6rem .7rem;box-sizing:border-box;width:100%;border:1px solid #7b8794;border-radius:6px;background:#fff;color:inherit}button{margin-top:1.25rem;background:#1f3a5f;color:#fff;border:0;cursor:pointer}.error{color:#a61b1b}</style></head>
<body><h1>${title}</h1>${body}</body></html>`;
}

export const privacyPage = page('Privacy Policy', [
  'This app is run by Sacredreels.',
  'When you connect a TikTok account, we store your TikTok ID, display name, granted permissions and encrypted login tokens, plus the ID and caption of videos you send through the app.',
  'Profile and video data is fetched from TikTok when you ask for it and passed to the AI assistant you use.',
  "Data is hosted on Render and Neon. We don't sell it.",
  'Disconnecting your account deletes your stored data.',
  `Contact: ${CONTACT}`
]);

export const termsPage = page('Terms of Service', [
  'This app is run by Sacredreels for use with TikTok accounts you own or are authorised to manage.',
  "You're responsible for the content you post and for following TikTok's rules.",
  'The app is provided as is, may be unavailable at times, and you can disconnect at any time.',
  `Contact: ${CONTACT}`
]);

export const connectPage = (error = '') => page('Connect a TikTok account', [], `${error ? `<p class="error" role="alert">${error}</p>` : ''}
<form method="post" action="/connect"><label for="key">Server key (MCP_API_KEY from Render)</label><input id="key" name="key" type="password" autocomplete="off" required>
<label for="type">Account type</label><select id="type" name="type"><option value="creator">Creator</option><option value="business">Business</option></select>
<button type="submit">Continue to TikTok</button></form>`);

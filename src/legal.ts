const CONTACT = '<a href="https://github.com/AnoupThapa/tiktokai/issues">github.com/AnoupThapa/tiktokai/issues</a>';

function page(title: string, paragraphs: string[]) {
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title} - tiktok01</title>
<style>body{font:17px/1.6 system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:0 1.25rem;color:#1c2733;background:#fff}h1{font-size:1.8rem;line-height:1.2}a{color:#1f5fa8}</style></head>
<body><h1>${title}</h1><p>Last updated: 23 December 2026</p>${paragraphs.map(p => `<p>${p}</p>`).join('')}</body></html>`;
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

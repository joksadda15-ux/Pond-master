// FILE PATH: /set-webhook.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Connects your Telegram bot to the admin panel. Run it ONE time (and again if you change WEBHOOK_SECRET):
//
//   BOT_TOKEN=123:abc WEBHOOK_SECRET=any_long_secret_word node set-webhook.js https://YOUR-API-DOMAIN
//
// (YOUR-API-DOMAIN = the address of this server, for example https://api.pondmaster.click)
// Use the SAME BOT_TOKEN and WEBHOOK_SECRET as on Render.
const base = (process.argv[2] || '').replace(/\/+$/, '');
const token = process.env.BOT_TOKEN;
const secret = process.env.WEBHOOK_SECRET;
if (!base.startsWith('https://') || !token || !secret) {
  console.error('Usage: BOT_TOKEN=... WEBHOOK_SECRET=... node set-webhook.js https://your-api-domain');
  process.exit(1);
}
if (!/^[A-Za-z0-9_-]{16,256}$/.test(secret)) {
  console.error('WEBHOOK_SECRET must be 16-256 characters: letters, digits, _ and - only.');
  process.exit(1);
}
(async () => {
  const r = await fetch('https://api.telegram.org/bot' + token + '/setWebhook', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url: base + '/api/bot', secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true, max_connections: 10 }),
  });
  console.log(await r.json());
  const i = await (await fetch('https://api.telegram.org/bot' + token + '/getWebhookInfo')).json();
  console.log(i.result);
})();

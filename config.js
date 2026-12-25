// FILE PATH: /config.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Settings are read from "Environment Variables" (set on Render, never written in code).

function list(v, fallback) {
  return (v || fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function load(env = process.env) {
  const ipSource = (env.IP_SOURCE || 'cf').toLowerCase();
  return {
    port: Number(env.PORT) || 3000,
    botToken: env.BOT_TOKEN || '',
    mongoUri: env.MONGODB_URI || '',
    dbName: env.DB_NAME || 'pondmaster',
    allowedOrigins: list(env.ALLOWED_ORIGINS, 'https://pondmaster.click'),
    // If set, every request must carry header "x-origin-secret: <this value>".
    // Cloudflare adds it for you (see guide), so nobody can attack the server directly.
    originSecret: env.ORIGIN_SECRET || '',
    ipSource: ['cf', 'xff', 'socket'].includes(ipSource) ? ipSource : 'cf',
    authMaxAgeSec: Number(env.AUTH_MAX_AGE_SEC) || 86400,
    // limits (per minute / per 10 seconds)
    ipPerMin: Number(env.IP_PER_MIN) || 600,
    userPer10s: Number(env.USER_PER_10S) || 30,
    // Deposit (TON). Leave DEPOSIT_ADDRESS empty to switch deposits off.
    depositAddress: (env.DEPOSIT_ADDRESS || '').trim(),
    tonApiKey: env.TONCENTER_KEY || '', // optional (free key from @tonapibot) - avoids rate limits
    coinPerTon: Number(env.COIN_PER_TON) || 25000, // gold coins per 1 TON (10,000 gold = $1, so set this to TON price in USD x 10,000)
    // Ads (Adsgram is approved): set ADS_ENABLED=1 on Render to switch the "watch ad" buttons on.
    adsEnabled: env.ADS_ENABLED === '1',
    // Admin panel (Telegram bot). ADMIN_ID = your numeric Telegram id (several: 111,222).
    adminIds: list(env.ADMIN_ID, ''),
    // Secret word Telegram sends with every webhook call (set it with set-webhook.js). Letters, digits, _ and - only.
    webhookSecret: env.WEBHOOK_SECRET || '',
    // Partner tasks (Tgrass). Leave empty to hide the sponsor card. Key comes from tgrass.space
    tgrassKey: env.TGRASS_API_KEY || '',
    // Sponsor tasks from TRAFFY. Empty = hidden. Key: @Traffy_robot -> your bot -> API.
    traffyKey: (env.TRAFFY_API_KEY || '').trim(),
    // New-player check (Cloudflare Turnstile). Secret key from the Cloudflare dashboard > Turnstile. Empty = no check.
    turnstileSecret: env.TURNSTILE_SECRET || '',
    adsgramSecret: env.ADSGRAM_SECRET || '', // secret word in the Adsgram Reward URL
    adsgramS2s: env.ADSGRAM_S2S === '1', // 1 = an Adsgram reward is paid only after Adsgram confirmed it (server to server)
    pondS2s: env.POND_S2S === '1', // 1 = ponds 4-6 are collected only after Adsgram confirmed the ad (Reward URL with type=pond)
    // Account limits per device / per internet address (IP). 0 = no limit. Mobile networks share IPs, so the IP limit is higher.
    maxPerDevice: env.MAX_ACCOUNTS_PER_DEVICE === undefined ? 2 : Math.max(0, Number(env.MAX_ACCOUNTS_PER_DEVICE) || 0),
    // Same phone, different Telegram accounts: accounts with the same phone fingerprint AND the same internet address. 0 = off.
    maxPerFp: env.MAX_ACCOUNTS_PER_FP === undefined ? 2 : Math.max(0, Number(env.MAX_ACCOUNTS_PER_FP) || 0),
    maxPerIp: env.MAX_ACCOUNTS_PER_IP === undefined ? 5 : Math.max(0, Number(env.MAX_ACCOUNTS_PER_IP) || 0),
    gameUrl: env.GAME_URL || 'https://pondmaster.click',
    // Promo codes made in the admin bot are posted here automatically (the bot must be admin of this channel).
    promoChannel: env.PROMO_CHANNEL || '@Zero_Team_reedem',
    // Link used by the button under the promo post in the channel (opens the mini app inside Telegram).
    botLink: env.BOT_LINK || 'https://t.me/Pond_master_bot/Play',
    proofChannel: env.PROOF_CHANNEL || '@pond_master_pay', // paid withdrawals are posted here (the bot must be admin of this channel). Write off to stop.
  };
}

function problems(cfg) {
  const p = [];
  if (!cfg.botToken) p.push('BOT_TOKEN is missing');
  if (!cfg.mongoUri) p.push('MONGODB_URI is missing');
  return p;
}

module.exports = { load, problems };

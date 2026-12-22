// FILE PATH: /lib-settings.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Keeps the NON-SECRET settings in MongoDB (collection botSettings, document _id "env") instead of only in
// environment variables. This way, when the server moves to a VPS, nothing has to be set again: the settings live
// with the data and can be changed in the database without a restart (re-read every minute).
// Order: value in MongoDB wins -> else the environment variable -> else the default in config.js.
// First start: the current values are copied from config.js into MongoDB automatically.
// NEVER stored in MongoDB (they stay in the VPS environment / .env file): BOT_TOKEN, MONGODB_URI, ORIGIN_SECRET,
// WEBHOOK_SECRET, TURNSTILE_SECRET, TGRASS_API_KEY, TONCENTER_KEY, TON_PAYOUT_*, and also DEPOSIT_ADDRESS and ADMIN_ID
// (whoever can write to the database must not be able to redirect the money or make himself admin). Keys, tokens and secrets must not sit next to the player data.

const KEYS = {
  // key in cfg      : 'number' | 'string' | 'boolean'
  coinPerTon: 'number',
  adsEnabled: 'boolean',
  gameUrl: 'string',
  botLink: 'string',
  promoChannel: 'string',
  proofChannel: 'string',
  maxPerDevice: 'number',
  maxPerFp: 'number',
  maxPerIp: 'number',
  allowedOrigins: 'array',
};

function clean(key, v) {
  const t = KEYS[key];
  if (t === 'number') { const n = Number(v); return Number.isFinite(n) ? n : undefined; }
  if (t === 'boolean') return v === true || v === 1 || v === '1' || v === 'true';
  if (t === 'array') return Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : undefined;
  if (t === 'string') return typeof v === 'string' ? v.trim() : undefined;
  return undefined;
}

// copy the saved settings onto cfg (same object, so every part of the server sees the change)
function apply(cfg, doc) {
  for (const k of Object.keys(KEYS)) {
    if (doc && doc[k] !== undefined) {
      const v = clean(k, doc[k]);
      // an EMPTY proof channel saved long ago must not hide the real one ("off" switches the posts off)
      if (k === 'proofChannel' && v === '') continue;
      if (v !== undefined) cfg[k] = v;
    }
  }
}

async function sync(store, cfg) {
  if (!store.db) return; // MemStore (tests): nothing to do
  const col = store.db.collection('botSettings');
  let doc = await col.findOne({ _id: 'env' });
  if (!doc) {
    const seed = {};
    for (const k of Object.keys(KEYS)) seed[k] = cfg[k];
    try { await col.insertOne({ _id: 'env', ...seed }); } catch (e) { /* another server started at the same moment */ }
    doc = seed;
  } else {
    // a setting added in a newer version of the code: add it to the document (never overwrite an existing one)
    const add = {};
    for (const k of Object.keys(KEYS)) if (doc[k] === undefined) add[k] = cfg[k];
    if (Object.keys(add).length) await col.updateOne({ _id: 'env' }, { $set: add }).catch(() => {});
  }
  apply(cfg, doc);
}

async function start(store, cfg) {
  try { await sync(store, cfg); } catch (e) { console.error(JSON.stringify({ level: 'warn', msg: 'settings sync: ' + String(e && e.message).slice(0, 120) })); }
  setInterval(() => {
    sync(store, cfg).catch(() => { /* keep the last good values */ });
  }, 60 * 1000).unref();
}

module.exports = { start, sync, apply, KEYS };

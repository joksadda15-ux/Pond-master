// FILE PATH: /api-routes.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
const crypto = require('crypto');
// The API: receives requests from the game, checks them, runs the game rules, saves, answers.
// Order of checks for every request (cheap checks first, so attackers cost us almost nothing):
//   1 blocked IP?  2 secret header from Cloudflare?  3 IP rate limit  4 allowed website (CORS)
//   5 body size/format  6 Telegram signature  7 per-player rate limit  8 game rules

const game = require('./lib-game');
const { verifyInitData } = require('./lib-telegram');
const { mutate, loginPlayer, settings, payChain, payCommission, payPondCommission } = require('./lib-store');
const tg = require('./lib-tg');
const admin = require('./lib-admin');
const sec = require('./lib-security');
const events = require('./lib-event');
const deposit = require('./lib-deposit');
const tasks = require('./lib-tasks');
const leaders = require('./lib-leaders');
const traffy = require('./lib-traffy');
const adminBot = require('./lib-admin');

// Tasks page endpoints (lib-tasks.js)
const TASK_API = new Set(['tasks', 'taskstart', 'taskdone', 'tkverify', 'tkpkg', 'tkcancel', 'tkcheck', 'tkmine', 'tgrass', 'traffy', 'leaders', 'event', 'evstart', 'evclaim']);

const MAX_IN_FLIGHT = 300;

// Cloudflare Turnstile: true = passed, false = failed, null = Cloudflare could not be reached
async function verifyTurnstile(secret, token, ip) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip && ip !== 'unknown') form.set('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form, signal: ctrl.signal });
    const j = await r.json();
    return !!(j && j.success === true);
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra || {};
  }
}

const MAX_BODY = 2048;
const MAX_BOT_BODY = 32768; // Telegram updates (the admin typing a long broadcast) are bigger than game requests

function send(res, status, obj, headers) {
  if (res.headersSent) return;
  const body = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': typeof obj === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...(headers || {}),
  });
  res.end(body);
}

function readBody(req, max = MAX_BODY) {
  return new Promise((resolve, reject) => {
    const cl = Number(req.headers['content-length']);
    if (cl > max) return reject(new HttpError(413, 'too_large', 'Request too large'));
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', (c) => {
      if (failed) return;
      size += c.length;
      if (size > max) {
        failed = true;
        reject(new HttpError(413, 'too_large', 'Request too large'));
      } else chunks.push(c);
    });
    req.on('end', () => !failed && resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', (e) => !failed && reject(e));
  });
}

async function readJson(req, max) {
  if (req.method !== 'POST') return {};
  const ct = String(req.headers['content-type'] || '');
  const raw = await readBody(req, max);
  if (!raw.trim()) return {};
  if (!/^application\/json/i.test(ct)) throw new HttpError(415, 'bad_type', 'Send JSON');
  let v;
  try {
    v = JSON.parse(raw);
  } catch (e) {
    throw new HttpError(400, 'bad_json', 'Bad JSON');
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new HttpError(400, 'bad_json', 'Bad JSON');
  return v;
}

const STATUS = {
  banned: 403,
  locked: 403,
  paused: 503,
  no_player: 409,
  busy: 503,
};

function createApp({ cfg, store, clock = () => Date.now() }) {
  tg.init(cfg.botToken);
  const seenUpdates = []; // Telegram repeats an update if we answer slowly: never do the same tap twice
  const tellAdmins = (text, extra) => {
    for (const id of cfg.adminIds) tg.send(id, text, extra).catch(() => {});
  };

  const ipLimit = new sec.RateLimiter({ windowMs: 60000, max: cfg.ipPerMin });
  // flood guard: an address that sends 3x more than the normal limit is banned for 15 minutes
  const floodLimit = new sec.RateLimiter({ windowMs: 60000, max: cfg.ipPerMin * 3 });
  let inFlight = 0; // requests being worked on right now
  const userLimit = new sec.RateLimiter({ windowMs: 10000, max: cfg.userPer10s });
  const loginLimit = new sec.RateLimiter({ windowMs: 60000, max: 20 });
  const promoLimit = new sec.RateLimiter({ windowMs: 60000, max: 5 });
  const depLimit = new sec.RateLimiter({ windowMs: 60000, max: 6 });
  const wdLimit = new sec.RateLimiter({ windowMs: 60000, max: 5 });
  const adLimit = new sec.RateLimiter({ windowMs: 60000, max: 30 });
  const tkLimit = new sec.RateLimiter({ windowMs: 60000, max: 40 });
  const tkPayLimit = new sec.RateLimiter({ windowMs: 60000, max: 8 });
  const tgrLimit = new sec.RateLimiter({ windowMs: 60000, max: 20 });
  const penalty = new sec.Penalty({ strikes: 20, windowMs: 600000, banMs: 900000 });

  function tooMany(r) {
    return new HttpError(429, 'rate_limited', 'Too fast, slow down a little', { retry: r.retryAfterSec });
  }

  async function route(req, res) {
    const now = clock();
    sec.setSecurityHeaders(res);

    const path = (req.url || '/').split('?')[0];
    if (path.length > 100) throw new HttpError(414, 'bad_url', 'URL too long');

    // health check (for UptimeRobot / Render). No data, no database.
    if (path === '/healthz') return send(res, 200, 'ok');

    const ip = sec.clientIp(req, cfg.ipSource);
    if (penalty.isBanned(ip, now)) throw new HttpError(429, 'blocked', 'Too many bad requests. Try later.', { retry: 600 });

    if (cfg.originSecret && !sec.timingSafeEq(req.headers['x-origin-secret'] || '', cfg.originSecret)) {
      throw new HttpError(403, 'forbidden', 'Forbidden');
    }

    if (!floodLimit.hit(ip, now).allowed) {
      penalty.ban(ip, now);
      console.log(JSON.stringify({ level: 'warn', msg: 'flood: address banned for 15 minutes', ip }));
      throw new HttpError(429, 'blocked', 'Too many bad requests. Try later.', { retry: 900 });
    }
    const r = ipLimit.hit(ip, now);
    if (!r.allowed) throw tooMany(r);

    // task logo picture (public, cached by the phone for a week; the address changes when the logo changes)
    if (path === '/api/logo' && req.method === 'GET') {
      const id = String(new URL(req.url, 'http://x').searchParams.get('id') || '');
      const t = /^t[a-z0-9]{6,12}$/.test(id) ? await store.taskGet(id) : null;
      const pic = t && /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(String(t.logo || ''));
      if (!pic) return send(res, 404, 'no logo');
      const buf = Buffer.from(pic[2], 'base64');
      res.writeHead(200, { 'Content-Type': pic[1], 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=604800, immutable' });
      return res.end(buf);
    }

    // CORS: only our own website may call the API from a browser
    const origin = req.headers.origin;
    if (origin) {
      if (!cfg.allowedOrigins.includes(origin)) throw new HttpError(403, 'origin_not_allowed', 'Origin not allowed');
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
      res.setHeader('Access-Control-Max-Age', '86400');
    }
    if (req.method === 'OPTIONS') return send(res, 204, '');

    const m = /^\/api\/([a-z]{3,10})$/.exec(path);
    const name = m ? m[1] : null;

    // Adsgram Reward URL (server to server): .../api/adsgram?userid=[userId]&type=reward|task&secret=WORD
    if (name === 'adsgram') {
      const q = new URL(req.url, 'http://x').searchParams;
      const uidQ = Number(q.get('userid'));
      const type = ['task', 'pond'].includes(q.get('type')) ? q.get('type') : 'reward';
      if (!cfg.adsgramSecret || !sec.timingSafeEq(String(q.get('secret') || ''), cfg.adsgramSecret)) throw new HttpError(403, 'forbidden', 'Forbidden');
      if (!Number.isInteger(uidQ) || uidQ <= 0) throw new HttpError(400, 'bad_request', 'Bad user');
      await store.adGrant(uidQ, type);
      console.log(JSON.stringify({ level: 'info', msg: 'adsgram s2s received', type, uid: uidQ }));
      return send(res, 200, { ok: true });
    }

    // Telegram webhook of the admin bot (only Telegram knows the secret word)
    if (name === 'bot') {
      if (req.method !== 'POST') throw new HttpError(405, 'bad_method', 'Use POST');
      if (!cfg.webhookSecret || !cfg.adminIds.length) throw new HttpError(503, 'bot_off', 'Bot is not set up');
      if (!sec.timingSafeEq(String(req.headers['x-telegram-bot-api-secret-token'] || ''), cfg.webhookSecret)) {
        penalty.strike(ip, now);
        throw new HttpError(403, 'forbidden', 'Forbidden');
      }
      const upd = await readJson(req, MAX_BOT_BODY);
      send(res, 200, { ok: true }); // answer Telegram at once, work in the background
      if (typeof upd.update_id === 'number') {
        if (seenUpdates.includes(upd.update_id)) return;
        seenUpdates.push(upd.update_id);
        if (seenUpdates.length > 300) seenUpdates.shift();
      }
      admin.handleUpdate(upd, { store, cfg }).catch((e) => console.error(JSON.stringify({ level: 'error', msg: 'bot: ' + String(e && e.message).slice(0, 300) })));
      return;
    }

    const isAction = name && Object.prototype.hasOwnProperty.call(game.ACTIONS, name);
    const isTask = !!name && TASK_API.has(name);
    if (!name || (name !== 'login' && !isAction && !isTask)) {
      penalty.strike(ip, now); // scanners and attack tools guess addresses
      throw new HttpError(404, 'not_found', 'Not found');
    }
    if (req.method !== 'POST') throw new HttpError(405, 'bad_method', 'Use POST', {});

    const body = await readJson(req);

    // who is this? (signature made by Telegram)
    const auth = String(req.headers.authorization || '');
    if (!auth.startsWith('tma ')) {
      penalty.strike(ip, now);
      throw new HttpError(401, 'unauthorized', 'Open the game from Telegram');
    }
    const v = verifyInitData(auth.slice(4), cfg.botToken, cfg.authMaxAgeSec, now);
    if (!v.ok) {
      penalty.strike(ip, now);
      if (v.code === 'expired') throw new HttpError(401, 'expired', 'Session expired. Close and reopen the game.');
      if (v.code === 'server_misconfigured') throw new HttpError(500, 'server_error', 'Server setup problem');
      throw new HttpError(401, 'unauthorized', 'Open the game from Telegram');
    }
    const uid = v.user.id;

    const ur = userLimit.hit('u' + uid, now);
    if (!ur.allowed) throw tooMany(ur);
    if (name === 'login') {
      const lr = loginLimit.hit('u' + uid, now);
      if (!lr.allowed) throw tooMany(lr);
    }
    if (name === 'promo') {
      const pr = promoLimit.hit('u' + uid, now);
      if (!pr.allowed) throw tooMany(pr);
    }

    if (name === 'withdraw') {
      const wr = wdLimit.hit('u' + uid, now);
      if (!wr.allowed) throw tooMany(wr);
    }
    if (name === 'adstart' || name === 'adview' || name === 'adtstart' || name === 'adtview' || name === 'pondad') {
      if (!cfg.adsEnabled) throw new HttpError(503, 'no_ads', 'Ads are not available yet');
      const ar = adLimit.hit('u' + uid, now);
      if (!ar.allowed) throw tooMany(ar);
    }

    // ---------- Tasks page ----------
    if (isTask) {
      const lim = (name === 'tgrass' || name === 'traffy' ? tgrLimit : name === 'tkcheck' || name === 'tkcancel' || name === 'tkpkg' || name === 'tkverify' ? tkPayLimit : tkLimit).hit('u' + uid, now);
      if (!lim.allowed) throw tooMany(lim);
      const user = await store.get(uid);
      if (!user) throw new game.GameError('no_player', 'Player not found');
      if (user.banned) throw new game.GameError('banned', 'Account blocked');
      game.migrate(user, now);
      const ctx = { store, cfg, uid, now, user, lang: v.user.lang, premium: v.user.premium };
      let out;
      if (name === 'evclaim') {
        const r = await events.claim(ctx, body);
        return send(res, 200, { ok: true, now, message: r.message, event: r.view, state: game.publicState(r.doc) });
      }
      if (name === 'event') out = { event: await events.get(ctx) };
      else if (name === 'evstart') out = await events.start(ctx, body);
      else if (name === 'tasks') out = await tasks.list(ctx, body);
      else if (name === 'taskstart') out = await tasks.start(ctx, body);
      else if (name === 'taskdone') {
        const r = await tasks.finish(ctx, body);
        if (r.doc.ref) await payCommission(store, uid, r.doc.ref, r.reward, now, (await settings(store, cfg)).bonus); // inviter's % of the task reward
        if (r.owner && r.closed) tg.send(r.owner, '✅ Your task is finished: every completion was used. Create a new one to get more users!').catch(() => {});
        return send(res, 200, { ok: true, now, message: r.message, state: game.publicState(r.doc) });
      } else if (name === 'tkverify') out = await tasks.verifyBot(ctx, body);
      else if (name === 'tkpkg') out = await tasks.create(ctx, body);
      else if (name === 'tkmine') out = await tasks.mine(ctx);
      else if (name === 'tkcheck' || name === 'tkcancel') {
        out = name === 'tkcheck' ? await tasks.check(ctx, undefined, body.id) : await tasks.cancel(ctx);
        if (out.paid && !out.already) tellAdmins(`🛒 <b>Sponsor task bought</b>\n👤 ${tg.esc(user.name)} · <code>${uid}</code>\n📌 ${tg.esc(out.task.title)}\n🔗 ${tg.esc(out.task.link)}\n✅ ${out.task.max} completions · 💎 ${out.ton} Gram`);
      } else if (name === 'leaders') out = await leaders.get(ctx);
      else if (name === 'traffy') {
        const bonus = (await settings(store, cfg)).bonus;
        out = await traffy.handle(ctx, body, bonus);
        if (out.doc) {
          const doc = out.doc;
          delete out.doc;
          if (out.reward > 0 && doc.ref) await payCommission(store, uid, doc.ref, out.reward, now, bonus);
          return send(res, 200, Object.assign({ ok: true, now, state: game.publicState(doc) }, out));
        }
      }
      else if (name === 'tgrass') {
        out = await tasks.tgrass(ctx, body);
        if (out.doc) {
          const doc = out.doc;
          delete out.doc;
          if (out.status === 'paid' && doc.ref) await payCommission(store, uid, doc.ref, out.reward, now, (await settings(store, cfg)).bonus);
          return send(res, 200, Object.assign({ ok: true, now, state: game.publicState(doc) }, out));
        }
      }
      return send(res, 200, Object.assign({ ok: true, now }, out));
    }

    if (name === 'login') {
      // device id + IP are saved as hashes (never raw) and used for the "max accounts per device" rule
      const devRaw = typeof body.dev === 'string' && /^[a-f0-9]{32}$/.test(body.dev) ? body.dev : '';
      const hash = (x) => crypto.createHash('sha256').update(x + '|' + cfg.botToken).digest('hex').slice(0, 32);
      const fpRaw = typeof body.fp === 'string' && /^[a-f0-9]{32}$/.test(body.fp) ? body.fp : '';
      const extra = { dev: devRaw ? hash('d' + devRaw) : '', fp: fpRaw ? hash('f' + fpRaw) : '', ipH: ip && ip !== 'unknown' ? hash('i' + ip) : '' };
      // NEW players only: Cloudflare check, then the account limits. Players who already have an account are never asked.
      if (!(await store.get(uid))) {
        if (cfg.turnstileSecret) {
          const token = typeof body.ts === 'string' ? body.ts.slice(0, 2100) : '';
          if (!token) throw new HttpError(403, 'verify', 'Quick check needed');
          const okTs = await verifyTurnstile(cfg.turnstileSecret, token, ip);
          if (okTs === null) throw new HttpError(503, 'verify_down', 'Check service is busy, try again in a minute');
          if (!okTs) throw new HttpError(403, 'verify', 'Check failed, try again');
        }
        try {
          console.log(JSON.stringify({ level: 'info', msg: 'new player check', maxDev: cfg.maxPerDevice, maxFp: cfg.maxPerFp, dev: extra.dev ? await store.countBy('dev', extra.dev) : -1, fpIp: extra.fp && extra.ipH ? await store.countWhere({ fp: extra.fp, ipH: extra.ipH }) : -1, ip: extra.ipH ? 1 : 0 }));
        } catch (e) { /* log only */ }
        if (cfg.maxPerDevice > 0) {
          if (!extra.dev) throw new HttpError(400, 'bad_request', 'Please reopen the game');
          if ((await store.countBy('dev', extra.dev)) >= cfg.maxPerDevice) throw new HttpError(403, 'multi', 'Too many accounts on this device');
        }
        // same phone (hardware fingerprint) + same internet address: catches the 3rd account made with another Telegram account on one phone
        if (cfg.maxPerFp > 0 && extra.fp && extra.ipH && (await store.countWhere({ fp: extra.fp, ipH: extra.ipH })) >= cfg.maxPerFp) throw new HttpError(403, 'multi', 'Too many accounts on this device');
        if (cfg.maxPerIp > 0 && extra.ipH && (await store.countBy('ipH', extra.ipH)) >= cfg.maxPerIp) throw new HttpError(403, 'multi', 'Too many accounts on this connection');
      }
      const doc = await loginPlayer(store, v.user, v.startParam, now, extra);
      if (doc.banned) throw new HttpError(403, 'banned', 'Account blocked');
      const S = await settings(store, cfg);
      return send(res, 200, {
        ok: true,
        now,
        me: { id: doc._id, name: doc.name, username: doc.username, joined: doc.created, vip: (doc.depN || 0) > 0 },
        config: Object.assign(game.publicConfig({
          deposit: cfg.depositAddress && S.depositOn ? { address: cfg.depositAddress, rate: S.goldPerTon } : null,
          adsOn: cfg.adsEnabled,
          withdrawOn: S.withdrawOn,
          bonus: S.bonus,
        }), {
          tk: {
            create: !!cfg.depositAddress,
            reward: tasks.USER_TASK_REWARD,
            packs: Object.values(tasks.PACKAGES).map((p) => ({ count: p.count, ton: p.nano / 1e9 })),
            tgrass: cfg.tgrassKey ? { min: tasks.TGRASS.min, max: tasks.TGRASS.max, limit: tasks.TGRASS.daily } : null,
            traffy: cfg.traffyKey && traffy.settingsOf(S.bonus).on ? { reward: traffy.settingsOf(S.bonus).reward, limit: traffy.settingsOf(S.bonus).daily } : null,
            maxOpen: tasks.MAX_OPEN_USER_TASKS,
          },
        }),
        state: game.publicState(doc),
      });
    }

    // Deposit check: the server itself reads the blockchain. The player's request body is NOT used.
    // The admin's settings (fish limits, ad limits, rewards, promo codes) are loaded for EVERY game action and always
    // overwrite anything the player put in "bonus". (Before: buy / adstart / adview did not get them, so a player could
    // send his own "bonus" and break the fish limit and the daily ad limit, and the admin's settings were ignored there.)
    const S = await settings(store, cfg);
    let params = Object.assign({}, body, { bonus: S.bonus, noAd: !cfg.adsEnabled });
    if (name === 'checkdep') {
      if (!cfg.depositAddress) throw new HttpError(503, 'no_deposit', 'Deposit is not available yet');
      if (!S.depositOn) throw new HttpError(503, 'deposits_off', 'Deposits are paused for a short time');
      const dr = depLimit.hit('u' + uid, now);
      if (!dr.allowed) throw tooMany(dr);
      let txs;
      try {
        txs = await deposit.fetchIncoming(cfg);
      } catch (e) {
        console.error(JSON.stringify({ level: 'warn', msg: 'deposit lookup failed: ' + String(e && e.message).slice(0, 120) }));
        throw new HttpError(502, 'chain_busy', 'Could not read payments right now, try again in a minute');
      }
      const memo = 'pm' + uid;
      params = { txs: txs.filter((t) => t.comment === memo), rate: S.goldPerTon };
    }

    // Admin promo code: reserve one use FIRST (atomic in the database), so the "max players" limit is exact even when
    // many players tap the code at the same moment. If the player cannot get the gift, the use is given back below.
    // (Before: the use was counted after paying, and the limit was read from a 15-second cache -> a code with max 100
    // could be used far more than 100 times right after it was posted in the channel.)
    let promoReserved = '';
    if (name === 'promo') {
      const code = typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
      if (/^[A-Z0-9]{1,32}$/.test(code) && game.PROMOS[code] === undefined && Object.prototype.hasOwnProperty.call(game.promoTable(S.bonus), code)) {
        if (!(await store.promoTake(code))) throw new game.GameError('promo_full', 'This promo code has reached its limit');
        promoReserved = code;
      }
    }

    let adReserved = null; // Adsgram reward confirmed by Adsgram itself (needs ADSGRAM_S2S=1 in .env)
    if (cfg.adsgramS2s && (name === 'adview' || name === 'adtview')) {
      const type = name === 'adtview' && body.id === 'adtask' ? 'task' : name === 'adview' || body.id === 'adsgram' ? 'reward' : '';
      if (type) {
        if (!(await store.adTake(uid, type, 10 * 60 * 1000))) throw new game.GameError('no_ad', 'Ad reward is not confirmed yet. Wait a few seconds and try again.');
        adReserved = type;
      }
    }

    // ponds 4-6: the Adsgram ad must have been confirmed by Adsgram itself (needs POND_S2S=1 in .env)
    if (name === 'collect' && cfg.pondS2s && cfg.adsEnabled && game.S2S_PONDS.includes(body.pond)) {
      if (!(await store.adTake(uid, 'pond', 10 * 60 * 1000))) throw new game.GameError('no_ad', 'Ad reward is not confirmed yet. Wait a few seconds and try again.');
      adReserved = 'pond';
    }

    let boughtGold = 0; // gold added by this deposit check (for the inviter's commission)
    let coinsGot = 0; // gold this action earned (daily login, task, reward ad)
    let coinsSpent = 0; // gold this action spent (buying fish or feed)
    let pondGot = 0; // $POND collected from a pond (for the inviter's $POND commission)
    let saved;
    try {
      saved = await mutate(
        store,
        uid,
        (d) => {
          if (d.banned) throw new game.GameError('banned', 'Account blocked');
          if (d.locked && game.LOCK_BLOCKED.includes(name)) throw new game.GameError('locked', 'Your account is under review. Contact support.');
          if (name === 'withdraw' && !S.withdrawOn) throw new game.GameError('paused', 'Withdrawals are paused for a short time.');
          d.seenAt = new Date(now);
          const before = d.depGold || 0;
          const coins0 = d.coins;
          const pnd0 = d.pnd || 0;
          const msg = game.ACTIONS[name](d, params, now);
          events.onAction(d, name, params, now); // count it for the Event Pass
          boughtGold = (d.depGold || 0) - before;
          coinsGot = Math.max(0, d.coins - coins0);
          coinsSpent = Math.max(0, coins0 - d.coins);
          pondGot = name === 'collect' ? Math.max(0, (d.pnd || 0) - pnd0) : 0;
          return msg;
        },
        now
      );
    } catch (e) {
      if (promoReserved) await store.promoGive(promoReserved).catch(() => {});
      if (adReserved) await store.adGrant(uid, adReserved).catch(() => {});
      throw e;
    }
    const { doc, result } = saved;
    // pay the inviter. The player's deposit is already saved, so a problem here must not fail the request.
    if (boughtGold > 0 && doc.ref) {
      try {
        const R = game.refCfg(S.bonus); // the admin's % for level 1 / 2 / 3
        await payChain(store, doc.ref, uid, now, (lv, d) => game.creditCommission(d, boughtGold, now, lv === 0 ? uid : null, R.pct[lv], lv));
      } catch (e) {
        console.error(JSON.stringify({ level: 'warn', msg: `commission failed: inviter ${doc.ref}, gold ${boughtGold}: ${String(e && e.message).slice(0, 120)}` }));
      }
    }
    // Referral commission (default 5%) for the inviter: from the friend's TASK / DAILY rewards and from the gold spent on FISH and FEED
    if (doc.ref) {
      const base = name === 'buy' || name === 'buyfeed' ? coinsSpent : name === 'daily' || name === 'task' || name === 'adtview' ? coinsGot : 0;
      if (base > 0) await payCommission(store, uid, doc.ref, base, now, S.bonus);
    }
    if (doc.ref && pondGot > 0) await payPondCommission(store, uid, doc.ref, pondGot, now, S.bonus);
    // tell the admin about money moving (fire and forget)
    if (name === 'withdraw') {
      // every withdrawal request gets the next serial number (#1, #2, #3 ...). Saved on the request itself, so it never changes.
      const w0 = doc.wd[0];
      try {
        const no = await store.nextSeq('wd');
        await mutate(store, uid, (d) => { const x = (d.wd || []).find((q) => q.id === w0.id); if (x) x.no = no; return ''; }, now);
        w0.no = no;
        tg.send(uid, `⏳ <b>Withdrawal request #${no} received</b>\n\n🌊 <b>Amount:</b> ${w0.amt} $POND\n💎 <b>You will get:</b> ${w0.ton.toFixed(4)} Gram\n\nWe will send you a message as soon as it is approved.`).catch(() => {});
        // the admins get the full card (fish, refer, paid before ...) with the Approve / Reject buttons right on it
        if (cfg.adminIds.length) {
          adminBot.wdNotice(store, { uid, name: doc.name, username: doc.username, w: w0 }, now)
            .then((c) => tellAdmins(c.text, { reply_markup: c.kb }))
            .catch(() => tellAdmins(`🆕 <b>New Withdraw Request #${no}</b>\n👤 ${tg.esc(doc.name)} · <code>${uid}</code>\n🌊 ${w0.amt.toLocaleString('en')} $POND → <b>${w0.ton.toFixed(4)} Gram</b>`, { reply_markup: { inline_keyboard: [[{ text: '💸 Open withdrawals', callback_data: 'a_wd:0' }]] } }));
        }
      } catch (e) {
        console.error(JSON.stringify({ level: 'warn', msg: 'withdraw serial/notice failed: ' + String(e && e.message).slice(0, 120) }));
      }
    }
    if (name === 'checkdep' && boughtGold > 0 && cfg.adminIds.length) {
      const d0 = doc.deps[0];
      tellAdmins(`💰 <b>Gold deposit</b>\n👤 ${tg.esc(doc.name)} · <code>${uid}</code>\n💎 ${d0 ? d0.ton : '?'} Gram → ${result}`);
    }
    return send(res, 200, { ok: true, now, message: result || '', state: game.publicState(doc) });
  }

  return async function handler(req, res) {
    // overload guard: answer "busy" at once instead of letting a flood fill the memory and the database
    if (inFlight >= MAX_IN_FLIGHT) {
      res.writeHead(503, { 'Retry-After': '5', Connection: 'close' });
      return res.end();
    }
    inFlight += 1;
    try {
      await route(req, res);
    } catch (e) {
      if (e instanceof HttpError) {
        const headers = e.extra.retry ? { 'Retry-After': String(e.extra.retry) } : undefined;
        if (e.status === 413) res.once('finish', () => req.destroy());
        return send(res, e.status, { ok: false, error: e.code, message: e.message }, headers);
      }
      if (e instanceof game.GameError) {
        return send(res, STATUS[e.code] || 400, { ok: false, error: e.code, message: e.message });
      }
      // never show internal details to the outside
      console.error(JSON.stringify({ level: 'error', msg: String(e && e.message).slice(0, 300) }));
      return send(res, 500, { ok: false, error: 'server_error', message: 'Something went wrong' });
    } finally {
      inFlight -= 1;
    }
  };
}

module.exports = { createApp };

// FILE PATH: /api-routes.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// The API: receives requests from the game, checks them, runs the game rules, saves, answers.
// Order of checks for every request (cheap checks first, so attackers cost us almost nothing):
//   1 blocked IP?  2 secret header from Cloudflare?  3 IP rate limit  4 allowed website (CORS)
//   5 body size/format  6 Telegram signature  7 per-player rate limit  8 game rules

const game = require('./lib-game');
const { verifyInitData } = require('./lib-telegram');
const { mutate, loginPlayer } = require('./lib-store');
const sec = require('./lib-security');
const deposit = require('./lib-deposit');

class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra || {};
  }
}

const MAX_BODY = 2048;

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

function readBody(req) {
  return new Promise((resolve, reject) => {
    const cl = Number(req.headers['content-length']);
    if (cl > MAX_BODY) return reject(new HttpError(413, 'too_large', 'Request too large'));
    const chunks = [];
    let size = 0;
    let failed = false;
    req.on('data', (c) => {
      if (failed) return;
      size += c.length;
      if (size > MAX_BODY) {
        failed = true;
        reject(new HttpError(413, 'too_large', 'Request too large'));
      } else chunks.push(c);
    });
    req.on('end', () => !failed && resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', (e) => !failed && reject(e));
  });
}

async function readJson(req) {
  if (req.method !== 'POST') return {};
  const ct = String(req.headers['content-type'] || '');
  const raw = await readBody(req);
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
  no_player: 409,
  busy: 503,
};

function createApp({ cfg, store, clock = () => Date.now() }) {
  const ipLimit = new sec.RateLimiter({ windowMs: 60000, max: cfg.ipPerMin });
  const userLimit = new sec.RateLimiter({ windowMs: 10000, max: cfg.userPer10s });
  const loginLimit = new sec.RateLimiter({ windowMs: 60000, max: 20 });
  const promoLimit = new sec.RateLimiter({ windowMs: 60000, max: 5 });
  const depLimit = new sec.RateLimiter({ windowMs: 60000, max: 6 });
  const wdLimit = new sec.RateLimiter({ windowMs: 60000, max: 5 });
  const adLimit = new sec.RateLimiter({ windowMs: 60000, max: 30 });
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

    const r = ipLimit.hit(ip, now);
    if (!r.allowed) throw tooMany(r);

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
    const isAction = name && Object.prototype.hasOwnProperty.call(game.ACTIONS, name);
    if (!name || (name !== 'login' && !isAction)) throw new HttpError(404, 'not_found', 'Not found');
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
    if (name === 'adstart' || name === 'adview') {
      if (!cfg.adsEnabled) throw new HttpError(503, 'no_ads', 'Ads are not available yet');
      const ar = adLimit.hit('u' + uid, now);
      if (!ar.allowed) throw tooMany(ar);
    }

    if (name === 'login') {
      const doc = await loginPlayer(store, v.user, v.startParam, now);
      if (doc.banned) throw new HttpError(403, 'banned', 'Account blocked');
      return send(res, 200, {
        ok: true,
        now,
        me: { id: doc._id, name: doc.name, username: doc.username },
        config: game.publicConfig({
          deposit: cfg.depositAddress ? { address: cfg.depositAddress, rate: cfg.coinPerTon } : null,
          adsOn: cfg.adsEnabled,
        }),
        state: game.publicState(doc),
      });
    }

    // Deposit check: the server itself reads the blockchain. The player's request body is NOT used.
    let params = body;
    if (name === 'checkdep') {
      if (!cfg.depositAddress) throw new HttpError(503, 'no_deposit', 'Deposit is not available yet');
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
      params = { txs: txs.filter((t) => t.comment === memo), rate: cfg.coinPerTon };
    }

    const { doc, result } = await mutate(
      store,
      uid,
      (d) => {
        if (d.banned) throw new game.GameError('banned', 'Account blocked');
        return game.ACTIONS[name](d, params, now);
      },
      now
    );
    return send(res, 200, { ok: true, now, message: result || '', state: game.publicState(doc) });
  }

  return async function handler(req, res) {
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
    }
  };
}

module.exports = { createApp };

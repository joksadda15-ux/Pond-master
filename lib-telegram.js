// FILE PATH: /lib-telegram.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Telegram Mini App login check.
// Telegram signs the "initData" with the bot token. Only Telegram (and we) can make a valid
// signature, so nobody can pretend to be another user. Docs:
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app

const crypto = require('node:crypto');

function safeEqualHex(a, b) {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

function cleanName(s) {
  if (typeof s !== 'string') return '';
  // remove control characters and trim; keep names short
  return s.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 32);
}

/**
 * @returns {{ok:true,user:{id:number,name:string,username:string},startParam:string|null,authDate:number}
 *          |{ok:false,code:string}}
 */
function verifyInitData(raw, botToken, maxAgeSec, nowMs) {
  if (typeof raw !== 'string' || raw.length < 20 || raw.length > 4096) return { ok: false, code: 'bad_init_data' };
  if (!botToken) return { ok: false, code: 'server_misconfigured' };

  let params;
  try {
    params = new URLSearchParams(raw);
  } catch (e) {
    return { ok: false, code: 'bad_init_data' };
  }

  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/.test(hash)) return { ok: false, code: 'bad_init_data' };
  params.delete('hash');

  const entries = [...params.entries()].sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');

  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const calc = crypto.createHmac('sha256', secret).update(dataCheckString).digest('hex');
  if (!safeEqualHex(calc, hash)) return { ok: false, code: 'bad_signature' };

  const authDate = Number(params.get('auth_date'));
  if (!Number.isInteger(authDate) || authDate <= 0) return { ok: false, code: 'bad_init_data' };
  const ageSec = Math.floor(nowMs / 1000) - authDate;
  if (ageSec > maxAgeSec) return { ok: false, code: 'expired' };
  if (ageSec < -300) return { ok: false, code: 'bad_init_data' };

  let u;
  try {
    u = JSON.parse(params.get('user') || '');
  } catch (e) {
    return { ok: false, code: 'bad_init_data' };
  }
  if (!u || typeof u !== 'object' || !Number.isSafeInteger(u.id) || u.id <= 0 || u.is_bot === true) {
    return { ok: false, code: 'bad_init_data' };
  }

  const username = typeof u.username === 'string' && /^[A-Za-z0-9_]{1,32}$/.test(u.username) ? u.username : '';
  const sp = params.get('start_param');
  const startParam = sp && /^[0-9]{1,15}$/.test(sp) ? sp : null;

  return {
    ok: true,
    user: { id: u.id, name: cleanName(u.first_name) || 'Player', username, lang: typeof u.language_code === 'string' ? u.language_code.slice(0, 8) : '', premium: u.is_premium === true },
    startParam,
    authDate,
  };
}

module.exports = { verifyInitData };

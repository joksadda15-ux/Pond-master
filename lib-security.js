// FILE PATH: /lib-security.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Small security toolbox: rate limits, bad-login bans, safe headers, client IP.
// (Cloudflare in front of the API is the main shield against big DDoS; this is the second wall.)

const crypto = require('node:crypto');

// Allows `max` hits per `windowMs` for each key (IP address or player id).
class RateLimiter {
  constructor({ windowMs, max, maxKeys = 50000 }) {
    this.windowMs = windowMs;
    this.max = max;
    this.maxKeys = maxKeys;
    this.map = new Map();
    this.timer = setInterval(() => this.sweep(Date.now()), Math.max(windowMs, 10000));
    this.timer.unref();
  }
  hit(key, now) {
    let e = this.map.get(key);
    if (!e || now - e.start >= this.windowMs) {
      if (!e && this.map.size >= this.maxKeys) this.evict();
      e = { start: now, count: 0 };
      this.map.set(key, e);
    }
    e.count += 1;
    if (e.count > this.max) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((e.start + this.windowMs - now) / 1000)) };
    }
    return { allowed: true, retryAfterSec: 0 };
  }
  sweep(now) {
    for (const [k, e] of this.map) if (now - e.start >= this.windowMs) this.map.delete(k);
  }
  evict() {
    // memory protection: drop the oldest 10% when too many keys
    let n = Math.ceil(this.maxKeys / 10);
    for (const k of this.map.keys()) {
      this.map.delete(k);
      if (--n <= 0) break;
    }
  }
}

// Counts failed logins per IP. Too many -> that IP is blocked for a while.
class Penalty {
  constructor({ strikes = 20, windowMs = 600000, banMs = 900000, maxKeys = 50000 } = {}) {
    this.strikes = strikes;
    this.windowMs = windowMs;
    this.banMs = banMs;
    this.maxKeys = maxKeys;
    this.map = new Map();
    this.timer = setInterval(() => this.sweep(Date.now()), 60000);
    this.timer.unref();
  }
  isBanned(key, now) {
    const e = this.map.get(key);
    return !!(e && e.until && e.until > now);
  }
  ban(key, now) {
    if (!this.map.has(key) && this.map.size >= this.maxKeys) this.map.delete(this.map.keys().next().value);
    this.map.set(key, { start: now, count: this.strikes, until: now + this.banMs });
  }
  strike(key, now) {
    let e = this.map.get(key);
    if (!e || (!e.until && now - e.start >= this.windowMs) || (e.until && e.until <= now)) {
      if (!e && this.map.size >= this.maxKeys) this.map.delete(this.map.keys().next().value);
      e = { start: now, count: 0, until: 0 };
      this.map.set(key, e);
    }
    e.count += 1;
    if (e.count >= this.strikes) e.until = now + this.banMs;
  }
  sweep(now) {
    for (const [k, e] of this.map) {
      if (e.until ? e.until <= now : now - e.start >= this.windowMs) this.map.delete(k);
    }
  }
}

function timingSafeEq(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// mode 'cf'     : behind Cloudflare (use CF-Connecting-IP)
// mode 'xff'    : behind some other proxy (first X-Forwarded-For)
// mode 'socket' : direct
function clientIp(req, mode) {
  const h = req.headers;
  if (mode === 'cf' && typeof h['cf-connecting-ip'] === 'string') return h['cf-connecting-ip'].trim().slice(0, 64);
  if (mode === 'xff' && typeof h['x-forwarded-for'] === 'string') {
    return h['x-forwarded-for'].split(',')[0].trim().slice(0, 64);
  }
  // 'cf' without the Cloudflare header: X-Forwarded-For can be faked by the sender to dodge the limits.
  // It is trusted only when our own proxy on this server added it (then the LAST address is the real one).
  const sock = (req.socket && req.socket.remoteAddress) || '';
  if (mode === 'cf' && typeof h['x-forwarded-for'] === 'string' && /^(::1|127\.|::ffff:127\.)/.test(sock)) {
    return h['x-forwarded-for'].split(',').pop().trim().slice(0, 64);
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

// headers for every API answer
function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
}

module.exports = { RateLimiter, Penalty, timingSafeEq, clientIp, setSecurityHeaders };

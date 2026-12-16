// FILE PATH: /lib-game.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// ALL game rules live here (on the server), so players cannot cheat by editing the app.
// Everything in this file is "pure": no database, no network. That makes it easy to test.
// To add a new fish / task / promo code later, edit the tables at the top.

const MAX_POND = 6; // the pond holds exactly 6 fish (the 6 species in FISH)
const CAP_HOURS = 8; // pond stores up to 8 hours of income
const MAX_FISH_OWNED = 500;
const HOUR_MS = 3600000;

// id -> { n: name, p: price, i: coins per hour }
const FISH = {
  clown: { n: 'Clownfish', p: 100, i: 12 },
  tang: { n: 'Blue Tang', p: 250, i: 30 },
  turtle: { n: 'Sea Turtle', p: 500, i: 65 },
  koi: { n: 'Red Koi', p: 1000, i: 140 },
  puffer: { n: 'Pufferfish', p: 2000, i: 300 },
  angel: { n: 'Angelfish', p: 4000, i: 650 },
};

const DAILY = [30, 40, 50, 60, 70, 80, 100];

// kind 'manual' = claim right away, 'count' = needs a condition
const TASKS = {
  news: { reward: 20 },
  feed: { reward: 30, check: (s) => s.fed >= 3 },
  three: { reward: 60, check: (s) => s.pond.length >= 3 },
  inv1: { reward: 50, check: (s) => s.friends >= 1 },
  inv3: { reward: 200, check: (s) => s.friends >= 3 },
};

const PROMOS = { REEF200: 200 };

const REFERRAL = { coins: 100, fish: 'clown' };

class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isId = (v) => typeof v === 'string' && /^[a-z0-9_]{1,16}$/.test(v);
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

function fishById(id) {
  if (!isId(id) || !has(FISH, id)) throw new GameError('bad_request', 'Unknown fish');
  return FISH[id];
}

function newState(now) {
  return {
    coins: 300,
    inv: { clown: 1 },
    pond: ['clown'],
    last: now,
    done: {},
    fed: 0,
    friends: 0,
    streak: 0,
    lastDay: '',
    log: [{ t: now, a: 300, l: 'Welcome gift' }],
  };
}

function rate(s) {
  return s.pond.reduce((a, id) => a + (has(FISH, id) ? FISH[id].i : 0), 0);
}
const cap = (s) => rate(s) * CAP_HOURS;
function pending(s, now) {
  const el = Math.max(0, now - s.last);
  return Math.min(cap(s), Math.floor((rate(s) * el) / HOUR_MS));
}

function gain(s, amount, label, now) {
  s.coins += amount;
  s.log.unshift({ t: now, a: amount, l: label });
  if (s.log.length > 30) s.log.length = 30;
}

// pay out waiting pond income, then restart the timer (done before any change to the pond)
function settle(s, now) {
  const p = pending(s, now);
  if (p > 0) gain(s, p, 'Pond income', now);
  s.last = now;
  return p;
}

// ---------- actions: (state, params, now) -> message string ----------

function buy(s, p, now) {
  const f = fishById(p.id);
  const n = p.qty;
  if (!Number.isInteger(n) || n < 1 || n > 10) throw new GameError('bad_request', 'Bad quantity');
  const owned = Object.values(s.inv).reduce((a, b) => a + b, 0);
  if (owned + n > MAX_FISH_OWNED) throw new GameError('limit', 'Fish limit reached');
  const cost = f.p * n;
  if (s.coins < cost) throw new GameError('no_coins', 'Not enough coins');
  settle(s, now);
  gain(s, -cost, 'Purchase · ' + f.n + (n > 1 ? ' ×' + n : ''), now);
  s.inv[p.id] = (s.inv[p.id] || 0) + n;
  const room = MAX_POND - s.pond.length;
  for (let k = 0; k < Math.min(n, room); k++) s.pond.push(p.id);
  return n > room ? 'Pond is full – extra fish wait in your tank' : 'Bought ' + f.n;
}

function put(s, p, now) {
  fishById(p.id);
  const inPond = s.pond.filter((x) => x === p.id).length;
  if ((s.inv[p.id] || 0) <= inPond) throw new GameError('no_spare', 'No spare fish');
  if (s.pond.length >= MAX_POND) throw new GameError('pond_full', 'The pond holds ' + MAX_POND + ' fish');
  settle(s, now);
  s.pond.push(p.id);
  return '';
}

function out(s, p, now) {
  fishById(p.id);
  const i = s.pond.indexOf(p.id);
  if (i < 0) throw new GameError('not_in_pond', 'That fish is not in the pond');
  settle(s, now);
  s.pond.splice(i, 1);
  return '';
}

function collect(s, p, now) {
  const amount = pending(s, now);
  if (!amount) throw new GameError('nothing', 'Nothing to collect yet');
  gain(s, amount, 'Pond income', now);
  s.last = now;
  return '+' + amount + ' coins';
}

// the player fed the fish in the pond (counts for the "feed 3 times" task; no coins involved)
function feed(s) {
  s.fed = Math.min(3, (s.fed || 0) + 1);
  return '';
}

// Deposit: credit coins for TON payments found on the blockchain.
// IMPORTANT: p.txs / p.rate are built by the SERVER (api-routes.js), never taken from the player's request.
function checkdep(s, p, now) {
  const txs = Array.isArray(p.txs) ? p.txs : [];
  const rate = Number(p.rate) || 0;
  if (!Array.isArray(s.depSeen)) s.depSeen = [];
  let total = 0;
  for (const t of txs) {
    if (!t || typeof t.hash !== 'string' || s.depSeen.includes(t.hash)) continue;
    s.depSeen.push(t.hash);
    const coins = Math.floor((Number(t.nano) / 1e9) * rate);
    if (coins >= 1) total += coins;
  }
  if (s.depSeen.length > 200) s.depSeen.splice(0, s.depSeen.length - 200);
  if (total <= 0) throw new GameError('nothing', 'No new payment found yet');
  settle(s, now);
  gain(s, total, 'Deposit', now);
  return '+' + total + ' coins';
}

// players saved when the pond held up to 10 fish: keep the first 6 in the pond (the rest stay owned)
function fixPond(s) {
  if (s.pond.length > MAX_POND) {
    s.pond.length = MAX_POND;
    return true;
  }
  return false;
}

function daily(s, p, now) {
  const today = dayOf(now);
  if (s.lastDay === today) throw new GameError('already', 'Already claimed today');
  const yesterday = dayOf(now - 86400000);
  s.streak = s.lastDay === yesterday ? (s.streak % 7) + 1 : 1;
  s.lastDay = today;
  const r = DAILY[s.streak - 1];
  gain(s, r, 'Daily login', now);
  return '+' + r + ' coins';
}

function task(s, p, now) {
  if (!isId(p.id) || !has(TASKS, p.id)) throw new GameError('bad_request', 'Unknown task');
  const t = TASKS[p.id];
  if (s.done[p.id]) throw new GameError('already', 'Task already done');
  if (t.check && t.check(s)) {
    s.done[p.id] = 1;
    gain(s, t.reward, 'Task reward', now);
    return '+' + t.reward + ' coins';
  }
  if (p.id === 'feed') {
    s.fed = Math.min(3, s.fed + 1);
    return 'Yum! ' + s.fed + '/3';
  }
  if (p.id === 'news') {
    // NOTE: honor system for now. Later we can verify channel membership with the bot.
    s.done.news = 1;
    gain(s, t.reward, 'Task reward', now);
    return '+' + t.reward + ' coins';
  }
  throw new GameError('not_ready', 'Task is not finished yet');
}

function promo(s, p, now) {
  const code = typeof p.code === 'string' ? p.code.trim().toUpperCase() : '';
  if (!/^[A-Z0-9]{1,32}$/.test(code) || !has(PROMOS, code)) throw new GameError('bad_code', 'Invalid code');
  const key = 'promo_' + code;
  if (s.done[key]) throw new GameError('already', 'Code already used');
  s.done[key] = 1;
  gain(s, PROMOS[code], 'Promo code · ' + code, now);
  return '+' + PROMOS[code] + ' coins';
}

// reward for the person who invited a new player
function creditReferral(s, now) {
  settle(s, now);
  s.friends += 1;
  gain(s, REFERRAL.coins, 'Friend joined', now);
  s.inv[REFERRAL.fish] = (s.inv[REFERRAL.fish] || 0) + 1;
  if (s.pond.length < MAX_POND) s.pond.push(REFERRAL.fish);
}

const ACTIONS = { buy, put, out, collect, daily, task, promo, feed, checkdep };

const STATE_KEYS = ['coins', 'inv', 'pond', 'last', 'done', 'fed', 'friends', 'streak', 'lastDay', 'log'];

function publicState(doc) {
  const o = {};
  for (const k of STATE_KEYS) o[k] = doc[k];
  return o;
}

function publicConfig(deposit) {
  return {
    deposit: deposit || null,
    maxPond: MAX_POND,
    capHours: CAP_HOURS,
    catalog: Object.entries(FISH).map(([id, f]) => ({ id, n: f.n, p: f.p, i: f.i })),
    daily: DAILY,
    tasks: Object.entries(TASKS).map(([id, t]) => ({ id, reward: t.reward })),
    referral: REFERRAL,
  };
}

module.exports = {
  GameError,
  ACTIONS,
  FISH,
  MAX_POND,
  newState,
  rate,
  cap,
  pending,
  settle,
  creditReferral,
  fixPond,
  publicState,
  publicConfig,
  dayOf,
};

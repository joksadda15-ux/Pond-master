// FILE PATH: /lib-game.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// ALL game rules live here (on the server), so players cannot cheat by editing the app.
// Everything in this file is "pure": no database, no network. That makes it easy to test.
//
// TWO CURRENCIES
//   gold  (state key: coins) - bought with Gram / earned from tasks. 10,000 gold = $1. Used ONLY to buy fish and feed.
//   $POND (state key: pnd)   - produced by fish when they eat. Can be withdrawn. 100,000 $POND = 1 Gram (gram).
//
// To change a price / reward / limit later, edit the tables at the top.

const crypto = require('node:crypto');

const MAX_FISH_PER_TYPE = 3; // one pond per fish type, at most 3 fish in a pond
const MAX_FISH = 18; // 6 ponds x 3
const MAX_POND = MAX_FISH; // every fish you own swims in the pond (fish are drawn smaller now)

const GOLD_PER_USD = 10000; // 10K gold = $1  (only used for showing prices)
const POND_PER_TON = 100000; // 100K $POND = 1 gram (Gram)
const MIN_WITHDRAW = 2000; // minimum $POND per withdraw
const MAX_PENDING_WD = 3; // a player can have at most 3 unpaid withdraw requests

// SIX PONDS, one per fish type. Every fish in a pond needs 1 of its own feed to start a round.
// After `h` hours the pond has made rw x (number of fish fed) $POND. The player watches an ad to collect it,
// and only then can the pond be fed again. rw can be changed by the admin (Admin > 💧 Pond Rewards).
const PONDS = {
  clown: { rw: 30, h: 1 }, tang: { rw: 50, h: 2 }, turtle: { rw: 100, h: 4 },
  koi: { rw: 200, h: 6 }, puffer: { rw: 400, h: 8 }, angel: { rw: 600, h: 12 },
};
const S2S_PONDS = ['koi', 'puffer', 'angel']; // these collect with an Adsgram reward that Adsgram confirms server to server
const POND_RW_MAX = 100000;
const POND_H_MAX = 72;
function pondCfg(b) {
  const o = b && b.pond && typeof b.pond === 'object' ? b.pond : {};
  const oh = b && b.pondH && typeof b.pondH === 'object' ? b.pondH : {};
  const ok = (v, max) => Number.isInteger(v) && v >= 1 && v <= max;
  const out = {};
  for (const id of Object.keys(PONDS)) out[id] = { rw: ok(o[id], POND_RW_MAX) ? o[id] : PONDS[id].rw, h: ok(oh[id], POND_H_MAX) ? oh[id] : PONDS[id].h };
  return out;
}
// Daily reward-ad tasks (Tasks page > Daily). net -> { max: views per day, reward: gold per view }
// adtask = the special Adsgram "Task" format (<adsgram-task>): a sponsor task, max views per day and gold per completed task.
// adexium = Adexium interstitial (15/day, 5 gold). gigalink = Giga Pub smart link (2/day, 5 gold, `min` = the user must stay away at least this long).
const AD_TASKS = { adsgram: { max: 10, reward: 10 }, giga: { max: 15, reward: 5 }, adexium: { max: 15, reward: 5 }, gigalink: { max: 2, reward: 5, min: 12 * 1000 }, adtask: { max: 5, reward: 15, min: 1000 } };
// ---- Ads the ADMIN can change from the bot (Admin > 📺 Ads Settings). Saved in botSettings.bonus.ads; AD_TASKS above are the DEFAULTS. ----
const AD_MAX_LIMIT = 1000; // biggest daily limit the admin can set
const AD_INT_DEFAULT = { pond: { on: true, first: 60, every: 180 } }; // pond popup ad (seconds)
const okLimit = (v) => Number.isInteger(v) && v >= 1 && v <= AD_MAX_LIMIT;
function adsCfg(b) {
  const a = b && b.ads && typeof b.ads === 'object' ? b.ads : {};
  const out = {};
  for (const id of Object.keys(AD_TASKS)) {
    const base = AD_TASKS[id];
    const o = a.tasks && typeof a.tasks === 'object' && a.tasks[id] && typeof a.tasks[id] === 'object' ? a.tasks[id] : {};
    out[id] = { max: okLimit(o.max) ? o.max : base.max, reward: Number.isInteger(o.reward) && o.reward >= 1 && o.reward <= 100000 ? o.reward : base.reward, on: o.on !== false };
    if (base.min) out[id].min = base.min;
  }
  return out;
}
function adsUi(b) {
  const i = b && b.ads && b.ads.int && typeof b.ads.int === 'object' ? b.ads.int : {};
  const num = (v, lo, hi, d) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
  const p = i.pond && typeof i.pond === 'object' ? i.pond : {};
  return {
    pond: { on: p.on !== false, first: num(p.first, 5, 600, AD_INT_DEFAULT.pond.first), every: num(p.every, 15, 3600, AD_INT_DEFAULT.pond.every) },
  };
}
// ---- Fish limits the ADMIN can change (Admin > 🐟 Fish Limits): how many of each fish a player can own. Default = MAX_FISH_PER_TYPE. ----
const FISH_LIMIT_MAX = 3; // biggest limit the admin can set for one fish
function fishLimits(b) {
  const o = b && b.fish && b.fish.limits && typeof b.fish.limits === 'object' ? b.fish.limits : {};
  const out = {};
  for (const id of Object.keys(FISH)) out[id] = Number.isInteger(o[id]) && o[id] >= 0 && o[id] <= FISH_LIMIT_MAX ? o[id] : MAX_FISH_PER_TYPE;
  return out;
}
// ---- Free-feed ads (feed shop "Watch ad" button): 1 ad = 1 feed. The admin can switch a feed's ads off and change the daily limit. ----
function feedAd(id, b) {
  const base = feedById(id);
  const o = b && b.feedAds && typeof b.feedAds === 'object' && b.feedAds[id] && typeof b.feedAds[id] === 'object' ? b.feedAds[id] : {};
  const on = base.ads > 0 && o.on !== false;
  return { ads: on ? base.ads : 0, adMax: on ? (okLimit(o.max) ? o.max : base.adMax) : 0, on, defMax: base.adMax };
}
// How many of each feed a player can BUY per day. The admin can change it (Admin > 🛒 Feed Buy Limit); FEED.buyMax is the default.
const FEED_BUY_LIMIT_MAX = 1000;
function feedBuyMax(id, b) {
  const v = b && b.feedBuy && typeof b.feedBuy === 'object' ? b.feedBuy[id] : undefined;
  return Number.isInteger(v) && v >= 0 && v <= FEED_BUY_LIMIT_MAX ? v : feedById(id).buyMax;
}
const ADT_MIN_MS = 4 * 1000; // a reward ad view is only accepted if at least this long passed after "adtstart"
const AD_MIN_MS = 8 * 1000; // an ad view is only accepted if at least this long passed after "adstart"

// id -> { n: name, p: price in gold }
const FISH = {
  clown: { n: 'Clownfish', p: 1000 }, // $0.10
  tang: { n: 'Blue Tang', p: 3000 }, // $0.30
  turtle: { n: 'Sea Turtle', p: 7000 }, // $0.70
  koi: { n: 'Red Koi', p: 15000 }, // $1.50
  puffer: { n: 'Pufferfish', p: 30000 }, // $3.00
  angel: { n: 'Angelfish', p: 50000 }, // $5.00
};

// id -> feed
//   p       price in gold
//   min/max $POND the fish makes after eating (happy fish -> near max, unhappy fish -> near min)
//   buyMax  how many you can BUY per day
//   ads     how many ads = 1 free feed (0 = cannot be claimed with ads)
//   adMax   how many ads you can watch per day for this feed
const FEED = {
  normal: { n: 'Normal Feed', p: 10, buyMax: 10, ads: 1, adMax: 10 },
  silver: { n: 'Silver Feed', p: 30, buyMax: 10, ads: 1, adMax: 10 },
  platinum: { n: 'Platinum Feed', p: 70, buyMax: 10, ads: 1, adMax: 10 },
  diamond: { n: 'Diamond Feed', p: 150, buyMax: 10, ads: 1, adMax: 10 },
  crystal: { n: 'Crystal Feed', p: 250, buyMax: 10, ads: 0, adMax: 0 },
  legend: { n: 'Legend Feed', p: 500, buyMax: 10, ads: 0, adMax: 0 },
};

const DAILY = [10, 20, 30, 40, 50, 75, 100]; // gold, Day 1 .. Day 7 (then it starts again from Day 1)

// kind 'manual' = claim right away, 'count' = needs a condition
const TASKS = {
  news: { reward: 20 },
  feed: { reward: 30, check: (s) => s.fed >= 3 },
  three: { reward: 60, check: (s) => s.fishes.length >= 3 },
  // DAILY invite missions: counted from the friends who joined TODAY (s.rd), and can be claimed again every day
  inv1: { reward: 50, check: (s, now) => refToday(s, now) >= 1 },
  inv3: { reward: 200, check: (s, now) => refToday(s, now) >= 3 },
};
const REF_DAILY = ['inv1', 'inv3'];
// how many friends joined with this player's link today (the counter starts again every day)
function refToday(s, now) {
  return s.rd && s.rd.d === dayOf(now) ? Number(s.rd.n) || 0 : 0;
}

// ---- Daily & bonus rewards the ADMIN can change from the bot (Admin > 🎁 Daily & Bonus) ----
// The admin's values are saved in the database (botSettings.bonus). The tables above (DAILY, TASKS) are only the DEFAULTS.
// api-routes.js reads the saved values and hands them to daily() / task() as p.bonus (never taken from the player's request).
const BONUS_MAX = 100000; // biggest reward the admin can set (gold)
const okReward = (v) => Number.isInteger(v) && v >= 1 && v <= BONUS_MAX;

// the 7 daily-login rewards (admin value if it is valid, otherwise the default)
function dailyTable(b) {
  const a = b && Array.isArray(b.daily) ? b.daily : null;
  return a && a.length === DAILY.length && a.every(okReward) ? a.slice() : DAILY.slice();
}
// one built-in daily task: { reward, on, link }
function taskCfg(id, b) {
  const base = TASKS[id];
  const o = b && b.tasks && typeof b.tasks === 'object' && has(b.tasks, id) && b.tasks[id] && typeof b.tasks[id] === 'object' ? b.tasks[id] : {};
  return {
    reward: okReward(o.reward) ? o.reward : base.reward,
    on: o.on !== false,
    link: id === 'news' && typeof o.link === 'string' && /^https?:\/\/[^\s<>"']{4,300}$/i.test(o.link) ? o.link : '',
  };
}

const PROMOS = { REEF200: 200 };

// coins: gold for every new friend. pct: % of the gold a friend buys (Gram deposit) that the inviter gets.
// Referral = 3 levels. Level 1 = the friends you invited, level 2 = the friends of your friends, level 3 = their friends.
// DEFAULTS below; the admin changes them in the bot (Admin > Referral): botSettings.bonus.ref = { coins: [L1, L2, L3], pct: [L1, L2, L3] }.
//  coins = gold the inviter gets when a new friend joins (no fish any more), pct = lifetime % of the gold that friend buys.
const REFERRAL = { coins: 200, pct: 5 };
const REF_GENS = 3;
const REF_DEFAULT = { coins: [200, 0, 0], pct: [5, 0, 0], pond: 2 }; // pond = lifetime % of the $POND a direct friend collects
const REF_COINS_MAX = 100000;
const REF_PCT_MAX = 50;
function refCfg(bonus) {
  const r = bonus && typeof bonus.ref === 'object' && bonus.ref ? bonus.ref : {};
  const coins = [0, 1, 2].map((i) => { const v = Number(r.coins && r.coins[i]); return Number.isFinite(v) && v >= 0 && v <= REF_COINS_MAX ? Math.floor(v) : REF_DEFAULT.coins[i]; });
  const pct = [0, 1, 2].map((i) => { const v = Number(r.pct && r.pct[i]); return Number.isFinite(v) && v >= 0 && v <= REF_PCT_MAX ? Math.round(v * 100) / 100 : REF_DEFAULT.pct[i]; });
  const pv = Number(r.pond === undefined || r.pond === null ? REF_DEFAULT.pond : r.pond);
  const pond = Number.isFinite(pv) && pv >= 0 && pv <= REF_PCT_MAX ? Math.round(pv * 100) / 100 : REF_DEFAULT.pond;
  return { coins, pct, pond };
}
function bumpLv(s, key, i, n) {
  if (!Array.isArray(s[key]) || s[key].length !== REF_GENS) s[key] = [0, 0, 0];
  s[key][i] = (Number(s[key][i]) || 0) + n;
}
const REF_KEEP = 30; // the inviter's document remembers only the last 30 friends (the game shows them page by page)

class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isId = (v) => typeof v === 'string' && /^[a-z0-9_]{1,16}$/.test(v);
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

// random number 0..1 (replaceable in tests)
const rng = { next: () => crypto.randomInt(0, 1000000) / 1000000 };

function fishById(id) {
  if (!isId(id) || !has(FISH, id)) throw new GameError('bad_request', 'Unknown fish');
  return FISH[id];
}
function feedById(id) {
  if (!isId(id) || !has(FEED, id)) throw new GameError('bad_request', 'Unknown feed');
  return FEED[id];
}

const newFish = (id, now) => ({ id, b: now });

function newState(now) {
  return {
    coins: 300,
    pnd: 0,
    fishes: [newFish('clown', now)], // every new player starts with a free Clownfish and 3 Normal Feed
    feed: { normal: 3 },
    ponds: {},
    pad: null,
    day: dayOf(now),
    bought: {},
    ads: {},
    adp: {},
    adt: null,
    adk: {},
    adkt: null,
    done: {},
    fed: 0,
    friends: 0,
    refEarn: 0,
    tk: {},
    streak: 0,
    lastDay: '',
    wd: [],
    log: [{ t: now, a: 300, l: 'Welcome gift' }],
  };
}

// Brings an old player document (from before the two-currency update) up to date. Safe to run many times.
function migrate(s, now) {
  if (!Array.isArray(s.fishes)) {
    s.fishes = [];
    const inv = s.inv && typeof s.inv === 'object' ? s.inv : {};
    for (const id of Object.keys(FISH)) {
      const n = Math.min(MAX_FISH_PER_TYPE, Math.max(0, Math.floor(Number(inv[id]) || 0)));
      for (let k = 0; k < n; k++) s.fishes.push(newFish(id, now || Date.now()));
    }
  }
  delete s.inv;
  delete s.pond;
  delete s.last;
  pruneRent(s, now || Date.now());
  if (!s.tk || typeof s.tk !== 'object') s.tk = {}; // finished tasks of the Tasks page: id -> 1 (once) or the day (daily)
  if (typeof s.pnd !== 'number') s.pnd = 0;
  // friends invited before this update were paid 100 gold each
  if (typeof s.refEarn !== 'number') s.refEarn = (s.friends || 0) * 100;
  if (!s.feed || typeof s.feed !== 'object') s.feed = {};
  if (!s.bought || typeof s.bought !== 'object') s.bought = {};
  if (!s.ads || typeof s.ads !== 'object') s.ads = {};
  if (!s.adp || typeof s.adp !== 'object') s.adp = {};
  if (!Array.isArray(s.wd)) s.wd = [];
  if (!Array.isArray(s.refs)) s.refs = []; // last 30 invited friends: { id, n: name, t: joined, a: gold paid for joining, c: commission gold from this friend }
  if (typeof s.day !== 'string') s.day = '';
  if (!('adt' in s)) s.adt = null;
  if (!s.adk || typeof s.adk !== 'object') s.adk = {};
  if (!('adkt' in s)) s.adkt = null;
  // The tutorial was removed. A player who had not claimed its free gifts yet gets them now, then the old field is deleted.
  if (s.tut && typeof s.tut === 'object') {
    if (!s.tut.f && s.fishes.length < MAX_FISH && !s.fishes.some((f) => f.id === 'clown')) s.fishes.push(newFish('clown', now || Date.now()));
    if (!s.tut.e) s.feed.normal = (s.feed.normal || 0) + 3;
  }
  delete s.tut;
  if (!s.ponds || typeof s.ponds !== 'object') s.ponds = {};
  if (!('pad' in s)) s.pad = null;
  // one-time move from the old "every fish eats alone" system: $POND already being made is paid into the balance
  let old = 0;
  for (const f of s.fishes) {
    if (f.rw > 0) old += f.rw;
    delete f.rw; delete f.at; delete f.until;
  }
  if (old > 0) { if (!Array.isArray(s.log)) s.log = []; gainPond(s, old, 'Fish reward', now || Date.now()); }
  if (s.wd.length > 0) s.wdEver = true;
  pruneHistory(s, now || Date.now());
  pruneAdPromo(s, now || Date.now());
  return s;
}

// new day -> daily limits start again
function dayRoll(s, now) {
  const d = dayOf(now);
  if (s.day !== d) {
    s.day = d;
    s.bought = {};
    s.ads = {};
    s.adp = {};
    s.adt = null;
    s.adk = {};
    s.adkt = null;
  }
}

// ---------- profile history (deposit + withdraw only) ----------
// The player sees the newest HISTORY_SHOW records. Older finished records are cleaned automatically (TTL):
// - deposits: only the newest HISTORY_KEEP stay (totals depN/depTon/depGold are kept for ever)
// - withdrawals: pending / paying / unclear are NEVER removed. Finished ones (paid / rejected) stay for
//   HISTORY_TTL_DAYS days and at most HISTORY_KEEP of them. Removed PAID ones are added to wdOldN/wdOldTon/wdOldPond
//   so the admin totals stay correct.
const HISTORY_SHOW = 15;
const HISTORY_KEEP = 15;
const HISTORY_TTL_DAYS = 30;
// 7-DAY TTL for ad + promo data kept inside the player document (a MongoDB TTL index can only delete whole documents,
// so this small cleanup runs every time the player document is loaded; it costs nothing and needs no database scan).
//  - promo markers  done.promo_<code>: removed 7 days after the code was claimed (an admin code is dead 7 days after it was made, see promo())
//  - earnings log lines "Ad reward" / "Promo code": removed after 7 days
//  - ad counters of an old day (ads / adp / adk / adt / adkt): removed after 7 days (dayRoll already resets them on the next day)
const AD_PROMO_KEEP_DAYS = 7;
function pruneAdPromo(s, now) {
  const limit = now - AD_PROMO_KEEP_DAYS * 86400000;
  if (s.done && typeof s.done === 'object') {
    for (const k of Object.keys(s.done)) {
      if (k.slice(0, 6) !== 'promo_' || has(PROMOS, k.slice(6))) continue; // built-in fixed codes never expire
      const v = s.done[k];
      if (v === 1) s.done[k] = now; // old marker without a date: its 7 days start now
      else if (typeof v === 'number' && v < limit) delete s.done[k];
    }
  }
  if (Array.isArray(s.log)) s.log = s.log.filter((e) => !(e && (e.l === 'Ad reward' || String(e.l).slice(0, 10) === 'Promo code') && e.t < limit));
  if (typeof s.day === 'string' && s.day && s.day < dayOf(limit)) {
    s.ads = {}; s.adp = {}; s.adk = {}; s.adt = null; s.adkt = null;
  }
}
function pruneHistory(s, now) {
  if (Array.isArray(s.deps) && s.deps.length > HISTORY_KEEP) s.deps.length = HISTORY_KEEP;
  if (!Array.isArray(s.wd)) return;
  const limit = (now || Date.now()) - HISTORY_TTL_DAYS * 86400000;
  let settled = 0;
  const keep = [];
  for (const w of s.wd) { // s.wd is newest first
    const open = w.st !== 'paid' && w.st !== 'rejected';
    if (open) { keep.push(w); continue; }
    settled++;
    const when = w.paidAt || w.processedAt || w.t || 0;
    if (settled <= HISTORY_KEEP && when >= limit) { keep.push(w); continue; }
    if (w.st === 'paid') {
      s.wdOldN = (s.wdOldN || 0) + 1;
      s.wdOldTon = (s.wdOldTon || 0) + (w.ton || 0);
      s.wdOldPond = (s.wdOldPond || 0) + (w.amt || 0);
    }
  }
  s.wd = keep;
}

function pushLog(s, amount, label, now, cur) {
  const e = { t: now, a: amount, l: label };
  if (cur) e.c = cur;
  s.log.unshift(e);
  if (s.log.length > 30) s.log.length = 30;
}
function gain(s, amount, label, now) {
  s.coins += amount;
  pushLog(s, amount, label, now);
}
function gainPond(s, amount, label, now) {
  s.pnd += amount;
  pushLog(s, amount, label, now, 'p');
}

// $POND the ponds finished making but the player did not collect yet
function pending(s, now) {
  let a = 0;
  for (const p of Object.values(s.ponds || {})) if (p && p.until <= now) a += p.rw;
  return a;
}
// $POND inside the ponds, finished or not
function inPonds(s) {
  let a = 0;
  for (const p of Object.values(s.ponds || {})) a += (p && p.rw) || 0;
  return a;
}

// reward of an Event Pass task (chosen by the admin). A reward fish is added even when the player already owns the
// maximum of that fish, so the pass can never get stuck (the shop limit for BUYING stays the same).
function eventReward(s, r, now) {
  if (r.t === 'gold') gain(s, r.a, 'Event reward', now);
  else if (r.t === 'pond') gainPond(s, r.a, 'Event reward', now);
  else if (r.t === 'feed') { feedById(r.id); s.feed[r.id] = (s.feed[r.id] || 0) + r.a; }
  else if (r.t === 'fish') { fishById(r.id); s.fishes.push(newFish(r.id, now)); }
  else if (r.t === 'rent') { fishById(r.id); s.fishes.push({ id: r.id, b: now, x: now + r.a * 86400000 }); } // r.a = days

}

// A rented fish (it has an end time x) is removed from the player when its time is over
function pruneRent(s, now) {
  if (Array.isArray(s.fishes) && s.fishes.some((f) => f.x && f.x <= now)) s.fishes = s.fishes.filter((f) => !f.x || f.x > now);
}
// fish of one kind that work in the pond: own fish up to the admin's limit, rented fish on top
function workingFish(s, id, lim) {
  let own = 0, rent = 0;
  for (const f of s.fishes) if (f.id === id) { if (f.x) rent++; else own++; }
  return Math.min(lim, own) + rent;
}

// ---------- actions: (state, params, now) -> message string ----------

function buy(s, p, now) {
  const f = fishById(p.id);
  const n = p.qty === undefined ? 1 : p.qty;
  const lim = fishLimits(p.bonus)[p.id]; // set by the admin (p.bonus comes from the database, never from the player)
  if (!Number.isInteger(n) || n < 1 || n > FISH_LIMIT_MAX) throw new GameError('bad_request', 'Bad quantity');
  const have = s.fishes.filter((x) => x.id === p.id && !x.x).length; // rented fish do not use up the shop limit
  if (have + n > lim) throw new GameError('limit', 'You reached the limit for this fish');
  const cost = f.p * n;
  if (s.coins < cost) throw new GameError('no_coins', 'Not enough coins');
  gain(s, -cost, 'Purchase · ' + f.n + (n > 1 ? ' ×' + n : ''), now);
  for (let k = 0; k < n; k++) s.fishes.push(newFish(p.id, now));
  return 'Bought ' + f.n;
}

function buyfeed(s, p, now) {
  const f = feedById(p.id);
  const n = p.qty === undefined ? 1 : p.qty;
  if (!Number.isInteger(n) || n < 1 || n > 10) throw new GameError('bad_request', 'Bad quantity');
  dayRoll(s, now);
  const done = s.bought[p.id] || 0;
  if (done + n > feedBuyMax(p.id, p.bonus)) throw new GameError('limit', 'Daily buy limit reached');
  const cost = f.p * n;
  if (s.coins < cost) throw new GameError('no_coins', 'Not enough coins');
  gain(s, -cost, 'Purchase · ' + f.n + (n > 1 ? ' ×' + n : ''), now);
  s.bought[p.id] = done + n;
  s.feed[p.id] = (s.feed[p.id] || 0) + n;
  return 'Bought ' + f.n;
}

// Step 1 of watching an ad: the server writes down WHEN the ad started.
function adstart(s, p, now) {
  const f = Object.assign({}, feedById(p.id), feedAd(p.id, p.bonus));
  if (!f.ads) throw new GameError('bad_request', 'This feed cannot be claimed with ads');
  dayRoll(s, now);
  if ((s.ads[p.id] || 0) >= f.adMax) throw new GameError('limit', 'Daily ad limit reached');
  s.adt = { id: p.id, at: now };
  return '';
}

// Step 2: the ad finished. Accepted only if an ad was started, and enough time passed since then.
function adview(s, p, now) {
  const f = Object.assign({}, feedById(p.id), feedAd(p.id, p.bonus));
  if (!f.ads) throw new GameError('bad_request', 'This feed cannot be claimed with ads');
  dayRoll(s, now);
  const t = s.adt;
  if (!t || t.id !== p.id) throw new GameError('no_ad', 'Start the ad first');
  if (now - t.at < AD_MIN_MS) {
    s.adt = null;
    throw new GameError('ad_fast', 'Ad was not watched fully');
  }
  s.adt = null;
  if ((s.ads[p.id] || 0) >= f.adMax) throw new GameError('limit', 'Daily ad limit reached');
  s.ads[p.id] = (s.ads[p.id] || 0) + 1;
  s.adp[p.id] = (s.adp[p.id] || 0) + 1;
  if (s.adp[p.id] >= f.ads) {
    s.adp[p.id] = 0;
    s.feed[p.id] = (s.feed[p.id] || 0) + 1;
    return 'Free ' + f.n + ' received';
  }
  return 'Ad ' + s.adp[p.id] + '/' + f.ads;
}

// Daily reward ads (Adsgram 10x / Giga Pub 15x). Step 1: remember when the ad started.
function adtNet(p) {
  if (!isId(p.id) || !has(AD_TASKS, p.id)) throw new GameError('bad_request', 'Unknown ad task');
  const c = adsCfg(p.bonus)[p.id]; // reward / daily limit / on-off set by the admin (p.bonus comes from the database, never from the player)
  if (!c.on) throw new GameError('ads_off', 'This ad is switched off');
  return c;
}
function adtstart(s, p, now) {
  const c = adtNet(p);
  dayRoll(s, now);
  if (!s.adk || typeof s.adk !== 'object') s.adk = {};
  if ((s.adk[p.id] || 0) >= c.max) throw new GameError('limit', 'Daily ad limit reached');
  s.adkt = { id: p.id, at: now };
  return '';
}
// Step 2: the ad finished. Accepted only if it was started, and enough time passed. Pays gold.
function adtview(s, p, now) {
  const c = adtNet(p);
  dayRoll(s, now);
  if (!s.adk || typeof s.adk !== 'object') s.adk = {};
  const t = s.adkt;
  if (!t || t.id !== p.id) throw new GameError('no_ad', 'Start the ad first');
  s.adkt = null;
  if (now - t.at < (c.min || ADT_MIN_MS)) throw new GameError('ad_fast', 'Ad was not watched fully');
  if ((s.adk[p.id] || 0) >= c.max) throw new GameError('limit', 'Daily ad limit reached');
  s.adk[p.id] = (s.adk[p.id] || 0) + 1;
  gain(s, c.reward, 'Ad reward', now);
  return '+' + c.reward + ' coins';
}

// every fish eats only its own feed (pond 1 -> cheapest feed ... pond 6 -> best feed)
const FISH_FEED = { clown: 'normal', tang: 'silver', turtle: 'platinum', koi: 'diamond', puffer: 'crystal', angel: 'legend' };

function pondId(p) {
  if (!isId(p.pond) || !has(PONDS, p.pond)) throw new GameError('bad_request', 'Unknown pond');
  return p.pond;
}
// feed every fish of ONE pond (1 feed per fish) and start its round
function feedpond(s, p, now) {
  const id = pondId(p);
  const lim = fishLimits(p.bonus)[id]; // the admin's limit: only this many fish work in the pond (extra fish are kept, not deleted)
  if (!lim) throw new GameError('pond_closed', 'This pond is closed for now');
  const n = workingFish(s, id, lim);
  if (!n) throw new GameError('no_fish', 'This pond has no fish. Buy one first.');
  const old = s.ponds[id];
  if (old && old.until <= now) throw new GameError('collect_first', 'Collect this pond first, then feed it again');
  // fish bought after the pond was fed are still hungry: they need their own feed before they earn anything
  const need = old ? n - (old.n || 0) : n;
  if (need <= 0) throw new GameError('not_hungry', 'This pond is already working');
  const feed = feedById(FISH_FEED[id]);
  if ((s.feed[FISH_FEED[id]] || 0) < need) throw new GameError('no_feed', 'You need ' + need + ' × ' + feed.n);
  const c = pondCfg(p.bonus)[id];
  s.feed[FISH_FEED[id]] -= need;
  // adding fish to a working pond starts its timer again, so every fish gets one full round
  s.ponds[id] = { n, rw: (old ? old.rw : 0) + c.rw * need, at: now, until: now + c.h * 3600000 };
  s.fed = Math.min(3, (s.fed || 0) + need);
  p.fedNow = need; // for the Event Pass counter
  return 'Yum!';
}
function readyPond(s, id, now) {
  const pd = s.ponds[id];
  if (!pd) throw new GameError('nothing', 'Feed the fish of this pond first');
  if (pd.until > now) throw new GameError('not_ready', 'This pond is not ready yet');
  return pd;
}
// Step 1 of collecting: the server writes down WHEN the ad started
function pondad(s, p, now) {
  const id = pondId(p);
  readyPond(s, id, now);
  s.pad = { id, at: now };
  return '';
}
// Step 2: the ad finished -> the $POND of this pond goes to the balance.
// p.noAd is set only by the server (ads switched off on the server).
function collect(s, p, now) {
  const id = pondId(p);
  const pd = readyPond(s, id, now);
  if (p.noAd !== true) {
    if (!s.pad || s.pad.id !== id) throw new GameError('no_ad', 'Watch the ad first');
    if (now - s.pad.at < ADT_MIN_MS) throw new GameError('ad_fast', 'Ad was not watched fully');
  }
  s.pad = null;
  delete s.ponds[id];
  gainPond(s, pd.rw, 'Fish reward', now);
  return '+' + pd.rw + ' POND';
}

// Deposit: p.txs = incoming payments with THIS player's comment, read from the blockchain by the server (never from the app).
// p.rate = gold for 1 Gram. Every payment is counted only once (its hash is remembered in depSeen).
function checkdep(s, p, now) {
  const txs = Array.isArray(p.txs) ? p.txs : [];
  const rate = Number(p.rate);
  if (!(rate > 0)) throw new GameError('bad_request', 'Deposit is not available yet');
  if (!Array.isArray(s.deps)) s.deps = [];
  if (!Array.isArray(s.depSeen)) s.depSeen = [];
  const seen = new Set(s.depSeen.concat(s.deps.map((d) => d.hash)));
  let got = 0;
  for (const tx of txs.slice().reverse()) { // oldest first
    if (!tx || !tx.hash || seen.has(tx.hash)) continue;
    const gold = Math.floor((tx.nano * rate) / 1e9);
    if (!(gold >= 1)) continue;
    const ton = tx.nano / 1e9;
    seen.add(tx.hash);
    s.depSeen.unshift(tx.hash);
    s.deps.unshift({ t: now, ton, gold, hash: tx.hash });
    s.depN = (s.depN || 0) + 1;
    s.depTon = (s.depTon || 0) + ton;
    s.depGold = (s.depGold || 0) + gold;
    gain(s, gold, 'Deposit', now);
    got += gold;
  }
  if (s.depSeen.length > 200) s.depSeen.length = 200;
  pruneHistory(s, now);
  return got ? '+' + got + ' coins' : 'No new payment found yet';
}

function withdraw(s, p, now) {
  const amount = p.amount;
  if (!Number.isInteger(amount) || amount < MIN_WITHDRAW) throw new GameError('bad_request', 'Minimum withdraw is ' + MIN_WITHDRAW + ' POND');
  const addr = typeof p.address === 'string' ? p.address.trim() : '';
  const ok = /^[A-Za-z0-9_-]{48}$/.test(addr) || /^-?[0-9]:[0-9a-fA-F]{64}$/.test(addr);
  if (!ok) throw new GameError('bad_address', 'Invalid Gram wallet address');
  if (s.pnd < amount) throw new GameError('no_pond', 'Not enough POND');
  if (s.wd.filter((w) => w.st === 'pending' || w.st === 'paying' || w.st === 'unclear').length >= MAX_PENDING_WD) throw new GameError('limit', 'Wait until your earlier withdraw requests are paid');
  s.pnd -= amount;
  pushLog(s, -amount, 'Withdraw', now, 'p');
  s.wd.unshift({ id: 'w' + now, t: now, amt: amount, ton: amount / POND_PER_TON, addr, st: 'pending' });
  s.wdEver = true; // stays true even after old withdraw records are cleaned
  pruneHistory(s, now);
  return 'Withdraw request sent';
}

function daily(s, p, now) {
  const today = dayOf(now);
  if (s.lastDay === today) throw new GameError('already', 'Already claimed today');
  const yesterday = dayOf(now - 86400000);
  s.streak = s.lastDay === yesterday ? (s.streak % 7) + 1 : 1;
  s.lastDay = today;
  const r = dailyTable(p.bonus)[s.streak - 1];
  gain(s, r, 'Daily login', now);
  return '+' + r + ' coins';
}

function task(s, p, now) {
  if (!isId(p.id) || !has(TASKS, p.id)) throw new GameError('bad_request', 'Unknown task');
  const t = TASKS[p.id];
  const c = taskCfg(p.id, p.bonus); // reward + on/off set by the admin
  if (!c.on) throw new GameError('gone', 'Task is not available any more');
  const isRef = REF_DAILY.includes(p.id);
  const today = dayOf(now);
  if (isRef ? s.done[p.id] === today : s.done[p.id]) throw new GameError('already', isRef ? 'Done for today. Come back tomorrow!' : 'Task already done');
  if (t.check && t.check(s, now)) {
    s.done[p.id] = isRef ? today : 1; // invite missions remember the DAY they were claimed
    gain(s, c.reward, 'Task reward', now);
    return '+' + c.reward + ' coins';
  }
  if (p.id === 'news') {
    // NOTE: honor system for now. Later we can verify channel membership with the bot.
    s.done.news = 1;
    gain(s, c.reward, 'Task reward', now);
    return '+' + c.reward + ' coins';
  }
  throw new GameError('not_ready', 'Task is not finished yet');
}

// promo codes made by the admin (Admin bot > Promo Codes) live in botSettings.bonus.promos:
//   CODE -> { kind: 'gold' | 'pond', amt, max (players that may use it), used, exp (ms, 0 = never), at }   (old codes: { gold, max, used, at })
const PROMO_ADMIN_MAX = 50; // the admin can keep at most this many codes at the same time
const PROMO_POND_MAX = 100000; // biggest $POND reward one code may give (= 1 Gram)
function promoTable(b) {
  return b && b.promos && typeof b.promos === 'object' ? b.promos : {};
}
// what a saved code gives: { kind, amt } (amt 0 = broken entry)
function promoGift(p) {
  if (!p || typeof p !== 'object') return { kind: 'gold', amt: 0 };
  const kind = p.kind === 'pond' ? 'pond' : 'gold';
  const amt = Number(p.amt != null ? p.amt : p.gold);
  const top = kind === 'pond' ? PROMO_POND_MAX : BONUS_MAX;
  return { kind, amt: Number.isInteger(amt) && amt >= 1 && amt <= top ? amt : 0 };
}
function promo(s, p, now) {
  const code = typeof p.code === 'string' ? p.code.trim().toUpperCase() : '';
  if (!/^[A-Z0-9]{1,32}$/.test(code)) throw new GameError('bad_code', 'Invalid code');
  const mine = has(promoTable(p.bonus), code) ? promoTable(p.bonus)[code] : null; // p.bonus comes from the database, never from the player
  const gift = mine ? promoGift(mine) : has(PROMOS, code) ? { kind: 'gold', amt: PROMOS[code] } : { kind: 'gold', amt: 0 };
  if (!gift.amt) throw new GameError('bad_code', 'Invalid code');
  if (mine && Number(mine.exp) > 0 && now > Number(mine.exp)) throw new GameError('promo_exp', 'This promo code has expired');
  if (mine && Number(mine.at) > 0 && now > Number(mine.at) + 7 * 86400000) throw new GameError('promo_exp', 'This promo code has expired'); // every admin code dies 7 days after it was made
  if (mine && Number(mine.max) > 0 && Number(mine.used || 0) >= Number(mine.max)) throw new GameError('promo_full', 'This promo code has reached its limit');
  const key = 'promo_' + code;
  if (s.done[key]) throw new GameError('already', 'Code already used');
  s.done[key] = now; // the claim time: pruneAdPromo() removes this marker after 7 days
  if (gift.kind === 'pond') {
    gainPond(s, gift.amt, 'Promo code · ' + code, now);
    return '+' + gift.amt + ' $POND';
  }
  gain(s, gift.amt, 'Promo code · ' + code, now);
  return '+' + gift.amt + ' coins';
}

// reward for the person who invited a new player (level 1): gold only, no fish. coins = the amount set by the admin.
function creditReferral(s, now, friend, coins) {
  const c = Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : REFERRAL.coins;
  s.friends += 1;
  const day = dayOf(now); // friends invited today (for the daily 1-friend / 3-friends missions)
  if (!s.rd || s.rd.d !== day) s.rd = { d: day, n: 0 };
  s.rd.n += 1;
  bumpLv(s, 'refCnt', 0, 1);
  if (c > 0) {
    s.refEarn = (s.refEarn || 0) + c;
    bumpLv(s, 'refLv', 0, c);
    gain(s, c, 'Friend joined', now);
  }
  // remember the newest friends only (the list never grows past REF_KEEP)
  if (friend && friend.id) {
    if (!Array.isArray(s.refs)) s.refs = [];
    s.refs.unshift({ id: friend.id, n: String(friend.name || '').slice(0, 32), t: now, a: c, c: 0 });
    if (s.refs.length > REF_KEEP) s.refs.length = REF_KEEP;
  }
}
// a friend of a friend (level 2) or their friend (level 3) joined: counts as team member and pays the admin's join reward (default 0)
function creditLevelJoin(s, now, level, coins) {
  if (level < 1 || level >= REF_GENS || s.banned) return;
  bumpLv(s, 'refCnt', level, 1);
  const c = Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 0;
  if (c > 0) {
    s.refEarn = (s.refEarn || 0) + c;
    bumpLv(s, 'refLv', level, c);
    gain(s, c, 'Team joined · L' + (level + 1), now);
  }
}

// ---- Tasks page (exclusive / partner / earn tasks live in the database, see lib-tasks.js) ----
const TK_KEEP = 3000; // a player remembers at most this many finished ONE-TIME tasks (finished daily tasks of earlier days are dropped at once)
function taskIsDone(s, id, daily, now) {
  const v = s.tk && s.tk[id];
  return daily ? v === dayOf(now) : !!v;
}
function taskMark(s, id, daily, now) {
  if (!s.tk || typeof s.tk !== 'object') s.tk = {};
  delete s.tk[id];
  s.tk[id] = daily ? dayOf(now) : 1;
  const today = dayOf(now);
  // a daily task finished on an earlier day is never needed again. Dropping only THESE first keeps every one-time task remembered:
  // (before, the 300 oldest records were forgotten, so a player with 300+ finished tasks could do the oldest ones again and again)
  for (const k of Object.keys(s.tk)) if (s.tk[k] !== 1 && s.tk[k] !== today) delete s.tk[k];
  const keys = Object.keys(s.tk);
  for (let i = 0; i < keys.length - TK_KEEP; i++) delete s.tk[keys[i]];
}

// the inviter's share of the gold a friend bought (rounded down). level 0 = direct friend, 1 and 2 = the next levels.
// pct comes from the admin settings (refCfg). Paid for life, on every gold purchase.
function creditCommission(s, boughtGold, now, friendId, pct, level) {
  level = level || 0;
  const p = Number.isFinite(pct) ? pct : REFERRAL.pct;
  const c = Math.floor((boughtGold * p) / 100);
  if (c < 1 || s.banned) return 0;
  s.refEarn = (s.refEarn || 0) + c;
  bumpLv(s, 'refLv', level, c);
  gain(s, c, level ? 'Referral commission · L' + (level + 1) : 'Referral commission', now);
  // show it next to that friend (level 1 only, and only if the friend is still in the saved friends list)
  if (!level && friendId && Array.isArray(s.refs)) {
    const r = s.refs.find((x) => x.id === friendId);
    if (r) r.c = (r.c || 0) + c;
  }
  return c;
}

// ---- Referral commission: the inviter gets a % of what the friend EARNS from tasks / daily events and SPENDS on fish ----
// Small rewards would round down to 0 (5% of 5 gold), so the part that is not a whole gold yet is kept on the friend
// (s.cmr, in 1/10000 gold) and added to the next time. Returns the whole gold the level-1 inviter gets now.
function commissionGold(s, base, pct, level) {
  const key = level ? 'cmr' + (level + 1) : 'cmr'; // every level keeps its own "not yet a whole gold" rest
  const per = Math.round((Number(pct) || 0) * 100);
  if (per <= 0 || !(base > 0)) return 0;
  const pts = (Number(s[key]) || 0) + Math.floor(base) * per;
  s[key] = pts % 10000;
  return Math.floor(pts / 10000);
}
// the inviter (or the inviter's inviter) receives a ready amount of gold
function creditCommissionAmt(s, c, now, friendId, level) {
  level = level || 0;
  if (!(c >= 1) || s.banned) return 0;
  s.refEarn = (s.refEarn || 0) + c;
  bumpLv(s, 'refLv', level, c);
  gain(s, c, level ? 'Referral commission · L' + (level + 1) : 'Referral commission', now);
  if (!level && friendId && Array.isArray(s.refs)) {
    const r = s.refs.find((x) => x.id === friendId);
    if (r) r.c = (r.c || 0) + c;
  }
  return c;
}

// ---- lifetime $POND commission: the DIRECT inviter gets a % of the $POND the friend collects from his ponds ----
// It is added on top (the friend loses nothing). The part that is not a whole $POND yet is kept on the friend (s.cmp).
function commissionPond(s, base, pct) {
  const per = Math.round((Number(pct) || 0) * 100);
  if (per <= 0 || !(base > 0)) return 0;
  const pts = (Number(s.cmp) || 0) + Math.floor(base) * per;
  s.cmp = pts % 10000;
  return Math.floor(pts / 10000);
}
function creditPondCommission(s, c, now, friendId) {
  if (!(c >= 1) || s.banned) return 0;
  s.refPond = (s.refPond || 0) + c;
  gainPond(s, c, 'Referral POND', now);
  const r = Array.isArray(s.refs) ? s.refs.find((x) => x.id === friendId) : null;
  if (r) r.p = (r.p || 0) + c;
  return c;
}

// TTL (auto-delete): an account with no money in it can be removed by MongoDB after IDLE_DELETE_DAYS of silence.
// "gc" (true/false) is kept on every player by mutate() in lib-store.js, the TTL index only looks at gc:true accounts.
// Never disposable: anyone who deposited, ever asked for a withdrawal, or holds real value.
const IDLE_DELETE_DAYS = 90;
const BANNED_DELETE_DAYS = 60;
const TASK_KEEP_DAYS = 15; // a task that is full (finished) is deleted by MongoDB this many days later
const GC_MAX_GOLD = 5000;
function disposable(s) {
  let waiting = 0;
  waiting += inPonds(s);
  return (
    (s.pnd || 0) + waiting < MIN_WITHDRAW &&
    (s.coins || 0) < GC_MAX_GOLD &&
    !(s.depN > 0) &&
    !(s.depGold > 0) &&
    !s.wdEver &&
    (!Array.isArray(s.wd) || s.wd.length === 0)
  );
}

// ---------- admin operations (used by the Telegram admin bot, lib-admin.js) ----------
// They only change the player document; saving / retrying is done by mutate() in lib-store.js.

// actions a LOCKED account cannot do (it can still open the game, look around and top up gold)
const LOCK_BLOCKED = ['feedpond', 'pondad', 'collect', 'withdraw', 'adstart', 'adview', 'adtstart', 'adtview', 'daily', 'task', 'promo'];

const findWd = (s, wid) => (Array.isArray(s.wd) ? s.wd.find((w) => w.id === wid) : null) || null;
function needWd(s, wid, states) {
  const w = findWd(s, wid);
  if (!w) throw new GameError('no_wd', 'Withdrawal not found');
  if (!states.includes(w.st)) throw new GameError('wd_state', 'Withdrawal is already ' + w.st);
  return w;
}
// pending -> paying (taken for auto-pay: nobody else can pay it at the same time)
function wdStartPay(s, wid, now) {
  const w = needWd(s, wid, ['pending']);
  w.st = 'paying';
  w.payAt = now;
  return w;
}
// auto-pay failed and nothing was sent: back to pending so the admin can retry
function wdBack(s, wid, err) {
  const w = needWd(s, wid, ['paying']);
  w.st = 'pending';
  w.err = String(err || '').slice(0, 200);
  return w;
}
// auto-pay result unknown: the admin must look at the payout wallet
function wdUnclear(s, wid, err) {
  const w = needWd(s, wid, ['paying']);
  w.st = 'unclear';
  w.err = String(err || '').slice(0, 200);
  return w;
}
function wdPaid(s, wid, info, now) {
  const w = needWd(s, wid, ['pending', 'paying', 'unclear']);
  w.st = 'paid';
  w.paidAt = now;
  w.by = info && info.by ? info.by : 'manual';
  if (info && info.tx) w.tx = String(info.tx).slice(0, 80);
  delete w.err;
  return w;
}
function wdReject(s, wid, refund, reason, now) {
  const w = needWd(s, wid, ['pending', 'unclear']);
  if (refund) {
    s.pnd += w.amt;
    pushLog(s, w.amt, 'Withdraw refund', now, 'p');
  }
  w.st = 'rejected';
  w.processedAt = now;
  w.refunded = !!refund;
  w.reason = String(reason || '').slice(0, 80);
  return w;
}
function setLock(s, on, reason, now) {
  if (on) {
    s.locked = true;
    s.lockedAt = now;
    s.lockedReason = String(reason || 'admin').slice(0, 60);
  } else {
    s.locked = false;
    delete s.lockedAt;
    delete s.lockedReason;
  }
}
// ban: pending withdrawals are rejected and refunded (the money stays in the banned account)
function setBan(s, on, now) {
  if (on) {
    let n = 0;
    for (const w of s.wd) if (w.st === 'pending') { wdReject(s, w.id, true, 'banned', now); n++; }
    s.banned = true;
    s.bannedAt = new Date(now); // starts the 60 day auto-delete (see lib-dbhealth.js)
    return n;
  }
  s.banned = false;
  delete s.bannedAt;
  return 0;
}
// scam: reject every open withdrawal WITHOUT refund, take all balances, ban for ever
function scamPlayer(s, now) {
  let n = 0;
  for (const w of s.wd) if (w.st === 'pending' || w.st === 'unclear') { wdReject(s, w.id, false, 'scam', now); n++; }
  const seized = { coins: s.coins, pnd: s.pnd };
  s.coins = 0;
  s.pnd = 0;
  s.ponds = {};
  s.banned = true;
  s.bannedAt = new Date(now);
  s.scam = true;
  return { seized, rejected: n };
}
// give (or take, negative amount) gold or $POND
function adminGive(s, cur, amount, now) {
  if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1e9) throw new GameError('bad_request', 'Bad amount');
  if (cur === 'gold') {
    if (s.coins + amount < 0) throw new GameError('no_coins', 'Player has only ' + s.coins + ' gold');
    gain(s, amount, 'Admin gift', now);
  } else if (cur === 'pond') {
    if (s.pnd + amount < 0) throw new GameError('no_pond', 'Player has only ' + s.pnd + ' POND');
    gainPond(s, amount, 'Admin gift', now);
  } else throw new GameError('bad_request', 'Bad currency');
}

const ACTIONS = { buy, buyfeed, adstart, adview, adtstart, adtview, feedpond, pondad, collect, withdraw, daily, task, promo, checkdep };

const STATE_KEYS = ['locked', 'deps', 'coins', 'pnd', 'fishes', 'ponds', 'feed', 'day', 'bought', 'ads', 'adp', 'adk', 'done', 'fed', 'friends', 'refEarn', 'refPond', 'refCnt', 'refLv', 'refs', 'streak', 'lastDay', 'wd', 'log'];

function publicState(doc) {
  const o = {};
  for (const k of STATE_KEYS) o[k] = doc[k];
  const now = Date.now();
  o.refToday = refToday(doc, now); // friends invited today
  o.done = Object.assign({}, doc.done);
  for (const id of REF_DAILY) if (o.done[id] !== dayOf(now)) delete o.done[id]; // invite missions: "done" only for today
  return o;
}

// extra = { adsOn: boolean, withdrawOn: boolean, bonus }
function publicConfig(extra) {
  extra = extra || {};
  return {
    adsOn: !!extra.adsOn,
    adTasks: Object.fromEntries(Object.entries(adsCfg(extra.bonus)).filter(([, c]) => c.on).map(([id, c]) => [id, { max: c.max, reward: c.reward }])),
    adUi: adsUi(extra.bonus),
    withdrawOn: extra.withdrawOn !== false,
    deposit: extra.deposit || null, // { address, rate } for the Deposit page, null = deposits are off
    maxFish: Object.values(fishLimits(extra.bonus)).reduce((a, n) => a + n, 0), // the pond holds as many fish as all the limits together
    maxPond: Object.values(fishLimits(extra.bonus)).reduce((a, n) => a + n, 0),
    perType: MAX_FISH_PER_TYPE,
    fishMax: fishLimits(extra.bonus),
    goldPerUsd: GOLD_PER_USD,
    pondPerTon: POND_PER_TON,
    minWithdraw: MIN_WITHDRAW,
    ponds: pondCfg(extra.bonus),
    s2sPonds: S2S_PONDS,
    feedOf: FISH_FEED,
    catalog: Object.entries(FISH).map(([id, f]) => ({ id, n: f.n, p: f.p })),
    feeds: Object.entries(FEED).map(([id, f]) => { const a = feedAd(id, extra.bonus); return { id, n: f.n, p: f.p, buyMax: feedBuyMax(id, extra.bonus), ads: a.ads, adMax: a.adMax }; }),
    daily: dailyTable(extra.bonus),
    // only the tasks the admin has not switched off; news also carries the channel link
    tasks: Object.keys(TASKS)
      .map((id) => ({ id, ...taskCfg(id, extra.bonus) }))
      .filter((x) => x.on)
      .map((x) => (x.link ? { id: x.id, reward: x.reward, link: x.link } : { id: x.id, reward: x.reward })),
    referral: { coins: refCfg(extra.bonus).coins[0], pct: refCfg(extra.bonus).pct[0], coinsL: refCfg(extra.bonus).coins, pctL: refCfg(extra.bonus).pct, pond: refCfg(extra.bonus).pond },
  };
}

module.exports = {
  GameError,
  eventReward,
  PONDS,
  S2S_PONDS,
  feedBuyMax,
  FEED_BUY_LIMIT_MAX,
  POND_RW_MAX,
  POND_H_MAX,
  pondCfg,
  inPonds,
  PROMOS,
  PROMO_ADMIN_MAX,
  PROMO_POND_MAX,
  promoTable,
  promoGift,
  ACTIONS,
  DAILY,
  TASKS,
  BONUS_MAX,
  AD_TASKS,
  AD_MAX_LIMIT,
  AD_INT_DEFAULT,
  okLimit,
  adsCfg,
  fishLimits,
  FISH_LIMIT_MAX,
  feedAd,
  adsUi,
  dailyTable,
  taskCfg,
  FISH,
  FEED,
  MAX_POND,
  MAX_FISH,
  MIN_WITHDRAW,
  POND_PER_TON,
  rng,
  LOCK_BLOCKED,
  findWd,
  wdStartPay,
  wdBack,
  wdUnclear,
  wdPaid,
  wdReject,
  setLock,
  setBan,
  scamPlayer,
  adminGive,
  newState,
  migrate,
  dayRoll,
  pending,
  pruneHistory,
  pruneAdPromo,
  AD_PROMO_KEEP_DAYS,
  HISTORY_SHOW,
  creditReferral,
  creditLevelJoin,
  creditCommission,
  creditCommissionAmt,
  commissionPond,
  creditPondCommission,
  commissionGold,
  refToday,
  REF_DAILY,
  refCfg,
  REF_GENS,
  REF_COINS_MAX,
  REF_PCT_MAX,
  REFERRAL,
  gain,
  taskIsDone,
  taskMark,
  disposable,
  IDLE_DELETE_DAYS,
  BANNED_DELETE_DAYS,
  TASK_KEEP_DAYS,
  GC_MAX_GOLD,
  publicState,
  publicConfig,
  dayOf,
};

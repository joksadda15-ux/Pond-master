// FILE PATH: /lib-tasks.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// The TASKS page. Four categories:
//   daily      come back every day             (made by the admin)
//   exclusive  one-time tasks                  (made by the admin)
//   partner    sponsor tasks (Tgrass)
//   earn       shown as "Sponsor": tasks that PLAYERS paid for with TON ("Create Task") + tasks made by the admin
// A task is a document in the `tasks` collection. Rewards are paid in GOLD.
// Two kinds of proof:
//   'link'  the player opens a link and must wait a few seconds (signed start token, the server checks the time)
//   'api'   join a channel / group: Telegram itself proves it (the bot must be admin there)
// Every function here is called from api-routes.js and gets  ctx = { store, cfg, uid, now, user }.

const crypto = require('node:crypto');
const game = require('./lib-game');
const tg = require('./lib-tg');
const deposit = require('./lib-deposit');
const { mutate } = require('./lib-store');

// ===== EDIT HERE =====
const CATS = ['daily', 'exclusive', 'partner', 'earn'];
const DEFAULT_WAIT = { daily: 3, exclusive: 3, partner: 3, earn: 15 }; // seconds the player must wait before "Claim"
const USER_TASK_REWARD = 15; // gold every completion of a PLAYER-made task pays
const PACKAGES = { // completions : price in nanoTON (1 TON = 1,000,000,000)
  100: { count: 100, nano: 250000000 }, // 0.25 TON
  250: { count: 250, nano: 600000000 }, // 0.6 TON
  500: { count: 500, nano: 1000000000 }, // 1 TON
  1000: { count: 1000, nano: 2000000000 }, // 2 TON
  2000: { count: 2000, nano: 3500000000 }, // 3.5 TON
  5000: { count: 5000, nano: 8000000000 }, // 8 TON
};
const MAX_OPEN_USER_TASKS = 5; // one player can have at most this many running tasks
const TGRASS = { min: 25, max: 25, daily: 30, minWaitSec: 8, pendingTtlMin: 360, cooldownSec: 3, maxOffers: 10 }; // gold per success
// =====================

const MAX_TITLE = 60;
const TOKEN_MAX_SEC = 900;
const ORDER_SHOW_MIN = 15; // the payment screen counts down 15 minutes
const ORDER_GRACE_MS = 7 * 24 * 3600 * 1000; // the "I paid" button and the checker still match an unpaid order made within this time (until it is cancelled)
const ORDER_LIFE_MS = ORDER_SHOW_MIN * 60000; // an order is shown to the player (and blocks a new one) for 15 minutes only
const ORDER_CANCEL_AFTER_MS = (ORDER_SHOW_MIN + 2) * 60000; // unpaid after 15 min + 2 min (for the blockchain to show a last-second payment) -> cancelled by the checker
const MIN_ACCEPT_RATIO = 0.97;
const LIST_FETCH = 200; // the newest tasks of a category that are read from the database
const PER_PAGE = 10; // tasks shown per page in the game

const ge = (code, msg) => new game.GameError(code, msg);
const newId = () => 't' + crypto.randomBytes(4).toString('hex');

const signTask = (cfg, uid, taskId, t) =>
  crypto.createHmac('sha256', crypto.createHash('sha256').update('taskstart:' + cfg.botToken).digest()).update(`${uid}:${taskId}:${t}`).digest('hex');
const safeEq = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
// a player-made task ALWAYS pays the current USER_TASK_REWARD (tasks saved before the change still carry the old number)
const rewardOf = (t) => (t.usr ? USER_TASK_REWARD : t.reward);
// a channel post task is done once per post (a new post = a new task), even though it is listed under Daily
const isDaily = (t) => (t.vt === 'post' ? t.rep === 'daily' : t.cat === 'daily' || t.rep === 'daily');
const expired = (t, now) => !!t.until && now > t.until;

// ----- channel post tasks: react / view / comment / share / vote on a post, or boost the channel -----
const POST_ACTS = {
  react: { e: '👍', name: 'React to a post', title: 'React to our new post', wait: 10 },
  view: { e: '👀', name: 'Read a post', title: 'Read our new post', wait: 10 },
  comment: { e: '💬', name: 'Comment on a post', title: 'Comment on our post', wait: 15 },
  share: { e: '↗️', name: 'Share a post', title: 'Share our post', wait: 15 },
  vote: { e: '🗳', name: 'Vote in a poll', title: 'Vote in our poll', wait: 10 },
  boost: { e: '🚀', name: 'Boost the channel', title: 'Boost our channel (Premium)', wait: 5 },
};
// "https://t.me/channel/123" -> { ch: '@channel', link }   (public channels only)
function postLink(v) {
  const m = String(v || '').trim().match(/^(?:https:\/\/)?t\.me\/([A-Za-z0-9_]{4,})\/(\d{1,10})(?:\?[^\s<>"']*)?$/i);
  return m ? { ch: '@' + m[1], link: 'https://t.me/' + m[1] + '/' + m[2] } : null;
}
// what the admin sends:  post link (boost: @channel) / reward / title / days active / max completions
function parsePostTask(act, text, now) {
  if (!Object.prototype.hasOwnProperty.call(POST_ACTS, act)) return { error: 'Start again from the Tasks menu.' };
  const L = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean);
  if (L.length < 2) return { error: 'Send at least 2 lines: ' + (act === 'boost' ? '@channel' : 'post link') + ', then the reward.' };
  let p;
  if (act === 'boost') {
    const n = channelName(L[0]);
    p = n ? { ch: '@' + n, link: 'https://t.me/boost/' + n } : null;
    if (!p) return { error: 'Line 1 must be a channel like @mychannel.' };
  } else {
    p = postLink(L[0]);
    if (!p) return { error: 'Line 1 must be a post link like https://t.me/mychannel/25 (tap the post > Copy Link).' };
  }
  const num = (v, d) => (v === undefined ? d : Number(v.replace(/[, ]/g, '')));
  const reward = num(L[1], NaN);
  if (!Number.isInteger(reward) || reward < 1 || reward > 100000) return { error: 'Line 2 (reward) must be a whole number from 1 to 100000.' };
  const title = L[2] === undefined || L[2] === '-' ? POST_ACTS[act].title : cleanTitle(L[2]);
  if (!title) return { error: 'The title is empty.' };
  const days = num(L[3], 0);
  if (!Number.isInteger(days) || days < 0 || days > 365) return { error: 'Line 4 (days) must be 0 to 365.' };
  const max = num(L[4], 0);
  if (!Number.isInteger(max) || max < 0 || max > 1e7) return { error: 'Line 5 (max completions) must be a whole number.' };
  return { task: { _id: newId(), cat: 'daily', title, reward, link: p.link, vt: 'post', act, ch: p.ch, wait: POST_ACTS[act].wait, rep: 'once', max, done: 0, on: true, by: null, usr: false, at: now, until: days ? now + days * 86400000 : 0 } };
}
const waitOf = (t) => {
  if (t.vt === 'api') return 0;
  const w = Number(t.wait) > 0 ? Number(t.wait) : DEFAULT_WAIT[t.cat] || 3;
  return w === 8 ? 3 : w; // old tasks saved with the 8 s default now wait 3 s
};

// "@name", "t.me/name" or "https://t.me/name"  ->  "name"   (null if it is not a channel / group name)
function channelName(v) {
  let n = String(v || '').trim().replace(/^@/, '');
  const m = n.match(/t\.me\/([a-zA-Z0-9_]+)/);
  if (m) n = m[1];
  return /^[a-zA-Z0-9_]{4,}$/.test(n) ? n : null;
}
const cleanUrl = (v) => {
  const u = String(v || '').trim();
  return /^https?:\/\/[^\s<>"']{4,300}$/i.test(u) ? u : null;
};
// ----- task logo (shown in the Tasks page). Two ways: an https link to a picture, or a small Telegram photo kept as data: text -----
const LOGO_MAX = 60000; // characters of a data: logo (a 100x100 Telegram thumbnail is ~5-9 KB)
const cleanLogo = (v) => {
  const u = String(v || '').trim();
  if (/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u) && u.length <= LOGO_MAX) return u;
  return /^https:\/\/[^\s<>"']{4,300}$/i.test(u) ? u : null;
};
const cleanTitle = (v) => String(v || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, MAX_TITLE);

// a data: logo is heavy (up to 60 KB of text). The list only carries a short address; the phone downloads the picture once and keeps it.
const logoRef = (t) => {
  const l = t.logo || null;
  if (!l || !l.startsWith('data:')) return l;
  return '/api/logo?id=' + t._id + '&v=' + crypto.createHash('sha1').update(l).digest('hex').slice(0, 8);
};

// the task lists are the same for everybody: read them from the database at most once every 15 seconds
const LIST_CACHE_MS = 15000;
const listCache = new WeakMap(); // store -> Map(cat -> { at, rows })
async function cachedActive(store, cat, now) {
  let m = listCache.get(store);
  if (!m) listCache.set(store, (m = new Map()));
  const hit = m.get(cat);
  if (hit && now >= hit.at && now - hit.at < LIST_CACHE_MS) return hit.rows;
  const rows = await store.tasksActive(cat, LIST_FETCH);
  m.set(cat, { at: now, rows });
  return rows;
}

// what the app is allowed to see of a task
function publicTask(t, user, now) {
  return {
    id: t._id,
    title: t.title,
    reward: rewardOf(t),
    link: t.link,
    logo: logoRef(t), // picture chosen by the admin (short /api/logo address or https link)
    vt: t.vt,
    act: t.act || undefined,
    wait: waitOf(t),
    daily: isDaily(t),
    done: game.taskIsDone(user, t._id, isDaily(t), now),
    mine: !!t.by && t.by === user._id,
  };
}

// ---------- the list ----------
async function list(ctx, body) {
  const cat = String(body.cat || '');
  if (!CATS.includes(cat)) throw ge('bad_request', 'Unknown category');
  const rows = await cachedActive(ctx.store, cat, ctx.now);
  const all = rows.filter((t) => !expired(t, ctx.now)).map((t) => publicTask(t, ctx.user, ctx.now));
  // A finished one-time task VANISHES from the player's list. A daily task stays (marked Done) until tomorrow.
  const out = all.filter((x) => !x.done).concat(all.filter((x) => x.done && x.daily));
  // pagination: the game asks for one page at a time ({ cat, page }, page starts at 0)
  const pages = Math.max(1, Math.ceil(out.length / PER_PAGE));
  const req = Number.isInteger(body.page) ? body.page : 0;
  const page = Math.min(Math.max(0, req), pages - 1);
  return { tasks: out.slice(page * PER_PAGE, (page + 1) * PER_PAGE), page, pages, total: out.length };
}

// ---------- step 1: open the task (link tasks get a signed start token) ----------
async function start(ctx, body) {
  const t = await activeTask(ctx, body.id);
  if (game.taskIsDone(ctx.user, t._id, isDaily(t), ctx.now)) throw ge('already', isDaily(t) ? 'Done for today. Come back tomorrow!' : 'Task already done');
  if (t.vt === 'api') return { api: true };
  // channel tasks: the player must be in the channel before he reacts
  if (t.vt === 'post' && !(await tg.isMember(ctx.uid, t.ch))) return { join: 'https://t.me/' + t.ch.slice(1) };
  const at = ctx.now;
  return { t: at, sig: signTask(ctx.cfg, ctx.uid, t._id, at), wait: waitOf(t) };
}

async function activeTask(ctx, id) {
  if (typeof id !== 'string' || !/^t[a-z0-9]{6,12}$/.test(id)) throw ge('bad_request', 'Unknown task');
  const t = await ctx.store.taskGet(id);
  if (!t || !t.on || expired(t, Date.now())) throw ge('gone', 'Task is not available any more');
  return t;
}

// ---------- step 2: prove it and get paid ----------
async function finish(ctx, body) {
  const t = await activeTask(ctx, body.id);
  const daily = isDaily(t);
  if (ctx.user.banned) throw ge('banned', 'Account blocked');
  if (ctx.user.locked) throw ge('locked', 'Your account is under review. Contact support.');
  if (t.by && t.by === ctx.uid) throw ge('own_task', 'You cannot complete your own task');
  if (game.taskIsDone(ctx.user, t._id, daily, ctx.now)) throw ge('already', daily ? 'Done for today. Come back tomorrow!' : 'Task already done');

  if (t.vt === 'api') {
    if (!t.ch) throw ge('server_error', 'Task is not set up correctly');
    if (!(await tg.isMember(ctx.uid, t.ch))) throw ge('not_member', 'Join first, then tap Check');
  } else {
    const at = Number(body.t);
    if (!Number.isFinite(at) || typeof body.sig !== 'string' || !safeEq(signTask(ctx.cfg, ctx.uid, t._id, at), body.sig)) throw ge('bad_token', 'Open the task again');
    const secs = (ctx.now - at) / 1000;
    if (!(secs >= 0) || secs > TOKEN_MAX_SEC) throw ge('bad_token', 'Open the task again');
    if (secs < waitOf(t) - 1) throw ge('too_fast', 'Please wait a little longer');
    if (t.vt === 'post') {
      if (!(await tg.isMember(ctx.uid, t.ch))) throw ge('not_member', 'Join first, then tap Claim');
      if (t.act === 'boost' && !(await tg.hasBoost(ctx.uid, t.ch))) throw ge('no_boost', 'Boost the channel first, then tap Claim');
    }
  }

  const taken = await ctx.store.taskTake(t._id); // one slot (user-made tasks have a limit)
  if (!taken) throw ge('full', 'Task is full or no longer available');
  try {
    const r = await mutate(
      ctx.store,
      ctx.uid,
      (d) => {
        if (d.banned) throw ge('banned', 'Account blocked');
        if (d.locked) throw ge('locked', 'Your account is under review. Contact support.');
        if (game.taskIsDone(d, t._id, daily, ctx.now)) throw ge('already', 'Task already done');
        game.taskMark(d, t._id, daily, ctx.now);
        require('./lib-event').bump(d, 'offer', 1, ctx.now);
        if (t.vt === 'post') require('./lib-event').bump(d, 'posts', 1, ctx.now);
        game.gain(d, rewardOf(t), 'Task reward', ctx.now);
        return '+' + rewardOf(t) + ' coins';
      },
      ctx.now
    );
    return { doc: r.doc, message: r.result, reward: rewardOf(t), owner: taken.by || null, closed: !!(taken.max && taken.done >= taken.max) };
  } catch (e) {
    await ctx.store.taskGive(t._id).catch(() => {}); // give the slot back
    throw e;
  }
}

// ---------- Create Task (player pays TON) ----------
function draftOf(b) {
  const title = cleanTitle(b.title);
  if (!title) return { error: 'missing_fields' };
  if (b.vt === 'api') {
    const n = channelName(b.channel);
    if (!n) return { error: 'invalid_channel' };
    return { draft: { title, vt: 'api', ch: '@' + n, link: 'https://t.me/' + n } };
  }
  if (b.vt === 'link') {
    const url = cleanUrl(b.url);
    if (!url) return { error: 'invalid_url' };
    return { draft: { title, vt: 'link', ch: null, link: url } };
  }
  return { error: 'missing_fields' };
}
const ERR = {
  missing_fields: 'Please fill in every field',
  invalid_channel: 'Send a channel / group like @mychannel',
  invalid_url: 'Send a full link that starts with https://',
  invalid_package: 'Choose a package',
  channel_not_found: 'Channel not found. Add the bot there as admin first.',
  bot_not_admin: 'Add the bot as ADMIN of that channel / group first.',
  server_error: 'Could not check the channel, try again in a minute',
};
const bad = (code) => ge(code, ERR[code] || code);

async function verifyBot(ctx, body) {
  const n = channelName(body.channel);
  if (!n) throw bad('invalid_channel');
  const c = await tg.botIsAdmin('@' + n);
  if (!c.ok) throw bad(c.error);
  return { channel: '@' + n, title: c.title || '' };
}

function orderView(cfg, o) {
  const addr = cfg.depositAddress;
  return {
    id: o._id,
    memo: o.memo,
    nano: o.nano,
    count: o.count,
    title: o.draft.title,
    address: addr,
    left: Math.max(0, Math.round((o.createdAt + ORDER_SHOW_MIN * 60000 - Date.now()) / 1000)),
    link: `https://app.tonkeeper.com/transfer/${addr}?amount=${o.nano}&text=${encodeURIComponent(o.memo)}`,
  };
}

async function create(ctx, body) {
  if (!ctx.cfg.depositAddress) throw ge('no_deposit', 'Creating tasks is not available yet');
  if (ctx.user.locked) throw ge('locked', 'Your account is under review. Contact support.');
  const pkg = PACKAGES[String(body.pkg)];
  if (!pkg) throw bad('invalid_package');
  const { draft, error } = draftOf(body);
  if (error) throw bad(error);
  if (draft.vt === 'api') {
    const c = await tg.botIsAdmin(draft.ch);
    if (!c.ok) throw bad(c.error);
  }
  const open = await ctx.store.tasksCount({ by: ctx.uid, on: true });
  if (open >= MAX_OPEN_USER_TASKS) throw ge('limit', 'You already have ' + MAX_OPEN_USER_TASKS + ' running tasks');
  const since = ctx.now - ORDER_LIFE_MS;
  const ex = await ctx.store.ordPending(ctx.uid, since);
  // An unpaid order already exists: show it again (the player may have paid it already). Cancel it first to start a new one.
  if (ex) return { order: orderView(ctx.cfg, ex), existing: true };
  const id = crypto.randomBytes(4).toString('hex');
  const o = { _id: id, uid: ctx.uid, memo: 'tk' + id, draft, count: pkg.count, nano: pkg.nano, status: 'pending', createdAt: ctx.now };
  await ctx.store.ordInsert(o);
  return { order: orderView(ctx.cfg, o) };
}

// Cancel only after a last look at the blockchain: if the money is already there, the task is made instead.
async function cancel(ctx, fetchIncoming) {
  const ex = await ctx.store.ordPending(ctx.uid, ctx.now - ORDER_GRACE_MS);
  if (!ex) return {};
  const r = await check(ctx, fetchIncoming); // throws chain_busy: then nothing is cancelled
  if (r.paid) return r;
  await ctx.store.ordResolve(ex._id, 'cancelled', { ttlAt: new Date(ctx.now) });
  return { cancelled: true };
}

// the player taps "I paid": the server reads the blockchain itself (the app's request is NOT trusted)
async function check(ctx, fetchIncoming, orderId) {
  // the automatic checker may have finished this order already: tell the waiting app "paid"
  const paidView = async () => {
    const d = typeof orderId === 'string' && orderId ? await ctx.store.ordGet(orderId) : null;
    if (!d || d.uid !== ctx.uid || d.status !== 'paid') return null;
    return { paid: true, already: true, task: { title: d.draft.title, max: d.count }, ton: (d.paidNano || d.nano) / 1e9, uid: d.uid };
  };
  const was = await paidView();
  if (was) return was;
  const o = await ctx.store.ordPending(ctx.uid, ctx.now - ORDER_GRACE_MS);
  if (!o) throw ge('no_order', 'No unpaid order found');
  let txs;
  try {
    txs = await (fetchIncoming || deposit.fetchIncoming)(ctx.cfg);
  } catch (e) {
    throw ge('chain_busy', 'Could not read payments right now, try again in a minute');
  }
  let hit = null;
  for (const x of txs) {
    if (x.comment !== o.memo || x.nano < o.nano * MIN_ACCEPT_RATIO) continue;
    if (await ctx.store.ordHasTx(x.hash)) continue;
    hit = x;
    break;
  }
  if (!hit) return { paid: false, order: orderView(ctx.cfg, o) };
  const made = await fulfilOrder(ctx.store, o, hit, ctx.now);
  if (!made) return (await paidView()) || { paid: false, order: orderView(ctx.cfg, o) }; // someone else just did it
  return made;
}

// The payment was found: close the order (atomic, only once) and make the task.
// Used by the player's "I paid" button AND by the automatic checker below.
async function fulfilOrder(store, o, hit, now) {
  const done = await store.ordResolve(o._id, 'paid', { txHash: hit.hash, paidNano: hit.nano, paidAt: now, ttlAt: new Date(now) });
  if (!done) return null;
  const task = {
    _id: newId(),
    cat: 'earn',
    title: o.draft.title,
    reward: USER_TASK_REWARD,
    link: o.draft.link,
    vt: o.draft.vt,
    ch: o.draft.ch,
    wait: 3,
    rep: 'once',
    max: o.count,
    done: 0,
    on: true,
    by: o.uid,
    usr: true,
    at: now,
  };
  await store.taskInsert(task);
  return { paid: true, task: { id: task._id, title: task.title, max: task.max, link: task.link }, ton: hit.nano / 1e9, uid: o.uid };
}

// Player-made tasks bought before this change sit in "partner": move them to "Sponsor" (runs at every start, safe to repeat)
async function moveUserTasks(store) {
  const rows = await store.tasksFind({ cat: 'partner' }, 5000, 0);
  let n = 0;
  for (const t of rows) {
    if (!t.usr) continue;
    await store.taskSet(t._id, { cat: 'earn', reward: USER_TASK_REWARD });
    n += 1;
  }
  return n;
}

// AUTOMATIC CHECKER (cron): called by server.js every minute. If nobody has an unpaid order it does nothing at all
// (no call to toncenter). Otherwise it reads the wallet once and makes the task for every order that was paid,
// even if the player closed the game. Returns the list of finished orders.
async function sweepOrders({ store, cfg, now }, fetchIncoming) {
  if (!cfg.depositAddress) return [];
  const orders = await store.ordListPending(0, 50); // every unpaid order, oldest first (also very old ones, so nothing stays "pending" for ever)
  if (!orders.length) return [];
  let txs;
  try {
    txs = await (fetchIncoming || deposit.fetchIncoming)(cfg);
  } catch (e) {
    return []; // toncenter busy: try again next minute (nothing is cancelled without a successful look at the wallet)
  }
  const out = [];
  out.cancelled = []; // orders not paid within 15 minutes: { uid, title }
  const used = new Set();
  for (const o of orders) {
    const hit = txs.find((x) => x.comment === o.memo && x.nano >= o.nano * MIN_ACCEPT_RATIO && !used.has(x.hash));
    if (hit) {
      used.add(hit.hash);
      if (await store.ordHasTx(hit.hash)) continue;
      const r = await fulfilOrder(store, o, hit, now);
      if (r) out.push(r);
      continue;
    }
    // no payment found: after 15 min (+2 min grace) the order is cancelled (atomic, only if it is still pending)
    if (now - o.createdAt > ORDER_CANCEL_AFTER_MS) {
      const done = await store.ordResolve(o._id, 'cancelled', { ttlAt: new Date(now), auto: true });
      if (done) out.cancelled.push({ uid: o.uid, title: o.draft && o.draft.title });
    }
  }
  return out;
}

async function mine(ctx) {
  const rows = await ctx.store.tasksFind({ by: ctx.uid }, 20, 0);
  const o = await ctx.store.ordPending(ctx.uid, ctx.now - ORDER_LIFE_MS);
  return {
    mine: rows.map((t) => ({ id: t._id, title: t.title, done: t.done || 0, max: t.max || 0, on: !!t.on, vt: t.vt })),
    order: o ? orderView(ctx.cfg, o) : null,
    packages: Object.values(PACKAGES).map((p) => ({ count: p.count, ton: p.nano / 1e9 })),
    reward: USER_TASK_REWARD,
  };
}

// ---------- Partner tasks from Tgrass (sponsor channels / bots) ----------
async function callTgrass(cfg, user, fetchFn) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await (fetchFn || fetch)('https://tgrass.space/offers', {
      method: 'POST',
      signal: ctl.signal,
      headers: { accept: 'application/json', 'Content-Type': 'application/json', Auth: cfg.tgrassKey },
      body: JSON.stringify({ tg_user_id: Number(user.id), tg_login: user.username || null, lang: user.lang || 'ru', is_premium: !!user.premium }),
    });
    let json = null;
    try { json = await r.json(); } catch (e) { /* not json */ }
    return { status: r.status, json };
  } catch (e) {
    return { status: 0, json: null };
  } finally {
    clearTimeout(to);
  }
}
function cleanOffers(list) {
  const out = [];
  for (const o of Array.isArray(list) ? list : []) {
    if (!o || typeof o.link !== 'string' || !/^https?:\/\//i.test(o.link)) continue;
    out.push({ link: o.link.slice(0, 300), type: o.type === 'channel' ? 'channel' : 'link', title: String(o.name || o.title || '').slice(0, 60) });
    if (out.length >= TGRASS.maxOffers) break;
  }
  return out;
}
const isRu = (lang) => String(lang || '').toLowerCase().split('-')[0] === 'ru';

// body.action: 'offers' (show the sponsor tasks) | 'check' (verify + pay)
async function tgrass(ctx, body, fetchFn) {
  if (!ctx.cfg.tgrassKey) return { status: 'off' };
  const today = game.dayOf(ctx.now);
  const meta = (d) => ({ min: TGRASS.min, max: TGRASS.max, limit: TGRASS.daily, used: d.tgr && d.tgr.day === today ? d.tgr.n || 0 : 0, ru: isRu(ctx.lang), lang: ctx.lang || '' });
  const u = ctx.user;
  if (u.banned) throw ge('banned', 'Account blocked');
  if (u.locked) throw ge('locked', 'Your account is under review. Contact support.');
  const tgUser = { id: ctx.uid, username: u.username, lang: ctx.lang, premium: ctx.premium };

  if (!isRu(ctx.lang)) return { status: 'need_ru', ...meta(u) };

  if (body.action === 'offers') {
    if (meta(u).used >= TGRASS.daily) return { status: 'limit', ...meta(u) };
    const r = await callTgrass(ctx.cfg, tgUser, fetchFn);
    if (r.status !== 200 || !r.json) return { status: 'unavailable', ...meta(u) };
    const offers = r.json.status === 'not_ok' ? cleanOffers(r.json.offers) : [];
    if (!offers.length) return { status: 'none', ...meta(u) };
    const { doc } = await mutate(ctx.store, ctx.uid, (d) => {
      d.tgr = d.tgr && typeof d.tgr === 'object' ? d.tgr : {};
      // remember that this player really was shown tasks (an old record is replaced)
      if (!d.tgr.shown || d.tgr.shown < ctx.now - TGRASS.pendingTtlMin * 60000) d.tgr.shown = ctx.now;
      return '';
    }, ctx.now);
    return { status: 'offers', offers, ...meta(doc) };
  }

  if (body.action === 'check') {
    // 1 check every few seconds (stamped first)
    let fast = false;
    const st = await mutate(ctx.store, ctx.uid, (d) => {
      d.tgr = d.tgr && typeof d.tgr === 'object' ? d.tgr : {};
      if (d.tgr.chk && ctx.now - d.tgr.chk < TGRASS.cooldownSec * 1000) { fast = true; return ''; }
      d.tgr.chk = ctx.now;
      return '';
    }, ctx.now);
    if (fast) return { status: 'too_fast', ...meta(st.doc) };
    if (meta(st.doc).used >= TGRASS.daily) return { status: 'limit', ...meta(st.doc) };
    const r = await callTgrass(ctx.cfg, tgUser, fetchFn);
    if (r.status !== 200 || !r.json) return { status: 'unavailable', ...meta(st.doc) };
    if (r.json.status === 'not_ok') return { status: 'not_completed', offers: cleanOffers(r.json.offers), ...meta(st.doc) };
    if (r.json.status !== 'ok') return { status: 'unavailable', ...meta(st.doc) };
    // Tgrass says "ok": pay only if this player was shown tasks first, long enough ago. One reward per "shown" record.
    let why = '';
    let reward = 0;
    const res = await mutate(ctx.store, ctx.uid, (d) => {
      const g = d.tgr || {};
      if (!g.shown) { why = 'no_tasks_shown'; return ''; }
      if (g.shown > ctx.now - TGRASS.minWaitSec * 1000) { why = 'too_early'; return ''; }
      if (g.shown < ctx.now - TGRASS.pendingTtlMin * 60000) { why = 'no_tasks_shown'; return ''; }
      if (g.day !== today) { g.day = today; g.n = 0; }
      if (g.n >= TGRASS.daily) { why = 'limit'; return ''; }
      reward = TGRASS.min;
      g.n += 1;
      g.shown = 0;
      require('./lib-event').bump(d, 'offer', 1, ctx.now);
      game.gain(d, reward, 'Task reward', ctx.now);
      return '+' + reward + ' coins';
    }, ctx.now);
    if (why) return { status: why, ...meta(res.doc) };
    return { status: 'paid', reward, message: res.result, doc: res.doc, ...meta(res.doc) };
  }
  throw ge('bad_request', 'Unknown action');
}

// ---------- admin: make / parse a task ----------
// The admin sends ONE message, one value per line:
//   1 title   2 link (https://...) or @channel   3 reward (gold)   4 max completions (0 = no limit)
//   5 wait seconds (optional)    6 "daily" or "once" (optional)
function parseNewTask(cat, text) {
  if (!CATS.includes(cat)) return { error: 'Unknown category' };
  const L = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean);
  if (L.length < 3) return { error: 'Send at least 3 lines: title, link (or @channel), reward.' };
  const title = cleanTitle(L[0]);
  if (!title) return { error: 'The title is empty.' };
  const reward = Number(L[2].replace(/[, ]/g, ''));
  if (!Number.isInteger(reward) || reward < 1 || reward > 100000) return { error: 'Reward must be a whole number from 1 to 100000 gold.' };
  const max = L[3] === undefined ? 0 : Number(L[3].replace(/[, ]/g, ''));
  if (!Number.isInteger(max) || max < 0 || max > 1e7) return { error: 'Max completions must be a whole number (0 = no limit).' };
  const wait = L[4] === undefined ? DEFAULT_WAIT[cat] : Number(L[4]);
  if (!Number.isInteger(wait) || wait < 3 || wait > 300) return { error: 'Wait seconds must be 3 to 300.' };
  const rep = cat === 'daily' ? 'daily' : String(L[5] || 'once').toLowerCase() === 'daily' ? 'daily' : 'once';
  let vt = 'link', ch = null, link = null;
  if (L[1].startsWith('@') || /t\.me\/[A-Za-z0-9_]+\/?$/i.test(L[1])) {
    const n = channelName(L[1]);
    if (!n) return { error: 'That channel name does not look right.' };
    vt = 'api'; ch = '@' + n; link = 'https://t.me/' + n;
  } else {
    link = cleanUrl(L[1]);
    if (!link) return { error: 'The link must start with https://' };
  }
  return { task: { _id: newId(), cat, title, reward, link, vt, ch, wait, rep, max, done: 0, on: true, by: null, usr: false, at: Date.now() } };
}

module.exports = {
  CATS, PACKAGES, USER_TASK_REWARD, TGRASS, MAX_OPEN_USER_TASKS,
  list, start, finish, verifyBot, create, cancel, check, sweepOrders, mine, tgrass, moveUserTasks,
  parseNewTask, parsePostTask, postLink, POST_ACTS, signTask, channelName, publicTask, cleanLogo, LOGO_MAX,
};

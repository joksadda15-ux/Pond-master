// FILE PATH: /lib-event.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// EVENT PASS (monthly). Up to 90 tasks in one line: task 2 opens only after task 1 is claimed. Free for everybody.
// The admin builds a DRAFT in the bot (Admin > Event Pass) and publishes it for this month or next month.
// A month starts on the 1st at 00:00 Bangladesh time; every player's progress starts again then.
//
// Saved in botSettings.cfg:  evDraft = [task]   evPass = { '2027-01': [task] }
// task = { k: type, n: need, r: { t: 'gold'|'pond'|'feed'|'fish', id, a: amount }, title, url, ch }
// Saved in the player:       ev = { m: month, i: claimed tasks, c: { type: count this month }, b: baseline, bk: baseline type }

const crypto = require('node:crypto');
const game = require('./lib-game');
const tg = require('./lib-tg');
const { mutate } = require('./lib-store');

const MAX_TASKS = 90;
const LINK_WAIT_SEC = 10;
const BD_MS = 6 * 3600 * 1000;

const plural = (n, one, many) => (n === 1 ? one : many);
const TYPES = {
  refer: { e: '👥', name: 'Invite friends', title: (n) => `Invite ${n} ${plural(n, 'friend', 'friends')}`, go: 'refer' },
  ad: { e: '🎬', name: 'Watch ads', title: (n) => `Watch ${n} ${plural(n, 'ad', 'ads')}`, go: 'ads' },
  fish: { e: '🐟', name: 'Buy fish', title: (n) => `Buy ${n} fish`, go: 'fish' },
  feed: { e: '🛒', name: 'Buy feed', title: (n) => `Buy ${n} feed ${plural(n, 'pack', 'packs')}`, go: 'feed' },
  feeding: { e: '🌾', name: 'Feed the fish', title: (n) => `Feed your fish ${n} ${plural(n, 'time', 'times')}`, go: 'pond' },
  offer: { e: '🤝', name: 'Offer tasks', title: (n) => `Complete ${n} offer ${plural(n, 'task', 'tasks')}`, go: 'offer' },
  link: { e: '🔗', name: 'Visit a link', go: 'link' },
  channel: { e: '📣', name: 'Join a channel', go: 'link' },
  posts: { e: '📣', name: 'Channel tasks (count)', title: (n) => `Complete ${n} channel ${plural(n, 'task', 'tasks')}`, go: 'posts' },
  p_react: { e: '👍', name: 'React to a post', post: 'React to the post', go: 'link' },
  p_view: { e: '👀', name: 'Read a post', post: 'Read the post', go: 'link' },
  p_comment: { e: '💬', name: 'Comment on post', post: 'Comment on the post', go: 'link' },
  p_share: { e: '↗️', name: 'Share a post', post: 'Share the post', go: 'link' },
  p_vote: { e: '🗳', name: 'Vote in a poll', post: 'Vote in the poll', go: 'link' },
};
// steps the player does by opening a link (nothing is counted for them)
const isStep = (k) => k === 'link' || k === 'channel' || !!TYPES[k].post;
const REWARD_TYPES = ['gold', 'pond', 'feed', 'fish', 'rent']; // rent = a fish for some days (a = days)

const ge = (code, msg) => new game.GameError(code, msg);
const monthOf = (ms) => new Date(ms + BD_MS).toISOString().slice(0, 7);
function nextMonthStart(ms) {
  const d = new Date(ms + BD_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - BD_MS;
}
const nextMonth = (ms) => monthOf(nextMonthStart(ms) + 1000);

function ensure(s, now) {
  const m = monthOf(now);
  if (!s.ev || s.ev.m !== m) s.ev = { m, i: 0, c: {}, b: 0, bk: '' };
  if (!s.ev.c) s.ev.c = {};
  return s.ev;
}
// something happened that a task may count (called inside mutate())
function bump(s, k, n, now) {
  const e = ensure(s, now);
  e.c[k] = (e.c[k] || 0) + (n || 1);
}
// which counter does a game action feed?
function onAction(s, name, params, now) {
  const q = Number.isInteger(params.qty) ? params.qty : 1;
  if (name === 'buy') bump(s, 'fish', q, now);
  else if (name === 'buyfeed') bump(s, 'feed', q, now);
  else if (name === 'feedpond') bump(s, 'feeding', params.fedNow || 1, now);
  else if (name === 'adview' || name === 'adtview') bump(s, 'ad', 1, now);
}

const titleOf = (t) => (t.k === 'link' ? t.title : t.k === 'channel' ? 'Join ' + t.ch : TYPES[t.k].post ? TYPES[t.k].post + ' · ' + t.ch : TYPES[t.k].title(t.n));
function rewardText(r) {
  if (r.t === 'gold') return r.a + ' Gold';
  if (r.t === 'pond') return r.a + ' $POND';
  if (r.t === 'feed') return r.a + '× ' + game.FEED[r.id].n;
  if (r.t === 'rent') return game.FISH[r.id].n + ' (' + r.a + (r.a > 1 ? ' days)' : ' day)');
  return game.FISH[r.id].n;
}

async function tasksOfMonth(store, now) {
  const c = await store.getCfg();
  const list = c.evPass && c.evPass[monthOf(now)];
  return Array.isArray(list) ? list : [];
}

// progress of the CURRENT task (only the current one counts)
function progressOf(e, t) {
  if (isStep(t.k)) return 0;
  const base = e.bk === t.k ? e.b : 0;
  return Math.max(0, Math.min(t.n, (e.c[t.k] || 0) - base));
}

function view(tasks, user, now) {
  const e = ensure(JSON.parse(JSON.stringify({ ev: user.ev || null })), now);
  const i = Math.min(e.i, tasks.length);
  return {
    status: tasks.length ? 'ok' : 'none',
    month: monthOf(now),
    ends: nextMonthStart(now),
    i,
    tasks: tasks.map((t, n) => ({
      k: t.k,
      e: TYPES[t.k].e,
      title: titleOf(t),
      need: isStep(t.k) ? 1 : t.n,
      prog: n < i ? (t.n || 1) : n === i ? progressOf(e, t) : 0,
      r: { t: t.r.t, id: t.r.id || null, a: t.r.a, text: rewardText(t.r) },
      go: TYPES[t.k].go,
      link: n === i ? t.url || (t.ch ? 'https://t.me/' + t.ch.slice(1) : null) : null,
    })),
  };
}

// ---------- player API ----------
async function get(ctx) {
  return view(await tasksOfMonth(ctx.store, ctx.now), ctx.user, ctx.now);
}

const sign = (cfg, uid, month, i, at) =>
  crypto.createHmac('sha256', crypto.createHash('sha256').update('event:' + cfg.botToken).digest()).update(`${uid}:${month}:${i}:${at}`).digest('hex');

async function current(ctx, body) {
  const tasks = await tasksOfMonth(ctx.store, ctx.now);
  const i = Number(body.i);
  const e = ensure(JSON.parse(JSON.stringify({ ev: ctx.user.ev || null })), ctx.now);
  if (!tasks.length) throw ge('gone', 'There is no event right now');
  if (!Number.isInteger(i) || i !== e.i || i >= tasks.length) throw ge('bad_request', 'This task is not open. Reopen the event.');
  return { tasks, t: tasks[i], i };
}

// link tasks: the player opens the link first, then waits a few seconds
async function start(ctx, body) {
  const { t, i } = await current(ctx, body);
  if (TYPES[t.k].post && !(await tg.isMember(ctx.uid, t.ch))) return { join: 'https://t.me/' + t.ch.slice(1) };
  const at = ctx.now;
  return { t: at, sig: sign(ctx.cfg, ctx.uid, monthOf(ctx.now), i, at), wait: LINK_WAIT_SEC };
}

async function claim(ctx, body) {
  if (ctx.user.locked) throw ge('locked', 'Your account is under review. Contact support.');
  const { tasks, t, i } = await current(ctx, body);
  if (t.k === 'channel') {
    if (!(await tg.isMember(ctx.uid, t.ch))) throw ge('not_member', 'Join first, then tap Claim');
  } else if (t.k === 'link' || TYPES[t.k].post) {
    if (TYPES[t.k].post && !(await tg.isMember(ctx.uid, t.ch))) throw ge('not_member', 'Join first, then tap Claim');
    const at = Number(body.t);
    const a = Buffer.from(String(body.sig || ''));
    const b = Buffer.from(sign(ctx.cfg, ctx.uid, monthOf(ctx.now), i, at));
    if (!Number.isFinite(at) || a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw ge('bad_token', 'Open the task again');
    if ((ctx.now - at) / 1000 < LINK_WAIT_SEC - 1) throw ge('too_fast', 'Please wait a little longer');
  }
  const r = await mutate(
    ctx.store,
    ctx.uid,
    (d) => {
      if (d.banned) throw ge('banned', 'Account blocked');
      if (d.locked) throw ge('locked', 'Your account is under review. Contact support.');
      const e = ensure(d, ctx.now);
      if (e.i !== i) throw ge('already', 'Already claimed');
      if (!isStep(t.k) && progressOf(e, t) < t.n) throw ge('not_ready', 'Finish the task first');
      game.eventReward(d, t.r, ctx.now);
      e.i += 1;
      const next = tasks[e.i];
      // the next task starts counting from zero
      e.bk = next ? next.k : '';
      e.b = next ? e.c[next.k] || 0 : 0;
      return rewardText(t.r);
    },
    ctx.now
  );
  return { doc: r.doc, message: 'Reward received: ' + r.result, view: view(tasks, r.doc, ctx.now) };
}

// ---------- admin ----------
// one message with the numbers / lines for a new task -> { task } | { error }
function parseTask(k, rt, rid, text) {
  if (!TYPES[k] || !REWARD_TYPES.includes(rt)) return { error: 'Start again with ➕ Add Task.' };
  if ((rt === 'feed' && !game.FEED[rid]) || ((rt === 'fish' || rt === 'rent') && !game.FISH[rid])) return { error: 'Start again with ➕ Add Task.' };
  const num = (v) => Number(String(v).replace(/,/g, ''));
  const whole = (v, max) => Number.isInteger(v) && v >= 1 && v <= max;
  const MAX = { gold: 1000000, pond: 1000000, feed: 100, fish: 1, rent: 60 };
  const task = { k, n: 1, r: { t: rt, id: rid || null, a: 1 } };
  let amount;
  if (k === 'link') {
    const L = String(text || '').split('\n').map((x) => x.trim()).filter(Boolean);
    if (L.length < (rt === 'fish' ? 2 : 3)) return { error: 'Send ' + (rt === 'fish' ? '2 lines: title, link' : '3 lines: title, link, reward amount') + '.' };
    task.title = L[0].replace(/[<>]/g, '').slice(0, 60);
    if (!/^https:\/\/[^\s<>"']{4,300}$/i.test(L[1])) return { error: 'The link must start with https://' };
    task.url = L[1];
    amount = L[2];
  } else if (TYPES[k].post) {
    const [u, a] = String(text || '').trim().split(/\s+/);
    const p = require('./lib-tasks').postLink(u);
    if (!p) return { error: 'Start with the post link, like https://t.me/mychannel/25' };
    task.ch = p.ch;
    task.url = p.link;
    amount = a;
  } else if (k === 'channel') {
    const [ch, a] = String(text || '').trim().split(/\s+/);
    if (!/^@[A-Za-z0-9_]{4,}$/.test(ch || '')) return { error: 'Start with the channel, like @mychannel' };
    task.ch = ch;
    amount = a;
  } else {
    const p = String(text || '').trim().split(/\s+/);
    task.n = num(p[0]);
    amount = p[1];
    if (!whole(task.n, 100000)) return { error: 'The first number (how many times) must be a whole number.' };
  }
  if (rt !== 'fish') {
    task.r.a = num(amount);
    if (!whole(task.r.a, MAX[rt])) return { error: `The reward amount must be a whole number from 1 to ${MAX[rt]}.` };
  }
  return { task };
}

async function draft(store) {
  const c = await store.getCfg();
  return Array.isArray(c.evDraft) ? c.evDraft : [];
}
const saveDraft = (store, list) => store.setCfg({ evDraft: list.slice(0, MAX_TASKS) });

// which = 'now' | 'next'. Only this month and next month are kept.
async function publish(store, which, now) {
  const list = await draft(store);
  if (!list.length) return { error: 'The draft is empty.' };
  const c = await store.getCfg();
  const old = c.evPass || {};
  const month = which === 'next' ? nextMonth(now) : monthOf(now);
  const evPass = {};
  for (const m of [monthOf(now), nextMonth(now)]) if (old[m]) evPass[m] = old[m];
  evPass[month] = list;
  await store.setCfg({ evPass });
  return { month, count: list.length };
}

module.exports = { MAX_TASKS, TYPES, REWARD_TYPES, monthOf, nextMonth, nextMonthStart, ensure, bump, onAction, titleOf, rewardText, get, start, claim, parseTask, draft, saveDraft, publish };

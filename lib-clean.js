'use strict';
// Cleaning (keeps the free MongoDB plan small).
//  - every 10 minutes: promo codes whose time is over are deleted; tasks older than 30 days are deleted
//  - every week: old Event Pass months are deleted
// Players, task orders and ad confirmations are removed by TTL indexes (see lib-dbhealth.js).
const { monthOf, nextMonth } = require('./lib-event');
const WEEK = 7 * 24 * 3600 * 1000;
const DAY = 24 * 3600 * 1000;
const TASK_DAYS = 30;

// a promo code is deleted as soon as its time is over (old codes without an end time: 24 h after they were made)
async function promos(store, now = Date.now()) {
  const c = await store.getCfg();
  const all = (c.bonus && c.bonus.promos) || {};
  const dead = Object.keys(all).filter((k) => {
    const p = all[k] || {};
    const end = Number(p.exp) > 0 ? Number(p.exp) : Number(p.at) > 0 ? Number(p.at) + DAY : 0;
    return /^[A-Z0-9]{1,32}$/.test(k) && end > 0 && end < now;
  });
  if (!dead.length) return 0;
  if (store.db) { // remove only these codes (the "used" counters of the running codes are not touched)
    const unset = {};
    for (const k of dead) unset['bonus.promos.' + k] = '';
    await store.db.collection('botSettings').updateOne({ _id: 'cfg' }, { $unset: unset });
    store._cfgAt = 0; // forget the cached settings
  } else {
    for (const k of dead) delete all[k];
    await store.setCfg({ bonus: c.bonus });
  }
  return dead.length;
}

// Tasks older than 30 days are deleted. NOT deleted:
//  - a task the admin pinned (📌 in the admin bot)
//  - a task a player paid for that is not full yet (he has not received what he paid for)
//  - a task connected to the published Event Pass (this or next month), as long as that pass runs:
//    the same link / channel as a pass step; or, for "complete N tasks" steps, the newest N tasks
// The very first deletion happens 24 hours after this rule starts, so the admin has time to pin tasks.
async function oldTasks(store, now = Date.now()) {
  const c = await store.getCfg();
  if (!c.taskTtlFrom) { await store.setCfg({ taskTtlFrom: now }); return 0; }
  if (now - c.taskTtlFrom < DAY) return 0;
  const pass = c.evPass || {};
  const steps = [monthOf(now), nextMonth(now)].flatMap((m) => (Array.isArray(pass[m]) ? pass[m] : []));
  const needed = (k) => Math.max(0, ...steps.filter((s) => s.k === k).map((s) => Number(s.n) || 0));
  let offer = needed('offer');
  let posts = needed('posts');
  const links = new Set(steps.flatMap((s) => [s.url, s.ch ? 'https://t.me/' + s.ch.slice(1) : '']).filter(Boolean));
  const rows = await store.tasksFind({}, 5000, 0);
  rows.sort((a, b) => Number(b.at) - Number(a.at)); // newest first
  let n = 0;
  for (const t of rows) {
    // the newest open tasks are the ones the count steps need
    let need = false;
    if (t.on && !(t.until && now > t.until) && !(t.max && t.done >= t.max)) {
      if (offer > 0) { offer -= 1; need = true; }
      if (posts > 0 && t.vt === 'post') { posts -= 1; need = true; }
    }
    if (need || !(Number(t.at) > 0) || now - t.at < TASK_DAYS * DAY) continue;
    if (t.keep || (t.usr && !(t.max && t.done >= t.max))) continue;
    if (links.has(t.link)) continue;
    await store.taskDelete(t._id);
    n += 1;
  }
  return n;
}

// Rented fish (Event Pass reward) whose days are over are removed from the database
async function rentedFish(store, now = Date.now()) {
  if (!store.col) return 0;
  const r = await store.col.updateMany({ 'fishes.x': { $lte: now } }, { $pull: { fishes: { x: { $lte: now } } }, $inc: { ver: 1 } });
  return (r && r.modifiedCount) || 0;
}

// daily user numbers older than 30 days are removed
async function oldDays(store, now = Date.now()) {
  if (!store.db) return 0;
  const lim = 'dau:' + new Date(now - 30 * DAY).toISOString().slice(0, 10);
  const r = await store.db.collection('counters').deleteMany({ _id: { $gte: 'dau:', $lt: lim } });
  return (r && r.deletedCount) || 0;
}

// Event Pass: keep last month, this month and the published next month. Anything older is deleted,
// both the month's task list (settings) and the players' progress for it. The admin's draft is never touched.
const prevMonth = (now) => {
  const [y, m] = monthOf(now).split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
};
async function oldPasses(store, now = Date.now()) {
  const limit = prevMonth(now);
  const c = await store.getCfg();
  const all = c.evPass || {};
  const dead = Object.keys(all).filter((m) => m < limit);
  if (dead.length) {
    const evPass = {};
    for (const m of Object.keys(all)) if (!dead.includes(m)) evPass[m] = all[m];
    await store.setCfg({ evPass });
  }
  let players = 0;
  if (store.db) players = (await store.col.updateMany({ 'ev.m': { $lt: limit } }, { $unset: { ev: '' } })).modifiedCount;
  return { months: dead.length, players };
}

function start(store) {
  const run = async () => {
    try {
      const st = (await store.getCfg()).clean || 0;
      if (Date.now() - st < WEEK) return;
      await store.setCfg({ clean: Date.now() });
      const p = await oldPasses(store);
      console.log(JSON.stringify({ level: 'info', msg: 'weekly clean done', passMonthsRemoved: p.months, passPlayersCleared: p.players }));
    } catch (e) {
      console.error(JSON.stringify({ level: 'warn', msg: 'weekly clean failed: ' + String(e && e.message).slice(0, 120) }));
    }
  };
  const often = async () => {
    try {
      const codes = await promos(store);
      const tasks = await oldTasks(store);
      const rent = await rentedFish(store);
      await oldDays(store);
      if (codes || tasks || rent) console.log(JSON.stringify({ level: 'info', msg: 'clean done', promosRemoved: codes, tasksRemoved: tasks, rentEnded: rent }));
    } catch (e) {
      console.error(JSON.stringify({ level: 'warn', msg: 'clean failed: ' + String(e && e.message).slice(0, 120) }));
    }
  };
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, 6 * 3600 * 1000).unref();
  setTimeout(often, 90 * 1000).unref();
  setInterval(often, 10 * 60 * 1000).unref();
}

module.exports = { start, oldPasses, promos, oldTasks, rentedFish };

'use strict';
// Weekly cleaning (keeps the free MongoDB plan small). Player data resets itself every day (ads / feed counters)
// and old accounts, tasks and task orders are removed by TTL indexes (see lib-dbhealth.js); this removes dead promo codes and old Event Pass months.
const { monthOf } = require('./lib-event');
const WEEK = 7 * 24 * 3600 * 1000;
const KEEP = 7 * 24 * 3600 * 1000; // an ended promo code is kept 7 days, then deleted

async function promos(store) {
  if (!store.db) return 0; // in-memory store (tests)
  const col = store.db.collection('botSettings');
  const d = await col.findOne({ _id: 'cfg' }, { projection: { 'bonus.promos': 1 } });
  const all = (d && d.bonus && d.bonus.promos) || {};
  const now = Date.now();
  const dead = Object.keys(all).filter((k) => {
    const p = all[k] || {};
    const ended = (Number(p.exp) > 0 && Number(p.exp) < now - KEEP) || (Number(p.max) > 0 && Number(p.used || 0) >= Number(p.max) && Number(p.at || 0) < now - KEEP);
    return /^[A-Z0-9]{1,32}$/.test(k) && ended;
  });
  if (!dead.length) return 0;
  const unset = {};
  for (const k of dead) unset['bonus.promos.' + k] = '';
  await col.updateOne({ _id: 'cfg' }, { $unset: unset });
  return dead.length;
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
      const n = await promos(store);
      const p = await oldPasses(store);
      console.log(JSON.stringify({ level: 'info', msg: 'weekly clean done', promosRemoved: n, passMonthsRemoved: p.months, passPlayersCleared: p.players }));
    } catch (e) {
      console.error(JSON.stringify({ level: 'warn', msg: 'weekly clean failed: ' + String(e && e.message).slice(0, 120) }));
    }
  };
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, 6 * 3600 * 1000).unref();
}

module.exports = { start, oldPasses };

'use strict';
// Weekly cleaning (keeps the free MongoDB plan small). Player data resets itself every day (ads / feed counters)
// and old accounts, tasks and task orders are removed by TTL indexes (see lib-dbhealth.js); this removes dead promo codes.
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

function start(store) {
  const run = async () => {
    try {
      const st = (await store.getCfg()).clean || 0;
      if (Date.now() - st < WEEK) return;
      await store.setCfg({ clean: Date.now() });
      const n = await promos(store);
      console.log(JSON.stringify({ level: 'info', msg: 'weekly clean done', promosRemoved: n }));
    } catch (e) {
      console.error(JSON.stringify({ level: 'warn', msg: 'weekly clean failed: ' + String(e && e.message).slice(0, 120) }));
    }
  };
  setTimeout(run, 60 * 1000).unref();
  setInterval(run, 6 * 3600 * 1000).unref();
}

module.exports = { start };

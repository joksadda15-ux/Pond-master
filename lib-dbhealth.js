// FILE PATH: /lib-dbhealth.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// 🗄 Database Health (admin bot): how full the free MongoDB (512 MB) is, whether every index exists,
// whether the auto-delete of banned players works, and a few "is the data sane?" checks.
// "Fix" only creates / repairs indexes. It never edits or deletes player data by itself.

const game = require('./lib-game');
const DAY = 86400;
const FREE_LIMIT_MB = 512;

// Indexes the game needs. key = index key, opts = options. Keep in sync with what the code queries.
const INDEX_SPECS = [
  { label: 'open withdrawals', key: { 'wd.st': 1 }, opts: { sparse: true } },
  { label: 'newest players', key: { created: -1 } },
  { label: 'last seen', key: { seen: -1 } },
  { label: 'accounts per device', key: { dev: 1 }, opts: { sparse: true } },
  { label: 'accounts per phone fingerprint', key: { fp: 1, ipH: 1 }, opts: { sparse: true } },
  { label: 'accounts per IP', key: { ipH: 1 }, opts: { sparse: true } },
  { label: 'referral leaderboard', key: { friends: -1 }, opts: { partialFilterExpression: { friends: { $gt: 0 } } } },
  { label: 'locked accounts', key: { locked: 1 }, opts: { partialFilterExpression: { locked: true } } },
  // TTL = MongoDB deletes the player by itself after the time. "overdue" = documents that should already be gone
  // (t(secs) = the date that long ago, plus 2 hours of grace for MongoDB's 60-second sweeper). Days come from lib-game.js.
  { label: 'banned players (60d after ban)', key: { bannedAt: 1 }, opts: { expireAfterSeconds: game.BANNED_DELETE_DAYS * DAY, partialFilterExpression: { banned: true } }, ttl: true,
    overdue: (t) => ({ banned: true, bannedAt: { $lt: t(game.BANNED_DELETE_DAYS * DAY) } }) },
  { label: 'empty inactive accounts (90d without opening the game)', key: { seenAt: 1 }, opts: { expireAfterSeconds: game.IDLE_DELETE_DAYS * DAY, partialFilterExpression: { gc: true } }, ttl: true,
    overdue: (t) => ({ gc: true, seenAt: { $lt: t(game.IDLE_DELETE_DAYS * DAY) } }) },
  // Tasks page (collections `tasks` and `taskOrders`, see lib-tasks.js)
  { coll: 'tasks', label: 'task lists', key: { cat: 1, on: 1, at: -1 } },
  // A task that reached its limit (every slot used) is hidden at once and its data is deleted 15 days later (admin + player tasks).
  { coll: 'tasks', label: 'finished tasks (15d after they are full)', key: { doneAt: 1 }, opts: { expireAfterSeconds: game.TASK_KEEP_DAYS * DAY }, ttl: true,
    overdue: (t) => ({ doneAt: { $lt: t(game.TASK_KEEP_DAYS * DAY) } }) },
  { coll: 'taskOrders', label: 'task orders (30d after paid / cancelled)', key: { ttlAt: 1 }, opts: { expireAfterSeconds: 30 * DAY }, ttl: true,
    overdue: (t) => ({ ttlAt: { $lt: t(30 * DAY) } }) },
  { coll: 'adGrants', label: 'Adsgram confirmations (1h)', key: { at: 1 }, opts: { expireAfterSeconds: 3600 }, ttl: true,
    overdue: (t) => ({ at: { $lt: t(3600) } }) },
  { coll: 'taskOrders', label: 'task orders by player', key: { uid: 1, status: 1 } },
];

const same = (a, b) => JSON.stringify(a || null) === JSON.stringify(b || null);

// pure: state of ONE index -> 'ok' | 'missing' | 'wrong'
function judgeIndex(spec, indexes) {
  const ix = (indexes || []).find((i) => same(i.key, spec.key));
  if (!ix) return { state: 'missing' };
  const o = spec.opts || {};
  if (spec.ttl && ix.expireAfterSeconds !== o.expireAfterSeconds) return { state: 'wrong', name: ix.name, why: 'auto-delete time is ' + (ix.expireAfterSeconds == null ? 'OFF' : Math.round(ix.expireAfterSeconds / DAY) + 'd') };
  if (!same(ix.partialFilterExpression, o.partialFilterExpression)) return { state: 'wrong', name: ix.name, why: 'filter differs' };
  if (!!ix.sparse !== !!o.sparse) return { state: 'wrong', name: ix.name, why: 'sparse differs' };
  return { state: 'ok', name: ix.name };
}

const mb = (n) => n / 1048576;
const fmtMb = (n) => (mb(n) >= 10 ? mb(n).toFixed(0) : mb(n).toFixed(1)) + ' MB';
const dur = (ms) => {
  const m = Math.floor(ms / 60000);
  return m < 60 ? m + ' min' : m < 2880 ? Math.floor(m / 60) + ' h' : Math.floor(m / 1440) + ' d';
};

async function healthReport(store, now) {
  const db = store.db;
  const col = store.col;
  const lines = [];
  let bad = 0;
  let warn = 0;

  // 1. connection speed
  try {
    const t0 = Date.now();
    await db.command({ ping: 1 });
    const ms = Date.now() - t0;
    lines.push(`📡 <b>Database ping:</b> ${ms} ms ${ms > 800 ? '🔴' : ms > 300 ? '🟡' : '🟢'}`);
    if (ms > 800) warn++;
  } catch (e) {
    lines.push('📡 <b>Database ping:</b> 🔴 FAILED (' + String(e.message).slice(0, 60) + ')');
    return { text: '🗄 <b>Database Health</b>\n\n' + lines.join('\n\n'), bad: 1, warn, needFix: false };
  }

  // 2. storage
  try {
    const st = await db.command({ dbStats: 1 });
    const used = (st.storageSize || 0) + (st.indexSize || 0);
    const pct = Math.round((100 * mb(used)) / FREE_LIMIT_MB);
    lines.push(`💾 <b>Storage:</b> ${fmtMb(used)} of ${FREE_LIMIT_MB} MB (<b>${pct}%</b>) ${pct >= 80 ? '🔴' : pct >= 50 ? '🟡' : '🟢'}\n<i>data ${fmtMb(st.storageSize || 0)} · indexes ${fmtMb(st.indexSize || 0)}</i>`);
    if (pct >= 80) bad++;
    else if (pct >= 50) warn++;
  } catch (e) {
    lines.push('💾 Storage: could not read (' + String(e.message).slice(0, 60) + ')');
  }

  // 3. collections
  const sizes = [];
  for (const n of ['players', 'tasks', 'taskOrders', 'botSettings']) {
    try {
      const s = await db.command({ collStats: n });
      sizes.push(`• ${n}: ${fmtMb((s.storageSize || 0) + (s.totalIndexSize || 0))} · ${(s.count || 0).toLocaleString('en')} docs${s.count ? ' · avg ' + Math.round(s.avgObjSize || 0) + ' B' : ''}`);
    } catch { /* collection does not exist yet */ }
  }
  if (sizes.length) lines.push('📚 <b>Collections</b>\n' + sizes.join('\n'));

  // 4. indexes (each spec says which collection it belongs to; default = players)
  const idxOf = {};
  const colOf = (sp) => (sp.coll ? db.collection(sp.coll) : col);
  for (const sp of INDEX_SPECS) {
    const k = sp.coll || 'players';
    if (!idxOf[k]) { try { idxOf[k] = await colOf(sp).listIndexes().toArray(); } catch { idxOf[k] = []; } }
  }
  const idx = idxOf.players || [];
  const il = [];
  let needFix = false;
  for (const sp of INDEX_SPECS.filter((x) => !x.ttl)) {
    const j = judgeIndex(sp, idxOf[sp.coll || 'players']);
    if (j.state === 'ok') il.push('✅ ' + sp.label);
    else { il.push((j.state === 'missing' ? '❌ ' : '⚠️ ') + sp.label + ' — ' + (j.state === 'missing' ? 'index missing' : j.why)); bad++; needFix = true; }
  }
  lines.push('🔎 <b>Indexes</b>\n' + il.join('\n'));

  // 5. TTL auto-delete: is every TTL index correct, and is anything overdue (= the TTL is NOT working)?
  const tt = (secs) => new Date(now - secs * 1000 - 2 * 3600 * 1000);
  const tl = [];
  for (const sp of INDEX_SPECS.filter((x) => x.ttl)) {
    const j = judgeIndex(sp, idxOf[sp.coll || 'players']);
    let icon = '✅', note = '';
    if (j.state !== 'ok') { icon = j.state === 'missing' ? '❌' : '⚠️'; note = j.state === 'missing' ? 'index missing' : j.why; bad++; needFix = true; }
    try {
      const over = await colOf(sp).countDocuments(sp.overdue(tt));
      if (over > 0) { icon = '🔴'; note = `${over.toLocaleString('en')} overdue, should already be deleted` + (note ? ' · ' + note : ''); bad++; needFix = true; }
    } catch { /* ignore */ }
    tl.push(`${icon} ${sp.label}${note ? ' — ' + note : ''}`);
  }
  try {
    const n = await store.untracked();
    if (n > 0) { tl.push(`⚠️ ${n.toLocaleString('en')} old player(s) are not tracked yet — tap 🔧 Fix to start the clock (empty accounts idle 90+ days are then deleted)`); warn++; needFix = true; }
    const gc = await col.countDocuments({ gc: true });
    tl.push(`<i>${gc.toLocaleString('en')} empty account(s) can expire if they stay away 90 days</i>`);
  } catch { /* ignore */ }
  lines.push('🧹 <b>TTL auto-delete</b>\n' + tl.join('\n'));

  // 6. data sanity + stuck withdrawals
  const checks = [];
  const run = async (label, filter) => {
    try {
      const n = await col.countDocuments(filter);
      checks.push((n ? '🔴 ' : '✅ ') + label + (n ? ': <b>' + n + '</b>' : ''));
      if (n) bad++;
    } catch { checks.push('⚪ ' + label + ': could not check'); }
  };
  await run('negative gold / $POND', { $or: [{ coins: { $lt: 0 } }, { pnd: { $lt: 0 } }] });
  await run('more than 12 fish', { 'fishes.12': { $exists: true } });
  await run('withdrawals stuck in "paying" (>10 min)', { wd: { $elemMatch: { st: 'paying', payAt: { $lt: now - 600000 } } } });
  await run('withdrawals with UNCLEAR payment (check payout wallet)', { 'wd.st': 'unclear' });
  lines.push('🧪 <b>Data checks</b>\n' + checks.join('\n'));

  // 7. oldest waiting withdrawal
  try {
    const r = await col.aggregate([{ $match: { 'wd.st': 'pending' } }, { $unwind: '$wd' }, { $match: { 'wd.st': 'pending' } }, { $group: { _id: null, oldest: { $min: '$wd.t' }, n: { $sum: 1 } } }]).toArray();
    if (r.length) {
      const age = now - r[0].oldest;
      lines.push(`⏳ <b>Waiting withdrawals:</b> ${r[0].n} · oldest ${dur(age)} ${age > 72 * 3600000 ? '🔴' : age > 24 * 3600000 ? '🟡' : '🟢'}`);
      if (age > 72 * 3600000) warn++;
    } else lines.push('⏳ <b>Waiting withdrawals:</b> none 🟢');
  } catch { /* ignore */ }

  // 8. this server
  const mem = process.memoryUsage();
  lines.push(`🖥 <b>Server:</b> up ${dur(process.uptime() * 1000)} · memory ${fmtMb(mem.rss)}`);

  lines.push(bad === 0 ? (warn ? '🟡 <b>Mostly fine</b> (see yellow lines).' : '🟢 <b>All good.</b>') : `🔴 <b>${bad} problem(s).</b>${needFix ? ' Tap 🔧 Fix indexes, then 🔄 Refresh after a few minutes.' : ''}`);
  return { text: '🗄 <b>Database Health</b>\n\n' + lines.join('\n\n'), bad, warn, needFix };
}

// create / correct the indexes. Only indexes are touched.
async function repairIndexes(store) {
  const out = [];
  for (const sp of INDEX_SPECS) {
    try {
      const col = sp.coll ? store.db.collection(sp.coll) : store.col;
      let idx = [];
      try { idx = await col.listIndexes().toArray(); } catch { /* new collection */ }
      const j = judgeIndex(sp, idx);
      if (j.state === 'ok') { out.push('✅ ' + sp.label + ': already correct'); continue; }
      if (j.state === 'wrong') {
        if (sp.ttl && same(idx.find((i) => i.name === j.name).partialFilterExpression, sp.opts.partialFilterExpression) && idx.find((i) => i.name === j.name).expireAfterSeconds != null) {
          await store.db.command({ collMod: sp.coll || 'players', index: { name: j.name, expireAfterSeconds: sp.opts.expireAfterSeconds } });
          out.push('🔧 ' + sp.label + ': time corrected');
          continue;
        }
        await col.dropIndex(j.name);
      }
      await col.createIndex(sp.key, sp.opts || {});
      out.push('🔧 ' + sp.label + ': ' + (j.state === 'missing' ? 'created' : 'recreated'));
    } catch (e) {
      out.push('❌ ' + sp.label + ': ' + String(e.message).slice(0, 80));
    }
  }
  try {
    const r = await store.backfillTtl();
    out.push(`🔧 TTL tracking: ${r.seenAt} player(s) got a last-seen date, ${r.gc} got the empty-account flag`);
  } catch (e) {
    out.push('❌ TTL tracking: ' + String(e.message).slice(0, 80));
  }
  return out;
}

module.exports = { INDEX_SPECS, judgeIndex, healthReport, repairIndexes, FREE_LIMIT_MB };

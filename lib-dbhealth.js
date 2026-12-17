// FILE PATH: /lib-dbhealth.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// 🗄 Database Health (admin bot): how full the free MongoDB (512 MB) is, whether every index exists,
// whether the auto-delete of banned players works, and a few "is the data sane?" checks.
// "Fix" only creates / repairs indexes. It never edits or deletes player data by itself.

const DAY = 86400;
const FREE_LIMIT_MB = 512;

// Indexes the game needs. key = index key, opts = options. Keep in sync with what the code queries.
const INDEX_SPECS = [
  { label: 'open withdrawals', key: { 'wd.st': 1 }, opts: { sparse: true } },
  { label: 'newest players', key: { created: -1 } },
  { label: 'last seen', key: { seen: -1 } },
  { label: 'locked accounts', key: { locked: 1 }, opts: { partialFilterExpression: { locked: true } } },
  { label: 'banned players auto-delete (60d)', key: { bannedAt: 1 }, opts: { expireAfterSeconds: 60 * DAY, partialFilterExpression: { banned: true } }, ttl: true },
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
  for (const n of ['players', 'botSettings']) {
    try {
      const s = await db.command({ collStats: n });
      sizes.push(`• ${n}: ${fmtMb((s.storageSize || 0) + (s.totalIndexSize || 0))} · ${(s.count || 0).toLocaleString('en')} docs${s.count ? ' · avg ' + Math.round(s.avgObjSize || 0) + ' B' : ''}`);
    } catch { /* collection does not exist yet */ }
  }
  if (sizes.length) lines.push('📚 <b>Collections</b>\n' + sizes.join('\n'));

  // 4. indexes
  let idx = [];
  try { idx = await col.listIndexes().toArray(); } catch { /* ignore */ }
  const il = [];
  let needFix = false;
  for (const sp of INDEX_SPECS) {
    const j = judgeIndex(sp, idx);
    if (j.state === 'ok') il.push('✅ ' + sp.label);
    else { il.push((j.state === 'missing' ? '❌ ' : '⚠️ ') + sp.label + ' — ' + (j.state === 'missing' ? 'index missing' : j.why)); bad++; needFix = true; }
  }
  lines.push('🔎 <b>Indexes</b>\n' + il.join('\n'));

  // 5. banned players that should already be gone (TTL works?)
  try {
    const over = await col.countDocuments({ banned: true, bannedAt: { $lt: new Date(now - 60 * DAY * 1000 - 2 * 3600 * 1000) } });
    if (over > 0) { lines.push(`🧹 <b>Auto-delete:</b> 🔴 ${over} banned player(s) are overdue (should be deleted already)`); bad++; needFix = true; }
    else lines.push('🧹 <b>Auto-delete of banned players:</b> ✅ nothing overdue');
  } catch { /* ignore */ }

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
  const col = store.col;
  const out = [];
  let idx = [];
  try { idx = await col.listIndexes().toArray(); } catch { /* new collection */ }
  for (const sp of INDEX_SPECS) {
    try {
      const j = judgeIndex(sp, idx);
      if (j.state === 'ok') { out.push('✅ ' + sp.label + ': already correct'); continue; }
      if (j.state === 'wrong') {
        if (sp.ttl && same(idx.find((i) => i.name === j.name).partialFilterExpression, sp.opts.partialFilterExpression) && idx.find((i) => i.name === j.name).expireAfterSeconds != null) {
          await store.db.command({ collMod: 'players', index: { name: j.name, expireAfterSeconds: sp.opts.expireAfterSeconds } });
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
  return out;
}

module.exports = { INDEX_SPECS, judgeIndex, healthReport, repairIndexes, FREE_LIMIT_MB };

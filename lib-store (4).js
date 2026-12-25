// FILE PATH: /lib-store.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Saves players. Two stores with the same 3 functions (get / insert / replace):
//   MongoStore - the real one (MongoDB Atlas)
//   MemStore   - lives in memory, only for tests
// "mutate" = read player -> run a game action -> save. If two requests touch the same player at the same
// moment, the "ver" number stops one of them from overwriting the other and the action is simply retried.

const game = require('./lib-game');

class MemStore {
  async adGrant() {}
  async adTake() { return true; }
  constructor() {
    this.docs = new Map();
  }
  async get(id) {
    const d = this.docs.get(id);
    return d ? JSON.parse(JSON.stringify(d)) : null;
  }
  async insert(doc) {
    if (this.docs.has(doc._id)) return false;
    this.docs.set(doc._id, JSON.parse(JSON.stringify(doc)));
    return true;
  }
  async replace(id, ver, doc) {
    const cur = this.docs.get(id);
    if (!cur || (cur.ver || 0) !== ver) return false;
    this.docs.set(id, JSON.parse(JSON.stringify(doc)));
    return true;
  }
  async close() {}
  async countBy(field, value) {
    let n = 0;
    for (const d of this.docs.values()) if (d[field] === value) n++;
    return n;
  }
  async countWhere(filter) {
    let n = 0;
    for (const d of this.docs.values()) if (Object.keys(filter).every((k) => d[k] === filter[k])) n++;
    return n;
  }

  // ---- settings + admin queries (same names in MongoStore) ----
  async getCfg() {
    return JSON.parse(JSON.stringify(this.cfg || {})); // a real copy, like the database gives (not shared objects)
  }
  async setCfg(patch) {
    this.cfg = { ...(this.cfg || {}), ...patch };
  }
  async promoUse(code) {
    const b = this.cfg && this.cfg.bonus;
    const p = b && b.promos && b.promos[code];
    if (p) p.used = (p.used || 0) + 1;
  }
  // reserve one use of an admin promo code BEFORE it is paid. false = code unknown or its limit is already reached
  async promoTake(code) {
    const b = this.cfg && this.cfg.bonus;
    const p = b && b.promos && b.promos[code];
    if (!p) return false;
    if (Number(p.max) > 0 && Number(p.used || 0) >= Number(p.max)) return false;
    p.used = (p.used || 0) + 1;
    return true;
  }
  // give the reserved use back (the player could not get the gift, for example he had used the code before)
  async promoGive(code) {
    const b = this.cfg && this.cfg.bonus;
    const p = b && b.promos && b.promos[code];
    if (p && p.used > 0) p.used -= 1;
  }
  _all() {
    return [...this.docs.values()].map((d) => JSON.parse(JSON.stringify(d)));
  }
  async listWd(status, limit, skip) {
    const out = [];
    for (const d of this._all()) for (const w of d.wd || []) if (w.st === status) out.push({ uid: d._id, name: d.name, username: d.username, w });
    out.sort((a, b) => a.w.t - b.w.t);
    return out.slice(skip || 0, (skip || 0) + limit);
  }
  async countWd(status) {
    let n = 0;
    for (const d of this._all()) for (const w of d.wd || []) if (w.st === status) n++;
    return n;
  }
  async findUser(q) {
    q = String(q || '').trim().replace(/^@/, '');
    if (/^\d+$/.test(q)) return this.get(Number(q));
    return this._all().find((d) => String(d.username || '').toLowerCase() === q.toLowerCase()) || null;
  }
  async listUsers(filter, limit, skip) {
    const f = filter === 'locked' ? (d) => d.locked : filter === 'banned' ? (d) => d.banned : () => true;
    return this._all().filter(f).slice(skip || 0, (skip || 0) + limit);
  }
  async countUsers(filter) {
    return (await this.listUsers(filter, 1e9, 0)).length;
  }
  async listDeposits(limit, skip) {
    const out = [];
    for (const d of this._all()) for (const x of d.deps || []) out.push({ uid: d._id, name: d.name, username: d.username, d: x });
    out.sort((a, b) => b.d.t - a.d.t);
    return out.slice(skip || 0, (skip || 0) + limit);
  }
  async stats(now) {
    const a = this._all();
    const st = { players: a.length, locked: 0, banned: 0, active24: 0, new24: 0, gold: 0, pond: 0, depN: 0, depTon: 0, depGold: 0, wdPending: 0, wdPendingPond: 0, wdPaid: 0, wdPaidTon: 0 };
    for (const d of a) {
      if (d.locked) st.locked++;
      if (d.banned) st.banned++;
      if (d.seen > now - 86400000) st.active24++;
      if (d.created > now - 86400000) st.new24++;
      st.gold += d.coins || 0;
      st.pond += d.pnd || 0;
      st.depN += d.depN || 0;
      st.depTon += d.depTon || 0;
      st.depGold += d.depGold || 0;
      st.wdPaid += d.wdOldN || 0; st.wdPaidTon += d.wdOldTon || 0; // old paid records that were cleaned
      for (const w of d.wd || []) {
        if (w.st === 'pending' || w.st === 'paying' || w.st === 'unclear') { st.wdPending++; st.wdPendingPond += w.amt; }
        if (w.st === 'paid') { st.wdPaid++; st.wdPaidTon += w.ton; }
      }
    }
    return st;
  }
  async paidTotals(uid) {
    const d = await this.get(uid);
    const r = { n: (d && d.wdOldN) || 0, ton: (d && d.wdOldTon) || 0, pond: (d && d.wdOldPond) || 0 };
    for (const w of (d && d.wd) || []) if (w.st === 'paid') { r.n++; r.ton += w.ton; r.pond += w.amt; }
    return r;
  }
  async countSince(field, since) { return this._all().filter((d) => d[field] >= since).length; }
  async activeSince(since, skip, limit) {
    return this._all().filter((d) => d.seen >= since).sort((a, b) => b.seen - a.seen).slice(skip, skip + limit).map((d) => ({ id: d._id, name: d.name, seen: d.seen }));
  }
  async bumpDay(day, fresh) {
    this.days = this.days || {};
    const x = (this.days[day] = this.days[day] || { users: 0, fresh: 0 });
    x.users++; if (fresh) x.fresh++;
  }
  async getDays(keys) { return Object.fromEntries(keys.filter((k) => this.days && this.days[k]).map((k) => [k, this.days[k]])); }
  async userIds(limit, skip) {
    return this._all().map((d) => d._id).slice(skip || 0, (skip || 0) + limit);
  }
  // ---- tasks + task orders (same names in MongoStore) ----
  _tm() { return (this.tasks = this.tasks || new Map()); }
  _om() { return (this.orders = this.orders || new Map()); }
  _purgeTasks() { // same job as the MongoDB TTL index: finished tasks are removed TASK_KEEP_DAYS after they got full
    const lim = Date.now() - game.TASK_KEEP_DAYS * 86400000;
    for (const [id, t] of this._tm()) if (t.doneAt && Date.parse(t.doneAt) < lim) this._tm().delete(id);
  }
  async taskInsert(t) { this._tm().set(t._id, JSON.parse(JSON.stringify(t))); }
  async taskGet(id) { this._purgeTasks(); const t = this._tm().get(id); return t ? JSON.parse(JSON.stringify(t)) : null; }
  async taskDelete(id) { this._tm().delete(id); }
  async taskSet(id, patch) { const t = this._tm().get(id); if (t) Object.assign(t, JSON.parse(JSON.stringify(patch))); }
  async tasksActive(cat, limit) {
    this._purgeTasks();
    return [...this._tm().values()].filter((t) => t.on && t.cat === cat).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit).map((t) => JSON.parse(JSON.stringify(t)));
  }
  async tasksFind(filter, limit, skip) {
    this._purgeTasks();
    const f = filter || {};
    return [...this._tm().values()].filter((t) => (!f.cat || t.cat === f.cat) && (!f.by || t.by === f.by) && (f.on === undefined || !!t.on === f.on)).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(skip || 0, (skip || 0) + limit).map((t) => JSON.parse(JSON.stringify(t)));
  }
  async tasksCount(filter) { return (await this.tasksFind(filter, 1e9, 0)).length; }
  // take one slot of a task (atomic). Returns the task, or null if it is off / full.
  async taskTake(id) {
    const t = this._tm().get(id);
    if (!t || !t.on || (t.max && t.done >= t.max)) return null;
    t.done = (t.done || 0) + 1;
    if (t.max && t.done >= t.max) { t.on = false; t.doneAt = new Date().toISOString(); }
    return JSON.parse(JSON.stringify(t));
  }
  async taskGive(id) {
    const t = this._tm().get(id);
    if (!t) return;
    if (t.doneAt) { t.on = true; delete t.doneAt; }
    t.done = Math.max(0, (t.done || 0) - 1);
  }
  async ordInsert(o) { this._om().set(o._id, JSON.parse(JSON.stringify(o))); }
  async ordGet(id) { const o = this._om().get(id); return o ? JSON.parse(JSON.stringify(o)) : null; }
  async ordPending(uid, since) {
    const a = [...this._om().values()].filter((o) => o.uid === uid && o.status === 'pending' && o.createdAt >= since).sort((x, y) => y.createdAt - x.createdAt);
    return a[0] ? JSON.parse(JSON.stringify(a[0])) : null;
  }
  async ordHasTx(hash) { return [...this._om().values()].some((o) => o.txHash === hash); }
  async ordListPending(since, limit) { return [...this._om().values()].filter((o) => o.status === 'pending' && o.createdAt >= since).sort((a, b) => a.createdAt - b.createdAt).slice(0, limit).map((o) => JSON.parse(JSON.stringify(o))); }
  // pending -> paid / cancelled (atomic). Returns the order, or null if it was not pending.
  async ordResolve(id, status, patch) {
    const o = this._om().get(id);
    if (!o || o.status !== 'pending') return null;
    Object.assign(o, patch || {}, { status });
    return JSON.parse(JSON.stringify(o));
  }
  async ensureIndexes() {}
  // a number that only goes up (1, 2, 3 ...): the serial number of withdrawal requests
  async nextSeq(name) {
    this.seq = this.seq || {};
    this.seq[name] = (this.seq[name] || 0) + 1;
    return this.seq[name];
  }
  // players with the most invited friends (banned players are not shown)
  async topReferrers(limit) {
    return this._all().filter((d) => (d.friends || 0) > 0 && !d.banned).sort((a, b) => (b.friends || 0) - (a.friends || 0) || (a.created || 0) - (b.created || 0)).slice(0, limit).map((d) => ({ id: d._id, name: d.name, friends: d.friends || 0, refEarn: d.refEarn || 0 }));
  }
  async refRank(friends) {
    return this._all().filter((d) => (d.friends || 0) > friends && !d.banned).length + 1;
  }
  async untracked() {
    return 0;
  }
  async backfillTtl() {
    return { seenAt: 0, gc: 0 };
  }
  async paidSince(since, by) {
    let ton = 0;
    for (const d of this._all()) for (const w of d.wd || []) if (w.st === 'paid' && w.paidAt >= since && (!by || w.by === by)) ton += w.ton;
    return ton;
  }
}

class MongoStore {
  constructor(client, col) {
    this.client = client;
    this.col = col;
  }
  static async connect(uri, dbName) {
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(uri, { maxPoolSize: 20, serverSelectionTimeoutMS: 10000 });
    await client.connect();
    const col = client.db(dbName).collection('players');
    const st = new MongoStore(client, col);
    st.dbName = dbName;
    await st.ensureIndexes();
    return st;
  }
  async get(id) {
    return this.col.findOne({ _id: id });
  }
  async insert(doc) {
    try {
      await this.col.insertOne(doc);
      return true;
    } catch (e) {
      if (e && e.code === 11000) return false; // already exists
      throw e;
    }
  }
  async replace(id, ver, doc) {
    // old players (saved before the "ver" number existed) have no ver field at all: treat that as 0
    const filter = ver === 0 ? { _id: id, $or: [{ ver: 0 }, { ver: { $exists: false } }] } : { _id: id, ver };
    const r = await this.col.replaceOne(filter, doc);
    return r.matchedCount === 1;
  }
  async close() {
    await this.client.close();
  }
  async countBy(field, value) {
    return this.col.countDocuments({ [field]: value });
  }
  async countWhere(filter) {
    return this.col.countDocuments(filter);
  }

  get db() {
    return this.client.db(this.dbName);
  }

  // indexes the game and the admin panel need (safe to run on every start)
  async ensureIndexes() {
    const { INDEX_SPECS } = require('./lib-dbhealth');
    for (const sp of INDEX_SPECS) {
      const col = sp.coll ? this.db.collection(sp.coll) : this.col;
      try {
        await col.createIndex(sp.key, sp.opts || {});
      } catch (e) {
        // the old finished-task index (5 days, player tasks only) has other settings: replace it by the new 15-day one
        if (sp.coll === 'tasks' && sp.ttl) {
          try {
            const old = (await col.listIndexes().toArray()).find((i) => JSON.stringify(i.key) === JSON.stringify(sp.key));
            if (old) await col.dropIndex(old.name);
            await col.createIndex(sp.key, sp.opts || {});
          } catch (e2) { /* the admin 🗄 Database Health > Fix indexes button can do it later */ }
        }
      }
    }
  }

  // ---- tasks + task orders (collections `tasks` and `taskOrders`) ----
  get tasks() { return this.db.collection('tasks'); }
  get orders() { return this.db.collection('taskOrders'); }
  async taskInsert(t) { await this.tasks.insertOne(t); }
  async taskGet(id) { return this.tasks.findOne({ _id: id }); }
  async taskDelete(id) { await this.tasks.deleteOne({ _id: id }); }
  async taskSet(id, patch) { await this.tasks.updateOne({ _id: id }, { $set: patch }); }
  async tasksActive(cat, limit) { return this.tasks.find({ on: true, cat }).sort({ at: -1 }).limit(limit).toArray(); }
  _tf(f) {
    f = f || {};
    const q = {};
    if (f.cat) q.cat = f.cat;
    if (f.by) q.by = f.by;
    if (f.on !== undefined) q.on = f.on;
    return q;
  }
  async tasksFind(filter, limit, skip) { return this.tasks.find(this._tf(filter)).sort({ at: -1 }).skip(skip || 0).limit(limit).toArray(); }
  // Adsgram server-to-server: Adsgram calls our Reward URL -> adGrant; the player's claim -> adTake (one use, 10 min)
  async adGrant(uid, type) { await this.db.collection('adGrants').insertOne({ uid: Number(uid), type, at: new Date() }); }
  async adTake(uid, type, ms) {
    const col = this.db.collection('adGrants');
    const d = await col.findOne({ uid: Number(uid), type, at: { $gt: new Date(Date.now() - ms) } }, { sort: { at: 1 } });
    if (!d) return false;
    return (await col.deleteOne({ _id: d._id })).deletedCount === 1;
  }
  async tasksCount(filter) { return this.tasks.countDocuments(this._tf(filter)); }
  async taskTake(id) {
    const r = await this.tasks.findOneAndUpdate(
      { _id: id, on: true, $expr: { $or: [{ $eq: [{ $ifNull: ['$max', 0] }, 0] }, { $lt: [{ $ifNull: ['$done', 0] }, '$max'] }] } },
      { $inc: { done: 1 } },
      { returnDocument: 'after' }
    );
    const d = r && r.value !== undefined ? r.value : r; // works with both driver result styles
    if (d && d.max && d.done >= d.max) await this.tasks.updateOne({ _id: id }, { $set: { on: false, doneAt: new Date() } });
    return d || null;
  }
  async taskGive(id) {
    await this.tasks.updateOne({ _id: id, doneAt: { $exists: true } }, { $set: { on: true }, $unset: { doneAt: '' } });
    await this.tasks.updateOne({ _id: id, done: { $gt: 0 } }, { $inc: { done: -1 } });
  }
  async ordInsert(o) { await this.orders.insertOne(o); }
  async ordGet(id) { return this.orders.findOne({ _id: id }); }
  async ordPending(uid, since) { return this.orders.findOne({ uid, status: 'pending', createdAt: { $gte: since } }, { sort: { createdAt: -1 } }); }
  async ordHasTx(hash) { return !!(await this.orders.findOne({ txHash: hash }, { projection: { _id: 1 } })); }
  async ordListPending(since, limit) { return this.orders.find({ status: 'pending', createdAt: { $gte: since } }).sort({ createdAt: 1 }).limit(limit).toArray(); }
  async ordResolve(id, status, patch) {
    const r = await this.orders.findOneAndUpdate({ _id: id, status: 'pending' }, { $set: Object.assign({}, patch || {}, { status }) }, { returnDocument: 'after' });
    return (r && r.value !== undefined ? r.value : r) || null;
  }

  // Old players (saved before the auto-delete update) have no seenAt / gc yet. Called only from the admin "Fix" button.
  async nextSeq(name) {
    const r = await this.db.collection('counters').findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
    const doc = r && r.value !== undefined ? r.value : r; // driver 5 returns {value}, driver 6 returns the document
    return doc.seq;
  }
  async topReferrers(limit) {
    const r = await this.col.find({ friends: { $gt: 0 }, banned: { $ne: true } }, { projection: { name: 1, friends: 1, refEarn: 1 } }).sort({ friends: -1, created: 1 }).limit(limit).toArray();
    return r.map((d) => ({ id: d._id, name: d.name, friends: d.friends || 0, refEarn: d.refEarn || 0 }));
  }
  async refRank(friends) {
    return (await this.col.countDocuments({ friends: { $gt: friends }, banned: { $ne: true } })) + 1;
  }
  async untracked() {
    return this.col.countDocuments({ $or: [{ seenAt: { $exists: false } }, { gc: { $exists: false } }] });
  }
  async backfillTtl() {
    const a = await this.col.updateMany({ seenAt: { $exists: false } }, [{ $set: { seenAt: { $toDate: { $ifNull: ['$seen', { $ifNull: ['$created', '$$NOW'] }] } } } }]);
    const b = await this.col.updateMany({ gc: { $exists: false } }, [
      {
        $set: {
          gc: {
            $and: [
              { $lt: [{ $add: [{ $ifNull: ['$pnd', 0] }, { $sum: { $ifNull: ['$fishes.rw', []] } }, { $sum: { $map: { input: { $objectToArray: { $ifNull: ['$ponds', {}] } }, in: '$$this.v.rw' } } }] }, game.MIN_WITHDRAW] },
              { $lt: [{ $ifNull: ['$coins', 0] }, game.GC_MAX_GOLD] },
              { $eq: [{ $ifNull: ['$depN', 0] }, 0] },
              { $eq: [{ $ifNull: ['$depGold', 0] }, 0] },
              { $eq: [{ $size: { $ifNull: ['$wd', []] } }, 0] },
            ],
          },
        },
      },
    ]);
    return { seenAt: a.modifiedCount, gc: b.modifiedCount };
  }

  // ---- settings (collection botSettings, one document _id:'cfg'), cached 15 seconds ----
  async getCfg() {
    if (this._cfg && Date.now() - this._cfgAt < 15000) return { ...this._cfg };
    const d = await this.db.collection('botSettings').findOne({ _id: 'cfg' });
    this._cfg = d || {};
    this._cfgAt = Date.now();
    return { ...this._cfg };
  }
  async setCfg(patch) {
    await this.db.collection('botSettings').updateOne({ _id: 'cfg' }, { $set: patch }, { upsert: true });
    this._cfgAt = 0;
  }
  // +1 use for an admin promo code (one atomic update, so many players claiming at once are all counted)
  async promoUse(code) {
    if (!/^[A-Z0-9]{1,32}$/.test(code)) return;
    const k = 'bonus.promos.' + code;
    await this.db.collection('botSettings').updateOne({ _id: 'cfg', [k]: { $exists: true } }, { $inc: { [k + '.used']: 1 } });
    this._cfgAt = 0; // the 15-second settings cache must not show an old "used" number
  }
  // reserve one use of an admin promo code BEFORE it is paid (ONE atomic database update, so a code with max 100
  // can never be used 150 times when many players tap at once). false = unknown code or the limit is already reached.
  async promoTake(code) {
    if (!/^[A-Z0-9]{1,32}$/.test(code)) return false;
    const k = 'bonus.promos.' + code;
    const f = '$' + k;
    const r = await this.db.collection('botSettings').updateOne(
      {
        _id: 'cfg',
        [k]: { $exists: true },
        $expr: { $or: [{ $lte: [{ $ifNull: [f + '.max', 0] }, 0] }, { $lt: [{ $ifNull: [f + '.used', 0] }, f + '.max'] }] },
      },
      { $inc: { [k + '.used']: 1 } }
    );
    this._cfgAt = 0;
    return r.matchedCount === 1;
  }
  // give the reserved use back (the player could not get the gift, for example he had used the code before)
  async promoGive(code) {
    if (!/^[A-Z0-9]{1,32}$/.test(code)) return;
    const k = 'bonus.promos.' + code;
    await this.db.collection('botSettings').updateOne({ _id: 'cfg', [k + '.used']: { $gt: 0 } }, { $inc: { [k + '.used']: -1 } });
    this._cfgAt = 0;
  }

  // ---- admin queries ----
  async listWd(status, limit, skip) {
    const rows = await this.col
      .aggregate([
        { $match: { 'wd.st': status } },
        { $project: { name: 1, username: 1, wd: { $filter: { input: '$wd', as: 'w', cond: { $eq: ['$$w.st', status] } } } } },
        { $unwind: '$wd' },
        { $sort: { 'wd.t': 1 } },
        { $skip: skip || 0 },
        { $limit: limit },
      ])
      .toArray();
    return rows.map((r) => ({ uid: r._id, name: r.name, username: r.username, w: r.wd }));
  }
  async countWd(status) {
    const r = await this.col
      .aggregate([{ $match: { 'wd.st': status } }, { $unwind: '$wd' }, { $match: { 'wd.st': status } }, { $count: 'n' }])
      .toArray();
    return r.length ? r[0].n : 0;
  }
  async findUser(q) {
    q = String(q || '').trim().replace(/^@/, '');
    if (/^\d+$/.test(q)) return this.get(Number(q));
    if (!/^[A-Za-z0-9_]{1,32}$/.test(q)) return null;
    return this.col.findOne({ username: { $regex: '^' + q + '$', $options: 'i' } });
  }
  _userFilter(filter) {
    return filter === 'locked' ? { locked: true } : filter === 'banned' ? { banned: true } : {};
  }
  async listUsers(filter, limit, skip) {
    return this.col.find(this._userFilter(filter)).sort({ created: -1 }).skip(skip || 0).limit(limit).toArray();
  }
  async countUsers(filter) {
    return this.col.countDocuments(this._userFilter(filter));
  }
  async listDeposits(limit, skip) {
    const rows = await this.col
      .aggregate([{ $match: { 'deps.0': { $exists: true } } }, { $project: { name: 1, username: 1, deps: 1 } }, { $unwind: '$deps' }, { $sort: { 'deps.t': -1 } }, { $skip: skip || 0 }, { $limit: limit }])
      .toArray();
    return rows.map((r) => ({ uid: r._id, name: r.name, username: r.username, d: r.deps }));
  }
  async stats(now) {
    const day = now - 86400000;
    const a = await this.col
      .aggregate([
        {
          $group: {
            _id: null,
            players: { $sum: 1 },
            locked: { $sum: { $cond: ['$locked', 1, 0] } },
            banned: { $sum: { $cond: ['$banned', 1, 0] } },
            active24: { $sum: { $cond: [{ $gt: ['$seen', day] }, 1, 0] } },
            new24: { $sum: { $cond: [{ $gt: ['$created', day] }, 1, 0] } },
            gold: { $sum: '$coins' },
            pond: { $sum: '$pnd' },
            depN: { $sum: { $ifNull: ['$depN', 0] } },
            depTon: { $sum: { $ifNull: ['$depTon', 0] } },
            depGold: { $sum: { $ifNull: ['$depGold', 0] } },
          },
        },
      ])
      .toArray();
    const w = await this.col
      .aggregate([
        { $match: { 'wd.0': { $exists: true } } },
        { $unwind: '$wd' },
        { $group: { _id: '$wd.st', n: { $sum: 1 }, pond: { $sum: '$wd.amt' }, ton: { $sum: '$wd.ton' } } },
      ])
      .toArray();
    const old = await this.col
      .aggregate([{ $group: { _id: null, n: { $sum: { $ifNull: ['$wdOldN', 0] } }, ton: { $sum: { $ifNull: ['$wdOldTon', 0] } } } }])
      .toArray();
    const st = Object.assign({ players: 0, locked: 0, banned: 0, active24: 0, new24: 0, gold: 0, pond: 0, depN: 0, depTon: 0, depGold: 0 }, a[0] || {});
    delete st._id;
    st.wdPending = 0; st.wdPendingPond = 0; st.wdPaid = old.length ? old[0].n : 0; st.wdPaidTon = old.length ? old[0].ton : 0; // old paid records that were cleaned
    for (const r of w) {
      if (r._id === 'pending' || r._id === 'paying' || r._id === 'unclear') { st.wdPending += r.n; st.wdPendingPond += r.pond; }
      if (r._id === 'paid') { st.wdPaid += r.n; st.wdPaidTon += r.ton; }
    }
    return st;
  }
  async paidTotals(uid) {
    const d = await this.get(uid);
    const r = { n: (d && d.wdOldN) || 0, ton: (d && d.wdOldTon) || 0, pond: (d && d.wdOldPond) || 0 };
    for (const w of (d && d.wd) || []) if (w.st === 'paid') { r.n++; r.ton += w.ton; r.pond += w.amt; }
    return r;
  }
  async paidSince(since, by) {
    const m = { 'wd.st': 'paid', 'wd.paidAt': { $gte: since } };
    if (by) m['wd.by'] = by;
    const r = await this.col.aggregate([{ $match: { 'wd.st': 'paid' } }, { $unwind: '$wd' }, { $match: m }, { $group: { _id: null, ton: { $sum: '$wd.ton' } } }]).toArray();
    return r.length ? r[0].ton : 0;
  }
  async countSince(field, since) { return this.col.countDocuments({ [field]: { $gte: since } }); }
  async activeSince(since, skip, limit) {
    const r = await this.col.find({ seen: { $gte: since } }, { projection: { name: 1, seen: 1 } }).sort({ seen: -1 }).skip(skip).limit(limit).toArray();
    return r.map((d) => ({ id: d._id, name: d.name, seen: d.seen }));
  }
  async bumpDay(day, fresh) {
    await this.db.collection('counters').updateOne({ _id: 'dau:' + day }, { $inc: { users: 1, fresh: fresh ? 1 : 0 } }, { upsert: true });
  }
  async getDays(keys) {
    const r = await this.db.collection('counters').find({ _id: { $in: keys.map((k) => 'dau:' + k) } }).toArray();
    return Object.fromEntries(r.map((d) => [d._id.slice(4), { users: d.users || 0, fresh: d.fresh || 0 }]));
  }
  // every player id (for broadcasts)
  async userIds(limit, skip) {
    const r = await this.col.find({}, { projection: { _id: 1 } }).skip(skip || 0).limit(limit).toArray();
    return r.map((x) => x._id);
  }
}

const TRIES = 8;

// days are counted in Bangladesh time (UTC+6)
const BD = 6 * 3600000;
const bdDay = (ms) => new Date(ms + BD).toISOString().slice(0, 10);
const bdStart = (ms) => Math.floor((ms + BD) / 86400000) * 86400000 - BD;
// daily user counter; never stops a login
const countDay = async (store, now, fresh) => {
  try { await store.bumpDay(bdDay(now), fresh); } catch (e) { console.error(JSON.stringify({ level: 'warn', msg: 'day count failed: ' + String(e && e.message).slice(0, 80) })); }
};

// fn(doc) changes the player and returns a message. Returns { doc, result }.
async function mutate(store, id, fn, now) {
  for (let i = 0; i < TRIES; i++) {
    const doc = await store.get(id);
    if (!doc) throw new game.GameError('no_player', 'Player not found');
    game.migrate(doc, now);
    const ver = doc.ver || 0;
    const result = fn(doc); // may throw a GameError: nothing is saved then
    doc.gc = game.disposable(doc); // used by the auto-delete (TTL) index
    doc.ver = ver + 1;
    if (await store.replace(id, ver, doc)) return { doc, result };
  }
  throw new game.GameError('busy', 'Server is busy, try again');
}

// called on every login: creates the player the first time (and pays the inviter), updates the name later
async function loginPlayer(store, user, startParam, now, extra) {
  extra = extra || {}; // { dev, ipH }: hashed device id + hashed IP (used for the "max accounts per device" rule)
  const id = user.id;
  const existing = await store.get(id);
  if (existing) {
    let firstToday = false;
    const { doc } = await mutate(
      store,
      id,
      (d) => {
        firstToday = !d.seen || bdDay(d.seen) !== bdDay(now);
        d.name = user.name;
        d.username = user.username;
        d.seen = now;
        d.seenAt = new Date(now); // real date: the TTL index needs a date, not a number
        if (extra.dev && !d.dev) d.dev = extra.dev; // old players get their device saved the first time they open the new version
        if (extra.ipH && !d.ipH) d.ipH = extra.ipH;
        if (extra.fp && !d.fp) d.fp = extra.fp; // old players get their phone fingerprint saved the first time they open the new version
        return '';
      },
      now
    );
    if (firstToday) await countDay(store, now, false);
    return doc;
  }
  const refId = /^[0-9]{1,15}$/.test(String(startParam || '')) && Number(startParam) !== id ? Number(startParam) : null; // only a plain number (before: "abc" saved NaN, "1e3" meant 1000)
  const doc = Object.assign(
    { _id: id, ver: 1, name: user.name, username: user.username, banned: false, locked: false, created: now, seen: now, seenAt: new Date(now), ref: refId, ...(extra.dev ? { dev: extra.dev } : {}), ...(extra.ipH ? { ipH: extra.ipH } : {}), ...(extra.fp ? { fp: extra.fp } : {}) },
    game.newState(now)
  );
  doc.gc = game.disposable(doc);
  const created = await store.insert(doc);
  if (!created) return loginPlayer(store, user, null, now, extra); // opened twice at the same time
  await countDay(store, now, true);
  if (refId) {
    try {
      const R = game.refCfg((await store.getCfg()).bonus);
      // level 1 = the inviter, level 2 = the inviter's inviter, level 3 = one more up
      await payChain(store, refId, id, now, (lv, d) => {
        if (lv > 0) return game.creditLevelJoin(d, now, lv, R.coins[lv]);
        require('./lib-event').bump(d, 'refer', 1, now); // Event Pass "invite friends" task
        return game.creditReferral(d, now, { id, name: user.name }, R.coins[0]);
      });
      require('./lib-tg').send(refId, `🎉 <b>Congratulations!</b> 🎉\n\n👤 <b>${require('./lib-tg').esc(user.name)}</b> joined with your link\nNew refer ✅\n\n🎁 You got <b>${R.coins[0]} gold</b> reward\n💎 And <b>lifetime ${R.pct[0]}% commission</b> on everything they buy${R.pond > 0 ? `\n🌊 Plus <b>${R.pond}% $POND</b> of what they collect from their ponds` : ''}`).catch(() => {});
    } catch (e) {
      /* inviter does not exist - nothing to pay */
    }
  }
  return doc;
}

// Walks up the invite chain: the inviter (level 0), the inviter's inviter (level 1), and one more (level 2).
// fn(level, doc) runs inside mutate() for each of them. Stops at a missing player or a loop. A failure never reaches the caller.
async function payChain(store, firstId, selfId, now, fn) {
  const seen = new Set([selfId]);
  let id = firstId;
  for (let lv = 0; lv < game.REF_GENS && id && !seen.has(id); lv++) {
    seen.add(id);
    let next = null;
    try {
      await mutate(store, id, (d) => { next = d.ref || null; return fn(lv, d); }, now);
    } catch (e) {
      if (lv > 0) console.error(JSON.stringify({ level: 'warn', msg: `referral level ${lv + 1} failed for ${id}: ${String(e && e.message).slice(0, 100)}` }));
      break;
    }
    id = next;
  }
}

// $POND commission for the direct inviter, from what a referred player collected. Never fails the caller.
async function payPondCommission(store, uid, refId, base, now, bonus) {
  try {
    if (!refId || refId === uid || !(base > 0)) return 0;
    const pct = game.refCfg(bonus).pond;
    if (!(pct > 0)) return 0;
    let c = 0;
    await mutate(store, uid, (d) => { c = game.commissionPond(d, base, pct); return ''; }, now);
    if (!(c >= 1)) return 0;
    await mutate(store, refId, (d) => { game.creditPondCommission(d, c, now, uid); return ''; }, now);
    return c;
  } catch (e) {
    console.error(JSON.stringify({ level: 'warn', msg: 'pond commission failed: ' + String(e && e.message).slice(0, 120) }));
    return 0;
  }
}

// settings the admin can change in the bot (stored in the database), with the server defaults as fallback
async function settings(store, cfg) {
  const c = await store.getCfg();
  return {
    goldPerTon: Number(c.goldPerTon) > 0 ? Number(c.goldPerTon) : cfg.coinPerTon,
    depositOn: c.depositOn !== false,
    withdrawOn: c.withdrawOn !== false,
    bonus: c.bonus && typeof c.bonus === 'object' ? c.bonus : {}, // daily-login + daily-task rewards set by the admin (see lib-game.js)
  };
}

// Referral commission for something a referred player earned or spent (base = gold). Never fails the caller.
//   level 1 (the direct inviter): the % set by the admin (default 5), small amounts are collected until they make 1 gold
//   level 2 / 3: the admin's own % for those levels (default 0)
async function payCommission(store, uid, refId, base, now, bonus) {
  try {
    if (!refId || !(base > 0)) return 0;
    const R = game.refCfg(bonus);
    if (!R.pct.some((p) => p > 0)) return 0;
    let got = [];
    await mutate(store, uid, (d) => { got = R.pct.map((p, lv) => game.commissionGold(d, base, p, lv)); return ''; }, now);
    await payChain(store, refId, uid, now, (lv, d) => {
      game.creditCommissionAmt(d, got[lv], now, lv === 0 ? uid : null, lv);
      return '';
    });
    return got[0];
  } catch (e) {
    console.error(JSON.stringify({ level: 'warn', msg: 'commission failed: ' + String(e && e.message).slice(0, 120) }));
    return 0;
  }
}

module.exports = { MemStore, MongoStore, mutate, loginPlayer, settings, payChain, payCommission, payPondCommission, bdDay, bdStart };

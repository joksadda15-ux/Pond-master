// FILE PATH: /lib-store.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Saves players. Two stores with the same 3 functions (get / insert / replace):
//   MongoStore - the real one (MongoDB Atlas)
//   MemStore   - lives in memory, only for tests
// "mutate" = read player -> run a game action -> save. If two requests touch the same player at the same
// moment, the "ver" number stops one of them from overwriting the other and the action is simply retried.

const game = require('./lib-game');

class MemStore {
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

  // ---- settings + admin queries (same names in MongoStore) ----
  async getCfg() {
    return { ...(this.cfg || {}) };
  }
  async setCfg(patch) {
    this.cfg = { ...(this.cfg || {}), ...patch };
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
      for (const w of d.wd || []) {
        if (w.st === 'pending' || w.st === 'paying' || w.st === 'unclear') { st.wdPending++; st.wdPendingPond += w.amt; }
        if (w.st === 'paid') { st.wdPaid++; st.wdPaidTon += w.ton; }
      }
    }
    return st;
  }
  async paidTotals(uid) {
    const d = await this.get(uid);
    const r = { n: 0, ton: 0, pond: 0 };
    for (const w of (d && d.wd) || []) if (w.st === 'paid') { r.n++; r.ton += w.ton; r.pond += w.amt; }
    return r;
  }
  async userIds(limit, skip) {
    return this._all().map((d) => d._id).slice(skip || 0, (skip || 0) + limit);
  }
  async ensureIndexes() {}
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

  get db() {
    return this.client.db(this.dbName);
  }

  // indexes the game and the admin panel need (safe to run on every start)
  async ensureIndexes() {
    const { INDEX_SPECS } = require('./lib-dbhealth');
    for (const sp of INDEX_SPECS) await this.col.createIndex(sp.key, sp.opts || {}).catch(() => {});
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
    const st = Object.assign({ players: 0, locked: 0, banned: 0, active24: 0, new24: 0, gold: 0, pond: 0, depN: 0, depTon: 0, depGold: 0 }, a[0] || {});
    delete st._id;
    st.wdPending = 0; st.wdPendingPond = 0; st.wdPaid = 0; st.wdPaidTon = 0;
    for (const r of w) {
      if (r._id === 'pending' || r._id === 'paying' || r._id === 'unclear') { st.wdPending += r.n; st.wdPendingPond += r.pond; }
      if (r._id === 'paid') { st.wdPaid += r.n; st.wdPaidTon += r.ton; }
    }
    return st;
  }
  async paidTotals(uid) {
    const d = await this.get(uid);
    const r = { n: 0, ton: 0, pond: 0 };
    for (const w of (d && d.wd) || []) if (w.st === 'paid') { r.n++; r.ton += w.ton; r.pond += w.amt; }
    return r;
  }
  async paidSince(since, by) {
    const m = { 'wd.st': 'paid', 'wd.paidAt': { $gte: since } };
    if (by) m['wd.by'] = by;
    const r = await this.col.aggregate([{ $match: { 'wd.st': 'paid' } }, { $unwind: '$wd' }, { $match: m }, { $group: { _id: null, ton: { $sum: '$wd.ton' } } }]).toArray();
    return r.length ? r[0].ton : 0;
  }
  // every player id (for broadcasts)
  async userIds(limit, skip) {
    const r = await this.col.find({}, { projection: { _id: 1 } }).skip(skip || 0).limit(limit).toArray();
    return r.map((x) => x._id);
  }
}

const TRIES = 8;

// fn(doc) changes the player and returns a message. Returns { doc, result }.
async function mutate(store, id, fn, now) {
  for (let i = 0; i < TRIES; i++) {
    const doc = await store.get(id);
    if (!doc) throw new game.GameError('no_player', 'Player not found');
    game.migrate(doc, now);
    const ver = doc.ver || 0;
    const result = fn(doc); // may throw a GameError: nothing is saved then
    doc.ver = ver + 1;
    if (await store.replace(id, ver, doc)) return { doc, result };
  }
  throw new game.GameError('busy', 'Server is busy, try again');
}

// called on every login: creates the player the first time (and pays the inviter), updates the name later
async function loginPlayer(store, user, startParam, now) {
  const id = user.id;
  const existing = await store.get(id);
  if (existing) {
    const { doc } = await mutate(
      store,
      id,
      (d) => {
        d.name = user.name;
        d.username = user.username;
        d.seen = now;
        return '';
      },
      now
    );
    return doc;
  }
  const refId = startParam && Number(startParam) !== id ? Number(startParam) : null;
  const doc = Object.assign(
    { _id: id, ver: 1, name: user.name, username: user.username, banned: false, locked: false, created: now, seen: now, ref: refId },
    game.newState(now)
  );
  const created = await store.insert(doc);
  if (!created) return loginPlayer(store, user, null, now); // opened twice at the same time
  if (refId) {
    try {
      await mutate(store, refId, (d) => game.creditReferral(d, now), now);
    } catch (e) {
      /* inviter does not exist - nothing to pay */
    }
  }
  return doc;
}

// settings the admin can change in the bot (stored in the database), with the server defaults as fallback
async function settings(store, cfg) {
  const c = await store.getCfg();
  return {
    goldPerTon: Number(c.goldPerTon) > 0 ? Number(c.goldPerTon) : cfg.coinPerTon,
    depositOn: c.depositOn !== false,
    withdrawOn: c.withdrawOn !== false,
  };
}

module.exports = { MemStore, MongoStore, mutate, loginPlayer, settings };

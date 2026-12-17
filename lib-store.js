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
    // lets you find open withdraw requests quickly:  db.players.find({"wd.st":"pending"})
    await col.createIndex({ 'wd.st': 1 }, { sparse: true }).catch(() => {});
    return new MongoStore(client, col);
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
        return '';
      },
      now
    );
    return doc;
  }
  const refId = startParam && Number(startParam) !== id ? Number(startParam) : null;
  const doc = Object.assign(
    { _id: id, ver: 1, name: user.name, username: user.username, banned: false, created: now, ref: refId },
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

module.exports = { MemStore, MongoStore, mutate, loginPlayer };

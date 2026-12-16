// FILE PATH: /lib-store.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Saving players. Two stores with the same methods:
//  - MongoStore  : the real database (MongoDB Atlas)
//  - MemoryStore : only for tests
// Every save is "compare-and-swap": it only succeeds if nobody else changed the player in the
// meantime (field `rev`). This stops double-spending when someone sends many requests at once.

const game = require('./lib-game');

class MemoryStore {
  constructor() {
    this.m = new Map();
  }
  async get(id) {
    const d = this.m.get(id);
    return d ? structuredClone(d) : null;
  }
  async insert(doc) {
    if (this.m.has(doc._id)) return false;
    this.m.set(doc._id, structuredClone(doc));
    return true;
  }
  async cas(id, rev, doc) {
    const cur = this.m.get(id);
    if (!cur || cur.rev !== rev) return false;
    this.m.set(id, structuredClone({ ...doc, rev: rev + 1 }));
    return true;
  }
}

class MongoStore {
  constructor(col, client) {
    this.col = col;
    this.client = client;
  }
  static async connect(uri, dbName) {
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
      socketTimeoutMS: 15000,
      retryWrites: true,
    });
    await client.connect();
    const col = client.db(dbName).collection('players');
    await col.createIndex({ updatedAt: -1 });
    return new MongoStore(col, client);
  }
  async get(id) {
    return this.col.findOne({ _id: id });
  }
  async insert(doc) {
    try {
      await this.col.insertOne(doc);
      return true;
    } catch (e) {
      if (e && e.code === 11000) return false;
      throw e;
    }
  }
  async cas(id, rev, doc) {
    const r = await this.col.replaceOne({ _id: id, rev }, { ...doc, rev: rev + 1 });
    return r.matchedCount === 1;
  }
  async close() {
    await this.client.close();
  }
}

// Load player, run fn(doc) (it edits doc), save. Retries if somebody else saved first.
// If fn throws (e.g. "Not enough coins") nothing is saved.
async function mutate(store, id, fn, now) {
  for (let i = 0; i < 6; i++) {
    const doc = await store.get(id);
    if (!doc) throw new game.GameError('no_player', 'Player not found');
    const result = fn(doc);
    doc.updatedAt = now;
    if (await store.cas(id, doc.rev, doc)) {
      doc.rev += 1;
      return { doc, result };
    }
  }
  throw new game.GameError('busy', 'Server is busy, try again');
}

// Find the player or create a new one (first time they open the game).
async function loginPlayer(store, user, startParam, now) {
  let doc = await store.get(user.id);
  if (!doc) {
    let refId = null;
    if (startParam) {
      const r = Number(startParam);
      if (Number.isSafeInteger(r) && r > 0 && r !== user.id && (await store.get(r))) refId = r;
    }
    const fresh = {
      _id: user.id,
      rev: 0,
      name: user.name,
      username: user.username,
      banned: false,
      refBy: refId,
      createdAt: now,
      updatedAt: now,
      ...game.newState(now),
    };
    const inserted = await store.insert(fresh);
    if (inserted) {
      doc = fresh;
      if (refId) {
        try {
          await mutate(store, refId, (d) => game.creditReferral(d, now), now);
        } catch (e) {
          console.error(JSON.stringify({ level: 'warn', msg: 'referral credit failed' }));
        }
      }
    } else {
      doc = await store.get(user.id);
    }
  } else if (doc.name !== user.name || doc.username !== user.username) {
    try {
      const r = await mutate(
        store,
        user.id,
        (d) => {
          d.name = user.name;
          d.username = user.username;
        },
        now
      );
      doc = r.doc;
    } catch (e) {
      /* name refresh is not important */
    }
  }
  return doc;
}

module.exports = { MemoryStore, MongoStore, mutate, loginPlayer };

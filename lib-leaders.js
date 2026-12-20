// FILE PATH: /lib-leaders.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Referral leaderboard shown in the game (Profile > Leaderboard): the players with the most invited friends, at most 30.
// The list is cached for 60 seconds, so many players opening it cost the database one small query per minute.
// Only the name and the number of friends are sent (never the Telegram id).

const LIMIT = 30; // the game never shows more than this
const CACHE_MS = 60 * 1000;
let cache = { at: 0, rows: null };

const cleanName = (n) => String(n || 'Player').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) || 'Player';

async function top(store, now) {
  if (cache.rows && now - cache.at < CACHE_MS) return cache.rows;
  const rows = (await store.topReferrers(LIMIT)).map((r) => ({ id: r.id, n: cleanName(r.name), f: r.friends }));
  cache = { at: now, rows };
  return rows;
}

// ctx = { store, uid, now, user }
async function get(ctx) {
  const rows = await top(ctx.store, ctx.now);
  const mine = Number(ctx.user && ctx.user.friends) || 0;
  let me = null;
  if (mine > 0 && !(ctx.user && ctx.user.banned)) {
    const inTop = rows.findIndex((r) => r.id === ctx.uid);
    me = { f: mine, rank: inTop >= 0 ? inTop + 1 : await ctx.store.refRank(mine) };
  }
  return { leaders: rows.map((r, i) => ({ r: i + 1, n: r.n, f: r.f, me: r.id === ctx.uid })), me, limit: LIMIT };
}

function resetCache() { cache = { at: 0, rows: null }; }

module.exports = { get, top, LIMIT, resetCache };

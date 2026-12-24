// FILE PATH: /lib-deposit.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Reads incoming TON payments of our deposit wallet from toncenter.com (public API, no cron needed:
// the player taps "I've paid - check" and the server looks at the latest payments right then).
// Every player pays with their own comment  pm<telegram id>  so we know whose money it is.

function commentOf(inMsg) {
  if (!inMsg) return '';
  if (typeof inMsg.message === 'string' && inMsg.message) return inMsg.message.trim();
  const d = inMsg.msg_data;
  if (d && typeof d.text === 'string') {
    try {
      return Buffer.from(d.text, 'base64').toString('utf8').trim();
    } catch (e) {
      return '';
    }
  }
  return '';
}

async function getJson(url, headers, fetchFn) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const res = await fetchFn(url, { headers, signal: ctrl.signal });
    if (!res.ok) throw new Error('http ' + res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function fromToncenter(cfg, fetchFn) {
  const url = 'https://toncenter.com/api/v2/getTransactions?limit=50&archival=false&address=' + encodeURIComponent(cfg.depositAddress);
  const j = await getJson(url, cfg.tonApiKey ? { 'X-API-Key': cfg.tonApiKey } : {}, fetchFn);
  if (!j || !j.ok || !Array.isArray(j.result)) throw new Error('bad answer');
  const out = [];
  for (const tx of j.result) {
    const m = tx && tx.in_msg;
    if (!m || !m.source) continue; // no sender = not a transfer from a wallet
    const nano = Number(m.value);
    const hash = tx.transaction_id && tx.transaction_id.hash;
    if (!hash || !(nano > 0)) continue;
    out.push({ hash: String(hash), nano, comment: commentOf(m), at: Number(tx.utime) || 0 });
  }
  return out;
}

// second source (tonapi.io), used only when toncenter does not answer
async function fromTonapi(cfg, fetchFn) {
  const url = 'https://tonapi.io/v2/blockchain/accounts/' + encodeURIComponent(cfg.depositAddress) + '/transactions?limit=50';
  const j = await getJson(url, {}, fetchFn);
  if (!j || !Array.isArray(j.transactions)) throw new Error('bad answer');
  const out = [];
  for (const tx of j.transactions) {
    const m = tx && tx.in_msg;
    if (!m || !m.source || !tx.hash) continue;
    const nano = Number(m.value);
    if (!(nano > 0)) continue;
    const text = m.decoded_body && typeof m.decoded_body.text === 'string' ? m.decoded_body.text.trim() : '';
    // same hash form as toncenter (base64), so one payment can never be counted twice
    out.push({ hash: Buffer.from(String(tx.hash), 'hex').toString('base64'), nano, comment: text, at: Number(tx.utime) || 0 });
  }
  return out;
}

// returns [{ hash, nano, comment, at }] - only real incoming transfers with value
let cache = null; // many players waiting on the payment screen share one look at the blockchain (6 seconds)
async function fetchIncoming(cfg, fetchFn = fetch) {
  const shared = fetchFn === globalThis.fetch;
  if (shared && cache && cache.addr === cfg.depositAddress && Date.now() - cache.t < 6000) return cache.list;
  let list;
  try {
    list = await fromToncenter(cfg, fetchFn);
  } catch (e1) {
    console.error(JSON.stringify({ level: 'warn', msg: 'toncenter failed: ' + String(e1 && e1.message).slice(0, 120) }));
    try {
      list = await fromTonapi(cfg, fetchFn);
    } catch (e2) {
      console.error(JSON.stringify({ level: 'warn', msg: 'tonapi failed: ' + String(e2 && e2.message).slice(0, 120) }));
      throw new Error('payments not readable');
    }
  }
  if (shared) cache = { addr: cfg.depositAddress, t: Date.now(), list };
  return list;
}

// Finds the blockchain transaction of a withdrawal that was paid BY HAND, by looking at the player's wallet.
// Match: our comment (contains the withdrawal id), or the same amount received after the request was made.
// Returns the transaction id (hex, works on tonviewer.com) or null.
async function findPayoutTx(cfg, w, skip, fetchFn = fetch) {
  const url = 'https://toncenter.com/api/v2/getTransactions?limit=20&archival=false&address=' + encodeURIComponent(w.addr);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetchFn(url, { headers: cfg.tonApiKey ? { 'X-API-Key': cfg.tonApiKey } : {}, signal: ctrl.signal });
    if (!res.ok) return null;
    const j = await res.json();
    if (!j || !j.ok || !Array.isArray(j.result)) return null;
    const want = Math.round(w.ton * 1e9);
    let byAmount = null;
    for (const tx of j.result) {
      const m = tx && tx.in_msg;
      const h = tx && tx.transaction_id && tx.transaction_id.hash;
      if (!m || !m.source || !h) continue;
      if (Number(tx.utime) * 1000 < w.t - 60000) continue; // older than the request
      const hex = Buffer.from(String(h), 'base64').toString('hex');
      if (skip && skip.has(hex)) continue; // already used for another withdrawal
      if (commentOf(m).includes(String(w.id))) return hex;
      if (!byAmount && Math.abs(Number(m.value) - want) <= want * 0.001) byAmount = hex;
    }
    return byAmount;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { fetchIncoming, fromToncenter, fromTonapi, commentOf, findPayoutTx };

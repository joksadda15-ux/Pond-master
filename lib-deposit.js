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

// returns [{ hash, nano, comment }] - only real incoming transfers with value
async function fetchIncoming(cfg, fetchFn = fetch) {
  const url = 'https://toncenter.com/api/v2/getTransactions?limit=50&archival=false&address=' + encodeURIComponent(cfg.depositAddress);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetchFn(url, {
      headers: cfg.tonApiKey ? { 'X-API-Key': cfg.tonApiKey } : {},
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error('toncenter ' + res.status);
    const j = await res.json();
    if (!j || !j.ok || !Array.isArray(j.result)) throw new Error('toncenter bad answer');
    const out = [];
    for (const tx of j.result) {
      const m = tx && tx.in_msg;
      if (!m || !m.source) continue; // no sender = not a transfer from a wallet
      const nano = Number(m.value);
      const hash = tx.transaction_id && tx.transaction_id.hash;
      if (!hash || !(nano > 0)) continue;
      out.push({ hash: String(hash), nano, comment: commentOf(m) });
    }
    return out;
  } finally {
    clearTimeout(timer);
  }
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

module.exports = { fetchIncoming, commentOf, findPayoutTx };

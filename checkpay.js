'use strict';
// Payment doctor. Run on the VPS:  node checkpay.js
// Only READS: shows what the server can see in the wallet and which task orders exist. Prints no secret keys.
const fs = require('node:fs');
const path = require('node:path');
try {
  for (const line of fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch (e) { console.log('.env file not readable'); }
const config = require('./config');
const { MongoStore } = require('./lib-store');
const settings = require('./lib-settings');
const deposit = require('./lib-deposit');

const when = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' });

(async () => {
  const cfg = config.load();
  const store = await MongoStore.connect(cfg.mongoUri, cfg.dbName);
  await settings.start(store, cfg);
  console.log('WALLET:', cfg.depositAddress || '(EMPTY!)');
  let list = [];
  for (const [name, fn] of [['toncenter', deposit.fromToncenter], ['tonapi', deposit.fromTonapi]]) {
    try {
      const l = await fn(cfg, fetch);
      console.log(name + ': OK, ' + l.length + ' incoming payments');
      for (const x of l.slice(0, 5)) console.log('   ' + when(x.at * 1000) + ' | ' + x.nano / 1e9 + ' | comment: ' + (x.comment || '(none)'));
      if (!list.length) list = l;
    } catch (e) {
      console.log(name + ': FAILED - ' + e.message + (e.cause ? ' (' + e.cause.code + ')' : ''));
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  const orders = await store.orders.find({}).sort({ createdAt: -1 }).limit(6).toArray();
  console.log('LAST TASK ORDERS:');
  for (const o of orders) {
    const hit = list.find((x) => x.comment === o.memo);
    console.log('   ' + when(o.createdAt) + ' | ' + o.memo + ' | ' + o.nano / 1e9 + ' | ' + o.status + ' | in wallet: ' + (hit ? 'YES (' + hit.nano / 1e9 + ')' : 'no'));
  }
  if (!orders.length) console.log('   (none)');
  await store.close();
  process.exit(0);
})().catch((e) => { console.log('ERROR:', String(e && e.message).slice(0, 200)); process.exit(1); });

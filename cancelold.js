'use strict';
// ONE-TIME tool (24 Dec 2026). The admin already refunded these buyers by hand, so their old orders must not become tasks.
// Run once on the VPS:  node cancelold.js   (safe to run again)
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

const CUTOFF = Date.parse('2026-12-24T18:02:00+06:00');
const REFUNDED = ['tk3ddba03e', 'tkd9fb4ff3', 'tk8005553b']; // paid, then refunded by the admin
const REFUNDED_DEPOSIT = 'pm8051907489';                     // old Deposit payment, also refunded

async function run(store, readPayments) {
  let cancelled = 0;
  let removed = 0;
  // 1) orders that are still waiting
  for (const o of await store.ordListPending(0, 500)) {
    if (o.createdAt <= CUTOFF && (await store.ordResolve(o._id, 'cancelled', { ttlAt: new Date() }))) cancelled += 1;
  }
  // 2) refunded orders the server has already turned into a task in the last minutes
  for (const memo of REFUNDED) {
    const o = await store.ordGet(memo.slice(2));
    if (!o || o.status !== 'paid') continue;
    for (const t of await store.tasksFind({ by: o.uid }, 500, 0)) {
      if (t.usr && t.at === o.paidAt) { await store.taskDelete(t._id); removed += 1; console.log('removed task: ' + t.title); }
    }
    await store.ordRefund(o._id);
  }
  // 3) the refunded Deposit must never turn into gold
  try {
    for (const x of await readPayments()) if (x.comment === REFUNDED_DEPOSIT) await store.depositUsed(Number(REFUNDED_DEPOSIT.slice(2)), x.hash);
  } catch (e) { console.log('could not read the wallet, run this again later'); }
  console.log('orders cancelled: ' + cancelled + ' | tasks removed: ' + removed);
}

if (require.main === module) {
  (async () => {
    const cfg = config.load();
    const store = await MongoStore.connect(cfg.mongoUri, cfg.dbName);
    await require('./lib-settings').start(store, cfg);
    store.ordRefund = (id) => store.orders.updateOne({ _id: id }, { $set: { status: 'cancelled' } });
    store.depositUsed = (uid, hash) => store.col.updateOne({ _id: uid }, { $addToSet: { depSeen: hash }, $inc: { ver: 1 } });
    await run(store, () => require('./lib-deposit').fetchIncoming(cfg));
    console.log('DONE');
    await store.close();
    process.exit(0);
  })().catch((e) => { console.log('ERROR:', String(e && e.message).slice(0, 200)); process.exit(1); });
}
module.exports = { run };

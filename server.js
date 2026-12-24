// FILE PATH: /server.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Start here:  node server.js
const http = require('node:http');
const config = require('./config');
const { MongoStore } = require('./lib-store');
const { createApp } = require('./api-routes');
const tasks = require('./lib-tasks');
const tg = require('./lib-tg');
const settings = require('./lib-settings');

async function main() {
  const cfg = config.load();
  const problems = config.problems(cfg);
  if (problems.length) {
    console.error('Setup problem: ' + problems.join(', ') + '. Set them in Render > Environment.');
    process.exit(1);
  }

  const store = await MongoStore.connect(cfg.mongoUri, cfg.dbName);
  await settings.start(store, cfg); // non-secret settings live in MongoDB (see lib-settings.js)
  const server = http.createServer(createApp({ cfg, store }));

  // protection against slow / hanging connections (slowloris)
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  server.keepAliveTimeout = 5000;
  server.maxHeadersCount = 50;
  server.maxConnections = 2000; // a connection flood cannot use up all the memory
  server.on('clientError', (err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    else socket.destroy();
  });

  server.listen(cfg.port, '0.0.0.0', () => {
    console.log(JSON.stringify({ level: 'info', msg: 'API started', port: cfg.port }));
  });

  // Keep Render awake: the free plan sleeps after 15 minutes without a visitor.
  // Every 10 minutes the server asks its OWN public address /healthz (no data, no database), which counts as a visitor.
  // Address: RENDER_EXTERNAL_URL (Render sets it by itself) or KEEP_AWAKE_URL (set it on Render if you want another one).
  // On a VPS (no RENDER_EXTERNAL_URL) this is off automatically. Turn off anywhere with KEEP_AWAKE=0.
  if (process.env.KEEP_AWAKE !== '0' && (process.env.RENDER_EXTERNAL_URL || process.env.KEEP_AWAKE_URL)) {
    const selfUrl = (process.env.KEEP_AWAKE_URL || process.env.RENDER_EXTERNAL_URL).replace(/\/+$/, '') + '/healthz';
    const ping = () => {
      fetch(selfUrl, { signal: AbortSignal.timeout(10000) }).catch(() => { /* next try in 10 minutes */ });
    };
    setInterval(ping, 10 * 60 * 1000).unref();
    setTimeout(ping, 60 * 1000).unref();
  }

  // AUTO DEPOSIT CHECK (cron): every minute the server looks for paid "Create Task" orders and makes the task by itself,
  // so the player does not have to tap "I paid". If there is no unpaid order, nothing is called. Turn off: DEPOSIT_CRON=0.
  require('./lib-notify').start(store, cfg);
  require('./lib-clean').start(store);
  tasks.moveUserTasks(store)
    .then((n) => { if (n) console.log(JSON.stringify({ level: 'info', msg: 'player tasks moved to Sponsor', n })); })
    .catch((e) => console.error(JSON.stringify({ level: 'warn', msg: 'task move failed: ' + String(e && e.message).slice(0, 120) })));
  if (process.env.DEPOSIT_CRON !== '0') { // sweepOrders does nothing while cfg.depositAddress is empty (it can now be set in MongoDB later)
    let running = false;
    const sweep = async () => {
      if (running) return; // never two at the same time
      running = true;
      try {
        const done = await tasks.sweepOrders({ store, cfg, now: Date.now() });
        for (const c of done.cancelled || []) {
          tg.send(c.uid, `⌛ <b>Order cancelled</b>\n📌 ${tg.esc(c.title || '')}\nNo payment arrived within 15 minutes, so the order was cancelled. You can make a new one on the Tasks page.`).catch(() => {});
        }
        for (const r of done) {
          tg.send(r.uid, `✅ <b>Payment received!</b>\n📌 ${tg.esc(r.task.title)} · ${r.task.max} completions\nYour task is now live on the Tasks page.`).catch(() => {});
          const buyer = await store.get(r.uid).catch(() => null);
          for (const id of cfg.adminIds) tg.send(id, `🛒 <b>Sponsor task bought</b>\n👤 ${tg.esc((buyer && buyer.name) || '?')} · <code>${r.uid}</code>\n📌 ${tg.esc(r.task.title)}\n🔗 ${tg.esc(r.task.link)}\n✅ ${r.task.max} completions · 💎 ${r.ton} Gram`).catch(() => {});
        }
      } catch (e) {
        console.error(JSON.stringify({ level: 'warn', msg: 'deposit cron: ' + String(e && e.message).slice(0, 120) }));
      } finally {
        running = false;
      }
    };
    setInterval(sweep, 60 * 1000).unref();
  }

  const stop = (sig) => {
    console.log(JSON.stringify({ level: 'info', msg: 'stopping', sig }));
    server.close(async () => {
      try {
        await store.close();
      } catch (e) {
        /* ignore */
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 8000).unref();
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
}

process.on('unhandledRejection', (e) => console.error(JSON.stringify({ level: 'error', msg: 'unhandledRejection ' + String(e && e.message) })));
process.on('uncaughtException', (e) => {
  console.error(JSON.stringify({ level: 'fatal', msg: String(e && e.message) }));
  process.exit(1);
});

main().catch((e) => {
  console.error(JSON.stringify({ level: 'fatal', msg: String(e && e.message) }));
  process.exit(1);
});

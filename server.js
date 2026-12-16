// FILE PATH: /server.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Start here:  node server.js
const http = require('node:http');
const config = require('./config');
const { MongoStore } = require('./lib-store');
const { createApp } = require('./api-routes');

async function main() {
  const cfg = config.load();
  const problems = config.problems(cfg);
  if (problems.length) {
    console.error('Setup problem: ' + problems.join(', ') + '. Set them in Render > Environment.');
    process.exit(1);
  }

  const store = await MongoStore.connect(cfg.mongoUri, cfg.dbName);
  const server = http.createServer(createApp({ cfg, store }));

  // protection against slow / hanging connections (slowloris)
  server.headersTimeout = 10000;
  server.requestTimeout = 15000;
  server.keepAliveTimeout = 5000;
  server.maxHeadersCount = 50;
  server.on('clientError', (err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    else socket.destroy();
  });

  server.listen(cfg.port, '0.0.0.0', () => {
    console.log(JSON.stringify({ level: 'info', msg: 'API started', port: cfg.port }));
  });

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

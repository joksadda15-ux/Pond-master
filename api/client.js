// FILE PATH: /api-client.js  (put directly in the main page of repo: pond master (game repo), no folder)
// Talks to the server. The game never decides coins itself - it only asks this server.
(function (w) {
  'use strict';
  var cfg = w.PM_CONFIG || {};
  var base = String(cfg.API_BASE || '').replace(/\/+$/, '');

  function ApiError(code, message, status) {
    var e = new Error(message);
    e.name = 'ApiError';
    e.code = code;
    e.status = status || 0;
    return e;
  }

  function initData() {
    var t = w.Telegram && w.Telegram.WebApp;
    return (t && t.initData) || '';
  }

  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  async function once(path, body, timeout) {
    var raw = initData();
    if (!raw) throw ApiError('no_telegram', 'Please open the game inside Telegram', 0);
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeout);
    try {
      var res = await fetch(base + path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'tma ' + raw },
        body: JSON.stringify(body || {}),
        signal: ctrl.signal,
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer'
      });
      var data = null;
      try { data = await res.json(); } catch (e) { /* not json */ }
      if (!res.ok || !data || data.ok === false) {
        throw ApiError((data && data.error) || 'http_' + res.status, (data && data.message) || 'Server error (' + res.status + ')', res.status);
      }
      return data;
    } catch (e) {
      if (e && e.name === 'ApiError') throw e;
      if (e && e.name === 'AbortError') throw ApiError('timeout', 'Server is slow, please try again', 0);
      throw ApiError('network', 'No connection to server', 0);
    } finally {
      clearTimeout(timer);
    }
  }

  // opts.timeout (ms), opts.retries (only for safe calls such as login, e.g. while a free server wakes up)
  async function post(path, body, opts) {
    opts = opts || {};
    var tries = (opts.retries || 0) + 1;
    for (var i = 0; i < tries; i++) {
      try {
        return await once(path, body, opts.timeout || 12000);
      } catch (e) {
        var retryable = e.code === 'network' || e.code === 'timeout' || e.status === 503;
        if (i === tries - 1 || !retryable) throw e;
        await sleep(1500);
      }
    }
  }

  w.Api = { post: post, hasTelegram: function () { return !!initData(); } };
})(window);

// FILE PATH: /game.js  (put directly in the main page of repo: pond master (game repo), no folder)
// Pond Master - game screen. All coins / purchases are decided by the server (api-client.js).
// This file only draws the game and sends the player's taps to the server.
(function () {
  'use strict';

  var CFG0 = window.PM_CONFIG || {};
  var TG = window.Telegram && window.Telegram.WebApp;
  try {
    if (TG) {
      TG.ready();
      TG.expand();
      if (TG.setHeaderColor) TG.setHeaderColor('#2a6e12');
      if (TG.setBackgroundColor) TG.setBackgroundColor('#2a6e12');
      if (TG.disableVerticalSwipes) TG.disableVerticalSwipes();
    }
  } catch (e) { /* old Telegram version */ }

  // pictures for each fish id (new fish: add a line here + on the server)
  var ASSET = {
    clown: { h: S.ch, f: [S.c1, S.c2], bg: '#fde4d0' },
    tang: { h: S.th, f: [S.t1, S.t2], bg: '#d8ecff' }
  };
  var TABS = [['pond', '🌊', 'Pond'], ['fish', '🐟', 'Fish'], ['task', '📅', 'Tasks'], ['friends', '🎁', 'Friends'], ['profile', '😎', 'Profile']];
  // icon, text, button label (rewards come from the server)
  var TASK_UI = {
    news: ['📣', 'Check in on our news channel', 'Go'],
    feed: ['🐟', 'Feed your fish 3 times', 'Feed'],
    three: ['🌊', 'Keep 3 fish in the pond', 'Go'],
    inv1: ['🎁', 'Invite 1 friend', 'Go'],
    inv3: ['👥', 'Invite 3 friends', 'Go']
  };
  var FATAL_CODES = { expired: 1, unauthorized: 1, banned: 1, no_telegram: 1 };

  var st = null; // player state (always a copy of what the server sent)
  var CFG = null; // game settings from the server (prices, rewards)
  var ME = { name: 'Guest', username: '', id: 0 };
  var FISH = [];
  var offset = 0; // server time - phone time
  var hiddenAt = 0;

  var $ = function (s) { return document.querySelector(s); };
  var by = function (id) { return FISH.find(function (f) { return f.id === id; }); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var now = function () { return Date.now() + offset; };
  var today = function () { return new Date(now()).toISOString().slice(0, 10); };
  var num = function (n) { return Number(n).toLocaleString(); };

  var rate = function () { return st.pond.reduce(function (a, id) { var f = by(id); return a + (f ? f.i : 0); }, 0); };
  var cap = function () { return rate() * CFG.capHours; };
  var pend = function () { return Math.min(cap(), Math.floor(rate() * Math.max(0, now() - st.last) / 3600000)); };
  var rp = function () {
    var a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * 0.78;
    return { x: 50 + Math.cos(a) * r * 50, y: 50 + Math.sin(a) * r * 42, d: 1 };
  };

  var svg = function (id, style) { return '<svg class="d" style="' + style + '"><use href="#' + id + '"/></svg>'; };
  var hd = function (t, s) { return '<div class="hd"><i class="cl c1"></i><i class="cl c2"></i><h1>' + t + '</h1><p>' + s + '</p></div>'; };
  var coin = function (n) { return '<span class="price"><i class="cn"></i>' + num(n) + '</span>'; };
  var tg = function (a, id, extra) { return 'data-a="' + a + '"' + (id !== undefined ? ' data-id="' + esc(id) + '"' : '') + (extra || ''); };

  function taskReady(id) {
    if (id === 'feed') return st.fed >= 3;
    if (id === 'three') return st.pond.length >= 3;
    if (id === 'inv1') return st.friends >= 1;
    if (id === 'inv3') return st.friends >= 3;
    return false;
  }
  function refLink() {
    return 'https://t.me/' + CFG0.BOT + '/' + CFG0.APP + '?startapp=' + ME.id;
  }

  // ---------- server answers ----------
  function setState(r) {
    st = r.state;
    if (typeof r.now === 'number') offset = r.now - Date.now();
  }

  function buildFish() {
    FISH = CFG.catalog.map(function (c) {
      var a = ASSET[c.id] || ASSET.clown;
      return { id: c.id, n: c.n, p: c.p, i: c.i, h: a.h, f: a.f, bg: a.bg };
    });
    for (var k = FISH.length + 1; k <= CFG.maxPond; k++) FISH.push({ id: 'x' + k, n: 'Fish #' + k, lock: 1 });
  }

  async function login(quiet) {
    var r = await Api.post('/api/login', {}, { timeout: 45000, retries: 1 });
    CFG = r.config;
    ME = r.me;
    buildFish();
    setState(r);
  }

  function fatal(title, msg, button) {
    clearInterval(G.t1);
    clearInterval(G.t2);
    $('#bar').innerHTML = '';
    $('#view').innerHTML = '<div class="fatal"><div class="big">🐠</div><h2>' + esc(title) + '</h2><p>' + esc(msg) + '</p>' + button + '</div>';
  }
  function fatalOpenTelegram(msg) {
    fatal('Open in Telegram', msg || 'This game works inside Telegram.',
      '<a class="bt y" href="https://t.me/' + esc(CFG0.BOT) + '/' + esc(CFG0.APP) + '">Open Pond Master</a>');
  }
  function fatalRetry(msg) {
    fatal('Connection problem', msg, '<button class="bt" data-a="retry">Try again</button>');
  }

  // send one action to the server, then draw the new state
  async function act(path, body, after) {
    if (G.busy) return;
    G.busy = true;
    document.body.classList.add('busy');
    var stop = false;
    try {
      var r = await Api.post('/api/' + path, body);
      setState(r);
      if (r.message) G.toast(r.message);
      if (after) after(r);
    } catch (e) {
      if (e.code === 'no_player') {
        try { await login(); } catch (e2) { /* shown on next tap */ }
      } else if (FATAL_CODES[e.code]) {
        stop = true;
        if (e.code === 'no_telegram' || e.code === 'unauthorized') fatalOpenTelegram(e.message);
        else fatal('Please reopen', e.message, '');
      } else {
        G.toast(e.message || 'Something went wrong');
      }
    } finally {
      G.busy = false;
      document.body.classList.remove('busy');
    }
    if (!stop) draw();
  }

  // ---------- button actions (called from data-a="...") ----------
  var G = {
    tab: 'pond', q: {}, pos: [], t1: 0, t2: 0, busy: false,
    go: function (b) { G.tab = b.dataset.id; drawBar(); draw(); },
    toast: function (t) {
      var d = document.createElement('div');
      d.className = 'toast';
      d.textContent = t;
      $('#app').append(d);
      setTimeout(function () { d.remove(); }, 1900);
    },
    qty: function (b) {
      var id = b.dataset.id;
      G.q[id] = Math.max(1, Math.min(10, (G.q[id] || 1) + Number(b.dataset.d)));
      draw();
    },
    buy: function (b) {
      var id = b.dataset.id, n = G.q[id] || 1;
      var f = by(id);
      if (f && st.coins < f.p * n) return G.toast('Not enough coins');
      act('buy', { id: id, qty: n }, function () { G.q[id] = 1; });
    },
    put: function (b) { act('put', { id: b.dataset.id }); },
    out: function (b) {
      var i = st.pond.indexOf(b.dataset.id);
      act('out', { id: b.dataset.id }, function () { if (i >= 0) G.pos.splice(i, 1); });
    },
    collect: function () {
      if (!pend()) return G.toast('Nothing to collect yet');
      act('collect', {});
    },
    daily: function () { if (st.lastDay !== today()) act('daily', {}); },
    task: function (b) {
      var id = b.dataset.id;
      if (st.done[id]) return;
      if (taskReady(id) || id === 'feed' || id === 'news') act('task', { id: id });
      else G.go({ dataset: { id: 'friends' } });
    },
    promo: function () {
      var v = ($('#pc').value || '').trim();
      if (!v) return G.toast('Enter a code');
      act('promo', { code: v });
    },
    copy: function () {
      try { navigator.clipboard.writeText(refLink()); } catch (e) { /* ignore */ }
      G.toast('Link copied');
    },
    share: function () {
      var u = 'https://t.me/share/url?url=' + encodeURIComponent(refLink()) + '&text=' + encodeURIComponent('Come fish with me 🐠');
      try { TG && TG.openTelegramLink ? TG.openTelegramLink(u) : window.open(u, '_blank', 'noopener'); } catch (e) { /* ignore */ }
    },
    retry: function () { boot(); }
  };

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-a]');
    if (!b || b.disabled) return;
    var a = b.dataset.a;
    if (Object.prototype.hasOwnProperty.call(G, a) && typeof G[a] === 'function') G[a](b);
  });

  // ---------- screens ----------
  function drawBar() {
    $('#bar').innerHTML = TABS.map(function (t) {
      return '<button class="' + (t[0] === G.tab ? 'on' : '') + '" ' + tg('go', t[0]) + '><b>' + t[1] + '</b>' + t[2] + '</button>';
    }).join('');
  }

  function pondV() {
    var tr = [[-5, 52, 110], [17, 14, 92], [37, 42, 104], [60, 10, 96], [80, 46, 118]].map(function (a) {
      return svg('tree', 'left:' + a[0] + '%;top:' + a[1] + 'px;width:' + a[2] + 'px;height:' + a[2] * 1.1 + 'px');
    }).join('');
    var sides = svg('bush', 'left:-10px;bottom:120px;width:90px;height:56px') + svg('rock', 'right:8px;bottom:128px;width:64px;height:42px') +
      svg('bush', 'right:-14px;bottom:200px;width:84px;height:52px') + svg('rock', 'left:14px;bottom:190px;width:54px;height:36px') +
      svg('tree', 'left:-24px;bottom:240px;width:100px;height:110px');
    var bub = [18, 32, 50, 64, 76].map(function (x, i) {
      return '<i class="bub" style="left:' + x + '%;animation-duration:' + (5 + i) + 's;animation-delay:' + i + 's"></i>';
    }).join('');
    var sp = [['w2', 16, 2, 17], ['ba', 31, 3, 23], ['co', 55, 2, 17], ['w1', 70, 2, 15]].map(function (a) {
      return '<img class="sp" alt="" src="' + S[a[0]] + '" style="left:' + a[1] + '%;bottom:' + a[2] + '%;width:' + a[3] + '%">';
    }).join('');
    var fs = st.pond.map(function (id, i) {
      G.pos[i] = G.pos[i] || rp();
      var p = G.pos[i], f = by(id);
      return '<div class="f" data-i="' + i + '" style="left:' + p.x + '%;top:' + p.y + '%"><img alt="" src="' + f.f[0] + '" style="transform:scaleX(' + p.d + ')"></div>';
    }).join('');
    return '<div class="scene">' + tr + '<div class="fence"></div>' + sides +
      '<div class="hud"><div class="pill"><span class="avs"><img alt="" src="' + S.ch + '"></span><span><b style="font-size:19px">' + esc((ME.name || 'Guest').slice(0, 10)) + '</b><small>@' + esc(ME.username || 'guest') + '</small></span></div>' +
      '<div class="pill"><i class="cn"></i><span><b>' + num(st.coins) + '</b><small>COINS</small></span></div>' +
      '<div class="pill n" style="grid-column:span 2"><span style="font-size:28px">🐟</span><span><b>' + st.pond.length + ' / ' + CFG.maxPond + '</b><small>FISH IN POND</small></span></div></div>' +
      '<div class="pw"><svg class="ring" viewBox="0 0 100 80"><ellipse cx="50" cy="46" rx="48" ry="35" fill="#0003"/><ellipse cx="50" cy="40" rx="48" ry="37" fill="#4f9e22" stroke="#2f7414" stroke-width="1.2"/><ellipse cx="50" cy="40" rx="43.5" ry="33" fill="none" stroke="#4d555c" stroke-width="9.6" stroke-dasharray="10.5 1.6" stroke-linecap="round"/><ellipse cx="50" cy="40" rx="43.5" ry="33" fill="none" stroke="#a9b0b7" stroke-width="7.6" stroke-dasharray="10.5 1.6" stroke-linecap="round"/></svg>' +
      '<div class="water"><div class="rays"></div>' + bub + sp + fs + svg('lily', 'left:8%;top:18%;width:15%;height:11%') + svg('lily', 'right:9%;top:30%;width:12%;height:9%') + svg('lily', 'left:34%;top:6%;width:10%;height:8%') + '</div></div>' +
      (st.pond.length ? '' : '<div style="position:absolute;top:44%;width:100%;text-align:center;font:400 22px var(--hf);color:#fff;text-shadow:0 2px 4px #000a;z-index:4">Pond is empty – buy a fish!</div>') +
      '<div class="cbar"><div class="inf"><b>' + rate() + '/h</b><small>coins</small></div><button class="bt big y" ' + tg('collect') + '>Collect<small id="cp">' + pend() + ' / ' + cap() + '</small></button></div></div>';
  }

  function fishV() {
    return '<div class="pg">' + hd('Fish Shop', 'Buy fish and fill your pond') + '<div class="bd"><div class="cd row" style="justify-content:space-between"><div class="row"><i class="cn"></i><span class="big2" style="font-size:32px">' + num(st.coins) + '</span></div><span class="tag">Pond ' + st.pond.length + '/' + CFG.maxPond + '</span></div>' +
      FISH.map(function (f) {
        if (f.lock) return '<div class="cd shop lock"><div class="tile">❔</div><div><h3>' + esc(f.n) + '</h3><span class="tag">Coming soon</span></div></div>';
        var q = G.q[f.id] || 1;
        return '<div class="cd"><div class="shop"><div class="tile" style="background:' + f.bg + '"><img alt="" src="' + f.h + '"></div><div style="flex:1"><h3>' + esc(f.n) + '</h3><span class="tag">' + f.i + ' coins/h each</span>' +
          '<div class="qty"><button ' + tg('qty', f.id, ' data-d="-1"') + '>−</button><span>×' + q + '</span><button ' + tg('qty', f.id, ' data-d="1"') + '>+</button></div></div></div>' +
          '<div class="row" style="justify-content:space-between;margin-top:8px">' + coin(f.p * q) + '<button class="bt sm c" ' + tg('buy', f.id) + '>Buy</button></div>' +
          '<div class="row" style="margin-top:8px;color:var(--mute);font-size:14px"><span style="flex:1">Owned ' + (st.inv[f.id] || 0) + ' · In pond ' + st.pond.filter(function (x) { return x === f.id; }).length + '</span><button class="bt sm" ' + tg('put', f.id) + '>+ Pond</button><button class="bt sm y" ' + tg('out', f.id) + '>− Pond</button></div></div>';
      }).join('') + '</div></div>';
  }

  function taskV() {
    var R = CFG.daily, ok = st.lastDay === today();
    return '<div class="pg">' + hd('Daily Tasks', 'Complete tasks and earn rewards') + '<div class="bd">' +
      '<div class="cd promo"><b style="font:400 24px var(--hf)">Promo code</b><div style="font-size:14px;opacity:.9;margin:2px 0 10px">Have a code? Enter it here</div><div class="row"><input id="pc" maxlength="32" autocomplete="off" autocapitalize="characters" placeholder="Enter your code"><button class="bt sm" ' + tg('promo') + '>Claim</button></div></div>' +
      '<div class="cd"><div class="row" style="justify-content:space-between"><div><b style="font:400 26px var(--hf)">Daily Login</b><div style="color:var(--mute);font-size:14px">' + (ok ? 'Claimed today · come back tomorrow' : 'Claim your reward') + '</div></div><button class="bt sm" ' + (ok ? 'disabled' : '') + ' ' + tg('daily') + '>' + (ok ? '✓' : 'Claim') + '</button></div>' +
      '<div class="days">' + R.map(function (r, i) { return '<div class="dy ' + (i < st.streak ? 'on' : i === 6 ? 'l' : '') + '">Day ' + (i + 1) + '<b>' + (i < st.streak ? '✓' : r) + '</b></div>'; }).join('') + '</div></div>' +
      '<div class="cd">' + CFG.tasks.map(function (t) {
        var u = TASK_UI[t.id] || ['⭐', t.id, 'Go'], done = st.done[t.id];
        return '<div class="tk"><div class="ic">' + u[0] + '</div><span>' + esc(u[1]) + '<br><small>+' + t.reward + ' coins</small></span><button class="bt sm c" ' + (done ? 'disabled' : '') + ' ' + tg('task', t.id) + '>' + (done ? 'Done' : taskReady(t.id) ? 'Claim' : u[2]) + '</button></div>';
      }).join('') + '</div></div></div>';
  }

  function friendsV() {
    return '<div class="pg">' + hd('Invite Friends', 'Invite friends and earn rewards') + '<div class="bd"><div class="ghost">🎁<img alt="" src="' + S.ch + '">🎁</div>' +
      '<div class="cd"><div style="color:var(--mute)">Your referral link</div><div class="lnk">' + esc(refLink()) + '</div><div class="row"><button class="bt sm" ' + tg('copy') + '>Copy link</button></div></div>' +
      '<div class="row"><div class="cd" style="flex:1"><b class="big2" style="font-size:30px;display:block">' + CFG.referral.coins + '</b>coins per friend</div><div class="cd" style="flex:1"><b class="big2" style="font-size:30px;display:block">+1</b>free Clownfish</div></div>' +
      '<button class="bt y" style="width:100%;margin-bottom:12px" ' + tg('share') + '>Share on Telegram</button>' +
      '<div class="cd"><div class="st"><span>Your referrals</span><b>' + st.friends + '</b></div><div class="st" style="border:0"><span>Coins earned</span><b>' + st.friends * CFG.referral.coins + '</b></div></div></div></div>';
  }

  function profV() {
    var lv = 1 + Math.floor((st.coins + st.pond.length * 200) / 500);
    var n = Object.values(st.inv).reduce(function (a, b) { return a + b; }, 0);
    return '<div class="pg">' + hd('Profile', 'Your balance and history') + '<div class="bd"><div class="av2"><img alt="" src="' + S.ch + '"></div>' +
      '<div style="text-align:center;font:400 26px var(--hf);margin-bottom:10px">' + esc(ME.name || 'Guest') + ' · Lv ' + lv + '</div>' +
      '<div class="cd g" style="text-align:center">Available balance<div class="big2" style="color:#fff">' + num(st.coins) + ' 🪙</div>' + rate() + ' coins/h from ' + st.pond.length + ' fish</div>' +
      '<div class="cd"><div class="st"><span>Fish owned</span><b>' + n + '</b></div><div class="st"><span>Fish in pond</span><b>' + st.pond.length + '/' + CFG.maxPond + '</b></div><div class="st" style="border:0"><span>Friends</span><b>' + st.friends + '</b></div></div>' +
      '<b style="font:400 24px var(--hf)">History</b><div class="cd" style="margin-top:8px">' +
      st.log.slice(0, 12).map(function (h) {
        return '<div class="st"><span>' + esc(h.l) + '<br><small style="color:var(--mute)">' + new Date(h.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '</small></span><b style="color:' + (h.a < 0 ? '#d33' : 'var(--gold)') + '">' + (h.a > 0 ? '+' : '') + h.a + '</b></div>';
      }).join('') + '</div></div></div>';
  }

  function draw() {
    clearInterval(G.t1);
    clearInterval(G.t2);
    if (!st) return;
    $('#view').innerHTML = { pond: pondV, fish: fishV, task: taskV, friends: friendsV, profile: profV }[G.tab]();
    if (G.tab !== 'pond') return;
    var fr = 0;
    var roam = function () {
      document.querySelectorAll('.f').forEach(function (e) {
        var i = +e.dataset.i, p = G.pos[i], n = rp();
        if (!p) return;
        p.d = n.x < p.x ? -1 : 1; p.x = n.x; p.y = n.y;
        e.firstChild.style.transform = 'scaleX(' + p.d + ')';
        e.style.left = n.x + '%'; e.style.top = n.y + '%';
      });
    };
    setTimeout(roam, 80);
    G.t1 = setInterval(function () {
      fr++;
      if (fr % 12 === 0) roam();
      document.querySelectorAll('.f').forEach(function (e) {
        var f = by(st.pond[+e.dataset.i]);
        if (f) e.firstChild.src = f.f[fr % 2];
      });
    }, 500);
    G.t2 = setInterval(function () {
      var c = $('#cp');
      if (c) c.textContent = pend() + ' / ' + cap();
    }, 1000);
  }

  async function boot() {
    $('#view').innerHTML = '<div class="load"><span>Loading…</span></div>';
    if (!Api.hasTelegram()) return fatalOpenTelegram();
    try {
      await login();
    } catch (e) {
      if (e.code === 'no_telegram' || e.code === 'unauthorized') return fatalOpenTelegram(e.message);
      if (e.code === 'expired' || e.code === 'banned') return fatal('Please reopen', e.message, '');
      return fatalRetry(e.message);
    }
    drawBar();
    draw();
  }

  // when the player comes back to the game, refresh from the server (other device, referrals...)
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (st && !G.busy && Date.now() - hiddenAt > 30000) {
      login().then(draw).catch(function () { /* keep playing with what we have */ });
    }
  });

  boot();
})();

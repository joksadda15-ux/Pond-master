// FILE PATH: /lib-admin.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// 👑 Pond Master ADMIN PANEL - lives inside your Telegram bot (inline buttons), only for ADMIN_ID.
//   📊 Dashboard   💸 Withdrawals (approve / auto-pay / reject / scam)   👤 User lookup (lock / ban / give gold)
//   🔒 Locked users   💰 Deposits (gold)   ⚙️ Settings   💳 Payout wallet   🗄 Database health
//   🎁 Daily & Bonus (daily-login rewards + the 5 built-in daily tasks: reward / ON-OFF / news link)   📋 Tasks (custom tasks)
// Telegram sends every button tap / message to POST /api/bot (see api-routes.js) and it ends up in handleUpdate().

const crypto = require('crypto');
const game = require('./lib-game');
const { mutate, settings } = require('./lib-store');
const tg = require('./lib-tg');
const payout = require('./lib-payout');
const events = require('./lib-event');
const { findPayoutTx } = require('./lib-deposit');
const dbh = require('./lib-dbhealth');
const tasks = require('./lib-tasks');
const { bdDay, bdStart } = require('./lib-store');
const traffy = require('./lib-traffy');

const { esc } = tg;
const BD = 6 * 3600 * 1000;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');
// Bangladesh time (UTC+6), e.g. "13 Nov 2026, 07:12 PM"
const fmtBD = (ms) => {
  if (!ms) return 'unknown';
  const x = new Date(Number(ms) + BD);
  const h = x.getUTCHours();
  return `${x.getUTCDate()} ${MON[x.getUTCMonth()]} ${x.getUTCFullYear()}, ${p2(h % 12 || 12)}:${p2(x.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`;
};
const ago = (ms, now) => {
  const m = Math.max(0, Math.floor((now - ms) / 60000));
  return m < 60 ? m + ' min ago' : m < 2880 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' days ago';
};
const n0 = (n) => Number(n || 0).toLocaleString('en');
const cut = (s, n) => Array.from(String(s)).slice(0, n).join(''); // never cuts an emoji in half
const ton4 = (n) => Number(n || 0).toFixed(4);
const nm = (u) => esc(u.name || 'Player') + (u.username ? ' (@' + esc(u.username) + ')' : '');

const MENU = {
  inline_keyboard: [
    [{ text: '📊 Dashboard', callback_data: 'a_stats' }, { text: '💸 Withdrawals', callback_data: 'a_wd:0' }],
    [{ text: '📅 Daily Users', callback_data: 'a_du:0' }],
    [{ text: '👤 User Lookup', callback_data: 'a_user' }, { text: '🔒 Locked Users', callback_data: 'a_lk:locked:0' }],
    [{ text: '🚫 Banned Users', callback_data: 'a_lk:banned:0' }, { text: '🎁 Giveaway', callback_data: 'a_gv' }],
    [{ text: '⚙️ Settings', callback_data: 'a_cfg' }, { text: '💳 Payout Wallet', callback_data: 'a_payout' }],
    [{ text: '📋 Tasks', callback_data: 'a_tk' }, { text: '📢 Broadcast', callback_data: 'a_bc' }],
    [{ text: '🎁 Daily & Bonus', callback_data: 'a_bn' }, { text: '📺 Ads Settings', callback_data: 'a_ad' }],
    [{ text: '👥 Referral Settings', callback_data: 'a_rfs' }, { text: '🏆 Top 10 Referrers', callback_data: 'a_top' }],
    [{ text: '🐟 Fish Limits', callback_data: 'a_fl' }, { text: '🗄 Database Health', callback_data: 'a_dbh' }],
    [{ text: '🎟 Promo Codes', callback_data: 'a_pr' }, { text: '🏆 Event Pass', callback_data: 'a_ev' }],
    [{ text: '💧 Pond Rewards', callback_data: 'a_pnd' }, { text: '🛒 Feed Buy Limit', callback_data: 'a_fb' }],
    [{ text: '🦋 TRAFFY Tasks', callback_data: 'a_trf' }],
  ],
};
const BACK = { inline_keyboard: [[{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] };
const cancelKb = (to) => ({ inline_keyboard: [[{ text: '◀️ Cancel', callback_data: to || 'a_menu' }]] });
const TITLE = '👑 <b>Pond Master Admin Panel</b>';

// what the admin is typing right now (lives in memory; lost if the server restarts - just tap the button again)
const state = new Map();

// ---------- player notifications ----------
const tell = (uid, text) => tg.send(uid, text).catch(() => {});

// ---------- Tasks page (admin makes / removes tasks) ----------
const CAT_UI = { daily: ['📅', 'Daily'], exclusive: ['⭐', 'Exclusive'], partner: ['🤝', 'Partner'], earn: ['💰', 'Sponsor'] };
const TK_PER = 6;
const TK_HELP = {
  daily: 'comes back every day',
  exclusive: 'one-time task',
  partner: 'partner task',
  earn: 'sponsor task: PTC site, video, small job (tasks bought by players show here)',
};
async function tasksMenu(store) {
  const rows = [];
  let text = '📋 <b>Tasks</b>\n\nTap a category to see / remove its tasks, or ➕ to add one.\n';
  for (const c of tasks.CATS) {
    const on = await store.tasksCount({ cat: c, on: true });
    const all = await store.tasksCount({ cat: c });
    text += `\n${CAT_UI[c][0]} <b>${CAT_UI[c][1]}</b>: ${on} running · ${all} total`;
    rows.push([{ text: `${CAT_UI[c][0]} ${CAT_UI[c][1]} (${on})`, callback_data: `a_tkl:${c}:0` }, { text: '➕ Add', callback_data: 'tkn_' + c }]);
  }
  rows.push([{ text: '📣 Add channel post task (react, comment...)', callback_data: 'tkp' }]);
  rows.push([{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]);
  return { text, kb: { inline_keyboard: rows } };
}
async function tasksList(store, cat, page) {
  const rows = await store.tasksFind({ cat }, TK_PER + 1, page * TK_PER);
  const more = rows.length > TK_PER;
  const list = rows.slice(0, TK_PER);
  let text = `${CAT_UI[cat][0]} <b>${CAT_UI[cat][1]} tasks</b>${list.length ? '' : '\n\nNo tasks yet.'}\n`;
  const kb = [];
  for (const t of list) {
    const lim = t.max ? `${t.done || 0}/${t.max}` : `${t.done || 0}`;
    text += `\n${t.on ? '🟢' : '⚪'} ${t.logo ? '🖼 ' : ''}<b>${esc(t.title)}</b>${t.by ? ' 👤' + t.by : ''}\n   ${t.vt === 'post' ? tasks.POST_ACTS[t.act].e + ' ' : ''}${t.vt === 'api' ? esc(t.ch) : esc(t.link).slice(0, 50)}${t.until ? (Date.now() > t.until ? ' · ⌛ expired' : ' · ⌛ ' + Math.ceil((t.until - Date.now()) / 86400000) + 'd left') : ''} · ${n0(t.reward)} gold · done ${lim}${t.rep === 'daily' && t.cat !== 'daily' ? ' · daily' : ''}\n`;
    kb.push([{ text: (t.on ? '⏸ ' : '▶️ ') + t.title.slice(0, 30), callback_data: 'tkt_' + t._id }]);
    kb.push([{ text: '✏️ Reward', callback_data: 'tkr_' + t._id }, { text: t.logo ? '🖼 Change logo' : '🖼 Add logo', callback_data: 'tkl_' + t._id }, { text: '🗑', callback_data: 'tkx_' + t._id }]);
    kb.push([{ text: t.keep ? '📌 Kept for ever (tap to undo)' : '📌 Keep longer than 30 days', callback_data: 'tkk_' + t._id }]);
  }
  const nav = [];
  if (page > 0) nav.push({ text: '⬅️ Prev', callback_data: `a_tkl:${cat}:${page - 1}` });
  if (more) nav.push({ text: 'Next ➡️', callback_data: `a_tkl:${cat}:${page + 1}` });
  if (nav.length) kb.push(nav);
  kb.push([{ text: '➕ Add task', callback_data: 'tkn_' + cat }], [{ text: '◀️ Tasks', callback_data: 'a_tk' }]);
  return { text, kb: { inline_keyboard: kb } };
}

// ---------- Daily & Bonus (admin changes the daily-login rewards and the built-in daily tasks) ----------
// Saved in the database (botSettings.bonus). Players see the change within ~15 seconds. Defaults live in lib-game.js.
const BN_TASKS = {
  news: ['📣', 'Check in on news channel'],
  feed: ['🐟', 'Feed your fish 3 times'],
  three: ['🌊', 'Keep 3 fish in the pond'],
  inv1: ['🎁', 'Invite 1 friend'],
  inv3: ['👥', 'Invite 3 friends'],
};
const isBnTask = (id) => Object.prototype.hasOwnProperty.call(BN_TASKS, id);
const okGold = (v) => Number.isInteger(v) && v >= 1 && v <= game.BONUS_MAX;

// read the saved bonus settings, let the caller change them, save them
async function bnSave(store, change) {
  const c = await store.getCfg();
  const b = c.bonus && typeof c.bonus === 'object' ? JSON.parse(JSON.stringify(c.bonus)) : {};
  if (!b.tasks || typeof b.tasks !== 'object') b.tasks = {};
  change(b);
  await store.setCfg({ bonus: b });
  return b;
}
async function bonusMenu(store, cfg) {
  const S = await settings(store, cfg);
  const days = game.dailyTable(S.bonus);
  let text = '🎁 <b>Daily &amp; Bonus</b>\n\n📅 <b>Daily login</b> (7-day streak, gold)\n' + days.map((g, i) => `Day ${i + 1}: <b>${n0(g)}</b>`).join(' · ') + '\n\n📋 <b>Daily tasks</b> (shown on the Daily tab)\n';
  const kb = [[{ text: '✏️ Change daily login rewards', callback_data: 'bn_lg' }]];
  for (const id of Object.keys(game.TASKS)) {
    const c = game.taskCfg(id, S.bonus);
    text += `\n${c.on ? '🟢' : '⚪'} ${BN_TASKS[id][0]} ${BN_TASKS[id][1]} · <b>${n0(c.reward)}</b> gold${id === 'news' ? '\n      🔗 ' + esc(c.link || 'default link (site-config.js)') : ''}`;
    kb.push([{ text: `${BN_TASKS[id][0]} ${BN_TASKS[id][1]} · ${n0(c.reward)}${c.on ? '' : ' (OFF)'}`, callback_data: 'bn_t_' + id }]);
  }
  text += '\n\n<i>Tap a task to change its reward, switch it ON/OFF or (news) change its link.</i>';
  kb.push([{ text: '➕ Add daily task', callback_data: 'tkn_daily' }, { text: '📅 Custom daily tasks', callback_data: 'a_tkl:daily:0' }]);
  kb.push([{ text: '♻️ Reset all to default', callback_data: 'bn_rs' }]);
  kb.push([{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]);
  return { text, kb: { inline_keyboard: kb } };
}
async function bonusTask(store, cfg, id) {
  const S = await settings(store, cfg);
  const c = game.taskCfg(id, S.bonus);
  const text = `${BN_TASKS[id][0]} <b>${BN_TASKS[id][1]}</b>\n\nStatus: <b>${c.on ? 'ON ✅' : 'OFF ⛔ (hidden from players)'}</b>\nReward: <b>${n0(c.reward)}</b> gold (default ${n0(game.TASKS[id].reward)})` + (id === 'news' ? `\nLink: ${esc(c.link || 'default link (site-config.js)')}` : '');
  const kb = [
    [{ text: '✏️ Change reward', callback_data: 'bn_r_' + id }],
    [{ text: c.on ? '⛔ Turn OFF' : '✅ Turn ON', callback_data: 'bn_o_' + id }],
    ...(id === 'news' ? [[{ text: '🔗 Change channel link', callback_data: 'bn_l_news' }]] : []),
    [{ text: '◀️ Daily & Bonus', callback_data: 'a_bn' }],
  ];
  return { text, kb: { inline_keyboard: kb } };
}
// ---------- Referral Settings (3 levels: join reward in gold + lifetime % of the gold friends buy) ----------
// Saved in the database (botSettings.bonus.ref). Players see the change within ~15 seconds. Defaults live in lib-game.js (REF_DEFAULT).
async function referralMenu(store, cfg) {
  const R = game.refCfg((await settings(store, cfg)).bonus);
  const row = (i, name) => `${name}\n      🎁 join reward: <b>${n0(R.coins[i])}</b> gold · 💰 commission: <b>${R.pct[i]}%</b>${R.coins[i] === 0 && R.pct[i] === 0 ? '  ⚪ OFF' : ''}`;
  const text = '👥 <b>Referral Settings</b>\n\n' +
    row(0, '1️⃣ <b>Level 1</b> · friends you invited') + '\n\n' +
    row(1, '2️⃣ <b>Level 2</b> · friends of your friends') + '\n\n' +
    row(2, '3️⃣ <b>Level 3</b> · friends of level 2') +
    '\n\n<i>Join reward = gold the inviter gets once, when a new friend joins (no fish is given).\nCommission = lifetime % of the gold the friend earns from tasks and daily events and spends on fish and feed. 0 = switched off for that level.</i>' +
    `\n\n🌊 <b>$POND commission: ${R.pond}%</b>\n<i>Lifetime % of the $POND a direct friend (level 1) collects from his ponds. The friend loses nothing.</i>`;
  const kb = [
    [{ text: '🎁 Change join rewards (3 levels)', callback_data: 'rfs_jr' }],
    [{ text: '💰 Change commission % (3 levels)', callback_data: 'rfs_cm' }],
    [{ text: '🌊 Change $POND commission %', callback_data: 'rfs_pd' }],
    [{ text: '♻️ Reset to default', callback_data: 'rfs_rs' }],
    [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }],
  ];
  return { text, kb: { inline_keyboard: kb } };
}
// ---------- TRAFFY sponsor tasks: is the key working, money, reward per task ----------
async function traffyMenu(store, cfg) {
  const S = traffy.settingsOf((await settings(store, cfg)).bonus);
  let status = '❌ No key. Add <code>TRAFFY_API_KEY=...</code> to the .env file on the server and restart.';
  if (cfg.traffyKey) {
    const [me, bal] = await Promise.all([traffy.call(cfg, '/me'), traffy.call(cfg, '/balance')]);
    const r = me.json && me.json.resource;
    if (me.status === 401) status = '❌ TRAFFY refused the key (401): wrong key, API off, or the bot is not active yet (moderation).';
    else if (me.status !== 200 || !r) status = `⚠️ TRAFFY did not answer (${me.status || 'no connection'}). Try again later.`;
    else {
      status = `✅ Key works\nBot status: <b>${esc(String(r.status))}</b>\nAPI: ${r.api_enabled ? 'on' : '<b>off</b>'} · Tasks delivery: ${r.delivery_enabled ? 'on' : '<b>off</b>'}`;
      const b = (bal.json && bal.json.balance) || bal.json || {};
      if (bal.status === 200) status += `\n\n💵 Can withdraw: <b>$${esc(String(b.available_usd ?? '-'))}</b>\n⏳ On hold: $${esc(String(b.held_usd ?? '-'))}\n✅ Paid out: $${esc(String(b.paid_usd ?? '-'))}`;
    }
  }
  return {
    text: `🦋 <b>TRAFFY Tasks</b> (Sponsor tab)\n\n${status}\n\nShown to players: <b>${S.on ? 'ON' : 'OFF'}</b>\n🪙 Reward: <b>${n0(S.reward)}</b> gold per task\n📅 Limit: <b>${n0(S.daily)}</b> tasks per player per day`,
    kb: { inline_keyboard: [
      [{ text: '🪙 Change reward', callback_data: 'trf_rw' }, { text: '📅 Change daily limit', callback_data: 'trf_dl' }],
      [{ text: S.on ? '⏸ Switch OFF' : '▶️ Switch ON', callback_data: 'trf_onoff' }, { text: '🔄 Refresh', callback_data: 'a_trf' }],
      [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }],
    ] },
  };
}
// ---------- Ads Settings (admin changes the reward, daily limit and ON/OFF of every ad, and the popup ads) ----------
// Saved in the database (botSettings.bonus.ads). Players see the change within ~15 seconds. Defaults live in lib-game.js (AD_TASKS).
const AD_NAMES = {
  adtask: ['🎯', 'Adsgram Sponsor Task'],
  adsgram: ['🎬', 'Adsgram Video Ad'],
  giga: ['📺', 'GigaPub Video Ad'],
  adexium: ['📡', 'Adexium Video Ad'],
  gigalink: ['🔗', 'Giga Pub Smart Link'],
};
const isAdId = (id) => Object.prototype.hasOwnProperty.call(AD_NAMES, id);
async function adSave(store, change) {
  const c = await store.getCfg();
  const b = c.bonus && typeof c.bonus === 'object' ? JSON.parse(JSON.stringify(c.bonus)) : {};
  if (!b.ads || typeof b.ads !== 'object') b.ads = {};
  if (!b.ads.tasks || typeof b.ads.tasks !== 'object') b.ads.tasks = {};
  if (!b.ads.int || typeof b.ads.int !== 'object') b.ads.int = {};
  change(b.ads);
  await store.setCfg({ bonus: b });
  return b;
}
async function adsMenu(store, cfg) {
  const S = await settings(store, cfg);
  const C = game.adsCfg(S.bonus), U = game.adsUi(S.bonus);
  let text = '📺 <b>Ads Settings</b>\n\n<b>Daily reward ads</b> (reward gold · times per day)\n';
  const kb = [];
  for (const id of Object.keys(AD_NAMES)) {
    const c = C[id];
    text += `${c.on ? '🟢' : '⚪'} ${AD_NAMES[id][0]} ${AD_NAMES[id][1]} · <b>${n0(c.reward)}</b> gold · <b>${c.max}</b>/day\n`;
    kb.push([{ text: `${AD_NAMES[id][0]} ${AD_NAMES[id][1]} · ${n0(c.reward)} × ${c.max}${c.on ? '' : ' (OFF)'}`, callback_data: 'ad_t_' + id }]);
  }
  text += `\n<b>Popup ads</b> (no reward)\n${U.pond.on ? '🟢' : '⚪'} 🌊 Pond popup: first after <b>${U.pond.first}s</b>, then every <b>${U.pond.every}s</b>`;
  kb.push([{ text: `🌊 Pond popup${U.pond.on ? '' : ' (OFF)'}`, callback_data: 'ad_ip' }]);
  kb.push([{ text: '🌾 Free feed ads (feed shop)', callback_data: 'ad_fd' }]);
  kb.push([{ text: '♻️ Reset all ads to default', callback_data: 'ad_rs' }]);
  kb.push([{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]);
  return { text, kb: { inline_keyboard: kb } };
}
async function adsTask(store, cfg, id) {
  const S = await settings(store, cfg);
  const c = game.adsCfg(S.bonus)[id], d = game.AD_TASKS[id];
  const text = `${AD_NAMES[id][0]} <b>${AD_NAMES[id][1]}</b>\n\nStatus: <b>${c.on ? 'ON ✅' : 'OFF ⛔ (hidden from players)'}</b>\nReward: <b>${n0(c.reward)}</b> gold (default ${n0(d.reward)})\nDaily limit: <b>${c.max}</b> times (default ${d.max})`;
  return { text, kb: { inline_keyboard: [
    [{ text: '✏️ Change reward', callback_data: 'ad_r_' + id }, { text: '✏️ Change daily limit', callback_data: 'ad_m_' + id }],
    [{ text: c.on ? '⛔ Turn OFF' : '✅ Turn ON', callback_data: 'ad_o_' + id }],
    [{ text: '◀️ Ads Settings', callback_data: 'a_ad' }],
  ] } };
}
async function adsPond(store, cfg) {
  const S = await settings(store, cfg);
  const U = game.adsUi(S.bonus).pond;
  const text = `🌊 <b>Pond popup ad</b> (Adsgram interstitial)\n\nStatus: <b>${U.on ? 'ON ✅' : 'OFF ⛔'}</b>\nFirst ad after: <b>${U.first}</b> seconds on the Pond page (5 to 600)\nThen every: <b>${U.every}</b> seconds (15 to 3600)`;
  return { text, kb: { inline_keyboard: [
    [{ text: '✏️ First ad delay', callback_data: 'ad_pf' }, { text: '✏️ Repeat every', callback_data: 'ad_pe' }],
    [{ text: U.on ? '⛔ Turn OFF' : '✅ Turn ON', callback_data: 'ad_po' }],
    [{ text: '◀️ Ads Settings', callback_data: 'a_ad' }],
  ] } };
}
// ----- Fish Limits: how many of each fish a player can own (the pond holds the sum of all limits) -----
async function bonusSave(store, change) {
  const c = await store.getCfg();
  const b = c.bonus && typeof c.bonus === 'object' ? JSON.parse(JSON.stringify(c.bonus)) : {};
  change(b);
  await store.setCfg({ bonus: b });
  return b;
}

// ---------- Promo codes (admin makes a code -> saved -> posted in the promo channel ONLY; never sent to players one by one) ----------
const pUnit = (kind) => (kind === 'pond' ? '$POND' : 'gold');
async function promoMenu(store, now) {
  const c = await store.getCfg();
  const pr = game.promoTable(c.bonus);
  const t0 = now || Date.now();
  const ids = Object.keys(pr).sort((a, b) => (pr[b].at || 0) - (pr[a].at || 0)).slice(0, 15);
  let text = '🎟 <b>Promo Codes</b>\n\n';
  text += ids.length
    ? ids.map((k) => {
        const g = game.promoGift(pr[k]);
        const st = Number(pr[k].exp) > 0 && t0 > Number(pr[k].exp) ? ' · ⌛ expired' : '';
        return `• <code>${esc(k)}</code> · <b>${n0(g.amt)}</b> ${pUnit(g.kind)} · used ${n0(pr[k].used || 0)}/${pr[k].max ? n0(pr[k].max) : '∞'}${st}`;
      }).join('\n')
    : 'No codes made here yet.';
  text += '\n\n<i>New codes are made by the bot and posted in the promo channel automatically. They are not broadcast to players.</i>';
  const kb = [[{ text: '➕ Make new promo codes', callback_data: 'pr_new' }]];
  for (const k of ids) kb.push([{ text: '🗑 Delete ' + k, callback_data: 'pr_del_' + k }]);
  kb.push([{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]);
  return { text, kb: { inline_keyboard: kb } };
}
async function sendToAll(store, text, extra) {
  let sent = 0, failed = 0, skip = 0;
  for (;;) {
    const ids2 = await store.userIds(200, skip);
    if (!ids2.length) break;
    skip += ids2.length;
    for (const id of ids2) {
      const r = await tg.send(id, text, extra);
      if (r && r.ok) sent++; else failed++;
      await new Promise((x) => setTimeout(x, 50));
    }
  }
  return { sent, failed };
}
// posts the new codes in the promo channel ONLY (no broadcast to players). Returns the channel result for the admin.
async function announcePromo(ctx, adminChat, codes, kind, amt, max, hours) {
  const { store, cfg } = ctx;
  const text = `🐟 <b>POND MASTER</b> 🐟\n🎁 <b>Promo Codes</b>\n\n${codes.map((c) => `<code>${esc(c)}</code>`).join('\n')}\n\n` +
    `${kind === 'pond' ? '🌊' : '💰'} <b>${n0(amt)} ${pUnit(kind)}</b> each\n⏰ Valid for <b>${hours} hours</b>\n👥 First <b>${n0(max)}</b> users only (per code)\n\n` +
    `👉 Tap <b>Open Pond Master</b> below → <b>Profile</b> → <b>Promo</b> → paste a code (tap a code to copy it).\n⚡ Be fast, codes run out!`;
  let ch = 'no channel set (PROMO_CHANNEL)';
  if (cfg.promoChannel) {
    const r = await tg.send(cfg.promoChannel, text, { reply_markup: { inline_keyboard: [[{ text: '🐟 Open Pond Master', url: cfg.botLink }]] } });
    ch = r && r.ok ? `posted in ${esc(cfg.promoChannel)} ✅` : `❌ not posted (${esc(String((r && r.description) || 'error').slice(0, 90))}) - make the bot admin of ${esc(cfg.promoChannel)}`;
  }
  return ch;
}
async function pondMenu(store, cfg) {
  const S = await settings(store, cfg);
  const P = game.pondCfg(S.bonus);
  let day = 0;
  let text = '💧 <b>Pond Rewards</b>\n\n$POND one fish makes in one round, and how long the round takes.\nTap a pond to change it.\n\n';
  const kb = [];
  Object.keys(game.PONDS).forEach((id, i) => {
    day += P[id].rw * game.fishLimits(S.bonus)[id] * (24 / P[id].h);
    text += `${i + 1}. ${game.FISH[id].n}: <b>${P[id].rw}</b> every ${P[id].h}h\n`;
    kb.push([{ text: `Pond ${i + 1} · ${game.FISH[id].n} · ${P[id].rw}`, callback_data: 'pn_' + id }]);
  });
  text += `\n<i>One player with every allowed fish who collects every round gets up to ${Math.round(day).toLocaleString('en')} $POND (${(day / game.POND_PER_TON).toFixed(3)} Gram) per day. Feed buy limits can make it less.</i>`;
  kb.push([{ text: '♻️ Reset to default', callback_data: 'pn_rs' }]);
  kb.push([{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]);
  return { text, kb: { inline_keyboard: kb } };
}
async function fishMenu(store, cfg) {
  const S = await settings(store, cfg);
  const L = game.fishLimits(S.bonus);
  const total = Object.values(L).reduce((a, n) => a + n, 0);
  let text = `🐟 <b>Fish Limits</b>\n\nHow many of each fish one player can own (0 to ${game.FISH_LIMIT_MAX}, default 3). 0 = nobody can buy it.\nPond capacity = all limits together: <b>${total}</b> fish.\n\n`;
  const kb = [];
  for (const id of Object.keys(game.FISH)) {
    text += `• ${game.FISH[id].n}: <b>${L[id]}</b>\n`;
    kb.push([{ text: `🐠 ${game.FISH[id].n} · max ${L[id]}`, callback_data: 'fl_' + id }]);
  }
  text += '\n<i>Only this many fish of each kind swim and earn in the pond. Extra fish a player already bought are not deleted: they come back if you raise the limit.</i>';
  kb.push([{ text: '♻️ Reset all to 3', callback_data: 'fl_rs' }]);
  kb.push([{ text: '💧 Pond Rewards', callback_data: 'a_pnd' }]);
  kb.push([{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]);
  return { text, kb: { inline_keyboard: kb } };
}
// ----- Daily feed BUY limit (how many of each feed a player can buy with gold per day) -----
async function feedBuyMenu(store, cfg) {
  const S = await settings(store, cfg);
  let text = '🛒 <b>Feed Buy Limit</b>\n\nHow many of each feed a player can buy with gold per day. Tap a feed to change it.\n\n';
  const kb = [];
  for (const id of Object.keys(game.FEED)) {
    const v = game.feedBuyMax(id, S.bonus);
    text += `• ${game.FEED[id].n} · <b>${v}</b>/day\n`;
    kb.push([{ text: `${game.FEED[id].n} · ${v}/day`, callback_data: 'fb_' + id }]);
  }
  kb.push([{ text: '♻️ Reset to 10', callback_data: 'fbrs' }]);
  kb.push([{ text: '◀️ Menu', callback_data: 'a_menu' }]);
  return { text, kb: { inline_keyboard: kb } };
}

// ----- Free-feed ads (feed shop "Watch ad" button) -----
const FD_IDS = () => Object.keys(game.FEED).filter((id) => game.FEED[id].ads > 0);
async function feedAdsMenu(store, cfg) {
  const S = await settings(store, cfg);
  let text = '🌾 <b>Free feed ads</b>\n\nA player watches 1 ad and gets 1 free feed. Daily limit = how many free feeds per day.\n\n';
  const kb = [];
  for (const id of FD_IDS()) {
    const c = game.feedAd(id, S.bonus);
    text += `${c.on ? '🟢' : '⚪'} ${game.FEED[id].n} · <b>${c.on ? c.adMax : 0}</b>/day\n`;
    kb.push([{ text: `${game.FEED[id].n} · ${c.on ? c.adMax + '/day' : 'OFF'}`, callback_data: 'ad_fd_' + id }]);
  }
  kb.push([{ text: '◀️ Ads Settings', callback_data: 'a_ad' }]);
  return { text, kb: { inline_keyboard: kb } };
}
async function feedAdPage(store, cfg, id) {
  const S = await settings(store, cfg);
  const c = game.feedAd(id, S.bonus);
  const text = `🌾 <b>${game.FEED[id].n}: free feed ads</b>\n\nStatus: <b>${c.on ? 'ON ✅' : 'OFF ⛔ (button hidden)'}</b>\nDaily limit: <b>${c.on ? c.adMax : c.defMax}</b> ads (default ${game.FEED[id].adMax})`;
  return { text, kb: { inline_keyboard: [
    [{ text: '✏️ Change daily limit', callback_data: 'ad_fm_' + id }],
    [{ text: c.on ? '⛔ Turn OFF' : '✅ Turn ON', callback_data: 'ad_fo_' + id }],
    [{ text: '◀️ Free feed ads', callback_data: 'ad_fd' }],
  ] } };
}
const AD_BACK = (id) => cancelKb(id ? 'ad_t_' + id : 'a_ad');

const BN_BACK = (id) => cancelKb(id ? 'bn_t_' + id : 'a_bn');

// ---------- cards ----------
async function wdCard(store, row, now, opts) {
  const u = (await store.get(row.uid)) || {};
  const w = row.w;
  const paid = await store.paidTotals(row.uid);
  const badge = { pending: '🟡 Pending', paying: '⏳ Paying…', unclear: '⚠️ UNCLEAR', paid: '✅ Paid', rejected: '❌ Rejected' }[w.st] || w.st;
  const joinedDays = u.created ? Math.max(0, Math.floor((now - u.created) / 86400000)) : 0;
  const rejected = (u.wd || []).filter((x) => x.st === 'rejected').length; // only the recent ones are kept in the player's history
  const title = (opts && opts.fresh ? '🆕 <b>New Withdraw Request' : '💸 <b>Withdraw') + (w.no ? ' #' + w.no : '') + '</b> · ' + badge;
  const text =
    `${title}\n\n` +
    `👤 <b>${nm({ name: row.name || u.name, username: row.username || u.username })}</b> · ID <code>${row.uid}</code>${u.locked ? ' 🔒' : ''}${u.banned ? ' 🚫' : ''}\n` +
    `🌊 <b>${n0(w.amt)} $POND</b> → <b>${ton4(w.ton)} Gram</b>\n` +
    `📍 <code>${esc(w.addr)}</code>\n` +
    `🕐 Requested (BD time): ${fmtBD(w.t)} (${ago(w.t, now)})\n` +
    `📆 Joined: ${fmtBD(u.created)} (<b>${joinedDays}</b> days ago)\n` +
    `🐟 Total fish: <b>${(u.fishes || []).length}</b>\n` +
    `👥 Total refer: <b>${u.friends || 0}</b>\n` +
    `💸 Total withdrawn (paid): ${paid.n ? `<b>${paid.n}</b>× · <b>${ton4(paid.ton)} Gram</b>` : '<b>none yet</b> (first withdrawal)'}\n` +
    `📊 Earlier: ✅ ${paid.n} approved · ❌ ${rejected} rejected` +
    (u.depN ? `\n💰 Deposited: ${ton4(u.depTon)} Gram (${u.depN}×)` : '') +
    (w.err ? `\n⚠️ <i>${esc(w.err)}</i>` : '');
  const id = `${row.uid}_${w.id}`;
  const rows = [];
  if (w.st === 'pending') {
    rows.push([{ text: payout.enabled() ? '✅ Approve (auto-pay)' : '✅ Approve (I pay by hand)', callback_data: (payout.enabled() ? 'wd_ok_' : 'wd_man_') + id }]);
    if (payout.enabled()) rows.push([{ text: '✋ Pay by hand', callback_data: 'wd_man_' + id }]);
    rows.push([{ text: '❌ Reject (refund)', callback_data: 'wd_no_' + id }, { text: '⚠️ Wrong address', callback_data: 'wd_wa_' + id }]);
    rows.push([{ text: '🚨 Scam', callback_data: 'sc_' + row.uid }, { text: '👤 User', callback_data: 'u_' + row.uid }]);
  } else if (w.st === 'unclear') {
    rows.push([{ text: '✋ Mark paid (I checked the wallet)', callback_data: 'wd_man_' + id }]);
    rows.push([{ text: '❌ Reject (refund)', callback_data: 'wd_no_' + id }, { text: '👤 User', callback_data: 'u_' + row.uid }]);
  } else if (w.st === 'paying') {
    rows.push([{ text: '⚠️ It is stuck → mark UNCLEAR', callback_data: 'wd_unc_' + id }]);
  }
  rows.push([{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]);
  return { text, kb: { inline_keyboard: rows } };
}

async function userPanel(store, uid, now) {
  const u = await store.get(Number(uid));
  if (!u) return { text: '❌ User not found.', kb: BACK };
  const paid = await store.paidTotals(u._id);
  const feeds = Object.keys(u.feed || {}).reduce((a, k) => a + (u.feed[k] || 0), 0);
  const open = (u.wd || []).filter((w) => ['pending', 'paying', 'unclear'].includes(w.st));
  const hist = (u.wd || []).slice(0, 5).map((w) => `${{ paid: '✅', rejected: '❌', pending: '🟡', paying: '⏳', unclear: '⚠️' }[w.st] || '•'} ${n0(w.amt)} $POND · ${fmtBD(w.t)}`).join('\n');
  const text =
    `👤 <b>${nm(u)}</b>\nID <code>${u._id}</code>\n\n` +
    `Status: ${u.banned ? '🚫 <b>BANNED</b>' : u.locked ? '🔒 <b>LOCKED</b>' + (u.lockedReason ? ' (' + esc(u.lockedReason) + ')' : '') : '🟢 Active'}${u.scam ? ' · scam' : ''}\n` +
    `📆 Joined: ${fmtBD(u.created)}\n👁 Last seen: ${u.seen ? ago(u.seen, now) : 'unknown'}\n\n` +
    `🪙 Gold: <b>${n0(u.coins)}</b>\n🌊 $POND: <b>${n0(u.pnd)}</b> (≈ ${ton4(u.pnd / game.POND_PER_TON)} Gram)\n` +
    `🐟 Fish: ${(u.fishes || []).length}/${game.MAX_FISH} · 🌾 Feed in stock: ${feeds}\n` +
    `👥 Friends invited: ${u.friends || 0}${u.ref ? ' · invited by <code>' + u.ref + '</code>' : ''}\n\n` +
    `💰 Gold deposits: ${ton4(u.depTon)} Gram (${u.depN || 0}×) → ${n0(u.depGold)} gold\n` +
    `💸 Withdrawn (paid): <b>${paid.n}</b>× · <b>${ton4(paid.ton)} Gram</b>${open.length ? '\n⏳ Open requests: ' + open.length : ''}` +
    (hist ? '\n\n<b>Last withdrawals</b>\n' + hist : '');
  const id = u._id;
  const rows = [
    [u.locked ? { text: '🔓 Unlock Account', callback_data: 'unlock_' + id } : { text: '🔒 Lock Account', callback_data: 'lock_' + id }],
    [u.banned ? { text: '✅ Unban', callback_data: 'unban_' + id } : { text: '🚫 Ban', callback_data: 'ban_' + id }, { text: '🚨 Scam', callback_data: 'sc_' + id }],
    [{ text: '🪙 Gold ±', callback_data: 'give_g_' + id }, { text: '🌊 $POND ±', callback_data: 'give_p_' + id }],
    ...open.map((w) => [{ text: `💸 Open: ${n0(w.amt)} $POND (${w.st})`, callback_data: `wd_view_${id}_${w.id}` }]),
    [{ text: '✉️ Send message', callback_data: 'dm_' + id }, { text: '🔄 Refresh', callback_data: 'u_' + id }],
    [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }],
  ];
  return { text, kb: { inline_keyboard: rows } };
}

async function dashboard(store, now) {
  const s = await store.stats(now);
  const pc = await store.countWd('pending');
  return (
    `📊 <b>Dashboard</b>\n\n` +
    `👥 Players: <b>${n0(s.players)}</b> · 🆕 24h: <b>${s.new24}</b> · 🟢 active 24h: <b>${s.active24}</b>\n` +
    `🔒 Locked: <b>${s.locked}</b> · 🚫 Banned: <b>${s.banned}</b>\n\n` +
    `💰 <b>Gold deposits</b>: ${s.depN}× · <b>${ton4(s.depTon)} Gram</b> → ${n0(s.depGold)} gold\n` +
    `🪙 Gold held by players: ${n0(s.gold)} (≈ $${(s.gold / 10000).toFixed(2)})\n\n` +
    `🌊 $POND held by players: <b>${n0(s.pond)}</b> (≈ ${ton4(s.pond / game.POND_PER_TON)} Gram)\n` +
    `⏳ Waiting withdrawals: <b>${pc}</b> pending · ${s.wdPending} open in total · ${n0(s.wdPendingPond)} $POND\n` +
    `✅ Paid out: <b>${s.wdPaid}</b>× · <b>${ton4(s.wdPaidTon)} Gram</b>\n\n` +
    `<i>Money in: ${ton4(s.depTon)} Gram · out: ${ton4(s.wdPaidTon)} Gram · net ${ton4(s.depTon - s.wdPaidTon)} Gram</i>`
  );
}

// who opened the game: today (Bangladesh time) with a list, and the numbers of the last days
async function dailyUsers(store, page, now) {
  const PER = 10;
  const since = bdStart(now);
  const [active, fresh, list] = await Promise.all([store.countSince('seen', since), store.countSince('created', since), store.activeSince(since, page * PER, PER)]);
  const keys = [1, 2, 3, 4, 5, 6, 7].map((i) => bdDay(now - i * 86400000));
  const days = await store.getDays(keys);
  const hist = keys.filter((k) => days[k]).map((k) => `${k} — 👥 <b>${n0(days[k].users)}</b> · 🆕 ${n0(days[k].fresh)}`);
  const text = `📅 <b>Daily Users</b> (Bangladesh time)\n\n<b>Today</b>\n👥 Opened the game: <b>${n0(active)}</b>\n🆕 New players: <b>${n0(fresh)}</b>\n\n<b>Last days</b>\n${hist.join('\n') || '<i>Counting starts today; tomorrow you will see it here.</i>'}\n\n${list.length ? "<i>Tap a name below to see the player or send a message.</i>" : 'No one yet today.'}`;
  const nav = [];
  if (page > 0) nav.push({ text: '◀️ Prev', callback_data: 'a_du:' + (page - 1) });
  if ((page + 1) * PER < active) nav.push({ text: 'Next ▶️', callback_data: 'a_du:' + (page + 1) });
  return {
    text,
    kb: { inline_keyboard: [
      ...list.map((u) => [{ text: `👤 ${cut(u.name || 'Player', 24)} · ${ago(u.seen, now)}`, callback_data: 'u_' + u.id }]),
      ...(nav.length ? [nav] : []),
      ...(active ? [[{ text: "📢 Message all of today's players", callback_data: 'bc_today' }]] : []),
      [{ text: '🔄 Refresh', callback_data: 'a_du:' + page }, { text: '◀️ Back to Menu', callback_data: 'a_menu' }],
    ] },
  };
}

function pager(key, page, hasMore, extra) {
  const nav = [];
  if (page > 0) nav.push({ text: '◀️ Prev', callback_data: `${key}${page - 1}` });
  if (hasMore) nav.push({ text: 'Next ▶️', callback_data: `${key}${page + 1}` });
  return { inline_keyboard: [...(nav.length ? [nav] : []), ...(extra || []), [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] };
}

// ---------- withdraw actions ----------
async function userMsgPaid(w, tx) {
  const no = w.no ? ' #' + w.no : '';
  await tell(
    w.uid,
    `✅ <b>Withdrawal${no} approved!</b> 🎉\n\n` +
      `🆔 <b>Request:</b>${no || ' -'}\n` +
      `🌊 <b>Amount:</b> ${n0(w.amt)} $POND\n` +
      `💎 <b>You received:</b> ${ton4(w.ton)} Gram\n` +
      `📍 <b>Wallet:</b>\n<code>${esc(w.addr)}</code>` +
      `\n\n🔗 <a href="${tx ? 'https://tonviewer.com/transaction/' + esc(tx) : 'https://tonviewer.com/' + encodeURIComponent(w.addr)}">View transaction on Tonviewer</a>` +
      `\n\nThank you for playing Pond Master! 🐟`
  );
}

async function postProof(ctx, row, tx) {
  const ch = ctx.cfg.proofChannel;
  if (!ch || ch === 'off') return;
  const link = tx ? 'https://tonviewer.com/transaction/' + tx : 'https://tonviewer.com/' + encodeURIComponent(row.w.addr);
  const bl = String(ctx.cfg.botLink || '');
  const bot = (bl.match(/t\.me\/([^/?]+)/) || [])[1] || '';
  const text =
    `🎉 <b>New payout paid${row.w.no ? ' #' + row.w.no : ''}</b> 🎉\n\n` +
    `👤 <b>User:</b> ${esc(row.name || 'Player')}\n` +
    `💰 <b>Amount:</b> ${n0(row.w.amt)} $POND (${ton4(row.w.ton)} Gram)\n` +
    `💳 <b>Wallet address:</b>\n<code>${esc(row.w.addr)}</code>\n` +
    `🔗 <b>Transaction id:</b> <a href="${esc(link)}">View Transaction</a>` +
    (bot ? `\n\nBOT ---> @${esc(bot)}` : '');
  // link preview shows the Tonviewer card (amount, from -> to, Success) under the post
  const extra = { disable_web_page_preview: undefined, link_preview_options: { url: link, prefer_large_media: true } };
  if (bl) extra.reply_markup = { inline_keyboard: [[{ text: '🚀 Open ' + (bot ? '@' + bot : 'game'), url: bl }]] };
  // Telegram answers { ok:false } instead of throwing, so the answer must be checked
  let r = await tg.send(ch, text, extra).catch((e) => ({ ok: false, description: String(e && e.message) }));
  if (!r || !r.ok) {
    // second try without the preview card / button (they are the usual reason for a refusal)
    r = await tg.send(ch, text, { disable_web_page_preview: true }).catch((e) => ({ ok: false, description: String(e && e.message) }));
  }
  if (!r || !r.ok) {
    const why = String((r && r.description) || 'unknown').slice(0, 160);
    console.error(JSON.stringify({ level: 'warn', msg: 'proof post failed (' + ch + '): ' + why }));
    for (const id of ctx.cfg.adminIds || []) await tg.send(id, '⚠️ <b>Payment proof was NOT posted</b> to ' + esc(String(ch)) + '\nReason: <code>' + esc(why) + '</code>\n\nAdd the bot as ADMIN of that channel with the "Post messages" permission.').catch(() => {});
  }
}

async function approveAuto(ctx, uid, wid, now) {
  const { store } = ctx;
  const cap = payout.dailyMaxTon();
  // 1. take the withdrawal (pending -> paying): nobody else can pay it now
  const taken = await mutate(
    store,
    uid,
    (d) => {
      if (d.banned) throw new game.GameError('banned', 'This user is BANNED - nothing was paid. Reject or Scam.');
      const w = game.findWd(d, wid);
      if (w && cap && (w.ton || 0) > 0) { /* cap is checked below, before the money moves */ }
      game.wdStartPay(d, wid, now);
      return JSON.parse(JSON.stringify(game.findWd(d, wid)));
    },
    now
  );
  const w = taken.result;
  const back = async (err, safe) => {
    await mutate(store, uid, (d) => (safe ? game.wdBack(d, wid, err) : game.wdUnclear(d, wid, err)), now).catch(() => {});
  };
  if (cap) {
    const used = await store.paidSince(now - 86400000, 'auto');
    if (used + w.ton > cap) {
      await back('Daily auto-pay cap (' + cap + ' Gram) reached. Pay by hand or raise TON_PAYOUT_DAILY_MAX_TON.', true);
      return { ok: false, text: `⛔ Daily auto-pay cap reached (${ton4(used)} of ${cap} Gram paid in 24h). Pay by hand or raise the cap.` };
    }
  }
  // 2. send the money
  let r;
  try {
    r = await payout.sendTon({ toAddress: w.addr, amountTon: w.ton, comment: 'Pond Master withdrawal ' + wid });
  } catch (e) {
    const safe = e.safeToRetry !== false;
    await back(e.message, safe);
    return { ok: false, text: (safe ? '❌ <b>Payment NOT sent</b> (safe to retry)\n\n' : '⚠️ <b>Payment status UNKNOWN</b> - do NOT retry. Check the payout wallet.\n\n') + esc(e.message) };
  }
  if (!r.confirmed) {
    await back('Sent to the network (seqno ' + r.seqno + ') but not seen yet. Check the payout wallet.', false);
    return { ok: false, text: '⚠️ <b>Sent, but not confirmed yet.</b> Check the payout wallet in a minute, then tap "Mark paid" or "Reject".' };
  }
  // 3. done
  await mutate(store, uid, (d) => game.wdPaid(d, wid, { by: 'auto', tx: r.txHash }, now), now);
  await userMsgPaid({ uid, ...w }, r.txHash);
  await postProof(ctx, { uid, name: (await store.get(uid)).name, w }, r.txHash);
  return { ok: true, text: `✅ <b>${w.no ? '#' + w.no + ' ' : ''}Paid ${ton4(w.ton)} Gram automatically.</b>\n🔗 <a href="https://tonviewer.com/transaction/${r.txHash}">View transaction</a>` };
}

// after a payment by hand: wait until the transaction shows up on the blockchain (up to about 40 seconds)
async function waitForTx(ctx, w, doc) {
  const used = new Set((doc.wd || []).filter((x) => x.id !== w.id && x.tx).map((x) => x.tx));
  for (let i = 0; i < 6; i++) {
    const tx = await (ctx.findTx || findPayoutTx)(ctx.cfg, w, used);
    if (tx) return tx;
    await new Promise((r) => setTimeout(r, ctx.txWaitMs === undefined ? 7000 : ctx.txWaitMs));
  }
  return null;
}

// ---------- Event Pass (monthly, up to 90 tasks) ----------
const EV_REWARD = { gold: '🪙 Gold', pond: '🌊 $POND', feed: '🌾 Feed', fish: '🐟 Fish (for ever)', rent: '⏳ Fish for some days' };
const evLine = (t, i) => `${i + 1}. ${events.TYPES[t.k].e} ${esc(events.titleOf(t))} → <b>${esc(events.rewardText(t.r))}</b>`;
const two = (buttons) => buttons.reduce((rows, b, i) => { if (i % 2) rows[rows.length - 1].push(b); else rows.push([b]); return rows; }, []);
const evBack = [{ text: '◀️ Event Pass', callback_data: 'a_ev' }];

async function evMenu(store, now) {
  const c = await store.getCfg();
  const pass = c.evPass || {};
  const d = await events.draft(store);
  const nowM = events.monthOf(now), nextM = events.nextMonth(now);
  const n = (m) => (pass[m] ? `<b>${pass[m].length} tasks</b> ✅` : 'nothing published');
  const text = `🏆 <b>Event Pass</b>\n\n📅 This month (${nowM}): ${n(nowM)}\n⏭ Next month (${nextM}): ${n(nextM)}\n\n📝 Draft: <b>${d.length}/${events.MAX_TASKS}</b> tasks` +
    (d.length ? '\n' + d.slice(-5).map((t, i) => evLine(t, d.length - Math.min(5, d.length) + i)).join('\n') : '') +
    '\n\n<i>Add tasks to the draft, then publish. Players see nothing until you publish.</i>';
  const kb = [[{ text: '➕ Add Task', callback_data: 'ev_add' }]];
  if (d.length) {
    kb.push([{ text: '📋 View all', callback_data: 'ev_list:0' }, { text: '🗑 Delete a task', callback_data: 'ev_del' }]);
    kb.push([{ text: '✅ Publish: this month', callback_data: 'ev_pub_now' }]);
    kb.push([{ text: '⏭ Publish: next month', callback_data: 'ev_pub_next' }]);
    kb.push([{ text: '🧹 Clear draft', callback_data: 'ev_clr' }]);
  } else if (pass[nowM]) kb.push([{ text: '📥 Copy this month into draft', callback_data: 'ev_load' }]);
  kb.push([{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]);
  return { text, kb: { inline_keyboard: kb } };
}

// the value message the admin must send for a new task
function evAsk(k, rt) {
  const amt = rt !== 'fish';
  const text = evAskBase(k, amt);
  return rt === 'rent' ? text.replace(/reward amount/g, 'days (1 to 60)').replace(/ 100</, ' 10<').replace('\n100</', '\n10</').replace('get 100', 'fish for 100 days').replace('<code>3 100</code>', '<code>3 10</code>').replace('fish for 100 days', 'fish for 10 days') : text;
}
function evAskBase(k, amt) {
  if (k === 'link') return `Send ${amt ? '3' : '2'} lines:\n<code>Title\nhttps://link${amt ? '\nreward amount' : ''}</code>\n\nExample:\n<code>Visit our website\nhttps://example.com${amt ? '\n100' : ''}</code>`;
  if (k === 'channel') return `Send the channel${amt ? ' and the reward amount' : ''}:\n<code>@mychannel${amt ? ' 100' : ''}</code>\n\n<i>The bot must be admin of that channel.</i>`;
  if (events.TYPES[k].post) return `Send the post link${amt ? ' and the reward amount' : ''}:\n<code>https://t.me/mychannel/25${amt ? ' 100' : ''}</code>\n\n<i>Public channel, and the bot must be admin there. The player must be a member to claim.</i>`;
  return `Send ${amt ? '2 numbers: <b>how many times</b> and <b>reward amount</b>' : '1 number: <b>how many times</b>'}\n\nExample: <code>${amt ? '3 100' : '3'}</code>${amt ? '  (do it 3 times, get 100)' : ''}`;
}

async function evTap({ store, data, from, now, ed }) {
  if (data === 'a_ev') { state.delete(from); const m = await evMenu(store, now); return ed(m.text, m.kb); }
  if (data === 'ev_add') {
    state.delete(from);
    const d = await events.draft(store);
    if (d.length >= events.MAX_TASKS) return ed(`The draft is full (${events.MAX_TASKS} tasks).`, { inline_keyboard: [evBack] });
    return ed(`➕ <b>Task #${d.length + 1}</b>\n\nStep 1: what must the player do?`, { inline_keyboard: [...two(Object.entries(events.TYPES).map(([k, t]) => ({ text: t.e + ' ' + t.name, callback_data: 'ev_k:' + k }))), evBack] });
  }
  const [cmd, a, b, c] = data.split(':');
  if (cmd === 'ev_k' && events.TYPES[a]) {
    return ed('Step 2: what is the <b>reward</b>?', { inline_keyboard: [...two(events.REWARD_TYPES.map((r) => ({ text: EV_REWARD[r], callback_data: `ev_r:${a}:${r}` }))), evBack] });
  }
  if (cmd === 'ev_r' && events.TYPES[a] && events.REWARD_TYPES.includes(b)) {
    if ((b === 'feed' || b === 'fish' || b === 'rent') && !c) {
      const items = Object.entries(b === 'feed' ? game.FEED : game.FISH);
      return ed(`Which ${b === 'feed' ? 'feed' : 'fish'}?`, { inline_keyboard: [...two(items.map(([id, x]) => ({ text: x.n, callback_data: `ev_r:${a}:${b}:${id}` }))), evBack] });
    }
    state.set(from, { step: 'ev_val', k: a, rt: b, rid: c || null });
    return ed('Step 3: ' + evAsk(a, b), cancelKb('a_ev'));
  }
  if (cmd === 'ev_list') {
    const d = await events.draft(store);
    const pg = Math.max(0, Number(a) || 0), per = 30;
    const nav = [];
    if (pg > 0) nav.push({ text: '⬅️', callback_data: 'ev_list:' + (pg - 1) });
    if ((pg + 1) * per < d.length) nav.push({ text: '➡️', callback_data: 'ev_list:' + (pg + 1) });
    return ed(`📋 <b>Draft</b> (${d.length})\n\n` + (d.slice(pg * per, (pg + 1) * per).map((t, i) => evLine(t, pg * per + i)).join('\n') || 'empty'), { inline_keyboard: [...(nav.length ? [nav] : []), evBack] });
  }
  if (data === 'ev_del') { state.set(from, { step: 'ev_del' }); return ed('🗑 Send the <b>number</b> of the task to delete.', cancelKb('a_ev')); }
  if (data === 'ev_clr') return ed('Delete <b>all</b> draft tasks? (Published events stay.)', { inline_keyboard: [[{ text: '✅ Yes, clear', callback_data: 'ev_clr_ok' }], evBack] });
  if (data === 'ev_clr_ok' || data === 'ev_load') {
    const cfg2 = await store.getCfg();
    await events.saveDraft(store, data === 'ev_load' ? (cfg2.evPass || {})[events.monthOf(now)] || [] : []);
    const m = await evMenu(store, now);
    return ed(m.text, m.kb);
  }
  if (data === 'ev_pub_now' || data === 'ev_pub_next') {
    const next = data === 'ev_pub_next';
    const d = await events.draft(store);
    const month = next ? events.nextMonth(now) : events.monthOf(now);
    return ed(`Publish <b>${d.length} tasks</b> for <b>${month}</b>?\n\n${next ? 'Players will see it from the 1st.' : 'Players will see it <b>right now</b>. If an event is already live, it is replaced (players keep their task number).'}`,
      { inline_keyboard: [[{ text: '✅ Yes, publish', callback_data: next ? 'ev_ok_next' : 'ev_ok_now' }], evBack] });
  }
  if (data === 'ev_ok_now' || data === 'ev_ok_next') {
    const r = await events.publish(store, data === 'ev_ok_next' ? 'next' : 'now', now);
    const m = await evMenu(store, now);
    return ed((r.error ? '❌ ' + r.error : `🎉 Published <b>${r.count} tasks</b> for ${r.month}.`) + '\n\n' + m.text, m.kb);
  }
}

async function evText({ store, s, text, from, chatId, now }) {
  const d = await events.draft(store);
  if (s.step === 'ev_del') {
    const n = Number(text.trim());
    if (!Number.isInteger(n) || n < 1 || n > d.length) return tg.send(chatId, `❌ Send a number from 1 to ${d.length}.`, { reply_markup: cancelKb('a_ev') });
    d.splice(n - 1, 1);
  } else {
    const r = events.parseTask(s.k, s.rt, s.rid, text);
    if (r.error) return tg.send(chatId, '❌ ' + esc(r.error) + '\n\nTry again, or tap Cancel.', { reply_markup: cancelKb('a_ev') });
    if (r.task.ch) {
      const c = await tg.botIsAdmin(r.task.ch);
      if (!c.ok) return tg.send(chatId, `❌ The bot is not an admin of ${esc(r.task.ch)}. Add it, then send again.`, { reply_markup: cancelKb('a_ev') });
    }
    if (d.length >= events.MAX_TASKS) return tg.send(chatId, 'The draft is full.');
    d.push(r.task);
  }
  state.delete(from);
  await events.saveDraft(store, d);
  const m = await evMenu(store, now);
  return tg.send(chatId, '✅ Saved.\n\n' + m.text, { reply_markup: m.kb });
}

// ---------- the update handler ----------
// the admin sent a photo for a task logo: keep the biggest copy that is still small (<= 30 KB) as data: text in the task
const LOGO_PHOTO_MAX = 30000;
async function saveLogoPhoto(store, s, from, chatId, photos) {
  const back = { inline_keyboard: [[{ text: '◀️ Tasks', callback_data: 'a_tkl:' + s.cat + ':0' }]] };
  const sorted = photos.filter((p) => p && p.file_id).sort((a, b) => (a.width || 0) - (b.width || 0));
  if (!sorted.length) return;
  const small = sorted.filter((p) => !p.file_size || p.file_size <= LOGO_PHOTO_MAX);
  const pick = small.length ? small[small.length - 1] : sorted[0];
  const f = await tg.downloadFile(pick.file_id, LOGO_PHOTO_MAX * 2);
  if (!f) return tg.send(chatId, '❌ Could not get the photo from Telegram. Try again, or tap Cancel.', { reply_markup: cancelKb('a_tkl:' + s.cat + ':0') });
  const logo = tasks.cleanLogo('data:' + f.mime + ';base64,' + f.buf.toString('base64'));
  if (!logo) return tg.send(chatId, '❌ That picture is too big. Send a smaller photo, or a picture link.', { reply_markup: cancelKb('a_tkl:' + s.cat + ':0') });
  state.delete(from);
  await store.taskSet(s.id, { logo });
  return tg.send(chatId, '✅ Logo saved. Players see it on the Tasks page.', { reply_markup: back });
}

async function handleUpdate(update, ctx) {
  const { store, cfg } = ctx;
  const now = ctx.now ? ctx.now() : Date.now();
  const isAdmin = (id) => cfg.adminIds.includes(String(id));

  // ===== button taps =====
  if (update.callback_query) {
    const cb = update.callback_query;
    const from = String(cb.from.id);
    const chatId = cb.message.chat.id;
    const msgId = cb.message.message_id;
    const data = String(cb.data || '');
    await tg.answer(cb.id);
    if (!isAdmin(from)) return;
    const ed = (text, kb) => tg.edit(chatId, msgId, text, { reply_markup: kb || BACK });
    const sn = (text, kb) => tg.send(chatId, text, { reply_markup: kb || BACK });
    const ids = (prefix) => data.slice(prefix.length).split('_'); // [uid, wid]

    if (data === 'a_menu') { state.delete(from); return ed(TITLE + '\n\nSelect an option:', MENU); }
    if (data === 'a_stats') { await ed('📊 Loading…'); return ed(await dashboard(store, now), { inline_keyboard: [[{ text: '🔄 Refresh', callback_data: 'a_stats' }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] }); }

    // --- withdrawals list: one card per message ---
    if (data.startsWith('a_wd:')) {
      const page = Number(data.slice(5)) || 0;
      const PER = 5;
      const rows = await store.listWd('pending', PER + 1, page * PER);
      const more = rows.length > PER;
      const bad = (await store.countWd('unclear')) + (await store.countWd('paying'));
      if (!rows.length) return ed('💸 <b>No pending withdrawals.</b>' + (bad ? `\n\n⚠️ ${bad} need your attention (unclear / stuck).` : ''), { inline_keyboard: [...(bad ? [[{ text: `⚠️ Unclear / stuck (${bad})`, callback_data: 'a_wdx' }]] : []), [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] });
      await ed(`💸 <b>Pending withdrawals</b> (page ${page + 1})${bad ? `\n⚠️ ${bad} unclear / stuck: tap below` : ''}`, pager('a_wd:', page, more, bad ? [[{ text: `⚠️ Unclear / stuck (${bad})`, callback_data: 'a_wdx' }]] : []));
      for (const r of rows.slice(0, PER)) { const c = await wdCard(store, r, now); await sn(c.text, c.kb); }
      return;
    }
    if (data === 'a_wdx') {
      const rows = [...(await store.listWd('unclear', 10, 0)), ...(await store.listWd('paying', 10, 0))];
      if (!rows.length) return ed('✅ Nothing unclear or stuck.');
      await ed(`⚠️ <b>${rows.length} withdrawal(s) need a look</b>`, BACK);
      for (const r of rows) { const c = await wdCard(store, r, now); await sn(c.text, c.kb); }
      return;
    }
    if (data.startsWith('wd_view_')) {
      const [uid, wid] = ids('wd_view_');
      const u = await store.get(Number(uid));
      const w = u && game.findWd(u, wid);
      if (!w) return ed('❌ Withdrawal not found.');
      const c = await wdCard(store, { uid: u._id, name: u.name, username: u.username, w }, now);
      return ed(c.text, c.kb);
    }
    if (data.startsWith('wd_ok_')) { // auto-pay
      const [uid, wid] = ids('wd_ok_');
      await ed('⏳ Sending the payment… (up to 20 seconds)');
      let r;
      try { r = await approveAuto(ctx, Number(uid), wid, now); } catch (e) { r = { ok: false, text: '❌ ' + esc(e.message) }; }
      return ed(r.text, { inline_keyboard: [...(r.ok ? [] : [[{ text: '🔁 Open the card again', callback_data: `wd_view_${uid}_${wid}` }]]), [{ text: '👤 User', callback_data: 'u_' + uid }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] });
    }
    if (data.startsWith('wd_man_')) { // confirm screen for paying by hand
      const [uid, wid] = ids('wd_man_');
      const u = await store.get(Number(uid));
      const w = u && game.findWd(u, wid);
      if (!w) return ed('❌ Withdrawal not found.');
      return ed(`✋ <b>Manual payment</b>\n\nSend <b>${ton4(w.ton)} Gram</b> to:\n<code>${esc(w.addr)}</code>\n\n<a href="https://app.tonkeeper.com/transfer/${encodeURIComponent(w.addr)}?amount=${Math.round(w.ton * 1e9)}&text=${encodeURIComponent('Pond Master withdrawal ' + wid)}">Open in Tonkeeper</a>\n\nDid you send it?`, {
        inline_keyboard: [[{ text: '✅ Yes, I sent it', callback_data: `wd_mok_${uid}_${wid}` }], [{ text: '◀ Back', callback_data: `wd_view_${uid}_${wid}` }]],
      });
    }
    if (data.startsWith('wd_mok_')) {
      const [uid, wid] = ids('wd_mok_');
      try {
        const { doc } = await mutate(store, Number(uid), (d) => { game.wdPaid(d, wid, { by: 'manual' }, now); return ''; }, now);
        const w = game.findWd(doc, wid);
        await ed('🔎 Marked as paid. Looking for the transaction on the blockchain (up to 1 minute)…', { inline_keyboard: [] });
        const tx = await waitForTx(ctx, w, doc);
        if (tx) await mutate(store, Number(uid), (d) => { const x = game.findWd(d, wid); if (x) x.tx = tx; return ''; }, now);
        await userMsgPaid({ uid: Number(uid), ...w }, tx);
        await postProof(ctx, { uid: Number(uid), name: doc.name, w }, tx);
        return ed(`✅ Marked as paid: ${n0(w.amt)} $POND (${ton4(w.ton)} Gram). The player was told.${tx ? '\n🔗 <a href="https://tonviewer.com/transaction/' + tx + '">View transaction</a>' : '\n⚠️ The transaction was not found yet, so the message links to the wallet page instead.'}`, { inline_keyboard: [[{ text: '💸 More withdrawals', callback_data: 'a_wd:0' }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] });
      } catch (e) { return ed('❌ ' + esc(e.message)); }
    }
    if (data.startsWith('wd_no_') || data.startsWith('wd_wa_')) {
      const wrong = data.startsWith('wd_wa_');
      const [uid, wid] = ids(wrong ? 'wd_wa_' : 'wd_no_');
      try {
        const { doc } = await mutate(store, Number(uid), (d) => { game.wdReject(d, wid, true, wrong ? 'wrong address' : 'rejected', now); return ''; }, now);
        const w = game.findWd(doc, wid);
        await tell(Number(uid), wrong
          ? `⚠️ <b>Withdrawal rejected: wrong wallet address.</b>\n\nYour ${n0(w.amt)} $POND were returned. Please withdraw again with a correct Gram address.`
          : `❌ <b>Withdrawal${w.no ? ' #' + w.no : ''} rejected.</b>\n\nYour ${n0(w.amt)} $POND were returned to your balance.`);
        return ed(`❌ Rejected and refunded ${n0(w.amt)} $POND to the player.`, { inline_keyboard: [[{ text: '💸 More withdrawals', callback_data: 'a_wd:0' }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] });
      } catch (e) { return ed('❌ ' + esc(e.message)); }
    }
    if (data.startsWith('wd_unc_')) {
      const [uid, wid] = ids('wd_unc_');
      try { await mutate(store, Number(uid), (d) => { game.wdUnclear(d, wid, 'Stuck while paying (marked by admin)'); return ''; }, now); } catch (e) { return ed('❌ ' + esc(e.message)); }
      return ed('⚠️ Marked UNCLEAR. Check the payout wallet, then use "Mark paid" or "Reject".', { inline_keyboard: [[{ text: '⚠️ Unclear list', callback_data: 'a_wdx' }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] });
    }

    // --- users ---
    if (data === 'a_gv') { state.set(from, { step: 'gv' }); return ed('🎁 <b>Giveaway</b>\n\nSend the player\'s <b>Telegram ID</b> or <b>@username</b>.\nThen choose gold or $POND and the amount.', cancelKb()); }
    if (data === 'a_user') { state.set(from, { step: 'user' }); return ed('👤 Send the <b>Telegram ID</b> or <b>@username</b> of the player:', cancelKb()); }
    if (data.startsWith('u_')) { const p = await userPanel(store, data.slice(2), now); return ed(p.text, p.kb); }
    if (data.startsWith('lock_') || data.startsWith('unlock_')) {
      const on = data.startsWith('lock_');
      const uid = Number(data.slice(on ? 5 : 7));
      try {
        await mutate(store, uid, (d) => { game.setLock(d, on, 'admin', now); return ''; }, now);
        tell(uid, on ? '🔒 <b>Your account is under review.</b>\nWithdrawals and earning are paused. Contact support.' : '🔓 <b>Your account was unlocked.</b> You can play and withdraw again.');
      } catch (e) { return ed('❌ ' + esc(e.message)); }
      const p = await userPanel(store, uid, now);
      return ed((on ? '🔒 Account locked.\n\n' : '🔓 Account unlocked.\n\n') + p.text, p.kb);
    }
    if (data.startsWith('ban_') || data.startsWith('unban_')) {
      const on = data.startsWith('ban_');
      const uid = Number(data.slice(on ? 4 : 6));
      let n = 0;
      try { n = (await mutate(store, uid, (d) => game.setBan(d, on, now), now)).result; } catch (e) { return ed('❌ ' + esc(e.message)); }
      const p = await userPanel(store, uid, now);
      return ed((on ? `🚫 Banned.${n ? ' ' + n + ' pending withdrawal(s) rejected + refunded.' : ''}\n\n` : '✅ Unbanned.\n\n') + p.text, p.kb);
    }
    if (data.startsWith('sc_')) {
      const uid = data.slice(3);
      return ed(`🚨 <b>SCAM action</b> on <code>${uid}</code>\n\n• all open withdrawals rejected WITHOUT refund\n• gold and $POND taken (set to 0)\n• banned for ever\n\nSure?`, { inline_keyboard: [[{ text: '✅ Yes, do it', callback_data: 'scgo_' + uid }], [{ text: '◀️ Cancel', callback_data: 'u_' + uid }]] });
    }
    if (data.startsWith('scgo_')) {
      const uid = Number(data.slice(5));
      try {
        const { result } = await mutate(store, uid, (d) => game.scamPlayer(d, now), now);
        return ed(`🚨 <b>Done</b>\n\nUser <code>${uid}</code> banned for ever.\nTaken: ${n0(result.seized.coins)} gold, ${n0(result.seized.pnd)} $POND\nWithdrawals rejected (no refund): ${result.rejected}`, { inline_keyboard: [[{ text: '👤 User', callback_data: 'u_' + uid }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] });
      } catch (e) { return ed('❌ ' + esc(e.message)); }
    }
    if (data.startsWith('give_g_') || data.startsWith('give_p_')) {
      const cur = data.startsWith('give_g_') ? 'gold' : 'pond';
      const uid = Number(data.slice(7));
      state.set(from, { step: 'give', uid, cur });
      return ed(`${cur === 'gold' ? '🪙' : '🌊'} How much <b>${cur === 'gold' ? 'gold' : '$POND'}</b> to give to <code>${uid}</code>?\n(a negative number takes it away)`, cancelKb('u_' + uid));
    }
    if (data.startsWith('a_lk:')) { // locked / banned lists
      const [, kind, pg] = data.split(':');
      const page = Number(pg) || 0, PER = 8;
      const list = await store.listUsers(kind, PER + 1, page * PER);
      const total = await store.countUsers(kind);
      const title = kind === 'locked' ? '🔒 <b>Locked users</b>' : '🚫 <b>Banned users</b>';
      if (!list.length) return ed(title + '\n\nNobody.', BACK);
      const kb = pager(`a_lk:${kind}:`, page, list.length > PER, list.slice(0, PER).map((x) => [{ text: `${kind === 'locked' ? '🔒' : '🚫'} ${x.name || 'Player'} (@${x.username || 'n/a'}) · ${x._id}`, callback_data: 'u_' + x._id }]));
      return ed(`${title} · ${total}`, kb);
    }

    // --- settings ---
    if (data === 'a_cfg' || data === 'cfg_wd') {
      if (data === 'cfg_wd') await store.setCfg({ withdrawOn: (await settings(store, cfg)).withdrawOn ? false : true });
      const S = await settings(store, cfg);
      return ed(`⚙️ <b>Settings</b>\n\n💸 Withdrawals: <b>${S.withdrawOn ? 'ON ✅' : 'OFF ⛔'}</b>\n\n🌊 100,000 $POND = 1 Gram · minimum withdraw ${n0(game.MIN_WITHDRAW)} $POND (change in lib-game.js)\n🤖 Auto-pay: <b>${payout.enabled() ? 'ON' : 'OFF'}</b>`, {
        inline_keyboard: [
          [{ text: S.withdrawOn ? '⛔ Pause withdrawals' : '✅ Resume withdrawals', callback_data: 'cfg_wd' }],
          [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }],
        ],
      });
    }

    // --- payout wallet ---
    if (data === 'a_payout') {
      if (!payout.enabled()) return ed('💳 <b>Payout wallet</b>\n\nAuto-pay is OFF. You pay by hand and tap "I sent it".\n\nTo turn it on set on Render: <code>TON_PAYOUT_ENABLED=1</code> and <code>TON_PAYOUT_MNEMONIC</code> (24 words).');
      await ed('💳 Checking the wallet…');
      try {
        const i = await payout.walletInfo();
        return ed(`💳 <b>Payout wallet</b> (${i.version})\n\n<code>${esc(i.address)}</code>\n💎 Balance: <b>${i.ton.toFixed(3)} Gram</b>\n🔒 Max per payout: ${payout.maxTon()} Gram${payout.dailyMaxTon() ? ' · per 24h: ' + payout.dailyMaxTon() + ' Gram' : ''}\n\n<i>Make sure this is the wallet you expect.</i>`, { inline_keyboard: [[{ text: '🔄 Refresh', callback_data: 'a_payout' }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] });
      } catch (e) { return ed('❌ ' + esc(e.message)); }
    }

    if (data === 'a_ev' || data.startsWith('ev_')) return evTap({ store, data, from, now, ed });

    // --- tasks ---
    if (data === 'a_tk') { state.delete(from); const m = await tasksMenu(store); return ed(m.text, m.kb); }
    if (data.startsWith('a_tkl:')) {
      const [, cat, pg] = data.split(':');
      if (!tasks.CATS.includes(cat)) return;
      const l = await tasksList(store, cat, Math.max(0, Number(pg) || 0));
      return ed(l.text, l.kb);
    }
    if (data === 'tkp') {
      state.delete(from);
      return ed('📣 <b>Channel post task</b>\n\nWhat must the player do?\n\n<i>He must be a member of the channel first (checked by Telegram). It shows in Tasks → Daily.</i>', { inline_keyboard: [...two(Object.entries(tasks.POST_ACTS).map(([k, a]) => ({ text: a.e + ' ' + a.name, callback_data: 'tkp_' + k }))), [{ text: '◀️ Tasks', callback_data: 'a_tk' }]] });
    }
    if (data.startsWith('tkp_')) {
      const act = data.slice(4);
      if (!tasks.POST_ACTS[act]) return;
      state.set(from, { step: 'tkpost', act });
      const boost = act === 'boost';
      const note = boost ? 'Boost is checked by Telegram. Only Premium users can boost.' : 'Telegram does not tell bots who reacted / commented in a channel, so the app checks: member of the channel + opened the post + waited.';
      return ed(`${tasks.POST_ACTS[act].e} <b>${tasks.POST_ACTS[act].name}</b>\n\nSend ONE message, one value per line:\n\n<code>${boost ? '@channel' : 'Post link'}\nReward in gold\nTitle (optional, or -)\nDays active (optional, 0 = always)\nMax completions (optional)</code>\n\nExample:\n<code>${boost ? '@mychannel' : 'https://t.me/mychannel/25'}\n10\n-\n1</code>\n\n<i>${note}</i>`, cancelKb('a_tk'));
    }
    if (data.startsWith('tkn_')) {
      const cat = data.slice(4);
      if (!tasks.CATS.includes(cat)) return;
      state.set(from, { step: 'tknew', cat });
      return ed(`${CAT_UI[cat][0]} <b>New ${CAT_UI[cat][1]} task</b> (${TK_HELP[cat]})\n\nSend ONE message, one value per line:\n\n<code>Title\nLink (https://...) or @channel\nReward in gold\nMax completions (0 = no limit)\nWait seconds (optional)\ndaily or once (optional)</code>\n\nExample:\n<code>Join our channel\n@mychannel\n50\n0</code>\n\n• A <b>@channel</b> / t.me link is checked by Telegram itself (the bot must be admin there).\n• Any other link is a \"open and wait\" task.`, cancelKb('a_tk'));
    }
    if (data.startsWith('tkl_')) { // add / change / remove the logo of a task
      const t = await store.taskGet(data.slice(4));
      if (!t) return ed('Task not found.', { inline_keyboard: [[{ text: '◀️ Tasks', callback_data: 'a_tk' }]] });
      state.set(from, { step: 'tklogo', id: t._id, cat: t.cat });
      return ed(`🖼 <b>Logo for:</b> ${esc(t.title)}\n\nSend ONE of these:\n• a <b>photo</b> (send it as a normal Photo, not as a File) - a square picture works best\n• a picture <b>link</b> that starts with https://\n• the word <code>remove</code> to delete the logo\n\n<i>Without a logo the task shows the normal icon.</i>`, cancelKb('a_tkl:' + t.cat + ':0'));
    }
    if (data.startsWith('tkk_')) { // pin: never deleted by the 30-day cleaning
      const t = await store.taskGet(data.slice(4));
      if (!t) return ed('Task not found.', { inline_keyboard: [[{ text: '◀️ Tasks', callback_data: 'a_tk' }]] });
      await store.taskSet(t._id, { keep: !t.keep });
      const l = await tasksList(store, t.cat, 0);
      return ed(l.text, l.kb);
    }
    if (data.startsWith('tkt_') || data.startsWith('tkx_')) {
      const t = await store.taskGet(data.slice(4));
      if (!t) return ed('Task not found.', { inline_keyboard: [[{ text: '◀️ Tasks', callback_data: 'a_tk' }]] });
      if (data.startsWith('tkx_')) await store.taskDelete(t._id);
      else await store.taskSet(t._id, t.on ? { on: false } : { on: true });
      const l = await tasksList(store, t.cat, 0);
      return ed(l.text, l.kb);
    }

    // --- daily & bonus ---
    if (data === 'a_bn') { state.delete(from); const m = await bonusMenu(store, cfg); return ed(m.text, m.kb); }
    if (data.startsWith('bn_t_')) {
      const id = data.slice(5);
      if (!isBnTask(id)) return;
      state.delete(from);
      const m = await bonusTask(store, cfg, id);
      return ed(m.text, m.kb);
    }
    if (data === 'bn_lg') {
      const S = await settings(store, cfg);
      state.set(from, { step: 'bn_login' });
      return ed(`📅 <b>Daily login rewards</b>\n\nNow: <code>${game.dailyTable(S.bonus).join(' ')}</code>\n\nSend <b>7 numbers</b> (Day 1 to Day 7, gold), separated by spaces:\n<code>10 20 30 40 50 75 100</code>`, cancelKb('a_bn'));
    }
    if (data.startsWith('bn_r_')) {
      const id = data.slice(5);
      if (!isBnTask(id)) return;
      state.set(from, { step: 'bn_rew', id });
      return ed(`✏️ <b>${BN_TASKS[id][1]}</b>\n\nSend the new reward in gold (1 to ${n0(game.BONUS_MAX)}):`, BN_BACK(id));
    }
    if (data.startsWith('bn_o_')) {
      const id = data.slice(5);
      if (!isBnTask(id)) return;
      const on = game.taskCfg(id, (await settings(store, cfg)).bonus).on;
      await bnSave(store, (b) => { b.tasks[id] = { ...(b.tasks[id] || {}), on: !on }; });
      const m = await bonusTask(store, cfg, id);
      return ed(m.text, m.kb);
    }
    if (data === 'bn_l_news') {
      state.set(from, { step: 'bn_link' });
      return ed('🔗 <b>News channel link</b>\n\nSend the channel link the \"Go\" button opens:\n<code>@mychannel</code> or <code>https://t.me/mychannel</code>\n\nSend <code>default</code> to use the link from site-config.js.', BN_BACK('news'));
    }
    if (data === 'bn_rs') return ed('♻️ <b>Reset all daily-login and daily-task rewards to the defaults?</b>\n\nThe ON/OFF switches and the news link are reset too. Custom tasks are not touched.', { inline_keyboard: [[{ text: '✅ Yes, reset', callback_data: 'bn_rsgo' }], [{ text: '◀️ Cancel', callback_data: 'a_bn' }]] });
    if (data === 'bn_rsgo') { await store.setCfg({ bonus: {} }); const m = await bonusMenu(store, cfg); return ed('✅ Reset to defaults.\n\n' + m.text, m.kb); }
    // --- referral settings ---
    if (data === 'a_top') { // the 10 players who invited the most friends
      const rows = await store.topReferrers(10);
      const medal = ['🥇', '🥈', '🥉'];
      const text = '🏆 <b>Top 10 Referrers</b>\n\n' + (rows.length
        ? rows.map((r, i) => `${medal[i] || (i + 1) + '.'} <b>${esc(r.name || 'Player')}</b> · <code>${r.id}</code>\n     👥 ${n0(r.friends)} friends · 🪙 ${n0(r.refEarn)} gold earned`).join('\n')
        : 'Nobody has invited a friend yet.');
      return ed(text, { inline_keyboard: [[{ text: '🔄 Refresh', callback_data: 'a_top' }], ...rows.slice(0, 10).map((r, i) => [{ text: `👤 ${i + 1}. ${cut(r.name || 'Player', 20)}`, callback_data: 'u_' + r.id }]), [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] });
    }
    if (data === 'a_rfs') { state.delete(from); const m = await referralMenu(store, cfg); return ed(m.text, m.kb); }
    if (data === 'rfs_jr') {
      const R = game.refCfg((await settings(store, cfg)).bonus);
      state.set(from, { step: 'rfs_jr' });
      return ed(`🎁 <b>Join rewards</b>\n\nNow: <code>${R.coins.join(' ')}</code>\n\nSend <b>3 numbers</b> (gold for Level 1, Level 2, Level 3), separated by spaces. 0 = nothing. Biggest: ${n0(game.REF_COINS_MAX)}\n<code>200 0 0</code>`, cancelKb('a_rfs'));
    }
    if (data === 'rfs_cm') {
      const R = game.refCfg((await settings(store, cfg)).bonus);
      state.set(from, { step: 'rfs_cm' });
      return ed(`💰 <b>Commission %</b>\n\nNow: <code>${R.pct.join(' ')}</code>\n\nSend <b>3 numbers</b> (% for Level 1, Level 2, Level 3), separated by spaces. 0 = off. Biggest: ${game.REF_PCT_MAX}. You can use a point, like 2.5\n<code>5 2 1</code>`, cancelKb('a_rfs'));
    }
    if (data === 'rfs_pd') {
      const R = game.refCfg((await settings(store, cfg)).bonus);
      state.set(from, { step: 'rfs_pd' });
      return ed(`🌊 <b>$POND commission</b>\n\nNow: <code>${R.pond}%</code>\n\nSend <b>one number</b> from 0 to ${game.REF_PCT_MAX}. 0 = off.\n<code>2</code>`, cancelKb('a_rfs'));
    }
    if (data === 'rfs_rs') { await bonusSave(store, (b) => { delete b.ref; }); const m = await referralMenu(store, cfg); return ed('✅ Referral settings are back to the defaults.\n\n' + m.text, m.kb); }
    // --- fish limits ---
    if (data === 'a_pnd') { state.delete(from); const m = await pondMenu(store, cfg); return ed(m.text, m.kb); }
    if (data === 'pn_rs') { await bonusSave(store, (b) => { delete b.pond; delete b.pondH; }); const m = await pondMenu(store, cfg); return ed('✅ Default rewards again.\n\n' + m.text, m.kb); }
    if (data.startsWith('pn_')) {
      const id = data.slice(3);
      if (!Object.prototype.hasOwnProperty.call(game.PONDS, id)) return;
      state.set(from, { step: 'pn_set', id });
      return ed(`💧 <b>${game.FISH[id].n}</b>\n\nSend the $POND one fish makes (1 to ${game.POND_RW_MAX}).\nTo change the time too, add the hours after a space (1 to ${game.POND_H_MAX}).\n\nExamples:\n<code>40</code> → 40 $POND, same time\n<code>40 2</code> → 40 $POND every 2 hours`, cancelKb('a_pnd'));
    }
    if (data === 'a_fb') { state.delete(from); const m = await feedBuyMenu(store, cfg); return ed(m.text, m.kb); }
    if (data === 'fbrs') { await bonusSave(store, (b) => { delete b.feedBuy; }); const m = await feedBuyMenu(store, cfg); return ed('✅ All feeds: 10 per day again.\n\n' + m.text, m.kb); }
    if (data.startsWith('fb_')) {
      const id = data.slice(3);
      if (!Object.prototype.hasOwnProperty.call(game.FEED, id)) return;
      state.set(from, { step: 'fb_set', id });
      return ed(`🛒 <b>${game.FEED[id].n}</b>\n\nSend how many a player can buy per day (0 to ${game.FEED_BUY_LIMIT_MAX}):`, cancelKb('a_fb'));
    }
    if (data === 'a_fl') { state.delete(from); const m = await fishMenu(store, cfg); return ed(m.text, m.kb); }
    if (data === 'fl_rs') { await bonusSave(store, (b) => { delete b.fish; }); const m = await fishMenu(store, cfg); return ed('✅ All limits are 3 again.\n\n' + m.text, m.kb); }
    if (data.startsWith('fl_')) {
      const id = data.slice(3);
      if (!Object.prototype.hasOwnProperty.call(game.FISH, id)) return;
      state.set(from, { step: 'fl_set', id });
      return ed(`🐠 <b>${game.FISH[id].n}</b>\n\nSend how many a player can own (0 to ${game.FISH_LIMIT_MAX}):`, cancelKb('a_fl'));
    }
    // --- free feed ads ---
    if (data === 'ad_fd') { state.delete(from); const m = await feedAdsMenu(store, cfg); return ed(m.text, m.kb); }
    if (data.startsWith('ad_fd_')) {
      const id = data.slice(6);
      if (!FD_IDS().includes(id)) return;
      state.delete(from);
      const m = await feedAdPage(store, cfg, id);
      return ed(m.text, m.kb);
    }
    if (data.startsWith('ad_fm_')) {
      const id = data.slice(6);
      if (!FD_IDS().includes(id)) return;
      state.set(from, { step: 'ad_fmax', id });
      return ed(`✏️ <b>${game.FEED[id].n}</b>\n\nSend how many free feeds a player can get from ads per day (1 to ${game.AD_MAX_LIMIT}):`, cancelKb('ad_fd_' + id));
    }
    if (data.startsWith('ad_fo_')) {
      const id = data.slice(6);
      if (!FD_IDS().includes(id)) return;
      const on = game.feedAd(id, (await settings(store, cfg)).bonus).on;
      await bonusSave(store, (b) => { if (!b.feedAds || typeof b.feedAds !== 'object') b.feedAds = {}; b.feedAds[id] = { ...(b.feedAds[id] || {}), on: !on }; });
      const m = await feedAdPage(store, cfg, id);
      return ed(m.text, m.kb);
    }
    // --- ads settings ---
    if (data === 'a_ad') { state.delete(from); const m = await adsMenu(store, cfg); return ed(m.text, m.kb); }
    if (data.startsWith('ad_t_')) {
      const id = data.slice(5);
      if (!isAdId(id)) return;
      state.delete(from);
      const m = await adsTask(store, cfg, id);
      return ed(m.text, m.kb);
    }
    if (data.startsWith('ad_r_') || data.startsWith('ad_m_')) {
      const id = data.slice(5);
      if (!isAdId(id)) return;
      const isRew = data.startsWith('ad_r_');
      state.set(from, { step: isRew ? 'ad_rew' : 'ad_max', id });
      return ed(isRew ? `✏️ <b>${AD_NAMES[id][1]}</b>\n\nSend the new reward in gold (1 to 100000):` : `✏️ <b>${AD_NAMES[id][1]}</b>\n\nSend how many times a player can watch it per day (1 to ${game.AD_MAX_LIMIT}):`, AD_BACK(id));
    }
    if (data.startsWith('ad_o_')) {
      const id = data.slice(5);
      if (!isAdId(id)) return;
      const on = game.adsCfg((await settings(store, cfg)).bonus)[id].on;
      await adSave(store, (a) => { a.tasks[id] = { ...(a.tasks[id] || {}), on: !on }; });
      const m = await adsTask(store, cfg, id);
      return ed(m.text, m.kb);
    }
    if (data === 'ad_ip') { state.delete(from); const m = await adsPond(store, cfg); return ed(m.text, m.kb); }
    if (data === 'ad_po') {
      const on = game.adsUi((await settings(store, cfg)).bonus).pond.on;
      await adSave(store, (a) => { a.int.pond = { ...(a.int.pond || {}), on: !on }; });
      const m = await adsPond(store, cfg);
      return ed(m.text, m.kb);
    }
    if (data === 'ad_pf' || data === 'ad_pe') {
      const first = data === 'ad_pf';
      state.set(from, { step: first ? 'ad_first' : 'ad_every' });
      return ed(first ? '✏️ <b>Pond popup: first ad</b>\n\nSend the seconds to wait on the Pond page before the first ad (5 to 600):' : '✏️ <b>Pond popup: repeat</b>\n\nSend the seconds between two ads (15 to 3600):', cancelKb('ad_ip'));
    }
    if (data === 'ad_rs') return ed('♻️ <b>Reset all ad rewards, limits, switches and popup timings to the defaults?</b>', { inline_keyboard: [[{ text: '✅ Yes, reset', callback_data: 'ad_rsgo' }], [{ text: '◀️ Cancel', callback_data: 'a_ad' }]] });
    if (data === 'ad_rsgo') {
      const c = await store.getCfg();
      const b = c.bonus && typeof c.bonus === 'object' ? JSON.parse(JSON.stringify(c.bonus)) : {};
      delete b.ads;
      delete b.feedAds;
      await store.setCfg({ bonus: b });
      const m = await adsMenu(store, cfg);
      return ed('✅ Reset to defaults.\n\n' + m.text, m.kb);
    }
    if (data.startsWith('tkr_')) { // change the reward of a custom task
      const t = await store.taskGet(data.slice(4));
      if (!t) return ed('Task not found.', { inline_keyboard: [[{ text: '◀️ Tasks', callback_data: 'a_tk' }]] });
      state.set(from, { step: 'tkrew', id: t._id, cat: t.cat });
      return ed(`✏️ <b>${esc(t.title)}</b>\n\nNow: <b>${n0(t.reward)}</b> gold\nSend the new reward in gold (1 to 100,000):`, cancelKb('a_tkl:' + t.cat + ':0'));
    }

    // --- database health ---
    if (data === 'a_trf' || data === 'trf_onoff') {
      state.delete(from);
      if (data === 'trf_onoff') await bonusSave(store, (b) => { b.traffy = Object.assign({}, b.traffy, { on: !traffy.settingsOf(b).on }); });
      const m = await traffyMenu(store, cfg);
      return ed(m.text, m.kb);
    }
    if (data === 'trf_rw' || data === 'trf_dl') {
      state.set(from, { step: data });
      return ed(data === 'trf_rw' ? 'Send the <b>gold</b> a player gets for one TRAFFY task (1 to 100000).' : 'Send how many TRAFFY tasks one player can do <b>per day</b> (1 to 200).', cancelKb('a_trf'));
    }
    if (data === 'a_dbh' || data === 'dbh_fix') {
      const kb = (r) => ({ inline_keyboard: [...(r && r.needFix ? [[{ text: '🔧 Fix indexes', callback_data: 'dbh_fix' }]] : []), [{ text: '🔄 Refresh', callback_data: 'a_dbh' }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] });
      if (!store.db) return ed('🗄 Database health needs the real MongoDB.');
      if (data === 'dbh_fix') {
        await ed('🔧 Repairing indexes…');
        const out = await dbh.repairIndexes(store);
        return ed(`🔧 <b>Index repair</b>\n\n${out.join('\n')}\n\n<i>MongoDB deletes old data within a few minutes after this. Tap Refresh later.</i>`, kb(null));
      }
      await ed('🗄 Checking the database…');
      const r = await dbh.healthReport(store, now);
      return ed(r.text, kb(r));
    }

    // --- promo codes ---
    if (data === 'a_pr') { state.delete(from); const m = await promoMenu(store, now); return ed(m.text, m.kb); }
    if (data === 'pr_new') {
      state.delete(from);
      return ed('🎟 <b>Make new promo codes</b>\n\nWhat should the codes give?\n<i>One kind only: gold OR $POND, never both.</i>', { inline_keyboard: [[{ text: '🪙 Gold', callback_data: 'pr_t_gold' }, { text: '🌊 $POND', callback_data: 'pr_t_pond' }], [{ text: '◀️ Cancel', callback_data: 'a_pr' }]] });
    }
    if (data === 'pr_t_gold' || data === 'pr_t_pond') {
      const kind = data === 'pr_t_pond' ? 'pond' : 'gold';
      state.set(from, { step: 'pr_new', kind });
      return ed(`🎟 <b>New ${kind === 'pond' ? '$POND' : 'gold'} codes</b>\n\nSend these lines:\n1️⃣ ${pUnit(kind)} each player gets\n2️⃣ how many players can use each code\n3️⃣ valid for how many hours, 1 to 24 (default 24). The code is deleted when the time is over\n4️⃣ how many codes to make, 1 to 5 (default 2)\n\nExample:\n<code>${kind === 'pond' ? '300' : '500'}\n500\n24\n2</code>\n\nThe bot makes the numbers itself and posts them in the promo channel only.`, cancelKb('a_pr'));
    }
    if (data.startsWith('pr_del_')) {
      const code = data.slice(7);
      if (/^[A-Z0-9]{1,32}$/.test(code)) await bonusSave(store, (b) => { if (b.promos && typeof b.promos === 'object') delete b.promos[code]; });
      const m = await promoMenu(store, now);
      return ed('🗑 Deleted.\n\n' + m.text, m.kb);
    }
    // --- broadcast ---
    if (data.startsWith('a_du:')) { state.delete(from); const m = await dailyUsers(store, Math.max(0, Number(data.slice(5)) || 0), now); return ed(m.text, m.kb); }
    if (data === 'bc_today') { state.set(from, { step: 'bc', today: true }); return ed("📢 Type the <b>message</b> for the players who opened the game <b>today</b> (HTML allowed):", cancelKb()); }
    if (data.startsWith('dm_') && data !== 'dm_go') {
      const uid = Number(data.slice(3));
      state.set(from, { step: 'dm', uid });
      return ed(`✉️ Type the <b>message</b> for player <code>${uid}</code>:\n\n<i>It arrives from the game bot. The player cannot answer you through the bot.</i>`, cancelKb('u_' + uid));
    }
    if (data === 'dm_go') {
      const s = state.get(from);
      if (!s || s.step !== 'dm_ok') return ed('Nothing to send.');
      state.delete(from);
      const r = await tg.send(s.uid, `💬 <b>Pond Master</b>\n\n${s.text}`);
      const p = await userPanel(store, s.uid, now);
      return ed((r && r.ok ? '✅ Message sent.' : '❌ Not sent: the player blocked the bot or never started it.') + '\n\n' + p.text, p.kb);
    }
    if (data === 'a_bc') { state.set(from, { step: 'bc' }); return ed('📢 Type the <b>message</b> for all players (HTML allowed):', cancelKb()); }
    if (data === 'bc_go') {
      const s = state.get(from);
      if (!s || s.step !== 'bc_ok') return ed('Nothing to send.');
      state.delete(from);
      await ed('📢 Sending…');
      let sent = 0, failed = 0, skip = 0;
      for (;;) {
        const ids2 = s.today ? (await store.activeSince(bdStart(now), skip, 200)).map((u) => u.id) : await store.userIds(200, skip);
        if (!ids2.length) break;
        skip += ids2.length;
        for (const id of ids2) { const r = await tg.send(id, `📢 <b>Pond Master</b>\n\n${s.text}`); if (r && r.ok) sent++; else failed++; await new Promise((x) => setTimeout(x, 50)); }
      }
      return sn(`✅ Done. Sent: <b>${sent}</b> · Failed: <b>${failed}</b>`, MENU);
    }
    return;
  }

  // ===== text messages =====
  const msg = update.message;
  if (!msg || !msg.from) return;
  const from = String(msg.from.id);
  const chatId = msg.chat.id;
  if (!msg.text) { // the only non-text message we use: a photo for a task logo
    const ls = isAdmin(from) ? state.get(from) : null;
    if (ls && ls.step === 'tklogo' && Array.isArray(msg.photo) && msg.photo.length) return saveLogoPhoto(store, ls, from, chatId, msg.photo);
    return;
  }
  const text = msg.text.trim();

  if (text.startsWith('/start')) {
    if (isAdmin(from)) { state.delete(from); return tg.send(chatId, TITLE + '\n\nWelcome back, Admin!', { reply_markup: MENU }); }
    return tg.send(chatId, `🐟 <b>Welcome to Pond Master!</b>\n\nBuy fish, feed them and earn <b>$POND</b>.\n💸 Withdraw real Gram (100,000 $POND = 1 Gram)\n\n👇 Tap below to play!`, {
      reply_markup: { inline_keyboard: [[{ text: '🚀 Play Pond Master', web_app: { url: cfg.gameUrl } }]] },
    });
  }
  if (!isAdmin(from)) return;
  const s = state.get(from);
  if (!s) return tg.send(chatId, TITLE, { reply_markup: MENU });

  if (s.step === 'ev_val' || s.step === 'ev_del') return evText({ store, s, text, from, chatId, now });

  if (s.step === 'tkpost') {
    const r = tasks.parsePostTask(s.act, text, Date.now());
    if (r.error) return tg.send(chatId, '❌ ' + esc(r.error) + '\n\nTry again, or tap Cancel.', { reply_markup: cancelKb('a_tk') });
    const c = await tg.botIsAdmin(r.task.ch);
    if (!c.ok) return tg.send(chatId, `❌ The bot is not an admin of ${esc(r.task.ch)}. Add it as admin, then send the message again.`, { reply_markup: cancelKb('a_tk') });
    state.delete(from);
    await store.taskInsert(r.task);
    const t = r.task;
    return tg.send(chatId, `✅ <b>Channel task added</b> (Tasks → Daily)\n\n${tasks.POST_ACTS[t.act].e} <b>${esc(t.title)}</b>\n${esc(t.link)}\n🪙 ${n0(t.reward)} gold · limit ${t.max || 'none'} · ${t.until ? Math.round((t.until - t.at) / 86400000) + ' day(s)' : 'no end date'}`, { reply_markup: { inline_keyboard: [[{ text: '🖼 Add logo', callback_data: 'tkl_' + t._id }], [{ text: '📣 Add another', callback_data: 'tkp' }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] } });
  }
  if (s.step === 'tknew') {
    const r = tasks.parseNewTask(s.cat, text);
    if (r.error) return tg.send(chatId, '❌ ' + esc(r.error) + '\n\nTry again, or tap Cancel.', { reply_markup: cancelKb('a_tk') });
    if (r.task.vt === 'api') {
      const c = await tg.botIsAdmin(r.task.ch);
      if (!c.ok) return tg.send(chatId, `❌ The bot is not an admin of ${esc(r.task.ch)} (${c.error}). Add it as admin, then send the message again.`, { reply_markup: cancelKb('a_tk') });
    }
    state.delete(from);
    await store.taskInsert(r.task);
    const t = r.task;
    return tg.send(chatId, `✅ <b>Task added</b> to ${CAT_UI[t.cat][0]} ${CAT_UI[t.cat][1]}\n\n<b>${esc(t.title)}</b>\n${t.vt === 'api' ? esc(t.ch) + ' (join check)' : esc(t.link)}\n🪙 ${n0(t.reward)} gold · limit ${t.max || 'none'} · wait ${t.wait}s · ${t.rep}`, { reply_markup: { inline_keyboard: [[{ text: '🖼 Add logo', callback_data: 'tkl_' + t._id }], [{ text: '📋 Tasks', callback_data: 'a_tk' }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] } });
  }
  if (s.step === 'pn_set') {
    const parts = text.trim().replace(/,/g, '').split(/\s+/);
    const v = Number(parts[0]);
    const h = parts.length > 1 ? Number(parts[1]) : null;
    const good = parts.length <= 2 && Number.isInteger(v) && v >= 1 && v <= game.POND_RW_MAX && (h === null || (Number.isInteger(h) && h >= 1 && h <= game.POND_H_MAX));
    if (!good) return tg.send(chatId, `❌ Send like <code>40</code> or <code>40 2</code>, or tap Cancel.`, { reply_markup: cancelKb('a_pnd') });
    state.delete(from);
    await bonusSave(store, (b) => {
      if (!b.pond || typeof b.pond !== 'object') b.pond = {};
      b.pond[s.id] = v;
      if (h !== null) { if (!b.pondH || typeof b.pondH !== 'object') b.pondH = {}; b.pondH[s.id] = h; }
    });
    const m = await pondMenu(store, cfg);
    return tg.send(chatId, '✅ Saved. Rounds already running keep the old numbers. Players see it after reopening the game.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'fb_set') {
    const v = Number(text.replace(/[, ]/g, ''));
    if (!(Number.isInteger(v) && v >= 0 && v <= game.FEED_BUY_LIMIT_MAX)) return tg.send(chatId, `❌ Send a whole number from 0 to ${game.FEED_BUY_LIMIT_MAX}, or tap Cancel.`, { reply_markup: cancelKb('a_fb') });
    state.delete(from);
    await bonusSave(store, (b) => { if (!b.feedBuy || typeof b.feedBuy !== 'object') b.feedBuy = {}; b.feedBuy[s.id] = v; });
    const m = await feedBuyMenu(store, cfg);
    return tg.send(chatId, '✅ Saved. Players see it after reopening the game.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'fl_set') {
    const v = Number(text.replace(/[, ]/g, ''));
    if (!(Number.isInteger(v) && v >= 0 && v <= game.FISH_LIMIT_MAX)) return tg.send(chatId, `❌ Send a whole number from 0 to ${game.FISH_LIMIT_MAX}, or tap Cancel.`, { reply_markup: cancelKb('a_fl') });
    state.delete(from);
    await bonusSave(store, (b) => { if (!b.fish || typeof b.fish !== 'object') b.fish = {}; if (!b.fish.limits || typeof b.fish.limits !== 'object') b.fish.limits = {}; b.fish.limits[s.id] = v; });
    const m = await fishMenu(store, cfg);
    return tg.send(chatId, '✅ Saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'ad_fmax') {
    const v = Number(text.replace(/[, ]/g, ''));
    if (!game.okLimit(v)) return tg.send(chatId, `❌ Send a whole number from 1 to ${game.AD_MAX_LIMIT}, or tap Cancel.`, { reply_markup: cancelKb('ad_fd_' + s.id) });
    state.delete(from);
    await bonusSave(store, (b) => { if (!b.feedAds || typeof b.feedAds !== 'object') b.feedAds = {}; b.feedAds[s.id] = { ...(b.feedAds[s.id] || {}), max: v }; });
    const m = await feedAdPage(store, cfg, s.id);
    return tg.send(chatId, '✅ Saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'ad_rew' || s.step === 'ad_max') {
    const v = Number(text.replace(/[, ]/g, ''));
    const rew = s.step === 'ad_rew';
    if (rew ? !(Number.isInteger(v) && v >= 1 && v <= 100000) : !game.okLimit(v)) return tg.send(chatId, `❌ Send a whole number from 1 to ${rew ? '100,000' : game.AD_MAX_LIMIT}, or tap Cancel.`, { reply_markup: AD_BACK(s.id) });
    state.delete(from);
    await adSave(store, (a) => { a.tasks[s.id] = { ...(a.tasks[s.id] || {}), [rew ? 'reward' : 'max']: v }; });
    const m = await adsTask(store, cfg, s.id);
    return tg.send(chatId, '✅ Saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'ad_first' || s.step === 'ad_every') {
    const v = Number(text.replace(/[, ]/g, ''));
    const first = s.step === 'ad_first';
    const lo = first ? 5 : 15, hi = first ? 600 : 3600;
    if (!(Number.isInteger(v) && v >= lo && v <= hi)) return tg.send(chatId, `❌ Send a whole number of seconds from ${lo} to ${hi}, or tap Cancel.`, { reply_markup: cancelKb('ad_ip') });
    state.delete(from);
    await adSave(store, (a) => { a.int.pond = { ...(a.int.pond || {}), [first ? 'first' : 'every']: v }; });
    const m = await adsPond(store, cfg);
    return tg.send(chatId, '✅ Saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'rfs_jr' || s.step === 'rfs_cm') {
    const jr = s.step === 'rfs_jr';
    const v = text.split(/[\s,;]+/).filter(Boolean).map(Number);
    const max = jr ? game.REF_COINS_MAX : game.REF_PCT_MAX;
    if (v.length !== 3 || !v.every((x) => Number.isFinite(x) && x >= 0 && x <= max && (!jr || Number.isInteger(x)))) {
      return tg.send(chatId, `❌ Send exactly <b>3</b> numbers from 0 to ${n0(max)}${jr ? ' (whole numbers)' : ''}, like:\n<code>${jr ? '200 0 0' : '5 2 1'}</code>\n\nTry again, or tap Cancel.`, { reply_markup: cancelKb('a_rfs') });
    }
    state.delete(from);
    await bonusSave(store, (b) => { if (!b.ref || typeof b.ref !== 'object') b.ref = {}; b.ref[jr ? 'coins' : 'pct'] = v.map((x) => (jr ? x : Math.round(x * 100) / 100)); });
    const m = await referralMenu(store, cfg);
    return tg.send(chatId, '✅ Saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'trf_rw' || s.step === 'trf_dl') {
    const v = Number(text.trim());
    const max = s.step === 'trf_rw' ? 100000 : 200;
    if (!Number.isInteger(v) || v < 1 || v > max) return tg.send(chatId, `❌ Send a whole number from 1 to ${max}.`, { reply_markup: cancelKb('a_trf') });
    state.delete(from);
    await bonusSave(store, (b) => { b.traffy = Object.assign({}, b.traffy, { [s.step === 'trf_rw' ? 'reward' : 'daily']: v }); });
    const m = await traffyMenu(store, cfg);
    return tg.send(chatId, '✅ Saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'rfs_pd') {
    const v = Number(text.trim());
    if (!text.trim() || !Number.isFinite(v) || v < 0 || v > game.REF_PCT_MAX) return tg.send(chatId, `❌ Send one number from 0 to ${game.REF_PCT_MAX}, like <code>2</code>`, { reply_markup: cancelKb('a_rfs') });
    state.delete(from);
    await bonusSave(store, (b) => { if (!b.ref || typeof b.ref !== 'object') b.ref = {}; b.ref.pond = Math.round(v * 100) / 100; });
    const m = await referralMenu(store, cfg);
    return tg.send(chatId, '✅ Saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'bn_login') {
    const v = text.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (v.length !== 7 || !v.every(okGold)) return tg.send(chatId, `❌ Send exactly <b>7</b> whole numbers from 1 to ${n0(game.BONUS_MAX)}, like:\n<code>10 20 30 40 50 75 100</code>\n\nTry again, or tap Cancel.`, { reply_markup: cancelKb('a_bn') });
    state.delete(from);
    await bnSave(store, (b) => { b.daily = v; });
    const m = await bonusMenu(store, cfg);
    return tg.send(chatId, '✅ Daily login rewards saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'bn_rew') {
    const v = Number(text.replace(/[, ]/g, ''));
    if (!okGold(v)) return tg.send(chatId, `❌ Send a whole number from 1 to ${n0(game.BONUS_MAX)}, or tap Cancel.`, { reply_markup: BN_BACK(s.id) });
    state.delete(from);
    await bnSave(store, (b) => { b.tasks[s.id] = { ...(b.tasks[s.id] || {}), reward: v }; });
    const m = await bonusTask(store, cfg, s.id);
    return tg.send(chatId, '✅ Reward saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'bn_link') {
    let link = '';
    if (text.toLowerCase() !== 'default') {
      const n = text.startsWith('@') || /t\.me\/[A-Za-z0-9_]+\/?$/i.test(text) ? tasks.channelName(text) : null;
      link = n ? 'https://t.me/' + n : /^https?:\/\/[^\s<>"']{4,300}$/i.test(text) ? text : '';
      if (!link) return tg.send(chatId, '❌ Send @channel, a t.me link or a full https:// link, or tap Cancel.', { reply_markup: BN_BACK('news') });
    }
    state.delete(from);
    await bnSave(store, (b) => { b.tasks.news = { ...(b.tasks.news || {}), link }; });
    const m = await bonusTask(store, cfg, 'news');
    return tg.send(chatId, '✅ Link saved.\n\n' + m.text, { reply_markup: m.kb });
  }
  if (s.step === 'tklogo') {
    const back = { inline_keyboard: [[{ text: '◀️ Tasks', callback_data: 'a_tkl:' + s.cat + ':0' }]] };
    if (/^(remove|delete|none)$/i.test(text)) {
      state.delete(from);
      await store.taskSet(s.id, { logo: null });
      return tg.send(chatId, '✅ Logo removed.', { reply_markup: back });
    }
    const logo = tasks.cleanLogo(text);
    if (!logo || logo.startsWith('data:')) return tg.send(chatId, '❌ Send a <b>photo</b>, or a picture link that starts with https://, or the word <code>remove</code>. Or tap Cancel.', { reply_markup: cancelKb('a_tkl:' + s.cat + ':0') });
    state.delete(from);
    await store.taskSet(s.id, { logo });
    return tg.send(chatId, '✅ Logo saved. Players see it on the Tasks page.', { reply_markup: back });
  }
  if (s.step === 'tkrew') {
    const v = Number(text.replace(/[, ]/g, ''));
    if (!okGold(v)) return tg.send(chatId, `❌ Send a whole number from 1 to ${n0(game.BONUS_MAX)}, or tap Cancel.`, { reply_markup: cancelKb('a_tkl:' + s.cat + ':0') });
    state.delete(from);
    await store.taskSet(s.id, { reward: v });
    const l = await tasksList(store, s.cat, 0);
    return tg.send(chatId, '✅ Reward saved.\n\n' + l.text, { reply_markup: l.kb });
  }
  if (s.step === 'gv') {
    const u = await store.findUser(text);
    state.delete(from);
    if (!u) return tg.send(chatId, '❌ No player found for "' + esc(text.slice(0, 40)) + '".', { reply_markup: MENU });
    return tg.send(chatId, `🎁 <b>Giveaway</b> → <b>${esc(u.name || 'Player')}</b>${u.username ? ' @' + esc(u.username) : ''}\nID: <code>${u._id}</code>\n🪙 ${n0(u.coins || 0)} gold · 🌊 ${n0(u.pnd || 0)} $POND\n\nWhat do you want to give?`, { reply_markup: { inline_keyboard: [[{ text: '🪙 Give Gold', callback_data: 'give_g_' + u._id }, { text: '🌊 Give $POND', callback_data: 'give_p_' + u._id }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] } });
  }
  if (s.step === 'user') {
    const u = await store.findUser(text);
    state.delete(from);
    if (!u) return tg.send(chatId, '❌ No player found for "' + esc(text.slice(0, 40)) + '".', { reply_markup: MENU });
    const p = await userPanel(store, u._id, now);
    return tg.send(chatId, p.text, { reply_markup: p.kb });
  }
  if (s.step === 'give') {
    const amt = Number(text.replace(/[, ]/g, ''));
    if (!Number.isInteger(amt) || amt === 0) return tg.send(chatId, '❌ Send a whole number (like 500 or -200), or tap Cancel.', { reply_markup: cancelKb('u_' + s.uid) });
    state.delete(from);
    try {
      await mutate(store, s.uid, (d) => { game.adminGive(d, s.cur, amt, now); return ''; }, now);
    } catch (e) { return tg.send(chatId, '❌ ' + esc(e.message), { reply_markup: cancelKb('u_' + s.uid) }); }
    if (amt > 0) tell(s.uid, `🎉 <b>Giveaway!</b> 🎉\n\n🎁 You received <b>${n0(amt)} ${s.cur === 'gold' ? 'gold' : '$POND'}</b>\nOpen the game and enjoy! 🐟`);
    const p = await userPanel(store, s.uid, now);
    return tg.send(chatId, `✅ ${amt > 0 ? 'Gave' : 'Took'} <b>${n0(Math.abs(amt))} ${s.cur === 'gold' ? 'gold' : '$POND'}</b>.\n\n` + p.text, { reply_markup: p.kb });
  }
  if (s.step === 'pr_new') {
    const kind = s.kind === 'pond' ? 'pond' : 'gold';
    const nums = text.split('\n').map((x) => x.trim()).filter(Boolean).map((x) => Number(x.replace(/[, ]/g, '')));
    const amt = nums[0], max = nums[1], hours = nums[2] === undefined ? 24 : nums[2], count = nums[3] === undefined ? 2 : nums[3];
    const again = (m) => tg.send(chatId, '❌ ' + m + '\n\nSend it again, or tap Cancel.', { reply_markup: cancelKb('a_pr') });
    const top = kind === 'pond' ? game.PROMO_POND_MAX : game.BONUS_MAX;
    if (!Number.isInteger(amt) || amt < 1 || amt > top) return again(`Line 1: ${pUnit(kind)} must be a whole number from 1 to ${n0(top)}.`);
    if (!Number.isInteger(max) || max < 1 || max > 1000000) return again('Line 2: players per code must be a whole number from 1 to 1,000,000.');
    if (!Number.isInteger(hours) || hours < 1 || hours > 24) return again('Line 3: hours must be a whole number from 1 to 24.');
    if (!Number.isInteger(count) || count < 1 || count > 5) return again('Line 4: number of codes must be from 1 to 5.');
    // old finished codes (expired more than 2 days ago) are cleaned up first so the list never fills up
    const c0 = await store.getCfg();
    const left = Object.keys(game.promoTable(c0.bonus)).filter((k) => { const x = game.promoTable(c0.bonus)[k], e = Number(x.exp); return !((e > 0 && e < now - 86400000) || (Number(x.at) > 0 && Number(x.at) < now - 7 * 86400000)); });
    if (left.length + count > game.PROMO_ADMIN_MAX) return again(`You already have ${left.length} codes (limit ${game.PROMO_ADMIN_MAX}). Delete some old ones first.`);
    state.delete(from);
    const codes = [];
    await bonusSave(store, (b) => {
      if (!b.promos || typeof b.promos !== 'object') b.promos = {};
      for (const k of Object.keys(b.promos)) { const e = Number(b.promos[k].exp), at = Number(b.promos[k].at); if ((e > 0 && e < now - 86400000) || (at > 0 && at < now - 7 * 86400000)) delete b.promos[k]; }
      while (codes.length < count) {
        const code = String(crypto.randomInt(100000, 1000000)); // 6 digits
        if (Object.prototype.hasOwnProperty.call(b.promos, code) || codes.includes(code)) continue;
        codes.push(code);
        b.promos[code] = { kind, amt, max, used: 0, at: now, exp: now + hours * 3600000 };
      }
    });
    const ch = await announcePromo(ctx, chatId, codes, kind, amt, max, hours);
    return tg.send(chatId, `✅ <b>Promo codes created</b>\n\n${codes.map((c) => `<code>${c}</code>`).join('\n')}\n\n${kind === 'pond' ? '🌊' : '💰'} ${n0(amt)} ${pUnit(kind)} each · 👥 ${n0(max)} players per code · ⏰ ${hours} h\n📣 Channel: ${ch}\n🔕 Not sent to players (channel only).`, { reply_markup: { inline_keyboard: [[{ text: '🎟 Promo Codes', callback_data: 'a_pr' }], [{ text: '◀️ Back to Menu', callback_data: 'a_menu' }]] } });
  }
  if (s.step === 'dm') {
    state.set(from, { step: 'dm_ok', uid: s.uid, text: cut(text, 3500) });
    return tg.send(chatId, `✉️ <b>Preview</b> (to <code>${s.uid}</code>)\n\n${cut(text, 3500)}`, { reply_markup: { inline_keyboard: [[{ text: '✅ Send now', callback_data: 'dm_go' }], [{ text: '◀️ Cancel', callback_data: 'u_' + s.uid }]] } });
  }
  if (s.step === 'bc') {
    state.set(from, { step: 'bc_ok', today: !!s.today, text: cut(text, 3500) });
    return tg.send(chatId, `📢 <b>Preview</b>\n\n${text.slice(0, 3500)}\n\nSend to <b>${s.today ? "today's players" : 'all players'}</b>?`, { reply_markup: { inline_keyboard: [[{ text: '✅ Send now', callback_data: 'bc_go' }], [{ text: '◀️ Cancel', callback_data: 'a_menu' }]] } });
  }
  return tg.send(chatId, TITLE, { reply_markup: MENU });
}

// the message the admins get the moment a player asks for a withdrawal: all details + the Approve / Reject buttons
async function wdNotice(store, row, now) {
  return wdCard(store, row, now, { fresh: true });
}

module.exports = { handleUpdate, fmtBD, state, wdNotice };

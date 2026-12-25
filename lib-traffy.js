// FILE PATH: /lib-traffy.js  (put directly in the main page of the server repo, no folder)
// Sponsor tasks from TRAFFY (https://api.traffy.ai/publisher/docs). The key is TRAFFY_API_KEY in .env, it never reaches the player.
// Flow: the app asks for tasks -> we remember their assignment ids on the player -> "Check" asks TRAFFY ->
// gold is paid only for "completed" (and not rewarded=false), once per assignment.
'use strict';

const game = require('./lib-game');
const { mutate } = require('./lib-store');

const BASE = 'https://api.traffy.ai/publisher';
const DEF = { reward: 25, daily: 20 }; // gold per finished task, tasks per player per day (admin changes them in the bot)
const LIFE_MS = 15 * 60 * 1000; // TRAFFY: an assignment lasts 15 minutes
const GRACE_MS = 5 * 60 * 1000;
const MAX_KEEP = 20;

const ge = (code, msg) => new game.GameError(code, msg);

function settingsOf(bonus) {
  const t = bonus && bonus.traffy && typeof bonus.traffy === 'object' ? bonus.traffy : {};
  const ok = (v, max) => Number.isInteger(v) && v >= 1 && v <= max;
  return { on: t.on !== false, reward: ok(t.reward, 100000) ? t.reward : DEF.reward, daily: ok(t.daily, 200) ? t.daily : DEF.daily };
}

async function call(cfg, path, body, fetchFn) {
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 12000);
  try {
    const r = await (fetchFn || fetch)(BASE + path, {
      method: body ? 'POST' : 'GET',
      signal: ctl.signal,
      headers: Object.assign({ accept: 'application/json', 'x-publisher-api-key': cfg.traffyKey }, body ? { 'content-type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try { json = await r.json(); } catch (e) { /* not json */ }
    if (r.status !== 200) console.error(JSON.stringify({ level: 'warn', msg: `traffy ${path}: http ${r.status}` }));
    return { status: r.status, json };
  } catch (e) {
    console.error(JSON.stringify({ level: 'warn', msg: `traffy ${path}: ${String(e && e.message).slice(0, 80)}` }));
    return { status: 0, json: null };
  } finally {
    clearTimeout(to);
  }
}

function endOf(v, now) {
  const n = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v);
  return Number.isFinite(n) && n > now && n < now + 3600000 ? n : now + LIFE_MS;
}

// body.action: 'offers' | 'check'
async function handle(ctx, body, bonus, fetchFn) {
  const S = settingsOf(bonus);
  if (!ctx.cfg.traffyKey || !S.on) return { status: 'off' };
  const u = ctx.user;
  if (u.banned) throw ge('banned', 'Account blocked');
  if (u.locked) throw ge('locked', 'Your account is under review. Contact support.');
  const today = game.dayOf(ctx.now);
  const used = (d) => (d.trf && d.trf.day === today ? d.trf.n || 0 : 0);
  const meta = (d) => ({ reward: S.reward, limit: S.daily, used: used(d) });
  const action = body.action;
  if (action !== 'offers' && action !== 'check') throw ge('bad_request', 'Unknown action');

  let fast = false;
  const st = await mutate(ctx.store, ctx.uid, (d) => {
    d.trf = d.trf && typeof d.trf === 'object' ? d.trf : {};
    const k = action === 'check' ? 'chk' : 'ask';
    if (d.trf[k] && ctx.now - d.trf[k] < 3000) { fast = true; return ''; }
    d.trf[k] = ctx.now;
    d.trf.a = (Array.isArray(d.trf.a) ? d.trf.a : []).filter((x) => x.exp + GRACE_MS > ctx.now);
    return '';
  }, ctx.now);
  if (fast) return { status: 'too_fast', ...meta(st.doc) };
  if (used(st.doc) >= S.daily) return { status: 'limit', ...meta(st.doc) };

  if (action === 'offers') {
    const req = { telegram_id: ctx.uid, limit: Math.min(10, S.daily - used(st.doc)) };
    if (u.name) req.first_name = String(u.name).slice(0, 64);
    if (u.username) req.username = u.username;
    if (ctx.lang) req.language_code = ctx.lang;
    const r = await call(ctx.cfg, '/tasks', req, fetchFn);
    if (r.status !== 200 || !r.json || !Array.isArray(r.json.tasks)) return { status: 'unavailable', ...meta(st.doc) };
    const offers = r.json.tasks
      .filter((t) => t && t.assignment_id !== undefined && /^https:\/\//i.test(String(t.target_link || '')))
      .slice(0, 10)
      .map((t) => ({ id: String(t.assignment_id).slice(0, 80), title: String(t.title || '').slice(0, 60), btn: String(t.button_text || '').slice(0, 30), link: String(t.target_link).slice(0, 300), exp: endOf(t.expires_at, ctx.now) }));
    if (!offers.length) return { status: 'none', ...meta(st.doc) };
    const saved = await mutate(ctx.store, ctx.uid, (d) => {
      const ids = new Set(offers.map((o) => o.id));
      const old = (d.trf.a || []).filter((x) => !ids.has(x.id));
      d.trf.a = offers.map((o) => ({ id: o.id, exp: o.exp })).concat(old).slice(0, MAX_KEEP);
      return '';
    }, ctx.now);
    return { status: 'offers', offers: offers.map((o) => ({ title: o.title, btn: o.btn, link: o.link })), ...meta(saved.doc) };
  }

  const ids = (st.doc.trf.a || []).map((x) => x.id);
  if (!ids.length) return { status: 'expired', ...meta(st.doc) };
  const r = await call(ctx.cfg, '/tasks/check', { telegram_id: ctx.uid, assignment_ids: ids }, fetchFn);
  if (r.status !== 200 || !r.json || !Array.isArray(r.json.results)) return { status: 'unavailable', ...meta(st.doc) };
  const results = r.json.results.map((x, i) => Object.assign({}, x, { id: String(x && x.assignment_id !== undefined ? x.assignment_id : ids[i]) }));

  let reward = 0;
  let noPay = 0;
  const res = await mutate(ctx.store, ctx.uid, (d) => {
    reward = 0;
    noPay = 0;
    if (d.trf.day !== today) { d.trf.day = today; d.trf.n = 0; }
    for (const x of results) {
      const i = (d.trf.a || []).findIndex((a) => a.id === x.id);
      if (i < 0) continue; // already counted
      if (x.status === 'rejected') { d.trf.a.splice(i, 1); continue; }
      if (x.status !== 'completed') continue;
      d.trf.a.splice(i, 1);
      // joined without TRAFFY's link / counted before / cancelled: TRAFFY pays nothing, so no gold
      if (x.rewarded === false || x.reason === 'already_completed' || x.payout_status === 'cancelled') { noPay += 1; continue; }
      if (d.trf.n >= S.daily) continue;
      d.trf.n += 1;
      reward += S.reward;
      require('./lib-event').bump(d, 'offer', 1, ctx.now);
    }
    if (reward) game.gain(d, reward, 'Task reward', ctx.now);
    return '';
  }, ctx.now);
  const status = reward ? 'paid' : noPay ? 'not_rewarded' : 'not_completed';
  return { status, reward, doc: res.doc, ...meta(res.doc) };
}

module.exports = { handle, settingsOf, call, DEF };

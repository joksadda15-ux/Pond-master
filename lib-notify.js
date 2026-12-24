'use strict';
// Player notifications: pond ready, 3 daily reminders, new tasks
const tg = require('./lib-tg');
const tasks = require('./lib-tasks');
const { mutate } = require('./lib-store');

const HOURS = [6, 12, 16]; // UTC = 12:00, 18:00, 22:00 Bangladesh
const DAILY = ['🌅 Your fish are hungry! Feed them and grow your pond.', '🎁 Daily tasks are waiting. Complete them and earn gold.', '🌙 Before you sleep: collect your pond and claim today\'s rewards.'];

function start(store, cfg) {
  tg.init(cfg.botToken);
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      const now = Date.now();
      const d = new Date(now);
      const st = (await store.getCfg()).ntf || {};
      const slot = HOURS.indexOf(d.getUTCHours());
      const key = d.toISOString().slice(0, 10) + ':' + slot;
      const daily = slot >= 0 && st.daily !== key ? DAILY[slot] : null;
      const ids = [];
      const rows = [];
      for (const c of tasks.CATS) for (const t of await store.tasksActive(c, 100)) rows.push(t);
      for (const t of rows) ids.push(String(t.id || t._id));
      const added = st.tasks ? rows.filter((t) => !st.tasks.includes(String(t.id || t._id))) : [];
      const sponsor = added.filter((t) => t.usr); // tasks bought by players: their own message
      const fresh = added.some((t) => !t.usr);
      // saved before sending, so a restart never sends the same message twice
      await store.setCfg({ ntf: { daily: daily ? key : st.daily || '', tasks: ids } });
      const extra = cfg.gameUrl ? { reply_markup: { inline_keyboard: [[{ text: '🐟 Open Pond Master', web_app: { url: cfg.gameUrl } }]] } } : {};
      const send = async (uid, text) => {
        await tg.send(uid, text, extra);
        await new Promise((r) => setTimeout(r, 60));
      };
      for (let skip = 0; ; skip += 200) {
        const users = await store.userIds(200, skip);
        for (const uid of users) {
          const u = await store.get(uid);
          if (!u || u.banned) continue;
          let ready = 0;
          for (const f of Object.values(u.ponds || {})) if (f.rw > 0 && f.until <= now && f.until > (u.ntfPond || 0)) ready = Math.max(ready, f.until);
          if (ready) {
            await mutate(store, uid, (x) => { x.ntfPond = ready; return ''; }, now);
            await send(uid, '🌊 <b>Your pond is ready!</b>\nCollect your $POND now.');
          }
          if (daily) await send(uid, daily);
          if (fresh) await send(uid, '🆕 <b>New task added!</b>\nOpen the game and earn gold.');
          // the buyer of the task is not told about his own task
          if (sponsor.some((t) => Number(t.by) !== Number(uid))) await send(uid, '⭐ <b>New Sponsor task!</b>\nComplete the sponsor task and get <b>' + tasks.USER_TASK_REWARD + ' gold</b>.\n👉 Tasks → Sponsor');
        }
        if (users.length < 200) break;
      }
    } catch (e) {
      console.error(JSON.stringify({ level: 'warn', msg: 'notify failed: ' + String(e && e.message).slice(0, 120) }));
    }
    busy = false;
  };
  setInterval(run, 5 * 60 * 1000).unref();
}

module.exports = { start };

// FILE PATH: /lib-tg.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// Small Telegram Bot API helper (used by the admin panel and to message players).
// "tgApi" can be replaced in tests (setTransport) so no real message is ever sent while testing.

let token = '';
let transport = null;

function init(botToken) {
  token = botToken || '';
}
function setTransport(fn) {
  transport = fn;
}

async function tgApi(method, body) {
  if (transport) return transport(method, body);
  if (!token) return { ok: false, description: 'BOT_TOKEN missing' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // a name cut in the middle of an emoji leaves half a character; Telegram refuses the whole message for that
      body: JSON.stringify(body, (k, v) => (typeof v === 'string' && v.toWellFormed ? v.toWellFormed() : v)),
      signal: ctrl.signal,
    });
    return await res.json();
  } catch (e) {
    return { ok: false, description: String(e && e.message).slice(0, 100) };
  } finally {
    clearTimeout(timer);
  }
}

// download a file that was sent to the bot (a photo). Returns a Buffer, or null if it is missing / too big / Telegram is slow.
async function downloadFile(fileId, maxBytes) {
  const info = await tgApi('getFile', { file_id: fileId });
  if (!info || !info.ok || !info.result || !info.result.file_path) return null;
  if (transport) return transport('download', { path: info.result.file_path, mime: mimeOf(info.result.file_path) });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch('https://api.telegram.org/file/bot' + token + '/' + info.result.file_path, { signal: ctrl.signal });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (maxBytes && buf.length > maxBytes) return null;
    return { buf, mime: mimeOf(info.result.file_path) };
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
const mimeOf = (path) => (/\.png$/i.test(path) ? 'image/png' : /\.webp$/i.test(path) ? 'image/webp' : 'image/jpeg');

const esc = (v) => String(v == null ? '' : v).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const send = (chatId, text, extra) => tgApi('sendMessage', Object.assign({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }, extra || {}));
const edit = (chatId, msgId, text, extra) =>
  tgApi('editMessageText', Object.assign({ chat_id: chatId, message_id: msgId, text, parse_mode: 'HTML', disable_web_page_preview: true }, extra || {}));
const answer = (id, text) => tgApi('answerCallbackQuery', { callback_query_id: id, text: text || '' });

// is this Telegram user a member of the channel / group?  (needs the bot to be admin there)
async function isMember(userId, chat) {
  const r = await tgApi('getChatMember', { chat_id: chat, user_id: Number(userId) });
  if (!r || !r.ok || !r.result) return false;
  const st = r.result.status;
  return st === 'member' || st === 'administrator' || st === 'creator' || (st === 'restricted' && r.result.is_member === true);
}
// does this user boost the channel right now?  (needs the bot to be admin there)
async function hasBoost(userId, chat) {
  const r = await tgApi('getUserChatBoosts', { chat_id: chat, user_id: Number(userId) });
  return !!(r && r.ok && r.result && Array.isArray(r.result.boosts) && r.result.boosts.length);
}
// is the bot an admin of that channel / group?  -> { ok:true, title } | { ok:false, error }
let botId = 0;
async function botIsAdmin(chat) {
  if (!botId) {
    const me = await tgApi('getMe', {});
    if (!me || !me.ok) return { ok: false, error: 'server_error' };
    botId = me.result.id;
  }
  const r = await tgApi('getChatMember', { chat_id: chat, user_id: botId });
  if (!r || !r.ok || !r.result) return { ok: false, error: 'channel_not_found' };
  if (r.result.status !== 'administrator' && r.result.status !== 'creator') return { ok: false, error: 'bot_not_admin' };
  const c = await tgApi('getChat', { chat_id: chat });
  return { ok: true, title: (c && c.ok && c.result && c.result.title) || '' };
}

module.exports = { init, setTransport, tgApi, send, edit, answer, esc, isMember, hasBoost, botIsAdmin, downloadFile };

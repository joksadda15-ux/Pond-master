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
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    return await res.json();
  } catch (e) {
    return { ok: false, description: String(e && e.message).slice(0, 100) };
  } finally {
    clearTimeout(timer);
  }
}

const esc = (v) => String(v == null ? '' : v).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const send = (chatId, text, extra) => tgApi('sendMessage', Object.assign({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }, extra || {}));
const edit = (chatId, msgId, text, extra) =>
  tgApi('editMessageText', Object.assign({ chat_id: chatId, message_id: msgId, text, parse_mode: 'HTML', disable_web_page_preview: true }, extra || {}));
const answer = (id, text) => tgApi('answerCallbackQuery', { callback_query_id: id, text: text || '' });

module.exports = { init, setTransport, tgApi, send, edit, answer, esc };

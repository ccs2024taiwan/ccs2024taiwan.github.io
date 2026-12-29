/**
 * 管理台的 LINE 端點（POST /line/webhook）
 *
 * 一個 LINE 官方帳號只能設一個 Webhook，所以實際的收件順序是：
 *   LINE → line-server（存訊息與圖片）→ 這裡（管理台的指令）→ 小幫手（關鍵字回應）
 * 這裡只處理自己認得的兩個指令；認得就自己回覆並回報 handled: true，
 * line-server 看到 handled 就不會再往小幫手送，replyToken 才不會被用兩次。
 *
 * 指令：
 *   「我是 B11001」　把這個 LINE 使用者綁到那位會員（寫進 member.line_id）
 *   「簽到」　　　　 在目前開放的那一場替他簽到（registration.attend）
 *
 * 每一則訊息都會：
 *   ・記進 LINE_DB（line-db 資料庫）的 line_messages
 *   ・在主資料庫寫一筆「跟進紀錄」（touch），類型 LINE
 *
 * 金鑰：LINE_CHANNEL_SECRET（驗簽章）、LINE_CHANNEL_ACCESS_TOKEN（回覆）都是 Worker secret。
 */

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };
const okJson = (data) => new Response(JSON.stringify({ ok: true, ...data }), { headers: JSON_HEADERS });

// 回給對方的話。設定庫（「設定與文案」）有同名的就用那一份，沒有就用這裡的預設值。
// 要改字不用動程式：管理台「設定與文案」搜尋「LINE.」就看得到。
const NL = String.fromCharCode(10);
const TEXTS = {
  'LINE.綁定成功': '{{姓名}} 你好，已經把這個 LINE 帳號跟會員編號 {{會員編號}} 綁在一起了。' + NL + NL +
    '以後在這裡就可以：' + NL +
    '・活動現場傳「簽到」直接報到，不用排隊簽名' + NL +
    '・未來會有更多會員專屬服務陸續開通（查會籍到期日、繳費提醒、課程報名…），都在這個對話視窗裡完成' + NL + NL +
    '有任何問題，直接傳訊息給我們就可以。',
  'LINE.綁定找不到': '找不到會員編號 {{會員編號}}。請確認大小寫與數字（例如 B11001），或直接傳訊息問我們。',
  'LINE.簽到成功': '✅ {{姓名}} 簽到成功' + NL + '{{活動}}' + NL + '{{時間}}{{環節}}',
  'LINE.簽到未綁定': '還不知道你是誰。請先傳「我是 你的會員編號」，例如：我是 B11001',
  'LINE.簽到沒場次': '{{姓名}} 你好，目前沒有開放簽到的場次。',
  'LINE.簽到沒報名': '{{姓名}} 你好，你沒有報名「{{活動}}」。要現場報名請找工作人員，他們可以幫你加進名單。',
  'LINE.簽到重複': '{{姓名}} 你好，你已經簽到過了（{{時間}}），不用再簽一次。',
};
// 把 {{變數}} 換成值；沒帶到的變數留白，不會印出 {{...}}
function fill(text, vars) {
  return String(text || '').replace(/\{\{([^}]+)\}\}/g, (m, k) => {
    const v = (vars || {})[String(k).trim()];
    return v == null ? '' : String(v);
  });
}

// 設定庫裡的文案（「文案：LINE.綁定成功」這種鍵）。
// 不快取：Worker 的 env 會跨請求共用，快取了就要等很久才吃得到剛改好的文案；
// 一則訊息頂多查一兩次，這點成本換「改完立刻生效」很划算。
async function textOf(env, key, vars) {
  let custom = '';
  try {
    const row = await env.DB.prepare('SELECT value FROM settings WHERE "key" = ?').bind('文案：' + key).first();
    custom = row ? String(row.value || '').trim() : '';
  } catch (err) {
    console.error('讀文案失敗：' + (err && err.message ? err.message : err));
  }
  return fill(custom || TEXTS[key] || '', vars);
}
// 「我是 B11001」「我是b11001」「我是 B11001 謝謝」都認得
const BIND_RE = /^\s*我是\s*([A-Za-z]{1,2}\d{3,6})\b/;
const SIGNIN_WORDS = ['簽到', '報到', '我到了'];

export async function lineWebhook(request, env, ctx) {
  const secret = env.LINE_CHANNEL_SECRET;
  if (!secret) return new Response(JSON.stringify({ ok: false, error: 'no_secret' }), { status: 500, headers: JSON_HEADERS });

  const body = await request.text();
  if (!(await signatureOk(secret, body, request.headers.get('x-line-signature') || ''))) {
    return new Response('invalid signature', { status: 401 });
  }

  let payload;
  try { payload = JSON.parse(body); } catch { payload = {}; }
  const events = Array.isArray(payload.events) ? payload.events : [];

  let handled = false;
  for (const event of events) {
    try {
      if (await handleEvent(event, env)) handled = true;
    } catch (err) {
      console.error('LINE 事件處理失敗：' + (err && err.stack ? err.stack : err));
    }
  }
  // handled＝這一包有指令被我處理掉（而且已經回覆），前面那一關就不要再轉給小幫手
  return okJson({ handled: handled });
}

// 簽章：Channel secret 對 body 做 HMAC-SHA256 再 Base64
async function signatureOk(secret, body, signature) {
  if (!signature) return false;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  const bytes = new Uint8Array(mac);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const mine = btoa(binary);
  const a = new TextEncoder().encode(mine);
  const b = new TextEncoder().encode(signature);
  if (a.byteLength !== b.byteLength) return false;
  return crypto.subtle.timingSafeEqual ? crypto.subtle.timingSafeEqual(a, b) : mine === signature;
}

async function handleEvent(event, env) {
  if (!event || event.type !== 'message' || !event.message) return false;
  const message = event.message;
  const userId = (event.source || {}).userId || '';
  const text = message.type === 'text' ? String(message.text || '').trim() : '';
  const now = new Date();

  await logMessage(env, message, userId, text, now);

  // 認得的指令才回覆、才算 handled
  let reply = '';
  let who = null;
  if (text) {
    const bind = BIND_RE.exec(text);
    if (bind) {
      const done = await bindMember(env, userId, bind[1]);
      reply = done.message;
      who = done.member;
    } else if (SIGNIN_WORDS.some((w) => text === w || text.startsWith(w))) {
      const done = await signIn(env, userId);
      reply = done.message;
      who = done.member;
    }
  }

  await addTouch(env, { userId: userId, member: who, text: text || ('（' + message.type + '）'), reply: reply, at: now });

  if (!reply) return false;
  if (event.replyToken) await lineReply(env, event.replyToken, reply);
  return true;
}

// ── 指令①：我是 B11001 ──────────────────────────────────
async function bindMember(env, userId, memberId) {
  if (!userId) return { message: '讀不到你的 LINE 帳號，請稍後再試一次。', member: null };
  const want = String(memberId || '').trim().toUpperCase();
  const found = await findMember(env, want);
  if (!found) return { message: await textOf(env, 'LINE.綁定找不到', { 會員編號: want }), member: null };

  const data = found.data;
  const already = String(data.line_id || '').trim();
  if (already && already !== userId) {
    // 已經綁過別的 LINE：覆蓋掉（多半是換手機），但在跟進紀錄留痕
    console.log('會員 ' + want + ' 的 LINE 綁定由 ' + already + ' 換成 ' + userId);
  }
  data.line_id = userId;
  await env.DB.prepare('UPDATE record SET data = ?, updated_at = ?, updated_by = ? WHERE object_id = ? AND id = ?')
    .bind(JSON.stringify(data), new Date().toISOString(), 'LINE 綁定', 'member', found.id).run();

  const name = String(data.name || data.person_name || data.group_name || '').trim();
  return {
    message: await textOf(env, 'LINE.綁定成功', { 姓名: name, 會員編號: want }),
    member: { id: found.id, memberId: want, name: name },
  };
}

async function findMember(env, memberId) {
  const rows = await env.DB.prepare(
    "SELECT id, data FROM record WHERE object_id = 'member' AND deleted_at IS NULL AND UPPER(json_extract(data, '$.id')) = ? LIMIT 1"
  ).bind(memberId).all();
  const row = (rows.results || [])[0];
  if (!row) return null;
  let data;
  try { data = JSON.parse(row.data) || {}; } catch { data = {}; }
  return { id: row.id, data: data };
}

async function memberByLine(env, userId) {
  if (!userId) return null;
  const rows = await env.DB.prepare(
    "SELECT id, data FROM record WHERE object_id = 'member' AND deleted_at IS NULL AND json_extract(data, '$.line_id') = ? LIMIT 1"
  ).bind(userId).all();
  const row = (rows.results || [])[0];
  if (!row) return null;
  let data;
  try { data = JSON.parse(row.data) || {}; } catch { data = {}; }
  return { id: row.id, data: data, memberId: String(data.id || '').trim(), name: String(data.name || data.person_name || '').trim() };
}

// ── 指令②：簽到 ─────────────────────────────────────────
async function signIn(env, userId) {
  const me = await memberByLine(env, userId);
  if (!me) {
    return { message: await textOf(env, 'LINE.簽到未綁定', {}), member: null };
  }
  const event = await openEvent(env);
  if (!event) {
    return { message: await textOf(env, 'LINE.簽到沒場次', { 姓名: me.name }), member: me };
  }

  const reg = await findRegistration(env, event.id, me.memberId, me.name);
  const at = taipeiNow();
  if (!reg) {
    return { message: await textOf(env, 'LINE.簽到沒報名', { 姓名: me.name, 活動: event.title }), member: me };
  }
  if (String(reg.data.attend || '').trim() === '出席') {
    return { message: await textOf(env, 'LINE.簽到重複', { 姓名: me.name, 時間: String(reg.data.attend_at || '') }), member: me };
  }
  reg.data.attend = '出席';
  reg.data.attend_at = at;
  await env.DB.prepare('UPDATE record SET data = ?, updated_at = ?, updated_by = ? WHERE object_id = ? AND id = ?')
    .bind(JSON.stringify(reg.data), new Date().toISOString(), 'LINE 簽到', 'registration', reg.id).run();

  return {
    message: await textOf(env, 'LINE.簽到成功', {
      姓名: me.name, 活動: event.title, 時間: at,
      環節: reg.data.session ? NL + '環節：' + reg.data.session : '',
    }),
    member: me,
  };
}

// 目前開放簽到的那一場：今天的優先，其次是最近一場「開放／額滿」的
async function openEvent(env) {
  const rows = await env.DB.prepare(
    "SELECT id, data FROM record WHERE object_id = 'event' AND deleted_at IS NULL AND status IN ('開放', '額滿')"
  ).all();
  const today = taipeiNow().slice(0, 10);
  const list = (rows.results || []).map((r) => {
    let data;
    try { data = JSON.parse(r.data) || {}; } catch { data = {}; }
    return { id: String(data.id || r.id), title: String(data.title || ''), date: String(data.date || '').slice(0, 10) };
  });
  return list.filter((x) => x.date === today)[0]
    || list.filter((x) => x.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0]
    || list[0] || null;
}

// 這一場裡找他的報名：先用會員編號，再退而用姓名
async function findRegistration(env, eventId, memberId, name) {
  const rows = await env.DB.prepare(
    "SELECT id, data FROM record WHERE object_id = 'registration' AND deleted_at IS NULL AND json_extract(data, '$.event_id') = ?"
  ).bind(eventId).all();
  const list = (rows.results || []).map((r) => {
    let data;
    try { data = JSON.parse(r.data) || {}; } catch { data = {}; }
    return { id: r.id, data: data };
  }).filter((x) => String(x.data.status || '').trim() !== '取消');
  const byId = memberId ? list.filter((x) => String(x.data.member_id || '').trim().toUpperCase() === memberId.toUpperCase())[0] : null;
  if (byId) return byId;
  return name ? list.filter((x) => String(x.data.name || '').trim() === name)[0] || null : null;
}

// ── 紀錄 ─────────────────────────────────────────────────
// 訊息進 line-db；跟進紀錄進主資料庫（跟會員、潛在會員同一個地方才查得到）
async function logMessage(env, message, userId, text, now) {
  if (!env.LINE_DB) return;
  try {
    await env.LINE_DB.prepare(
      `INSERT OR IGNORE INTO line_messages
         (message_id, user_id, type, text, media_key, media_type, media_size, created_at)
       VALUES (?, ?, ?, ?, NULL, NULL, NULL, ?)`
    ).bind(String(message.id || ''), userId, String(message.type || ''), text, now.toISOString()).run();
  } catch (err) {
    console.error('寫 line_messages 失敗：' + (err && err.message ? err.message : err));
  }
}

async function addTouch(env, info) {
  const id = 'TCH' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  const now = info.at || new Date();
  const data = {
    date: taipeiNow().slice(0, 10),
    kind: 'LINE',
    member_id: info.member ? info.member.memberId : '',
    who: info.member ? info.member.name : '',
    line_id: info.userId || '',
    summary: String(info.text || '').slice(0, 200),
    reply: String(info.reply || '').slice(0, 200),
  };
  try {
    await env.DB.prepare(
      `INSERT INTO record (id, object_id, data, status, title, created_at, created_by, updated_at, updated_by)
       VALUES (?, 'touch', ?, 'LINE', ?, ?, 'LINE', ?, 'LINE')`
    ).bind(id, JSON.stringify(data), (data.who || data.line_id || 'LINE').slice(0, 120),
      now.toISOString(), now.toISOString()).run();
  } catch (err) {
    console.error('寫跟進紀錄失敗：' + (err && err.message ? err.message : err));
  }
}

// ── 回覆 ─────────────────────────────────────────────────
async function lineReply(env, replyToken, text) {
  // 兩種名字都認：line-server 那邊叫 LINE_CHANNEL_TOKEN，這裡叫 LINE_CHANNEL_ACCESS_TOKEN，很容易貼錯
  const token = env.LINE_CHANNEL_ACCESS_TOKEN || env.LINE_CHANNEL_TOKEN;
  if (!token) { console.error('LINE_CHANNEL_ACCESS_TOKEN 還沒設定，回不了話'); return; }
  const base = env.LINE_API_BASE || 'https://api.line.me';
  const res = await fetch(base + '/v2/bot/message/reply', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ replyToken: replyToken, messages: [{ type: 'text', text: String(text).slice(0, 4900) }] }),
  });
  if (!res.ok) console.error('LINE 回覆失敗 ' + res.status + '：' + (await res.text()).slice(0, 200));
}

// 台北時間的「yyyy-MM-dd HH:mm」
function taipeiNow() {
  const d = new Date(Date.now() + 8 * 3600000);
  const p = (n) => ('0' + n).slice(-2);
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) +
    ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
}

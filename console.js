/**
 * 寓委聯管理台。
 *
 * 這支程式不認識「會員」「訂單」是什麼：畫面上有哪些項目、每個項目有哪些欄位，
 * 全部是向 /api/meta 問來的（設定庫）。要讓管理台多管一種資料，是改 worker/meta.mjs，不是改這裡。
 *
 * 登入沿用官網那一套（會員編號＋手機末三碼 → Apps Script 發通行證），
 * 之後拿同一張通行證去問 D1，由「設定」工作表的〈管理員會員編號〉決定是不是秘書處。
 */

const API_URL = 'https://script.google.com/macros/s/AKfycbxigcc2shJfw4vbTUrbdPv-qwj6EWj-BWc076FtN6YJxhhx78l6lcJ7yMKwaXWet1NbXA/exec';
const DB_URL = 'https://ccs.ccs2024taiwan.workers.dev';
const KEY = 'ccs-console';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const icon = (name) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', '#i-' + (name || 'rows'));
  svg.append(use);
  return svg;
};
const fmtDate = (v) => (v ? String(v).replace('T', ' ').slice(0, 16) : '');
// 各種寫法的日期 → 毫秒（排序用）。認得 2026-12-11、2026/12/11 下午 3:05、ISO、民國年；
// 真的看不懂就回 null，交給呼叫端決定要排在最前面還是最後面。
function timeOf(value) {
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value.getTime();
  const text = String(value == null ? '' : value).trim();
  if (!text) return null;
  const m = /^(\d{2,4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(上午|下午)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(text);
  if (m) {
    let year = Number(m[1]);
    if (year < 1000) year += 1911; // 民國年
    let hour = Number(m[5] || 0);
    if (m[4] === '下午' && hour < 12) hour += 12;
    if (m[4] === '上午' && hour === 12) hour = 0;
    const d = new Date(year, Number(m[2]) - 1, Number(m[3]), hour, Number(m[6] || 0), Number(m[7] || 0));
    return isNaN(d.getTime()) ? null : d.getTime();
  }
  const d = new Date(text);
  return isNaN(d.getTime()) ? null : d.getTime();
}
// 對話框裡的換行（直接寫跳脫字元在這個專案的工具鏈會被改掉，統一用這個）
const nlText = String.fromCharCode(10);

// 訂單清單的尾巴：還沒付款又放很久的有幾筆（提醒信是 3 天、7 天各一次，所以用 14 天當「拖很久」）
const OVERDUE_DAYS = 14;
function overdueNote(objectId, rows) {
  if (objectId !== 'order') return '';
  const line = Date.now() - OVERDUE_DAYS * 86400000;
  const old = (rows || []).filter((r) => {
    const d = r.data || {};
    if (!/^(待付款|已回報匯款)$/.test(String(d.status || '').trim())) return false;
    const at = Date.parse(String(d.created || '').replace(' ', 'T'));
    return at && at < line;
  });
  return old.length ? '　·　超過 ' + OVERDUE_DAYS + ' 天沒付款 ' + old.length + ' 筆' : '';
}
// 今天與現在（照本機時間，不要用 toISOString：台灣早上八點前會變成前一天）
const today10 = (d) => { const x = d || new Date(); const p = (n) => ('0' + n).slice(-2); return x.getFullYear() + '-' + p(x.getMonth() + 1) + '-' + p(x.getDate()); };
const now16 = (d) => { const x = d || new Date(); const p = (n) => ('0' + n).slice(-2); return today10(x) + ' ' + p(x.getHours()) + ':' + p(x.getMinutes()); };

const session = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } },
  set(v) { localStorage.setItem(KEY, JSON.stringify(v)); },
  clear() { localStorage.removeItem(KEY); },
};

const db = async (path, body) => {
  const s = session.get();
  const headers = { 'content-type': 'application/json' };
  if (s && s.token) headers.authorization = 'Bearer ' + s.token;
  try {
    const res = await fetch(DB_URL + '/api/' + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
    const out = await res.json();
    if (out && out.ok === false && !out.status) out.status = res.status;
    return out;
  } catch (err) {
    return { ok: false, error: 'network', message: '連不上官網資料庫（' + String(err && err.message ? err.message : err).slice(0, 60) + '）' };
  }
};

// 列印：只印指定的那一塊（標題用 .print-head 另外給，畫面上看不到、只有列印時出現）
// 不標的話會把整個管理台（左欄、按鈕、分頁）都印出來。
function printArea(node, title, subtitle) {
  if (!node) return window.print();
  const head = el('div', 'print-head');
  if (title && title.nodeType === 1) head.append(title); // 傳元素進來＝自己排版的抬頭
  else {
    head.append(el('b', '', title || ''));
    if (subtitle) head.append(el('span', '', subtitle));
  }
  node.prepend(head);
  node.classList.add('print-target');
  document.body.classList.add('printing');
  const done = () => {
    document.body.classList.remove('printing');
    node.classList.remove('print-target');
    head.remove();
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  // 等抬頭的圖載好再印，不然 Logo 會印成空白
  const imgs = Array.from(node.querySelectorAll('img'));
  Promise.all(imgs.map((img) => ((img.complete && img.naturalWidth) ? Promise.resolve()
    : new Promise((go) => { img.addEventListener('load', go, { once: true }); img.addEventListener('error', go, { once: true }); setTimeout(go, 2500); })))).then(() => {
    window.print();
    setTimeout(done, 1000); // 有些瀏覽器不會丟 afterprint
  });
}

// 協會抬頭：列印用（照「會員講座 報名簽到單」那份 Word 的版頭）
function orgLetterhead(title) {
  const box = el('div', 'letterhead');
  const logo = el('img');
  logo.src = 'assets/logo-horizontal.png';
  logo.alt = '全國公寓大廈管理委員聯誼會';
  box.append(logo);
  if (title) box.append(el('b', 'sheet-title', title));
  return box;
}

// 讀不到資料時給一句看得懂的話：是沒權限、憑證過期，還是連線問題
const readFail = (what, r) => {
  const code = (r && (r.error || '')) || '';
  if (code === 'forbidden' || code === 'unauthorized' || (r && (r.status === 401 || r.status === 403))) {
    return '讀不到' + what + '：目前這個帳號沒有權限，或登入已經過期。請按右上角登出再登入一次。';
  }
  if (code === 'object_not_found') return '讀不到' + what + '：設定庫裡還沒有這一種資料。請到試算表按「同步 → 更新設定庫」。';
  if (code === 'network') return (r && r.message) || '連不上官網資料庫，請檢查網路後重新整理。';
  return '讀不到' + what + '：' + (code || (r && r.message) || '未知原因');
};

// 把錯誤訊息放進畫面，並補一句「資料庫看到的身分」：
// 秘書長應該是 admin；如果顯示 member 或 guest，就是登入過期或〈管理員會員編號〉設錯了。
const showReadFail = (box, what, r) => {
  const p = el('p', 'err', readFail(what, r));
  box.append(p);
  db('me').then((me) => {
    if (!me || !me.ok) return;
    const who = (me.role || '未知') + (me.name ? '／' + me.name : '') + (me.id ? '（' + me.id + '）' : '');
    p.textContent += '　資料庫看到的身分：' + who + (me.role === 'admin' ? '' : '（秘書長應該是 admin）');
  });
  return p;
};

const appsScript = async (payload) => {
  // 與官網 script.js 相同：用 text/plain 送，才不會觸發 Apps Script 擋掉的預檢請求
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
  });
  return res.json();
};

// ── 登入 ────────────────────────────────────────────────
const errors = {
  invalid_credentials: '會員編號或手機末三碼不對。',
  locked: '連續輸入錯誤太多次，請稍後再試。',
  suspended: '你的會籍目前停權中，無法使用管理台。',
};

$('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const btn = $('loginBtn');
  const err = $('loginErr');
  err.textContent = '';
  btn.disabled = true;
  btn.textContent = '登入中…';
  let step = '準備送出';
  try {
    step = '連線到 Apps Script';
    const result = await appsScript({ action: 'login', memberId: $('mid').value.trim(), phone: $('mpw').value.trim() });
    step = '檢查登入結果';
    if (!result || typeof result !== 'object') throw new Error('後端回傳的不是預期的格式');
    if (!result.ok) throw new Error(errors[result.error] || ('登入失敗（' + (result.error || '沒有錯誤代碼') + '）'));
    if (!result.token) throw new Error('後端沒有給通行證，請通知管理員');
    session.set({ token: result.token, member: result.member });
    step = '向官網資料庫確認身分';
    const me = await db('me');
    if (!me || !me.ok) { session.clear(); throw new Error('官網資料庫沒有回應身分：' + ((me && (me.message || me.error)) || '未知原因')); }
    if (!mayEnter(me)) {
      session.clear();
      throw new Error('你目前的身分是「' + roleName(me.role) + '」，還沒有行政中心的權限。要進來有三種方式：加入〈管理員會員編號〉（什麼都能改）、加入〈理監事會員編號〉（只看財務），或是請秘書長到「系統 → 權限」給你某一種資料的權限。');
    }
    step = '載入管理台';
    await start(me);
  } catch (e) {
    const detail = e && e.message ? e.message : String(e);
    err.textContent = detail.indexOf('登入') === 0 || detail.indexOf('你目前') === 0 ? detail : '在「' + step + '」這一步出錯：' + detail;
    console.error('[管理台] 登入失敗，步驟：' + step, e);
  } finally {
    btn.disabled = false;
    btn.textContent = '登入';
  }
});
$('logout').addEventListener('click', () => { session.clear(); location.reload(); });

// ── 啟動 ────────────────────────────────────────────────
let META = null;
let STATS = null;
let ME = null;
let current = null;

// 身分的中文名字，講給人聽
function roleName(role) {
  return { admin: '秘書長', staff: '秘書處', board: '理監事', volunteer: '志工', member: '會員', guest: '訪客' }[role] || role;
}

// 進得了行政中心嗎：秘書長、秘書處、理監事，或拿到個別授權的志工
function mayEnter(me) {
  if (!me) return false;
  if (me.role === 'admin' || me.role === 'staff' || me.role === 'board') return true;
  return Boolean(me.permits && Object.keys(me.permits).length);
}

// 這一種資料我改不改得動：要有權限，而且正本已經在 D1（還在試算表的要回試算表改）
function canEdit(obj) {
  if (!obj || !ME) return false;
  const here = !obj.source || obj.source === 'd1';
  return here && Array.isArray(ME.canWrite) && ME.canWrite.indexOf(obj.id) !== -1;
}

// 刪除永遠只有秘書長
function canDelete(obj) {
  return canEdit(obj) && ME && ME.role === 'admin';
}
let PENDING_COUNT = null;

async function start(me) {
  navWire(); // 手機的選單開關
  fitWire(); // 清單表頭固定在最上面
  searchWire(); // 上面那個搜尋框交給每一頁自己登記
  ME = me;
  const [meta, stats, pending] = await Promise.all([db('meta'), db('stats'), db('pending').catch(() => null)]);
  META = meta;
  STATS = stats;
  PENDING_COUNT = pending && pending.ok ? pending.rows.length : null;
  if (!META || !META.ok) throw new Error('讀不到設定庫：' + ((META && (META.message || META.error)) || '未知原因'));
  $('gate').hidden = true;
  $('app').hidden = false;
  window.scrollTo(0, 0);
  const s = session.get();
  const name = (s && s.member && s.member.name) || me.name || me.id || '';
  $('whoName').textContent = name + '　·　' + roleName(me.role);
  $('whoInitial').textContent = name.slice(0, 1) || '·';
  $('dbInfo').textContent = '官網資料庫　' + (STATS.ok ? STATS.totalRecords + ' 筆' : '讀取失敗');
  buildNav();
  go(location.hash.slice(1) || 'dash');
}

function showError(message) {
  $('main').replaceChildren(el('p', 'err', message));
}

// 左欄完全由設定庫的選單決定（meta_menu 的 area=admin）。主項目一行；有子項目的會收起來，點一下展開。
// 子項目不會另外佔一行 —— 像「工作進度」是點開某個任務之後才出現的段落，不是左欄項目。
let OPEN_GROUP = null;
// 手機：左欄平常收起來，按上面那顆選單鈕滑出來；點了任何一個項目就收回去
function navOpen(on) {
  const side = $('side');
  const scrim = $('navScrim');
  const btn = $('navToggle');
  if (!side) return;
  const wide = window.matchMedia('(min-width:981px)').matches;
  const show = Boolean(on) && !wide;
  side.classList.toggle('open', show);
  if (scrim) scrim.hidden = !show;
  if (btn) btn.setAttribute('aria-expanded', show ? 'true' : 'false');
}

// 清單的表頭要黏在最上面：表格自己是捲動區，高度就照它在畫面上的實際位置算到視窗底部。
// （原本寫死「視窗高度 - 230px」，上面的說明、分頁、篩選一多就不夠，整頁跟著捲，表頭就被捲掉了。）
function fitTables() {
  if (document.body.classList.contains('printing')) return;
  const main = $('main');
  if (!main) return;
  main.querySelectorAll('.tw').forEach((tw) => {
    if (!tw.querySelector('thead')) return;
    if (tw.closest('.drawer')) return;        // 抽屜裡的小表格不限高
    if (tw.closest('.sign-sheet')) return;    // 簽到表要整張印出來
    // 表格的高度上限＝從它所在的位置算到視窗底部。
    // 捲動之後表格的上緣會跑到工作區上面去，這時候要改用工作區的上緣來算，
    // 不然算出來的高度會愈捲愈大、表格超出畫面，整頁跟著捲，表頭就被捲掉了（2026-12-18 修）。
    const top = Math.max(tw.getBoundingClientRect().top, main.getBoundingClientRect().top);
    const space = window.innerHeight - top - 16;
    tw.style.maxHeight = Math.max(220, Math.round(space)) + 'px';
  });
}

// 畫面一換就重算一次（每個頁面都適用，不用一頁一頁改）
let fitTimer = null;
function fitTablesSoon() {
  if (fitTimer) cancelAnimationFrame(fitTimer);
  fitTimer = requestAnimationFrame(() => { fitTimer = null; fitTables(); });
}
function fitWire() {
  const main = $('main');
  if (!main) return;
  new MutationObserver(fitTablesSoon).observe(main, { childList: true, subtree: true });
  window.addEventListener('resize', fitTablesSoon);
  main.addEventListener('scroll', fitTablesSoon, { passive: true });
}

function navWire() {
  const btn = $('navToggle');
  const scrim = $('navScrim');
  if (btn) btn.addEventListener('click', () => navOpen(!$('side').classList.contains('open')));
  if (scrim) scrim.addEventListener('click', () => navOpen(false));
  window.addEventListener('resize', () => { if (window.matchMedia('(min-width:981px)').matches) navOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') navOpen(false); });
}

function buildNav() {
  const list = $('navList');
  list.replaceChildren();
  const countOf = (id) => {
    const found = STATS.ok ? STATS.objects.find((o) => o.id === id) : null;
    return found ? found.count : null;
  };
  // 目前只有「秘書處」這個管理身分；設定裡寫 admin 的項目一併視為秘書處可見
  const covers = ME.role === 'staff' || ME.role === 'admin' ? ['staff', 'admin'] : [ME.role];
  const visible = (m) => !m.roles || !m.roles.length || m.roles.some((r) => covers.indexOf(r) !== -1);
  const parentOf = (m) => m.parent || m.parent_id || null; // Worker 回傳的是 parent，設定庫裡寫 parent_id
  const admin = (META.menus || []).filter((m) => m.area === 'admin' && visible(m)).sort((x, y) => (x.sort || 0) - (y.sort || 0));
  const keyOf = (m) => {
    if (m.kind === 'object') return 'o:' + m.target;
    if (m.target === 'dashboard') return 'dash';
    return m.target;
  };
  const item = (m, sub) => {
    if (m.kind === 'object' && !(META.objects || []).some((o) => o.id === m.target)) return;
    const key = keyOf(m);
    const b = el('button', 'nav' + (sub ? ' sub' : ''));
    b.type = 'button';
    b.dataset.key = key;
    b.append(icon(m.icon), el('span', '', m.label));
    const n = m.kind === 'object' ? countOf(m.target) : key === 'approvals' ? PENDING_COUNT : null;
    if (n != null) b.append(el('span', 'n', String(n)));
    b.addEventListener('click', () => go(key));
    list.append(b);
  };
  const group = (g, kids) => {
    const b = el('button', 'nav group' + (OPEN_GROUP === g.id ? ' open' : ''));
    b.type = 'button';
    b.dataset.group = g.id;
    b.append(icon(g.icon), el('span', '', g.label), el('span', 'caret', OPEN_GROUP === g.id ? '－' : '＋'));
    b.addEventListener('click', () => { OPEN_GROUP = OPEN_GROUP === g.id ? null : g.id; buildNav(); });
    list.append(b);
    if (OPEN_GROUP === g.id) kids.forEach((k) => item(k, true));
  };
  admin.filter((m) => !parentOf(m)).forEach((m) => {
    if (m.kind === 'group') {
      const kids = admin.filter((k) => parentOf(k) === m.id);
      if (kids.length) group(m, kids); // 一個子項目都看不到的群組就不要顯示，免得點了沒反應
    }
    else item(m, false);
  });
  document.querySelectorAll('.nav').forEach((x) => x.classList.toggle('on', Boolean(x.dataset.key) && x.dataset.key === current));
}
// 程式出錯時不要讓人對著「讀取中…」乾等：把錯誤直接寫在畫面上（也留在主控台）
function showCrash(err) {
  const main = $('main');
  if (!main) return;
  const box = el('div', 'sheet');
  box.style.borderRadius = 'var(--r)';
  box.append(el('p', 'err', '這一頁出錯了，沒有讀完：' + String((err && (err.message || err)) || '未知錯誤')));
  box.append(el('p', 'hint', '請把這一行告訴我（李祐華：截圖給 Claude），我才知道是哪裡壞掉。重新整理可以再試一次。'));
  const again = el('button', 'btn');
  again.type = 'button';
  again.append(icon('find'), el('span', '', '重新整理'));
  again.addEventListener('click', () => location.reload());
  box.append(again);
  main.replaceChildren(box);
}
window.addEventListener('error', (e) => showCrash(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => showCrash(e.reason));

// 上面那個搜尋框：每一頁自己登記「要怎麼搜」。
// 沒登記的頁面就把框關起來並說明，不要讓人以為壞掉了（以前只有資料清單頁有作用）。
let PAGE_SEARCH = null;
function setPageSearch(fn, placeholder) {
  PAGE_SEARCH = typeof fn === 'function' ? fn : null;
  const box = $('q');
  if (!box) return;
  box.disabled = !PAGE_SEARCH;
  box.placeholder = PAGE_SEARCH ? (placeholder || '在這一頁搜尋') : '這一頁沒有搜尋';
  box.style.opacity = PAGE_SEARCH ? '' : '0.55';
}
function searchWire() {
  const box = $('q');
  if (!box) return;
  box.addEventListener('input', () => { if (PAGE_SEARCH) PAGE_SEARCH(box.value); });
}

function go(key) {
  current = key;
  location.hash = key;
  navOpen(false); // 手機上點完選單就收回去
  if (META && META.menus) {
    const hit = META.menus.find((m) => m.area === 'admin' && (m.parent || m.parent_id) && (m.kind === 'object' ? 'o:' + m.target : m.target === 'dashboard' ? 'dash' : m.target) === key);
    const owner = hit ? (hit.parent || hit.parent_id) : null;
    if (owner && OPEN_GROUP !== owner) { OPEN_GROUP = owner; buildNav(); }
  }
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('on', b.dataset.key === key));
  $('q').value = '';
  setPageSearch(null); // 每換一頁先關掉，由那一頁自己決定要不要開
  if (key === 'dash') return viewDash();
  if (key === 'setup') return viewSetup();
  if (key === 'sync') return viewSync();
  if (key === 'approvals') return viewApprovals();
  if (key === 'line') return viewLine();
  if (key === 'line_auto') return viewLineAuto();
  if (key === 'connections') return viewSoon('連線', '藍新金流、LINE 官方帳號、Telegram、Google、MCP 的金鑰會在這裡設定。存進去只會顯示末四碼，每個連線都有「測試連線」與「複製 Webhook 網址」。畫面在下一批加上。');
  if (key.indexOf('soon:') === 0) { const p = key.split(':'); return viewSoon(p[1], p.slice(2).join(':')); }
  if (key === 'statement') return viewStatement();
  if (key === 'recon') return viewRecon();
  if (key === 'yearly') return viewYearly();
  if (key === 'cash') return viewCash();
  if (key === 'bankimport') return viewBankImport();
  if (key === 'newebpay') return viewNewebPayout();
  if (key === 'volpoints') return viewVolPoints();
  if (key === 'stock') return viewStock();
  if (key === 'pay_in') return viewLedgerEntry('in');
  if (key === 'pay_out') return viewLedgerEntry('out');
  if (key === 'dues_remind') return viewDuesRemind();
  if (key === 'signups') return viewSignups();
  if (key === 'event_sheet') return viewSignups(); // 舊的「簽到表」頁面併進報名名單了
  if (key === 'claim_review') return viewClaimReview();
  if (key === 'claim_teams') return viewClaimTeams();
  if (key === 'recon_report') return viewReconReport();
  if (key === 'receipts') return viewReceipts();
  if (key === 'tools') return viewTools();
  if (key === 'forms') return viewForms();
  if (key === 'permits') return viewPermits();
  if (key === 'audit') return viewAudit();
  if (key === 'audit_old') return viewSoon('留痕', '誰在什麼時候改了什麼，連改前改後都留著，刪掉的東西可以還原。要等管理台開放「寫入」之後才會有內容，和寫入功能同一批。');
  if (key.indexOf('o:') === 0) return viewObject(key.slice(2));
  viewDash();
}

// ── 儀表板 ──────────────────────────────────────────────
function viewDash() {
  $('crumb').textContent = '儀表板';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  box.append(el('h1', 'page', '儀表板'), el('p', '', new Date().toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' })));
  head.append(box);
  main.append(head);

  if (!STATS.ok) return main.append(el('p', 'err', '讀不到統計：' + (STATS.message || STATS.error)));
  const withData = STATS.objects.filter((o) => o.count > 0).sort((a, b) => b.count - a.count);
  const tiles = el('div', 'tiles');
  withData.slice(0, 4).forEach((o) => {
    const t = el('div', 'tile');
    const k = el('span', 'k');
    k.append(icon(o.icon), el('span', '', o.label));
    // 有「現在幾個」的（例如書籍庫存＝在庫幾本）就顯示那個，底下再註明總共建過幾筆
    const main0 = o.live ? o.live.count : o.count;
    const sub0 = o.live
      ? o.live.label + '（' + (o.live.total || '共') + ' ' + o.count + ' ' + o.live.unit + '）'
      : (o.sync ? '同步於 ' + fmtDate(o.sync.at) : o.here ? '正本在這裡' : '尚未同步');
    t.append(k, el('span', 'v', String(main0)), el('span', 's', sub0));
    t.addEventListener('click', () => go('o:' + o.id));
    t.style.cursor = 'pointer';
    tiles.append(t);
  });
  main.append(tiles);

  // 錢的提醒：設定庫標了 extras.sum 的（例如請款審過了、等我撥款的金額）
  const sums = (STATS.sums || []).filter((x) => x.count > 0);
  if (sums.length) {
    const bar = el('div', 'tiles');
    bar.style.marginTop = '12px';
    sums.forEach((x) => {
      const t = el('div', 'tile');
      t.style.cursor = 'pointer';
      const k = el('span', 'k');
      k.append(icon(x.icon), el('span', '', x.label));
      t.append(k, el('span', 'v', nt(x.total) + (x.unit ? ' ' + x.unit : '')),
        el('span', 's', x.count + ' 筆' + (x.note ? '　' + x.note : '')));
      t.addEventListener('click', () => go(x.go || ('o:' + x.object)));
      bar.append(t);
    });
    main.append(bar);
  }

  // 任務時程（甘特圖）：任務的起訖畫成橫條，工作進度的截止日是橫條上的點
  const gantt = el('div', 'sheet gantt');
  gantt.style.borderRadius = 'var(--r)';
  main.append(gantt);
  paintGantt(gantt);

  const panel = el('div', 'sheet');
  panel.style.borderRadius = 'var(--r)';
  panel.append(hint('這些數字來自官網資料庫（D1）。標「正本在資料庫」的就是在這裡建立與修改的，不需要同步；標日期的是從試算表鏡像過來的（每天自動，也可以在試算表按「同步 → 立刻同步」）。'));
  const table = el('table');
  table.append(headerRow(['資料', '筆數', '最近同步', '來源']));
  const body = el('tbody');
  STATS.objects.forEach((o) => {
    const tr = el('tr');
    const first = el('td');
    const wrap = el('span');
    wrap.style.display = 'inline-flex';
    wrap.style.alignItems = 'center';
    wrap.style.gap = '8px';
    const ic = icon(o.icon);
    ic.style.width = '15px';
    ic.style.height = '15px';
    ic.style.color = 'var(--faint)';
    wrap.append(ic, el('span', '', o.label));
    first.append(wrap);
    const count = el('td', 'num mono', o.live ? o.live.count + '　（共 ' + o.count + '）' : String(o.count));
    const at = el('td', 'mono', o.sync ? fmtDate(o.sync.at) : '—');
    const src = el('td');
    src.append(o.sync ? el('span', 'tag plain', o.sync.source) : el('span', 'tag plain', o.here ? '正本在資料庫' : '尚未同步'));
    tr.append(first, count, at, src);
    tr.style.cursor = 'pointer';
    tr.addEventListener('click', () => go('o:' + o.id));
    body.append(tr);
  });
  table.append(body);
  const tw = el('div', 'tw');
  tw.append(table);
  panel.append(tw);
  main.append(panel);
}

const hint = (text) => {
  const p = el('p', 'hint');
  p.append(icon('info'), el('span', '', text));
  return p;
};
// ── 任務時程（甘特圖）────────────────────────────────────
// 資料就是 D1 的「任務」與底下的「工作進度」，不另外建表。
// 範圍兩種：未來三個月（本月起三個整月）、整年（今年 1～12 月）；選過的記在這台電腦。
const GANTT_KEY = 'gantt:range';
const dayOf = (v) => { const d = forDateInput(v == null ? '' : v, 'date'); return d ? new Date(d + 'T00:00:00') : null; };
const sameDay = (d) => d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
const md = (d) => (d.getMonth() + 1) + '/' + d.getDate();
function ganttWindow(mode) {
  const now = new Date();
  if (mode === 'year') return { from: new Date(now.getFullYear(), 0, 1), to: new Date(now.getFullYear() + 1, 0, 1), label: rocOf(now.getFullYear()) + ' 年' };
  const from = new Date(now.getFullYear(), now.getMonth(), 1);
  const to = new Date(now.getFullYear(), now.getMonth() + 3, 1);
  return { from: from, to: to, label: (from.getMonth() + 1) + ' 月～' + (new Date(to - 1).getMonth() + 1) + ' 月' };
}
async function paintGantt(box) {
  let mode = 'quarter';
  try { mode = localStorage.getItem(GANTT_KEY) === 'year' ? 'year' : 'quarter'; } catch (err) { /* 讀不到就用預設 */ }
  const head = el('div', 'gh');
  const title = el('h2', '', '');
  title.append(icon('cal'), el('span', '', '任務時程'));
  const seg = el('div', 'seg');
  const bq = el('button', mode === 'quarter' ? 'on' : '', '未來三個月');
  const by = el('button', mode === 'year' ? 'on' : '', '整年');
  seg.append(bq, by);
  const legend = el('div', 'lg');
  [['bar live', '進行中'], ['bar', '籌備／招募'], ['bar done', '完成'], ['dot', '工作截止'], ['dot done', '工作完成'], ['dot late', '逾期']].forEach(([cls, text]) => {
    const item = el('span');
    item.append(el('i', cls), el('span', '', text));
    legend.append(item);
  });
  head.append(title, seg, legend);
  const body = el('div');
  box.append(head, body);
  body.append(el('p', 'hint', '讀取任務中…'));

  const got = await loadFinance(['task', 'work']);
  if (!got.task) { box.hidden = true; return; } // 沒權限看任務就整塊不顯示
  const tasks = got.task;
  const works = got.work || [];
  // 工作進度怎麼對到任務，照設定庫的關聯；沒設就用「任務名稱」對「任務名稱」
  const rel = (META.relations || []).find((r) => r.from === 'task' && r.to === 'work' && r.match) || { match: { from: 'name', to: 'task' } };

  const draw = () => {
    body.replaceChildren();
    bq.className = mode === 'quarter' ? 'on' : '';
    by.className = mode === 'year' ? 'on' : '';
    const win = ganttWindow(mode);
    const span = win.to - win.from;
    const pct = (d) => Math.max(0, Math.min(100, ((d - win.from) / span) * 100));
    const today = new Date(); today.setHours(0, 0, 0, 0);

    let undated = 0;
    const rows = [];
    tasks.forEach((r) => {
      const d = r.data || {};
      if (/取消/.test(String(d.status || ''))) return;
      const s0 = dayOf(d.start); const e0 = dayOf(d.end);
      if (!s0 && !e0) { undated += 1; return; }
      const s = s0 || e0; const e = e0 || s0;
      const start = s <= e ? s : e; const end = s <= e ? e : s;
      const endX = new Date(end.getTime() + 86400000); // 結束日當天要畫滿
      if (endX <= win.from || start >= win.to) return;
      const key = String(d[rel.match.from] == null ? '' : d[rel.match.from]);
      const items = key ? works.filter((w) => String((w.data || {})[rel.match.to] == null ? '' : (w.data || {})[rel.match.to]) === key) : [];
      rows.push({ row: r, data: d, start: start, end: end, endX: endX, items: items });
    });
    rows.sort((a, b) => a.start - b.start || a.end - b.end);

    if (!rows.length) {
      body.append(el('p', 'empty', win.label + '沒有排了日期的任務' + (undated ? '；另有 ' + undated + ' 項任務還沒填開始或結束日期' : '')));
      return;
    }

    // 月份刻度（整年看月；三個月看月＋每週一條淡線）
    const months = [];
    for (let m = new Date(win.from); m < win.to; m = new Date(m.getFullYear(), m.getMonth() + 1, 1)) months.push(new Date(m));
    const weeks = [];
    if (mode === 'quarter') {
      const w0 = new Date(win.from); w0.setDate(w0.getDate() + ((8 - w0.getDay()) % 7)); // 第一個星期一
      for (let w = w0; w < win.to; w = new Date(w.getTime() + 7 * 86400000)) weeks.push(new Date(w));
    }
    const lines = (host) => {
      months.forEach((m, i) => { if (i) { const v = el('i', 'vl m'); v.style.left = pct(m) + '%'; host.append(v); } });
      weeks.forEach((w) => { const v = el('i', 'vl'); v.style.left = pct(w) + '%'; host.append(v); });
      if (today >= win.from && today < win.to) { const n = el('i', 'now'); n.style.left = pct(today) + '%'; host.append(n); }
    };

    const grid = el('div', 'grid');
    grid.append(el('div', 'mh lab', win.label));
    const mh = el('div', 'mh');
    months.forEach((m) => {
      const s = el('span', '', mode === 'year' ? (m.getMonth() + 1) + ' 月' : (m.getMonth() + 1) + ' 月');
      s.style.left = pct(m) + '%';
      mh.append(s);
    });
    lines(mh);
    grid.append(mh);

    rows.forEach((t) => {
      const lab = el('div', 'lab');
      lab.title = (t.data.name || t.row.title || '') + '\n' + sameDay(t.start) + ' ～ ' + sameDay(t.end) + (t.data.lead ? '\n召集人：' + t.data.lead : '');
      lab.append(el('span', '', t.data.name || t.row.title || t.row.id));
      const small = el('small', '', md(t.start) + (t.end > t.start ? '－' + md(t.end) : '') + (t.data.status ? '・' + t.data.status : ''));
      lab.append(small);
      lab.addEventListener('click', () => openById('task', t.row.id));
      const tl = el('div', 'tl');
      lines(tl);
      const bar = el('b', 'bar' + (/進行/.test(String(t.data.status || '')) ? ' live' : /完成/.test(String(t.data.status || '')) ? ' done' : ''));
      const l = pct(t.start); const r = pct(t.endX);
      bar.style.left = l + '%';
      bar.style.width = Math.max(0.6, r - l) + '%';
      bar.title = lab.title;
      bar.addEventListener('click', () => openById('task', t.row.id));
      tl.append(bar);
      t.items.forEach((w) => {
        const d = w.data || {};
        if (/取消/.test(String(d.status || ''))) return;
        const due = dayOf(d.due);
        if (!due || due < win.from || due >= win.to) return;
        const done = /完成/.test(String(d.status || ''));
        const dot = el('i', 'dot' + (done ? ' done' : due < today ? ' late' : ''));
        dot.style.left = pct(new Date(due.getTime() + 43200000)) + '%'; // 點放在那一天的正中間
        dot.title = (d.item || w.title || '') + '\n' + sameDay(due) + (d.owner ? '・' + d.owner : '') + (d.status ? '・' + d.status : '');
        dot.addEventListener('click', (ev) => { ev.stopPropagation(); openById('work', w.id); });
        tl.append(dot);
      });
      grid.append(lab, tl);
    });
    body.append(grid);
    if (undated) body.append(hint('另有 ' + undated + ' 項任務還沒填開始或結束日期，所以不在圖上。'));
  };
  const pick = (m) => { mode = m; try { localStorage.setItem(GANTT_KEY, m); } catch (err) { /* 存不了就算了 */ } draw(); };
  bq.addEventListener('click', () => pick('quarter'));
  by.addEventListener('click', () => pick('year'));
  draw();
}

const headerRow = (labels) => {
  const thead = el('thead');
  const tr = el('tr');
  labels.forEach((l, i) => {
    const th = el('th', i > 0 && /筆數|金額|數量/.test(l) ? 'num' : '', l);
    tr.append(th);
  });
  thead.append(tr);
  return thead;
};

// ── 任一物件的列表（欄位全部來自設定庫）────────────────────
// 任一物件的列表。欄位、權限、要顯示哪幾欄全部來自設定庫；
// 資料多的時候先載入前 200 筆，按「載入更多」再接下去（日記帳這類會越長越多）。
// 清單的欄位設定（哪些欄位、各多寬）記在這台電腦的瀏覽器裡，一頁一份
const colPrefKey = (objectId) => 'cols:' + objectId;
function colPrefGet(objectId) {
  try {
    const raw = localStorage.getItem(colPrefKey(objectId));
    const got = raw ? JSON.parse(raw) : null;
    return got && typeof got === 'object' ? got : {};
  } catch (err) { return {}; }
}
function colPrefSet(objectId, pref) {
  try { localStorage.setItem(colPrefKey(objectId), JSON.stringify(pref)); } catch (err) { /* 瀏覽器不給存就算了 */ }
}
function colPrefClear(objectId) {
  try { localStorage.removeItem(colPrefKey(objectId)); } catch (err) { /* 同上 */ }
}

async function viewObject(objectId) {
  const obj = (META.objects || []).find((o) => o.id === objectId);
  const main = $('main');
  main.replaceChildren();
  if (!obj) return showError('設定庫裡沒有這個項目：' + objectId);
  $('crumb').textContent = '資料 › ' + obj.label;

  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', obj.label), info);
  head.append(box, el('span', 'sp'));
  if (canEdit(obj)) {
    const add = el('button', 'btn pri');
    add.type = 'button';
    add.append(icon('check'), el('span', '', '新增' + obj.label));
    add.addEventListener('click', () => openForm(obj, null, rows));
    head.append(add);
  }
  main.append(head);

  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);

  const rows = [];
  const chosen = {};            // 勾起來的那幾列（用編號記）
  let activeTags = [];          // 來源篩選：選了哪幾個
  let activeStatus = '__main';  // 狀態分頁：__main＝主要名單、__all＝全部、其餘是某一個狀態
  let cols = null;
  let cursor = null;
  let total = null;
  const tw = el('div', 'tw');
  const table = el('table');
  const body = el('tbody');
  const moreBox = el('div');
  moreBox.style.marginTop = '12px';

  // 狀態分頁：主要名單只留正常的，其餘狀態資料裡有什麼就開什麼分頁。
  // 哪些算主要名單寫在設定庫那個欄位的 options.main，不用改這裡的程式。
  // 每一列的小按鈕（例如課程活動的「產生問卷」「建檔」）；標了 drawerOnly 的只在抽屜裡出現
  const rowActs = (ROW_ACTIONS[objectId] || []).filter((a) => !a.drawerOnly);
  const hasRowActs = rowActs.length > 0;
  const statusField = obj.fields.filter((f) => f.key === 'status')[0];
  const mainList = (statusField && statusField.options && statusField.options.main) || [];
  // 幾個狀態要併成同一個分頁（例如「退出」併進「已停權」），寫在設定庫 status 欄的 options.groups
  const statusGroups = (statusField && statusField.options && statusField.options.groups) || {};
  const statusBar = el('div', 'tabs');
  statusBar.style.cssText = 'margin:0 0 14px';
  statusBar.hidden = true;

  const statusOf = (r) => String((r.data && r.data[statusField.key]) || '').trim() || '（沒填狀態）';

  function paintStatusBar() {
    if (!statusField || !mainList.length) return;
    const others = asideStatuses(rows.map(statusOf), mainList, statusGroups, (statusField.options && statusField.options.order) || []);
    if (!others.length) { statusBar.hidden = true; return; }
    const mainCount = rows.filter((r) => mainList.indexOf(statusOf(r)) !== -1).length;
    statusBar.replaceChildren();
    statusBar.hidden = false;

    const tab = (key, text, n) => {
      const b = el('button', 'tab' + (activeStatus === key ? ' on' : ''));
      b.type = 'button';
      b.append(el('span', '', text + '（' + n + '）'));
      b.addEventListener('click', () => { activeStatus = key; paint($('q').value); });
      return b;
    };
    const mainLabel = (statusField.options && statusField.options.mainLabel) || (obj.label + '名單');
    statusBar.append(tab('__main', mainLabel, mainCount));
    others.forEach((x) => statusBar.append(tab(x.value, x.value, x.count)));
    statusBar.append(tab('__all', '全部', rows.length));
  }

  // 分組（篩選）：想按什麼分就按什麼分——所在地區、類別、入會年份、來源…
  // 哪些欄位適合，要等資料載進來才知道（值太多、或每個人都不一樣的就不列，例如姓名、地址）。
  // 設定庫標了 facet 的欄位一定會列，而且是預設選的（潛在會員的來源、請款品項的科目代號）。
  let tagField = null;
  let tagFields = [];
  const facetSaved = 'facet:' + obj.id;

  // 一筆資料在某個欄位上算哪一組：日期看年份，文字可以用「；」隔成好幾組
  const facetValuesOf = (f, r) => {
    if (f.valuesOf) return f.valuesOf(r.data || {}); // 算出來的（縣市、年資）
    const v = r.data && r.data[f.key];
    if (f.type === 'date' || f.type === 'datetime') {
      const y = String(v == null ? '' : v).slice(0, 4);
      return /^\d{4}$/.test(y) ? [y + ' 年'] : [];
    }
    return tagsIn(v);
  };

  // 算出來的分組主題：原始欄位不好分的，幫它整理一下
  const derivedFacets = () => {
    const out = [];
    const has = (k) => obj.fields.some((f) => f.key === k);
    // 「社區所在地」存的是「臺中市北屯區」，按縣市分比較好看
    if (has('city')) {
      out.push({
        key: '__city', label: '縣市', type: 'text', curated: 1,
        valuesOf: (d) => {
          const m = /^([\u4e00-\u9fa5]{2}[市縣])/.exec(String(d.city == null ? '' : d.city).trim());
          return m ? [m[1]] : [];
        },
      });
    }
    // 入會時間長短
    if (has('since')) {
      out.push({
        key: '__years', label: '入會年資', type: 'text', curated: 1,
        valuesOf: (d) => {
          const y = String(d.since == null ? '' : d.since).slice(0, 4);
          if (!/^\d{4}$/.test(y)) return [];
          const years = new Date().getFullYear() - Number(y);
          if (years < 1) return ['未滿一年'];
          if (years < 3) return ['1–3 年'];
          if (years < 5) return ['3–5 年'];
          if (years < 10) return ['5–10 年'];
          return ['10 年以上'];
        },
      });
    }
    return out;
  };

  // 挑出適合分組的欄位
  const findFacets = () => {
    const skipType = ['email', 'phone', 'textarea', 'json', 'money', 'number', 'sequence'];
    const out = [];
    obj.fields.concat(derivedFacets()).forEach((f) => {
      if (f.key === 'status') return; // 狀態已經有分頁了
      const forced = Boolean(f.options && f.options.facet);
      const keep = forced || Boolean(f.curated); // 一定列出來的
      if (!keep && skipType.indexOf(f.type) !== -1) return;
      const seen = {};
      let filled = 0;
      rows.forEach((r) => {
        const vs = facetValuesOf(f, r);
        if (vs.length) filled++;
        vs.forEach((v) => (seen[v] = 1));
      });
      const n = Object.keys(seen).length;
      if (!n || !filled) return;
      // 值太多、或每一筆都不一樣的（姓名、地址、日期）不適合分組
      const everyoneDifferent = n === filled && n > 1;
      const tooMany = n > 40 || (rows.length >= 8 && n > rows.length * 0.6);
      if (!keep && (everyoneDifferent || tooMany)) return;
      out.push({ field: f, forced: forced, n: n });
    });
    out.sort((a, b) => (b.forced ? 1 : 0) - (a.forced ? 1 : 0));
    return out;
  };
  const tagBar = el('div');
  tagBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px';
  tagBar.hidden = true;

  const tagsOf = (r) => (tagField ? facetValuesOf(tagField, r) : []);

  function paintTagBar() {
    if (!tagFields.length) { tagBar.hidden = true; return; }
    tagBar.replaceChildren();
    tagBar.hidden = false;

    // 要按什麼分組，自己挑
    const pickLabel = el('span', '', '分組依據：');
    pickLabel.style.cssText = 'font-size:12.5px;color:var(--muted);align-self:center';
    const pick = el('select');
    pick.style.cssText = 'font:inherit;font-size:12.5px;padding:3px 8px;border:1px solid var(--line);border-radius:20px;background:var(--sub);color:var(--ink)';
    const none = el('option', '', '不分組');
    none.value = '';
    pick.append(none);
    tagFields.forEach((x) => {
      const o = el('option', '', x.field.label + '（' + x.n + ' 組）');
      o.value = x.field.key;
      if (tagField && tagField.key === x.field.key) o.selected = true;
      pick.append(o);
    });
    pick.addEventListener('change', () => {
      const hit = tagFields.filter((x) => x.field.key === pick.value)[0];
      tagField = hit ? hit.field : null;
      activeTags = [];
      try { localStorage.setItem(facetSaved, pick.value); } catch (err) { /* 瀏覽器不給存就算了 */ }
      paint($('q').value);
    });
    tagBar.append(pickLabel, pick);

    if (!tagField) return;
    const count = {};
    rows.forEach((r) => tagsOf(r).forEach((t) => (count[t] = (count[t] || 0) + 1)));
    const order = ['未滿一年', '1–3 年', '3–5 年', '5–10 年', '10 年以上'];
    const names = Object.keys(count).sort((a, b) => {
      if (tagField.key === '__years') return order.indexOf(a) - order.indexOf(b);
      if (tagField.type === 'date' || tagField.type === 'datetime') return b.localeCompare(a);
      return count[b] - count[a];
    });
    if (!names.length) return;

    const label = el('span', '', '挑' + tagField.label + '：');
    label.style.cssText = 'font-size:12.5px;color:var(--muted);align-self:center;margin-left:6px';
    tagBar.append(label);

    const chip = (text, on, onClick) => {
      const b = el('button', 'btn quiet');
      b.type = 'button';
      b.style.cssText = 'padding:4px 11px;font-size:12.5px;border-radius:20px' +
        (on ? ';background:var(--accent-soft);color:var(--accent);border-color:var(--accent-soft)' : '');
      b.append(el('span', '', text));
      b.addEventListener('click', onClick);
      return b;
    };

    tagBar.append(chip('全部（' + rows.length + '）', activeTags.length === 0, () => {
      activeTags = [];
      paint($('q').value);
    }));
    names.forEach((t) => {
      const on = activeTags.indexOf(t) !== -1;
      tagBar.append(chip(t + '（' + count[t] + '）', on, () => {
        if (on) activeTags = activeTags.filter((x) => x !== t);
        else activeTags = activeTags.concat([t]);
        paint($('q').value);
      }));
    });

    if (activeTags.length > 1) {
      const note = el('span', '', '（符合其中任一個就列出）');
      note.style.cssText = 'font-size:12px;color:var(--faint);align-self:center';
      tagBar.append(note);
    }
  }

  // 只有「一列就是一個人」的名單才給勾選複製聯絡方式（設定庫在那個欄位標 contact）。
  // 像請款品項那種一列是一個花費的，就算有 Email 也不該出現複製名單的工具。
  const contactFields = obj.fields.filter((f) => (f.type === 'email' || f.type === 'phone') && f.options && f.options.contact);
  // 哪幾頁要出現勾選框：有聯絡方式的名單（複製 Email）、訂單（出貨）、會費繳納（一次確認收款）
  // 可以勾選的情況：有聯絡方式可以複製、訂單、會費，或我刪得掉這一種資料（勾起來一次刪）
  const canPick = contactFields.length > 0 || obj.id === 'order' || obj.id === 'dues' || canDelete(obj);
  let lastShown = [];
  const pickBar = el('div');
  pickBar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 12px';
  pickBar.hidden = true;

  // 訂單勾選之後可以做的事（出貨那一套）
  async function orderBulkDo(what, ids, extra) {
    const body = Object.assign({ action: 'orderBulk', token: sessionStorageToken(), what: what, ids: ids }, extra || {});
    return appsScript(body);
  }

  function paintPickBar() {
    if (!canPick) return;
    const picked = Object.keys(chosen);
    pickBar.replaceChildren();
    pickBar.hidden = false;

    const all = el('button', 'btn quiet');
    all.type = 'button';
    const everyShown = lastShown.length > 0 && lastShown.every((r) => chosen[r.id]);
    all.append(el('span', '', everyShown ? '取消全選' : '全選這一頁（' + lastShown.length + '）'));
    all.addEventListener('click', () => {
      if (everyShown) lastShown.forEach((r) => delete chosen[r.id]);
      else lastShown.forEach((r) => (chosen[r.id] = r));
      paint($('q').value);
    });
    pickBar.append(all);

    const unit = obj.id === 'order' ? ' 筆' : ' 位';
    const count = el('span', '', picked.length ? '已勾選 ' + picked.length + unit
      : (obj.id === 'order' ? (activeStatus === '已備貨' ? '勾選後可以一次出貨（寄通知、銷庫存）' : '勾選後可以產生信封、交貨便匯入表、填收據編號，或把一直沒付款的取消掉')
        : obj.id === 'dues' ? '勾選後可以一次確認收款'
        : contactFields.length ? '勾選後可以複製聯絡方式' + (canDelete(obj) ? '，或把勾起來的刪掉' : '')
        : '勾選後可以把勾起來的刪掉'));
    count.style.cssText = 'font-size:12.5px;color:var(--muted)';
    pickBar.append(count);

    contactFields.forEach((f) => {
      const b = el('button', 'btn' + (picked.length ? ' pri' : ''));
      b.type = 'button';
      b.disabled = !picked.length;
      b.append(icon(f.type === 'email' ? 'doc' : 'user'), el('span', '', '複製 ' + f.label));
      b.addEventListener('click', () => copyContacts(obj, Object.keys(chosen).map((id) => chosen[id]), f));
      pickBar.append(b);
    });

    if (obj.id === 'dues') {
      const payBtn = el('button', 'btn' + (picked.length ? ' pri' : ''));
      payBtn.type = 'button';
      payBtn.disabled = !picked.length;
      payBtn.append(icon('coin'), el('span', '', '確認收款'));
      payBtn.addEventListener('click', async () => {
        const rows = Object.keys(chosen).map((id) => chosen[id]);
        const waiting = rows.filter((r) => String((r.data && r.data.status) || '').trim() !== '已入帳');
        if (!waiting.length) return alert('勾選的都已經入帳了。');
        const sum = waiting.reduce((t, r) => t + (Number((r.data && r.data.amount) || 0)), 0);
        if (!window.confirm('確定這 ' + waiting.length + ' 筆（合計 ' + nt(sum) + ' 元）都已經對過帳、確實入帳了嗎？\n按下去會延長會籍、一筆寫一列日記帳、並寄確認信給會員。')) return;
        payBtn.disabled = true;
        payBtn.replaceChildren(el('span', '', '處理中…'));
        const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'dues_settle_rows', ids: waiting.map((x) => x.id) });
        payBtn.disabled = false;
        payBtn.replaceChildren(icon('coin'), el('span', '', '確認收款'));
        if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
        const bad = (r.skipped || []).map((x) => '・' + x.name + '：' + x.why).join('\n');
        showResult('確認收款', r.text + (bad ? nlText + nlText + '這幾筆沒有入帳：' + nlText + bad : ''));
        Object.keys(chosen).forEach((k) => delete chosen[k]);
        dropRowsCache();
        viewObject(obj.id);
      });
      pickBar.append(payBtn);
    }

    if (obj.id === 'order') {
      const rowsOf = () => Object.keys(chosen).map((id) => chosen[id]);
      const shipBtn = (label, iconName, run) => {
        const b = el('button', 'btn' + (picked.length ? ' pri' : ''));
        b.type = 'button';
        b.disabled = !picked.length;
        b.append(icon(iconName), el('span', '', label));
        b.addEventListener('click', async () => {
          const ids = rowsOf().map((r) => r.id);
          const old = b.textContent;
          b.disabled = true;
          b.replaceChildren(el('span', '', '處理中…'));
          try { await run(ids, rowsOf()); } finally {
            b.disabled = false;
            b.replaceChildren(icon(iconName), el('span', '', old));
          }
        });
        return b;
      };

      // 久久不付款的訂單：勾起來一次取消。只會動「待付款／已回報匯款」那幾筆，已收款的一律跳過。
      if (activeStatus !== '已備貨' && activeStatus !== '已出貨' && activeStatus !== '已面交') {
        pickBar.append(shipBtn('取消訂單', 'out', async (ids, rows) => {
          const can = rows.filter((r) => /^(待付款|已回報匯款)$/.test(String((r.data && r.data.status) || '').trim()));
          if (!can.length) return alert('勾選的訂單都已經收款了，不能用「取消訂單」。\n已收款的要作廢請先退款，再告訴我該怎麼記。');
          const list = can.map((r) => '・' + r.id + '　' + ((r.data && r.data.name) || '') +
            '　' + nt((r.data && r.data.total) || 0) + ' 元　訂於 ' + fmtDate((r.data && r.data.created) || '')).join('\n');
          if (!window.confirm('要取消這 ' + can.length + ' 筆訂單嗎？' +
            (can.length < rows.length ? '（勾選的另外 ' + (rows.length - can.length) + ' 筆已經收款，不會動）' : '') +
            '\n\n' + list +
            '\n\n取消後訂單名單上不會再出現（到「全部訂單」還查得到），庫存不動，系統也不會寄信給客人。')) return;
          const why = window.prompt('取消原因（留在訂單備註裡，客人看不到；可留空）', '逾期未付款');
          if (why === null) return;
          const r = await orderBulkDo('cancel', can.map((x) => x.id), { note: why.trim() });
          if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
          showResult('取消訂單', r.text + ((r.skipped || []).length ? nlText + nlText + '這幾筆沒有動：' + nlText + r.skipped.map((x) => '・' + x).join(nlText) : ''));
          Object.keys(chosen).forEach((k) => delete chosen[k]);
          dropRowsCache();
          viewObject(obj.id);
        }));
      }

      pickBar.append(shipBtn('產生郵局信封', 'doc', async (ids) => {
        const r = await orderBulkDo('envelope', ids);
        if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因') +
          (r && r.error === 'no_postal_orders' ? '\n\n（勾選的訂單裡沒有「郵局寄送、已付款、還沒出貨」的）' : ''));
        if (window.confirm('信封已產生（' + r.count + ' 件），順便標成「已備貨」' + (r.marked ? ' ' + r.marked + ' 筆' : '') + '。要現在開啟檔案嗎？')) window.open(r.url, '_blank');
        viewObject(obj.id);
      }));

      pickBar.append(shipBtn('產生 7-11 匯入表', 'shop', async (ids) => {
        const r = await orderBulkDo('cvs', ids);
        if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因') +
          (r && r.error === 'no_cvs_orders' ? '\n\n（勾選的訂單裡沒有「7-11 店到店、已付款、還沒出貨」的）' : ''));
        if (window.confirm('交貨便匯入表已產生（' + r.count + ' 件），順便標成「已備貨」' + (r.marked ? ' ' + r.marked + ' 筆' : '') + '。要現在開啟檔案嗎？')) window.open(r.url, '_blank');
        viewObject(obj.id);
      }));

      pickBar.append(shipBtn('填收據編號', 'receipt', async (ids) => {
        const start = window.prompt('這批收據的第一個號碼（後面會自動往下加；已經有編號的不會被蓋掉）', '');
        if (start === null || !start.trim()) return;
        const r = await orderBulkDo('receipt', ids, { start: start.trim() });
        if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
        showResult('填收據編號', '填好 ' + r.done + ' 筆：' + nlText + (r.list || []).join(nlText) + nlText + nlText + '下一個號碼是 ' + r.next);
        viewObject(obj.id);
      }));

      // 在「已備貨」那一頁，這顆按鈕就是「出貨」：改狀態、寄出貨通知、庫存從預留改已出；
      // 其他分頁還是「標記已備貨」。面交的訂單會自動標成「已面交」並寄感謝信。
      if (activeStatus === '已備貨') {
        pickBar.append(shipBtn('出貨', 'shop', async (ids) => {
          const tracking = window.prompt('物流單號或交貨便代碼（可留空；一次出好幾筆時會每一筆都填一樣的，面交的訂單不會用到）', '');
          if (tracking === null) return;
          if (!window.confirm('把勾選的 ' + ids.length + ' 筆出貨嗎？會寄出貨通知給客人，庫存那幾本也會從「預留」改成「已出」。')) return;
          const r = await orderBulkDo('ship', ids, { tracking: tracking.trim() });
          if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
          const skipped = (r.skipped || []).map((x) => '・' + x.id + '：' + x.why).join('\n');
          showResult('出貨', r.text + (skipped ? nlText + nlText + '這幾筆沒有動：' + nlText + skipped : ''));
          dropRowsCache();
          viewObject(obj.id);
        }));
      } else {
        pickBar.append(shipBtn('標記已備貨', 'check', async (ids) => {
          if (!window.confirm('把勾選的 ' + ids.length + ' 筆標成「已備貨」？（只有已付款的會改）')) return;
          const r = await orderBulkDo('prepared', ids);
          if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
          alert('已標記 ' + r.marked + ' 筆為已備貨。');
          viewObject(obj.id);
        }));
      }
    }

    // 刪除：只有秘書長看得到。勾幾筆就刪幾筆（標記成已刪除，救得回來）
    if (canDelete(obj)) {
      const delBtn = el('button', 'btn quiet');
      delBtn.type = 'button';
      delBtn.disabled = !picked.length;
      delBtn.append(icon('out'), el('span', '', '刪除'));
      delBtn.addEventListener('click', async () => {
        const list = Object.keys(chosen).map((id) => chosen[id]);
        if (!list.length) return;
        const names = list.map((r) => '・' + (r.title || r.id)).join('\n');
        if (!window.confirm('要刪掉這 ' + list.length + (obj.id === 'order' ? ' 筆' : ' 位') + '嗎？\n\n' + names +
          '\n\n資料不會真的消失，會標記成已刪除，需要的話救得回來。')) return;
        delBtn.disabled = true;
        const bad = [];
        for (const r of list) {
          const res = await db('remove', { object: obj.id, id: r.id });
          if (!res.ok) bad.push((r.title || r.id) + '：' + (res.message || res.error));
        }
        delBtn.disabled = false;
        dropRowsCache(obj.id);
        Object.keys(chosen).forEach((k) => delete chosen[k]);
        if (bad.length) alert('有 ' + bad.length + ' 筆刪不掉：\n' + bad.join('\n'));
        go(current);
      });
      pickBar.append(delBtn);
    }

    if (picked.length) {
      const clear = el('button', 'btn quiet');
      clear.type = 'button';
      clear.append(el('span', '', '清除勾選'));
      clear.addEventListener('click', () => { Object.keys(chosen).forEach((k) => delete chosen[k]); paint($('q').value); });
      pickBar.append(clear);
    }
  }

  const cellOf = (r, f, i) => {
    const raw = r.data[f.key];
    const text = raw == null ? '' : Array.isArray(raw) ? raw.length + ' 項' : typeof raw === 'object' ? JSON.stringify(raw).slice(0, 40) : String(raw);
    const kind = /date|datetime/.test(f.type) || i === 0 ? 'mono' : /money|number/.test(f.type) ? 'num mono' : /textarea|text/.test(f.type) ? 'wrap-ok' : '';
    const td = el('td', kind, text);
    // 狀態、日期、金額這種短欄位不要被擠成一字一行
    if (/select|date|datetime|money|number|phone|sequence/.test(f.type)) td.style.whiteSpace = 'nowrap';
    // 自己調過欄寬的：超出就用「…」收起來（滑過去看得到全文，點進去是完整的）
    const w = pref.width && pref.width[f.key];
    if (w) { td.style.overflow = 'hidden'; td.style.textOverflow = 'ellipsis'; td.style.whiteSpace = 'nowrap'; td.title = text; }
    return td;
  };

  // 設定庫可以指定清單的排序（例如訂單＝訂購時間新的在前）
  const sortSpec = (obj.extras && obj.extras.sort) || null;
  const sortRows = (list) => {
    if (!sortSpec || !sortSpec.field) return list;
    const dir = sortSpec.dir === 'asc' ? 1 : -1;
    const key = sortSpec.field;
    const field = (obj.fields || []).filter((f) => f.key === key)[0];
    const isDate = field && /date|datetime/.test(field.type);
    const isNum = field && /money|number|sequence/.test(field.type);
    // 日期欄位要照「時間」比，不能照字串比：
    // 同一欄裡可能混著 2026-12-11、2026/12/11 下午 3:05、11/12 這幾種寫法，
    // 直接比字串會排得亂七八糟（訂單就是這樣排錯的，2026-12-19 修）。
    const at = (r) => {
      const raw = (r.data && r.data[key]) == null ? '' : r.data[key];
      if (isDate) { const t = timeOf(raw); return t == null ? (dir === 1 ? Infinity : -Infinity) : t; }
      if (isNum) { const n = Number(String(raw).replace(/[^\d.-]/g, '')); return isNaN(n) ? (dir === 1 ? Infinity : -Infinity) : n; }
      return String(raw);
    };
    return list.slice().sort((a, b) => (at(a) < at(b) ? -1 : at(a) > at(b) ? 1 : 0) * dir);
  };

  const paint = (keyword) => {
    body.replaceChildren();
    const lower = String(keyword || '').trim().toLowerCase();
    let shown = lower
      ? rows.filter((r) => JSON.stringify(r.data).toLowerCase().indexOf(lower) !== -1 || String(r.id).toLowerCase().indexOf(lower) !== -1)
      : rows;
    if (tagField && activeTags.length) {
      shown = shown.filter((r) => matchTags(tagsOf(r), activeTags));
    }
    if (statusField && mainList.length) {
      shown = shown.filter((r) => matchStatus(statusOf(r), activeStatus, mainList, statusGroups));
    }
    shown = sortRows(shown); // 設定庫指定的排序（例如訂單：最新的在第一列）
    shown.forEach((r) => {
      const tr = el('tr');
      if (canPick) {
        const pick = el('td');
        pick.style.width = '34px';
        const box = el('input');
        box.type = 'checkbox';
        box.checked = Boolean(chosen[r.id]);
        box.style.cssText = 'width:15px;height:15px;accent-color:var(--accent);cursor:pointer';
        box.addEventListener('click', (e) => e.stopPropagation()); // 勾選不要順便打開抽屜
        box.addEventListener('change', () => { if (box.checked) chosen[r.id] = r; else delete chosen[r.id]; paintPickBar(); });
        pick.append(box);
        tr.append(pick);
      }
      cols.forEach((f, i) => tr.append(cellOf(r, f, i)));
      if (hasRowActs) {
        const act = el('td', 'row-acts');
        rowActs.forEach((a) => {
          const b = el('button', 'btn quiet');
          b.type = 'button';
          b.append(icon(a.icon), el('span', '', a.label));
          b.addEventListener('click', (ev) => { ev.stopPropagation(); a.run(r); }); // 不要順便打開整筆資料
          act.append(b);
        });
        tr.append(act);
      }
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', () => openDrawer(obj, r));
      body.append(tr);
    });
    shown = sortRows(shown);
    lastShown = shown;
    paintStatusBar();
    paintTagBar();
    paintPickBar();
    if (!shown.length) {
      const tr = el('tr');
      const td = el('td', 'empty', '沒有符合的資料');
      td.colSpan = cols.length + (canPick ? 1 : 0) + (hasRowActs ? 1 : 0);
      tr.append(td);
      body.append(tr);
    }
    // 金額欄位加總：挑了某個科目之後，直接看得到小計
    const moneyFields = cols.filter((f) => f.type === 'money');
    const sums = moneyFields.map((f) => {
      const n = shown.reduce((t, r) => t + (Number(r.data[f.key]) || 0), 0);
      return n ? f.label + ' ' + n.toLocaleString('zh-TW') + ' 元' : '';
    }).filter(Boolean);
    info.textContent = (total != null ? total + ' 筆' : rows.length + ' 筆')
      + (total != null && rows.length < total ? '（已載入 ' + rows.length + '）' : '')
      + (lower ? '　·　符合「' + keyword + '」' + shown.length + ' 筆' : '')
      + (activeTags.length ? '　·　' + activeTags.join('、') + '　' + shown.length + ' 位' : '')
      + (statusField && mainList.length && activeStatus !== '__all'
        ? '　·　' + (activeStatus === '__main' ? '主要名單' : activeStatus) + ' ' + shown.length + ' 筆' : '')
      + (sums.length ? '　·　' + sums.join('　') : '')
      + overdueNote(obj.id, shown)
      + '　·　' + obj.fields.length + ' 個欄位';
  };

  // 要顯示哪幾欄：自己設過就照設的，沒設過就照設定庫的預設
  let defaultCols = [];
  const pref = colPrefGet(objectId);
  const fieldOf = (key) => obj.fields.filter((f) => f.key === key)[0];
  const pickedCols = () => {
    const keys = (pref.show && pref.show.length ? pref.show : defaultCols).filter((k) => fieldOf(k));
    return (keys.length ? keys : defaultCols).map(fieldOf).filter(Boolean);
  };

  // 把現在的欄寬固定下來，表格才拉得動（自動寬度的表格會被內容撐著不動）
  const lockWidths = () => {
    const ths = Array.from(table.querySelectorAll('thead th'));
    if (!ths.length) return;
    ths.forEach((x) => {
      if (x.style.width) return;
      const w = Math.round(x.getBoundingClientRect().width);
      if (w) { x.style.width = w + 'px'; }
    });
    table.style.tableLayout = 'fixed';
    table.style.width = Math.round(table.getBoundingClientRect().width) + 'px';
    table.classList.add('fixed-cols');
  };

  // 表頭：可以拖右邊界調寬
  const colHeader = () => {
    const thead = el('thead');
    const tr = el('tr');
    if (canPick) tr.append(el('th'));
    cols.forEach((f) => {
      const th = el('th', /money|number/.test(f.type) ? 'num' : '', f.label);
      // 拉寬用的把手貼在這一格裡（grip 是 absolute），靠的是 CSS 裡 thead th 的 position:sticky——
      // 那本來就是「定位過的」元素。這裡以前寫 th.style.position='relative'，把 sticky 蓋掉，表頭就黏不住了（2026-12-18 修）。
      const w = pref.width && pref.width[f.key];
      if (w) th.style.width = w + 'px';
      // 右邊界：按住往左右拉就能調寬
      const grip = el('span');
      grip.title = '按住往左右拉可以調整欄寬（雙擊回到自動）';
      grip.style.cssText = 'position:absolute;top:0;right:-4px;width:9px;height:100%;cursor:col-resize;user-select:none;border-right:2px solid transparent';
      grip.addEventListener('mouseenter', () => { grip.style.borderRightColor = 'var(--accent)'; });
      grip.addEventListener('mouseleave', () => { grip.style.borderRightColor = 'transparent'; });
      grip.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        lockWidths(); // 先把每一欄現在的寬度固定住，拉才會動
        const startX = ev.clientX;
        const startW = th.getBoundingClientRect().width;
        const startTable = table.getBoundingClientRect().width;
        document.body.style.cursor = 'col-resize';
        const move = (e) => {
          const delta = e.clientX - startX;
          const next = Math.max(48, Math.round(startW + delta));
          th.style.width = next + 'px';
          table.style.width = Math.max(240, Math.round(startTable + (next - startW))) + 'px';
        };
        const up = () => {
          document.removeEventListener('mousemove', move);
          document.removeEventListener('mouseup', up);
          document.body.style.cursor = '';
          pref.width = pref.width || {};
          pref.width[f.key] = Math.round(th.getBoundingClientRect().width);
          colPrefSet(objectId, pref);
        };
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
      });
      grip.addEventListener('dblclick', (ev) => {
        ev.stopPropagation();
        if (pref.width) delete pref.width[f.key];
        colPrefSet(objectId, pref);
        viewObject(objectId);
      });
      th.append(grip);
      tr.append(th);
    });
    if (hasRowActs) tr.append(el('th', '', '操作'));
    thead.append(tr);
    return thead;
  };

  // 「顯示欄位」那顆按鈕
  const colBar = el('div');
  colBar.style.cssText = 'display:flex;justify-content:flex-end;margin:0 0 8px';
  const colBtn = el('button', 'btn quiet');
  colBtn.type = 'button';
  colBtn.append(icon('rows'), el('span', '', '顯示欄位'));
  colBtn.addEventListener('click', () => colChooser(obj, objectId, defaultCols));
  colBar.append(colBtn);

  const loadMore = async () => {
    const result = await db('list', { object: objectId, limit: 1000, cursor: cursor });
    if (!result.ok) { sheet.replaceChildren(el('p', 'err', '讀不到：' + (result.message || result.error))); return; }
    if (!cols) {
      defaultCols = (result.fields && result.fields.length ? result.fields : obj.fields.slice(0, 6)).map((f) => f.key);
      cols = pickedCols();
      table.append(colHeader());
      table.append(body);
      tw.append(table);
      sheet.replaceChildren(colBar, statusBar, tagBar, pickBar, tw, moreBox);
      // 調過欄寬的，畫完第一批資料就把寬度固定住，畫面才跟設定一致
      if (pref.width && Object.keys(pref.width).length) setTimeout(lockWidths, 0);
    }
    rows.push.apply(rows, result.rows);
    cursor = result.nextCursor;
    total = result.total != null ? result.total : rows.length;
    paint($('q').value);
    moreBox.replaceChildren();
    if (cursor && rows.length < total) {
      const more = el('button', 'btn');
      more.type = 'button';
      more.textContent = '載入更多（還有 ' + (total - rows.length) + ' 筆）';
      more.addEventListener('click', async () => { more.disabled = true; more.textContent = '載入中…'; await loadMore(); });
      moreBox.append(more);
    } else if (rows.length) {
      moreBox.append(hint('全部 ' + rows.length + ' 筆都載入了。點任何一列可以看完整內容與相關紀錄。'));
    }
    if (!rows.length) {
      // 正本在哪，講法就不一樣：還在試算表的要等同步，已經在 D1 的要自己加或用匯入工具
      const here = !obj.source || obj.source === 'd1';
      sheet.replaceChildren(el('div', 'empty', here
        ? '還沒有資料。按右上角「新增' + obj.label + '」自己加一筆，或用試算表選單裡的匯入工具一次搬進來。'
        : '這個項目還沒有資料。試算表那邊同步過來之後就會出現。'));
      info.textContent = '0 筆';
    }
  };

  sheet.append(el('p', 'hint', '讀取中…'));
  await loadMore();
  // 要分組或要分頁就得看到整份；兩千筆以內一次載完（日記帳那種很長的就不勉強）
  const facetMarked = obj.fields.some((f) => f.options && f.options.facet);
  if (facetMarked || (statusField && mainList.length) || (total != null && total <= 2000)) {
    while (cursor && rows.length < total) await loadMore();
  }
  tagFields = findFacets();
  let want = null;
  try { want = localStorage.getItem(facetSaved); } catch (err) { want = null; }
  if (want == null) {
    const forced = tagFields.filter((x) => x.forced)[0];
    tagField = forced ? forced.field : null;
  } else {
    const hit = tagFields.filter((x) => x.field.key === want)[0];
    tagField = hit ? hit.field : null;
  }
  paint($('q').value);
  setPageSearch((v) => { if (cols) paint(v); }, '搜尋' + (obj.label || '') + '（姓名、編號、內容…）');
}
const PRIVACY = { public: ['公開', 'pub'], member: ['登入後', 'mem'], staff: ['秘書處', 'stf'], secret: ['個資', 'sec'] };

// 明細抽屜：從右邊滑出，蓋在列表上，所以表格可以用滿整個寬度
let drawerEls = null;
function ensureDrawer() {
  if (drawerEls) return drawerEls;
  const scrim = el('div', 'scrim');
  const drawer = el('div', 'drawer');
  const top = el('div', 'top');
  const title = el('h3');
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '關閉';
  // 上方「關閉」旁邊的按鈕區（編輯、刪除就放這裡，不用捲到最底下）
  const tools = el('div', 'top-tools');
  const body = el('div', 'body');
  top.append(title, tools, close);
  drawer.append(top, body);
  document.body.append(scrim, drawer);
  const hide = () => { scrim.classList.remove('on'); drawer.classList.remove('on'); };
  scrim.addEventListener('click', hide);
  close.addEventListener('click', hide);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  drawerEls = { scrim, drawer, title, tools, body, hide };
  return drawerEls;
}

function openDrawer(obj, row) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', String(row.title || row.id)));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  showDetail(obj, row, d.body);
  // 志工：點開哪一位就直接把積分與參與紀錄接在下面（2026-12-30 秘書長要求）
  if (obj.id === 'volunteer' && String((row.data || {}).nickname || '').trim()) {
    const h = el('h3', '', '積分與參與紀錄');
    h.style.cssText = 'font-size:14px;margin:20px 0 4px;padding-top:14px;border-top:1px solid var(--line)';
    const info = el('p', 'hint', '計算中…');
    const box = el('div');
    d.body.append(h, info, box);
    paintVolPoints(box, String(row.data.nickname).trim(), info);
  }
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}

// 設定庫可以說「這個欄位只有某一類資料才出現」（例如團體會員的欄位，個人會員不用看）
function fieldFits(f, data) {
  const only = f.only || (f.options && f.options.only);
  if (!only || !only.field) return true;
  const v = String((data || {})[only.field] == null ? '' : (data || {})[only.field]);
  if (only.has && v.indexOf(only.has) === -1) return false;
  if (only.not && v.indexOf(only.not) !== -1) return false;
  if (only.values && only.values.indexOf(v) === -1) return false;
  return true;
}

function showDetail(obj, row, box) {
  if (!row) return;
  obj.fields.forEach((f) => {
    const value = row.data[f.key];
    if (value == null || value === '') return;
    if (!fieldFits(f, row.data)) return; // 這一類會員用不到的欄位（例如個人會員不看團體欄位）
    const fld = el('div', 'fld');
    const label = el('label');
    label.append(el('span', '', f.label));
    const p = PRIVACY[f.privacy];
    if (p) label.append(el('span', 'chip ' + p[1], p[0]));
    if (f.lockAfter && f.lockAfter.mode && f.lockAfter.mode !== 'open') label.append(el('span', 'chip', { locked: '鎖住', tracked: '留紀錄', append: '只能補', reverse_only: '只能沖銷' }[f.lockAfter.mode] || f.lockAfter.mode));
    const v = el('div', 'v');
    if (Array.isArray(value)) {
      v.style.display = 'block';
      value.slice(0, 12).forEach((x) => v.append(el('div', '', typeof x === 'object' ? (x.name ? x.name + '：' + (x.text || '') : JSON.stringify(x)) : String(x))));
      if (value.length > 12) v.append(el('div', '', '…共 ' + value.length + ' 項'));
    } else if (typeof value === 'object') {
      v.textContent = JSON.stringify(value);
    } else if (/^https?:\/\//.test(String(value))) {
      // 簽名、戳章、上傳的檔案：給連結，是圖的話順便顯示縮圖
      v.style.display = 'block';
      const a = el('a', '', '開啟（' + String(value).slice(0, 48) + (String(value).length > 48 ? '…' : '') + '）');
      a.href = String(value);
      a.target = '_blank';
      a.rel = 'noopener';
      a.style.cssText = 'color:var(--accent);word-break:break-all;font-size:12.5px';
      const thumb = driveThumb(String(value));
      if (thumb) {
        const img = el('img');
        img.src = thumb;
        img.alt = f.label;
        img.style.cssText = 'display:block;max-width:260px;max-height:160px;margin:0 0 6px;border:1px solid var(--line);border-radius:8px;background:#fff';
        img.addEventListener('error', () => { img.remove(); });
        v.append(img);
      }
      v.append(a);
    } else {
      v.textContent = String(value);
    }
    fld.append(label, v);
    box.append(fld);
  });
  // 編輯與刪除：正本已經在 D1、而且我有權限才會出現。放在抽屜最上面「關閉」旁邊，不用捲到最底下。
  const drawer = drawerEls;
  if (canEdit(obj)) {
    const host = drawer && drawer.tools && drawer.body.contains(box) ? drawer.tools : null;
    const bar0 = host || el('div');
    if (!host) bar0.style.cssText = 'display:flex;gap:8px;margin:18px 0 0;padding-top:16px;border-top:1px solid var(--line)';
    const editBtn = el('button', 'btn');
    editBtn.type = 'button';
    editBtn.append(icon('rows'), el('span', '', '編輯'));
    editBtn.addEventListener('click', () => openForm(obj, row));
    bar0.append(editBtn);
    if (canDelete(obj)) {
      const delBtn = el('button', 'btn quiet');
      delBtn.type = 'button';
      delBtn.append(icon('out'), el('span', '', '刪除'));
      delBtn.addEventListener('click', () => removeRecord(obj, row));
      bar0.append(delBtn);
    } else if (ME && ME.role !== 'admin') {
      // 找不到刪除鍵的時候，至少說得出為什麼
      const why = el('span', 'hint');
      why.style.cssText = 'font-size:12px;align-self:center';
      why.textContent = '（刪除只有秘書長能用：你現在的身分是' + (ME.role === 'board' ? '理監事' : ME.role === 'staff' ? '工作人員' : ME.role) + '）';
      bar0.append(why);
    }
    if (!host) box.append(bar0);
  } else if (obj.source && obj.source.indexOf('sheet:') === 0) {
    const note = el('p', 'hint');
    note.style.marginTop = '18px';
    note.append(icon('info'), el('span', '', '這一種資料的正本還在試算表「' + obj.source.slice(6) + '」，要改請到那裡改，改完會同步過來。'));
    box.append(note);
  }

  // 清單上每一列的按鈕（例如會員的「連結 LINE」），點開一筆時也放一份
  const extra = ROW_ACTIONS[obj.id] || [];
  if (extra.length) {
    const bar2 = el('div');
    bar2.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 0;padding-top:16px;border-top:1px solid var(--line)';
    extra.forEach((a) => {
      const b = el('button', 'btn');
      b.type = 'button';
      b.append(icon(a.icon), el('span', '', a.label));
      b.addEventListener('click', () => a.run(row));
      bar2.append(b);
    });
    box.append(bar2);
  }

  const acts = actionsFor(obj.id, row);
  if (acts.length) {
    const bar = el('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 4px;padding-top:16px;border-top:1px solid var(--line)';
    acts.forEach((a, i) => bar.append(actionButton(a, obj, row, i === 0)));
    box.append(bar);
  }
  const foot = el('p', 'hint');
  foot.append(icon('info'), el('span', '', acts.length
    ? '按下去會直接改這一筆，並留下誰在什麼時候改了什麼。'
    : '這一筆目前沒有可以按的動作。要改內容請按上面的「編輯」。'));
  box.append(foot);
  loadRelated(obj, row, box);
  if (obj.id === 'member') loadLineChat(row, box);   // 這位會員跟官方帳號聊過什麼
}

// 會員抽屜裡的「LINE 對話」：他傳給官方帳號的訊息與照片。
// 訊息存在另一個資料庫（line-db），圖片在 R2，兩邊都只有秘書處讀得到。
async function loadLineChat(row, box) {
  const memberId = String((row.data && row.data.id) || '').trim();
  const lineId = String((row.data && row.data.line_id) || '').trim();
  if (!memberId && !lineId) return;
  const holder = el('div');
  holder.style.cssText = 'margin-top:18px;padding-top:16px;border-top:1px solid var(--line)';
  const h = el('h3', '', 'LINE 對話');
  h.style.cssText = 'font-size:14px;margin:0 0 6px';
  const info = el('p', 'hint', '讀取中…');
  holder.append(h, info);
  box.append(holder);

  const r = await db('line-messages', { memberId: memberId, lineId: lineId, limit: 50 });
  if (!r || !r.ok) { info.className = 'err'; info.textContent = '讀不到：' + ((r && (r.message || r.error)) || '未知原因'); return; }
  if (!r.bound) { info.textContent = '這一位還沒有綁定 LINE（請他傳「我是 ' + (memberId || '會員編號') + '」給官方帳號）。'; return; }
  const rows = r.rows || [];
  if (!rows.length) { info.textContent = '已經綁定，但還沒有收到他的訊息。'; return; }
  info.textContent = '最近 ' + rows.length + ' 則（新的在上面）。圖片與檔案存在本會的空間，沒有公開。';

  const listBox = el('div');
  listBox.style.cssText = 'display:flex;flex-direction:column;gap:8px;margin-top:10px';
  rows.forEach((m) => {
    const one = el('div');
    one.style.cssText = 'border:1px solid var(--line);border-radius:10px;padding:8px 10px';
    const top = el('div');
    top.style.cssText = 'display:flex;gap:8px;align-items:baseline;font-size:12px;color:var(--muted)';
    top.append(tagOf('plain', m.type || ''), el('span', '', fmtDate(m.created_at)));
    if (m.media_size) top.append(el('span', '', m.media_size > 1048576 ? (m.media_size / 1048576).toFixed(1) + ' MB' : Math.round(m.media_size / 1024) + ' KB'));
    one.append(top);
    if (m.text) {
      const t = el('p', '', m.text);
      t.style.cssText = 'margin:4px 0 0;font-size:13.5px;white-space:pre-wrap;word-break:break-word';
      one.append(t);
    }
    if (m.media_key) {
      const src = DB_URL + '/api/line-media?key=' + encodeURIComponent(m.media_key);
      const kind = String(m.media_type || '');
      if (kind.indexOf('image/') === 0) {
        const img = el('img');
        img.alt = '';
        img.loading = 'lazy';
        img.style.cssText = 'max-width:100%;border-radius:8px;margin-top:6px;display:block;cursor:pointer';
        // 圖片要帶通行證，所以用 fetch 取回來再顯示（直接放 src 瀏覽器不會帶 Authorization）
        mediaBlob(src).then((u) => { if (u) { img.src = u; img.addEventListener('click', () => window.open(u, '_blank')); } });
        one.append(img);
      } else {
        const a0 = el('button', 'btn quiet');
        a0.type = 'button';
        a0.style.cssText = 'margin-top:6px;padding:3px 10px;font-size:12px';
        a0.append(icon('doc'), el('span', '', kind.indexOf('video/') === 0 ? '開啟影片' : kind.indexOf('audio/') === 0 ? '播放語音' : '開啟檔案'));
        a0.addEventListener('click', async () => { const u = await mediaBlob(src); if (u) window.open(u, '_blank'); });
        one.append(a0);
      }
    }
    listBox.append(one);
  });
  holder.append(listBox);
}

// 帶著通行證去拿 R2 的檔案，轉成瀏覽器顯示得了的網址
async function mediaBlob(src) {
  try {
    const s0 = session.get();
    const res = await fetch(src, { headers: s0 && s0.token ? { authorization: 'Bearer ' + s0.token } : {} });
    if (!res.ok) return '';
    return URL.createObjectURL(await res.blob());
  } catch (err) {
    return '';
  }
}

// 這一筆現在可以按哪些動作：看它屬於哪種資料、現在是什麼狀態
function actionsFor(objectId, row) {
  const now = String((row && (row.status || (row.data && row.data.status))) || '').trim();
  const type = String((row && row.data && row.data.type) || '').trim();
  // 榮譽會員與一般入會是兩條路：待審核時只給對的那幾顆按鈕，不要兩套混在一起
  const honorary = type.indexOf('榮譽') !== -1;
  const onlyHonorary = ['honorary_approve'];
  const onlyNormal = ['member_review', 'member_fee_notice', 'member_approve'];
  return (META.actions || [])
    .filter((a) => a.object === objectId)
    .filter((a) => !a.from || !a.from.length || a.from.indexOf(now) !== -1)
    .filter((a) => (honorary ? onlyNormal.indexOf(a.id) === -1 : onlyHonorary.indexOf(a.id) === -1))
    .sort((x, y) => (x.sort || 0) - (y.sort || 0));
}

// 一顆動作按鈕：按下去先問一次，需要填一句話的就先讓你填
function actionButton(a, obj, row, primary) {
  const b = el('button', 'btn' + (primary ? ' pri' : ' quiet'));
  b.type = 'button';
  b.append(icon(a.icon || 'check'), el('span', '', a.label));
  b.addEventListener('click', () => runAction(a, obj, row, b));
  return b;
}

// 比較長、或分好幾行的回報，一律用可以複製的視窗（瀏覽器的 alert 不給選取也不給複製）。
// 短短一句話的還是用 alert，不用多開一個抽屜。
function showResult(title, text, tip) {
  const body = String(text == null ? '' : text);
  if (body.indexOf(nlText) !== -1 || body.length > 120) return resultDrawer(title, body, tip);
  alert(body);
  return null;
}

// 挑一個原因再填說明（動作的 choices）。回傳「原因｜說明」，按取消回 null。
function chooseDrawer(action, title) {
  return new Promise((resolve) => {
    const d = ensureDrawer();
    const spec = action.choices || {};
    const items = spec.items || [];
    d.title.replaceChildren(el('span', '', action.label + '　' + title));
    d.tools.replaceChildren();
    d.body.replaceChildren();
    if (spec.label) d.body.append(hint(spec.label));

    let chosen = null;
    const detail = el('textarea');
    detail.rows = 3;
    detail.style.cssText = 'font:inherit;font-size:13.5px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);width:100%;margin-top:4px';
    const detailWrap = el('div');
    detailWrap.style.cssText = 'margin:10px 0 0';
    detailWrap.hidden = true;
    const detailLabel = el('label', '');
    detailLabel.style.cssText = 'display:block;font-size:12.5px;color:var(--muted)';
    detailWrap.append(detailLabel, detail);

    const msg = el('p', 'err');
    msg.hidden = true;
    const go0 = el('button', 'btn pri');
    go0.type = 'button';
    go0.disabled = true;
    go0.append(icon('check'), el('span', '', '確認'));

    items.forEach((it) => {
      const wrap = el('label');
      wrap.style.cssText = 'display:flex;gap:8px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--line-soft);cursor:pointer';
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'reason';
      radio.style.cssText = 'margin-top:4px;accent-color:var(--accent);cursor:pointer';
      const box = el('div');
      const t = el('div', '', it.label || it.value);
      t.style.cssText = 'font-size:13.5px';
      box.append(t);
      if (it.help) {
        const h = el('div', '', it.help);
        h.style.cssText = 'font-size:12px;color:var(--muted);margin-top:2px';
        box.append(h);
      }
      radio.addEventListener('change', () => {
        chosen = it;
        detailWrap.hidden = false;
        detailLabel.textContent = it.detail || '補充說明';
        go0.disabled = false;
        msg.hidden = true;
        detail.focus();
      });
      wrap.append(radio, box);
      d.body.append(wrap);
    });
    d.body.append(detailWrap, msg);

    const bar = el('div');
    bar.style.cssText = 'display:flex;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
    let done = false;
    go0.addEventListener('click', () => {
      if (!chosen) return;
      const text = detail.value.trim();
      if (chosen.need && !text) { msg.hidden = false; msg.textContent = '這一項要寫清楚，這段會原文寄給對方。'; detail.focus(); return; }
      if (action.confirm && !window.confirm(action.confirm)) return;
      done = true;
      d.hide();
      resolve(chosen.value + (text ? '｜' + text : ''));
    });
    const cancel = el('button', 'btn quiet');
    cancel.type = 'button';
    cancel.textContent = '取消';
    cancel.addEventListener('click', () => { d.hide(); if (!done) { done = true; resolve(null); } });
    bar.append(go0, cancel);
    d.body.append(bar);
    d.scrim.classList.add('on');
    d.drawer.classList.add('on');
    d.body.scrollTop = 0;
    // 用叉叉或 Esc 關掉也要當成取消
    setTimeout(() => {
      const watch = setInterval(() => {
        if (done) { clearInterval(watch); return; }
        if (!d.drawer.classList.contains('on')) { clearInterval(watch); done = true; resolve(null); }
      }, 300);
    }, 400);
  });
}

// 動作做完的回報：用抽屜顯示而不是 alert，因為有些回報（例如「送理事會審核」要貼到 LINE 的那一段）
// 需要整段複製；瀏覽器的 alert 不給選取也不給複製（2026-12-19 補）。
function resultDrawer(title, text, tip) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', title));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  if (tip) d.body.append(hint(tip));
  const area = el('textarea');
  area.value = String(text || '');
  area.rows = Math.min(22, Math.max(6, String(text || '').split('\n').length + 2));
  area.readOnly = true;
  area.style.cssText = 'font:inherit;font-size:13.5px;line-height:1.8;padding:10px 12px;border:1px solid var(--line);' +
    'border-radius:8px;background:var(--sub);color:var(--ink);width:100%;resize:vertical;white-space:pre-wrap';
  area.addEventListener('focus', () => area.select());
  d.body.append(area);

  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const msg = el('p', 'hint');
  msg.hidden = true;
  const copy = el('button', 'btn pri');
  copy.type = 'button';
  copy.append(icon('doc'), el('span', '', '複製全部'));
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(area.value);
      msg.hidden = false; msg.className = 'hint'; msg.textContent = '複製好了，直接貼到 LINE 或信件就可以。';
    } catch (err) {
      area.focus(); area.select();
      msg.hidden = false; msg.className = 'err'; msg.textContent = '瀏覽器不讓我直接複製，已經幫你選起來了，請按 Ctrl+C。';
    }
  });
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '關閉';
  close.addEventListener('click', () => d.hide());
  bar.append(copy, close);
  d.body.append(bar, msg);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
  setTimeout(() => area.focus(), 60);
  return d;
}

async function runAction(a, obj, row, button) {
  let note = null;
  // 有 choices 的動作（例如「退回申請」）：挑一個原因、再填說明，不要用 prompt 擠在一起
  if (a.choices && (a.choices.items || []).length) {
    const picked = await chooseDrawer(a, String(row.title || row.id));
    if (picked === null) return;
    note = picked;
  } else if (a.note) {
    const asked = window.prompt((a.note.label || '請輸入說明') + (a.note.required ? '（必填）' : '（可留白）'), '');
    if (asked === null) return; // 按了取消
    note = asked.trim();
    if (a.note.required && !note) { alert('這個動作需要填一句話。'); return; }
  } else if (a.confirm && !window.confirm(a.confirm)) {
    return;
  }
  const label = String(row.title || row.id);
  const before = button.textContent;
  button.disabled = true;
  button.replaceChildren(el('span', '', '處理中…'));
  const result = await appsScript({
    action: 'recordAction', token: sessionStorageToken(),
    action_id: a.id, object: obj.id, id: row.id, note: note,
  });
  button.disabled = false;
  if (!result || !result.ok) {
    button.replaceChildren(icon(a.icon || 'check'), el('span', '', before));
    alert('沒有成功：' + ((result && (result.message || result.error)) || '未知原因') +
      (result && result.error === 'status_changed' ? '\n\n（這一筆的狀態已經被改過了，重新整理看看最新狀況。）' : ''));
    return;
  }
  dropRowsCache(obj.id);
  const text = String(result.message || '已處理。');
  // 多行的回報多半是要拿去貼的（送理事會審核的那段、繳費通知內容…）：用可以選取、可以複製的視窗
  if (text.indexOf('\n') !== -1 || text.length > 120) {
    resultDrawer(label + '　' + a.label, text, '下面這段可以整段複製，貼到 LINE 或信件裡。');
    if (current === 'approvals') viewApprovals(); else go(current);
    return;
  }
  alert(label + '：' + text);
  if (drawerEls) drawerEls.hide();
  if (current === 'approvals') viewApprovals(); else go(current);
}

// 相關紀錄：哪些資料要跟著帶出來、用哪個欄位對上，都是設定庫決定的
async function loadRelated(obj, row, box) {
  const holder = el('div');
  box.append(holder);
  const result = await db('related', { object: obj.id, id: row.id });
  if (!result.ok || !result.sections || !result.sections.length) return;
  result.sections.forEach((sec) => {
    if (!sec.rows.length) return;
    const h = el('h3', '', '');
    h.style.margin = '14px 0 6px';
    h.style.fontSize = '13.5px';
    h.append(icon(sec.icon), el('span', '', sec.section + '（' + sec.rows.length + '）'));
    holder.append(h);
    const cols = sec.fields.length ? sec.fields.slice(0, 4) : [{ key: 'title', label: '內容' }];
    holder.append(tableOf(cols.map((f) => f.label), sec.rows.slice(0, 20).map((r) => cols.map((f) => {
      const v = r.data ? r.data[f.key] : '';
      return v == null ? '' : Array.isArray(v) ? v.length + ' 項' : String(v);
    }))));
    if (sec.rows.length > 20) holder.append(el('p', 'hint', '…共 ' + sec.rows.length + ' 筆'));
  });
}

// ── 系統設定（唯讀）────────────────────────────────────
function viewSetup() {
  $('crumb').textContent = '設定 › 系統設定';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  box.append(el('h1', 'page', '系統設定'), el('p', '', '這些定義放在 worker/meta.mjs，改過之後在試算表按「同步：更新設定庫」就生效'));
  head.append(box);
  main.append(head);

  const tabs = el('div', 'tabs');
  const sheet = el('div', 'sheet');
  const panes = {
    objects: () => tableOf(['代號', '名稱', '編號規則', '資料來源', '欄位數', '狀態'], META.objects.map((o) => [
      mono(o.id), o.label, mono(o.idRule || '—'), sourceText(o.source), String(o.fields.length), tagOf('ok', '使用中'),
    ])),
    fields: () => {
      const wrap = el('div');
      wrap.append(hint('「隱私」決定誰看得到：公開＝官網、登入後＝會員、秘書處＝只有管理台、只比對＝任何畫面都拿不到。「核准後」決定單據過了某個狀態還能不能改。'));
      META.objects.forEach((o) => {
        wrap.append(el('h3', '', o.label));
        wrap.append(tableOf(['代號', '名稱', '型別', '必填', '隱私', '核准後', '列表'], o.fields.map((f) => [
          mono(f.key), f.label, tagOf('plain', f.type), f.required ? '✓' : '—',
          chipOf(f.privacy), f.lockAfter && f.lockAfter.mode ? tagOf(f.lockAfter.mode === 'locked' ? 'alert' : 'plain', { locked: '鎖住', tracked: '留紀錄', append: '只能補', reverse_only: '只能沖銷', open: '可改' }[f.lockAfter.mode] || f.lockAfter.mode) : tagOf('plain', '可改'),
          f.inList ? '✓' : '—',
        ])));
      });
      return wrap;
    },
    relations: () => tableOf(['代號', '來源', '目標', '種類', '子表或獨立', '刪除時'], (META.relations || []).map((r) => [
      mono(r.id), labelOf(r.from), labelOf(r.to), r.kind,
      tagOf(r.embed === 'child' ? 'info' : 'plain', r.embed === 'child' ? '子表' : '獨立'),
      { restrict: '不准刪', cascade: '一起刪', set_null: '留空' }[r.onDelete] || r.onDelete,
    ])),
    menus: () => {
      const wrap = el('div');
      wrap.append(hint('一張表管五個地方：官網頂部、會員專區、志工專區、管理台左欄、LINE 圖文選單。'));
      const areas = { site: '官網頂部', portal: '會員專區', volunteer: '志工專區', admin: '管理台左欄', line: 'LINE 圖文選單' };
      Object.keys(areas).forEach((area) => {
        const rows = (META.menus || []).filter((m) => m.area === area);
        if (!rows.length) return;
        wrap.append(el('h3', '', areas[area]));
        wrap.append(tableOf(['名稱', '種類', '指向', '誰看得到'], rows.map((m) => [
          m.label, { page: '頁面', object: '資料', view: '檢視', url: '外部連結', action: '動作' }[m.kind] || m.kind,
          mono(m.target || '—'), (m.roles && m.roles.length ? m.roles.join('、') : '所有人'),
        ])));
      });
      return wrap;
    },
  };
  panes.settings = () => {
    const wrap = el('div');
    wrap.append(hint('這些是「換個值就好」的設定：文案、天數、金額門檻、開關。點大類展開再改，改了按儲存，會寫回試算表的「設定」工作表並同步到這裡，同時留下紀錄。文案改壞了把內容清空，就會回到系統預設的那一份。'));

    // 搜尋框：打字就跨所有大類找，有符合的自動展開
    const search = el('div', 'find');
    search.style.cssText = 'margin:4px 0 14px;width:320px;max-width:100%';
    const si = el('input');
    si.type = 'search';
    si.placeholder = '搜尋設定或文案（例：訂單、提醒、簽名）';
    search.append(icon('find'), si);
    wrap.append(search);

    const holder = el('div');
    wrap.append(holder);

    db('settings-list').then((result) => {
      holder.replaceChildren();
      if (!result.ok) return holder.append(el('p', 'err', '讀不到：' + (result.message || result.error)));
      const groups = {};
      const order = [];
      (result.rows || []).forEach((r) => {
        const g = r.group_name || '一般';
        if (!groups[g]) { groups[g] = []; order.push(g); }
        groups[g].push(r);
      });
      // 一般設定排前面、文案排後面，各自照名稱順序
      const isTpl = (g) => (g.indexOf('文案') === 0 ? 1 : 0);
      order.sort((x, y) => isTpl(x) - isTpl(y) || x.localeCompare(y, 'zh-Hant'));

      const open = {};
      const render = (keyword) => {
        holder.replaceChildren();
        const word = String(keyword || '').trim().toLowerCase();
        const hit = (r) => !word
          || String(r.key || '').toLowerCase().indexOf(word) !== -1
          || String(r.value || '').toLowerCase().indexOf(word) !== -1
          || String(r.help || '').toLowerCase().indexOf(word) !== -1;
        let found = 0;
        try {
          order.forEach((g) => {
            const rows = groups[g].filter(hit);
            if (!rows.length) return;
            found += rows.length;
            const isOpen = word ? true : Boolean(open[g]); // 搜尋時全部攤開
            const head = el('button', 'nav group' + (isOpen ? ' open' : ''));
            head.type = 'button';
            head.style.cssText = 'width:100%;margin-top:2px';
            const n = el('span', 'n', String(rows.length));
            const caret = el('span', 'caret', isOpen ? '－' : '＋');
            caret.style.marginLeft = '8px'; // 不要跟右邊的筆數搶同一個 auto 邊界
            head.append(icon(isTpl(g) ? 'doc' : 'gear'), el('span', '', g), n, caret);
            head.addEventListener('click', () => { open[g] = !isOpen; render(si.value); });
            holder.append(head);
            if (!isOpen) return;
            const box = el('div');
            box.style.cssText = 'margin:2px 0 10px 12px;padding:8px 0 6px 14px;border-left:2px solid var(--line-soft)';
            rows.forEach((r) => box.append(settingRow(r)));
            holder.append(box);
          });
        } catch (err) {
          // 畫不出來時要說話，不要留一片空白（2026-11-17 踩過這個坑）
          holder.append(el('p', 'err', '這一頁畫到一半出錯了：' + (err && err.message ? err.message : err)));
          console.error('[管理台] 設定頁', err);
          return;
        }
        if (!found) {
          holder.append(el('div', 'empty', word
            ? '沒有符合「' + String(keyword).trim() + '」的設定或文案。'
            : '設定表目前是空的。到試算表「設定」工作表加一列，或按一次「同步：更新設定庫」。'));
        }
      };
      si.addEventListener('input', () => render(si.value));
      render('');
    });
    return wrap;
  };
  const names = { objects: ['物件', 'cube'], fields: ['欄位', 'rows'], relations: ['關聯', 'link'], menus: ['選單', 'menu'], settings: ['設定與文案', 'gear'] };
  Object.keys(panes).forEach((key, i) => {
    const b = el('button', 'tab' + (i ? '' : ' on'));
    b.type = 'button';
    b.append(icon(names[key][1]), el('span', '', names[key][0]));
    b.addEventListener('click', () => {
      tabs.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === b));
      sheet.replaceChildren(panes[key]());
    });
    tabs.append(b);
  });
  sheet.replaceChildren(panes.objects());
  main.append(tabs, sheet);
}

const mono = (text) => { const s = el('span', 'mono', text); return s; };
const tagOf = (kind, text) => el('span', 'tag ' + kind, text);
const chipOf = (privacy) => {
  const p = PRIVACY[privacy];
  return p ? el('span', 'chip ' + p[1], p[0]) : el('span', 'chip', privacy || '');
};
const labelOf = (objectId) => {
  const o = (META.objects || []).find((x) => x.id === objectId);
  return o ? o.label : objectId;
};
const sourceText = (source) => {
  if (!source || source === 'd1') return '資料庫';
  if (source.indexOf('sheet:') === 0) return '試算表：' + source.slice(6);
  if (source.indexOf('compute:') === 0) return '程式計算';
  return source;
};

function tableOf(headers, rows) {
  const tw = el('div', 'tw');
  const table = el('table');
  table.append(headerRow(headers));
  const body = el('tbody');
  rows.forEach((cells) => {
    const tr = el('tr');
    cells.forEach((c) => {
      const td = el('td');
      if (c instanceof Node) td.append(c);
      else td.textContent = c == null ? '' : String(c);
      tr.append(td);
    });
    body.append(tr);
  });
  table.append(body);
  tw.append(table);
  return tw;
}

// ── 同步狀態 ────────────────────────────────────────────
async function viewSync() {
  $('crumb').textContent = '設定 › 同步狀態';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  box.append(el('h1', 'page', '同步狀態'), el('p', '', '試算表 → 官網資料庫。方向只有一個，資料庫是鏡像'));
  head.append(box);
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  sheet.append(hint('大部分資料的正本已經在這個資料庫了，不需要同步；剩下還放在試算表的（活動建檔）與算出來的公開名單，每天早上自動更新一次。改過設定庫的定義之後，按「更新設定庫」。'));

  // 試算表選單上的兩件事，搬到這裡
  const tools = el('div');
  tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 16px';
  const out = el('p', 'hint');
  out.hidden = true;
  const toolBtn = (label, tool, confirmText) => {
    const b = el('button', 'btn' + (tool === 'reseed' ? ' pri' : ''));
    b.type = 'button';
    b.append(icon('check'), el('span', '', label));
    b.addEventListener('click', async () => {
      if (confirmText && !window.confirm(confirmText)) return;
      const old = b.textContent;
      b.disabled = true;
      b.replaceChildren(el('span', '', '執行中…'));
      out.hidden = false;
      out.className = 'hint';
      out.textContent = label + '：執行中，請稍候…';
      const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: tool });
      b.disabled = false;
      b.replaceChildren(icon('check'), el('span', '', old));
      if (!r || !r.ok) {
        out.className = 'err';
        out.textContent = label + '：沒有成功 — ' + ((r && (r.message || r.error)) || '未知原因');
        return;
      }
      out.className = 'hint';
      out.textContent = r.text || '完成';
      dropRowsCache();
      if (tool === 'reseed') {
        const meta = await db('meta');
        if (meta.ok) { META = meta; buildNav(); }
      }
      viewSync();
    });
    return b;
  };
  tools.append(toolBtn('更新設定庫', 'reseed'));
  tools.append(toolBtn('立刻同步', 'sync', '把還放在試算表的資料推上來（活動建檔、公開名單這些）。要繼續嗎？'));
  sheet.append(tools, out);

  const fresh = await db('stats');
  STATS = fresh;
  if (!fresh.ok) { sheet.append(el('p', 'err', '讀不到：' + (fresh.message || fresh.error))); main.append(sheet); return; }
  sheet.append(tableOf(['資料', '筆數', '最近同步', '來源'], fresh.objects.map((o) => [
    o.label, el('span', 'num mono', String(o.count)), mono(o.sync ? fmtDate(o.sync.at) : '—'),
    o.sync ? o.sync.source : tagOf('plain', '尚未同步'),
  ])));
  main.append(sheet);
}

// ── 開場：已經登入過就直接進去 ──────────────────────────
(async () => {
  const s = session.get();
  if (!s || !s.token) return;
  const me = await db('me').catch(() => null);
  if (me && me.ok && mayEnter(me)) start(me);
  else session.clear();
})();

// ── 申請審核：所有還沒處理的申請集中在這裡 ──────────────
async function viewApprovals() {
  $('crumb').textContent = '工作 › 申請審核';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const sub = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '申請審核'), sub);
  head.append(box);
  main.append(head);

  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  const result = await db('pending');
  if (!result.ok) { sub.textContent = ''; sheet.append(el('p', 'err', '讀不到：' + (result.message || result.error))); return; }
  PENDING_COUNT = result.rows.length;
  buildNav();
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('on', b.dataset.key === 'approvals'));
  sub.textContent = result.rows.length + ' 件等著處理';
  if (result.stale) {
    const warn = el('p', 'err');
    warn.textContent = '設定庫還沒更新，這一頁現在用的是舊的判斷方式（所以狀態還空白的新申請、請款不一定看得到）。' +
      '請到試算表按「同步 → 更新設定庫」，再回來重新整理。';
    sheet.append(warn);
  }
  sheet.append(hint(result.stale ? '更新設定庫之後，這一頁只會放「等你下一步動作」的東西。' : '這一頁只放「等你下一步動作」的東西：' +
    (result.kinds || []).map((k) => k.label + '（' + k.statuses.concat(k.blank ? ['還沒填狀態的'] : []).join('、') + '）').join('　·　') +
    '。等對方付款、等理事長簽核那種不算，參考用的名單（例如潛在會員）也不會進來。'));
  if (!result.rows.length) { sheet.append(el('div', 'empty', '目前沒有等你處理的事情。')); return; }

  // 搜尋：姓名、編號、狀態、資料種類都比對
  const holder = el('div');
  sheet.append(holder);
  const textOf = (r) => [r.id, r.title, r.status, r.label].map((x) => String(x == null ? '' : x)).join(' ').toLowerCase();
  setPageSearch((v) => paintKinds(v), '搜尋待辦（姓名、編號、狀態…）');
  paintKinds('');

  function paintKinds(keyword) {
  const word = String(keyword || '').trim().toLowerCase();
  const shown = word ? result.rows.filter((r) => textOf(r).indexOf(word) !== -1) : result.rows;
  holder.replaceChildren();
  sub.textContent = shown.length + ' 件等著處理' + (word ? '（共 ' + result.rows.length + '）' : '');
  if (!shown.length) { holder.append(el('div', 'empty', '沒有符合「' + keyword + '」的待辦。')); return; }
  const byKind = {};
  shown.forEach((r) => { (byKind[r.object_id] = byKind[r.object_id] || []).push(r); });
  Object.keys(byKind).forEach((objectId) => {
    const rows = byKind[objectId];
    const title = el('h3', '', rows[0].label + '（' + rows.length + '）');
    title.style.margin = '18px 0 8px';
    title.style.fontSize = '14px';
    holder.append(title);
    const obj = (META.objects || []).find((o) => o.id === objectId);
    // 設定庫可以指定這一種資料要多看哪幾欄（例如會費的匯款後五碼，對帳時不用再點進去）
    const cols = (result.columns || {})[objectId] || [];
    const table = tableOf(['編號', '內容'].concat(cols.map((c) => c.label)).concat(['狀態', '最後更新', '']),
      rows.map((r) => [mono(r.id), r.title || '']
        .concat(cols.map((c) => {
          const v = (r.extra || {})[c.key];
          return v == null || v === '' ? '' : /金額|費用/.test(c.label) ? nt(v) + ' 元' : String(v);
        }))
        .concat([tagOf('warn', r.status || '新送來的'), mono(fmtDate(r.updated_at)), ''])));
    // 點一列就從右邊滑出完整內容；最後一欄直接放可以按的動作，常用的不必先點開
    Array.from(table.querySelectorAll('tbody tr')).forEach((tr, i) => {
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', () => openById(rows[i].object_id, rows[i].id));
      if (!obj) return;
      const acts = actionsFor(objectId, rows[i]);
      if (!acts.length) return;
      const cell = tr.lastElementChild;
      cell.style.cssText = 'text-align:right;white-space:nowrap';
      const bar = el('span');
      bar.style.cssText = 'display:inline-flex;gap:6px;justify-content:flex-end';
      bar.addEventListener('click', (e) => e.stopPropagation()); // 按按鈕不要順便把抽屜打開
      acts.forEach((a, n) => bar.append(actionButton(a, obj, rows[i], n === 0)));
      cell.replaceChildren(bar);
    });
    holder.append(table);
    const go2 = el('button', 'btn quiet');
    go2.type = 'button';
    go2.append(el('span', '', '到「' + rows[0].label + '」看全部'));
    go2.addEventListener('click', () => go('o:' + objectId));
    holder.append(go2);
  });
  }
}

// 由物件代號與編號開啟抽屜（申請審核那類「跨物件的清單」會用到）
async function openById(objectId, id) {
  const obj = (META.objects || []).find((o) => o.id === objectId);
  if (!obj) return;
  const result = await db('get', { object: objectId, id: id });
  if (result.ok && result.row) openDrawer(obj, result.row);
}

// 把各種寫法的日期轉成 <input type="date"> 吃得下的格式；轉不出來回空字串
function forDateInput(value, type) {
  const text = String(value).trim();
  if (!text) return '';
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})([T ](\d{1,2}):(\d{2}))?/.exec(text);
  if (!iso) {
    // 沒有四位數年份就不要猜（例如「11/18」會被 JavaScript 當成 2001 年），留給文字框原樣保存
    if (!/\d{4}/.test(text)) return '';
    const d = new Date(text);
    if (isNaN(d.getTime())) return '';
    const pad = (n) => ('0' + n).slice(-2);
    const day = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    return type === 'date' ? day : day + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  const pad = (n) => ('0' + Number(n)).slice(-2);
  const day = iso[1] + '-' + pad(iso[2]) + '-' + pad(iso[3]);
  if (type === 'date') return day;
  return day + 'T' + (iso[5] ? pad(iso[5]) + ':' + iso[6] : '00:00');
}

// ── 狀態分頁 ────────────────────────────────────────────
// main＝算在主要名單那一頁的狀態（設定庫 status 欄的 options.main）。
// 其餘狀態不預先列舉：資料裡出現什麼就開什麼分頁，所以「已停權」「無回應/失效」這種寫法都認得。
// active：__main＝主要名單、__all＝全部、其餘＝只看那一個狀態。
function matchStatus(value, active, main, groups) {
  if (active === '__all') return true;
  if (active === '__main') return (main || []).indexOf(value) !== -1;
  const members = groups && groups[active];
  if (members) return members.indexOf(value) !== -1;
  return value === active;
}

// 幾個狀態併成同一個分頁時，回傳它要掛在哪一個分頁底下
function statusTabOf(value, groups) {
  const names = Object.keys(groups || {});
  for (let i = 0; i < names.length; i++) {
    if (groups[names[i]].indexOf(value) !== -1) return names[i];
  }
  return value;
}

// 資料裡實際出現、而且不算主要名單的狀態，照人數多的排前面
// main 以外的狀態各開一頁。order 指定了順序的照它排，其餘照筆數多的在前面。
function asideStatuses(values, main, groups, order) {
  const count = {};
  values.forEach((v) => {
    if ((main || []).indexOf(v) !== -1) return;
    const tab = statusTabOf(v, groups);
    count[tab] = (count[tab] || 0) + 1;
  });
  const want = (order || []).slice(); // 指定過順序的一定顯示，0 筆也看得到
  const rest = Object.keys(count).filter((v) => want.indexOf(v) === -1).sort((a, b) => count[b] - count[a]);
  return want.concat(rest).map((v) => ({ value: v, count: count[v] || 0 }));
}

// ── 一格裡好幾個標籤（例如來源「交流日；購書」）────────────
// 拆成一個個，前後空白去掉，空的不算
// 雲端硬碟的圖檔連結 → 縮圖網址（看不出來就回 null）
function driveThumb(url) {
  const m = /\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(url) || /[?&]id=([A-Za-z0-9_-]{10,})/.exec(url);
  return m ? 'https://drive.google.com/thumbnail?id=' + m[1] + '&sz=w400' : null;
}

function tagsIn(value) {
  return String(value == null ? '' : value)
    .split('；').map((x) => x.trim()).filter(Boolean);
}

// 選了好幾個標籤時，符合其中任何一個就算（聯集，不是交集）
function matchTags(tags, wanted) {
  if (!wanted || !wanted.length) return true;
  return tags.some((t) => wanted.indexOf(t) !== -1);
}

// ── 複製聯絡方式 ────────────────────────────────────────
// 產生用逗號隔開的一串，直接貼進 Gmail 的收件者欄就會自動變成一個個收件人。
// 已取消訂閱的人會自動排除，重複的只留一個。
// 挑出要貼出去的聯絡方式：排除取消訂閱、空白與重複
function contactList(obj, picked, field) {
  const optOut = obj.fields.some((f) => f.key === 'opt_out');
  const seen = {};
  const values = [];
  let skippedOptOut = 0;
  let skippedEmpty = 0;
  let dup = 0;
  picked.forEach((r) => {
    if (optOut) {
      const no = String(r.data.opt_out == null ? '' : r.data.opt_out).trim();
      if (no && no !== '否' && no !== 'false' && no !== '0') { skippedOptOut++; return; }
    }
    const v = String(r.data[field.key] == null ? '' : r.data[field.key]).trim();
    if (!v) { skippedEmpty++; return; }
    const key = v.toLowerCase();
    if (seen[key]) { dup++; return; }
    seen[key] = true;
    values.push(v);
  });
  return { values: values, skippedOptOut: skippedOptOut, skippedEmpty: skippedEmpty, dup: dup };
}

function copyContacts(obj, picked, field) {
  const picked0 = contactList(obj, picked, field);
  const values = picked0.values;
  const skippedOptOut = picked0.skippedOptOut;
  const skippedEmpty = picked0.skippedEmpty;

  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '複製' + field.label + '（' + values.length + ' 位）'));
  d.body.replaceChildren();

  const note = el('p', 'hint');
  note.append(icon('info'), el('span', '', field.type === 'email'
    ? '貼到 Gmail 的收件者欄會自動變成一個個收件人。一次寄很多人請放在「密件副本」，收件人之間才看不到彼此。Gmail 一天最多 500 位，建議一次 50 位以內分批寄。'
    : '用逗號隔開的電話清單，可以貼到試算表或簡訊群發工具。'));
  d.body.append(note);

  const area = el('textarea');
  area.value = values.join(', ');
  area.rows = 10;
  area.style.cssText = 'font:inherit;font-size:13px;line-height:1.8;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%;resize:vertical';
  d.body.append(area);

  const lines = [];
  if (skippedOptOut) lines.push('已排除取消訂閱的 ' + skippedOptOut + ' 位');
  if (skippedEmpty) lines.push('沒有填' + field.label + '的 ' + skippedEmpty + ' 位沒有列入');
  const dup = picked0.dup;
  if (dup > 0) lines.push('重複的 ' + dup + ' 筆只留一個');
  if (lines.length) {
    const small = el('p', '', lines.join('；'));
    small.style.cssText = 'font-size:12.5px;color:var(--muted);margin-top:8px';
    d.body.append(small);
  }

  // 信末要附的退訂說明：直接給一段可以貼的字
  const tail = el('div');
  tail.style.cssText = 'margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  tail.append(el('label', '', '信末建議附上這一段（法規與禮貌）'));
  const tailText = el('textarea');
  tailText.rows = 3;
  tailText.value = '如果不想再收到我們的活動與課程通知，請到 ' + location.origin + '/unsubscribe.html 取消訂閱。';
  tailText.style.cssText = 'font:inherit;font-size:13px;line-height:1.8;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%;margin-top:6px';
  tail.append(tailText);
  d.body.append(tail);

  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;margin-top:14px';
  const copy = el('button', 'btn pri');
  copy.type = 'button';
  copy.append(icon('check'), el('span', '', '複製'));
  const said = el('span', '', '');
  said.style.cssText = 'font-size:12.5px;color:var(--muted);align-self:center';
  copy.addEventListener('click', async () => {
    area.select();
    try {
      await navigator.clipboard.writeText(area.value);
      said.textContent = '複製好了，去 Gmail 貼上就可以。';
    } catch (err) {
      said.textContent = '瀏覽器不讓我直接複製，請按 Ctrl+C。';
    }
  });
  bar.append(copy, said);
  d.body.append(bar);

  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}

// ── 新增與修改 ──────────────────────────────────────────
// 表單是照設定庫的欄位長出來的，所以加一個欄位不用改這裡的程式。
// 照設定庫的編號規則想一個新編號，例如 B{yyMMdd}{seq:3} → B261122003
// 只看現有資料中同前綴的最大號碼，所以不會跟既有的撞號。
function nextIdFrom(rule, rows, key) {
  if (!rule) return '';
  const now = new Date();
  const p = (n) => ('0' + n).slice(-2);
  const prefix = String(rule).replace(/\{seq:\d+\}/, '')
    .replace('{yyMMdd}', String(now.getFullYear()).slice(2) + p(now.getMonth() + 1) + p(now.getDate()))
    .replace('{yyyyMMdd}', String(now.getFullYear()) + p(now.getMonth() + 1) + p(now.getDate()))
    .replace('{roc}', String(now.getFullYear() - 1911));
  if (/\{[a-z]+\}/i.test(prefix)) return ''; // 還有看不懂的變數（例如 {city}）就不猜
  const m = /\{seq:(\d+)\}/.exec(String(rule));
  const width = m ? Number(m[1]) : 3;
  let max = 0;
  (rows || []).forEach((r) => {
    const v = String((r.data && r.data[key]) || '').trim();
    if (v.indexOf(prefix) !== 0) return;
    const n = Number(v.slice(prefix.length));
    if (n > max) max = n;
  });
  return prefix + ('000000' + (max + 1)).slice(-width);
}

function openForm(obj, row, allRows) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', (row ? '編輯' : '新增') + obj.label));
  d.body.replaceChildren();
  const data = (row && row.data) || {};
  const inputs = {};

  const note = el('p', 'hint');
  note.append(icon('info'), el('span', '', '星號是必填。灰掉的欄位是系統算的或規定不能改的。存檔會留痕，改前改後都看得到。'));
  d.body.append(note);

  obj.fields.forEach((f) => {
    if (f.type === 'sequence') return; // 系統自己編的號碼
    const fld = el('div', 'fld');
    const label = el('label');
    label.append(el('span', '', f.label + (f.required ? ' ✱' : '')));
    const p = PRIVACY[f.privacy];
    if (p) label.append(el('span', 'chip ' + p[1], p[0]));
    const mode = f.lockAfter && f.lockAfter.mode;
    const had = data[f.key] != null && String(data[f.key]).trim() !== '';
    const frozen = Boolean(row) && had && (mode === 'locked' || mode === 'reverse_only');
    if (frozen) label.append(el('span', 'chip', mode === 'locked' ? '不能改' : '只能沖銷'));
    if (mode === 'append' && had) label.append(el('span', 'chip', '只能往後接'));
    fld.append(label);

    let input;
    if (f.type === 'select' && f.options && Array.isArray(f.options.items)) {
      input = el('select');
      const blank = el('option', '', '（不填）');
      blank.value = '';
      input.append(blank);
      f.options.items.forEach((item) => { const o = el('option', '', item); o.value = item; input.append(o); });
    } else if (f.type === 'textarea' || f.type === 'json') {
      input = el('textarea');
      input.rows = 4;
    } else {
      input = el('input');
      input.type = { number: 'number', money: 'number', date: 'date', datetime: 'datetime-local', email: 'email', url: 'url', phone: 'tel' }[f.type] || 'text';
    }
    const raw = data[f.key];
    let shown = raw == null ? '' : typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
    // 新增一筆時，編號那一欄先帶出下一號（可以自己改）
    if (!row && !shown && obj.idRule && f.key === 'id') shown = nextIdFrom(obj.idRule, allRows || [], f.key);
    if (shown && (input.type === 'date' || input.type === 'datetime-local')) {
      const fitted = forDateInput(shown, input.type);
      if (fitted) shown = fitted;
      else input.type = 'text'; // 看不懂的日期就當文字，至少不會把原本的值弄丟
    }
    input.value = shown;
    input.disabled = frozen;
    input.style.cssText = 'font:inherit;font-size:13.5px;line-height:1.7;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:' + (frozen ? 'var(--line-soft)' : 'var(--sub)') + ';color:' + (frozen ? 'var(--muted)' : 'var(--ink)') + ';width:100%;resize:vertical';
    fld.append(input);
    if (/^https?:\/\//.test(shown)) {
      const open = el('a', '', '開啟這個檔案');
      open.href = shown;
      open.target = '_blank';
      open.rel = 'noopener';
      open.style.cssText = 'color:var(--accent);font-size:12px';
      fld.append(open);
    }
    if (f.help) {
      const tip = el('small', '', f.help);
      tip.style.cssText = 'color:var(--muted);font-size:12px;line-height:1.6';
      fld.append(tip);
    }
    inputs[f.key] = { input: input, field: f, frozen: frozen, wrap: fld };
    d.body.append(fld);
  });

  // 只有某一類才出現的欄位：照目前填的值收放，改了（例如把類別改成團體會員）就立刻跟著變
  const nowData = () => {
    const out = Object.assign({}, data);
    Object.keys(inputs).forEach((k) => (out[k] = inputs[k].input.value));
    return out;
  };
  const syncOnly = () => {
    const snapshot = nowData();
    Object.keys(inputs).forEach((k) => {
      const it = inputs[k];
      it.hidden = !fieldFits(it.field, snapshot);
      it.wrap.hidden = it.hidden;
    });
  };
  const watched = {};
  obj.fields.forEach((f2) => { const o4 = f2.only || (f2.options && f2.options.only); if (o4 && o4.field) watched[o4.field] = 1; });
  Object.keys(watched).forEach((k) => { if (inputs[k]) inputs[k].input.addEventListener('change', syncOnly); });
  syncOnly();

  const msg = el('p', 'err');
  msg.hidden = true;
  d.body.append(msg);

  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;margin-top:18px;padding-top:16px;border-top:1px solid var(--line)';
  const save = el('button', 'btn pri');
  save.type = 'button';
  save.append(icon('check'), el('span', '', '儲存'));
  const cancel = el('button', 'btn quiet');
  cancel.type = 'button';
  cancel.textContent = '取消';
  cancel.addEventListener('click', () => { if (row) openDrawer(obj, row); else d.hide(); });
  bar.append(save, cancel);
  d.body.append(bar);

  save.addEventListener('click', async () => {
    const payload = {};
    Object.keys(inputs).forEach((key) => {
      const it = inputs[key];
      if (it.frozen) return;
      if (it.hidden) return; // 這一類用不到的欄位：不送出，原本的值也不會被清掉
      let value = it.input.value;
      // 設定庫說這一欄要補零到幾位（例如收據序號 pad: 6）：打 143 就存成 000143
      const f = obj.fields.find((x) => x.key === key);
      const pad = f && f.options && Number(f.options.pad);
      if (pad && /^\d+$/.test(String(value).trim()) && String(value).trim().length < pad) value = ('0'.repeat(pad) + String(value).trim()).slice(-pad);
      payload[key] = value;
    });
    save.disabled = true;
    msg.hidden = true;
    const result = await db('save', { object: obj.id, id: row ? row.id : '', data: payload });
    dropRowsCache(obj.id);
    save.disabled = false;
    if (!result.ok) {
      msg.textContent = '沒有存成功：' + (result.message || result.error);
      msg.hidden = false;
      return;
    }
    const fresh = await db('get', { object: obj.id, id: result.id });
    if (fresh.ok && fresh.row) openDrawer(obj, fresh.row);
    else d.hide();
    if (current === 'approvals') viewApprovals(); else go(current);
  });

  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}

async function removeRecord(obj, row) {
  if (!confirm('要刪掉「' + (row.title || row.id) + '」嗎？\n\n資料不會真的消失，會標記成已刪除，需要的話救得回來。')) return;
  const result = await db('remove', { object: obj.id, id: row.id });
  dropRowsCache(obj.id);
  if (!result.ok) { alert('刪不掉：' + (result.message || result.error)); return; }
  if (drawerEls) drawerEls.hide();
  go(current);
}

// ── 權限 ────────────────────────────────────────────────
// 三種身分：秘書長什麼都能改、理監事只看財務、志工看個別授權。
// 前兩種在「設定與文案」填會員編號，這一頁管的是第三種。

// ── 收支表 ──────────────────────────────────────────────
// 數字全部從日記帳算出來，和試算表那張收支表同一套規則：
//   4 字頭＝收入、5 字頭＝支出、9 字頭（暫收、暫付、內部轉帳）不進收支，只列待沖轉餘額。
const nt = (n) => (Math.round(Number(n) || 0)).toLocaleString('zh-TW');
const rocOf = (year) => year - 1911;

// 一筆日記帳算哪一類
function ledgerKind(code) {
  const c = String(code == null ? '' : code).trim();
  if (c.indexOf('9') === 0) return 'suspense';
  if (c.indexOf('4') === 0) return 'income';
  if (c.indexOf('5') === 0) return 'expense';
  return 'other';
}

// 日記帳 → 收支表。rows 是 /api/list 回來的那種 { data: {...} }，names 是科目代號對科目名稱
function statementOf(rows, year, names) {
  const want = String(year);
  const group = { income: {}, expense: {}, suspense: {}, other: {} };
  const months = [];
  for (let i = 0; i < 12; i++) months.push({ month: i + 1, income: 0, expense: 0 });
  let n = 0;
  (rows || []).forEach((r) => {
    const d = r.data || r;
    const date = String(d.date == null ? '' : d.date);
    if (date.slice(0, 4) !== want) return;
    n++;
    const code = String(d.code == null ? '' : d.code).trim() || '（沒填科目）';
    const income = Number(d.income) || 0;
    const expense = Number(d.expense) || 0;
    const kind = ledgerKind(code);
    const box = group[kind];
    const name = (names && names[code]) || String(d.code_name == null ? '' : d.code_name).trim();
    const hit = box[code] || (box[code] = { code: code, name: name, income: 0, expense: 0, n: 0 });
    if (!hit.name && name) hit.name = name;
    hit.income += income;
    hit.expense += expense;
    hit.n++;
    const m = Number(date.slice(5, 7));
    if (m >= 1 && m <= 12 && kind !== 'suspense') {
      months[m - 1].income += income;
      months[m - 1].expense += expense;
    }
  });
  const list = (box, by) => Object.keys(box).map((k) => box[k])
    .sort((a, b) => (b[by] - a[by]) || a.code.localeCompare(b.code));
  const income = list(group.income, 'income');
  const expense = list(group.expense, 'expense');
  const other = list(group.other, 'income');
  const suspense = list(group.suspense, 'income');
  const sum = (arr, key) => arr.reduce((t, x) => t + x[key], 0);
  const totalIncome = sum(income, 'income') + sum(other, 'income');
  const totalExpense = sum(expense, 'expense') + sum(other, 'expense');
  return {
    year: Number(year), rows: n,
    income: income, expense: expense, other: other, suspense: suspense,
    totalIncome: totalIncome, totalExpense: totalExpense, balance: totalIncome - totalExpense,
    suspenseLeft: sum(suspense, 'income') - sum(suspense, 'expense'),
    months: months,
  };
}

async function viewStatement() {
  $('crumb').textContent = '財務 › 收支表';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '收支表'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);

  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('數字是從日記帳算出來的：4 字頭進收入、5 字頭進支出，9 字頭（暫收、暫付、內部轉帳）不算收支，只在最後列出待沖轉餘額。決算時一個科目一列抄進財報就好。'));

  // 日記帳與科目名稱
  const got = await db('list', { object: 'journal', limit: 1000 });
  if (!got.ok) { sheet.append(el('p', 'err', '讀不到日記帳：' + (got.message || got.error))); return; }
  const rows = got.rows || [];
  let cursor = got.nextCursor;
  while (cursor && rows.length < 20000) {
    const more = await db('list', { object: 'journal', limit: 1000, cursor: cursor });
    if (!more.ok || !(more.rows || []).length) break;
    rows.push.apply(rows, more.rows);
    cursor = more.nextCursor;
  }
  const names = {};
  const acc = await db('list', { object: 'account', limit: 1000 });
  if (acc.ok) (acc.rows || []).forEach((r) => { if (r.data && r.data.code) names[String(r.data.code).trim()] = r.data.name; });

  const years = {};
  rows.forEach((r) => { const y = String((r.data || {}).date || '').slice(0, 4); if (/^\d{4}$/.test(y)) years[y] = (years[y] || 0) + 1; });
  const yearList = Object.keys(years).sort().reverse();
  sheet.append(hint('資料庫裡的日記帳目前 ' + rows.length + ' 筆（' + yearList.length + ' 個年度）。數字和試算表對不起來時，先到試算表按「同步 → 推上去」再看一次；還是不同就把兩邊的科目金額給我比對。'));
  if (!yearList.length) { info.textContent = '日記帳還沒有資料'; return; }
  let year = yearList[0];

  // 年度與列印
  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px';
  const pickLabel = el('span', '', '年度：');
  pickLabel.style.cssText = 'font-size:12.5px;color:var(--muted)';
  const pick = el('select');
  pick.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink)';
  yearList.forEach((y) => {
    const o = el('option', '', '民國 ' + rocOf(Number(y)) + ' 年（' + y + '）　' + years[y] + ' 筆');
    o.value = y;
    pick.append(o);
  });
  const printBtn = el('button', 'btn quiet');
  printBtn.type = 'button';
  printBtn.append(icon('doc'), el('span', '', '列印這一頁'));
  printBtn.addEventListener('click', () => printArea(out, '全國公寓大廈管理委員聯誼會　民國 ' + rocOf(Number(pick.value)) + ' 年度收支表',
    '單位：新臺幣元　列印日期 ' + new Date().toLocaleDateString('zh-TW')));
  const docBtn = el('button', 'btn quiet');
  docBtn.type = 'button';
  docBtn.append(icon('doc'), el('span', '', '產生 Google 文件'));
  docBtn.title = '照這一頁的數字產生年度收支表的 Google 文件（會議手冊用）';
  bar.append(pickLabel, pick, printBtn, docBtn);
  sheet.append(bar);

  const note = el('p', 'hint');
  note.hidden = true;
  sheet.append(note);
  docBtn.addEventListener('click', async () => {
    docBtn.disabled = true;
    note.hidden = false;
    note.className = 'hint';
    note.textContent = '產生中…';
    const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'statement_doc', year: pick.value });
    docBtn.disabled = false;
    if (!r || !r.ok) {
      note.className = 'err';
      note.textContent = '沒有成功：' + ((r && (r.message || r.error)) || '未知原因');
      return;
    }
    note.textContent = r.text + '（檔案開在新視窗，可以直接「檔案 → 下載 → PDF」或複製到會議手冊）';
    window.open(r.url, '_blank');
  });

  const out = el('div');
  sheet.append(out);

  const table = (title, items, key, total) => {
    const wrap = el('div');
    wrap.style.cssText = 'margin:0 0 22px';
    const h = el('h2', '', title);
    h.style.cssText = 'font-size:14px;margin:0 0 8px;color:var(--ink)';
    wrap.append(h);
    const tw = el('div', 'tw');
    const t = el('table');
    const thead = el('thead');
    const hr = el('tr');
    ['科目代號', '科目名稱', '筆數', '金額', '佔比'].forEach((x) => {
      const th = el('th', '', x);
      if (x === '金額' || x === '佔比' || x === '筆數') th.style.textAlign = 'right';
      hr.append(th);
    });
    thead.append(hr);
    const tb = el('tbody');
    items.forEach((x) => {
      const tr = el('tr');
      tr.append(el('td', '', x.code), el('td', '', x.name || ''));
      const nCell = el('td', '', String(x.n));
      nCell.style.textAlign = 'right';
      const money = el('td', '', nt(x[key]) + ' 元');
      money.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums';
      const share = el('td', '', total ? (Math.round((x[key] / total) * 1000) / 10) + '%' : '');
      share.style.cssText = 'text-align:right;color:var(--muted)';
      tr.append(nCell, money, share);
      tb.append(tr);
    });
    const foot = el('tr');
    const fl = el('td', '', '合計');
    fl.colSpan = 3;
    fl.style.fontWeight = '600';
    const fm = el('td', '', nt(total) + ' 元');
    fm.style.cssText = 'text-align:right;font-weight:600;font-variant-numeric:tabular-nums';
    foot.append(fl, fm, el('td'));
    tb.append(foot);
    t.append(thead, tb);
    makeResizable(t, 'statement.' + title);
    tw.append(t);
    wrap.append(tw);
    return wrap;
  };

  const paint = () => {
    const s = statementOf(rows, year, names);
    info.textContent = '民國 ' + rocOf(s.year) + ' 年度　日記帳 ' + s.rows + ' 筆　收入 ' + nt(s.totalIncome) + ' 元　支出 ' + nt(s.totalExpense) + ' 元　結餘 ' + nt(s.balance) + ' 元';
    out.replaceChildren();

    const cards = el('div', 'tiles');
    [['收入合計', s.totalIncome], ['支出合計', s.totalExpense], ['本年度結餘', s.balance], ['待沖轉（9 字頭）', s.suspenseLeft]].forEach((pair) => {
      const c = el('div', 'tile');
      c.append(el('div', 'k', pair[0]), el('div', 'n', nt(pair[1]) + ' 元'));
      cards.append(c);
    });
    out.append(cards);

    out.append(table('收入（4 字頭）', s.income, 'income', s.income.reduce((t, x) => t + x.income, 0)));
    out.append(table('支出（5 字頭）', s.expense, 'expense', s.expense.reduce((t, x) => t + x.expense, 0)));
    if (s.other.length) {
      const note = el('p', 'err', '有 ' + s.other.length + ' 個科目代號看不出是收入還是支出（不是 4、5、9 開頭），請到日記帳修正：' + s.other.map((x) => x.code).join('、'));
      out.append(note);
    }
    if (s.suspense.length) {
      out.append(table('暫收、暫付與內部轉帳（9 字頭，不計入收支）', s.suspense, 'income', s.suspense.reduce((t, x) => t + x.income, 0)));
      out.append(hint('這一區年底要沖轉成 0。目前餘額（收入減支出）：' + nt(s.suspenseLeft) + ' 元。'));
    }

    // 每個月
    const mw = el('div');
    const mh = el('h2', '', '每個月');
    mh.style.cssText = 'font-size:14px;margin:0 0 8px;color:var(--ink)';
    mw.append(mh);
    const mtw = el('div', 'tw');
    const mt = el('table');
    const mhead = el('thead');
    const mhr = el('tr');
    ['月份', '收入', '支出', '當月結餘', '累計結餘'].forEach((x, i) => {
      const th = el('th', '', x);
      if (i) th.style.textAlign = 'right';
      mhr.append(th);
    });
    mhead.append(mhr);
    const mtb = el('tbody');
    let acc2 = 0;
    s.months.forEach((m) => {
      acc2 += m.income - m.expense;
      if (!m.income && !m.expense) return;
      const tr = el('tr');
      tr.append(el('td', '', m.month + ' 月'));
      [m.income, m.expense, m.income - m.expense, acc2].forEach((v) => {
        const td = el('td', '', nt(v) + ' 元');
        td.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums';
        tr.append(td);
      });
      mtb.append(tr);
    });
    mt.append(mhead, mtb);
    mtw.append(mt);
    mw.append(mtw);
    out.append(mw);
  };

  pick.addEventListener('change', () => { year = pick.value; paint(); });
  paint();
}


// ── 志工積分 ──────────────────────────────────────────
// 規則（2026-12-30 秘書長定）：
//   單次參與：積分＝任務的「積分」欄 × 角色加權（參與紀錄自己填了積分就以它為準）
//   常態參與：類型「常態」，填起算日與每月積分，系統照月份累計到今天（或結束日）
//   年度：照民國年度算，跨年重算（1/1～12/31）
const POINTS_WEIGHTS = { '召集人': 1.5, '副召集人': 1.3, '組長': 1.3, '組員': 1, '現場支援': 0.8 };

function pointsConf() {
  const obj = (META.objects || []).find((o) => o.id === 'participation');
  const conf = (obj && obj.extras && obj.extras.points) || {};
  return {
    weights: conf.weights || POINTS_WEIGHTS,
    roles: conf.roles || Object.keys(conf.weights || POINTS_WEIGHTS),
    monthlyDefault: Number(conf.monthlyDefault) || 2,
  };
}

const rocYear = (y) => Number(y) - 1911;
const yearOfRoc = (roc) => Number(roc) + 1911;
const half = (n) => Math.round((Number(n) || 0) * 2) / 2;   // 積分留到 0.5

// 任務的積分欄可能寫成「5」「5 分」「5分（含交通）」，只取數字
function taskPoints(task) {
  const m = /-?\d+(\.\d+)?/.exec(String((task && (task.points != null ? task.points : task)) || ''));
  return m ? Number(m[0]) : 0;
}

// 常態參與在某一年度裡算幾個月（含頭含尾；還沒結束就算到今天）
function monthsInYear(from, until, year, today) {
  const now = today || new Date();
  const mOf = (v) => {
    const t = String(v || '').slice(0, 10);
    const m = /^(\d{4})-(\d{1,2})/.exec(t);
    return m ? Number(m[1]) * 12 + (Number(m[2]) - 1) : null;
  };
  const start = mOf(from);
  if (start == null) return 0;
  const yFrom = year * 12;
  const yTo = year * 12 + 11;
  const end = mOf(until) != null ? mOf(until) : (now.getFullYear() * 12 + now.getMonth());
  const a = Math.max(start, yFrom);
  const b = Math.min(end, yTo);
  return b < a ? 0 : (b - a + 1);
}

// 一筆參與紀錄在某年度拿幾分
function pointsOfRow(d, tasksByName, conf, year, today) {
  const cf = conf || pointsConf();
  const role = String(d.role || '').trim();
  const weight = cf.weights[role] == null ? 1 : Number(cf.weights[role]);
  if (String(d.kind || '').trim() === '常態') {
    const months = monthsInYear(d.date, d.until, year, today);
    const per = Number(d.monthly) || cf.monthlyDefault;
    return { points: half(months * per * (role ? weight : 1)), months: months, kind: '常態' };
  }
  const year0 = Number(String(d.date || '').slice(0, 4));
  if (year0 !== year) return { points: 0, months: 0, kind: '單次' };
  const typed = Number(d.points);
  if (typed > 0) return { points: half(typed), months: 0, kind: '單次' };
  const base = taskPoints(tasksByName[String(d.task || '').trim()] || null);
  return { points: half(base * weight), months: 0, kind: '單次' };
}

// 整張積分表：每位志工一列
function pointsTable(parts, tasks, volunteers, year, today) {
  const conf = pointsConf();
  const tasksByName = {};
  (tasks || []).forEach((r) => { const d = r.data || r; const n = String(d.name || '').trim(); if (n) tasksByName[n] = d; });
  const byWho = {};
  (parts || []).forEach((r) => {
    const d = r.data || r;
    const who = String(d.who || '').trim();
    if (!who) return;
    const got = pointsOfRow(d, tasksByName, conf, year, today);
    if (!got.points && got.kind === '單次' && Number(String(d.date || '').slice(0, 4)) !== year) return;
    const g = byWho[who] = byWho[who] || { who: who, once: 0, regular: 0, total: 0, rows: [] };
    if (got.kind === '常態') g.regular += got.points; else g.once += got.points;
    g.total = half(g.once + g.regular);
    g.rows.push({ data: d, row: r.data ? r : null, points: got.points, months: got.months, kind: got.kind });
  });
  const info = {};
  (volunteers || []).forEach((r) => {
    const d = r.data || r;
    const key = String(d.nickname || '').trim();
    if (key) info[key] = d;
  });
  return Object.keys(byWho).map((who) => {
    const g = byWho[who];
    const v = info[who] || {};
    return Object.assign(g, { team: String(v.team || ''), status: String(v.status || ''), name: String(v.name || ''), code: String(v.code || '') });
  }).sort((a, b) => b.total - a.total || (a.who < b.who ? -1 : 1));
}


// ── 對帳 ────────────────────────────────────────────────
// 銀行明細（網銀下載的）對日記帳。規則和試算表那張一樣：同方向、同金額、日期相差 3 天內；
// 填了「銀行列號」就當作已指定；同一個「付款批號」的幾筆合併成一筆去對。
// LINE Pay：本會沒有 LINE Pay 帳戶，是秘書長從銀行領現金、再用自己的 LINE Pay 轉給請款人，
// 所以這種付款方式不跟銀行一筆一筆對，改成整個月「現金取款合計」對「代付支出合計」。
const CASH_METHODS = ['LINE Pay', '現金', 'linepay', 'LINEPAY'];
const RECON_DAYS = 3;

function reconDir(income, expense) {
  return (Number(income) || 0) > 0 ? 'in' : 'out';
}
function reconAmount(income, expense) {
  const i = Number(income) || 0;
  return i > 0 ? i : (Number(expense) || 0);
}
function daysApart(a, b) {
  const x = new Date(String(a || '').slice(0, 10));
  const y = new Date(String(b || '').slice(0, 10));
  if (isNaN(x) || isNaN(y)) return 9999;
  return Math.abs((x - y) / 86400000);
}
const isCashRow = (r) => /現金|取款|提款|ATM/.test(String(r.kind || '') + String(r.memo || '') + String(r.note || ''));

// journal、bank 都是 { data: {...} } 那種列；ym 是 "2026-11"
function reconcile(journal, bank, ym) {
  const month = (v) => String(v == null ? '' : v).slice(0, 7);
  // 留著原本那一筆（含資料庫編號），畫面上才點得開來改
  const srcOf = new Map();
  const take = (list) => (list || []).map((r) => { const d = r.data || r; srcOf.set(d, r); return d; });
  const J = take(journal);
  const B = take(bank);

  // 藍新撥款：刷卡那天的收入記在付款方式「其他」（錢還在藍新那裡），月底整批扣掉手續費
  // 才匯進第一銀行。所以掛同一個撥款批號的那幾列（幾筆刷卡收入＋一筆手續費支出）
  // 合成「撥款日入帳淨額」那一筆，再拿去對銀行明細上那一筆淨額。
  const npOf = (d) => (/^藍新/.test(String(d.batch || '').trim()) ? String(d.batch).trim() : '');
  const npGroups = {};
  J.forEach((d) => { const b = npOf(d); if (b) (npGroups[b] = npGroups[b] || []).push(d); });
  const payouts = Object.keys(npGroups).sort().map((b) => {
    const rows = npGroups[b];
    const gross = rows.reduce((t, d) => t + (Number(d.income) || 0), 0);
    const fee = rows.reduce((t, d) => t + (Number(d.expense) || 0), 0);
    const feeRow = rows.filter((d) => (Number(d.expense) || 0) > 0)[0];
    const date = (feeRow && String(feeRow.date || '').slice(0, 10)) ||
      rows.map((d) => String(d.date || '').slice(0, 10)).sort().pop() ||
      ((/(\d{4}-\d{2}-\d{2})/.exec(b) || [])[1] || '');
    return { batch: b, date: date, gross: gross, fee: fee, net: gross - fee,
      count: rows.filter((d) => (Number(d.income) || 0) > 0).length, rows: rows };
  });

  // 日記帳：付款方式「銀行」的才一筆一筆對；LINE Pay／現金 另外一區；其他不對帳
  // （藍新撥款那幾列不管付款方式是什麼，都換成上面合成的那一筆淨額）
  const bankJ = J.filter((d) => String(d.method || '').trim() === '銀行' && !npOf(d))
    .concat(payouts.filter((p) => p.net).map((p) => ({
      date: p.date, source: '藍新撥款', no: p.batch,
      summary: '藍新撥款（刷卡 ' + p.count + ' 筆 ' + p.gross + ' 元 − 手續費 ' + p.fee + ' 元）',
      code: '', income: p.net, expense: 0, method: '銀行', batch: p.batch, payout: p,
    })));
  const cashJ = J.filter((d) => CASH_METHODS.indexOf(String(d.method || '').trim()) !== -1);

  // 同一個付款批號合併成一筆：收入減支出的淨額去對銀行那一筆
  // （志工撥款是純支出；藍新撥款是刷卡收入扣掉手續費，淨額才是銀行入帳的金額）
  const batchNet = {};
  bankJ.forEach((d) => {
    const b = String(d.batch || '').trim();
    if (!b) return;
    batchNet[b] = (batchNet[b] || 0) + (Number(d.income) || 0) - (Number(d.expense) || 0);
  });
  const batchDir = (b) => ((batchNet[b] || 0) > 0 ? 'in' : 'out');
  const batchAmt = (b) => Math.abs(batchNet[b] || 0);

  const bankMatches = (d) => {
    const batch = String(d.batch || '').trim();
    const dir = batch ? batchDir(batch) : reconDir(d.income, d.expense);
    const amount = batch ? batchAmt(batch) : reconAmount(d.income, d.expense);
    if (!amount) return [];
    return B.filter((b) => {
      const bDir = (Number(b['in']) || 0) > 0 ? 'in' : 'out';
      if (bDir !== dir) return false;
      const bAmount = bDir === 'in' ? Number(b['in']) || 0 : Number(b.out) || 0;
      if (bAmount !== amount) return false;
      return daysApart(d.date, b.date) <= RECON_DAYS;
    });
  };

  const journalUnmatched = [];
  const seenBatch = {};
  bankJ.forEach((d) => {
    if (month(d.date) !== ym) return;
    if (String(d.bank_row || '').trim()) return; // 已指定
    const batch = String(d.batch || '').trim();
    if (batch) {
      if (seenBatch[batch]) return;
      seenBatch[batch] = 1;
    }
    const hits = bankMatches(d);
    if (hits.length === 1) return;
    journalUnmatched.push({ data: d, row: srcOf.get(d), why: hits.length ? '多筆同額，要手動指定' : '銀行明細上找不到', batch: batch, hits: hits.length });
  });

  // 銀行明細那邊：找不到對應日記帳的（利息、手續費、或忘了記的）
  const bankUnmatched = [];
  B.forEach((b) => {
    if (month(b.date) !== ym) return;
    const bDir = (Number(b['in']) || 0) > 0 ? 'in' : 'out';
    const bAmount = bDir === 'in' ? Number(b['in']) || 0 : Number(b.out) || 0;
    if (!bAmount) return;
    if (isCashRow(b) && bDir === 'out') return; // 現金取款另外一區處理
    const hit = bankJ.some((d) => {
      const batch = String(d.batch || '').trim();
      const dir = batch ? batchDir(batch) : reconDir(d.income, d.expense);
      if (dir !== bDir) return false;
      const amount = batch ? batchAmt(batch) : reconAmount(d.income, d.expense);
      return amount === bAmount && daysApart(d.date, b.date) <= RECON_DAYS;
    });
    if (!hit) bankUnmatched.push({ data: b, row: srcOf.get(b) });
  });

  // 等藍新撥款：備註有藍新、還沒掛上撥款批號的收入。
  // 這些錢還在藍新那裡（＝「應收帳款－藍新」的餘額），跨月的交易會留在這一區等下個月撥款。
  const awaitingRows = J
    .filter((d) => /藍新/.test(String(d.note || '')) && !String(d.batch || '').trim() && (Number(d.income) || 0) > 0)
    .sort((a, b) => (String(a.date || '') < String(b.date || '') ? -1 : 1));
  const awaiting = {
    rows: awaitingRows.map((d) => ({ data: d, row: srcOf.get(d) })),
    total: awaitingRows.reduce((t, d) => t + (Number(d.income) || 0), 0),
  };

  // 這個月的合計
  const sum = (arr, pick) => arr.reduce((t, x) => t + (Number(pick(x)) || 0), 0);
  const bankMonth = B.filter((b) => month(b.date) === ym);
  const cashOutRows = bankMonth.filter((b) => isCashRow(b) && (Number(b.out) || 0) > 0);
  const bankIn = sum(bankMonth, (b) => b['in']);
  const bankOut = sum(bankMonth, (b) => b.out);
  const cashWithdraw = sum(cashOutRows, (b) => b.out);
  const jMonth = bankJ.filter((d) => month(d.date) === ym);
  const cashMonth = cashJ.filter((d) => month(d.date) === ym);

  return {
    ym: ym,
    bank: { in: bankIn, out: bankOut, rows: bankMonth.length },
    journal: { in: sum(jMonth, (d) => d.income), out: sum(jMonth, (d) => d.expense), rows: jMonth.length },
    cash: {
      withdraw: cashWithdraw, withdrawRows: cashOutRows,
      paid: sum(cashMonth, (d) => d.expense), paidRows: cashMonth,
    },
    diff: {
      in: bankIn - sum(jMonth, (d) => d.income),
      out: (bankOut - cashWithdraw) - sum(jMonth, (d) => d.expense),
    },
    journalUnmatched: journalUnmatched,
    bankUnmatched: bankUnmatched,
    payouts: payouts.map((p) => Object.assign({}, p, { matched: bankMatches({ batch: p.batch, income: p.net, expense: 0, date: p.date }).length === 1 })),
    awaiting: awaiting,
  };
}

// 對帳：銀行有、日記帳沒有的那一筆，就地補一列日記帳。
// 日期、金額、收支方向都照銀行那一列帶好，只要挑科目、確認摘要就可以存。
function bankToJournalDrawer(bankRow, accounts, after) {
  const d = bankRow || {};
  const income = Number(d['in']) || 0;
  const expense = Number(d.out) || 0;
  const dIn = income > 0;
  const dr = ensureDrawer();
  dr.title.replaceChildren(el('span', '', '記到日記帳　' + String(d.date || '').slice(0, 10)));
  dr.tools.replaceChildren();
  dr.body.replaceChildren();
  dr.body.append(hint('這一筆銀行' + (dIn ? '存入' : '支出') + ' ' + nt(dIn ? income : expense) + ' 元，日記帳上沒有。' +
    '補一列進去就會對上（日期、金額、付款方式都照銀行這一列帶，不用自己填）。'));

  const style = 'font:inherit;font-size:13.5px;padding:7px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);width:100%';
  const field = (label, node, tip) => {
    const wrap = el('div');
    wrap.style.margin = '10px 0 0';
    const k = el('label', '', label);
    k.style.cssText = 'display:block;font-size:12.5px;color:var(--muted);margin:0 0 4px';
    wrap.append(k, node);
    if (tip) { const t = el('p', 'hint', tip); t.style.margin = '4px 0 0'; wrap.append(t); }
    dr.body.append(wrap);
    return node;
  };

  const summary = el('input');
  summary.type = 'text';
  summary.style.cssText = style;
  summary.value = String(d.memo || d.kind || '').trim();
  field('摘要', summary, '會印在日記帳與收支表上，寫看得懂的那一句就好。');

  const codePick = el('select');
  codePick.style.cssText = style;
  const blank = el('option', '', '（請挑一個科目）');
  blank.value = '';
  codePick.append(blank);
  (accounts || []).filter((a) => (dIn ? a.flow === '收入' : a.flow !== '收入')).forEach((a) => {
    const o = el('option', '', a.code + '　' + a.name);
    o.value = a.code;
    codePick.append(o);
  });
  field('會計科目', codePick, dIn ? '這是一筆收入，只列收入科目。' : '這是一筆支出，只列支出科目。');

  const target = el('input');
  target.type = 'text';
  target.style.cssText = style;
  field('對象（付給誰／誰付的，可留白）', target);

  const note = el('input');
  note.type = 'text';
  note.style.cssText = style;
  note.value = String(d.note || '').trim();
  field('備註（可留白）', note);

  const msg = el('p', 'err');
  msg.hidden = true;
  dr.body.append(msg);
  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;margin-top:18px;padding-top:16px;border-top:1px solid var(--line)';
  const go0 = el('button', 'btn pri');
  go0.type = 'button';
  go0.append(icon('check'), el('span', '', '寫進日記帳'));
  go0.addEventListener('click', async () => {
    msg.hidden = true;
    if (!codePick.value) { msg.hidden = false; msg.textContent = '要挑一個會計科目。'; return; }
    if (!summary.value.trim()) { msg.hidden = false; msg.textContent = '摘要不要留白。'; return; }
    go0.disabled = true;
    go0.replaceChildren(el('span', '', '寫入中…'));
    const picked = (accounts || []).filter((a) => a.code === codePick.value)[0] || {};
    const res = await db('save', { object: 'journal', id: '', data: {
      date: String(d.date || '').slice(0, 10),
      source: '對帳補登', no: '',
      summary: summary.value.trim(),
      code: codePick.value, code_name: picked.name || '',
      income: dIn ? income : '', expense: dIn ? '' : expense,
      target: target.value.trim(), task: '',
      method: '銀行',
      bank_row: String(d.fp || d.__row || '').trim(),   // 指定對到銀行這一列，之後不會再被判成對不到
      note: note.value.trim(),
    } });
    go0.disabled = false;
    go0.replaceChildren(icon('check'), el('span', '', '寫進日記帳'));
    if (!res.ok) { msg.hidden = false; msg.textContent = '沒有成功：' + (res.message || res.error); return; }
    dr.hide();
    if (typeof after === 'function') after();
  });
  const cancel = el('button', 'btn quiet');
  cancel.type = 'button';
  cancel.textContent = '取消';
  cancel.addEventListener('click', () => dr.hide());
  bar.append(go0, cancel);
  dr.body.append(bar);
  dr.scrim.classList.add('on');
  dr.drawer.classList.add('on');
  dr.body.scrollTop = 0;
}

// 志工積分表：一年一張，點開每一位看明細。
// 單次參與＝任務積分×角色加權；常態參與＝每月積分×這個年度裡的月數（算到今天或結束日）。
async function viewVolPoints() {
  $('crumb').textContent = '志工積分';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '志工積分'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);

  const conf = pointsConf();
  sheet.append(hint('積分＝任務的「積分」欄 × 角色加權（' + Object.keys(conf.weights).map((k) => k + ' ' + conf.weights[k] + ' 倍').join('、') +
    '）。參與紀錄自己填了積分就以那個為準。常態性參與（每週固定來幫忙那種）不用每次登記：在任務頁按「加參與志工」選「常態」、填從哪一天開始與每月幾分，系統會照月份累計到今天。'));
  sheet.append(hint('要加人：到「任務」那一頁，該任務那一列按「加參與志工」，一次可以勾好幾位。要改某一位的角色或分數，點下面的筆數展開，再點那一筆就可以改。'));

  const pull = async (object) => {
    const first = await db('list', { object: object, limit: 1000 });
    if (!first.ok) return null;
    const rows = first.rows || [];
    let cursor = first.nextCursor;
    while (cursor && rows.length < 20000) {
      const more = await db('list', { object: object, limit: 1000, cursor: cursor });
      if (!more.ok || !(more.rows || []).length) break;
      rows.push.apply(rows, more.rows);
      cursor = more.nextCursor;
    }
    return rows;
  };

  const parts = await pull('participation');
  if (!parts) { sheet.append(el('p', 'err', '讀不到參與紀錄')); return; }
  const tasks = (await pull('task')) || [];
  const vols = (await pull('volunteer')) || [];

  // 年份清單：有紀錄的年份＋今年
  const years = {};
  years[new Date().getFullYear()] = 1;
  parts.forEach((r) => {
    const d = r.data || {};
    const y = Number(String(d.date || '').slice(0, 4));
    if (y) years[y] = 1;
    if (String(d.kind || '') === '常態') { const now = new Date().getFullYear(); for (let k = y || now; k <= now; k++) years[k] = 1; }
  });
  const list = Object.keys(years).map(Number).sort((a, b) => b - a);
  let year = list[0];

  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 14px';
  const lb = el('span', '', '年度：');
  lb.style.cssText = 'font-size:12.5px;color:var(--muted)';
  const pick = el('select');
  pick.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink)';
  list.forEach((y) => { const o = el('option', '', rocYear(y) + ' 年度（' + y + '）'); o.value = String(y); pick.append(o); });
  bar.append(lb, pick);
  const printBtn = el('button', 'btn quiet');
  printBtn.type = 'button';
  printBtn.append(icon('doc'), el('span', '', '列印'));
  const backBtn = el('button', 'btn quiet');
  backBtn.type = 'button';
  backBtn.append(icon('cal'), el('span', '', '從會議紀錄補算出席'));
  backBtn.addEventListener('click', () => meetingBackfillDrawer(year, () => { dropRowsCache('participation'); viewVolPoints(); }));
  bar.append(printBtn, backBtn);
  sheet.append(bar);
  const out = el('div');
  sheet.append(out);
  printBtn.addEventListener('click', () => printArea(out, '全國公寓大廈管理委員聯誼會　' + rocYear(year) + ' 年度志工積分', '列印日期 ' + new Date().toLocaleDateString('zh-TW')));

  const paint = () => {
    const rows = pointsTable(parts, tasks, vols, year);
    const live = rows.filter((x) => x.total > 0);
    info.textContent = rocYear(year) + ' 年度　' + live.length + ' 位志工有積分　合計 ' + nt(half(live.reduce((t, x) => t + x.total, 0))) + ' 分';
    out.replaceChildren();
    if (!live.length) { out.append(el('p', 'hint', '這個年度還沒有參與紀錄。到「任務」那一頁按「加參與志工」就會出現在這裡。')); return; }

    const tiles = el('div', 'tiles');
    [['有積分的志工', live.length + ' 位'], ['單次任務積分', nt(half(live.reduce((t, x) => t + x.once, 0))) + ' 分'],
      ['常態參與積分', nt(half(live.reduce((t, x) => t + x.regular, 0))) + ' 分'],
      ['平均每人', nt(half(live.reduce((t, x) => t + x.total, 0) / live.length)) + ' 分']].forEach((pair) => {
      const c = el('div', 'tile');
      c.append(el('div', 'k', pair[0]), el('div', 'n', pair[1]));
      tiles.append(c);
    });
    out.append(tiles);

    const tw = el('div', 'tw');
    const t = el('table');
    const thead = el('thead');
    const hr = el('tr');
    ['', '志工', '組別', '單次', '常態', '合計', '筆數'].forEach((h, i) => {
      const th = el('th', '', h);
      if (i >= 3 && i <= 5) th.style.textAlign = 'right';
      hr.append(th);
    });
    thead.append(hr);
    const tb = el('tbody');
    live.forEach((x, i) => {
      const tr = el('tr');
      tr.style.cursor = 'pointer';
      tr.title = '點一下看明細';
      [String(i + 1), x.who + (x.name && x.name !== x.who ? '（' + x.name + '）' : ''), x.team || '',
        nt(x.once), nt(x.regular), nt(x.total), String(x.rows.length)].forEach((v, k) => {
        const td = el('td', '', v);
        if (k >= 3 && k <= 5) td.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums';
        if (k === 5) td.style.fontWeight = '600';
        tr.append(td);
      });
      tr.addEventListener('click', () => volPointsDrawer(x, year));
      tb.append(tr);
    });
    t.append(thead, tb);
    makeResizable(t, 'volpoints');
    tw.append(t);
    out.append(tw);
  };
  pick.addEventListener('change', () => { year = Number(pick.value); paint(); });
  paint();
}

// 一位志工這個年度的積分是怎麼來的
function volPointsDrawer(x, year) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', x.who + '　' + rocYear(year) + ' 年度　' + x.total + ' 分'));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  d.body.append(hint('單次 ' + x.once + ' 分、常態 ' + x.regular + ' 分。點任何一列可以改角色、積分或日期。'));
  const obj = (META.objects || []).find((o) => o.id === 'participation');
  const tw = el('div', 'tw');
  const t = el('table');
  const thead = el('thead');
  const hr = el('tr');
  ['日期', '任務', '角色', '類型', '積分'].forEach((h, i) => { const th = el('th', '', h); if (i === 4) th.style.textAlign = 'right'; hr.append(th); });
  thead.append(hr);
  const tb = el('tbody');
  x.rows.slice().sort((a, b) => (String(a.data.date || '') < String(b.data.date || '') ? 1 : -1)).forEach((r) => {
    const tr = el('tr');
    const kind = r.kind === '常態'
      ? '常態　' + r.months + ' 個月 × ' + (Number(r.data.monthly) || pointsConf().monthlyDefault) + ' 分'
      : '單次';
    [String(r.data.date || '').slice(0, 10), String(r.data.task || ''), String(r.data.role || ''), kind, nt(r.points)].forEach((v, k) => {
      const td = el('td', '', v);
      if (k === 4) td.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums';
      tr.append(td);
    });
    if (obj && r.row && r.row.id) {
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', () => openDrawer(obj, r.row));
    }
    tb.append(tr);
  });
  t.append(thead, tb);
  tw.append(t);
  d.body.append(tw);
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '關閉';
  close.style.marginTop = '16px';
  close.addEventListener('click', () => d.hide());
  d.body.append(close);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}


async function viewRecon() {
  $('crumb').textContent = '財務 › 對帳';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '對帳'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('銀行明細對日記帳：同方向、同金額、日期相差 3 天以內就算對上；同一個付款批號的幾筆會合併起來對。LINE Pay 不是另一個帳戶（從銀行領現金、再用 LINE Pay 轉給請款人），所以另外一區用「現金取款合計」對「代付支出合計」。'));
  sheet.append(hint('藍新刷卡：刷卡那天先記收入（付款方式「其他」），錢月底扣掉手續費才匯進銀行。把藍新後台的撥款明細丟進「藍新撥款」那一頁，系統會把這批的刷卡收入掛上同一個撥款批號、補寫一筆手續費，這裡就會拿「刷卡合計減手續費」的淨額去對銀行那一筆。'));
  sheet.append(hint('下面兩張表的每一列都可以點開來改：日期打錯、金額少一個 0、付款方式選錯邊，改完按上面的「改完重算」就會重對。真的有兩筆同額分不出來時，在日記帳那一筆填「銀行列號」就當作已指定。'));

  const loadAll = async (object) => {
    const first = await db('list', { object: object, limit: 1000 });
    if (!first.ok) return null;
    const rows = first.rows || [];
    let cursor = first.nextCursor;
    while (cursor && rows.length < 20000) {
      const more = await db('list', { object: object, limit: 1000, cursor: cursor });
      if (!more.ok || !(more.rows || []).length) break;
      rows.push.apply(rows, more.rows);
      cursor = more.nextCursor;
    }
    return rows;
  };

  const journal = await loadAll('journal');
  if (!journal) { sheet.append(el('p', 'err', '讀不到日記帳')); return; }
  const bank = await loadAll('bank');
  if (!bank) {
    sheet.append(el('p', 'err', '讀不到銀行明細。請先到試算表按「同步 → 更新設定庫」再按「推上去」，把「銀行明細」這張表也同步過來。'));
    return;
  }

  // 補日記帳時要挑科目
  const accountRows = await loadAll('account');
  const accounts = (accountRows || []).map((r) => ({
    code: String((r.data || {}).code || '').trim(),
    name: String((r.data || {}).name || '').trim(),
    // 科目表沒有「收支」欄：4 開頭是收入、5 開頭是支出、9 開頭是暫收暫付
    flow: /^4/.test(String((r.data || {}).code || '')) ? '收入' : '支出',
  })).filter((a0) => a0.code);

  const months = {};
  journal.concat(bank).forEach((r) => { const m = String((r.data || {}).date || '').slice(0, 7); if (/^\d{4}-\d{2}$/.test(m)) months[m] = 1; });
  const list = Object.keys(months).sort().reverse();
  if (!list.length) { info.textContent = '還沒有可以對帳的資料'; return; }
  let ym = list[0];

  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;align-items:center;margin:0 0 14px';
  const pickLabel = el('span', '', '月份：');
  pickLabel.style.cssText = 'font-size:12.5px;color:var(--muted)';
  const pick = el('select');
  pick.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink)';
  list.forEach((m) => { const o = el('option', '', m); o.value = m; pick.append(o); });
  bar.append(pickLabel, pick);
  const printBtn = el('button', 'btn quiet');
  printBtn.type = 'button';
  printBtn.append(icon('doc'), el('span', '', '列印'));
  printBtn.addEventListener('click', () => printArea(out, '全國公寓大廈管理委員聯誼會　' + ym + ' 對帳', '列印日期 ' + new Date().toLocaleDateString('zh-TW')));
  const againBtn = el('button', 'btn quiet');
  againBtn.type = 'button';
  againBtn.append(icon('check'), el('span', '', '改完重算'));
  againBtn.addEventListener('click', () => { dropRowsCache('journal'); dropRowsCache('bank'); viewRecon(); });
  bar.append(printBtn, againBtn);
  sheet.append(bar);
  const out = el('div');
  sheet.append(out);

  const rowTable = (title, items, columns, empty, objectId) => {
    const wrap = el('div');
    wrap.style.cssText = 'margin:0 0 22px';
    const h = el('h2', '', title + '（' + items.length + '）');
    h.style.cssText = 'font-size:14px;margin:0 0 8px;color:var(--ink)';
    wrap.append(h);
    if (!items.length) { wrap.append(el('p', 'hint', empty)); return wrap; }
    const tw = el('div', 'tw');
    const t = el('table');
    const thead = el('thead');
    const hr = el('tr');
    columns.forEach((c) => { const th = el('th', '', c.label); if (c.right) th.style.textAlign = 'right'; hr.append(th); });
    thead.append(hr);
    const tb = el('tbody');
    const obj = objectId ? (META.objects || []).find((o) => o.id === objectId) : null;
    items.forEach((x) => {
      const tr = el('tr');
      columns.forEach((c) => {
        const td = el('td');
        const v = c.get(x);
        if (v instanceof Node) td.append(v); else td.textContent = v == null ? '' : String(v);
        if (c.right) td.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums';
        if (c.stop) td.addEventListener('click', (e) => e.stopPropagation()); // 這一格裡的按鈕不要順便把抽屜打開
        tr.append(td);
      });
      // 點一下就開那一筆，可以直接改日期、金額、付款方式，或填銀行列號指定對到哪一列
      if (obj && x.row && x.row.id) {
        tr.style.cursor = 'pointer';
        tr.title = '點一下可以修改這一筆';
        tr.addEventListener('click', () => openDrawer(obj, x.row));
      }
      tb.append(tr);
    });
    t.append(thead, tb);
    makeResizable(t, 'recon.' + title);
    tw.append(t);
    wrap.append(tw);
    return wrap;
  };

  const paint = () => {
    const r = reconcile(journal, bank, ym);
    const ok = r.diff.in === 0 && r.diff.out === 0 && !r.journalUnmatched.length && !r.bankUnmatched.length;
    info.textContent = ym + '　銀行 ' + r.bank.rows + ' 筆、日記帳 ' + r.journal.rows + ' 筆　' + (ok ? '✔ 這個月對平了' : '還有要處理的');
    out.replaceChildren();

    const cards = el('div', 'tiles');
    [
      ['銀行存入', r.bank.in], ['日記帳收入', r.journal.in], ['收入差額', r.diff.in],
      ['銀行支出（不含取款）', r.bank.out - r.cash.withdraw], ['日記帳支出', r.journal.out], ['支出差額', r.diff.out],
    ].forEach((pair) => {
      const c = el('div', 'tile');
      c.append(el('div', 'k', pair[0]), el('div', 'n', nt(pair[1]) + ' 元'));
      if (/差額/.test(pair[0]) && pair[1] !== 0) c.style.cssText = 'border-color:var(--bad,#a3271a)';
      cards.append(c);
    });
    out.append(cards);

    out.append(rowTable('日記帳上對不到銀行明細的', r.journalUnmatched, [
      { label: '日期', get: (x) => String(x.data.date || '').slice(0, 10) },
      { label: '摘要', get: (x) => String(x.data.summary || '') },
      { label: '科目', get: (x) => String(x.data.code || '') },
      { label: '收入', right: 1, get: (x) => (Number(x.data.income) ? nt(x.data.income) : '') },
      { label: '支出', right: 1, get: (x) => (Number(x.data.expense) ? nt(x.data.expense) : '') },
      { label: '批號', get: (x) => x.batch || '' },
      { label: '為什麼', get: (x) => x.why },
    ], '都對到了。', 'journal'));

    out.append(rowTable('銀行明細上對不到日記帳的', r.bankUnmatched, [
      { label: '日期', get: (x) => String(x.data.date || '').slice(0, 10) },
      { label: '摘要', get: (x) => String(x.data.memo || x.data.kind || '') },
      { label: '存入', right: 1, get: (x) => (Number(x.data['in']) ? nt(x.data['in']) : '') },
      { label: '支出', right: 1, get: (x) => (Number(x.data.out) ? nt(x.data.out) : '') },
      { label: '備註', get: (x) => String(x.data.note || '') },
      // 這一筆銀行有、日記帳沒有：就地補一列日記帳，補完就對得上了
      { label: '', stop: 1, get: (x) => {
        const b0 = el('button', 'btn quiet');
        b0.type = 'button';
        b0.style.cssText = 'padding:3px 10px;font-size:12px';
        b0.append(icon('coin'), el('span', '', '記到日記帳'));
        b0.addEventListener('click', () => bankToJournalDrawer(x.data, accounts, () => { dropRowsCache('journal'); viewRecon(); }));
        return b0;
      } },
    ], '都對到了。', 'bank'));

    // 藍新撥款：已經對過的批次，跟還沒撥款的刷卡收入
    const npWrap = el('div');
    const nh = el('h2', '', '藍新撥款');
    nh.style.cssText = 'font-size:14px;margin:0 0 8px;color:var(--ink)';
    npWrap.append(nh);
    const mine = (r.payouts || []).filter((p) => String(p.date || '').slice(0, 7) === ym);
    npWrap.append(el('p', 'hint', mine.length
      ? '這個月有 ' + mine.length + ' 批撥款，共刷卡 ' + nt(mine.reduce((t, p) => t + p.gross, 0)) + ' 元、手續費 ' + nt(mine.reduce((t, p) => t + p.fee, 0)) + ' 元、入帳淨額 ' + nt(mine.reduce((t, p) => t + p.net, 0)) + ' 元。'
      : '這個月還沒有對過藍新撥款。藍新後台下載撥款明細後，到「藍新撥款」那一頁丟進來就會出現在這裡。'));
    out.append(npWrap);
    if (mine.length) {
      out.append(finTable([
        { label: '撥款批號', get: (p) => p.batch },
        { label: '撥款日', get: (p) => p.date },
        { label: '刷卡筆數', right: 1, get: (p) => String(p.count) },
        { label: '刷卡合計', right: 1, get: (p) => nt(p.gross) },
        { label: '手續費', right: 1, get: (p) => nt(p.fee) },
        { label: '入帳淨額', right: 1, strong: 1, get: (p) => nt(p.net) },
        { label: '銀行明細', get: (p) => (p.matched ? '✔ 對到了' : '還沒對到') },
      ], mine, 'recon.payout'));
    }
    out.append(rowTable('　等藍新撥款（錢還在藍新那裡，合計 ' + nt(r.awaiting.total) + ' 元）', r.awaiting.rows, [
      { label: '刷卡日', get: (x) => String(x.data.date || '').slice(0, 10) },
      { label: '摘要', get: (x) => String(x.data.summary || '') },
      { label: '科目', get: (x) => String(x.data.code || '') },
      { label: '金額', right: 1, get: (x) => nt(x.data.income) },
      { label: '備註', get: (x) => String(x.data.note || '') },
    ], '沒有等撥款的刷卡收入。', 'journal'));

    // 現金（LINE Pay 代付）
    const cashWrap = el('div');
    const ch = el('h2', '', '現金代付（LINE Pay）');
    ch.style.cssText = 'font-size:14px;margin:0 0 8px;color:var(--ink)';
    cashWrap.append(ch);
    const gap = r.cash.withdraw - r.cash.paid;
    cashWrap.append(el('p', 'hint', '這個月從銀行領出現金 ' + nt(r.cash.withdraw) + ' 元（' + r.cash.withdrawRows.length + ' 筆），日記帳上用 LINE Pay／現金付掉 ' + nt(r.cash.paid) + ' 元（' + r.cash.paidRows.length + ' 筆）。' + (gap === 0 ? '剛好用完。' : gap > 0 ? '還有 ' + nt(gap) + ' 元在手上（或還沒記帳）。' : '多付了 ' + nt(-gap) + ' 元，是用先前領的錢或您先墊的。')));
    out.append(cashWrap);
    out.append(rowTable('　從銀行領出的現金', r.cash.withdrawRows.map((d) => ({ data: d })), [
      { label: '日期', get: (x) => String(x.data.date || '').slice(0, 10) },
      { label: '摘要', get: (x) => String(x.data.memo || x.data.kind || '') },
      { label: '金額', right: 1, get: (x) => nt(x.data.out) },
    ], '這個月沒有現金取款。'));
    out.append(rowTable('　用 LINE Pay／現金付掉的', r.cash.paidRows.map((d) => ({ data: d })), [
      { label: '日期', get: (x) => String(x.data.date || '').slice(0, 10) },
      { label: '摘要', get: (x) => String(x.data.summary || '') },
      { label: '科目', get: (x) => String(x.data.code || '') },
      { label: '對象', get: (x) => String(x.data.target || '') },
      { label: '金額', right: 1, get: (x) => nt(x.data.expense) },
    ], '這個月沒有這種付款。'));
  };

  pick.addEventListener('change', () => { ym = pick.value; paint(); });
  paint();
}


// ── 年度結餘表與現金收支餘額表 ──────────────────────────
// 本會是現金收支制：不做損益表與資產負債表，改做「各年度收支結餘」與「各帳戶期初期末」。

// 一年一列：收入、支出、本年度結餘、累計結餘（9 字頭不計入收支）
function yearlyOf(rows) {
  const byYear = {};
  (rows || []).forEach((r) => {
    const d = r.data || r;
    const y = String(d.date == null ? '' : d.date).slice(0, 4);
    if (!/^\d{4}$/.test(y)) return;
    const code = String(d.code == null ? '' : d.code).trim();
    if (code.indexOf('9') === 0) return; // 暫收、暫付、內部轉帳不算收支
    const box = byYear[y] || (byYear[y] = { year: Number(y), income: 0, expense: 0, rows: 0 });
    box.income += Number(d.income) || 0;
    box.expense += Number(d.expense) || 0;
    box.rows++;
  });
  const list = Object.keys(byYear).sort().map((y) => byYear[y]);
  let acc = 0;
  list.forEach((x) => {
    x.balance = x.income - x.expense;
    acc += x.balance;
    x.accumulated = acc;
  });
  return list;
}

// 某一年的各帳戶期初、收入、支出、期末。
// 銀行：以銀行明細的「餘額」為準（期初＝去年最後一筆餘額，期末＝今年最後一筆餘額）。
// 現金：秘書長從銀行領出來、還沒付掉的錢（領出 − 用現金／LINE Pay 付掉的）。
function cashOf(journal, bank, year) {
  const y = String(year);
  const num = (v) => Number(v) || 0;
  const B = (bank || []).map((r) => r.data || r)
    .filter((b) => /^\d{4}-\d{2}-\d{2}/.test(String(b.date || '')))
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const J = (journal || []).map((r) => r.data || r);

  const before = B.filter((b) => String(b.date).slice(0, 4) < y);
  const thisYear = B.filter((b) => String(b.date).slice(0, 4) === y);
  const lastBalance = (list) => {
    for (let i = list.length - 1; i >= 0; i--) if (String(list[i].balance || '') !== '') return num(list[i].balance);
    return null;
  };
  const bankOpen = lastBalance(before);
  const bankIn = thisYear.reduce((t, b) => t + num(b['in']), 0);
  const bankOut = thisYear.reduce((t, b) => t + num(b.out), 0);
  const bankEndSeen = lastBalance(thisYear);
  const bankOpenGuess = bankOpen == null && bankEndSeen != null ? bankEndSeen - bankIn + bankOut : bankOpen;
  const bankEnd = bankEndSeen != null ? bankEndSeen : (bankOpenGuess || 0) + bankIn - bankOut;

  // 現金：歷年累計（領出 − 付掉），期初＝去年底為止的累計
  const isCash = (b) => /現金|取款|提款|ATM/.test(String(b.kind || '') + String(b.memo || '') + String(b.note || ''));
  const drawnBefore = before.filter(isCash).reduce((t, b) => t + num(b.out), 0);
  const drawn = thisYear.filter(isCash).reduce((t, b) => t + num(b.out), 0);
  const paidOf = (list) => list.filter((d) => CASH_METHODS.indexOf(String(d.method || '').trim()) !== -1).reduce((t, d) => t + num(d.expense), 0);
  const paidBefore = paidOf(J.filter((d) => String(d.date || '').slice(0, 4) < y));
  const paid = paidOf(J.filter((d) => String(d.date || '').slice(0, 4) === y));

  return {
    year: Number(year),
    bank: { open: bankOpenGuess == null ? 0 : bankOpenGuess, in: bankIn, out: bankOut, end: bankEnd, known: bankEndSeen != null },
    cash: { open: drawnBefore - paidBefore, in: drawn, out: paid, end: (drawnBefore - paidBefore) + drawn - paid },
  };
}

// 讀過就留著，90 秒內再進同一頁不用重抓（寫入之後會自己失效）
const ROWS_CACHE = {};
const ROWS_CACHE_MS = 90000;
function dropRowsCache(object) {
  if (object) delete ROWS_CACHE[object];
  else Object.keys(ROWS_CACHE).forEach((k) => delete ROWS_CACHE[k]);
}

// 最後一次讀失敗的原因（給畫面顯示用）
const ROWS_ERROR = {};

async function loadFinance(objects, fresh) {
  const out = {};
  for (const object of objects) {
    const hit = ROWS_CACHE[object];
    if (!fresh && hit && Date.now() - hit.at < ROWS_CACHE_MS) { out[object] = hit.rows; continue; }
    const first = await db('list', { object: object, limit: 1000 });
    if (!first.ok) { out[object] = null; ROWS_ERROR[object] = first; continue; }
    delete ROWS_ERROR[object];
    const rows = first.rows || [];
    let cursor = first.nextCursor;
    while (cursor && rows.length < 20000) {
      const more = await db('list', { object: object, limit: 1000, cursor: cursor });
      if (!more.ok || !(more.rows || []).length) break;
      rows.push.apply(rows, more.rows);
      cursor = more.nextCursor;
    }
    ROWS_CACHE[object] = { at: Date.now(), rows: rows };
    out[object] = rows;
  }
  return out;
}

// 讓一張表格可以拖欄寬（寬度記在這台電腦，key 是這張表的名字）
function makeResizable(table, key) {
  if (!key) return table;
  const pref = colPrefGet(key);
  const ths = Array.from(table.querySelectorAll('thead th'));
  const lock = () => {
    ths.forEach((x) => {
      if (x.style.width) return;
      const w = Math.round(x.getBoundingClientRect().width);
      if (w) x.style.width = w + 'px';
    });
    table.style.tableLayout = 'fixed';
    table.style.width = Math.round(table.getBoundingClientRect().width) + 'px';
    table.classList.add('fixed-cols');
  };
  ths.forEach((th, i) => {
    const saved = pref.width && pref.width[i];
    if (saved) th.style.width = saved + 'px';
    // 同上：不要寫 position，不然會蓋掉 CSS 給表頭的 sticky
    const grip = el('span');
    grip.title = '按住往左右拉可以調整欄寬（雙擊回到自動）';
    grip.style.cssText = 'position:absolute;top:0;right:-4px;width:9px;height:100%;cursor:col-resize;user-select:none;border-right:2px solid transparent';
    grip.addEventListener('mouseenter', () => { grip.style.borderRightColor = 'var(--accent)'; });
    grip.addEventListener('mouseleave', () => { grip.style.borderRightColor = 'transparent'; });
    grip.addEventListener('mousedown', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      lock();
      const startX = ev.clientX;
      const startW = th.getBoundingClientRect().width;
      const startTable = table.getBoundingClientRect().width;
      document.body.style.cursor = 'col-resize';
      const move = (e) => {
        const next = Math.max(48, Math.round(startW + e.clientX - startX));
        th.style.width = next + 'px';
        table.style.width = Math.max(240, Math.round(startTable + (next - startW))) + 'px';
      };
      const up = () => {
        document.removeEventListener('mousemove', move);
        document.removeEventListener('mouseup', up);
        document.body.style.cursor = '';
        const now = colPrefGet(key);
        now.width = now.width || {};
        now.width[i] = Math.round(th.getBoundingClientRect().width);
        colPrefSet(key, now);
      };
      document.addEventListener('mousemove', move);
      document.addEventListener('mouseup', up);
    });
    grip.addEventListener('dblclick', (ev) => {
      ev.stopPropagation();
      const now = colPrefGet(key);
      if (now.width) delete now.width[i];
      colPrefSet(key, now);
      th.style.width = '';
    });
    th.append(grip);
  });
  if (pref.width && Object.keys(pref.width).length) setTimeout(lock, 0);
  return table;
}

// 表格小工具：欄位定義 + 資料列（給 key 就可以調欄寬）
function finTable(columns, items, key) {
  const tw = el('div', 'tw');
  const t = el('table');
  const thead = el('thead');
  const hr = el('tr');
  columns.forEach((c) => { const th = el('th', '', c.label); if (c.right) th.style.textAlign = 'right'; hr.append(th); });
  thead.append(hr);
  const tb = el('tbody');
  items.forEach((x) => {
    const tr = el('tr');
    columns.forEach((c) => {
      const td = el('td', '', c.get(x));
      if (c.right) td.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums';
      if (c.strong) td.style.fontWeight = '600';
      tr.append(td);
    });
    tb.append(tr);
  });
  t.append(thead, tb);
  makeResizable(t, key);
  tw.append(t);
  return tw;
}

async function viewYearly() {
  $('crumb').textContent = '財務 › 年度結餘表';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '年度結餘表'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('本會是現金收支制，不做損益表，改看各年度的收入、支出與結餘。9 字頭（暫收、暫付、內部轉帳）不計入。'));

  const got = await loadFinance(['journal']);
  if (!got.journal) { showReadFail(sheet, '日記帳', ROWS_ERROR.journal); return; }
  const years = yearlyOf(got.journal);
  if (!years.length) { info.textContent = '日記帳還沒有資料'; return; }
  const last = years[years.length - 1];
  info.textContent = '共 ' + years.length + ' 個年度　累計結餘 ' + nt(last.accumulated) + ' 元';

  const printBtn = el('button', 'btn quiet');
  printBtn.type = 'button';
  printBtn.append(icon('doc'), el('span', '', '列印這一頁'));
  const yearlyBox = el('div');
  printBtn.addEventListener('click', () => printArea(yearlyBox, '全國公寓大廈管理委員聯誼會　年度結餘表', '單位：新臺幣元　列印日期 ' + new Date().toLocaleDateString('zh-TW')));
  sheet.append(printBtn, yearlyBox);

  yearlyBox.append(finTable([
    { label: '年度', get: (x) => '民國 ' + rocOf(x.year) + ' 年（' + x.year + '）' },
    { label: '筆數', right: 1, get: (x) => String(x.rows) },
    { label: '收入', right: 1, get: (x) => nt(x.income) + ' 元' },
    { label: '支出', right: 1, get: (x) => nt(x.expense) + ' 元' },
    { label: '本年度結餘', right: 1, strong: 1, get: (x) => nt(x.balance) + ' 元' },
    { label: '累計結餘', right: 1, get: (x) => nt(x.accumulated) + ' 元' },
  ], years.slice().reverse(), 'yearly'));
}

async function viewCash() {
  $('crumb').textContent = '財務 › 現金收支餘額表';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '現金收支餘額表'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('現金收支制用這張取代資產負債表：各帳戶的期初、本年度收入與支出、期末。銀行以對帳單的餘額為準；「現金在手」是從銀行領出來、還沒用 LINE Pay／現金付掉的錢。'));

  const got = await loadFinance(['journal', 'bank']);
  if (!got.journal) { showReadFail(sheet, '日記帳', ROWS_ERROR.journal); return; }
  if (!got.bank) {
    sheet.append(el('p', 'err', '讀不到銀行明細。請先到試算表按「同步 → 更新設定庫」再按「推上去」。'));
    return;
  }
  const years = {};
  got.journal.concat(got.bank).forEach((r) => { const y = String((r.data || {}).date || '').slice(0, 4); if (/^\d{4}$/.test(y)) years[y] = 1; });
  const list = Object.keys(years).sort().reverse();
  if (!list.length) { info.textContent = '還沒有資料'; return; }
  let year = list[0];

  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;align-items:center;margin:0 0 14px';
  const pickLabel = el('span', '', '年度：');
  pickLabel.style.cssText = 'font-size:12.5px;color:var(--muted)';
  const pick = el('select');
  pick.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink)';
  list.forEach((y) => { const o = el('option', '', '民國 ' + rocOf(Number(y)) + ' 年（' + y + '）'); o.value = y; pick.append(o); });
  const printBtn = el('button', 'btn quiet');
  printBtn.type = 'button';
  printBtn.append(icon('doc'), el('span', '', '列印'));
  printBtn.addEventListener('click', () => printArea(out, '全國公寓大廈管理委員聯誼會　民國 ' + rocOf(Number(year)) + ' 年度現金收支餘額表',
    '單位：新臺幣元　列印日期 ' + new Date().toLocaleDateString('zh-TW')));
  bar.append(pickLabel, pick, printBtn);
  sheet.append(bar);
  const out = el('div');
  sheet.append(out);

  const paint = () => {
    const c = cashOf(got.journal, got.bank, year);
    info.textContent = '民國 ' + rocOf(c.year) + ' 年度　期末合計 ' + nt(c.bank.end + c.cash.end) + ' 元（銀行 ' + nt(c.bank.end) + '＋現金在手 ' + nt(c.cash.end) + '）';
    out.replaceChildren();
    out.append(finTable([
      { label: '帳戶', get: (x) => x.name },
      { label: '期初', right: 1, get: (x) => nt(x.open) + ' 元' },
      { label: '本年度收入', right: 1, get: (x) => nt(x.in) + ' 元' },
      { label: '本年度支出', right: 1, get: (x) => nt(x.out) + ' 元' },
      { label: '期末', right: 1, strong: 1, get: (x) => nt(x.end) + ' 元' },
    ], [
      { name: '第一銀行', open: c.bank.open, in: c.bank.in, out: c.bank.out, end: c.bank.end },
      { name: '現金在手（秘書長代墊用）', open: c.cash.open, in: c.cash.in, out: c.cash.out, end: c.cash.end },
      { name: '合計', open: c.bank.open + c.cash.open, in: c.bank.in + c.cash.in, out: c.bank.out + c.cash.out, end: c.bank.end + c.cash.end },
    ], 'cash'));
    if (!c.bank.known) out.append(hint('銀行明細上沒有填餘額，期末是用期初加減本年度收支推出來的。'));
    out.append(hint('現金那一列：「本年度收入」＝從銀行領出的現金，「本年度支出」＝日記帳上付款方式是現金／LINE Pay 的支出。期末不是 0 就表示還有錢在手上（或有單還沒記帳）。'));
  };
  pick.addEventListener('change', () => { year = pick.value; paint(); });
  paint();
}


// ── 匯入銀行對帳單 ──────────────────────────────────────
// 網銀下載的檔案直接丟進來：CSV 自己解析，XLS／XLSX 用 SheetJS（第一銀行的 .xls 其實是 HTML 表格，也讀得動）。
// 每一列算一個「核對碼」＝日期｜摘要｜支出｜存入｜餘額，同一份檔案匯第二次不會變兩筆。

// CSV → 二維陣列（支援引號內的逗號與換行）
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const t = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (quoted) {
      if (c === '"') {
        if (t[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += c;
      continue;
    }
    if (c === '"') { quoted = true; continue; }
    if (c === ',') { row.push(cell); cell = ''; continue; }
    if (c === '\r') continue;
    if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; continue; }
    cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// 二維陣列 → 銀行明細的列。找含「交易日期」的那一列當標題。
function bankRowsFrom(grid) {
  const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, '');
  const at = (grid || []).findIndex((r) => (r || []).some((v) => clean(v).indexOf('交易日期') !== -1));
  if (at < 0) return { error: '這個檔案裡找不到「交易日期」那一列，可能不是對帳單，或格式不一樣。' };
  const head = (grid[at] || []).map(clean);
  const col = (name) => head.findIndex((x) => x.indexOf(name) !== -1);
  const idx = { date: col('交易日期'), kind: col('交易類別'), out: col('支出'), in: col('存入'), balance: col('餘額'), state: col('狀態'), note: col('備註'), memo: col('摘要') };
  const num = (v) => {
    const n = Number(String(v == null ? '' : v).replace(/[,\s元$]/g, ''));
    return isNaN(n) || !n ? 0 : n;
  };
  const date = (v) => {
    const t = String(v == null ? '' : v).trim();
    if (!t) return '';
    const m = /^(\d{4})[-/.年]?(\d{1,2})[-/.月]?(\d{1,2})/.exec(t);
    if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    const d = new Date(t);
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  };
  const text = (r, i) => (i < 0 ? '' : String(r[i] == null ? '' : r[i]).trim());
  const rows = [];
  const bad = [];
  grid.slice(at + 1).forEach((r) => {
    if (!r || !r.length) return;
    const d = date(r[idx.date]);
    if (!d) { if ((r || []).some((v) => String(v || '').trim())) bad.push(r.join(' ').slice(0, 40)); return; }
    const row = {
      date: d, kind: text(r, idx.kind), out: num(r[idx.out]), in: num(r[idx.in]),
      balance: num(r[idx.balance]), state: text(r, idx.state), note: text(r, idx.note), memo: text(r, idx.memo),
    };
    row.fp = [row.date, row.memo, row.out, row.in, row.balance].join('|');
    if (!row.out && !row.in) return; // 沒有金額的列（小計、說明）不要
    rows.push(row);
  });
  return { rows: rows, bad: bad };
}

// 需要 SheetJS 時才載入（CSV 不用）
let sheetJsReady = null;
function loadSheetJs() {
  if (sheetJsReady) return sheetJsReady;
  sheetJsReady = new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    tag.onload = () => resolve(window.XLSX);
    tag.onerror = () => reject(new Error('載不到試算表解析程式，請改用 CSV 檔'));
    document.head.append(tag);
  });
  return sheetJsReady;
}

// 藍新後台下載的明細（「信用卡請款明細」Close 檔、或撥款明細都吃得下）：
// 欄名各版本不太一樣，所以自己找標題列（跟匯入銀行對帳單同一套）。
// 每一格可能被包成 ="500" 這種 Excel 防呆格式，第一格還會有 BOM，都要先剝掉，
// 不然金額全部讀成 0、交易序號變成 ="2612…" 就對不到日記帳了（2026-12-30 踩到）。
function newebCell(v) {
  return String(v == null ? '' : v)
    .replace(/\uFEFF/g, '')
    .trim()
    .replace(/^=\s*/, '')
    .replace(/^"([\s\S]*)"$/, '$1')
    .trim();
}

function newebRowsFrom(grid) {
  const clean = (v) => newebCell(v).replace(/\s+/g, '');
  const hasTrade = (r) => (r || []).some((v) => /交易序號|交易編號|藍新單號/.test(clean(v)));
  const at = (grid || []).findIndex(hasTrade);
  if (at < 0) {
    const head0 = ((grid || [])[0] || []).map(clean).filter(Boolean).slice(0, 12).join('、');
    return { error: '這個檔案裡找不到「交易序號」那一欄，可能不是請款／撥款明細，或欄名不一樣。' + (head0 ? '（第一列看到的欄名：' + head0 + '）' : '') };
  }
  const head = (grid[at] || []).map(clean);
  const col = (re) => head.findIndex((x) => re.test(x));
  const idx = {
    trade: col(/交易序號|交易編號|藍新單號/),
    order: col(/商店訂單編號|訂單編號|商店訂單/),
    amount: col(/^金額|交易金額|訂單金額|請款金額/),
    fee: col(/手續費|服務費/),
    net: col(/實撥|撥款金額|淨額|應撥/),
    day: col(/撥款日|入帳日|匯款日/),
    tradeDay: col(/交易日|付款日|請款日|執行日|處理日/),
    type: col(/支付方式|付款方式|交易方式/),
    kind: col(/請退款$|請退款別|交易種類/),
    state: col(/處理狀態|回應訊息|狀態/),
  };
  if (idx.trade < 0) return { error: '找不到交易序號那一欄。（看到的欄名：' + head.filter(Boolean).slice(0, 12).join('、') + '）' };
  const num = (v) => {
    const n = Number(newebCell(v).replace(/[,\s元$]/g, ''));
    return isNaN(n) || !n ? 0 : n;
  };
  const date = (v) => {
    const t = newebCell(v);
    const m = /(\d{4})[-/.年]?(\d{1,2})[-/.月]?(\d{1,2})/.exec(t);
    if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    const d = new Date(t);
    return isNaN(d) ? '' : [d.getFullYear(), ('0' + (d.getMonth() + 1)).slice(-2), ('0' + d.getDate()).slice(-2)].join('-');
  };
  const text = (r, i) => (i < 0 ? '' : newebCell(r[i]));
  const rows = [];
  const bad = [];
  grid.slice(at + 1).forEach((r) => {
    if (!r || !r.length) return;
    const trade = text(r, idx.trade);
    const whole = (r || []).map(newebCell).join('');
    if (!trade || /合計|小計|總計/.test(trade)) {
      if (whole && !/合計|小計|總計/.test(whole)) bad.push(whole.slice(0, 40));
      return;
    }
    const amount = num(r[idx.amount]);
    const fee = num(r[idx.fee]);
    const netCol = num(r[idx.net]);
    const kind = text(r, idx.kind);
    rows.push({
      trade: trade, order: text(r, idx.order), amount: amount, fee: fee,
      net: netCol || (amount - fee),
      day: date(r[idx.day]), tradeDay: date(r[idx.tradeDay]), type: text(r, idx.type),
      kind: kind, state: text(r, idx.state),
      refund: /退款|退貨|取消/.test(kind),      // 退款那幾筆要人工處理，不自動掛批號
    });
  });
  const days = rows.map((x) => x.day).filter(Boolean).sort();
  const months = {};
  rows.forEach((x) => {
    const m = String(x.tradeDay || x.day || '').slice(0, 7);
    if (!m) return;
    const g = months[m] = months[m] || { month: m, count: 0, amount: 0, fee: 0 };
    g.count += 1;
    g.amount += x.amount;
    g.fee += x.fee;
  });
  return {
    rows: rows, bad: bad,
    day: days.length ? days[days.length - 1] : '',   // 請款明細裡沒有撥款日，就讓她自己填
    months: Object.keys(months).sort().map((m) => months[m]),
    refunds: rows.filter((x) => x.refund).length,
    gross: rows.reduce((t, x) => t + x.amount, 0),
    fee: rows.reduce((t, x) => t + x.fee, 0),
    net: rows.reduce((t, x) => t + x.net, 0),
  };
}

// 會費線上刷卡的商店訂單編號是 D＋會員編號＋民國年＋方案（例 DB00070116AR103546），
// 日記帳那一列的單號是「B00070-116」，所以要換算過才對得起來。
function newebNoGuess(order) {
  const o = String(order || '').trim();
  const m = /^D([A-Za-z]{1,2}\d{3,6})(\d{3})[APap]/.exec(o);
  return m ? m[1].toUpperCase() + '-' + m[2] : '';
}

// 明細的每一筆，對回日記帳裡的那幾列。
// 一筆刷卡常常在日記帳裡是好幾列：入會費＋常年會費、或會費＋買書（同一次刷卡、兩張單），
// 所以要把同一個交易序號的列全部收起來加總，合計等於刷卡金額才算對上（2026-12-30 修）。
// 先用備註裡的「藍新 交易序號」對；對不到再用單號（書籍訂單早期只記「藍新」沒記序號、
// 會費的商店訂單編號換算過的單號）。
function newebMatch(rows, journal) {
  const J = (journal || []).map((r) => ({ row: r, d: r.data || r }));
  const serialOf = (x) => ((/藍新\s*([A-Za-z0-9_-]+)/.exec(String(x.d.note || '')) || [])[1] || '');
  const byTrade = {};
  const byNo = {};
  J.forEach((x) => {
    if (!(Number(x.d.income) || 0)) return;
    const sn = serialOf(x);
    if (sn) (byTrade[sn] = byTrade[sn] || []).push(x);
    // 單號就是訂單編號，不再要求備註要有「藍新」：
    // 早期很多刷卡的訂單備註是空的或寫「已更新 10/17」，這樣全部對不到（2026-12-30）
    const no = String(x.d.no || '').trim().toUpperCase();
    if (no) (byNo[no] = byNo[no] || []).push(x);
  });
  const near = (a0, b0) => {
    const x0 = new Date(String(a0 || '').slice(0, 10));
    const y0 = new Date(String(b0 || '').slice(0, 10));
    if (isNaN(x0) || isNaN(y0)) return 9999;
    return Math.abs((x0 - y0) / 86400000);
  };
  const findNo = (order) => {
    const o = String(order || '').trim().toUpperCase();
    if (!o) return null;
    return byNo[o] || byNo[o.replace(/R\d{6}$/, '')] || byNo[newebNoGuess(order).toUpperCase()] || null;
  };
  return (rows || []).map((x) => {
    const byT = byTrade[x.trade] || null;
    const hits = (byT || findNo(x.order) || []).slice();
    const sum = hits.reduce((t, h) => t + (Number(h.d.income) || 0), 0);
    const short = x.amount - sum;
    const batch = (hits.filter((h) => String(h.d.batch || '').trim())[0] || { d: {} }).d.batch || '';
    const inHit = {};
    hits.forEach((h) => (inHit[String(h.row.id || '')] = 1));
    // 還差多少就找多少：同金額（或更小的一部分）、日期相差 10 天以內、備註還沒記別的交易序號
    const maybes = (x.refund || short <= 0) ? [] : J.filter((h) => {
      if (inHit[String(h.row.id || '')]) return false;
      const got = Number(h.d.income) || 0;
      if (!got || got > short) return false;
      const sn = serialOf(h);
      if (sn && sn !== x.trade) return false;
      return near(h.d.date, x.tradeDay || x.day) <= 10;
    }).sort((p0, q0) => {
      const pi = (Number(p0.d.income) || 0) === short ? 0 : 1;
      const qi = (Number(q0.d.income) || 0) === short ? 0 : 1;
      return pi - qi || near(p0.d.date, x.tradeDay || x.day) - near(q0.d.date, x.tradeDay || x.day);
    }).slice(0, 6);
    const same = hits.length > 0 && short === 0;
    return {
      file: x, hits: hits, sum: sum, short: short, batch: batch, same: same, maybes: maybes,
      data: hits.length ? hits[0].d : null,
      how: !hits.length ? '' : (byT ? '交易序號' : '訂單編號'),
      why: x.refund ? '這一筆是退款，要人工處理' :
        !hits.length ? '日記帳裡找不到這筆刷卡收入' :
        batch ? '已經掛過批號 ' + batch :
        short > 0 ? '日記帳只對到 ' + sum + ' 元，還差 ' + short + ' 元（同一次刷卡可能分成兩張單記）' :
        short < 0 ? '日記帳對到的金額（' + sum + '）比刷卡金額多' : '',
    };
  });
}

async function viewNewebPayout() {
  $('crumb').textContent = '財務 › 藍新撥款';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '把藍新後台下載的撥款明細丟進來');
  box.append(el('h1', 'page', '藍新撥款'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('線上刷卡在刷卡那天就記了收入（付款方式「其他」、備註「藍新＋交易序號」），錢是月底扣掉手續費才整批匯進第一銀行。' +
    '把撥款明細（.csv／.xls／.xlsx）丟進來，系統會對出這批有哪些交易、幫那幾列掛上同一個撥款批號，並補寫一筆手續費支出（5900 銀行手續費，憑證欄留空給您事後補電子發票號碼）。'));
  sheet.append(hint('勾起來的才會掛批號，沒勾的不動。對完可以在下面「已經對過的批次」按還原，把批號清掉、手續費那一列刪掉。'));
  sheet.append(hint('顯示「日記帳裡找不到這筆刷卡收入」的那幾列是鎖起來的，按哪一顆都不會動到它們。' +
    '如果日記帳裡有同金額、日期相近的收入，下面會列出來讓您指認（「就是這一筆」只是把交易序號寫進它的備註，不會新增收入）。' +
    '按到最後還是找不到的，多半是 11/21 搬家以前記在試算表舊日記帳的，那就不要補，免得重複記帳。'));

  const drop = el('div');
  drop.style.cssText = 'border:1.5px dashed var(--line);border-radius:12px;padding:28px 18px;text-align:center;margin:4px 0 16px;cursor:pointer;background:var(--sub)';
  const dropText = el('p', '', '把撥款明細拖進來，或點一下選檔案');
  dropText.style.cssText = 'margin:0;color:var(--muted);font-size:13px';
  drop.append(dropText);
  const picker = el('input');
  picker.type = 'file';
  picker.accept = '.csv,.xls,.xlsx,text/csv';
  picker.style.display = 'none';
  sheet.append(drop, picker);
  const out = el('div');
  const done0 = el('div');
  sheet.append(out, done0);
  let lastName = '';
  let lastGot = null;

  const loadAll = async (object) => {
    const first = await db('list', { object: object, limit: 1000 });
    if (!first.ok) return null;
    const rows = first.rows || [];
    let cursor = first.nextCursor;
    while (cursor && rows.length < 20000) {
      const more = await db('list', { object: object, limit: 1000, cursor: cursor });
      if (!more.ok || !(more.rows || []).length) break;
      rows.push.apply(rows, more.rows);
      cursor = more.nextCursor;
    }
    return rows;
  };

  // 已經對過的批次：每一批都可以整批還原
  const paintDone = async () => {
    done0.replaceChildren(el('p', 'hint', '讀取中…'));
    const journal = await loadAll('journal');
    if (!journal) { done0.replaceChildren(el('p', 'err', '讀不到日記帳')); return; }
    const groups = {};
    journal.forEach((r) => {
      const d = r.data || {};
      const b = String(d.batch || '').trim();
      if (!/^藍新/.test(b)) return;
      (groups[b] = groups[b] || []).push(r);
    });
    done0.replaceChildren();
    const keys = Object.keys(groups).sort().reverse();
    const h = el('h2', '', '已經對過的批次（' + keys.length + '）');
    h.style.cssText = 'font-size:14px;margin:24px 0 8px;color:var(--ink)';
    done0.append(h);
    if (!keys.length) { done0.append(el('p', 'hint', '還沒有對過的撥款批次。')); return; }
    const msg0 = el('p', 'hint');
    keys.forEach((b) => {
      const rows = groups[b];
      const gross = rows.reduce((t, r) => t + (Number((r.data || {}).income) || 0), 0);
      const fee = rows.reduce((t, r) => t + (Number((r.data || {}).expense) || 0), 0);
      const feeRows = rows.filter((r) => (Number((r.data || {}).expense) || 0) > 0);
      const keep = rows.filter((r) => (Number((r.data || {}).expense) || 0) <= 0);
      const line0 = el('div');
      line0.style.cssText = 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;padding:7px 0;border-bottom:1px solid var(--line-soft)';
      line0.append(el('b', '', b), el('span', '', '刷卡 ' + keep.length + ' 筆 ' + nt(gross) + ' 元　手續費 ' + nt(fee) + ' 元　入帳淨額 ' + nt(gross - fee) + ' 元'));
      const undo = el('button', 'btn quiet');
      undo.type = 'button';
      undo.style.cssText = 'padding:3px 10px;font-size:12px';
      undo.append(icon('out'), el('span', '', '還原這一批'));
      undo.addEventListener('click', async () => {
        if (!window.confirm('要還原 ' + b + ' 嗎？' + nlText + nlText +
          '・' + keep.length + ' 筆刷卡收入的撥款批號會清掉（收入本身不動）' + nlText +
          '・手續費那一列（' + nt(fee) + ' 元）會刪掉' + nlText + nlText +
          '還原後這一批就會回到「等藍新撥款」。')) return;
        undo.disabled = true;
        let bad = '';
        if (keep.length) {
          const r1 = await db('save-many', { object: 'journal', rows: keep.map((r) => ({ id: r.id, data: { batch: '' } })), who: '還原藍新撥款' });
          if (!r1.ok) bad = r1.message || r1.error;
        }
        for (const fr of feeRows) {
          const r2 = await db('remove', { object: 'journal', id: fr.id, who: '還原藍新撥款' });
          if (!r2.ok) bad = bad || (r2.message || r2.error);
        }
        dropRowsCache('journal');
        if (bad) { msg0.className = 'err'; msg0.textContent = '沒有完全成功：' + bad; undo.disabled = false; return; }
        msg0.className = 'hint';
        msg0.textContent = b + ' 已經還原。';
        paintDone();
      });
      line0.append(undo);
      done0.append(line0);
    });
    done0.append(msg0);
  };

  const read = async (file) => {
    out.replaceChildren(el('p', 'hint', '讀取中…'));
    let grid = null;
    try {
      if (/\.csv$/i.test(file.name)) {
        grid = parseCsv(await file.text());
      } else {
        const XLSX = await loadSheetJs();
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        const first = wb.Sheets[wb.SheetNames[0]];
        grid = XLSX.utils.sheet_to_json(first, { header: 1, raw: false, defval: '' });
      }
    } catch (err) {
      out.replaceChildren(el('p', 'err', '讀不了這個檔案：' + (err.message || err)));
      return;
    }
    const got = newebRowsFrom(grid);
    if (got.error) { out.replaceChildren(el('p', 'err', got.error)); return; }
    if (!got.rows.length) { out.replaceChildren(el('p', 'err', '這個檔案裡沒有看得懂的交易列。')); return; }
    out.replaceChildren(el('p', 'hint', '對日記帳中…'));
    const journal = await loadAll('journal');
    if (!journal) { out.replaceChildren(el('p', 'err', '讀不到日記帳')); return; }
    lastName = file.name;
    lastGot = got;
    preview(file.name, got, newebMatch(got.rows, journal));
  };

  // 把交易序號補進某一列的備註之後，重新對一次（不用再丟一次檔案）
  const rematch = async () => {
    if (!lastGot) return;
    dropRowsCache('journal');
    const journal = await loadAll('journal');
    if (!journal) return;
    preview(lastName, lastGot, newebMatch(lastGot.rows, journal));
  };

  const preview = (name, got, hits) => {
    out.replaceChildren();
    out.append(el('p', '', name + '：讀到 ' + got.rows.length + ' 筆交易' + (got.refunds ? '（其中 ' + got.refunds + ' 筆是退款）' : '') +
      '，刷卡合計 ' + nt(got.gross) + ' 元、手續費 ' + nt(got.fee) + ' 元、淨額 ' + nt(got.net) + ' 元'));
    if (got.bad.length) out.append(el('p', 'hint', '有 ' + got.bad.length + ' 列沒有交易序號，會跳過（通常是表頭或小計）。'));
    // 一個檔案常常橫跨好幾個月（藍新是一個月撥一次），同一批只能掛同一個月的
    const many = (got.months || []).length > 1;
    if (got.months && got.months.length) {
      out.append(el('p', 'hint', '依交易月份：' + got.months.map((g) => g.month + '　' + g.count + ' 筆　' + nt(g.amount) + ' 元（手續費 ' + nt(g.fee) + '）').join('　｜　') +
        (many ? '　← 這個檔橫跨好幾個月，一批只掛一個月的：下面先挑月份，不要全部勾。' : '')));
    }

    // 撥款日：檔案上有就帶進來，沒有就自己填；撥款批號照撥款日取
    const bar0 = el('div');
    bar0.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0 14px';
    const dayIn = el('input');
    dayIn.type = 'date';
    dayIn.value = got.day || today10();
    dayIn.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink)';
    const batchTag = el('b', '', '');
    const batchOf = () => '藍新撥款 ' + (dayIn.value || today10());
    const showBatch = () => { batchTag.textContent = batchOf(); };
    dayIn.addEventListener('change', showBatch);
    showBatch();
    const lb = el('span', '', '撥款日（匯進第一銀行那一天）：');
    lb.style.cssText = 'font-size:12.5px;color:var(--muted)';
    bar0.append(lb, dayIn, el('span', '', '撥款批號：'), batchTag);
    out.append(bar0);

    const picked = {};
    const rowsBox = el('div');
    out.append(rowsBox);
    const msg = el('p', 'hint');
    const go = el('button', 'btn pri');
    go.type = 'button';
    const count = () => {
      const ids = Object.keys(picked);
      go.disabled = !ids.length;
      go.replaceChildren(icon('check'), el('span', '', ids.length
        ? '掛上批號並補寫手續費（' + ids.length + ' 筆　' + nt(ids.reduce((t, k) => t + (Number(picked[k].sum) || 0), 0)) + ' 元）'
        : '先勾要掛批號的那幾筆'));
    };
    const boxes = [];
    hits.forEach((x, i) => {
      const row = el('label');
      row.style.cssText = 'display:flex;gap:8px;align-items:flex-start;font-size:13px;padding:6px 0;border-bottom:1px solid var(--line-soft)';
      const cb = el('input');
      cb.type = 'checkbox';
      cb.style.cssText = 'width:15px;height:15px;margin-top:3px;accent-color:var(--accent);cursor:pointer';
      const key = String(i);
      const okRow = x.same && !x.batch && !x.file.refund;
      cb.disabled = !okRow;
      cb.checked = okRow && x.how === '交易序號' && !many;   // 跨月的檔不先勾，請她挑月份
      cb.dataset.month = String(x.file.tradeDay || x.file.day || '').slice(0, 7);
      if (cb.checked) picked[key] = x;
      cb.addEventListener('change', () => { if (cb.checked) picked[key] = x; else delete picked[key]; count(); });
      boxes.push(cb);
      const hitText = (x.hits || []).map((h) => String(h.d.date || '').slice(0, 10) + ' ' + String(h.d.summary || '') + ' ' + nt(h.d.income) + ' 元').join('＋');
      const txt = (x.file.tradeDay ? x.file.tradeDay + '　' : '') + x.file.trade + '　' + nt(x.file.amount) + ' 元' + (x.file.fee ? '（手續費 ' + nt(x.file.fee) + '）' : '') +
        (x.file.order ? '　' + x.file.order : '') +
        (x.hits && x.hits.length ? '　→　' + hitText + (x.hits.length > 1 ? '＝' + nt(x.sum) + ' 元' : '') + '（照' + x.how + '對到' + (x.hits.length > 1 ? ' ' + x.hits.length + ' 列' : '') + '）' : '') +
        (x.why ? '　⚠ ' + x.why : '');
      const span = el('span', '', txt);
      if (x.why) span.style.color = 'var(--alert)';
      row.append(cb, span);
      rowsBox.append(row);

      // 對不到，但日記帳裡有同金額、日期相近的收入：讓她確認是哪一筆，
      // 按下去只是把「藍新 交易序號」補進那一列的備註（不新增任何收入），補完就對得上了
      if ((x.maybes || []).length) {
        const fix = el('div');
        fix.style.cssText = 'display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12.5px;padding:0 0 8px 23px;color:var(--muted)';
        fix.append(el('span', '', (x.hits.length ? '還差 ' + nt(x.short) + ' 元，日記帳裡可能是這一筆：' : '日記帳裡有同金額的：')));
        const pick0 = el('select');
        pick0.style.cssText = 'font:inherit;font-size:12.5px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);max-width:420px';
        x.maybes.forEach((m, k) => {
          const o = el('option', '', String(m.d.date || '').slice(0, 10) + '　' + String(m.d.summary || '') + '　' + nt(m.d.income) + ' 元' +
            (m.d.method ? '　' + m.d.method : '') + (m.d.note ? '　備註：' + m.d.note : ''));
          o.value = String(k);
          pick0.append(o);
        });
        const use = el('button', 'btn quiet');
        use.type = 'button';
        use.style.cssText = 'padding:2px 9px;font-size:12px';
        use.append(icon('check'), el('span', '', x.hits.length ? '這一筆也是' : '就是這一筆'));
        use.addEventListener('click', async () => {
          const m = x.maybes[Number(pick0.value) || 0];
          if (!m) return;
          const was = String(m.d.note || '').trim();
          const note = (was === '藍新' || !was) ? '藍新 ' + x.file.trade : was + '；藍新 ' + x.file.trade;
          if (!window.confirm('要把交易序號寫進這一列的備註嗎？' + nlText + nlText +
            String(m.d.date || '').slice(0, 10) + '　' + String(m.d.summary || '') + '　' + nt(m.d.income) + ' 元' + nlText +
            '備註：' + (was || '（空白）') + '　→　' + note + nlText + nlText +
            '只改備註，不會新增任何收入。改完這一筆就對得上了。')) return;
          use.disabled = true;
          const r0 = await db('save-many', { object: 'journal', who: '藍新撥款補序號', rows: [{ id: m.row.id, data: { note: note } }] });
          use.disabled = false;
          if (!r0.ok) { msg.className = 'err'; msg.textContent = '沒有成功：' + (r0.message || r0.error); return; }
          msg.className = 'hint';
          msg.textContent = '已經把 ' + x.file.trade + ' 寫進那一列的備註，重新對一次…';
          rematch();
        });
        fix.append(pick0, use);
        rowsBox.append(fix);
      }
    });
    count();

    const bar = el('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 0';
    // 只勾某一個月的（藍新一個月撥一次，一批就是一個月）
    if ((got.months || []).length) {
      const pickMonth = el('select');
      pickMonth.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink)';
      const first = el('option', '', '只勾某個月的…');
      first.value = '';
      pickMonth.append(first);
      got.months.forEach((g) => { const o = el('option', '', g.month + '（' + g.count + ' 筆）'); o.value = g.month; pickMonth.append(o); });
      pickMonth.addEventListener('change', () => {
        const want = pickMonth.value;
        if (!want) return;
        boxes.forEach((cb, i) => {
          const same0 = cb.dataset.month === want;
          if (cb.disabled) return;
          if (same0 && !cb.checked) cb.click();
          if (!same0 && cb.checked) cb.click();
        });
      });
      bar0.append(pickMonth);
    }

    const all = el('button', 'btn quiet');
    all.type = 'button';
    all.textContent = '全部勾起來';
    all.addEventListener('click', () => { boxes.forEach((cb) => { if (!cb.disabled && !cb.checked) cb.click(); }); });
    const none = el('button', 'btn quiet');
    none.type = 'button';
    none.textContent = '全部不勾';
    none.addEventListener('click', () => { boxes.forEach((cb) => { if (cb.checked) cb.click(); }); });
    const cancel = el('button', 'btn quiet');
    cancel.type = 'button';
    cancel.textContent = '取消';
    cancel.addEventListener('click', () => out.replaceChildren());
    bar.append(go, all, none, cancel);
    out.append(bar, msg);

    go.addEventListener('click', async () => {
      const ids = Object.keys(picked);
      if (!ids.length) return;
      const batch = batchOf();
      const day = dayIn.value || today10();
      const gross = ids.reduce((t, k) => t + (Number(picked[k].sum) || 0), 0);
      const lines = ids.reduce((t, k) => t + (picked[k].hits || []).length, 0);
      const fee = ids.reduce((t, k) => t + (Number(picked[k].file.fee) || 0), 0);
      if (!window.confirm('要把這 ' + ids.length + ' 筆刷卡收入掛上「' + batch + '」嗎？' + nlText + nlText +
        '・刷卡合計 ' + nt(gross) + ' 元（日記帳 ' + lines + ' 列）' + nlText +
        '・手續費 ' + nt(fee) + ' 元（會補寫一列 5900 銀行手續費，付款方式銀行，日期 ' + day + '）' + nlText +
        '・銀行那天應該入帳 ' + nt(gross - fee) + ' 元' + nlText + nlText +
        '對錯了可以在下面「已經對過的批次」整批還原。')) return;
      go.disabled = true;
      go.replaceChildren(el('span', '', '處理中…'));
      const touch = [];
      ids.forEach((k) => (picked[k].hits || []).forEach((h) => touch.push({ id: h.row.id, data: { batch: batch } })));
      const saved = await db('save-many', { object: 'journal', who: '藍新撥款', rows: touch });
      if (!saved.ok) {
        msg.className = 'err';
        msg.textContent = '沒有成功：' + (saved.message || saved.error);
        go.disabled = false;
        count();
        return;
      }
      let feeNote = '';
      if (fee > 0) {
        const wrote = await db('save', { object: 'journal', id: '', data: {
          date: day, source: '藍新撥款', no: batch,
          summary: '藍新金流手續費（' + ids.length + ' 筆刷卡）',
          code: '5900', code_name: '銀行手續費',
          income: '', expense: fee,
          target: '藍新金流', task: '',
          method: '銀行', batch: batch,
          voucher: '', note: '藍新手續費 ' + batch,
        } });
        feeNote = wrote.ok ? '，手續費 ' + nt(fee) + ' 元也記進去了' : '，但手續費那一列沒寫成功：' + (wrote.message || wrote.error);
      }
      dropRowsCache('journal');
      msg.className = 'hint';
      msg.textContent = '完成：' + ids.length + ' 筆刷卡（日記帳 ' + (saved.done || touch.length) + ' 列）掛上 ' + batch + feeNote +
        '。到「對帳」那一頁選 ' + day.slice(0, 7) + '，銀行那筆 ' + nt(gross - fee) + ' 元應該就對上了。' +
        ((saved.problems || []).length ? '（有 ' + saved.problems.length + ' 筆沒改到：' + saved.problems.slice(0, 3).join('；') + '）' : '');
      go.replaceChildren(icon('check'), el('span', '', '已經掛好了'));
      paintDone();
    });
  };

  drop.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => { if (picker.files[0]) read(picker.files[0]); });
  ['dragenter', 'dragover'].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.style.borderColor = 'var(--accent)'; }));
  ['dragleave', 'drop'].forEach((e) => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.style.borderColor = 'var(--line)'; }));
  drop.addEventListener('drop', (ev) => { const f = ev.dataTransfer.files[0]; if (f) read(f); });
  paintDone();
}


// 哪幾筆收入要補進日記帳：一筆一筆勾，預設全部不勾。
// （2026-12-24：原本按確定就是「全部補」，結果把搬家前的歷史庫存補了 188 列，跟舊帳重複。）
function incomeDrawer(r) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '收入有沒有進日記帳'));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  const sum = el('p');
  sum.style.cssText = 'white-space:pre-wrap;font-size:13.5px;line-height:1.9;margin:0 0 6px';
  sum.textContent = r.text || '';
  d.body.append(sum);
  d.body.append(hint('勾起來的才會寫進日記帳，沒勾的不動。' +
    (r.since ? '　只檢查 ' + r.since + ' 之後的庫存紀錄（更早的在搬家前就記在試算表的日記帳裡了；起算日在「設定與文案 → 庫存收入起算日」改）。' : '')));

  const picked = {};
  const section = (title, rows, line0) => {
    if (!rows || !rows.length) return;
    const h = el('h3', '', title + '（' + rows.length + '）');
    h.style.cssText = 'font-size:14px;margin:16px 0 6px';
    d.body.append(h);
    rows.forEach((x) => {
      const row = el('label');
      row.style.cssText = 'display:flex;gap:8px;align-items:flex-start;font-size:13px;padding:5px 0;border-bottom:1px solid var(--line-soft)';
      const box = el('input');
      box.type = 'checkbox';
      box.style.cssText = 'width:15px;height:15px;margin-top:3px;accent-color:var(--accent);cursor:pointer';
      box.addEventListener('change', () => { if (box.checked) picked[x.no] = x; else delete picked[x.no]; count(); });
      row.append(box, el('span', '', line0(x)));
      d.body.append(row);
    });
  };
  section('庫存頁登記的收入', (r.rows || []).filter((x) => !x.inJournal),
    (x) => x.day + '　' + (x.use || x.source || '（沒寫用途）') + '　' + x.count + ' 本　' + nt(x.total) + ' 元');
  section('收了錢但日記帳沒有的訂單', r.orders || [],
    (x) => x.no + '　' + x.name + '　' + x.quantity + ' 本　' + nt(x.total) + ' 元（' + x.status + '）');

  const msg = el('p', 'hint');
  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const go0 = el('button', 'btn pri');
  go0.type = 'button';
  go0.disabled = true;
  const count = () => {
    const ids = Object.keys(picked);
    const total = ids.reduce((t, k) => t + (Number(picked[k].total) || 0), 0);
    go0.disabled = !ids.length;
    go0.replaceChildren(icon('check'), el('span', '', ids.length ? '寫進日記帳（' + ids.length + ' 筆　' + nt(total) + ' 元）' : '先勾要補哪幾筆'));
  };
  count();
  go0.addEventListener('click', async () => {
    const ids = Object.keys(picked);
    if (!ids.length) return;
    if (!window.confirm('要把這 ' + ids.length + ' 筆寫進日記帳嗎？' + nlText + nlText +
      ids.map((k) => '・' + k + '　' + nt(picked[k].total) + ' 元').join(nlText) + nlText + nlText +
      '寫錯了可以用旁邊的「還原補寫的日記帳」收回。')) return;
    go0.disabled = true;
    go0.replaceChildren(el('span', '', '寫入中…'));
    const done = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stockincome', apply: true, picks: ids });
    go0.disabled = false;
    count();
    msg.textContent = !done || !done.ok ? '沒有成功：' + ((done && (done.message || done.error)) || '未知原因') : done.text;
    if (done && done.ok) { Object.keys(picked).forEach((k) => delete picked[k]); dropRowsCache('journal'); }
  });
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '關閉';
  close.addEventListener('click', () => d.hide());
  bar.append(go0, close);
  d.body.append(bar, msg);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}

// 盤點結果：差額與四種「書可能跑去哪裡」的清單，一次攤開給人看
function stockAuditDrawer(r) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '盤點　' + (r.edition || '')));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  const sum = el('p');
  sum.style.cssText = 'white-space:pre-wrap;font-size:13.5px;line-height:1.9;margin:0 0 10px';
  sum.textContent = r.text || '';
  if (r.diff > 0) sum.style.color = 'var(--alert)';
  d.body.append(sum);

  const block = (title, rows, cols) => {
    if (!rows || !rows.length) return;
    const h = el('h3', '', title + '（' + rows.length + '）');
    h.style.cssText = 'font-size:14px;margin:16px 0 6px';
    d.body.append(h);
    d.body.append(tableOf(cols.map((c) => c[0]), rows.map((x) => cols.map((c) => c[1](x)))));
  };
  block('① 收了錢還沒按出貨', r.waiting, [['訂單', (x) => x.id], ['姓名', (x) => x.name], ['本數', (x) => x.qty],
    ['訂購日', (x) => x.at], ['方式', (x) => x.way], ['狀態', (x) => x.status]]);
  block('② 已出貨但庫存沒標成已出', r.notMarked, [['訂單', (x) => x.id], ['姓名', (x) => x.name], ['本數', (x) => x.qty],
    ['訂購日', (x) => x.at], ['沒標到', (x) => x.bad + ' 本'], ['對不到', (x) => x.short + ' 本']]);
  block('③ 寫「在庫」但已經填了來源或用途', r.dirty, [['第幾本', (x) => x.seq], ['來源', (x) => x.from], ['用途', (x) => x.use], ['備註', (x) => x.note]]);
  block('④ 還沒收款的訂單', r.unpaid, [['訂單', (x) => x.id], ['姓名', (x) => x.name], ['本數', (x) => x.qty], ['訂購日', (x) => x.at], ['狀態', (x) => x.status]]);
  block('⑤ 最近出去的', r.recent, [['第幾本', (x) => x.seq], ['出庫日', (x) => x.at], ['來源', (x) => x.from], ['用途', (x) => x.use]]);

  const bar2 = el('div');
  bar2.style.cssText = 'display:flex;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const copy2 = el('button', 'btn');
  copy2.type = 'button';
  copy2.append(icon('doc'), el('span', '', '複製結果'));
  copy2.addEventListener('click', async () => {
    // 把摘要與每一區的清單組成純文字，方便貼給別人看
    const parts = [r.text || ''];
    const dump = (title, rows, cols) => {
      if (!rows || !rows.length) return;
      parts.push('');
      parts.push(title + '（' + rows.length + '）');
      rows.forEach((x) => parts.push('・' + cols.map((c) => c(x)).filter((v) => v !== '' && v != null).join('　')));
    };
    dump('① 收了錢還沒按出貨', r.waiting, [(x) => x.id, (x) => x.name, (x) => x.qty + ' 本', (x) => x.at, (x) => x.way, (x) => x.status]);
    dump('② 已出貨但庫存沒標成已出', r.notMarked, [(x) => x.id, (x) => x.name, (x) => x.qty + ' 本', (x) => x.at, (x) => '沒標到 ' + x.bad + ' 本', (x) => '對不到 ' + x.short + ' 本']);
    dump('③ 寫「在庫」但已經填了來源或用途', r.dirty, [(x) => '第 ' + x.seq + ' 本', (x) => x.from, (x) => x.use, (x) => x.note]);
    dump('④ 還沒收款的訂單', r.unpaid, [(x) => x.id, (x) => x.name, (x) => x.qty + ' 本', (x) => x.at, (x) => x.status]);
    dump('⑤ 最近出去的', r.recent, [(x) => '第 ' + x.seq + ' 本', (x) => x.at, (x) => x.from, (x) => x.use]);
    try {
      await navigator.clipboard.writeText(parts.join(nlText));
      copy2.replaceChildren(icon('check'), el('span', '', '複製好了'));
      setTimeout(() => copy2.replaceChildren(icon('doc'), el('span', '', '複製結果')), 2000);
    } catch (err) {
      resultDrawer('盤點結果', parts.join(nlText), '瀏覽器不讓我直接複製，這裡可以自己選取。');
    }
  });
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '關閉';
  close.addEventListener('click', () => d.hide());
  bar2.append(copy2, close);
  d.body.append(bar2);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}

// ── 書籍庫存（進銷存）────────────────────────────────────
// 一本一列。沒填來源也沒填用途＝還在庫；填了就是賣掉或送出去了。
function stockOf(rows) {
  const byEdition = {};
  (rows || []).forEach((r) => {
    const d = r.data || r;
    const edition = String(d.edition || '（沒填版次）').trim();
    const box = byEdition[edition] || (byEdition[edition] = {
      edition: edition, printed: 0, used: 0, held: 0, left: 0, income: 0, cost: 0, lastSeq: 0, bySource: {},
    });
    box.printed++;
    const seq = Number(d.seq) || 0;
    if (seq > box.lastSeq) box.lastSeq = seq;
    // 舊資料沒有「狀態」欄：有來源或用途就當已出，否則在庫
    const state = String(d.state || '').trim() || ((String(d.source || '').trim() || String(d.use || '').trim()) ? '已出' : '在庫');
    if (state === '在庫') { box.left++; return; }
    if (state === '預留') { box.held++; box.income += Number(d.income) || 0; const k0 = String(d.source || '（預留）').trim(); box.bySource[k0] = (box.bySource[k0] || 0) + 1; return; }
    box.used++;
    box.income += Number(d.income) || 0;
    box.cost += Number(d.cost) || 0;
    const key = String(d.source || '（沒填來源）').trim();
    box.bySource[key] = (box.bySource[key] || 0) + 1;
  });
  return Object.keys(byEdition).sort().map((k) => byEdition[k]);
}

// 進貨：某個版次再加 n 本（流水號接在最後一本後面）
async function stockAdd(edition, count, source, note) {
  const got = await loadFinance(['book_copy']);
  const rows = (got.book_copy || []).filter((r) => String((r.data || {}).edition || '').trim() === edition);
  let last = 0;
  rows.forEach((r) => { const n = Number((r.data || {}).seq) || 0; if (n > last) last = n; });
  const list = [];
  for (let i = 1; i <= count; i++) {
    list.push({
      edition: edition, seq: last + i,
      state: '在庫', source: source || '', note: note || '',
      fp: edition + '｜' + (last + i),
    });
  }
  const done = await db('bulk', { object: 'book_copy', rows: list, dedupe: ['fp'], who: '新增庫存' });
  dropRowsCache('book_copy');
  return done;
}

// 出庫：從還在庫的裡面照流水號拿 n 本，填上來源、用途
async function stockTake(edition, count, data) {
  const got = await loadFinance(['book_copy']);
  const free = (got.book_copy || [])
    .filter((r) => String((r.data || {}).edition || '').trim() === edition)
    .filter((r) => { const d = r.data || {}; const st = String(d.state || '').trim() || ((String(d.source || '').trim() || String(d.use || '').trim()) ? '已出' : '在庫'); return st === '在庫'; })
    .sort((a, b) => (Number((a.data || {}).seq) || 0) - (Number((b.data || {}).seq) || 0));
  if (free.length < count) return { ok: false, message: '庫存只剩 ' + free.length + ' 本，不夠出 ' + count + ' 本。' };
  const take = free.slice(0, count);
  const from = Number(take[0].data.seq) || 0;
  const to = Number(take[take.length - 1].data.seq) || 0;
  const today = today10();
  // 收入平均分到每一本（餘數給第一本），這樣每一列都看得到金額，加總也還是原來的數字
  const total = Math.round(Number(data.income) || 0);
  const each = count ? Math.floor(total / count) : 0;
  const rest = total - each * count;
  const batch = count > 1 ? '（共 ' + count + ' 本，第 ' + from + '～' + to + ' 本）' : '';
  const rows = take.map((r, i) => ({
    id: r.id,
    data: {
      state: '已出',
      out_at: today,
      source: data.source || '',
      use: data.use || '',
      income: total ? String(each + (i === 0 ? rest : 0)) : '',
      note: (data.note || '') + batch,
    },
  }));
  const saved = await db('save-many', { object: 'book_copy', rows: rows, who: '出庫登記' });
  dropRowsCache('book_copy');
  if (!saved.ok) return { ok: false, message: '沒有成功：' + (saved.message || saved.error) };
  if ((saved.problems || []).length) return { ok: false, message: saved.problems.slice(0, 3).join('；') };
  // 收了錢就要進日記帳（以前只記在庫存頁，帳上看不到這筆收入）
  let journal = null;
  if (total > 0) {
    const r = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stockincome', apply: true });
    journal = r && r.ok ? r : null;
  }
  return { ok: true, from: from, to: to, count: count, income: total, journal: journal };
}

async function viewStock() {
  $('crumb').textContent = '資料 › 書籍庫存';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '書籍庫存'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('一本一列，流水號就是第幾本。每一本有三種狀態：在庫（可以賣）、預留（訂單已收款、書先鎖起來還沒寄出）、已出（真的離開了）。訂單確認收款時自動從流水號最小的在庫本預留；按「標記已出貨／已面交」時才轉成已出。要調整某一本（送人、損毀、記錯），到下面的清單點那一列改。'));

  const got = await loadFinance(['book_copy']);
  if (!got.book_copy) { sheet.append(el('p', 'err', '讀不到書籍庫存。請先到試算表按「同步 → 更新設定庫」，再按「搬家：匯入書籍庫存（只做一次）」。')); return; }
  const rows = got.book_copy;
  if (!rows.length) { info.textContent = '還沒有資料'; sheet.append(el('p', 'hint', '請到試算表選單「同步 → 搬家：匯入書籍庫存（只做一次）」把現在那份銷售紀錄搬進來。')); return; }
  const list = stockOf(rows);
  const editions = list.map((x) => x.edition);

  // 進貨與出庫
  const tools = el('div');
  tools.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 16px';
  if (canEdit((META.objects || []).find((o) => o.id === 'book_copy') || {})) {
    const addBtn = el('button', 'btn pri');
    addBtn.type = 'button';
    addBtn.append(icon('check'), el('span', '', '新增庫存（進貨）'));
    addBtn.addEventListener('click', () => stockForm('add', editions));
    const outBtn = el('button', 'btn');
    outBtn.type = 'button';
    outBtn.append(icon('out'), el('span', '', '出庫登記（贈送、現場販售…）'));
    outBtn.addEventListener('click', () => stockForm('take', editions));
    const fixBtn = el('button', 'btn quiet');
    fixBtn.type = 'button';
    fixBtn.append(icon('doc'), el('span', '', '修改用途與收入'));
    fixBtn.addEventListener('click', () => stockForm('fix', editions));
    const syncBtn = el('button', 'btn quiet');
    syncBtn.type = 'button';
    syncBtn.append(icon('check'), el('span', '', '跟訂單對一下'));
    syncBtn.addEventListener('click', async () => {
      const old = syncBtn.textContent;
      syncBtn.disabled = true;
      syncBtn.replaceChildren(el('span', '', '對帳中…'));
      const r = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stocksync', ids: [] });
      syncBtn.disabled = false;
      syncBtn.replaceChildren(icon('check'), el('span', '', old));
      if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
      const short = (r.shortShipped || []).map((x) => '・' + x.id + '　' + x.name + '　還差 ' + x.need + ' 本（' + x.status + '）').join(nlText);
      showResult('跟訂單對一下', '對完了：' + nlText +
        '・鎖起來（預留）' + r.reserved + ' 本' + nlText +
        '・標成已出 ' + r.shipped + ' 本' + nlText +
        '・放回在庫 ' + r.released + ' 本' +
        ((r.notes || []).length ? nlText + nlText + r.notes.join(nlText) : '') +
        ((r.missing || []).length ? nlText + nlText + '庫存不夠的：' + nlText + r.missing.join(nlText) : '') +
        (short ? nlText + nlText + '這幾張已經出貨、但庫存對不到書（系統不會自動扣，要扣請自己到清單上改）：' + nlText + short : ''),
        '這一段可以整段複製（例如貼給我看）。');
      dropRowsCache('book_copy');
      viewStock();
    });
    // 盤點：手上實際數幾本，對不起來就把可能的去向列出來（不改任何資料）
    const auditBtn = el('button', 'btn quiet');
    auditBtn.type = 'button';
    auditBtn.append(icon('find'), el('span', '', '盤點：我手上有幾本？'));
    auditBtn.addEventListener('click', async () => {
      const typed = window.prompt('你手上實際數到幾本「新手委員教戰手冊（第二版）」？（只想看現況就留白）', '');
      if (typed === null) return;
      const old = auditBtn.textContent;
      auditBtn.disabled = true;
      auditBtn.replaceChildren(el('span', '', '盤點中…'));
      const r = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stockaudit', product: 'v2', counted: typed.trim() });
      auditBtn.disabled = false;
      auditBtn.replaceChildren(icon('find'), el('span', '', old));
      if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
      stockAuditDrawer(r);
    });
    // 庫存頁登記的收入（現場販售、義賣…）有沒有進日記帳
    const incomeBtn = el('button', 'btn quiet');
    incomeBtn.type = 'button';
    incomeBtn.append(icon('coin'), el('span', '', '收入有沒有進日記帳'));
    incomeBtn.addEventListener('click', async () => {
      const old = incomeBtn.textContent;
      incomeBtn.disabled = true;
      incomeBtn.replaceChildren(el('span', '', '對帳中…'));
      const r = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stockincome' });
      incomeBtn.disabled = false;
      incomeBtn.replaceChildren(icon('coin'), el('span', '', old));
      if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
      if (!r.missing && !r.missingOrders) return showResult('收入有沒有進日記帳', r.text);
      incomeDrawer(r);
    });
    // 舊資料的「↑ 同上」補成真正的姓名與訂單編號（以後寫入時每一本都會寫，不會再有同上）
    const fillBtn = el('button', 'btn quiet');
    fillBtn.type = 'button';
    fillBtn.append(icon('rows'), el('span', '', '補寫每一本的姓名與訂單'));
    fillBtn.addEventListener('click', async () => {
      const old = fillBtn.textContent;
      fillBtn.disabled = true;
      fillBtn.replaceChildren(el('span', '', '查看中…'));
      const r = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stockfillnames' });
      fillBtn.disabled = false;
      fillBtn.replaceChildren(icon('rows'), el('span', '', old));
      if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
      const lines = (r.rows || []).map((x) => '・第 ' + x.seq + ' 本 → ' + x.use + (x.order ? '（' + x.order + '）' : '（沒有訂單編號）'));
      const bad = (r.unknown || []).map((x) => '・第 ' + x.seq + ' 本：' + x.why);
      if (!r.count) return showResult('補寫姓名與訂單', r.text + (bad.length ? nlText + nlText + '判斷不出來的：' + nlText + bad.join(nlText) : ''));
      if (!window.confirm(r.text + nlText + nlText + lines.slice(0, 40).join(nlText) +
        (lines.length > 40 ? nlText + '…還有 ' + (lines.length - 40) + ' 本' : '') + nlText + nlText + '要補寫嗎？（只改用途與訂單編號，金額與狀態不動）')) return;
      fillBtn.disabled = true;
      fillBtn.replaceChildren(el('span', '', '補寫中…'));
      const done = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stockfillnames', apply: true });
      fillBtn.disabled = false;
      fillBtn.replaceChildren(icon('rows'), el('span', '', old));
      showResult('補寫姓名與訂單', (!done || !done.ok ? '沒有成功：' + ((done && (done.message || done.error)) || '未知原因') : done.text) +
        (bad.length ? nlText + nlText + '判斷不出來、要自己確認的：' + nlText + bad.join(nlText) : ''));
      dropRowsCache('book_copy');
      viewStock();
    });
    // 收拾「收入有沒有進日記帳」補過頭的那幾列（單號 BK- 開頭）
    const undoIncomeBtn = el('button', 'btn quiet');
    undoIncomeBtn.type = 'button';
    undoIncomeBtn.append(icon('out'), el('span', '', '還原補寫的日記帳'));
    undoIncomeBtn.addEventListener('click', async () => {
      const old = undoIncomeBtn.textContent;
      undoIncomeBtn.disabled = true;
      undoIncomeBtn.replaceChildren(el('span', '', '查看中…'));
      const r = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stockincomeundo' });
      undoIncomeBtn.disabled = false;
      undoIncomeBtn.replaceChildren(icon('out'), el('span', '', old));
      if (!r || !r.ok) return alert('沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
      if (!r.count) return showResult('還原補寫的日記帳', r.text);
      const lines0 = (r.rows || []).slice(0, 30).map((x) => '・' + x.date + '　' + x.summary + '　' + nt(x.income) + ' 元');
      if (!window.confirm(r.text + nlText + nlText + lines0.join(nlText) +
        ((r.rows || []).length > 30 ? nlText + '…還有 ' + (r.count - 30) + ' 列' : '') + nlText + nlText +
        '這些是「收入有沒有進日記帳」補寫進去的（單號 BK- 開頭、來源「書籍庫存」）。日記帳的其他列不會動。要全部刪掉嗎？')) return;
      undoIncomeBtn.disabled = true;
      undoIncomeBtn.replaceChildren(el('span', '', '還原中…'));
      const done = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stockincomeundo', apply: true });
      undoIncomeBtn.disabled = false;
      undoIncomeBtn.replaceChildren(icon('out'), el('span', '', old));
      showResult('還原補寫的日記帳', !done || !done.ok ? '沒有成功：' + ((done && (done.message || done.error)) || '未知原因') : done.text);
      dropRowsCache('journal');
    });
    tools.append(addBtn, outBtn, fixBtn, syncBtn, auditBtn, incomeBtn, fillBtn, undoIncomeBtn);
    sheet.append(tools);
  }
  const total = list.reduce((t, x) => ({ printed: t.printed + x.printed, used: t.used + x.used, held: t.held + x.held, left: t.left + x.left, income: t.income + x.income }), { printed: 0, used: 0, held: 0, left: 0, income: 0 });
  info.textContent = '印了 ' + total.printed + ' 本　在庫 ' + total.left + ' 本　預留 ' + total.held + ' 本　已出 ' + total.used + ' 本　累計收入 ' + nt(total.income) + ' 元';

  const cards = el('div', 'tiles');
  [['印量（進）', total.printed + ' 本'], ['在庫（可賣）', total.left + ' 本'], ['預留（已收款待出貨）', total.held + ' 本'], ['已出（銷）', total.used + ' 本'], ['累計收入', nt(total.income) + ' 元']].forEach((pair) => {
    const c = el('div', 'tile');
    c.append(el('div', 'k', pair[0]), el('div', 'n', pair[1]));
    cards.append(c);
  });
  sheet.append(cards);

  // 一個版次一列
  const h2 = el('h2', '', '各版次');
  h2.style.cssText = 'font-size:14px;margin:18px 0 8px;color:var(--ink)';
  sheet.append(h2);
  sheet.append(finTable([
    { label: '版次', get: (x) => x.edition },
    { label: '印量', right: 1, get: (x) => x.printed + ' 本' },
    { label: '已出', right: 1, get: (x) => x.used + ' 本' },
    { label: '預留', right: 1, get: (x) => (x.held ? x.held + ' 本' : '') },
    { label: '在庫', right: 1, strong: 1, get: (x) => x.left + ' 本' },
    { label: '累計收入', right: 1, get: (x) => nt(x.income) + ' 元' },
    { label: '出去的用途', get: (x) => Object.keys(x.bySource).sort((a, b) => x.bySource[b] - x.bySource[a]).map((k) => k + ' ' + x.bySource[k]).join('、') },
  ], list, 'stock.editions'));

  // 下面：版次分頁，內容就是那一刷的每一本
  const editionTabs = el('div', 'tabs');
  editionTabs.style.cssText = 'margin:18px 0 10px';
  const stateBar = el('div');
  stateBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px';
  const bulkBar = el('div');
  bulkBar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 10px';
  bulkBar.hidden = true;
  const listBox = el('div');
  sheet.append(editionTabs, stateBar, bulkBar, listBox);
  const picked = {}; // 勾起來的那幾本

  const stateOf = (d) => String(d.state || '').trim() || ((String(d.source || '').trim() || String(d.use || '').trim()) ? '已出' : '在庫');
  // 預設打開最新那一刷：還有在庫的優先，其餘取排在最後面的
  const withStock = list.filter((x) => x.left > 0);
  let edition = (withStock.length ? withStock[withStock.length - 1] : list[list.length - 1]).edition;
  let stateFilter = '已登記'; // 空白的（還在庫、沒登記過）預設不顯示

  let stockWord = '';
  const paintList = () => {
    // 這一刷的每一本，照流水號由小到大
    // 最新登記的排最上面（第 1 本在最下面）
    const mine = rows
      .filter((r) => String((r.data || {}).edition || '').trim() === edition)
      .sort((a, b) => (Number((b.data || {}).seq) || 0) - (Number((a.data || {}).seq) || 0));
    // 「已登記」＝有寫過東西的（預留、已出，或在庫但有備註）；空白的本數不列
    const logged = (d) => stateOf(d) !== '在庫' || String(d.source || '').trim() || String(d.use || '').trim() || String(d.note || '').trim();
    const count = { 在庫: 0, 預留: 0, 已出: 0, 已登記: 0 };
    mine.forEach((r) => {
      const d = r.data || {};
      count[stateOf(d)] = (count[stateOf(d)] || 0) + 1;
      if (logged(d)) count.已登記++;
    });

    // 狀態篩選
    stateBar.replaceChildren();
    [['已登記', count['已登記'] || 0], ['預留', count['預留'] || 0], ['已出', count['已出'] || 0], ['在庫', count['在庫'] || 0], ['全部', mine.length]].forEach((pair) => {
      const b = el('button', 'btn quiet');
      b.type = 'button';
      b.style.cssText = 'padding:4px 11px;font-size:12.5px;border-radius:20px' +
        (stateFilter === pair[0] ? ';background:var(--accent-soft);color:var(--accent);border-color:var(--accent-soft)' : '');
      b.append(el('span', '', pair[0] + '（' + pair[1] + '）'));
      b.addEventListener('click', () => { stateFilter = pair[0]; paintList(); });
      stateBar.append(b);
    });

    const base = stateFilter === '全部' ? mine
      : stateFilter === '已登記' ? mine.filter((r) => logged(r.data || {}))
      : mine.filter((r) => stateOf(r.data || {}) === stateFilter);
    // 上面那個搜尋框：流水號、來源、用途、訂單、備註都比對
    const word = String(stockWord || '').trim().toLowerCase();
    const shown = !word ? base : base.filter((r) => {
      const d = r.data || {};
      return [d.seq, d.state, d.source, d.use, d.ship, d.order_no, d.out_at, d.note]
        .map((x) => String(x == null ? '' : x)).join(' ').toLowerCase().indexOf(word) !== -1;
    });
    listBox.replaceChildren();
    if (!shown.length) {
      listBox.append(el('p', 'hint', String(stockWord || '').trim() ? '沒有符合「' + stockWord + '」的書。'
        : '這一刷沒有' + (stateFilter === '全部' ? '任何紀錄' : stateFilter === '已登記' ? '登記過的書（都還在庫）' : stateFilter + '的書') + '。'));
      return;
    }
    const newest = Number(shown[0].data.seq) || 0;
    const oldest = Number(shown[shown.length - 1].data.seq) || 0;
    listBox.append(el('p', 'hint', edition + '：第 ' + oldest + '～' + newest + ' 本，共 ' + shown.length + ' 筆，最新登記的在最上面。' +
      (stateFilter === '已登記' && count['在庫'] ? '還有 ' + count['在庫'] + ' 本在庫還沒登記（按上面的「在庫」看）。' : '') +
      '點任何一列可以改那一本（例如送人、損毀、記錯）。'));
    const obj = (META.objects || []).find((o) => o.id === 'book_copy');
    const table = finTable([
      {
        label: '', get: () => '',
      },
      { label: '第幾本', right: 1, get: (x) => String(x.data.seq || '') },
      { label: '狀態', get: (x) => stateOf(x.data) },
      { label: '來源', get: (x) => String(x.data.source || '') },
      { label: '用途', get: (x) => String(x.data.use || '') },
      { label: '寄出方式', get: (x) => String(x.data.ship || '') },
      { label: '收入', right: 1, get: (x) => (Number(x.data.income) ? nt(x.data.income) + ' 元' : '') },
      { label: '訂單', get: (x) => String(x.data.order_no || '') },
      { label: '出庫日期', get: (x) => String(x.data.out_at || '') },
      { label: '備註', get: (x) => String(x.data.note || '') },
    ], shown, 'stock.list');
    Array.from(table.querySelectorAll('tbody tr')).forEach((tr, i) => {
      const row = shown[i];
      if (!row) return;
      // 第一格放勾選框
      const cell = tr.querySelector('td');
      if (cell) {
        cell.style.width = '34px';
        const box = el('input');
        box.type = 'checkbox';
        box.checked = Boolean(picked[row.id]);
        box.style.cssText = 'width:15px;height:15px;accent-color:var(--accent);cursor:pointer';
        box.addEventListener('click', (e) => e.stopPropagation());
        box.addEventListener('change', () => { if (box.checked) picked[row.id] = row; else delete picked[row.id]; paintBulk(shown); });
        cell.append(box);
      }
      if (obj) {
        tr.style.cursor = 'pointer';
        tr.addEventListener('click', () => openDrawer(obj, row));
      }
    });
    listBox.append(table);
    paintBulk(shown);
  };

  // 勾選之後可以一起改狀態
  const paintBulk = (shown) => {
    const ids = Object.keys(picked);
    bulkBar.replaceChildren();
    bulkBar.hidden = false;
    const all = el('button', 'btn quiet');
    all.type = 'button';
    const everyShown = shown.length > 0 && shown.every((r) => picked[r.id]);
    all.append(el('span', '', everyShown ? '取消全選' : '全選這一頁（' + shown.length + '）'));
    all.addEventListener('click', () => {
      if (everyShown) shown.forEach((r) => delete picked[r.id]);
      else shown.forEach((r) => (picked[r.id] = r));
      paintList();
    });
    bulkBar.append(all);
    const count = el('span', '', ids.length ? '已勾選 ' + ids.length + ' 本' : '勾選後可以一次改狀態；要改用途與收入請用上面的「修改用途與收入」');
    count.style.cssText = 'font-size:12.5px;color:var(--muted)';
    bulkBar.append(count);

    const act = (label, run) => {
      const b = el('button', 'btn' + (ids.length ? ' pri' : ''));
      b.type = 'button';
      b.disabled = !ids.length;
      b.append(el('span', '', label));
      b.addEventListener('click', async () => {
        const old = b.textContent;
        b.disabled = true;
        await run(ids.map((id) => picked[id]), b);
        b.disabled = false;
        b.replaceChildren(el('span', '', old));
      });
      bulkBar.append(b);
    };

    // 一次送出去（49 本一本一本存會慢到以為當掉）
    const save = async (list, patchOf, button) => {
      if (button) button.replaceChildren(el('span', '', '處理中…' + list.length + ' 本'));
      const rows = list.map((row) => ({ id: row.id, data: Object.assign({}, row.data, patchOf(row)) }));
      const r = await db('save-many', { object: 'book_copy', rows: rows, who: '批次修改' });
      if (!r.ok) alert('沒有成功：' + (r.message || r.error));
      else if ((r.problems || []).length) alert('有幾本沒改到：' + nlText + r.problems.slice(0, 5).join(nlText));
      Object.keys(picked).forEach((k) => delete picked[k]);
      dropRowsCache('book_copy');
      viewStock();
    };

    act('標為已出…', async (list, button) => {
      const source = window.prompt('這幾本的去向（來源欄）：贈送／現場販售／樣書／損毀／其他', '贈送');
      if (source === null || !source.trim()) return;
      const use = window.prompt('給誰／做什麼（用途欄）', '');
      if (use === null) return;
      await save(list, (row) => ({ state: '已出', source: source.trim(), use: use.trim() || row.data.use || '', out_at: today10() }), button);
    });
    act('標為預留', async (list, button) => {
      if (!window.confirm('把勾選的 ' + list.length + ' 本標成「預留」？')) return;
      await save(list, () => ({ state: '預留' }), button);
    });
    act('放回在庫', async (list, button) => {
      if (!window.confirm('把勾選的 ' + list.length + ' 本放回「在庫」？來源、用途、訂單編號會清掉。')) return;
      await save(list, () => ({ state: '在庫', source: '', use: '', ship: '', income: '', order_no: '', out_at: '', note: '' }), button);
    });
    if (ids.length) {
      const clear = el('button', 'btn quiet');
      clear.type = 'button';
      clear.append(el('span', '', '清除勾選'));
      clear.addEventListener('click', () => { Object.keys(picked).forEach((k) => delete picked[k]); paintList(); });
      bulkBar.append(clear);
    }
  };

  const paintTabs = () => {
    editionTabs.replaceChildren();
    list.forEach((x) => {
      const b = el('button', 'tab' + (edition === x.edition ? ' on' : ''));
      b.type = 'button';
      b.append(el('span', '', x.edition + '（在庫 ' + x.left + '）'));
      b.addEventListener('click', () => { edition = x.edition; paintTabs(); paintList(); });
      editionTabs.append(b);
    });
  };
  paintTabs();
  setPageSearch((v) => { stockWord = v; paintList(); }, '搜尋這一刷（流水號、來源、用途、訂單…）');
  paintList();
}
// 補寫某個版次、某個流水號範圍的來源／用途／收入。
// 2026-12-05 以前一次出很多本時，用途與收入只寫在第一本、其餘寫「↑ 同上」，用這個補回去。
async function stockFix(edition, from, to, data) {
  const got = await loadFinance(['book_copy'], true);
  const hit = (got.book_copy || [])
    .filter((r) => String((r.data || {}).edition || '').trim() === edition)
    .filter((r) => { const n = Number((r.data || {}).seq) || 0; return n >= from && n <= to; })
    .sort((a, b) => (Number((a.data || {}).seq) || 0) - (Number((b.data || {}).seq) || 0));
  if (!hit.length) return { ok: false, message: '這個範圍裡沒有資料（' + edition + ' 第 ' + from + '～' + to + ' 本）。' };
  const count = hit.length;
  // 收入平均分到每一本（餘數給第一本），加總還是原來的數字
  const total = Math.round(Number(data.income) || 0);
  const each = Math.floor(total / count);
  const rest = total - each * count;
  // 留白＝這一欄不動；文字欄位填一個半形減號、金額填 0 ＝清掉（補登重複時要收拾得掉）
  const dash = (v) => String(v || '').trim() === '-';
  const rows = hit.map((r, i) => {
    const patch = {};
    if (data.use) patch.use = dash(data.use) ? '' : data.use;
    if (data.source) patch.source = dash(data.source) ? '' : data.source;
    if (data.note) patch.note = dash(data.note) ? '' : data.note;
    if (data.income !== '' && data.income != null) patch.income = total ? String(each + (i === 0 ? rest : 0)) : '';
    return { id: r.id, data: patch };
  });
  const saved = await db('save-many', { object: 'book_copy', rows: rows, who: '修改用途與收入' });
  dropRowsCache('book_copy');
  if (!saved.ok) return { ok: false, message: '沒有成功：' + (saved.message || saved.error) };
  if ((saved.problems || []).length) return { ok: false, message: saved.problems.slice(0, 3).join('；') };
  const cleared = data.income !== '' && data.income != null && !total;
  return { ok: true, count: count, income: total, cleared: cleared, from: Number(hit[0].data.seq) || from, to: Number(hit[count - 1].data.seq) || to };
}

// 進貨／出庫的小表單，從右邊滑出來
function stockForm(mode, editions) {
  const d = ensureDrawer();
  const add = mode === 'add';
  const fix = mode === 'fix';
  d.title.replaceChildren(el('span', '', add ? '新增庫存（進貨）' : fix ? '修改用途與收入' : '出庫登記'));
  d.body.replaceChildren();
  d.body.append(hint(add
    ? '印了一刷、或收到一批書的時候用。會照這個版次現有的最後一本往下編號。'
    : fix
      ? '指定版次與流水號範圍，一次改來源、用途、收入、備註。' + nlText +
        '・留白的欄位不會動　・文字欄位填一個半形減號「-」＝清空　・收入填 0 ＝把這個範圍的收入清掉' + nlText +
        '收入會平均記在每一本上，加總不變（整張訂單的收入通常只記在第一本，補登時很容易每一本都記一次，用 0 就能收拾）。'
      : '公關贈送、現場販售、樣書這些不是從官網訂單出去的，在這裡登記。會從還在庫的裡面照流水號拿。'));

  const field = (label, node, help) => {
    const wrap = el('div', 'fld');
    wrap.append(el('label', '', label), node);
    if (help) { const t = el('small', '', help); t.style.cssText = 'color:var(--muted);font-size:12px'; wrap.append(t); }
    d.body.append(wrap);
    return node;
  };
  const style = 'font:inherit;font-size:13.5px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%';

  const editionInput = el('input');
  editionInput.setAttribute('list', 'stock-editions');
  editionInput.style.cssText = style;
  editionInput.value = editions[editions.length - 1] || '';
  const datalist = el('datalist');
  datalist.id = 'stock-editions';
  editions.forEach((x) => { const o = el('option'); o.value = x; datalist.append(o); });
  d.body.append(datalist);
  field('版次', editionInput, add ? '新的一刷直接打新名字，例如「二版二刷」' : '');

  const countInput = el('input');
  countInput.type = 'number';
  countInput.min = '1';
  countInput.value = add ? '100' : '1';
  countInput.style.cssText = style;
  let fromInput = null;
  let toInput = null;
  if (fix) {
    fromInput = el('input');
    fromInput.type = 'number';
    fromInput.style.cssText = style;
    field('從第幾本', fromInput, '流水號。例：206');
    toInput = el('input');
    toInput.type = 'number';
    toInput.style.cssText = style;
    field('到第幾本', toInput, '例：255');
  } else {
    field(add ? '這一批幾本' : '出幾本', countInput);
  }

  let sourceInput = null;
  let useInput = null;
  let incomeInput = null;
  if (!add) {
    sourceInput = el('select');
    sourceInput.style.cssText = style;
    if (fix) { const o = el('option', '', '（不改）'); o.value = ''; sourceInput.append(o); }
    ['贈送', '現場販售', '樣書', '損毀', '其他'].forEach((x) => { const o = el('option', '', x); o.value = x; sourceInput.append(o); });
    field('來源（出去的原因）', sourceInput);
    useInput = el('input');
    useInput.style.cssText = style;
    field('用途（給誰／做什麼）', useInput, fix ? '例：榮譽會員廖鉑霆訂購' : '例：臺中市政府王科長、11/30 會員大會');
    incomeInput = el('input');
    incomeInput.type = 'number';
    incomeInput.style.cssText = style;
    field(fix ? '收入合計（這個範圍總共收多少；留白＝不動；填 0 ＝清掉）' : '收入（沒收錢就留白）', incomeInput);
  }
  const noteInput = el('input');
  noteInput.style.cssText = style;
  field('備註', noteInput, add ? '例：2026/11 二刷 100 本，印刷費 18,000' : '');

  const msg = el('p', 'err');
  msg.hidden = true;
  d.body.append(msg);
  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;margin-top:18px;padding-top:16px;border-top:1px solid var(--line)';
  const go = el('button', 'btn pri');
  go.type = 'button';
  go.append(icon('check'), el('span', '', add ? '加入庫存' : fix ? '改這個範圍' : '登記出庫'));
  const cancel = el('button', 'btn quiet');
  cancel.type = 'button';
  cancel.textContent = '取消';
  cancel.addEventListener('click', () => d.hide());
  bar.append(go, cancel);
  d.body.append(bar);

  go.addEventListener('click', async () => {
    const edition = editionInput.value.trim();
    const count = Math.floor(Number(countInput.value) || 0);
    const fail = (text) => { msg.textContent = text; msg.hidden = false; go.disabled = false; };
    go.disabled = true;
    msg.hidden = true;
    if (!edition) return fail('要填版次。');
    if (fix) {
      const a = Math.floor(Number(fromInput.value) || 0);
      const b = Math.floor(Number(toInput.value) || 0);
      if (!(a > 0) || !(b > 0)) return fail('要填流水號範圍（從第幾本、到第幾本）。');
      if (b < a) return fail('「到第幾本」要大於或等於「從第幾本」。');
      if (!useInput.value.trim() && !incomeInput.value.trim() && !sourceInput.value && !noteInput.value.trim()) return fail('至少要填一個要改的欄位。');
      const money0 = incomeInput.value.trim();
      if (money0 && isNaN(Number(money0))) return fail('收入要填數字（填 0 代表清掉）。');
      if (money0 === '0' && !window.confirm('要把 ' + edition + ' 第 ' + a + '～' + b + ' 本的收入清掉嗎？' + nlText +
        '（整張訂單的收入通常只記在第一本，這個動作是用來收拾重複登記的。）')) { go.disabled = false; return; }
      const got = await stockFix(edition, a, b, {
        source: sourceInput.value, use: useInput.value.trim(),
        income: money0 === '' ? '' : Number(money0),
        note: noteInput.value.trim(),
      });
      if (!got.ok) return fail(got.message || '沒有成功');
      d.hide();
      alert('改好了：' + edition + ' 第 ' + got.from + '～' + got.to + ' 本，共 ' + got.count + ' 本' +
        (got.income ? '，收入合計 ' + nt(got.income) + ' 元（平均記在每一本上）' : got.cleared ? '，收入已清掉' : '') + '。');
      return viewStock();
    }
    if (!(count > 0)) return fail('本數要大於 0。');
    if (add) {
      const r = await stockAdd(edition, count, '', noteInput.value.trim());
      if (!r.ok) return fail('沒有成功：' + (r.message || r.error));
      d.hide();
      alert(edition + ' 加了 ' + (r.created || count) + ' 本。');
      return viewStock();
    }
    if (!useInput.value.trim()) return fail('要填用途（給誰／做什麼）。');
    const r = await stockTake(edition, count, {
      source: sourceInput.value, use: useInput.value.trim(),
      income: incomeInput.value.trim() ? Number(incomeInput.value) : '',
      note: noteInput.value.trim(),
    });
    if (!r.ok) return fail(r.message || '沒有成功');
    d.hide();
    alert('已登記出庫：' + edition + ' 第 ' + r.from + (r.count > 1 ? '～' + r.to : '') + ' 本' +
      (r.income ? '，收入合計 ' + nt(r.income) + ' 元（平均記在每一本上）' : '') + '。' +
      (r.income ? nlText + (r.journal && r.journal.wrote ? '日記帳也寫好了（科目：書籍銷售）。'
        : '⚠ 日記帳沒有寫進去，請按「收入有沒有進日記帳」補。') : ''));
    viewStock();
  });

  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}


// ── 挑要顯示哪些欄位 ────────────────────────────────────
// 勾選、上下移動排順序，存在這台電腦的瀏覽器裡（不影響別人）。
function colChooser(obj, objectId, defaultCols) {
  const d = ensureDrawer();
  const pref = colPrefGet(objectId);
  const all = obj.fields.slice();
  let order = (pref.show && pref.show.length ? pref.show : defaultCols).filter((k) => all.some((f) => f.key === k));
  all.forEach((f) => { if (order.indexOf(f.key) === -1) order.push(f.key); });
  const shown = {};
  (pref.show && pref.show.length ? pref.show : defaultCols).forEach((k) => (shown[k] = true));

  d.title.replaceChildren(el('span', '', obj.label + '：顯示欄位'));
  d.body.replaceChildren();
  d.body.append(hint('勾起來的會出現在清單上，由上到下就是欄位的順序。欄寬在清單上拖欄位的右邊界就能調（雙擊邊界回到自動）。這些設定只記在這台電腦。'));

  const listBox = el('div');
  listBox.style.cssText = 'display:flex;flex-direction:column;gap:2px;margin:6px 0 0';
  d.body.append(listBox);

  const paint = () => {
    listBox.replaceChildren();
    order.forEach((key, i) => {
      const f = all.filter((x) => x.key === key)[0];
      if (!f) return;
      const row = el('div');
      row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:' + (shown[key] ? 'var(--sub)' : 'transparent');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = Boolean(shown[key]);
      box.addEventListener('change', () => { shown[key] = box.checked; paint(); });
      const name = el('span', '', f.label);
      name.style.cssText = 'flex:1;font-size:13.5px' + (shown[key] ? '' : ';color:var(--muted)');
      const p = PRIVACY[f.privacy];
      const tag = p ? el('span', 'chip ' + p[1], p[0]) : el('span');
      const move = (step) => {
        const at = order.indexOf(key);
        const to = at + step;
        if (to < 0 || to >= order.length) return;
        order.splice(at, 1);
        order.splice(to, 0, key);
        paint();
      };
      const up = el('button', 'btn quiet');
      up.type = 'button';
      up.style.cssText = 'padding:2px 8px';
      up.textContent = '↑';
      up.disabled = i === 0;
      up.addEventListener('click', () => move(-1));
      const down = el('button', 'btn quiet');
      down.type = 'button';
      down.style.cssText = 'padding:2px 8px';
      down.textContent = '↓';
      down.disabled = i === order.length - 1;
      down.addEventListener('click', () => move(1));
      row.append(box, name, tag, up, down);
      listBox.append(row);
    });
  };
  paint();

  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;margin-top:18px;padding-top:16px;border-top:1px solid var(--line)';
  const save = el('button', 'btn pri');
  save.type = 'button';
  save.append(icon('check'), el('span', '', '套用'));
  save.addEventListener('click', () => {
    const show = order.filter((k) => shown[k]);
    if (!show.length) { alert('至少要留一個欄位。'); return; }
    const next = colPrefGet(objectId);
    next.show = show;
    colPrefSet(objectId, next);
    d.hide();
    viewObject(objectId);
  });
  const reset = el('button', 'btn quiet');
  reset.type = 'button';
  reset.append(el('span', '', '回到預設'));
  reset.addEventListener('click', () => {
    colPrefClear(objectId);
    d.hide();
    viewObject(objectId);
  });
  const cancel = el('button', 'btn quiet');
  cancel.type = 'button';
  cancel.textContent = '取消';
  cancel.addEventListener('click', () => d.hide());
  bar.append(save, reset, cancel);
  d.body.append(bar);

  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}


// ── 收入登錄／支出登錄 ──────────────────────────────────
// 官網來的訂單、報名、會費、請款撥款都會自動進日記帳；
// 這一頁是給「沒有經過官網」的那些：贊助、補助、捐款、網銀直接轉給廠商、自動扣繳…
async function viewLedgerEntry(kind) {
  const income = kind === 'in';
  const title = income ? '收入登錄' : '支出登錄';
  $('crumb').textContent = '財務 › ' + title;
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', income ? '贊助、補助、捐款這些沒有經過官網的收入，在這裡記一筆' : '本會帳戶直接付出去的錢（轉帳給廠商、自動扣繳、秘書薪資）');
  box.append(el('h1', 'page', title), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint(income
    ? '官網的書籍訂單、課程報名、會費繳納都會自動寫進日記帳，不用在這裡重複登記。'
    : '志工或您先墊的錢走「志工請款」，撥款時會自動寫帳；這一頁是本會帳戶直接付出去的。'));

  const got = await loadFinance(['account', 'journal']);
  const accounts = (got.account || [])
    .map((r) => r.data || {})
    .filter((d) => String(d.code || '').trim())
    .filter((d) => (income ? /^4/ : /^[59]/).test(String(d.code).trim()))
    .sort((a, b) => String(a.code).localeCompare(String(b.code)));

  const field = (label, node, help) => {
    const wrap = el('div', 'fld');
    wrap.style.cssText = 'margin:0 0 12px';
    wrap.append(el('label', '', label), node);
    if (help) { const t = el('small', '', help); t.style.cssText = 'color:var(--muted);font-size:12px'; wrap.append(t); }
    return wrap;
  };
  const style = 'font:inherit;font-size:13.5px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%';
  const form = el('div');
  form.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 14px;max-width:760px';

  const dateInput = el('input');
  dateInput.type = 'date';
  dateInput.style.cssText = style;
  dateInput.value = today10();
  const amountInput = el('input');
  amountInput.type = 'number';
  amountInput.min = '0';
  amountInput.style.cssText = style;
  const summaryInput = el('input');
  summaryInput.style.cssText = style;
  summaryInput.placeholder = income ? '例：臺中市政府社區營造補助款' : '例：11 月官網主機費';
  const targetInput = el('input');
  targetInput.style.cssText = style;
  targetInput.placeholder = income ? '誰給的' : '付給誰';
  const codeInput = el('select');
  codeInput.style.cssText = style;
  accounts.forEach((a) => {
    const o = el('option', '', a.code + '　' + (a.name || ''));
    o.value = a.code;
    codeInput.append(o);
  });
  if (!accounts.length) { const o = el('option', '', '（讀不到科目表）'); o.value = ''; codeInput.append(o); }
  const methodInput = el('select');
  methodInput.style.cssText = style;
  ['銀行', '現金', '其他'].forEach((m) => { const o = el('option', '', m); o.value = m; methodInput.append(o); });
  const noInput = el('input');
  noInput.style.cssText = style;
  noInput.placeholder = income ? '例：收據 1024' : '例：發票 AB12345678';
  const taskInput = el('input');
  taskInput.style.cssText = style;
  taskInput.placeholder = '例：中秋音樂會（沒有就留白）';
  const noteInput = el('input');
  noteInput.style.cssText = style;

  form.append(field('日期', dateInput), field('金額', amountInput));
  form.append(field('摘要', summaryInput, '帳上會看到的那一句'));
  form.append(field(income ? '對象（誰給的）' : '對象（付給誰）', targetInput));
  form.append(field('會計科目', codeInput, income ? '4 開頭是收入科目' : '5 開頭是支出科目；9 開頭是暫收暫付'));
  form.append(field('付款方式', methodInput, '銀行＝經本會帳戶，對帳時會去比對銀行明細'));
  form.append(field(income ? '單號／收據編號' : '單號／發票號碼', noInput));
  form.append(field('任務／活動', taskInput));
  form.append(field('備註', noteInput));
  sheet.append(form);

  const msg = el('p', 'err');
  msg.hidden = true;
  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;margin:6px 0 0';
  const save = el('button', 'btn pri');
  save.type = 'button';
  save.append(icon('check'), el('span', '', '記一筆'));
  bar.append(save);
  sheet.append(msg, bar);

  // 最近登記的（同一種進出）
  const recent = el('div');
  recent.style.cssText = 'margin:22px 0 0';
  sheet.append(recent);
  const paintRecent = (rows) => {
    const mine = (rows || [])
      .map((r) => r.data || {})
      .filter((d) => (income ? Number(d.income) > 0 : Number(d.expense) > 0))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .slice(0, 10);
    recent.replaceChildren();
    if (!mine.length) return;
    const h = el('h2', '', '最近 10 筆' + (income ? '收入' : '支出'));
    h.style.cssText = 'font-size:14px;margin:0 0 8px;color:var(--ink)';
    recent.append(h);
    recent.append(finTable([
      { label: '日期', get: (x) => String(x.date || '').slice(0, 10) },
      { label: '摘要', get: (x) => String(x.summary || '') },
      { label: '科目', get: (x) => String(x.code || '') },
      { label: '對象', get: (x) => String(x.target || '') },
      { label: '金額', right: 1, get: (x) => nt(income ? x.income : x.expense) + ' 元' },
      { label: '來源', get: (x) => String(x.source || '') },
    ], mine, 'ledger.' + kind));
  };
  paintRecent(got.journal);

  save.addEventListener('click', async () => {
    const amount = Math.round(Number(amountInput.value) || 0);
    const fail = (text) => { msg.textContent = text; msg.hidden = false; save.disabled = false; };
    save.disabled = true;
    msg.hidden = true;
    if (!dateInput.value) return fail('要填日期。');
    if (!(amount > 0)) return fail('金額要大於 0。');
    if (!summaryInput.value.trim()) return fail('要填摘要。');
    if (!codeInput.value) return fail('要挑一個會計科目。');
    const data = {
      date: dateInput.value,
      source: income ? '收入登錄' : '支出登錄',
      no: noInput.value.trim(),
      summary: summaryInput.value.trim(),
      code: codeInput.value,
      income: income ? amount : '',
      expense: income ? '' : amount,
      target: targetInput.value.trim(),
      task: taskInput.value.trim(),
      method: methodInput.value,
      note: noteInput.value.trim(),
    };
    // 收入填了收據號碼就同時寫進「憑證」，收據紀錄那一頁才看得到
    if (income && serialIn(data.no)) data.voucher = serialIn(data.no);
    const r = await db('save', { object: 'journal', id: '', data: data });
    save.disabled = false;
    if (!r.ok) return fail('沒有記成功：' + (r.message || r.error));
    dropRowsCache('journal');
    alert('記好了：' + data.summary + '　' + nt(amount) + ' 元');
    amountInput.value = '';
    summaryInput.value = '';
    targetInput.value = '';
    noInput.value = '';
    noteInput.value = '';
    const fresh = await loadFinance(['journal'], true);
    paintRecent(fresh.journal);
  });
}


// ── 會費催繳 ────────────────────────────────────────────
// 還沒繳的有效會員（永久會員、已繳的、已回報待對帳的都不算）
async function viewDuesRemind() {
  $('crumb').textContent = '財務 › 會費催繳';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '會費催繳'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('名單是即時算的：會籍到期前 ' + 60 + ' 天內或已過期、而且今年度還沒入帳的有效會員。永久會員與已回報待對帳的不會出現。'));

  const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'dues_unpaid' });
  if (!r || !r.ok) { sheet.append(el('p', 'err', '讀不到名單：' + ((r && (r.message || r.error)) || '未知原因'))); return; }
  const rows = r.rows || [];
  if (!rows.length) { info.textContent = '目前沒有需要催繳的會員'; sheet.append(el('p', 'hint', '大家都繳了，或還沒到開放繳費的時間。')); return; }
  const withEmail = rows.filter((x) => x.email);
  info.textContent = rows.length + ' 位還沒繳　有 Email 的 ' + withEmail.length + ' 位　合計 ' + nt(rows.reduce((t, x) => t + (Number(x.amount) || 0), 0)) + ' 元';

  // 勾選
  const picked = {};
  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:4px 0 14px';
  sheet.append(bar);
  const out = el('p', 'hint');
  out.hidden = true;

  const paintBar = () => {
    const ids = Object.keys(picked);
    bar.replaceChildren();
    const all = el('button', 'btn quiet');
    all.type = 'button';
    const every = rows.length > 0 && rows.every((x) => picked[x.memberId]);
    all.append(el('span', '', every ? '取消全選' : '全選（' + rows.length + '）'));
    all.addEventListener('click', () => {
      if (every) rows.forEach((x) => delete picked[x.memberId]);
      else rows.forEach((x) => (picked[x.memberId] = x));
      paint();
    });
    bar.append(all);
    const count = el('span', '', ids.length ? '已勾選 ' + ids.length + ' 位' : '勾選後可以寄信或複製 Email');
    count.style.cssText = 'font-size:12.5px;color:var(--muted)';
    bar.append(count);

    const mailBtn = (label, last) => {
      const b = el('button', 'btn' + (ids.length ? ' pri' : ''));
      b.type = 'button';
      b.disabled = !ids.length;
      b.append(icon('doc'), el('span', '', label));
      b.addEventListener('click', async () => {
        const list = ids.map((id) => picked[id]).filter((x) => x.email);
        if (!list.length) return alert('勾選的這幾位都沒有 Email，請用下面的 LINE 訊息。');
        if (!window.confirm('要寄給 ' + list.length + ' 位嗎？' + (ids.length - list.length ? '（另外 ' + (ids.length - list.length) + ' 位沒有 Email，會略過）' : ''))) return;
        b.disabled = true;
        const done = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'dues_remind', ids: ids, last: last });
        b.disabled = false;
        out.hidden = false;
        out.className = done && done.ok ? 'hint' : 'err';
        out.textContent = done && done.ok ? done.text : '沒有成功：' + ((done && (done.message || done.error)) || '未知原因');
      });
      bar.append(b);
    };
    mailBtn('寄催繳 Email', false);
    mailBtn('寄最後提醒', true);

    const copyBtn = el('button', 'btn quiet');
    copyBtn.type = 'button';
    copyBtn.disabled = !ids.length;
    copyBtn.append(icon('doc'), el('span', '', '複製 Email'));
    copyBtn.addEventListener('click', () => {
      const list = ids.map((id) => picked[id]).map((x) => x.email).filter(Boolean);
      navigator.clipboard.writeText(list.join(', '));
      out.hidden = false;
      out.className = 'hint';
      out.textContent = '已複製 ' + list.length + ' 個 Email，貼到 Gmail 的密件副本就可以寄。';
    });
    bar.append(copyBtn);
    if (ids.length) {
      const clear = el('button', 'btn quiet');
      clear.type = 'button';
      clear.append(el('span', '', '清除勾選'));
      clear.addEventListener('click', () => { Object.keys(picked).forEach((k) => delete picked[k]); paint(); });
      bar.append(clear);
    }
  };

  const listBox = el('div');
  sheet.append(listBox, out);
  const paint = () => {
    paintBar();
    listBox.replaceChildren();
    const table = finTable([
      { label: '', get: () => '' },
      { label: '會員編號', get: (x) => x.memberId },
      { label: '姓名', get: (x) => x.name },
      { label: '類別', get: (x) => x.type },
      { label: '會籍到期', get: (x) => x.until || '' },
      { label: '應繳年度', get: (x) => String(x.year) },
      { label: '金額', right: 1, get: (x) => nt(x.amount) + ' 元' },
      { label: 'Email', get: (x) => x.email || '（沒有）' },
      { label: 'LINE 名稱', get: (x) => x.lineName || '' },
      { label: '收款', get: () => '已收到款' },
      { label: '訊息', get: () => '複製' },
    ], rows, 'dues.remind');
    Array.from(table.querySelectorAll('tbody tr')).forEach((tr, i) => {
      const x = rows[i];
      if (!x) return;
      const cells = tr.querySelectorAll('td');
      const first = cells[0];
      if (first) {
        first.style.width = '34px';
        const boxEl = el('input');
        boxEl.type = 'checkbox';
        boxEl.checked = Boolean(picked[x.memberId]);
        boxEl.style.cssText = 'width:15px;height:15px;accent-color:var(--accent);cursor:pointer';
        boxEl.addEventListener('change', () => { if (boxEl.checked) picked[x.memberId] = x; else delete picked[x.memberId]; paintBar(); });
        first.append(boxEl);
      }
      // 倒數第二欄：這一位匯款進來了 → 建會費紀錄並直接入帳（延長會籍、寫日記帳、寄確認信）
      const payCell = cells[cells.length - 2];
      if (payCell) {
        payCell.style.cursor = 'pointer';
        payCell.style.color = 'var(--accent)';
        payCell.style.fontWeight = '600';
        payCell.title = '收到這一位的匯款了：建紀錄並直接入帳';
        payCell.addEventListener('click', async () => {
          const last5 = window.prompt(x.name + '（' + x.memberId + '）匯款帳號後五碼（可留空）：', '');
          if (last5 === null) return;
          if (!window.confirm('確定 ' + x.name + ' 的 ' + x.year + ' 年度會費 ' + nt(x.amount) + ' 元已經入帳嗎？\n按下去會延長會籍、寫一列日記帳、寄確認信給會員。')) return;
          payCell.textContent = '處理中…';
          const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'dues_settle', memberId: x.memberId, last5: last5.trim() });
          if (!r || !r.ok) {
            payCell.textContent = '已收到款';
            say(false, '沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
            return;
          }
          dropRowsCache();
          say(true, r.text);
          setTimeout(viewDuesRemind, 1200);
        });
      }
      const copyCell = cells[cells.length - 1];
      if (copyCell) {
        copyCell.style.cursor = 'pointer';
        copyCell.style.color = 'var(--accent)';
        copyCell.title = '複製這一位的催繳訊息（可貼到 LINE）';
        copyCell.addEventListener('click', () => {
          navigator.clipboard.writeText(x.message);
          out.hidden = false;
          out.className = 'hint';
          out.textContent = '已複製 ' + x.name + ' 的催繳訊息，貼到 LINE 就可以。';
        });
      }
    });
    listBox.append(table);
  };
  paint();
}


// ── 課程活動清單：每一列的「產生問卷」與「建檔」 ─────────
// 設定庫沒辦法描述這種互動，所以寫在這裡；要讓別的項目也有每列按鈕，加進 ROW_ACTIONS 就好。
const ROW_ACTIONS = {
  event: [
    { label: '產生問卷', icon: 'doc', run: (row) => surveyDrawer(row) },
    { label: '建檔', icon: 'cube', run: (row) => eventFileDrawer(row) },
  ],
  meeting: [
    { label: '發送會議通知', icon: 'out', run: (row) => meetingNoticeDrawer(row) },
    // 開完會按這顆：勾實際出席的人，每人寫一列參與紀錄（出席積分 1）
    { label: '結算出席', icon: 'check', run: (row) => meetingAttendDrawer(row) },
  ],
  member: [
    // drawerOnly：只在點開那一筆的抽屜裡出現，清單不多一欄
    { label: '連結 LINE', icon: 'link', drawerOnly: 1, run: (row) => memberLineDrawer(row) },
  ],
  order: [
    // 手動建的單（面交、現場）沒走「確認收款」，書不會自動從庫存扣，這裡補綁
    { label: '從庫存扣這張單的書', icon: 'cube', drawerOnly: 1, run: (row) => orderStockDrawer(row) },
  ],
  task: [
    // 一次把參與這個任務的志工都勾起來，積分自動算
    { label: '加參與志工', icon: 'user', run: (row) => taskVolunteersDrawer(row) },
  ],
};

// 任務的參與志工：一次勾好幾位，積分照任務積分×角色加權自動算。
// 常態性的（每週固定來幫忙）不用每次登記：選「常態」，填從哪一天開始、每月幾分就好。
async function taskVolunteersDrawer(row) {
  const task = row.data || {};
  const name = String(task.name || '').trim();
  const conf = pointsConf();
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '加參與志工　' + name));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  const info = el('p', 'hint', '讀取志工名冊中…');
  d.body.append(info);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;

  const pull = async (object, where) => {
    const r = await db('list', Object.assign({ object: object, limit: 1000 }, where || {}));
    return r.ok ? (r.rows || []) : null;
  };
  const vols = await pull('volunteer');
  if (!vols) { info.className = 'err'; info.textContent = '讀不到志工名冊'; return; }
  const parts = (await pull('participation')) || [];
  const mine = parts.filter((r) => String((r.data || {}).task || '').trim() === name);
  const base = taskPoints(task);
  info.className = 'hint';
  d.body.append(hint('同一位可以重複加：常態任務一個人常常出動好幾次，每一次就是一筆、各自給分。' +
    '改好日期再勾一次就好；同一天重複加會先提醒您。'));
  info.textContent = '任務積分 ' + (base || '（還沒填）') + '　角色加權：' +
    Object.keys(conf.weights).map((k) => k + ' ' + conf.weights[k] + ' 倍').join('、');

  // 已經加過的
  const mineBox = el('div');
  d.body.append(mineBox);
  const paintMine = () => {
    mineBox.replaceChildren();
    const h = el('h3', '', '已經加過的參與者（' + mine.length + '）');
    h.style.cssText = 'font-size:14px;margin:14px 0 6px';
    mineBox.append(h);
    if (!mine.length) { mineBox.append(el('p', 'hint', '還沒有人。')); return; }
    mine.forEach((r) => {
      const x = r.data || {};
      const line0 = el('div');
      line0.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px;padding:5px 0;border-bottom:1px solid var(--line-soft)';
      const got = pointsOfRow(x, { [name]: task }, conf, new Date().getFullYear());
      line0.append(el('b', '', String(x.who || '')), el('span', '', [String(x.role || '組員'),
        String(x.kind || '單次') === '常態' ? '常態　每月 ' + (Number(x.monthly) || conf.monthlyDefault) + ' 分　' + String(x.date || '').slice(0, 10) + ' 起' + (x.until ? '～' + String(x.until).slice(0, 10) : '（持續中）') : String(x.date || '').slice(0, 10),
        '今年 ' + got.points + ' 分'].filter(Boolean).join('　')));
      const drop = el('button', 'btn quiet');
      drop.type = 'button';
      drop.style.cssText = 'padding:2px 9px;font-size:12px';
      drop.append(icon('out'), el('span', '', '移除'));
      drop.addEventListener('click', async () => {
        if (!window.confirm('要把 ' + x.who + ' 從這個任務的參與者移除嗎？（積分也會跟著不算）')) return;
        drop.disabled = true;
        const r0 = await db('remove', { object: 'participation', id: r.id, who: '任務參與者' });
        if (!r0.ok) { drop.disabled = false; say0(false, '移不掉：' + (r0.message || r0.error)); return; }
        mine.splice(mine.indexOf(r), 1);
        dropRowsCache('participation');
        paintMine();
      });
      line0.append(drop);
      mineBox.append(line0);
    });
  };

  const msg = el('p', 'hint');
  const say0 = (ok, text) => { msg.className = ok ? 'hint' : 'err'; msg.textContent = text; };
  paintMine();

  // 要加的人
  const h2 = el('h3', '', '加人');
  h2.style.cssText = 'font-size:14px;margin:18px 0 6px';
  d.body.append(h2);

  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 10px';
  const mk = (label0, node) => { const w = el('label'); w.style.cssText = 'display:flex;gap:5px;align-items:center;font-size:12.5px;color:var(--muted)'; w.append(el('span', '', label0), node); return w; };
  const css = 'font:inherit;font-size:13px;padding:4px 8px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink)';
  const kind = el('select');
  kind.style.cssText = css;
  ['單次', '常態'].forEach((k) => { const o = el('option', '', k); o.value = k; kind.append(o); });
  const role = el('select');
  role.style.cssText = css;
  conf.roles.forEach((k) => { const o = el('option', '', k + '（' + conf.weights[k] + ' 倍）'); o.value = k; if (k === '組員') o.selected = true; role.append(o); });
  const day = el('input');
  day.type = 'date';
  day.style.cssText = css;
  day.value = String(task.start || '').slice(0, 10) || today10();
  const monthly = el('input');
  monthly.type = 'number';
  monthly.min = '0';
  monthly.step = '0.5';
  monthly.value = String(conf.monthlyDefault);
  monthly.style.cssText = css + ';width:80px';
  const until = el('input');
  until.type = 'date';
  until.style.cssText = css;
  const monthlyBox = mk('每月積分', monthly);
  const untilBox = mk('結束日（留白＝持續中）', until);
  const dayBox = mk('日期', day);
  const setKind = () => {
    const on = kind.value === '常態';
    monthlyBox.hidden = !on;
    untilBox.hidden = !on;
    dayBox.replaceChildren(el('span', '', on ? '從哪一天開始' : '日期'), day);
  };
  kind.addEventListener('change', setKind);
  bar.append(mk('類型', kind), mk('角色', role), dayBox, monthlyBox, untilBox);
  d.body.append(bar);
  setKind();

  const picked = {};
  const teams = {};
  vols.forEach((r) => {
    const v = r.data || {};
    if (['退出', '退隊', '未錄取', '取消'].indexOf(String(v.status || '').trim()) !== -1) return;
    const t = String(v.team || '（沒分組）');
    (teams[t] = teams[t] || []).push(r);
  });
  const boxes = [];
  Object.keys(teams).sort().forEach((t) => {
    const h3 = el('h4', '', t);
    h3.style.cssText = 'font-size:13px;margin:12px 0 4px;color:var(--muted)';
    d.body.append(h3);
    const wrap = el('div');
    wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px 16px';
    teams[t].forEach((r) => {
      const v = r.data || {};
      const nick = String(v.nickname || '').trim();
      if (!nick) return;
      const lab = el('label');
      lab.style.cssText = 'display:flex;gap:6px;align-items:center;font-size:13px;min-width:150px';
      const cb = el('input');
      cb.type = 'checkbox';
      cb.style.cssText = 'width:15px;height:15px;accent-color:var(--accent);cursor:pointer';
      // 同一位可以重複加：常態任務一個人會出動很多次，每一次都算一筆、各自給分。
      // 只有「同一天又加一次」才提醒，因為那多半是手滑（2026-12-30 秘書長要求）
      const mineRows = mine.filter((m) => String((m.data || {}).who || '').trim() === nick);
      const days = mineRows.map((m) => String((m.data || {}).date || '').slice(0, 10)).filter(Boolean).sort();
      cb.dataset.who = nick;
      cb.dataset.days = days.join(',');
      cb.addEventListener('change', () => { if (cb.checked) picked[nick] = v; else delete picked[nick]; count(); });
      boxes.push(cb);
      lab.append(cb, el('span', '', nick + (v.role ? '（' + v.role + '）' : '')));
      if (mineRows.length) {
        // 「已加過」的提醒留著（秘書長要），但不再鎖住，還是可以再加一次
        const warn = el('small', '', '已加 ' + mineRows.length + ' 次' + (days.length ? '（' + days.map((x) => x.slice(5)).join('、') + '）' : ''));
        warn.style.cssText = 'color:var(--alert);white-space:nowrap';
        lab.append(warn);
      }
      wrap.append(lab);
    });
    d.body.append(wrap);
  });

  const go = el('button', 'btn pri');
  go.type = 'button';
  const count = () => {
    const ids = Object.keys(picked);
    go.disabled = !ids.length;
    const each = kind.value === '常態'
      ? half((Number(monthly.value) || conf.monthlyDefault) * (conf.weights[role.value] == null ? 1 : conf.weights[role.value])) + ' 分／月'
      : half(base * (conf.weights[role.value] == null ? 1 : conf.weights[role.value])) + ' 分';
    go.replaceChildren(icon('check'), el('span', '', ids.length ? '加入 ' + ids.length + ' 位（每人 ' + each + '）' : '先勾要加誰'));
  };
  [kind, role, monthly].forEach((n) => n.addEventListener('change', count));
  count();
  go.addEventListener('click', async () => {
    const ids = Object.keys(picked);
    if (!ids.length) return;
    const regular = kind.value === '常態';
    // 同一天同一個人已經有一筆的話，這次會變成兩筆 —— 先講清楚
    const sameDay = ids.filter((who) => (boxes.filter((b) => b.dataset.who === who)[0] || { dataset: {} }).dataset.days &&
      String((boxes.filter((b) => b.dataset.who === who)[0] || { dataset: {} }).dataset.days).split(',').indexOf(day.value) !== -1);
    if (!window.confirm('要把這 ' + ids.length + ' 位加進「' + name + '」嗎？' + nlText + nlText +
      ids.join('、') + nlText +
      (sameDay.length ? nlText + '⚠ ' + sameDay.join('、') + ' 在 ' + day.value + ' 已經有一筆了，這樣會變成兩筆（積分也算兩次）。' + nlText : '') +
      nlText +
      '角色：' + role.value + '　' + (regular
        ? '常態，' + day.value + ' 起每月 ' + (Number(monthly.value) || conf.monthlyDefault) + ' 分' + (until.value ? '，到 ' + until.value : '（持續中）')
        : '單次，' + day.value + '，每人 ' + half(base * (conf.weights[role.value] == null ? 1 : conf.weights[role.value])) + ' 分'))) return;
    go.disabled = true;
    go.replaceChildren(el('span', '', '寫入中…'));
    const rows = ids.map((who) => ({
      date: day.value, task: name, who: who, role: role.value,
      kind: regular ? '常態' : '單次',
      monthly: regular ? (Number(monthly.value) || conf.monthlyDefault) : '',
      until: regular ? until.value : '',
      attended: regular ? '' : '是',
      note: '',
    }));
    // 一筆一筆建（/api/bulk 要 admin 才能用，重複的人畫面上已經擋掉了）
    let made = 0;
    let bad0 = '';
    for (const one of rows) {
      const r0 = await db('save', { object: 'participation', id: '', data: one });
      if (r0.ok) made += 1; else bad0 = bad0 || (one.who + '：' + (r0.message || r0.error));
    }
    go.disabled = false;
    count();
    if (!made) { say0(false, '沒有成功：' + (bad0 || '未知原因')); return; }
    say0(!bad0, '完成：加了 ' + made + ' 位' + (bad0 ? '，但有人沒成功（' + bad0 + '）' : '') + '。到「志工積分」那一頁看累計。');
    dropRowsCache('participation');
    const again = await pull('participation');
    mine.length = 0;
    (again || []).filter((r) => String((r.data || {}).task || '').trim() === name).forEach((r) => mine.push(r));
    paintMine();
    boxes.forEach((cb) => { cb.checked = false; });
    Object.keys(picked).forEach((k) => delete picked[k]);
    count();
  });
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '關閉';
  close.addEventListener('click', () => d.hide());
  const barGo = el('div');
  barGo.style.cssText = 'display:flex;gap:8px;margin-top:18px;padding-top:14px;border-top:1px solid var(--line)';
  barGo.append(go, close);
  d.body.append(barGo, msg);
}

// 會議開完：勾實際出席的人，每人寫一列參與紀錄（出席積分 1，見 Admin.gs 的 MEETING_SETTLE）。
// LINE 回覆過「#出席」的會預先勾好；回覆出席卻沒勾＝缺席、回覆請假＝請假。
// 重跑同一場只會更新既有那幾列，不會重複寫。
async function meetingAttendDrawer(row) {
  const id = String(row.id || (row.data && row.data.id) || '').trim();
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '結算出席'));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  const info = el('p', 'hint', '讀取名單中…');
  d.body.append(info);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;

  const got = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'meeting_attend', id: id });
  if (!got || !got.ok) { info.className = 'err'; info.textContent = '讀不到：' + ((got && (got.message || got.error)) || '未知原因'); return; }
  d.title.replaceChildren(el('span', '', '結算出席　' + got.name));
  info.className = 'hint';
  info.textContent = got.when + (got.status ? '　' + got.status : '');
  if (got.doc && got.doc.url) {
    const a0 = el('a', '', '開會議紀錄文件');
    a0.href = got.doc.url;
    a0.target = '_blank';
    a0.style.cssText = 'font-size:12.5px';
    d.body.append(a0);
  }
  // 出席以會議紀錄文件的「參與人員」為準；抓不到才退回 LINE 回覆＋手動勾
  const fromDoc = got.doc || {};
  let c0 = null;
  if (fromDoc.ok) {
    d.body.append(hint('已經照會議紀錄勾好了：文件分頁「' + fromDoc.tab + '」的「參與人員」寫了 ' + (fromDoc.names || []).length + ' 位，' +
      '對到名冊的 ' + (fromDoc.matched || []).length + ' 位（下面已經勾起來）。有出入就直接改勾選再結算。'));
    if ((fromDoc.guessed || []).length) {
      c0 = el('p', 'hint', '紀錄裡的寫法跟名冊不一樣，我當成同一位：' + fromDoc.guessed.join('、') + '（對錯人的話把勾取消就好）');
      d.body.append(c0);
    }
    if ((fromDoc.unknown || []).length) {
      d.body.append(el('p', 'err', '紀錄上這幾位對不到志工名冊，不會給分：' + fromDoc.unknown.join('、') +
        '（名字寫法跟名冊不一樣、或根本不是志工，例如來賓、會員）'));
    }
  } else {
    d.body.append(el('p', 'err', '沒辦法從會議紀錄抓參與人員：' + (fromDoc.why || '沒有會議文件') +
      '　→ 改用 LINE「#出席」的回覆預先勾選，請自己核對。'));
  }
  d.body.append(hint('勾起來＝出席（積分 ' + got.points + '，角色「' + got.role + '」）；LINE 回覆出席卻沒勾＝缺席；回覆請假＝請假；兩種都沒有就不寫。' +
    '同一場重跑只會更新原本那幾列，不會重複。結算完會順便把會議狀態改成「已召開」，積分在「志工積分」與志工那一頁看得到。'));
  if ((got.strangers || []).length) d.body.append(el('p', 'hint', '這幾位 LINE 回覆過但不在在職志工名單：' + got.strangers.join('、')));
  if ((got.done || []).length) d.body.append(hint('這一場之前結算過：' + got.done.map((x) => x.who + ' ' + x.attended).join('、') + '。重新勾選後按確認就會更新。'));

  const doneOf = {};
  (got.done || []).forEach((x) => (doneOf[x.who] = x.attended));
  const boxes = [];
  const wrap = el('div');
  wrap.style.cssText = 'display:flex;flex-direction:column;gap:2px;margin:10px 0 0;max-height:46vh;overflow:auto;border:1px solid var(--line);border-radius:10px;padding:8px 12px';
  (got.list || []).forEach((p) => {
    const lab = el('label');
    lab.style.cssText = 'display:flex;gap:8px;align-items:center;font-size:13px;padding:3px 0';
    const cb = el('input');
    cb.type = 'checkbox';
    cb.style.cssText = 'width:15px;height:15px;accent-color:var(--accent);cursor:pointer';
    cb.checked = fromDoc.ok ? Boolean(p.inDoc) : (doneOf[p.name] ? doneOf[p.name] === '出席' : p.rsvp === '出席');
    cb.dataset.who = p.name;
    cb.addEventListener('change', count);
    boxes.push(cb);
    const tag = [
      p.inDoc ? '會議紀錄有寫' : '',
      p.outside ? '（通知對象沒列到）' : '',
      p.rsvp === '出席' ? 'LINE 回覆出席' : p.rsvp === '請假' ? 'LINE 回覆請假' : '',
    ].filter(Boolean).join('　') || (fromDoc.ok ? '紀錄裡沒有' : '未回覆');
    const note0 = el('small', '', '　' + tag + (doneOf[p.name] ? '　上次結算：' + doneOf[p.name] : ''));
    note0.style.color = 'var(--muted)';
    lab.append(cb, el('span', '', p.name), note0);
    wrap.append(lab);
  });
  d.body.append(wrap);
  if (!(got.list || []).length) d.body.append(el('p', 'err', '這一場沒有受邀的在職志工（看「通知對象」那一欄）。'));

  const msg = el('p', 'hint');
  const go = el('button', 'btn pri');
  go.type = 'button';
  function count() {
    const n = boxes.filter((b) => b.checked).length;
    go.replaceChildren(icon('check'), el('span', '', '確認結算（出席 ' + n + ' 人）'));
  }
  count();
  const byDoc = el('button', 'btn quiet');
  byDoc.type = 'button';
  byDoc.append(icon('doc'), el('span', '', '照會議紀錄重新勾'));
  byDoc.disabled = !fromDoc.ok;
  byDoc.addEventListener('click', () => {
    boxes.forEach((b) => { b.checked = (fromDoc.matched || []).indexOf(b.dataset.who) !== -1; });
    count();
  });
  const all = el('button', 'btn quiet');
  all.type = 'button';
  all.textContent = '全部到齊';
  all.addEventListener('click', () => { boxes.forEach((b) => { b.checked = true; }); count(); });
  const none = el('button', 'btn quiet');
  none.type = 'button';
  none.textContent = '全部不勾';
  none.addEventListener('click', () => { boxes.forEach((b) => { b.checked = false; }); count(); });
  go.addEventListener('click', async () => {
    const names = boxes.filter((b) => b.checked).map((b) => b.dataset.who);
    if (!window.confirm('要照這樣結算 ' + got.name + ' 的出席嗎？' + nlText + nlText +
      '出席 ' + names.length + ' 人：' + (names.join('、') || '（沒有人）') + nlText + nlText +
      '每位出席的會拿 ' + got.points + ' 分，會議狀態會改成「已召開」。')) return;
    go.disabled = true;
    go.replaceChildren(el('span', '', '寫入中…'));
    const done = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'meeting_attend_apply', id: id, names: names });
    go.disabled = false;
    count();
    if (!done || !done.ok) { msg.className = 'err'; msg.textContent = '沒有成功：' + ((done && (done.message || done.error)) || '未知原因'); return; }
    msg.className = 'hint';
    msg.textContent = done.text;
    dropRowsCache('participation');
    dropRowsCache('meeting');
  });
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '關閉';
  close.addEventListener('click', () => d.hide());
  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  bar.append(go, byDoc, all, none, close);
  d.body.append(bar, msg);
}

// 過往的志工例會一次補算：讀那份一個月一個分頁的會議紀錄，缺的會議先補建，再照一般結算流程跑。
// 照慣例：先預覽 → 逐月勾選 → 套用（同一個月重跑只會更新原本那幾列，不會重複算）。
async function meetingBackfillDrawer(year, after) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '從會議紀錄補算出席'));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  const info = el('p', 'hint', '讀會議紀錄中…（分頁多的話要等十幾秒）');
  d.body.append(info);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;

  const ask = async (extra) => appsScript(Object.assign({
    action: 'adminTool', token: sessionStorageToken(), tool: 'meeting_backfill', year: year,
  }, extra || {}));

  let got = await ask();
  if (!got || !got.ok) { info.className = 'err'; info.textContent = '讀不到：' + ((got && (got.message || got.error)) || '未知原因'); return; }

  const paint = () => {
    d.body.replaceChildren();
    d.body.append(el('p', '', got.text || ''));
    d.body.append(hint('志工例會的紀錄是一份文件、一個月一個分頁。勾起來的月份才會寫，沒勾的不動；' +
      '資料庫裡還沒有的那幾場會議會自動補建（狀態「已召開」）。同一個月重跑只會更新原本那幾列，不會重複算。'));
    if (got.link) {
      const a0 = el('a', '', '開會議紀錄文件');
      a0.href = got.link;
      a0.target = '_blank';
      a0.style.cssText = 'font-size:12.5px';
      d.body.append(a0);
    }

    const picked = {};
    const boxes = [];
    (got.months || []).forEach((m) => {
      const row = el('label');
      row.style.cssText = 'display:flex;gap:8px;align-items:flex-start;font-size:13px;padding:6px 0;border-bottom:1px solid var(--line-soft)';
      const cb = el('input');
      cb.type = 'checkbox';
      cb.style.cssText = 'width:15px;height:15px;margin-top:3px;accent-color:var(--accent);cursor:pointer';
      const okRow = m.ok && m.matched.length > 0;
      cb.disabled = !okRow;
      cb.checked = okRow;
      if (cb.checked) picked[m.key] = m;
      cb.addEventListener('change', () => { if (cb.checked) picked[m.key] = m; else delete picked[m.key]; count(); });
      boxes.push(cb);
      const txt = m.month + ' 月　' + m.date + '　' + (m.meetingId ? m.meetingName : m.meetingName + '（會自動補建）') +
        (m.ok ? '　出席 ' + m.matched.length + ' 位：' + m.matched.join('、') : '　⚠ ' + m.why) +
        (m.done ? '　（已經有 ' + m.done + ' 筆紀錄，會更新）' : '') +
        ((m.unknown || []).length ? '　對不到：' + m.unknown.join('、') : '') +
        ((m.guessed || []).length ? '　寫法不同：' + m.guessed.join('、') : '');
      const span = el('span', '', txt);
      if (!m.ok) span.style.color = 'var(--alert)';
      row.append(cb, span);
      d.body.append(row);
    });

    const msg = el('p', 'hint');
    const go = el('button', 'btn pri');
    go.type = 'button';
    const count = () => {
      const keys = Object.keys(picked);
      go.disabled = !keys.length;
      const people = keys.reduce((t, k) => t + picked[k].matched.length, 0);
      go.replaceChildren(icon('check'), el('span', '', keys.length ? '補算這 ' + keys.length + ' 個月（' + people + ' 人次）' : '先勾要補算哪幾個月'));
    };
    count();
    go.addEventListener('click', async () => {
      const keys = Object.keys(picked).sort((a, b) => Number(a) - Number(b));
      if (!keys.length) return;
      if (!window.confirm('要補算這 ' + keys.length + ' 個月的出席嗎？' + nlText + nlText +
        keys.map((k) => '・' + picked[k].month + ' 月　' + picked[k].date + '　' + picked[k].matched.length + ' 位').join(nlText) + nlText + nlText +
        '會自動補建缺的會議，並寫進參與紀錄（出席積分照每一場的「出席積分」欄，留白＝1 分）。' + nlText +
        '寫錯的話，可以到那一場按「結算出席」重新勾選。')) return;
      go.disabled = true;
      go.replaceChildren(el('span', '', '補算中…（請不要關掉）'));
      const done = await ask({ apply: true, picks: keys });
      if (!done || !done.ok) {
        msg.className = 'err';
        msg.textContent = '沒有成功：' + ((done && (done.message || done.error)) || '未知原因');
        go.disabled = false;
        count();
        return;
      }
      got = done;
      dropRowsCache('participation');
      dropRowsCache('meeting');
      paint();
      const list = (done.done || []).map((x) => '・' + x.month + ' 月　' + (x.created ? '（已補建會議）' : '') + x.text).join(nlText);
      showResult('補算出席', done.text + nlText + nlText + list);
      if (typeof after === 'function') after();
    });
    const close = el('button', 'btn quiet');
    close.type = 'button';
    close.textContent = '關閉';
    close.addEventListener('click', () => d.hide());
    const all = el('button', 'btn quiet');
    all.type = 'button';
    all.textContent = '全部勾起來';
    all.addEventListener('click', () => { boxes.forEach((cb) => { if (!cb.disabled && !cb.checked) cb.click(); }); });
    const none = el('button', 'btn quiet');
    none.type = 'button';
    none.textContent = '全部不勾';
    none.addEventListener('click', () => { boxes.forEach((cb) => { if (cb.checked) cb.click(); }); });
    const bar2 = el('div');
    bar2.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
    bar2.append(go, all, none, close);
    d.body.append(bar2, msg);
  };
  paint();
}


// 一位志工的積分明細，畫在指定的容器裡（志工抽屜與積分頁共用）
async function paintVolPoints(box, who, info) {
  const pull = async (object) => {
    const r = await db('list', { object: object, limit: 1000 });
    return r.ok ? (r.rows || []) : [];
  };
  const [parts, tasks] = [await pull('participation'), await pull('task')];
  const mine = parts.filter((r) => String((r.data || {}).who || '').trim() === who);
  if (info) info.textContent = '共 ' + mine.length + ' 筆參與紀錄';
  box.replaceChildren();
  if (!mine.length) {
    box.append(el('p', 'hint', '還沒有參與紀錄。到「任務」那一頁按「加參與志工」，或開完會在「會議」那一頁按「結算出席」，就會記在這裡。'));
    return;
  }
  // 有紀錄的年度，新的在前
  const years = {};
  const nowY = new Date().getFullYear();
  years[nowY] = 1;
  mine.forEach((r) => {
    const y = Number(String((r.data || {}).date || '').slice(0, 4));
    if (y) years[y] = 1;
    if (String((r.data || {}).kind || '') === '常態') { for (let k = y || nowY; k <= nowY; k++) years[k] = 1; }
  });
  Object.keys(years).map(Number).sort((a, b) => b - a).forEach((year) => {
    const table = pointsTable(mine, tasks, [], year);
    const x = table.filter((t) => t.who === who)[0];
    if (!x || (!x.total && !x.rows.length)) return;
    const h = el('h3', '', rocYear(year) + ' 年度　' + x.total + ' 分');
    h.style.cssText = 'font-size:14px;margin:16px 0 6px';
    box.append(h);
    box.append(el('p', 'hint', '單次 ' + x.once + ' 分、常態 ' + x.regular + ' 分，共 ' + x.rows.length + ' 筆。'));
    const rows0 = x.rows.slice().sort((a, b) => (String(a.data.date || '') < String(b.data.date || '') ? 1 : -1));
    box.append(tableOf(['日期', '任務／會議', '角色', '出席', '積分'], rows0.map((r) => [
      String(r.data.date || '').slice(0, 10),
      String(r.data.task || ''),
      String(r.data.role || '') + (r.kind === '常態' ? '（常態 ' + r.months + ' 個月）' : ''),
      String(r.data.attended || ''),
      nt(r.points),
    ])));
  });
}


// 一張訂單要從庫存扣哪幾本：先看會動哪幾本，確認了才寫
async function orderStockDrawer(row) {
  const id = String((row.data && row.data.id) || row.id || '').trim();
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '從庫存扣書　' + id));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  const info = el('p', 'hint', '查詢中…');
  d.body.append(info);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;

  const look = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stocklink', id: id });
  if (!look || !look.ok) { info.className = 'err'; info.textContent = '查不到：' + ((look && (look.message || look.error)) || '未知原因'); return; }
  info.className = 'hint';
  info.textContent = look.text;
  if (!look.need || !(look.seqs || []).length) return;

  d.body.append(hint('只會動「在庫」的書，流水號由小到大。訂單已經出貨或面交的，直接標成「已出」；還沒出貨的先標成「預留」。'));
  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const go0 = el('button', 'btn pri');
  go0.type = 'button';
  go0.append(icon('check'), el('span', '', '就這幾本，扣下去'));
  go0.addEventListener('click', async () => {
    go0.disabled = true;
    go0.replaceChildren(el('span', '', '處理中…'));
    const done = await appsScript({ action: 'orderBulk', token: sessionStorageToken(), what: 'stocklink', id: id, apply: true });
    go0.disabled = false;
    go0.replaceChildren(icon('check'), el('span', '', '就這幾本，扣下去'));
    if (!done || !done.ok) return alert('沒有成功：' + ((done && (done.message || done.error)) || '未知原因'));
    showResult('從庫存扣書', done.text);
    dropRowsCache('book_copy');
    d.hide();
  });
  const cancel = el('button', 'btn quiet');
  cancel.type = 'button';
  cancel.textContent = '先不要';
  cancel.addEventListener('click', () => d.hide());
  bar.append(go0, cancel);
  d.body.append(bar);
}

let qrJsReady = null;
function loadQrJs() {
  if (qrJsReady) return qrJsReady;
  qrJsReady = new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
    tag.onload = () => resolve(window.QRCode);
    tag.onerror = () => reject(new Error('載不到 QR code 程式（可能是沒有網路），可以直接把下面的網址貼給大家'));
    document.head.append(tag);
  });
  return qrJsReady;
}

// 會員：連結 LINE（看綁定狀況、給綁定指令、解除綁定）
async function memberLineDrawer(row) {
  const d = ensureDrawer();
  const data = row.data || {};
  const who = String(data.name || data.group_name || row.title || '').trim();
  d.title.replaceChildren(el('span', '', '連結 LINE　' + who));
  d.body.replaceChildren();
  const info = el('p', 'hint', '查詢中…');
  d.body.append(info);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;

  const ask = (tool, extra) => appsScript(Object.assign({ action: 'adminTool', token: sessionStorageToken(), tool: tool }, extra || {}));
  const r = await ask('line_member', { id: data.id });
  if (!r || !r.ok) {
    info.className = 'err';
    info.textContent = '查不到：' + ((r && (r.message || r.error)) || '未知原因');
    return;
  }
  info.textContent = r.text;

  const facts = el('div', 'file-steps');
  [
    ['會員編號', r.memberId],
    ['理監事職稱', r.officer || '（不是理監事）'],
    ['也是志工', r.volunteer || '（不是志工）'],
    ['LINE ID', r.lineId ? (r.lineId.slice(0, 10) + '…' + (r.lineIdOk ? '' : '（格式不對，要 U 開頭 32 碼）')) : '（還沒填）'],
  ].forEach((pair) => {
    const item = el('div', 'file-step' + (pair[1] && pair[1].indexOf('（') !== 0 ? ' on' : ''));
    item.append(icon('info'), el('b', '', pair[0]), el('span', '', pair[1]));
    facts.append(item);
  });
  d.body.append(facts);

  if ((r.bindings || []).length) {
    const t = finTable([
      { label: '身分', get: (b) => b.kind },
      { label: 'LINE 名稱', get: (b) => b.lineName || '（沒有）' },
      { label: '綁定日期', get: (b) => b.at },
      { label: '來源', get: (b) => b.from + (b.usable ? '' : '（填的不是 LINE 用戶 ID，機器人認不得）') },
    ], r.bindings, 'member.line');
    d.body.append(t);
  }

  d.body.append(hint(r.howto));
  const cmd = el('pre');
  cmd.style.cssText = 'font:inherit;font-size:15px;font-weight:600;letter-spacing:1px;margin:8px 0 0;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--sub);text-align:center';
  cmd.textContent = r.command;
  d.body.append(cmd);

  const msg = el('p', 'hint');
  msg.hidden = true;
  d.body.append(msg);
  const say = (good, text) => { msg.hidden = false; msg.className = good ? 'hint' : 'err'; msg.textContent = text; };

  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const copy = el('button', 'btn pri');
  copy.type = 'button';
  copy.append(icon('doc'), el('span', '', '複製綁定指令'));
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(r.command); say(true, '已複製，貼給本人請他私訊小幫手就可以。'); } catch (err) { say(false, '複製不了，請直接選取上面那一行。'); }
  });
  bar.append(copy);
  if (r.lineUrl) {
    const open = el('button', 'btn quiet');
    open.type = 'button';
    open.append(icon('link'), el('span', '', '開官方帳號'));
    open.addEventListener('click', () => window.open(r.lineUrl, '_blank'));
    bar.append(open);
  }
  (r.bindings || []).forEach((b) => {
    const off = el('button', 'btn quiet');
    off.type = 'button';
    off.append(icon('out'), el('span', '', '解除' + b.kind + '綁定'));
    off.addEventListener('click', async () => {
      if (!window.confirm('要解除 ' + b.who + ' 的「' + b.kind + '」綁定嗎？對方下次用指令時要重新綁定。')) return;
      off.disabled = true;
      const done = await ask('line_unbind', { who: b.who, kind: b.kind === '志工' ? '' : b.kind });
      off.disabled = false;
      if (!done || !done.ok) return say(false, '沒有成功：' + ((done && (done.message || done.error)) || '未知原因'));
      say(true, done.text);
      dropRowsCache('line_bind');
    });
    bar.append(off);
  });
  d.body.append(bar);
}

// 會議：發送開會通知（先看預覽，確認了才寄）
async function meetingNoticeDrawer(row) {
  const d = ensureDrawer();
  const data = row.data || {};
  d.title.replaceChildren(el('span', '', '發送會議通知'));
  d.body.replaceChildren();
  d.body.append(hint('會先告訴你要寄給誰、信裡會寫什麼，確認之後才真的寄出。Email 會放密件副本（彼此看不到），通知對象裡有志工就順便推到志工 LINE 群組、有理監事就推到理監事群組。'));
  const info = el('p', 'hint', '整理中…');
  d.body.append(info);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;

  const ask = (extra) => appsScript(Object.assign({ action: 'adminTool', token: sessionStorageToken(), tool: 'meeting_notice', id: row.id }, extra || {}));
  const plan = await ask();
  if (!plan || !plan.ok) {
    info.className = 'err';
    info.textContent = '讀不到這場會議：' + ((plan && (plan.message || plan.error)) || '未知原因');
    return;
  }
  info.textContent = plan.name + '　' + plan.when + (plan.place ? '　' + plan.place : '');

  const facts = el('div', 'file-steps');
  [
    ['通知對象', plan.audience || '（沒填）'],
    ['Email', plan.emails + ' 封' + (plan.missing.length ? '（' + plan.missing.length + ' 位沒有 Email）' : '')],
    ['LINE 群組', plan.groups.length ? plan.groups.join('、') : '沒有可推播的群組'],
    ['議程', plan.agenda.length ? plan.agenda.length + ' 條（取自會議文件的標題）' : '沒有'],
    ['寫法', plan.style],
    ['上次寄出', plan.noticeSent || '還沒寄過'],
  ].forEach((pair) => {
    const item = el('div', 'file-step on');
    item.append(icon('info'), el('b', '', pair[0]), el('span', '', pair[1]));
    facts.append(item);
  });
  d.body.append(facts);

  (plan.warnings || []).forEach((w) => d.body.append(el('p', 'err', '⚠ ' + w)));

  const pre = el('pre');
  pre.style.cssText = 'white-space:pre-wrap;font:inherit;font-size:13px;background:var(--sub);border:1px solid var(--line);border-radius:10px;padding:12px;margin:10px 0 0;max-height:46vh;overflow:auto';
  pre.textContent = plan.mailBody;
  d.body.append(el('p', 'hint', '信件內文預覽：'), pre);

  const msg = el('p', 'hint');
  msg.hidden = true;
  d.body.append(msg);
  const say = (good, text) => { msg.hidden = false; msg.className = good ? 'hint' : 'err'; msg.textContent = text; };

  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const send = el('button', 'btn pri');
  send.type = 'button';
  send.append(icon('out'), el('span', '', '確定寄出'));
  const copy = el('button', 'btn quiet');
  copy.type = 'button';
  copy.append(icon('doc'), el('span', '', '複製 LINE 版'));
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(plan.lineBody); say(true, 'LINE 版已複製，可以直接貼到群組。'); } catch (err) { say(false, '複製不了，請直接選取上面的文字。'); }
  });
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '先不要';
  close.addEventListener('click', () => d.hide());
  bar.append(send, copy, close);
  d.body.append(bar);

  if (!plan.emails && !plan.groups.length) send.disabled = true;
  send.addEventListener('click', async () => {
    if (!window.confirm('要寄出「' + plan.name + '」的開會通知嗎？\n\nEmail ' + plan.emails + ' 封' +
      (plan.groups.length ? '，並推到 ' + plan.groups.join('、') : '') +
      (plan.noticeSent ? '\n\n⚠ 這場已經在 ' + plan.noticeSent + ' 寄過一次。' : ''))) return;
    send.disabled = true;
    say(true, '寄送中…');
    const done = await ask({ apply: true });
    if (!done || !done.ok) { send.disabled = false; return say(false, '沒有成功：' + ((done && (done.message || done.error)) || '未知原因')); }
    say(true, done.text);
    dropRowsCache('meeting');
    setTimeout(() => { d.hide(); go(current); }, 1500);
  });
}

// 滿意度問卷：畫 QR code、存成圖片、印桌卡、結算
async function surveyDrawer(row) {
  const d = ensureDrawer();
  const data = row.data || {};
  const title = String(data.title || row.title || '').trim();
  d.title.replaceChildren(el('span', '', '滿意度問卷　' + title));
  d.body.replaceChildren();
  d.body.append(hint('課程都用同一份制式問卷，不用每場開新的。填答者不必填活動代號——結算時是用「填寫日期＝活動日期（前後各寬限一天）」抓回覆，因為只有活動當天才會有人填。想換問卷：全部課程換一份就改設定表的「滿意度問卷連結」，只有這一場不一樣就填這一場的「問卷連結」欄位。'));
  const info = el('p', 'hint', '讀取中…');
  d.body.append(info);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;

  const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'survey_info', id: data.id });
  if (!r || !r.ok) { info.className = 'err'; info.textContent = '讀不到問卷設定：' + ((r && (r.message || r.error)) || '未知原因'); return; }
  info.textContent = (r.standard ? '用制式的課程滿意度問卷' : '這一場用自己的問卷') + '　活動日期：' + (r.date || '未填');

  // 現場用的桌卡（印出來擺在簽到桌，或投影在螢幕上）
  const card = el('div', 'qr-card');
  card.append(el('b', 'qr-title', title));
  if (r.date) card.append(el('span', 'qr-sub', r.date + '　' + (data.place || '')));
  const qrBox = el('div', 'qr-box');
  card.append(qrBox);
  card.append(el('b', 'qr-call', '掃我填滿意度問卷'));
  card.append(el('span', 'qr-sub', '謝謝您的意見，我們會用在下一場課程'));
  d.body.append(card);

  const link = el('a', '', r.url);
  link.href = r.url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.style.cssText = 'display:block;font-size:12px;word-break:break-all;margin:8px 0 0;color:var(--accent)';
  d.body.append(link);

  let canvas = null;
  try {
    const QR = await loadQrJs();
    qrBox.replaceChildren();
    new QR(qrBox, { text: r.url, width: 260, height: 260, colorDark: '#3b2405', colorLight: '#ffffff', correctLevel: QR.CorrectLevel.M });
    canvas = qrBox.querySelector('canvas');
  } catch (err) {
    qrBox.replaceChildren(el('p', 'err', String(err.message || err)));
  }

  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const saveBtn = el('button', 'btn pri');
  saveBtn.type = 'button';
  saveBtn.append(icon('doc'), el('span', '', '存成圖片'));
  saveBtn.addEventListener('click', () => {
    const png = canvas ? canvas.toDataURL('image/png') : (qrBox.querySelector('img') || {}).src;
    if (!png) return alert('QR code 還沒畫好。');
    const a = el('a');
    a.href = png;
    a.download = '問卷QR-' + (data.id || '') + '-' + title + '.png';
    a.click();
  });
  const printBtn = el('button', 'btn quiet');
  printBtn.type = 'button';
  printBtn.append(icon('doc'), el('span', '', '列印桌卡'));
  printBtn.addEventListener('click', () => printArea(card));
  const openBtn = el('button', 'btn quiet');
  openBtn.type = 'button';
  openBtn.append(icon('link'), el('span', '', '開啟表單'));
  openBtn.addEventListener('click', () => window.open(r.url, '_blank'));
  const settleBtn = el('button', 'btn');
  settleBtn.type = 'button';
  settleBtn.append(icon('check'), el('span', '', '結算滿意度'));
  bar.append(saveBtn, printBtn, openBtn, settleBtn);
  d.body.append(bar);

  const out = el('div');
  out.style.marginTop = '12px';
  d.body.append(out);
  settleBtn.addEventListener('click', async () => {
    settleBtn.disabled = true;
    out.replaceChildren(el('p', 'hint', '結算中…'));
    const got = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'survey_settle', id: data.id });
    settleBtn.disabled = false;
    if (!got || !got.ok) return out.replaceChildren(el('p', 'err', '沒有成功：' + ((got && (got.message || got.error)) || '未知原因')));
    out.replaceChildren(el('p', 'hint', got.text));
    if ((got.questions || []).length) {
      out.append(finTable([
        { label: '題目', get: (q) => q.title },
        { label: '份數', get: (q) => String(q.count), right: true },
        { label: '平均', get: (q) => String(q.avg), right: true },
      ], got.questions, 'survey.q'));
    }
    if ((got.texts || []).length) {
      const box = el('div');
      box.style.cssText = 'margin-top:10px;font-size:13px;color:var(--muted);max-height:200px;overflow:auto';
      got.texts.forEach((t) => box.append(el('p', '', '・' + t)));
      out.append(el('p', 'hint', '文字回饋：'), box);
    }
  });
}

// 建檔：八件事收齊了沒，缺的就在這裡補，最後產生建檔文件
async function eventFileDrawer(row) {
  const d = ensureDrawer();
  const data = row.data || {};
  const title = String(data.title || row.title || '').trim();
  d.title.replaceChildren(el('span', '', '建檔　' + title));
  d.body.replaceChildren();
  d.body.append(hint('一場辦完要收的八件事都在這裡。活動資訊、報名出席、問卷、收支、器材會自己帶進來；效益評估與檢討建議請在下面填。按「產生建檔文件」會在雲端硬碟「活動建檔／年份-活動名稱」裡放一份 Google 文件與 PDF。'));
  const info = el('p', 'hint', '整理中…（要讀問卷、日記帳、器材，大概十秒）');
  d.body.append(info);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;

  const ask = (tool, extra) => appsScript(Object.assign({ action: 'adminTool', token: sessionStorageToken(), tool: tool, id: data.id }, extra || {}));
  const got = await ask('event_file');
  if (!got || !got.ok) { info.className = 'err'; info.textContent = '讀不到建檔資料：' + ((got && (got.message || got.error)) || '未知原因'); return; }
  info.textContent = got.text;

  const list = el('div', 'file-steps');
  (got.steps || []).forEach((s) => {
    const item = el('div', 'file-step' + (s.ok ? ' on' : ''));
    item.append(icon(s.ok ? 'check' : 'info'), el('b', '', s.label), el('span', '', s.note || ''));
    list.append(item);
  });
  d.body.append(list);

  const links = el('div');
  links.style.cssText = 'display:flex;flex-wrap:wrap;gap:12px;margin:10px 0 4px;font-size:13px';
  [[got.folderUrl, '活動資料夾'], [got.photosUrl, '照片資料夾'], [got.filesUrl, '附件資料夾'], [got.signSheetUrl, '簽到表'], [got.reportUrl, '上次的建檔文件']].forEach((pair) => {
    if (!pair[0]) return;
    const a = el('a', '', pair[1]);
    a.href = pair[0];
    a.target = '_blank';
    a.rel = 'noopener';
    a.style.color = 'var(--accent)';
    links.append(a);
  });
  if (links.childNodes.length) d.body.append(links);

  const style = 'font:inherit;font-size:13.5px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%;min-height:70px';
  const inputs = {};
  const area = (key, label, help) => {
    const wrap = el('div', 'fld');
    const t = el('textarea');
    t.style.cssText = style;
    t.value = String((got.data || {})[key] || '');
    wrap.append(el('label', '', label), t);
    if (help) { const s = el('small', '', help); s.style.cssText = 'color:var(--muted);font-size:12px'; wrap.append(s); }
    d.body.append(wrap);
    inputs[key] = t;
  };
  area('具體成果', '效益評估（具體成果）', '例：11 位社區委員完成點交實務演練，現場收到 3 件後續諮詢。');
  area('學員反映', '學員反映');
  area('檢討事前', '檢討：事前');
  area('檢討事中', '檢討：事中');
  area('檢討事後', '檢討：事後');
  area('下次建議', '下次建議');
  area('支出補充', '收支補充', '日記帳以外要說明的（例如誰先代墊）');
  area('器材補充', '器材補充');

  const msg = el('p', 'hint');
  msg.hidden = true;
  d.body.append(msg);
  const say = (good, text) => { msg.hidden = false; msg.className = good ? 'hint' : 'err'; msg.textContent = text; };

  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const saveBtn = el('button', 'btn');
  saveBtn.type = 'button';
  saveBtn.append(icon('check'), el('span', '', '先存起來'));
  const docBtn = el('button', 'btn pri');
  docBtn.type = 'button';
  docBtn.append(icon('doc'), el('span', '', '產生建檔文件'));
  const closeBtn = el('button', 'btn quiet');
  closeBtn.type = 'button';
  closeBtn.textContent = '關閉';
  closeBtn.addEventListener('click', () => d.hide());
  bar.append(saveBtn, docBtn, closeBtn);
  d.body.append(bar);

  const fieldsNow = () => {
    const out = {};
    Object.keys(inputs).forEach((k) => (out[k] = inputs[k].value.trim()));
    return out;
  };
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    const r = await ask('event_file_save', { fields: fieldsNow() });
    saveBtn.disabled = false;
    if (!r || !r.ok) return say(false, '沒有存成功：' + ((r && (r.message || r.error)) || '未知原因'));
    say(true, '存好了。' + r.text);
  });
  docBtn.addEventListener('click', async () => {
    docBtn.disabled = true;
    say(true, '存檔並產生文件中…');
    const saved = await ask('event_file_save', { fields: fieldsNow() });
    if (!saved || !saved.ok) { docBtn.disabled = false; return say(false, '沒有存成功：' + ((saved && (saved.message || saved.error)) || '未知原因')); }
    const r = await ask('event_file_doc');
    docBtn.disabled = false;
    if (!r || !r.ok) return say(false, '沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
    msg.hidden = false;
    msg.className = 'hint';
    msg.replaceChildren(el('span', '', r.text + '　'));
    [[r.docUrl, '開文件'], [r.pdfUrl, '開 PDF'], [r.folderUrl, '開資料夾']].forEach((pair) => {
      if (!pair[0]) return;
      const a = el('a', '', pair[1]);
      a.href = pair[0];
      a.target = '_blank';
      a.rel = 'noopener';
      a.style.cssText = 'margin-right:10px;color:var(--accent)';
      msg.append(a);
    });
  });
}

// 行前提醒：先看清楚「寄給誰、主旨、信裡寫什麼」，確認了才真的寄
async function remindDrawer(eventId, title) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '寄行前提醒　' + (title || '')));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  const info = el('p', 'hint', '整理中…');
  d.body.append(info);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;

  let unpaid = false;
  const ask = (extra) => appsScript(Object.assign({ action: 'adminTool', token: sessionStorageToken(), tool: 'event_remind', id: eventId }, extra || {}));
  const paint = async () => {
    const r = await ask({ unpaid: unpaid });
    if (!r || !r.ok) {
      info.className = 'err';
      info.textContent = '讀不到名單：' + ((r && (r.message || r.error)) || '未知原因');
      return null;
    }
    body.replaceChildren();
    info.className = 'hint';
    info.textContent = r.text;

    const facts = el('div', 'file-steps');
    [
      ['主旨', r.subject],
      ['會寄給', r.count + ' 位（一個 Email 只會收到一封）'],
      ['沒有 Email', r.noMail.length ? r.noMail.join('、') + '　← 要自己用 LINE 或電話通知' : '（沒有）'],
      ['還沒繳費', r.waiting.length ? r.waiting.join('、') : '（沒有）'],
    ].forEach((pair) => {
      const item = el('div', 'file-step' + (pair[0] === '會寄給' ? ' on' : ''));
      item.append(icon('info'), el('b', '', pair[0]), el('span', '', pair[1]));
      facts.append(item);
    });
    body.append(facts);

    if (r.people.length) {
      body.append(finTable([
        { label: '姓名', get: (x) => x.name },
        { label: 'Email', get: (x) => x.email },
        { label: '狀態', get: (x) => x.status },
        { label: '報名的', get: (x) => x.sessions },
      ], r.people, 'event.remind'));
    } else {
      body.append(el('p', 'err', '沒有人會收到這封信（報名成功的人都沒有留 Email，或這一場還沒有人報名）。'));
    }

    body.append(el('p', 'hint', '信件內容（每個人的「你報名的是」不一樣，其餘相同；內容要改請到「設定與文案 → 文案：課程.行前提醒」）：'));
    const pre = el('pre');
    pre.style.cssText = 'white-space:pre-wrap;font:inherit;font-size:13px;line-height:1.8;margin:6px 0 0;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--sub);max-height:40vh;overflow:auto';
    pre.textContent = r.sample;
    body.append(pre);
    return r;
  };

  const body = el('div');
  d.body.append(body);

  const unpaidWrap = el('label');
  unpaidWrap.style.cssText = 'display:flex;gap:8px;align-items:center;font-size:13px;margin:12px 0 0';
  const unpaidBox = el('input');
  unpaidBox.type = 'checkbox';
  unpaidWrap.append(unpaidBox, el('span', '', '也寄給還沒繳費的人（待繳費、已回報匯款）'));
  d.body.append(unpaidWrap);

  const msg = el('p', 'hint');
  msg.hidden = true;
  d.body.append(msg);
  const say2 = (good, text) => { msg.hidden = false; msg.className = good ? 'hint' : 'err'; msg.textContent = text; };

  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const send = el('button', 'btn pri');
  send.type = 'button';
  send.append(icon('out'), el('span', '', '確定寄出'));
  const copy = el('button', 'btn quiet');
  copy.type = 'button';
  copy.append(icon('doc'), el('span', '', '複製 Email'));
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '先不要';
  close.addEventListener('click', () => d.hide());
  bar.append(send, copy, close);
  d.body.append(bar);

  let plan = await paint();
  unpaidBox.addEventListener('change', async () => {
    unpaid = unpaidBox.checked;
    plan = await paint();
  });
  copy.addEventListener('click', async () => {
    if (!plan || !plan.people.length) return say2(false, '沒有可以複製的 Email。');
    const list = plan.people.map((p) => p.email).join(', ');
    try { await navigator.clipboard.writeText(list); say2(true, '已複製 ' + plan.people.length + ' 個 Email（逗號分隔），貼到 Gmail 的「密件副本」就可以自己寄。'); } catch (err) { say2(false, '複製不了，請直接從上面的表格選取。'); }
  });
  send.addEventListener('click', async () => {
    if (!plan || !plan.count) return say2(false, '沒有人會收到這封信，先確認報名的人有留 Email。');
    if (!window.confirm('要現在寄出嗎？' + String.fromCharCode(10) + String.fromCharCode(10) +
      '・收件人：' + plan.count + ' 位' + String.fromCharCode(10) +
      '・主旨：' + plan.subject + String.fromCharCode(10) + String.fromCharCode(10) +
      '系統不會記「已經寄過」，按第二次對方會再收到一封。')) return;
    send.disabled = true;
    say2(true, '寄送中…');
    const done = await ask({ unpaid: unpaid, apply: true });
    send.disabled = false;
    if (!done || !done.ok) return say2(false, '沒有成功：' + ((done && (done.message || done.error)) || '未知原因'));
    say2(true, done.text + '（這一場的名單沒有改變，只是寄了信）');
  });
}

// 這一場的 Email：挑狀態、複製成逗號分隔，貼到 Gmail 的密件副本
function copyMailsDrawer(e, people) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '複製 Email　' + (e.title || '')));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  d.body.append(hint('勾要哪些人，下面就會列出他們的 Email。貼到 Gmail 時請放「密件副本（BCC）」，收件人之間才看不到彼此的信箱。'));

  const groups = [
    { key: 'ok', label: '報名成功', match: (p) => p.status === '報名成功' },
    { key: 'onsite', label: '現場報名', match: (p) => p.status === '現場報名' },
    { key: 'unpaid', label: '待繳費／已回報匯款', match: (p) => p.status === '待繳費' || p.status === '已回報匯款' },
    { key: 'wait', label: '候補', match: (p) => p.status === '候補' },
    { key: 'cancel', label: '取消', match: (p) => p.status === '取消' },
  ];
  const picked = { ok: true, onsite: true };
  const area = el('textarea');
  area.rows = 6;
  area.style.cssText = 'font:inherit;font-size:13px;line-height:1.8;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%;resize:vertical';
  const count = el('p', 'hint');

  const refresh = () => {
    const want = people.filter((p) => groups.some((g) => picked[g.key] && g.match(p)));
    const mails = [];
    const none = [];
    want.forEach((p) => {
      if (p.email) { if (mails.indexOf(p.email) === -1) mails.push(p.email); } else none.push(p.name);
    });
    area.value = mails.join(', ');
    count.textContent = '選到 ' + want.length + ' 位、' + mails.length + ' 個不重複的 Email' +
      (none.length ? '；沒有留 Email 的 ' + none.length + ' 位：' + none.join('、') : '');
  };

  groups.forEach((g) => {
    const n = people.filter(g.match).length;
    if (!n) return;
    const wrap = el('label');
    wrap.style.cssText = 'display:flex;gap:8px;align-items:center;font-size:13.5px;margin:4px 0';
    const box = el('input');
    box.type = 'checkbox';
    box.checked = Boolean(picked[g.key]);
    box.addEventListener('change', () => { picked[g.key] = box.checked; refresh(); });
    wrap.append(box, el('span', '', g.label + '（' + n + ' 位）'));
    d.body.append(wrap);
  });
  d.body.append(count, area);

  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const copy = el('button', 'btn pri');
  copy.type = 'button';
  copy.append(icon('doc'), el('span', '', '複製'));
  const msg = el('p', 'hint');
  msg.hidden = true;
  copy.addEventListener('click', async () => {
    if (!area.value.trim()) { msg.hidden = false; msg.className = 'err'; msg.textContent = '沒有可以複製的 Email。'; return; }
    try {
      await navigator.clipboard.writeText(area.value);
      msg.hidden = false;
      msg.className = 'hint';
      msg.textContent = '複製好了。到 Gmail 按「密件副本」貼上就可以。';
    } catch (err) {
      area.select();
      msg.hidden = false;
      msg.className = 'err';
      msg.textContent = '瀏覽器不讓我直接複製，已經幫你選起來了，請按 Ctrl+C。';
    }
  });
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '關閉';
  close.addEventListener('click', () => d.hide());
  bar.append(copy, close);
  d.body.append(bar, msg);

  refresh();
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}

// ── 報名名單（含簽到表與電子簽到表）────────────────────
// 一場活動一頁：上面用頁籤切活動（預設日期最近的那一場），下面所有狀態在同一張表。
// 按「產生簽到表」會出現照 Word 樣本排好的紙本簽到表；按「電子簽到表」可以在畫面上勾出席、現場報名。

// 報名資料與活動資料湊成「一場活動 = 一個頁籤」
function eventIndex(events, regs) {
  const byId = {};
  const touch = (id, title) => {
    if (!id) return null;
    if (!byId[id]) byId[id] = { id: id, title: title || id, date: '', kind: '', status: '', sessions: [] };
    if (title && (!byId[id].title || byId[id].title === id)) byId[id].title = title;
    return byId[id];
  };
  (events || []).forEach((e) => {
    const b = touch(String(e.id || '').trim(), String(e.title || '').trim());
    if (!b) return;
    const d = String(e.date || '').slice(0, 10);
    if (d && (!b.date || d < b.date)) b.date = d;
    if (e.kind && !b.kind) b.kind = String(e.kind).trim();
    if (e.status && !b.status) b.status = String(e.status).trim();
    b.sessions.push({ name: String(e.session || '').trim() || b.title, time: String(e.time || '').trim(), place: String(e.place || '').trim(),
      speaker: String(e.speaker || '').trim(), date: d, seats: Number(e.seats) || 0 });
  });
  (regs || []).forEach((r) => touch(String(r.event_id || '').trim(), String(r.event_title || '').trim()));
  return byId;
}

// 日期離今天最近的那一場（沒有日期的排最後）
function nearestEvent(list) {
  const today = today10();
  const gap = (e) => {
    if (!e.date) return 1e9;
    return Math.abs((new Date(e.date + 'T00:00:00') - new Date(today + 'T00:00:00')) / 86400000);
  };
  let best = list[0];
  list.forEach((e) => { if (gap(e) < gap(best)) best = e; });
  return best;
}

// 一張簽到表 16 列（跟 Word 樣本一樣，剛好一頁）
const SHEET_ROWS = 16;

// 每一張簽到表的抬頭：協會 Logo、「M/D 活動名稱　簽到表」、時間／地點／講師
function signHeader(e, session, sessionName, page, pages) {
  const box = el('div', 'sign-head');
  const logo = el('img');
  logo.src = 'assets/logo-horizontal.png';
  logo.alt = '全國公寓大廈管理委員聯誼會';
  box.append(logo);
  const d = String(e.date || '');
  const md = /^\d{4}-\d{2}-\d{2}$/.test(d) ? Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) : d;
  // 活動名稱很長時標題自動縮一級，才不會折成兩行
  const titleText = md + (e.title || '') + '　簽到表' + (sessionName ? '（' + sessionName + '）' : '') +
    (pages > 1 ? '　第 ' + (page + 1) + '／' + pages + ' 頁' : '');
  box.append(el('b', 'sign-title' + (titleText.length > 22 ? ' long' : ''), titleText));
  const bits = [session.time ? '時間：' + session.time : '', session.place ? '地點：' + session.place : '', session.speaker ? '講師：' + session.speaker : ''].filter(Boolean);
  if (bits.length) box.append(el('span', 'sign-meta', bits.join('　')));
  return box;
}

// 紙本簽到表：一張 16 列，超過就自動分頁，每頁都有抬頭與空白格
function signSheets(e, people, box) {
  const session = (e.sessions || [])[0] || {};
  const pages = Math.max(1, Math.ceil(people.length / SHEET_ROWS));
  for (let page = 0; page < pages; page++) {
    const sheetBox = el('div', 'sign-sheet');
    if (page) sheetBox.classList.add('page-break');
    sheetBox.append(signHeader(e, session, '', page, pages));
    const all = people.slice(page * SHEET_ROWS, (page + 1) * SHEET_ROWS);
    while (all.length < SHEET_ROWS) all.push({ blank: true });
    all.forEach((p, i) => (p.seq = page * SHEET_ROWS + i + 1));
    const table = finTable([
      { label: '序號', get: (p) => String(p.seq) },
      { label: '會員編號', get: (p) => (p.blank ? '' : p.memberId) },
      { label: '姓名', get: (p) => (p.blank ? '' : p.name) },
      { label: '聯絡電話', get: (p) => (p.blank ? '' : p.phone) },
      { label: '備註', get: (p) => (p.blank ? '' : signNote(p)) },
      { label: '簽到', get: () => '' },
    ], all, 'event.sheet');
    table.classList.add('sign-table');
    // 欄寬照 Word：724 / 2370 / 1700 / 1921 / 1475 / 2379（總寬 10569）
    const cols = el('colgroup');
    [724, 2370, 1700, 1921, 1475, 2379].forEach((w) => {
      const c = el('col');
      c.style.width = ((w / 10569) * 100).toFixed(2) + '%';
      cols.append(c);
    });
    table.prepend(cols);
    Array.from(table.querySelectorAll('tbody tr')).forEach((tr, i) => {
      if (all[i] && all[i].blank) tr.classList.add('blank-row');
    });
    sheetBox.append(table);
    box.append(sheetBox);
  }
}
const signNote = (p) => [p.seats > 1 ? p.seats + ' 人' : '', p.fee && !p.ok ? '未繳 ' + nt(p.fee) : '', p.note].filter(Boolean).join('　');

// 一筆報名資料整理成畫面上要用的樣子
function signPerson(r, fallbackTitle) {
  const status = String(r.status || '').trim();
  return {
    rowId: r.__rowId || '', id: String(r.id || '').trim(),
    name: String(r.name || '').trim(), kind: String(r.kind || '').trim(), memberId: String(r.member_id || '').trim(),
    phone: String(r.phone || '').trim(), email: String(r.email || '').trim(), note: String(r.note || '').trim(),
    community: String(r.community || '').trim(), news: String(r.news || '').trim(),
    session: String(r.session || '').trim() || fallbackTitle,
    seats: Number(r.seats) || 1, fee: Number(r.fee) || 0, friends: Number(r.friends) || 0,
    created: String(r.created || ''), last5: String(r.last5 || '').trim(),
    attend: String(r.attend || '').trim(), onsite: String(r.onsite || '').trim() === '是',
    status: status, ok: status === '報名成功' || status === '現場報名',
  };
}

async function viewSignups() {
  $('crumb').textContent = '課程活動 › 報名名單';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '報名名單'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('一場活動一個頁籤，預設打開日期最近的那一場。待繳費、報名成功、候補、取消都在同一張表裡，看得到誰還沒繳。「產生簽到表」是紙本（照「會員講座 報名簽到單」那份 Word 排版，一頁 16 格，列印視窗請取消勾選「頁首及頁尾」）；「電子簽到表」是現場用平板或手機點名、也可以讓來賓自己登記。'));

  const got = await loadFinance(['registration', 'event']);
  if (!got.registration) { showReadFail(sheet, '報名名單', ROWS_ERROR.registration); return; }
  const regRows = got.registration;
  const regs = regRows.map((r) => Object.assign({ __rowId: r.id }, r.data || {}));
  const events = (got.event || []).map((r) => r.data || {});
  const byId = eventIndex(events, regs);
  const list = Object.keys(byId).map((k) => byId[k]).sort((a, b) => String(b.date || b.id).localeCompare(String(a.date || a.id)));
  if (!list.length) { info.textContent = '還沒有活動'; sheet.append(el('p', 'hint', '請先到「課程活動清單」建立一場活動。')); return; }
  let eventId = nearestEvent(list).id;
  let mode = 'list'; // list｜attend｜sheet
  const regObj = (META.objects || []).find((o) => o.id === 'registration') || { fields: [] };
  const mayEdit = canEdit(regObj);

  // 頁籤：一場活動一個
  const tabBar = el('div', 'tabs');
  tabBar.style.cssText = 'margin:4px 0 12px';
  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px';
  const out = el('p', 'hint');
  out.hidden = true;
  const body = el('div');
  sheet.append(tabBar, bar, out, body);

  const say = (good, text) => {
    out.hidden = false;
    out.className = good ? 'hint' : 'err';
    out.textContent = text;
  };
  const peopleOf = (id) => regs.filter((r) => String(r.event_id || '').trim() === id)
    .map((r) => signPerson(r, byId[id] ? byId[id].title : ''))
    .sort((a, b) => String(a.created).localeCompare(String(b.created)));

  const paintTabs = () => {
    tabBar.replaceChildren();
    list.forEach((e) => {
      const n = regs.filter((r) => String(r.event_id || '').trim() === e.id && String(r.status || '').trim() !== '取消').length;
      const md = /^\d{4}-\d{2}-\d{2}$/.test(e.date) ? Number(e.date.slice(5, 7)) + '/' + Number(e.date.slice(8, 10)) : '日期未定';
      const b = el('button', 'tab' + (e.id === eventId ? ' on' : ''));
      b.type = 'button';
      b.append(el('span', '', md + '　' + e.title), el('span', 'c', String(n)));
      b.addEventListener('click', () => { eventId = e.id; mode = 'list'; out.hidden = true; paintTabs(); paint(); });
      tabBar.append(b);
    });
  };

  const paintBar = () => {
    const e = byId[eventId];
    bar.replaceChildren();
    const sheetBtn = el('button', 'btn' + (mode === 'sheet' ? ' pri' : ' quiet'));
    sheetBtn.type = 'button';
    sheetBtn.append(icon('doc'), el('span', '', '產生簽到表'));
    sheetBtn.addEventListener('click', () => { mode = mode === 'sheet' ? 'list' : 'sheet'; out.hidden = true; paintBar(); paint(); });
    const attendBtn = el('button', 'btn' + (mode === 'attend' ? ' pri' : ''));
    attendBtn.type = 'button';
    attendBtn.append(icon('check'), el('span', '', '電子簽到表'));
    attendBtn.addEventListener('click', () => { mode = mode === 'attend' ? 'list' : 'attend'; out.hidden = true; paintBar(); paint(); });
    const mailBtn = el('button', 'btn quiet');
    mailBtn.type = 'button';
    mailBtn.append(icon('doc'), el('span', '', '複製 Email'));
    mailBtn.addEventListener('click', () => copyMailsDrawer(e, peopleOf(eventId)));
    const remindBtn = el('button', 'btn quiet');
    remindBtn.type = 'button';
    remindBtn.append(icon('out'), el('span', '', '寄行前提醒'));
    // 先打開預覽（寄給誰、主旨、信件全文），確認了才寄
    remindBtn.addEventListener('click', () => remindDrawer(eventId, e.title));
    const wordBtn = el('button', 'btn quiet');
    wordBtn.type = 'button';
    wordBtn.append(icon('doc'), el('span', '', 'Word 簽到表'));
    wordBtn.addEventListener('click', async () => {
      wordBtn.disabled = true;
      say(true, '正在產生簽到表的 Google 文件與 Word 檔…');
      const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'sign_doc', id: eventId });
      wordBtn.disabled = false;
      if (!r || !r.ok) return say(false, '沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
      out.hidden = false;
      out.className = 'hint';
      out.replaceChildren(el('span', '', r.text + '　'));
      [[r.wordUrl, '下載 Word 檔'], [r.docUrl, '開 Google 文件'], [r.folderUrl, '開資料夾']].forEach((pair) => {
        if (!pair[0]) return;
        const a = el('a', '', pair[1]);
        a.href = pair[0];
        a.target = '_blank';
        a.rel = 'noopener';
        a.style.marginRight = '10px';
        out.append(a);
      });
    });
    bar.append(sheetBtn, attendBtn, wordBtn, mailBtn, remindBtn);
    if (mode === 'sheet') {
      const printBtn = el('button', 'btn pri');
      printBtn.type = 'button';
      printBtn.append(icon('doc'), el('span', '', '列印'));
      printBtn.addEventListener('click', () => printArea(body));
      bar.append(printBtn);
    }
    if (mode === 'attend' && mayEdit) {
      const walkBtn = el('button', 'btn');
      walkBtn.type = 'button';
      walkBtn.append(icon('user'), el('span', '', '現場報名登記'));
      walkBtn.addEventListener('click', () => walkInForm(byId[eventId], regRows, () => reload()));
      bar.append(walkBtn);
    }
  };

  const reload = async () => {
    dropRowsCache('registration');
    const keep = { eventId: eventId, mode: mode };
    await viewSignups();
    // 重畫之後回到原來那一場與原來的模式
    if (window.__signupBack) window.__signupBack(keep);
  };

  // 畫面上勾出席：點一下就存回資料庫（一次一筆，現場網路不好也不會整批卡住）
  const toggleAttend = async (p, cell, btn) => {
    if (!mayEdit) return;
    const now = p.attend === '出席' ? '' : '出席';
    btn.disabled = true;
    const patch = { attend: now, attend_at: now ? now16() : '' };
    const r = await db('save', { object: 'registration', id: p.rowId, data: patch });
    btn.disabled = false;
    if (!r.ok) return say(false, p.name + ' 存不進去：' + (r.message || r.error));
    p.attend = now;
    const src = regs.filter((x) => x.__rowId === p.rowId)[0];
    if (src) { src.attend = now; src.attend_at = patch.attend_at; }
    dropRowsCache('registration');
    paintAttendCell(p, cell, btn);
    paintAttendCount();
  };
  const paintAttendCell = (p, cell, btn) => {
    btn.replaceChildren(icon(p.attend === '出席' ? 'check' : 'rows'), el('span', '', p.attend === '出席' ? '已到' : '點一下報到'));
    btn.className = 'btn' + (p.attend === '出席' ? ' pri' : ' quiet');
    cell.className = p.attend === '出席' ? 'here' : '';
  };
  let countNode = null;
  const paintAttendCount = () => {
    if (!countNode) return;
    const people = peopleOf(eventId).filter((p) => p.status !== '取消');
    const here = people.filter((p) => p.attend === '出席');
    countNode.textContent = '已到 ' + here.length + ' 位（' + here.reduce((t, p) => t + p.seats, 0) + ' 人）／報名 ' + people.length + ' 位（' +
      people.reduce((t, p) => t + p.seats, 0) + ' 人）';
  };

  const paint = () => {
    const e = byId[eventId];
    body.replaceChildren();
    const all = peopleOf(eventId);
    const live = all.filter((p) => p.status !== '取消');
    const seats = live.reduce((t, p) => t + p.seats, 0);
    const unpaid = live.filter((p) => !p.ok && p.fee);
    const session = (e.sessions || [])[0] || {};
    info.textContent = (e.kind ? e.kind + '　' : '') + e.title + '　' + (e.date || '日期未定') +
      (session.time ? '　' + session.time : '') + (session.place ? '　' + session.place : '') +
      '　報名 ' + live.length + ' 筆、合計 ' + seats + ' 人' +
      (unpaid.length ? '　待繳費 ' + unpaid.length + ' 筆（' + nt(unpaid.reduce((t, p) => t + p.fee, 0)) + ' 元）' : '');
    if (!all.length) {
      body.append(el('p', 'hint', '這場活動還沒有人報名。' + (mode === 'attend' ? '現場來的人可以按上面的「現場報名登記」。' : '')));
      if (mode === 'attend' && mayEdit) return;
      return;
    }

    if (mode === 'sheet') {
      const tip = hint('下面是紙本簽到表的樣子（一頁 16 格，名單以下留空白給現場加人）。按上面的「列印」就只印這張。');
      tip.classList.add('no-print');
      body.append(tip);
      signSheets(e, live.slice(), body);
      return;
    }

    if (mode === 'attend') {
      const top = el('div');
      top.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:baseline;margin:2px 0 10px';
      countNode = el('b', '', '');
      countNode.style.fontSize = '15px';
      top.append(countNode);
      body.append(top);
      paintAttendCount();
      const tw = el('div', 'tw attend-table');
      const t = el('table');
      const thead = el('thead');
      const hr = el('tr');
      ['報到', '姓名', '身分／社區', '人數', '狀態', '備註'].forEach((x) => hr.append(el('th', '', x)));
      thead.append(hr);
      const tb = el('tbody');
      live.forEach((p) => {
        const tr = el('tr');
        const cell = el('td');
        const btn = el('button', 'btn quiet');
        btn.type = 'button';
        btn.addEventListener('click', () => toggleAttend(p, cell, btn));
        paintAttendCell(p, cell, btn);
        cell.append(btn);
        tr.append(cell);
        tr.append(el('td', '', p.name + (p.memberId ? '（' + p.memberId + '）' : '')));
        tr.append(el('td', '', [p.kind, p.community].filter(Boolean).join('　')));
        tr.append(el('td', '', String(p.seats)));
        tr.append(el('td', '', p.status + (p.fee && !p.ok ? '　未繳 ' + nt(p.fee) : '')));
        tr.append(el('td', '', p.note));
        tb.append(tr);
      });
      t.append(thead, tb);
      tw.append(t);
      body.append(tw);
      if (!mayEdit) body.append(el('p', 'hint', '你的身分只能看，不能改出席。'));
      return;
    }

    // 預設：所有狀態同一張表
    const cols = [
      { label: '狀態', get: (p) => p.status },
      { label: '姓名', get: (p) => p.name + (p.onsite ? '（現場）' : '') },
      { label: '身分', get: (p) => p.kind },
      { label: '會員編號', get: (p) => p.memberId },
      { label: '手機', get: (p) => p.phone },
      { label: '人數', get: (p) => String(p.seats), right: true },
      { label: '應繳', get: (p) => (p.fee ? nt(p.fee) : ''), right: true },
      { label: '出席', get: (p) => p.attend },
      { label: '備註', get: (p) => [p.note, p.last5 ? '後五碼 ' + p.last5 : '', p.community].filter(Boolean).join('　') },
      { label: '報名時間', get: (p) => fmtDate(p.created) },
    ];
    const table = finTable(cols, all, 'event.signups');
    Array.from(table.querySelectorAll('tbody tr')).forEach((tr, i) => {
      const p = all[i];
      if (!p) return;
      if (p.status === '取消') tr.style.opacity = '.5';
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', () => openById('registration', p.rowId));
    });
    body.append(table);
    body.append(el('p', 'hint', '點任一列可以打開那筆報名資料（改狀態、確認繳費）。'));
  };

  // 讓重畫之後能回到原來那一場
  window.__signupBack = (keep) => {
    window.__signupBack = null;
    if (!keep) return;
    if (byId[keep.eventId]) eventId = keep.eventId;
    mode = keep.mode || 'list';
    paintTabs();
    paintBar();
    paint();
  };

  paintTabs();
  paintBar();
  paint();
}

// 現場報名登記：可以交給來賓自己填（填完按送出，表單會清空等下一位）
function walkInForm(e, regRows, done) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '現場報名登記'));
  d.body.replaceChildren();
  d.body.append(hint('「' + e.title + '」現場來的朋友填這張就好。填完按送出會直接算成已報到，表單會清空等下一位，可以把平板交給來賓自己填。'));

  const style = 'font:inherit;font-size:15px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%';
  const field = (label, node, help) => {
    const wrap = el('div', 'fld');
    wrap.append(el('label', '', label), node);
    if (help) { const t = el('small', '', help); t.style.cssText = 'color:var(--muted);font-size:12px'; wrap.append(t); }
    d.body.append(wrap);
    return node;
  };
  const text = (label, help, type) => {
    const i = el('input');
    i.type = type || 'text';
    i.style.cssText = style;
    return field(label, i, help);
  };
  const nameInput = text('姓名');
  const phoneInput = text('電話', '手機或市話', 'tel');
  const emailInput = text('Email', '沒有就留白', 'email');
  const communityInput = text('居住社區', '例：台中市西屯區○○大廈');
  const seatsInput = el('input');
  seatsInput.type = 'number';
  seatsInput.min = '1';
  seatsInput.value = '1';
  seatsInput.style.cssText = style;
  field('人數（含自己）', seatsInput);
  const newsWrap = el('label', 'check');
  newsWrap.style.cssText = 'display:flex;gap:10px;align-items:center;font-size:15px;margin:10px 0 2px';
  const newsInput = el('input');
  newsInput.type = 'checkbox';
  newsInput.checked = true;
  newsWrap.append(newsInput, el('span', '', '願意收到聯誼會的活動資訊'));
  d.body.append(newsWrap);
  const noteInput = text('備註', '例：由○○○邀請、現場繳費 500 元');

  const msg = el('p', 'err');
  msg.hidden = true;
  d.body.append(msg);
  const okMsg = el('p', 'hint');
  okMsg.hidden = true;
  d.body.append(okMsg);

  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;margin-top:18px;padding-top:16px;border-top:1px solid var(--line)';
  const go2 = el('button', 'btn pri');
  go2.type = 'button';
  go2.append(icon('check'), el('span', '', '送出並報到'));
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '收起來';
  close.addEventListener('click', () => { d.hide(); if (done) done(); });
  bar.append(go2, close);
  d.body.append(bar);

  go2.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();
    msg.hidden = true;
    okMsg.hidden = true;
    if (!name) { msg.textContent = '要填姓名。'; msg.hidden = false; return; }
    if (!phone) { msg.textContent = '要填電話，活動後才聯絡得上。'; msg.hidden = false; return; }
    const now = new Date();
    const stamp = now16(now);
    const data = {
      id: nextIdFrom('R{yyMMdd}{seq:3}', regRows, 'id'),
      created: stamp, status: '現場報名', event_id: e.id, event_title: e.title,
      name: name, phone: phone, email: emailInput.value.trim(), kind: '現場來賓',
      community: communityInput.value.trim(), news: newsInput.checked ? '是' : '否',
      seats: String(Math.max(1, Math.floor(Number(seatsInput.value) || 1))),
      friends: String(Math.max(0, Math.floor(Number(seatsInput.value) || 1) - 1)),
      note: noteInput.value.trim(), onsite: '是', attend: '出席', attend_at: stamp,
    };
    go2.disabled = true;
    const r = await db('save', { object: 'registration', data: data });
    go2.disabled = false;
    if (!r.ok) { msg.textContent = '沒有存成功：' + (r.message || r.error); msg.hidden = false; return; }
    regRows.push({ id: r.id, data: data });
    dropRowsCache('registration');
    okMsg.textContent = '登記好了：' + name + '（' + data.id + '），已經算報到。下一位請直接填。';
    okMsg.hidden = false;
    [nameInput, phoneInput, emailInput, communityInput, noteInput].forEach((i) => (i.value = ''));
    seatsInput.value = '1';
    newsInput.checked = true;
    nameInput.focus();
  });

  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}

// ── 各組請款總表 ───────────────────────────────────────
// 提醒各組「今年度的費用記得送出來」用的。按請款人的志工組別歸組，
// 每一組可以展開看誰在什麼時候送了哪一單，也可以一鍵把提醒推到志工 LINE 群組。
const TEAM_NAMES = ['公關組', '活動組', '教務組', '文書組', '總務組', '秘書處'];

async function viewClaimTeams() {
  $('crumb').textContent = '財務 › 各組請款總表';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '各組請款總表'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('一個品項一列（同一張單裡不同組別的費用會分開算）。歸組依序看：這一筆指定的組別 → 任務的主辦組 → 同一張單其他品項指定的 → 請款人在志工名冊的組別；都判不出來就歸「未分組」。每一列右邊可以直接改這一筆算哪一組，改完就記住。年度看送出時間；截止日在「設定與文案 → 年度請款截止日」改。'));

  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px';
  const out = el('p', 'hint');
  out.hidden = true;
  const body = el('div');
  sheet.append(bar, out, body);
  const say = (good, text) => { out.hidden = false; out.className = good ? 'hint' : 'err'; out.textContent = text; };

  const yearPick = el('select');
  yearPick.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink)';
  const thisYear = new Date().getFullYear();
  for (let y = thisYear; y >= thisYear - 3; y--) {
    const o = el('option', '', y + '（民國 ' + (y - 1911) + ' 年度）');
    o.value = String(y);
    yearPick.append(o);
  }
  const label = el('span', '', '年度：');
  label.style.cssText = 'font-size:12.5px;color:var(--muted)';
  bar.append(label, yearPick);

  const pushBtn = el('button', 'btn pri');
  pushBtn.type = 'button';
  pushBtn.append(icon('out'), el('span', '', '推播提醒到志工群組'));
  const copyBtn = el('button', 'btn quiet');
  copyBtn.type = 'button';
  copyBtn.append(icon('doc'), el('span', '', '複製全部提醒文字'));
  bar.append(pushBtn, copyBtn);

  let report = null;
  const pendingTeam = {};            // 還沒送出的組別更動（key＝單號|品項）
  const pendingBar = el('div');      // 畫面下方那一條「有幾筆要改」
  pendingBar.className = 'pending-bar';
  pendingBar.hidden = true;
  main.append(pendingBar);   // 宣告好了才掛上畫面（掛太早會踩到「還沒初始化」）

  const paintPending = () => {
    const keys = Object.keys(pendingTeam);
    pendingBar.replaceChildren();
    pendingBar.hidden = !keys.length;
    if (!keys.length) return;
    const text = el('span', '', '有 ' + keys.length + ' 筆要改組別（還沒送出）：' +
      keys.slice(0, 3).map((k) => pendingTeam[k].name + ' → ' + pendingTeam[k].to).join('、') + (keys.length > 3 ? ' 等' : ''));
    const go = el('button', 'btn pri');
    go.type = 'button';
    go.append(icon('check'), el('span', '', '送出這 ' + keys.length + ' 筆'));
    go.addEventListener('click', async () => {
      go.disabled = true;
      say(true, '送出中…（' + keys.length + ' 筆一起送，只會重讀一次）');
      const list = keys.map((k) => ({ id: pendingTeam[k].id, itemId: pendingTeam[k].itemId, team: pendingTeam[k].team }));
      const done = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'claim_set_item_teams', list: list });
      go.disabled = false;
      if (!done || !done.ok) return say(false, '沒有成功：' + ((done && (done.message || done.error)) || '未知原因'));
      keys.forEach((k) => delete pendingTeam[k]);
      paintPending();
      say(true, done.text);
      await load();
    });
    const cancel = el('button', 'btn quiet');
    cancel.type = 'button';
    cancel.append(el('span', '', '取消'));
    cancel.addEventListener('click', () => {
      Object.keys(pendingTeam).forEach((k) => delete pendingTeam[k]);
      paintPending();
      paint();
    });
    pendingBar.append(text, go, cancel);
  };

  const paint = () => {
    body.replaceChildren();
    if (!report) return;
    info.textContent = report.text + '　截止日：' + report.deadline;
    const tiles = el('div', 'tiles');
    [['送出單數', report.totals.claims + ' 單'], ['品項筆數', (report.totals.items || 0) + ' 筆'], ['合計', nt(report.totals.total) + ' 元'],
      ['已撥款', nt(report.totals.paid) + ' 元'], ['待撥款', nt(report.totals.approved) + ' 元'],
      ['待審核', nt(report.totals.pending) + ' 元']].forEach((pair) => {
      const t = el('div', 'tile');
      t.append(el('span', 'k', pair[0]), el('span', 'v', pair[1]));
      tiles.append(t);
    });
    body.append(tiles);

    report.teams.forEach((t) => {
      const wrap = el('div');
      wrap.style.cssText = 'border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 12px';
      const title = el('div');
      title.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:baseline';
      const name = el('strong', '', t.team);
      name.style.fontSize = '15px';
      const sum = el('span', '', t.items
        ? t.claims + ' 單　' + t.items + ' 筆　' + nt(t.total) + ' 元　（已撥款 ' + nt(t.paid) + '／待撥款 ' + nt(t.approved) + '／待審核 ' + nt(t.pending) + '）'
        : '今年度還沒有人送單');
      sum.style.cssText = 'font-size:13px;color:var(--muted)';
      title.append(name, sum);
      if (!t.items) title.append(el('span', 'tag warn', '要提醒'));
      else if (t.pendingCount) title.append(el('span', 'tag info', '有 ' + t.pendingCount + ' 筆等我審'));
      wrap.append(title);
      if (t.last) wrap.append(el('p', 'hint', '最後一次送單：' + t.last + '　送過單的人：' + t.people.join('、')));

      if (t.rows.length) {
        // 一個品項一列：同一張單裡不同組別的費用才分得開
        const table = finTable([
          { label: '請款單號', get: (x) => x.id },
          { label: '請款人', get: (x) => x.who },
          { label: '消費日期', get: (x) => x.spent || x.submitted },
          { label: '任務', get: (x) => x.task },
          { label: '品名', get: (x) => x.name },
          { label: '金額', get: (x) => nt(x.total), right: true },
          { label: '狀態', get: (x) => x.status },
          { label: '怎麼歸組的', get: (x) => x.basis || '' },
        ], t.rows, 'claim.team3');
        // 歸錯組的直接在那一列改（改完就記在那一單上，以後都照改過的算）
        Array.from(table.querySelectorAll('tbody tr')).forEach((tr, i) => {
          const x = t.rows[i];
          if (!x) return;
          const td = el('td');
          const pick = el('select');
          pick.style.cssText = 'font:inherit;font-size:12px;padding:3px 6px;border:1px solid var(--line);border-radius:7px;background:var(--sub);color:var(--ink)';
          ['（照系統推的）'].concat(TEAM_NAMES).forEach((name, n) => {
            const o = el('option', '', name);
            o.value = n ? name : '';
            if (n && name === t.team && x.own) o.selected = true;
            pick.append(o);
          });
          // 先記在手邊，不要改一筆就存一次、整頁重讀（按完一輪再按「送出」）
          pick.addEventListener('change', () => {
            const key = x.id + '|' + x.itemId;
            const now = pick.value;
            const was = x.own ? t.team : '';
            if (now === was) delete pendingTeam[key];
            else pendingTeam[key] = { id: x.id, itemId: x.itemId, team: now, name: x.name || x.itemId, from: t.team, to: now || '（照系統推的）' };
            tr.style.background = pendingTeam[key] ? 'var(--warn-soft)' : '';
            paintPending();
          });
          if (pendingTeam[x.id + '|' + x.itemId]) {
            pick.value = pendingTeam[x.id + '|' + x.itemId].team;
            tr.style.background = 'var(--warn-soft)';
          }
          td.append(pick);
          tr.append(td);
        });
        const th = el('th', '', '這一筆改歸哪一組');
        table.querySelector('thead tr').append(th);
        wrap.append(table);
      }

      const row = el('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:10px';
      const copy = el('button', 'btn quiet');
      copy.type = 'button';
      copy.append(icon('doc'), el('span', '', '複製這一組的提醒'));
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(t.message); say(true, t.team + '的提醒文字已複製，可以貼到群組或私訊組長。'); } catch (err) { say(false, '複製不了，請直接選取下面的文字。'); }
      });
      const push = el('button', 'btn');
      push.type = 'button';
      push.append(icon('out'), el('span', '', '只推這一組'));
      push.addEventListener('click', () => doPush([t.team]));
      row.append(copy, push);
      wrap.append(row);

      const pre = el('pre');
      pre.style.cssText = 'white-space:pre-wrap;font:inherit;font-size:12.5px;line-height:1.7;margin:10px 0 0;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--sub);color:var(--muted)';
      pre.textContent = t.message;
      wrap.append(pre);
      body.append(wrap);
    });
  };

  const doPush = async (teams) => {
    if (!report) return;
    const who = teams && teams.length ? teams.join('、') : '全部五組';
    if (!window.confirm('要把「' + report.roc + ' 年度請款提醒」發到志工 LINE 群組嗎？\n\n內容：' + who + '\n群組裡所有志工都看得到各組的單數與金額。')) return;
    pushBtn.disabled = true;
    say(true, '推播中…');
    const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'claim_teams_push', year: report.year, teams: teams || [] });
    pushBtn.disabled = false;
    if (!r || !r.ok) return say(false, '沒有成功：' + ((r && (r.message || r.error)) || '未知原因'));
    say(true, r.text);
  };
  pushBtn.addEventListener('click', () => doPush([]));
  copyBtn.addEventListener('click', async () => {
    if (!report) return;
    const all = report.teams.map((t) => t.message).join('\n\n───────────\n');
    try { await navigator.clipboard.writeText(all); say(true, '五組的提醒文字都複製好了。'); } catch (err) { say(false, '複製不了，請直接選取畫面上的文字。'); }
  });

  const load = async () => {
    // 這一頁要問 Apps Script（請款、任務、志工名冊都要讀），通常三五秒；
    // 太久就把等了多久顯示出來，並給一顆重試，不要讓人對著「整理中…」乾等。
    const note = el('p', 'hint', '整理中…（要讀請款紀錄、任務與志工名冊，通常 3～10 秒）');
    body.replaceChildren(note);
    const t0 = Date.now();
    const tick = setInterval(() => {
      const sec = Math.round((Date.now() - t0) / 1000);
      note.textContent = '整理中…已經等了 ' + sec + ' 秒' + (sec >= 20 ? '（比平常久，可能是 Apps Script 剛醒來；再等一下或按重試）' : '');
    }, 1000);
    const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'claim_teams', year: Number(yearPick.value) });
    clearInterval(tick);
    if (!r || !r.ok) {
      report = null;
      const box2 = el('div');
      box2.append(el('p', 'err', '讀不到請款紀錄：' + ((r && (r.message || r.error)) || '沒有回應（可能逾時）')));
      const again = el('button', 'btn');
      again.type = 'button';
      again.append(icon('find'), el('span', '', '再試一次'));
      again.addEventListener('click', load);
      box2.append(again);
      body.replaceChildren(box2);
      return;
    }
    report = r;
    paint();
  };
  yearPick.addEventListener('change', load);
  await load();
}

// ── 請款審核與撥款 ──────────────────────────────────────
// 資料直接問 Apps Script（請款紀錄的正本在資料庫，但建議科目、合併撥款的規則都在那邊）
const CLAIM_TABS = ['待審核', '待簽核', '已審核', '已付款', '不通過', '全部'];

async function viewClaimReview() {
  $('crumb').textContent = '財務 › 請款審核與撥款';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '請款審核與撥款'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('一張單一次轉帳。審核時逐項挑科目（挑「退回這一項」就不撥款）；撥款時日記帳會照科目分列、掛同一個付款批號，對帳時整批去對。'));

  const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'claim_list' });
  if (!r || !r.ok) { sheet.append(el('p', 'err', '讀不到請款單：' + ((r && (r.message || r.error)) || '未知原因'))); return; }
  const claims = r.claims || [];
  const accounts = r.accounts || [];
  const tasks = r.tasks || [];
  const signLimit = Number(r.signLimit == null ? -1 : r.signLimit);
  const signer = String(r.signer || '');
  const signerLine = Boolean(r.signerLine);
  // 簽核規則直接寫在頁面上：以前要等審完才知道有沒有送出去
  const signNote = el('p', signer && signerLine ? 'hint' : 'err');
  signNote.textContent = signLimit < 0
    ? '目前設定：請款不需要理事長簽核。'
    : '簽核規則：通過金額超過 ' + nt(signLimit) + ' 元要理事長簽核' +
      (signLimit === 0 ? '（門檻 0 ＝每一張都要簽）' : '；' + nt(signLimit) + ' 元以下審完就直接是已審核') + '。' +
      (!signer ? '　⚠ 但是會員資料裡沒有人的理監事職稱填「理事長」，簽不了。'
        : !signerLine ? '　⚠ 目前由 ' + signer + ' 簽，但他還沒綁定 LINE，小幫手推不出去（請他私訊小幫手輸入 #綁定）。'
        : '　目前由 ' + signer + ' 用 LINE 簽。') +
      '　門檻在「設定與文案 → 簽核門檻」改。';
  sheet.append(signNote);
  if (!claims.length) { info.textContent = '還沒有請款單'; return; }

  let tab = claims.some((c) => c.status === '待審核') ? '待審核' : claims.some((c) => c.status === '待簽核') ? '待簽核' : '已審核';
  const picked = {};
  const out = el('p', 'hint');
  out.hidden = true;
  const tabBar = el('div');
  tabBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 12px';
  const payBar = el('div');
  payBar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--sub)';
  const body = el('div');
  sheet.append(tabBar, payBar, out, body);

  const count = (name) => (name === '全部' ? claims.length : claims.filter((c) => c.status === name).length);
  const money = (n) => nt(Number(n) || 0) + ' 元';
  const nameOf = {};
  accounts.forEach((a) => (nameOf[a.code] = a.name));

  const say = (ok, text) => {
    out.hidden = false;
    out.className = ok ? 'hint' : 'err';
    out.textContent = text;
    out.scrollIntoView({ block: 'nearest' });
  };

  // 跟 Apps Script 要一次事情做完，然後整頁重讀（金額、狀態都會變）
  const run = async (payload, btn) => {
    if (btn) btn.disabled = true;
    const res = await appsScript(Object.assign({ action: 'adminTool', token: sessionStorageToken() }, payload));
    if (btn) btn.disabled = false;
    if (!res || !res.ok) { say(false, '沒有成功：' + ((res && (res.message || res.error)) || '未知原因')); return null; }
    dropRowsCache();
    return res;
  };

  // 付款方式／付款日：合併撥款與單張撥款共用上面這一排
  const methodPick = el('select');
  methodPick.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)';
  [['銀行', '銀行轉帳'], ['現金', '現金（我先用 LINE Pay 或現金代付）'], ['其他', '其他（例如由預支款抵付）']].forEach((p) => {
    const o = el('option', '', p[1]);
    o.value = p[0];
    methodPick.append(o);
  });
  const noteInput = el('input');
  noteInput.type = 'text';
  noteInput.placeholder = '「其他」要說明怎麼付的';
  noteInput.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);min-width:200px';
  noteInput.hidden = true;
  methodPick.addEventListener('change', () => { noteInput.hidden = methodPick.value !== '其他'; });
  const datePick = el('input');
  datePick.type = 'date';
  datePick.value = today10();
  datePick.style.cssText = 'font:inherit;font-size:13px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)';
  const payBtn = el('button', 'btn pri');
  payBtn.type = 'button';
  payBtn.append(icon('coin'), el('span', '', '確認撥款'));

  const payNow = async (ids) => {
    const list = ids.map((id) => claims.filter((c) => c.id === id)[0]).filter(Boolean);
    if (!list.length) return say(false, '請先勾選要撥款的單。');
    const people = list.map((c) => c.who).filter((v, i, a) => a.indexOf(v) === i);
    if (people.length > 1) return say(false, '合併撥款一次只能處理同一個人，你勾到了：' + people.join('、'));
    const sum = list.reduce((t, c) => t + (Number(c.total) || 0), 0);
    if (methodPick.value === '其他' && !noteInput.value.trim()) return say(false, '付款方式選「其他」要填說明。');
    if (!window.confirm('要撥款給 ' + people[0] + ' 嗎？' + '\n' + list.map((c) => '・' + c.id + '　' + money(c.total)).join('\n') +
      '\n合計 ' + money(sum) + '（' + methodPick.value + '、' + datePick.value + '）\n按下去會改請款紀錄、寫日記帳、寄 Email 通知。')) return;
    const res = await run({ tool: 'claim_pay', ids: list.map((c) => c.id), method: methodPick.value, note: noteInput.value.trim(), date: datePick.value }, payBtn);
    if (!res) return;
    say(true, res.text);
    setTimeout(viewClaimReview, 1200);
  };
  payBtn.addEventListener('click', () => payNow(Object.keys(picked)));

  const paintPayBar = () => {
    const ids = Object.keys(picked);
    payBar.replaceChildren();
    const label = el('span', '', ids.length ? '要撥款的 ' + ids.length + ' 張：' : '勾選「已審核」的單就可以撥款（同一個人可以合併成一次轉帳）：');
    label.style.cssText = 'font-size:12.5px;color:var(--muted)';
    payBar.append(label, methodPick, noteInput, el('span', '', '付款日'), datePick, payBtn);
    payBtn.disabled = !ids.length;
    if (ids.length) {
      const clear = el('button', 'btn quiet');
      clear.type = 'button';
      clear.append(el('span', '', '清除勾選'));
      clear.addEventListener('click', () => { Object.keys(picked).forEach((k) => delete picked[k]); paint(); });
      payBar.append(clear);
    }
  };

  const card = (c) => {
    const wrap = el('div');
    wrap.style.cssText = 'border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 12px';
    const top = el('div');
    top.style.cssText = 'display:flex;flex-wrap:wrap;gap:10px;align-items:center';
    const canPay = c.status === '已審核' || c.status === '待審核';
    if (canPay) {
      const boxEl = el('input');
      boxEl.type = 'checkbox';
      boxEl.checked = Boolean(picked[c.id]);
      boxEl.title = '勾起來一起撥款';
      boxEl.style.cssText = 'width:15px;height:15px;accent-color:var(--accent);cursor:pointer';
      boxEl.addEventListener('change', () => { if (boxEl.checked) picked[c.id] = 1; else delete picked[c.id]; paintPayBar(); });
      top.append(boxEl);
    }
    const title = el('strong', '', c.id);
    title.style.cssText = 'font-size:14px';
    const badge = el('span', '', c.status);
    badge.style.cssText = 'font-size:11.5px;padding:2px 8px;border-radius:999px;border:1px solid var(--line);color:var(--muted)';
    const who = el('span', '', c.who + (c.kind === '秘書處' ? '（秘書處）' : ''));
    who.style.cssText = 'font-size:13px';
    const meta = el('span', '', [c.submitted ? '送出 ' + c.submitted : '', money(c.total), c.items.length + ' 項',
      c.requested ? '請款人填：' + c.requested : '', c.paidOn ? '付款日 ' + c.paidOn : '', c.batch ? '批號 ' + c.batch : ''].filter(Boolean).join('　'));
    meta.style.cssText = 'font-size:12.5px;color:var(--muted)';
    top.append(title, badge, who, el('span', 'sp'), meta);
    wrap.append(top);
    if (c.note) wrap.append(hint('請款人說明：' + c.note));

    // 品項
    const picks = {};
    const table = el('table');
    table.style.cssText = 'width:100%;margin:10px 0 4px';
    const thead = el('thead');
    const hr = el('tr');
    ['序', '消費日', '品名／事由', '任務', '單據', '金額', '會計科目', '狀態'].forEach((h) => hr.append(el('th', '', h)));
    thead.append(hr);
    const tb = el('tbody');
    c.items.forEach((it, i) => {
      const tr = el('tr');
      tr.append(el('td', '', String(i + 1)), el('td', '', it.spent || ''), el('td', '', it.name));
      // 任務：志工常常挑錯（挑不到就隨便挑一個），這裡直接改。改了會影響各組請款總表的歸組。
      const taskCell = el('td');
      if (it.status !== '已付款') {
        const pickTask = el('select');
        pickTask.style.cssText = 'font:inherit;font-size:12.5px;padding:3px 6px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);max-width:200px';
        const names = tasks.slice();
        if (it.task && names.indexOf(it.task) === -1) names.unshift(it.task);
        names.forEach((t) => {
          const o = el('option', '', t);
          o.value = t;
          if (t === it.task) o.selected = true;
          pickTask.append(o);
        });
        const other = el('option', '', '✎ 自己打…');
        other.value = '__other';
        pickTask.append(other);
        pickTask.addEventListener('change', async () => {
          let next = pickTask.value;
          if (next === '__other') {
            const typed = window.prompt('這一項要掛在哪一個任務？', it.task || '');
            if (typed === null || !typed.trim()) { pickTask.value = it.task || names[0] || ''; return; }
            next = typed.trim();
          }
          pickTask.disabled = true;
          const res = await run({ tool: 'claim_set_task', id: c.id, itemId: String(it.id), task: next }, null);
          pickTask.disabled = false;
          if (!res) { pickTask.value = it.task || ''; return; }
          it.task = next;
          if (!Array.from(pickTask.options).some((o) => o.value === next)) {
            const o = el('option', '', next);
            o.value = next;
            pickTask.insertBefore(o, pickTask.firstChild);
          }
          pickTask.value = next;
          say(true, res.text);
        });
        taskCell.append(pickTask);
      } else {
        taskCell.textContent = it.task || '';
      }
      tr.append(taskCell, el('td', '', it.receiptType || ''));
      const amount = el('td', '', money(it.amount));
      amount.style.cssText = 'text-align:right;font-variant-numeric:tabular-nums';
      tr.append(amount);
      const codeCell = el('td');
      if (it.status === '待審核') {
        const pick = el('select');
        pick.style.cssText = 'font:inherit;font-size:12.5px;padding:3px 6px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);max-width:230px';
        accounts.forEach((a) => {
          const o = el('option', '', a.code + '　' + a.name);
          o.value = a.code;
          if (a.code === it.suggest) o.selected = true;
          pick.append(o);
        });
        const x = el('option', '', '✗ 退回這一項');
        x.value = 'X';
        pick.append(x);
        picks[it.id] = pick;
        codeCell.append(pick);
      } else {
        codeCell.textContent = it.code ? it.code + (nameOf[it.code] ? '　' + nameOf[it.code] : '') : '';
      }
      tr.append(codeCell);
      tr.append(el('td', '', it.status + (it.note ? '（' + it.note + '）' : '')));
      tb.append(tr);
    });
    table.append(thead, tb);
    const tw = el('div', 'tw');
    makeResizable(table, 'claim.items');
    tw.append(table);
    wrap.append(tw);

    const bar = el('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px';
    wrap.append(bar);

    if (c.status === '待審核') {
      let reviewer = null;
      if (c.kind === '秘書處') {
        reviewer = el('input');
        reviewer.type = 'text';
        reviewer.placeholder = '審核人姓名（填自己＝自審）';
        reviewer.style.cssText = 'font:inherit;font-size:12.5px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);min-width:200px';
        bar.append(reviewer);
      }
      const okBtn = el('button', 'btn pri');
      okBtn.type = 'button';
      okBtn.append(icon('check'), el('span', '', '審核通過'));
      okBtn.addEventListener('click', async () => {
        const decisions = Object.keys(picks).map((id) => ({ id: id, code: picks[id].value }));
        const drop = decisions.filter((d) => d.code === 'X').length;
        // 通過金額超過簽核門檻的，按下去是送理事長簽核，不是直接通知請款人
        const okAmount = c.items.filter((it) => it.status === '待審核' && (picks[it.id] ? picks[it.id].value !== 'X' : true))
          .reduce((t, it) => t + (Number(it.amount) || 0), 0);
        const toSign = signLimit >= 0 && okAmount > signLimit;
        if (!window.confirm('收據核對無誤了嗎？' + (drop ? '（其中 ' + drop + ' 項會退回）' : '') + '\n' +
          (toSign
            ? '通過的 ' + nt(okAmount) + ' 元超過簽核門檻 ' + nt(signLimit) + ' 元：按下去會用 LINE 送給' +
              (signer ? signer : '理事長') + '簽核，他按「同意」之後才會通知請款人、才能撥款。'
            : '按下去會寄審核結果給請款人。'))) return;
        const res = await run({ tool: 'claim_approve', id: c.id, decisions: decisions, reviewer: reviewer ? reviewer.value.trim() : '' }, okBtn);
        if (!res) return;
        say(true, res.text);
        setTimeout(viewClaimReview, 1200);
      });
      bar.append(okBtn);
    }

    // 等理事長用 LINE 按「同意」的單：可以再送一次，或他當面簽了由你代記
    // 金額超過門檻卻沒走簽核的（門檻設定讀不到的那段期間審的）：補送給理事長
    if (c.status === '已審核' && !c.signedBy && signLimit >= 0 && Number(c.total) > signLimit) {
      const fixBtn = el('button', 'btn');
      fixBtn.type = 'button';
      fixBtn.append(icon('check'), el('span', '', '補送理事長簽核'));
      fixBtn.addEventListener('click', async () => {
        if (!window.confirm('這張 ' + money(c.total) + ' 超過簽核門檻 ' + nt(signLimit) + ' 元，但沒有經過理事長簽核。\n\n' +
          '按下去會把它改回「待簽核」並用 LINE 送給' + (signer || '理事長') + '，他按「同意」之後才能撥款。要繼續嗎？')) return;
        const res = await run({ tool: 'claim_sign_resend', id: c.id }, fixBtn);
        if (!res) return;
        say(true, res.text);
        setTimeout(viewClaimReview, 1200);
      });
      bar.append(fixBtn);
    }

    // 有被退回的品項：填錯的可以自己改完重審，不用叫志工重送整張
    const dropped = c.items.filter((it) => it.status === '不通過');
    if (dropped.length && c.status !== '已付款') {
      const backBtn = el('button', 'btn');
      backBtn.type = 'button';
      backBtn.append(icon('rows'), el('span', '', '退回的改回待審核（' + dropped.length + '）'));
      backBtn.addEventListener('click', async () => {
        if (!window.confirm('要把這 ' + dropped.length + ' 個被退回的品項改回「待審核」嗎？\n\n' +
          dropped.map((it) => '・' + it.name + '　' + money(it.amount)).join('\n') +
          '\n\n改回來之後，你可以點那一筆把金額、品名、科目改正，再按一次「審核通過」。\n' +
          '系統不會通知請款人。')) return;
        const res = await run({ tool: 'claim_reopen', id: c.id, ids: dropped.map((it) => String(it.id)) }, backBtn);
        if (!res) return;
        say(true, res.text);
        setTimeout(viewClaimReview, 1200);
      });
      bar.append(backBtn);
    }

    if (c.status === '待簽核') {
      wrap.append(hint('已經送給' + (signer || '理事長') + '簽核' + (signerLine ? '（LINE 私訊）' : '（他還沒綁 LINE，請自己聯絡他）') +
        '。他按「同意」之後才會通知請款人、才能撥款；超過 3 天沒簽，小幫手會自動再提醒他一次。'));
      const againBtn = el('button', 'btn');
      againBtn.type = 'button';
      againBtn.append(icon('mic'), el('span', '', '再送一次 LINE'));
      againBtn.addEventListener('click', async () => {
        const res = await run({ tool: 'claim_sign_push', id: c.id }, againBtn);
        if (!res) return;
        say(true, res.text);
      });
      bar.append(againBtn);

      const didBtn = el('button', 'btn pri');
      didBtn.type = 'button';
      didBtn.append(icon('check'), el('span', '', '理事長已簽核（代記）'));
      didBtn.addEventListener('click', async () => {
        const who = window.prompt('簽核人姓名（當面簽、電話或 LINE 口頭同意都可以，這個名字會印在黏存單上）：', signer || '');
        if (who === null || !who.trim()) return;
        if (!window.confirm(who.trim() + ' 確實已經同意這張 ' + money(c.total) + ' 的請款嗎？\n按下去會變成已審核、通知請款人，接著就可以撥款。')) return;
        const res = await run({ tool: 'claim_sign_ok', id: c.id, signer: who.trim() }, didBtn);
        if (!res) return;
        say(true, res.text);
        setTimeout(viewClaimReview, 1200);
      });
      bar.append(didBtn);

      const backBtn = el('button', 'btn quiet');
      backBtn.type = 'button';
      backBtn.append(icon('out'), el('span', '', '理事長退回（代記）'));
      backBtn.addEventListener('click', async () => {
        const why = window.prompt('退回的原因（會寄給請款人）：', '');
        if (why === null) return;
        const res = await run({ tool: 'claim_sign_no', id: c.id, signer: signer, reason: why.trim() }, backBtn);
        if (!res) return;
        say(true, res.text);
        setTimeout(viewClaimReview, 1200);
      });
      bar.append(backBtn);
    }
    if (c.signedBy) wrap.append(hint('理事長簽核：' + c.signedBy + (c.signedAt ? '　' + c.signedAt : '') + '（黏存單的理事長欄會印出來）'));

    if (c.status !== '已付款' && c.status !== '不通過') {
      const noBtn = el('button', 'btn quiet');
      noBtn.type = 'button';
      noBtn.append(icon('out'), el('span', '', '整張不通過'));
      noBtn.addEventListener('click', async () => {
        const reason = window.prompt('整張不通過的原因（會寄給請款人）：', '');
        if (reason === null) return;
        const res = await run({ tool: 'claim_reject', id: c.id, reason: reason }, noBtn);
        if (!res) return;
        say(true, res.text);
        setTimeout(viewClaimReview, 1200);
      });
      bar.append(noBtn);
    }

    if (canPay) {
      const oneBtn = el('button', 'btn');
      oneBtn.type = 'button';
      oneBtn.append(icon('coin'), el('span', '', '只撥這一張'));
      oneBtn.addEventListener('click', () => payNow([c.id]));
      bar.append(oneBtn);
    }

    const docBtn = el('button', 'btn quiet');
    docBtn.type = 'button';
    docBtn.append(icon('doc'), el('span', '', '請款單暨憑證黏存單'));
    docBtn.addEventListener('click', async () => {
      const res = await run({ tool: 'claim_voucher', id: c.id }, docBtn);
      if (!res) return;
      say(true, res.text + '（檔案開在新視窗）');
      window.open(res.url, '_blank');
    });
    bar.append(docBtn);
    return wrap;
  };

  let keyword = '';
  const hay = (c) => [c.id, c.who, c.status, c.note, (c.items || []).map((it) => it.name + ' ' + it.task).join(' ')]
    .map((x) => String(x == null ? '' : x)).join(' ').toLowerCase();
  const paint = () => {
    const word = keyword.trim().toLowerCase();
    const shown = (tab === '全部' ? claims : claims.filter((c) => c.status === tab))
      .filter((c) => !word || hay(c).indexOf(word) !== -1);
    info.textContent = '共 ' + claims.length + ' 張　待審核 ' + count('待審核') + '　已審核 ' + count('已審核') +
      '（' + money(claims.filter((c) => c.status === '已審核').reduce((t, c) => t + (Number(c.total) || 0), 0)) + ' 待撥款）';
    tabBar.replaceChildren();
    CLAIM_TABS.forEach((name) => {
      const b = el('button', 'btn' + (tab === name ? ' pri' : ' quiet'));
      b.type = 'button';
      b.append(el('span', '', name + '（' + count(name) + '）'));
      b.addEventListener('click', () => { tab = name; paint(); });
      tabBar.append(b);
    });
    paintPayBar();
    body.replaceChildren();
    if (!shown.length) body.append(el('p', 'hint', keyword.trim() ? '沒有符合「' + keyword.trim() + '」的單。' : '這一類目前沒有單。'));
    shown.forEach((c) => body.append(card(c)));

    // 月結憑證單
    const month = el('div');
    month.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:18px 0 0;padding-top:14px;border-top:1px solid var(--line)';
    const label = el('span', '', '會計：月結憑證單');
    label.style.cssText = 'font-size:13px;font-weight:600';
    const ym = el('input');
    ym.type = 'month';
    const last = new Date();
    last.setMonth(last.getMonth() - 1);
    ym.value = last.toISOString().slice(0, 7);
    ym.style.cssText = 'font:inherit;font-size:13px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)';
    const mBtn = el('button', 'btn quiet');
    mBtn.type = 'button';
    mBtn.append(icon('doc'), el('span', '', '產生這個月的憑證單'));
    mBtn.addEventListener('click', async () => {
      const res = await run({ tool: 'claim_monthly', ym: ym.value }, mBtn);
      if (!res) return;
      say(true, res.text + '　合計 ' + money(res.total) + '（檔案開在新視窗）');
      window.open(res.url, '_blank');
    });
    month.append(label, ym, mBtn, hint('整月一份：該月所有支出一列一項，印出來把單據依序號貼在後頁。'));
    body.append(month);
  };
  setPageSearch((v) => { keyword = v; paint(); }, '搜尋請款（單號、請款人、品名、任務…）');
  paint();
}

// ── 對帳報告 ────────────────────────────────────────────
// 文字報告由 Apps Script 算（跟每月 5 日自動寄出的那一封同一套），可以在這裡直接寄出
async function viewReconReport() {
  $('crumb').textContent = '財務 › 對帳報告';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '對帳報告'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('年度報告會把有差額或有對不到的月份全部列出來；都對平就只有一行。每月 5 日系統也會自己寄一封上個月的報告給〈提醒收件人〉。'));

  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 14px';
  const pickLabel = el('span', '', '範圍：');
  pickLabel.style.cssText = 'font-size:12.5px;color:var(--muted)';
  const pick = el('select');
  pick.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink)';
  const yearOpt = el('option', '', '本年度（到這個月為止）');
  yearOpt.value = '';
  pick.append(yearOpt);
  const now = new Date();
  for (let i = 0; i < 18; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const ym = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    const o = el('option', '', ym);
    o.value = ym;
    pick.append(o);
  }
  const goBtn = el('button', 'btn pri');
  goBtn.type = 'button';
  goBtn.append(icon('check'), el('span', '', '算一次'));
  const mailBtn = el('button', 'btn');
  mailBtn.type = 'button';
  mailBtn.append(icon('doc'), el('span', '', '寄給提醒收件人'));
  const copyBtn = el('button', 'btn quiet');
  copyBtn.type = 'button';
  copyBtn.append(icon('doc'), el('span', '', '複製報告'));
  const printBtn = el('button', 'btn quiet');
  printBtn.type = 'button';
  printBtn.append(icon('doc'), el('span', '', '列印'));
  printBtn.addEventListener('click', () => printArea(pre, '全國公寓大廈管理委員聯誼會　對帳報告', (pick.value || '本年度') + '　列印日期 ' + new Date().toLocaleDateString('zh-TW')));
  bar.append(pickLabel, pick, goBtn, mailBtn, copyBtn, printBtn);
  sheet.append(bar);
  const out = el('p', 'hint');
  out.hidden = true;
  const pre = el('pre');
  pre.style.cssText = 'white-space:pre-wrap;word-break:break-word;font:inherit;font-size:13px;line-height:1.7;margin:0;padding:14px;border:1px solid var(--line);border-radius:10px;background:var(--sub)';
  sheet.append(out, pre);
  let text = '';

  const ask = async (mail) => {
    goBtn.disabled = true;
    mailBtn.disabled = true;
    pre.textContent = '算帳中…（一個月一個月對，可能要十幾秒）';
    const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'recon_report', ym: pick.value, mail: mail });
    goBtn.disabled = false;
    mailBtn.disabled = false;
    if (!r || !r.ok) {
      pre.textContent = '';
      out.hidden = false;
      out.className = 'err';
      out.textContent = '算不出來：' + ((r && (r.message || r.error)) || '未知原因');
      return;
    }
    text = r.text || '';
    pre.textContent = text;
    info.textContent = (pick.value || '本年度') + '　' + (r.clean ? '✔ 對平了' : '✘ 有差額或有對不到的筆數');
    out.hidden = false;
    out.className = r.clean ? 'hint' : 'err';
    out.textContent = (r.message || (r.to ? '收件人：' + r.to : '〈設定〉還沒填「提醒收件人」，寄不出去，只能看畫面。'));
  };
  goBtn.addEventListener('click', () => ask(false));
  mailBtn.addEventListener('click', async () => {
    if (!window.confirm('要把這份報告寄出去嗎？（寄給〈設定〉裡的「提醒收件人」）')) return;
    await ask(true);
  });
  copyBtn.addEventListener('click', () => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    out.hidden = false;
    out.className = 'hint';
    out.textContent = '報告已複製，可以貼到 LINE 或會議記錄。';
  });
  pick.addEventListener('change', () => ask(false));
  await ask(false);
}

// ── 系統工具 ────────────────────────────────────────────
// 原本要開試算表按的那幾件事：備份、解除登入鎖定、重新整理官網名單
async function viewTools() {
  $('crumb').textContent = '系統 › 系統工具';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  box.append(el('h1', 'page', '系統工具'), el('p', '', '備份、解鎖、重新整理官網名單'));
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);

  const out = el('p', 'hint');
  out.hidden = true;
  const say = (ok, text) => {
    out.hidden = false;
    out.className = ok ? 'hint' : 'err';
    out.textContent = text;
  };
  const run = async (payload, btn) => {
    btn.disabled = true;
    say(true, '處理中…');
    const r = await appsScript(Object.assign({ action: 'adminTool', token: sessionStorageToken() }, payload));
    btn.disabled = false;
    if (!r || !r.ok) { say(false, '沒有成功：' + ((r && (r.message || r.error)) || '未知原因')); return null; }
    return r;
  };

  const card = (title, note) => {
    const wrap = el('div');
    wrap.style.cssText = 'border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:0 0 12px';
    const h = el('strong', '', title);
    h.style.cssText = 'font-size:14px';
    wrap.append(h);
    if (note) wrap.append(hint(note));
    const bar = el('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:8px';
    wrap.append(bar);
    sheet.append(wrap);
    return bar;
  };

  // 備份
  const backupBar = card('立刻備份官網資料庫',
    '把資料庫整份倒成 JSON 存到雲端硬碟，只保留最近幾份。這份檔案含個資（身分證號、簽名、銀行資料），資料夾不要分享給任何人。');
  const backupBtn = el('button', 'btn pri');
  backupBtn.type = 'button';
  backupBtn.append(icon('db'), el('span', '', '備份一份'));
  const backupOut = el('p', 'hint');
  backupOut.hidden = true;
  backupBtn.addEventListener('click', async () => {
    if (!window.confirm('要現在備份整個資料庫嗎？（檔案含個資，只存在我們的雲端硬碟）')) return;
    const r = await run({ tool: 'backup' }, backupBtn);
    if (!r) return;
    say(true, '備份完成：' + r.name + '　共 ' + r.rows + ' 筆');
    backupOut.hidden = false;
    backupOut.textContent = Object.keys(r.counts || {}).map((k) => k + ' ' + r.counts[k]).join('　');
  });
  backupBar.append(backupBtn, backupOut);

  // 解除登入鎖定
  const lockBar = card('解除登入鎖定',
    '會員或志工連續輸錯被鎖住時用（本來 6 小時會自動解開）。輸入會員編號，或志工的綽號／本名。');
  const who = el('input');
  who.type = 'text';
  who.placeholder = '例：B00001 或 小草';
  who.style.cssText = 'font:inherit;font-size:13px;padding:4px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);min-width:200px';
  const lockBtn = el('button', 'btn');
  lockBtn.type = 'button';
  lockBtn.append(icon('check'), el('span', '', '解除鎖定'));
  lockBtn.addEventListener('click', async () => {
    if (!who.value.trim()) return say(false, '請先輸入會員編號或志工名字。');
    const r = await run({ tool: 'unlock', who: who.value.trim() }, lockBtn);
    if (!r) return;
    say(true, r.text);
  });
  lockBar.append(who, lockBtn);

  // 身分證字號：不再蒐集，把舊資料清掉
  const idnoBar = card('清掉會員的身分證字號',
    '本會不再蒐集身分證字號（入會表單早就沒有這一欄）。這一支會把舊資料裡還留著的值全部刪掉，刪完請按「同步 → 更新設定庫」，欄位就會從系統裡消失。順序不能反：欄位定義移除後就改不到那一欄了。');
  const idnoCheck = el('button', 'btn');
  idnoCheck.type = 'button';
  idnoCheck.append(icon('find'), el('span', '', '先看看幾位有填'));
  const idnoApply = el('button', 'btn pri');
  idnoApply.type = 'button';
  idnoApply.disabled = true;
  idnoApply.append(icon('out'), el('span', '', '清掉（不可復原）'));
  const idnoOut = el('div');
  idnoOut.style.cssText = 'width:100%';
  const showIdno = (r) => {
    idnoOut.replaceChildren();
    idnoOut.append(el('p', r.missing ? 'err' : 'hint', r.text));
    if ((r.rows || []).length) {
      idnoOut.append(finTable([
        { label: '會員編號', get: (x) => x.memberId },
        { label: '目前存的', get: (x) => x.masked },
      ], r.rows, 'member.idno'));
    }
  };
  idnoCheck.addEventListener('click', async () => {
    const r = await run({ tool: 'member_idno_clear', apply: false }, idnoCheck);
    if (!r) return;
    showIdno(r);
    idnoApply.disabled = !r.count;
    say(true, r.text);
  });
  idnoApply.addEventListener('click', async () => {
    if (!window.confirm('確定要刪掉所有會員的身分證字號嗎？這個動作不可復原。')) return;
    const r = await run({ tool: 'member_idno_clear', apply: true }, idnoApply);
    if (!r) return;
    showIdno(r);
    idnoApply.disabled = true;
    say(true, r.text);
  });
  idnoBar.append(idnoCheck, idnoApply, idnoOut);

  // 照舊的組織圖補登志工組別
  const teamBar = card('補登志工組別（照官網舊的組織圖）',
    '官網「關於我們」的組織圖現在是從志工資料即時帶出的（只顯示綽號）。這一支會照舊版組織圖的名單，把現有志工的組別與職務填回去；之後新進志工請在「志工」頁點開那個人按「分配組別」。');
  const teamCheck = el('button', 'btn');
  teamCheck.type = 'button';
  teamCheck.append(icon('find'), el('span', '', '先看看'));
  const teamApply = el('button', 'btn pri');
  teamApply.type = 'button';
  teamApply.disabled = true;
  teamApply.append(icon('user'), el('span', '', '補登組別'));
  const teamOut = el('div');
  teamOut.style.cssText = 'width:100%';
  const showTeam = (r) => {
    teamOut.replaceChildren();
    teamOut.append(el('p', 'hint', r.text));
    if ((r.changes || []).length) {
      teamOut.append(finTable([
        { label: '綽號', get: (x) => x.nickname },
        { label: '本名', get: (x) => x.name },
        { label: '原本', get: (x) => x.from },
        { label: '要改成', strong: 1, get: (x) => x.team + ' ' + x.role },
      ], r.changes, 'vol.team'));
    }
    if ((r.missing || []).length) {
      teamOut.append(el('p', 'err', '舊組織圖上有、但志工名冊裡找不到的：' + r.missing.map((m) => m.name + '（' + m.team + '）').join('、') + '。這幾位請確認是不是已經離隊，或名字寫法不一樣。'));
    }
  };
  teamCheck.addEventListener('click', async () => {
    const r = await run({ tool: 'volunteer_team_seed', apply: false }, teamCheck);
    if (!r) return;
    showTeam(r);
    teamApply.disabled = !(r.changes || []).length;
    say(true, r.text + '（還沒寫入）');
  });
  teamApply.addEventListener('click', async () => {
    if (!window.confirm('要把這些組別寫進志工資料嗎？')) return;
    const r = await run({ tool: 'volunteer_team_seed', apply: true }, teamApply);
    if (!r) return;
    showTeam(r);
    teamApply.disabled = true;
    say(true, r.text + ' 接著按「同步 → 立刻同步」，官網的組織圖就會更新。');
  });
  teamBar.append(teamCheck, teamApply, teamOut);

  // 線上付款（藍新）卡住的那幾筆
  const payBar = card('線上付款：清掉重複、補上入帳',
    '藍新收不到成功回應會一直重送，同一筆交易可能建出好幾列「待對帳」。按「先看看」會列出重複的那幾列（已入帳的不會動），確認後刪掉；下面那顆會把還沒入帳的線上付款一次確認收款（延長會籍、寫日記帳、寄確認信）。');
  const payCheck = el('button', 'btn');
  payCheck.type = 'button';
  payCheck.append(icon('find'), el('span', '', '先看看'));
  const payClean = el('button', 'btn');
  payClean.type = 'button';
  payClean.disabled = true;
  payClean.append(icon('out'), el('span', '', '刪掉重複的'));
  const paySettle = el('button', 'btn pri');
  paySettle.type = 'button';
  paySettle.disabled = true;
  paySettle.append(icon('coin'), el('span', '', '把還沒入帳的補上'));
  const payOut = el('div');
  payOut.style.cssText = 'width:100%';
  const showPay = (r) => {
    payOut.replaceChildren();
    payOut.append(el('p', 'hint', r.text));
    if ((r.rows || []).length && typeof r.rows[0] === 'object') {
      payOut.append(finTable([
        { label: '會員編號', get: (x) => x.memberId || '' },
        { label: '姓名', get: (x) => x.name || '' },
        { label: '年度', get: (x) => x.year || '' },
        { label: '金額', get: (x) => (x.amount ? nt(x.amount) : ''), right: true },
        { label: '建立時間', get: (x) => x.at || '' },
        { label: '狀態', get: (x) => x.status || '' },
      ], r.rows, 'dues.dup'));
    }
    if ((r.pending || []).length) {
      payOut.append(el('p', 'hint', '還沒入帳的線上付款：'));
      payOut.append(finTable([
        { label: '會員編號', get: (x) => x.memberId },
        { label: '姓名', get: (x) => x.name },
        { label: '年度', get: (x) => x.year },
        { label: '金額', get: (x) => nt(x.amount), right: true },
        { label: '付款時間', get: (x) => x.at || '' },
      ], r.pending, 'dues.pending'));
    }
  };
  payCheck.addEventListener('click', async () => {
    const r = await run({ tool: 'dues_dedupe', apply: false }, payCheck);
    if (!r) return;
    showPay(r);
    payClean.disabled = !r.count;
    paySettle.disabled = !(r.pending || []).length;
    say(true, r.text + (r.count ? '（還沒刪）' : ''));
  });
  payClean.addEventListener('click', async () => {
    if (!window.confirm('要刪掉這些重複的線上付款紀錄嗎？（已入帳的不會動，刪掉的還原得回來）')) return;
    const r = await run({ tool: 'dues_dedupe', apply: true }, payClean);
    if (!r) return;
    showPay(r);
    payClean.disabled = true;
    paySettle.disabled = !(r.pending || []).length;
    say(true, r.text);
  });
  paySettle.addEventListener('click', async () => {
    if (!window.confirm('要把還沒入帳的線上付款一次確認收款嗎？會延長會籍、寫日記帳、寄確認信給會員。')) return;
    const r = await run({ tool: 'dues_online', apply: true }, paySettle);
    if (!r) return;
    payOut.replaceChildren(el('p', 'hint', r.text));
    paySettle.disabled = true;
    say(true, r.text);
  });
  payBar.append(payCheck, payClean, paySettle, payOut);

  // 榮譽會員入會登記表
  const honBar = card('榮譽會員入會登記表',
    '把試算表「榮譽會員入會登記表 (回覆)」裡還沒處理的登記收進來，變成「待審核」的榮譽會員，再到「申請審核」按「核准榮譽會員」編號、寄歡迎信。每天排程也會自動收一次，這顆是想馬上收的時候用。');
  const honCheck = el('button', 'btn');
  honCheck.type = 'button';
  honCheck.append(icon('find'), el('span', '', '先看看'));
  const honApply = el('button', 'btn pri');
  honApply.type = 'button';
  honApply.disabled = true;
  honApply.append(icon('check'), el('span', '', '收進申請審核'));
  const honOut = el('div');
  honOut.style.cssText = 'width:100%';
  const showHon = (r) => {
    honOut.replaceChildren();
    honOut.append(el('p', 'hint', r.text));
    if ((r.rows || []).length) {
      honOut.append(finTable([
        { label: '姓名', get: (x) => x.name },
        { label: '頭銜', get: (x) => x.title || '' },
        { label: '電話', get: (x) => x.phone || '' },
        { label: 'Email', get: (x) => x.email || '' },
        { label: '填表時間', get: (x) => x.at || '' },
      ], r.rows, 'honorary.in'));
    }
    if ((r.skipped || []).length) honOut.append(el('p', 'hint', '跳過：' + r.skipped.join('、')));
  };
  honCheck.addEventListener('click', async () => {
    const r = await run({ tool: 'honorary_import', apply: false }, honCheck);
    if (!r) return;
    showHon(r);
    honApply.disabled = !r.count;
    say(true, r.text);
  });
  honApply.addEventListener('click', async () => {
    if (!window.confirm('要把這些登記收進「申請審核」嗎？（還不會編號、不會寄信，核准時才會）')) return;
    const r = await run({ tool: 'honorary_import', apply: true }, honApply);
    if (!r) return;
    showHon(r);
    honApply.disabled = true;
    say(true, r.text);
  });
  honBar.append(honCheck, honApply, honOut);

  // 補空白的會籍起訖日
  const dateBar = card('補會籍起訖日（空白的才補）',
    '起始日空白的，用入會申請的時間戳記補；到期日空白的，先填當年度 12/31（＝已經繳到今年）。已經有值的一律不動。補完再用下面那張卡照繳費紀錄校正到期日。');
  const dateCheck = el('button', 'btn');
  dateCheck.type = 'button';
  dateCheck.append(icon('find'), el('span', '', '先看看'));
  const dateApply = el('button', 'btn pri');
  dateApply.type = 'button';
  dateApply.disabled = true;
  dateApply.append(icon('check'), el('span', '', '寫進會員資料'));
  const dateOut = el('div');
  dateOut.style.cssText = 'width:100%';
  const showDates = (r) => {
    dateOut.replaceChildren();
    dateOut.append(el('p', 'hint', r.text));
    if ((r.rows || []).length) {
      dateOut.append(finTable([
        { label: '會員編號', get: (x) => x.memberId },
        { label: '姓名／名稱', get: (x) => x.name },
        { label: '要補的起始日', get: (x) => x.since || '' },
        { label: '依據', get: (x) => x.sinceWhy || '' },
        { label: '要補的到期日', get: (x) => x.until || '' },
      ], r.rows, 'member.dates'));
    }
  };
  dateCheck.addEventListener('click', async () => {
    const r = await run({ tool: 'member_dates', apply: false }, dateCheck);
    if (!r) return;
    showDates(r);
    dateApply.disabled = !r.count;
    say(true, r.text + (r.count ? '（還沒寫入）' : ''));
  });
  dateApply.addEventListener('click', async () => {
    if (!window.confirm('要把這些空白的會籍起訖日補上嗎？（只補空白的，已經有值的不動）')) return;
    const r = await run({ tool: 'member_dates', apply: true }, dateApply);
    if (!r) return;
    showDates(r);
    dateApply.disabled = true;
    say(true, r.text);
  });
  dateBar.append(dateCheck, dateApply, dateOut);

  // 會籍到期日對照繳費紀錄
  const untilBar = card('校正會籍到期日',
    '到期日應該是「最後繳清的那個年度」12/31：繳過常年會費就是最後繳的那一年，只有入會還沒繳過就是入會那一年。還沒繳今年會費的人，到期日要停在去年底，催繳名單與會員專區才看得出來。按「先看看」會列出對不起來的人。');
  const untilCheck = el('button', 'btn');
  untilCheck.type = 'button';
  untilCheck.append(icon('find'), el('span', '', '先看看'));
  const untilApply = el('button', 'btn pri');
  untilApply.type = 'button';
  untilApply.disabled = true;
  untilApply.append(icon('check'), el('span', '', '寫進會員資料'));
  const untilOut = el('div');
  untilOut.style.cssText = 'width:100%';
  const showUntil = (r) => {
    untilOut.replaceChildren();
    untilOut.append(el('p', 'hint', r.text));
    if ((r.rows || []).length) {
      untilOut.append(finTable([
        { label: '會員編號', get: (x) => x.memberId },
        { label: '姓名／名稱', get: (x) => x.name },
        { label: '類別', get: (x) => x.type },
        { label: '現在的到期日', get: (x) => x.from },
        { label: '應該是', get: (x) => x.to || '（清空）' },
        { label: '依據', get: (x) => x.why },
      ], r.rows, 'member.until'));
    }
  };
  untilCheck.addEventListener('click', async () => {
    const r = await run({ tool: 'member_until', apply: false }, untilCheck);
    if (!r) return;
    showUntil(r);
    untilApply.disabled = !r.count;
    say(true, r.text + (r.count ? '（還沒寫入）' : ''));
  });
  untilApply.addEventListener('click', async () => {
    if (!window.confirm('要照繳費紀錄更正這些人的會籍到期日嗎？（只改到期日，不動其他欄位）')) return;
    const r = await run({ tool: 'member_until', apply: true }, untilApply);
    if (!r) return;
    showUntil(r);
    untilApply.disabled = true;
    say(true, r.text);
  });
  untilBar.append(untilCheck, untilApply, untilOut);

  // 停權 → 退出
  const quitBar = card('把停權會員改成「退出」',
    '每年 2 月 1 日系統會把到期沒繳會費的會員標成「停權」。一直沒補繳的就視同退出：按下去會把狀態改成「退出」，他們不再列入官網的地區統計、不會收到催繳、也不能登入，但資料與繳費紀錄都留著（會計要追溯）。');
  const quitCheck = el('button', 'btn');
  quitCheck.type = 'button';
  quitCheck.append(icon('find'), el('span', '', '先看看'));
  const quitApply = el('button', 'btn pri');
  quitApply.type = 'button';
  quitApply.disabled = true;
  quitApply.append(icon('out'), el('span', '', '改成退出'));
  const quitOut = el('div');
  quitOut.style.cssText = 'width:100%';
  const showQuit = (r) => {
    quitOut.replaceChildren();
    quitOut.append(el('p', 'hint', r.text));
    if ((r.rows || []).length) {
      quitOut.append(finTable([
        { label: '會員編號', get: (x) => x.memberId },
        { label: '姓名／名稱', get: (x) => x.name },
        { label: '類別', get: (x) => x.type },
        { label: '目前狀態', get: (x) => x.status },
        { label: '社區', get: (x) => x.community },
        { label: '會籍到期', get: (x) => x.until || '' },
      ], r.rows, 'member.quit'));
    }
  };
  quitCheck.addEventListener('click', async () => {
    const r = await run({ tool: 'member_quit', apply: false }, quitCheck);
    if (!r) return;
    showQuit(r);
    quitApply.disabled = !r.count;
    say(true, r.text + (r.count ? '（還沒寫入）' : ''));
  });
  quitApply.addEventListener('click', async () => {
    if (!window.confirm('確定要把這些停權會員改成「退出」嗎？（資料會留著，之後若補繳可以再改回「續會」）')) return;
    const r = await run({ tool: 'member_quit', apply: true }, quitApply);
    if (!r) return;
    showQuit(r);
    quitApply.disabled = true;
    say(true, r.text);
  });
  quitBar.append(quitCheck, quitApply, quitOut);

  // 補齊會員的所在地區
  const cityBar = card('補齊會員的所在地區',
    '官網的會員分布頁照縣市分組。地區空白或寫法不統一（例如只寫「北屯區」）的會被歸到「其他地區」。按「先看看」會照「原本的所在地 → 地址 → 會員編號的縣市代碼 → 社區名稱」推斷，確認沒問題再按「寫進會員資料」。');
  const cityCheck = el('button', 'btn');
  cityCheck.type = 'button';
  cityCheck.append(icon('find'), el('span', '', '先看看'));
  const cityApply = el('button', 'btn pri');
  cityApply.type = 'button';
  cityApply.disabled = true;
  cityApply.append(icon('check'), el('span', '', '寫進會員資料'));
  const cityOut = el('div');
  cityOut.style.cssText = 'width:100%';
  const showCity = (r) => {
    cityOut.replaceChildren();
    const head = el('p', 'hint', r.text);
    cityOut.append(head);
    if ((r.changes || []).length) {
      cityOut.append(finTable([
        { label: '會員編號', get: (x) => x.memberId },
        { label: '類別', get: (x) => x.type },
        { label: '社區／團體', get: (x) => x.community },
        { label: '原本', get: (x) => x.from || '（空白）' },
        { label: '要改成', strong: 1, get: (x) => x.to },
        { label: '依據', get: (x) => x.why },
      ], r.changes, 'member.city'));
    }
    if ((r.unknown || []).length) {
      cityOut.append(el('p', 'err', '這幾位推斷不出來，請到「會員」頁直接填「社區所在地」（例：臺中市西屯區）：'));
      cityOut.append(finTable([
        { label: '會員編號', get: (x) => x.memberId },
        { label: '類別', get: (x) => x.type },
        { label: '社區／團體', get: (x) => x.community },
        { label: '目前填的', get: (x) => x.now || '（空白）' },
      ], r.unknown, 'member.city.unknown'));
    }
  };
  cityCheck.addEventListener('click', async () => {
    const r = await run({ tool: 'member_city', apply: false }, cityCheck);
    if (!r) return;
    showCity(r);
    cityApply.disabled = !(r.changes || []).length;
    say(true, r.text + '（還沒寫入）');
  });
  cityApply.addEventListener('click', async () => {
    if (!window.confirm('要把上面那些地區寫進會員資料嗎？（只會改「社區所在地」這一欄）')) return;
    const r = await run({ tool: 'member_city', apply: true }, cityApply);
    if (!r) return;
    showCity(r);
    cityApply.disabled = true;
    say(true, r.text + ' 官網的會員分布頁重新整理後就會跟著分好。');
  });
  cityBar.append(cityCheck, cityApply, cityOut);

  // 重新整理官網名單
  const freshBar = card('重新整理官網名單',
    '官網的公開會員名單與榮譽志工是每小時更新一次的快取。剛改完資料想馬上在官網看到，就按這個。');
  const freshBtn = el('button', 'btn quiet');
  freshBtn.type = 'button';
  freshBtn.append(icon('rows'), el('span', '', '清快取'));
  freshBtn.addEventListener('click', async () => {
    const r = await run({ tool: 'refresh_public' }, freshBtn);
    if (!r) return;
    say(true, r.text);
  });
  freshBar.append(freshBtn);

  sheet.append(out);
  sheet.append(hint('其他的事：設定庫與同步在「系統 → 同步狀態」；一次性的搬家匯入工具還留在試算表的「同步」選單裡，因為那些資料本來就在試算表上（匯完就不用再按）。'));
}

// ── 表單管理 ────────────────────────────────────────────
// 四種制式表單（支出證明單、講師費領據、印領清冊、補助金領據）由系統帶資料後直接產生 PDF。
// 身分證字號與戶籍地址一律留白：領據要本人親簽，系統不預存這些個資。
async function viewForms() {
  $('crumb').textContent = '財務 › 表單管理';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '表單管理'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('照「總務組 → 空白表單」的格式產生 Google 文件與 PDF，印出來簽章就能用。身分證字號與戶籍地址一律留白，請本人填寫並親簽（系統不存這些資料）。'));

  const out = el('p', 'hint');
  out.hidden = true;
  sheet.append(out);
  const say = (ok, text) => {
    out.hidden = false;
    out.className = ok ? 'hint' : 'err';
    out.textContent = text;
  };

  const src = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'form_sources' });
  if (!src || !src.ok) { sheet.append(el('p', 'err', '讀不到可以帶入的資料：' + ((src && (src.message || src.error)) || '未知原因'))); return; }
  info.textContent = '可以帶入：請款品項 ' + (src.claims || []).length + ' 筆、課程講師 ' + (src.events || []).length + ' 筆';

  const make = async (kind, data, btn) => {
    btn.disabled = true;
    say(true, '產生中…');
    const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'form_make', kind: kind, data: data });
    btn.disabled = false;
    if (!r || !r.ok) { say(false, '沒有成功：' + ((r && (r.message || r.error)) || '未知原因')); return; }
    say(true, r.text + '（檔案開在新視窗）');
    window.open(r.url, '_blank');
  };

  // 一張卡片＝一種表單
  const card = (title, note) => {
    const wrap = el('div');
    wrap.style.cssText = 'border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:0 0 14px';
    const h = el('strong', '', title);
    h.style.cssText = 'font-size:14.5px';
    wrap.append(h);
    if (note) wrap.append(hint(note));
    const grid = el('div');
    grid.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;margin:10px 0';
    const bar = el('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center';
    wrap.append(grid, bar);
    sheet.append(wrap);
    return { grid, bar };
  };

  const field = (grid, label, type, placeholder) => {
    const wrap = el('label');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--muted)';
    wrap.append(el('span', '', label));
    const input = el('input');
    input.type = type || 'text';
    if (placeholder) input.placeholder = placeholder;
    input.style.cssText = 'font:inherit;font-size:13px;padding:5px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)';
    wrap.append(input);
    grid.append(wrap);
    return input;
  };

  const picker = (grid, label, items, onPick) => {
    const wrap = el('label');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--muted)';
    wrap.append(el('span', '', label));
    const pick = el('select');
    pick.style.cssText = 'font:inherit;font-size:13px;padding:5px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)';
    const none = el('option', '', '（自己填）');
    none.value = '';
    pick.append(none);
    items.forEach((x) => {
      const o = el('option', '', x.label);
      o.value = x.id;
      pick.append(o);
    });
    pick.addEventListener('change', () => onPick(items.filter((x) => x.id === pick.value)[0] || null));
    wrap.append(pick);
    grid.append(wrap);
    return pick;
  };

  const today = today10();

  // 1. 支出證明單
  {
    const c = card('支出證明單', '沒有發票或收據時用。可以從請款品項帶入（只會列出單據種類是「無」或「支出證明單」的品項）。附註三條照原文印在表單下方。');
    const name = field(c.grid, '受領人（姓名或名稱）');
    const item = field(c.grid, '貨物名稱、規格或支出事由');
    const qty = field(c.grid, '單位數量', 'text', '例：1 式');
    const price = field(c.grid, '單價', 'number');
    const amount = field(c.grid, '實付金額', 'number');
    const reason = field(c.grid, '不能取得單據的原因', 'text', '例：攤販無法開立收據');
    const idno = field(c.grid, '身分證或統一編號（本會人員可免填）');
    const address = field(c.grid, '地址（本會人員可免填）');
    const handler = field(c.grid, '經手人');
    const date = field(c.grid, '日期', 'date');
    date.value = today;
    picker(c.grid, '從請款品項帶入', (src.claims || []).map((x) => ({
      id: x.id, label: (x.spent || '') + ' ' + x.who + '｜' + x.name + '　' + nt(x.amount) + ' 元', raw: x,
    })), (hit) => {
      if (!hit) return;
      const x = hit.raw;
      name.value = x.who || '';
      item.value = x.name + (x.task ? '（' + x.task + '）' : '');
      amount.value = String(x.amount || '');
      if (x.spent) date.value = x.spent;
      handler.value = handler.value || x.who || '';
    });
    const btn = el('button', 'btn pri');
    btn.type = 'button';
    btn.append(icon('doc'), el('span', '', '產生支出證明單'));
    btn.addEventListener('click', () => make('支出證明單', {
      name: name.value, item: item.value, qty: qty.value, price: price.value, amount: amount.value,
      reason: reason.value, idno: idno.value, address: address.value, handler: handler.value, date: date.value,
    }, btn));
    c.bar.append(btn);
  }

  // 2. 講師費領據
  {
    const c = card('講師費領據', '金額會自動轉成國字大寫。課程、環節、日期可以從課程活動帶入；身分證字號與戶籍地址留白由講師自己填。');
    const speaker = field(c.grid, '講師姓名');
    const event = field(c.grid, '活動名稱');
    const session = field(c.grid, '課程（環節）名稱');
    const time = field(c.grid, '時程', 'text', '例：09:00-12:00');
    const amount = field(c.grid, '講師費金額', 'number');
    const date = field(c.grid, '日期', 'date');
    date.value = today;
    picker(c.grid, '從課程活動帶入', (src.events || []).map((x) => ({
      id: x.id, label: (x.date || '') + ' ' + x.event + '｜' + (x.session || '') + '　講師 ' + x.speaker, raw: x,
    })), (hit) => {
      if (!hit) return;
      const x = hit.raw;
      speaker.value = x.speaker || '';
      event.value = x.event || '';
      session.value = x.session || '';
      time.value = x.time || '';
      if (x.date) date.value = x.date;
    });
    const btn = el('button', 'btn pri');
    btn.type = 'button';
    btn.append(icon('doc'), el('span', '', '產生講師費領據'));
    btn.addEventListener('click', () => make('講師費領據', {
      speaker: speaker.value, event: event.value, session: session.value, time: time.value,
      amount: amount.value, date: date.value,
    }, btn));
    c.bar.append(btn);
  }

  // 3. 印領清冊
  {
    const years = src.payrollYears || [];
    const c = card('印領清冊（年度薪資）', years.length
      ? '金額直接從日記帳的「員工薪給」（科目 5210-001）算出來：一個人一張表，十二個月各一欄，底下留蓋章欄。'
      : '日記帳裡還沒有「員工薪給」（科目 5210-001）的支出，所以還沒有可以產生的年度。');
    const pick = el('select');
    pick.style.cssText = 'font:inherit;font-size:13px;padding:5px 10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)';
    years.forEach((y) => {
      const o = el('option', '', '民國 ' + rocOf(Number(y)) + ' 年（' + y + '）');
      o.value = y;
      pick.append(o);
    });
    const btn = el('button', 'btn pri');
    btn.type = 'button';
    btn.disabled = !years.length;
    btn.append(icon('doc'), el('span', '', '產生印領清冊'));
    btn.addEventListener('click', () => make('印領清冊', { year: pick.value }, btn));
    c.bar.append(el('span', '', '年度'), pick, btn);
  }

  // 4. 補助金領據
  {
    const c = card('補助金領據', '收到政府或民間補助時開給補助機關。會帶上本會的統一編號、立案字號與地址，印出來蓋大小章與理事長章。');
    const agency = field(c.grid, '補助機關（單位全銜）');
    const project = field(c.grid, '補助計畫或活動名稱');
    const no = field(c.grid, '核定文號（選填）');
    const amount = field(c.grid, '補助金額', 'number');
    const date = field(c.grid, '日期', 'date');
    date.value = today;
    const btn = el('button', 'btn pri');
    btn.type = 'button';
    btn.append(icon('doc'), el('span', '', '產生補助金領據'));
    btn.addEventListener('click', () => make('補助金領據', {
      agency: agency.value, project: project.value, no: no.value, amount: amount.value, date: date.value,
    }, btn));
    c.bar.append(btn);
  }
}

// 把 LINE 官方帳號後台現有的自動回應貼進來（LINE 不開放讀取後台設定，只能用貼的）
function pasteAutoDrawer(done) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', '從 LINE 後台貼過來'));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  d.body.append(hint('LINE 沒有開放程式讀取官方帳號後台的「自動回應訊息」，所以請把後台那幾則複製過來貼在下面，我幫你建成可以管理的版本。格式：一則一段，段與段之間空一行；每一段第一行寫關鍵字（多個用「、」分開），第二行開始是回覆內容。'));
  const sample = el('pre');
  sample.style.cssText = 'white-space:pre-wrap;font:inherit;font-size:12.5px;line-height:1.7;margin:0 0 10px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--sub);color:var(--muted)';
  sample.textContent = ['入會、加入', '想加入我們的話，請到官網填表：https://…', '', '會費、繳費', '常年會費一年一次…'].join(String.fromCharCode(10));
  d.body.append(el('p', 'hint', '例如這樣：'), sample);
  const area = el('textarea');
  area.rows = 12;
  area.placeholder = '把 LINE 後台的自動回應貼在這裡';
  area.style.cssText = 'font:inherit;font-size:13.5px;line-height:1.8;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%;resize:vertical';
  d.body.append(area);
  const msg = el('p', 'hint');
  msg.hidden = true;
  d.body.append(msg);
  const say2 = (good, text) => { msg.hidden = false; msg.className = good ? 'hint' : 'err'; msg.textContent = text; };
  const bar2 = el('div');
  bar2.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const go3 = el('button', 'btn pri');
  go3.type = 'button';
  go3.append(icon('check'), el('span', '', '看看會建立哪幾則'));
  go3.addEventListener('click', async () => {
    go3.disabled = true;
    const dry = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_auto_paste', text: area.value });
    go3.disabled = false;
    if (!dry || !dry.ok) return say2(false, '沒有成功：' + ((dry && (dry.message || dry.error)) || '未知原因'));
    if (!dry.count) return say2(false, dry.text);
    if (!window.confirm(dry.text + String.fromCharCode(10) + String.fromCharCode(10) + '要建立嗎？建好之後可以再編輯。')) return;
    const made = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_auto_paste', text: area.value, apply: true });
    if (!made || !made.ok) return say2(false, '沒有成功：' + ((made && (made.message || made.error)) || '未知原因'));
    say2(true, made.text);
    dropRowsCache('line_reply');
    if (done) done();
  });
  const close2 = el('button', 'btn quiet');
  close2.type = 'button';
  close2.textContent = '關閉';
  close2.addEventListener('click', () => d.hide());
  bar2.append(go3, close2);
  d.body.append(bar2);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}
// ── LINE 自動回應 ───────────────────────────────────────
// 民眾私訊官方帳號、訊息裡有關鍵字就自動回一則。這一頁可以直接看、改、加，
// 還沒有內容時按一下就把常用的七則建起來。
async function viewLineAuto() {
  $('crumb').textContent = 'LINE 小幫手 › 自動回應';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '自動回應'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('有人私訊「寓委聯小幫手」時，訊息裡出現關鍵字就自動回一則；群組裡不會自動插話，# 開頭的指令也照舊。關鍵字可以一次寫好幾種寫法（用「、」分開）。兩個特別的：「＊加好友」是加好友時的歡迎訊息，「＊查不到」是都對不上時的回覆。回覆內容裡寫 {官網} {入會} {課程} {書籍} {會員專區} {LINE} 會自動換成網址。'));

  const obj = (META.objects || []).find((o) => o.id === 'line_reply');
  if (!obj) {
    sheet.append(el('p', 'err', '設定庫裡還沒有「自動回應」這一種資料。請到試算表按「同步 → 更新設定庫」，再回來這一頁。'));
    return;
  }
  const mayEdit = canEdit(obj);
  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:0 0 14px';
  const out = el('p', 'hint');
  out.hidden = true;
  const body = el('div');
  sheet.append(bar, out, body);
  const say = (good, text) => { out.hidden = false; out.className = good ? 'hint' : 'err'; out.textContent = text; };

  const load = async () => {
    body.replaceChildren();
    const got = await db('list', { object: 'line_reply', limit: 200 });
    if (!got.ok) { body.append(el('p', 'err', '讀不到自動回應：' + (got.message || got.error))); return []; }
    const rows = (got.rows || []).slice().sort((a, b) => (Number((a.data || {}).sort) || 100) - (Number((b.data || {}).sort) || 100));
    info.textContent = rows.length ? rows.length + ' 則（啟用 ' + rows.filter((r) => String((r.data || {}).status || '啟用') !== '停用').length + ' 則）' : '還沒有內容';
    if (!rows.length) {
      body.append(el('p', 'hint', '目前一則都沒有，所以民眾私訊時小幫手不會回話。按上面的「建立常用的七則」就有入會、會費、課程、買書、聯絡、歡迎訊息與查不到時的回覆，內容都可以自己改。'));
      return rows;
    }
    const table = finTable([
      { label: '關鍵字', get: (r) => String((r.data || {}).keyword || '') },
      { label: '比對', get: (r) => String((r.data || {}).mode || '包含') },
      { label: '回覆內容', get: (r) => String((r.data || {}).text || '').split('\n').join('　').slice(0, 60) },
      { label: '狀態', get: (r) => String((r.data || {}).status || '啟用') },
      { label: '排序', get: (r) => String((r.data || {}).sort || ''), right: true },
    ], rows, 'line.auto');
    Array.from(table.querySelectorAll('tbody tr')).forEach((tr, i) => {
      const r = rows[i];
      if (!r) return;
      if (String((r.data || {}).status || '') === '停用') tr.style.opacity = '.5';
      tr.style.cursor = 'pointer';
      tr.addEventListener('click', () => openDrawer(obj, r));
    });
    body.append(table);
    body.append(el('p', 'hint', '點任一列可以看全文、按「編輯」改內容。'));
    return rows;
  };

  let rows = await load();

  // 第一次打開而且一則都沒有：直接把常用的七則建起來（內容都可以改、可以刪）
  let seeded = false;
  try { seeded = sessionStorage.getItem('ccs-line-auto-seeded') === '1'; } catch (err) { seeded = false; }
  if (!rows.length && mayEdit && !seeded) {
    try { sessionStorage.setItem('ccs-line-auto-seeded', '1'); } catch (err) { /* 無痕模式 */ }
    say(true, '還沒有內容，正在幫你建立常用的七則…');
    const first = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_auto_seed', apply: true });
    if (first && first.ok) {
      say(true, first.text);
      dropRowsCache('line_reply');
      rows = await load();
    } else {
      say(false, '建不起來：' + ((first && (first.message || first.error)) || '未知原因') + '（可以按下面的「建立常用的七則」再試一次）');
    }
  }

  if (mayEdit) {
    const add = el('button', 'btn pri');
    add.type = 'button';
    add.append(icon('check'), el('span', '', '新增一則'));
    add.addEventListener('click', () => openForm(obj, null, rows));
    bar.append(add);

    const seed = el('button', 'btn');
    seed.type = 'button';
    seed.append(icon('mic'), el('span', '', '建立常用的七則'));
    seed.addEventListener('click', async () => {
      seed.disabled = true;
      say(true, '確認中…');
      const dry = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_auto_seed' });
      if (!dry || !dry.ok) { seed.disabled = false; return say(false, '沒有成功：' + ((dry && (dry.message || dry.error)) || '未知原因')); }
      if (!dry.count) { seed.disabled = false; return say(true, dry.text); }
      if (!window.confirm(dry.text + String.fromCharCode(10) + String.fromCharCode(10) + '要建立嗎？建好之後內容都可以自己改。')) { seed.disabled = false; return; }
      const done = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_auto_seed', apply: true });
      seed.disabled = false;
      if (!done || !done.ok) return say(false, '沒有成功：' + ((done && (done.message || done.error)) || '未知原因'));
      say(true, done.text);
      dropRowsCache('line_reply');
      rows = await load();
    });
    bar.append(seed);

    // LINE 沒有開放讀取官方帳號後台的自動回應，所以提供「貼過來」
    const paste = el('button', 'btn quiet');
    paste.type = 'button';
    paste.append(icon('doc'), el('span', '', '從 LINE 後台貼過來'));
    paste.addEventListener('click', () => pasteAutoDrawer(() => load().then((x) => { rows = x; })));
    bar.append(paste);
  }
}

// 指令的回覆文案：在抽屜裡直接改，存回「設定與文案」的那一筆
function lineTextDrawer(t) {
  const d = ensureDrawer();
  d.title.replaceChildren(el('span', '', t.cmd + '　回覆內容'));
  d.tools.replaceChildren();
  d.body.replaceChildren();
  d.body.append(hint(t.help || '這是小幫手收到這個指令時回的那一則。'));
  if ((t.vars || []).length) {
    const box = el('p', 'hint');
    box.textContent = '可以用的變數（會自動換成當下的資料）：' + t.vars.map((v) => '{{' + v + '}}').join('、');
    d.body.append(box);
  }
  const area = el('textarea');
  area.rows = 10;
  area.value = t.raw || '';
  area.style.cssText = 'font:inherit;font-size:13.5px;line-height:1.8;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%;resize:vertical';
  d.body.append(area);
  const now = el('pre');
  now.style.cssText = 'white-space:pre-wrap;font:inherit;font-size:12.5px;line-height:1.7;margin:10px 0 0;padding:10px 12px;border:1px solid var(--line);border-radius:10px;background:var(--sub);color:var(--muted)';
  now.textContent = '現在送出去的樣子（變數留白）：' + String.fromCharCode(10) + (t.text || '');
  d.body.append(now);
  const msg = el('p', 'hint');
  msg.hidden = true;
  d.body.append(msg);
  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line)';
  const save = el('button', 'btn pri');
  save.type = 'button';
  save.append(icon('check'), el('span', '', '儲存'));
  save.addEventListener('click', async () => {
    save.disabled = true;
    const res = await appsScript({ action: 'settingSet', token: sessionStorageToken(), key: t.settingKey, value: area.value });
    save.disabled = false;
    msg.hidden = false;
    if (!res || !res.ok) { msg.className = 'err'; msg.textContent = '沒存成功：' + ((res && (res.message || res.error)) || '未知原因'); return; }
    msg.className = 'hint';
    msg.textContent = '存好了，下一次有人輸入 ' + t.cmd + ' 就會用新的內容。';
  });
  const reset = el('button', 'btn quiet');
  reset.type = 'button';
  reset.append(icon('out'), el('span', '', '回到預設'));
  reset.addEventListener('click', async () => {
    if (!window.confirm('要把這段文字清空、回到系統預設的那一份嗎？')) return;
    const res = await appsScript({ action: 'settingSet', token: sessionStorageToken(), key: t.settingKey, value: '' });
    msg.hidden = false;
    msg.className = res && res.ok ? 'hint' : 'err';
    msg.textContent = res && res.ok ? '已回到預設內容。' : '沒成功：' + ((res && (res.message || res.error)) || '未知原因');
    if (res && res.ok) viewLine();
  });
  const close = el('button', 'btn quiet');
  close.type = 'button';
  close.textContent = '關閉';
  close.addEventListener('click', () => d.hide());
  bar.append(save, reset, close);
  d.body.append(bar);
  d.scrim.classList.add('on');
  d.drawer.classList.add('on');
  d.body.scrollTop = 0;
}

// ── LINE 小幫手 ─────────────────────────────────────────
// 狀態（金鑰、Webhook、兩個群組）、指令一覽、綁定名單、最近紀錄，以及兩顆測試用的按鈕。
// 指令本身寫在 Apps Script 的 Line.gs 裡，這一頁照實列出來，不會各說各話。
async function viewLine() {
  $('crumb').textContent = 'LINE 小幫手 › 功能一覽';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const info = el('p', '', '讀取中…');
  box.append(el('h1', 'page', 'LINE 小幫手'), info);
  head.append(box, el('span', 'sp'));
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);

  const out = el('p', 'hint');
  out.hidden = true;
  const say = (ok, text) => {
    out.hidden = false;
    out.className = ok ? 'hint' : 'err';
    out.textContent = text;
  };

  // 綁定與紀錄的正本在資料庫：先讀它（0.1 秒）把表畫出來，
  // 狀態（金鑰、Webhook、群組）與指令一覽要問 Apps Script（會慢幾秒），回來再補上去。
  const fast = await loadFinance(['line_bind', 'line_log']);
  const bindRows = (fast.line_bind || []).map((x) => x.data || {});
  const logRows = (fast.line_log || []).map((x) => x.data || {});

  const statusBox = el('div');
  const cmdHost = el('div');
  const bindHost = el('div');
  const chatHost = el('div');
  const logHost = el('div');
  sheet.append(statusBox, cmdHost, bindHost, chatHost, logHost);

  // 傳過訊息、還沒綁定的人：催繳會費時一個一個綁用的。
  // LINE 只給得到對方自己的暱稱（後台聊天室自己改的備註讀不到），所以這裡把 LINE 回傳的名稱原樣印出來；
  // 名稱裡有會員編號就自動配對、按一下就綁好。
  const paintChat = async () => {
    chatHost.replaceChildren();
    const title = el('h2', '', '傳過訊息的人');
    title.style.cssText = 'font-size:15px;margin:22px 0 8px';
    chatHost.append(title);
    const tip = el('p', 'hint', '讀取中…');
    chatHost.append(tip);
    const r = await db('line-users', {});
    if (!r.ok) { tip.className = 'err'; tip.textContent = '讀不到：' + (r.message || r.error); return; }
    const rows = r.rows || [];
    const members = r.members || [];
    const unbound = rows.filter((x) => !x.boundTo);
    tip.className = 'hint';
    tip.textContent = '私訊過小幫手的有 ' + rows.length + ' 位，其中 ' + unbound.length + ' 位還沒綁到會員。' +
      (r.hasToken ? '' : '（還沒設定 LINE 金鑰，所以抓不到名稱）') +
      '　名稱是對方自己的 LINE 暱稱——您在後台聊天室改的備註，LINE 不給程式讀。名稱裡有會員編號的會自動幫您配好。';
    if (!rows.length) {
      chatHost.append(el('p', 'hint', '還沒有人私訊過小幫手。您在官方帳號傳訊息給會員後，只要對方回一句話，他就會出現在這裡。'));
      return;
    }

    const msg = el('p', 'hint');
    const list = el('div');
    chatHost.append(list, msg);
    rows.forEach((x) => {
      const row = el('div');
      row.style.cssText = 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:13px;padding:8px 0;border-bottom:1px solid var(--line-soft)';
      const nameTag = el('b', '', x.name || '（LINE 沒給名稱）');
      row.append(nameTag);
      const meta = el('span', '', x.messages + ' 則　最後 ' + String(x.lastAt || '').replace('T', ' ').slice(5, 16) +
        (x.lastText ? '「' + x.lastText + '」' : ''));
      meta.style.color = 'var(--muted)';
      row.append(meta);

      if (x.boundTo) {
        const okTag = el('b', 'ok', '已綁 ' + x.boundTo.id + ' ' + (x.boundTo.name || ''));
        okTag.style.cssText = 'font-size:12px;padding:2px 10px;border-radius:999px;background:var(--sub);color:var(--ink)';
        row.append(okTag);
      }
      const pick = el('select');
      pick.style.cssText = 'font:inherit;font-size:12.5px;padding:3px 8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);max-width:260px';
      const blank = el('option', '', x.boundTo ? '（解除綁定）' : '（還沒綁，挑一位）');
      blank.value = '';
      pick.append(blank);
      members.forEach((m) => {
        const o = el('option', '', m.id + '　' + m.name + (m.lineId && m.lineId !== x.userId ? '（已綁別的 LINE）' : ''));
        o.value = m.id;
        pick.append(o);
      });
      if (x.boundTo) pick.value = x.boundTo.id;
      else if (x.guess) pick.value = x.guess.id;
      row.append(pick);
      if (x.guess && !x.boundTo) {
        const g = el('small', '', '照' + x.guessBy + '猜的');
        g.style.color = 'var(--alert)';
        row.append(g);
      }
      const go = el('button', 'btn quiet');
      go.type = 'button';
      go.style.cssText = 'padding:3px 10px;font-size:12px';
      go.append(icon('link'), el('span', '', '綁定'));
      go.addEventListener('click', async () => {
        const want = pick.value;
        const label = want ? want + ' ' + ((members.filter((m) => m.id === want)[0] || {}).name || '') : '';
        if (!window.confirm(want
          ? '要把 LINE 的「' + (x.name || '這個人') + '」綁給 ' + label + ' 嗎？' + nlText + nlText +
            '綁好之後，他傳給小幫手的訊息與圖片會出現在那位會員的頁面上，簽到、查會籍也認得出他。'
          : '要解除「' + (x.name || '這個人') + '」的綁定嗎？')) return;
        go.disabled = true;
        const done = await db('line-bind-user', { userId: x.userId, memberId: want });
        go.disabled = false;
        if (!done.ok) { msg.className = 'err'; msg.textContent = '沒有成功：' + (done.message || done.error); return; }
        msg.className = 'hint';
        msg.textContent = want ? '已經把「' + (x.name || x.userId.slice(0, 8)) + '」綁給 ' + label + '。' : '已經解除綁定。';
        dropRowsCache('member');
        paintChat();
      });
      row.append(go);
      list.append(row);
    });

    const again = el('button', 'btn quiet');
    again.type = 'button';
    again.style.cssText = 'margin-top:12px';
    again.append(icon('find'), el('span', '', '重新跟 LINE 要一次名稱'));
    again.addEventListener('click', async () => {
      again.disabled = true;
      msg.className = 'hint';
      msg.textContent = '問 LINE 中…';
      const r2 = await db('line-users', { refresh: true });
      again.disabled = false;
      msg.textContent = r2.ok ? '更新了 ' + (r2.asked || 0) + ' 個人的名稱。' : '沒有成功：' + (r2.message || r2.error);
      if (r2.ok) paintChat();
    });
    chatHost.append(again);
  };

  const paintBind = (status) => {
    bindHost.replaceChildren();
    const title = el('h2', '', '誰綁定了小幫手');
    title.style.cssText = 'font-size:15px;margin:20px 0 8px';
    bindHost.append(title, hint('志工私訊小幫手「#綁定 綽號 手機末三碼」；理監事用「#綁定 會員編號 手機末三碼」（例：#綁定 B00014 678）。' +
      '「身分」欄列出這個人現在實際的身分，同時是好幾種就都會列（例如「理監事・志工」）；三種都不是了這個綁定就會顯示已失效。' +
      '指令權限照他當初綁定的方式走——要用理監事群組的 #會議、#出席，就要用會員編號再綁一次。'));
    // Apps Script 回來之後用它那份（含志工名冊裡填了 LINE ID 的人）；還沒回來就先用資料庫這份
    const rows = (status && (status.bindings || []).length)
      ? status.bindings.map((b) => ({
        kind: b.kind, who: b.who, title: b.title || '',
        lineName: b.lineName || '',
        at: b.at || '',
        from: b.from || '',
        state: (b.usable === false ? '填的不是 LINE 用戶 ID' : b.active ? '有效' : b.boundAs === '理監事' ? '已失效（已卸任）' : '已失效（已經不在名冊裡）'),
      }))
      : bindRows.map((b) => ({
        kind: String(b.kind || '').trim() || '志工',
        who: String(b.who || '').trim(), title: '',
        lineName: String(b.line_name || '').trim(),
        at: String(b.bound_at || '').slice(0, 10),
        from: '', state: '確認中…',
      }));
    if (rows.length) {
      bindHost.append(finTable([
        { label: '姓名', get: (x) => (x.title ? x.title + ' ' : '') + x.who },
        { label: '身分', get: (x) => x.kind },
        { label: 'LINE 名稱', get: (x) => x.lineName },
        { label: '綁定時間', get: (x) => x.at },
        { label: '來源', get: (x) => x.from || '自己在 LINE 綁的' },
        { label: '狀態', get: (x) => x.state },
      ], rows, 'line.bind2'));
    } else {
      bindHost.append(el('p', 'hint', '目前還沒有人綁定。（試算表上如果有舊資料，請先到試算表按「搬家（只做一次）→ 匯入 LINE 綁定與紀錄」。）'));
    }
    // 志工頁填了 LINE ID 但還沒寫進綁定名單的，一鍵補進去
    if (status) {
      const imp = el('button', 'btn quiet');
      imp.type = 'button';
      imp.style.marginTop = '8px';
      imp.append(icon('link'), el('span', '', '把志工名冊的 LINE ID 寫進綁定名單'));
      const names = el('button', 'btn quiet');
      names.type = 'button';
      names.style.marginTop = '8px';
      names.append(icon('user'), el('span', '', '補上空白的 LINE 名稱'));
      names.addEventListener('click', async () => {
        names.disabled = true;
        say(true, '向 LINE 查詢中…');
        const r2 = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_names' });
        names.disabled = false;
        if (!r2 || !r2.ok) return say(false, '沒有成功：' + ((r2 && (r2.message || r2.error)) || '未知原因'));
        say(true, r2.text);
        if (r2.filled) { dropRowsCache('line_bind'); viewLine(); }
      });
      bindHost.append(names);
      imp.addEventListener('click', async () => {
        imp.disabled = true;
        const dry = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_bind_import' });
        if (!dry || !dry.ok) { imp.disabled = false; return say(false, '沒有成功：' + ((dry && (dry.message || dry.error)) || '未知原因')); }
        if (!dry.count) { imp.disabled = false; return say(true, dry.text); }
        if (!window.confirm(dry.text + String.fromCharCode(10) + String.fromCharCode(10) + '要寫進去嗎？')) { imp.disabled = false; return; }
        const done = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_bind_import', apply: true });
        imp.disabled = false;
        if (!done || !done.ok) return say(false, '沒有成功：' + ((done && (done.message || done.error)) || '未知原因'));
        say(true, done.text);
        dropRowsCache('line_bind');
        viewLine();
      });
      bindHost.append(imp);
    }
    if (status && (status.unbound || []).length) {
      bindHost.append(el('p', 'hint', '還沒綁定的現任志工（' + status.unbound.length + ' 位）：' + status.unbound.join('、')));
    }
    if (status && (status.unboundOfficers || []).length) {
      bindHost.append(el('p', 'hint', '還沒綁定的理監事（' + status.unboundOfficers.length + ' 位）：' + status.unboundOfficers.join('、')));
    }
  };

  const paintLog = () => {
    logHost.replaceChildren();
    if (!logRows.length) return;
    const title = el('h2', '', '最近 30 筆紀錄');
    title.style.cssText = 'font-size:15px;margin:20px 0 8px';
    logHost.append(title, hint('只記指令名稱與結果，不記聊天內容。'));
    const rows = logRows.slice().sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 30)
      .map((x) => ({ at: String(x.at || '').replace('T', ' ').slice(5, 16), type: x.type || '', key: x.key || '', note: x.note || '' }));
    logHost.append(finTable([
      { label: '時間', get: (x) => x.at },
      { label: '類型', get: (x) => x.type },
      { label: '指令／鍵', get: (x) => x.key },
      { label: '結果', get: (x) => x.note },
    ], rows, 'line.log'));
  };

  info.textContent = '綁定 ' + bindRows.length + ' 筆　紀錄 ' + logRows.length + ' 筆　狀態確認中…';
  paintBind(null);
  paintChat();
  paintLog();

  const r = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_status' });
  if (!r || !r.ok) {
    statusBox.append(el('p', 'err', '讀不到金鑰與群組狀態：' + ((r && (r.message || r.error)) || '未知原因') + '（上面的名單是資料庫裡的，還是準的）'));
    return;
  }

  const bound = (r.bindings || []).filter((b) => b.active).length;
  info.textContent = (r.token.set ? '已連線' : '還沒輸入金鑰') + '　有效綁定 ' + bound + ' 位　紀錄 ' + logRows.length + ' 筆' +
    (r.weeklyDay && r.weeklyDay !== '否' ? '　每週' + r.weeklyDay + '發週報' : '　週報已關閉');

  // 狀態
  const status = el('div');
  status.style.cssText = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:4px 0 16px';
  [
    ['Channel access token', r.token.set ? '已設定（末四碼 ' + r.token.tail + '）' : '還沒設定', r.token.set],
    ['Webhook 網址', r.webhookSet ? '已產生' : '還沒產生', r.webhookSet],
    ['志工群組', r.groupId || '還沒有（把小幫手邀進群組即可）', Boolean(r.groupId)],
    ['理監事群組', r.officerGroupId || '還沒有（選填）', Boolean(r.officerGroupId)],
  ].forEach(([label, value, ok]) => {
    const card = el('div');
    card.style.cssText = 'border:1px solid var(--line);border-radius:10px;padding:10px 12px';
    const k = el('div', '', label);
    k.style.cssText = 'font-size:12px;color:var(--muted)';
    const v = el('div', '', value);
    v.style.cssText = 'font-size:13.5px;margin-top:2px;' + (ok ? '' : 'color:var(--alert)');
    card.append(k, v);
    // Webhook 網址尾巴帶著金鑰，所以不直接印在畫面上，但要複製得到（設定 LINE、串其他服務時要用）
    if (label === 'Webhook 網址' && r.webhook) {
      const copy = el('button', 'btn quiet');
      copy.type = 'button';
      copy.style.cssText = 'margin-top:6px;padding:3px 10px;font-size:12px';
      copy.append(icon('doc'), el('span', '', '複製網址'));
      copy.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(r.webhook);
          copy.replaceChildren(icon('check'), el('span', '', '複製好了'));
          setTimeout(() => copy.replaceChildren(icon('doc'), el('span', '', '複製網址')), 2000);
        } catch (err) {
          resultDrawer('LINE Webhook 網址', r.webhook, '瀏覽器不讓我直接複製，這裡可以自己選取。這串尾巴有金鑰，不要外流。');
        }
      });
      card.append(copy);
    }
    status.append(card);
  });
  statusBox.append(status);

  // 按鈕
  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 12px';
  const send = (what, label, confirmText) => {
    const b = el('button', 'btn' + (what === 'weekly' ? ' pri' : ''));
    b.type = 'button';
    b.append(icon(what === 'weekly' ? 'doc' : 'check'), el('span', '', label));
    b.addEventListener('click', async () => {
      if (!window.confirm(confirmText)) return;
      b.disabled = true;
      say(true, '傳送中…');
      const res = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_send', what: what });
      b.disabled = false;
      if (!res || !res.ok) return say(false, '沒有成功：' + ((res && (res.message || res.error)) || '未知原因'));
      say(true, res.text);
    });
    bar.append(b);
  };
  // 自動回應：第一次用的人按這顆就有一組常用的，之後到「自動回應」那一頁自己改
  const seedBtn = el('button', 'btn quiet');
  seedBtn.type = 'button';
  seedBtn.append(icon('mic'), el('span', '', '建立常用自動回應'));
  seedBtn.addEventListener('click', async () => {
    seedBtn.disabled = true;
    const dry = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_auto_seed' });
    if (!dry || !dry.ok) { seedBtn.disabled = false; return say(false, '沒有成功：' + ((dry && (dry.message || dry.error)) || '未知原因')); }
    if (!dry.count) { seedBtn.disabled = false; return say(true, dry.text); }
    if (!window.confirm(dry.text + String.fromCharCode(10) + String.fromCharCode(10) + '要建立嗎？建立之後可以到「LINE 小幫手 → 自動回應」改內容。')) { seedBtn.disabled = false; return; }
    const done = await appsScript({ action: 'adminTool', token: sessionStorageToken(), tool: 'line_auto_seed', apply: true });
    seedBtn.disabled = false;
    if (!done || !done.ok) return say(false, '沒有成功：' + ((done && (done.message || done.error)) || '未知原因'));
    say(true, done.text);
    dropRowsCache('line_reply');
  });
  bar.append(seedBtn);
  send('test', '傳測試訊息到群組', '要傳一則測試訊息到志工群組嗎？');
  send('weekly', '現在發進度週報', '要現在把各任務的進度週報發到志工群組嗎？（平常是每週自動發一次）');
  if (r.webhook) {
    const copy = el('button', 'btn quiet');
    copy.type = 'button';
    copy.append(icon('link'), el('span', '', '複製 Webhook 網址'));
    copy.addEventListener('click', () => {
      navigator.clipboard.writeText(r.webhook);
      say(true, '已複製。貼到 LINE Developers → Messaging API → Webhook URL，然後按 Verify。');
    });
    bar.append(copy);
  }
  statusBox.append(bar, out);
  statusBox.append(hint('金鑰只顯示末四碼，完整內容存在 Apps Script 的指令碼屬性，管理台看不到也傳不出去。要換金鑰請用試算表選單「LINE 小幫手 → ①輸入 Channel access token」。'));

  // 指令一覽
  const cmdBox = el('div');
  cmdBox.style.cssText = 'margin:18px 0 0';
  const h2 = el('h2', '', '志工群組與私訊可以用的指令');
  h2.style.cssText = 'font-size:15px;margin:0 0 8px';
  cmdBox.append(h2);
  const lines = String(r.help || '').split('\n').filter((x) => x.trim());
  const rows = lines.slice(1).map((text) => {
    const m = /^([^\s　]+)[\s　]+(.*)$/.exec(text.trim());
    return { cmd: m ? m[1] : text.trim(), what: m ? m[2] : '' };
  });
  const texts = {};
  (r.commandTexts || []).forEach((t) => (texts[t.cmd] = t));
  const cmdTable = finTable([
    { label: '指令', get: (x) => x.cmd },
    { label: '做什麼', get: (x) => x.what },
    { label: '回覆內容', get: (x) => (texts[x.cmd] ? (texts[x.cmd].custom ? '改過的文字' : '預設文字') : '系統算出來的（清單、數字）') },
  ], rows, 'line.cmd2');
  // 回覆是固定文字的指令：點那一列可以改文案
  Array.from(cmdTable.querySelectorAll('tbody tr')).forEach((tr, i) => {
    const x = rows[i];
    const t = x && texts[x.cmd];
    const td = el('td');
    if (t) {
      const b = el('button', 'btn quiet');
      b.type = 'button';
      b.append(icon('rows'), el('span', '', '編輯回覆'));
      b.addEventListener('click', () => lineTextDrawer(t));
      td.append(b);
    }
    tr.append(td);
  });
  cmdTable.querySelector('thead tr').append(el('th', '', ''));
  cmdBox.append(cmdTable);
  const copyHelp = el('button', 'btn quiet');
  copyHelp.type = 'button';
  copyHelp.append(icon('doc'), el('span', '', '複製指令說明（貼到群組公告）'));
  copyHelp.addEventListener('click', () => {
    navigator.clipboard.writeText(r.help || '');
    say(true, '已複製指令說明，可以貼到 LINE 群組的記事本或公告。');
  });
  cmdBox.append(copyHelp);
  if (r.officerHelp) {
    const h3 = el('h2', '', '理監事群組');
    h3.style.cssText = 'font-size:15px;margin:18px 0 6px';
    const pre = el('pre');
    pre.style.cssText = 'white-space:pre-wrap;font:inherit;font-size:13px;line-height:1.7;margin:0;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--sub)';
    pre.textContent = r.officerHelp;
    cmdBox.append(h3, pre);
  }
  cmdHost.append(cmdBox);
  cmdHost.append(hint('指令寫在 Apps Script 的 Line.gs 裡，這一頁是照實列出來的。要新增或改指令，跟我說要做什麼就好。'));

  // 名單與紀錄在上面已經用資料庫的資料畫好了，這裡只補「有效／失效」與「還沒綁定」
  paintBind(r);
}

async function viewPermits() {
  $('crumb').textContent = '系統 › 權限';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  box.append(el('h1', 'page', '權限'), el('p', '', '誰可以看、誰可以改哪一種資料'));
  head.append(box);
  main.append(head);

  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('三種身分：秘書長什麼都能改；理監事只看得到財務那幾頁，什麼都不能改；志工預設只有志工專區，要多給什麼就在這一頁加。前兩種是在「設定與文案」裡填會員編號（〈管理員會員編號〉與〈理監事會員編號〉）。'));

  const result = await db('permits');
  if (!result.ok) { sheet.append(el('p', 'err', '讀不到：' + (result.message || result.error) + (result.error === 'forbidden' ? '（只有秘書長看得到這一頁）' : ''))); return; }

  // 新增一筆授權
  const form = el('div');
  form.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:flex-end;margin:4px 0 18px';
  const field = (label, node, width) => {
    const wrap = el('div', 'fld');
    wrap.style.cssText = 'margin:0;width:' + width;
    wrap.append(el('label', '', label), node);
    return wrap;
  };
  const whoInput = el('input');
  whoInput.placeholder = '志工綽號，或 * 代表全體志工';
  whoInput.style.cssText = 'font:inherit;font-size:13.5px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%';
  const objSelect = el('select');
  objSelect.style.cssText = whoInput.style.cssText;
  (result.objects || []).forEach((o) => { const opt = el('option', '', o.label); opt.value = o.id; objSelect.append(opt); });
  const levelSelect = el('select');
  levelSelect.style.cssText = whoInput.style.cssText;
  [['read', '只能看'], ['write', '可以看也可以改']].forEach(([v, t]) => { const opt = el('option', '', t); opt.value = v; levelSelect.append(opt); });
  const noteInput = el('input');
  noteInput.placeholder = '備註（例：廠商組）';
  noteInput.style.cssText = whoInput.style.cssText;
  const addBtn = el('button', 'btn pri');
  addBtn.type = 'button';
  addBtn.append(icon('check'), el('span', '', '給他'));
  form.append(field('給誰', whoInput, '200px'), field('哪一種資料', objSelect, '180px'), field('給到什麼', levelSelect, '180px'), field('備註', noteInput, '180px'), addBtn);
  sheet.append(form);

  addBtn.addEventListener('click', async () => {
    const target = whoInput.value.trim();
    if (!target) { alert('要填給誰。志工填綽號，全體志工填 *。'); return; }
    addBtn.disabled = true;
    const r = await db('permit-set', { who: target, object: objSelect.value, level: levelSelect.value, note: noteInput.value.trim() });
    addBtn.disabled = false;
    if (!r.ok) { alert('沒有成功：' + (r.message || r.error)); return; }
    viewPermits();
  });

  if (!result.rows.length) {
    sheet.append(el('div', 'empty', '目前沒有個別授權。志工只有志工專區看得到的東西。'));
    return;
  }
  const table = tableOf(['給誰', '哪一種資料', '給到什麼', '備註', ''], result.rows.map((r) => [
    r.who === '*' ? '全體志工' : r.who, r.objectLabel,
    tagOf(r.level === 'write' ? 'ok' : 'plain', r.level === 'write' ? '可以改' : '只能看'),
    r.note || '', '',
  ]));
  Array.from(table.querySelectorAll('tbody tr')).forEach((tr, i) => {
    const cell = tr.lastElementChild;
    cell.style.textAlign = 'right';
    const del = el('button', 'btn quiet');
    del.type = 'button';
    del.append(el('span', '', '收回'));
    del.addEventListener('click', async () => {
      if (!confirm('要收回「' + (result.rows[i].who === '*' ? '全體志工' : result.rows[i].who) + '」對「' + result.rows[i].objectLabel + '」的權限嗎？')) return;
      const r = await db('permit-remove', { id: result.rows[i].id });
      if (!r.ok) { alert('沒有成功：' + (r.message || r.error)); return; }
      viewPermits();
    });
    cell.replaceChildren(del);
  });
  sheet.append(table);
}

// 還沒做的頁面：老實說明會有什麼，不要給一個壞掉的畫面
function viewSoon(title, what) {
  $('crumb').textContent = title;
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  box.append(el('h1', 'page', title), el('p', '', '下一批'));
  head.append(box);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  sheet.append(hint(what));
  main.append(head, sheet);
}

// 一列設定：長文用多行框，其餘用單行；改了才會出現儲存按鈕
function settingRow(r) {
  const box = el('div', 'fld');
  box.style.marginBottom = '12px';
  const label = el('label');
  label.append(el('span', '', r.key));
  if (r.type) label.append(el('span', 'chip', r.type === 'template' ? '文案' : r.type));
  box.append(label);
  const long = r.type === 'template' || r.type === 'textarea' || String(r.value || '').length > 60 || String(r.value || '').indexOf('\n') !== -1;
  const input = el(long ? 'textarea' : 'input');
  input.value = r.value == null ? '' : String(r.value);
  if (long) input.rows = Math.min(10, Math.max(3, input.value.split('\n').length + 1));
  input.style.cssText = 'font:inherit;font-size:13.5px;line-height:1.7;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%;resize:vertical';
  box.append(input);
  if (r.help) {
    const tip = el('small', '', r.help);
    tip.style.cssText = 'color:var(--muted);font-size:12px;line-height:1.6';
    box.append(tip);
  }
  const bar = el('div');
  bar.style.cssText = 'display:flex;gap:8px;align-items:center;margin-top:6px';
  bar.hidden = true;
  const save = el('button', 'btn pri');
  save.type = 'button';
  save.textContent = '儲存';
  const cancel = el('button', 'btn quiet');
  cancel.type = 'button';
  cancel.textContent = '取消';
  const note = el('span', '', '');
  note.style.cssText = 'font-size:12.5px;color:var(--muted)';
  bar.append(save, cancel, note);
  box.append(bar);
  const original = input.value;
  input.addEventListener('input', () => { bar.hidden = input.value === original; note.textContent = ''; });
  cancel.addEventListener('click', () => { input.value = original; bar.hidden = true; });
  save.addEventListener('click', async () => {
    save.disabled = true;
    note.textContent = '儲存中…';
    const session = sessionStorageToken();
    const result = await appsScript({ action: 'settingSet', token: session, key: r.key, value: input.value });
    save.disabled = false;
    if (!result || !result.ok) { note.textContent = '沒存成功：' + ((result && (result.message || result.error)) || '未知原因'); return; }
    note.textContent = '已儲存' + (result.pushed ? '，官網資料庫也更新了' : '（官網資料庫稍後由排程更新）');
    bar.hidden = true;
  });
  return box;
}

function sessionStorageToken() {
  const s = session.get();
  return s && s.token ? s.token : '';
}

// ── 留痕 ────────────────────────────────────────────────
async function viewAudit() {
  $('crumb').textContent = '系統 › 留痕';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  const sub = el('p', '', '讀取中…');
  box.append(el('h1', 'page', '留痕'), sub);
  head.append(box);
  main.append(head);
  const sheet = el('div', 'sheet');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  const result = await db('audit?limit=300');
  if (!result.ok) { sub.textContent = ''; sheet.append(el('p', 'err', '讀不到：' + (result.message || result.error))); return; }
  const rows = result.rows || [];
  sub.textContent = rows.length + ' 筆';
  sheet.append(hint('誰、什麼時候、改了什麼，連改前改後都留著。最多留最近 300 筆。' +
    '「批次匯入」那幾列是志工送請款、系統帶出席紀錄時寫的：「併掉」不是 0 就代表那一次有紀錄沒有被存成新的一筆。'));
  if (!rows.length) {
    sheet.append(el('div', 'empty', '還沒有紀錄。'));
    return;
  }

  const actionLabel = (a) => ({ update: '修改', create: '新增', delete: '刪除', restore: '還原', import: '批次匯入' }[a] || a);
  // 批次匯入的「改後」是 {created, merged, skipped}：講人話，併掉不是 0 就標紅
  const afterCell = (r) => {
    const v = r.after;
    if (v && typeof v === 'object' && v.created != null && v.merged != null) {
      const span = el('span', '', '新增 ' + v.created + '　併掉 ' + v.merged + (v.skipped ? '　略過 ' + v.skipped : ''));
      if (Number(v.merged) > 0) span.style.cssText = 'color:var(--alert);font-weight:600';
      return span;
    }
    return shortText(v);
  };
  const shortText = (v) => {
    const t = v == null ? '' : typeof v === 'object' ? (v.value != null ? String(v.value) : JSON.stringify(v)) : String(v);
    const span = el('span', '', t.length > 60 ? t.slice(0, 60) + '…' : t);
    if (t.length > 60) span.title = t;
    return span;
  };
  const textOf = (r) => [fmtDate(r.at), r.who, actionLabel(r.action), r.action, r.scope, r.target,
    r.before == null ? '' : JSON.stringify(r.before), r.after == null ? '' : JSON.stringify(r.after)]
    .map((x) => String(x == null ? '' : x)).join(' ').toLowerCase();

  // 搜尋＋快速篩選：留痕以前只能從頭看到尾，要找一件事很難
  const bar = el('div');
  bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:4px 0 12px';
  let word = ''; // 關鍵字用上面那個搜尋框
  let only = '';
  const chips = [['', '全部'], ['import', '批次匯入'], ['merged', '只看有併掉的'], ['delete', '刪除'], ['update', '修改']];
  const chipEls = [];
  chips.forEach((c) => {
    const b = el('button', 'tab');
    b.type = 'button';
    b.append(el('span', '', c[1]));
    b.addEventListener('click', () => { only = c[0]; chipEls.forEach((x, i) => x.classList.toggle('on', chips[i][0] === only)); paint(); });
    chipEls.push(b);
    bar.append(b);
  });
  chipEls[0].classList.add('on');
  sheet.append(bar);

  const holder = el('div');
  sheet.append(holder);
  const paint = () => {
    const keyword = String(word || '').trim().toLowerCase();
    const shown = rows.filter((r) => {
      if (only === 'import' && r.action !== 'import') return false;
      if (only === 'merged' && !(r.after && typeof r.after === 'object' && Number(r.after.merged) > 0)) return false;
      if (only && only !== 'import' && only !== 'merged' && r.action !== only) return false;
      return !keyword || textOf(r).indexOf(keyword) !== -1;
    });
    sub.textContent = shown.length + ' 筆' + (shown.length !== rows.length ? '（共 ' + rows.length + '）' : '');
    holder.replaceChildren();
    if (!shown.length) { holder.append(el('div', 'empty', '沒有符合的紀錄。')); return; }
    holder.append(tableOf(['時間', '誰', '動作', '對象', '改前', '改後'], shown.map((r) => [
      mono(fmtDate(r.at)), r.who || '',
      tagOf(r.action === 'delete' ? 'alert' : r.action === 'create' ? 'ok' : 'plain', actionLabel(r.action)),
      r.target || r.scope, shortText(r.before), afterCell(r),
    ])));
  };
  setPageSearch((v) => { word = v; paint(); }, '搜尋留痕（姓名、動作、資料種類、內容…）');
  paint();
}

// ── 收據紀錄（財務 → 收據紀錄）────────────────────────────
// 收據的來源：日記帳收入列的「憑證」（或「單號」裡的收據號碼）、書籍訂單的「收據編號」、作廢收據。
// 收據本（哪個號段是哪個用途）是資料庫的「收據本」（receipt_book），秘書處自己登錄；
// 一本都還沒登錄時，先用這份預設號段（2026-11-24 的現況）。
const DEFAULT_BOOKS = [
  { start: 1, end: 50, purpose: '入會費＋常年會費' },
  { start: 51, end: 100, purpose: '活動／課程報名費' },
  { start: 101, end: 500, purpose: '入會費＋常年會費' },
  { start: 501, end: Infinity, purpose: '出版品／書籍' },
];
const fmt6 = (n) => ('000000' + n).slice(-6);
const padSerial = (v) => { const t = String(v == null ? '' : v).trim(); return /^\d{1,6}$/.test(t) ? fmt6(t) : ''; };
// 從單號／憑證欄挖出收據序號：「000123」「123」「收據 123」「收據#123」「No.123」都認得；訂單編號、日期這種不算
const serialIn = (v) => {
  const t = String(v == null ? '' : v).trim();
  const m = /^(?:收據|No\.?|#)?\s*#?\s*(\d{1,6})\s*(?:號)?$/i.exec(t);
  return m ? fmt6(m[1]) : '';
};
// 資料庫的收據本 → { id, start, end, purpose, holder }，照起號排；迄號空白＝沒有上限
const booksFrom = (rows) => (rows || []).map((r) => {
  const d = r.data || {};
  const s = Number(padSerial(d.start));
  if (!s) return null;
  const e = padSerial(d.end) ? Number(padSerial(d.end)) : Infinity;
  return { id: r.id, start: s, end: e < s ? s : e, purpose: String(d.purpose || '').trim() || '其他', holder: String(d.holder || '').trim() };
}).filter(Boolean).sort((a, b) => a.start - b.start);
const bookRangeText = (b) => fmt6(b.start) + (isFinite(b.end) ? '～' + fmt6(b.end) : ' 起');

// 把三種來源併成「一個序號一筆」
function receiptIndex(got) {
  const items = {};
  const at = (s) => items[s] || (items[s] = { serial: s, lines: [] });
  (got.journal || []).forEach((r) => {
    const d = r.data || {};
    if (!(Number(d.income) > 0)) return;
    const s = padSerial(d.voucher) || serialIn(d.no);
    if (!s) return;
    at(s).lines.push({ date: String(d.date || '').slice(0, 10), payer: d.target || '', amount: Number(d.income) || 0, summary: d.summary || '', source: d.source || '', code: d.code || '', journalId: r.id });
  });
  (got.order || []).forEach((r) => {
    const d = r.data || {};
    const s = padSerial(d.receipt_no) || serialIn(d.receipt_no);
    if (!s) return;
    const it = at(s);
    it.orderId = r.id;
    if (!it.lines.length) it.lines.push({ date: String(d.paid_at || d.created || '').slice(0, 10), payer: d.receipt_title || d.name || '', amount: Number(d.total) || 0, summary: '書籍訂單 ' + r.id, source: '書籍訂單', orderId: r.id });
  });
  (got.receipt_void || []).forEach((r) => {
    const d = r.data || {};
    const s = padSerial(d.serial);
    if (!s) return;
    at(s).void = { id: r.id, reason: d.reason || '', on: String(d.voided_on || '').slice(0, 10), reissued: d.reissued || '', stub: d.stub_back || '' };
  });
  return items;
}

async function viewReceipts() {
  $('crumb').textContent = '財務 › 收據紀錄';
  const main = $('main');
  main.replaceChildren();
  const head = el('div', 'head');
  const box = el('div');
  box.append(el('h1', 'page', '收據紀錄'), el('p', '', '照收據序號排，每種用途一欄；作廢的也在裡面。'));
  const btnNew = el('button', 'btn pri');
  btnNew.type = 'button';
  btnNew.append(icon('receipt'), el('span', '', '登錄收據'));
  const btnVoid = el('button', 'btn');
  btnVoid.type = 'button';
  btnVoid.append(icon('rows'), el('span', '', '登錄作廢收據'));
  const btnBooks = el('button', 'btn');
  btnBooks.type = 'button';
  btnBooks.append(icon('book'), el('span', '', '收據本'));
  btnBooks.title = '拿新的一本出來用時，在這裡登錄起號、迄號、用途';
  btnBooks.addEventListener('click', () => go('o:receipt_book'));
  head.append(box, el('span', 'sp'), btnNew, btnVoid, btnBooks);
  main.append(head);

  const sheet = el('div', 'sheet rcp');
  sheet.style.borderRadius = 'var(--r)';
  main.append(sheet);
  sheet.append(hint('平常的收據號碼在確認會費、書籍訂單、課程報名收款時就會記進日記帳與訂單，這裡只是照號碼排出來看。沒有經過那些流程的收據（例如捐款）按「登錄收據」補。拿新的一本簿子出來，先按「收據本」登錄它的號段與用途。'));

  // 查號碼
  const find = el('div', 'rfind');
  const q = el('input');
  q.placeholder = '查收據編號，例：143 或 000143';
  q.inputMode = 'numeric';
  const qb = el('button', 'btn');
  qb.type = 'button';
  qb.append(icon('find'), el('span', '', '查'));
  const qr = el('div', 'rresult');
  qr.hidden = true;
  find.append(q, qb);
  sheet.append(find, qr);

  const body = el('div');
  sheet.append(body);
  body.append(el('p', 'hint', '讀取中…'));

  const voidObj = (META.objects || []).find((o) => o.id === 'receipt_void');
  const bookObj = (META.objects || []).find((o) => o.id === 'receipt_book');
  const WANT = ['journal', 'order', 'receipt_void', 'receipt_book'];
  const got = await loadFinance(WANT);
  if (!got.journal) { body.replaceChildren(el('p', 'err', '讀不到日記帳。')); return; }
  if (!got.receipt_void && !voidObj) sheet.append(el('p', 'err', '設定庫裡還沒有「作廢收據」：請到系統工具按一次「更新設定庫」，作廢的才會顯示。'));
  let items = receiptIndex(got);
  let books = booksFrom(got.receipt_book);
  let usingDefault = !books.length;
  if (usingDefault) books = DEFAULT_BOOKS.map((b) => Object.assign({}, b));

  const redraw = async (fresh) => {
    if (fresh) {
      const again = await loadFinance(WANT, true);
      Object.assign(got, again);
      items = receiptIndex(got);
      books = booksFrom(got.receipt_book);
      usingDefault = !books.length;
      if (usingDefault) books = DEFAULT_BOOKS.map((b) => Object.assign({}, b));
    }
    paint();
  };

  const bookOf = (serial) => { const n = Number(serial); return books.find((b) => n >= b.start && n <= b.end) || null; };
  const purposes = () => { const seen = []; books.forEach((b) => { if (seen.indexOf(b.purpose) === -1) seen.push(b.purpose); }); return seen; };

  const rowOf = (it) => {
    const tr = el('tr', it.void ? 'void' : '');
    tr.id = 'rcp-' + it.serial;
    const first = it.lines[0] || {};
    const amount = it.lines.reduce((t, l) => t + (l.amount || 0), 0);
    tr.append(el('td', 'mono', it.serial));
    tr.append(el('td', 'mono', it.void ? it.void.on || '' : first.date || ''));
    tr.append(el('td', '', it.void && !it.lines.length ? '' : first.payer || ''));
    tr.append(el('td', 'num mono', it.lines.length ? nt(amount) : ''));
    const what = el('td', 'wrap-ok');
    if (it.void) {
      what.append(el('span', 'tag alert', '作廢'), el('span', '', ' ' + (it.void.reason || '') + (it.void.reissued ? '　重開 ' + padSerial(it.void.reissued) : '')));
    } else {
      what.textContent = it.lines.map((l) => l.summary).filter(Boolean).join('；') || (first.source || '');
      if (it.lines.length > 1) what.append(el('span', 'chip', it.lines.length + ' 列'));
    }
    tr.append(what);
    tr.style.cursor = 'pointer';
    tr.title = it.void ? '作廢：' + (it.void.reason || '') + (it.void.stub ? '｜收執聯' + it.void.stub : '') : (first.source || '') + (first.payer ? '｜' + first.payer : '');
    tr.addEventListener('click', () => {
      if (it.void) return openById('receipt_void', it.void.id);
      if (first.journalId) return openById('journal', first.journalId);
      if (it.orderId) return openById('order', it.orderId);
    });
    return tr;
  };

  // 一本用到哪：最大已用號碼、剩幾張、缺號（最小到最大已用號碼之間，沒開也沒作廢的）
  const bookStat = (b) => {
    const used = Object.keys(items).map(Number).filter((n) => n >= b.start && n <= b.end);
    const stat = { used: used.length, top: used.length ? Math.max.apply(null, used) : 0, gaps: [] };
    stat.left = isFinite(b.end) ? (stat.top ? b.end - stat.top : b.end - b.start + 1) : null;
    if (used.length) { const low = Math.min.apply(null, used); for (let n = low; n <= stat.top; n++) if (!items[fmt6(n)]) stat.gaps.push(fmt6(n)); }
    return stat;
  };

  const column = (purpose, list) => {
    const mine = books.filter((b) => b.purpose === purpose);
    const col = el('div', 'rcol');
    const h = el('div', 'rh');
    const issued = list.filter((x) => !x.void).length;
    const voided = list.filter((x) => x.void).length;
    h.append(el('b', '', purpose));
    const gaps = [];
    mine.forEach((b) => {
      const st = bookStat(b);
      gaps.push.apply(gaps, st.gaps);
      const line = el('small', 'rbook');
      const range = el('span', 'mono', bookRangeText(b));
      line.append(range);
      let text;
      if (!st.used) text = isFinite(b.end) ? '全新，' + (b.end - b.start + 1) + ' 張' : '還沒用';
      else if (st.left === 0) text = '開到 ' + fmt6(st.top) + '，用完了';
      else text = '開到 ' + fmt6(st.top) + (st.left != null ? '，剩 ' + st.left + ' 張' : '');
      line.append(el('span', '', '　' + text + (b.holder ? '　' + b.holder : '')));
      if (b.id) { line.style.cursor = 'pointer'; line.title = '點一下看或改這一本'; line.addEventListener('click', () => openById('receipt_book', b.id)); }
      h.append(line);
    });
    const stat = el('div', 'rstat');
    stat.append(el('span', 'tag plain', '已開 ' + issued + ' 張'));
    if (voided) stat.append(el('span', 'tag alert', '作廢 ' + voided));
    if (gaps.length) {
      const g = el('span', 'tag warn', '缺號 ' + gaps.length);
      g.title = gaps.join('、');
      g.style.cursor = 'help';
      stat.append(g);
    }
    h.append(stat);
    col.append(h);
    if (gaps.length) {
      const gl = el('p', 'rgap');
      gl.append(el('span', '', '缺號：'), el('span', 'mono', gaps.slice(0, 12).join('、') + (gaps.length > 12 ? ' …共 ' + gaps.length + ' 個' : '')));
      gl.title = '這些號碼既沒有開出也沒有登錄作廢。真的作廢了就按「登錄作廢收據」。';
      col.append(gl);
    }
    if (!list.length) { col.append(el('p', 'empty', '還沒有這種用途的收據')); return col; }
    const tw = el('div', 'tw');
    const t = el('table');
    t.append(headerRow(['序號', '日期', '付款人', '金額', '內容']));
    const tb = el('tbody');
    list.slice().sort((a, b) => (a.serial < b.serial ? 1 : -1)).forEach((it) => tb.append(rowOf(it)));
    t.append(tb);
    tw.append(t);
    col.append(tw);
    return col;
  };

  const paint = () => {
    body.replaceChildren();
    if (usingDefault) {
      const p = el('p', 'hint');
      p.append(icon('info'), el('span', '', '還沒登錄任何收據本，目前用預設號段分欄。'));
      if (bookObj) {
        const b = el('button', 'btn quiet');
        b.type = 'button';
        b.textContent = '把預設號段存成收據本';
        b.addEventListener('click', async () => {
          b.disabled = true;
          for (const d of DEFAULT_BOOKS) {
            const r = await db('save', { object: 'receipt_book', id: '', data: { start: fmt6(d.start), end: isFinite(d.end) ? fmt6(d.end) : '', purpose: d.purpose } });
            if (!r.ok) { alert('沒有存成功：' + (r.message || r.error)); b.disabled = false; return; }
          }
          dropRowsCache('receipt_book');
          await redraw(true);
        });
        p.append(b);
      } else {
        p.append(el('span', '', '（要先到系統工具按「更新設定庫」，才有「收據本」可以登錄。）'));
      }
      body.append(p);
    }
    const all = Object.keys(items).map((s) => items[s]);
    const cols = el('div', 'rcols');
    const ps = purposes();
    cols.style.gridTemplateColumns = 'repeat(' + Math.min(3, Math.max(1, ps.length)) + ',minmax(0,1fr))';
    ps.forEach((p) => cols.append(column(p, all.filter((it) => (bookOf(it.serial) || {}).purpose === p))));
    body.append(cols);
    const other = all.filter((it) => !bookOf(it.serial));
    if (other.length) {
      const o = el('div', 'rcol wide');
      const h = el('div', 'rh');
      h.append(el('b', '', '不在任何收據本號段裡的'), el('small', '', other.length + ' 張：可能是號碼打錯，點進去改；或是那一本還沒登錄，按「收據本」補'));
      o.append(h);
      const tw = el('div', 'tw');
      const t = el('table');
      t.append(headerRow(['序號', '日期', '付款人', '金額', '內容']));
      const tb = el('tbody');
      other.sort((a, b) => (a.serial < b.serial ? 1 : -1)).forEach((it) => tb.append(rowOf(it)));
      t.append(tb);
      tw.append(t);
      o.append(tw);
      body.append(o);
    }
  };
  paint();

  // 查號碼：說明這個號碼的狀態，並把那一列捲出來
  const lookup = () => {
    const s = serialIn(q.value) || padSerial(q.value);
    qr.hidden = false;
    qr.replaceChildren();
    document.querySelectorAll('.rcp tr.hit').forEach((x) => x.classList.remove('hit'));
    if (!s) { qr.append(el('span', 'err', '請輸入 1～6 位數字的收據編號。')); return; }
    const it = items[s];
    const book = bookOf(s);
    const where = book ? '（' + book.purpose + '）' : '（不在任何收據本號段裡）';
    if (!it) {
      qr.append(el('span', 'tag warn', '沒有紀錄'), el('span', '', ' ' + s + ' ' + where + '：沒有開出、也沒有登錄作廢。'));
      const a = el('button', 'btn quiet');
      a.type = 'button';
      a.textContent = '登錄這一號';
      a.addEventListener('click', () => receiptForm(s));
      const v = el('button', 'btn quiet');
      v.type = 'button';
      v.textContent = '登錄為作廢';
      v.addEventListener('click', () => voidForm(s));
      qr.append(a, v);
      return;
    }
    const first = it.lines[0] || {};
    if (it.void) qr.append(el('span', 'tag alert', '作廢'), el('span', '', ' ' + s + ' ' + where + '：' + (it.void.on || '') + ' ' + (it.void.reason || '') + (it.void.reissued ? '，重開 ' + padSerial(it.void.reissued) : '') + (it.void.stub ? '，收執聯' + it.void.stub : '')));
    else qr.append(el('span', 'tag ok', '已開立'), el('span', '', ' ' + s + ' ' + where + '：' + (first.date || '') + ' ' + (first.payer || '') + ' ' + nt(it.lines.reduce((t, l) => t + l.amount, 0)) + ' 元，' + (it.lines.map((l) => l.summary).filter(Boolean).join('；') || first.source || '')));
    const row = document.getElementById('rcp-' + s);
    if (row) { row.classList.add('hit'); row.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  };
  qb.addEventListener('click', lookup);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') lookup(); });

  // ── 登錄收據：把序號掛到日記帳裡已有的收入，或新記一筆 ──
  const style = 'font:inherit;font-size:13.5px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--sub);color:var(--ink);width:100%';
  const fld = (label, node, help) => {
    const w = el('div', 'fld');
    w.append(el('label', '', label), node);
    if (help) { const t = el('small', '', help); t.style.cssText = 'color:var(--muted);font-size:12px'; w.append(t); }
    return w;
  };
  const show = (d) => { d.scrim.classList.add('on'); d.drawer.classList.add('on'); d.body.scrollTop = 0; };

  async function receiptForm(preset) {
    const d = ensureDrawer();
    d.title.replaceChildren(el('span', '', '登錄收據'));
    d.body.replaceChildren();
    d.body.append(hint('先填收據序號，再選這張收據對應日記帳裡哪一筆收入；日記帳裡沒有的（例如現場收的捐款）就選「新的一筆」。'));
    const serial = el('input');
    serial.style.cssText = style;
    serial.inputMode = 'numeric';
    serial.placeholder = '例：143（會自動補成 000143）';
    serial.value = preset || '';
    const sNote = el('small', '');
    sNote.style.cssText = 'color:var(--muted);font-size:12px;min-height:1.2em';
    const checkSerial = () => {
      const s = serialIn(serial.value);
      if (!s) { sNote.textContent = ''; sNote.style.color = ''; return; }
      const b = bookOf(s);
      const it = items[s];
      sNote.style.color = it ? 'var(--alert)' : '';
      sNote.textContent = s + (b ? '　' + b.purpose : '　不在任何收據本號段裡') + (it ? (it.void ? '　這個號碼已登錄作廢' : '　這個號碼已經開過了') : '');
    };
    serial.addEventListener('input', checkSerial);
    const sw = fld('收據序號', serial);
    sw.append(sNote);
    d.body.append(sw);

    const mode = el('select');
    mode.style.cssText = style;
    [['link', '對應日記帳裡已有的收入'], ['new', '新的一筆收入（日記帳裡沒有）']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; mode.append(o); });
    d.body.append(fld('這張收據是', mode));

    // 已有的收入：還沒掛收據號碼的，近的在前
    const linkBox = el('div');
    const filter = el('input');
    filter.style.cssText = style;
    filter.placeholder = '打姓名、摘要或金額縮小範圍';
    const pick = el('select');
    pick.style.cssText = style;
    pick.size = 8;
    const candidates = (got.journal || [])
      .filter((r) => Number((r.data || {}).income) > 0 && !padSerial((r.data || {}).voucher) && !serialIn((r.data || {}).no))
      .sort((a, b) => String((b.data || {}).date || '').localeCompare(String((a.data || {}).date || '')));
    const fillPick = () => {
      const w = filter.value.trim().toLowerCase();
      pick.replaceChildren();
      candidates.filter((r) => { const x = r.data || {}; return !w || [x.date, x.summary, x.target, x.source, String(x.income)].join(' ').toLowerCase().indexOf(w) !== -1; })
        .slice(0, 80).forEach((r) => {
          const x = r.data || {};
          const o = el('option', '', String(x.date || '').slice(0, 10) + '　' + (x.summary || '') + '　' + (x.target || '') + '　' + nt(x.income) + ' 元　［' + (x.source || '') + '］');
          o.value = r.id;
          pick.append(o);
        });
      if (!pick.options.length) { const o = el('option', '', candidates.length ? '（沒有符合的）' : '（日記帳裡的收入都已經有收據號碼了）'); o.value = ''; pick.append(o); }
    };
    filter.addEventListener('input', fillPick);
    fillPick();
    linkBox.append(fld('對應哪一筆收入', filter), pick);
    d.body.append(linkBox);

    // 新的一筆
    const newBox = el('div');
    newBox.hidden = true;
    const accounts = ((await loadFinance(['account'])).account || []).map((r) => r.data || {}).filter((a) => /^4/.test(String(a.code || '').trim())).sort((a, b) => String(a.code).localeCompare(String(b.code)));
    const date = el('input'); date.type = 'date'; date.style.cssText = style; date.value = today10();
    const payer = el('input'); payer.style.cssText = style; payer.placeholder = '收據抬頭';
    const amount = el('input'); amount.type = 'number'; amount.min = '0'; amount.style.cssText = style;
    const code = el('select'); code.style.cssText = style;
    accounts.forEach((a) => { const o = el('option', '', a.code + '　' + (a.name || '')); o.value = a.code; code.append(o); });
    if (!accounts.length) { const o = el('option', '', '（讀不到科目表）'); o.value = ''; code.append(o); }
    const method = el('select'); method.style.cssText = style;
    ['現金', '銀行', '其他'].forEach((m) => { const o = el('option', '', m); o.value = m; method.append(o); });
    const summary = el('input'); summary.style.cssText = style; summary.placeholder = '帳上會看到的那一句，例：捐款';
    const note = el('input'); note.style.cssText = style;
    newBox.append(fld('收款日期', date), fld('付款人', payer), fld('金額', amount), fld('會計科目', code, '4 開頭是收入科目'), fld('付款方式', method), fld('摘要', summary), fld('備註', note));
    d.body.append(newBox);
    mode.addEventListener('change', () => { linkBox.hidden = mode.value !== 'link'; newBox.hidden = mode.value !== 'new'; });

    const msg = el('p', 'err');
    msg.hidden = true;
    const bar = el('div');
    bar.style.cssText = 'display:flex;gap:8px;margin-top:6px';
    const save = el('button', 'btn pri');
    save.type = 'button';
    save.append(icon('check'), el('span', '', '儲存'));
    const cancel = el('button', 'btn quiet');
    cancel.type = 'button';
    cancel.textContent = '取消';
    cancel.addEventListener('click', d.hide);
    bar.append(save, cancel);
    d.body.append(msg, bar);
    show(d);
    checkSerial();

    save.addEventListener('click', async () => {
      const fail = (t) => { msg.textContent = t; msg.hidden = false; save.disabled = false; };
      save.disabled = true;
      msg.hidden = true;
      const s = serialIn(serial.value);
      if (!s) return fail('收據序號要填 1～6 位數字。');
      if (items[s]) return fail(items[s].void ? '這個號碼已經登錄作廢，不能再開。' : '這個號碼已經開過了（' + ((items[s].lines[0] || {}).summary || '') + '）。');
      let r;
      if (mode.value === 'link') {
        if (!pick.value) return fail('請選一筆收入。');
        r = await db('save', { object: 'journal', id: pick.value, data: { voucher: s } });
      } else {
        const amt = Math.round(Number(amount.value) || 0);
        if (!date.value) return fail('要填收款日期。');
        if (!(amt > 0)) return fail('金額要大於 0。');
        if (!code.value) return fail('要挑一個會計科目。');
        r = await db('save', { object: 'journal', id: '', data: {
          date: date.value, source: '收據登錄', no: '收據 ' + s, voucher: s,
          summary: summary.value.trim() || ('收據 ' + s + (payer.value.trim() ? ' ' + payer.value.trim() : '')),
          code: code.value, income: amt, expense: '', target: payer.value.trim(), method: method.value, note: note.value.trim(),
        } });
      }
      save.disabled = false;
      if (!r.ok) return fail('沒有存成功：' + (r.message || r.error));
      dropRowsCache('journal');
      d.hide();
      await redraw(true);
      q.value = s;
      lookup();
    });
  }

  // ── 登錄作廢收據 ──
  function voidForm(preset) {
    if (!voidObj) return alert('設定庫裡還沒有「作廢收據」：請先到系統工具按「更新設定庫」。');
    const d = ensureDrawer();
    d.title.replaceChildren(el('span', '', '登錄作廢收據'));
    d.body.replaceChildren();
    const f = (key) => voidObj.fields.find((x) => x.key === key) || {};
    const serial = el('input'); serial.style.cssText = style; serial.inputMode = 'numeric'; serial.placeholder = '例：143'; serial.value = preset || '';
    const on = el('input'); on.type = 'date'; on.style.cssText = style; on.value = today10();
    const reason = el('input'); reason.style.cssText = style; reason.placeholder = '例：金額寫錯、重複開立、付款人取消';
    const reissued = el('input'); reissued.style.cssText = style; reissued.inputMode = 'numeric'; reissued.placeholder = '有補開新收據才填';
    const stub = el('select'); stub.style.cssText = style;
    [''].concat((f('stub_back').options && f('stub_back').options.items) || ['已收回', '未收回', '未交付']).forEach((v) => { const o = el('option', '', v || '（未填）'); o.value = v; stub.append(o); });
    const note = el('textarea'); note.style.cssText = style; note.rows = 3;
    d.body.append(fld('收據序號', serial, '打 143 就好，會自動補成 000143'), fld('作廢日期', on), fld('原因', reason), fld('重開序號', reissued), fld('收執聯是否收回', stub), fld('備註', note));
    const msg = el('p', 'err');
    msg.hidden = true;
    const bar = el('div');
    bar.style.cssText = 'display:flex;gap:8px;margin-top:6px';
    const save = el('button', 'btn pri');
    save.type = 'button';
    save.append(icon('check'), el('span', '', '儲存'));
    const cancel = el('button', 'btn quiet');
    cancel.type = 'button';
    cancel.textContent = '取消';
    cancel.addEventListener('click', d.hide);
    const all = el('button', 'btn quiet');
    all.type = 'button';
    all.textContent = '看全部作廢紀錄';
    all.addEventListener('click', () => { d.hide(); go('o:receipt_void'); });
    bar.append(save, cancel, all);
    d.body.append(msg, bar);
    show(d);
    save.addEventListener('click', async () => {
      const fail = (t) => { msg.textContent = t; msg.hidden = false; save.disabled = false; };
      save.disabled = true;
      msg.hidden = true;
      const s = serialIn(serial.value);
      if (!s) return fail('收據序號要填 1～6 位數字。');
      if (items[s] && items[s].void) return fail('這個號碼已經登錄過作廢了。');
      if (!reason.value.trim()) return fail('要填原因。');
      const r = await db('save', { object: 'receipt_void', id: '', data: {
        serial: s, voided_on: on.value, reason: reason.value.trim(), reissued: serialIn(reissued.value) || reissued.value.trim(), stub_back: stub.value, note: note.value.trim(),
      } });
      save.disabled = false;
      if (!r.ok) return fail('沒有存成功：' + (r.message || r.error));
      dropRowsCache('receipt_void');
      d.hide();
      await redraw(true);
      q.value = s;
      lookup();
    });
  }

  btnNew.addEventListener('click', () => receiptForm(''));
  btnVoid.addEventListener('click', () => voidForm(''));
}

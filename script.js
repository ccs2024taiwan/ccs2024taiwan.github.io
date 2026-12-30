// 官網已搬到 Cloudflare：舊的 GitHub Pages 網址自動轉過去（保留頁面、參數與錨點）
if (location.hostname === 'ccs2024taiwan.github.io') location.replace('https://ccs.ccs2024taiwan.workers.dev' + location.pathname + location.search + location.hash);
// 後端（Google Apps Script 網頁應用程式）網址。留空 = 示範模式，不會真的驗證或送出資料。
const API_URL = 'https://script.google.com/macros/s/AKfycbxigcc2shJfw4vbTUrbdPv-qwj6EWj-BWc076FtN6YJxhhx78l6lcJ7yMKwaXWet1NbXA/exec';

// 示範模式用的假資料，接上後端後不會用到。
const DEMO_MEMBER = { id: 'B00000', phone: '0912345678', name: '示範會員' };
const DEMO_VENDORS = [
  { name: '示範電梯保養公司', services: '電梯', area: '台中市', contact: '04-0000-0000', paid: '需付費', households: '320', fee: '每台每月 3,500 元', rating: 5, reasons: '服務、技術', note: '叫修 30 分鐘內到場。（示範資料）' },
  { name: '示範清潔公司', services: '清潔、洗水塔', area: '台中市', contact: '', paid: '需付費', households: '150', fee: '每月 4.2 萬（2 人）', rating: 4, reasons: '價格、品質', note: '（示範資料）' },
  { name: '示範機電行', services: '機電、消防', area: '新北市', contact: '', paid: '需付費', households: '500', fee: '年約 36 萬', rating: 2, reasons: '誠信', note: '報價與實際請款落差大，建議合約寫清楚。（示範資料）' },
];
const DEMO_SERVICES = {
  membership: { type: '個人會員', status: '續會', since: '2024-01-01', until: '2026-12-31', daysLeft: 103, nextPayment: '2027-01-01',
    dues: { year: 116, pending: false, plans: [{ key: 'annual', label: '116 年度常年會費', amount: 500 }], bank: { name: '第一銀行 北屯分行', code: '007', account: '40510062331', holder: '全國公寓大廈管理委員聯誼會' } } },
  vendors: DEMO_VENDORS,
  equipment: {
    assets: [
      { name: '萬聖節集章印章', quantity: '1 組 45 顆', place: '秘書處', note: '含印台；示範資料' },
      { name: '關東旗與旗座', quantity: '6 組', place: '秘書處', note: '示範資料' },
    ],
    shared: [{ name: '聖誕樹 180cm', quantity: '2 棵', place: '臺中市北屯區', note: '含燈飾；示範資料', owner: '示範社區' }],
  },
  links: [{ label: '會員 LINE 社群（示範連結）', url: 'https://example.org/' }],
};

const DEMO_VOLUNTEER = {
  name: '示範志工',
  phone: '0912345678',
  view: {
    volunteer: { name: '示範志工', joined: '2025-11-30' },
    level: { name: '正式志工', rank: 2, of: 4, months: 9, next: { name: '金牌志工', needMonths: 3, needPoints: 28 } },
    stats: { tasks: 2, attended: 3, hours: 9.5, points: 12, last: '2026-05-17' },
    history: [
      { date: '2026-05-17', task: '管委會交流日', role: '報到', hours: 4, presence: '出席' },
      { date: '2026-03-29', task: '會員講座', role: '場佈', hours: 3, presence: '出席' },
    ],
    tasks: [
      { name: '管委會交流日', type: '活動', start: '2026-11-29', end: '', lead: '示範召集人', description: '年度大型委員交流活動，需要報到、場佈、攝影、主持等人力。', needed: '8', requirement: '當天全程可到', reward: '積分 3 點＋志工津貼', joined: 3, mine: '通過' },
      { name: '北屯鬧起來萬聖節', type: '活動', start: '2026-10-25', end: '', lead: '', description: '跨社區聯辦，需要集章點關主與遊行隨隊。', needed: '12', requirement: '', reward: '積分 2 點', joined: 5, mine: '待審核' },
      { name: '會員講座文宣製作', type: '文書', start: '', end: '', lead: '', description: '每場講座的宣傳圖卡與活動後貼文。', needed: '2', requirement: '會用 Canva 或繪圖軟體', reward: '積分 1 點／件', joined: 0, mine: '' },
    ],
    reminders: [{ task: '管委會交流日', title: '場佈物品清點', owner: '示範召集人', due: '2026-11-22', days: 5, mine: false }],
    equipment: [
      { name: '投影機', quantity: 1, place: '秘書處', note: '含 HDMI 線' },
      { name: '關東旗與旗座', quantity: 6, place: '秘書處', note: '' },
      { name: '延長線', quantity: 4, place: '秘書處', note: '' },
    ],
    receiptAddress: '（示範模式：登入正式系統後會顯示郵寄地址）',
  },
};

const DEMO_EQUIPMENT = {
  mine: [{ rowNumber: 1, applicationId: 'L000001', item: '投影機', quantity: 1, status: '已核准', borrower: '示範志工', borrowerRole: '志工', purpose: '示範活動', pickup: '2026-11-01', due: '2026-11-05', holder: '示範保管人', returnMethod: '', recipient: '', overdueDays: 0, actions: ['cancel', 'pickedUp'] }],
  keeping: [],
  managing: null,
  isManager: false,
  canKeep: true,
  catalog: [{ name: '投影機', quantity: 1, place: '示範保管人' }, { name: '帳篷', quantity: 2, place: '示範保管人' }],
  recipients: ['示範保管人'],
};

const ERROR_MESSAGES = {
  invalid_credentials: '會員編號或手機末三碼不符，請再確認一次。',
  locked: '錯誤次數過多，帳號已暫時鎖定。請稍後再試，或加 LINE「寓委聯小幫手」由專人協助。',
  nothing_selected: '請至少勾選一個任務。',
  unauthorized: '登入已過期，請重新登入。',
  network: '連線失敗，請檢查網路後再試一次。',
  missing_fields: '還有必填欄位沒有填寫，請檢查標示 * 的欄位。',
  invalid_phone: '行動電話格式不正確，請輸入 09 開頭的 10 碼號碼。',
  invalid_email: '電子信箱格式不正確。',
  invalid_city: '請選擇社區所在縣市。',
  missing_consent: '請勾選同意事項。',
  duplicate_claim: '已經有一張同任務、同金額、同消費日期的請款單了，不用重送。如果真的是另一張收據，請洽秘書長。',
  topic_not_found: '找不到這個主題，請重新整理頁面。',
  too_fast: '留言太頻繁了，請稍等一分鐘再送。',
  pay_unavailable: '線上付款暫時無法使用，請改選銀行轉帳。',
  sold_out: '這本書目前已售完，補印後會在官網公告。',
  stock_short: '庫存不夠這個數量，請減少本數，或洽 LINE「寓委聯小幫手」。',
  no_session_selected: '請至少勾選一個要報名的環節。',
  event_closed: '這場活動已經截止報名，或內容有更新，請重新整理頁面。',
  member_only: '你勾選的環節只開放會員或志工報名。會員請填會員編號，並使用入會時登記的手機。',
  member_mismatch: '會員編號和手機對不起來。請確認會員編號，並使用入會時登記的手機；需要協助請洽 LINE「寓委聯小幫手」。',
  already_signed_up: '這支手機已經報名過這個環節了。要更改請洽 LINE「寓委聯小幫手」。',
  member_no_email: '你的會員資料裡沒有可用的信箱，請在下方填一個信箱，確認信才寄得到。',
  signup_not_found: '找不到待繳費的報名。請確認報名編號與報名時填的手機。',
  already_paid: '這筆報名已經付過款了，不用再付。',
  invalid_last5: '請輸入匯款帳號的後五碼（5 個數字）。',
  dues_not_open: '目前不是繳費期間，或你的會費已經入帳了。',
  dues_already_reported: '你已經回報過了，秘書處對帳後會通知你。',
  shared_not_ready: '共享資料整理中，請洽 LINE「寓委聯小幫手」。',
  not_found: '找不到這個檔案，可能已經被移除了。請重新整理後再試。',
  file_too_large: '這個檔案太大，無法直接下載。請洽 LINE「寓委聯小幫手」索取。',
  download_failed: '下載失敗，請稍後再試，或洽 LINE「寓委聯小幫手」。',
  missing_goals: '「你想要獲得的是」請至少選一項，或填寫「其他」。',
  already_volunteer: '你已經在志工名單裡了，請直接到志工專區登入；登入不了請加 LINE「寓委聯小幫手」。',
  missing_purpose: '「加入本會的主要目的」請至少選一項，或填寫「其他」。',
  missing_signature: '請在簽名框內簽名。',
  invalid_upload: '圖檔格式不支援，請使用 JPG 或 PNG。',
  upload_too_large: '圖檔太大，請換一張較小的圖片。',
  invalid_quantity: '數量超過上限：郵局與 7-11 寄送每張訂單最多 20 本。需要更多請分開下單、改選面交，或加 LINE「寓委聯小幫手」洽詢。',
  invalid_payment: '這個付款方式目前無法使用，請改選其他方式。',
  volunteer_not_verified: '志工綽號或手機末三碼不符，請確認後再試；如果你不是本會志工，請取消勾選。',
  member_not_verified: '會員編號與手機末三碼對不起來，無法套用會員價。請確認後再試，或改選「一般訂購」。',
  invalid_last5: '帳號後五碼請填 5 個數字。',
  order_not_found: '找不到這筆訂單，請確認訂單編號與下單時填的手機。',
  item_not_found: '找不到這個品項，請重新整理頁面後再選一次。',
  forum_name_length: '顯示名稱要 2～10 個字。',
  forum_name_reserved: '這個名稱含有保留字（秘書長、理事長、寓委聯、匿名…），請換一個。',
  forum_name_taken: '這個名稱已經有人在用，或跟其他會員的姓名一樣，請換一個。',
  booking_conflict: '那個時段已經有人預約了，請換一個時間（頁面上有列出已被預約的時段）。',
  booking_too_long: '線上會議室一次最長 4 小時，請縮短時間或分兩次預約。',
  booking_invalid: '預約的日期或時間不完整，或結束時間沒有在開始時間之後。',
  booking_host_invalid: '主持人 Google 帳號的格式不對，請填完整的 Email（例：name@gmail.com），或留空。',
  member_restricted_item: '這個品項目前只開放志工借用，會員還不能借。',
  suspended: '你的會籍目前停權中（到期未繳會費）。到「續會繳費」補繳本年度會費後會立即恢復，其他服務先暫停。',
  forbidden: '你目前沒有權限做這個動作，請重新整理頁面確認狀態。',
  archive_not_ready: '活動建檔的雲端硬碟資料夾還沒設定，請洽秘書處（試算表「設定」的〈活動建檔資料夾 ID〉）。',
  archive_locked: '這份建檔已送交，不能再修改；需要修改請洽秘書處退回。',
  archive_too_many_featured: '精選照片最多 20 張，請先取消其他張。',
  invalid_name: '姓名看起來不完整（含注音或沒有文字），請確認輸入法有選字後再送出。',
};
// 認得的錯誤就講人話；不認得的（例如系統出錯）要把代號顯示出來，秘書處才知道要問什麼
const errorMessage = (code) => ERROR_MESSAGES[code] ||
  '系統出了點狀況，這一筆沒有送出去。秘書處已經收到通知，也可以加 LINE「寓委聯小幫手」直接找我們。' +
  '（代碼：' + String(code || '沒有代碼') + '）';

// Apps Script 不支援 CORS 預檢，所以用 text/plain 送 JSON。
const callApi = async (payload) => {
  try {
    const response = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });
    return await response.json();
  } catch {
    return { ok: false, error: 'network' };
  }
};

const demoApi = async (payload) => {
  if (payload.action === 'login') {
    const ok =
      payload.memberId.trim().toUpperCase() === DEMO_MEMBER.id &&
      payload.phone.replace(/\D/g, '').slice(-3) === DEMO_MEMBER.phone.slice(-3);
    return ok
      ? { ok: true, token: 'demo', member: { id: DEMO_MEMBER.id, name: DEMO_MEMBER.name }, ...DEMO_SERVICES }
      : { ok: false, error: 'invalid_credentials' };
  }
  if (payload.action === 'volunteerLogin') {
    const ok = payload.name.trim() === DEMO_VOLUNTEER.name && payload.phone.replace(/\D/g, '').slice(-3) === DEMO_VOLUNTEER.phone.slice(-3);
    return ok ? { ok: true, token: 'demo-volunteer', ...DEMO_VOLUNTEER.view } : { ok: false, error: 'invalid_credentials' };
  }
  if (payload.action === 'volunteerHome' || payload.action === 'volunteerSubmit') return { ok: true, ...DEMO_VOLUNTEER.view };
  if (payload.action === 'orderConfig') return { ok: false };
  if (payload.action === 'order') {
    const f = payload.fields;
    if (f.buyer === 'member' && !(f.memberId.trim().toUpperCase() === DEMO_MEMBER.id && f.memberPhone.replace(/\D/g, '').slice(-3) === DEMO_MEMBER.phone.slice(-3))) return { ok: false, error: 'member_not_verified' };
    const unit = f.product === 'v1' ? (f.buyer === 'member' ? 90 : 170) : f.buyer === 'member' ? 100 : 180;
    const fee = { post: 50, cvs: 60, meet: 0 }[f.shipping] ?? 50;
    return { ok: true, orderId: 'B000000001', total: unit * Number(f.quantity) + fee, bank: { name: '（示範模式）', account: '000-000-000000' } };
  }
  if (payload.action === 'vendors') return { ok: true, ...DEMO_SERVICES };
  if (payload.action === 'forum' || payload.action === 'forumReply') {
    return { ok: true, topics: [
      { id: 'demo1', title: '（示範）機車位該不該收費？各社區怎麼定價', category: '停車管理', date: '2024/10', question: '一個 200 戶的社區想開始對機車位收費，想知道各社區怎麼定價、收來的錢怎麼用。', views: ['多數社區每月 50～100 元，用來支付車位地坪與照明維護。', '也有社區不收費，但要求登記車牌，方便管理。', '有委員提醒：收費前先盤點車位數，避免供不應求。'], takeaway: '沒有標準答案；多數人建議先做車位盤點，再依維護成本訂價，並經區權會決議。', caveat: '', quote: '一位主委說：「收費不是為了賺錢，是讓車位有人管。」', replies: [{ name: '示範會員', text: '我們社區每月 60 元，收來專款專用在車位照明。', when: '2026/9/20' }].concat(payload.action === 'forumReply' ? [{ name: '示範會員', text: payload.text, when: '剛剛' }] : []) },
      { id: 'demo2', title: '（示範）物業公司要換，交接期要注意什麼', category: '物業管理', date: '2023/12', question: '社區決定更換物業公司，新舊交接期該注意哪些事，才不會出現空窗。', views: ['把鑰匙、監視器帳號、門禁資料列清單逐項點交。', '舊物業的最後一個月要求留下完整的收支明細。', '新物業進場前先做一次設備巡檢，缺失拍照存證。'], takeaway: '交接要有書面清單、雙方簽名，管委會派人全程在場。', caveat: '', quote: '', replies: [] },
    ] };
  }
  if (payload.action === 'events') {
    return { ok: true, bank: DEMO_SERVICES.membership.dues.bank, events: [{
      id: 'demo1151115', title: '（示範）會員講座＋社區坐一坐', date: '2026-11-15', weekday: '日', place: '示範社區交誼廳', deadline: '2026-11-10',
      sessions: [
        { name: '09:30-11:30 會員講座：社區規約的理想與現實', time: '09:30-11:30', place: '示範社區交誼廳', speaker: '示範講師', note: '', memberFee: 0, nonMemberFee: 500, memberOnly: false, maxFriends: 1, capacity: 30, left: 12 },
        { name: '14:00-17:00 社區坐一坐', time: '14:00-17:00', place: '示範社區', speaker: '', note: '', memberFee: 0, nonMemberFee: 0, memberOnly: true, maxFriends: 1, capacity: 20, left: 0 },
      ] }] };
  }
  if (payload.action === 'eventSignup') {
    const insider = Boolean(payload.fields.memberId);
    const rows = payload.fields.sessions.map((p) => ({ session: p.name, seats: 1 + p.friends, fee: insider ? Math.max(0, p.friends - 1) * 500 : /講座/.test(p.name) ? (1 + p.friends) * 500 : 0 }))
      .map((r) => ({ ...r, status: /坐一坐/.test(r.session) ? '候補' : r.fee ? '待繳費' : '報名成功' }));
    return { ok: true, id: 'E260921120000', identity: insider ? '會員' : '非會員', name: insider ? '示範會員' : payload.fields.name, email: insider ? 'de***@example.com' : '', rows, total: rows.filter((r) => r.status === '待繳費').reduce((n, r) => n + r.fee, 0) };
  }
  if (payload.action === 'eventReport') return { ok: true };
  if (payload.action === 'duesReport') return { ok: true, membership: { ...DEMO_SERVICES.membership, dues: { ...DEMO_SERVICES.membership.dues, pending: true } } };
  if (payload.action === 'sharedList') {
    return payload.folder
      ? { ok: true, root: 'root', path: [{ id: 'demo-folder', name: '公告參考' }], folders: [], files: [{ id: 'demo-2', name: '防火門公告（示範）.pdf', size: 1258291, mime: 'application/pdf' }] }
      : { ok: true, root: 'root', path: [], folders: [{ id: 'demo-folder', name: '公告參考' }], files: [{ id: 'demo-1', name: '社區規約簡報（示範）.pptx', size: 1468006, mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }, { id: 'demo-3', name: '垃圾分類（示範）.jpg', size: 314572, mime: 'image/jpeg' }] };
  }
  if (payload.action === 'sharedThumbs') return { ok: true, thumbs: {} };
  if (payload.action === 'sharedDownload') return { ok: true, name: '示範檔案.txt', mime: 'text/plain', data: btoa('This is a demo file.') };
  if (payload.action === 'members' || payload.action === 'honorRoll') return { ok: false };
  if (payload.action === 'equipmentHome' || payload.action === 'equipmentRequest' || payload.action === 'equipmentAction') return { ok: true, applicationId: 'L000001', ...DEMO_EQUIPMENT };
  return { ok: true };
};

const api = API_URL ? callApi : demoApi;

// ── 官網資料庫（Cloudflare D1）：公開資料改從這裡讀，快很多；讀不到就退回 Apps Script ──
// 寫入一律還是走 Apps Script，這裡只負責「讀」。
const DB_URL = location.hostname.endsWith('workers.dev') || location.hostname.endsWith('ccs2024taiwan.github.io') ? 'https://ccs.ccs2024taiwan.workers.dev' : '';
const dbQuery = async (object, { limit = 500, token = '' } = {}) => {
  if (!DB_URL) return null;
  try {
    const headers = { 'content-type': 'application/json' };
    if (token) headers.authorization = 'Bearer ' + token; // 登入過就帶著，D1 會依身分決定給多少
    const res = await fetch(DB_URL + '/api/list', { method: 'POST', headers, body: JSON.stringify({ object, limit }) });
    if (!res.ok) return null;
    const json = await res.json();
    return json.ok && Array.isArray(json.rows) ? json : null;
  } catch (err) {
    return null; // 連不上就當作沒有，由呼叫端退回 Apps Script
  }
};
const dbList = async (object, limit = 500) => {
  const json = await dbQuery(object, { limit });
  return json ? json.rows.map((r) => r.data) : null;
};

// ── 共用：年份與手機版選單 ──
const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');
const yearEl = document.getElementById('year');

if (yearEl) {
  yearEl.textContent = new Date().getFullYear();
}

if (toggle && nav) {
  toggle.addEventListener('click', () => {
    nav.classList.toggle('open');
  });

  nav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => nav.classList.remove('open'));
  });
}

// ── 會員登入 ──
// 送出後到後端回應前要等 2–5 秒：按鈕換成「送出中…」並轉圈，讓人知道有按到
function setBusy(button, busy) {
  if (!button) return;
  button.disabled = busy;
  button.classList.toggle('is-busy', busy);
  if (busy) {
    button.dataset.label = button.dataset.label || button.textContent;
    button.textContent = /登入/.test(button.dataset.label) ? '登入中，請稍候…' : '送出中，請稍候…';
  } else if (button.dataset.label) {
    button.textContent = button.dataset.label;
  }
}

const SESSION_KEY = 'memberSession';
const loginForm = document.getElementById('loginForm');
const loginSection = document.getElementById('loginSection');
const loginError = document.getElementById('loginError');
const dashboard = document.getElementById('memberDashboard');
const memberGreeting = document.getElementById('memberGreeting');
const logoutBtn = document.getElementById('logoutBtn');
const vendorResults = document.getElementById('vendorResults');
const vendorSearch = document.getElementById('vendorSearch');

const getSession = () => {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
};

const VENDOR_DISCLAIMER = '本資料為會員個人合作經驗分享，僅供會員訪價參考，非本會推薦或不推薦之名單；本會不對合作結果負責，請勿外流。';

const renderVendors = (vendors) => {
  if (!vendorResults) return;
  const line = (tag, text, className) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = text;
    return node;
  };
  vendorResults.replaceChildren(
    ...vendors.map((vendor) => {
      const item = document.createElement('div');
      item.className = 'vendor-item';
      const head = document.createElement('div');
      head.className = 'vendor-head';
      head.append(line('h3', vendor.name));
      if (vendor.rating) head.append(line('span', `${'★'.repeat(vendor.rating)}${'☆'.repeat(5 - vendor.rating)} ${vendor.rating} 分`, 'vendor-rating'));
      item.append(head);
      item.append(line('p', [vendor.services, vendor.area].filter(Boolean).join('｜')));
      const money = [vendor.paid, vendor.fee && `費用：${vendor.fee}`, vendor.households && `社區 ${vendor.households} 戶`].filter(Boolean).join('｜');
      if (money) item.append(line('p', money));
      const against = vendor.against || (vendor.rating && vendor.rating <= 2);
      if (vendor.against) head.append(line('span', '會員不推薦', 'vendor-against'));
      if (vendor.reasons) item.append(line('p', `${against ? '不推薦的原因' : '評分原因'}：${vendor.reasons}`, against ? 'warn' : ''));
      if (vendor.note) item.append(line('p', vendor.note));
      item.append(line('p', [`推薦人：${vendor.referrer || '未提供'}`, vendor.when && `推薦時間：${vendor.when}`].filter(Boolean).join('｜'), 'vendor-meta'));
      if (vendor.contact) item.append(line('span', `聯絡：${vendor.contact}`));
      // 免責聲明印在每一張卡上：截圖也帶得走，避免被當成本會的推薦或黑名單
      item.append(line('p', VENDOR_DISCLAIMER, 'vendor-disclaimer'));
      return item;
    })
  );
  if (vendorSearch) vendorSearch.value = '';
};

const showLoginError = (code) => {
  if (!loginError) return;
  loginError.textContent = errorMessage(code);
  loginError.hidden = false;
};

const renderServices = (data) => {
  const equipment = Array.isArray(data.equipment) ? { assets: [], shared: data.equipment } : data.equipment || {};
  [['assetList', 'assetEmpty', equipment.assets || []], ['equipmentList', 'equipmentEmpty', equipment.shared || []]].forEach(([listId, emptyId, items]) => {
    const list = document.getElementById(listId);
    if (!list) return;
    list.replaceChildren(
      ...items.map((item) => {
        const box = document.createElement('div');
        box.className = 'vendor-item';
        const name = document.createElement('h3');
        name.textContent = item.quantity ? `${item.name}（${item.quantity}）` : item.name;
        const place = document.createElement('p');
        place.textContent = [item.place && `存放地點：${item.place}`, item.owner && `提供：${item.owner}`].filter(Boolean).join('｜');
        const note = document.createElement('span');
        note.textContent = item.note;
        box.append(name, place, note);
        return box;
      })
    );
    document.getElementById(emptyId).hidden = items.length > 0;
  });
  const adminTile = document.getElementById('adminClaimTile'); // 秘書處管理員才看得到「秘書處請款」
  if (adminTile) adminTile.hidden = !data.admin;
  const links = document.getElementById('resourceLinks');
  if (links) {
    const entries = data.links || [];
    links.replaceChildren(
      ...entries.map((link) => {
        const li = document.createElement('li');
        const anchor = document.createElement('a');
        anchor.href = link.url;
        anchor.target = '_blank';
        anchor.rel = 'noopener';
        anchor.textContent = link.label;
        li.append(anchor);
        return li;
      })
    );
    document.getElementById('resourceEmpty').hidden = entries.length > 0;
  }
};

// 續會繳費：每年 11 月起（或會籍快到期時）出現在「我的會籍」下方
const renderDues = (dues) => {
  const card = document.getElementById('duesCard');
  if (!card) return;
  card.hidden = !dues;
  if (!dues) return;
  const money = (n) => `NT$ ${Number(n).toLocaleString('en-US')}`;
  document.getElementById('duesIntro').textContent = `${dues.plans[0].label} ${money(dues.plans[0].amount)}，${dues.online && dues.online.length ? '可以線上刷卡，或' : ''}匯款後在這裡回報後五碼就完成了。`;
  const online = document.getElementById('duesOnline');
  if (online) {
    online.hidden = !(dues.online && dues.online.length);
    const btn = document.getElementById('duesPayCard');
    btn.textContent = `線上付款（${(dues.online || ['信用卡']).join('、')}）`;
    if (!btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', async () => {
        const session = getSession();
        const errorBox = document.getElementById('duesError');
        errorBox.hidden = true;
        if (!session) return;
        setBusy(btn, true);
        const r = await api({ action: 'duesPay', token: session.token, plan: document.querySelector('[name="duesPlan"]:checked')?.value || '' });
        if (!r.ok) { setBusy(btn, false); errorBox.textContent = errorMessage(r.error); errorBox.hidden = false; return; }
        const form = document.createElement('form');
        form.method = 'POST';
        form.action = r.pay.url;
        Object.entries(r.pay.fields).forEach(([name, value]) => form.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value })));
        document.body.append(form);
        form.submit();
      });
    }
  }
  document.getElementById('duesPending').classList.toggle('visible', Boolean(dues.pending));
  document.getElementById('duesBody').hidden = Boolean(dues.pending);
  document.getElementById('duesBankName').textContent = `${dues.bank.name}（${dues.bank.code}）`;
  document.getElementById('duesAccount').textContent = dues.bank.account;
  document.getElementById('duesHolder').textContent = `戶名：${dues.bank.holder}`;
  const plans = document.getElementById('duesPlans');
  plans.hidden = dues.plans.length < 2;
  document.getElementById('duesPlanList').replaceChildren(...dues.plans.map((plan, i) => {
    const label = document.createElement('label');
    label.className = 'choice';
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'duesPlan', value: plan.key, checked: i === 0 });
    const text = document.createElement('span');
    text.textContent = plan.label;
    const small = document.createElement('small');
    small.textContent = money(plan.amount);
    text.append(small);
    label.append(input, text);
    return label;
  }));
};
document.getElementById('duesCopy')?.addEventListener('click', async (event) => {
  const account = document.getElementById('duesAccount').textContent;
  try { await navigator.clipboard.writeText(account); event.target.textContent = '已複製'; } catch { event.target.textContent = '請長按帳號複製'; }
  setTimeout(() => (event.target.textContent = '複製帳號'), 2500);
});
document.getElementById('duesForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const errorBox = document.getElementById('duesError');
  errorBox.hidden = true;
  const last5 = document.getElementById('duesLast5').value.replace(/\D/g, '');
  const show = (code) => { errorBox.textContent = errorMessage(code); errorBox.hidden = false; };
  if (last5.length !== 5) return show('invalid_last5');
  const button = event.target.querySelector('[type="submit"]');
  setBusy(button, true);
  const result = await api({
    action: 'duesReport', token: getSession()?.token, last5,
    plan: event.target.querySelector('[name="duesPlan"]:checked')?.value || 'annual',
    paidOn: document.getElementById('duesPaidOn').value, note: document.getElementById('duesNote').value,
  });
  setBusy(button, false);
  if (result.ok) return renderDues(result.membership?.dues);
  if (result.error === 'unauthorized') return logout('unauthorized');
  if (result.error === 'dues_already_reported') { document.getElementById('duesPending').classList.add('visible'); document.getElementById('duesBody').hidden = true; return; }
  show(result.error);
});

// 服務選單：點一項只顯示那一項，隨時可以回選單
const openService = (key) => {
  const menu = document.getElementById('serviceMenu');
  if (!menu) return;
  menu.hidden = Boolean(key);
  document.querySelectorAll('[data-panel]').forEach((panel) => (panel.hidden = panel.dataset.panel !== key));
  if (key) document.querySelector(`[data-panel="${key}"]`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
};
document.querySelectorAll('[data-service]').forEach((tile) => tile.addEventListener('click', () => openService(tile.dataset.service)));

// ── 會員共享資料下載：資料夾瀏覽、縮圖、點一下就下載 ──
const sharedBrowser = document.getElementById('sharedBrowser');
let sharedVisit = 0; // 換資料夾時，讓上一個資料夾還沒回來的縮圖請求作廢
const fileKind = (file) => {
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name) || [])[1] || '';
  if (/google-apps\.document/.test(file.mime)) return 'DOC';
  if (/google-apps\.spreadsheet/.test(file.mime)) return 'XLS';
  if (/google-apps\.presentation/.test(file.mime)) return 'PPT';
  return ext.toUpperCase().slice(0, 4) || 'FILE';
};
const fileSize = (bytes) => (!bytes ? '' : bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`);

const downloadShared = async (file, tile) => {
  if (tile.classList.contains('busy')) return;
  const status = document.getElementById('sharedStatus');
  tile.classList.add('busy');
  status.hidden = false;
  status.textContent = `正在下載「${file.name}」…檔案較大時需要十幾秒，請稍候。`;
  const result = await api({ action: 'sharedDownload', id: file.id, token: getSession()?.token });
  tile.classList.remove('busy');
  if (!result.ok) {
    if (result.error === 'unauthorized') return logout('unauthorized');
    status.textContent = errorMessage(result.error);
    return;
  }
  const bytes = Uint8Array.from(atob(result.data), (ch) => ch.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: result.mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = result.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  status.textContent = `「${result.name}」已下載。`;
};

const loadShared = async (folderId) => {
  if (!sharedBrowser) return;
  const visit = ++sharedVisit;
  const status = document.getElementById('sharedStatus');
  const pathBox = document.getElementById('sharedPath');
  const folderBox = document.getElementById('sharedFolders');
  const fileBox = document.getElementById('sharedFiles');
  status.hidden = false;
  status.textContent = '載入中…';
  const result = await api({ action: 'sharedList', folder: folderId || '', token: getSession()?.token });
  if (visit !== sharedVisit) return;
  if (!result.ok) {
    if (result.error === 'unauthorized') return logout('unauthorized');
    status.textContent = errorMessage(result.error);
    return;
  }
  const crumb = (label, id, current) => {
    const el = document.createElement(current ? 'span' : 'button');
    el.textContent = label;
    if (!current) { el.type = 'button'; el.addEventListener('click', () => loadShared(id)); }
    return el;
  };
  pathBox.replaceChildren(crumb('全部資料', '', !result.path.length), ...result.path.map((p, i) => crumb(p.name, p.id, i === result.path.length - 1)));
  folderBox.replaceChildren(...result.folders.map((folder) => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'shared-folder';
    tile.textContent = folder.name;
    tile.addEventListener('click', () => loadShared(folder.id));
    return tile;
  }));
  const tiles = {};
  fileBox.replaceChildren(...result.files.map((file) => {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = 'shared-file';
    tile.title = `下載 ${file.name}`;
    const thumb = document.createElement('span');
    thumb.className = 'shared-thumb';
    const kind = document.createElement('b');
    kind.textContent = fileKind(file);
    thumb.append(kind);
    const name = document.createElement('strong');
    name.textContent = file.name;
    const meta = document.createElement('small');
    meta.textContent = [fileSize(file.size), '點一下下載'].filter(Boolean).join('｜');
    tile.append(thumb, name, meta);
    tile.addEventListener('click', () => downloadShared(file, tile));
    tiles[file.id] = thumb;
    return tile;
  }));
  status.hidden = result.folders.length + result.files.length > 0;
  status.textContent = '這個資料夾目前沒有檔案。';

  const ids = result.files.map((file) => file.id);
  for (let i = 0; i < ids.length && visit === sharedVisit; i += 8) {
    const batch = await api({ action: 'sharedThumbs', ids: ids.slice(i, i + 8), token: getSession()?.token });
    if (visit !== sharedVisit || !batch.ok) return;
    Object.entries(batch.thumbs || {}).forEach(([id, data]) => {
      if (!data || !tiles[id]) return;
      const img = document.createElement('img');
      img.src = data;
      img.alt = '';
      tiles[id].prepend(img);
      tiles[id].classList.add('has-image');
    });
  }
};
document.querySelector('[data-service="resources"]')?.addEventListener('click', () => loadShared(''));
document.querySelectorAll('[data-service-back]').forEach((button) => button.addEventListener('click', () => openService(null)));

const showDashboard = (member, vendors, data = {}) => {
  if (!dashboard) return;
  dashboard.hidden = false;
  if (loginSection) loginSection.hidden = true;
  if (loginError) loginError.hidden = true;
  if (memberGreeting) memberGreeting.textContent = `${member.name}（${member.id}）您好，歡迎回來。`;
  renderVendors(vendors);
  renderServices(data);
  const ms = data.membership;
  const card = document.getElementById('membershipCard');
  if (card) {
    card.hidden = !ms;
    if (ms) {
      document.getElementById('msType').textContent = ms.type || '—';
      document.getElementById('msStatus').textContent = ms.status ? `有效（${ms.status}）` : '—';
      document.getElementById('msSince').textContent = ms.since || '—';
      document.getElementById('msUntil').textContent = ms.until || '—';
      const hint = document.getElementById('msHint');
      hint.className = 'membership-hint' + (ms.daysLeft != null && ms.daysLeft <= 60 ? ' due-soon' : '');
      hint.textContent = ms.permanent ? '你是永久會員，不需要再繳常年會費。謝謝你的支持！'
        : !ms.until ? '會籍到期日尚未登錄，如有疑問請洽 LINE「寓委聯小幫手」。'
        : ms.daysLeft < 0 ? `會籍已於 ${ms.until} 到期，請儘快繳交常年會費以維持會員資格。`
        : ms.daysLeft <= 60 ? `會籍將在 ${ms.daysLeft} 天後到期。下一期常年會費請於 ${ms.until} 前繳交，繳費通知會另行寄給你。`
        : `下次繳費：下一期常年會費請於 ${ms.until} 前繳交（每年 11 月起開放繳交下一年度會費）。`;
    }
  }
  renderDues(ms && ms.dues);
  renderForumName(data.forum);
  // 停權會員：只留會籍卡與續會繳費，其餘服務先收起來
  const grid = document.querySelector('.service-grid');
  if (grid) grid.hidden = Boolean(data.suspended);
  document.getElementById('suspendedNote')?.remove();
  if (data.suspended) {
    const note = document.createElement('div');
    note.id = 'suspendedNote';
    note.className = 'panel ev-paid-note';
    note.innerHTML = '<span class="badge badge-red">會籍停權中</span><h3>補繳本年度會費後立即恢復</h3><p>你的會籍到期後，到 1 月 31 日仍未收到常年會費，依章程暫停會員權利。請在下方「續會繳費」線上刷卡，或匯款後回報後五碼；入帳後所有服務會自動恢復。</p>';
    document.getElementById('membershipCard').before(note);
  }
  const paid = new URLSearchParams(location.search).get('paid');
  if (paid && /^D/i.test(paid) && !document.getElementById('duesPaidNote')) {
    const ok = new URLSearchParams(location.search).get('status') === 'SUCCESS';
    const note = document.createElement('div');
    note.id = 'duesPaidNote';
    note.className = 'panel ev-paid-note';
    note.innerHTML = ok ? '<span class="badge badge-teal">付款完成</span><h3>會費已收到，謝謝！</h3><p>會籍已延長，確認信稍後會寄到你的信箱；選 ATM 轉帳的話，轉帳完成後系統會自動確認。</p>'
      : '<span class="badge badge-red">付款未完成</span><h3>這筆會費還沒付款</h3><p>你可以再按一次「線上付款」，或改用匯款後回報後五碼。</p>';
    document.getElementById('membershipCard').before(note);
  }
  openService(null);
};

// 討論串顯示名稱：會員專區「我的會籍」卡裡設定
const renderForumName = (forum) => {
  const form = document.getElementById('forumNameForm');
  if (!form) return;
  const input = document.getElementById('forumNameInput');
  const note = document.getElementById('forumNameNote');
  input.value = forum && forum.custom ? forum.custom : '';
  note.textContent = forum ? `目前留言顯示為「${forum.name}${forum.community ? '・' + forum.community : ''}」。` : '留言會顯示成「暱稱・你的社區」；沒設暱稱就只顯示社區名稱，不會顯示姓名。';
  note.classList.remove('is-error');
  if (form.dataset.bound) return;
  form.dataset.bound = '1';
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const session = getSession();
    if (!session) return;
    const button = form.querySelector('[type="submit"]');
    setBusy(button, true);
    const r = await api({ action: 'forumNameSet', token: session.token, name: input.value });
    setBusy(button, false);
    note.classList.toggle('is-error', !r.ok);
    note.textContent = r.ok ? `已儲存，留言會顯示為「${r.forum.name}${r.forum.community ? '・' + r.forum.community : ''}」。` : errorMessage(r.error);
  });
};

const logout = (errorCode) => {
  localStorage.removeItem(SESSION_KEY);
  if (!dashboard) return;
  dashboard.hidden = true;
  renderVendors([]);
  if (loginSection) loginSection.hidden = false;
  if (errorCode) showLoginError(errorCode);
};

if (dashboard) {
  const session = getSession();
  if (session) {
    // 重新整理時：先維持登入後的畫面，資料回來再填上，不要閃回登入框
    showDashboard(session.member, [], {});
    if (memberGreeting) memberGreeting.textContent = `${session.member.name}（${session.member.id}）您好，資料載入中…`;
    api({ action: 'vendors', token: session.token }).then((result) => {
      if (result.ok) showDashboard(session.member, result.vendors, result);
      else if (result.error === 'unauthorized') logout('unauthorized'); // 憑證過期（12 小時）才需要重新登入
      else if (memberGreeting) memberGreeting.textContent = `${session.member.name}（${session.member.id}）您好。資料暫時載入不了，請稍後再重新整理一次。`;
    });
  }
}

if (loginForm) {
  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = loginForm.querySelector('[type="submit"]');
    setBusy(button, true);
    const result = await api({
      action: 'login',
      memberId: document.getElementById('memberId').value,
      phone: document.getElementById('memberPhone').value,
    });
    setBusy(button, false);

    if (result.ok) {
      localStorage.setItem(SESSION_KEY, JSON.stringify({ token: result.token, member: result.member }));
      loginForm.reset();
      showDashboard(result.member, result.vendors, result);
    } else {
      showLoginError(result.error);
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener('click', () => logout());
}

if (vendorSearch && vendorResults) {
  vendorSearch.addEventListener('input', () => {
    const keywords = vendorSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    vendorResults.querySelectorAll('.vendor-item').forEach((item) => {
      const text = item.textContent.toLowerCase();
      item.hidden = !keywords.every((keyword) => text.includes(keyword));
    });
  });
}


// ── 關於我們：組織圖的各組名單（即時帶出，顯示綽號）──
// 資料是 D1 的「公開組別名單」：只有組別、職務與綽號，沒有本名與聯絡方式。
const orgTeamsBox = document.getElementById('orgTeams');

if (orgTeamsBox) {
  const TEAM_ORDER = ['公關組', '活動組', '教務組', '文書組', '總務組'];
  const paintTeams = (rows) => {
    const byTeam = new Map();
    (rows || []).forEach((r) => {
      const team = (r.team || '').trim();
      const nickname = (r.nickname || '').trim();
      if (!team || !nickname) return;
      if (!byTeam.has(team)) byTeam.set(team, []);
      byTeam.get(team).push({ role: (r.role || '組員').trim(), nickname });
    });
    if (!byTeam.size) return false;
    const teams = Array.from(byTeam.keys()).sort((a, b) => {
      const ia = TEAM_ORDER.indexOf(a);
      const ib = TEAM_ORDER.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'zh-Hant');
    });
    orgTeamsBox.replaceChildren(
      ...teams.map((team) => {
        const box = document.createElement('div');
        box.className = 'org-team';
        const h = document.createElement('h4');
        h.textContent = team;
        const ul = document.createElement('ul');
        byTeam.get(team)
          .sort((a, b) => (a.role === '組長' ? -1 : b.role === '組長' ? 1 : 0) || a.nickname.localeCompare(b.nickname, 'zh-Hant'))
          .forEach((p) => {
            const li = document.createElement('li');
            const role = document.createElement('span');
            role.textContent = p.role;
            li.append(role, document.createTextNode(p.nickname));
            ul.append(li);
          });
        box.append(h, ul);
        return box;
      })
    );
    return true;
  };

  // 最後的退路：資料庫與 Apps Script 都讀不到時才用這份（舊網頁上的本名清單）。
  // 正常情況會顯示志工名冊裡的綽號，不會用到這份。
  const ORG_TEAMS_FALLBACK = [
    { team: '公關組', role: '組長', nickname: '楊小宜' }, { team: '公關組', role: '組員', nickname: '張菱芳' },
    { team: '活動組', role: '組長', nickname: '林冠伍' }, { team: '活動組', role: '組員', nickname: '蘇柏丞' },
    { team: '活動組', role: '組員', nickname: '莊晴全' }, { team: '活動組', role: '組員', nickname: '廖凱宏' },
    { team: '活動組', role: '組員', nickname: '施秉豪' },
    { team: '教務組', role: '組長', nickname: '蘇暐仁' }, { team: '教務組', role: '組員', nickname: '陳宜婷' },
    { team: '文書組', role: '組長', nickname: '盧佳俐' }, { team: '文書組', role: '組員', nickname: '林長弘' },
    { team: '總務組', role: '組員', nickname: '林佩瑾' }, { team: '總務組', role: '組員', nickname: '王智謙' },
  ];

  // 1. 先用資料庫的（最快）2. 沒有就跟 Apps Script 要即時的（兩邊都是綽號）
  // 3. 都讀不到才用上面那份舊名單墊著，至少不要開天窗
  dbList('public_team').then(async (rows) => {
    if (paintTeams(rows)) return;
    try {
      const live = await api({ action: 'orgTeams' });
      if (live && live.ok && paintTeams(live.teams)) return;
    } catch (err) {
      // 連不上就往下用舊名單
    }
    if (paintTeams(ORG_TEAMS_FALLBACK)) return;
    const note = document.createElement('p');
    note.className = 'org-team-note';
    note.textContent = '各組名單整理中，稍後再看看；想加入我們可以到「加入志工」。';
    orgTeamsBox.replaceChildren(note);
  });
}

// ── 會員分布：哪些地區、哪些社區加入了我們（官網不公開姓名與會員編號）──
// 地圖只是概覽：顏色深淺＝會員多寡，點一下看該縣市的社區。真正好按的是地圖下面那排縣市按鈕
// （手機上小縣市只有幾個像素，不能只靠地圖）。
const memberCities = document.getElementById('memberCities');

if (memberCities) {
  const statusLine = document.getElementById('memberStatus');
  const groupBox = document.getElementById('memberGroupBox');
  const honorBox = document.getElementById('memberHonorBox');
  const mapBox = document.getElementById('twMap');
  const tip = document.getElementById('twTip');
  const chipBox = document.getElementById('cityChips');
  const INSET_CITIES = ['金門縣', '連江縣'];
  let selected = '';
  let cities = [];

  const setText = (id, text) => {
    const node = document.getElementById(id);
    if (node) node.textContent = text;
  };
  const cityOf = (name) => cities.filter((box) => box.city === name)[0];
  // 顏色分五級（CIS 藍綠色階）；0 位會員用米色
  const tierOf = (count) => (!count ? 0 : count < 3 ? 1 : count < 10 ? 2 : count < 30 ? 3 : 4);

  // ── 地圖 ──
  const paintMap = () => {
    if (!mapBox) return;
    const svg = mapBox.querySelector('svg');
    if (!svg) return;
    svg.querySelectorAll('.tw-label').forEach((node) => node.remove());
    svg.querySelectorAll('[data-city]').forEach((shape) => {
      const name = shape.dataset.city;
      const box = cityOf(name);
      const count = box ? box.count : 0;
      shape.setAttribute('data-tier', String(tierOf(count)));
      shape.classList.toggle('is-active', Boolean(selected) && selected === name);
      shape.classList.toggle('is-dim', Boolean(selected) && selected !== name);
      shape.setAttribute('tabindex', '0');
      shape.setAttribute('role', 'button');
      shape.setAttribute('aria-label', name + '：' + count + ' 位會員' + (box ? '、' + box.communities.size + ' 個社區' : ''));
      const title = shape.querySelector('title');
      if (title) title.textContent = name + '　' + count + ' 位會員';
      if (shape.classList.contains('tw-hit')) return;
      // 有會員的縣市才寫名字與人數（22 個標籤會擠在一起）；離島插圖固定寫名字，不然看不出那一格是什麼
      if (!count && INSET_CITIES.indexOf(name) === -1) return;
      // 有會員的縣市才寫名字與人數，不然 22 個標籤會擠在一起
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('class', 'tw-label' + (tierOf(count) >= 3 ? ' tw-label-light' : ''));
      label.setAttribute('x', shape.dataset.cx);
      label.setAttribute('y', shape.dataset.cy);
      label.setAttribute('text-anchor', 'middle');
      label.textContent = name;
      const num = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
      num.setAttribute('x', shape.dataset.cx);
      num.setAttribute('dy', '14');
      num.setAttribute('class', 'tw-label-count');
      num.textContent = count ? count + ' 位' : '—';
      label.append(num);
      svg.append(label);
    });
  };

  const showTip = (name, event) => {
    if (!tip) return;
    const box = cityOf(name);
    const count = box ? box.count : 0;
    const names = box ? Array.from(box.communities.keys()) : [];
    tip.replaceChildren();
    const head = document.createElement('strong');
    head.textContent = name + '　' + count + ' 位會員';
    tip.append(head);
    const line = document.createElement('span');
    line.textContent = count
      ? (names.length ? names.slice(0, 6).join('、') + (names.length > 6 ? ' 等 ' + names.length + ' 個社區' : '') : '會員選擇不公開社區名稱')
      : '還沒有會員，歡迎成為第一位';
    tip.append(line);
    tip.hidden = false;
    const wrap = mapBox.getBoundingClientRect();
    const x = event.clientX - wrap.left;
    const y = event.clientY - wrap.top;
    tip.style.left = Math.max(8, Math.min(wrap.width - 8 - tip.offsetWidth, x + 14)) + 'px';
    tip.style.top = Math.max(8, y - tip.offsetHeight - 12) + 'px';
  };
  const hideTip = () => { if (tip) tip.hidden = true; };

  const select = (name) => {
    selected = selected === name ? '' : name;
    hideTip();
    paintMap();
    paintChips();
    paintCards();
    if (selected) {
      const card = memberCities.querySelector('.city-card');
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const bindMap = () => {
    if (!mapBox) return;
    const svg = mapBox.querySelector('svg');
    if (!svg) return;
    svg.querySelectorAll('[data-city]').forEach((shape) => {
      shape.addEventListener('click', () => select(shape.dataset.city));
      shape.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(shape.dataset.city); }
      });
      shape.addEventListener('mousemove', (event) => showTip(shape.dataset.city, event));
      shape.addEventListener('mouseleave', hideTip);
      shape.addEventListener('focus', () => {
        const rect = shape.getBoundingClientRect();
        showTip(shape.dataset.city, { clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 });
      });
      shape.addEventListener('blur', hideTip);
    });
    svg.addEventListener('mouseleave', hideTip);
  };

  const loadMap = () => {
    if (!mapBox) return;
    fetch('assets/taiwan-counties.svg')
      .then((r) => (r.ok ? r.text() : ''))
      .then((text) => {
        if (!text) { mapBox.remove(); return; }
        mapBox.innerHTML = text;
        bindMap();
        paintMap();
      })
      .catch(() => mapBox.remove());
  };

  // ── 縣市按鈕（手機主要靠這個）──
  const paintChips = () => {
    if (!chipBox) return;
    chipBox.replaceChildren();
    const all = document.createElement('button');
    all.type = 'button';
    all.className = 'city-chip' + (selected ? '' : ' is-on');
    all.textContent = '全部地區';
    all.addEventListener('click', () => { selected = ''; paintMap(); paintChips(); paintCards(); });
    chipBox.append(all);
    cities.filter((box) => box.count).forEach((box) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'city-chip' + (selected === box.city ? ' is-on' : '');
      chip.textContent = box.city + ' ' + box.count;
      chip.addEventListener('click', () => select(box.city));
      chipBox.append(chip);
    });
  };

  // ── 地區卡片 ──
  const paintCards = () => {
    const shown = selected ? cities.filter((box) => box.city === selected) : cities;
    memberCities.replaceChildren(
      ...shown.map((box) => {
        const card = document.createElement('div');
        card.className = 'city-card';
        const title = document.createElement('h3');
        title.textContent = box.city;
        const count = document.createElement('span');
        count.className = 'city-count';
        count.textContent = box.count + ' 位會員・' + box.communities.size + ' 個社區或團體';
        const list = document.createElement('div');
        list.className = 'community-list';
        Array.from(box.communities.keys()).sort((a, b) => a.localeCompare(b, 'zh-Hant')).forEach((name) => {
          const tag = document.createElement('span');
          tag.className = 'community-tag';
          tag.textContent = name;
          list.append(tag);
        });
        card.append(title, count, list);
        if (!box.communities.size) {
          const note = document.createElement('p');
          note.className = 'city-note';
          note.textContent = '這個地區的會員都選擇不公開社區名稱。';
          card.append(note);
        }
        return card;
      })
    );
    if (statusLine) {
      statusLine.textContent = selected
        ? '目前只看「' + selected + '」。再按一次同一個縣市，或按「全部地區」就看全部。'
        : '依地區排列：個人會員顯示社區名稱、團體會員顯示團體名稱，同一個社區只列一次（同一個社區有兩位會員也只會出現一次）。選擇不公開社區的會員只算進人數。點地圖或縣市按鈕可以只看某一個地區。';
    }
  };

  const render = (rows) => {
    if (!rows?.length) return false;
    // 個人會員與團體會員都算進地區（團體會員在卡片上顯示團體名稱，不另外分區）
    const people = rows.filter((r) => r.type !== '榮譽會員');
    const groups = rows.filter((r) => r.type === '團體會員');
    const honors = rows.filter((r) => r.type === '榮譽會員');

    // 地區 → 社區（同一個社區只列一次），沒寫地區的收在最後
    const byCity = new Map();
    people.forEach((r) => {
      const city = (r.city || '').trim() || '其他地區';
      if (!byCity.has(city)) byCity.set(city, { city, count: 0, communities: new Map() });
      const box = byCity.get(city);
      box.count++;
      // 個人會員放社區名稱；團體會員放團體名稱（後面加「（團體會員）」）
      const community = (r.community || '').trim() || ((r.name || '').trim() && r.type === '團體會員' ? r.name.trim() + '（團體會員）' : '');
      if (community) box.communities.set(community, (box.communities.get(community) || 0) + 1);
    });
    cities = Array.from(byCity.values()).sort((a, b) => b.count - a.count || a.city.localeCompare(b.city, 'zh-Hant'));
    const communityTotal = cities.reduce((total, box) => total + box.communities.size, 0);

    setText('statMembers', String(rows.length));
    setText('statCities', String(cities.filter((box) => box.city !== '其他地區').length));
    setText('statCommunities', String(communityTotal));

    paintMap();
    paintChips();
    paintCards();

    // 團體會員已經併進各地區的卡片，這一區只在「沒有地區」的團體會員身上用到
    const groupList = document.getElementById('memberGroups');
    const strayGroups = groups.filter((r) => !(r.city || '').trim());
    if (groupList && strayGroups.length) {
      groupBox.hidden = false;
      groupList.replaceChildren(
        ...strayGroups.filter((r) => (r.name || '').trim()).map((r) => {
          const tag = document.createElement('span');
          tag.className = 'community-tag';
          tag.textContent = r.name.trim() + (r.city ? '（' + r.city + '）' : '');
          return tag;
        })
      );
    }

    const honorList = document.getElementById('memberHonors');
    if (honorList && honors.length) {
      honorBox.hidden = false;
      honorList.replaceChildren(
        ...honors.map((r) => {
          const item = document.createElement('li');
          const name = document.createElement('strong');
          name.textContent = (r.name || '').trim();
          item.append(name);
          if ((r.note || '').trim()) {
            const note = document.createElement('span');
            note.textContent = r.note.trim();
            item.append(note);
          }
          return item;
        })
      );
    }
    return true;
  };

  loadMap();
  // 先問官網資料庫（0.1 秒），沒有才退回 Apps Script
  dbList('public_member').then((rows) => {
    if (rows && render(rows.map((r) => ({ type: r.type, city: r.city, community: r.community, name: r.name, note: r.note })))) return;
    return api({ action: 'members' }).then((result) => {
      if (result.ok && render(result.members)) return;
      if (statusLine) statusLine.textContent = '名單暫時讀不到，請稍後再試，或加 LINE「寓委聯小幫手」詢問。';
    });
  });
}

// ── 查我的會員編號（姓名＋手機都對才回傳自己那一筆）──
const lookupForm = document.getElementById('lookupForm');

if (lookupForm) {
  const result = document.getElementById('lookupResult');
  const error = document.getElementById('lookupError');
  const button = lookupForm.querySelector('button[type="submit"]');
  const messages = {
    not_found: '查不到符合的會員。姓名與手機號碼要和入會時登記的一致；若已更換手機，請加 LINE「寓委聯小幫手」協助。',
    missing_fields: '請把姓名與手機號碼都填上。',
    too_many: '查詢次數過多，請一小時後再試，或直接加 LINE「寓委聯小幫手」詢問。',
  };

  lookupForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = document.getElementById('lookupName').value.trim();
    const phone = document.getElementById('lookupPhone').value.trim();
    if (!name || !phone) return;
    result.hidden = true;
    result.classList.remove('visible');
    error.hidden = true;
    button.disabled = true;
    button.textContent = '查詢中…';
    api({ action: 'memberLookup', name, phone })
      .then((r) => {
        button.disabled = false;
        button.textContent = '查詢';
        if (!r.ok) {
          error.textContent = messages[r.error] || '查詢失敗，請稍後再試。';
          error.hidden = false;
          return;
        }
        const parts = ['你的會員編號是 ' + r.memberId];
        if (r.type) parts.push('會員類別：' + r.type);
        if (r.permanent) parts.push('會籍：永久會員');
        else if (r.until) parts.push('會籍到期日：' + r.until);
        if (r.status) parts.push('目前狀態：' + r.status);
        result.textContent = parts.join('　');
        result.hidden = false;
        result.classList.add('visible'); // .form-success 預設是 display:none，要加這個才看得到
        const idField = document.getElementById('memberId');
        if (idField) idField.value = r.memberId;
      })
      .catch(() => {
        button.disabled = false;
        button.textContent = '查詢';
        error.textContent = '連線失敗，請稍後再試。';
        error.hidden = false;
      });
  });
}

// ── 表單送出（報名、志工請款、廠商推薦）──
// 以每個欄位的 <label> 文字當作試算表欄名，表單改版時後端不用跟著改。
const collectFields = (form) => {
  const fields = {};
  Array.from(form.elements).forEach((el) => {
    if (el.type === 'radio') {
      const legend = el.closest('fieldset')?.querySelector('legend');
      if (el.checked && legend) fields[legend.dataset.field || legend.textContent.trim()] = el.value;
      return;
    }
    if (el.type === 'checkbox') {
      const legend = el.closest('fieldset')?.querySelector('legend');
      if (el.checked && legend) (fields[legend.dataset.field] = fields[legend.dataset.field] || []).push(el.value);
      return;
    }
    const label = el.id && form.querySelector(`label[for="${el.id}"]`);
    if (label) fields[label.textContent.trim()] = el.value.trim();
  });
  return fields;
};

// 其他頁面以 contact.html?type=會員加入 這類連結帶入報名類型
const presetType = new URLSearchParams(location.search).get('type');
if (presetType) {
  const match = Array.from(document.querySelectorAll('input[name="contactType"]')).find(
    (input) => input.value === presetType
  );
  if (match) match.checked = true;
}

document.querySelectorAll('[data-form-type]').forEach((form) => {
  const successBox = form.parentElement.querySelector('.form-success');
  const errorBox = document.createElement('p');
  errorBox.className = 'form-error';
  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;
  form.after(errorBox);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const emptyGroup = Array.from(form.querySelectorAll('[data-required-group]')).find((group) => !group.querySelector('input:checked'));
    if (emptyGroup) {
      errorBox.textContent = `「${emptyGroup.querySelector('legend').dataset.field}」請至少選一項。`;
      errorBox.hidden = false;
      emptyGroup.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
      return;
    }
    const button = form.querySelector('[type="submit"]');
    setBusy(button, true);
    errorBox.hidden = true;
    if (successBox) successBox.classList.remove('visible');

    const result = await api({
      action: 'form',
      formType: form.dataset.formType,
      fields: collectFields(form),
      website: form.querySelector('[name="website"]')?.value || '',
      token: getSession()?.token,
    });
    setBusy(button, false);

    if (result.ok) {
      if (successBox) successBox.classList.add('visible');
      form.reset();
    } else if (result.error === 'unauthorized') {
      logout('unauthorized');
    } else {
      errorBox.textContent = errorMessage(result.error);
      errorBox.hidden = false;
    }
  });
});

// ── 活動照片：分類篩選與燈箱 ──
const albumTabs = document.querySelectorAll('[data-album-tab]');
const albums = document.querySelectorAll('[data-album]');

albumTabs.forEach((button) => {
  button.addEventListener('click', () => {
    const selected = button.dataset.albumTab;
    albumTabs.forEach((item) => item.classList.toggle('active', item === button));
    albums.forEach((album) => {
      album.hidden = selected !== 'all' && album.dataset.album !== selected;
    });
  });
});

const lightbox = document.getElementById('lightbox');
if (lightbox) {
  const image = lightbox.querySelector('img');
  const captionEl = lightbox.querySelector('figcaption');
  let current = [];
  let position = 0;

  const show = (index) => {
    position = (index + current.length) % current.length;
    const photo = current[position];
    image.src = photo.href;
    image.alt = photo.dataset.caption;
    captionEl.textContent = `${photo.dataset.caption}（${position + 1}／${current.length}）`;
  };

  // 活動照片（.photo-grid）與妖怪圖鑑（.monster-grid）共用同一個放大檢視；左右鍵在同一組裡切換
  document.querySelectorAll('.gallery-group .photo, .monster-card .monster-zoom').forEach((photo) => {
    photo.addEventListener('click', (event) => {
      event.preventDefault();
      const group = photo.closest('.photo-grid, .monster-grid');
      current = Array.from(group.querySelectorAll('.photo, .monster-zoom'));
      show(current.indexOf(photo));
      lightbox.showModal();
    });
  });

  lightbox.querySelector('.prev').addEventListener('click', () => show(position - 1));
  lightbox.querySelector('.next').addEventListener('click', () => show(position + 1));
  lightbox.querySelector('.lightbox-close').addEventListener('click', () => lightbox.close());
  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) lightbox.close();
  });
  lightbox.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') show(position - 1);
    if (event.key === 'ArrowRight') show(position + 1);
  });
}

// ── 線上入會申請 ──
const joinForm = document.querySelector('[data-join]');
if (joinForm) {
  const joinError = joinForm.querySelector('[data-join-error]');
  const joinDone = document.querySelector('[data-join-done]');
  const currentType = () => joinForm.querySelector('input[name="type"]:checked').value;

  // 依申請類別切換區塊；隱藏區塊的欄位停用，才不會被當成必填
  const syncType = () => {
    joinForm.querySelectorAll('[data-for]').forEach((section) => {
      // data-open-from：這個區塊從哪一天起才開放（永久會員自 115/11/1 起）
      const opened = !section.dataset.openFrom || new Date() >= new Date(section.dataset.openFrom + 'T00:00:00+08:00');
      const active = section.dataset.for === currentType() && opened;
      section.hidden = !active;
      section.querySelectorAll('input, select').forEach((el) => (el.disabled = !active));
    });
  };
  joinForm.querySelectorAll('input[name="type"]').forEach((radio) => radio.addEventListener('change', syncType));
  syncType();

  // 簽名板
  const pads = {};
  joinForm.querySelectorAll('[data-signature]').forEach((wrap) => {
    const canvas = wrap.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const pad = { canvas, signed: false };
    pads[wrap.dataset.signature] = pad;
    if (!ctx) return;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3b2405';
    const point = (event) => {
      const rect = canvas.getBoundingClientRect();
      return [((event.clientX - rect.left) * canvas.width) / rect.width, ((event.clientY - rect.top) * canvas.height) / rect.height];
    };
    let drawing = false;
    canvas.addEventListener('pointerdown', (event) => {
      drawing = true;
      canvas.setPointerCapture(event.pointerId);
      ctx.beginPath();
      ctx.moveTo(...point(event));
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!drawing) return;
      ctx.lineTo(...point(event));
      ctx.stroke();
      pad.signed = true;
    });
    ['pointerup', 'pointercancel'].forEach((name) => canvas.addEventListener(name, () => (drawing = false)));
    wrap.querySelector('[data-clear]').addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      pad.signed = false;
    });
  });


  // 上傳圖檔先縮到 1600px 內的 JPEG，避免手機照片過大
  // 社區所在地：選縣市 → 鄉鎮市區下拉跟著換（資料在 assets/tw-zip.js；後端把兩個接成「臺中市北屯區」）
  const jCity = document.getElementById('j-city');
  const jDistrict = document.getElementById('j-district');
  if (jCity && jDistrict && typeof TW_ZIP !== 'undefined') {
    const fill = () => {
      const list = TW_ZIP[jCity.value] || [];
      jDistrict.replaceChildren(new Option(list.length ? '請選擇' : '先選縣市', ''), ...list.map(([name]) => new Option(name, name)));
    };
    jCity.addEventListener('change', fill);
    fill();
  }

  const readImage = (file) =>
    new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(img.src);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('invalid_upload'));
      img.src = URL.createObjectURL(file);
    });

  const fail = (code, el) => {
    joinError.textContent = errorMessage(code);
    joinError.hidden = false;
    if (el) {
      el.classList.add('invalid');
      el.focus();
    }
    (el || joinError).scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  };

  joinForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    joinError.hidden = true;
    joinForm.querySelectorAll('.invalid').forEach((el) => el.classList.remove('invalid'));

    const controls = Array.from(joinForm.elements).filter((el) => el.name && !el.disabled);
    const missing = controls.find((el) => el.required && (el.type === 'checkbox' ? !el.checked : !el.value.trim()));
    if (missing) return fail(missing.type === 'checkbox' ? 'missing_consent' : 'missing_fields', missing);

    const fields = {};
    controls.forEach((el) => {
      if (el.name === 'website') return;
      if (el.type === 'radio') {
        if (el.checked) fields[el.name] = el.value;
      } else if (el.type === 'checkbox' && el.name === 'purpose') {
        if (el.checked) (fields.purpose = fields.purpose || []).push(el.value);
      } else if (el.type === 'checkbox') fields[el.name] = el.checked;
      else fields[el.name] = el.value.trim();
    });
    if (fields.purposeOther) (fields.purpose = fields.purpose || []).push(fields.purposeOther);
    delete fields.purposeOther;
    if (!fields.purpose?.length) return fail('missing_purpose', joinForm.querySelector('[name="purpose"]'));

    const group = fields.type === '團體會員';
    const phoneField = joinForm.querySelector(group ? '[name="groupMobile"]' : '[name="mobile"]');
    if (!/^09\d{8}$/.test(phoneField.value.replace(/\D/g, ''))) return fail('invalid_phone', phoneField);

    // 個人：申請人簽名。團體：負責人＋代表 1 必簽；有填代表 2 的姓名才需要代表 2 簽名
    const needed = group ? ['ownerSignature', 'repSignature'].concat(fields.rep2Name ? ['rep2Signature'] : []) : ['signature'];
    const unsigned = needed.find((name) => !pads[name].signed);
    if (unsigned) return fail('missing_signature', pads[unsigned].canvas);
    needed.forEach((name) => (fields[name] = pads[name].canvas.toDataURL('image/png')));

    const button = joinForm.querySelector('[type="submit"]');
    setBusy(button, true);
    try {
      for (const input of joinForm.querySelectorAll('[data-upload]')) {
        if (!input.disabled && input.files[0]) fields[input.dataset.upload] = await readImage(input.files[0]);
      }
    } catch {
      setBusy(button, false);
      return fail('invalid_upload');
    }

    const result = await api({ action: 'apply', fields, website: joinForm.querySelector('[name="website"]').value });
    setBusy(button, false);
    if (!result.ok) return fail(result.error);

    joinForm.hidden = true;
    joinDone.hidden = false;
    joinDone.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  });
}

// ── 志工專區 ──
const volunteerLoginForm = document.getElementById('volunteerLoginForm');
if (volunteerLoginForm) {
  const V_KEY = 'volunteerSession';
  const loginBox = document.getElementById('volunteerLoginSection');
  const board = document.getElementById('volunteerDashboard');
  const vError = document.getElementById('volunteerLoginError');
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const getV = () => {
    try {
      return JSON.parse(localStorage.getItem(V_KEY));
    } catch {
      return null;
    }
  };

  // 任務清單：可報名的打勾；已報名的顯示審核狀態
  const renderTasks = (tasks) => {
    const list = document.getElementById('taskList');
    list.replaceChildren(
      ...tasks.map((task) => {
        const card = el('label', 'task-card' + (task.mine ? ' is-joined' : ''));
        const box = el('input');
        box.type = 'checkbox';
        box.name = 'tasks';
        box.value = task.name;
        box.disabled = Boolean(task.mine);
        const body = el('div', 'task-body');
        const head = el('div', 'task-head');
        head.append(el('strong', '', task.name));
        if (task.mine) head.append(el('span', `task-state state-${task.mine === '通過' ? 'ok' : task.mine === '未通過' ? 'no' : 'wait'}`, task.mine === '通過' ? '已加入' : task.mine === '未通過' ? '未通過' : '審核中'));
        body.append(head);
        const when = [task.start, task.end].filter(Boolean).join(' ～ ');
        const meta = [task.type, when, task.lead && `召集人：${task.lead}`].filter(Boolean).join('｜');
        if (meta) body.append(el('p', 'task-meta', meta));
        if (task.description) body.append(el('p', '', task.description));
        const facts = el('dl', 'task-facts');
        [
          ['需要人數', task.needed ? `${task.needed}${/\D/.test(task.needed) ? '' : ' 人'}（已加入 ${task.joined} 人）` : ''],
          ['人員條件', task.requirement],
          ['參與回饋', task.reward],
        ].forEach(([label, value]) => {
          if (!value) return;
          facts.append(el('dt', '', label), el('dd', '', value));
        });
        if (facts.children.length) body.append(facts);
        card.append(box, body);
        return card;
      })
    );
    document.getElementById('taskEmpty').hidden = tasks.length > 0;
    document.getElementById('signupSubmit').hidden = !tasks.some((task) => !task.mine);
  };

  const renderReminders = (items) => {
    const list = document.getElementById('reminderList');
    list.replaceChildren(
      ...items.map((item) => {
        const li = el('li', item.days != null && item.days < 0 ? 'overdue' : '');
        const due = item.days == null ? '未定期限' : item.days < 0 ? `已逾期 ${-item.days} 天` : item.days === 0 ? '今天到期' : `還有 ${item.days} 天`;
        li.append(el('time', '', item.due ? `${item.due}（${due}）` : due), el('span', '', `${item.task}－${item.title}${item.owner ? `（${item.owner}）` : ''}`));
        return li;
      })
    );
    document.getElementById('reminderEmpty').hidden = items.length > 0;
  };

  const render = (data) => {
    document.getElementById('volunteerGreeting').textContent = `${data.volunteer.name} 您好，謝謝你的付出。`;
    // 秘書處（志工資料的會員編號列在管理員名單）多一顆「開啟行政中心」；行政中心要用會員編號登入
    const adminLink = document.getElementById('volunteerAdminLink');
    if (adminLink) adminLink.hidden = !data.admin;
    document.getElementById('vHours').textContent = data.stats.hours;
    document.getElementById('vAttended').textContent = data.stats.attended;
    document.getElementById('vTasks').textContent = data.stats.tasks;
    document.getElementById('vPoints').textContent = data.stats.points ?? 0;
    const lv = data.level;
    if (lv) {
      const years = Math.floor(lv.months / 12);
      document.getElementById('lvRank').textContent = `Lv.${lv.rank}`;
      document.getElementById('lvName').textContent = lv.name;
      document.getElementById('lvJoined').textContent = data.volunteer.joined || '—';
      document.getElementById('lvTenure').textContent = data.volunteer.joined ? (years ? `${years} 年 ${lv.months % 12} 個月` : `${lv.months} 個月`) : '—';
      document.getElementById('lvBar').style.width = `${Math.round((lv.rank / lv.of) * 100)}%`;
      const need = lv.next && [lv.next.needMonths ? `再服務 ${lv.next.needMonths} 個月` : '', lv.next.needPoints ? `再累積 ${lv.next.needPoints} 點積分` : ''].filter(Boolean).join('、');
      document.getElementById('lvNext').textContent = !lv.next ? '你已經是最高等級的志工，謝謝你一路以來的付出！' : need ? `${need}，就能晉升「${lv.next.name}」。` : `已達「${lv.next.name}」的條件，等級將在下次更新時調整。`;
    }
    renderTasks(data.tasks || []);
    renderReminders(data.reminders || []);
    document.getElementById('receiptAddress').textContent = data.receiptAddress || '請洽秘書長';

    const body = document.getElementById('volunteerHistory');
    body.replaceChildren(
      ...(data.history.length ? data.history : [null]).map((h) => {
        const row = el('tr');
        if (!h) {
          row.innerHTML = '<td class="empty" colspan="5">還沒有服務紀錄。</td>';
          return row;
        }
        [h.date, h.task, h.role || '—', h.hours, h.presence].forEach((text) => row.append(el('td', '', text)));
        return row;
      })
    );
    loginBox.hidden = true;
    board.hidden = false;
    document.body.classList.add('volunteer-in');
    loadClaimTeam();
  };

  // 我這一組今年度的請款進度（請款申請那一塊的下半部）
  const loadClaimTeam = async () => {
    const panel = document.getElementById('claimTeamPanel');
    const saved2 = getV();
    if (!panel || !saved2) return;
    const result = await api({ action: 'claimTeamMine', token: saved2.token });
    if (!result || !result.ok) return;
    panel.hidden = false;
    document.getElementById('claimTeamTitle').textContent = result.team ? `${result.team}　${result.roc} 年度請款進度` : '我的請款紀錄';
    document.getElementById('claimTeamNote').textContent = result.text;
    const stats = document.getElementById('claimTeamStats');
    const sum = result.summary;
    const money = (n) => (Math.round(Number(n) || 0)).toLocaleString('zh-TW');
    stats.replaceChildren(
      ...(sum
        ? [['送出單數', `${sum.claims}`], ['合計', `${money(sum.total)} 元`], ['已撥款', `${money(sum.paid)} 元`], ['待撥款', `${money(sum.approved)} 元`], ['審核中', `${money(sum.pending)} 元`]]
        : [['我的單數', `${result.mine.length}`]]
      ).map(([label, value]) => {
        const item = el('div', 'stat-item');
        item.append(el('strong', '', value), el('span', '', label));
        return item;
      })
    );
    const list = result.team ? result.rows : result.mine;
    const body2 = document.getElementById('claimTeamRows');
    body2.replaceChildren(
      ...(list.length ? list : [null]).map((x) => {
        const row = el('tr');
        if (!x) {
          row.innerHTML = '<td class="empty" colspan="5">今年度還沒有請款紀錄。</td>';
          return row;
        }
        [x.submitted, x.who, x.tasks || '—', `${money(x.total)} 元`, x.status].forEach((text) => row.append(el('td', '', text)));
        return row;
      })
    );
    document.getElementById('claimTeamDeadline').textContent = `今年度墊付的費用請在 ${result.deadlineText} 前送出，跨年就要算到明年度的帳了。`;
  };

  const signOut = (code) => {
    localStorage.removeItem(V_KEY);
    board.hidden = true;
    loginBox.hidden = false;
    document.body.classList.remove('volunteer-in');
    if (code) {
      vError.textContent = errorMessage(code);
      vError.hidden = false;
    }
  };

  const saved = getV();
  if (saved) {
    // 重新整理時：先維持登入後的畫面，不要閃回登入框；只有憑證過期才登出
    const greeting = document.getElementById('volunteerGreeting');
    loginBox.hidden = true;
    board.hidden = false;
    document.body.classList.add('volunteer-in');
    if (greeting) greeting.textContent = '資料載入中…';
    api({ action: 'volunteerHome', token: saved.token }).then((result) => {
      if (result.ok) render(result);
      else if (result.error === 'unauthorized') signOut('unauthorized');
      else if (greeting) greeting.textContent = '資料暫時載入不了，請稍後再重新整理一次。';
    });
  }

  volunteerLoginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    vError.hidden = true;
    const button = volunteerLoginForm.querySelector('[type="submit"]');
    setBusy(button, true);
    const result = await api({ action: 'volunteerLogin', name: document.getElementById('volunteerName').value, phone: document.getElementById('volunteerPhone').value });
    setBusy(button, false);
    if (!result.ok) {
      vError.textContent = result.error === 'invalid_credentials' ? '姓名或手機末三碼不符，請再確認一次。' : errorMessage(result.error);
      vError.hidden = false;
      return;
    }
    localStorage.setItem(V_KEY, JSON.stringify({ token: result.token }));
    volunteerLoginForm.reset();
    render(result);
    // 登入框在榮譽榜下面，登入後榮譽榜移到頁尾：直接切到專區最上方（不要捲動動畫）
    window.scrollTo({ top: Math.max(0, board.getBoundingClientRect().top + window.scrollY - 96), behavior: 'instant' });
  });

  document.getElementById('volunteerLogout').addEventListener('click', () => signOut());

// ── 志工專區的控制面板：四個大按鈕，點了才展開那一塊 ──
// 手機上一次只看一塊；網址帶 #tasks、#claim、#equipment、#archive 可以直接開。
const vpTiles = document.querySelectorAll('[data-vp-open]');

if (vpTiles.length) {
  const vpPanels = document.querySelectorAll('[data-vp]');
  const vpBox = document.getElementById('volunteerTiles');
  const vpOpen = (name) => {
    let found = false;
    vpPanels.forEach((p) => {
      const on = p.dataset.vp === name;
      p.hidden = !on;
      if (on) found = true;
    });
    vpTiles.forEach((t) => t.classList.toggle('is-on', found && t.dataset.vpOpen === name));
    if (found) {
      const panel = document.querySelector('[data-vp="' + name + '"]');
      if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    return found;
  };
  const vpClose = () => {
    vpPanels.forEach((p) => (p.hidden = true));
    vpTiles.forEach((t) => t.classList.remove('is-on'));
    if (vpBox && vpBox.scrollIntoView) vpBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
  vpTiles.forEach((tile) => tile.addEventListener('click', () => {
    if (tile.classList.contains('is-on')) vpClose();
    else vpOpen(tile.dataset.vpOpen);
  }));
  document.querySelectorAll('[data-vp-back]').forEach((b) => b.addEventListener('click', vpClose));
  const vpWanted = (location.hash || '').replace('#', '');
  if (vpWanted) vpOpen(vpWanted);
}

  // 請款表單已搬到 claim.html（志工與秘書處共用），這裡只剩任務報名
  const gather = {
    signup: (form) => ({ tasks: Array.from(form.querySelectorAll('[name="tasks"]:checked')).map((box) => box.value), note: form.querySelector('[name="note"]').value }),
  };

  document.querySelectorAll('form[data-volunteer-form]').forEach((form) => {
    const success = form.parentElement.querySelector('.form-success');
    const error = form.parentElement.querySelector('.form-error');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      success.classList.remove('visible');
      error.hidden = true;
      const kind = form.dataset.volunteerForm;
      const fields = gather[kind](form);
      const problem = kind === 'signup' && !fields.tasks.length ? 'nothing_selected' : '';
      if (problem) {
        error.textContent = errorMessage(problem);
        error.hidden = false;
        return;
      }
      const button = form.querySelector('[type="submit"]');
      setBusy(button, true);
      const result = await api({ action: 'volunteerSubmit', kind, fields, token: getV()?.token });
      setBusy(button, false);
      if (result.ok) {
        form.reset();
        if (result.volunteer) render(result);
        success.classList.add('visible');
      } else if (result.error === 'unauthorized') {
        signOut('unauthorized');
      } else {
        error.textContent = errorMessage(result.error);
        error.hidden = false;
      }
    });
  });
}

// ── 請款頁（志工與秘書處管理員共用，見 claim.html）──
const claimBoard = document.getElementById('claimBoard');
if (claimBoard) {
  const $ = (id) => document.getElementById(id);
  const money = (n) => `NT$ ${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
  const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node; };
  // 同器材頁：?as=member 用會員（秘書處）憑證，否則志工優先
  const readSession = (key, audience) => { try { const s = JSON.parse(localStorage.getItem(key)); if (s && s.token) return { token: s.token, audience }; } catch { /* 壞掉的 localStorage */ } return null; };
  const as = new URLSearchParams(location.search).get('as');
  const order = as === 'member' ? [['memberSession', 'member'], ['volunteerSession', 'volunteer']] : [['volunteerSession', 'volunteer'], ['memberSession', 'member']];
  let session = null;
  for (const [key, audience] of order) { session = readSession(key, audience); if (session) break; }
  if (!session) {
    $('claimGuest').hidden = false;
  } else {
    $('claimGuest').hidden = true;
    let home = { receiptTypes: ['發票', '收據', '領據', '支出證明單', '無'], tasks: [] };
    const items = $('claimItems');
    const recalc = () => {
      let total = 0;
      items.querySelectorAll('.claim-row').forEach((row) => { total += Math.round(Number(row.querySelector('[data-f="amount"]').value) || 0); });
      $('claimTotal').textContent = money(total);
    };
    const addRow = (focus, data) => {
      const row = el('div', 'claim-row');
      const mk = (f, type, placeholder, label) => {
        const input = el('input');
        input.type = type;
        input.dataset.f = f;
        if (placeholder) input.placeholder = placeholder;
        input.setAttribute('aria-label', label);
        // 金額不用 type=number：Windows 的注音輸入法碰到數字欄會被關掉，接著的品名欄就變成英文；改用文字欄＋只留數字
        if (f === 'amount') {
          input.inputMode = 'numeric';
          input.autocomplete = 'off';
          input.addEventListener('input', () => { const digits = input.value.replace(/[^\d]/g, ''); if (digits !== input.value) input.value = digits; });
        }
        input.addEventListener('input', recalc);
        return input;
      };
      const type = el('select');
      type.dataset.f = 'receiptType';
      type.setAttribute('aria-label', '單據種類');
      type.append(...home.receiptTypes.map((t) => new Option(t, t)));
      const task = mk('task', 'text', '任務／活動（同上可留空）', '任務');
      task.setAttribute('list', 'claimTaskList');
      const remove = el('button', 'item-remove', '×');
      remove.type = 'button';
      remove.setAttribute('aria-label', '刪除這一項');
      remove.addEventListener('click', () => { if (items.querySelectorAll('.claim-row').length > 1) row.remove(); recalc(); });
      row.append(mk('name', 'text', '品名／事由，例：A4 影印紙', '品名'), mk('amount', 'text', '金額', '金額'), mk('spent', 'date', '', '消費日期'), type, task, remove);
      items.append(row);
      // 被退回的單按「修改後重送」時，把原本填的帶回來，不用重新 key 一次
      if (data) {
        const put = (f, v) => { const node = row.querySelector('[data-f="' + f + '"]'); if (node) node.value = v == null ? '' : String(v); };
        put('name', data.name);
        put('amount', data.amount ? Math.round(Number(data.amount) || 0) : '');
        put('spent', data.spent);
        put('receiptType', data.receiptType);
        put('task', data.task);
      }
      if (focus) row.querySelector('[data-f="name"]').focus(); // 按「＋ 新增一項」後游標直接到新列的品名
    };
    $('claimAddItem').addEventListener('click', () => addRow(true));
    const renderMine = (list) => {
      $('claimMine').replaceChildren(...list.map((c) => {
        const li = el('li');
        li.textContent = `${c.id}｜${c.submitted}｜${c.items} 項｜${money(c.total)}${c.paidOn ? `｜${c.paidOn} 已付款` : ''}`;
        const tag = el('b', c.status === '已付款' ? 'ok' : '', c.status);
        li.append(tag);
        // 被退回的：把原因寫出來，並且給一顆「修改後重送」（原本填的會帶進上面的表單）
        if (c.reason) li.append(el('span', 'claim-reason', `　退回原因：${c.reason}`));
        if (c.canRedo) {
          const again = el('button', 'small-btn', '修改後重送');
          again.type = 'button';
          again.style.marginLeft = '8px';
          again.addEventListener('click', () => startRedo(c.id, again));
          li.append(again);
        }
        return li;
      }));
      $('claimMineEmpty').hidden = list.length > 0;
    };

    // 正在修改哪一張被退回的單（null＝送新的）
    let redo = null;
    const paintRedo = () => {
      const boxNode = $('claimRedoNote');
      const title = $('claimFormTitle');
      if (!redo) {
        if (boxNode) { boxNode.hidden = true; boxNode.replaceChildren(); }
        if (title) title.textContent = '新增請款單';
        return;
      }
      if (title) title.textContent = `修改退回的請款單 ${redo.id}`;
      if (!boxNode) return;
      boxNode.replaceChildren();
      boxNode.append(el('strong', '', `正在修改退回的 ${redo.id}`));
      boxNode.append(el('p', '', `${redo.reason ? `退回原因：${redo.reason}。` : ''}下面已經帶好你原本填的內容，改好再按「送出請款」就好。送出後會是一張新的請款單號，原本那張會標記成「已修改後重送」。`));
      const stop = el('button', 'small-btn', '不改了，清空表單');
      stop.type = 'button';
      stop.addEventListener('click', () => {
        redo = null;
        items.replaceChildren();
        addRow();
        $('claimNote').value = '';
        recalc();
        paintRedo();
      });
      boxNode.append(stop);
    };

    // 按「修改後重送」：把那張單原本填的撇回來填進表單
    const startRedo = async (id, button) => {
      const error = $('claimError');
      error.hidden = true;
      setBusy(button, true);
      const r = await api({ action: 'claimRedoData', token: session.token, fields: { id: id } });
      setBusy(button, false);
      if (!r.ok) { error.textContent = errorMessage(r.error); error.hidden = false; return; }
      redo = r;
      items.replaceChildren();
      (r.items || []).forEach((it) => addRow(false, it));
      if (!items.children.length) addRow();
      $('claimNote').value = r.note || '';
      const pick = document.querySelector(`#claimForm [name="method"][value="${r.method}"]`);
      if (pick) pick.checked = true;
      $('claimSuccess').classList.remove('visible');
      recalc();
      paintRedo();
      $('claimFormTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    const boot = async () => {
      $('claimGreeting').textContent = '載入中…';
      const r = await api({ action: 'claimHome', token: session.token });
      if (!r.ok) {
        if (r.error === 'unauthorized') { $('claimGuest').hidden = false; claimBoard.hidden = true; $('claimGuest').querySelector('p').textContent = session.audience === 'member' ? '這個會員帳號沒有秘書處請款的權限（要列在管理員名單）。志工請到志工專區登入。' : '登入已過期，請重新登入。'; return; }
        $('claimGreeting').textContent = '資料暫時載入不了，請稍後再重新整理一次。';
        return;
      }
      home = r;
      claimBoard.hidden = false;
      $('claimGreeting').textContent = `${r.name} 您好，您是以「${r.kind}」身分請款。`;
      $('claimReceiptAddress').textContent = r.receiptAddress || '（請洽秘書長）';
      $('claimTaskList').replaceChildren(...(r.tasks || []).map((t) => new Option(t)));
      if (!items.children.length) addRow();
      recalc();
      renderMine(r.mine || []);
    };
    $('claimForm').addEventListener('submit', async (event) => {
      event.preventDefault();
      const error = $('claimError');
      error.hidden = true;
      $('claimSuccess').classList.remove('visible');
      const rows = Array.from(items.querySelectorAll('.claim-row')).map((row) => ({
        name: row.querySelector('[data-f="name"]').value.trim(), amount: row.querySelector('[data-f="amount"]').value, spent: row.querySelector('[data-f="spent"]').value,
        receiptType: row.querySelector('[data-f="receiptType"]').value, task: row.querySelector('[data-f="task"]').value.trim(),
      })).filter((it) => it.name || it.amount || it.spent);
      const fail = (code) => { error.textContent = errorMessage(code); error.hidden = false; error.scrollIntoView?.({ behavior: 'smooth', block: 'center' }); };
      if (!rows.length || !rows[0].task) return fail('missing_fields');
      if (rows.some((it) => !it.name || !(Number(it.amount) > 0) || !it.spent)) return fail('missing_fields');
      const button = event.target.querySelector('[type="submit"]');
      setBusy(button, true);
      const r = await api({ action: 'claimSubmit', token: session.token, fields: { items: rows, method: event.target.querySelector('[name="method"]:checked').value, note: $('claimNote').value, redoOf: redo ? redo.id : '' } });
      setBusy(button, false);
      if (!r.ok) return fail(r.error);
      items.replaceChildren();
      addRow();
      $('claimNote').value = '';
      recalc();
      $('claimSuccess').textContent = (r.redoOf ? `已經把 ${r.redoOf} 修改後重新送出，新的單號是 ${r.claimId}，` : `已送出請款單 ${r.claimId}，`) + `共 ${money(r.total)}。秘書處逐項審核後會通知你；請記得把單據正本交給秘書長。`;
      redo = null;
      paintRedo();
      $('claimSuccess').classList.add('visible');
      boot();
    });
    boot();
  }
}

// ── 我的器材（志工專區與會員專區共用，見 equipment.html）──
const equipBoard = document.getElementById('equipBoard');
if (equipBoard) {
  const EQ_V_KEY = 'volunteerSession';
  const EQ_M_KEY = 'memberSession';
  const guestBox = document.getElementById('equipGuest');
  const greeting = document.getElementById('equipGreeting');
  const globalError = document.getElementById('equipGlobalError');
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };

  // 同一個瀏覽器可能同時登著志工與會員：從會員專區連過來（?as=member）就用會員身分，
  // 從志工專區連過來（?as=volunteer）用志工身分；沒帶參數時志工優先
  const readSession = (key, audience) => {
    try {
      const s = JSON.parse(localStorage.getItem(key));
      if (s && s.token) return { token: s.token, audience };
    } catch {
      /* 忽略壞掉的 localStorage 內容 */
    }
    return null;
  };
  const getEquipSession = () => {
    const as = new URLSearchParams(location.search).get('as');
    const order = as === 'member' ? [[EQ_M_KEY, 'member'], [EQ_V_KEY, 'volunteer']] : [[EQ_V_KEY, 'volunteer'], [EQ_M_KEY, 'member']];
    for (const [key, audience] of order) {
      const s = readSession(key, audience);
      if (s) return s;
    }
    return null;
  };

  const session = getEquipSession();
  const token = session ? session.token : '';
  if (!session) {
    guestBox.hidden = false;
    equipBoard.hidden = true;
  } else {
    guestBox.hidden = true;
    equipBoard.hidden = false;
    document.getElementById('equipMemberHint').hidden = session.audience !== 'member';
    boot();
  }

  const STATUS_CLASS = {
    申請中: 'state-wait', 已核准: 'state-wait', 借出中: 'state-ok', 歸還申請: 'state-wait',
    已歸還: 'state-ok', 轉保管: 'state-ok', 不核准: 'state-no', 取消: 'state-no',
  };
  const ACTION_LABELS = {
    cancel: '取消申請', approve: '核准', reject: '不核准', pickedUp: '已取件', delivered: '已交付',
    returnRequest: '我要歸還', keepApprove: '同意留用', keepReject: '不同意留用', receiveConfirm: '已收到',
  };
  const RETURN_METHOD_LABELS = { toHolder: '還給保管人', toPerson: '還給指定的人', keep: '留在我這裡' };

  let lastView = null;

  const makeSimpleButton = (item, action) => {
    const btn = el('button', 'small-btn', ACTION_LABELS[action] || action);
    btn.type = 'button';
    btn.addEventListener('click', () => runAction(item.rowNumber, action));
    return btn;
  };

  // 不核准／不同意留用：按下去先展開一個可以填原因（選填）的小表單，再按一次才真的送出
  const makeReasonButton = (item, action) => {
    const wrap = el('span', 'equip-inline');
    const btn = el('button', 'small-btn', ACTION_LABELS[action]);
    btn.type = 'button';
    const box = el('span', 'equip-inline-form');
    box.hidden = true;
    const input = el('input');
    input.type = 'text';
    input.placeholder = '原因（選填）';
    const ok = el('button', 'small-btn', '確認送出');
    ok.type = 'button';
    ok.addEventListener('click', () => runAction(item.rowNumber, action, { reason: input.value }));
    box.append(input, ok);
    btn.addEventListener('click', () => (box.hidden = !box.hidden));
    wrap.append(btn, box);
    return wrap;
  };

  // 我要歸還：選「還給保管人」「還給指定的人」，志工才會多一個「留在我這裡」
  const makeReturnButton = (item) => {
    const wrap = el('span', 'equip-inline');
    const btn = el('button', 'small-btn', ACTION_LABELS.returnRequest);
    btn.type = 'button';
    const box = el('span', 'equip-inline-form');
    box.hidden = true;
    const select = el('select');
    select.append(new Option(RETURN_METHOD_LABELS.toHolder, 'toHolder'), new Option(RETURN_METHOD_LABELS.toPerson, 'toPerson'));
    if (lastView && lastView.canKeep) select.append(new Option(RETURN_METHOD_LABELS.keep, 'keep'));
    const recipientSelect = el('select');
    recipientSelect.hidden = true;
    ((lastView && lastView.recipients) || []).forEach((name) => recipientSelect.append(new Option(name, name)));
    select.addEventListener('change', () => (recipientSelect.hidden = select.value !== 'toPerson'));
    const ok = el('button', 'small-btn', '確認送出');
    ok.type = 'button';
    ok.addEventListener('click', () => runAction(item.rowNumber, 'returnRequest', { method: select.value, recipient: recipientSelect.value }));
    box.append(select, recipientSelect, ok);
    btn.addEventListener('click', () => (box.hidden = !box.hidden));
    wrap.append(btn, box);
    return wrap;
  };

  const renderEquipRow = (item, opts) => {
    opts = opts || {};
    const row = el('div', 'equip-row' + (item.overdueDays ? ' is-overdue' : ''));
    const head = el('div', 'equip-head');
    head.append(el('strong', '', item.quantity ? `${item.item} × ${item.quantity}` : item.item));
    head.append(el('span', `task-state ${STATUS_CLASS[item.status] || 'state-wait'}`, item.status));
    row.append(head);

    const meta = [];
    if (opts.showBorrower) meta.push(`借用人：${item.borrower}${item.borrowerRole ? `（${item.borrowerRole}）` : ''}`);
    if (item.purpose) meta.push(`用途：${item.purpose}`);
    if (item.booking) meta.push(`時間：${item.pickup} ${item.startTime}–${item.endTime}${item.people ? `（約 ${item.people} 人）` : ''}${item.host ? `・主持人 ${item.host}` : ''}`);
    else {
      if (item.pickup) meta.push(`取件：${item.pickup}`);
      if (item.due) meta.push(`歸還：${item.due}`);
    }
    if (item.holder) meta.push(`保管人：${item.holder}`);
    if (item.status === '歸還申請' && item.recipient) meta.push(`歸還方式：${item.returnMethod}${item.returnMethod === RETURN_METHOD_LABELS.keep ? '' : `（給 ${item.recipient}）`}`);
    if (meta.length) row.append(el('p', 'equip-meta', meta.join('｜')));
    if (item.overdueDays) row.append(el('p', 'warn', `已逾期 ${item.overdueDays} 天，請盡快處理`));
    if (item.booking && item.meetUrl) {
      const link = el('a', 'btn btn-primary meet-link', '進入 Google Meet');
      link.href = item.meetUrl; link.target = '_blank'; link.rel = 'noopener';
      row.append(link, el('p', 'equip-meta', '把這個連結轉給與會者即可；時間到直接進入，不用等主持人。'));
    }

    const actions = el('div', 'equip-actions');
    (item.actions || []).forEach((action) => {
      if (action === 'reject' || action === 'keepReject') actions.append(makeReasonButton(item, action));
      else if (action === 'returnRequest') actions.append(makeReturnButton(item));
      else actions.append(makeSimpleButton(item, action));
    });
    if (actions.children.length) row.append(actions);
    return row;
  };

  const renderList = (containerId, items, opts) => {
    const box = document.getElementById(containerId);
    if (!box) return;
    box.replaceChildren(...items.map((item) => renderEquipRow(item, opts)));
  };

  // 新增申請：跟志工專區舊版一樣，像購物車勾選、調整數量
  // 線上會議室（預約制）：不是數量，而是日期＋起訖時間
  const renderBookingRow = (item) => {
    const row = el('div', 'cart-row booking-row');
    const info = el('div');
    info.append(el('strong', '', item.name), el('small', '', '預約制：填日期與時間，一次最長 ' + ((lastView && lastView.bookingMaxHours) || 4) + ' 小時；核准後會收到 Google Meet 連結'));
    const taken = ((lastView && lastView.booked) || []).filter((b) => b.item === item.name);
    if (taken.length) info.append(el('small', 'booking-taken', '已被預約：' + taken.map((b) => b.label).join('、')));
    const fields = el('div', 'booking-fields');
    const mk = (type, f, label, extra) => { const i = el('input'); i.type = type; i.dataset.bookingField = f; i.setAttribute('aria-label', label); Object.assign(i, extra || {}); return i; };
    const date = mk('date', 'date', item.name + ' 日期');
    const start = mk('time', 'start', '開始時間', { step: 300 });
    const end = mk('time', 'end', '結束時間', { step: 300 });
    const people = mk('number', 'people', '預計人數', { min: 1, placeholder: '人數' });
    const host = mk('email', 'host', '主持人 Google 帳號', { placeholder: '主持人 Google 帳號（選填）', autocomplete: 'email' });
    const use = el('label', 'choice booking-on');
    const box = el('input'); box.type = 'checkbox'; box.dataset.bookingItem = item.name;
    use.append(box, el('span', '', '我要預約'));
    fields.append(use, date, el('span', 'booking-sep', '從'), start, el('span', 'booking-sep', '到'), end, people, host);
    fields.append(el('small', 'booking-help', '填了 Google 帳號會設成共同主持人，才能錄影、開分組討論室；沒填只能一般參加。結束後 10 分鐘會議室自動關閉。'));
    [date, start, end, people, host].forEach((i) => i.addEventListener('input', () => { box.checked = Boolean(date.value || start.value || end.value); row.classList.toggle('in-cart', box.checked); }));
    box.addEventListener('change', () => row.classList.toggle('in-cart', box.checked));
    row.append(info, fields);
    return row;
  };

  // 同前綴（「印章：」）的品項折成一組，加「整組借」
  const groupKey = (name) => { const m = /^([^：:]+)[：:]/.exec(name); return m ? m[1] : ''; };
  const renderCatalog = (items) => {
    const list = document.getElementById('equipCartList');
    const counts = {};
    items.forEach((it) => { const k = groupKey(it.name); if (k && !it.booking) counts[k] = (counts[k] || 0) + 1; });
    const seen = {};
    const nodes = [];
    items.forEach((item) => {
      if (item.booking) { nodes.push(renderBookingRow(item)); return; }
      const k = groupKey(item.name);
      if (k && counts[k] > 1 && !seen[k]) {
        seen[k] = true;
        const head = el('div', 'cart-group');
        head.append(el('strong', '', k + '（共 ' + counts[k] + ' 項，可單借）'));
        const all = el('button', 'small-btn', '整組借');
        all.type = 'button';
        all.addEventListener('click', () => {
          list.querySelectorAll('[data-cart-item]').forEach((q) => { if (groupKey(q.dataset.cartItem) === k) { q.value = Math.min(Number(q.max) || 1, 1); q.dispatchEvent(new Event('input', { bubbles: true })); } });
        });
        head.append(all);
        nodes.push(head);
      }
      nodes.push(renderCartRow(item, k && counts[k] > 1));
    });
    list.replaceChildren(...nodes);
    document.getElementById('equipCartEmpty').hidden = items.length > 0;
  };

  const renderCartRow = (item, grouped) => {
    const locked = session.audience === 'member' && item.lendable === false; // 上官網但不開放會員借：只供參考
    const row = el('div', 'cart-row' + (grouped ? ' is-grouped' : '') + (locked ? ' is-locked' : ''));
        const info = el('div');
        info.append(el('strong', '', item.name), el('small', '', [item.quantity ? `現有 ${item.quantity}` : '', item.place, locked ? '志工限定，會員不開放借用' : ''].filter(Boolean).join('｜')));
        if (locked) { row.append(info); return row; }
        const stepper = el('div', 'stepper');
        const minus = el('button', '', '−');
        const plus = el('button', '', '＋');
        const qty = el('input');
        [minus, plus].forEach((b) => (b.type = 'button'));
        qty.type = 'number';
        qty.min = 0;
        qty.max = item.quantity || 99;
        qty.value = 0;
        qty.dataset.cartItem = item.name;
        qty.setAttribute('aria-label', `${item.name} 數量`);
        const bump = (n) => {
          qty.value = Math.min(Number(qty.max), Math.max(0, (Number(qty.value) || 0) + n));
          row.classList.toggle('in-cart', Number(qty.value) > 0);
        };
        minus.addEventListener('click', () => bump(-1));
        plus.addEventListener('click', () => bump(1));
        qty.addEventListener('input', () => bump(0));
        stepper.append(minus, qty, plus);
        row.append(info, stepper);
        return row;
  };

  const render = (data) => {
    lastView = data;
    greeting.textContent = (session.audience === 'member' ? '你目前以會員身分登入，標示「志工限定」的品項只供參考、不能選。' : '') + (data.isManager ? '你同時是器材管理志工，下面多了一個管理區。' : '需要什麼器材，從下面的清單勾選送出就好。');
    renderCatalog(data.catalog || []);
    renderList('equipMineList', data.mine || [], { showBorrower: false });
    document.getElementById('equipMineEmpty').hidden = (data.mine || []).length > 0;
    document.getElementById('equipKeepBox').hidden = !(data.keeping || []).length;
    renderList('equipKeepList', data.keeping || [], { showBorrower: true });
    const manageBox = document.getElementById('equipManageBox');
    manageBox.hidden = !data.managing;
    if (data.managing) {
      ['pending', 'out', 'returning'].forEach((key) => {
        const box = manageBox.querySelector(`[data-manage="${key}"]`);
        box.replaceChildren(...(data.managing[key] || []).map((item) => renderEquipRow(item, { showBorrower: true })));
      });
    }
  };

  function boot() {
    greeting.textContent = '載入中…';
    api({ action: 'equipmentHome', token }).then((result) => {
      if (result.ok) return render(result);
      if (result.error === 'unauthorized') {
        guestBox.hidden = false;
        equipBoard.hidden = true;
        return;
      }
      greeting.textContent = '資料暫時載入不了，請稍後再重新整理一次。';
    });
  }

  async function runAction(rowNumber, step, extra) {
    globalError.hidden = true;
    const payload = Object.assign({ action: 'equipmentAction', token, rowNumber, step }, extra || {});
    const result = await api(payload);
    if (result.ok) return render(result);
    if (result.error === 'unauthorized') {
      guestBox.hidden = false;
      equipBoard.hidden = true;
      return;
    }
    globalError.textContent = errorMessage(result.error);
    globalError.hidden = false;
  }

  document.querySelectorAll('[data-manage-tab]').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('[data-manage-tab]').forEach((t) => t.classList.toggle('active', t === tab));
      document.querySelectorAll('[data-manage]').forEach((box) => (box.hidden = box.dataset.manage !== tab.dataset.manageTab));
    });
  });

  const requestForm = document.getElementById('equipRequestForm');
  const reqError = document.getElementById('equipReqError');
  const reqSuccess = document.getElementById('equipReqSuccess');
  requestForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    reqError.hidden = true;
    reqSuccess.classList.remove('visible');
    const items = Array.from(requestForm.querySelectorAll('[data-cart-item]'))
      .map((q) => ({ name: q.dataset.cartItem, qty: Number(q.value) || 0 }))
      .filter((it) => it.qty > 0);
    const bookings = Array.from(requestForm.querySelectorAll('[data-booking-item]:checked')).map((box) => {
      const row = box.closest('.booking-row');
      const f = (name) => row.querySelector(`[data-booking-field="${name}"]`).value;
      return { name: box.dataset.bookingItem, date: f('date'), start: f('start'), end: f('end'), people: f('people'), host: f('host') };
    });
    const purpose = document.getElementById('eqPurpose').value;
    const pickup = document.getElementById('eqPickup').value;
    const due = document.getElementById('eqDue').value;
    const fail = (code) => { reqError.textContent = errorMessage(code); reqError.hidden = false; };
    if ((!items.length && !bookings.length) || !purpose.trim()) return fail('missing_fields');
    if (items.length && (!pickup || !due)) return fail('missing_fields');
    if (bookings.some((b) => !b.date || !b.start || !b.end)) return fail('booking_invalid');
    const button = requestForm.querySelector('[type="submit"]');
    setBusy(button, true);
    const result = await api({ action: 'equipmentRequest', token, purpose, pickup, due, items, bookings });
    setBusy(button, false);
    if (!result.ok) {
      if (result.error === 'unauthorized') {
        guestBox.hidden = false;
        equipBoard.hidden = true;
        return;
      }
      reqError.textContent = errorMessage(result.error);
      reqError.hidden = false;
      return;
    }
    requestForm.reset();
    render(result);
    reqSuccess.classList.add('visible');
  });
}

// ── 入會費線上繳費（pay.html?no=J…）──
const payCard = document.getElementById('payCard');
if (payCard) {
  const no = (new URLSearchParams(location.search).get('no') || '').trim();
  const status = document.getElementById('payStatus');
  const error = document.getElementById('payError');
  const showError = (code) => { status.hidden = true; error.textContent = code === 'not_found' ? '找不到這筆繳費資料，可能已經繳清或連結不完整；請用繳費通知裡的連結，或洽 LINE「寓委聯小幫手」。' : errorMessage(code); error.hidden = false; };
  const money = (n) => `NT$ ${Number(n).toLocaleString('en-US')}`;
  const goPay = (pay) => {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = pay.url;
    Object.entries(pay.fields).forEach(([name, value]) => form.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value })));
    document.body.append(form);
    form.submit();
  };
  // 訂單補繳（no 長得像 B261009019S1）：同一頁，但沒有紀念品，標題與完成文字不同
  const surcharge = /^B\d{9}S\d+$/i.test(no);
  if (surcharge) {
    document.getElementById('giftBox').hidden = true;
    const paidBox = document.getElementById('payPaid');
    paidBox.querySelector('h3').textContent = '這筆補繳已經付清';
    paidBox.querySelector('p').textContent = '謝謝您，我們會儘快重新寄出；有問題請洽 LINE「寓委聯小幫手」。';
  }
  if (!no) showError('not_found');
  else if (surcharge) api({ action: 'orderExtraPay', no }).then((result) => {
    if (!result.ok) return showError(result.error);
    status.hidden = true;
    if (result.paid) { document.getElementById('payPaid').hidden = false; return; }
    document.getElementById('payTitle').textContent = `${result.label} 補繳`;
    document.getElementById('payItems').replaceChildren(...result.items.map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
    document.getElementById('payMethods').textContent = result.methods.join('、');
    document.getElementById('payTotal').textContent = money(result.total);
    document.getElementById('payInfo').hidden = false;
    document.getElementById('payGo').addEventListener('click', async () => {
      error.hidden = true;
      const button = document.getElementById('payGo');
      setBusy(button, true);
      const r = await api({ action: 'orderExtraPay', no, start: true });
      setBusy(button, false);
      if (!r.ok) return showError(r.error);
      if (r.paid) { document.getElementById('payInfo').hidden = true; document.getElementById('payPaid').hidden = false; return; }
      goPay(r.pay);
    });
  });
  else api({ action: 'joinPay', no }).then((result) => {
    if (!result.ok) return showError(result.error);
    status.hidden = true;
    if (result.paid) { document.getElementById('payPaid').hidden = false; return; }
    document.getElementById('payTitle').textContent = `${result.label}（${result.type}）的入會費用`;
    document.getElementById('payItems').replaceChildren(...result.items.map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
    document.getElementById('payMethods').textContent = result.methods.join('、');
    document.getElementById('payInfo').hidden = false;

    // 紀念品：勾了才出現地址與加購；金額即時加總
    const gift = result.gift || { shipping: 50, price: 100, name: '新手委員教戰手冊', maxExtra: 20 };
    const $ = (id) => document.getElementById(id);
    $('giftName').textContent = gift.name;
    $('giftShip').textContent = gift.shipping;
    $('giftShip2').textContent = gift.shipping;
    $('giftPrice').textContent = gift.price;
    $('giftExtra').max = gift.maxExtra;
    const city = $('giftCity'), district = $('giftDistrict'), zip = $('giftZip');
    if (typeof TW_ZIP !== 'undefined') {
      city.replaceChildren(new Option('請選擇', ''), ...Object.keys(TW_ZIP).map((c) => new Option(c, c)));
      city.addEventListener('change', () => { district.replaceChildren(new Option('請選擇', ''), ...(TW_ZIP[city.value] || []).map(([n]) => new Option(n, n))); zip.value = ''; });
      district.addEventListener('change', () => { const hit = (TW_ZIP[city.value] || []).find(([n]) => n === district.value); zip.value = hit ? hit[1] : ''; });
    }
    const giftOn = () => $('giftWant').checked;
    const extra = () => Math.min(gift.maxExtra, Math.max(0, Math.floor(Number($('giftExtra').value) || 0)));
    const recalc = () => {
      $('giftFields').hidden = !giftOn();
      const lines = [];
      let total = result.fee != null ? result.fee : result.total;
      if (giftOn()) {
        lines.push(`紀念品《${gift.name}》1 本 0 元＋運費 ${gift.shipping} 元`);
        total += gift.shipping;
        if (extra()) { lines.push(`加購 ${extra()} 本 × ${gift.price} 元 = ${extra() * gift.price} 元`); total += extra() * gift.price; }
      }
      $('payExtra').replaceChildren(...lines.map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
      $('payTotal').textContent = money(total);
    };
    ['giftWant', 'giftExtra'].forEach((id) => $(id).addEventListener('input', recalc));
    $('giftWant').addEventListener('change', recalc);
    recalc();

    $('payGo').addEventListener('click', async () => {
      error.hidden = true;
      if (giftOn() && (!city.value || !district.value || !$('giftAddress').value.trim())) return showError('missing_fields');
      const button = $('payGo');
      setBusy(button, true);
      const r = await api({ action: 'joinPay', no, start: true, gift: giftOn(), extra: extra(), city: city.value, district: district.value, zip: zip.value, address: $('giftAddress').value.trim() });
      setBusy(button, false);
      if (!r.ok) return showError(r.error);
      if (r.paid) { $('payInfo').hidden = true; $('payPaid').hidden = false; return; }
      goPay(r.pay);
    });
  });
}

// ── 書籍訂購 ──
const orderForm = document.querySelector('[data-order]');
if (orderForm) {
  const money = (n) => `NT$ ${Number(n).toLocaleString('en-US')}`;
  let config = { price: 180, memberPrice: 100, products: [{ key: 'v2', name: '新手委員教戰手冊（第二版）', price: 180, memberPrice: 100, stock: null }, { key: 'v1', name: '新手委員教戰手冊（第一版）', price: 170, memberPrice: 90, stock: null }], defaultProduct: 'v2', maxQuantity: 50, shipping: { post: { label: '郵局寄送', fee: 50, max: 20 }, cvs: { label: '7-11 店到店', fee: 60, max: 20 }, meet: { label: '面交', fee: 0, max: 50 } }, payments: ['transfer'] };
  const maxFor = () => config.shipping[val('shipping')]?.max || config.maxQuantity;
  const orderError = orderForm.querySelector('[data-order-error]');
  const qty = orderForm.querySelector('[name="quantity"]');
  const val = (name) => orderForm.querySelector(`[name="${name}"]:checked`)?.value;

  const refresh = () => {
    const member = val('buyer') === 'member';
    const shipping = val('shipping');
    const n = Math.min(maxFor(), Math.max(1, Math.floor(Number(qty.value)) || 1));
    qty.max = maxFor();
    if (Number(qty.value) > maxFor()) qty.value = maxFor();
    const product = (config.products || []).find((p) => p.key === val('product')) || config.products?.[0] || config;
    const volunteer = orderForm.querySelector('[name="volunteer"]')?.checked;
    const vd = config.volunteerDiscount || { member: 10, general: 20 };
    const listPrice = member ? product.memberPrice : product.price;
    const discount = volunteer ? (member ? vd.member : vd.general) : 0;
    const unit = Math.max(0, listPrice - discount);
    const fee = config.shipping[shipping].fee;
    orderForm.querySelector('[data-unit="general"]').textContent = product.price;
    orderForm.querySelector('[data-unit="member"]').textContent = product.memberPrice;
    // 庫存：這個版本有銷售紀錄表才顯示；售完就不能送出
    const stockEl = document.getElementById('orderStock');
    const submit = orderForm.querySelector('[type="submit"]');
    if (stockEl) {
      stockEl.hidden = product.stock == null;
      stockEl.classList.toggle('is-soldout', product.stock === 0);
      stockEl.textContent = product.stock === 0 ? '這個版本目前已售完。' : product.stock != null ? `目前庫存 ${product.stock} 本` : '';
      submit.disabled = product.stock === 0;
    }
    document.getElementById('sumBooks').textContent = `${product.name ? product.name.replace('新手委員教戰手冊', '') + ' ' : ''}${money(unit)} × ${n}${discount ? `（原價 ${money(listPrice)}，志工折 ${money(discount)}）` : ''}`;
    document.getElementById('sumShipping').textContent = `${config.shipping[shipping].label} ${money(fee)}`;
    document.getElementById('sumTotal').textContent = money(unit * n + fee);
    // 依選項顯示對應欄位；隱藏的欄位停用，才不會被當成必填
    orderForm.querySelectorAll('[data-show]').forEach((box) => {
      const [field, value] = box.dataset.show.split('=');
      const box2 = orderForm.querySelector(`[name="${field}"][type="checkbox"]`);
      const active = box2 ? (box2.checked ? 'on' : 'off') === value : val(field) === value;
      box.hidden = !active;
      box.querySelectorAll('input, select').forEach((el) => (el.disabled = !active));
    });
    orderForm.querySelectorAll('[data-payment]').forEach((el) => (el.hidden = !config.payments.includes(el.dataset.payment)));
    if (config.onlineMethods && config.onlineMethods.length) document.getElementById('onlineMethods').textContent = config.onlineMethods.join('、') + '，付款完成即自動確認';
  };

  orderForm.addEventListener('input', refresh);
  orderForm.querySelectorAll('[data-step]').forEach((button) => {
    button.addEventListener('click', () => {
      qty.value = Math.min(maxFor(), Math.max(1, (Math.floor(Number(qty.value)) || 1) + Number(button.dataset.step)));
      refresh();
    });
  });
  api({ action: 'orderConfig' }).then((result) => {
    if (result.ok) config = result;
    document.querySelectorAll('[data-fee]').forEach((el) => (el.textContent = config.shipping[el.dataset.fee]?.fee ?? el.textContent));
    document.querySelectorAll('[data-max]').forEach((el) => (el.textContent = config.shipping[el.dataset.max]?.max ?? el.textContent));
    if (config.volunteerDiscount) Object.keys(config.volunteerDiscount).forEach((k) => { const el = orderForm.querySelector(`[data-vol-discount="${k}"]`); if (el) el.textContent = config.volunteerDiscount[k]; });
    (config.products || []).forEach((p) => { orderForm.querySelector(`[data-product-price="${p.key}"]`) && (orderForm.querySelector(`[data-product-price="${p.key}"]`).textContent = p.price); orderForm.querySelector(`[data-product-member="${p.key}"]`) && (orderForm.querySelector(`[data-product-member="${p.key}"]`).textContent = p.memberPrice); });
    refresh();
  });
  refresh();

  // 從課程報名頁過來（order.html?shipping=meet&event=活動代號）：先選好「面交」，備註帶活動代號，活動當天交書
  const presetShipping = new URLSearchParams(location.search).get('shipping');
  if (presetShipping && config.shipping[presetShipping]) {
    const radio = orderForm.querySelector(`[name="shipping"][value="${presetShipping}"]`);
    if (radio) { radio.checked = true; refresh(); }
    const eventId = new URLSearchParams(location.search).get('event');
    const note = orderForm.querySelector('[name="note"]');
    if (eventId && note && !note.value) note.value = `活動當天面交（活動代號 ${eventId}）`;
  }

  // ── 郵局寄送：選縣市 → 區域下拉跟著換 → 郵遞區號自動帶入（資料在 assets/tw-zip.js）──
  const citySelect = orderForm.querySelector('[name="city"]');
  const districtSelect = orderForm.querySelector('[name="district"]');
  const zipInput = orderForm.querySelector('[name="zip"]');
  if (citySelect && districtSelect && typeof TW_ZIP !== 'undefined') {
    const fillDistricts = () => {
      const list = TW_ZIP[citySelect.value] || [];
      districtSelect.replaceChildren(new Option(list.length ? '請選擇' : '先選縣市', ''), ...list.map(([name, zip]) => new Option(name, name, false, false)));
      zipInput.value = '';
    };
    citySelect.addEventListener('change', fillDistricts);
    districtSelect.addEventListener('change', () => {
      const hit = (TW_ZIP[citySelect.value] || []).find(([name]) => name === districtSelect.value);
      zipInput.value = hit ? hit[1] : '';
    });
    fillDistricts();
  }

  // ── 7-11 取件門市：開官方電子地圖選，選完由後端頁面帶回 order.html?pickstore=店號|店名|地址 ──
  const storeInput = orderForm.querySelector('[name="store"]');
  const applyStore = (id, name, address) => {
    storeInput.value = name;
    document.getElementById('o-storeId').value = id;
    document.getElementById('o-storeAddress').value = address;
    const info = document.getElementById('storeInfo');
    info.textContent = `店號 ${id}・${address}`;
    info.hidden = !id;
  };
  const picked = new URLSearchParams(location.search).get('pickstore');
  if (picked) {
    const [id, name, address] = picked.split('|');
    if (window.opener && !window.opener.closed) {
      // 這是地圖的彈出視窗：把結果交給原本的訂購頁，然後關掉自己
      window.opener.postMessage({ type: 'cvs-store', id, name, address }, location.origin);
      window.close();
    } else {
      // 沒有 opener（彈出視窗被擋、改在同一分頁開）：直接填在這一頁
      orderForm.querySelector('[name="shipping"][value="cvs"]').checked = true;
      refresh();
      applyStore(id, name, address);
    }
  }
  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin || !event.data || event.data.type !== 'cvs-store') return;
    applyStore(event.data.id, event.data.name, event.data.address);
  });
  document.getElementById('pickStore')?.addEventListener('click', () => {
    const callback = `${API_URL}?store=pick`;
    const url = `https://emap.presco.com.tw/c2cemap.ashx?eshopid=870&servicetype=1&url=${encodeURIComponent(callback)}`;
    const popup = window.open(url, 'cvsStoreMap', 'width=1000,height=720');
    if (!popup) location.href = url; // 彈出視窗被擋：同一分頁開，選完會帶回這頁
  });
  storeInput?.addEventListener('click', () => document.getElementById('pickStore').click());

  const fail = (code, el) => {
    orderError.textContent = errorMessage(code);
    orderError.hidden = false;
    if (el) {
      el.classList.add('invalid');
      el.focus();
    }
    (el || orderError).scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  };

  orderForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    orderError.hidden = true;
    orderForm.querySelectorAll('.invalid').forEach((el) => el.classList.remove('invalid'));
    const controls = Array.from(orderForm.elements).filter((el) => el.name && !el.disabled);
    const missing = controls.find((el) => el.required && (el.type === 'checkbox' ? !el.checked : !el.value.trim()));
    if (missing) return fail(missing.type === 'checkbox' ? 'missing_consent' : 'missing_fields', missing);
    const phone = orderForm.querySelector('[name="phone"]');
    if (!/^09\d{8}$/.test(phone.value.replace(/\D/g, ''))) return fail('invalid_phone', phone);
    const nameInput = orderForm.querySelector('[name="name"]');
    if (/[ㄅ-ㄯˇˊˋ˙]/.test(nameInput.value) || !/[一-鿿A-Za-z]/.test(nameInput.value)) return fail('invalid_name', nameInput);

    const fields = {};
    controls.forEach((el) => {
      if (el.name === 'website') return;
      if (el.type === 'radio') {
        if (el.checked) fields[el.name] = el.value;
      } else if (el.type === 'checkbox') fields[el.name] = el.checked;
      else fields[el.name] = el.value.trim();
    });

    const button = orderForm.querySelector('[type="submit"]');
    setBusy(button, true);
    const result = await api({ action: 'order', fields, website: orderForm.querySelector('[name="website"]').value });
    setBusy(button, false);
    if (!result.ok) return fail(result.error, result.error === 'member_not_verified' ? orderForm.querySelector('[name="memberId"]') : null);

    if (result.pay) { // 線上付款：帶著藍新要的欄位跳轉到付款頁
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = result.pay.url;
      Object.entries(result.pay.fields).forEach(([name, value]) => form.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value })));
      document.body.append(form);
      form.submit();
      return;
    }
    document.getElementById('doneOrderId').textContent = result.orderId + (result.duplicate ? '（你剛才已經下過這筆，沒有重複建立）' : '');
    document.getElementById('doneTotal').textContent = money(result.total);
    const bank = result.bank || {};
    document.getElementById('doneBank').textContent = bank.account
      ? [`${bank.name}${bank.code ? `（${bank.code}）` : ''}`, `帳號 ${bank.account}`, bank.holder && `戶名 ${bank.holder}`].filter(Boolean).join('\n') // 一項一行，手機上才不會斷在奇怪的地方
      : '匯款帳號請見確認信。';
    document.getElementById('doneMeet').hidden = fields.shipping !== 'meet';
    document.getElementById('reportOrderId').value = result.orderId;
    document.getElementById('reportPhone').value = fields.phone;
    orderForm.closest('[data-order-layout]').hidden = true;
    document.getElementById('orderDone').hidden = false;
    document.getElementById('orderDone').scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  });

  // 回報匯款（下單完成後、或從確認信的連結 order.html?report=訂單編號 進來）
  const reportForm = document.getElementById('reportForm');
  const reportId = new URLSearchParams(location.search).get('report');
  if (reportId) {
    document.getElementById('reportOrderId').value = reportId;
    document.getElementById('reportSection').scrollIntoView?.({ block: 'start' });
  }
  // 線上付款完成後從藍新回來：order.html?paid=訂單編號&status=SUCCESS
  const paidId = new URLSearchParams(location.search).get('paid');
  if (paidId) {
    const ok = new URLSearchParams(location.search).get('status') === 'SUCCESS';
    const note = document.createElement('div');
    note.className = 'panel order-done';
    note.style.marginBottom = '28px';
    note.innerHTML = ok
      ? '<span class="badge badge-teal">付款完成</span><h2>謝謝你的訂購！</h2><p>訂單編號 <b></b>。款項已收到，確認信稍後會寄到你的信箱；選 ATM 轉帳的話，轉帳完成後系統會自動確認。</p>'
      : '<span class="badge badge-red">付款未完成</span><h2>這筆訂單還沒付款</h2><p>訂單編號 <b></b>。你可以重新下單選擇線上付款，或改用銀行轉帳；有問題請洽 LINE「寓委聯小幫手」。</p>';
    note.querySelector('b').textContent = paidId;
    orderForm.closest('[data-order-layout]').before(note);
    note.scrollIntoView?.({ block: 'start' });
  }
  reportForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const box = reportForm.parentElement;
    const success = box.querySelector('.form-success');
    const error = box.querySelector('.form-error');
    success.classList.remove('visible');
    error.hidden = true;
    const button = reportForm.querySelector('[type="submit"]');
    setBusy(button, true);
    const result = await api({
      action: 'orderReport',
      orderId: document.getElementById('reportOrderId').value,
      phone: document.getElementById('reportPhone').value,
      last5: document.getElementById('reportLast5').value,
    });
    setBusy(button, false);
    if (result.ok) {
      success.textContent = result.already ? '這筆訂單已經確認收款了，謝謝！' : '已收到回報，我們對帳後就會出貨，出貨時會再寄信通知你。';
      success.classList.add('visible');
      reportForm.reset();
    } else {
      error.textContent = errorMessage(result.error);
      error.hidden = false;
    }
  });
}

// ── 榮譽志工：照片放在 assets/volunteers/綽號.jpg（或 .png），有就顯示，沒有就用綽號第一個字的頭像 ──
const honorList = document.getElementById('honorList');
if (honorList) {
  const loadPhoto = (slot) => {
    const name = slot.dataset.honorPhoto;
    const tryNext = (exts) => {
      if (!exts.length) return;
      const img = new Image();
      img.alt = `${name}的照片`;
      img.onload = () => slot.replaceChildren(img);
      img.onerror = () => tryNext(exts.slice(1));
      img.src = `assets/volunteers/${encodeURIComponent(name)}.${exts[0]}`;
    };
    tryNext(['jpg', 'png', 'jpeg']);
  };
  const renderHonor = (people) => {
    honorList.replaceChildren(
      ...people.map((person) => {
        const li = document.createElement('li');
        li.className = 'honor-card';
        const slot = document.createElement('span');
        slot.className = 'honor-photo';
        slot.dataset.honorPhoto = person.nickname;
        const initial = document.createElement('b');
        initial.textContent = person.nickname.slice(0, 1);
        slot.append(initial);
        const name = document.createElement('strong');
        name.textContent = person.nickname;
        const award = document.createElement('em');
        award.className = 'honor-award';
        award.textContent = person.award || '';
        const note = document.createElement('small');
        note.textContent = person.note || '';
        li.append(slot, name, award, note);
        return li;
      })
    );
    honorList.querySelectorAll('[data-honor-photo]').forEach(loadPhoto);
  };
  honorList.querySelectorAll('[data-honor-photo]').forEach(loadPhoto);
  api({ action: 'honorRoll' }).then((result) => {
    if (!result.ok || !result.people?.length) return;
    document.getElementById('honorYear').textContent = result.year;
    renderHonor(result.people);
  });
}

// ── 加入志工（volunteer-join.html）──
const volunteerJoinForm = document.getElementById('volunteerJoinForm');
if (volunteerJoinForm) {
  const errorBox = document.getElementById('volunteerJoinError');
  const successBox = document.getElementById('volunteerJoinSuccess');
  const fail = (code, el) => {
    errorBox.textContent = errorMessage(code);
    errorBox.hidden = false;
    el?.focus?.();
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  };

  volunteerJoinForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.hidden = true;
    const missing = Array.from(volunteerJoinForm.querySelectorAll('[required]')).find((el) => (el.type === 'checkbox' ? !el.checked : !el.value.trim()));
    if (missing) return fail(missing.type === 'checkbox' ? 'missing_consent' : 'missing_fields', missing);
    const phone = volunteerJoinForm.querySelector('[name="phone"]');
    if (!/^09\d{8}$/.test(phone.value.replace(/\D/g, ''))) return fail('invalid_phone', phone);

    const data = new FormData(volunteerJoinForm);
    const fields = {};
    ['name', 'nickname', 'phone', 'address', 'email', 'birthday', 'skills', 'hobbies', 'school', 'job'].forEach((key) => { fields[key] = String(data.get(key) || '').trim(); });
    fields.goals = data.getAll('goals');
    const other = String(data.get('goalsOther') || '').trim();
    if (other) fields.goals.push(other);
    if (!fields.goals.length) return fail('missing_goals', volunteerJoinForm.querySelector('[name="goals"]'));
    fields.agreed = '是';

    const button = volunteerJoinForm.querySelector('[type="submit"]');
    setBusy(button, true);
    const result = await api({ action: 'volunteerApply', fields, website: String(data.get('website') || '') });
    setBusy(button, false);
    if (!result.ok) return fail(result.error);
    volunteerJoinForm.hidden = true;
    successBox.classList.add('visible');
    successBox.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  });
}

// ── 課程與活動報名（events.html）──
const eventList = document.getElementById('eventList');
if (eventList) {
  const $ = (id) => document.getElementById(id);
  const money = (n) => `NT$ ${Number(n).toLocaleString('en-US')}`;
  const params = new URLSearchParams(location.search);
  let events = [];
  let bank = null;
  let online = []; // 開放的線上付款方式名稱；空＝沒開放
  let current = null;

  const feeText = (session) => {
    if (session.memberOnly) return '限會員與志工' + (session.memberFee ? `｜${money(session.memberFee)}` : '｜免費');
    return `會員${session.memberFee ? money(session.memberFee) : '免費'}｜非會員${session.nonMemberFee ? money(session.nonMemberFee) : '免費'}`;
  };
  const seatText = (session) => (session.left == null ? '' : session.left > 0 ? `剩 ${session.left} 個名額` : '已額滿，可登記候補');
  // 卡片上方的時間：各環節時間相同就直接用；不同就取最早開始～最晚結束（「時間」欄寫 09:30-11:30 這種才算得出來）
  const eventTimeText = (sessions) => {
    const times = sessions.map((x) => String(x.time || '').trim()).filter(Boolean);
    if (!times.length) return '';
    if (times.every((t) => t === times[0])) return times[0];
    const parts = times.map((t) => t.match(/(\d{1,2}:\d{2})/g) || []).filter((m) => m.length);
    if (!parts.length) return times.join('、');
    const starts = parts.map((m) => m[0]).sort();
    const ends = parts.map((m) => m[m.length - 1]).sort();
    return `${starts[0]}–${ends[ends.length - 1]}`;
  };
  // 已報名名單（只列勾了「顯示名字」的人；沒人報名就不顯示）
  const attendeeNode = (session) => {
    if (!session.attendeeCount) return null;
    const names = session.attendees || [];
    const more = session.attendeeCount - names.length;
    const text = `已報名 ${session.attendeeCount} 人${names.length ? '：' + names.join('、') + (more > 0 ? ' 等' : '') : ''}${session.waitingCount ? `（另有 ${session.waitingCount} 人候補）` : ''}`; // 沒勾顯示的人只算人數，所以名字後面只寫「等」
    return Object.assign(document.createElement('span'), { className: 'event-attendees', textContent: text });
  };

  const showList = () => {
    current = null;
    $('eventSignup').hidden = true;
    eventList.hidden = false;
    $('eventEmpty').hidden = events.length > 0;
    eventList.replaceChildren(...events.map((event) => {
      const card = document.createElement('article');
      card.className = 'event-card';
      const date = document.createElement('p');
      date.className = 'event-date';
      date.textContent = [`${event.date}（${event.weekday}）`, eventTimeText(event.sessions)].filter(Boolean).join('　');
      const title = document.createElement('h3');
      title.textContent = event.title;
      const place = document.createElement('p');
      place.className = 'event-place';
      place.textContent = event.place;
      const list = document.createElement('ul');
      list.className = 'event-session-list';
      list.append(...event.sessions.map((session) => {
        const li = document.createElement('li');
        const name = document.createElement('strong');
        name.textContent = session.name;
        const meta = document.createElement('span');
        meta.textContent = [session.time, session.speaker && `講師：${session.speaker}`, feeText(session), seatText(session)].filter(Boolean).join('｜');
        li.append(name, meta);
        if (session.note) li.append(Object.assign(document.createElement('span'), { className: 'event-session-note', textContent: session.note }));
        const who = attendeeNode(session);
        if (who) li.append(who);
        return li;
      }));
      const foot = document.createElement('div');
      foot.className = 'event-foot';
      const deadline = document.createElement('small');
      deadline.textContent = event.deadline ? `報名至 ${event.deadline}` : '';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn-primary';
      button.textContent = '我要報名';
      button.addEventListener('click', () => openEvent(event.id, true));
      foot.append(deadline, button);
      card.append(date, title, place, list, foot);
      return card;
    }));
  };

  const updateTotal = () => {
    if (!current) return;
    const insider = Boolean($('evMemberId').value.trim());
    let total = 0;
    $('evSessions').querySelectorAll('[data-session]').forEach((box) => {
      const session = current.sessions[Number(box.dataset.session)];
      const checked = box.querySelector('input[type="checkbox"]').checked;
      const friendsField = box.querySelector('select');
      if (friendsField) friendsField.disabled = !checked;
      if (!checked || (session.left === 0 && session.capacity)) return; // 候補不收費
      const friends = Number(friendsField?.value || 0);
      total += insider ? session.memberFee + Math.max(0, friends - 1) * session.nonMemberFee : (1 + friends) * session.nonMemberFee;
    });
    $('evTotal').textContent = money(total);
  };

  const openEvent = (id, scroll) => {
    current = events.find((event) => event.id === id);
    if (!current) return showList();
    eventList.hidden = true;
    $('eventEmpty').hidden = true;
    $('eventSignup').hidden = false;
    $('eventForm').hidden = false;
    $('eventDone').hidden = true;
    $('eventError').hidden = true;
    $('evTitle').textContent = current.title;
    // 左邊的說明要跟這場活動的設定一致：課程活動表每一個環節都有「可帶朋友人數」，
    // 全部填 0 就是這場不開放帶朋友，說明不能還寫「免費帶 1 位」（2026-11-18 秘書長發現）
    paintFriendStep(current);
    $('evMeta').textContent = [`${current.date}（${current.weekday}）${eventTimeText(current.sessions) ? ' ' + eventTimeText(current.sessions) : ''}`, current.place, current.deadline && `報名至 ${current.deadline}`].filter(Boolean).join('｜');
    $('evBack').hidden = events.length < 2;
    // 活動地點 Google 地圖：課程活動表有填「地址」就用地址，沒有就用「地點」去找
    const mapQuery = (current.address || current.place || '').trim();
    $('evMap').hidden = !mapQuery;
    if (mapQuery) {
      $('evMapFrame').src = `https://www.google.com/maps?q=${encodeURIComponent(mapQuery)}&output=embed&hl=zh-TW`;
      $('evMapLink').href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`;
    }
    $('doneBookLink').href = `order.html?shipping=meet&event=${encodeURIComponent(current.id)}`;
    $('evSessions').replaceChildren(...current.sessions.map((session, i) => {
      const box = document.createElement('div');
      box.className = 'event-session';
      box.dataset.session = i;
      const label = document.createElement('label');
      label.className = 'choice';
      const input = Object.assign(document.createElement('input'), { type: 'checkbox', checked: current.sessions.length === 1 });
      const text = document.createElement('span');
      text.textContent = session.name;
      const small = document.createElement('small');
      small.textContent = [session.time, session.speaker && `講師：${session.speaker}`, feeText(session), seatText(session)].filter(Boolean).join('｜');
      text.append(small);
      if (session.note) text.append(Object.assign(document.createElement('small'), { className: 'event-session-note', textContent: session.note }));
      const who = attendeeNode(session);
      if (who) { who.className = 'event-attendees event-attendees-small'; text.append(who); }
      label.append(input, text);
      box.append(label);
      // 團體會員可以免費帶的人數如果比一般多，選單就開到那麼多（實際身分由後端驗證）
      const seatCap = Math.max(Number(session.maxFriends) || 0, Number(session.groupFree) || 0);
      if (seatCap > 0) {
        const friends = document.createElement('label');
        friends.className = 'event-friends';
        const select = document.createElement('select');
        for (let n = 0; n <= seatCap; n++) select.append(Object.assign(document.createElement('option'), { value: n, textContent: n ? `帶 ${n} 位朋友` : '自己參加' }));
        friends.append('同行', select);
        box.append(friends);
      }
      return box;
    }));
    updateTotal();
    if (scroll) $('eventSignup').scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  $('evBack').addEventListener('click', showList);
  const syncMember = () => {
    const asMember = Boolean($('evMemberId').value.trim());
    $('evGuestFields').hidden = asMember;
    $('evMemberEmail').hidden = !asMember;
    $('evMemberHint').classList.toggle('is-member', asMember);
    updateTotal();
  };
  $('evMemberId').addEventListener('input', syncMember);
  $('evSessions').addEventListener('change', updateTotal);

  $('eventForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorBox = $('eventError');
    errorBox.hidden = true;
    const fail = (code, el) => { errorBox.textContent = errorMessage(code); errorBox.hidden = false; el?.focus?.(); (el || errorBox).scrollIntoView?.({ behavior: 'smooth', block: 'center' }); };
    const sessions = Array.from($('evSessions').querySelectorAll('[data-session]')).filter((box) => box.querySelector('input[type="checkbox"]').checked)
      .map((box) => ({ name: current.sessions[Number(box.dataset.session)].name, friends: Number(box.querySelector('select')?.value || 0) }));
    if (!sessions.length) return fail('no_session_selected', $('evSessions').querySelector('input'));
    const asMember = Boolean($('evMemberId').value.trim());
    const missing = (asMember ? [$('evPhone')] : [$('evPhone'), $('evName'), $('evEmail')]).find((el) => !el.value.trim());
    if (missing) return fail('missing_fields', missing);
    if (!/^09\d{8}$/.test($('evPhone').value.replace(/\D/g, ''))) return fail('invalid_phone', $('evPhone'));
    if (!$('evConsent').checked) return fail('missing_consent', $('evConsent'));

    const button = event.target.querySelector('[type="submit"]');
    setBusy(button, true);
    const result = await api({
      action: 'eventSignup', website: event.target.querySelector('[name="website"]').value,
      fields: { eventId: current.id, sessions, name: asMember ? '' : $('evName').value, phone: $('evPhone').value, email: asMember ? $('evEmail2').value : $('evEmail').value, memberId: $('evMemberId').value, note: $('evNote').value, consent: true, showName: $('evShowName') ? $('evShowName').checked : true },
    });
    setBusy(button, false);
    if (!result.ok) return fail(result.error, result.error === 'member_no_email' ? $('evEmail2') : null);

    $('eventForm').hidden = true;
    $('eventDone').hidden = false;
    const waiting = result.rows.some((row) => row.status === '候補');
    $('doneTitle').textContent = result.total ? '已收到報名，請完成繳費' : waiting && result.rows.every((row) => row.status === '候補') ? '已登記候補' : '報名成功！';
    $('doneId').textContent = [`報名編號 ${result.id}`, result.name && `${result.name}（${result.identity}）`, result.email && `確認信寄到 ${result.email}`].filter(Boolean).join('｜');
    $('doneRows').replaceChildren(...result.rows.map((row) => {
      const li = document.createElement('li');
      li.textContent = `${row.session}：${row.seats} 人${row.fee ? '，' + money(row.fee) : ''}`;
      const tag = document.createElement('b');
      tag.textContent = row.status;
      tag.className = row.status === '報名成功' ? 'ok' : '';
      li.append(tag);
      return li;
    }));
    $('donePay').hidden = !result.total;
    if (result.total) {
      $('donePayTotal').textContent = money(result.total);
      if (bank) {
        $('donePayBank').textContent = `${bank.name}（${bank.code}）`;
        $('donePayAccount').textContent = bank.account;
        $('donePayHolder').textContent = `戶名：${bank.holder}`;
      }
      $('erId').value = result.id;
      $('erPhone').value = $('evPhone').value;
      const methods = result.online || online;
      $('donePayOnline').hidden = !methods.length;
      if (methods.length) $('donePayCard').textContent = `線上付款（${methods.join('、')}）`;
    }
    $('eventDone').scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  });

  // ── 線上刷卡：報名編號＋手機 → 後端回傳藍新表單 → 跳轉付款頁 ──
  const goPay = (pay) => {
    const form = document.createElement('form');
    form.method = 'POST';
    form.action = pay.url;
    Object.entries(pay.fields).forEach(([name, value]) => form.append(Object.assign(document.createElement('input'), { type: 'hidden', name, value })));
    document.body.append(form);
    form.submit();
  };
  const startPay = async (button, errorBox) => {
    errorBox.hidden = true;
    const id = $('erId').value.trim();
    const phone = $('erPhone').value.replace(/\D/g, '');
    const show = (code) => { errorBox.textContent = errorMessage(code); errorBox.hidden = false; errorBox.scrollIntoView?.({ behavior: 'smooth', block: 'center' }); };
    if (!id || !/^09\d{8}$/.test(phone)) return show('missing_fields');
    setBusy(button, true);
    const result = await api({ action: 'eventPay', id, phone });
    if (!result.ok) { setBusy(button, false); return show(result.error); }
    if (result.paid) { setBusy(button, false); return show('already_paid'); }
    goPay(result.pay); // 跳轉中，按鈕維持忙碌狀態
  };
  $('donePayCard').addEventListener('click', (event) => startPay(event.currentTarget, $('eventError')));
  $('erPayCard').addEventListener('click', (event) => startPay(event.currentTarget, $('eventReportError')));
  $('donePayCopy').addEventListener('click', async (event) => {
    try { await navigator.clipboard.writeText($('donePayAccount').textContent); event.target.textContent = '已複製'; } catch { event.target.textContent = '請長按帳號複製'; }
    setTimeout(() => (event.target.textContent = '複製帳號'), 2500);
  });

  $('eventReportForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const errorBox = $('eventReportError');
    errorBox.hidden = true;
    const last5 = $('erLast5').value.replace(/\D/g, '');
    const show = (code) => { errorBox.textContent = errorMessage(code); errorBox.hidden = false; };
    if (last5.length !== 5) return show('invalid_last5');
    const button = event.target.querySelector('[type="submit"]');
    setBusy(button, true);
    const result = await api({ action: 'eventReport', id: $('erId').value, phone: $('erPhone').value, last5 });
    setBusy(button, false);
    if (!result.ok) return show(result.error);
    event.target.hidden = true;
    $('eventReportDone').classList.add('visible');
  });
  if (params.get('report')) {
    $('erId').value = params.get('report');
    setTimeout(() => $('report').scrollIntoView?.({ block: 'start' }), 300);
  }
  // 線上付款完成後從藍新回來：events.html?paid=報名編號&status=SUCCESS
  const paidId = params.get('paid');
  if (paidId) {
    const ok = params.get('status') === 'SUCCESS';
    const note = document.createElement('div');
    note.className = 'panel ev-paid-note';
    note.innerHTML = ok
      ? '<span class="badge badge-teal">付款完成</span><h3>報名成功，當天見！</h3><p>報名編號 <b></b>。款項已收到，報名成功通知稍後會寄到你的信箱；選 ATM 轉帳的話，轉帳完成後系統會自動確認。</p>'
      : '<span class="badge badge-red">付款未完成</span><h3>這筆報名還沒付款</h3><p>報名編號 <b></b>。你可以在下方「回報匯款」區重新線上付款，或改用銀行匯款；有問題請洽 LINE「寓委聯小幫手」。</p>';
    note.querySelector('b').textContent = paidId.replace(/R\d{6}$/, '');
    $('eventStatus').before(note);
    $('erId').value = paidId.replace(/R\d{6}$/, '');
  }

  // 先用官網資料庫把畫面畫出來（快），同時向 Apps Script 要權威資料；
  // 名額會隨報名變動，所以後者回來時一定會再覆蓋一次。
  let painted = false;
  let touched = false; // 使用者點過畫面就不要把他拉回列表
  document.addEventListener('click', () => { touched = true; }, { once: true, capture: true });
  const paintEvents = (list) => {
    events = list;
    const wanted = params.get('id');
    if (wanted && events.some((e) => e.id === wanted)) openEvent(wanted);
    else if (events.length === 1 && !params.get('report') && !paidId) openEvent(events[0].id);
    else showList();
    $('eventStatus').hidden = true;
    painted = true;
  };

  const today = new Date().toISOString().slice(0, 10);
  dbQuery('event_open').then((json) => {
    if (!json || painted) return;
    const list = json.rows
      .map((r) => Object.assign({}, r.data, { id: r.data.event_id }))
      .filter((e) => !e.deadline || e.deadline >= today) // 截止日過了就不顯示（同步是每天一次，這裡自己擋）
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    if (list.length) paintEvents(list);
  });

  // 這場活動到底能不能帶朋友，照環節的設定說實話
  function paintFriendStep(current) {
    const step = $('evFriendStep');
    if (!step) return;
    const sessions = (current && current.sessions) || [];
    const most = sessions.reduce((n, s) => Math.max(n, Number(s.maxFriends) || 0, Number(s.groupFree) || 0), 0);
    const groupFree = sessions.reduce((n, s) => Math.max(n, Number(s.groupFree) || 0), 0);
    const memberOnly = sessions.length > 0 && sessions.every((s) => s.memberOnly);
    if (!most) {
      $('evFriendTitle').textContent = '這場不開放帶朋友';
      $('evFriendText').textContent = memberOnly
        ? '這場限會員與志工參加，一人一個名額，無法代朋友報名。'
        : '這場每個人各自報名，無法代朋友報名。想一起來的朋友請各自填一份報名表。';
      return;
    }
    $('evFriendTitle').textContent = '會員免費帶 1 位朋友';
    $('evFriendText').textContent = '會員與志工報名時填會員編號（志工填登記的姓名），可免費帶 1 位朋友；第 2 位起比照非會員收費。'
      + (groupFree > 1 ? '團體會員這場可免費帶 ' + groupFree + ' 位。' : '')
      + (most > 1 ? '這場最多可以帶 ' + most + ' 位。' : '');
  }

  api({ action: 'events' }).then((result) => {
    bank = result.bank || null;
    online = result.online || [];
    $('erPayCard').hidden = !online.length;
    if (online.length) $('erPayCard').textContent = `改用線上付款（${online.join('、')}）`;
    else $('evPayStep').textContent = '送出後會顯示匯款帳號，匯款並回報後五碼，才算報名成功。';
    const authoritative = result.ok ? result.events || [] : [];
    const same = painted && JSON.stringify(authoritative) === JSON.stringify(events);
    if (!painted) paintEvents(authoritative);
    else if (!same && !touched) paintEvents(authoritative); // 名額以 Apps Script 為準
    else if (!same) events = authoritative; // 已經在操作了：只更新資料，不重畫
  });
}

// ── 經典討論串（forum.html、portal.html 登入前）──
const forumListEl = document.getElementById('forumList');
const portalForumList = document.getElementById('portalForumList');
if (forumListEl || portalForumList) {
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  let topics = [];
  let category = 'all';
  const wantedId = new URLSearchParams(location.search).get('id');

  const renderReplies = (box, topic) => {
    box.replaceChildren(...topic.replies.map((r) => { const li = el('li', 'forum-reply'); li.append(el('b', '', r.community ? `${r.name}・${r.community}` : r.name), el('span', '', r.text), el('small', '', r.when)); return li; }));
    box.hidden = !topic.replies.length;
  };

  const renderTopic = (topic, open) => {
    const card = el('article', 'forum-topic' + (open ? ' is-open' : ''));
    card.id = 'topic-' + topic.id;
    const head = el('button', 'forum-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', open ? 'true' : 'false');
    head.append(el('span', 'forum-cat', topic.category || '討論'), el('h3', '', topic.title), el('small', '', [topic.date, topic.replies.length ? `${topic.replies.length} 則留言` : ''].filter(Boolean).join('｜')));
    const body = el('div', 'forum-body');
    body.hidden = !open;
    const q = el('div', 'forum-block'); q.append(el('h4', '', '問題'), el('p', '', topic.question));
    const v = el('div', 'forum-block'); v.append(el('h4', '', '大家怎麼說')); const ul = el('ul', 'forum-views'); ul.append(...topic.views.map((x) => el('li', '', x))); v.append(ul);
    body.append(q, v);
    if (topic.takeaway) { const t = el('div', 'forum-block forum-takeaway'); t.append(el('h4', '', '結論'), el('p', '', topic.takeaway)); body.append(t); }
    if (topic.quote) body.append(el('blockquote', 'forum-quote', topic.quote));
    if (topic.caveat) body.append(el('p', 'form-note', '提醒：' + topic.caveat));
    const rBox = el('div', 'forum-replies');
    rBox.append(el('h4', '', '會員留言'));
    const rList = el('ul', 'forum-reply-list');
    renderReplies(rList, topic);
    const rEmpty = el('p', 'form-note', '還沒有人留言，來當第一個。');
    rEmpty.hidden = topic.replies.length > 0;
    rBox.append(rList, rEmpty);
    const session = getSession();
    if (session) {
      const form = el('form', 'forum-form');
      const ta = el('textarea'); ta.placeholder = '分享你們社區的做法，或補充你的看法…'; ta.maxLength = 1000; ta.required = true;
      const row = el('div', 'forum-form-row');
      row.append(el('small', '', '留言會以你在會員專區設定的顯示名稱呈現'), Object.assign(el('button', 'btn btn-primary', '送出留言'), { type: 'submit' }));
      const err = el('p', 'form-error'); err.hidden = true;
      form.append(ta, row, err);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        err.hidden = true;
        const button = form.querySelector('[type="submit"]');
        setBusy(button, true);
        const result = await api({ action: 'forumReply', token: session.token, topic: topic.id, text: ta.value });
        setBusy(button, false);
        if (!result.ok) { if (result.error === 'unauthorized') return logout('unauthorized'); err.textContent = errorMessage(result.error); err.hidden = false; return; }
        ta.value = '';
        const fresh = (result.topics || []).find((t) => t.id === topic.id);
        if (fresh) { topic.replies = fresh.replies; renderReplies(rList, topic); rEmpty.hidden = true; }
      });
      rBox.append(form);
    } else {
      const note = el('p', 'form-note');
      note.append('登入會員後就可以留言。', Object.assign(el('a', 'text-link-inline', '前往會員登入'), { href: 'portal.html' }));
      rBox.append(note);
    }
    body.append(rBox);
    head.addEventListener('click', () => { const show = body.hidden; body.hidden = !show; card.classList.toggle('is-open', show); head.setAttribute('aria-expanded', show ? 'true' : 'false'); });
    card.append(head, body);
    return card;
  };

  const renderList = () => {
    if (!forumListEl) return;
    const q = (document.getElementById('forumSearch')?.value || '').trim().toLowerCase();
    const shown = topics.filter((t) => (category === 'all' || t.category === category) && (!q || [t.title, t.question, t.takeaway, ...t.views].join(' ').toLowerCase().includes(q)));
    forumListEl.replaceChildren(...shown.map((t) => renderTopic(t, shown.length === 1 || t.id === wantedId)));
    document.getElementById('forumEmpty').hidden = shown.length > 0;
  };

  // 有會員憑證就帶上：會給全部；沒登入只給前幾則（其餘要加入會員）
  // 先問官網資料庫（快很多），連不上才退回 Apps Script
  const forumToken = getSession()?.token || '';
  const forumFromDb = () => dbQuery('thread', { token: forumToken }).then((json) => {
    if (!json) return null;
    return {
      ok: true,
      topics: json.rows.map((r) => Object.assign({}, r.data, { id: r.data.topic_id })),
      total: json.total != null ? json.total : json.rows.length,
      locked: Boolean(json.locked),
    };
  });
  forumFromDb()
    .then((fromDb) => fromDb || api({ action: 'forum', token: forumToken }))
    .then((result) => {
    topics = result.ok ? result.topics || [] : [];
    const status = document.getElementById('forumStatus');
    if (status) status.hidden = true;
    const locked = document.getElementById('forumLocked');
    if (locked) {
      locked.hidden = !(result.ok && result.locked);
      const more = document.getElementById('forumLockedCount');
      if (more) more.textContent = String(Math.max(0, (result.total || 0) - topics.length));
    }
    if (portalForumList) {
      const box = document.getElementById('portalForum');
      box.hidden = !topics.length;
      portalForumList.replaceChildren(...topics.slice(0, 4).map((t) => { const a = el('a', 'forum-teaser'); a.href = 'forum.html?id=' + encodeURIComponent(t.id); a.append(el('span', 'forum-cat', t.category || '討論'), el('strong', '', t.title), el('small', '', t.replies.length ? `${t.replies.length} 則留言` : t.date)); return a; }));
    }
    if (forumListEl) {
      const cats = ['all', ...new Set(topics.map((t) => t.category).filter(Boolean))];
      const tabs = document.getElementById('forumTabs');
      tabs.replaceChildren(...cats.map((c) => { const b = el('button', 'tab-button' + (c === 'all' ? ' active' : ''), c === 'all' ? '全部' : c); b.type = 'button'; b.addEventListener('click', () => { category = c; tabs.querySelectorAll('.tab-button').forEach((x) => x.classList.toggle('active', x === b)); renderList(); }); return b; }));
      document.getElementById('forumSearch').addEventListener('input', renderList);
      renderList();
      if (wantedId) setTimeout(() => document.getElementById('topic-' + wantedId)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 200);
    }
  });
}

// ── 取消訂閱（unsubscribe.html）──────────────────────────
// 寄活動通知時在信末附上這一頁的網址，對方自己按就不再收到。
// 不論信箱在不在名單裡，畫面講法都一樣，免得被拿來試探誰在名單上。
(function () {
  const form = document.getElementById('unsubForm');
  if (!form) return;
  const done = document.getElementById('unsubDone');
  const err = document.getElementById('unsubError');
  const input = document.getElementById('unsubEmail');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const email = input.value.trim();
    err.hidden = true;
    done.hidden = true;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      err.textContent = '請輸入正確的 Email。';
      err.hidden = false;
      return;
    }
    const button = form.querySelector('[type="submit"]');
    setBusy(button, true);
    try {
      const res = await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email }),
      });
      const result = await res.json();
      if (!result.ok) throw new Error(result.message || result.error);
      form.hidden = true;
      done.textContent = '好了，' + email + ' 不會再收到我們的活動與課程通知。';
      done.hidden = false;
    } catch (e) {
      err.textContent = '沒有成功：' + (e && e.message ? e.message : e) + '　請改寄信到 ccs2024taiwan@gmail.com，我們幫你處理。';
      err.hidden = false;
    } finally {
      setBusy(button, false);
    }
  });
})();

// 作答、計分、顯示結果、送出。題目、人物文字和題數全部來自 questions.json。
{
const IDS = ['k', 's', 'w', 'z']; // 四個人物的固定代號，後端也用同一組
const STORE = 'like-who-progress';
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// 畫面上的說明文字都在 texts.js，{ } 裡的名稱會換成實際內容
const tx = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => v), TEXTS.student[key] ?? '');
const fill = () => {
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = tx(e.dataset.t, { 題數: zh(Q.length) }); });
  document.querySelectorAll('[data-p]').forEach(e => { e.placeholder = tx(e.dataset.p); });
};
const blank = () => ({ v: 'start', i: 0, a: [], self: '', fin: '', cls: '', seat: '', id: '', redo: false, loaded: false, c: null, reply: '', replied: '', card: false, all: null });
const FIGURE = k => `person-${k}.webp`; // 去背的人物圖，480×864
let D, P, Q, st = blank(), lock = false;

// 場次和班級由老師的連結帶入，例如 ?session=1224&class=203；沒帶場次就用 config.js 裡那一班的場次，再沒有才用今天日期
const url = new URLSearchParams(location.search);
const FIXED = /^[\w-]{1,30}$/.test(url.get('session') || '') ? url.get('session') : '';
const sessionsOf = c => { const s = CONFIG.SESSIONS?.[c]; return FIXED ? [FIXED] : s?.length ? s : [today()]; }; // 第一個是主要場次
const LINK_CLASS = CONFIG.CLASSES.includes(url.get('class')) ? url.get('class') : '';
function today() {
  const d = new Date();
  return String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
}

// 數字寫成中文：8 → 八、12 → 十二（「兩」用在兩個、兩題）
function zh(n) {
  const d = '零一二三四五六七八九';
  if (n === 2) return '兩';
  if (n < 10) return d[n];
  if (n > 99) return String(n);
  return (n < 20 ? '' : d[Math.floor(n / 10)]) + '十' + (n % 10 ? d[n % 10] : '');
}

// 檢查 questions.json 有沒有漏填，回傳看得懂的問題清單
function check(d) {
  const bad = [];
  const text = (v, where) => { if (typeof v !== 'string' || !v.trim()) bad.push(`${where} 沒有文字`); };
  const four = (o, where) => IDS.forEach(k => text(o?.options?.[k], `${where}的選項 ${k}`));
  const order = (o, where) => {
    if (!Array.isArray(o?.order) || [...o.order].sort().join() !== IDS.join()) bad.push(`${where}的 order 要剛好有 k、s、w、z 各一個`);
  };
  if (!/^[\w.-]{1,20}$/.test(d?.version || '')) bad.push('version 只能用英文、數字、- 和 .，最多 20 個字');
  text(d?.title, 'title');
  IDS.forEach(k => ['name', 'source', 'description', 'quote', 'quoteSource']
    .forEach(f => text(d?.people?.[k]?.[f], `人物 ${k} 的 ${f}`)));
  ['situation', 'ask'].forEach(f => { text(d?.opening?.[f], `開場題的 ${f}`); text(d?.tie?.[f], `加賽題的 ${f}`); });
  four(d?.opening, '開場題'); order(d?.opening, '開場題');
  ['same', 'different'].forEach(f => text(d?.comparison?.[f], `comparison 的 ${f}`));
  if (!Array.isArray(d?.questions) || !d.questions.length) bad.push('questions 裡沒有題目');
  else d.questions.forEach((q, i) => {
    const w = `第 ${i + 1} 題`;
    text(q?.situation, `${w}的 situation`); text(q?.ask, `${w}的 ask`); four(q, w); order(q, w);
  });
  if (!d?.reflection) IDS.forEach(k => text(d?.people?.[k]?.challenge, `reflection 裡 ${k} 的 ask`)); // 舊版題目沒有 reflection 時，反問用人物的 challenge
  else {
    const r = d.reflection;
    text(r.title, 'reflection 的 title'); text(r.prompt, 'reflection 的 prompt');
    IDS.forEach(k => ['value', 'ask'].forEach(f => text(r.people?.[k]?.[f], `reflection 裡 ${k} 的 ${f}`)));
    if (!d.questions?.some?.(q => q?.id === r.questionId)) bad.push('reflection 的 questionId 找不到對應的題目');
  }
  return bad;
}

// 結尾接回的那一題（reflection 的 questionId，通常是第 1 題）。人物會說的話，就是那一題對應他的選項，改題目時會跟著變
const home = () => Q.find(q => q.id === D.reflection?.questionId) || Q[0];
const say = k => home().options[k];

// 作答進度只留在這個分頁，重新整理後可以接著作答
function save() {
  try { sessionStorage.setItem(STORE, JSON.stringify({ version: D.version, st })); } catch {}
}
function load() {
  try {
    const d = JSON.parse(sessionStorage.getItem(STORE));
    if (!d || d.version !== D.version) return; // 題目換版本後，舊進度不能接著用
    const s = { ...blank(), ...d.st }, ok = k => IDS.includes(k);
    const full = s.a.length === Q.length && s.a.every(ok);
    const fits = s.v === 'start' || s.v === 'self'
      || (ok(s.self) && s.v === 'quiz' && s.i >= 0 && s.i <= s.a.length && s.i < Q.length && s.a.every(ok))
      || (ok(s.self) && s.v === 'tie' && full)
      || (ok(s.self) && s.v === 'result' && (full || s.c) && ok(s.fin));
    if (LINK_CLASS) s.cls = LINK_CLASS;
    if (fits && (s.v === 'start' || (CONFIG.CLASSES.includes(s.cls) && s.seat))) st = s;
  } catch {}
}

// ---- 送出：先顯示結果，再背景送出。還沒送成功的先記在手機，下次打開會補送 ----
const BOX = 'like-who-outbox';
let memo = [], sending = false, trouble = '';
const stuck = {}; // 後端不收的那幾筆和原因：先跳過，不擋住後面的
const next = () => box().find(x => !stuck[x.submissionId]);
function box() {
  try { return JSON.parse(localStorage.getItem(BOX)) || []; } catch { return memo; }
}
function setBox(list) {
  memo = list;
  try { localStorage.setItem(BOX, JSON.stringify(list)); } catch {}
}
const has = (id, action) => box().some(x => x.submissionId === id && x.action === action);
function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
}
const wait = ms => new Promise(r => setTimeout(r, ms));

async function post(body, limit = 30000) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), limit);
  try {
    const r = await fetch(CONFIG.API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // 刻意用 text/plain，避開 CORS 預檢
      body: JSON.stringify(body), signal: stop.signal
    });
    return await r.json();
  } finally { clearTimeout(t); }
}

function finish() { // 結果確定時呼叫一次
  st.id = newId(); st.reply = ''; st.replied = '';
  if (!CONFIG.API_URL) return;
  // 同一個座號還沒送出的舊結果，由這次的代替
  const old = box().filter(x => x.action === 'submit' && x.classId === st.cls && x.seat === +st.seat && sessionsOf(st.cls).includes(x.session)).map(x => x.submissionId);
  setBox([...box().filter(x => !old.includes(x.submissionId)), {
    action: 'submit', submissionId: st.id, questionVersion: D.version, classId: st.cls, seat: +st.seat, session: sessionsOf(st.cls)[0], look: sessionsOf(st.cls).length > 1 ? sessionsOf(st.cls) : undefined,
    selfPick: st.self, answers: st.a.slice(), result: st.fin, redo: !!st.redo && st.redo === `${st.cls}-${st.seat}` // 改填別人的座號時，不能直接取代
  }]);
  send();
}

// 依序找這個座號記在哪一場。回傳 null 表示沒連上，回傳 found: false 表示都沒有
async function find(classId, seat, list = sessionsOf(classId)) {
  const all = await Promise.all(list.map(session => post({ action: 'load', classId, seat, session }).catch(() => null)));
  for (let i = 0; i < list.length; i++) {
    if (!all[i]?.ok) return null;
    if (all[i].found) return { ...all[i], session: list[i] };
  }
  return { ok: true, found: false, session: list[0] };
}

async function send() {
  if (sending || !CONFIG.API_URL || !box().length) return;
  sending = true; trouble = '';
  for (const id in stuck) delete stuck[id];
  sentNote();
  let tries = 0, x;
  while ((x = next()) && !trouble) {
    await wait([0, 1000, 3000, 8000][tries] + Math.random() * 1500); // 失敗後等 1、3、8 秒再試，並錯開全班的時間
    let d = null;
    if (x.look) { // 先確認這個座號之前記在哪一場，同一個人才不會變成兩筆
      const f = await find(x.classId, x.seat, x.look);
      if (f) {
        const y = { ...x, session: f.session }; delete y.look;
        setBox(box().map(b => b.submissionId === x.submissionId && b.action === 'submit' ? { ...y, redo: b.redo } : b));
        x = y;
      }
    }
    if (!x.look) try { d = await post(x); } catch {}
    if (d?.ok) { setBox(box().filter(y => !(y.submissionId === x.submissionId && y.action === x.action && y.text === x.text))); tries = 0; }
    else if (d?.error === 'exists') { stuck[x.submissionId] = 'exists'; tries = 0; } // 這個座號已經交過，讓學生自己選
    else if (String(d?.error).startsWith('bad_')) { stuck[x.submissionId] = d.error; tries = 0; } // 資料不合，重試也沒用
    else if (++tries > 3) trouble = 'fail';
    sentNote();
  }
  sending = false;
  sentNote();
}

function sentNote() {
  if (st.v !== 'result') return;
  const mine = has(st.id, 'submit'), why = stuck[st.id] || '';
  const who = { 班級: st.cls, 座號: st.seat };
  const clash = mine && why === 'exists';
  $('sentT').textContent = !CONFIG.API_URL ? tx('sentTrial')
    : st.loaded ? tx('sentLoaded', who)
    : !mine ? tx('sentDone', who)
    : clash ? tx('sentExists', who)
    : why ? tx('sentBad', { 代碼: why })
    : sending ? tx('sending')
    : tx('sentFail');
  $('swap').hidden = $('stay').hidden = !clash;
  $('resend').hidden = !CONFIG.API_URL || sending || clash || !box().some(x => x.submissionId === st.id);
  replyNote();
}
$('resend').onclick = send;
$('swap').onclick = () => { // 學生確認要取代
  setBox(box().map(x => x.submissionId === st.id && x.action === 'submit' ? { ...x, redo: true } : x));
  delete stuck[st.id]; // 還在送別筆時，這筆也會接著送
  send();
};
$('stay').onclick = () => { // 放棄這次的結果，回到開頭
  setBox(box().filter(x => x.submissionId !== st.id));
  trouble = '';
  st = { ...blank(), cls: st.cls };
  show(true); send();
};
addEventListener('online', send);

// ---- 反問的回饋（選填）----
function replyNote() {
  const locked = st.loaded && !st.id; // 之前已經送過回饋，換手機讀取時不顯示內容，也不能改
  $('note2').hidden = $('replyGo').hidden = !!locked;
  $('replyGo').disabled = !$('note2').value.trim() || $('note2').value.trim() === st.replied;
  $('replyGo').textContent = tx(st.replied ? 'replyUpdate' : 'replyGo');
  $('replyS').textContent = locked ? tx('replyLocked')
    : !st.replied ? '' : !CONFIG.API_URL ? tx('replyTrial')
    : !has(st.id, 'reply') ? tx('replyDone') : tx(sending ? 'replySending' : 'replyFail');
}
$('note2').oninput = e => { st.reply = e.target.value; replyNote(); save(); };
$('replyGo').onclick = () => {
  st.replied = $('note2').value.trim();
  if (CONFIG.API_URL) {
    setBox([...box().filter(x => !(x.submissionId === st.id && x.action === 'reply')), { action: 'reply', submissionId: st.id, text: st.replied }]);
    send();
  }
  replyNote(); save();
};

// ---- 用班級、座號讀回原本的結果 ----
$('read').onclick = async () => {
  if (!CONFIG.API_URL) { $('readT').textContent = tx('readTrial'); return; }
  $('read').disabled = $('begin').disabled = true;
  $('readT').textContent = tx('reading');
  const cls = st.cls, seat = st.seat;
  let d = null;
  try { d = await find(cls, +seat); } catch {}
  if (d?.ok && d.found && IDS.includes(d.self) && IDS.includes(d.result)) {
    st = { ...blank(), v: 'result', cls, seat, self: d.self, fin: d.result, c: d.counts, id: d.submissionId || '', loaded: true };
    $('readT').textContent = '';
    show(true);
  } else $('readT').textContent = d?.ok ? tx('readNone', { 班級: cls, 座號: seat }) : tx('readFail');
  ready();
};

const seatOk = () => /^[1-9]\d?$/.test(st.seat) && +st.seat <= 60;
function ready() { $('begin').disabled = $('read').disabled = !(st.cls && seatOk()); }
function drawClasses() {
  $('classes').hidden = false;
  $('classList').innerHTML = CONFIG.CLASSES.map(c => `<button class="plain" data-c="${esc(c)}" aria-pressed="${c === st.cls}">${esc(c)}</button>`).join('');
  $('seat').value = st.seat;
  ready();
}
$('classList').onclick = e => {
  const b = e.target.closest('button');
  if (b) { st.cls = b.dataset.c; drawClasses(); save(); $('classList').querySelector('[aria-pressed=true]').focus(); }
};
$('seat').oninput = e => { // 全形數字轉半形，並去掉開頭的 0
  st.seat = e.target.value.replace(/[０-９]/g, c => c.charCodeAt(0) - 65296).trim().replace(/^0+/, '');
  $('readT').textContent = ''; ready(); save();
};

function tally() {
  const c = { k: 0, s: 0, w: 0, z: 0 };
  if (st.c) Object.assign(c, st.c); // 從後端讀回來的結果只有各人物題數
  else st.a.forEach(k => c[k]++);
  const m = Math.max(...IDS.map(k => c[k]));
  return { c, m, top: IDS.filter(k => c[k] === m) };
}

function cup(f) {
  const p = $('stream'), t = p.getPointAtLength(p.getTotalLength() * (.24 + .5 * f));
  $('cup').style.transform = `translate(${t.x}px,${t.y - 8}px)`;
}

function show(focus) {
  const asking = ['self', 'quiz', 'tie'].includes(st.v);
  $('start').hidden = st.v !== 'start';
  $('quiz').hidden = !asking;
  const card = st.v === 'result' && st.card;
  $('result').hidden = st.v !== 'result' || card;
  $('scene').hidden = $('main').hidden = card;
  $('cardV').hidden = !card;
  cup(st.v === 'quiz' ? st.i / Q.length : st.v === 'tie' || st.v === 'result' ? 1 : 0);
  if (st.v === 'start') {
    drawClasses();
    if (st.redo) $('readT').textContent = tx('redoNote');
  }
  if (asking) quiz();
  if (st.v === 'result') result();
  if (card) drawCard();
  if (focus) {
    const e = card ? $('cardN') : asking ? $('q') : st.v === 'result' ? $('who') : null;
    e?.focus({ preventScroll: true });
    scrollTo(0, 0);
  }
  save();
}

function quiz() {
  const v = st.v;
  const q = v === 'self' ? D.opening : v === 'tie' ? D.tie : Q[st.i];
  const now = v === 'self' ? st.self : v === 'tie' ? st.fin : st.a[st.i];
  const list = v === 'tie' ? tally().top.map(k => [k, say(k)]) : q.order.map(k => [k, q.options[k]]);
  $('num').textContent = v === 'self' ? tx('numSelf') : v === 'tie' ? tx('numTie') : tx('num', { 第幾題: st.i + 1, 題數: Q.length });
  $('q').textContent = q.situation;
  $('ask').textContent = q.ask;
  $('opts').innerHTML = list.map(([k, t]) => `<button data-k="${k}" aria-pressed="${now === k}">${
    v === 'self' ? `<b class="kai">${esc(P[k].name)}</b><span class="kai">「${esc(t)}」</span>` : esc(t)}</button>`).join('');
  $('back').textContent = tx(v === 'self' ? 'backStart' : 'back');
}

function result() {
  const { c, m, top } = tally(), count = IDS.reduce((n, k) => n + c[k], 0), f = st.fin, p = P[f], g = P[st.self];
  $('lead').textContent = top.length > 1
    ? tx('leadTie', { 人數: top.length, 題數: m })
    : tx('lead', { 總題數: zh(count), 題數: m });
  $('who').textContent = p.source.includes(p.name) ? p.name : tx('who', { 出處: p.source, 人物: p.name });
  $('msg').textContent = `「${say(f)}」`;
  $('desc').innerHTML = `${esc(p.description)}<br><span class="kai">「${esc(p.quote)}」</span>（${esc(p.quoteSource)}）`;
  $('was').textContent = g.name;
  $('wasT').textContent = `「${D.opening.options[st.self]}」`;
  $('now').textContent = p.name;
  $('nowT').textContent = tx('count', { 題數: c[f] });
  $('cmpT').textContent = (f === st.self ? D.comparison.same : D.comparison.different)
    .replaceAll('{self}', () => g.name).replaceAll('{result}', () => p.name);
  $('bars').innerHTML = IDS.map(k => `<div class="bar${k === f ? ' on' : ''}"><span>${esc(P[k].name)}</span><div><i style="width:${c[k] / count * 100}%"></i></div><span>${esc(tx('count', { 題數: c[k] }))}</span></div>`).join('');
  // 回到第一題：情境 → 他會怎麼回答 → 反問。學生自己在那一題選的不一樣時，也一起放出來
  const r = D.reflection, back = home(), mine = st.a[Q.indexOf(back)];
  $('chase').innerHTML = `${r ? `<h3>${esc(r.title)}</h3>` : ''}<div><small>${esc(tx('chaseScene'))}</small><p class="txt">${esc(back.situation)}</p></div>`
    + `<div><small>${esc(tx('chaseThink', { 人物: p.name }))}</small><p class="kai">「${esc(say(f))}」</p>`
    + (mine ? `<p class="own">${esc(mine === f ? tx('chaseSame') : tx('chaseOwn', { 選項: back.options[mine], 人物: p.name }))}</p>` : '') + '</div>'
    + (r ? `<p class="txt">${esc(r.people[f].value)}</p>` : '')
    + `<div><small>${esc(tx('chaseAsk'))}</small><p class="kai ask">${esc(r ? r.people[f].ask : p.challenge)}</p></div>`;
  $('others').innerHTML = IDS.filter(k => k !== f).map(k => `<details><summary>${esc(P[k].name)}（${esc(P[k].source)}）</summary><small>${esc(tx('othersSay'))}</small><p>「${esc(say(k))}」</p><small>${esc(tx('othersAsk'))}</small><p class="kai">${esc(r ? r.people[k].ask : P[k].challenge)}</p></details>`).join('');
  $('replyL').textContent = r ? r.prompt : tx('replyTitle');
  $('note2').value = st.reply;
  sentNote();
}

$('begin').onclick = () => { st.v = 'self'; st.i = 0; show(true); };
$('opts').onclick = e => {
  const b = e.target.closest('button');
  if (!b || lock) return;
  lock = true;
  const k = b.dataset.k;
  if (st.v === 'self') st.self = k; else if (st.v === 'tie') st.fin = k; else st.a[st.i] = k;
  for (const x of $('opts').children) x.setAttribute('aria-pressed', x === b);
  setTimeout(() => {
    lock = false;
    if (st.v === 'self') { st.v = 'quiz'; st.i = 0; }
    else if (st.v === 'tie') { st.v = 'result'; finish(); }
    else if (st.i < Q.length - 1) st.i++;
    else {
      const t = tally().top;
      if (t.length > 1) { st.v = 'tie'; st.fin = ''; } else { st.fin = t[0]; st.v = 'result'; finish(); }
    }
    show(true);
  }, 320);
};
$('back').onclick = () => {
  if (lock) return;
  if (st.v === 'self') st.v = 'start';
  else if (st.v === 'tie') st.v = 'quiz';
  else if (st.i) st.i--;
  else st.v = 'self';
  show(true);
};
$('again').onclick = () => {
  // 這次的結果確定存進去了（或已經同意取代），重做才直接取代；否則座號可能是別人的，送出時要再問一次
  const x = box().find(y => y.submissionId === st.id && y.action === 'submit');
  st = { ...blank(), cls: st.cls, seat: st.seat, redo: !x || x.redo ? `${st.cls}-${st.seat}` : false };
  show(true);
};

// ---- 結果圖：給學生截圖。全班占比要等老師公布，後端才會給 ----
const pct = (n, all) => (all ? Math.round(n / all * 100) : 0) + '%';
function drawCard() {
  const f = st.fin, p = P[f], all = st.all;
  $('cardT').textContent = D.title;
  $('cardN').textContent = p.name;
  $('cardB').textContent = tx(f === st.self ? 'cardSame' : 'cardBefore', { 自認: P[st.self].name });
  $('cardQ').innerHTML = `${esc(p.quote)}<small>${esc(p.quoteSource)}</small>`;
  if (!$('cardP').src.endsWith(FIGURE(f))) $('cardP').src = FIGURE(f);
  $('cardBg').innerHTML = `<defs><linearGradient id="cs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#08242e"/><stop offset="1" stop-color="#3b7884"/></linearGradient>
<linearGradient id="cf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#071e27" stop-opacity="0"/><stop offset="1" stop-color="#071e27"/></linearGradient><radialGradient id="cg"><stop offset=".35" stop-color="#fff2cc" stop-opacity=".45"/><stop offset="1" stop-color="#fff2cc" stop-opacity="0"/></radialGradient></defs>
<path fill="url(#cs)" d="M0 0h430v390H0z"/><circle cx="350" cy="222" r="120" fill="url(#cg)"/><circle cx="350" cy="222" r="40" fill="#fff2cc"/>
<path transform="translate(0 56)" fill="#5b98a0" opacity=".5" d="M0 236C60 180 110 190 160 232 220 150 280 160 330 214 370 186 400 190 430 210V390H0z"/>
<path transform="translate(0 34)" fill="var(--${f})" opacity=".62" d="M0 300C70 250 130 262 180 296 240 214 330 206 430 286V390H0z"/><path fill="#0d3440" d="M0 340C110 312 230 330 310 326 360 322 400 326 430 332V390H0z"/><path fill="url(#cf)" d="M0 280h430v111H0z"/>`;
  const q = D.reflection ? D.reflection.people[f].ask : p.challenge;
  $('cardK').innerHTML = `<small>${esc(tx('cardAsked'))}</small><p class="kai">${esc(q)}</p>`
    + (st.replied ? `<small>${esc(tx('cardReply'))}</small><p class="mine">${esc(st.replied)}</p>` : `<small>${esc(tx('cardNoReply'))}</small>`);
  $('cardR').hidden = !all;
  $('cardR').innerHTML = all ? `<span class="h">${esc(tx('cardClass', { 人數: all.total }))}</span>` + IDS.map(k => { const on = k === f ? ' on' : '', x = all.counts[k];
    return `<span class="kai${on}">${esc(P[k].name)}</span><i style="--p:${pct(x, all.total)};--c:var(--${k})"></i><span class="n${on}">${esc(tx('cardRow', { 人數: x }))}</span><span class="n${on}">${pct(x, all.total)}</span>`; }).join('') : '';
  $('cardAsk').hidden = !!all;
}
async function askClass() {
  const id = st.id, cls = st.cls;
  if (!CONFIG.API_URL) { // 試玩用的假數字
    st.all = { total: 38, counts: { k: 9, s: 13, w: 10, z: 6 } };
    $('cardW').textContent = tx('cardTrial');
    return drawCard();
  }
  $('cardAsk').disabled = true;
  if (!st.all) $('cardW').textContent = tx('cardLoading');
  let d = null;
  for (let i = 0; i < 3 && !d; i++) { // 公布時全班會同時讀，錯開再試
    if (i) await wait(1500 * i + Math.random() * 2000);
    try { d = await post({ action: 'class', classId: cls, session: sessionsOf(cls)[0] }); } catch {}
  }
  $('cardAsk').disabled = false;
  if (st.id !== id || st.cls !== cls || st.v !== 'result') return; // 等待時已經重新作答
  if (d?.ok && d.open && d.total) { st.all = { total: d.total, counts: d.counts }; save(); }
  $('cardW').textContent = st.all ? '' : tx(!d ? 'cardFail' : 'cardWait');
  if (st.card) drawCard();
}
$('cardOpen').onclick = () => { st.card = true; $('cardW').textContent = ''; show(true); askClass(); };
$('cardAsk').onclick = async () => { await askClass(); if (st.all) scrollTo(0, 0); }; // 加上占比後回到最上面，方便截圖
$('cardBack').onclick = () => { st.card = false; show(true); };

function oops(t) { $('oops').textContent = t; $('oops').hidden = false; }
async function boot() {
  cup(0);
  let raw;
  try {
    const r = await fetch('questions.json', { cache: 'no-cache' }); // 每次都確認是不是最新版
    if (!r.ok) throw 0;
    raw = await r.text();
  } catch { return oops(tx('loadFail')); }
  try { D = JSON.parse(raw); }
  catch { return oops('questions.json 的格式有誤，可能少了逗號或引號。'); }
  const bad = check(D);
  if (bad.length) return oops('questions.json 有地方要修正：\n' + bad.slice(0, 8).join('\n'));
  P = D.people; Q = D.questions;
  $('title').textContent = D.title;
  fill();
  st.cls = LINK_CLASS;
  load();
  show();
  send(); // 上次沒送成功的，重新打開頁面會自動補送
}
boot();
}

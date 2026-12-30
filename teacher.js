// 老師統計頁：輸入密碼後，每 5 秒讀一次統計。密碼只留在記憶體，不寫進任何檔案或網址。
{
const $ = id => document.getElementById(id);
const esc = t => String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// 畫面上的說明文字都在 texts.js，{ } 裡的名稱會換成實際內容
const tx = (key, vars = {}) => Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, () => v), TEXTS.teacher[key] ?? '');
const fill = () => {
  document.querySelectorAll('[data-t]').forEach(e => { e.textContent = tx(e.dataset.t); });
  document.querySelectorAll('[data-p]').forEach(e => { e.placeholder = tx(e.dataset.p); });
};
fill();
const url = new URLSearchParams(location.search);
const EVERY = 5000;
// 講解古人的順序：後一位接著回應前一位，最後回到〈蘭亭集序〉。想改順序，調整這一行就好
const ORDER = ['k', 's', 'z', 'w'];
// 統整頁：每位古人的八個選項，各自歸到三個概念。題目編號對應 questions.json，概念的文字在 texts.js 的 sum_ 開頭
const GROUPS = {
  k: [['q1', 'q4'], ['q2', 'q3', 'q5'], ['q6', 'q7', 'q8']],
  s: [['q1', 'q2', 'q5', 'q6'], ['q3', 'q7'], ['q4', 'q8']],
  z: [['q1', 'q4', 'q8'], ['q2', 'q3', 'q5'], ['q6', 'q7']],
  w: [['q3', 'q6'], ['q4', 'q7'], ['q1', 'q2', 'q5', 'q8']]
};
const FEW = 3; // 某位古人少於這個人數時，回答先收起，避免猜到是誰寫的
// step：目前講到哪一步，空的代表還沒公布；'all' 是一次全部顯示（文字編輯頁用）。tool：正在看的老師工具（seats 或 notes）
let key = '', D = null, data = null, step = '', tool = '', timer = 0, turn = 0;
let known = null;               // 後端回報的所有場次；舊版後端沒有這項，就改用手動輸入
const manual = {}, held = {};   // 每班各自選的上課日期、目前採用的場次

const now = new Date();
const TODAY = String(now.getMonth() + 1).padStart(2, '0') + String(now.getDate()).padStart(2, '0');
const FIXED = /^[\w-]{1,30}$/.test(url.get('session') || '') ? url.get('session') : ''; // 網址指定的場次
$('session').value = FIXED || TODAY;
$('cls').innerHTML = CONFIG.CLASSES.map(c => `<option value="${esc(c)}">${esc(c)} 班</option>`).join('')
  + `<option value="">${esc(tx('allClasses', { 班數: CONFIG.CLASSES.length }))}</option>`;
if (CONFIG.CLASSES.includes(url.get('class'))) $('cls').value = url.get('class');

// ---- 場次：三班可能不同天上課，每班各自記住日期 ----
const day = s => /^\d{4}$/.test(s) ? `${+s.slice(0, 2)}/${+s.slice(2)}` : s;
const daysOf = c => (known || []).filter(x => x.classId === c && !/^test/i.test(x.session)).sort((a, b) => b.last - a.last);
// 用最近一次有 5 人以上的場次，隔天零星補交的不算；都不到 5 人時，今天有人交就用今天
function pick(c, total) {
  if (!known) return $('session').value.trim();
  if (manual[c] || FIXED) return manual[c] || FIXED;
  if (step && !total && held[c]) return held[c]; // 講解到一半不會自己換日期
  const list = daysOf(c);
  const main = list.find(x => x.count >= 5);
  if (!main && !total && list.some(x => x.session === TODAY)) return TODAY;
  return (main || [...list].sort((a, b) => b.count - a.count)[0] || { session: TODAY }).session;
}
async function stats(classId, session) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 30000);
  try {
    const r = await fetch(CONFIG.API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: stop.signal,
      body: JSON.stringify({ action: 'stats', key, classId, session, version: D.version })
    });
    return await r.json();
  } finally { clearTimeout(t); }
}
async function one(c, total) {
  const s = pick(c, total);
  let d = await stats(c, s);
  if (d.ok && Array.isArray(d.sessions)) {
    known = d.sessions;
    const better = pick(c, total);
    if (better !== s) d = await stats(c, better);
    if (!total) held[c] = better;
    d.session = better;
  } else d.session = s;
  return d;
}
// 三班合計：各班用自己的上課日期分別讀，再加起來
async function ask() {
  const c = $('cls').value;
  if (c) return one(c, false);
  const parts = await Promise.all(CONFIG.CLASSES.map(x => one(x, true)));
  const bad = parts.find(p => !p.ok);
  if (bad) return bad;
  const total = parts.reduce((n, p) => n + p.total, 0), pct = n => total ? Math.round(n / total * 1000) / 10 : 0;
  const sum = f => parts.reduce((n, p) => n + f(p), 0);
  const tally = f => parts[0][f].map((x, i) => { const count = sum(p => p[f][i].count); return { ...x, count, percent: pct(count) }; });
  const m = sum(p => p.matched.count);
  return { ...parts[0], total, otherVersions: sum(p => p.otherVersions), results: tally('results'), selfPicks: tally('selfPicks'),
    matched: { count: m, percent: pct(m) }, seats: parts.flatMap(p => p.seats), notes: parts.flatMap(p => p.notes),
    matrix: parts[0].matrix.map((r, i) => ({ self: r.self, results: r.results.map((_, k) => sum(p => p.matrix[i].results[k])) })),
    parts: parts.map((p, i) => ({ classId: CONFIG.CLASSES[i], session: p.session, total: p.total, results: p.results })) };
}

async function refresh() {
  clearTimeout(timer);
  if (!key || document.hidden) return;
  const mine = ++turn;
  let d = null;
  try { d = await ask(); } catch {}
  if (mine !== turn) return; // 等待時換了班級或場次，舊的回覆不要用
  if (d?.ok) { const same = data && JSON.stringify(d) === JSON.stringify(data); data = d; if (!same || !$('warn').hidden) draw(); }
  else {
    if (!data) $('state').textContent = '';
    warn(d?.error === 'forbidden' ? tx('keyChanged')
      : d ? tx('statsBad', { 代碼: d.error })
      : tx('statsFail') + (data ? tx('statsOld') : ''));
  }
  timer = setTimeout(refresh, EVERY);
}

// ---- 講解步驟 ----
const LABEL = { self: 'Self', result: 'Result', classes: 'Classes', match: 'Match', grid: 'Grid', end: 'End' };
const SUM = 'sum-', whoOf = s => s.replace(SUM, ''); // 每位古人兩步：sum-k 是統整頁，k 是反問和同學的回答
const stepsNow = () => ['self', 'result', ...($('cls').value ? [] : ['classes']), 'match', 'grid', ...ORDER.flatMap(k => [SUM + k, k]), 'end'];
const stepName = s => LABEL[s] ? tx('step' + LABEL[s])  : D.people[whoOf(s)].name;
const stepCap = s => LABEL[s] ? tx('cap' + LABEL[s]) : s.startsWith(SUM) ? tx('capSum') : D.people[s] ? tx('capPerson', { 人物: D.people[s].name }) : '';
function go(s) { step = s; tool = ''; zoom = -1; draw(); scrollTo({ top: 0 }); publish(); }
// 進到「結果」或之後的步驟時，通知後端這一場已經公布，學生的結果圖才看得到全班占比。在背景送，不影響講解；失敗就在下一步再試
const sent = new Set();
let oldBackend = false;
function publish() {
  if (!data || !step || step === 'self' || step === 'all') return;
  for (const { classId, session, total } of data.parts || [{ classId: $('cls').value, session: data.session, total: data.total }]) {
    const id = `${classId}|${session}`;
    if (!classId || !session || !total || sent.has(id)) continue; // 還沒有人作答的班級不公布
    sent.add(id);
    fetch(CONFIG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'publish', key, classId, session }) })
      .then(r => r.json()).then(d => {
        if (!d.ok) sent.delete(id);
        const old = d.error === 'bad_action';
        if (old !== oldBackend) { oldBackend = old; if (data) draw(); }
      }).catch(() => sent.delete(id));
  }
}
function move(n) { const list = stepsNow(), i = list.indexOf(step) + n; if (step && list[i]) go(list[i]); }

// ---- 回答：老師看過、沒有收起的才投影。只記在這台電腦，記的是編號，不含內容 ----
const store = (() => { try { return JSON.parse(localStorage.getItem('like-who-notes')) || {}; } catch { return {}; } })();
const save = () => { try { localStorage.setItem('like-who-notes', JSON.stringify(store)); } catch {} };
const idOfNote = x => { let h = 5381; for (const c of x.result + x.text) h = (Math.imul(h, 33) ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
const few = k => (data.results.find(x => x.id === k)?.count || 0) < FEW;
const seen = x => idOfNote(x) in store;           // 1 收起、2 放回、0 看過但沒特別選
const off = x => { const v = store[idOfNote(x)]; return v === 1 || (v !== 2 && few(x.result)); };
let listed = null; // 「先看回答」打開時的內容，新的回答不會自己跳進來

// ---- 畫面：山的高度＝測驗結果，水中倒影＝自認像誰，兩邊用同一個比例 ----
const SHAPES = { // 每個人物的山形，[左右位置, 高度]，山頂都是 1
  k: [[-1, 0], [-.72, .2], [-.5, .46], [-.34, .5], [-.12, .88], [0, 1], [.14, .82], [.34, .6], [.5, .34], [.74, .2], [1, 0]],
  s: [[-1, 0], [-.8, .14], [-.56, .4], [-.36, .7], [-.2, .78], [0, 1], [.2, .9], [.4, .56], [.56, .5], [.78, .18], [1, 0]],
  w: [[-1, 0], [-.7, .26], [-.54, .3], [-.3, .66], [-.14, .92], [0, 1], [.12, .74], [.3, .68], [.52, .32], [.8, .12], [1, 0]],
  z: [[-1, 0], [-.76, .12], [-.5, .3], [-.3, .62], [-.16, .7], [0, 1], [.18, .86], [.32, .64], [.6, .42], [.8, .16], [1, 0]]
};
const FIGURE = k => `person-${k}.webp`; // 山裡的人物圖，480×864，去背
Object.keys(SHAPES).forEach(k => { new Image().src = FIGURE(k); }); // 先載入，公布時才不會慢一拍
const F = n => n.toFixed(1);
// 把折點連成圓滑的山稜線
function ridge(pts) {
  let d = `M${F(pts[0][0])} ${F(pts[0][1])}`;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = pts[i - 1], [x, y] = pts[i], m = (a + x) / 2;
    d += `C${F(m)} ${F(b)} ${F(m)} ${F(y)} ${F(x)} ${F(y)}`;
  }
  return d;
}
function hill(id, cx, base, half, h, up) {
  const pts = SHAPES[id].map(([x, y]) => [cx + x * half, base - up * y * h]);
  const line = ridge(pts), right = ridge(pts.slice(5));
  return { all: line + 'Z', line, shade: `${right}L${F(cx + half * .12)} ${F(base)}C${F(cx + half * .2)} ${F(base - up * h * .4)} ${F(cx - half * .12)} ${F(base - up * h * .6)} ${F(cx)} ${F(base - up * h)}Z` };
}
// 人物站在山前，淡到 55%，下半身融進霧裡。和山差不多高；山比較矮時人物仍維持一定大小，不會小到看不清楚
const figureH = (H, half, h) => Math.max(h * 1.03, Math.min(half * 1.25, Math.max(64, Math.min(240, H * .27))));
function figure(k, cx, base, fh) {
  const fw = fh * 480 / 864;
  return `<image href="${FIGURE(k)}" x="${F(cx - fw / 2)}" y="${F(base - fh)}" width="${F(fw)}" height="${F(fh)}" opacity=".55" mask="url(#veil)"/>`;
}
function far(W, y, amp, seed) { // 遠山
  const n = 7, pts = Array.from({ length: n + 1 }, (_, i) => [W * i / n, y - amp * (.35 + .65 * Math.abs(Math.sin(i * 1.9 + seed)))]);
  return `${ridge(pts)}V${F(y + 60)}H0Z`;
}
function paint() {
  const W = $('scene').clientWidth, H = $('scene').clientHeight, small = W < 700, on = !!data && !!step;
  const ids = Object.keys(SHAPES), res = on ? data.results : [], self = on ? data.selfPicks : [];
  const count = (list, id) => list.find(x => x.id === id) || { count: 0, percent: 0 };
  const max = Math.max(1, ...res.map(x => x.count), ...self.map(x => x.count));
  const moon = small ? 46 : Math.min(74, H * .095);
  const topGap = small ? 296 : W < 1100 ? moon * 2 + 122 : 178, foot = small ? 74 : 72;           // 留給標題、月亮和文字
  const unit = (H - topGap - foot - 8) / (Math.max(1, ...res.map(x => x.count)) + Math.max(1, ...self.map(x => x.count)));
  const base = on ? topGap + unit * Math.max(1, ...res.map(x => x.count)) : H * (small ? .7 : .62);
  const side = small ? 6 : W * .05, col = (W - side * 2) / 4, half = col * (small ? .6 : .66);
  const big = small ? 21 : Math.min(38, W * .03), mid = small ? 15 : Math.min(25, W * .02);
  // 遮住時月亮大而置中，公布後移到上方
  const r = on ? moon : Math.min(W * .27, H * .155);
  const mx = W / 2, my = on ? (small ? 172 : r + 20) : H * (small ? .36 : .29);
  const t = (x, y, size, str, fill = 'var(--ink)', more = '') => `<text x="${F(x)}" y="${F(y)}" font-size="${F(size)}" fill="${fill}" text-anchor="middle" ${more}>${esc(str)}</text>`;
  let g = `<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#08242e"/><stop offset="1" stop-color="#3b7884"/></linearGradient>
<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a6470"/><stop offset=".35" stop-color="#123f4b"/><stop offset="1" stop-color="#071e27"/></linearGradient>
<radialGradient id="glow"><stop offset=".3" stop-color="#fff2cc" stop-opacity=".42"/><stop offset="1" stop-color="#fff2cc" stop-opacity="0"/></radialGradient>
<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="#fff"/><stop offset=".98" stop-color="#fff" stop-opacity="0"/></linearGradient>
<mask id="veil" maskContentUnits="objectBoundingBox"><path d="M0 0H1V1H0z" fill="url(#fade)"/></mask>
${ids.map(k => `<linearGradient id="g${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--${k})"/><stop offset=".62" stop-color="var(--${k})"/><stop offset="1" stop-color="#7fb0b2"/></linearGradient>
<linearGradient id="m${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--${k})" stop-opacity=".78"/><stop offset="1" stop-color="var(--${k})" stop-opacity=".38"/></linearGradient>`).join('')}</defs>
<path fill="url(#sky)" d="M0 0H${W}V${F(base)}H0z"/>`;
  g += Array.from({ length: small ? 22 : 46 }, (_, i) => `<circle cx="${F((i * 0.618 % 1) * W)}" cy="${F((i * 0.377 % 1) * base * .6)}" r="${i % 5 ? .9 : 1.6}" fill="#fff" opacity="${.25 + (i % 4) * .14}"/>`).join('');
  g += `<circle cx="${F(mx)}" cy="${F(my)}" r="${F(r * 2.5)}" fill="url(#glow)"/><circle cx="${F(mx)}" cy="${F(my)}" r="${F(r)}" fill="var(--moon)"/>`;
  g += `<path fill="#5b98a0" opacity=".45" d="${far(W, base, H * .2, .4)}"/><path fill="#2f6c79" opacity=".6" d="${far(W, base, H * .13, 2.1)}"/>`;
  if (!on) g += `<path fill="#1d5361" d="${far(W, base, H * .075, 3.6)}"/>`;
  g += `<path fill="url(#sea)" d="M0 ${F(base)}H${W}V${H}H0z"/>`;
  // 月亮裡的已交人數
  if (data) g += `${t(mx, my - r * .5, Math.max(14, r * .24), $('cls').value ? tx('moonClass', { 班級: $('cls').value }) : tx('allClasses', { 班數: CONFIG.CLASSES.length }), '#5a5236')}${t(mx, my + r * .38, r * .98, data.total, '#1f3a42', 'font-weight="700"')}${t(mx, my + r * .74, Math.max(14, r * .24), tx('moonUnit'), '#5a5236')}`;
  if (on) {
    let hills = '', labels = '', tops = '', names = '';
    ids.forEach((k, i) => {
      const cx = side + col * (i + .5), a = count(res, k), b = count(self, k), name = D.people[k].name;
      const h1 = a.count * unit, h2 = b.count * unit;
      const fh = a.count ? figureH(H, half, h1) : 0;
      if (a.count) { const p = hill(k, cx, base, half, h1, 1);
        hills += `<g class="peak up" style="transform-origin:0 ${F(base)}px"><path d="${p.all}" fill="url(#g${k})"/><path d="${p.shade}" fill="#06202a" opacity=".2"/><path d="${p.line}" fill="none" stroke="#f0d79a" stroke-width="1.6" opacity=".75"/>${figure(k, cx, base, fh)}</g>`; }
      if (b.count) { const p = hill(k, cx, base, half, h2, -1);
        hills += `<g class="peak" style="transform-origin:0 ${F(base)}px"><path d="${p.all}" fill="url(#m${k})"/></g>`; }
      const y = base - Math.max(h1, fh * .95) - 12; // 字放在山頂和人物頭頂的上方
      tops += t(cx, y - mid * 1.25, big, name, 'var(--ink)', 'font-weight="700"') + t(cx, y, mid, `${tx('peak', { 人數: a.count })} ${small ? '' : a.percent + '%'}`.trim(), 'var(--ink)')
        + (small ? t(cx, y - mid * 1.25 - big * 1.05, 14, a.percent + '%', 'var(--soft)') : '');
      // 只看自認時，山還沒升起，名字和開場題的原句放在水面上
      const line = small ? '' : D.opening.options[k];
      names += t(cx, base - (small ? 16 : mid * 1.9), big, name, 'var(--ink)', 'font-weight="700"') + (line ? t(cx, base - 18, Math.min(mid, col * .94 / line.length), line, '#d6e4e4') : '');
      const yb = base + h2 + mid + 10;
      labels += t(cx, yb, mid, small ? tx('peak', { 人數: b.count }) : `${tx('mirror', { 人數: b.count })} ${b.percent}%`, '#cfe2e2') + (small ? t(cx, yb + 18, 14, b.percent + '%', 'var(--soft)') : '');
    });
    g += hills;
    // 水紋，把倒影切成一段一段
    const sea = H - base;
    g += Array.from({ length: Math.floor(sea / 15) }, (_, i) => { const y = base + 9 + i * 15, w = W * (.1 + (i * .37 % 1) * .16);
      return [0, 1, 2].map(n => { const x = ((i * .29 + n * .36) % 1) * W; return `<path d="M${F(x)} ${F(y)}q${F(w / 2)} ${i % 2 ? 4 : -4} ${F(w)} 0" fill="none" stroke="#0a2f3a" stroke-width="${F(1.5 + i * .1)}" opacity=".5"/>`; }).join(''); }).join('');
    g += `<path d="M0 ${F(base)}H${W}" stroke="#d8efe9" stroke-width="1.5" opacity=".7"/>`;
    g += `<g class="lab"><g>${labels}</g><g class="uplab">${tops}</g></g><g class="names">${names}</g>`;
  } else {
    g += `<path d="M${F(W / 2 - r)} ${F(base + 24)}q${F(r)} 8 ${F(r * 2)} 0M${F(W / 2 - r * .7)} ${F(base + 44)}q${F(r * .7)} -7 ${F(r * 1.4)} 0M${F(W / 2 - r * .4)} ${F(base + 64)}q${F(r * .4)} 6 ${F(r * .8)} 0" fill="none" stroke="var(--moon)" stroke-width="3" stroke-linecap="round" opacity=".4"/>`;
  }
  $('paint').setAttribute('viewBox', `0 0 ${W} ${H}`);
  $('paint').innerHTML = g;
}

const CUP = c => `<svg viewBox="-28 -16 56 34"><path d="M-17-9H17C16 4 9 9 0 9S-16 4-17-9z" fill="${c ? '#e2573c' : '#54808a'}"/><ellipse cy="-9" rx="17" ry="4.5" fill="${c ? '#ffe9c9' : '#a9c6ca'}"/><path d="M-17-8q-9-2-9 3 3 4 11 2M17-8q9-2 9 3-3 4-11 2" fill="${c ? '#a82814' : '#3a6570'}"/><path d="M-22 14q11-5 22 0t22 0" fill="none" stroke="#7fb0b2" stroke-width="1.5" opacity=".6"/></svg>`;

function warn(t) { $('warn').textContent = t; $('warn').hidden = !t; }

function drawDays() {
  const c = $('cls').value;
  $('sessionL').hidden = !!known;
  $('daysL').hidden = !known || !c;
  if ($('daysL').hidden) return;
  const list = daysOf(c), cur = data?.session || pick(c);
  const all = [...new Set([TODAY, cur, ...list.map(x => x.session)])];
  $('days').innerHTML = all.map(s => { const n = list.find(x => x.session === s)?.count || 0;
    return `<option value="${esc(s)}"${s === cur ? ' selected' : ''}>${esc(tx('day', { 日期: s === TODAY ? tx('today', { 日期: day(s) }) : day(s), 人數: n }))}</option>`; }).join('');
}
function draw() {
  const on = !!data && !!step, at = s => on && !tool && (step === 'all' || step === s), scene = $('scene').classList;
  $('cover').hidden = !D || on || !!tool;
  $('state').textContent = !data ? tx('loading') : data.total ? '' : tx('nobody');
  $('reveal').hidden = !data?.total;
  $('acts').hidden = !data;
  $('talk').hidden = $('steps').hidden = $('again').hidden = !on;
  $('matchBox').hidden = !at('match');
  $('table').hidden = !at('grid');
  $('classBox').hidden = !at('classes') || !data.parts;
  $('endBox').hidden = !at('end');
  $('personBox').hidden = !ORDER.some(k => at(SUM + k) || at(k));
  $('seatBox').hidden = !data || !(tool === 'seats' || step === 'all');
  $('noteBox').hidden = !data || !(tool === 'notes' || step === 'all');
  $('seats').setAttribute('aria-pressed', tool === 'seats');
  $('notes').setAttribute('aria-pressed', tool === 'notes');
  if (D) drawDays();
  // 自認：只有倒影；結果：山才升起
  scene.toggle('slim', !!tool || (on && !['all', 'self', 'result'].includes(step)));
  scene.toggle('thin', on && !tool && step.startsWith(SUM)); // 統整頁字多，上方留窄一點
  scene.toggle('noclass', on && !tool && ORDER.includes(whoOf(step))); // 投影同學的回答時，不顯示班級
  if (!on) scene.add('flat');
  if (!on || step === 'self') scene.add('noup');
  paint();
  if (on) requestAnimationFrame(() => requestAnimationFrame(() => { scene.remove('flat'); if (step !== 'self') scene.remove('noup'); }));
  if (on) {
    const list = stepsNow(), i = list.indexOf(step);
    $('cap').textContent = stepCap(step);
    $('prev').disabled = i <= 0; $('next').disabled = i === list.length - 1;
    $('steps').innerHTML = list.filter(s => !ORDER.includes(s)).map(s => `<button data-step="${s}" aria-pressed="${whoOf(s) === whoOf(step) && !tool}">${esc(stepName(s))}</button>`).join('');
  }
  if (!data) return;
  const tips = [];
  if (data.count !== D.questions.length) tips.push(`題數不一致：questions.json 有 ${D.questions.length} 題，後端設定是 ${data.count} 題，學生會送不出去。請把 Code.gs 的 COUNT 改成 ${D.questions.length} 並重新發布。`);
  const lack = CONFIG.CLASSES.filter(c => !data.classes.includes(c));
  if (lack.length) tips.push(`後端的 CLASSES 還沒有 ${lack.join('、')}，這些班級會送不出去。`);
  if (data.otherVersions) tips.push(`另外有 ${data.otherVersions} 筆是其他版本題目的作答，沒有算進來。`);
  if (oldBackend) tips.push(tx('publishOld'));
  warn(tips.join(' '));
  drawSeats();
  drawNotes();
  if (!on) { for (const id of ['match', 'cups', 'matrix', 'find', 'classTable', 'personBox', 'quotes']) $(id).textContent = ''; return; }
  const n = data.matched.count, name = id => esc(D.people[id].name);
  $('match').innerHTML = esc(tx('match')).replaceAll('{全部}', data.total).replaceAll('{人數}', `<b>${n}</b>`).replaceAll('{百分比}', `<b>${data.matched.percent}%</b>`);
  $('cups').className = data.total > 50 ? 'many' : '';
  $('cups').innerHTML = Array.from({ length: data.total }, (_, i) => CUP(i < n).replace('<svg', `<svg style="transform:translateY(${F(Math.sin(i * .55) * 7)}px)"`)).join('');
  $('cupKey').innerHTML = `<span>${CUP(1)}${esc(tx('same', { 人數: n }))}</span><span>${CUP(0)}${esc(tx('different', { 人數: data.total - n }))}</span>`;
  const max = Math.max(1, ...data.matrix.flatMap(m => m.results));
  $('matrix').innerHTML = `<table><thead><tr><th scope="col">${esc(tx('gridHead'))}</th>${data.matrix.map(m => `<th scope="col" style="--c:var(--ink)">${name(m.self)}</th>`).join('')}</tr></thead><tbody>${
    data.matrix.map((m, i) => `<tr><th scope="row" style="--c:var(--ink)">${name(m.self)}</th>${m.results.map((x, j) =>
      `<td class="${i === j ? 'same' : ''}${x ? '' : ' zero'}" style="--c:var(--${data.matrix[j].self});--d:clamp(32px,${F(4 + 5 * Math.sqrt(x / max))}vw,${F(38 + 54 * Math.sqrt(x / max))}px)"><i>${x}</i></td>`).join('')}</tr>`).join('')}</tbody></table>`;
  // 對照表裡人數最多的「不一樣」，可以直接念出來當討論的開頭
  const top = data.matrix.flatMap((m, i) => m.results.map((x, k) => ({ x, i, k }))).filter(c => c.i !== c.k).sort((a, b) => b.x - a.x)[0];
  $('find').textContent = top.x < FEW ? '' : tx('gridFind', { 自認: D.people[data.matrix[top.i].self].name, 結果: D.people[data.matrix[top.k].self].name, 人數: top.x, 全部: data.matrix[top.i].results.reduce((a, b) => a + b) });
  drawClasses();
  $('quotes').innerHTML = ORDER.map(k => { const p = D.people[k];
    return `<div style="--c:var(--${k})"><h3>${esc(p.name)}</h3><p>${esc(tx('sum_' + k))}</p><p class="kai">${esc(p.quote)}</p><small>${esc(p.quoteSource)}</small></div>`; }).join('');
  $('personBox').innerHTML = ORDER.map(k => (at(SUM + k) ? summary(k) : '') + (at(k) ? person(k) : '')).join('');
}
function drawClasses() {
  if (!data.parts) return;
  $('classDays').textContent = tx('classDays', { 場次: data.parts.map(p => tx('classDay', { 班級: p.classId, 日期: day(p.session), 人數: p.total })).join('、') });
  $('classTable').innerHTML = `<table><thead><tr><th></th>${data.results.map(x => `<th scope="col" style="--c:var(--ink)">${esc(D.people[x.id].name)}</th>`).join('')}</tr></thead><tbody>${data.parts.map(p =>
    `<tr><th scope="row" style="--c:var(--ink)">${esc(p.classId)}</th>${p.results.map(x => `<td class="${x.count ? 'same' : 'zero'}" style="--c:var(--${x.id});--d:${F(44 + 60 * Math.sqrt(x.percent / 100))}px"><i>${Math.round(x.percent)}%</i><small>${esc(tx('peak', { 人數: x.count }))}</small></td>`).join('')}</tr>`).join('')}</tbody></table>`;
}
// 統整頁：左邊是這次八題裡屬於他的選項，右邊是對應的想法和原句
let zoom = -1; // 放大中的那一列
function summary(k) {
  const p = D.people[k], n = data.results.find(x => x.id === k)?.count || 0;
  return `<section class="band"><div class="in sum${zoom < 0 ? '' : ' zoom'}" style="--c:var(--${k})"><img class="fig" src="${FIGURE(k)}" alt=""><div><div class="sumTop"><h2>${esc(p.name)}</h2><p class="kai">${esc(tx('sum_' + k))}</p><small>${esc(p.source)}　${esc(tx('sumCount', { 人數: n }))}</small></div>
<div class="sumRow sumHead"><small>${esc(tx('sumLeft', { 人物: p.name }))}</small><small>${esc(tx('sumRight'))}　${esc(tx('sumZoom'))}</small></div>${GROUPS[k].map((ids, i) => { const t = `sum_${k}${i + 1}`;
    return `<div class="sumRow${i === zoom ? ' on' : ''}" data-zoom="${i}" role="button" tabindex="0" aria-pressed="${i === zoom}"><ul>${ids.map(id => D.questions.find(q => q.id === id)).filter(Boolean).map(q => `<li><small>${esc(tx('sit_' + q.id))}</small><span>${esc(q.options[k])}</span></li>`).join('')}</ul><div><h3>${esc(tx(t))}</h3><p class="kai">${esc(tx(t + 'Quote'))}</p><p>${esc(tx(t + 'Why'))}</p></div></div>`; }).join('')}</div></div></section>`;
}
// 一位古人的講解畫面：第一題的情境、這位古人的選項、被反問的問題，最後是同學的回答。不顯示班級和座號
function person(k) {
  const p = D.people[k], r = D.reflection, back = r && D.questions.find(q => q.id === r.questionId);
  const mine = data.notes.filter(x => x.result === k), list = mine.filter(x => seen(x) && !off(x)), wait = mine.filter(x => !seen(x)).length;
  return `<section class="band"><div class="in talk"><img class="fig" src="${FIGURE(k)}" alt=""><div><div class="who"><h2>${esc(p.name)}</h2><p class="kai">${esc(p.quote)}</p><small>${esc(p.quoteSource)}</small></div>${
    back ? `<div class="view"><small>${esc(tx('flowScene'))}</small><p>${esc(back.situation)}</p></div>` : ''}<div class="view"><small>${esc(tx('flowThink', { 人物: p.name }))}</small>${back ? `<p class="kai">「${esc(back.options[k])}」</p>` : ''}${r ? `<p>${esc(r.people[k].value)}</p>` : ''}</div></div>
<div class="right"><div class="ask"><small>${esc(tx('flowAsk'))}</small><p class="kai">${esc(r ? r.people[k].ask : p.challenge || '')}</p></div>${
    list.length ? `<div><p class="said">${esc(tx('flowSaid', { 人物: p.name, 則數: list.length }))}</p><div class="slips">${list.map(x => `<p>${esc(x.text)}</p>`).join('')}</div></div>` : wait ? '' : `<p class="lead">${esc(tx('flowNone'))}</p>`}${
    wait ? `<p class="lead">${esc(tx('notesWait', { 則數: wait }))}</p>` : ''}</div></div></section>`;
}
function drawSeats() {
  const one = $('cls').value, last = +$('last').value;
  $('lastL').hidden = !one;
  if (tool !== 'seats' && step !== 'all') { $('seatList').textContent = ''; return; }
  $('seatList').innerHTML = (one ? [one] : CONFIG.CLASSES).map(c => {
    const got = new Set(data.seats.filter(x => x.classId === c).map(x => x.seat));
    const end = Math.max(0, ...got, one && last <= 60 ? last || 0 : 0);
    const cells = Array.from({ length: end }, (_, i) => `<span${got.has(i + 1) ? ' class="got"' : ` title="${i + 1} 號還沒交"`}>${i + 1}</span>`).join('');
    return `<p class="kai" style="font-size:24px;margin:10px 0">${esc(tx('seatsDone', { 班級: c, 人數: got.size }))}${end > got.size ? esc(tx('seatsLack', { 人數: end - got.size })) : ''}</p><div class="seats">${cells}</div>`;
  }).join('');
}
function drawNotes() {
  if (tool !== 'notes' && step !== 'all') { listed = null; $('noteList').textContent = ''; return; }
  if (!listed) listed = data.notes;
  const fresh = data.notes.filter(x => !listed.some(y => y.text === x.text && y.result === x.result)).length;
  $('fresh').hidden = !fresh;
  $('fresh').textContent = tx('notesNew', { 則數: fresh });
  for (const x of listed) if (!seen(x)) store[idOfNote(x)] = 0;
  save();
  $('noteList').innerHTML = Object.keys(SHAPES).map(k => {
    const list = listed.filter(x => x.result === k), name = D.people[k].name;
    return list.length ? `<div><h3>${esc(name)}</h3>${few(k) ? `<p class="care">${esc(tx('notesFew', { 人物: name, 人數: data.results.find(x => x.id === k).count }))}</p>` : ''}<div class="slips pick">${list.map(x =>
      `<div class="${off(x) ? 'off' : ''}"><p>${esc(x.text)}</p><button data-note="${idOfNote(x)}" data-to="${off(x) ? 2 : 1}">${esc(tx(off(x) ? 'noteShow' : 'noteHide'))}</button></div>`).join('')}</div></div>` : '';
  }).join('') || `<p>${esc(tx('notesNone'))}</p>`;
}

$('login').onsubmit = async e => {
  e.preventDefault();
  if (!CONFIG.API_URL) { $('loginT').textContent = 'config.js 還沒填後端網址。'; return; }
  $('enter').disabled = true;
  $('loginT').textContent = '';
  key = $('key').value;
  try {
    const r = await fetch('questions.json', { cache: 'no-cache' });
    D = await r.json();
    const d = await ask();
    if (!d.ok) throw d.error;
    $('title').textContent = D.title;
    $('key').value = '';
    $('login').hidden = true;
    $('panel').hidden = false;
    data = d;
    draw();
    timer = setTimeout(refresh, EVERY);
  } catch (err) {
    key = '';
    $('loginT').textContent = err === 'forbidden' ? tx('keyBad') : tx('loginFail');
  }
  $('enter').disabled = false;
};
// 換班級或場次時，一律重新遮住。離開選單，之後按方向鍵才不會誤換班級
function change() { step = tool = ''; $('last').value = ''; data = null; listed = null; warn(''); draw(); refresh(); scrollTo({ top: 0 }); document.activeElement?.blur(); }
$('cls').onchange = $('session').onchange = change;
$('days').onchange = () => { manual[$('cls').value] = $('days').value; change(); };
$('reveal').onclick = () => go('self');
$('again').onclick = () => go('');
$('prev').onclick = () => move(-1);
$('next').onclick = () => move(1);
$('steps').onclick = e => { const b = e.target.closest('[data-step]'); if (b) go(b.dataset.step); };
for (const id of ['seats', 'notes']) $(id).onclick = () => { tool = tool === id ? '' : id; draw(); scrollTo({ top: 0 }); };
$('noteList').onclick = e => { const b = e.target.closest('[data-note]'); if (b) { store[b.dataset.note] = +b.dataset.to; drawNotes(); } };
// 統整頁：點一列放大，再點一次恢復
function zoomRow(e) { const r = e.target.closest('[data-zoom]'); if (!r || step === 'all') return; e.preventDefault();
  const i = +r.dataset.zoom; zoom = zoom === i ? -1 : i; $('personBox').innerHTML = summary(whoOf(step)); $('personBox').querySelector(`[data-zoom="${i}"]`).focus({ preventScroll: true }); scrollTo({ top: 0 }); }
$('personBox').onclick = zoomRow;
$('personBox').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') zoomRow(e); };
$('fresh').onclick = () => { listed = null; drawNotes(); };
$('full').hidden = !document.fullscreenEnabled;
$('full').onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); };
// 方向鍵或簡報筆換步驟。還沒公布時按了沒有作用；內容超過一頁時，簡報筆會先往下捲
addEventListener('keydown', e => {
  if (!step || tool || $('qr').open || e.ctrlKey || e.altKey || e.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  const page = document.documentElement, down = page.scrollHeight - innerHeight - scrollY > 40, up = scrollY > 40;
  const n = e.key === 'ArrowRight' || (e.key === 'PageDown' && !down) ? 1 : e.key === 'ArrowLeft' || (e.key === 'PageUp' && !up) ? -1 : 0;
  if (n) { e.preventDefault(); move(n); }
});
// ---- 投影 QR code：不用密碼。網址跟著這個網站走；老師頁網址有指定場次（例如 session=test），學生的網址也會帶同一個 ----
function qrLink(c) {
  const u = new URL(CONFIG.SITE_URL || './', location.href);
  u.search = u.hash = '';
  u.searchParams.set('class', c);
  if (FIXED) u.searchParams.set('session', FIXED);
  return u.href;
}
function qrSvg(text) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), pad = 4; let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + pad} ${y + pad}h1v1h-1z`;
  return `<svg viewBox="0 0 ${n + pad * 2} ${n + pad * 2}" shape-rendering="crispEdges" role="img" aria-label="QR code"><path fill="#fff" d="M0 0h${n + pad * 2}v${n + pad * 2}H0z"/><path fill="#000" d="${d}"/></svg>`;
}
let qrClass = CONFIG.CLASSES.includes(url.get('class')) ? url.get('class') : ''; // 還沒選班級時先不出條碼，免得投影錯班
function drawQr() {
  $('qrCode').innerHTML = qrClass ? qrSvg(qrLink(qrClass)) : '';
  $('qrCode').hidden = !qrClass;
  $('qrName').textContent = qrClass ? tx('qrName', { 班級: qrClass }) : tx('qrPick');
  $('qrHow').textContent = qrClass ? tx('qrHow', { 班級: qrClass }) : '';
  $('qrTest').hidden = !/^test/i.test(FIXED);
  $('qrPick').innerHTML = CONFIG.CLASSES.map(c => `<button data-qr="${esc(c)}" aria-pressed="${c === qrClass}">${esc(tx('qrName', { 班級: c }))}</button>`).join('');
}
document.querySelectorAll('.qrOpen').forEach(b => {
  b.hidden = typeof qrcode !== 'function'; // 少了 qr.js 時不顯示按鈕，其他功能照常
  b.onclick = () => { if (key) qrClass = $('cls').value; drawQr(); $('qr').showModal(); };
});
// 在這裡換班級，老師頁也一起換，關掉後就是同一班
$('qrPick').onclick = e => {
  const c = e.target.closest('[data-qr]')?.dataset.qr;
  if (!c) return;
  qrClass = c; drawQr();
  $('qrPick').querySelector(`[data-qr="${c}"]`).focus();
  if ($('cls').value !== c) { $('cls').value = c; if (key && D) change(); }
};
$('qrClose').onclick = () => $('qr').close();
$('last').oninput = () => { if (data) drawSeats(); };
let width = 0;
addEventListener('resize', () => { if (innerWidth !== width) { width = innerWidth; paint(); } }); // 手機捲動時網址列收合不用重畫
width = innerWidth;
paint();
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else refresh(); });
}

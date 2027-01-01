// Тренажёр по учебнику HUNA ARABIC, том 1. Данные: data.js (VOCAB, DIALOGS, BOOKTXT), content.js.
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const view = $("#view");
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 864e5);
const noHar = s => s.replace(/[\u064B-\u0652\u0670\u0640]/g, "");
const norm = s => noHar(s).replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").toLowerCase();
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const INTERVALS = [0, 1, 2, 4, 7, 15, 30]; // дни до следующего повтора по ступеням
const KEY = "huna1-state";
const APP_VERSION = 11; // увеличивай при каждом обновлении вместе с номером в sw.js
const SPK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 8.5a5 5 0 010 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

// ---------- состояние ----------
const fresh = () => ({ pos: { ch: 1, les: 1 }, c: {}, hw: {}, ans: {}, custom: [], tests: [], days: {}, rate: 0.85, front: "ar", upd: 0 });
let S = fresh();
let UI = { tab: "today", ch: null, dlg: null, ref: false, sess: null, hwch: null, dOpt: { tr: true, har: true, mem: false, nw: true }, wf: "all", wq: "", tset: { scope: "les", mode: "ar", n: 10 }, openKey: {} };

function load() {
  try { const r = localStorage.getItem(KEY); if (r) S = Object.assign(fresh(), JSON.parse(r)); } catch (e) {}
  const h = window.claude && window.claude.hot && window.claude.hot.data;
  if (h && h.upd > (S.upd || 0)) S = Object.assign(fresh(), h);
}
function save() {
  S.upd = Date.now();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
  queueDb();
}
try { window.claude && window.claude.hot && window.claude.hot.snapshot && window.claude.hot.snapshot(() => S); } catch (e) {}

// хранение в аккаунте (общая база страницы): прогресс виден с телефона и с компьютера
let db = null, dbReady = false, dbTimer = null, syncNote = "Прогресс хранится в этом телефоне. Не удаляй иконку с экрана, иначе он сотрётся";
async function initDb() {
  try {
    db = await (window.claude && window.claude.use ? window.claude.use("db") : null);
    if (!db) return;
    const snap = await db.doc("state/main").get();
    if (!snap.exists && snap.metadata && snap.metadata.fromCache) return;
    let remote = 0;
    if (snap.exists) {
      const d = snap.data(); remote = d.upd || 0;
      if (d.json && remote > (S.upd || 0)) {
        S = Object.assign(fresh(), JSON.parse(d.json));
        try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
        if (!UI.sess) render();
      }
    }
    dbReady = true; syncNote = "Прогресс сохраняется в твоём аккаунте Claude";
    if ((S.upd || 0) > remote) pushDb();
    if (UI.tab === "today" && !UI.sess) render();
  } catch (e) {}
}
function queueDb() { if (!dbReady) return; clearTimeout(dbTimer); dbTimer = setTimeout(pushDb, 2500); }
async function pushDb() { try { await db.doc("state/main").set({ json: JSON.stringify(S), upd: S.upd }); } catch (e) {} }

// ---------- звук ----------
let arVoice = null, tts = null;
function pickVoice() {
  try { const v = speechSynthesis.getVoices().filter(v => /^ar/i.test(v.lang)); arVoice = v.find(x => /SA|EG/i.test(x.lang)) || v[0] || null; } catch (e) { arVoice = null; }
  document.body.classList.toggle("no-audio", !(arVoice || tts));
}
// Голос телефона глотает последнюю краткую гласную (حَالُكَ звучит как «халюк»).
// В коротких словах дописываем букву долготы, чтобы окончание было слышно: كَ → كا, كِ → كي, ـُ → ـو.
function fullEnding(text) {
  return text.split("،").map(part => {
    const p = part.trim();
    if (!p || p.split(" ").length > 2) return part;
    const last = p[p.length - 1], add = { "\u064E": "ا", "\u0650": "ي", "\u064F": "و" }[last];
    if (!add) return part;
    const before = p[p.length - 2];
    if (before === "ا" || before === "ى" || before === "ة") return part;
    return " " + p + add + " ";
  }).join("،");
}
function speak(text) {
  text = String(text).replace(/ﷺ/g, " صلى الله عليه وسلم ").replace(/[|–\-\/=()«»"…_+]/g, "، ").replace(/\s+/g, " ").trim();
  if (!text) return;
  // Голос путается на словах, которые начинаются с алифа с огласовкой (اِسْم читал как «асам»).
  // Для озвучки ставим хамзу: اِ → إِ, اُ → أُ, اَ → أَ. На экране слово остаётся как в учебнике.
  text = text.replace(/(^|[\s،])ا([\u064E\u064F\u0650])/g, (m, a, h) => a + (h === "\u0650" ? "إ" : "أ") + h);
  text = fullEnding(text);
  try {
    if (arVoice) {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text); u.voice = arVoice; u.lang = arVoice.lang; u.rate = S.rate || 0.85; speechSynthesis.speak(u);
    } else if (tts) {
      tts.speak(text, { language: "ar", rate: Math.max(0.7, Math.min(1.5, (S.rate || 0.85) + 0.1)) }).catch(() => {});
    }
  } catch (e) {}
}
async function initAudio() {
  document.body.classList.add("no-audio");
  try { if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.addEventListener("voiceschanged", pickVoice); } } catch (e) {}
  try { tts = await (window.claude && window.claude.use ? window.claude.use("tts") : null); pickVoice(); } catch (e) {}
}

// ---------- выборки ----------
const inScope = (v, p) => v.ch < p.ch || (v.ch === p.ch && v.les <= p.les);
const studied = () => VOCAB.filter(v => inScope(v, S.pos));
const st = id => S.c[id];
const level = id => { const c = st(id); return !c ? 0 : c.b >= 4 ? 3 : c.b >= 2 ? 2 : 1; };
const dueCards = () => studied().filter(v => st(v.id) && st(v.id).d <= today());
const newCards = () => studied().filter(v => !st(v.id));
const chName = n => CHAPTERS[n - 1];
const lesWords = (ch, les) => VOCAB.filter(v => v.ch === ch && v.les === les);
const markDay = () => { S.days[today()] = (S.days[today()] || 0) + 1; };
function streak() { let n = 0, d = today(); if (!S.days[d]) d--; while (S.days[d]) { n++; d--; } return n; }
function grade(id, ok) {
  const c = S.c[id] || { b: 0, d: today() };
  if (ok) { c.b = Math.min(6, c.b ? c.b + 1 : 2); c.d = today() + INTERVALS[c.b]; }
  else { c.b = 1; c.d = today(); }
  S.c[id] = c; markDay();
}
function scopeWords(scope) {
  if (scope === "les") return lesWords(S.pos.ch, S.pos.les);
  if (scope === "ch") return VOCAB.filter(v => v.ch === S.pos.ch && v.les <= S.pos.les);
  if (scope === "all") return studied();
  const n = +scope.slice(1); return VOCAB.filter(v => v.ch === n);
}
function scopeLines(scope) {
  let ds;
  if (scope === "les") ds = DIALOGS.filter(d => d.ch === S.pos.ch && d.les === S.pos.les);
  else if (scope === "ch") ds = DIALOGS.filter(d => d.ch === S.pos.ch && d.les <= S.pos.les);
  else if (scope === "all") ds = DIALOGS.filter(d => inScope(d, S.pos));
  else ds = DIALOGS.filter(d => d.ch === +scope.slice(1));
  return ds.flatMap(d => d.lines).filter(l => { const n = l[1].split(" ").length; return n >= 3 && n <= 9; });
}
const scopeLabel = s => s === "les" ? `Глава ${S.pos.ch}, урок ${S.pos.les}` : s === "ch" ? `Глава ${S.pos.ch} до урока ${S.pos.les}` : s === "all" ? "Всё пройденное" : `Глава ${s.slice(1)} целиком`;

// ---------- общие кусочки ----------
const spkBtn = text => `<button class="spk" type="button" data-say="${esc(text)}" aria-label="Послушать">${SPK}</button>`;
const wordRow = v => `<div class="word"><span class="dot b${level(v.id)}" title="ступень"></span><span class="ru">${esc(v.ru)}</span><span class="ar">${esc(v.ar)}</span>${spkBtn(v.ar)}</div>`;
const table = rows => `<div class="tbl">${rows.map(r => `<div><span class="ar">${esc(r[0])}</span><span class="muted">${esc(r[1])}</span></div>`).join("")}</div>`;
const bar = (a, b) => `<div class="bar" role="img" aria-label="${a} из ${b}"><i style="width:${b ? Math.round(a / b * 100) : 0}%"></i></div>`;
function go(tab, patch) { UI.tab = tab; UI.sess = null; Object.assign(UI, patch || {}); try { history.replaceState(null, "", "#" + tab); } catch (e) {} render(); view.scrollTop = 0; }

// ---------- экран: сегодня ----------
function vToday() {
  const all = studied(), due = dueCards().length, nw = newCards().length, learned = all.filter(v => level(v.id) === 3).length;
  const ch = chName(S.pos.ch), pend = pendingHw().slice(0, 3);
  const last = S.tests[S.tests.length - 1];
  return `
  <section class="card stack">
    <h3>Где я сейчас</h3>
    <div class="row">
      <select id="pos-ch" aria-label="Глава">${CHAPTERS.map(c => `<option value="${c.n}" ${c.n === S.pos.ch ? "selected" : ""}>Глава ${c.n}. ${esc(c.ru)}</option>`).join("")}</select>
      <select id="pos-les" aria-label="Урок">${ch.lessons.map((l, i) => `<option value="${i + 1}" ${i + 1 === S.pos.les ? "selected" : ""}>Урок ${i + 1}. ${esc(l)}</option>`).join("")}</select>
    </div>
    <p class="muted small">Выбери урок, который сейчас проходишь с учителем. Слова и тесты подстроятся.</p>
  </section>
  <section class="card stack">
    <h2>Повторение слов</h2>
    <div class="row"><div class="stat"><b>${due}</b><span class="muted small">пора повторить</span></div><div class="stat"><b>${nw}</b><span class="muted small">новых</span></div><div class="stat"><b>${streak()}</b><span class="muted small">дней подряд</span></div></div>
    <button class="btn wide" type="button" data-act="review" ${due + nw ? "" : "disabled"}>${due + nw ? "Начать повторение" : "На сегодня всё повторено"}</button>
    <div><div class="row small muted" style="justify-content:space-between"><span>Выучено слов</span><span>${learned} из ${all.length}</span></div>${bar(learned, all.length)}</div>
  </section>
  <section class="card stack">
    <h3>Текущий урок</h3>
    <div class="ar" style="font-size:24px;text-align:right">${esc(ch.ar)}</div>
    <div class="row">
      <button class="btn ghost" type="button" data-act="open-lesson">Диалоги урока</button>
      <button class="btn ghost" type="button" data-act="test-les">Тест по уроку</button>
      <button class="btn ghost" type="button" data-act="hw">Д/З главы</button>
    </div>
    ${last ? `<p class="muted small">Последний тест: ${last.ok} из ${last.n} верно</p>` : ""}
  </section>
  ${pend.length ? `<section class="card stack"><h3>Не сделано из домашнего</h3><div class="list">${pend.map(p => `<div><b>${esc(p.t)}</b><div class="muted small">${esc(p.sub)}</div></div>`).join("")}</div><button class="btn line" type="button" data-act="hw">Открыть домашние задания</button></section>` : ""}
  <section class="card stack">
    <h3>Настройки</h3>
    <label class="row needs-audio">Скорость голоса <select id="set-rate"><option value="0.65" ${S.rate == 0.65 ? "selected" : ""}>медленно</option><option value="0.85" ${S.rate == 0.85 ? "selected" : ""}>спокойно</option><option value="1" ${S.rate == 1 ? "selected" : ""}>обычно</option></select></label>
    <label class="row">На карточке сначала <select id="set-front"><option value="ar" ${S.front === "ar" ? "selected" : ""}>арабское слово</option><option value="ru" ${S.front === "ru" ? "selected" : ""}>перевод</option></select></label>
    <p class="muted small">${esc(syncNote)}.</p>
    <div class="row" style="justify-content:space-between"><span class="muted small">Версия ${APP_VERSION}</span><button class="btn line" type="button" data-act="reload">Обновить приложение</button></div>
  </section>`;
}
function pendingHw() {
  const out = [];
  S.custom.filter(c => !c.done).forEach(c => out.push({ t: c.t, sub: "От учителя" + (c.due ? ", к " + c.due.split("-").reverse().join(".") : "") }));
  (HOMEWORK[S.pos.ch] || []).filter(h => !S.hw[h.id]).forEach(h => out.push({ t: h.t, sub: `Учебник, глава ${S.pos.ch}, стр. ${h.page}` }));
  return out;
}

// ---------- экран: книга ----------
function vBook() {
  if (UI.ref) return `<button class="btn line" type="button" data-act="book-home">‹ К главам</button>` + REFERENCE.map(r => `<section class="card stack"><h2>${esc(r.t)}</h2>${table(r.rows)}</section>`).join("");
  if (UI.dlg) return vDialog();
  if (UI.ch) return vChapter();
  return `<section class="card"><h2>Главы учебника</h2><div class="list">${CHAPTERS.map(c => {
    const w = VOCAB.filter(v => v.ch === c.n), l = w.filter(v => level(v.id) === 3).length;
    return `<button class="linkrow" type="button" data-ch="${c.n}"><span class="num">${c.n}</span><span class="t"><b>${esc(c.ru)}</b><span class="ar" style="display:block;text-align:left;direction:rtl;font-size:18px">${esc(c.ar)}</span><span class="muted small">${l} из ${w.length} слов выучено</span></span><span class="go">›</span></button>`;
  }).join("")}</div></section>
  <button class="btn ghost wide" type="button" data-act="ref">Справочник: числа, дни, цвета, месяцы</button>`;
}
function vChapter() {
  const c = chName(UI.ch), notes = NOTES[UI.ch] || [];
  return `<button class="btn line" type="button" data-act="book-home">‹ К главам</button>
  <section class="card stack"><h3>Глава ${c.n}</h3><h2>${esc(c.ru)}</h2><div class="ar" style="font-size:26px;text-align:right">${esc(c.ar)}</div></section>
  ${c.lessons.map((name, i) => {
    const ds = DIALOGS.filter(d => d.ch === c.n && d.les === i + 1), w = lesWords(c.n, i + 1);
    return `<section class="card stack"><h3>Урок ${i + 1}</h3><h2>${esc(name)}</h2>
      <div class="list">${ds.map(d => `<button class="linkrow" type="button" data-dlg="${d.id}"><span class="num">${d.n}</span><span class="t"><b>Диалог ${d.n}</b><span class="muted small" style="display:block">${esc(d.lines[0][2])} · стр. ${d.page}</span></span><span class="go">›</span></button>`).join("")}</div>
      <details><summary>Слова урока (${w.length})</summary><div class="list">${w.map(wordRow).join("")}</div></details>
      <div class="row"><button class="btn ghost" type="button" data-learn="${c.n}:${i + 1}">Учить слова</button><button class="btn ghost" type="button" data-testles="${c.n}:${i + 1}">Тест</button></div>
    </section>`;
  }).join("")}
  ${notes.length ? `<section class="card stack"><h2>Правила главы</h2>${notes.map(n => `<details><summary>${esc(n.t)}</summary>${n.p ? `<p class="muted">${esc(n.p)}</p>` : ""}${table(n.rows)}</details>`).join("")}</section>` : ""}
  <button class="btn line wide" type="button" data-act="hw-ch">Домашние задания главы</button>`;
}
// Переход между диалогами подряд по всей книге. Режим (перевод, заучивание) при переходе сохраняется.
function dlgNav(d) {
  const i = DIALOGS.indexOf(d), p = DIALOGS[i - 1], n = DIALOGS[i + 1];
  const lbl = x => `Диалог ${x.n}${x.ch !== d.ch ? ", глава " + x.ch : ""}`;
  return `<div class="row" style="flex-wrap:nowrap">
    <button class="btn line" style="flex:1" type="button" ${p ? `data-dlg="${p.id}"` : "disabled"}>‹ ${p ? lbl(p) : "Начало"}</button>
    <button class="btn" style="flex:1" type="button" ${n ? `data-dlg="${n.id}"` : "disabled"}>${n ? lbl(n) : "Конец книги"} ›</button></div>`;
}
// Новые слова урока в диалоге выделяем, как в учебнике: красным и подчёркнутым, при первом появлении.
const PRE = ["وال", "بال", "فال", "لل", "ال", "وس", "و", "ف", "ب", "ل", "س"];
const SUF = ["", "ي", "ك", "ه", "ها", "نا", "كم", "كن", "هم", "هن", "كما", "هما", "ت", "وا", "ون", "ين", "ان", "ا"];
const cleanTok = s => norm(s).replace(/[^\u0621-\u064A]/g, "");
function tokVariants(t) {
  const out = [t];
  for (const p of PRE) if (t.startsWith(p) && t.length - p.length >= 2) out.push(t.slice(p.length));
  if (t.startsWith("و")) for (const p of PRE) { const r = t.slice(1); if (r.startsWith(p) && r.length - p.length >= 2) out.push(r.slice(p.length)); }
  return out;
}
function sameWord(t, w) {
  if (w.length < 2) return false;
  if (w.length < 3) return t === w || t === "و" + w;
  const ws = [w]; if (w.startsWith("ال")) ws.push(w.slice(2));
  for (const x of tokVariants(t)) for (const y of ws) {
    if (x === y) return true;
    if (x.startsWith(y) && SUF.includes(x.slice(y.length))) return true;
    if (y.endsWith("ه") && x.startsWith(y.slice(0, -1) + "ت") && SUF.includes(x.slice(y.length))) return true;
    // глагол: та же основа с другой приставкой лица (يدرس → أدرس، تدرس، ندرس)
    if (y.length >= 4 && "يتان".includes(y[0]) && x.length >= 4 && "يتان".includes(x[0]) && x.slice(1).startsWith(y.slice(1)) && SUF.includes(x.slice(y.length))) return true;
  }
  return false;
}
const markCache = {};
function markNew(d) {
  if (markCache[d.id]) return markCache[d.id];
  const forms = [];
  lesWords(d.ch, d.les).forEach(v => v.ar.split(/[|–\/=+]|\(|\)/).forEach(f => {
    const ws = f.trim().split(/\s+/).map(cleanTok).filter(Boolean);
    if (ws.length) forms.push({ id: v.id, ws });
  }));
  forms.sort((a, b) => b.ws.length - a.ws.length);
  const used = {};
  const res = d.lines.map(l => {
    const toks = l[1].split(" "), cl = toks.map(cleanTok), flag = toks.map(() => false);
    for (let i = 0; i < toks.length; i++) {
      if (flag[i] || !cl[i]) continue;
      for (const f of forms) {
        if (used[f.id] || i + f.ws.length > toks.length) continue;
        if (f.ws.every((w, k) => f.ws.length > 1 ? cl[i + k] === w || sameWord(cl[i + k], w) && w.length >= 3 : sameWord(cl[i + k], w))) {
          for (let k = 0; k < f.ws.length; k++) flag[i + k] = true;
          used[f.id] = 1; break;
        }
      }
    }
    return toks.map((t, i) => [t, flag[i]]);
  });
  return (markCache[d.id] = res);
}
function vDialog() {
  const d = DIALOGS.find(x => x.id === UI.dlg), o = UI.dOpt;
  const all = d.lines.map(l => l[1]).join(" . ");
  const marks = markNew(d), who = [...new Set(d.lines.map(l => noHar(l[0])))];
  return `<button class="btn line" type="button" data-act="dlg-back">‹ К главе ${d.ch}</button>
  ${dlgNav(d)}
  <section class="card stack">
    <h3>Глава ${d.ch}, урок ${d.les}, стр. ${d.page}</h3><h2>Диалог ${d.n}</h2>
    <div class="row">
      <button class="chip" type="button" data-dopt="tr" aria-pressed="${o.tr}">Перевод</button>
      <button class="chip" type="button" data-dopt="har" aria-pressed="${o.har}">Огласовки</button>
      <button class="chip" type="button" data-dopt="mem" aria-pressed="${o.mem}">Заучивание</button>
      <button class="chip" type="button" data-dopt="nw" aria-pressed="${o.nw}">Новые слова</button>
      <button class="chip needs-audio" type="button" data-say="${esc(all)}">Слушать всё</button>
    </div>
    ${o.mem ? `<p class="muted small">Вспомни реплику по переводу, потом нажми на неё и проверь себя. Нажми ещё раз, чтобы снова скрыть.</p>` : ""}
    <div>${d.lines.map((l, li) => `<div class="dl ${who.indexOf(noHar(l[0])) % 2 ? "alt" : ""}"><span class="who">${esc(o.har ? l[0] : noHar(l[0]))}</span>
      <div class="row" style="flex-wrap:nowrap;align-items:flex-start">${spkBtn(l[1])}<span class="ar txt ${o.mem ? "hide" : ""}" style="flex:1" ${o.mem ? 'data-reveal="1"' : ""}>${marks[li].map(m => { const t = esc(o.har ? m[0] : noHar(m[0])); return o.nw && m[1] ? `<span class="nw">${t}</span>` : t; }).join(" ")}</span></div>
      ${o.tr || o.mem ? `<div class="tr">${esc(l[2])}</div>` : ""}</div>`).join("")}</div>
  </section>
  ${dlgNav(d)}
  <section class="card stack"><h3>Слова к диалогу</h3><div class="list">${lesWords(d.ch, d.les).map(wordRow).join("")}</div></section>`;
}

// ---------- экран: слова и карточки ----------
function wordList() {
  const q = norm(UI.wq);
  if (q) return VOCAB.filter(v => norm(v.ar).includes(q) || v.ru.toLowerCase().includes(q));
  let list = UI.wf === "book" ? VOCAB : studied();
  if (UI.wf === "new") list = list.filter(v => level(v.id) === 0);
  if (UI.wf === "mid") list = list.filter(v => level(v.id) === 1 || level(v.id) === 2);
  if (UI.wf === "done") list = list.filter(v => level(v.id) === 3);
  return list;
}
function vWords() {
  if (UI.sess && UI.sess.kind === "cards") return vCards();
  const due = dueCards().length, nw = newCards().length, list = wordList();
  const f = (k, t) => `<button class="chip" type="button" data-wf="${k}" aria-pressed="${UI.wf === k}">${t}</button>`;
  return `<section class="card stack"><h2>Карточки слов</h2>
    <p class="muted">Слово, которое знаешь, вернётся позже: через день, два, четыре, неделю. Слово с ошибкой вернётся сегодня же.</p>
    <button class="btn wide" type="button" data-act="review" ${due + nw ? "" : "disabled"}>${due + nw ? `Повторить: ${due} старых и до ${Math.min(nw, 10)} новых` : "На сегодня всё повторено"}</button>
    <button class="btn ghost wide" type="button" data-act="review-les">Только слова текущего урока</button></section>
  <section class="card stack"><h3>Мой словарь</h3>
    <input type="search" id="wq" placeholder="Поиск по-русски или по-арабски" value="${esc(UI.wq)}" aria-label="Поиск слова">
    <div class="row">${f("all", "Пройденные")}${f("new", "Новые")}${f("mid", "Учу")}${f("done", "Выучил")}${f("book", "Вся книга")}</div>
    <p class="muted small">${list.length} слов. Точка слева: серая новое, жёлтая начал, бирюзовая учу, зелёная выучил.</p>
    <div class="list" id="wlist">${list.slice(0, 400).map(wordRow).join("") || '<p class="muted">Ничего не найдено</p>'}</div></section>`;
}
function startCards(words) {
  if (!words.length) return;
  UI.tab = "words"; UI.sess = { kind: "cards", q: words.map(v => v.id), flip: false, ok: 0, bad: 0, total: words.length, seen: {} };
  render(); view.scrollTop = 0;
}
function startReview() { startCards(shuffle(dueCards()).concat(newCards().slice(0, 10)).slice(0, 30)); }
function vCards() {
  const s = UI.sess;
  if (!s.q.length) return `<section class="card stack"><h2>Готово</h2><p>Сразу вспомнил: <b>${s.ok}</b>. С ошибкой: <b>${s.bad}</b>.</p><p class="muted">Слова с ошибкой появятся в следующем повторении.</p><button class="btn wide" type="button" data-act="cards-end">К словарю</button><button class="btn ghost wide" type="button" data-act="test-les">Проверить себя тестом</button></section>`;
  const v = VOCAB.find(x => x.id === s.q[0]), arFirst = S.front === "ar", done = s.total - new Set(s.q).size;
  const A = `<div class="ar big">${esc(v.ar)}</div>`, R = `<div class="bigru">${esc(v.ru)}</div>`;
  return `<div class="row" style="justify-content:space-between"><button class="btn line" type="button" data-act="cards-end">Закончить</button><span class="muted small">${done} из ${s.total}</span></div>${bar(done, s.total)}
  <section class="card flash" data-act="flip" role="button" tabindex="0" aria-label="Перевернуть карточку">
    ${arFirst ? A : R}${s.flip ? `<hr style="width:60%;border:0;border-top:1px solid var(--line)">${arFirst ? R : A}<span class="muted small">Глава ${v.ch}, урок ${v.les}</span>` : `<span class="muted small">Нажми, чтобы увидеть ответ</span>`}
  </section>
  <div class="row" style="justify-content:center">${arFirst || s.flip ? spkBtn(v.ar) : ""}</div>
  ${s.flip ? `<div class="row"><button class="btn bad" style="flex:1" type="button" data-grade="0">Не помню</button><button class="btn good" style="flex:1" type="button" data-grade="1">Помню</button></div>` : `<button class="btn wide" type="button" data-act="flip">Показать ответ</button>`}`;
}

// ---------- экран: тест ----------
const UNITS = ["صِفْر", "وَاحِد", "اِثْنَان", "ثَلَاثَة", "أَرْبَعَة", "خَمْسَة", "سِتَّة", "سَبْعَة", "ثَمَانِيَة", "تِسْعَة", "عَشَرَة"];
const TEENS = ["أَحَدَ عَشَرَ", "اِثْنَا عَشَرَ", "ثَلَاثَةَ عَشَرَ", "أَرْبَعَةَ عَشَرَ", "خَمْسَةَ عَشَرَ", "سِتَّةَ عَشَرَ", "سَبْعَةَ عَشَرَ", "ثَمَانِيَةَ عَشَرَ", "تِسْعَةَ عَشَرَ"];
const TENS = ["", "", "عِشْرُونَ", "ثَلَاثُونَ", "أَرْبَعُونَ", "خَمْسُونَ", "سِتُّونَ", "سَبْعُونَ", "ثَمَانُونَ", "تِسْعُونَ"];
const numAr = n => n <= 10 ? UNITS[n] : n < 20 ? TEENS[n - 11] : n % 10 === 0 ? TENS[n / 10] : UNITS[n % 10] + " وَ" + TENS[Math.floor(n / 10)];
const digitsAr = n => String(n).replace(/\d/g, d => "٠١٢٣٤٥٦٧٨٩"[d]);
const MODES = [["ar", "Слово → перевод"], ["ru", "Перевод → слово"], ["ear", "На слух"], ["build", "Собери фразу"], ["num", "Числа"], ["mix", "Смешанный"]];

function vTest() {
  if (UI.sess && UI.sess.kind === "test") return vQuestion();
  const t = UI.tset, n = scopeWords(t.scope).length;
  return `<section class="card stack"><h2>Тест</h2>
    <label class="stack"><span class="muted small">Что проверяем</span><select id="t-scope">
      ${["les", "ch", "all"].map(s => `<option value="${s}" ${t.scope === s ? "selected" : ""}>${esc(scopeLabel(s))}</option>`).join("")}
      ${CHAPTERS.map(c => `<option value="c${c.n}" ${t.scope === "c" + c.n ? "selected" : ""}>Глава ${c.n} целиком</option>`).join("")}</select></label>
    <div class="stack"><span class="muted small">Вид заданий</span><div class="row">${MODES.map(m => `<button class="chip ${m[0] === "ear" ? "needs-audio" : ""}" type="button" data-tmode="${m[0]}" aria-pressed="${t.mode === m[0]}">${m[1]}</button>`).join("")}</div></div>
    <div class="stack"><span class="muted small">Сколько вопросов</span><div class="row">${[10, 20, 30].map(k => `<button class="chip" type="button" data-tn="${k}" aria-pressed="${t.n === k}">${k}</button>`).join("")}</div></div>
    <p class="muted small">В этой части ${n} слов. Ошибки из теста попадут в повторение слов.</p>
    <button class="btn wide" type="button" data-act="test-start">Начать тест</button></section>
  ${S.tests.length ? `<section class="card stack"><h3>Мои результаты</h3><div class="list">${S.tests.slice(-6).reverse().map(r => `<div class="row" style="justify-content:space-between"><span>${esc(r.label)}</span><b>${r.ok} из ${r.n}</b></div>`).join("")}</div></section>` : ""}`;
}
function makeQuestion(kind, words, lines, scope) {
  const audio = !document.body.classList.contains("no-audio");
  if (kind === "mix") kind = shuffle(["ar", "ru", "ar", "ru", lines.length ? "build" : "ar", audio ? "ear" : "ru"])[0];
  if (kind === "ear" && !audio) kind = "ar";
  if (kind === "build" && !lines.length) kind = "ar";
  if (kind === "num") {
    const max = (scope === "les" || scope === "ch" || scope === "all" ? S.pos.ch : +scope.slice(1)) >= 4 ? 99 : 10;
    const n = Math.floor(Math.random() * (max + 1)), opts = new Set([n]);
    while (opts.size < 4) opts.add(Math.floor(Math.random() * (max + 1)));
    return { kind, prompt: `${digitsAr(n)}  ·  ${n}`, opts: shuffle([...opts]).map(x => ({ t: numAr(x), ok: x === n })), ar: true, say: numAr(n) };
  }
  if (kind === "build") {
    const l = lines[Math.floor(Math.random() * lines.length)], toks = l[1].split(" ");
    return { kind, prompt: l[2], target: toks, pool: shuffle(toks.map((t, i) => ({ t, i }))), picked: [], say: l[1] };
  }
  const v = words[Math.floor(Math.random() * words.length)];
  const pool = shuffle((words.length >= 8 ? words : VOCAB).filter(x => x.id !== v.id && x.ru !== v.ru && x.ar !== v.ar)).slice(0, 3);
  const toRu = kind === "ar" || kind === "ear";
  return { kind, id: v.id, prompt: kind === "ar" ? v.ar : kind === "ru" ? v.ru : "", promptAr: kind === "ar", say: v.ar, ar: !toRu,
    opts: shuffle([v].concat(pool)).map(x => ({ t: toRu ? x.ru : x.ar, ok: x.id === v.id })), full: v };
}
function startTest(scope, mode, n) {
  const words = scopeWords(scope), lines = scopeLines(scope);
  if (!words.length) return;
  const qs = []; const used = {};
  for (let i = 0, guard = 0; i < n && guard < n * 20; guard++) {
    const q = makeQuestion(mode, words, lines, scope), k = q.kind + (q.id || q.prompt);
    if (used[k] && guard < n * 10) continue; used[k] = 1; qs.push(q); i++;
  }
  UI.tab = "test"; UI.sess = { kind: "test", qs, i: 0, ok: 0, wrong: [], done: false, label: scopeLabel(scope) + ", " + MODES.find(m => m[0] === mode)[1].toLowerCase() };
  render(); view.scrollTop = 0;
  const q = qs[0]; if (q.kind === "ear") speak(q.say);
}
function vQuestion() {
  const s = UI.sess;
  if (s.done) return `<section class="card stack"><h2>Результат: ${s.ok} из ${s.qs.length}</h2>${bar(s.ok, s.qs.length)}
    ${s.wrong.length ? `<h3>Над чем поработать</h3><div class="list">${s.wrong.map(w => `<div class="word"><span class="ru">${esc(w.ru)}</span><span class="ar">${esc(w.ar)}</span>${spkBtn(w.ar)}</div>`).join("")}</div>` : `<p>Без ошибок, отлично.</p>`}
    <button class="btn wide" type="button" data-act="test-again">Ещё такой же тест</button>
    ${s.wrong.some(w => w.id) ? `<button class="btn ghost wide" type="button" data-act="test-fix">Повторить ошибки карточками</button>` : ""}
    <button class="btn line wide" type="button" data-act="test-exit">К настройкам теста</button></section>`;
  const q = s.qs[s.i], ans = q.answered;
  const head = `<div class="row" style="justify-content:space-between"><button class="btn line" type="button" data-act="test-exit">Закончить</button><span class="muted small">Вопрос ${s.i + 1} из ${s.qs.length}</span></div>${bar(s.i, s.qs.length)}`;
  if (q.kind === "build") {
    const left = q.pool.filter(p => !q.picked.includes(p));
    return head + `<section class="card stack"><h3>Собери фразу по-арабски</h3><p style="font-size:18px"><b>${esc(q.prompt)}</b></p>
      <div class="answer"><div class="tokrow ar">${q.picked.map((p, k) => `<button class="tok ar" type="button" data-unpick="${k}" ${ans ? "disabled" : ""}>${esc(p.t)}</button>`).join("") || '<span class="muted small" style="direction:ltr">Нажимай слова по порядку</span>'}</div></div>
      ${ans ? "" : `<p class="muted small">Нажми слово, чтобы добавить его в конец. Зажми слово и тащи пальцем, чтобы поставить его на любое место. Нажми слово в ответе, чтобы убрать.</p>`}
      <div class="tokrow ar">${left.map(p => `<button class="tok ar" type="button" data-pick="${q.pool.indexOf(p)}" ${ans ? "disabled" : ""}>${esc(p.t)}</button>`).join("")}</div>
      ${ans ? `<div class="key stack"><b style="color:var(--${q.right ? "good" : "bad"})">${q.right ? "Верно" : "Правильно так"}</b><div class="row" style="flex-wrap:nowrap">${spkBtn(q.say)}<span class="ar" style="font-size:23px;flex:1;text-align:right">${esc(q.say)}</span></div></div><button class="btn wide" type="button" data-act="next">Дальше</button>`
        : `<button class="btn wide" type="button" data-act="check-build" ${left.length ? "disabled" : ""}>Проверить</button>`}</section>`;
  }
  const title = q.kind === "ear" ? "Послушай и выбери перевод" : q.kind === "num" ? "Какое это число" : q.kind === "ar" ? "Выбери перевод" : "Выбери арабское слово";
  return head + `<section class="card stack"><h3>${title}</h3>
    ${q.kind === "ear" ? `<div class="row" style="justify-content:center"><button class="btn ghost" type="button" data-say="${esc(q.say)}">Послушать ещё раз</button></div>${ans ? `<div class="ar" style="font-size:30px;text-align:center">${esc(q.say)}</div>` : ""}`
      : `<div class="row" style="justify-content:center;flex-wrap:nowrap">${q.promptAr || (ans && q.kind !== "ru") ? spkBtn(q.say) : ""}<div class="${q.promptAr ? "ar" : ""}" style="font-size:${q.promptAr ? 34 : 24}px;font-weight:700;text-align:center">${esc(q.prompt)}</div></div>`}
    <div class="opts">${q.opts.map((o, k) => `<button class="opt ${q.ar ? "ar" : ""} ${ans ? (o.ok ? "ok" : k === q.chosen ? "no" : "") : ""}" type="button" data-opt="${k}" ${ans ? "disabled" : ""}>${esc(o.t)}</button>`).join("")}</div>
    ${ans ? `<button class="btn wide" type="button" data-act="next">Дальше</button>` : ""}</section>`;
}
function answer(q, right) {
  const s = UI.sess; q.answered = true; q.right = right;
  if (right) s.ok++; else s.wrong.push(q.full ? { id: q.id, ru: q.full.ru, ar: q.full.ar } : { ru: q.prompt, ar: q.say });
  if (q.id) grade(q.id, right); else markDay();
  save();
}
function nextQ() {
  const s = UI.sess; s.i++;
  if (s.i >= s.qs.length) { s.done = true; S.tests.push({ d: today(), label: s.label, ok: s.ok, n: s.qs.length }); S.tests = S.tests.slice(-30); save(); }
  render(); view.scrollTop = 0;
  const q = s.qs[s.i]; if (q && q.kind === "ear") speak(q.say);
}

// ---------- экран: домашние задания ----------
function vHw() {
  const ch = UI.hwch || S.pos.ch, list = HOMEWORK[ch] || [], ds = DIALOGS.filter(d => d.ch === ch);
  const ck = (key, label) => `<label class="check"><input type="checkbox" data-hw="${key}" ${S.hw[key] ? "checked" : ""}><span>${label}</span></label>`;
  return `<section class="card stack"><h2>Домашние задания</h2>
    <select id="hw-ch" aria-label="Глава">${CHAPTERS.map(c => `<option value="${c.n}" ${c.n === ch ? "selected" : ""}>Глава ${c.n}. ${esc(c.ru)}</option>`).join("")}</select></section>
  <section class="card stack"><h3>Задал учитель</h3>
    ${S.custom.length ? `<div class="list">${S.custom.map(c => `<div class="row" style="flex-wrap:nowrap"><label class="check" style="flex:1"><input type="checkbox" data-custom="${c.id}" ${c.done ? "checked" : ""}><span>${esc(c.t)}${c.due ? `<span class="muted small" style="display:block">к ${esc(c.due.split("-").reverse().join("."))}</span>` : ""}</span></label><button class="btn line" type="button" data-delcustom="${c.id}" aria-label="Удалить задание">Удалить</button></div>`).join("")}</div>` : `<p class="muted small">Записывай сюда то, что учитель задал на уроке.</p>`}
    <input type="text" id="custom-text" placeholder="Что задали" aria-label="Текст задания">
    <div class="row"><input type="date" id="custom-date" aria-label="К какому числу"><button class="btn" type="button" data-act="add-custom">Добавить</button></div></section>
  <section class="card stack"><h3>Постоянное задание к каждому диалогу</h3>
    ${ds.map(d => `<details ${UI.openKey["p" + d.id] ? "open" : ""} data-keep="p${d.id}"><summary>Диалог ${d.n} (урок ${d.les}) ${["l", "w", "v"].every(k => S.hw[d.id + k]) ? "· сделано" : ""}</summary>${ck(d.id + "l", "Выучил диалог наизусть")}${ck(d.id + "w", "Переписал диалог")}${ck(d.id + "v", "Переписал слова")}<button class="btn ghost" type="button" data-dlg="${d.id}">Открыть диалог</button></details>`).join("")}</section>
  ${list.map(h => {
    const txt = h.txt ? BOOKTXT[h.txt].join("\n") : h.ar, open = UI.openKey[h.id];
    return `<section class="card stack"><h3>Учебник, стр. ${h.page}</h3><h2>${esc(h.t)}</h2>
      ${txt ? `<div class="ar pre" style="font-size:22px;text-align:right">${esc(txt)}</div>` : ""}${h.ru ? `<p class="pre">${esc(h.ru)}</p>` : ""}
      <textarea id="ans-${h.id}" data-ans="${h.id}" dir="auto" placeholder="Мой ответ" aria-label="Мой ответ">${esc(S.ans[h.id] || "")}</textarea>
      ${ck(h.id, "Сделано")}
      ${h.keyAr || h.keyRu ? `<button class="btn line" type="button" data-key="${h.id}">${open ? "Скрыть образец" : "Показать образец"}</button>` : ""}
      ${open ? `<div class="key stack">${h.keyRu ? `<p class="pre">${esc(h.keyRu)}</p>` : ""}${h.keyAr ? `<div class="ar pre" style="font-size:22px;text-align:right">${esc(h.keyAr)}</div>` : ""}<p class="muted small">Образец составило приложение, а не автор учебника. Спорные места уточняй у учителя.</p></div>` : ""}</section>`;
  }).join("")}`;
}

// ---------- отрисовка и события ----------
function render() {
  const f = { today: vToday, book: vBook, words: vWords, test: vTest, homework: vHw }[UI.tab] || vToday;
  view.innerHTML = f();
  document.querySelectorAll("nav button").forEach(b => b.toggleAttribute("aria-current", false));
  const cur = $(`nav button[data-tab="${UI.tab}"]`); if (cur) cur.setAttribute("aria-current", "page");
  $("#pos-chip").textContent = `Глава ${S.pos.ch}, урок ${S.pos.les}`;
}
const ACT = {
  reload: async () => {
    // забираем свежие файлы с сайта; прогресс лежит отдельно и не стирается
    try { const ks = await caches.keys(); await Promise.all(ks.map(k => caches.delete(k))); } catch (e) {}
    try { const r = await navigator.serviceWorker.getRegistration(); if (r) await r.update(); } catch (e) {}
    location.reload();
  },
  review: startReview,
  "review-les": () => startCards(shuffle(lesWords(S.pos.ch, S.pos.les))),
  "open-lesson": () => go("book", { ch: S.pos.ch, dlg: (DIALOGS.find(d => d.ch === S.pos.ch && d.les === S.pos.les) || {}).id || null, ref: false }),
  "test-les": () => startTest("les", "mix", 10),
  hw: () => go("homework", { hwch: S.pos.ch }),
  "hw-ch": () => go("homework", { hwch: UI.ch }),
  "book-home": () => go("book", { ch: null, dlg: null, ref: false }),
  ref: () => go("book", { ref: true }),
  "dlg-back": () => go("book", { ch: DIALOGS.find(d => d.id === UI.dlg).ch, dlg: null }),
  flip: () => { UI.sess.flip = true; render(); if (S.front === "ru") speak(VOCAB.find(x => x.id === UI.sess.q[0]).ar); },
  "cards-end": () => go("words"),
  "test-start": () => startTest(UI.tset.scope, UI.tset.mode, UI.tset.n),
  "test-again": () => startTest(UI.tset.scope, UI.tset.mode, UI.tset.n),
  "test-exit": () => go("test"),
  "test-fix": () => { const ids = UI.sess.wrong.filter(w => w.id).map(w => w.id); startCards(VOCAB.filter(v => ids.includes(v.id))); },
  next: nextQ,
  "check-build": () => { const q = UI.sess.qs[UI.sess.i]; answer(q, q.picked.map(p => p.t).join(" ") === q.target.join(" ")); render(); speak(q.say); },
  "add-custom": () => { const t = $("#custom-text").value.trim(); if (!t) { $("#custom-text").focus(); return; } S.custom.push({ id: "u" + Date.now(), t, due: $("#custom-date").value || "", done: false }); save(); render(); }
};
// Перетаскивание слов в задании «Собери фразу»: зажал слово, довёл до нужного места, отпустил.
let drag = null, skipClick = false;
function dragEnd() {
  if (!drag) return;
  if (drag.ghost) drag.ghost.remove();
  if (drag.mark) drag.mark.remove();
  drag.el.style.opacity = "";
}
document.addEventListener("pointerdown", e => {
  const t = e.target.closest(".tok");
  if (!t || t.disabled || !UI.sess || UI.sess.kind !== "test") return;
  const q = UI.sess.qs[UI.sess.i];
  if (!q || q.kind !== "build" || q.answered) return;
  drag = { el: t, x: e.clientX, y: e.clientY, on: false, q, id: e.pointerId, idx: null,
    item: t.dataset.pick != null ? q.pool[+t.dataset.pick] : q.picked[+t.dataset.unpick] };
});
document.addEventListener("pointermove", e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.on) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    drag.on = true;
    const r = drag.el.getBoundingClientRect();
    drag.ghost = drag.el.cloneNode(true);
    Object.assign(drag.ghost.style, { position: "fixed", left: "0", top: "0", pointerEvents: "none", zIndex: 50, margin: 0, boxShadow: "0 6px 18px #0004" });
    drag.w = r.width; drag.h = r.height;
    document.body.appendChild(drag.ghost);
    drag.mark = document.createElement("span"); drag.mark.className = "ins";
    drag.el.style.opacity = ".3";
  }
  e.preventDefault();
  drag.ghost.style.transform = `translate(${e.clientX - drag.w / 2}px,${e.clientY - drag.h - 14}px)`;
  const box = $(".answer"), row = box && $(".tokrow", box);
  if (!row) return;
  const b = box.getBoundingClientRect();
  if (e.clientY < b.top - 40 || e.clientY > b.bottom + 12) { drag.mark.remove(); drag.idx = null; return; }
  const toks = [...row.querySelectorAll(".tok")].filter(x => x !== drag.el);
  let idx = toks.length;
  for (let k = 0; k < toks.length; k++) {
    const r = toks[k].getBoundingClientRect();
    // строка идёт справа налево: слово встаёт перед тем, что левее пальца или ниже строкой
    if (e.clientY < r.top || (e.clientY <= r.bottom && e.clientX > r.left + r.width / 2)) { idx = k; break; }
  }
  drag.idx = idx;
  if (idx < toks.length) row.insertBefore(drag.mark, toks[idx]); else row.appendChild(drag.mark);
}, { passive: false });
document.addEventListener("pointerup", e => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag;
  if (d.on) {
    dragEnd();
    const p = d.q.picked.filter(x => x !== d.item);
    if (d.idx != null) p.splice(d.idx, 0, d.item);
    d.q.picked = p;
    skipClick = true; setTimeout(() => { skipClick = false; }, 60);
    render();
  }
  drag = null;
});
document.addEventListener("pointercancel", () => { if (drag && drag.on) { dragEnd(); render(); } drag = null; });
document.addEventListener("click", e => {
  if (skipClick) return;
  const el = e.target.closest("[data-say],[data-act],[data-tab],[data-ch],[data-dlg],[data-dopt],[data-reveal],[data-grade],[data-wf],[data-tmode],[data-tn],[data-opt],[data-pick],[data-unpick],[data-key],[data-learn],[data-testles],[data-delcustom],#pos-chip");
  if (!el) return;
  const d = el.dataset;
  if (el.id === "pos-chip") return go("today");
  if (d.say != null) return speak(d.say);
  if (d.act) return ACT[d.act] && ACT[d.act]();
  if (d.tab) return go(d.tab, d.tab === "book" && UI.tab === "book" ? { ch: null, dlg: null, ref: false } : null);
  if (d.ch) return go("book", { ch: +d.ch, dlg: null, ref: false });
  if (d.dlg) return go("book", { ch: DIALOGS.find(x => x.id === d.dlg).ch, dlg: d.dlg, ref: false });
  if (d.dopt) { UI.dOpt[d.dopt] = !UI.dOpt[d.dopt]; return render(); }
  if (d.reveal) { el.classList.toggle("hide"); return; }
  if (d.grade) {
    const s = UI.sess, id = s.q.shift(), ok = d.grade === "1";
    if (!s.seen[id]) { s.seen[id] = 1; ok ? s.ok++ : s.bad++; grade(id, ok); } else if (!ok) grade(id, false);
    if (!ok) s.q.splice(Math.min(3, s.q.length), 0, id);
    s.flip = false; save(); render();
    if (s.q.length && S.front === "ar") speak(VOCAB.find(x => x.id === s.q[0]).ar);
    return;
  }
  if (d.wf) { UI.wf = d.wf; return render(); }
  if (d.tmode) { UI.tset.mode = d.tmode; return render(); }
  if (d.tn) { UI.tset.n = +d.tn; return render(); }
  if (d.opt != null) { const q = UI.sess.qs[UI.sess.i]; q.chosen = +d.opt; answer(q, q.opts[q.chosen].ok); render(); if (q.kind !== "ear") speak(q.say); return; }
  if (d.pick != null) { const q = UI.sess.qs[UI.sess.i]; q.picked.push(q.pool[+d.pick]); return render(); }
  if (d.unpick != null) { const q = UI.sess.qs[UI.sess.i]; q.picked.splice(+d.unpick, 1); return render(); }
  if (d.key) { UI.openKey[d.key] = !UI.openKey[d.key]; return render(); }
  if (d.learn) { const [c, l] = d.learn.split(":").map(Number); return startCards(shuffle(lesWords(c, l))); }
  if (d.testles) { const [c, l] = d.testles.split(":").map(Number); S.pos = { ch: c, les: l }; save(); return startTest("les", "mix", 10); }
  if (d.delcustom) { S.custom = S.custom.filter(c => c.id !== d.delcustom); save(); return render(); }
});
document.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.matches('[role="button"][data-act]')) { e.preventDefault(); e.target.click(); } });
document.addEventListener("change", e => {
  const t = e.target, d = t.dataset;
  if (t.id === "pos-ch") { S.pos = { ch: +t.value, les: 1 }; save(); return render(); }
  if (t.id === "pos-les") { S.pos.les = +t.value; save(); return render(); }
  if (t.id === "set-rate") { S.rate = +t.value; save(); return speak("السَّلامُ عَلَيْكُم"); }
  if (t.id === "set-front") { S.front = t.value; return save(); }
  if (t.id === "t-scope") { UI.tset.scope = t.value; return render(); }
  if (t.id === "hw-ch") { UI.hwch = +t.value; return render(); }
  if (d.hw) { S.hw[d.hw] = t.checked; markDay(); return save(); }
  if (d.custom) { const c = S.custom.find(x => x.id === d.custom); if (c) c.done = t.checked; return save(); }
});
let ansTimer = null;
document.addEventListener("input", e => {
  const t = e.target;
  if (t.dataset.ans) { S.ans[t.dataset.ans] = t.value; clearTimeout(ansTimer); ansTimer = setTimeout(save, 600); }
  if (t.id === "wq") {
    UI.wq = t.value; const list = wordList();
    $("#wlist").innerHTML = list.slice(0, 400).map(wordRow).join("") || '<p class="muted">Ничего не найдено</p>';
  }
});
document.addEventListener("toggle", e => { const k = e.target.dataset && e.target.dataset.keep; if (k) UI.openKey[k] = e.target.open; }, true);

function boot() {
  load();
  const h = (location.hash || "").slice(1);
  if (["today", "book", "words", "test", "homework"].includes(h)) UI.tab = h;
  render(); initAudio(); initDb();
}
window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (["today", "book", "words", "test", "homework"].includes(h) && h !== UI.tab) go(h); });
boot();

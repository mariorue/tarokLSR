/**
 * Tarok – Oberfläche. Rechnen passiert ausschließlich in calc.js, Speichern in store.js.
 */
import * as C from './calc.js';
import * as S from './store.js';

const VERSION = '2.4.0';

/* ====================== Zustand ====================== */

const loaded = S.load();
let state = loaded.state;
let saveOk = true;

const ui = {
  tab: 'spiel',
  mode: 'quick',            // 'quick' | 'free'
  playing: null,            // manuell geänderte Mitspieler (Array) oder null = Vorschlag
  quick: { declarer: null, partner: null, value: 1, won: null },
  tq: { type: null, declarer: null, partner: null, diff: 0, valat: false, won: null, kontra: 0, bonuses: [], showBonus: false }, // Tarif-Rechner
  free: {},                 // id → {sign, val}
  drinkMinus: false,
  setup: null,              // {seats:[], dealer, tarif}
};

function persist() {
  saveOk = S.save(state);
  if (!saveOk) toast('⚠ Speichern im Browser nicht möglich – bitte eine Sicherung herunterladen.');
}
function commit(fn) { fn(state); persist(); render(); }

const sess = () => state.current;
const player = id => state.players.find(p => p.id === id);
function nameOf(id, s = sess()) {
  return player(id)?.name ?? s?.names?.[id] ?? 'Gelöschter Spieler';
}
function colorOf(id, s = sess()) {
  const i = s ? s.order.indexOf(id) : state.players.findIndex(p => p.id === id);
  return `var(--p${(i < 0 ? 0 : i) % 6})`;
}
function catalogOf(s) { return s?.catalog || state.catalog; }
/** Tarif-Spieltage rechnen direkt in Cent, sonst Punkte × Wert pro Punkt. */
const isCents = s => s?.unit === 'cents';
const tarif = () => state.tarif;

/* ====================== Hilfen ====================== */

const $ = sel => document.querySelector(sel);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const eur = (c, o) => C.formatEuro(c, o);
const cls = v => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const initials = n => esc(String(n).trim().slice(0, 1).toUpperCase() || '?');
const fmtDate = iso => new Date(iso).toLocaleDateString('de-AT', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = iso => new Date(iso).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' });
const centsToInput = c => (c / 100).toFixed(2).replace('.', ',');
/** Wert eines Spiels anzeigen: Euro bei Tarif-Spieltagen, sonst Punkte. */
const fmtVal = (v, s) => (isCents(s) ? eur(v, { sign: true }) : C.formatPoints(v));
/** Kompakt für das Spielblatt: ohne €-Zeichen (steht in der Überschrift). */
const fmtCell = (v, s) => (isCents(s) ? eur(v, { sign: true }).replace(/\s?€/, '') : C.formatPoints(v));
/** Eingabe einer Zahl (ohne Vorzeichen) je nach Abrechnungsart: Euro → Cent oder ganze Punkte. */
const parseVal = (txt, s) => (isCents(s) ? C.parseEuroToCents(txt) : C.parsePoints(txt));
const cleanVal = (txt, s) => (isCents(s) ? txt.replace(/[^\d,.]/g, '') : txt.replace(/[^\d]/g, ''));

function chip(id, { pressed = false, action, extra = '', tag = '', off = false, s } = {}) {
  const n = nameOf(id, s);
  return `<button type="button" class="chip${off ? ' off' : ''}" style="--c:${colorOf(id, s)}" aria-pressed="${pressed}" data-action="${action}" data-id="${esc(id)}" ${extra}>
    <span class="dot" aria-hidden="true">${initials(n)}</span><span class="nm">${esc(n)}</span>${tag ? `<span class="tag">${esc(tag)}</span>` : ''}</button>`;
}

function tally(n) {
  let s = '';
  for (let i = 0; i < Math.floor(n / 5); i++) s += '<span class="g5">||||</span>';
  return s + '|'.repeat(n % 5);
}

/* ====================== Toast & Dialoge ====================== */

let toastTimer;
function toast(msg, { undo, ms = 4500 } = {}) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button" data-toast-undo>Rückgängig</button>' : ''}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  if (undo) t.querySelector('[data-toast-undo]').onclick = () => { t.hidden = true; undo(); };
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

let sheetOnClose = null;
let sheetHandlers = {};
function openSheet(title, html, { onClose } = {}) {
  sheetHandlers = {};
  $('#sheetTitle').textContent = title;
  $('#sheetBody').innerHTML = html;
  $('#sheet').hidden = false;
  sheetOnClose = onClose || null;
  const first = $('#sheetBody').querySelector('input:not([type=hidden]),select,button');
  if (first && matchMedia('(pointer:fine)').matches) first.focus();
}
function closeSheet() {
  $('#sheet').hidden = true;
  $('#sheetBody').innerHTML = '';
  sheetHandlers = {};
  const cb = sheetOnClose; sheetOnClose = null;
  if (cb) cb();
}
function sheetOpen() { return !$('#sheet').hidden; }

/** Eigener Bestätigungsdialog (alert/confirm sind in manchen Umgebungen gesperrt). */
function ask({ title, text = '', ok = 'OK', danger = false, cancel = 'Abbrechen' }) {
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'sheet-backdrop';
    wrap.style.zIndex = 40;
    wrap.innerHTML = `<div class="sheet" role="alertdialog" aria-modal="true" aria-labelledby="askT">
      <div class="sheet-head"><h2 id="askT">${esc(title)}</h2></div>
      <div class="sheet-body">${text ? `<p>${esc(text)}</p>` : ''}
        <div class="row"><button type="button" class="btn grow" data-r="0">${esc(cancel)}</button>
        <button type="button" class="btn grow ${danger ? 'danger' : 'primary'}" data-r="1">${esc(ok)}</button></div></div></div>`;
    document.body.appendChild(wrap);
    const done = r => { wrap.remove(); resolve(r); };
    wrap.addEventListener('click', e => {
      const b = e.target.closest('[data-r]');
      if (b) done(b.dataset.r === '1'); else if (e.target === wrap) done(false);
    });
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') done(false); });
    wrap.querySelector('[data-r="1"]').focus();
  });
}

async function shareText(text, title = 'Tarok') {
  try {
    if (navigator.share) { await navigator.share({ title, text }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try {
    await navigator.clipboard.writeText(text);
    toast('In die Zwischenablage kopiert');
    return;
  } catch (e) { /* weiter zum Fallback */ }
  openSheet('Text kopieren', `<textarea readonly>${esc(text)}</textarea><p class="hint">Text markieren und kopieren.</p>`);
}

/* ====================== Spiel-Logik für die Oberfläche ====================== */

function defaultPlaying(s) {
  const out = C.sittingOut(s.seats, C.currentDealer(s));
  return s.seats.filter(id => !out.includes(id));
}
function playingNow(s) {
  if (ui.playing) {
    const p = ui.playing.filter(id => s.seats.includes(id));
    if (p.length) return p;
  }
  return defaultPlaying(s);
}
function resetEntry() {
  ui.playing = null;
  ui.mode = null; // nach dem Speichern wieder die Haupt-Eingabeart
  ui.quick = { declarer: null, partner: null, value: ui.quick.value || 1, won: null };
  ui.tq = { type: null, declarer: null, partner: null, diff: 0, valat: false, won: null, kontra: 0, bonuses: [], showBonus: false };
  ui.free = {};
}
/** Eingabearten je Abrechnungsart; „Frei“ gibt es immer. */
function modesFor(s) { return isCents(s) ? [['free', 'Selbst']] : [['quick', 'Schnell'], ['free', 'Frei']]; }
function currentMode(s) {
  const ms = modesFor(s).map(m => m[0]);
  if (!ms.includes(ui.mode)) ui.mode = ms[0];
  return ui.mode;
}
function tarifType(id) { return tarif().games.find(g => g.id === id) || null; }

/** Punkte der aktuellen Eingabe oder {error}. */
function entryResult(s) {
  const players = playingNow(s);
  if (players.length !== C.PLAYERS_PER_GAME) return { error: `Es müssen genau 4 mitspielen – jetzt ${players.length}.` };
  const mode = currentMode(s);
  if (mode === 'quick') {
    const q = ui.quick;
    if (!q.declarer || !players.includes(q.declarer)) return { error: 'Wer hat gespielt?' };
    if (q.partner === null) return { error: 'Mit Partner oder allein?' };
    if (q.partner !== 'solo' && (!players.includes(q.partner) || q.partner === q.declarer)) return { error: 'Partner wählen' };
    if (!Number.isInteger(q.value) || q.value < 1) return { error: 'Wert eingeben (ganze Zahl ab 1)' };
    if (q.won === null) return { error: 'Gewonnen oder verloren?' };
    const pts = C.quickPoints({ players, declarer: q.declarer, partner: q.partner === 'solo' ? null : q.partner, value: q.value, won: q.won });
    return { pts, quick: { declarer: q.declarer, partner: q.partner === 'solo' ? null : q.partner, value: q.value, won: q.won } };
  }
  const pts = {};
  for (const id of players) {
    const f = ui.free[id] || { sign: -1, val: '' };
    const v = f.val === '' ? 0 : parseVal(f.val, s);
    if (v === null) return { error: `Ungültiger Wert bei ${nameOf(id)}` };
    pts[id] = f.sign * Math.abs(v);
  }
  const err = C.validateGame(pts, { cents: isCents(s) });
  const check = tarifCheck(s, players, pts);
  return err ? { error: err, pts, check } : { pts, check };
}

/** Tarif-Rechner als Gegenprobe: was rechnet die App, und stimmt es mit der eigenen Eingabe überein? */
function tarifCheck(s, players, own) {
  if (!isCents(s) || !state.settings.calcOpen) return null;
  const tr = tarifResult(s, players);
  if (tr.error || !tr.pts) return { pending: tr.error };
  const match = players.every(id => (own[id] || 0) === (tr.pts[id] || 0));
  return { info: tr.tarifInfo, app: tr.pts, match };
}

function tarifResult(s, players) {
  const q = ui.tq;
  const type = tarifType(q.type);
  if (!type) return { error: 'Welches Spiel?' };
  if (!q.declarer || !players.includes(q.declarer)) return { error: 'Wer hat gespielt?' };
  if (q.partner === null) return { error: 'Mit Partner oder allein?' };
  if (q.partner !== 'solo' && (!players.includes(q.partner) || q.partner === q.declarer)) return { error: 'Partner wählen' };
  const valat = !!(q.valat && type.valatCents);
  const usesDiff = type.kind === 'points' && !valat;
  if (usesDiff && (!Number.isInteger(q.diff) || q.diff < 1 || q.diff > C.HALF)) return { error: 'Um wie viele Punkte? (1 bis 35)' };
  if (q.won === null) return { error: 'Gewonnen oder verloren?' };
  if (q.bonuses.some(b => b.made === null)) return { error: 'Bei jeder Prämie: geschafft oder nicht?' };
  const partner = q.partner === 'solo' ? null : q.partner;
  const diff = usesDiff ? q.diff : 0;
  const { net, lines } = C.tarifNet({ type, diff, won: q.won, kontra: q.kontra, valat, bonuses: q.bonuses }, tarif());
  const game = C.gameAmount(type, { diff, kontra: q.kontra, valat }, tarif());
  const pts = C.distribute({ players, declarer: q.declarer, partner, net });
  const err = C.validateGame(pts, { cents: true, allowZero: true });
  if (err) return { error: err, pts };
  return {
    pts,
    tarifInfo: { type: type.id, typeName: type.name, declarer: q.declarer, partner, diff: usesDiff ? q.diff : null, valat, won: q.won, kontra: q.kontra, game, net, bonuses: lines, doubleBonus: !!type.doubleBonus },
  };
}

function gameText(g, s) {
  if (g.tarif) {
    const t = g.tarif;
    const who = t.partner ? `<b>${esc(nameOf(t.declarer, s))}</b> + <b>${esc(nameOf(t.partner, s))}</b>` : `<b>${esc(nameOf(t.declarer, s))}</b>`;
    const verb = t.partner ? (t.won ? 'gewinnen' : 'verlieren') : (t.won ? 'gewinnt' : 'verliert');
    let txt = `${who}: ${esc(t.typeName)}${t.valat ? ' alle Stiche' : t.diff ? ` um ${t.diff}` : ''} ${verb}`;
    if (t.kontra) txt += ` · ${kontraName(t.kontra)}`;
    if (t.bonuses.length) txt += ' · ' + t.bonuses.map(b => `${esc(b.name)}${b.announced ? ' (angesagt)' : ''}${b.kontra ? ` ${kontraName(b.kontra)}` : ''} ${b.made ? '✓' : '✗'}${b.team === 'opponents' ? ' Gegner' : ''}`).join(', ');
    return txt;
  }
  if (g.quick) {
    const a = esc(nameOf(g.quick.declarer, s));
    if (g.quick.partner) return `<b>${a}</b> + <b>${esc(nameOf(g.quick.partner, s))}</b> ${g.quick.won ? 'gewinnen' : 'verlieren'} ${g.quick.value}`;
    return `<b>${a}</b> allein ${g.quick.won ? 'gewinnt' : 'verliert'} ${g.quick.value}`;
  }
  if (g.check?.info) { const t = g.check.info; return `${g.edited ? 'Bearbeitet' : 'Selbst gerechnet'} <span class="muted">(${esc(t.typeName)}${t.valat ? ', alle Stiche' : t.diff ? ` um ${t.diff}` : ''})</span>`; }
  return g.edited ? 'Bearbeitet' : g.migrated ? 'Übernommen' : isCents(s) ? 'Selbst gerechnet' : 'Frei eingetragen';
}

function kontraName(k) { return k === 0 ? 'ohne Kontra' : `${C.KONTRA_LABELS[k]} (×${2 ** k})`; }

/* ====================== Rendern ====================== */

function applyTheme() {
  const t = state.settings.theme || 'light';
  document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach(m => m.setAttribute('content', dark ? '#1b1915' : '#ffffff'));
}

function render() {
  const s = sess();
  $('#subtitle').textContent = s
    ? `Spieltag ${fmtDate(s.startedAt)} · ${s.seats.length} am Tisch`
    : 'Kein laufender Spieltag';
  document.querySelectorAll('.tabbar button').forEach(b => {
    if (b.dataset.tab === ui.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  const views = { spiel: viewSpiel, kassa: viewKassa, getraenke: viewGetraenke, archiv: viewArchiv, spieler: viewSpieler };
  $('#view').innerHTML = views[ui.tab]();
  updateWakeLock();
}

/* ---------- Spiel ---------- */

function viewSpiel() {
  const s = sess();
  if (!s) return viewSetup();
  const dealer = C.currentDealer(s);
  const out = C.sittingOut(s.seats, dealer);
  const players = playingNow(s);
  const n = s.games.length;

  let html = `<section class="card">
    <div class="table-status">
      <div><div class="muted" style="font-size:.8rem">Spiel ${n + 1}</div>
        <div class="big">Geber: ${esc(nameOf(dealer))}</div>
        <div class="muted" style="font-size:.85rem">${out.length ? 'Setzt aus: ' + out.map(id => esc(nameOf(id))).join(', ') : 'Alle 4 spielen'}</div></div>
      <button type="button" class="btn small" data-action="open-table">Tisch</button>
    </div></section>`;

  html += `<section class="card" id="entryCard"><h2>Spiel eintragen</h2>
    <h3 style="margin-top:0">Mitspieler <span class="badge">${players.length} von 4</span></h3>
    <div class="chips">${s.seats.map(id => chip(id, { pressed: players.includes(id), action: 'toggle-playing', off: !players.includes(id), tag: id === dealer ? 'Geber' : '' })).join('')}</div>
    ${ui.playing ? '<p class="hint">Mitspieler geändert. <button type="button" class="btn small ghost" data-action="reset-playing">Vorschlag wiederherstellen</button></p>' : ''}
    ${modesFor(s).length > 1 ? `<div class="seg" role="group" aria-label="Eingabeart" style="margin-top:14px">
      ${modesFor(s).map(([v, l]) => `<button type="button" data-action="mode" data-v="${v}" aria-pressed="${currentMode(s) === v}">${l}</button>`).join('')}
    </div>` : ''}
    <div id="entryBody">${{ quick: () => quickForm(players), free: () => freeForm(players, s) }[currentMode(s)]()}</div>
    <div id="entryStatus">${entryStatus(s)}</div>
    <button type="button" class="btn primary block" style="margin-top:12px" data-action="save-game" id="saveGame">Spiel speichern</button>
  </section>`;

  html += `<section class="card"><h2>Spielblatt <button type="button" class="btn small" data-action="open-heben">+ Heben</button></h2>${spielblatt(s)}</section>`;
  return html;
}

/** Spielblatt wie am Papier: eine Spalte je Spieler, neueste Zeile oben, Heben dazwischen. */
function spielblatt(s) {
  if (!s.games.length && !s.heben.length) return '<p class="empty">Noch keine Spiele. Gut Blatt!</p>';
  const cols = s.order;
  const style = `style="--cols:${cols.length}"`;
  const totals = C.pointTotals(s);
  const head = `<div class="sb-row sb-head" ${style}><span></span>${cols.map(id => `<span class="sb-name" title="${esc(nameOf(id))}"><span class="pdot" style="background:${colorOf(id)}"></span>${esc(nameOf(id))}</span>`).join('')}</div>
    <div class="sb-row sb-total" ${style}><span class="sb-nr">Σ</span>${cols.map(id => `<span class="num"><b class="${cls(totals[id])}">${fmtCell(totals[id], s)}</b>${isCents(s) ? '' : `<small>${eur(totals[id] * s.tarif, { sign: true })}</small>`}</span>`).join('')}</div>`;
  const rows = C.timeline(s).reverse().map(item => {
    if (item.type === 'heben') {
      const h = item.heben;
      return `<button type="button" class="sb-item sb-heben" data-action="heben-row" data-i="${item.index}" aria-label="Heben löschen">
        <span class="sb-desc">🃏 <b>Heben</b> · ${esc(nameOf(h.winner))} gewinnt ${eur(h.cents)} von ${esc(nameOf(h.loser))}</span>
        <span class="sb-row" ${style}><span></span>${cols.map(id => id === h.winner ? `<span class="num pos">+${eur(h.cents)}</span>` : id === h.loser ? `<span class="num neg">−${eur(h.cents)}</span>` : '<span></span>').join('')}</span></button>`;
    }
    const g = item.game, i = item.index;
    return `<button type="button" class="sb-item" data-action="edit-game" data-i="${i}" aria-label="Spiel ${i + 1} bearbeiten">
      <span class="sb-desc"><span class="sb-no">${i + 1}</span>${gameText(g, s)}${g.dealer ? `<span class="muted"> · Geber ${esc(nameOf(g.dealer))}</span>` : ''}${C.sumPoints(g.pts) === 0 ? '<span class="sb-ok" title="Summe 0 – richtig gerechnet">Σ 0 ✓</span>' : '<span class="sb-bad">Σ ≠ 0 ⚠</span>'}${g.check ? (g.check.match ? '<span class="sb-ok" title="Tarif-Rechner kam auf dasselbe">🧮 ✓</span>' : '<span class="sb-bad" title="Tarif-Rechner kam auf etwas anderes">🧮 ≠</span>') : ''}</span>
      <span class="sb-row" ${style}><span></span>${cols.map(id => {
        if (!(id in g.pts)) return `<span class="sb-out" title="hat ausgesetzt">–<small>${fmtCell(item.running[id] || 0, s)}</small></span>`;
        const p = g.pts[id];
        return `<span class="num"><b class="${cls(p)}">${fmtCell(p, s)}</b><small>${fmtCell(item.running[id], s)}</small></span>`;
      }).join('')}</span></button>`;
  }).join('');
  return `<div class="sb${cols.length >= 5 ? ' dense' : ''}">${isCents(s) ? '<p class="sb-unit">Beträge in Euro</p>' : ''}${head}${rows}</div>
    <p class="hint">Große Zahl = ${isCents(s) ? 'Betrag' : 'Punkte'} in diesem Spiel, kleine Zahl = Zwischenstand. „–“ = hat ausgesetzt. „Σ 0 ✓“ = Spiel geht auf. Zeile antippen zum Ändern.</p>`;
}

function quickForm(players) {
  const q = ui.quick;
  if (q.declarer && !players.includes(q.declarer)) q.declarer = null;
  if (q.partner && q.partner !== 'solo' && (!players.includes(q.partner) || q.partner === q.declarer)) q.partner = null;
  const vals = [1, 2, 3, 4, 5, 6, 8, 10];
  return `
    <h3>Wer hat gespielt?</h3>
    <div class="chips">${players.map(id => chip(id, { pressed: q.declarer === id, action: 'q-declarer' })).join('')}</div>
    <h3>Partner</h3>
    <div class="chips">
      <button type="button" class="chip" aria-pressed="${q.partner === 'solo'}" data-action="q-partner" data-id="solo" style="--c:var(--ink)"><span class="dot" aria-hidden="true">1</span><span class="nm">Allein</span></button>
      ${players.filter(id => id !== q.declarer).map(id => chip(id, { pressed: q.partner === id, action: 'q-partner' })).join('')}
    </div>
    <h3>Wert (Punkte)</h3>
    <div class="stepper">
      <button type="button" data-action="q-step" data-d="-1" aria-label="Weniger">−</button>
      <input type="text" inputmode="numeric" pattern="[0-9]*" id="qValue" data-input="q-value" value="${esc(q.value)}" aria-label="Wert">
      <button type="button" data-action="q-step" data-d="1" aria-label="Mehr">+</button>
    </div>
    <div class="quickvals">${vals.map(v => `<button type="button" data-action="q-val" data-v="${v}" aria-pressed="${q.value === v}">${v}</button>`).join('')}</div>
    <h3>Ergebnis</h3>
    <div class="seg result" role="group" aria-label="Ergebnis">
      <button type="button" data-action="q-won" data-v="won" aria-pressed="${q.won === true}">Gewonnen</button>
      <button type="button" data-action="q-won" data-v="lost" aria-pressed="${q.won === false}">Verloren</button>
    </div>`;
}

function freeForm(players, s) {
  const c = isCents(s);
  return `<h3>${c ? 'Betrag je Spieler (€)' : 'Punkte je Spieler'}</h3>` + players.map(id => {
    const f = ui.free[id] || (ui.free[id] = { sign: -1, val: '' });
    return `<div class="free-row">
      <span class="chip" style="--c:${colorOf(id)};border:0;padding-left:0"><span class="dot" aria-hidden="true">${initials(nameOf(id))}</span><span class="nm">${esc(nameOf(id))}</span></span>
      <button type="button" class="sign ${f.sign > 0 ? 'plus' : 'minus'}" data-action="free-sign" data-id="${esc(id)}" aria-label="Vorzeichen umschalten">${f.sign > 0 ? '+' : '−'}</button>
      <input type="text" inputmode="${c ? 'decimal' : 'numeric'}" placeholder="${c ? '0,00' : '0'}" value="${esc(f.val)}" data-input="free-val" data-id="${esc(id)}" aria-label="${c ? 'Betrag' : 'Punkte'} ${esc(nameOf(id))}">
    </div>`;
  }).join('') + '<p class="hint">Mit +/− das Vorzeichen wählen. Die Summe muss 0 ergeben.</p>'
    + (c ? `<div class="calc ${state.settings.calcOpen ? 'open' : ''}">
      <button type="button" class="btn block calc-toggle" data-action="calc-toggle" aria-expanded="${!!state.settings.calcOpen}">🧮 ${state.settings.calcOpen ? 'Tarif-Rechner ausblenden' : 'Mit Tarif nachrechnen (Test)'}</button>
      ${state.settings.calcOpen ? `<p class="hint">Gegenprobe: Rechnet die App nach eurem Tarif dasselbe wie ihr? Wenn ja, ist das Spiel mit „🧮 ✓“ markiert. So lässt sich der Tarif Schritt für Schritt prüfen.</p>${tarifForm(players)}` : ''}
    </div>` : '');
}

/** Tarif-Eingabe: Spiel → Spieler → Partner → um wie viel → Ergebnis → Kontra → Prämien. */
/** Tarif-Rechner: Schritt für Schritt – der nächste Schritt erscheint erst, wenn der vorige gewählt ist. */
function tarifForm(players) {
  const q = ui.tq;
  const t = tarif();
  if (q.declarer && !players.includes(q.declarer)) q.declarer = null;
  if (q.partner && q.partner !== 'solo' && (!players.includes(q.partner) || q.partner === q.declarer)) q.partner = null;
  const type = tarifType(q.type);
  const step = (n, title, body) => `<div class="step"><h3><span class="step-no">${n}</span>${title}</h3>${body}</div>`;
  let html = step(1, 'Spiel', `<div class="chips">${t.games.map(g => `<button type="button" class="chip plain" aria-pressed="${q.type === g.id}" data-action="t-type" data-id="${esc(g.id)}"><span class="nm">${esc(g.name)}</span><span class="tag">${g.kind === 'fixed' ? eur(g.cents) : '×' + g.factor}</span></button>`).join('')}</div>`);
  if (!type) return html + '<p class="hint">Spiele, Faktoren und Prämien: ⚙ → Tarif.</p>';
  html += step(2, 'Wer hat gespielt?', `<div class="chips">${players.map(id => chip(id, { pressed: q.declarer === id, action: 't-declarer' })).join('')}</div>`);
  if (!q.declarer) return html;
  html += step(3, 'Partner', `<div class="chips">
      <button type="button" class="chip" aria-pressed="${q.partner === 'solo'}" data-action="t-partner" data-id="solo" style="--c:var(--ink)"><span class="dot" aria-hidden="true">1</span><span class="nm">Allein</span></button>
      ${players.filter(id => id !== q.declarer).map(id => chip(id, { pressed: q.partner === id, action: 't-partner' })).join('')}</div>`);
  if (q.partner === null) return html;
  const valat = !!(q.valat && type.valatCents);
  if (type.kind === 'points') {
    html += step(4, 'Um wie viele Punkte? <span class="step-sub">(über bzw. unter 35)</span>', `
      ${valat ? '' : `<div class="stepper">
        <button type="button" data-action="t-step" data-d="-1" aria-label="Weniger">−</button>
        <input type="text" inputmode="numeric" id="tDiff" data-input="t-diff" value="${q.diff || ''}" placeholder="0" aria-label="Punkte über oder unter 35">
        <button type="button" data-action="t-step" data-d="1" aria-label="Mehr">+</button></div>`}
      ${type.valatCents ? `<button type="button" class="chip plain" style="margin-top:8px" aria-pressed="${valat}" data-action="t-valat"><span class="nm">Alle Stiche</span><span class="tag">${eur(type.valatCents)}</span></button>` : ''}`);
  } else if (type.valatCents) {
    html += step(4, 'Alle Stiche?', `<button type="button" class="chip plain" aria-pressed="${valat}" data-action="t-valat"><span class="nm">Alle Stiche</span><span class="tag">${eur(type.valatCents)}</span></button>`);
  }
  html += step(type.kind === 'points' || type.valatCents ? 5 : 4, 'Ergebnis', `<div class="seg result" role="group" aria-label="Ergebnis">
      <button type="button" data-action="t-won" data-v="won" aria-pressed="${q.won === true}">Gewonnen</button>
      <button type="button" data-action="t-won" data-v="lost" aria-pressed="${q.won === false}">Verloren</button></div>`);
  if (q.won === null) return html;
  html += `<div class="extras">
    <div class="row wrap"><span class="extras-label">Kontra</span>${kontraPicker(q.kontra, 't-kontra')}</div>
    ${q.bonuses.map((b, i) => bonusRow(b, i, type)).join('')}
    ${q.showBonus
      ? `<div class="chips" style="margin-top:8px">${t.bonuses.map(d => `<button type="button" class="chip plain" data-action="t-bonus-add" data-id="${esc(d.id)}"><span class="nm">${esc(d.name)}</span><span class="tag">${eur(d.cents * (type.doubleBonus ? 2 : 1))}</span></button>`).join('')}</div>`
      : `<button type="button" class="btn small" style="margin-top:8px" data-action="t-bonus-show">+ Prämie</button>`}
    ${type.doubleBonus ? '<p class="hint">Prämien zählen bei diesem Spiel doppelt.</p>' : ''}
  </div>`;
  return html;
}

function kontraPicker(cur, action, extra = '') {
  return `<span class="seg mini kontra" role="group" aria-label="Kontra">${Array.from({ length: C.MAX_KONTRA + 1 }, (_, k) => `<button type="button" data-action="${action}" ${extra} data-v="${k}" aria-pressed="${cur === k}" title="${C.KONTRA_LABELS[k]}">${k === 0 ? '–' : '×' + 2 ** k}</button>`).join('')}</span>`;
}

function bonusRow(b, i, type) {
  const d = tarif().bonuses.find(x => x.id === b.bonusId);
  if (!d) return '';
  const seg = (key, opts) => `<div class="seg mini" role="group">${opts.map(([v, l]) => `<button type="button" data-action="t-bonus-set" data-i="${i}" data-k="${key}" data-v="${v}" aria-pressed="${String(b[key]) === v}">${l}</button>`).join('')}</div>`;
  const amount = C.bonusAmount(d, b) * (type.doubleBonus ? 2 : 1);
  return `<div class="bonus-row">
    <div class="row" style="justify-content:space-between"><b>${esc(d.name)}</b>
      <span class="row"><span class="num muted">${eur(amount)}</span><button type="button" class="btn small ghost" data-action="t-bonus-del" data-i="${i}" aria-label="${esc(d.name)} entfernen">✕</button></span></div>
    ${seg('team', [['player', 'Spieler-Partei'], ['opponents', 'Gegner']])}
    ${d.silentHalf ? seg('announced', [['true', 'Angesagt'], ['false', 'Still (½)']]) : ''}
    ${b.announced ? `<div class="row wrap" style="margin-top:6px"><span class="extras-label">Kontra</span>${kontraPicker(b.kontra || 0, 't-bonus-set', `data-i="${i}" data-k="kontra"`)}</div>` : ''}
    ${seg('made', [['true', 'Geschafft ✓'], ['false', 'Nicht geschafft ✗']])}
  </div>`;
}

function entryStatus(s) {
  const r = entryResult(s);
  const pts = r.pts;
  let html = '';
  const mode = currentMode(s);
  if (r.check) html += checkView(r.check, pts, s);
  if (pts && mode !== 'free' && !r.error) {
    if (r.tarifInfo) html += tarifBreakdown(r.tarifInfo);
    html += '<div class="preview">' + Object.entries(pts).map(([id, p]) => `<div><span>${esc(nameOf(id))}</span><b class="num ${cls(p)}">${fmtVal(p, s)}</b>${isCents(s) ? '' : `<span class="num">${eur(p * s.tarif, { sign: true })}</span>`}</div>`).join('') + '</div>';
  }
  const sum = pts ? C.sumPoints(pts) : null;
  if (pts && (mode === 'free' || !r.error)) html += `<div class="status ${sum === 0 ? 'ok' : 'bad'}">Kontrolle: Summe ${fmtVal(sum, s).replace('+', '')} ${sum === 0 ? '✓' : '– muss 0 sein'}</div>`;
  // Fehlt nur noch eine Angabe: neutraler Hinweis. Stimmt etwas nicht: rot.
  if (r.error && !(mode === 'free' && pts && sum !== 0)) html += `<div class="status ${pts ? 'bad' : 'todo'}">${pts ? '' : 'Noch offen: '}${esc(r.error)}</div>`;
  return html;
}

function checkView(ch, own, s) {
  if (ch.pending) return `<div class="status todo">🧮 Rechner: noch offen – ${esc(ch.pending)}</div>`;
  const ids = Object.keys(ch.app);
  return `<div class="checkbox">${tarifBreakdown(ch.info)}
    <table class="tbl num cmp"><thead><tr><th>Spieler</th><th>Ihr</th><th>App</th><th></th></tr></thead><tbody>
    ${ids.map(id => { const a = ch.app[id], o = own?.[id] ?? 0; return `<tr><td>${esc(nameOf(id))}</td><td class="${cls(o)}">${eur(o, { sign: true })}</td><td class="${cls(a)}">${eur(a, { sign: true })}</td><td>${a === o ? '✓' : '✗'}</td></tr>`; }).join('')}
    </tbody></table>
    <div class="status ${ch.match ? 'ok' : 'bad'}">${ch.match ? '🧮 Stimmt überein ✓' : '🧮 Weicht ab – wer hat recht? Bei Bedarf App-Werte übernehmen.'}</div>
    ${ch.match ? '' : '<button type="button" class="btn small block" style="margin-top:8px" data-action="t-apply">App-Werte übernehmen</button>'}</div>`;
}

function tarifBreakdown(t) {
  const rows = [[`${esc(t.typeName)}${t.valat ? ' · alle Stiche' : t.diff ? ` um ${t.diff}` : ''}${t.kontra ? ` · ${kontraName(t.kontra)}` : ''} ${t.won ? 'gewonnen' : 'verloren'}`, (t.won ? 1 : -1) * t.game]];
  t.bonuses.forEach(b => rows.push([`${esc(b.name)} ${b.announced ? 'angesagt' : 'still'}${b.kontra ? ` · ${kontraName(b.kontra)}` : ''} ${b.made ? 'geschafft' : 'nicht geschafft'}${b.team === 'opponents' ? ' (Gegner)' : ''}${t.doubleBonus ? ' · doppelt' : ''}`, b.cents]));
  return `<table class="tbl num breakdown"><tbody>${rows.map(([l, v]) => `<tr><td>${l}</td><td class="${cls(v)}">${eur(v, { sign: true })}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>je Gegner, aus Sicht der Spieler-Partei</td><td class="${cls(t.net)}">${eur(t.net, { sign: true })}</td></tr></tfoot></table>`;
}

function refreshEntryStatus() {
  const s = sess();
  if (!s) return;
  const st = $('#entryStatus');
  if (st) st.innerHTML = entryStatus(s);
}

/* ---------- Setup (neuer Spieltag) ---------- */

function viewSetup() {
  const su = ui.setup || (ui.setup = { seats: [], dealer: null, tarif: centsToInput(state.settings.tarif), unit: state.settings.unit || 'cents' });
  su.seats = su.seats.filter(id => player(id));
  if (!su.seats.includes(su.dealer)) su.dealer = su.seats[0] || null;
  const avail = state.players.filter(p => !su.seats.includes(p.id));
  const n = su.seats.length;
  const ok = n >= C.MIN_TABLE && n <= C.MAX_TABLE;
  const outInfo = n === 5 ? 'Bei 5 am Tisch setzt der Geber aus.' : n === 6 ? 'Bei 6 am Tisch setzen der Geber und der nächste Geber aus.' : n === 4 ? 'Bei 4 spielen immer alle.' : '';
  return `<section class="card"><h2>Neuer Spieltag</h2>
    <h3 style="margin-top:0">Wer spielt mit? <span class="badge">${n} von 4–6</span></h3>
    ${avail.length ? `<div class="chips">${avail.map(p => chip(p.id, { action: 'setup-add' })).join('')}</div>` : (state.players.length ? '' : '<p class="muted">Noch keine Spieler angelegt.</p>')}
    <form class="row" style="margin-top:10px" data-form="setup-new">
      <input type="text" name="name" placeholder="Neuer Spieler" maxlength="30" autocomplete="off" aria-label="Name neuer Spieler">
      <button class="btn" type="submit">Hinzufügen</button>
    </form>
    ${n ? `<h3>Sitzordnung = Reihenfolge beim Geben</h3>
    <ol class="seat-list">${su.seats.map((id, i) => `<li>
      <span class="pos-nr">${i + 1}</span>
      ${chip(id, { action: 'noop' })}
      <span class="ctrl">
        <button type="button" class="dealer-btn" data-action="setup-dealer" data-id="${esc(id)}" aria-pressed="${su.dealer === id}" aria-label="${esc(nameOf(id))} gibt zuerst" title="gibt zuerst">G</button>
        <button type="button" data-action="setup-move" data-id="${esc(id)}" data-d="-1" aria-label="nach oben" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" data-action="setup-remove" data-id="${esc(id)}" aria-label="entfernen">✕</button>
      </span></li>`).join('')}</ol>
    <div class="row wrap" style="margin-top:8px"><button type="button" class="btn small" data-action="setup-shuffle">🎲 Sitzordnung auslosen</button><button type="button" class="btn small" data-action="setup-random-dealer">🎲 Ersten Geber auslosen</button></div>
    <p class="hint">„G“ = gibt zuerst. ${outInfo}</p>` : ''}
    <h3>Abrechnung</h3>
    <div class="seg" role="group" aria-label="Abrechnung">
      <button type="button" data-action="setup-unit" data-v="cents" aria-pressed="${su.unit === 'cents'}">In Euro</button>
      <button type="button" data-action="setup-unit" data-v="points" aria-pressed="${su.unit === 'points'}">Punkte × Wert</button>
    </div>
    ${su.unit === 'cents'
      ? '<p class="hint">Ihr rechnet selbst und tragt pro Spiel die Euro-Beträge ein. Optional rechnet der Tarif-Rechner zur Kontrolle mit.</p>'
      : `<label class="field" style="margin-top:10px">Wert pro Punkt in Euro
      <input type="text" inputmode="decimal" data-input="setup-tarif" value="${esc(su.tarif)}" placeholder="0,10"></label>`}
    <button type="button" class="btn primary block" style="margin-top:14px" data-action="setup-start" ${ok ? '' : 'disabled'}>Spieltag starten</button>
    ${!ok && n ? `<p class="hint">${n < 4 ? `Noch ${4 - n} Spieler nötig.` : 'Höchstens 6 Spieler am Tisch.'}</p>` : ''}
  </section>
  <section class="card"><h2>Spieltag von einem anderen Handy?</h2>
    <p class="hint" style="margin-top:0">Wurde dir ein Spieltag geschickt (Datei „tarok-spieltag_…json“), hier öffnen und weiterschreiben.</p>
    <button type="button" class="btn block" data-action="open-file" style="margin-top:10px">📥 Spieltag-Datei öffnen</button></section>
  ${state.archive.length ? `<p class="hint" style="text-align:center">Letzter Spieltag: ${fmtDate(state.archive[0].startedAt)} – siehe Archiv.</p>` : ''}`;
}

function addPlayer(name) {
  const n = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 30);
  if (!n) return null;
  const dup = state.players.find(p => p.name.toLowerCase() === n.toLowerCase());
  if (dup) { toast(`„${n}“ gibt es schon`); return dup.id; }
  const p = { id: S.uid(), name: n, createdAt: new Date().toISOString() };
  state.players.push(p);
  return p.id;
}

/* ---------- Kassa ---------- */

function sessionSummary(s, { archived = false } = {}) {
  const cat = catalogOf(s);
  const bal = C.balances(s, cat);
  const order = s.order.filter(id => s.games.some(g => id in g.pts) || bal[id].heben || bal[id].drinks || s.seats?.includes(id));
  const showDrinks = !!s.drinksPaidBy;
  const showHeben = s.heben.length > 0;
  const totals = Object.fromEntries(order.map(id => [id, bal[id].total]));
  const check = Object.values(totals).reduce((a, b) => a + b, 0);
  let transfers = [];
  let settleErr = null;
  try { transfers = C.settle(totals, order); } catch (e) { settleErr = e.message; }

  const ranked = [...order].sort((a, b) => bal[b].total - bal[a].total || order.indexOf(a) - order.indexOf(b));
  let html = '<ul class="balance">' + ranked.map(id => {
    const r = bal[id];
    const parts = [isCents(s) ? `Spiele ${eur(r.game, { sign: true })}` : `${C.formatPoints(r.points)} ${Math.abs(r.points) === 1 ? 'Punkt' : 'Punkte'} = ${eur(r.game, { sign: true })}`];
    if (showHeben && r.heben) parts.push(`Heben ${eur(r.heben, { sign: true })}`);
    if (showDrinks && r.drinks) parts.push(`Getränke ${eur(r.drinks, { sign: true })}`);
    return `<li><span class="who"><span class="pdot" style="background:${colorOf(id, s)}"></span><b>${esc(nameOf(id, s))}</b><br><span class="parts num">${parts.join(' · ')}</span></span>
      <span class="amt num ${cls(r.total)}">${eur(r.total, { sign: true })}</span></li>`;
  }).join('') + `</ul>
    <div class="status ${check === 0 ? 'ok' : 'bad'}">Kontrolle: Summe aller Beträge ${eur(check)} ${check === 0 ? '✓' : '⚠'}</div>`;

  let tr = '';
  if (settleErr) tr = `<p class="status bad">${esc(settleErr)}</p>`;
  else if (!transfers.length) tr = '<p class="empty">Niemand muss etwas zahlen.</p>';
  else tr = '<ul class="transfers">' + transfers.map(t => `<li><span><b>${esc(nameOf(t.from, s))}</b> → <b>${esc(nameOf(t.to, s))}</b></span><span class="amt num">${eur(t.cents)}</span></li>`).join('') + '</ul>';

  return { table: html, transfers: tr, transferList: transfers, bal, order, archived };
}

function chartSvg(s) {
  if (s.games.length < 2) return '';
  const order = s.order.filter(id => s.games.some(g => id in g.pts));
  const series = Object.fromEntries(order.map(id => [id, [0]]));
  s.games.forEach(g => order.forEach(id => { const a = series[id]; a.push(a[a.length - 1] + (g.pts[id] || 0)); }));
  const all = Object.values(series).flat();
  const min = Math.min(0, ...all), max = Math.max(0, ...all);
  const W = 320, H = 170, pl = 30, pr = 8, pt = 8, pb = 18;
  const n = s.games.length;
  const x = i => pl + (i / n) * (W - pl - pr);
  const y = v => pt + (max === min ? 0.5 : (max - v) / (max - min)) * (H - pt - pb);
  const lines = order.map(id => `<polyline fill="none" stroke="${colorOf(id, s)}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points="${series[id].map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/>`).join('');
  return `<div class="chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Punkteverlauf">
    <line x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)" stroke-width="1.5"/>
    <text x="${pl - 4}" y="${y(max) + 4}" font-size="10" text-anchor="end" fill="var(--mute)">${max}</text>
    <text x="${pl - 4}" y="${y(0) + 3}" font-size="10" text-anchor="end" fill="var(--mute)">0</text>
    ${min < 0 ? `<text x="${pl - 4}" y="${y(min)}" font-size="10" text-anchor="end" fill="var(--mute)">${min}</text>` : ''}
    <text x="${W - pr}" y="${H - 4}" font-size="10" text-anchor="end" fill="var(--mute)">Spiel ${n}</text>
    ${lines}</svg>
    <div class="legend">${order.map(id => `<span><span class="pdot" style="background:${colorOf(id, s)}"></span>${esc(nameOf(id, s))}</span>`).join('')}</div></div>`;
}

function viewKassa() {
  const s = sess();
  if (!s) return '<section class="card"><p class="empty">Kein laufender Spieltag. Abgeschlossene Spieltage findest du im Archiv.</p></section>';
  const sum = sessionSummary(s);
  let html = `<section class="card"><h2>Stand nach ${s.games.length} ${s.games.length === 1 ? 'Spiel' : 'Spielen'}
      ${isCents(s) ? '' : `<button type="button" class="btn small" data-action="edit-tarif">${eur(s.tarif)} / Punkt</button>`}</h2>
      <p class="hint" style="margin:-4px 0 8px">Rechts steht, was jeder heute gewonnen (+) oder verloren (−) hat: ${isCents(s) ? 'die Beträge aller Spiele' : 'Punkte × Wert pro Punkt'}, dazu Heben${s.drinksPaidBy ? ' und Getränke' : ''}.</p>${sum.table}</section>
    <section class="card"><h2>Wer zahlt wem</h2>${sum.transfers}
      ${s.drinksPaidBy ? `<p class="hint">Getränke sind eingerechnet: ${esc(nameOf(s.drinksPaidBy))} hat für alle bezahlt.</p>` : '<p class="hint">Getränke sind nicht eingerechnet – jeder zahlt seine selbst. Ändern im Tab Getränke.</p>'}</section>`;
  const drinkIds = s.order.filter(id => C.drinkCountOf(s, id));
  if (drinkIds.length) {
    const cat = catalogOf(s);
    const total = drinkIds.reduce((a, id) => a + C.drinkCostOf(s, id, cat), 0);
    html += `<section class="card"><h2>Getränke</h2><ul class="balance">${drinkIds.map(id => {
      const cost = C.drinkCostOf(s, id, cat);
      return `<li><span class="who"><span class="pdot" style="background:${colorOf(id)}"></span><b>${esc(nameOf(id))}</b><br><span class="parts">${C.drinkCountOf(s, id)} Getränke</span></span><span class="amt num">${cost ? eur(cost) : '–'}</span></li>`;
    }).join('')}</ul>
      ${total ? `<div class="status todo">Gesamt ${eur(total)} · ${s.drinksPaidBy ? `${esc(nameOf(s.drinksPaidBy))} hat für alle bezahlt – oben schon eingerechnet` : 'jeder zahlt seine selbst'}</div>` : ''}</section>`;
  }
  const ch = chartSvg(s);
  if (ch) html += `<section class="card"><h2>Verlauf</h2>${ch}</section>`;
  html += `<section class="card"><h2>Heben <button type="button" class="btn small" data-action="open-heben">+ Eintragen</button></h2>`;
  html += s.heben.length
    ? '<ul class="transfers">' + s.heben.map((h, i) => ({ h, i })).reverse().map(({ h, i }) => `<li><span>${h.afterGame ? `<span class="muted">nach Spiel ${h.afterGame}:</span> ` : ''}<b>${esc(nameOf(h.winner))}</b> gewinnt von <b>${esc(nameOf(h.loser))}</b></span><span class="row"><span class="amt num">${eur(h.cents)}</span><button type="button" class="btn small ghost" data-action="del-heben" data-i="${i}" aria-label="Heben löschen">✕</button></span></li>`).join('') + '</ul>'
    : '<p class="empty">Noch kein Heben.</p>';
  html += '</section>';
  html += `<section class="card stack">
    <div class="row"><button type="button" class="btn grow" data-action="share-session">📤 Ergebnis teilen</button>
      <a class="btn grow" style="text-decoration:none" href="https://wa.me/?text=${encodeURIComponent(summaryText(s))}" target="_blank" rel="noopener">WhatsApp</a></div>
    <button type="button" class="btn block" data-action="handover">📲 An anderes Handy übergeben</button>
    <p class="hint" style="margin-top:4px">Schickt den Spieltag als Datei (z. B. per WhatsApp). Auf dem anderen Handy die Datei in der App öffnen und dort weiterschreiben.</p>
    <button type="button" class="btn primary block" data-action="close-session">Spieltag abschließen &amp; archivieren</button>
    <p class="hint">Abschließen speichert den Spieltag im Archiv und zählt ihn in die Spieler-Statistik.</p></section>`;
  return html;
}

function summaryText(s) {
  const sum = sessionSummary(s);
  const cat = catalogOf(s);
  const lines = [`Tarok – ${fmtDate(s.startedAt)}`, `${s.games.length} Spiele${isCents(s) ? '' : ` · ${eur(s.tarif)} pro Punkt`}`, ''];
  sum.order.forEach(id => {
    const r = sum.bal[id];
    lines.push(isCents(s) ? `${nameOf(id, s)}: ${eur(r.total, { sign: true })}` : `${nameOf(id, s)}: ${C.formatPoints(r.points)} Punkte → ${eur(r.total, { sign: true })}`);
  });
  lines.push('', 'Wer zahlt wem:');
  if (!sum.transferList.length) lines.push('Niemand muss etwas zahlen.');
  sum.transferList.forEach(t => lines.push(`${nameOf(t.from, s)} → ${nameOf(t.to, s)}: ${eur(t.cents)}`));
  const drinkLines = sum.order.filter(id => C.drinkCountOf(s, id)).map(id => {
    const cost = C.drinkCostOf(s, id, cat);
    return `${nameOf(id, s)}: ${C.drinkCountOf(s, id)}${cost ? ` (${eur(cost)})` : ''}`;
  });
  if (drinkLines.length) lines.push('', 'Getränke:', ...drinkLines);
  return lines.join('\n').replace(/\u00a0/g, ' ');
}

/* ---------- Getränke ---------- */

function viewGetraenke() {
  const s = sess();
  if (!s) return '<section class="card"><p class="empty">Starte zuerst einen Spieltag im Tab „Spiel“.</p></section>';
  const cat = state.catalog;
  if (!cat.length) return `<section class="card"><p class="empty">Noch keine Getränke angelegt.</p><button type="button" class="btn primary block" data-action="edit-catalog">Getränkekarte anlegen</button></section>`;
  const ids = [...s.seats, ...s.order.filter(id => !s.seats.includes(id) && C.drinkCountOf(s, id))];
  let html = `<section class="card ${ui.drinkMinus ? 'minus-mode' : ''}"><h2>Strichliste
      <span class="row"><button type="button" class="btn small ${ui.drinkMinus ? 'danger' : ''}" data-action="drink-minus" aria-pressed="${ui.drinkMinus}">${ui.drinkMinus ? '− Korrigieren aktiv' : '− Korrigieren'}</button>
      <button type="button" class="btn small" data-action="edit-catalog">Karte</button></span></h2>
    ${ui.drinkMinus ? '<p class="status bad" style="margin-top:0">Antippen nimmt einen Strich weg.</p>' : ''}`;
  html += ids.map(id => {
    const cnt = C.drinkCountOf(s, id);
    const cost = C.drinkCostOf(s, id, cat);
    return `<div class="drink-player"><div class="head"><b><span class="pdot" style="background:${colorOf(id)}"></span>${esc(nameOf(id))}</b>
      <span class="num">${cnt} ${cnt === 1 ? 'Getränk' : 'Getränke'}${cost ? ` · <b>${eur(cost)}</b>` : ''}</span></div>
      <div class="drink-btns">${cat.map(d => {
        const c = s.drinks[id]?.[d.id] || 0;
        return `<button type="button" class="drink-btn ${c ? 'has' : ''}" data-action="drink" data-id="${esc(id)}" data-d="${esc(d.id)}" aria-label="${esc(d.name)} für ${esc(nameOf(id))}: ${c}">
          <span class="dn">${esc(d.name)}</span>${d.price ? `<span class="dp num">${eur(d.price)}</span>` : ''}<span class="tally">${tally(c)}</span>${c ? `<span class="cnt">${c}</span>` : ''}</button>`;
      }).join('')}</div></div>`;
  }).join('');
  html += '</section>';

  // Summe pro Getränk (für die Rechnung)
  const perDrink = cat.map(d => ({ d, n: Object.values(s.drinks).reduce((a, m) => a + (m[d.id] || 0), 0) })).filter(x => x.n);
  const total = perDrink.reduce((a, x) => a + x.n * x.d.price, 0);
  const totalCount = perDrink.reduce((a, x) => a + x.n, 0);
  html += `<section class="card"><h2>Summe</h2>`;
  html += perDrink.length
    ? `<table class="tbl num"><tbody>${perDrink.map(x => `<tr><td>${esc(x.d.name)}</td><td>${x.n} ×</td><td>${x.d.price ? eur(x.d.price) : '–'}</td><td class="total">${x.d.price ? eur(x.n * x.d.price) : ''}</td></tr>`).join('')}</tbody>
       <tfoot><tr><td>Gesamt</td><td>${totalCount}</td><td></td><td>${total ? eur(total) : ''}</td></tr></tfoot></table>`
    : '<p class="empty">Noch nichts getrunken.</p>';
  html += `<h3>Wer zahlt die Getränke?</h3>
    <div class="chips">
      <button type="button" class="chip" style="--c:var(--ink)" data-action="drinks-payer" data-id="" aria-pressed="${!s.drinksPaidBy}"><span class="dot" aria-hidden="true">✓</span><span class="nm">Jeder selbst</span></button>
      ${s.order.map(id => chip(id, { pressed: s.drinksPaidBy === id, action: 'drinks-payer' })).join('')}
    </div>
    <p class="hint">${s.drinksPaidBy
      ? `<b>${esc(nameOf(s.drinksPaidBy))}</b> hat für alle bezahlt. Die anderen zahlen ihm/ihr ihre Getränke zurück – das ist in der Kassa schon eingerechnet.`
      : 'Jeder zahlt seine Getränke selbst. Hat einer für alle bezahlt, hier antippen – dann rechnet die Kassa es mit ein.'}</p></section>`;
  return html;
}

function openCatalog() {
  const s = sess();
  const rows = state.catalog.map(d => {
    const used = s ? Object.values(s.drinks).some(m => m[d.id]) : false;
    return `<div class="row" style="margin-bottom:8px">
      <input type="text" class="grow" value="${esc(d.name)}" data-input="cat-name" data-id="${esc(d.id)}" aria-label="Name" maxlength="24">
      <input type="text" inputmode="decimal" style="width:96px;text-align:right" value="${d.price ? centsToInput(d.price) : ''}" placeholder="0,00" data-input="cat-price" data-id="${esc(d.id)}" aria-label="Preis in Euro">
      <button type="button" class="btn small ghost" data-action="cat-del" data-id="${esc(d.id)}" aria-label="Löschen" ${used ? 'disabled title="Wird heute schon verwendet"' : ''}>✕</button>
    </div>`;
  }).join('');
  openSheet('Getränkekarte', `${rows || '<p class="muted">Keine Getränke.</p>'}
    <form class="row" data-form="cat-add" style="margin-top:12px">
      <input type="text" name="name" placeholder="Neues Getränk" class="grow" maxlength="24" aria-label="Neues Getränk">
      <input type="text" name="price" inputmode="decimal" placeholder="Preis" style="width:96px" aria-label="Preis">
      <button class="btn" type="submit">+</button></form>
    <p class="hint">Preise in Euro, z. B. 4,50. Ohne Preis zählt die Liste nur Striche. Änderungen werden sofort gespeichert. Getränke, die heute schon gezählt wurden, lassen sich nicht löschen.</p>`, { onClose: render });
}

/* ---------- Archiv ---------- */

function viewArchiv() {
  const openBtn = '<button type="button" class="btn block" data-action="open-file" style="margin-top:12px">📥 Spieltag-Datei öffnen</button>';
  if (!state.archive.length) return `<section class="card"><h2>Archiv</h2><p class="empty">Noch keine abgeschlossenen Spieltage.</p><p class="hint">Im Tab „Kassa“ einen Spieltag abschließen – dann landet er hier.</p>${openBtn}</section>`;
  return `<section class="card"><h2>Archiv <span class="badge">${state.archive.length}</span></h2><ul class="list">${state.archive.map(s => {
    const bal = C.balances(s, catalogOf(s));
    const won = id => bal[id].game + bal[id].heben;
    const best = s.order.reduce((a, id) => (!a || won(id) > won(a) ? id : a), null);
    return `<li><button type="button" class="item" data-action="open-archived" data-id="${esc(s.id)}">
      <span><span class="t">${fmtDate(s.startedAt)}</span><br><span class="s">${s.games.length} Spiele · ${s.order.map(id => esc(nameOf(id, s))).join(', ')}</span></span>
      <span class="r">${best && won(best) > 0 ? `🏆 ${esc(nameOf(best, s))}<br><span class="pos num">${eur(won(best), { sign: true })}</span>` : ''}</span></button></li>`;
  }).join('')}</ul>${openBtn}</section>`;
}

function openArchived(id) {
  const s = state.archive.find(x => x.id === id);
  if (!s) return;
  const sum = sessionSummary(s, { archived: true });
  openSheet(fmtDate(s.startedAt), `
    <p class="muted" style="margin-top:0">${s.games.length} Spiele${isCents(s) ? '' : ` · ${eur(s.tarif)} pro Punkt`} · ${fmtTime(s.startedAt)}–${s.endedAt ? fmtTime(s.endedAt) : ''}</p>
    ${sum.table}<h3>Wer zahlt wem</h3>${sum.transfers}
    ${chartSvg(s) ? `<h3>Verlauf</h3>${chartSvg(s)}` : ''}
    <div class="stack" style="margin-top:16px">
      <button type="button" class="btn block" data-action="share-archived" data-id="${esc(s.id)}">📤 Ergebnis teilen</button>
      <button type="button" class="btn block" data-action="send-archived" data-id="${esc(s.id)}">📲 Spieltag-Datei senden</button>
      ${!sess() ? `<button type="button" class="btn block" data-action="reopen-archived" data-id="${esc(s.id)}">Wieder öffnen &amp; weiterspielen</button>` : ''}
      <button type="button" class="btn danger block" data-action="del-archived" data-id="${esc(s.id)}">Spieltag löschen</button>
    </div>`);
}

/* ---------- Spieler ---------- */

function viewSpieler() {
  const stats = C.playerStats(state.archive, state.catalog);
  const list = [...state.players].sort((a, b) => (stats[b.id]?.money ?? -Infinity) - (stats[a.id]?.money ?? -Infinity) || a.name.localeCompare(b.name, 'de'));
  let html = `<section class="card"><h2>Spieler <span class="badge">${state.players.length}</span></h2>
    <form class="row" data-form="player-new" style="margin-bottom:8px">
      <input type="text" name="name" placeholder="Neuer Spieler" maxlength="30" autocomplete="off" aria-label="Name neuer Spieler">
      <button class="btn" type="submit">Hinzufügen</button></form>`;
  html += list.length ? `<ul class="list">${list.map((p, i) => {
    const st = stats[p.id];
    return `<li><button type="button" class="item" data-action="open-player" data-id="${esc(p.id)}">
      <span><span class="t">${st && st.days ? `${i < 3 && st.money > 0 ? ['🥇', '🥈', '🥉'][i] + ' ' : ''}` : ''}${esc(p.name)}</span><br>
      <span class="s">${st ? `${st.days} ${st.days === 1 ? 'Spieltag' : 'Spieltage'} · ${st.games} Spiele` : 'Noch kein Spieltag archiviert'}</span></span>
      <span class="r num ${st ? cls(st.money) : ''}">${st ? eur(st.money, { sign: true }) : ''}</span></button></li>`;
  }).join('')}</ul>` : '<p class="empty">Noch keine Spieler.</p>';
  html += '<p class="hint">Bilanz = Spiele + Heben aus allen archivierten Spieltagen (ohne Getränke). Der laufende Spieltag zählt, sobald er abgeschlossen ist.</p></section>';
  return html;
}

function openPlayer(id) {
  const p = player(id);
  if (!p) return;
  const st = C.playerStats(state.archive, state.catalog)[id];
  const inCurrent = sess()?.order.includes(id);
  const pct = st && st.games ? Math.round((st.won / st.games) * 100) : null;
  openSheet(p.name, `
    ${st ? `<div class="stats">
      <div><b class="num ${cls(st.money)}">${eur(st.money, { sign: true })}</b><span>Bilanz</span></div>
      <div><b class="num">${st.days}</b><span>Spieltage</span></div>
      <div><b class="num">${st.games}</b><span>Spiele</span></div>
      <div><b class="num ${cls(Math.round(st.money / st.days))}">${eur(Math.round(st.money / st.days), { sign: true })}</b><span>Ø je Spieltag</span></div>
      <div><b class="num">${pct === null ? '–' : pct + ' %'}</b><span>Gewinnquote</span></div>
      <div><b class="num">${st.drinks}</b><span>Getränke</span></div>
      <div><b class="num ${cls(st.best)}">${eur(st.best, { sign: true })}</b><span>Bester Tag</span></div>
      <div><b class="num ${cls(st.worst)}">${eur(st.worst, { sign: true })}</b><span>Schlechtester Tag</span></div>
      <div><b class="num">${st.won}</b><span>Spiele gewonnen</span></div>
    </div>
    <h3>Verlauf</h3>
    <ul class="list">${[...st.history].reverse().map(h => `<li><button type="button" class="item" data-action="open-archived" data-id="${esc(h.sessionId)}">
      <span><span class="t">${fmtDate(h.date)}</span><br><span class="s">${h.games} Spiele${h.points === null ? '' : ` · ${C.formatPoints(h.points)} Punkte`}</span></span>
      <span class="r num ${cls(h.money)}">${eur(h.money, { sign: true })}</span></button></li>`).join('')}</ul>`
    : '<p class="muted">Noch kein archivierter Spieltag.</p>'}
    <h3>Name ändern</h3>
    <form class="row" data-form="player-rename" data-id="${esc(id)}">
      <input type="text" name="name" value="${esc(p.name)}" maxlength="30" aria-label="Name">
      <button class="btn" type="submit">Speichern</button></form>
    <button type="button" class="btn danger block" style="margin-top:16px" data-action="del-player" data-id="${esc(id)}" ${inCurrent ? 'disabled' : ''}>Spieler löschen</button>
    <p class="hint">${inCurrent ? 'Spielt im laufenden Spieltag mit und kann erst danach gelöscht werden.' : 'Archivierte Spieltage bleiben erhalten und zeigen weiter den Namen.'}</p>`, { onClose: render });
}

/* ---------- Tisch (laufender Spieltag) ---------- */

function openTable() {
  const s = sess();
  const dealer = C.currentDealer(s);
  const avail = state.players.filter(p => !s.seats.includes(p.id));
  openSheet('Tisch', `
    <h3 style="margin-top:0">Sitzordnung = Reihenfolge beim Geben</h3>
    <ol class="seat-list">${s.seats.map((id, i) => `<li>
      <span class="pos-nr">${i + 1}</span>${chip(id, { action: 'noop' })}
      <span class="ctrl">
        <button type="button" class="dealer-btn" data-action="tbl-dealer" data-id="${esc(id)}" aria-pressed="${dealer === id}" aria-label="${esc(nameOf(id))} gibt jetzt" title="gibt jetzt">G</button>
        <button type="button" data-action="tbl-move" data-id="${esc(id)}" aria-label="nach oben" ${i === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" data-action="tbl-leave" data-id="${esc(id)}" aria-label="verlässt den Tisch" ${s.seats.length <= C.MIN_TABLE ? 'disabled' : ''}>✕</button>
      </span></li>`).join('')}</ol>
    <p class="hint">„G“ antippen, wenn ein anderer Spieler gibt. ✕ = verlässt den Tisch (seine Ergebnisse bleiben).</p>
    ${s.seats.length < C.MAX_TABLE ? `<h3>Spieler dazunehmen</h3>
      ${avail.length ? `<div class="chips">${avail.map(p => chip(p.id, { action: 'tbl-join' })).join('')}</div>` : ''}
      <form class="row" style="margin-top:10px" data-form="tbl-new">
        <input type="text" name="name" placeholder="Neuer Spieler" maxlength="30" autocomplete="off" aria-label="Name neuer Spieler">
        <button class="btn" type="submit">Dazu</button></form>` : '<p class="hint">Der Tisch ist mit 6 Spielern voll.</p>'}
  `, { onClose: render });
}

function seatsChanged(s) {
  s.order = [...s.seats, ...s.order.filter(id => !s.seats.includes(id))];
  if (s.dealerOverride && !s.seats.includes(s.dealerOverride)) delete s.dealerOverride;
  ui.playing = null;
}

/* ---------- Heben ---------- */

function openHeben(pre = {}) {
  const s = sess();
  const h = { winner: pre.winner ?? null, loser: pre.loser ?? null, amount: pre.amount ?? '' };
  const draw = () => {
    $('#sheetBody').innerHTML = `
      <p class="muted" style="margin-top:0">Zwei heben eine Karte, der Höhere gewinnt den vereinbarten Betrag. Wird direkt in der Kassa verrechnet.</p>
      <h3>Gewinner</h3><div class="chips">${s.order.map(id => chip(id, { pressed: h.winner === id, action: 'h-winner' })).join('')}</div>
      <h3>Verlierer</h3><div class="chips">${s.order.filter(id => id !== h.winner).map(id => chip(id, { pressed: h.loser === id, action: 'h-loser' })).join('')}</div>
      <h3>Betrag</h3>
      <div class="quickvals" style="margin-top:0">${['0,20', '0,50', '1,00', '2,00'].map(v => `<button type="button" data-action="h-amt" data-v="${v}" aria-pressed="${h.amount === v}">${v} €</button>`).join('')}</div>
      <input type="text" inputmode="decimal" placeholder="Anderer Betrag, z. B. 0,30" value="${esc(h.amount)}" data-input="h-amount" style="margin-top:8px" aria-label="Betrag in Euro">
      <div id="hStatus"></div>
      <button type="button" class="btn primary block" style="margin-top:12px" data-action="h-save">Heben eintragen</button>`;
    status();
  };
  const status = () => {
    const c = C.parseEuroToCents(h.amount);
    let msg = !h.winner ? 'Gewinner wählen' : !h.loser ? 'Verlierer wählen' : !(c > 0) ? 'Betrag eingeben' : null;
    $('#hStatus').innerHTML = msg ? `<div class="status bad">${msg}</div>` : `<div class="status ok">${esc(nameOf(h.winner))} bekommt ${eur(c)} von ${esc(nameOf(h.loser))} ✓</div>`;
  };
  openSheet('Heben', '');
  sheetHandlers = {
    'h-winner': el => { h.winner = el.dataset.id; if (h.loser === h.winner) h.loser = null; draw(); },
    'h-loser': el => { h.loser = el.dataset.id; draw(); },
    'h-amt': el => { h.amount = el.dataset.v; draw(); },
    'h-amount': el => { h.amount = el.value; status(); },
    'h-save': () => {
      const c = C.parseEuroToCents(h.amount);
      if (!h.winner || !h.loser || !(c > 0) || h.winner === h.loser) { status(); return; }
      commit(st => st.current.heben.push({ id: S.uid(), at: new Date().toISOString(), afterGame: st.current.games.length, winner: h.winner, loser: h.loser, cents: c }));
      closeSheet();
      toast(`Heben: ${nameOf(h.winner)} +${eur(c)}`);
    },
  };
  draw();
}

/* ---------- Spiel bearbeiten ---------- */

function openEditGame(i) {
  const s = sess();
  const g = s.games[i];
  if (!g) return;
  const c = isCents(s);
  const show = v => (c ? centsToInput(Math.abs(v)) : String(Math.abs(v)));
  const vals = Object.fromEntries(Object.entries(g.pts).map(([id, p]) => [id, { sign: p > 0 ? 1 : -1, val: p === 0 ? '' : show(p) }]));
  const ids = Object.keys(g.pts);
  const read = () => {
    const pts = {};
    for (const id of ids) {
      const v = vals[id].val === '' ? 0 : parseVal(vals[id].val, s);
      if (v === null) return { error: `Ungültiger Wert bei ${nameOf(id)}` };
      pts[id] = vals[id].sign * Math.abs(v);
    }
    const err = C.validateGame(pts, { requireFour: !g.migrated, cents: c, allowZero: !!g.tarif });
    return err ? { error: err, pts } : { pts };
  };
  const status = () => {
    const r = read();
    $('#egStatus').innerHTML = r.error ? `<div class="status bad">${esc(r.error)}</div>` : '<div class="status ok">Kontrolle: Summe 0 ✓</div>';
  };
  const draw = () => {
    $('#sheetBody').innerHTML = `<p class="muted" style="margin-top:0">${gameText(g, s)}${g.at && !g.migrated ? ` · ${fmtTime(g.at)}` : ''}</p>
      ${g.tarif ? tarifBreakdown(g.tarif) : ''}
      <h3>${c ? 'Beträge korrigieren (€)' : 'Punkte korrigieren'}</h3>
      ${ids.map(id => `<div class="free-row">
        <span class="chip" style="--c:${colorOf(id)};border:0;padding-left:0"><span class="dot" aria-hidden="true">${initials(nameOf(id))}</span><span class="nm">${esc(nameOf(id))}</span></span>
        <button type="button" class="sign ${vals[id].sign > 0 ? 'plus' : 'minus'}" data-action="eg-sign" data-id="${esc(id)}" aria-label="Vorzeichen umschalten">${vals[id].sign > 0 ? '+' : '−'}</button>
        <input type="text" inputmode="${c ? 'decimal' : 'numeric'}" value="${esc(vals[id].val)}" placeholder="${c ? '0,00' : '0'}" data-input="eg-val" data-id="${esc(id)}" aria-label="${c ? 'Betrag' : 'Punkte'} ${esc(nameOf(id))}"></div>`).join('')}
      <div id="egStatus"></div>
      <div class="row" style="margin-top:12px">
        <button type="button" class="btn danger grow" data-action="eg-del">Löschen</button>
        <button type="button" class="btn primary grow" data-action="eg-save">Speichern</button></div>`;
    status();
  };
  openSheet(`Spiel ${i + 1}`, '');
  sheetHandlers = {
    'eg-sign': el => { vals[el.dataset.id].sign *= -1; draw(); },
    'eg-val': el => { vals[el.dataset.id].val = cleanVal(el.value, s); if (el.value !== vals[el.dataset.id].val) el.value = vals[el.dataset.id].val; status(); },
    'eg-save': () => {
      const r = read();
      if (r.error) { status(); return; }
      commit(st => {
        const gg = st.current.games[i];
        const changed = Object.keys(r.pts).some(id => r.pts[id] !== gg.pts[id]);
        gg.pts = r.pts;
        if (changed) { delete gg.quick; delete gg.tarif; gg.edited = true; }
        if (gg.check?.app) gg.check.match = Object.keys(gg.check.app).every(id => (gg.pts[id] || 0) === gg.check.app[id]);
      });
      closeSheet();
      toast(`Spiel ${i + 1} geändert`);
    },
    'eg-del': async () => {
      if (!(await ask({ title: `Spiel ${i + 1} löschen?`, text: 'Die Punkte werden aus der Abrechnung entfernt.', ok: 'Löschen', danger: true }))) return;
      const removed = s.games[i];
      commit(st => { st.current.games.splice(i, 1); });
      closeSheet();
      toast(`Spiel ${i + 1} gelöscht`, { undo: () => commit(st => { st.current?.games.splice(i, 0, removed); }) });
    },
  };
  draw();
}

/* ---------- Einstellungen & Sicherung ---------- */

function openSettings() {
  openSheet('Einstellungen', `
    <label class="field">Standard-Wert pro Punkt (für neue Spieltage)
      <input type="text" inputmode="decimal" data-input="set-tarif" value="${centsToInput(state.settings.tarif)}"></label>
    <h3>Tarif</h3>
    <button type="button" class="btn block" data-action="open-tarif">Spiele, Faktoren &amp; Prämien bearbeiten</button>
    <h3>Darstellung</h3>
    <div class="seg" role="group" aria-label="Darstellung">
      ${[['light', 'Hell'], ['dark', 'Dunkel'], ['auto', 'Wie Handy']].map(([v, l]) => `<button type="button" data-action="set-theme" data-v="${v}" aria-pressed="${(state.settings.theme || 'light') === v}">${l}</button>`).join('')}
    </div>
    <label class="row" style="margin-top:14px;justify-content:space-between"><span>Bildschirm während des Spieltags wach halten</span>
      <input type="checkbox" data-input="set-wake" ${state.settings.wakeLock ? 'checked' : ''} style="width:24px;height:24px"></label>

    <h3>Sicherung</h3>
    <p class="hint" style="margin-top:0">${saveOk ? '✓ Alles wird bei jeder Eingabe automatisch auf diesem Gerät gespeichert.' : '⚠ Automatisches Speichern funktioniert hier nicht (privater Modus?).'}
      Eine Sicherungsdatei schützt zusätzlich, falls das Handy kaputtgeht oder die Browserdaten gelöscht werden. Mit ihr lässt sich alles auch auf ein anderes Gerät übertragen.</p>
    <div class="stack">
      <button type="button" class="btn primary block" data-action="backup-download">💾 Sicherung herunterladen</button>
      <button type="button" class="btn block" data-action="backup-share">📤 Sicherung teilen / kopieren</button>
      <button type="button" class="btn block" data-action="open-file">📂 Sicherung oder Spieltag-Datei laden</button>
      <button type="button" class="btn block" data-action="backup-paste">Sicherung als Text einfügen</button>
    </div>
    <h3>Gefahrenzone</h3>
    <button type="button" class="btn danger block" data-action="wipe">Alle Daten löschen</button>
    <p class="hint">Version ${VERSION} · Daten bleiben auf diesem Gerät, es wird nichts ins Internet gesendet.</p>`, { onClose: render });
}

/** Wie oft kam der Tarif-Rechner auf dasselbe wie die Runde? Mit Liste der Abweichungen. */
function tarifTestSummary() {
  const all = [...(sess() ? [sess()] : []), ...state.archive].flatMap(s => s.games.filter(g => g.check).map(g => ({ g, s })));
  if (!all.length) return '<div class="status todo" style="margin-top:0">Tarif-Test: noch keine Spiele nachgerechnet.</div>';
  const ok = all.filter(x => x.g.check.match).length;
  const bad = all.filter(x => !x.g.check.match);
  return `<div class="status ${bad.length ? 'bad' : 'ok'}" style="margin-top:0">Tarif-Test: ${ok} von ${all.length} nachgerechneten Spielen stimmten überein${bad.length ? '' : ' ✓'}</div>
    ${bad.length ? `<details class="dev"><summary>${bad.length} Abweichung${bad.length === 1 ? '' : 'en'} ansehen</summary>${bad.slice(0, 30).map(({ g, s }) => {
      const t = g.check.info;
      const ids = Object.keys(g.check.app);
      return `<div class="dev-item"><b>${fmtDate(s.startedAt)}</b> · ${esc(t.typeName)}${t.diff ? ` um ${t.diff}` : ''}${t.kontra ? ` · ${kontraName(t.kontra)}` : ''}${t.bonuses.length ? ' · ' + t.bonuses.map(b => esc(b.name)).join(', ') : ''}
        <br><span class="muted">${ids.map(id => `${esc(nameOf(id, s))}: ihr ${eur(g.pts[id] ?? 0, { sign: true })} / App ${eur(g.check.app[id], { sign: true })}`).join(' · ')}</span></div>`;
    }).join('')}</details>` : ''}`;
}

/** Tarif-Editor: alles, was die Tarif-Eingabe rechnet, ist hier sichtbar und änderbar. */
function openTarifEditor() {
  const t = state.tarif;
  const num = (v, ok) => (ok ? '' : 'style="border-color:var(--neg)"');
  const draw = () => {
    $('#sheetBody').innerHTML = `
      ${tarifTestSummary()}
      <p class="muted">Der Tarif rechnet nur zur Kontrolle mit (🧮 beim Eintragen). Gespeicherte Spiele ändern sich dadurch nicht.</p>
      <h3>Spiele</h3>
      ${t.games.map((g, i) => `<div class="tarif-row">
        <input type="text" value="${esc(g.name)}" data-input="tg-name" data-i="${i}" aria-label="Name" maxlength="20">
        <select data-input="tg-kind" data-i="${i}" aria-label="Art"><option value="points" ${g.kind === 'points' ? 'selected' : ''}>Punkte ×</option><option value="fixed" ${g.kind === 'fixed' ? 'selected' : ''}>Fix €</option></select>
        <input type="text" inputmode="decimal" value="${g.kind === 'fixed' ? centsToInput(g.cents) : g.factor}" data-input="tg-val" data-i="${i}" aria-label="${g.kind === 'fixed' ? 'Betrag in Euro' : 'Faktor'}">
        <button type="button" class="btn small ghost" data-action="tg-del" data-i="${i}" aria-label="${esc(g.name)} löschen">✕</button>
        <label class="tarif-alone"><input type="checkbox" data-input="tg-alone" data-i="${i}" ${g.alone ? 'checked' : ''}> meist allein gespielt</label>
        <label class="tarif-alone"><input type="checkbox" data-input="tg-double" data-i="${i}" ${g.doubleBonus ? 'checked' : ''}> Prämien zählen doppelt</label>
        <label class="tarif-alone">Alle Stiche (€, leer = gibt es nicht) <input type="text" inputmode="decimal" style="width:90px;margin-left:auto" value="${g.valatCents ? centsToInput(g.valatCents) : ''}" data-input="tg-valat" data-i="${i}" aria-label="Betrag für alle Stiche"></label>
      </div>`).join('')}
      <button type="button" class="btn small" data-action="tg-add">+ Spiel</button>
      <p class="hint">„Punkte ×“: Punkte über bzw. unter 35 × Faktor = Cent, gerundet. „Fix“: fester Betrag. Jedes Kontra verdoppelt.</p>
      <h3>Prämien</h3>
      ${t.bonuses.map((b, i) => `<div class="tarif-row bonus">
        <input type="text" value="${esc(b.name)}" data-input="tb-name" data-i="${i}" aria-label="Name" maxlength="20">
        <input type="text" inputmode="decimal" value="${centsToInput(b.cents)}" data-input="tb-val" data-i="${i}" aria-label="Betrag in Euro">
        <button type="button" class="btn small ghost" data-action="tb-del" data-i="${i}" aria-label="${esc(b.name)} löschen">✕</button>
        <label class="tarif-alone"><input type="checkbox" data-input="tb-silent" data-i="${i}" ${b.silentHalf ? 'checked' : ''}> zählt auch still (halb)</label>
      </div>`).join('')}
      <button type="button" class="btn small" data-action="tb-add">+ Prämie</button>
      <p class="hint">Ohne Häkchen zählt die Prämie nur, wenn sie angesagt wurde.</p>
      <h3>Rundung</h3>
      <div class="seg" role="group" aria-label="Runden auf">${[[1, '1 Cent'], [5, '5 Cent'], [10, '10 Cent']].map(([v, l]) => `<button type="button" data-action="t-round" data-v="${v}" aria-pressed="${t.roundTo === v}">${l}</button>`).join('')}</div>
      <label class="field" style="margin-top:10px">Mindestbetrag je Spiel in Euro (0 = keiner)
        <input type="text" inputmode="decimal" value="${centsToInput(t.minCents)}" data-input="t-min"></label>
      <p class="hint">Beispiel: Besserer um 5 → 5 × 3 = 15 Cent → gerundet ${eur(C.gameAmount({ kind: 'points', factor: 3 }, { diff: 5 }, t))}. Ab der Hälfte wird aufgerundet.</p>
      <button type="button" class="btn danger block" style="margin-top:16px" data-action="t-reset">Auf Standard-Tarif zurücksetzen</button>`;
  };
  openSheet('Tarif', '', { onClose: render });
  const intOk = v => /^\d{1,3}$/.test(v) && Number(v) > 0;
  sheetHandlers = {
    'tg-name': el => { const v = el.value.trim(); if (v) { t.games[el.dataset.i].name = v.slice(0, 20); persist(); } },
    'tg-kind': el => {
      const g = t.games[el.dataset.i];
      g.kind = el.value;
      if (g.kind === 'fixed' && !Number.isInteger(g.cents)) g.cents = 30;
      if (g.kind === 'points' && !Number.isInteger(g.factor)) g.factor = 3;
      persist(); draw();
    },
    'tg-val': el => {
      const g = t.games[el.dataset.i];
      if (g.kind === 'fixed') { const c = C.parseEuroToCents(el.value); const ok = c !== null && c > 0; el.style.borderColor = ok ? '' : 'var(--neg)'; if (ok) { g.cents = c; persist(); } }
      else { const ok = intOk(el.value.trim()); el.style.borderColor = ok ? '' : 'var(--neg)'; if (ok) { g.factor = Number(el.value.trim()); persist(); } }
    },
    'tg-alone': el => { t.games[el.dataset.i].alone = el.checked; persist(); },
    'tg-double': el => { t.games[el.dataset.i].doubleBonus = el.checked; persist(); },
    'tg-valat': el => {
      const v = el.value.trim();
      const c = v === '' ? 0 : C.parseEuroToCents(v);
      const ok = c !== null && c >= 0; el.style.borderColor = ok ? '' : 'var(--neg)';
      if (ok) { if (c) t.games[el.dataset.i].valatCents = c; else delete t.games[el.dataset.i].valatCents; persist(); }
    },
    'tg-del': async el => {
      const g = t.games[el.dataset.i];
      if (!(await ask({ title: `„${g.name}“ löschen?`, ok: 'Löschen', danger: true }))) return;
      t.games.splice(Number(el.dataset.i), 1); persist(); draw();
    },
    'tg-add': () => { t.games.push({ id: S.uid(), name: 'Neues Spiel', kind: 'points', factor: 3, alone: true }); persist(); draw(); },
    'tb-name': el => { const v = el.value.trim(); if (v) { t.bonuses[el.dataset.i].name = v.slice(0, 20); persist(); } },
    'tb-val': el => { const c = C.parseEuroToCents(el.value); const ok = c !== null && c > 0; el.style.borderColor = ok ? '' : 'var(--neg)'; if (ok) { t.bonuses[el.dataset.i].cents = c; persist(); } },
    'tb-silent': el => { t.bonuses[el.dataset.i].silentHalf = el.checked; persist(); },
    'tb-del': async el => {
      const b = t.bonuses[el.dataset.i];
      if (!(await ask({ title: `„${b.name}“ löschen?`, ok: 'Löschen', danger: true }))) return;
      t.bonuses.splice(Number(el.dataset.i), 1); persist(); draw();
    },
    'tb-add': () => { t.bonuses.push({ id: S.uid(), name: 'Neue Prämie', cents: 10, silentHalf: false }); persist(); draw(); },
    't-round': el => { t.roundTo = Number(el.dataset.v); persist(); draw(); },
    't-min': el => { const c = el.value.trim() === '' ? 0 : C.parseEuroToCents(el.value); const ok = c !== null && c >= 0; el.style.borderColor = ok ? '' : 'var(--neg)'; if (ok) { t.minCents = c; persist(); } },
    't-reset': async () => {
      if (!(await ask({ title: 'Standard-Tarif wiederherstellen?', text: 'Eigene Änderungen am Tarif gehen verloren. Gespeicherte Spiele bleiben unverändert.', ok: 'Zurücksetzen', danger: true }))) return;
      state.tarif = C.defaultTarif(); persist(); openTarifEditor();
    },
  };
  draw();
}

function backupName() {
  const d = new Date(), p = x => String(x).padStart(2, '0');
  return `tarok-sicherung_${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}.json`;
}

function downloadBackup() {
  try {
    const blob = new Blob([S.toBackup(state)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = backupName();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast('Sicherung heruntergeladen');
  } catch (e) {
    toast('Herunterladen nicht möglich – bitte „teilen / kopieren“ verwenden');
  }
}

async function shareBackup() {
  const text = S.toBackup(state);
  try {
    const file = new File([text], backupName(), { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Tarok-Sicherung' }); return; }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  shareText(text, 'Tarok-Sicherung');
}

async function importBackup(text) {
  let next;
  try { next = S.fromBackup(text); } catch (e) { toast('Das ist keine gültige Tarok-Sicherung'); return; }
  const games = next.current?.games.length ?? 0;
  const ok = await ask({ title: 'Sicherung laden?', text: `Enthält ${next.players.length} Spieler, ${next.archive.length} archivierte Spieltage${next.current ? ` und einen laufenden Spieltag mit ${games} Spielen` : ''}. Die aktuellen Daten auf diesem Gerät werden ersetzt.`, ok: 'Laden & ersetzen', danger: true });
  if (!ok) return;
  const before = state;
  state = next; ui.setup = null; resetEntry(); persist(); closeSheet(); render();
  toast('Sicherung geladen', { undo: () => { state = before; persist(); render(); } });
}

function fileStamp(iso) {
  const d = new Date(iso), p = x => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Spieltag als Datei teilen (z. B. per WhatsApp), damit ein anderes Handy weiterschreiben kann. */
async function shareSessionFile(s, running) {
  const text = S.toSessionFile(state, s);
  const name = `tarok-spieltag_${fileStamp(s.startedAt)}${running ? `_nach-spiel-${s.games.length}` : ''}.json`;
  const msg = running
    ? `Tarok-Spieltag (${s.games.length} Spiele): Datei in der Tarok-App öffnen und weiterschreiben.`
    : `Tarok-Spieltag ${fmtDate(s.startedAt)}: Datei in der Tarok-App öffnen, dann ist er im Archiv.`;
  try {
    const file = new File([text], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Tarok-Spieltag', text: msg });
      if (running) toast('Ab jetzt nur noch auf dem anderen Handy weiterschreiben', { ms: 7000 });
      return;
    }
  } catch (e) { if (e && e.name === 'AbortError') return; }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast('Datei gespeichert – jetzt z. B. per WhatsApp verschicken', { ms: 7000 });
  } catch (e) {
    shareText(text, 'Tarok-Spieltag');
  }
}

async function importAny(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { toast('Datei konnte nicht gelesen werden'); return; }
  if (S.isSessionFile(d)) return importSessionFile(d);
  return importBackup(text);
}

async function importSessionFile(d) {
  let r;
  try { r = S.mergeSessionFile(state, d); } catch (e) { toast('Das ist keine gültige Spieltag-Datei'); return; }
  const s = d.session;
  const sameRunning = sess() && sess().id === s.id;
  let text;
  if (r.mode === 'archive') text = `Abgeschlossener Spieltag vom ${fmtDate(s.startedAt)} mit ${s.games.length} Spielen kommt ins Archiv.${r.replacedCurrent ? ' Der gleiche, hier noch laufende Spieltag wird dadurch ersetzt.' : ''}`;
  else if (sameRunning) text = `Neuerer Stand desselben Spieltags: ${s.games.length} Spiele (hier bisher ${sess().games.length}). Der Stand auf diesem Handy wird ersetzt.`;
  else text = `Laufender Spieltag vom ${fmtDate(s.startedAt)} mit ${s.games.length} Spielen. Hier geht es dann weiter.${sess() ? ` Achtung: Der Spieltag, der hier gerade läuft (${sess().games.length} Spiele), wird ersetzt – vorher ggf. abschließen.` : ''}`;
  if (r.newPlayers.length) text += ` Neu angelegt: ${r.newPlayers.join(', ')}.`;
  const ok = await ask({ title: r.mode === 'archive' ? 'Ins Archiv übernehmen?' : 'Spieltag übernehmen?', text, ok: 'Übernehmen', danger: r.replacedCurrent && !sameRunning && r.mode === 'current' });
  if (!ok) return;
  const before = state;
  state = r.state; ui.setup = null; resetEntry(); persist(); closeSheet();
  ui.tab = r.mode === 'archive' ? 'archiv' : 'spiel';
  render();
  toast(r.mode === 'archive' ? 'Spieltag im Archiv' : 'Spieltag übernommen – weiterschreiben!', { undo: () => { state = before; persist(); render(); } });
}

/* ====================== Aktionen ====================== */

const actions = {
  noop() {},
  /* Setup */
  'setup-add': el => { ui.setup.seats.length < C.MAX_TABLE ? ui.setup.seats.push(el.dataset.id) : toast('Höchstens 6 Spieler am Tisch'); render(); },
  'setup-remove': el => { ui.setup.seats = ui.setup.seats.filter(id => id !== el.dataset.id); render(); },
  'setup-move': el => {
    const a = ui.setup.seats, i = a.indexOf(el.dataset.id);
    if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]];
    render();
  },
  'setup-unit': el => { ui.setup.unit = el.dataset.v; render(); },
  'setup-dealer': el => { ui.setup.dealer = el.dataset.id; render(); },
  'setup-shuffle': () => {
    const a = ui.setup.seats;
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    render(); toast('Sitzordnung ausgelost');
  },
  'setup-random-dealer': () => {
    const a = ui.setup.seats;
    ui.setup.dealer = a[Math.floor(Math.random() * a.length)];
    render(); toast(`${nameOf(ui.setup.dealer)} gibt zuerst`);
  },
  'setup-start': () => {
    const su = ui.setup;
    const cents = su.unit === 'cents';
    const perPoint = cents ? 1 : C.parseEuroToCents(su.tarif);
    if (!(perPoint > 0)) { toast('Bitte einen gültigen Wert pro Punkt eingeben, z. B. 0,10'); return; }
    if (su.seats.length < C.MIN_TABLE || su.seats.length > C.MAX_TABLE) return;
    commit(st => {
      st.current = S.newSession({ seats: su.seats, firstDealer: su.dealer || su.seats[0], tarif: perPoint, unit: su.unit });
      if (!cents) st.settings.tarif = perPoint;
      st.settings.unit = su.unit;
    });
    ui.setup = null; resetEntry();
    toast('Spieltag gestartet – gut Blatt!');
  },
  /* Eingabe */
  'toggle-playing': el => {
    const s = sess();
    const cur = new Set(playingNow(s));
    cur.has(el.dataset.id) ? cur.delete(el.dataset.id) : cur.add(el.dataset.id);
    ui.playing = s.seats.filter(id => cur.has(id));
    render();
  },
  'reset-playing': () => { ui.playing = null; render(); },
  mode: el => { ui.mode = el.dataset.v; render(); },
  'q-declarer': el => { ui.quick.declarer = el.dataset.id; if (ui.quick.partner === el.dataset.id) ui.quick.partner = null; render(); },
  'q-partner': el => { ui.quick.partner = el.dataset.id; render(); },
  'q-step': el => { ui.quick.value = Math.max(1, (ui.quick.value || 0) + Number(el.dataset.d)); render(); },
  'q-val': el => { ui.quick.value = Number(el.dataset.v); render(); },
  'q-won': el => { ui.quick.won = el.dataset.v === 'won'; render(); },
  'calc-toggle': () => { state.settings.calcOpen = !state.settings.calcOpen; persist(); render(); },
  't-apply': () => {
    const s = sess(); const r = entryResult(s);
    if (!r.check?.app) return;
    Object.entries(r.check.app).forEach(([id, v]) => { ui.free[id] = { sign: v > 0 ? 1 : -1, val: v === 0 ? '' : centsToInput(Math.abs(v)) }; });
    render();
  },
  't-type': el => {
    const q = ui.tq, t = tarifType(el.dataset.id);
    q.type = el.dataset.id;
    if (t && t.kind === 'fixed') q.diff = 0;
    if (t && t.alone && q.partner === null) q.partner = 'solo';
    render();
  },
  't-declarer': el => { ui.tq.declarer = el.dataset.id; if (ui.tq.partner === el.dataset.id) ui.tq.partner = null; render(); },
  't-partner': el => { ui.tq.partner = el.dataset.id; render(); },
  't-step': el => { ui.tq.diff = Math.min(C.HALF, Math.max(0, (ui.tq.diff || 0) + Number(el.dataset.d))); render(); },
  't-won': el => { ui.tq.won = el.dataset.v === 'won'; render(); },
  't-kontra': el => { ui.tq.kontra = Number(el.dataset.v); render(); },
  't-valat': () => { ui.tq.valat = !ui.tq.valat; render(); },
  't-bonus-show': () => { ui.tq.showBonus = true; render(); },
  't-bonus-add': el => {
    const d = tarif().bonuses.find(x => x.id === el.dataset.id);
    if (!d) return;
    ui.tq.bonuses.push({ bonusId: d.id, team: 'player', announced: true, kontra: 0, made: null });
    ui.tq.showBonus = false;
    render();
  },
  't-bonus-set': el => {
    const b = ui.tq.bonuses[Number(el.dataset.i)];
    if (!b) return;
    const v = el.dataset.v;
    const k = el.dataset.k;
    b[k] = k === 'team' ? v : k === 'kontra' ? Number(v) : v === 'true';
    if (k === 'announced' && !b.announced) b.kontra = 0;
    render();
  },
  't-bonus-del': el => { ui.tq.bonuses.splice(Number(el.dataset.i), 1); render(); },
  'free-sign': el => { const f = ui.free[el.dataset.id]; f.sign *= -1; render(); },
  'save-game': () => {
    const s = sess();
    const r = entryResult(s);
    if (r.error) { refreshEntryStatus(); toast(r.error); return; }
    const dealer = C.currentDealer(s);
    const prevOverride = s.dealerOverride;
    commit(st => {
      st.current.games.push({ id: S.uid(), at: new Date().toISOString(), dealer, pts: r.pts, ...(r.quick ? { quick: r.quick } : {}), ...(r.check?.info ? { check: { info: r.check.info, app: r.check.app, match: r.check.match } } : {}) });
      delete st.current.dealerOverride;
    });
    const n = s.games.length;
    const removed = s.games[n - 1];
    resetEntry(); render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast(`Spiel ${n} gespeichert · nächster Geber: ${nameOf(C.currentDealer(sess()))}`, {
      undo: () => commit(st => {
        const g = st.current?.games;
        if (!g || g[g.length - 1] !== removed) return;
        g.pop();
        if (prevOverride) st.current.dealerOverride = prevOverride;
      }),
    });
  },
  'edit-game': el => openEditGame(Number(el.dataset.i)),
  'open-table': () => openTable(),
  'open-heben': () => openHeben(),
  'heben-row': async el => {
    const i = Number(el.dataset.i);
    const h = sess().heben[i];
    if (!h || !(await ask({ title: 'Heben löschen?', text: `${nameOf(h.winner)} gewinnt ${eur(h.cents)} von ${nameOf(h.loser)}`, ok: 'Löschen', danger: true }))) return;
    commit(st => st.current.heben.splice(i, 1));
    toast('Heben gelöscht', { undo: () => commit(st => st.current?.heben.splice(i, 0, h)) });
  },
  'del-heben': async el => {
    const i = Number(el.dataset.i);
    const h = sess().heben[i];
    commit(st => st.current.heben.splice(i, 1));
    toast('Heben gelöscht', { undo: () => commit(st => st.current?.heben.splice(i, 0, h)) });
  },
  'edit-tarif': () => {
    const s = sess();
    openSheet('Wert pro Punkt', `<form data-form="tarif"><label class="field">Euro pro Punkt
      <input type="text" inputmode="decimal" name="tarif" value="${centsToInput(s.tarif)}"></label>
      <p class="hint">Gilt für alle Spiele dieses Spieltags.</p>
      <button class="btn primary block" type="submit" style="margin-top:12px">Übernehmen</button></form>`);
  },
  'share-session': () => shareText(summaryText(sess())),
  'close-session': async () => {
    const s = sess();
    if (!(await ask({ title: 'Spieltag abschließen?', text: `${s.games.length} Spiele werden archiviert. Danach kann ein neuer Spieltag beginnen.`, ok: 'Abschließen' }))) return;
    commit(st => {
      const c = st.current;
      c.endedAt = new Date().toISOString();
      c.names = Object.fromEntries(c.order.map(id => [id, nameOf(id, c)]));
      c.catalog = st.catalog.map(d => ({ ...d }));
      delete c.dealerOverride;
      st.archive.unshift(c);
      st.current = null;
    });
    ui.tab = 'archiv'; resetEntry(); render();
    toast('Spieltag archiviert');
  },
  /* Tisch */
  'tbl-dealer': el => { commit(st => { st.current.dealerOverride = el.dataset.id; }); ui.playing = null; openTable(); },
  'tbl-move': el => {
    commit(st => { const a = st.current.seats, i = a.indexOf(el.dataset.id); if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]]; seatsChanged(st.current); });
    openTable();
  },
  'tbl-leave': async el => {
    const s = sess();
    if (s.seats.length <= C.MIN_TABLE) return;
    if (!(await ask({ title: `${nameOf(el.dataset.id)} verlässt den Tisch?`, text: 'Bisherige Ergebnisse bleiben in der Abrechnung.', ok: 'Ja' }))) return;
    commit(st => { st.current.seats = st.current.seats.filter(id => id !== el.dataset.id); seatsChanged(st.current); });
    openTable();
  },
  'tbl-join': el => {
    commit(st => { if (st.current.seats.length < C.MAX_TABLE) st.current.seats.push(el.dataset.id); seatsChanged(st.current); });
    openTable();
  },
  /* Getränke */
  'drink-minus': () => { ui.drinkMinus = !ui.drinkMinus; render(); },
  drink: el => {
    const { id, d } = el.dataset;
    let changed = false;
    commit(st => {
      const m = (st.current.drinks[id] ||= {});
      const cur = m[d] || 0;
      if (ui.drinkMinus) { if (cur > 0) { m[d] = cur - 1; changed = true; } if (!m[d]) delete m[d]; }
      else { m[d] = cur + 1; changed = true; }
    });
    const btn = document.querySelector(`.drink-btn[data-id="${CSS.escape(id)}"][data-d="${CSS.escape(d)}"]`);
    if (btn && changed) btn.classList.add('flash');
    if (navigator.vibrate && changed) try { navigator.vibrate(15); } catch (e) { /* egal */ }
  },
  'edit-catalog': () => openCatalog(),
  'drinks-payer': el => commit(st => { st.current.drinksPaidBy = el.dataset.id || null; }),
  'cat-del': async el => {
    const d = state.catalog.find(x => x.id === el.dataset.id);
    if (!d || !(await ask({ title: `„${d.name}“ löschen?`, ok: 'Löschen', danger: true }))) return;
    state.catalog = state.catalog.filter(x => x.id !== d.id);
    persist(); openCatalog();
  },
  /* Archiv */
  'open-archived': el => openArchived(el.dataset.id),
  'share-archived': el => { const s = state.archive.find(x => x.id === el.dataset.id); if (s) shareText(summaryText(s)); },
  'reopen-archived': async el => {
    if (sess()) return;
    if (!(await ask({ title: 'Spieltag wieder öffnen?', text: 'Er wird aus dem Archiv genommen und läuft weiter.', ok: 'Öffnen' }))) return;
    commit(st => {
      const i = st.archive.findIndex(x => x.id === el.dataset.id);
      const [s] = st.archive.splice(i, 1);
      s.endedAt = null;
      // Spieler, die inzwischen gelöscht wurden, wieder anlegen, damit Namen erhalten bleiben
      s.order.forEach(id => { if (!st.players.some(p => p.id === id)) st.players.push({ id, name: s.names?.[id] || 'Spieler', createdAt: new Date().toISOString() }); });
      s.seats = s.seats.filter(id => st.players.some(p => p.id === id));
      st.current = s;
    });
    closeSheet(); ui.tab = 'spiel'; resetEntry(); render();
  },
  'del-archived': async el => {
    const i = state.archive.findIndex(x => x.id === el.dataset.id);
    if (i < 0) return;
    const s = state.archive[i];
    if (!(await ask({ title: 'Spieltag löschen?', text: `${fmtDate(s.startedAt)} mit ${s.games.length} Spielen wird endgültig gelöscht und zählt nicht mehr in die Statistik.`, ok: 'Löschen', danger: true }))) return;
    commit(st => st.archive.splice(i, 1));
    closeSheet();
    toast('Spieltag gelöscht', { undo: () => commit(st => st.archive.splice(i, 0, s)) });
  },
  /* Spieler */
  'open-player': el => openPlayer(el.dataset.id),
  'del-player': async el => {
    const p = player(el.dataset.id);
    if (!p || sess()?.order.includes(p.id)) return;
    if (!(await ask({ title: `${p.name} löschen?`, text: 'Archivierte Spieltage bleiben unverändert.', ok: 'Löschen', danger: true }))) return;
    // Namen in archivierten Spieltagen sichern
    commit(st => {
      st.archive.forEach(s => { if (s.order.includes(p.id)) (s.names ||= {})[p.id] = p.name; });
      st.players = st.players.filter(x => x.id !== p.id);
    });
    closeSheet();
    toast(`${p.name} gelöscht`, { undo: () => commit(st => st.players.push(p)) });
  },
  /* Einstellungen */
  'open-tarif': () => openTarifEditor(),
  'set-theme': el => {
    state.settings.theme = el.dataset.v; persist(); applyTheme();
    document.querySelectorAll('[data-action="set-theme"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === el.dataset.v)));
  },
  'backup-download': downloadBackup,
  'backup-share': shareBackup,
  'open-file': () => $('#fileIn').click(),
  'handover': () => shareSessionFile(sess(), true),
  'send-archived': el => { const s = state.archive.find(x => x.id === el.dataset.id); if (s) shareSessionFile(s, false); },
  'backup-paste': () => {
    openSheet('Sicherung einfügen', `<form data-form="backup-paste"><textarea name="text" placeholder="Inhalt der Sicherungsdatei hier einfügen"></textarea>
      <button class="btn primary block" type="submit" style="margin-top:10px">Laden</button></form>`);
  },
  wipe: async () => {
    if (!(await ask({ title: 'Wirklich alle Daten löschen?', text: 'Spieler, Archiv, laufender Spieltag und Getränkekarte werden gelöscht. Tipp: vorher eine Sicherung herunterladen.', ok: 'Alles löschen', danger: true }))) return;
    const before = state;
    state = S.emptyState(); ui.setup = null; resetEntry(); persist(); closeSheet(); render();
    toast('Alle Daten gelöscht', { undo: () => { state = before; persist(); render(); }, ms: 8000 });
  },
};

const inputs = {
  'q-value': el => {
    const v = el.value.replace(/[^\d]/g, '');
    if (v !== el.value) el.value = v;
    ui.quick.value = v === '' ? 0 : Number(v);
    document.querySelectorAll('[data-action="q-val"]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.v) === ui.quick.value)));
    refreshEntryStatus();
  },
  't-diff': el => {
    const v = el.value.replace(/[^\d]/g, '').slice(0, 2);
    if (v !== el.value) el.value = v;
    ui.tq.diff = v === '' ? 0 : Number(v);
    refreshEntryStatus();
  },
  'free-val': el => {
    const v = cleanVal(el.value, sess());
    if (v !== el.value) el.value = v;
    ui.free[el.dataset.id].val = v;
    refreshEntryStatus();
  },
  'setup-tarif': el => { ui.setup.tarif = el.value; },
  'cat-name': el => {
    const d = state.catalog.find(x => x.id === el.dataset.id);
    if (d && el.value.trim()) { d.name = el.value.trim().slice(0, 24); persist(); }
  },
  'cat-price': el => {
    const d = state.catalog.find(x => x.id === el.dataset.id);
    const c = el.value.trim() === '' ? 0 : C.parseEuroToCents(el.value);
    el.style.borderColor = c === null || c < 0 ? 'var(--neg)' : '';
    if (d && c !== null && c >= 0) { d.price = c; persist(); }
  },
  'set-tarif': el => {
    const c = C.parseEuroToCents(el.value);
    el.style.borderColor = c > 0 ? '' : 'var(--neg)';
    if (c > 0) { state.settings.tarif = c; persist(); }
  },
  'set-wake': el => { state.settings.wakeLock = el.checked; persist(); updateWakeLock(); },
};

const forms = {
  'setup-new': f => {
    const id = addPlayer(f.name.value);
    if (!id) return;
    if (!ui.setup.seats.includes(id)) {
      if (ui.setup.seats.length < C.MAX_TABLE) ui.setup.seats.push(id); else toast('Höchstens 6 Spieler am Tisch');
    }
    persist(); render();
    $('[data-form="setup-new"] input')?.focus();
  },
  'player-new': f => {
    const before = state.players.length;
    addPlayer(f.name.value);
    if (state.players.length > before) { persist(); render(); toast('Spieler angelegt'); $('[data-form="player-new"] input')?.focus(); }
  },
  'player-rename': f => {
    const n = f.name.value.trim().replace(/\s+/g, ' ').slice(0, 30);
    const p = player(f.dataset.id);
    if (!p || !n) return;
    if (state.players.some(x => x.id !== p.id && x.name.toLowerCase() === n.toLowerCase())) { toast(`„${n}“ gibt es schon`); return; }
    p.name = n; persist(); closeSheet(); toast('Name geändert');
  },
  'tbl-new': f => {
    const id = addPlayer(f.name.value);
    if (!id) return;
    commit(st => { if (!st.current.seats.includes(id) && st.current.seats.length < C.MAX_TABLE) st.current.seats.push(id); seatsChanged(st.current); });
    openTable();
  },
  'cat-add': f => {
    const name = f.name.value.trim().slice(0, 24);
    const price = f.price.value.trim() === '' ? 0 : C.parseEuroToCents(f.price.value);
    if (!name) return;
    if (price === null || price < 0) { toast('Ungültiger Preis'); return; }
    state.catalog.push({ id: S.uid(), name, price });
    persist(); openCatalog();
    $('[data-form="cat-add"] input')?.focus();
  },
  tarif: f => {
    const c = C.parseEuroToCents(f.tarif.value);
    if (!(c > 0)) { toast('Bitte einen gültigen Betrag eingeben'); return; }
    commit(st => { st.current.tarif = c; });
    closeSheet();
  },
  'backup-paste': f => importAny(f.text.value),
};

/* ====================== Ereignisse ====================== */

document.addEventListener('click', e => {
  const tab = e.target.closest('.tabbar button');
  if (tab) { ui.tab = tab.dataset.tab; render(); window.scrollTo(0, 0); return; }
  if (e.target.closest('[data-close]') || e.target === $('#sheet')) { closeSheet(); return; }
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const a = el.dataset.action;
  const inSheet = el.closest('#sheet');
  if (inSheet && sheetHandlers[a]) { sheetHandlers[a](el, e); return; }
  if (actions[a]) actions[a](el, e);
});

document.addEventListener('input', e => {
  const el = e.target.closest('[data-input]');
  if (!el) return;
  const k = el.dataset.input;
  if (el.closest('#sheet') && sheetHandlers[k]) { sheetHandlers[k](el, e); return; }
  if (inputs[k]) inputs[k](el, e);
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.id === 'fileIn' && el.files[0]) {
    const r = new FileReader();
    r.onload = () => importAny(String(r.result));
    r.readAsText(el.files[0]);
    el.value = '';
  }
});
document.addEventListener('submit', e => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  forms[f.dataset.form]?.(f);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetOpen()) closeSheet(); });
$('#settingsBtn').addEventListener('click', openSettings);

/* ====================== Bildschirm wach halten ====================== */

let wakeLock = null;
async function updateWakeLock() {
  const want = !!(state.settings.wakeLock && sess() && document.visibilityState === 'visible');
  try {
    if (want && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!want && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) { wakeLock = null; }
}
document.addEventListener('visibilitychange', updateWakeLock);

/* ====================== Start ====================== */

try { navigator.storage?.persist?.(); } catch (e) { /* optional */ }
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* z. B. in eingebetteten Ansichten nicht erlaubt */ });
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
persist();
render();
if (loaded.migrated) toast('Daten aus der alten Version übernommen ✓', { ms: 6000 });

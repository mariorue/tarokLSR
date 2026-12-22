/**
 * Datenhaltung: ein versionierter Zustand in localStorage, plus Migration der ersten Version.
 */
import { parseEuroToCents, defaultTarif } from './calc.js';

export const KEY = 'tarok-app-v2';
const OLD_KEY = 'tarok-abrechnung-v1';
export const SCHEMA = 2;

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function emptyState() {
  return {
    schema: SCHEMA,
    players: [],          // Stammspieler: {id, name, createdAt}
    catalog: [            // Getränkekarte: {id, name, price (Cent)}
      { id: uid(), name: 'Bier', price: 0 },
      { id: uid(), name: 'Wein', price: 0 },
      { id: uid(), name: 'Alkoholfrei', price: 0 },
    ],
    settings: { tarif: 10, wakeLock: true, theme: 'light', unit: 'cents' },
    tarif: defaultTarif(), // Spielarten, Faktoren, Prämien
    current: null,        // laufender Spieltag
    archive: [],          // abgeschlossene Spieltage (neueste zuerst)
  };
}

/**
 * Spieltag:
 * { id, startedAt, endedAt, tarif (Cent/Punkt), order[] (alle, die dabei waren, in Geber-Reihenfolge),
 *   seats[] (aktuell am Tisch), firstDealer, games[{id, at, dealer, pts{id:int}, quick?}],
 *   heben[{id, at, afterGame, winner, loser, cents}], drinks{playerId:{drinkId:n}}, drinksPaidBy,
 *   names{id:name} (Schnappschuss beim Archivieren), catalog (Schnappschuss beim Archivieren) }
 */
export function newSession({ seats, firstDealer, tarif, unit = 'points' }) {
  return {
    id: uid(), startedAt: new Date().toISOString(), endedAt: null, tarif, unit,
    order: [...seats], seats: [...seats], firstDealer,
    games: [], heben: [], drinks: {}, drinksPaidBy: null,
  };
}

/** Fehlende Felder älterer 2.x-Stände ergänzen. */
export function upgrade(s) {
  if (!s.tarif || !Array.isArray(s.tarif.games) || !Array.isArray(s.tarif.bonuses)) s.tarif = defaultTarif();
  // Neue Standard-Werte (z. B. „alle Stiche“, neue Prämien) einmalig ergänzen, ohne eigene Änderungen zu überschreiben
  if ((s.tarif.version || 1) < 2) {
    const def = defaultTarif();
    s.tarif.games.forEach(g => {
      const d = def.games.find(x => x.id === g.id);
      if (d && g.valatCents === undefined && d.valatCents) g.valatCents = d.valatCents;
      if (d && g.doubleBonus === undefined && d.doubleBonus) g.doubleBonus = true;
    });
    def.bonuses.forEach(d => { if (!s.tarif.bonuses.some(b => b.id === d.id)) s.tarif.bonuses.push(d); });
    s.tarif.version = 2;
  }
  s.settings = { tarif: 10, wakeLock: true, theme: 'light', unit: 'cents', ...s.settings };
  return s;
}

function isValidState(s) {
  return s && s.schema === SCHEMA && Array.isArray(s.players) && Array.isArray(s.archive) && Array.isArray(s.catalog);
}

/** Erste Version (eine HTML-Datei, 6 feste Namen) in einen laufenden Spieltag umwandeln. */
export function migrateV1(old) {
  const st = emptyState();
  const ids = old.names.map(() => uid());
  const now = new Date().toISOString();
  st.players = old.names.map((name, i) => ({ id: ids[i], name: String(name || `Spieler ${i + 1}`), createdAt: now }));
  const tarif = parseEuroToCents(old.tarif);
  st.settings.tarif = tarif && tarif > 0 ? tarif : 10;
  const strich = { id: uid(), name: 'Getränk', price: 0 };
  st.catalog.unshift(strich);
  const s = newSession({ seats: ids, firstDealer: ids[0], tarif: st.settings.tarif });
  s.startedAt = now;
  s.games = (old.games || []).map(row => {
    const pts = {};
    row.forEach((v, i) => { if (v !== null && v !== undefined) pts[ids[i]] = Math.round(Number(v)); });
    return { id: uid(), at: now, dealer: null, pts, migrated: true };
  });
  s.heben = (old.heben || []).map(h => ({ id: uid(), at: now, afterGame: h.g || 0, winner: ids[h.w], loser: ids[h.l], cents: Math.round(Number(h.amt) * 100) }));
  (old.drinks || []).forEach((n, i) => { if (n > 0) s.drinks[ids[i]] = { [strich.id]: n }; });
  const hasData = s.games.length || s.heben.length || Object.keys(s.drinks).length;
  st.current = hasData ? s : null;
  return st;
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (isValidState(s)) return { state: upgrade(s), migrated: false };
    }
    const oldRaw = localStorage.getItem(OLD_KEY);
    if (oldRaw) {
      const old = JSON.parse(oldRaw);
      if (old && Array.isArray(old.names)) return { state: migrateV1(old), migrated: true };
    }
  } catch (e) { /* defekter Speicher → neu beginnen */ }
  return { state: emptyState(), migrated: false };
}

/** @returns {boolean} ob gespeichert werden konnte */
export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

export function toBackup(state) {
  return JSON.stringify({ app: 'tarok', schema: SCHEMA, exportedAt: new Date().toISOString(), state }, null, 1);
}

/** Sicherung einlesen (neues Format oder Sicherung der ersten Version). Wirft bei ungültiger Datei. */
export function fromBackup(text) {
  const d = JSON.parse(text);
  if (d && d.app === 'tarok' && isValidState(d.state)) return upgrade(d.state);
  if (d && d.app === 'tarok-abrechnung' && d.state && Array.isArray(d.state.names)) return migrateV1(d.state);
  if (d && Array.isArray(d.names) && Array.isArray(d.games)) return migrateV1(d);
  throw new Error('Keine gültige Tarok-Sicherung');
}

/* ---------- Spieltag-Datei (Übergabe an ein anderes Handy) ---------- */

/** Einen Spieltag samt der nötigen Spieler und Getränke als Datei-Inhalt. */
export function toSessionFile(state, session) {
  const ids = new Set(session.order);
  const players = session.order.map(id => {
    const p = state.players.find(x => x.id === id);
    return { id, name: p?.name ?? session.names?.[id] ?? 'Spieler' };
  });
  const used = new Set(Object.values(session.drinks).flatMap(m => Object.keys(m)));
  const catalog = (session.catalog || state.catalog).filter(d => used.has(d.id) || !session.catalog);
  return JSON.stringify({ app: 'tarok', kind: 'session', schema: SCHEMA, exportedAt: new Date().toISOString(), session, players: players.filter(p => ids.has(p.id)), catalog }, null, 1);
}

export function isSessionFile(d) {
  return d && d.app === 'tarok' && d.kind === 'session' && d.session && Array.isArray(d.session.order) && Array.isArray(d.session.games) && Array.isArray(d.players);
}

const norm = s => String(s).trim().toLowerCase();

/**
 * Spieltag-Datei in den Zustand übernehmen (gibt einen neuen Zustand zurück, der alte bleibt unverändert).
 * Spieler und Getränke werden über ID, sonst über den Namen zugeordnet, sonst neu angelegt.
 * Läuft der Spieltag noch, wird er zum laufenden Spieltag; ist er abgeschlossen, kommt er ins Archiv.
 * @returns {{state, mode: 'current'|'archive', replacedCurrent: boolean, newPlayers: string[]}}
 */
export function mergeSessionFile(prev, data) {
  if (!isSessionFile(data)) throw new Error('Keine gültige Spieltag-Datei');
  const st = JSON.parse(JSON.stringify(prev));
  const s = JSON.parse(JSON.stringify(data.session));
  const pmap = {};
  const newPlayers = [];
  data.players.forEach(fp => {
    let p = st.players.find(x => x.id === fp.id) || st.players.find(x => norm(x.name) === norm(fp.name));
    if (!p) {
      p = { id: st.players.some(x => x.id === fp.id) ? uid() : fp.id, name: String(fp.name).slice(0, 30), createdAt: new Date().toISOString() };
      st.players.push(p);
      newPlayers.push(p.name);
    }
    pmap[fp.id] = p.id;
  });
  const P = id => (id == null ? id : pmap[id] ?? id);
  const dmap = {};
  const fileCatalog = Array.isArray(data.catalog) ? data.catalog : [];
  fileCatalog.forEach(fd => {
    let d = st.catalog.find(x => x.id === fd.id) || st.catalog.find(x => norm(x.name) === norm(fd.name));
    if (!d) { d = { id: fd.id, name: String(fd.name).slice(0, 24), price: Number.isInteger(fd.price) ? fd.price : 0 }; st.catalog.push(d); }
    dmap[fd.id] = d.id;
  });
  const D = id => dmap[id] ?? id;

  s.order = s.order.map(P);
  s.seats = (s.seats || []).map(P);
  s.firstDealer = P(s.firstDealer);
  if (s.dealerOverride) s.dealerOverride = P(s.dealerOverride);
  s.drinksPaidBy = P(s.drinksPaidBy) ?? null;
  s.games.forEach(g => {
    g.dealer = P(g.dealer);
    g.pts = Object.fromEntries(Object.entries(g.pts).map(([id, v]) => [P(id), v]));
    if (g.quick) { g.quick.declarer = P(g.quick.declarer); g.quick.partner = P(g.quick.partner); }
  });
  s.heben.forEach(h => { h.winner = P(h.winner); h.loser = P(h.loser); });
  s.drinks = Object.fromEntries(Object.entries(s.drinks || {}).map(([id, m]) => [P(id), Object.fromEntries(Object.entries(m).map(([k, n]) => [D(k), n]))]));
  if (s.names) s.names = Object.fromEntries(Object.entries(s.names).map(([id, n]) => [P(id), n]));
  if (s.catalog) s.catalog = s.catalog.map(d => ({ ...d, id: D(d.id) }));

  let replacedCurrent = false;
  st.archive = st.archive.filter(a => a.id !== s.id);
  if (s.endedAt) {
    if (st.current && st.current.id === s.id) { st.current = null; replacedCurrent = true; }
    st.archive.push(s);
    st.archive.sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
    return { state: st, mode: 'archive', replacedCurrent, newPlayers };
  }
  replacedCurrent = !!st.current;
  st.current = s;
  return { state: st, mode: 'current', replacedCurrent, newPlayers };
}

/**
 * Datenhaltung: ein versionierter Zustand in localStorage, plus Migration der ersten Version.
 */
import { parseEuroToCents } from './calc.js';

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
    settings: { tarif: 10, wakeLock: true },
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
export function newSession({ seats, firstDealer, tarif }) {
  return {
    id: uid(), startedAt: new Date().toISOString(), endedAt: null, tarif,
    order: [...seats], seats: [...seats], firstDealer,
    games: [], heben: [], drinks: {}, drinksPaidBy: null,
  };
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
      if (isValidState(s)) return { state: s, migrated: false };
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
  if (d && d.app === 'tarok' && isValidState(d.state)) return d.state;
  if (d && d.app === 'tarok-abrechnung' && d.state && Array.isArray(d.state.names)) return migrateV1(d.state);
  if (d && Array.isArray(d.names) && Array.isArray(d.games)) return migrateV1(d);
  throw new Error('Keine gültige Tarok-Sicherung');
}

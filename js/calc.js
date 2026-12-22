/**
 * Reine Rechenlogik der Tarok-Abrechnung – ohne DOM, ohne Speicher.
 * Alle Geldbeträge sind ganze Cent (Integer), damit keine Rundungsfehler entstehen.
 */

export const MIN_TABLE = 4;
export const MAX_TABLE = 6;
export const PLAYERS_PER_GAME = 4;

/* ---------- Zahlen & Geld ---------- */

/** "0,10" | "0.1" | "1" | "1,5 €" → Cent (Integer) oder null bei ungültiger Eingabe. */
export function parseEuroToCents(input) {
  if (input === null || input === undefined) return null;
  const s = String(input).replace(/€/g, '').replace(/\s/g, '').replace(',', '.');
  if (s === '') return null;
  if (!/^-?\d*(\.\d{0,2})?$/.test(s) || s === '-' || s === '.' || s === '-.') return null;
  const neg = s.startsWith('-');
  const [whole, frac = ''] = s.replace('-', '').split('.');
  const cents = Number(whole || '0') * 100 + Number((frac + '00').slice(0, 2));
  return neg ? -cents : cents;
}

/** Ganzzahl-Punkte parsen ("12", "-3", "+5"); sonst null. */
export function parsePoints(input) {
  const s = String(input ?? '').replace(/\s/g, '');
  if (!/^[+-]?\d+$/.test(s)) return null;
  return Number(s);
}

export function formatEuro(cents, { sign = false } = {}) {
  const abs = Math.abs(cents);
  const str = (abs / 100).toLocaleString('de-AT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  if (cents < 0) return '−' + str;
  if (sign && cents > 0) return '+' + str;
  return str;
}

export function formatPoints(p) {
  if (p > 0) return '+' + p;
  if (p < 0) return '−' + Math.abs(p);
  return '0';
}

/* ---------- Tisch & Geber ---------- */

/** Nächster Spieler in Geber-Reihenfolge (zyklisch). */
export function nextInOrder(order, id) {
  if (!order.length) return null;
  const i = order.indexOf(id);
  if (i === -1) return order[0];
  return order[(i + 1) % order.length];
}

/**
 * Wer setzt aus? 4 am Tisch: niemand. 5: der Geber. 6: Geber + nächster Geber.
 * @param {string[]} seats Spieler-IDs in Geber-Reihenfolge
 * @param {string} dealerId
 */
export function sittingOut(seats, dealerId) {
  const n = seats.length;
  if (n <= PLAYERS_PER_GAME || !seats.includes(dealerId)) return [];
  if (n === 5) return [dealerId];
  if (n === 6) return [dealerId, nextInOrder(seats, dealerId)];
  return [];
}

/** Aktueller Geber: nach dem letzten Spiel weiterrücken, sonst der erste Geber. */
export function currentDealer(session) {
  const seats = session.seats;
  if (!seats.length) return null;
  if (session.dealerOverride && seats.includes(session.dealerOverride)) return session.dealerOverride;
  const last = session.games[session.games.length - 1];
  if (!last) return seats.includes(session.firstDealer) ? session.firstDealer : seats[0];
  if (seats.includes(last.dealer)) return nextInOrder(seats, last.dealer);
  // Geber des letzten Spiels hat den Tisch verlassen: ersten noch Anwesenden nach ihm in der Spielreihenfolge nehmen
  const order = session.order || seats;
  let cand = last.dealer;
  for (let k = 0; k < order.length; k++) {
    cand = nextInOrder(order, cand);
    if (seats.includes(cand)) return cand;
  }
  return seats[0];
}

/* ---------- Spiel-Eingabe ---------- */

/**
 * Schnell-Eingabe nach Königrufen-Abrechnung (pagat.com):
 * - mit Partner (2 gegen 2): jeder Verlierer zahlt einem Gewinner den Wert → Gewinner +W, Verlierer −W
 * - allein (1 gegen 3): Spieler bekommt/zahlt von/an jeden Gegner W → ±3W, Gegner ∓W
 * @returns {Record<string, number>} Punkte je Spieler-ID
 */
export function quickPoints({ players, declarer, partner = null, value, won }) {
  if (!players.includes(declarer)) throw new Error('Spieler spielt nicht mit');
  if (partner !== null && (!players.includes(partner) || partner === declarer)) throw new Error('Ungültiger Partner');
  if (!Number.isInteger(value) || value <= 0) throw new Error('Wert muss eine positive ganze Zahl sein');
  const s = won ? 1 : -1;
  const team = partner ? [declarer, partner] : [declarer];
  const opp = players.filter(p => !team.includes(p));
  const pts = {};
  if (partner) {
    if (players.length !== 4) throw new Error('Partnerspiel braucht genau 4 Mitspieler');
    team.forEach(p => { pts[p] = s * value; });
    opp.forEach(p => { pts[p] = -s * value; });
  } else {
    pts[declarer] = s * value * opp.length;
    opp.forEach(p => { pts[p] = -s * value; });
  }
  return pts;
}

export function sumPoints(pts) {
  return Object.values(pts).reduce((a, b) => a + b, 0);
}

/** Prüft ein Spiel: genau 4 Mitspieler, ganze Zahlen, Summe 0. Gibt Fehlertext oder null zurück. */
export function validateGame(pts, { requireFour = true, allowZero = false, cents = false } = {}) {
  const ids = Object.keys(pts);
  if (requireFour && ids.length !== PLAYERS_PER_GAME) return `Es müssen genau ${PLAYERS_PER_GAME} Spieler mitspielen (jetzt ${ids.length}).`;
  if (ids.some(id => !Number.isInteger(pts[id]))) return cents ? 'Ungültiger Betrag.' : 'Nur ganze Punkte sind erlaubt.';
  if (!allowZero && ids.every(id => pts[id] === 0)) return cents ? 'Bitte Beträge eintragen.' : 'Bitte Punkte eintragen.';
  const s = sumPoints(pts);
  if (s !== 0) return `Die Summe ist ${cents ? formatEuro(s, { sign: true }) : formatPoints(s)} statt 0.`;
  return null;
}

/* ---------- Abrechnung ---------- */

/** Punkte je Spieler über alle Spiele. */
export function pointTotals(session) {
  const t = {};
  session.order.forEach(id => { t[id] = 0; });
  session.games.forEach(g => Object.entries(g.pts).forEach(([id, p]) => { t[id] = (t[id] || 0) + p; }));
  return t;
}

export function drinkCostOf(session, playerId, catalog) {
  const counts = session.drinks[playerId] || {};
  return Object.entries(counts).reduce((sum, [drinkId, n]) => {
    const d = catalog.find(x => x.id === drinkId);
    return sum + (d ? d.price * n : 0);
  }, 0);
}

export function drinkCountOf(session, playerId) {
  return Object.values(session.drinks[playerId] || {}).reduce((a, b) => a + b, 0);
}

/**
 * Bilanz je Spieler in Cent, aufgeteilt nach Quelle.
 * Getränke fließen nur ein, wenn session.drinksPaidBy gesetzt ist (wer für alle bezahlt hat, bekommt sie von den anderen zurück).
 */
export function balances(session, catalog) {
  const tarif = session.tarif || 0;
  const pts = pointTotals(session);
  const rows = {};
  session.order.forEach(id => {
    rows[id] = { points: pts[id] || 0, game: (pts[id] || 0) * tarif, heben: 0, drinks: 0, drinkCost: drinkCostOf(session, id, catalog), total: 0 };
  });
  session.heben.forEach(h => {
    if (rows[h.winner]) rows[h.winner].heben += h.cents;
    if (rows[h.loser]) rows[h.loser].heben -= h.cents;
  });
  const payer = session.drinksPaidBy;
  if (payer && rows[payer]) {
    session.order.forEach(id => {
      if (id === payer) return;
      const c = rows[id].drinkCost;
      rows[id].drinks -= c;
      rows[payer].drinks += c;
    });
  }
  Object.values(rows).forEach(r => { r.total = r.game + r.heben + r.drinks; });
  return rows;
}

/**
 * Ausgleichszahlungen: Schuldner zahlen an Gläubiger, größte Beträge zuerst.
 * Höchstens (Anzahl Beteiligte − 1) Überweisungen. Erwartet Summe 0.
 * @param {Record<string, number>} totals Cent je Spieler
 * @param {string[]} order stabile Reihenfolge bei Gleichstand
 */
export function settle(totals, order) {
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  if (sum !== 0) throw new Error(`Abrechnung geht nicht auf (${sum} Cent)`);
  const rank = id => order.indexOf(id);
  const by = (a, b) => b.c - a.c || rank(a.id) - rank(b.id);
  const cred = order.filter(id => totals[id] > 0).map(id => ({ id, c: totals[id] })).sort(by);
  const debt = order.filter(id => totals[id] < 0).map(id => ({ id, c: -totals[id] })).sort(by);
  const out = [];
  let i = 0, j = 0;
  while (i < debt.length && j < cred.length) {
    const m = Math.min(debt[i].c, cred[j].c);
    out.push({ from: debt[i].id, to: cred[j].id, cents: m });
    debt[i].c -= m; cred[j].c -= m;
    if (debt[i].c === 0) i++;
    if (cred[j].c === 0) j++;
  }
  return out;
}

/* ---------- Statistik über archivierte Spieltage ---------- */

/** Statistik je Spieler-ID über eine Liste von Spieltagen. */
export function playerStats(sessions, catalog) {
  const stats = {};
  const get = id => (stats[id] ||= { days: 0, games: 0, won: 0, lost: 0, points: 0, money: 0, best: null, worst: null, drinks: 0, history: [] });
  sessions.forEach(s => {
    const cat = s.catalog || catalog;
    const bal = balances(s, cat);
    s.order.forEach(id => {
      const played = s.games.filter(g => id in g.pts);
      const hasAny = played.length || s.heben.some(h => h.winner === id || h.loser === id) || drinkCountOf(s, id);
      if (!hasAny) return;
      const st = get(id);
      const r = bal[id];
      st.days++;
      st.games += played.length;
      st.won += played.filter(g => g.pts[id] > 0).length;
      st.lost += played.filter(g => g.pts[id] < 0).length;
      if (s.unit !== 'cents') st.points += r.points;
      const dayMoney = r.game + r.heben; // Getränke sind keine Gewinne/Verluste
      st.money += dayMoney;
      st.drinks += drinkCountOf(s, id);
      if (st.best === null || dayMoney > st.best) st.best = dayMoney;
      if (st.worst === null || dayMoney < st.worst) st.worst = dayMoney;
      st.history.push({ sessionId: s.id, date: s.endedAt || s.startedAt, points: s.unit === 'cents' ? null : r.points, money: dayMoney, games: played.length });
    });
  });
  return stats;
}

/* ---------- Spielblatt ---------- */

/**
 * Chronologische Liste aus Spielen und Heben, mit laufenden Punktesummen.
 * Heben steht nach dem Spiel, nach dem es eingetragen wurde (afterGame), begrenzt auf vorhandene Spiele.
 * @returns {Array<{type:'game', index:number, game:object, running:Record<string,number>} | {type:'heben', index:number, heben:object, afterGame:number}>}
 */
export function timeline(session) {
  const n = session.games.length;
  const byGame = Array.from({ length: n + 1 }, () => []);
  session.heben.forEach((h, index) => {
    const k = Math.max(0, Math.min(n, Number.isInteger(h.afterGame) ? h.afterGame : n));
    byGame[k].push({ type: 'heben', index, heben: h, afterGame: k });
  });
  const running = Object.fromEntries(session.order.map(id => [id, 0]));
  const out = [...byGame[0]];
  session.games.forEach((g, i) => {
    Object.entries(g.pts).forEach(([id, p]) => { running[id] = (running[id] || 0) + p; });
    out.push({ type: 'game', index: i, game: g, running: { ...running } });
    out.push(...byGame[i + 1]);
  });
  return out;
}

/* ---------- Tarif (Abrechnung direkt in Cent) ---------- */

export const HALF = 35;      // Hälfte der 70 Kartenpunkte
export const MAX_KONTRA = 5;

/** Kaufmännisch auf ein Vielfaches von step runden (ab der Hälfte auf). */
export function roundHalfUp(cents, step = 10) {
  if (step <= 1) return Math.round(cents);
  const s = Math.sign(cents) || 1;
  return s * Math.floor((Math.abs(cents) + step / 2) / step) * step;
}

/** Standard-Tarif dieser Runde. */
export function defaultTarif() {
  return {
    version: 2,
    roundTo: 10,        // auf ganze 10 Cent
    minCents: 0,        // Mindestbetrag je Spiel (0 = keiner)
    // valatCents: Betrag, wenn alle Stiche gemacht werden (Valat). doubleBonus: Prämien zählen doppelt.
    games: [
      { id: 'besserer', name: 'Besserer', kind: 'points', factor: 3, alone: false, valatCents: 240 },
      { id: 'dreier', name: 'Dreier', kind: 'points', factor: 6, alone: true, valatCents: 480 },
      { id: 'sa', name: 'Sa', kind: 'points', factor: 6, alone: true, valatCents: 480 },
      { id: 'solodreier', name: 'Solodreier', kind: 'points', factor: 12, alone: true, valatCents: 960, doubleBonus: true },
      { id: 'bettler', name: 'Bettler', kind: 'fixed', cents: 60, alone: true },
      { id: 'piccolo', name: 'Piccolo', kind: 'fixed', cents: 30, alone: true },
    ],
    bonuses: [
      { id: 'spatz', name: 'Spatz', cents: 20, silentHalf: true },
      { id: 'uhu', name: 'Uhu', cents: 40, silentHalf: true },
      { id: 'kakadu', name: 'Kakadu', cents: 60, silentHalf: true },
      { id: 'wildsau', name: 'Wildsau', cents: 80, silentHalf: true },
      { id: 'fuenfer', name: 'Fünfer', cents: 100, silentHalf: true },
      { id: 'tarok', name: 'Tarok', cents: 10, silentHalf: false },
      { id: 'honer', name: 'Honer', cents: 10, silentHalf: false },
      { id: 'trull', name: 'Trull', cents: 10, silentHalf: false },
      { id: 'koenige', name: 'Vier Könige', cents: 10, silentHalf: false },
      { id: 'geissblatt', name: '8 Geißblätter', cents: 10, silentHalf: false },
    ],
  };
}

export const KONTRA_LABELS = ['Kein Kontra', 'Kontra', 'Re', 'Subre', '4× Kontra', '5× Kontra'];

/**
 * Betrag des Spiels je Gegner in Cent (immer ≥ 0).
 * Nach Punkten: (Punkte über/unter 35) × Faktor × 2^Kontra, dann auf roundTo gerundet (ab der Hälfte auf).
 *   Kontra verdoppelt also schon den Faktor: Besserer ×3 mit Kontra = ×6.
 * Fixbetrag: Betrag × 2^Kontra.
 */
export function gameAmount(type, { diff = 0, kontra = 0, valat = false }, tarif) {
  if (!Number.isInteger(kontra) || kontra < 0 || kontra > MAX_KONTRA) throw new Error('Ungültiges Kontra');
  const mult = 2 ** kontra;
  if (valat) {
    if (!Number.isInteger(type.valatCents) || type.valatCents <= 0) throw new Error('Für dieses Spiel ist kein Betrag für alle Stiche hinterlegt');
    return type.valatCents * mult;
  }
  if (type.kind === 'fixed') return type.cents * mult;
  if (!Number.isInteger(diff) || diff < 0 || diff > HALF) throw new Error('Punkte über/unter 35 müssen zwischen 0 und 35 liegen');
  const v = roundHalfUp(diff * type.factor * mult, tarif.roundTo);
  return diff > 0 ? Math.max(v, tarif.minCents || 0) : 0;
}

/** Betrag einer Prämie in Cent (≥ 0). Angesagt: voller Betrag × 2^Kontra. Still: halber Betrag (falls erlaubt), kein Kontra. */
export function bonusAmount(def, { announced, kontra = 0 }) {
  if (announced) return def.cents * 2 ** (kontra || 0);
  return def.silentHalf ? Math.round(def.cents / 2) : 0;
}

/**
 * Vorzeichenbehafteter Betrag je Gegnerpaar aus Sicht der Spielerpartei.
 * bonuses: [{bonusId, team: 'player'|'opponents', announced, made}]
 */
export function tarifNet({ type, diff, won, kontra, valat = false, bonuses = [] }, tarif) {
  let net = (won ? 1 : -1) * gameAmount(type, { diff, kontra, valat }, tarif);
  const bonusMult = type.doubleBonus ? 2 : 1;
  const lines = [];
  bonuses.forEach(b => {
    const def = tarif.bonuses.find(x => x.id === b.bonusId);
    if (!def) throw new Error('Unbekannte Prämie');
    const a = bonusAmount(def, b) * bonusMult;
    const sign = (b.team === 'player' ? 1 : -1) * (b.made ? 1 : -1);
    net += sign * a;
    lines.push({ ...b, name: def.name, cents: sign * a });
  });
  return { net, lines };
}

/** Betrag je Gegnerpaar auf die Mitspieler verteilen (wie quickPoints, aber in Cent, auch 0 oder negativ). */
export function distribute({ players, declarer, partner = null, net }) {
  const team = partner ? [declarer, partner] : [declarer];
  const opp = players.filter(p => !team.includes(p));
  if (partner && players.length !== 4) throw new Error('Partnerspiel braucht genau 4 Mitspieler');
  const pts = {};
  if (partner) { team.forEach(p => { pts[p] = net; }); opp.forEach(p => { pts[p] = -net; }); }
  else { pts[declarer] = net * opp.length; opp.forEach(p => { pts[p] = -net; }); }
  Object.keys(pts).forEach(k => { if (Object.is(pts[k], -0)) pts[k] = 0; });
  return pts;
}

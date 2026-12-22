import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseEuroToCents, parsePoints, formatEuro, nextInOrder, sittingOut, currentDealer,
  quickPoints, validateGame, pointTotals, balances, settle, playerStats,
} from '../js/calc.js';

const P = ['a', 'b', 'c', 'd', 'e', 'f'];
const sum = o => Object.values(o).reduce((x, y) => x + y, 0);

test('Euro-Eingabe wird exakt in Cent umgerechnet', () => {
  assert.equal(parseEuroToCents('0,10'), 10);
  assert.equal(parseEuroToCents('0.1'), 10);
  assert.equal(parseEuroToCents('1'), 100);
  assert.equal(parseEuroToCents('3,5 €'), 350);
  assert.equal(parseEuroToCents('0,29'), 29); // 0.29*100 wäre in Gleitkomma 28.999…
  assert.equal(parseEuroToCents('1,005'), null);
  assert.equal(parseEuroToCents('abc'), null);
  assert.equal(parseEuroToCents(''), null);
});

test('Punkte-Eingabe akzeptiert nur ganze Zahlen', () => {
  assert.equal(parsePoints('12'), 12);
  assert.equal(parsePoints('-3'), -3);
  assert.equal(parsePoints('+5'), 5);
  assert.equal(parsePoints('1,5'), null);
  assert.equal(parsePoints(''), null);
});

test('Geld wird österreichisch formatiert', () => {
  assert.equal(formatEuro(150).replace(/\s/g, ' '), '1,50 €');
  assert.equal(formatEuro(-5).replace(/\s/g, ' '), '−0,05 €');
});

test('Aussetzen: 4 niemand, 5 Geber, 6 Geber + nächster Geber', () => {
  assert.deepEqual(sittingOut(P.slice(0, 4), 'a'), []);
  assert.deepEqual(sittingOut(P.slice(0, 5), 'c'), ['c']);
  assert.deepEqual(sittingOut(P, 'c'), ['c', 'd']);
  assert.deepEqual(sittingOut(P, 'f'), ['f', 'a']); // zyklisch
  assert.equal(nextInOrder(P, 'f'), 'a');
});

test('Geber rückt nach jedem Spiel weiter', () => {
  const s = { seats: P.slice(0, 5), order: P.slice(0, 5), firstDealer: 'b', games: [] };
  assert.equal(currentDealer(s), 'b');
  s.games.push({ dealer: 'b', pts: {} });
  assert.equal(currentDealer(s), 'c');
  s.games.push({ dealer: 'e', pts: {} });
  assert.equal(currentDealer(s), 'a');
});

test('Geber verlässt den Tisch: nächster Anwesender gibt', () => {
  const s = { seats: ['a', 'b', 'd', 'e'], order: ['a', 'b', 'c', 'd', 'e'], firstDealer: 'a', games: [{ dealer: 'c', pts: {} }] };
  assert.equal(currentDealer(s), 'd');
});

test('Schnell-Eingabe allein: ±3W gegen jeden Gegner', () => {
  const p = quickPoints({ players: ['a', 'b', 'c', 'd'], declarer: 'a', value: 4, won: true });
  assert.deepEqual(p, { a: 12, b: -4, c: -4, d: -4 });
  const q = quickPoints({ players: ['a', 'b', 'c', 'd'], declarer: 'a', value: 4, won: false });
  assert.deepEqual(q, { a: -12, b: 4, c: 4, d: 4 });
});

test('Schnell-Eingabe mit Partner: 2 gegen 2 je ±W', () => {
  const p = quickPoints({ players: ['a', 'b', 'c', 'd'], declarer: 'a', partner: 'c', value: 2, won: true });
  assert.deepEqual(p, { a: 2, c: 2, b: -2, d: -2 });
  assert.equal(sum(p), 0);
});

test('Spielprüfung: genau 4 Spieler und Summe 0', () => {
  assert.equal(validateGame({ a: 3, b: -1, c: -1, d: -1 }), null);
  assert.match(validateGame({ a: 3, b: -1, c: -1 }), /genau 4/);
  assert.match(validateGame({ a: 3, b: -1, c: -1, d: 0 }), /Summe/);
  assert.match(validateGame({ a: 0, b: 0, c: 0, d: 0 }), /eintragen/);
});

const catalog = [{ id: 'bier', name: 'Bier', price: 450 }, { id: 'spritzer', name: 'Spritzer', price: 380 }];

function sampleSession() {
  return {
    order: ['a', 'b', 'c', 'd', 'e'],
    seats: ['a', 'b', 'c', 'd', 'e'],
    tarif: 10,
    games: [
      { dealer: 'e', pts: { a: 12, b: -4, c: -4, d: -4 } },
      { dealer: 'a', pts: { b: 2, c: -2, d: 2, e: -2 } },
    ],
    heben: [{ winner: 'b', loser: 'c', cents: 50 }],
    drinks: { a: { bier: 2 }, c: { spritzer: 1 }, e: { bier: 1, spritzer: 1 } },
    drinksPaidBy: null,
  };
}

test('Abrechnung: Punkte × Tarif + Heben, Summe immer 0', () => {
  const s = sampleSession();
  assert.deepEqual(pointTotals(s), { a: 12, b: -2, c: -6, d: -2, e: -2 });
  const b = balances(s, catalog);
  assert.equal(b.a.total, 120);
  assert.equal(b.b.total, -20 + 50);
  assert.equal(b.c.total, -60 - 50);
  assert.equal(sum(Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.total]))), 0);
  assert.equal(b.a.drinkCost, 900);
  assert.equal(b.a.drinks, 0); // niemand hat ausgelegt
});

test('Getränke: wer ausgelegt hat, bekommt sie zurück', () => {
  const s = sampleSession();
  s.drinksPaidBy = 'a';
  const b = balances(s, catalog);
  assert.equal(b.a.drinks, 380 + 450 + 380); // c + e, eigene Getränke zählen nicht
  assert.equal(b.c.drinks, -380);
  assert.equal(b.e.drinks, -830);
  assert.equal(sum(Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.total]))), 0);
});

test('Ausgleich: Zahlungen gleichen alle Salden exakt aus', () => {
  const totals = { a: 120, b: 30, c: -110, d: -20, e: -20 };
  const tr = settle(totals, Object.keys(totals));
  const after = { ...totals };
  tr.forEach(t => { after[t.from] += t.cents; after[t.to] -= t.cents; });
  assert.ok(Object.values(after).every(v => v === 0));
  assert.ok(tr.length <= 4);
  assert.throws(() => settle({ a: 1, b: 0 }, ['a', 'b']));
});

test('Zufällige Spieltage: Abrechnung geht immer exakt auf', () => {
  let seed = 42;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let run = 0; run < 500; run++) {
    const n = 4 + rnd(3);
    const order = P.slice(0, n);
    const s = { order, seats: order, tarif: 1 + rnd(100), games: [], heben: [], drinks: {}, drinksPaidBy: rnd(2) ? order[rnd(n)] : null };
    let dealer = order[0];
    for (let g = 0; g < 1 + rnd(30); g++) {
      const out = sittingOut(order, dealer);
      const players = order.filter(id => !out.includes(id));
      const partner = rnd(2) ? players[1 + rnd(3)] : null;
      s.games.push({ dealer, pts: quickPoints({ players, declarer: players[0], partner, value: 1 + rnd(10), won: !!rnd(2) }) });
      dealer = nextInOrder(order, dealer);
    }
    for (let h = 0; h < rnd(4); h++) s.heben.push({ winner: order[0], loser: order[1 + rnd(n - 1)], cents: 1 + rnd(200) });
    order.forEach(id => { s.drinks[id] = { bier: rnd(5), spritzer: rnd(3) }; });
    const b = balances(s, catalog);
    const totals = Object.fromEntries(order.map(id => [id, b[id].total]));
    assert.equal(sum(totals), 0);
    const after = { ...totals };
    settle(totals, order).forEach(t => { assert.ok(t.cents > 0); after[t.from] += t.cents; after[t.to] -= t.cents; });
    assert.ok(Object.values(after).every(v => v === 0));
  }
});

test('Statistik über archivierte Spieltage', () => {
  const s1 = { ...sampleSession(), id: 's1', startedAt: '2026-12-01' };
  const s2 = { ...sampleSession(), id: 's2', startedAt: '2026-12-08', heben: [] };
  const st = playerStats([s1, s2], catalog);
  assert.equal(st.a.days, 2);
  assert.equal(st.a.games, 2);
  assert.equal(st.a.won, 2);
  assert.equal(st.a.money, 240);
  assert.equal(st.c.money, -110 + -60);
  assert.equal(st.c.worst, -110);
  assert.equal(st.a.drinks, 4);
});

import { emptyState, newSession, toSessionFile, mergeSessionFile } from '../js/store.js';

test('Übergabe: Spieltag auf ein anderes Handy übernehmen, Spieler per Name zuordnen', () => {
  const a = emptyState();
  a.players = [{ id: 'p1', name: 'Anna' }, { id: 'p2', name: 'Ben' }, { id: 'p3', name: 'Clara' }, { id: 'p4', name: 'David' }];
  a.catalog = [{ id: 'd1', name: 'Bier', price: 450 }];
  const s = newSession({ seats: ['p1', 'p2', 'p3', 'p4'], firstDealer: 'p1', tarif: 10 });
  s.games.push({ id: 'g', dealer: 'p1', pts: { p1: 3, p2: -1, p3: -1, p4: -1 }, quick: { declarer: 'p1', partner: null, value: 1, won: true } });
  s.drinks = { p2: { d1: 2 } };
  s.drinksPaidBy = 'p2';
  a.current = s;
  const file = JSON.parse(toSessionFile(a, s));

  const b = emptyState();
  b.players = [{ id: 'x1', name: 'anna' }]; // andere ID, gleicher Name
  b.catalog = [{ id: 'y1', name: 'Bier', price: 450 }];
  const r = mergeSessionFile(b, file);
  assert.equal(r.mode, 'current');
  assert.deepEqual(r.newPlayers, ['Ben', 'Clara', 'David']);
  const c = r.state.current;
  assert.deepEqual(c.order, ['x1', 'p2', 'p3', 'p4']);
  assert.deepEqual(c.games[0].pts, { x1: 3, p2: -1, p3: -1, p4: -1 });
  assert.equal(c.games[0].quick.declarer, 'x1');
  assert.deepEqual(c.drinks, { p2: { y1: 2 } });
  const before = balances(s, a.catalog), after = balances(c, r.state.catalog);
  assert.equal(after.x1.total, before.p1.total);
  assert.equal(after.p2.total, before.p2.total);
  assert.equal(b.players.length, 1); // Original unverändert

  // Abgeschlossener Spieltag zurück → landet im Archiv und ersetzt den laufenden mit gleicher ID
  const done = { ...file, session: { ...file.session, endedAt: '2026-12-22T23:00:00Z' } };
  const r2 = mergeSessionFile(a, done);
  assert.equal(r2.mode, 'archive');
  assert.equal(r2.state.current, null);
  assert.equal(r2.state.archive.length, 1);
  const r3 = mergeSessionFile(r2.state, done); // doppelt importiert → kein Duplikat
  assert.equal(r3.state.archive.length, 1);
});

import { timeline } from '../js/calc.js';

test('Spielblatt: Heben steht nach dem richtigen Spiel, laufende Summen stimmen', () => {
  const s = sampleSession();
  s.heben = [{ winner: 'b', loser: 'c', cents: 50, afterGame: 1 }, { winner: 'a', loser: 'b', cents: 20, afterGame: 0 }, { winner: 'a', loser: 'e', cents: 20, afterGame: 9 }];
  const t = timeline(s);
  assert.deepEqual(t.map(x => x.type + (x.type === 'game' ? x.index : x.heben.cents)), ['heben20', 'game0', 'heben50', 'game1', 'heben20']);
  assert.deepEqual(t[3].running, { a: 12, b: -2, c: -6, d: -2, e: -2 });
  assert.equal(t[4].afterGame, 2); // zu großer Wert wird auf das letzte Spiel begrenzt
});

import { roundHalfUp, defaultTarif, gameAmount, bonusAmount, tarifNet, distribute } from '../js/calc.js';

test('Tarif: Rundung auf ganze 10 Cent, ab 5 auf', () => {
  assert.equal(roundHalfUp(15), 20);
  assert.equal(roundHalfUp(12), 10);
  assert.equal(roundHalfUp(14), 10);
  assert.equal(roundHalfUp(36), 40);
  assert.equal(roundHalfUp(0), 0);
});

test('Tarif: Besserer ×3, Dreier/Sa ×6, Solodreier ×12, Kontra verdoppelt', () => {
  const t = defaultTarif();
  const g = id => t.games.find(x => x.id === id);
  assert.equal(gameAmount(g('besserer'), { diff: 5 }, t), 20);    // 15 → 20
  assert.equal(gameAmount(g('besserer'), { diff: 4 }, t), 10);    // 12 → 10
  assert.equal(gameAmount(g('dreier'), { diff: 5 }, t), 30);      // 30
  assert.equal(gameAmount(g('sa'), { diff: 3 }, t), 20);          // 18 → 20
  assert.equal(gameAmount(g('solodreier'), { diff: 5 }, t), 60);  // 60
  assert.equal(gameAmount(g('besserer'), { diff: 5, kontra: 1 }, t), 30);   // Kontra: ×6 → 30
  assert.equal(gameAmount(g('besserer'), { diff: 4, kontra: 1 }, t), 20);   // 24 → 20
  assert.equal(gameAmount(g('besserer'), { diff: 5, kontra: 5 }, t), 480);  // ×96 → 480
  assert.equal(gameAmount(g('bettler'), { kontra: 1 }, t), 120);
  assert.equal(gameAmount(g('piccolo'), {}, t), 30);
  assert.throws(() => gameAmount(g('besserer'), { diff: 5, kontra: 6 }, t));
  assert.throws(() => gameAmount(g('besserer'), { diff: 36 }, t));
  t.minCents = 10;
  assert.equal(gameAmount(g('besserer'), { diff: 1 }, t), 10);    // 3 → 0, aber Mindestbetrag
});

test('Tarif: Prämien – Vögel still halb, Tarok/Honer/Trull nur angesagt', () => {
  const t = defaultTarif();
  const b = id => t.bonuses.find(x => x.id === id);
  assert.equal(bonusAmount(b('uhu'), { announced: true }), 40);
  assert.equal(bonusAmount(b('uhu'), { announced: false }), 20);
  assert.equal(bonusAmount(b('trull'), { announced: true }), 10);
  assert.equal(bonusAmount(b('trull'), { announced: false }), 0);
  assert.equal(bonusAmount(b('spatz'), { announced: true, kontra: 1 }), 40); // Kontra auf Spatz
  assert.equal(bonusAmount(b('spatz'), { announced: false, kontra: 1 }), 10); // still: kein Kontra
});

test('Tarif: Spiel + Prämien verteilen, Summe 0', () => {
  const t = defaultTarif();
  const type = t.games.find(x => x.id === 'besserer');
  const { net } = tarifNet({ type, diff: 5, won: true, kontra: 0, bonuses: [
    { bonusId: 'spatz', team: 'player', announced: false, made: true },   // +10
    { bonusId: 'trull', team: 'opponents', announced: true, made: true }, // −10
    { bonusId: 'uhu', team: 'player', announced: true, made: false },     // −40
  ] }, t);
  assert.equal(net, 20 + 10 - 10 - 40);
  const p = distribute({ players: ['a', 'b', 'c', 'd'], declarer: 'a', partner: 'c', net });
  assert.deepEqual(p, { a: -20, c: -20, b: 20, d: 20 });
  const solo = distribute({ players: ['a', 'b', 'c', 'd'], declarer: 'a', net: 60 });
  assert.deepEqual(solo, { a: 180, b: -60, c: -60, d: -60 });
  assert.equal(Object.values(solo).reduce((x, y) => x + y, 0), 0);
});

test('Tarif: alle Stiche (Valat) und doppelte Prämien beim Solodreier', () => {
  const t = defaultTarif();
  const g = id => t.games.find(x => x.id === id);
  assert.equal(gameAmount(g('besserer'), { valat: true }, t), 240);
  assert.equal(gameAmount(g('dreier'), { valat: true }, t), 480);
  assert.equal(gameAmount(g('solodreier'), { valat: true }, t), 960);
  assert.equal(gameAmount(g('besserer'), { valat: true, kontra: 1 }, t), 480);
  assert.throws(() => gameAmount(g('bettler'), { valat: true }, t));
  const uhu = [{ bonusId: 'uhu', team: 'player', announced: true, made: true }];
  assert.equal(tarifNet({ type: g('dreier'), diff: 5, won: true, kontra: 0, bonuses: uhu }, t).net, 30 + 40);
  assert.equal(tarifNet({ type: g('solodreier'), diff: 5, won: true, kontra: 0, bonuses: uhu }, t).net, 60 + 80);
  assert.ok(t.bonuses.some(b => b.id === 'koenige') && t.bonuses.some(b => b.id === 'geissblatt'));
});

import { upgrade } from '../js/store.js';

test('Upgrade: bestehender Tarif bekommt neue Standard-Werte, eigene Werte bleiben', () => {
  const old = defaultTarif();
  delete old.version;
  old.games.forEach(g => { delete g.valatCents; delete g.doubleBonus; });
  old.bonuses = old.bonuses.filter(b => !['koenige', 'geissblatt'].includes(b.id));
  old.games[0].factor = 4; // eigene Änderung
  const s = upgrade({ schema: 2, players: [], archive: [], catalog: [], settings: {}, tarif: old });
  assert.equal(s.tarif.games[0].factor, 4);
  assert.equal(s.tarif.games[0].valatCents, 240);
  assert.equal(s.tarif.games.find(g => g.id === 'solodreier').doubleBonus, true);
  assert.ok(s.tarif.bonuses.some(b => b.id === 'geissblatt'));
});

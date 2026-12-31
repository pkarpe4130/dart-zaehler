// Spielregeln, Bot, Turniere und Statistik – ohne Oberfläche.
// Alle Zustände sind einfache Objekte. Das Datenformat entspricht dem der iPhone-App.

export const uuid = () => (globalThis.crypto?.randomUUID?.()
  ?? 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16))).toUpperCase();

// Datum wie in der iPhone-App: Sekunden seit dem 1.1.2001.
const REF = Date.UTC(2001, 0, 1);
export const nowRef = () => (Date.now() - REF) / 1000;
export const toDate = s => new Date(REF + s * 1000);

const sum = a => a.reduce((x, y) => x + y, 0);

// MARK: Pfeile

/** n: 0 = daneben, 1–20, 25 = Bull. m: 1, 2 oder 3. */
export const dart = (n, m = 1) => ({ n, m });
export const value = d => d.n * d.m;
export const label = d => d.n === 0 ? '0' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : ['', '', 'D', 'T'][d.m] + d.n;

export const CHECKS = ['straight', 'double', 'master'];
export const checkName = c => ({ straight: 'Straight', double: 'Double', master: 'Master' })[c];
/** Darf dieser Pfeil eröffnen bzw. beenden? Master = Double oder Triple. */
const allows = (c, d) => c === 'straight' || (d.n > 0 && (d.m === 2 || (c === 'master' && d.m === 3)));

// MARK: Checkout-Vorschläge

const ALL = [];
for (let n = 1; n <= 20; n++) for (let m = 1; m <= 3; m++) ALL.push(dart(n, m));
ALL.push(dart(25, 1), dart(25, 2));

const setupCost = d => d.m === 3 ? (d.n === 20 ? 0 : d.n === 19 ? 1 : d.n >= 17 ? 2 : 4) : d.m === 2 ? 6 : 2;
const finishCost = d => {
  if (d.m !== 2) return 2;
  if ([20, 16].includes(d.n)) return 0;
  if ([8, 18, 12, 10].includes(d.n)) return 1;
  if ([14, 4, 6].includes(d.n)) return 2;
  return d.n === 1 ? 6 : 3;
};

const checkoutCache = new Map();
export function checkout(score, dartsLeft, checkOut) {
  if (score <= 0 || dartsLeft <= 0 || score > 180) return null;
  const key = `${score}/${dartsLeft}/${checkOut}`;
  if (!checkoutCache.has(key)) checkoutCache.set(key, findCheckout(score, dartsLeft, checkOut));
  return checkoutCache.get(key);
}
function findCheckout(score, dartsLeft, checkOut) {
  const finish = {};   // günstigster letzter Pfeil je Punktzahl
  for (const d of ALL) if (allows(checkOut, d)) {
    const v = value(d);
    if (!finish[v] || finishCost(d) < finishCost(finish[v])) finish[v] = d;
  }
  for (let count = 1; count <= dartsLeft; count++) {
    let best = null, bestCost = Infinity, bestFirst = 0;
    const consider = setup => {
      const f = finish[score - sum(setup.map(value))];
      if (!f) return;
      const cost = sum(setup.map(setupCost)) + finishCost(f), first = setup.length ? value(setup[0]) : 0;
      if (cost < bestCost || (cost === bestCost && first > bestFirst)) {
        best = [...setup, f]; bestCost = cost; bestFirst = first;
      }
    };
    if (count === 1) consider([]);
    else if (count === 2) for (const a of ALL) consider([a]);
    else for (const a of ALL) for (const b of ALL) if (value(b) <= value(a)) consider([a, b]);
    if (best) return best;
  }
  return null;
}

// MARK: X01

const newX01 = (s, profiles) => ({
  type: 'x01', checkIn: s.checkIn, checkOut: s.checkOut, current: 0, turn: [], points: [], openedNow: false, winner: null,
  players: profiles.map(p => ({
    id: p.id, name: p.name, score: s.startScore, opened: s.checkIn === 'straight', last: [], lastBust: false, lastTotal: 0,
    darts: 0, scored: 0, highest: 0, c180: 0, c140: 0, c100: 0, busts: 0, checkout: 0,
  })),
});
export const turnTotal = g => sum(g.points);
export const remaining = g => g.players[g.current].score - turnTotal(g);
export const average = p => p.darts ? p.scored / p.darts * 3 : 0;

function throwX01(g, d) {
  const p = g.players[g.current];
  let pts = value(d);
  if (!p.opened) {
    if (allows(g.checkIn, d)) { p.opened = true; g.openedNow = true; } else pts = 0;
  }
  g.turn.push(d); g.points.push(pts);
  const rest = remaining(g), total = turnTotal(g);
  const won = rest === 0 && allows(g.checkOut, d);
  // Überworfen: unter 0, genau 0 mit falschem Pfeil, oder 1 Rest bei Double/Master Out.
  const bust = !won && (rest <= 0 || (g.checkOut !== 'straight' && rest === 1));
  if (!won && !bust && g.turn.length < 3) return;

  p.darts += g.turn.length;
  if (bust) {
    p.busts++;
    if (g.openedNow) p.opened = false;
  } else {
    p.scored += total; p.score -= total;
    p.highest = Math.max(p.highest, total);
    if (total === 180) p.c180++; else if (total >= 140) p.c140++; else if (total >= 100) p.c100++;
  }
  p.last = g.turn; p.lastBust = bust; p.lastTotal = bust ? 0 : total;
  g.turn = []; g.points = []; g.openedNow = false;
  if (won) { p.checkout = total; g.winner = g.current; } else g.current = (g.current + 1) % g.players.length;
}

// MARK: Cricket

export const CRICKET = [20, 19, 18, 17, 16, 15, 25];
export const marksOn = (p, t) => p.hits[t] ?? 0;
export const isClosed = (p, t) => marksOn(p, t) >= 3;
export const isDead = (g, t) => g.players.every(p => isClosed(p, t));
export const mpr = p => p.darts ? p.marks / p.darts * 3 : 0;

const newCricket = (s, profiles) => ({
  type: 'cricket', variant: s.cricketVariant, current: 0, turn: [], winner: null,
  players: profiles.map(p => ({ id: p.id, name: p.name, hits: {}, score: 0, darts: 0, marks: 0 })),
});

function throwCricket(g, d) {
  const me = g.players[g.current], others = g.players.filter(p => p !== me);
  g.turn.push(d); me.darts++;
  if (CRICKET.includes(d.n)) for (let i = 0; i < d.m; i++) {
    me.marks++;
    if (!isClosed(me, d.n)) { me.hits[d.n] = marksOn(me, d.n) + 1; continue; }
    const open = others.filter(p => !isClosed(p, d.n));
    if (!open.length) continue;
    if (g.variant === 'standard') me.score += d.n; else open.forEach(p => { p.score += d.n; });
  }
  const scores = others.map(p => p.score);
  const won = CRICKET.every(t => isClosed(me, t)) && (g.variant === 'standard'
    ? me.score >= Math.max(0, ...scores) : me.score <= (scores.length ? Math.min(...scores) : 0));
  if (won) { g.winner = g.current; g.turn = []; }
  else if (g.turn.length === 3) { g.turn = []; g.current = (g.current + 1) % g.players.length; }
}

// MARK: Around the Clock

export const CLOCK = [...Array(20).keys()].map(i => i + 1).concat(25);
export const clockTarget = p => CLOCK[p.progress] ?? null;
const clockName = i => CLOCK[i] === undefined ? 'Fertig' : CLOCK[i] === 25 ? 'Bull' : String(CLOCK[i]);
export const clockLabel = p => clockName(p.progress);
/** Single rückt 1 Feld weiter, Double 2, Triple 3. Bull lässt sich nicht überspringen. */
const clockStep = (progress, m) => progress >= 20 ? 21 : Math.min(progress + m, 20);
export const clockNext = (p, m) => clockName(clockStep(p.progress, m));

const newClock = (s, profiles) => ({
  type: 'clock', current: 0, turn: [], winner: null,
  players: profiles.map(p => ({ id: p.id, name: p.name, progress: 0, darts: 0 })),
});

/** m: 0 = daneben, 1 = Single, 2 = Double, 3 = Triple. */
function throwClock(g, m) {
  const p = g.players[g.current];
  g.turn.push(m); p.darts++;
  if (m) p.progress = clockStep(p.progress, m);
  if (clockTarget(p) === null) { g.winner = g.current; g.turn = []; }
  else if (g.turn.length === 3) { g.turn = []; g.current = (g.current + 1) % g.players.length; }
}

// MARK: Einstellungen

export const defaultSettings = () => ({
  mode: 'x01', startScore: 501, checkIn: 'straight', checkOut: 'double', cricketVariant: 'standard',
  legsToWin: 1, setsToWin: 1, bestOf: false,
});
export const hasSets = s => (s.setsToWin ?? 1) > 1;
export const usesLegs = s => (s.legsToWin ?? 1) > 1 || hasSets(s);
export const countText = (n, bestOf) => bestOf ? `Best of ${2 * n - 1}` : `First to ${n}`;

/** Funktioniert für Einstellungen und für gespeicherte Spiele (auch ältere ohne die neuen Felder). */
export function gameText(s) {
  const mode = s.mode ?? 'x01';
  if (mode === 'cricket') return s.cricketVariant === 'cutThroat' ? 'Cricket · Cut-Throat' : 'Cricket';
  if (mode === 'clock') return 'Around the Clock';
  const i = s.checkIn ?? (s.doubleIn ? 'double' : 'straight'), o = s.checkOut ?? (s.doubleOut ? 'double' : 'straight');
  if (i !== 'straight' && i === o) return `${s.startScore} · ${checkName(i)} In/Out`;
  return s.startScore + (i !== 'straight' ? ` · ${checkName(i)} In` : '') + (o !== 'straight' ? ` · ${checkName(o)} Out` : '');
}
export function formatText(s) {
  const l = s.legsToWin ?? 1;
  if (hasSets(s)) return `${countText(s.setsToWin, s.bestOf)} Sätze · ${l === 1 ? '1 Leg pro Satz' : countText(l, s.bestOf) + ' Legs'}`;
  return l > 1 ? `${countText(l, s.bestOf)} Legs` : '';
}
export const modeText = s => [gameText(s), formatText(s)].filter(Boolean).join(' · ');

// MARK: Match (Legs und Sätze)

const NEW = { x01: newX01, cricket: newCricket, clock: newClock };
const makeLeg = (s, profiles, k) => {
  k %= profiles.length;
  return NEW[s.mode](s, [...profiles.slice(k), ...profiles.slice(0, k)]);
};

export const newMatch = (settings, profiles) => ({
  settings, profiles, legNumber: 1, setNumber: 1, legInSet: 1,
  legWins: {}, setWins: {}, totalLegs: {}, totals: {}, leg: makeLeg(settings, profiles, 0),
});

export const legWinner = m => m.leg.winner === null ? null : m.leg.players[m.leg.winner].id;
export const setWinner = m => { const w = legWinner(m); return w && (m.legWins[w] ?? 0) + 1 >= m.settings.legsToWin ? w : null; };
export const matchWinner = m => { const w = setWinner(m); return w && (m.setWins[w] ?? 0) + 1 >= m.settings.setsToWin ? w : null; };
export const legsWon = (m, id) => (m.legWins[id] ?? 0) + (legWinner(m) === id ? 1 : 0);
export const setsWon = (m, id) => (m.setWins[id] ?? 0) + (setWinner(m) === id ? 1 : 0);
export const totalLegsWon = (m, id) => (m.totalLegs[id] ?? 0) + (legWinner(m) === id ? 1 : 0);
export const playerName = (m, id) => m.profiles.find(p => p.id === id)?.name ?? '';
export const onTurn = m => m.leg.winner === null ? m.profiles.find(p => p.id === m.leg.players[m.leg.current].id) : null;
export const botOnTurn = m => onTurn(m)?.bot ?? null;

export const badgeText = (m, id) => hasSets(m.settings) ? `Sätze ${setsWon(m, id)} · Legs ${legsWon(m, id)}`
  : m.settings.legsToWin > 1 ? `Legs ${legsWon(m, id)}` : null;
export const progressText = m => hasSets(m.settings) ? `Satz ${m.setNumber} · Leg ${m.legInSet}` : `Leg ${m.legNumber}`;
export function standingText(m) {
  const line = f => m.profiles.map(p => `${p.name} ${f(m, p.id)}`).join(' · ');
  return hasSets(m.settings) ? `Sätze: ${line(setsWon)}\nLegs im Satz: ${line(legsWon)}` : `Stand: ${line(legsWon)}`;
}

export function throwDart(m, d) {
  const g = m.leg;
  if (g.winner !== null) return;
  if (g.type === 'x01') throwX01(g, d);
  else if (g.type === 'cricket') throwCricket(g, d);
  else throwClock(g, d.n === 0 ? 0 : d.m);
}

/** Summen inklusive des aktuellen Legs. */
function totalsWithLeg(m) {
  const all = structuredCloneSafe(m.totals), g = m.leg;
  g.players.forEach((p, i) => {
    const t = all[p.id] ??= { darts: 0, scored: 0, highest: 0, c180: 0, c140: 0, c100: 0, busts: 0, checkout: 0, marks: 0, bestLeg: null, last: 0 };
    for (const k of ['darts', 'scored', 'c180', 'c140', 'c100', 'busts', 'marks']) t[k] += p[k] ?? 0;
    for (const k of ['highest', 'checkout']) t[k] = Math.max(t[k], p[k] ?? 0);
    if (g.winner === i) t.bestLeg = Math.min(t.bestLeg ?? Infinity, p.darts);
    t.last = g.type === 'clock' ? p.progress : p.score;
  });
  return all;
}
const structuredCloneSafe = o => JSON.parse(JSON.stringify(o));

export function nextLeg(m) {
  const w = legWinner(m);
  if (!w || matchWinner(m)) return;
  const setDone = setWinner(m) !== null;
  m.totals = totalsWithLeg(m);
  m.legWins[w] = (m.legWins[w] ?? 0) + 1;
  m.totalLegs[w] = (m.totalLegs[w] ?? 0) + 1;
  m.legNumber++;
  if (setDone) { m.setWins[w] = (m.setWins[w] ?? 0) + 1; m.legWins = {}; m.setNumber++; m.legInSet = 1; } else m.legInSet++;
  m.leg = makeLeg(m.settings, m.profiles, m.legNumber - 1);
}

/** Spielt eine Liste von Ereignissen nach: [Zahl, Faktor] = Pfeil, 0 = nächstes Leg. */
export function replay(settings, profiles, events) {
  const m = newMatch(settings, profiles);
  for (const e of events) e === 0 ? nextLeg(m) : throwDart(m, dart(e[0], e[1]));
  return m;
}

export function makeRecord(m, date, tournament) {
  const all = totalsWithLeg(m), w = matchWinner(m), s = m.settings;
  return {
    id: uuid(), date, startScore: s.startScore, doubleIn: s.checkIn !== 'straight', doubleOut: s.checkOut !== 'straight',
    results: m.profiles.map(p => {
      const t = all[p.id];
      return {
        playerID: p.id, name: p.name, won: p.id === w, finalScore: t.last, dartsThrown: t.darts, pointsScored: t.scored,
        highestTurn: t.highest, count180: t.c180, count140: t.c140, count100: t.c100, busts: t.busts,
        checkout: t.checkout || undefined, legsWon: totalLegsWon(m, p.id), marks: t.marks, bestLegDarts: t.bestLeg ?? undefined,
        setsWon: hasSets(s) ? setsWon(m, p.id) : undefined,
      };
    }),
    mode: s.mode, legsToWin: s.legsToWin, cricketVariant: s.mode === 'cricket' ? s.cricketVariant : undefined,
    checkIn: s.checkIn, checkOut: s.checkOut, setsToWin: s.setsToWin, bestOf: s.bestOf, tournament: tournament ?? undefined,
  };
}

// MARK: Bot

export const BOTS = ['easy', 'medium', 'hard'];
export const botTitle = b => ({ easy: 'Leicht', medium: 'Mittel', hard: 'Schwer' })[b];
export const botHint = b => ({ easy: 'Ø ca. 40', medium: 'Ø ca. 55', hard: 'Ø ca. 80' })[b];
// Trefferquoten, wenn genau auf dieses Feld gezielt wird.
const RATES = {
  easy: { triple: .06, double: .10, single: .55, bull: .04, outer: .15, miss: .06, clock: .30, clockBull: .10 },
  medium: { triple: .16, double: .20, single: .75, bull: .10, outer: .25, miss: .03, clock: .50, clockBull: .20 },
  hard: { triple: .33, double: .38, single: .90, bull: .25, outer: .35, miss: .01, clock: .70, clockBull: .35 },
};
const BOARD = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const rnd = Math.random;
const neighbor = n => BOARD[(BOARD.indexOf(n) + (rnd() < .5 ? 1 : BOARD.length - 1)) % BOARD.length];

export function botDart(g, level) {
  const r = RATES[level];
  if (g.type === 'clock') {
    const t = clockTarget(g.players[g.current]);
    if (rnd() >= (t === 25 ? r.clockBull : r.clock)) return dart(0);
    // Gute Bots treffen öfter das Triple, ein Double ist eher Zufall.
    const x = rnd();
    return dart(t, t === 25 ? 1 : x < r.triple ? 3 : x < r.triple + .04 ? 2 : 1);
  }
  return scatter(g.type === 'x01' ? aimX01(g) : aimCricket(g), r);
}

function aimX01(g) {
  if (!g.players[g.current].opened) return dart(20, 2);
  const rest = remaining(g), way = checkout(rest, 3 - g.turn.length, g.checkOut);
  if (way) return way[0];
  if (rest > 60) return dart(20, 3);
  // Aufstellen: einen guten Doppel-Rest übrig lassen.
  if (g.checkOut === 'straight') return dart(Math.min(rest, 20));
  if (rest > 40) return dart(rest - 40);
  if (rest > 32) return dart(rest - 32);
  return dart(rest % 2 ? 1 : 2);
}

function aimCricket(g) {
  const me = g.players[g.current], others = g.players.filter(p => p !== me);
  const useful = t => others.some(p => !isClosed(p, t));
  let t;
  // Liegt der Bot hinten, punktet er zuerst auf eigenen geschlossenen Feldern (Standard).
  if (g.variant === 'standard' && others.some(p => p.score > me.score)) t = CRICKET.find(x => isClosed(me, x) && useful(x));
  t ??= CRICKET.find(x => !isClosed(me, x)) ?? CRICKET.find(useful) ?? 20;
  return dart(t, t === 25 ? 2 : 3);
}

function scatter(aim, r) {
  if (rnd() < r.miss) return dart(0);
  const p = rnd();
  if (aim.n === 25) {
    if (p < r.bull) return dart(25, 2);
    if (p < r.bull + r.outer) return dart(25);
    return dart(BOARD[Math.floor(rnd() * 20)]);
  }
  if (aim.m === 3) {
    if (p < r.triple) return aim;
    if (p < r.triple + (1 - r.triple) * .75) return dart(aim.n);
    return dart(neighbor(aim.n), rnd() < r.triple * .5 ? 3 : 1);
  }
  if (aim.m === 2) {
    if (p < r.double) return aim;
    if (p < r.double + (1 - r.double) * .45) return dart(0);
    if (p < r.double + (1 - r.double) * .9) return dart(aim.n);
    return dart(neighbor(aim.n));
  }
  if (p < r.single) return aim;
  if (p < r.single + (1 - r.single) * .3) return dart(aim.n, rnd() < .5 ? 2 : 3);
  return dart(neighbor(aim.n));
}

// MARK: Turniere

export const FORMATS = {
  knockout: { title: 'K.O.-System', short: 'K.O.', min: () => 2, text: 'Wer verliert, scheidet aus. Fehlen Spieler für einen vollen Turnierbaum, bekommen die ersten Spieler ein Freilos.' },
  roundRobin: { title: 'Jeder gegen jeden', short: 'Liga', min: () => 3, text: 'Jeder spielt einmal gegen jeden. Ein Sieg gibt 2 Punkte, bei Gleichstand entscheidet die Leg-Differenz.' },
  groupsKO: { title: 'Gruppen + K.O.', short: 'Gruppen', min: g => g * 2, text: 'Erst spielt jede Gruppe jeder gegen jeden, die Besten jeder Gruppe kommen in den K.O.-Baum.' },
};
export const isKO = m => m.group == null;
const isPlayable = m => m.home != null && m.away != null && m.winner == null;

export function newTournament({ name, format, settings, players, groupCount = 2, advancePerGroup = 2 }) {
  const t = { id: uuid(), name, createdAt: nowRef(), format, settings, players, groups: [], advancePerGroup, matches: [], champion: null, finishedAt: null };
  const ids = players.map(p => p.id);
  if (format === 'knockout') { t.matches = knockout(ids); resolveByes(t); }
  else if (format === 'roundRobin') { t.groups = [ids]; t.matches = roundRobin(ids, 0); }
  else {
    const g = Math.max(1, Math.min(groupCount, Math.floor(ids.length / 2)));
    t.groups = Array.from({ length: g }, () => []);
    // Schlangenförmig verteilen, damit die Gruppen ausgeglichen sind.
    ids.forEach((id, i) => t.groups[Math.floor(i / g) % 2 === 0 ? i % g : g - 1 - i % g].push(id));
    t.matches = t.groups.flatMap(roundRobin);
  }
  return t;
}

const tMatch = o => ({ id: uuid(), group: null, round: 0, slot: 0, home: null, away: null, homeScore: null, awayScore: null, winner: null, isBye: false, ...o });

function knockout(seeds) {
  let size = 1;
  while (size < seeds.length) size *= 2;
  const result = [];
  for (let r = 0, c = size / 2; c >= 1; r++, c /= 2) for (let k = 0; k < c; k++) result.push(tMatch({ round: r, slot: k }));
  // Positionen so, dass die Besten sich erst spät treffen (1–8, 4–5, 2–7, 3–6 …).
  let order = [0];
  for (let n = 2; n <= size; n *= 2) order = order.flatMap(x => [x, n - 1 - x]);
  for (let k = 0; k < size / 2; k++) {
    result[k].home = seeds[order[2 * k]] ?? null;
    result[k].away = seeds[order[2 * k + 1]] ?? null;
  }
  return result;
}

/** Spielplan nach dem Kreisverfahren. */
function roundRobin(ids, group) {
  let p = ids.length % 2 ? [...ids, null] : [...ids];
  const n = p.length, result = [];
  for (let r = 0; r < n - 1; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = p[i], b = p[n - 1 - i];
      if (a && b) result.push(tMatch((r + i) % 2 ? { group, round: r, home: b, away: a } : { group, round: r, home: a, away: b }));
    }
    p = [p[0], p[n - 1], ...p.slice(1, n - 1)];
  }
  return result;
}

function resolveByes(t) {
  for (const m of t.matches.filter(m => isKO(m) && m.round === 0 && m.winner == null)) {
    if (m.home != null && m.away != null) continue;
    const only = m.home ?? m.away;
    if (only == null) continue;
    m.winner = only; m.isBye = true;
    advance(t, only, m);
  }
}
function advance(t, winner, m) {
  const next = t.matches.find(x => isKO(x) && x.round === m.round + 1 && x.slot === Math.floor(m.slot / 2));
  if (!next) return finish(t, winner);
  next[m.slot % 2 === 0 ? 'home' : 'away'] = winner;
}
function finish(t, winner) { t.champion = winner; t.finishedAt = nowRef(); }

export function recordResult(t, matchID, homeScore, awayScore, winner) {
  const m = t.matches.find(x => x.id === matchID);
  if (!m || m.winner != null) return;
  Object.assign(m, { homeScore, awayScore, winner });
  if (isKO(m)) return advance(t, winner, m);
  if (!t.matches.every(x => x.winner != null)) return;
  if (t.format === 'roundRobin') return finish(t, standings(t, 0)[0].id);
  const tables = t.groups.map((_, g) => standings(t, g)), seeds = [];
  for (let place = 0; place < t.advancePerGroup; place++) for (const table of tables) if (table[place]) seeds.push(table[place].id);
  if (seeds.length < 2) return finish(t, seeds[0]);
  t.matches.push(...knockout(seeds));
  resolveByes(t);
}

export function standings(t, g) {
  const rows = t.groups[g].map(id => ({ id, played: 0, won: 0, lost: 0, plus: 0, minus: 0 }));
  const row = id => rows.find(r => r.id === id);
  for (const m of t.matches) {
    if (m.group !== g || m.winner == null) continue;
    for (const [id, a, b] of [[m.home, m.homeScore, m.awayScore], [m.away, m.awayScore, m.homeScore]]) {
      const r = row(id);
      r.played++; r.plus += a; r.minus += b;
      m.winner === id ? r.won++ : r.lost++;
    }
  }
  return rows.sort((a, b) => b.won - a.won || (b.plus - b.minus) - (a.plus - a.minus) || b.plus - a.plus);
}

export const playable = t => t.matches.filter(isPlayable).sort((a, b) => isKO(a) - isKO(b) || a.round - b.round);
export function koRounds(t) {
  const rounds = [];
  for (const m of t.matches.filter(isKO)) (rounds[m.round] ??= []).push(m);
  return rounds.map(r => r.sort((a, b) => a.slot - b.slot));
}
export const roundName = (t, r) => ['', 'Finale', 'Halbfinale', 'Viertelfinale', 'Achtelfinale'][koRounds(t).length - r] ?? `Runde ${r + 1}`;
export const groupName = (t, g) => t.format === 'roundRobin' ? 'Tabelle' : `Gruppe ${String.fromCharCode(65 + g)}`;
export const tPlayer = (t, id) => t.players.find(p => p.id === id);
export const tName = (t, id) => tPlayer(t, id)?.name ?? 'offen';
export function tProgress(t) {
  if (t.champion) return `Sieger: ${tName(t, t.champion)}`;
  const real = t.matches.filter(m => !m.isBye), done = real.filter(m => m.winner != null).length;
  if (t.format === 'groupsKO' && !t.matches.some(isKO)) return `Gruppenphase · ${done} von ${real.length} Spielen`;
  const ko = playable(t).find(isKO);
  return ko ? roundName(t, ko.round) : `${done} von ${real.length} Spielen`;
}

// MARK: Statistik

export const resAverage = r => r.dartsThrown ? r.pointsScored / r.dartsThrown * 3 : 0;
export const resMpr = r => r.dartsThrown ? (r.marks ?? 0) / r.dartsThrown * 3 : 0;

export function stats(playerID, games) {
  const s = {
    games: 0, wins: 0, legsWon: 0, setsWon: 0,
    x01Games: 0, x01Wins: 0, darts: 0, points: 0, bestAvg: 0, highest: 0, c180: 0, c140: 0, c100: 0, busts: 0, checkout: 0, bestLeg: null,
    cricketGames: 0, cricketWins: 0, cricketDarts: 0, cricketMarks: 0, bestMpr: 0,
    clockGames: 0, clockWins: 0, bestClock: null,
  };
  const min = (a, b) => b == null ? a : Math.min(a ?? Infinity, b);
  for (const g of games) {
    const r = g.results.find(x => x.playerID === playerID);
    if (!r) continue;
    const mode = g.mode ?? 'x01', best = r.bestLegDarts ?? (r.won ? r.dartsThrown : null);
    s.games++; s[mode + 'Games']++;
    if (r.won) { s.wins++; s[mode + 'Wins']++; }
    s.legsWon += r.legsWon ?? (r.won ? 1 : 0);
    s.setsWon += r.setsWon ?? 0;
    if (mode === 'x01') {
      s.darts += r.dartsThrown; s.points += r.pointsScored; s.busts += r.busts;
      s.c180 += r.count180; s.c140 += r.count140; s.c100 += r.count100;
      s.bestAvg = Math.max(s.bestAvg, resAverage(r));
      s.highest = Math.max(s.highest, r.highestTurn);
      s.checkout = Math.max(s.checkout, r.checkout ?? 0);
      s.bestLeg = min(s.bestLeg, best);
    } else if (mode === 'cricket') {
      s.cricketDarts += r.dartsThrown; s.cricketMarks += r.marks ?? 0;
      s.bestMpr = Math.max(s.bestMpr, resMpr(r));
    } else s.bestClock = min(s.bestClock, best);
  }
  s.losses = s.games - s.wins;
  s.winRate = s.games ? s.wins / s.games : 0;
  s.average = s.darts ? s.points / s.darts * 3 : 0;
  s.mpr = s.cricketDarts ? s.cricketMarks / s.cricketDarts * 3 : 0;
  return s;
}

import * as L from './logic.js';

// MARK: Speicher (nur auf diesem Gerät)

const KEY = 'dartzaehler.daten', RUN = 'dartzaehler.laufend';
const load = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
function write(key, data) {
  try {
    data == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    ask({ title: 'Speichern nicht möglich', text: 'Der Browser-Speicher ist voll oder gesperrt. Im privaten Modus bleiben Daten nicht erhalten.', buttons: [['OK']] });
    return false;
  }
}
const db = { players: [], games: [], tournaments: [], ...load(KEY) };
const save = () => write(KEY, db);
navigator.storage?.persist?.().catch(() => {});

// MARK: Zustand

const ui = {
  tab: 'play', sub: null,                       // sub: {view, id} = Unterseite
  settings: { ...L.defaultSettings(), ...load('dartzaehler.einstellungen') },
  selected: [], bots: [], open: null,           // open: aufgeklappte Kachel
  draft: null,                                  // neues Turnier
  cmp: null, shared: false,
  mult: 1,
};
let run = load(RUN);                            // laufendes Spiel: {settings, profiles, events, startedAt, tid, mid}
let match = null, botTimer = null, wake = null;

// MARK: Hilfen

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fix = (x, d) => x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const avg = x => fix(x, 1), pct = x => Math.round(x * 100) + ' %';
const date = (s, dateStyle) => L.toDate(s).toLocaleString('de-DE', { dateStyle, timeStyle: 'short' });
const spieler = n => `${n} Spieler`;

const PATHS = {
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  trophy: '<path d="M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v2a4 4 0 0 0 4 4M17 5h4v2a4 4 0 0 1-4 4M12 15v4M8 21h8M9 19h6"/>',
  people: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6"/>',
  chart: '<path d="M5 21v-7M12 21V9M19 21V3" stroke-width="4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', back: '<path d="M15 5l-7 7 7 7"/>', chev: '<path d="M9 5l7 7-7 7"/>', down: '<path d="M5 9l7 7 7-7"/>',
  adduser: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6"/>',
  check: '<path d="M5 12l5 5L20 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', slash: '<path d="M18 5L6 19"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M10 10h4v4h-4zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
  play: '<path d="M7 4l13 8-13 8z"/>', hash: '<path d="M9 3L7 21M17 3l-2 18M4 8h17M3 16h17"/>',
  into: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>', out: '<path d="M12 21V9M7 14l5-5 5 5M4 3h16"/>',
  flag: '<path d="M5 21V4h14l-3 5 3 5H5"/>', layers: '<path d="M12 3l10 5-10 5L2 8zM2 13l10 5 10-5"/>',
  undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>', grip: '<path d="M4 8h16M4 12h16M4 16h16"/>',
  shuffle: '<path d="M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3"/>', save: '<path d="M12 15V3M7 8l5-5 5 5M4 14v6h16v-6"/>',
};
const icon = (n, cls = '') => `<svg viewBox="0 0 24 24" class="${cls}" aria-hidden="true">${PATHS[n]}</svg>`;

/** Knopf/Zeile mit Aktion; args werden als JSON übergeben. */
const act = (name, ...args) => `data-act="${name}" data-args="${esc(JSON.stringify(args))}"`;
const seg = (name, options, value) => `<div class="seg">${options.map(([v, t]) =>
  `<button class="${v === value ? 'on' : ''}" aria-pressed="${v === value}" ${act(name, v)}>${t}</button>`).join('')}</div>`;
const kv = (k, v) => `<div class="item kv"><span>${k}</span><span class="num">${esc(v)}</span></div>`;
const list = rows => `<div class="list">${rows.join('')}</div>`;
const head = (l, r = '') => `<div class="head"><span>${l}</span><span>${r}</span></div>`;
const foot = t => `<div class="foot">${t}</div>`;
const empty = (i, t, s, extra = '') => `<div class="empty">${icon(i)}<h3>${t}</h3><p>${s}</p>${extra}</div>`;
const page = (title, body, right = '', cls = '') => `<div class="page ${cls}"><header><h1>${title}</h1>${right}</header>${body}</div>`;
const subpage = (title, body, right = '<span style="width:44px"></span>') =>
  `<div class="page"><header><button class="round" aria-label="Zurück" ${act('back')}>${icon('back')}</button><h2>${esc(title)}</h2>${right}</header>${body}</div>`;

/** Dialog. buttons: [Text, Klasse]. Liefert {i, text}; i = -1 bei Tippen daneben (nur wenn erlaubt). */
let dialogOpen = false;
function ask({ title, text = '', input = null, buttons, cancel = true }) {
  return new Promise(resolve => {
    const m = $('#modal');
    dialogOpen = true;
    m.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}
      ${input === null ? '' : `<input type="text" maxlength="24" placeholder="Name" autocomplete="off" value="${esc(input)}">`}
      ${buttons.map(([t, c = ''], i) => `<button data-i="${i}" class="${c}">${esc(t)}</button>`).join('')}</div>`;
    const field = m.querySelector('input');
    const done = i => { m.innerHTML = ''; m.onclick = m.onkeydown = null; dialogOpen = false; resolve({ i, text: field?.value.trim() ?? '' }); };
    m.onclick = e => {
      const b = e.target.closest('button');
      if (b) done(+b.dataset.i); else if (e.target === m && cancel) done(-1);
    };
    m.onkeydown = e => { if (e.key === 'Enter' && field && e.target === field) { e.preventDefault(); done(0); } else if (e.key === 'Escape' && cancel) done(-1); };
    (field ?? m.querySelector('button')).focus({ preventScroll: true });
  });
}
const confirmDelete = async (title, text) => (await ask({ title, text, buttons: [['Löschen', 'danger'], ['Abbrechen']] })).i === 0;

// MARK: Spieleinstellungen (Startseite und neues Turnier)

const target = () => ui.sub?.view === 'newT' ? ui.draft.settings : ui.settings;

function settingsEditor(s) {
  const tile = (key, title, ic, active, options, text) => {
    const open = ui.open === key;
    return `<div class="tile ${active ? 'on' : ''} ${open ? 'open' : ''}">
      <button aria-expanded="${open}" ${act('openTile', key)}><div class="t">${icon(ic)}${title}</div><div class="v">${text(s[key])}</div>${icon('down', 'chev')}</button>
      ${open ? `<div class="opts">${options.map(o => `<button class="${o === s[key] ? 'on' : ''}" ${act('setOption', key, o)}>${text(o)}${o === s[key] ? icon('check') : ''}</button>`).join('')}</div>` : ''}</div>`;
  };
  const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const format = tile('bestOf', 'Format', 'trophy', L.usesLegs(s), [false, true], v => v ? 'Best of' : 'First to');
  const tiles = {
    x01: () => tile('startScore', 'Punkte', 'hash', true, range(10, i => 101 + i * 100), String) + format
      + tile('checkIn', 'Check-In', 'into', s.checkIn !== 'straight', L.CHECKS, v => L.checkName(v) + ' In')
      + tile('checkOut', 'Check-Out', 'out', s.checkOut !== 'straight', L.CHECKS, v => L.checkName(v) + ' Out'),
    cricket: () => tile('cricketVariant', 'Variante', 'target', s.cricketVariant === 'cutThroat', ['standard', 'cutThroat'], v => v === 'standard' ? 'Standard' : 'Cut-Throat') + format,
    clock: () => `<div class="tile"><div class="top"><div class="t">${icon('clock')}Ziele</div><div class="v">1 – 20 + Bull</div></div></div>` + format,
  }[s.mode]();
  const hint = {
    x01: 'Kachel antippen zum Auswählen. Master = Double oder Triple.',
    cricket: s.cricketVariant === 'standard' ? 'Standard: Überzählige Treffer geben dir Punkte, die meisten Punkte gewinnen.'
      : 'Cut-Throat: Überzählige Treffer sind Strafpunkte für die Gegner, die wenigsten gewinnen.',
    clock: 'Der Reihe nach 1 bis 20 treffen, zum Schluss Bull. Single rückt 1 Zahl weiter, Double 2, Triple 3. Bull kann man nicht überspringen.',
  }[s.mode];
  return seg('setMode', [['x01', 'X01'], ['cricket', 'Cricket'], ['clock', 'Clock']], s.mode)
    + `<div class="tiles">${tiles}
      ${tile('legsToWin', L.hasSets(s) ? 'Legs pro Satz' : 'Legs', 'flag', s.legsToWin > 1, range(11, i => i + 1), n => n === 1 ? '1 Leg' : L.countText(n, s.bestOf))}
      ${tile('setsToWin', 'Sätze', 'layers', L.hasSets(s), range(7, i => i + 1), n => n === 1 ? 'Ohne' : L.countText(n, s.bestOf))}
    </div>${foot(hint)}`;
}

// MARK: Startseite

const allProfiles = bots => [...db.players, ...bots];
const pick = (ids, bots) => ids.map(id => allProfiles(bots).find(p => p.id === id)).filter(Boolean);

function playerRow(p, number, action, grip = false) {
  return `<div class="item" ${grip ? `data-drag="${p.id}"` : ''}><button class="grow" style="display:flex;align-items:center;gap:12px;min-height:36px" aria-pressed="${!!number}" ${act(action, p.id)}>
    <span class="dot ${number ? 'on' : ''}">${number || ''}</span><span class="cut ${number ? '' : 'dim'}">${esc(p.name)}</span>${p.bot ? `<span class="brand">${icon('cpu')}</span>` : ''}</button>
    ${grip ? `<span class="grip" aria-label="Verschieben">${icon('grip')}</span>` : ''}</div>`;
}

function setupView() {
  ui.selected = pick(ui.selected, ui.bots).map(p => p.id);
  const sel = pick(ui.selected, ui.bots), rest = db.players.filter(p => !ui.selected.includes(p.id));
  return page('Dart-Zähler', settingsEditor(ui.settings)
    + head('Wer spielt mit?', `${sel.length > 1 ? `<button class="brand" ${act('shuffle')}>${icon('shuffle')} Mischen</button> &nbsp; ` : ''}${sel.length}/8`)
    + list([
      ...sel.map((p, i) => playerRow(p, i + 1, 'togglePlayer', true)), ...rest.map(p => playerRow(p, 0, 'togglePlayer')),
      `<button class="item brand" ${act('addPlayer', true)}>${icon('adduser')} Neuer Spieler</button>`,
      `<button class="item brand" ${act('addBot')}>${icon('cpu')} Bot hinzufügen</button>`])
    + foot('Oben wirft zuerst. Zum Umsortieren am Griff rechts ziehen.')
    + `<button class="cta startbtn" ${sel.length ? '' : 'disabled'} ${act('start')}>${icon('play', 'solid')} ${sel.length ? 'Spiel starten · ' + spieler(sel.length) : 'Spieler auswählen'}</button>`, '', 'start');
}

// MARK: Spieler und Sicherung

function playersView() {
  return page('Spieler', (db.players.length
    ? list(db.players.map(p => `<button class="item" ${act('editPlayer', p.id)}><span class="brand">${icon('people')}</span><span class="grow cut">${esc(p.name)}</span>${icon('chev', 'chev')}</button>`))
      + foot('Tippen zum Umbenennen oder Löschen. Gespielte Spiele bleiben in der Historie erhalten.')
    : list([`<button class="item brand" ${act('addPlayer', false)}>${icon('adduser')} Ersten Spieler anlegen</button>`]))
    + head('Sicherung')
    + list([`<button class="item brand" ${act('exportData')}>${icon('save')} Daten sichern</button>`, `<button class="item brand" ${act('importData')}>${icon('into')} Sicherung laden</button>`])
    + foot('Alle Daten liegen nur auf diesem Gerät. Sichere sie ab und zu als Datei, z. B. bevor du das Handy wechselst oder die App vom Home-Bildschirm löschst.')
    + '<div style="height:20px"></div>' + list([`<button class="item" ${act('privacy')}><span class="grow">Datenschutz</span>${icon('chev', 'chev')}</button>`]),
    `<button class="round" aria-label="Spieler hinzufügen" ${act('addPlayer', false)}>${icon('plus')}</button>`);
}

/** Prüft eine Sicherungsdatei grob; auch Dateien der iPhone-App passen. */
function validBackup(d) {
  const arr = Array.isArray, str = x => typeof x === 'string';
  return d && arr(d.players) && arr(d.games) && arr(d.tournaments ?? [])
    && d.players.every(p => str(p?.id) && str(p.name))
    && d.games.every(g => str(g?.id) && Number.isFinite(g.date) && arr(g.results) && ['x01', 'cricket', 'clock', undefined].includes(g.mode)
      && g.results.every(r => str(r?.playerID) && str(r.name) && Number.isFinite(r.dartsThrown) && Number.isFinite(r.pointsScored)))
    && (d.tournaments ?? []).every(t => str(t?.id) && str(t.name) && L.FORMATS[t.format] && t.settings && arr(t.players) && arr(t.groups) && arr(t.matches));
}

// MARK: Statistik

function statsView() {
  const ranked = db.players.map(p => ({ p, s: L.stats(p.id, db.games) })).sort((a, b) => b.s.wins - a.s.wins || b.s.average - a.s.average);
  if (!ranked.length) return page('Statistik', empty('chart', 'Noch keine Spieler', 'Lege Spieler an und spiele ein paar Runden.'));
  return page('Statistik', (ranked.length > 1 ? list([`<button class="item b" ${act('go', 'compare')}><span class="brand">${icon('chart')}</span><span class="grow">Spieler vergleichen</span>${icon('chev', 'chev')}</button>`]) + '<div style="height:20px"></div>' : '')
    + list(ranked.map(({ p, s }) => `<button class="item" ${act('go', 'player', p.id)}><span class="grow"><div class="b cut">${esc(p.name)}</div>
      <div class="small dim">${s.games} Spiele · ${s.wins} Siege · Ø ${avg(s.average)}</div></span>${s.games ? `<b class="num">${pct(s.winRate)}</b>` : ''}${icon('chev', 'chev')}</button>`)));
}

function playerStatsView(id) {
  const p = db.players.find(x => x.id === id), s = L.stats(id, db.games);
  const st = (t, v, c = '') => `<div class="stat"><span class="small dim">${t}</span><b class="num ${c}">${v}</b></div>`;
  const group = (t, ...tiles) => head(t) + `<div class="grid2">${tiles.join('')}</div>`;
  const darts = n => n == null ? '–' : `${n} Pfeile`;
  const form = db.games.map(g => g.results.find(r => r.playerID === id)).filter(Boolean).slice(0, 10);
  return subpage(p.name, group('Spiele', st('Gespielt', s.games), st('Siegquote', pct(s.winRate)), st('Siege', s.wins, 'green'), st('Niederlagen', s.losses, 'red'),
      st('Gewonnene Legs', s.legsWon), s.setsWon ? st('Gewonnene Sätze', s.setsWon) : '')
    + (form.length ? head('Form (letzte Spiele)', 'neuestes zuerst') + `<div class="form">${form.map(r => r.won ? '<span class="w">S</span>' : '<span>N</span>').join('')}</div>` : '')
    + (s.x01Games ? group(`X01 · ${s.x01Games} Spiele, ${s.x01Wins} Siege`, st('Ø 3-Dart-Average', avg(s.average)), st('Bester Spiel-Average', avg(s.bestAvg)), st('Höchste Aufnahme', s.highest),
      st('Höchstes Checkout', s.checkout || '–'), st('Bestes Leg', darts(s.bestLeg)), st('Überworfen', s.busts + '×'), st('180er', s.c180), st('140+', s.c140), st('100+', s.c100), st('Geworfene Pfeile', s.darts)) : '')
    + (s.cricketGames ? group(`Cricket · ${s.cricketGames} Spiele, ${s.cricketWins} Siege`, st('Ø MPR', fix(s.mpr, 2)), st('Bester MPR', fix(s.bestMpr, 2)), st('Marks gesamt', s.cricketMarks), st('Geworfene Pfeile', s.cricketDarts)) : '')
    + (s.clockGames ? group(`Around the Clock · ${s.clockGames} Spiele, ${s.clockWins} Siege`, st('Schnellste Runde', darts(s.bestClock))) : ''));
}

const COLORS = ['#0d6bf2', '#d97000', '#1f9d45', '#a045d6', '#e02f62', '#1691a8'];

function compareView() {
  ui.cmp ??= db.players.slice(0, 2).map(p => p.id);
  const chosen = db.players.filter(p => ui.cmp.includes(p.id)), color = p => COLORS[chosen.indexOf(p)];
  const all = chosen.map(p => L.stats(p.id, !ui.shared ? db.games : db.games.filter(g =>
    g.results.some(r => r.playerID === p.id) && g.results.some(r => r.playerID !== p.id && ui.cmp.includes(r.playerID)))));
  const metric = (title, get, fmt = String, better = 1) => {
    const v = all.map(get), present = v.filter(x => x != null);
    const best = better && new Set(present).size > 1 ? (better > 0 ? Math.max : Math.min)(...present) : null;
    return `<div class="item metric"><div class="small dim">${title}</div><div class="vals num">${v.map((x, i) =>
      `<span style="${x != null && x === best ? `background:${COLORS[i]};color:#fff` : `color:${COLORS[i]}`}">${x == null ? '–' : fmt(x)}</span>`).join('')}</div></div>`;
  };
  const names = `<div class="item"><div class="vals grow" style="margin:0">${chosen.map(p => `<span class="small b" style="color:${color(p)}">${esc(p.name)}</span>`).join('')}</div></div>`;
  const section = (title, ...rows) => head(title) + list([names, ...rows]);
  const x = f => s => s.x01Games ? f(s) : null, c = f => s => s.cricketGames ? f(s) : null, two = v => fix(v, 2);
  return subpage('Vergleich', head('Spieler auswählen', `${chosen.length} von max. 6`)
    + list(db.players.map(p => { const on = chosen.includes(p); return `<button class="item" aria-pressed="${on}" ${act('toggleCmp', p.id)}><span class="dot" style="${on ? `background:${color(p)};color:#fff;border:0` : ''}">${on ? icon('check') : ''}</span><span class="cut">${esc(p.name)}</span></button>`; }))
    + '<div style="height:16px"></div>' + seg('setShared', [[false, 'Alle Spiele'], [true, 'Nur gegeneinander']], ui.shared)
    + foot(ui.shared ? 'Es zählen nur Spiele, in denen ein Spieler gegen mindestens einen der anderen ausgewählten Spieler gespielt hat.' : 'Es zählen alle gespeicherten Spiele der Spieler.')
    + (chosen.length < 2 ? foot('<b>Wähle mindestens zwei Spieler aus.</b>')
      : section('Allgemein', metric('Spiele', s => s.games, String, 0), metric('Siege', s => s.wins), metric('Siegquote', s => s.games ? s.winRate : null, pct), metric('Gewonnene Legs', s => s.legsWon), metric('Gewonnene Sätze', s => s.setsWon))
      + (all.some(s => s.x01Games) ? section('X01', metric('Siege', x(s => s.x01Wins)), metric('Ø 3-Dart-Average', x(s => s.average), avg), metric('Bester Spiel-Average', x(s => s.bestAvg), avg), metric('Höchste Aufnahme', x(s => s.highest)),
        metric('Höchstes Checkout', s => s.checkout || null), metric('Bestes Leg (Pfeile)', s => s.bestLeg, String, -1), metric('180er', x(s => s.c180)), metric('140+', x(s => s.c140)), metric('100+', x(s => s.c100))) : '')
      + (all.some(s => s.cricketGames) ? section('Cricket', metric('Siege', c(s => s.cricketWins)), metric('Ø MPR', c(s => s.mpr), two), metric('Bester MPR', c(s => s.bestMpr), two)) : '')
      + (all.some(s => s.clockGames) ? section('Around the Clock', metric('Siege', s => s.clockGames ? s.clockWins : null), metric('Schnellste Runde (Pfeile)', s => s.bestClock, String, -1)) : '')));
}

// MARK: Historie

function historyView() {
  if (!db.games.length) return page('Spielhistorie', empty('clock', 'Noch keine Spiele', 'Beendete Spiele erscheinen hier.'));
  const short = (g, r) => ({ cricket: `MPR ${avg(L.resMpr(r))}`, clock: `${r.dartsThrown} Pfeile` }[g.mode] ?? `Ø ${avg(L.resAverage(r))}`)
    + (L.hasSets(g) ? ` (${r.setsWon ?? 0} ${r.setsWon === 1 ? 'Satz' : 'Sätze'})` : L.usesLegs(g) ? ` (${r.legsWon ?? 0} ${r.legsWon === 1 ? 'Leg' : 'Legs'})` : '');
  return page('Spielhistorie', list(db.games.map(g => `<button class="item" ${act('go', 'game', g.id)}><span class="grow">
    <div class="small dim">${date(g.date, 'medium')}</div><div class="b cut"><span class="gold">${icon('trophy')}</span> ${esc(g.results.find(r => r.won)?.name)} gewinnt</div>
    <div class="small dim">${g.tournament ? `🏆 ${esc(g.tournament)} · ` : ''}${esc(L.modeText(g))}</div>
    <div class="small dim">${g.results.map(r => `${esc(r.name)} ${short(g, r)}`).join(' · ')}</div></span>${icon('chev', 'chev')}</button>`)));
}

function gameDetail(id) {
  const g = db.games.find(x => x.id === id), mode = g.mode ?? 'x01';
  return subpage('Spiel', list([kv('Datum', date(g.date, 'long')), kv('Modus', L.modeText(g)), g.tournament ? kv('Turnier', g.tournament) : ''])
    + g.results.map(r => head(esc(r.name) + (r.won ? ` <span class="gold">${icon('trophy')}</span>` : '')) + list([
      L.hasSets(g) ? kv('Gewonnene Sätze', r.setsWon ?? 0) : '', L.usesLegs(g) ? kv('Gewonnene Legs', r.legsWon ?? 0) : '',
      ...{
        x01: () => [kv('3-Dart-Average', avg(L.resAverage(r))), kv('Geworfene Pfeile', r.dartsThrown), kv('Höchste Aufnahme', r.highestTurn), kv('180 / 140+ / 100+', `${r.count180} / ${r.count140} / ${r.count100}`),
          r.checkout ? kv('Höchstes Checkout', r.checkout) : '', r.won ? '' : kv('Rest im letzten Leg', r.finalScore), kv('Überworfen', r.busts + '×')],
        cricket: () => [kv('MPR (Marks pro Runde)', fix(L.resMpr(r), 2)), kv('Marks', r.marks ?? 0), kv('Geworfene Pfeile', r.dartsThrown), kv('Punkte im letzten Leg', r.finalScore)],
        clock: () => [kv('Geworfene Pfeile', r.dartsThrown), r.bestLegDarts ? kv('Schnellste Runde', `${r.bestLegDarts} Pfeile`) : kv('Geschafft im letzten Leg', `${r.finalScore} von 21`)],
      }[mode]()])).join('')
    + `<div style="height:24px"></div>` + list([`<button class="item red" ${act('deleteGame', id)}>Spiel löschen</button>`]));
}

// MARK: Turniere

function tournamentsView() {
  const row = t => `<button class="item" ${act('go', 'tournament', t.id)}><span class="${t.champion ? 'gold' : 'brand'}" style="font-size:22px">${icon('trophy')}</span><span class="grow"><div class="b cut">${esc(t.name)}</div>
    <div class="small dim">${L.FORMATS[t.format].title} · ${spieler(t.players.length)} · ${L.gameText(t.settings)}</div><div class="small b ${t.champion ? '' : 'brand'}">${esc(L.tProgress(t))}</div></span>${icon('chev', 'chev')}</button>`;
  const open = db.tournaments.filter(t => !t.champion), done = db.tournaments.filter(t => t.champion);
  return page('Turniere', db.tournaments.length
    ? (open.length ? head('Laufend') + list(open.map(row)) : '') + (done.length ? head('Beendet') + list(done.map(row)) : '')
    : empty('trophy', 'Noch keine Turniere', 'K.O.-System, Jeder gegen jeden oder Gruppen mit anschließendem K.O.', `<button class="cta" ${act('newTournament')}>Turnier erstellen</button>`),
    `<button class="round" aria-label="Neues Turnier" ${act('newTournament')}>${icon('plus')}</button>`);
}

const draftReady = d => d.selected.length >= L.FORMATS[d.format].min(d.groupCount) && d.name.trim() !== '';

function newTournamentView() {
  const d = ui.draft, f = L.FORMATS[d.format];
  return subpage('Neues Turnier', head('Name') + list([`<div class="item"><input type="text" id="tname" maxlength="40" aria-label="Name des Turniers" value="${esc(d.name)}"></div>`])
    + head(`Format: ${f.title}`) + seg('setFormat', Object.entries(L.FORMATS).map(([k, v]) => [k, v.short]), d.format)
    + (d.format === 'groupsKO' ? head('Anzahl Gruppen') + seg('setGroups', [[2, '2'], [3, '3'], [4, '4']], d.groupCount) + head('Weiter pro Gruppe') + seg('setAdvance', [[1, '1'], [2, '2']], d.advancePerGroup) : '')
    + foot(f.text) + head('Spielmodus') + settingsEditor(d.settings)
    + head('Teilnehmer', `${d.selected.length} (mind. ${f.min(d.groupCount)})`)
    + list([...allProfiles(d.bots).map(p => playerRow(p, d.selected.indexOf(p.id) + 1, 'toggleEntrant')),
      `<button class="item brand" ${act('addPlayer', true)}>${icon('adduser')} Neuer Spieler</button>`, `<button class="item brand" ${act('addBot')}>${icon('cpu')} Bot hinzufügen</button>`])
    + head('Auslosung') + seg('setDraw', [[true, 'Zufällig'], [false, 'Nach Setzliste']], d.shuffle)
    + foot(d.shuffle ? 'Paarungen und Gruppen werden ausgelost.' : 'Die Reihenfolge, in der du die Spieler antippst, ist die Setzliste (Nr. 1 trifft erst spät auf Nr. 2).'),
    `<button class="pill" id="create" ${draftReady(d) ? '' : 'disabled'} ${act('createTournament')}>Erstellen</button>`);
}

function tournamentView(id) {
  const t = db.tournaments.find(x => x.id === id), next = L.playable(t), n = i => esc(L.tName(t, i));
  const stage = m => L.isKO(m) ? L.roundName(t, m.round) : (t.format === 'roundRobin' ? '' : L.groupName(t, m.group) + ' · ') + `Spieltag ${m.round + 1}`;
  const result = m => {
    const side = i => `<span class="grow cut ${i != null && i === m.winner ? 'b' : 'dim'}">${i == null ? (m.isBye ? '' : 'offen') : n(i)}</span>`;
    const [a, b] = m.isBye ? [m.winner, null] : [m.home, m.away];
    return `<div class="item result">${side(a)}<span class="score num">${m.isBye ? '<span class="small dim">Freilos</span>' : m.homeScore != null ? `<b>${m.homeScore} : ${m.awayScore}</b>` : '–'}</span>${side(b)}</div>`;
  };
  const table = g => {
    const up = t.format === 'groupsKO' ? t.advancePerGroup : t.champion ? 1 : 0;
    return `<div class="item"><table><tr><th>#</th><th>Spieler</th><th>Sp</th><th>S</th><th>N</th><th>${L.hasSets(t.settings) ? 'Sätze' : 'Legs'}</th><th>Pkt</th></tr>${L.standings(t, g).map((r, i) =>
      `<tr><td><span class="dot ${i < up ? 'on' : ''}">${i + 1}</span></td><td>${n(r.id)}</td><td>${r.played}</td><td>${r.won}</td><td>${r.lost}</td><td>${r.plus}:${r.minus}</td><td><b>${r.won * 2}</b></td></tr>`).join('')}</table></div>`;
  };
  return subpage(t.name, (t.champion ? `<div class="list" style="text-align:center;padding:20px;margin-bottom:16px"><div style="font-size:48px">🏆</div><div class="b" style="font-size:26px">${n(t.champion)}</div><div class="dim">gewinnt ${esc(t.name)}</div></div>` : '')
    + list([kv('Format', L.FORMATS[t.format].title), kv('Spielmodus', L.modeText(t.settings)), t.champion ? '' : kv('Stand', L.tProgress(t))])
    + (next.length ? head('Nächste Spiele') + list(next.map(m => `<button class="item" ${act('playMatch', t.id, m.id)}><span class="grow"><div class="b cut">${n(m.home)} – ${n(m.away)}</div><div class="small dim">${stage(m)}</div></span><span class="cta small">${icon('play', 'solid')} Spielen</span></button>`))
      + foot('Der zuerst genannte Spieler hat den ersten Anwurf.') : '')
    + L.koRounds(t).map((ms, r) => head(L.roundName(t, r)) + list(ms.map(result))).reverse().join('')
    + t.groups.map((_, g) => head(L.groupName(t, g)) + list([table(g), ...t.matches.filter(m => m.group === g && m.winner != null).map(result)])).join('')
    + '<div style="height:24px"></div>' + list([`<button class="item red" ${act('deleteTournament', id)}>Turnier löschen</button>`]));
}

// MARK: Spielbildschirm

function gameView() {
  const m = match, g = m.leg, s = m.settings, bot = L.botOnTurn(m), live = g.winner === null;
  const legs = p => { const b = L.badgeText(m, p.id); return b ? `<span class="legs num">${b}</span>` : ''; };
  const slots = (labels, extra = '', off = []) => `<div class="slots">${[0, 1, 2].map(i => `<span class="${off[i] ? 'off' : ''}">${labels[i] ?? '–'}</span>`).join('')}${extra}</div>`;
  const zero = `<button class="zero" aria-label="0, daneben" ${act('dart', 0, 1)}>0</button>`;
  // Double und Triple gelten für den nächsten Pfeil, nochmal antippen schaltet sie wieder aus.
  const pad = numbers => {
    const key = (t, n, mult) => `<button class="${mult ? 'fix' : ''}" ${act('dart', n, mult)}>${t}</button>`;
    const keys = [...numbers.map(n => key(n, n, null)), key('25', 25, 1)];
    let rows = '';
    for (let i = 0; i < keys.length; i += 7) rows += `<div>${keys.slice(i, i + 7).join('')}</div>`;
    return `<div class="pad ${ui.mult > 1 ? 'm' + ui.mult : ''}">${rows}<div class="mul">${zero}${key('Bull', 25, 2)}${[2, 3].map(i =>
      `<button class="mk m${i} ${ui.mult === i ? 'on' : ''}" aria-pressed="${ui.mult === i}" ${act('mult', i)}>${i === 2 ? 'Double' : 'Triple'}</button>`).join('')}</div></div>`;
  };
  let body;
  if (g.type === 'x01') {
    const row = (p, i) => {
      const cur = live && i === g.current, darts = p.last.map(L.label).join(' · ');
      const info = !p.last.length ? (p.opened ? '&nbsp;' : 'Muss erst eröffnen') : p.lastBust ? `<span class="red">Überworfen! (${darts})</span>`
        : !p.opened ? `Noch nicht eröffnet (${darts})` : `Letzte Aufnahme: ${p.lastTotal} (${darts})`;
      return `<div class="prow ${cur ? 'cur' : ''}"><div class="grow"><div class="names"><b class="cut">${esc(p.name)}</b><span class="avg num">Ø ${p.darts ? avg(L.average(p)) : '–'}</span>${legs(p)}</div><div class="small dim cut">${info}</div></div>
        <span class="score">${cur ? L.remaining(g) : p.score}</span></div>`;
    };
    const way = live && g.players[g.current].opened ? L.checkout(L.remaining(g), 3 - g.turn.length, g.checkOut) : null;
    body = `<div class="players">${g.players.map(row).join('')}</div>${slots(g.turn.map(L.label), `<b class="num">= ${L.turnTotal(g)}</b>`, g.turn.map((d, i) => g.points[i] === 0 && L.value(d) > 0))}
      <div class="co">${way ? 'Checkout: ' + way.map(L.label).join(' – ') : ''}</div>${pad(Array.from({ length: 20 }, (_, i) => i + 1))}`;
  } else if (g.type === 'cricket') {
    const cur = i => live && i === g.current ? 'cur' : '';
    body = `<div class="board" style="grid-template-columns:44px repeat(${g.players.length},minmax(${g.players.length > 5 ? 52 : 0}px,1fr))"><div class="lab"></div>
      ${g.players.map((p, i) => `<div class="ph ${cur(i)}"><span class="cut">${esc(p.name)}</span><b class="num">${p.score}</b><span class="dim" style="font-size:11px;font-weight:400">MPR ${avg(L.mpr(p))}</span>${legs(p)}</div>`).join('')}
      ${L.CRICKET.map(t => `<div class="lab ${L.isDead(g, t) ? 'dead' : ''}">${t === 25 ? 'Bull' : t}</div>` + g.players.map((p, i) => {
        const k = L.marksOn(p, t);
        return `<div class="${cur(i)}" aria-label="${k} Treffer">${k >= 3 ? `<span class="green">${icon('check')}</span>` : k ? icon(k === 2 ? 'x' : 'slash') : ''}</div>`;
      }).join('')).join('')}</div>${slots(g.turn.map(L.label), `<b class="cut" style="font-size:15px">${esc(g.players[g.current].name)}</b>`)}${pad([15, 16, 17, 18, 19, 20])}`;
  } else {
    const p = g.players[g.current];
    body = `<div class="players">${g.players.map((q, i) => `<div class="prow ${live && i === g.current ? 'cur' : ''}"><div class="grow"><div class="names"><b class="cut">${esc(q.name)}</b>${legs(q)}</div><div class="bar"><i style="width:${q.progress / 21 * 100}%"></i></div></div><span class="score">${L.clockLabel(q)}</span></div>`).join('')}</div>
      ${slots(g.turn.map(h => ['0', '✓', '✓ D', '✓ T'][h]))}<div class="aim"><span class="dim b">${esc(p.name)} wirft auf</span><b>${L.clockLabel(p)}</b></div>
      <div class="big">${zero}${(L.clockTarget(p) ?? 25) === 25 ? `<button class="hit" ${act('dart', 25, 1)}>${icon('check')} Treffer</button>`
        : ['Single', 'Double', 'Triple'].map((t, i) => `<button class="hit m${i + 1}" ${act('dart', L.clockTarget(p) ?? 0, i + 1)}>${t}<small>weiter: ${L.clockNext(p, i + 1)}</small></button>`).join('')}</div>`;
  }
  return `<div class="game"><div><header><button class="pill" ${act('quit')}>Beenden</button><h2>${L.gameText(s)}</h2><button class="round" aria-label="Rückgängig" ${run.events.length ? '' : 'disabled'} ${act('undo')}>${icon('undo')}</button></header>
    ${L.usesLegs(s) ? `<div class="small dim b" style="text-align:center">${L.progressText(m)} · ${L.formatText(s)}</div>` : ''}
    <div class="${bot || !live ? 'locked' : ''}" style="display:contents">${body}</div>
    ${bot ? `<div class="botnote">${icon('cpu')} ${esc(L.onTurn(m).name)} wirft …</div>` : ''}</div></div>`;
}

function startGame(settings, profiles, extra = {}) {
  run = { settings: { ...settings }, profiles, events: [], startedAt: L.nowRef(), ...extra };
  ui.mult = 1;
  refreshGame();
}
function endGame() { run = match = null; write(RUN, null); clearTimeout(botTimer); wake?.release().catch(() => {}); wake = null; render(); }

/** Stand aus den Ereignissen berechnen, sichern, anzeigen und ggf. den Bot werfen lassen. */
function refreshGame() {
  match = L.replay(run.settings, run.profiles, run.events);
  write(RUN, run);
  render();
  document.querySelector('.prow.cur')?.scrollIntoView({ block: 'nearest' });
  keepAwake();
  clearTimeout(botTimer);
  const bot = L.botOnTurn(match);
  if (bot) botTimer = setTimeout(() => { const d = L.botDart(match.leg, bot); push([d.n, d.m]); }, 750);
  else if (L.legWinner(match)) showWinner();
}
function push(e) { run.events.push(e); refreshGame(); }

/** Rückgängig springt über die Pfeile des Bots bis zum letzten eigenen Pfeil zurück. */
function undo() {
  if (!run.events.length) return;
  do run.events.pop(); while (run.events.length && L.botOnTurn(L.replay(run.settings, run.profiles, run.events)));
  ui.mult = 1;
  refreshGame();
}

async function showWinner() {
  const m = match, g = m.leg, w = L.matchWinner(m), sw = L.setWinner(m), p = g.players[g.winner];
  const title = w ? `${p.name} gewinnt! 🎯` : sw && L.hasSets(m.settings) ? `${p.name} gewinnt Satz ${m.setNumber}` : `${p.name} gewinnt ${L.progressText(m)}`;
  const text = [L.usesLegs(m.settings) ? L.standingText(m) : '',
    { x01: () => `Checkout: ${p.checkout} · Ø ${avg(L.average(p))} · ${p.darts} Pfeile`, cricket: () => `${p.score} Punkte · MPR ${fix(L.mpr(p), 2)} · ${p.darts} Pfeile`, clock: () => `Geschafft in ${p.darts} Pfeilen` }[g.type](),
    w ? 'Das Spiel wird in der Historie gespeichert.' : ''].filter(Boolean).join('\n');
  const fixIt = ['Letzten Pfeil korrigieren'];
  const buttons = !w ? [[sw && L.hasSets(m.settings) ? 'Nächster Satz' : 'Nächstes Leg', 'main'], fixIt]
    : run.tid ? [['Ergebnis übernehmen', 'main'], fixIt] : [['Fertig', 'main'], ['Revanche'], fixIt];
  const { i } = await ask({ title, text, buttons, cancel: false });
  if (i === buttons.length - 1) return undo();
  if (!w) return push(0);
  const t = db.tournaments.find(x => x.id === run.tid);
  db.games.unshift(L.makeRecord(m, run.startedAt, t?.name));
  if (t) {
    const tm = t.matches.find(x => x.id === run.mid), score = id => L.hasSets(m.settings) ? L.setsWon(m, id) : L.totalLegsWon(m, id);
    L.recordResult(t, tm.id, score(tm.home), score(tm.away), w);
  }
  save();
  i === 1 ? startGame(run.settings, run.profiles) : endGame();
}

/** Bildschirm während des Spiels anlassen (wenn der Browser es kann). */
async function keepAwake() {
  if (!run || wake || document.hidden) return;
  try { wake = await navigator.wakeLock?.request('screen') ?? null; wake?.addEventListener('release', () => { wake = null; }); } catch { /* nicht unterstützt */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) keepAwake(); });

// MARK: Aktionen

const picker = () => ui.sub?.view === 'newT' ? { o: ui.draft, max: 32 } : { o: ui, max: 8 };
const toggleIn = (arr, x, max) => { const i = arr.indexOf(x); if (i >= 0) arr.splice(i, 1); else if (arr.length < max) arr.push(x); };
const botButtons = L.BOTS.map(b => [`${L.botTitle(b)} (${L.botHint(b)})`]);
const freeBotName = (bots, level) => { let n = 1, name; do name = `Bot ${L.botTitle(level)}${n > 1 ? ' ' + n : ''}`; while (n++ && bots.some(b => b.name === name)); return name; };
const full = max => ask({ title: `Mehr als ${max} Spieler gehen nicht.`, buttons: [['OK']] });

const actions = {
  tab(t) { ui.tab = t; ui.sub = ui.open = null; render(true); },
  go(view, id) { ui.sub = { view, id, y: scrollY }; render(true); },
  back() { const y = ui.sub?.y ?? 0; ui.sub = ui.open = null; render(); scrollTo(0, y); },

  openTile(k) { ui.open = ui.open === k ? null : k; render(); const o = $('.opts .on'); if (o) o.parentNode.scrollTop = o.offsetTop - 92; },
  setOption(k, v) { target()[k] = v; ui.open = null; saveSettings(); render(); },
  setMode(v) { target().mode = v; ui.open = null; saveSettings(); render(); },

  async togglePlayer(id) {
    const bot = ui.bots.find(b => b.id === id);
    if (!bot) { if (ui.selected.length >= 8 && !ui.selected.includes(id)) return full(8); toggleIn(ui.selected, id, 8); return render(); }
    const { i } = await ask({ title: bot.name, text: 'Schwierigkeit ändern oder Bot entfernen', buttons: [...botButtons, ['Bot entfernen', 'danger']] });
    if (i === 3) { ui.bots = ui.bots.filter(b => b !== bot); ui.selected = ui.selected.filter(x => x !== id); }
    else if (i >= 0 && L.BOTS[i] !== bot.bot) { bot.name = freeBotName(ui.bots.filter(b => b !== bot), L.BOTS[i]); bot.bot = L.BOTS[i]; }
    render();
  },
  shuffle() { shuffle(ui.selected); render(); },
  async addBot() {
    const { o, max } = picker();
    if (o.selected.length >= max) return full(max);
    const { i } = await ask({ title: 'Wie stark soll der Bot sein?', buttons: [...botButtons, ['Abbrechen']] });
    if (i < 0 || i > 2) return;
    const bot = { id: L.uuid(), name: freeBotName(o.bots, L.BOTS[i]), bot: L.BOTS[i] };
    o.bots.push(bot); o.selected.push(bot.id); render();
  },
  async addPlayer(select) {
    const { i, text } = await ask({ title: 'Neuer Spieler', input: '', buttons: [['Hinzufügen', 'main'], ['Abbrechen']] });
    if (i !== 0 || !text) return;
    const p = { id: L.uuid(), name: text }; db.players.push(p); save();
    if (select) { const { o, max } = picker(); toggleIn(o.selected, p.id, max); }
    render();
  },
  async editPlayer(id) {
    const p = db.players.find(x => x.id === id);
    const { i, text } = await ask({ title: 'Spieler umbenennen', input: p.name, buttons: [['Speichern', 'main'], ['Spieler löschen', 'danger'], ['Abbrechen']] });
    if (i === 0 && text) p.name = text;
    else if (i === 1 && await confirmDelete(`${p.name} löschen?`, 'Die Statistik dieses Spielers ist dann nicht mehr sichtbar. Gespielte Spiele bleiben in der Historie.')) db.players = db.players.filter(x => x !== p);
    else return;
    ui.cmp = null; save(); render();
  },

  start() { const p = pick(ui.selected, ui.bots); if (p.length) startGame(ui.settings, p.map(x => ({ ...x }))); },
  mult(v) { ui.mult = ui.mult === v ? 1 : v; render(); },
  dart(n, m) { if (dialogOpen || L.botOnTurn(match) || L.legWinner(match)) return; m ??= ui.mult; ui.mult = 1; push([n, m]); },
  undo,
  async quit() {
    clearTimeout(botTimer);
    const { i } = await ask({ title: 'Spiel beenden?', text: 'Abgebrochene Spiele werden nicht gespeichert.', buttons: [['Spiel beenden', 'danger'], ['Weiterspielen']] });
    i === 0 ? endGame() : refreshGame();
  },

  toggleCmp(id) { toggleIn(ui.cmp, id, 6); render(); },
  setShared(v) { ui.shared = v; render(); },
  async deleteGame(id) {
    if (!await confirmDelete('Spiel löschen?', 'Es zählt dann auch nicht mehr in der Statistik.')) return;
    db.games = db.games.filter(g => g.id !== id); save(); actions.back();
  },

  newTournament() {
    ui.draft = { name: `Turnier ${new Date().toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`, format: 'knockout', groupCount: 2, advancePerGroup: 2, settings: { ...ui.settings }, selected: [], bots: [], shuffle: true };
    actions.go('newT');
  },
  setFormat(v) { ui.draft.format = v; render(); }, setGroups(v) { ui.draft.groupCount = v; render(); },
  setAdvance(v) { ui.draft.advancePerGroup = v; render(); }, setDraw(v) { ui.draft.shuffle = v; render(); },
  toggleEntrant(id) {
    const d = ui.draft;
    if (d.selected.length >= 32 && !d.selected.includes(id)) return full(32);
    toggleIn(d.selected, id, 32); d.bots = d.bots.filter(b => b.id !== id || d.selected.includes(id)); render();
  },
  createTournament() {
    const d = ui.draft;
    if (!draftReady(d)) return;
    const players = pick(d.selected, d.bots).map(p => ({ ...p }));
    if (d.shuffle) shuffle(players);
    const t = L.newTournament({ ...d, name: d.name.trim(), players });
    db.tournaments.unshift(t); save(); ui.draft = null; ui.sub = { view: 'tournament', id: t.id }; ui.open = null; render(true);
  },
  playMatch(tid, mid) {
    const t = db.tournaments.find(x => x.id === tid), m = t.matches.find(x => x.id === mid);
    startGame(t.settings, [L.tPlayer(t, m.home), L.tPlayer(t, m.away)], { tid, mid });
  },
  async deleteTournament(id) {
    if (!await confirmDelete('Turnier löschen?', 'Die gespielten Spiele bleiben in der Historie.')) return;
    db.tournaments = db.tournaments.filter(t => t.id !== id); save(); actions.back();
  },

  privacy() {
    ask({ title: 'Datenschutz', buttons: [['OK', 'main']], text: `Privates Projekt ohne Werbung, Cookies, Tracking und Anmeldung.

Namen, Spiele und Statistiken werden nur im Speicher dieses Geräts abgelegt und nicht übertragen. Du kannst sie jederzeit in der App löschen.

Die Seite liegt bei GitHub Pages (GitHub, Inc., USA). Beim Aufruf verarbeitet GitHub technisch bedingt deine IP-Adresse. Mehr dazu in der Datenschutzerklärung von GitHub.` });
  },
  async exportData() {
    const name = `dart-zaehler-sicherung-${new Date().toLocaleDateString('sv')}.json`;
    const file = new File([JSON.stringify(db)], name, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  },
  importData() {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    input.onchange = async () => {
      let d = null;
      try { d = JSON.parse(await input.files[0].text()); } catch { /* unten gemeldet */ }
      if (!validBackup(d)) return ask({ title: 'Das ist keine Sicherung', text: 'Die Datei passt nicht zum Dart-Zähler. Deine Daten sind unverändert.', buttons: [['OK']] });
      const { i } = await ask({ title: 'Sicherung laden?', buttons: [['Ersetzen', 'danger'], ['Abbrechen']],
        text: `In der Datei: ${spieler(d.players.length)}, ${d.games.length} Spiele, ${d.tournaments?.length ?? 0} Turniere.\n\nDas ersetzt die Daten auf diesem Gerät (${spieler(db.players.length)}, ${db.games.length} Spiele).` });
      if (i !== 0) return;
      Object.assign(db, { players: d.players, games: d.games, tournaments: d.tournaments ?? [] });
      ui.cmp = null; ui.selected = [];
      if (save()) ask({ title: 'Sicherung geladen ✓', buttons: [['OK']] });
      render();
    };
    input.click();
  },
};
const saveSettings = () => { if (target() === ui.settings) write('dartzaehler.einstellungen', ui.settings); };
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }

// MARK: Anzeige

const TABS = [['play', 'Spielen', 'target', setupView], ['cups', 'Turniere', 'trophy', tournamentsView], ['players', 'Spieler', 'people', playersView], ['stats', 'Statistik', 'chart', statsView], ['history', 'Historie', 'clock', historyView]];
const SUBS = { compare: compareView, player: playerStatsView, game: gameDetail, tournament: tournamentView, newT: newTournamentView };

function render(top = false) {
  const scroller = $('.players')?.scrollTop ?? 0;
  $('#app').innerHTML = match ? gameView()
    : (ui.sub ? SUBS[ui.sub.view](ui.sub.id) : TABS.find(t => t[0] === ui.tab)[3]())
      + `<nav>${TABS.map(([k, t, i]) => `<button class="${k === ui.tab ? 'on' : ''}" ${act('tab', k)}>${icon(i)}${t}${k === 'history' && db.games.length ? `<i>${db.games.length}</i>` : ''}</button>`).join('')}</nav>`;
  if ($('.players')) $('.players').scrollTop = scroller;
  if (top) scrollTo(0, 0);
}

$('#app').addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) actions[b.dataset.act](...JSON.parse(b.dataset.args));
});
$('#app').addEventListener('input', e => {
  if (e.target.id !== 'tname') return;
  ui.draft.name = e.target.value;
  $('#create').disabled = !draftReady(ui.draft);
});

// Reihenfolge der Spieler durch Ziehen am Griff ändern.
$('#app').addEventListener('pointerdown', e => {
  const grip = e.target.closest('.grip');
  if (!grip) return;
  e.preventDefault();
  const row = grip.closest('.item'), box = row.parentNode;
  let startY = e.clientY;
  row.classList.add('drag');
  const move = ev => {
    if (ev.pointerId !== e.pointerId) return;
    let dy = ev.clientY - startY;
    const prev = row.previousElementSibling, next = row.nextElementSibling;
    if (dy < 0 && prev?.dataset.drag && -dy > prev.offsetHeight / 2) { startY -= prev.offsetHeight; dy += prev.offsetHeight; box.insertBefore(row, prev); }
    else if (dy > 0 && next?.dataset.drag && dy > next.offsetHeight / 2) { startY += next.offsetHeight; dy -= next.offsetHeight; box.insertBefore(next, row); }
    row.style.transform = `translateY(${dy}px)`;
  };
  const up = ev => {
    if (ev.pointerId !== e.pointerId) return;
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    ui.selected = [...box.querySelectorAll('[data-drag]')].map(x => x.dataset.drag);
    render();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});

// Ein unterbrochenes Spiel geht nach dem Neustart genau dort weiter.
if (run) { try { refreshGame(); } catch { endGame(); } } else render();

// Offline-Betrieb; beim Entwickeln am Mac nur mit ?sw=1.
if ('serviceWorker' in navigator && (location.hostname !== 'localhost' || location.search.includes('sw=1'))) navigator.serviceWorker.register('sw.js').catch(() => {});

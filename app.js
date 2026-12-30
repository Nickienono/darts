'use strict';
/* =========================================================
   DART TRAINER — spellen, stats en camera-detectie
   ========================================================= */

// ---------- basis ----------
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
// officiële maten in mm vanaf het midden
const RINGS = { bull: 6.35, obull: 15.9, tIn: 99, tOut: 107, dIn: 162, dOut: 170 };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
};

// z = 'i' (binnenste single, tussen bull en triple) of 'o' (buitenste single, tussen triple en double)
function mkDart(n, m, z) {
  if (!n) return { n: 0, m: 0, score: 0, label: 'Mis', dbl: false };
  if (n === 25) { m = m >= 2 ? 2 : 1; return { n, m, score: 25 * m, label: m === 2 ? 'Bull' : '25', dbl: m === 2 }; }
  return { n, m, score: n * m, label: (m === 3 ? 'T' : m === 2 ? 'D' : '') + n, dbl: m === 2, z: m === 1 ? (z || '') : '' };
}
const mkHit = ok => ({ n: -1, m: 0, score: 0, label: ok ? '✓' : '✗', dbl: false, hit: ok });

// punt op het bord (mm, y omhoog) -> score
function boardScore(x, y) {
  const r = Math.hypot(x, y);
  if (r <= RINGS.bull) return mkDart(25, 2);
  if (r <= RINGS.obull) return mkDart(25, 1);
  if (r > RINGS.dOut) return mkDart(0, 0);
  const a = Math.atan2(x, y) * 180 / Math.PI;
  const n = ORDER[Math.floor(((a + 369) % 360) / 18)];
  const m = (r >= RINGS.tIn && r <= RINGS.tOut) ? 3 : (r >= RINGS.dIn ? 2 : 1);
  return mkDart(n, m, r < RINGS.tIn ? 'i' : 'o');
}

// ---------- vakken (voor Vak-training) ----------
function zoneOpts(n) {
  return n === 25
    ? [['all', 'Bull + 25'], ['bull', 'Bull (rood)'], ['25', '25 (groen)']]
    : [['o', 'Buiten'], ['i', 'Binnen'], ['t', 'Triple'], ['d', 'Double'], ['all', 'Heel vak']];
}
function zoneLabel(n, z) {
  if (n === 25) return { all: 'Bull + 25', bull: 'Bull (rood)', '25': '25 (groen)' }[z];
  return { o: `${n} buiten (tussen triple en double)`, i: `${n} binnen (tussen bull en triple)`,
    t: `Triple ${n}`, d: `Double ${n}`, all: `Heel vak ${n}` }[z];
}
function zoneShort(n, z) {
  if (n === 25) return z === '25' ? '25' : 'BULL';
  return { o: `${n}`, i: `${n}`, t: `T${n}`, d: `D${n}`, all: `${n}` }[z];
}
function zoneRadii(n, z) {
  if (n === 25) return z === 'bull' ? [0, RINGS.bull] : z === '25' ? [RINGS.bull, RINGS.obull] : [0, RINGS.obull];
  return { o: [RINGS.tOut, RINGS.dIn], i: [RINGS.obull, RINGS.tIn], t: [RINGS.tIn, RINGS.tOut],
    d: [RINGS.dIn, RINGS.dOut], all: [RINGS.obull, RINGS.dOut] }[z];
}
function sectorPath(r0, r1, a0, a1) {
  const P = (r, a) => `${(r * Math.sin(a)).toFixed(1)},${(-r * Math.cos(a)).toFixed(1)}`;
  return `M${P(r1, a0)}A${r1},${r1} 0 0 1 ${P(r1, a1)}L${P(r0, a1)}A${r0},${r0} 0 0 0 ${P(r0, a0)}Z`;
}
function boardSVG(n, z) {
  const rad = d => d * Math.PI / 180;
  let h = '';
  ORDER.forEach((num, i) => {
    h += `<path d="${sectorPath(RINGS.obull, RINGS.dOut, rad(i * 18 - 9), rad(i * 18 + 9))}" fill="${i % 2 ? '#1a1a1a' : '#2c2c2c'}"/>`;
    h += `<text x="${(192 * Math.sin(rad(i * 18))).toFixed(1)}" y="${(-192 * Math.cos(rad(i * 18))).toFixed(1)}">${num}</text>`;
  });
  h += `<circle r="${RINGS.obull}" fill="#2c2c2c"/>`;
  for (const r of [RINGS.bull, RINGS.obull, RINGS.tIn, RINGS.tOut, RINGS.dIn, RINGS.dOut]) h += `<circle r="${r}" fill="none" stroke="#555" stroke-width="1"/>`;
  const [r0, r1] = zoneRadii(n, z);
  if (n === 25) {
    h += r0 === 0 ? `<circle r="${r1}" fill="#d71921"/>`
      : `<path fill-rule="evenodd" fill="#d71921" d="M${r1},0A${r1},${r1} 0 1 1 ${-r1},0A${r1},${r1} 0 1 1 ${r1},0ZM${r0},0A${r0},${r0} 0 1 1 ${-r0},0A${r0},${r0} 0 1 1 ${r0},0Z"/>`;
  } else {
    const i = ORDER.indexOf(n);
    h += `<path d="${sectorPath(r0, r1, rad(i * 18 - 9), rad(i * 18 + 9))}" fill="#d71921"/>`;
  }
  return `<svg class="mini-board" viewBox="-215 -215 430 430" aria-hidden="true">${h}</svg>`;
}

// ---------- uitgooi-tabel (berekend, niet overgetypt) ----------
const ALL = [];
for (let n = 1; n <= 20; n++) for (let m = 1; m <= 3; m++) ALL.push(mkDart(n, m));
ALL.push(mkDart(25, 1), mkDart(25, 2));
const DOUBLES = ALL.filter(d => d.dbl);
const DBL_PREF = [20, 16, 18, 12, 10, 8, 19, 14, 6, 4, 17, 15, 13, 11, 9, 7, 5, 3, 2, 1, 25];
const finRank = d => DBL_PREF.indexOf(d.n);
const setupRank = d => d.m === 3 ? 20 - d.n : d.n === 25 ? (d.m === 1 ? 45 : 70) : d.m === 1 ? 40 - d.n : 70 - d.n;
const CHECKOUT = {};
(function buildCheckouts() {
  for (let s = 2; s <= 170; s++) {
    let best = null, bc = 1e9;
    for (const f of DOUBLES) if (f.score === s && finRank(f) < bc) { bc = finRank(f); best = [f]; }
    if (!best) for (const a of ALL) for (const f of DOUBLES) {
      if (a.score + f.score !== s) continue;
      const c = finRank(f) * 10 + setupRank(a);
      if (c < bc) { bc = c; best = [a, f]; }
    }
    if (!best) for (const a of ALL) for (const b of ALL) {
      const rest = s - a.score - b.score;
      if (rest < 2 || rest > 50) continue;
      for (const f of DOUBLES) {
        if (f.score !== rest) continue;
        const c = finRank(f) * 10 + setupRank(a) + setupRank(b);
        if (c < bc) { bc = c; best = [a, b, f]; }
      }
    }
    if (best) CHECKOUT[s] = best.map(d => d.label);
  }
})();
const CO_KEYS = Object.keys(CHECKOUT).map(Number).filter(k => k >= 41);

function mulberry32(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// ---------- weergave-helpers ----------
const fmt = (v, dec = 0) => (v == null || isNaN(v)) ? '–' : Number(v).toFixed(dec);
function slots(cur, last) {
  const dim = !cur.length && last && last.length;
  const arr = dim ? last : cur;
  let h = '';
  for (let i = 0; i < 3; i++) {
    const x = arr[i], cls = x && x.ok === true ? ' class="ok"' : x && x.ok === false ? ' class="no"' : '';
    h += `<span${cls}>${x ? x.label : '·'}</span>`;
  }
  return `<div class="slots${dim ? ' dim' : ''}">${h}</div>`;
}
const stat = (label, val) => `<div><small>${label}</small>${val}</div>`;

// ---------- spellen ----------
// Elk spel: create(opts) -> state, apply(state, dart), view(state), result(state), summary(state)
// Ongedaan maken = alles opnieuw afspelen behalve de laatste pijl.
const BOB_T = [...Array(20)].map((_, i) => i + 1).concat(25);

const GAMES = {
  zone: {
    name: 'Vak-training', desc: 'Kies een vak (bv. de 20 boven de triple) en train je raak-%.', mult: 1, pad: 'hm',
    stat: { k: 'pct', label: 'raak %', hi: true, dec: 0 },
    rules: `Kies vooraf welk stuk van het bord je wilt oefenen. Bijvoorbeeld <b>20 buiten</b>: het stuk van de 20 tussen de triple en de double.<br><br>
      Gooi elke beurt 3 pijlen op dat stuk. Tik per pijl op <b>✓ Raak</b> of <b>✗ Mis</b>. Staat de camera aan, dan leest hij zelf of je raak was.<br><br>
      Na 3 pijlen haal je ze uit het bord en wordt je <b>raak-%</b> bijgewerkt. Na het gekozen aantal beurten zie je je eindscore. In Stats zie je per vak hoe je vooruitgaat.`,
    create: o => ({ n: o.n, zone: o.zone, visits: o.visits, round: 0, cur: [], last: [], hits: 0, darts: 0, vlog: [], done: false }),
    hit(s, d) {
      if (d.hit !== undefined) return d.hit;
      const n = s.n, z = s.zone;
      if (n === 25) return d.n === 25 && (z === 'all' || (z === 'bull' && d.m === 2) || (z === '25' && d.m === 1));
      if (d.n !== n) return false;
      return z === 'all' || (z === 't' && d.m === 3) || (z === 'd' && d.m === 2) || (d.m === 1 && d.z === z);
    },
    apply(s, d) {
      const ok = this.hit(s, d);
      s.cur.push({ label: d.label, ok });
      if (s.cur.length === 3) {
        const vh = s.cur.filter(x => x.ok).length;
        s.hits += vh; s.darts += 3; s.vlog.push(vh);
        s.last = s.cur; s.cur = []; s.round++;
        if (s.round === s.visits) s.done = true;
      }
    },
    view(s) {
      const pct = s.darts ? fmt(s.hits / s.darts * 100) + '%' : '–';
      const lastV = s.vlog.length ? s.vlog[s.vlog.length - 1] + '/3' : '–';
      const hint = !s.cur.length && s.round > 0 ? 'Haal je pijlen uit het bord' : 'Gooi op het rode vak';
      return `<div class="zonehead">${boardSVG(s.n, s.zone)}<div><div class="label">Doel</div>
          <div class="zbig">${zoneShort(s.n, s.zone)}</div><div class="zsub">${zoneLabel(s.n, s.zone)}</div></div></div>
        <div class="label">Raak %</div><div class="big">${pct}</div>${slots(s.cur, s.last)}
        <div class="hint">${hint}</div>
        <div class="stats3">${stat('Beurt', Math.min(s.round + 1, s.visits) + '/' + s.visits)}${stat('Raak', s.hits + '/' + s.darts)}${stat('Vorige', lastV)}</div>`;
    },
    result: s => ({ pct: s.hits / s.darts * 100, hits: s.hits, darts: s.darts, target: zoneLabel(s.n, s.zone) }),
    summary(s) {
      const full = s.vlog.filter(v => v === 3).length;
      return `${zoneLabel(s.n, s.zone)}<br>${s.hits} van de ${s.darts} raak<br><b>${fmt(s.hits / s.darts * 100)}%</b>${full ? `<br>${full}x alle 3 raak` : ''}`;
    },
  },

  x01: {
    name: '501', desc: 'Double out. Train scoring en uitgooien.', mult: 1,
    rules: `Je begint op <b>501</b> en gooit per beurt 3 pijlen. Je score gaat eraf.<br><br>
      Je moet precies op <b>0</b> eindigen, en je laatste pijl moet een <b>dubbel</b> (of de Bull) zijn.<br><br>
      Kom je onder 0, op 1, of op 0 zonder dubbel? Dan is het <b>BUST</b>: die beurt telt niet en je gaat terug naar je score van voor de beurt.<br><br>
      De groene tekst laat zien hoe je kunt uitgooien. Je <b>gemiddelde</b> is het aantal punten per 3 pijlen.`,
    stat: { k: 'avg', label: '3-dart gem.', hi: true, dec: 1 },
    create: () => ({ rem: 501, visitStart: 501, cur: [], last: [], darts: 0, dblAtt: 0, done: false, msg: '' }),
    apply(s, d) {
      s.msg = '';
      if ((s.rem <= 40 && s.rem % 2 === 0) || s.rem === 50) s.dblAtt++;
      s.darts++; s.cur.push(d);
      const nr = s.rem - d.score;
      if (nr < 0 || nr === 1 || (nr === 0 && !d.dbl)) {
        s.msg = 'BUST'; s.rem = s.visitStart; s.last = s.cur; s.cur = []; return;
      }
      s.rem = nr;
      if (nr === 0) { s.done = true; s.last = s.cur; s.cur = []; return; }
      if (s.cur.length === 3) { s.last = s.cur; s.cur = []; s.visitStart = s.rem; }
    },
    avg: s => s.darts ? (501 - s.rem) / s.darts * 3 : 0,
    view(s) {
      const co = CHECKOUT[s.rem], left = 3 - s.cur.length;
      let hint = co && co.length <= left ? co.join(' · ') : '';
      if (s.msg) hint = '<span class="red">BUST</span>';
      const lastScore = s.last.length ? s.last.reduce((a, d) => a + d.score, 0) : '–';
      return `<div class="label">Resterend</div><div class="big">${s.rem}</div>${slots(s.cur, s.last)}
        <div class="hint">${hint}</div>
        <div class="stats3">${stat('Gem.', fmt(this.avg(s), 1))}${stat('Darts', s.darts)}${stat('Vorige', s.msg ? 0 : lastScore)}</div>`;
    },
    result: s => ({ avg: 501 / s.darts * 3, darts: s.darts, co: s.dblAtt ? 100 / s.dblAtt : 100 }),
    summary(s) { const r = this.result(s); return `Uitgegooid in ${r.darts} darts<br>Gemiddelde ${fmt(r.avg, 1)}<br>Uitgooi% ${fmt(r.co, 0)}`; },
  },

  atc: {
    name: 'Around the Clock', desc: 'Raak 1 t/m 20 en dan de bull. Zo min mogelijk darts.', mult: 1,
    rules: `Gooi op volgorde: <b>1, 2, 3 … t/m 20</b> en als laatste de <b>Bull</b>.<br><br>
      Je mag pas naar het volgende getal als je het huidige hebt geraakt. Single, double en triple tellen allemaal. Bij de Bull telt de 25 ook.<br><br>
      Doel: het rondje halen met <b>zo weinig mogelijk pijlen</b>.`,
    stat: { k: 'darts', label: 'darts', hi: false, dec: 0 },
    create: () => ({ target: 1, darts: 0, hits: 0, cur: [], last: [], done: false }),
    apply(s, d) {
      s.darts++; s.cur.push(d);
      if (d.n === s.target) {
        s.hits++;
        if (s.target === 25) s.done = true; else s.target = s.target === 20 ? 25 : s.target + 1;
      }
      if (s.cur.length === 3 || s.done) { s.last = s.cur; s.cur = []; }
    },
    view(s) {
      return `<div class="label">Doel</div><div class="big">${s.target === 25 ? 'BULL' : s.target}</div>${slots(s.cur, s.last)}
        <div class="hint">${s.target === 25 ? '25 of Bull telt' : 'Single, double of triple telt'}</div>
        <div class="stats3">${stat('Darts', s.darts)}${stat('Raak', fmt(s.darts ? s.hits / s.darts * 100 : 0) + '%')}${stat('Nog', 22 - s.hits - (s.done ? 1 : 0))}</div>`;
    },
    result: s => ({ darts: s.darts, pct: 21 / s.darts * 100 }),
    summary(s) { const r = this.result(s); return `1 → Bull in ${r.darts} darts<br>${fmt(r.pct)}% raak`; },
  },

  bobs: {
    name: "Bob's 27", desc: 'Dubbels D1 t/m Bull. Raak = erbij, 3x mis = eraf.', mult: 2,
    rules: `Je begint met <b>27 punten</b>. Elke ronde gooi je 3 pijlen op één dubbel: eerst D1, dan D2, enzovoort t/m D20, en als laatste de Bull.<br><br>
      Elke keer dat je de dubbel raakt, krijg je de waarde erbij (D5 = +10).<br><br>
      Raak je in een ronde <b>geen enkele keer</b>, dan gaat de waarde van die dubbel eraf. Kom je op 0 of lager, dan ben je af.<br><br>
      De Double-knop staat al voor je aan.`,
    stat: { k: 'score', label: 'score', hi: true, dec: 0 },
    create: () => ({ score: 27, round: 0, cur: [], last: [], rh: 0, hits: 0, done: false, lost: false }),
    apply(s, d) {
      const t = BOB_T[s.round], v = t === 25 ? 50 : t * 2;
      s.cur.push(d);
      if (d.n === t && d.m === 2) { s.score += v; s.rh++; s.hits++; }
      if (s.cur.length === 3) {
        if (!s.rh) s.score -= v;
        s.last = s.cur; s.cur = []; s.rh = 0; s.round++;
        if (s.score <= 0) { s.done = true; s.lost = true; } else if (s.round === 21) s.done = true;
      }
    },
    view(s) {
      const t = BOB_T[s.round];
      return `<div class="label">Doel</div><div class="big">${t === 25 ? 'BULL' : 'D' + t}</div>${slots(s.cur, s.last)}
        <div class="hint">Raak = +${t === 25 ? 50 : t * 2} · 3x mis = −${t === 25 ? 50 : t * 2}</div>
        <div class="stats3">${stat('Score', s.score)}${stat('Ronde', (s.round + 1) + '/21')}${stat('Dubbels', s.hits)}</div>`;
    },
    result: s => ({ score: s.score, rounds: s.round, hits: s.hits }),
    summary(s) { return s.lost ? `Af bij ronde ${s.round}<br>${s.hits} dubbels geraakt` : `Score ${s.score}<br>${s.hits} dubbels geraakt`; },
  },

  co: {
    name: 'Uitgooi-training', desc: '10 random finishes (41–170). 3 pijlen per poging.', mult: 1,
    rules: `Je krijgt <b>10 willekeurige finishes</b> tussen 41 en 170.<br><br>
      Per finish heb je <b>3 pijlen</b> om precies op 0 uit te komen, met een dubbel (of de Bull) als laatste pijl.<br><br>
      Lukt het niet, of ga je bust, dan is de poging mislukt en krijg je de volgende. De groene tekst laat zien hoe je kunt uitgooien.<br><br>
      Doel: zoveel mogelijk van de 10 uitgooien.`,
    stat: { k: 'pct', label: '% uit', hi: true, dec: 0 },
    create(o) {
      const rnd = mulberry32(o.seed);
      const targets = [...Array(10)].map(() => CO_KEYS[Math.floor(rnd() * CO_KEYS.length)]);
      return { targets, i: 0, rem: targets[0], cur: [], last: [], ok: 0, done: false, msg: '' };
    },
    apply(s, d) {
      s.cur.push(d);
      const nr = s.rem - d.score;
      let end = null;
      if (nr === 0 && d.dbl) end = 'ok';
      else if (nr <= 1) end = 'fail';
      else { s.rem = nr; if (s.cur.length === 3) end = 'fail'; }
      if (!end) { s.msg = ''; return; }
      if (end === 'ok') s.ok++;
      s.msg = end; s.last = s.cur; s.cur = []; s.i++;
      if (s.i === s.targets.length) s.done = true; else s.rem = s.targets[s.i];
    },
    view(s) {
      const co = CHECKOUT[s.rem], left = 3 - s.cur.length;
      let hint = co && co.length <= left ? co.join(' · ') : '<span class="red">Geen finish meer</span>';
      if (s.msg && !s.cur.length) hint = s.msg === 'ok' ? '✓ Uitgegooid!' : '<span class="red">✗ Mis</span>';
      return `<div class="label">Gooi uit · start ${s.targets[s.i]}</div><div class="big">${s.rem}</div>${slots(s.cur, s.last)}
        <div class="hint">${hint}</div>
        <div class="stats3">${stat('Poging', (s.i + 1) + '/10')}${stat('Uit', s.ok)}${stat('%', fmt(s.i ? s.ok / s.i * 100 : 0))}</div>`;
    },
    result: s => ({ pct: s.ok / s.targets.length * 100, ok: s.ok }),
    summary(s) { return `${s.ok} van de 10 uitgegooid<br>${fmt(s.ok * 10)}%`; },
  },
};

// ---------- sessie ----------
let S = null;         // huidige spel-sessie
let mult = 1;         // gekozen multiplier
let curPage = 'home';

function startGame(key, extra = {}) {
  S = { key, opts: { ...extra, seed: (Date.now() % 2147483647) | 0 }, darts: [], saved: false };
  S.state = GAMES[key].create(S.opts);
  mult = GAMES[key].mult;
  $('#gtitle').textContent = GAMES[key].name;
  Cam.resetBoard();
  show('game');
  // eerste keer dit spel? meteen de uitleg laten zien
  if (!store.get('dt_seen_' + key, false)) { store.set('dt_seen_' + key, true); showRules(key); }
}

function showRules(key) {
  $('#rulesTitle').textContent = GAMES[key].name;
  $('#rulesText').innerHTML = GAMES[key].rules;
  $('#rules').hidden = false;
}

// ---------- keuzemenu Vak-training ----------
let setupSel = store.get('dt_zone', { n: 20, zone: 'o', visits: 10 });
function renderSetup() {
  const s = setupSel;
  if (!zoneOpts(s.n).some(z => z[0] === s.zone)) s.zone = zoneOpts(s.n)[0][0];
  $('#setupNums').innerHTML = [...Array(20)].map((_, i) => i + 1).concat(25)
    .map(n => `<button data-sn="${n}" class="${n === s.n ? 'on' : ''}">${n === 25 ? 'Bull' : n}</button>`).join('');
  $('#setupZones').innerHTML = zoneOpts(s.n)
    .map(([k, l]) => `<button data-sz="${k}" class="${k === s.zone ? 'on' : ''}">${l}</button>`).join('');
  $('#setupVisits').innerHTML = [5, 10, 20]
    .map(v => `<button data-sv="${v}" class="${v === s.visits ? 'on' : ''}">${v} beurten</button>`).join('');
  $('#setupBoard').innerHTML = boardSVG(s.n, s.zone) + `<div class="zlabel">${zoneLabel(s.n, s.zone)}</div>`;
}
function openSetup() { renderSetup(); $('#setup').hidden = false; }

function rebuild() {
  const g = GAMES[S.key];
  S.state = g.create(S.opts);
  for (const d of S.darts) g.apply(S.state, d);
}

function throwDart(d, fromCam) {
  if (!S || S.state.done) return;
  S.darts.push(d);
  GAMES[S.key].apply(S.state, d);
  mult = GAMES[S.key].mult;
  if (navigator.vibrate) navigator.vibrate(fromCam ? [30, 40, 30] : 15);
  if (S.state.cur.length === 0) Cam.awaitClear = true;   // beurt klaar -> volgende verandering = pijlen eruit
  if (fromCam) toast('📷 ' + d.label);
  renderGame();
  if (S.state.done) finish();
}

function undo() {
  if (!S || !S.darts.length) return;
  S.darts.pop();
  rebuild();
  Cam.awaitClear = S.state.cur.length === 0 && S.darts.length > 0;
  mult = GAMES[S.key].mult;
  renderGame();
}

function finish() {
  const g = GAMES[S.key];
  const res = store.get('dt_results', []);
  res.push({ g: S.key, t: Date.now(), ...g.result(S.state) });
  store.set('dt_results', res);
  S.saved = true;
  $('#doneText').innerHTML = g.summary(S.state);
  $('#done').hidden = false;
}

function renderGame() {
  if (!S) return;
  $('#gview').innerHTML = GAMES[S.key].view(S.state);
  const hm = GAMES[S.key].pad === 'hm';
  $('#pad').hidden = hm; $('#padHM').hidden = !hm;
  $$('.mult button').forEach(b => b.classList.toggle('on', +b.dataset.m === mult));
  $('#btnCamToggle').classList.toggle('on', Cam.enabled);
}

// ---------- invoer ----------
function buildPad() {
  const nums = $('#nums');
  for (let n = 1; n <= 20; n++) {
    const b = document.createElement('button'); b.textContent = n; b.dataset.n = n; nums.appendChild(b);
  }
  $('#pad').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) { const m = +b.dataset.m; mult = mult === m && m !== 1 ? 1 : m; renderGame(); return; }
    if (b.dataset.undo) return undo();
    if (b.dataset.miss) return throwDart(mkDart(0, 0));
    if (b.dataset.bull) return throwDart(mkDart(25, 2));
    if (b.dataset.n) {
      const n = +b.dataset.n;
      return throwDart(n === 25 ? mkDart(25, 1) : mkDart(n, mult));
    }
  });
  $('#padHM').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.undo) return undo();
    if (b.dataset.hit) throwDart(mkHit(b.dataset.hit === '1'));
  });
}

// ---------- pagina's ----------
function show(page) {
  curPage = page;
  $$('.page').forEach(p => p.hidden = p.id !== page);
  $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.page === page));
  document.body.classList.toggle('ingame', page === 'game');
  $('#done').hidden = true;
  if (page === 'home') renderHome();
  if (page === 'stats') renderStats();
  if (page === 'game') renderGame();
  updateCam();
  window.scrollTo(0, 0);
}

function bestOf(key) {
  const st = GAMES[key].stat;
  const vals = store.get('dt_results', []).filter(r => r.g === key).map(r => r[st.k]);
  if (!vals.length) return null;
  return st.hi ? Math.max(...vals) : Math.min(...vals);
}

function renderHome() {
  $('#gameList').innerHTML = Object.entries(GAMES).map(([k, g]) => {
    const b = bestOf(k);
    return `<button class="gcard" data-game="${k}">${b != null ? `<span class="best">best ${fmt(b, g.stat.dec)}</span>` : ''}
      <b>${g.name}</b><p>${g.desc}</p></button>`;
  }).join('');
}

function spark(vals) {
  if (vals.length < 2) return '';
  const mn = Math.min(...vals), mx = Math.max(...vals), span = mx - mn || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 100).toFixed(1)},${(28 - (v - mn) / span * 26).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#d71921" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

function renderStats() {
  const res = store.get('dt_results', []);
  $('#statList').innerHTML = Object.entries(GAMES).map(([k, g]) => {
    const st = g.stat, rs = res.filter(r => r.g === k), vals = rs.map(r => r[st.k]);
    if (!vals.length) return `<div class="scard"><div class="top"><h2>${g.name}</h2></div><p class="empty">Nog niet gespeeld</p></div>`;
    const last10 = vals.slice(-10), avg10 = last10.reduce((a, b) => a + b, 0) / last10.length;
    let extra = '';
    if (k === 'x01') { const c = rs.slice(-10).map(r => r.co); extra = stat('Uitgooi%', fmt(c.reduce((a, b) => a + b, 0) / c.length)); }
    let zlist = '';
    if (k === 'zone') {
      // per vak: totaal raak-% over alle sessies
      const by = {};
      for (const r of rs) { const t = by[r.target] || (by[r.target] = { h: 0, d: 0, n: 0 }); t.h += r.hits; t.d += r.darts; t.n++; }
      zlist = `<div class="zlist">${Object.entries(by).map(([t, v]) => `${t}: <b>${fmt(v.h / v.d * 100)}%</b> (${v.n}x)`).join('<br>')}</div>`;
    }
    return `<div class="scard"><div class="top"><h2>${g.name}</h2><span class="empty">${vals.length}x</span></div>
      <div class="nums3">${stat('Best ' + st.label, fmt(bestOf(k), st.dec))}${stat('Gem. laatste 10', fmt(avg10, st.dec))}${extra}</div>
      ${spark(vals.slice(-30))}${zlist}</div>`;
  }).join('');
}

let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 1400);
}

/* =========================================================
   CAMERA
   1. Kalibratie: 4 getikte punten -> homografie (beeld <-> bord in mm)
   2. Detectie: referentiebeeld vs. nieuw beeld als alles stilstaat
   3. Punt van de pijl = uiterste pixel van de vlek richting de camera
   ========================================================= */
const BOARD_CAL = [[0, 170], [170, 0], [0, -170], [-170, 0]];
const CAL_NAMES = ['de <b>20</b> (boven)', 'de <b>6</b> (rechts)', 'de <b>3</b> (onder)', 'de <b>11</b> (links)'];

function gauss(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}
function solveH(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  return [...gauss(A, b), 1];
}
function applyH(H, x, y) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen');
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}

const Cam = {
  stream: null,
  enabled: store.get('dt_camon', false),
  cal: store.get('dt_cal', null),
  sens: store.get('dt_sens', 28),          // pixel-drempel (lager = gevoeliger)
  calMode: false, calPts: [], drag: -1,
  ref: null, prev: null, moving: false, still: 0,
  awaitClear: false, count: 0, last: null, log: [],

  init() {
    this.wrap = $('#camwrap'); this.video = $('#video'); this.ov = $('#overlay');
    this.octx = this.ov.getContext('2d');
    this.pc = document.createElement('canvas');
    this.pctx = this.pc.getContext('2d', { willReadFrequently: true });
    if (this.cal) this.computeH();

    const toVid = e => {
      const r = this.ov.getBoundingClientRect();
      // canvas gebruikt object-fit: contain -> rekening houden met randen
      const s = Math.min(r.width / this.ov.width, r.height / this.ov.height);
      const ox = (r.width - this.ov.width * s) / 2, oy = (r.height - this.ov.height * s) / 2;
      return [(e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s];
    };
    this.ov.addEventListener('pointerdown', e => {
      if (this.wrap.parentElement.id !== 'camBig' || !this.stream) return;
      const p = toVid(e);
      if (this.calMode) {
        this.calPts.push(p);
        if (this.calPts.length === 4) {
          this.calMode = false; this.cal = { pts: this.calPts };
          store.set('dt_cal', this.cal); this.computeH();
        }
        this.calText(); return;
      }
      if (!this.cal) return;
      let best = -1, bd = (this.ov.width / 12) ** 2;
      this.cal.pts.forEach((q, i) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; best = i; } });
      if (best >= 0) { this.drag = best; this.ov.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    this.ov.addEventListener('pointermove', e => {
      if (this.drag < 0) return;
      this.cal.pts[this.drag] = toVid(e); this.computeH();
    });
    const up = () => { if (this.drag >= 0) { this.drag = -1; store.set('dt_cal', this.cal); } };
    this.ov.addEventListener('pointerup', up);
    this.ov.addEventListener('pointercancel', up);
  },

  attach(sel) { const t = $(sel); if (this.wrap.parentElement !== t) t.appendChild(this.wrap); },

  async start() {
    if (this.stream) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.status('Camera werkt alleen via https (bv. GitHub Pages)'); return false;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch (e) { this.status('Geen camera: ' + e.message); return false; }
    this.video.srcObject = this.stream;
    try { await this.video.play(); } catch (e) {}
    if (!this.video.videoWidth) await new Promise(r => this.video.addEventListener('loadedmetadata', r, { once: true }));
    this.setupProc();
    keepAwake(true);
    this.status(this.cal ? 'Klaar — gooi maar!' : 'Nog niet gekalibreerd');
    const tick = () => {
      if (!this.stream) return;
      try { this.process(); } catch (e) { console.error(e); }
      this.draw();
      this.timer = setTimeout(tick, 110);
    };
    tick();
    return true;
  },

  stop() {
    if (!this.stream) return;
    this.stream.getTracks().forEach(t => t.stop());
    this.stream = null; clearTimeout(this.timer); this.ref = null;
    keepAwake(false);
    this.status('Camera uit');
  },

  setupProc() {
    const vw = this.video.videoWidth, vh = this.video.videoHeight;
    this.vw = vw; this.vh = vh;
    this.ov.width = vw; this.ov.height = vh;
    this.wrap.style.aspectRatio = vw + '/' + vh;
    this.PW = 320; this.PH = Math.round(320 * vh / vw);
    this.pc.width = this.PW; this.pc.height = this.PH;
    this.buildMask();
  },

  computeH() {
    const pts = this.cal.pts;
    this.Hi2b = solveH(pts, BOARD_CAL);
    this.Hb2i = solveH(BOARD_CAL, pts);
    // Waar staat de camera? De kant van het bord die groter in beeld is, is het dichtst bij.
    const c = applyH(this.Hb2i, 0, 0);
    const d = pts.map(p => Math.hypot(p[0] - c[0], p[1] - c[1]));
    let fx = d[1] - d[3], fy = d[0] - d[2];
    const L = Math.hypot(fx, fy);
    if (L < 1e-6) { fx = 0; fy = -1; } else { fx /= L; fy /= L; }
    this.F = [fx * 900, fy * 900];
    this.buildMask();
    this.ref = null;
  },

  buildMask() {
    if (!this.cal || !this.PW) { this.mask = null; return; }
    const { PW, PH } = this, n = PW * PH, sx = this.vw / PW, sy = this.vh / PH;
    this.mask = new Uint8Array(n); this.bx = new Float32Array(n); this.by = new Float32Array(n);
    let cnt = 0;
    for (let y = 0, i = 0; y < PH; y++) for (let x = 0; x < PW; x++, i++) {
      const [bx, by] = applyH(this.Hi2b, (x + .5) * sx, (y + .5) * sy);
      this.bx[i] = bx; this.by[i] = by;
      if (Math.hypot(bx, by) < 235) { this.mask[i] = 1; cnt++; }
    }
    this.maskCount = cnt;
  },

  grab() {
    const { PW, PH } = this;
    this.pctx.drawImage(this.video, 0, 0, PW, PH);
    const d = this.pctx.getImageData(0, 0, PW, PH).data, g = new Uint8Array(PW * PH);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
    return g;
  },

  process() {
    if (!this.mask || this.calMode || this.drag >= 0) return;
    const g = this.grab(), m = this.mask, th = this.sens;
    if (!this.ref) { this.ref = g; this.prev = g; this.still = 0; this.moving = false; return; }
    let motion = 0;
    for (let i = 0; i < g.length; i++) if (m[i] && Math.abs(g[i] - this.prev[i]) > th) motion++;
    this.prev = g;
    if (motion > Math.max(15, this.maskCount * 0.002)) {
      if (!this.moving) this.status('Beweging…');
      this.moving = true; this.still = 0;
    } else this.still++;

    if (this.moving && this.still >= 4) { this.moving = false; this.analyze(g); }
    else if (!this.moving && this.still > 0 && this.still % 30 === 0) {
      // langzame lichtverandering opvangen
      let c = 0; for (let i = 0; i < g.length; i++) if (m[i] && Math.abs(g[i] - this.ref[i]) > th) c++;
      if (c < this.maskCount * 0.01) this.ref = g;
    }
  },

  analyze(g) {
    const { PW, PH, mask: m, ref } = this, n = PW * PH, th = this.sens;
    const bin = new Uint8Array(n); let total = 0;
    for (let i = 0; i < n; i++) if (m[i] && Math.abs(g[i] - ref[i]) > th) { bin[i] = 1; total++; }
    if (total < 20) { this.status('Klaar — gooi maar!'); return; }   // ruis
    this.ref = g;
    if (this.awaitClear || total > this.maskCount * 0.12) {
      this.awaitClear = false; this.count = 0;
      this.status('Bord leeg — gooi maar!'); return;
    }
    // losse ruispixels weg
    const f = new Uint8Array(n);
    for (let y = 1; y < PH - 1; y++) for (let x = 1; x < PW - 1; x++) {
      const i = y * PW + x; if (!bin[i]) continue;
      const nb = bin[i - 1] + bin[i + 1] + bin[i - PW] + bin[i + PW] + bin[i - PW - 1] + bin[i - PW + 1] + bin[i + PW - 1] + bin[i + PW + 1];
      if (nb >= 2) f[i] = 1;
    }
    // grootste vlek zoeken
    const seen = new Uint8Array(n); let best = [];
    for (let i = 0; i < n; i++) {
      if (!f[i] || seen[i]) continue;
      const comp = [], st = [i]; seen[i] = 1;
      while (st.length) {
        const p = st.pop(); comp.push(p);
        const x = p % PW, y = (p / PW) | 0;
        for (const q of [p - 1, p + 1, p - PW, p + PW]) {
          if (q < 0 || q >= n || seen[q] || !f[q]) continue;
          if ((q === p - 1 && x === 0) || (q === p + 1 && x === PW - 1)) continue;
          seen[q] = 1; st.push(q);
        }
      }
      if (comp.length > best.length) best = comp;
    }
    if (best.length < 8) { this.status('Niets herkend — handmatig invoeren'); return; }
    // vlekken dichtbij meenemen (flight en punt kunnen los liggen)
    let cx = 0, cy = 0, x0 = PW, x1 = 0, y0 = PH, y1 = 0;
    for (const p of best) { const x = p % PW, y = (p / PW) | 0; cx += x; cy += y; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    cx /= best.length; cy /= best.length;
    const R2 = Math.max(25, Math.hypot(x1 - x0, y1 - y0) * 0.8) ** 2;
    let tip = -1, td = Infinity;
    const [Fx, Fy] = this.F;
    for (let i = 0; i < n; i++) {
      if (!f[i]) continue;
      const x = i % PW, y = (i / PW) | 0;
      if ((x - cx) ** 2 + (y - cy) ** 2 > R2) continue;
      const d = (this.bx[i] - Fx) ** 2 + (this.by[i] - Fy) ** 2;
      if (d < td) { td = d; tip = i; }
    }
    const dart = boardScore(this.bx[tip], this.by[tip]);
    this.last = { x: this.bx[tip], y: this.by[tip], label: dart.label, t: Date.now() };
    this.count++;
    this.status('Pijl: ' + dart.label);
    this.onDart(dart);
  },

  onDart(dart) {
    if (curPage === 'game') return throwDart(dart, true);
    // testmodus op de camera-pagina
    this.log.unshift(dart.label); this.log = this.log.slice(0, 9);
    $('#camLog').textContent = 'Gezien: ' + this.log.join('  ');
    if (this.count >= 3) this.awaitClear = true;
  },

  resetBoard() { this.ref = null; this.awaitClear = false; this.count = 0; if (this.stream) this.status('Klaar — gooi maar!'); },

  status(t) { $$('.camstatus').forEach(e => e.textContent = t); },

  calText() {
    $('#calText').innerHTML = this.calMode
      ? `Tik op de buitenrand van de dubbel bij ${CAL_NAMES[this.calPts.length]} (${this.calPts.length + 1}/4)`
      : this.cal ? 'Gekalibreerd ✓ — sleep de bolletjes om bij te stellen' : 'Nog niet gekalibreerd';
  },

  draw() {
    const c = this.octx, W = this.ov.width, H = this.ov.height;
    c.clearRect(0, 0, W, H);
    const lw = Math.max(2, W / 450);
    const P = (x, y) => applyH(this.Hb2i, x, y);
    if (this.cal && !this.calMode) {
      c.strokeStyle = 'rgba(215,25,33,.9)'; c.lineWidth = lw;
      for (const r of [RINGS.bull, RINGS.obull, RINGS.tIn, RINGS.tOut, RINGS.dIn, RINGS.dOut]) {
        c.beginPath();
        for (let k = 0; k <= 72; k++) {
          const a = k / 72 * Math.PI * 2, p = P(r * Math.sin(a), r * Math.cos(a));
          k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]);
        }
        c.stroke();
      }
      c.beginPath();
      for (let i = 0; i < 20; i++) {
        const a = (i * 18 - 9) * Math.PI / 180;
        const p1 = P(RINGS.obull * Math.sin(a), RINGS.obull * Math.cos(a)), p2 = P(170 * Math.sin(a), 170 * Math.cos(a));
        c.moveTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]);
      }
      c.stroke();
      c.fillStyle = '#fff'; c.font = `bold ${Math.round(W / 38)}px sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      ORDER.forEach((n, i) => { const a = i * 18 * Math.PI / 180, p = P(195 * Math.sin(a), 195 * Math.cos(a)); c.fillText(n, p[0], p[1]); });
    }
    const pts = this.calMode ? this.calPts : this.cal ? this.cal.pts : [];
    for (const p of pts) {
      c.beginPath(); c.arc(p[0], p[1], lw * 5, 0, Math.PI * 2);
      c.fillStyle = 'rgba(215,25,33,.85)'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = lw; c.stroke();
    }
    if (this.last && this.cal && Date.now() - this.last.t < 4000) {
      const p = P(this.last.x, this.last.y);
      c.beginPath(); c.arc(p[0], p[1], lw * 6, 0, Math.PI * 2);
      c.strokeStyle = '#2fd36b'; c.lineWidth = lw * 1.5; c.stroke();
      c.fillStyle = '#2fd36b'; c.font = `bold ${Math.round(W / 22)}px sans-serif`; c.fillText(this.last.label, p[0], p[1] - lw * 16);
    }
  },
};

function updateCam() {
  const inGame = curPage === 'game' && Cam.enabled && Cam.cal;
  $('#camMini').hidden = $('#miniBar').hidden = !inGame;
  if (curPage === 'camera') { Cam.attach('#camBig'); Cam.start(); Cam.calText(); }
  else if (inGame) { Cam.attach('#camMini'); Cam.start(); }
  else Cam.stop();
}

// ---------- events ----------
function wire() {
  $('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.page); });
  $('#gameList').addEventListener('click', e => {
    const b = e.target.closest('[data-game]'); if (!b) return;
    if (b.dataset.game === 'zone') openSetup(); else startGame(b.dataset.game);
  });
  $('#setup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.sn) setupSel.n = +b.dataset.sn;
    if (b.dataset.sz) setupSel.zone = b.dataset.sz;
    if (b.dataset.sv) setupSel.visits = +b.dataset.sv;
    renderSetup();
  });
  $('#btnSetupGo').onclick = () => { store.set('dt_zone', setupSel); $('#setup').hidden = true; startGame('zone', { ...setupSel }); };
  $('#btnSetupCancel').onclick = () => $('#setup').hidden = true;
  $('#btnRules').onclick = () => S && showRules(S.key);
  $('#btnRulesOk').onclick = () => $('#rules').hidden = true;
  $('#btnBack').onclick = () => show('home');
  $('#btnAgain').onclick = () => startGame(S.key, S.opts);
  $('#btnMenu').onclick = () => show('home');
  $('#btnDoneUndo').onclick = () => {
    if (S.saved) { const r = store.get('dt_results', []); r.pop(); store.set('dt_results', r); S.saved = false; }
    $('#done').hidden = true; undo();
  };
  $('#btnCamToggle').onclick = () => {
    if (!Cam.cal) { toast('Kalibreer eerst in de Camera-tab'); return; }
    Cam.enabled = !Cam.enabled; store.set('dt_camon', Cam.enabled); $('#camOn').checked = Cam.enabled;
    renderGame(); updateCam();
  };
  $('#btnCal').onclick = () => {
    if (!Cam.stream) { toast('Camera start nog…'); return; }
    Cam.calMode = true; Cam.calPts = []; Cam.calText();
  };
  $('#btnClear').onclick = $('#btnClearMini').onclick = () => { Cam.resetBoard(); Cam.log = []; $('#camLog').textContent = ''; };
  $('#camOn').checked = Cam.enabled;
  $('#camOn').onchange = e => { Cam.enabled = e.target.checked; store.set('dt_camon', Cam.enabled); };
  const sens = $('#sens');
  sens.value = 70 - Cam.sens;   // schuif naar rechts = gevoeliger
  sens.oninput = () => { Cam.sens = 70 - +sens.value; store.set('dt_sens', Cam.sens); };
  let wipeArm = false;
  $('#btnWipe').onclick = e => {
    if (!wipeArm) { wipeArm = true; e.target.textContent = 'Zeker weten? Tik nog een keer'; setTimeout(() => { wipeArm = false; e.target.textContent = 'Alle stats wissen'; }, 3000); return; }
    store.set('dt_results', []); wipeArm = false; e.target.textContent = 'Alle stats wissen'; renderStats();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) Cam.stop(); else updateCam();
  });
}

buildPad();
Cam.init();
wire();
show('home');

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');

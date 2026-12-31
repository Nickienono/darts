'use strict';
/* DART TRAINER — gedeelde logica (telefoon + computer) */

// ---------- basis ----------
const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
// officiële maten in mm vanaf het midden
const RINGS = { bull: 6.35, obull: 15.9, tIn: 99, tOut: 107, dIn: 162, dOut: 170 };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
// ?p=naam = los profiel op hetzelfde apparaat (voor testen met meerdere spelers)
const NS = (new URLSearchParams(location.search).get('p') || '').replace(/\W/g, '').slice(0, 12);
const store = {
  key: k => NS ? NS + ':' + k : k,
  get(k, d) { try { const v = localStorage.getItem(this.key(k)); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(this.key(k), JSON.stringify(v)); } catch (e) {} },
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
// n = doelvak (null = geen rood vak), dots = [{pt:[x,y], label, ok}] voor de laatste pijlen
function boardSVG(n, z, dots = []) {
  const rad = d => d * Math.PI / 180;
  let h = '';
  ORDER.forEach((num, i) => {
    h += `<path d="${sectorPath(RINGS.obull, RINGS.dOut, rad(i * 18 - 9), rad(i * 18 + 9))}" fill="${i % 2 ? '#1a1a1a' : '#2c2c2c'}"/>`;
    h += `<text x="${(192 * Math.sin(rad(i * 18))).toFixed(1)}" y="${(-192 * Math.cos(rad(i * 18))).toFixed(1)}">${num}</text>`;
  });
  h += `<circle r="${RINGS.obull}" fill="#2c2c2c"/>`;
  for (const r of [RINGS.bull, RINGS.obull, RINGS.tIn, RINGS.tOut, RINGS.dIn, RINGS.dOut]) h += `<circle r="${r}" fill="none" stroke="#555" stroke-width="1"/>`;
  if (Array.isArray(n)) {   // meerdere getallen: de eerste fel, de rest zachter
    n.forEach((k, j) => {
      const op = j ? ' opacity=".4"' : '';
      if (k === 25) h += `<circle r="${RINGS.obull}" fill="#d71921"${op}/>`;
      else { const i = ORDER.indexOf(k); h += `<path d="${sectorPath(RINGS.obull, RINGS.dOut, rad(i * 18 - 9), rad(i * 18 + 9))}" fill="#d71921"${op}/>`; }
    });
  } else if (n != null) {
    const [r0, r1] = zoneRadii(n, z);
    if (n === 25) {
      h += r0 === 0 ? `<circle r="${r1}" fill="#d71921"/>`
        : `<path fill-rule="evenodd" fill="#d71921" d="M${r1},0A${r1},${r1} 0 1 1 ${-r1},0A${r1},${r1} 0 1 1 ${r1},0ZM${r0},0A${r0},${r0} 0 1 1 ${-r0},0A${r0},${r0} 0 1 1 ${r0},0Z"/>`;
    } else {
      const i = ORDER.indexOf(n);
      h += `<path d="${sectorPath(r0, r1, rad(i * 18 - 9), rad(i * 18 + 9))}" fill="#d71921"/>`;
    }
  }
  dots.forEach((d, k) => {
    if (!d.pt) return;
    const x = d.pt[0], y = -d.pt[1], c = d.ok === false ? '#ff6b6b' : '#2fd36b';
    h += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="${c}" stroke="#000" stroke-width="3"/>`
      + `<text class="dot" x="${x.toFixed(1)}" y="${(y - 22).toFixed(1)}">${k + 1}</text>`;
  });
  return `<svg class="mini-board" viewBox="-215 -215 430 430" aria-hidden="true">${h}</svg>`;
}

// ---------- pijlen: herbouwen, positie, beurt ----------
// Bouw een pijl opnieuw op uit een (onbetrouwbare) beschrijving.
function dartFromSpec(s) {
  if (!s || typeof s !== 'object') return null;
  if (typeof s.hit === 'boolean') return mkHit(s.hit);
  const n = +s.n, m = +s.m;
  if (n === 0) return mkDart(0, 0);
  if (n === 25) return mkDart(25, m);
  if (n >= 1 && n <= 20 && Number.isInteger(n) && (m === 1 || m === 2 || m === 3)) return mkDart(n, m, s.z === 'i' ? 'i' : 'o');
  return null;
}
const specOf = d => d.hit !== undefined ? { hit: d.hit } : { n: d.n, m: d.m, z: d.z || '' };

// Plek op het bord (mm) om een pijl te tekenen. Camera-pijlen hebben hun echte plek (pt).
function dartPoint(d, opts) {
  if (d.pt) return d.pt;
  if (d.hit !== undefined) {   // Vak-training ✓/✗: raak = midden van het doelvak
    if (!d.hit || !opts || opts.n == null) return null;
    const [r0, r1] = zoneRadii(opts.n, opts.zone), r = (r0 + r1) / 2;
    if (opts.n === 25) return [0, r];
    const a = ORDER.indexOf(opts.n) * 18 * Math.PI / 180;
    return [r * Math.sin(a), r * Math.cos(a)];
  }
  if (d.n === 25) return d.m === 2 ? [0, 0] : [0, 11];
  if (!(d.n >= 1)) return null;
  const a = ORDER.indexOf(d.n) * 18 * Math.PI / 180;
  const r = d.m === 3 ? 103 : d.m === 2 ? 166 : d.z === 'i' ? 57 : 135;
  return [r * Math.sin(a), r * Math.cos(a)];
}

// Indexen (in de pijlen-lijst) van de huidige of laatst gegooide beurt.
function visitIndices(state, total) {
  const k = state.cur.length || (state.last ? state.last.length : 0);
  return [...Array(k)].map((_, j) => total - k + j);
}

// extra's per gespeeld spel: aantal 180's (beurt van 3 pijlen, geen bust) en hoogste finish
function gameExtras(key, opts, darts) {
  const g = GAMES[key], s = g.create(opts);
  let n180 = 0, fin = 0;
  for (const d of darts) {
    const pre = key === 'x01' ? s.visitStart : 0;
    g.apply(s, d);
    if (!s.cur.length && s.last.length === 3 && s.msg !== 'BUST' && s.last.reduce((a, x) => a + (x.score || 0), 0) === 180) n180++;
    if (key === 'x01' && s.done && s.won) fin = Math.max(fin, pre);
  }
  return { n180, fin };
}

function replay(key, opts, darts) {
  const g = GAMES[key], s = g.create(opts);
  for (const d of darts) g.apply(s, d);
  return s;
}

// ---------- stats (telefoon én computer) ----------
function bestOf(key, res) {
  const st = GAMES[key].stat;
  const vals = res.filter(r => r.g === key).map(r => r[st.k]);
  if (!vals.length) return null;
  return st.hi ? Math.max(...vals) : Math.min(...vals);
}
function spark(vals) {
  if (vals.length < 2) return '';
  const mn = Math.min(...vals), mx = Math.max(...vals), span = mx - mn || 1;
  const pts = vals.map((v, i) => `${(i / (vals.length - 1) * 100).toFixed(1)},${(28 - (v - mn) / span * 26).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 100 30" preserveAspectRatio="none"><polyline points="${pts}" fill="none" stroke="#d71921" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function statsHTML(res) {
  return Object.entries(GAMES).map(([k, g]) => {
    const st = g.stat, rs = res.filter(r => r.g === k), vals = rs.map(r => r[st.k]);
    if (!vals.length) return `<div class="scard"><div class="top"><h2>${g.name}</h2></div><p class="empty">Nog niet gespeeld</p></div>`;
    const last10 = vals.slice(-10), avg10 = last10.reduce((a, b) => a + b, 0) / last10.length;
    let extra = '';
    const bots = rs.filter(r => r.bot);
    if (k === 'x01' || k === 'atc') extra = stat('Winst vs bot', bots.length ? `${bots.filter(r => r.won).length}/${bots.length}` : '–');
    if (k === 'smijt') extra = stat('180\'s', rs.reduce((a, r) => a + (r.x180 || 0), 0));
    let zlist = '';
    if (k === 'zone') {
      // per getal: totaal raak-% over alle sessies
      const by = {};
      for (const r of rs) for (const [n, p] of Object.entries(r.per || {})) { const t = by[n] || (by[n] = { h: 0, d: 0 }); t.h += p.h; t.d += p.d; }
      zlist = `<div class="zlist">${Object.entries(by).map(([n, v]) => `${numLabel(+n)}: <b>${fmt(v.h / v.d * 100)}%</b> (${v.d} pijlen)`).join('<br>')}</div>`;
    }
    return `<div class="scard"><div class="top"><h2>${g.name}</h2><span class="empty">${vals.length}x</span></div>
      <div class="nums3">${stat('Best ' + st.label, fmt(bestOf(k, res), st.dec))}${stat('Gem. laatste 10', fmt(avg10, st.dec))}${extra}</div>
      ${spark(vals.slice(-30))}${zlist}</div>`;
  }).join('');
}

let toastT;
function toast(msg) {
  const t = $('#toast'); if (!t) return;
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 1600);
}

// ---------- keuzelijst om een pijl aan te passen ----------
const Picker = {
  open(title, hm, cb) {
    let el = document.getElementById('picker');
    if (!el) {
      el = document.createElement('div'); el.id = 'picker'; el.className = 'modal';
      document.body.appendChild(el);
      el.addEventListener('click', e => this.click(e));
    }
    this.cb = cb; this.m = 1;
    el.innerHTML = `<div class="card"><h2>${title}</h2>
      ${hm ? '<div class="pk-hm"><button data-hit="1" class="hit">✓ Raak</button><button data-hit="0" class="miss">✗ Mis</button></div>' : ''}
      <div class="mult"><button data-m="1" class="on">Single</button><button data-m="2">Double</button><button data-m="3">Triple</button></div>
      <div class="nums">${[...Array(20)].map((_, i) => `<button data-n="${i + 1}">${i + 1}</button>`).join('')}</div>
      <div class="extra pk-extra"><button data-n="25">25</button><button data-bull="1">Bull</button><button data-miss="1">Mis</button></div>
      <button data-cancel="1" class="ghost">Annuleren</button></div>`;
    el.hidden = false;
  },
  click(e) {
    const el = document.getElementById('picker');
    if (e.target === el) { el.hidden = true; return; }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m) { this.m = +b.dataset.m; el.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); return; }
    let d = null;
    if (b.dataset.hit) d = mkHit(b.dataset.hit === '1');
    else if (b.dataset.miss) d = mkDart(0, 0);
    else if (b.dataset.bull) d = mkDart(25, 2);
    else if (b.dataset.n) { const n = +b.dataset.n; d = n === 25 ? mkDart(25, 1) : mkDart(n, this.m, 'o'); }
    if (d || b.dataset.cancel) el.hidden = true;
    if (d) this.cb(d);
  },
};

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

// ---------- bot (tegenstander als je alleen speelt) ----------
// Gooit met een normale spreiding (mm) rond zijn mikpunt, dus hij mist ook echt (naast, bust, verkeerde dubbel).
// BOT_SIG = spreiding per niveau, zo afgesteld dat hij 501 gemiddeld uitgooit in BOT_DARTS pijlen.
const BOT_SIG = [0, 25.3, 21.3, 18.1, 15.4, 13.4, 11.6, 10.1, 8.2, 6.6, 5.4];   // afgesteld met 3000 legs per niveau
const BOT_DARTS = [0, 45, 39, 34, 29, 25.5, 22.5, 20, 17.5, 15.5, 14];
function aimPoint(lbl) {
  if (lbl === 'Bull' || lbl === '25') return [0, 0];
  const m = /^([TDA]?)(\d+)$/.exec(lbl), n = +m[2], a = ORDER.indexOf(n) * 18 * Math.PI / 180;
  const r = { T: 103, D: 166, A: 100, '': 135 }[m[1]];   // A = ergens in het vak (Around the Clock)
  return [r * Math.sin(a), r * Math.cos(a)];
}
function botThrow(lvl, lbl, rnd) {
  const [x, y] = aimPoint(lbl), s = BOT_SIG[lvl];
  const g = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
  return boardScore(x + s * g(), y + s * g());
}
const LEAVE = [32, 40, 16, 24, 36, 20, 8, 12, 28, 4, 38, 34, 30, 26, 22, 18, 14, 10, 6, 2];
function botAim501(rem, left) {
  const co = CHECKOUT[rem];
  if (co && co.length <= left) return co[0];
  if (rem > 60) return rem < 100 && rem > 70 ? 'T19' : 'T20';
  for (const d of LEAVE) if (rem - d >= 1 && rem - d <= 20) return String(rem - d);   // laat een mooie dubbel staan
  return 'T20';
}
const botRnd = o => mulberry32(((o.seed | 0) ^ 0x5bd1e995) >>> 0);
const botLvl = o => Math.max(0, Math.min(10, (o && o.bot) | 0));
const botName = l => `Bot niv. ${l}`;

// 501-beurt van de bot (3 pijlen, zelfde regels)
function botVisit501(s) {
  const b = s.bot, start = b.rem; b.last = []; b.bust = false;
  for (let k = 0; k < 3; k++) {
    const d = botThrow(b.lvl, botAim501(b.rem, 3 - k), s.rnd); b.last.push(d); b.darts++;
    const nr = b.rem - d.score;
    if (nr < 0 || nr === 1 || (nr === 0 && !d.dbl)) { b.rem = start; b.bust = true; return; }
    b.rem = nr;
    if (nr === 0) { s.done = true; s.won = false; return; }
  }
}
function botVisitAtc(s) {
  const b = s.bot; b.last = [];
  for (let k = 0; k < 3; k++) {
    const d = botThrow(b.lvl, b.target === 25 ? 'Bull' : 'A' + b.target, s.rnd); b.last.push(d); b.darts++;
    if (d.n === b.target) { if (b.target === 25) { s.done = true; s.won = false; return; } b.target = b.target === 20 ? 25 : b.target + 1; }
  }
}
const botRow = (s, val) => {
  const b = s.bot; if (!b) return '';
  const lv = b.last.length ? b.last.map(d => d.label).join(' ') + (b.bust ? ' · BUST' : '') : '–';
  return `<div class="botrow"><span>🤖 ${botName(b.lvl)}</span><b>${val}</b><span class="empty">${lv}</span></div>`;
};

// ---------- spellen ----------
// Elk spel: create(opts) -> state, apply(state, dart), view(state), result(state), summary(state)
// endless = geen vast einde, de speler drukt zelf op Einde.
// Ongedaan maken = alles opnieuw afspelen behalve de laatste pijl.
const ZONE_NUMS = [...Array(20)].map((_, i) => i + 1).concat(25);
const numLabel = n => n === 25 ? 'Bull' : String(n);
function zoneNums(a) {
  const n = [...new Set((Array.isArray(a) ? a : []).map(Number))].filter(x => ZONE_NUMS.includes(x)).slice(0, 4);
  return n.length ? n : [20];
}

const GAMES = {
  x01: {
    name: '501', desc: 'Double out. Tegen de bot (niveau 1–10) of via Samen tegen een vriend.', mult: 1, setup: 'bot',
    rules: `Je begint op <b>501</b> en gooit per beurt 3 pijlen. Je score gaat eraf.<br><br>
      Je moet precies op <b>0</b> eindigen, en je laatste pijl moet een <b>dubbel</b> (of de Bull) zijn.<br><br>
      Kom je onder 0, op 1, of op 0 zonder dubbel? Dan is het <b>BUST</b>: die beurt telt niet.<br><br>
      Alleen speel je tegen de <b>bot</b>: na elke beurt van jou gooit hij. Wie het eerst uitgooit, wint. Niveau 10 gooit gemiddeld in 14 pijlen uit, niveau 1 is amateur.<br><br>
      De groene tekst laat zien hoe je kunt uitgooien. Je <b>gemiddelde</b> is het aantal punten per 3 pijlen.`,
    stat: { k: 'avg', label: '3-dart gem.', hi: true, dec: 1 },
    create(o) {
      const s = { rem: 501, visitStart: 501, cur: [], last: [], darts: 0, dblAtt: 0, done: false, won: true, msg: '' };
      const l = botLvl(o); if (l) { s.bot = { lvl: l, rem: 501, darts: 0, last: [], bust: false }; s.rnd = botRnd(o); }
      return s;
    },
    apply(s, d) {
      s.msg = ''; s.ev = '';
      if ((s.rem <= 40 && s.rem % 2 === 0) || s.rem === 50) s.dblAtt++;
      s.darts++; s.cur.push(d);
      const nr = s.rem - d.score;
      let end = false;
      if (nr < 0 || nr === 1 || (nr === 0 && !d.dbl)) {
        s.msg = 'BUST'; s.ev = 'bust'; s.rem = s.visitStart; end = true;
      } else {
        s.rem = nr;
        if (nr === 0) { s.done = true; s.won = true; s.last = s.cur; s.cur = []; return; }
        if (s.cur.length === 3) { const vs = s.visitStart - s.rem; s.ev = vs === 180 ? 'max' : vs >= 100 ? 'good' : ''; end = true; }
      }
      if (!end) return;
      s.last = s.cur; s.cur = []; s.visitStart = s.rem;
      if (s.bot) botVisit501(s);
    },
    avg: s => s.darts ? (501 - s.rem) / s.darts * 3 : 0,
    view(s) {
      const co = CHECKOUT[s.rem], left = 3 - s.cur.length;
      let hint = co && co.length <= left ? co.join(' · ') : '';
      if (s.msg) hint = '<span class="red">BUST</span>';
      const lastScore = s.last.length ? s.last.reduce((a, d) => a + d.score, 0) : '–';
      return `<div class="label">Resterend</div><div class="big">${s.rem}</div>${slots(s.cur, s.last)}
        <div class="hint">${hint}</div>${botRow(s, s.bot && s.bot.rem)}
        <div class="stats3">${stat('Gem.', fmt(this.avg(s), 1))}${stat('Darts', s.darts)}${stat('Vorige', s.msg ? 0 : lastScore)}</div>`;
    },
    result: s => ({ avg: s.darts ? (501 - s.rem) / s.darts * 3 : 0, darts: s.darts, co: s.dblAtt ? (s.won ? 100 : 0) / s.dblAtt : (s.won ? 100 : 0),
      ...(s.bot ? { bot: s.bot.lvl, won: s.won } : {}) }),
    summary(s) {
      const r = this.result(s);
      const top = !s.bot ? `Uitgegooid in ${r.darts} darts` : s.won ? `🏆 Gewonnen van ${botName(s.bot.lvl)}!<br>Uitgegooid in ${r.darts} darts`
        : `${botName(s.bot.lvl)} gooide eerst uit (in ${s.bot.darts} pijlen)<br>Jij stond nog op ${s.rem}`;
      return `${top}<br>Gemiddelde ${fmt(r.avg, 1)}${s.won ? `<br>Uitgooi% ${fmt(r.co, 0)}` : ''}`;
    },
  },

  atc: {
    name: 'Around the Clock', desc: '1 t/m 20 en dan de bull. Tegen de bot of via Samen tegen een vriend.', mult: 1, setup: 'bot',
    rules: `Gooi op volgorde: <b>1, 2, 3 … t/m 20</b> en als laatste de <b>Bull</b>.<br><br>
      Je mag pas naar het volgende getal als je het huidige hebt geraakt. Single, double en triple tellen allemaal. Bij de Bull telt de 25 ook.<br><br>
      Alleen speel je tegen de <b>bot</b>: na elke beurt van jou gooit hij. Wie het eerst de Bull raakt, wint.`,
    stat: { k: 'darts', label: 'darts', hi: false, dec: 0 },
    create(o) {
      const s = { target: 1, darts: 0, hits: 0, cur: [], last: [], done: false, won: true };
      const l = botLvl(o); if (l) { s.bot = { lvl: l, target: 1, darts: 0, last: [] }; s.rnd = botRnd(o); }
      return s;
    },
    apply(s, d) {
      s.ev = ''; s.vh = s.vh || 0;
      s.darts++; s.cur.push(d);
      if (d.n === s.target) {
        s.hits++; s.vh++; s.ev = 'hit';
        if (s.target === 25) { s.done = true; s.won = true; } else s.target = s.target === 20 ? 25 : s.target + 1;
      }
      if (s.cur.length === 3 || s.done) {
        if (s.vh === 3) s.ev = 'good';                      // 3x raak = fluitje
        s.last = s.cur; s.cur = []; s.vh = 0;
        if (s.bot && !s.done) botVisitAtc(s);
      }
    },
    view(s) {
      return `<div class="label">Doel</div><div class="big">${s.target === 25 ? 'BULL' : s.target}</div>${slots(s.cur, s.last)}
        <div class="hint">${s.target === 25 ? '25 of Bull telt' : 'Single, double of triple telt'}</div>${botRow(s, s.bot && (s.bot.target === 25 ? 'BULL' : s.bot.target))}
        <div class="stats3">${stat('Darts', s.darts)}${stat('Raak', fmt(s.darts ? s.hits / s.darts * 100 : 0) + '%')}${stat('Nog', 21 - s.hits)}</div>`;
    },
    result: s => ({ darts: s.darts, pct: s.hits / s.darts * 100, ...(s.bot ? { bot: s.bot.lvl, won: s.won } : {}) }),
    summary(s) {
      const r = this.result(s);
      if (s.bot && !s.won) return `${botName(s.bot.lvl)} was eerst rond (in ${s.bot.darts} pijlen)<br>Jij zat op ${numLabel(s.target)} · ${fmt(r.pct)}% raak`;
      return `${s.bot ? `🏆 Gewonnen van ${botName(s.bot.lvl)}!<br>` : ''}1 → Bull in ${r.darts} darts<br>${fmt(r.pct)}% raak`;
    },
  },

  zone: {
    name: 'Vak-training', desc: 'Kies tot 4 getallen en mik erop. Per 30 pijlen zie je je gemiddelde.', mult: 1, pad: 'hm', endless: true, setup: 'nums',
    stat: { k: 'pct', label: 'raak %', hi: true, dec: 0 },
    rules: `Kies vooraf <b>1 tot 4 getallen</b> (bv. 20, 19, 16 en de Bull).<br><br>
      Je mikt per beurt van 3 pijlen op één getal; de volgende beurt is het volgende getal aan de beurt. Het hele vak telt (single, double en triple).<br><br>
      Tik per pijl op <b>✓ Raak</b> of <b>✗ Mis</b>. Staat de camera aan, dan leest hij het zelf.<br><br>
      Na elke <b>30 pijlen</b> zie je je gemiddelde raak-% van dat blok. Stoppen doe je met <b>Einde</b>.`,
    create: o => ({ nums: zoneNums(o.nums), i: 0, cur: [], last: [], hits: 0, darts: 0, bh: 0, blocks: [], per: {}, done: false, note: '' }),
    target: s => s.nums[s.i % s.nums.length],
    hit(s, d) { return d.hit !== undefined ? d.hit : d.n === this.target(s); },
    apply(s, d) {
      const t = this.target(s), ok = this.hit(s, d), p = s.per[t] || (s.per[t] = { h: 0, d: 0 });
      s.ev = ok ? 'hit' : ''; s.note = '';
      s.cur.push({ label: d.hit !== undefined ? d.label : d.label, ok });
      s.darts++; p.d++; if (ok) { s.hits++; s.bh++; p.h++; }
      if (s.cur.length === 3) { if (s.cur.every(x => x.ok)) s.ev = 'good'; s.last = s.cur; s.cur = []; s.i++; }
      if (s.darts % 30 === 0) {
        s.blocks.push(s.bh); s.ev = 'good';
        s.note = `Blok ${s.blocks.length}: ${fmt(s.bh / 30 * 100)}% raak (${s.bh}/30)`; s.bh = 0;
      }
    },
    view(s) {
      const t = this.target(s), pct = s.darts ? fmt(s.hits / s.darts * 100) + '%' : '–';
      const bl = s.blocks.length ? s.blocks.map((h, i) => `<span>Blok ${i + 1}: <b>${fmt(h / 30 * 100)}%</b></span>`).join('') : '<span class="empty">Na 30 pijlen zie je hier je eerste blok</span>';
      const hint = !s.cur.length && s.darts ? 'Haal je pijlen uit het bord' : `Mik op de ${numLabel(t)}`;
      return `<div class="zonehead">${boardSVG([t, ...s.nums.filter(n => n !== t)], 'all')}<div><div class="label">Mik op</div>
          <div class="zbig">${t === 25 ? 'BULL' : t}</div><div class="zsub">${s.nums.map(numLabel).join(' · ')}</div></div></div>
        <div class="label">Raak % (totaal)</div><div class="big">${pct}</div>${slots(s.cur, s.last)}
        <div class="hint">${hint}</div>
        <div class="stats3">${stat('Dit blok', (s.darts % 30) + '/30')}${stat('Raak blok', s.bh)}${stat('Pijlen', s.darts)}</div>
        <div class="blocks">${bl}</div>`;
    },
    result: s => ({ pct: s.darts ? s.hits / s.darts * 100 : 0, hits: s.hits, darts: s.darts, nums: s.nums, per: s.per, blocks: s.blocks.map(h => h / 30 * 100) }),
    summary(s) {
      const per = s.nums.map(n => { const p = s.per[n]; return `${numLabel(n)}: <b>${p ? fmt(p.h / p.d * 100) + '%' : '–'}</b>`; }).join(' · ');
      const bl = s.blocks.length ? `<br>Per 30 pijlen: ${s.blocks.map(h => fmt(h / 30 * 100) + '%').join(' → ')}` : '';
      return `${s.hits} van de ${s.darts} raak · <b>${fmt(s.darts ? s.hits / s.darts * 100 : 0)}%</b><br>${per}${bl}`;
    },
  },

  smijt: {
    name: 'Lekker smijten', desc: 'Gewoon gooien. Na elke 3 pijlen zie je je score. Stoppen wanneer jij wilt.', mult: 1, endless: true,
    stat: { k: 'avg', label: '3-dart gem.', hi: true, dec: 1 },
    rules: `Gewoon lekker gooien, zonder einde.<br><br>
      Na elke <b>3 pijlen</b> telt hij ze op en zie je je beurt-score groot in beeld.<br><br>
      Klaar? Druk op <b>Einde</b>. Dan zie je hoeveel pijlen je gooide, je gemiddelde per 3 pijlen en per pijl, je hoogste beurt en je 100+, 140+ en 180's.`,
    create: () => ({ cur: [], last: [], darts: 0, total: 0, visits: 0, best: 0, n100: 0, n140: 0, n180: 0, done: false }),
    apply(s, d) {
      s.ev = ''; s.cur.push(d); s.darts++; s.total += d.score;
      if (s.cur.length < 3) return;
      const v = s.cur.reduce((a, x) => a + x.score, 0);
      s.visits++; s.best = Math.max(s.best, v);
      if (v >= 100) s.n100++; if (v >= 140) s.n140++;
      if (v === 180) { s.n180++; s.ev = 'max'; } else if (v >= 100) s.ev = 'good';
      s.last = s.cur; s.cur = [];
    },
    view(s) {
      const done = !s.cur.length && s.last.length, arr = done ? s.last : s.cur, v = arr.reduce((a, x) => a + x.score, 0);
      return `<div class="label">${done ? 'Beurt-score' : 'Deze beurt'}</div><div class="big${done ? ' flash' : ''}">${arr.length ? v : 0}</div>${slots(s.cur, s.last)}
        <div class="hint">${done ? (v === 180 ? '🎯 ONE HUNDRED AND EIGHTY!' : v >= 140 ? 'Ton forty!' : v >= 100 ? 'Ton!' : 'Haal je pijlen uit het bord') : 'Gooi maar raak'}</div>
        <div class="stats3">${stat('Gem.', fmt(s.darts ? s.total / s.darts * 3 : 0, 1))}${stat('Pijlen', s.darts)}${stat('Hoogste', s.best || '–')}</div>
        <div class="stats3">${stat('100+', s.n100)}${stat('140+', s.n140)}${stat('180', s.n180)}</div>`;
    },
    result: s => ({ avg: s.darts ? s.total / s.darts * 3 : 0, darts: s.darts, visits: s.visits, best: s.best, n100: s.n100, n140: s.n140, x180: s.n180, perDart: s.darts ? s.total / s.darts : 0 }),
    summary(s) {
      const r = this.result(s);
      return `${r.darts} pijlen (${r.visits} ${r.visits === 1 ? 'beurt' : 'beurten'})<br>Gemiddeld <b>${fmt(r.avg, 1)}</b> per 3 pijlen · ${fmt(r.perDart, 1)} per pijl<br>Hoogste beurt ${r.best}<br>100+: ${r.n100} · 140+: ${r.n140} · 180: ${r.x180}`;
    },
  },
};


/* ---------- geluid (zelf opgewekt, geen bestanden nodig) ---------- */
const Snd = {
  on: store.get('dt_sound', true), ctx: null,
  unlock() {
    if (!this.ctx) { try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; } }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  // één toon: freq -> f2 (glijden), duur, golfvorm, volume, starttijd
  tone(f, dur, { f2 = f, type = 'sine', vol = .25, at = 0 } = {}) {
    const c = this.ctx, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(c.destination); o.start(t); o.stop(t + dur + .02);
  },
  play(name) {
    if (!this.on) return;
    this.unlock(); if (!this.ctx) return;
    const T = (f, d, o) => this.tone(f, d, o);
    switch (name) {
      case 'dart': T(900, .05, { type: 'triangle', vol: .18 }); break;                        // pijl gezien
      case 'hit': T(1320, .09, { vol: .22 }); T(1760, .12, { vol: .18, at: .07 }); break;       // raak
      case 'whistle':                                                                            // positief fluitje
        T(1400, .13, { f2: 2300, vol: .22 }); T(1700, .26, { f2: 2900, vol: .22, at: .16 }); break;
      case 'start': [660, 880, 1320].forEach((f, i) => T(f, i === 2 ? .3 : .12, { type: 'square', vol: .09, at: i * .18 })); break;
      case 'bust': T(420, .35, { f2: 140, type: 'sawtooth', vol: .1 }); break;
      case 'miss': T(330, .16, { f2: 250, type: 'triangle', vol: .14 }); break;
      case 'max': case 'done':                                                                   // fanfare
        [523, 659, 784, 1047].forEach((f, i) => T(f, i === 3 ? .45 : .14, { type: 'square', vol: .08, at: i * .13 }));
        if (name === 'max') T(1400, .3, { f2: 2600, vol: .18, at: .65 }); break;
      case 'warn': T(520, .14, { type: 'square', vol: .08 }); T(390, .2, { type: 'square', vol: .08, at: .18 }); break;
      case 'thud': T(160, .12, { f2: 70, vol: .3 }); T(900, .03, { type: 'triangle', vol: .08 }); break;          // pijl in het bord
      case 'trip': T(160, .1, { f2: 70, vol: .25 }); [1568, 2093, 2637].forEach((f, i) => T(f, .12, { vol: .12, at: .05 + i * .06 })); break;   // triple: belletjes
      case 'dbl': T(160, .1, { f2: 70, vol: .25 }); T(1175, .1, { vol: .16, at: .05 }); T(1568, .16, { vol: .16, at: .14 }); break;           // dubbel: ding-dong
      case 'bull': T(160, .1, { f2: 70, vol: .25 }); T(300, .35, { f2: 900, type: 'triangle', vol: .2, at: .05 }); break;                   // bull: boing
      case 'nul': T(220, .25, { f2: 110, type: 'triangle', vol: .16 }); T(196, .3, { f2: 98, type: 'triangle', vol: .12, at: .2 }); break;     // mis: wah-wah
    }
  },
  // gebeurtenis uit een spel -> geluid (anders: geluid passend bij het vak)
  forEvent(ev, d) {
    const e = { good: 'whistle', max: 'max', bust: 'bust', miss: 'nul' }[ev];
    if (e) return this.play(e);
    if (d && !d.score) return this.play('nul');
    if (d && (d.label === 'Bull' || d.label === '25')) return this.play('bull');
    if (d && d.m === 3) return this.play('trip');
    if (d && d.m === 2) return this.play('dbl');
    this.play(ev === 'hit' ? 'hit' : 'thud');
  },
  toggle() { this.on = !this.on; store.set('dt_sound', this.on); if (this.on) this.play('hit'); return this.on; },
};
addEventListener('pointerdown', () => { Snd.unlock(); Voice.unlock(); }, { once: true });

/* ---------- stem: na elke beurt het totaal, Engelse uitspraak (zoals een caller) ---------- */
const NUM_EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS_EN = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
function numEn(n) {
  if (n < 20) return NUM_EN[n];
  if (n < 100) return TENS_EN[(n / 10) | 0] + (n % 10 ? '-' + NUM_EN[n % 10] : '');
  return NUM_EN[(n / 100) | 0] + ' hundred' + (n % 100 ? ' and ' + numEn(n % 100) : '');
}
const Voice = {
  on: store.get('dt_voice', true), said: [],
  ok() { return 'speechSynthesis' in window; },
  voice() {
    const vs = this.ok() ? speechSynthesis.getVoices() : [];
    return vs.find(v => /^en[-_]GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
  },
  unlock() { if (this.ok() && !this.unlocked) { this.unlocked = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } },
  say(t) {
    this.said.push(t); if (this.said.length > 20) this.said.shift();
    if (!this.on || !this.ok()) return;
    const u = new SpeechSynthesisUtterance(t), v = this.voice();
    u.lang = v ? v.lang : 'en-GB'; if (v) u.voice = v; u.rate = 1.05; u.pitch = 1;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  },
  // tekst voor een afgeronde beurt
  text(s) {
    if (s.done && s.won) return 'Game shot!';
    if (s.done && s.bot && !s.won) return null;
    if (s.msg === 'BUST') return 'No score';
    const v = (s.last || []).reduce((a, d) => a + (d.score || 0), 0);
    return v === 180 ? 'One hundred and eighty!' : v === 0 ? 'No score' : numEn(v);
  },
  visit(s) { const t = this.text(s); if (t) this.say(t); },
  toggle() { this.on = !this.on; store.set('dt_voice', this.on); if (this.on) this.say('Game on'); else if (this.ok()) speechSynthesis.cancel(); return this.on; },
};

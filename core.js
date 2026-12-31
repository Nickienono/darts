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
  if (n != null) {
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
    const pre = key === 'x01' ? s.visitStart : key === 'co' ? s.targets[s.i] : 0, okBefore = s.ok;
    g.apply(s, d);
    if (!s.cur.length && s.last.length === 3 && s.msg !== 'BUST' && s.last.reduce((a, x) => a + (x.score || 0), 0) === 180) n180++;
    if (key === 'x01' && s.done) fin = Math.max(fin, pre);
    if (key === 'co' && s.ok > okBefore) fin = Math.max(fin, pre);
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
    if (k === 'x01') { const c = rs.slice(-10).map(r => r.co); extra = stat('Uitgooi%', fmt(c.reduce((a, b) => a + b, 0) / c.length)); }
    let zlist = '';
    if (k === 'zone') {
      // per vak: totaal raak-% over alle sessies
      const by = {};
      for (const r of rs) { const t = by[r.target] || (by[r.target] = { h: 0, d: 0, n: 0 }); t.h += r.hits; t.d += r.darts; t.n++; }
      zlist = `<div class="zlist">${Object.entries(by).map(([t, v]) => `${t}: <b>${fmt(v.h / v.d * 100)}%</b> (${v.n}x)`).join('<br>')}</div>`;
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
      s.ev = ok ? 'hit' : '';
      s.cur.push({ label: d.label, ok });
      if (s.cur.length === 3) {
        const vh = s.cur.filter(x => x.ok).length;
        if (vh === 3) s.ev = 'good';                        // 3x raak = fluitje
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
      s.msg = ''; s.ev = '';
      if ((s.rem <= 40 && s.rem % 2 === 0) || s.rem === 50) s.dblAtt++;
      s.darts++; s.cur.push(d);
      const nr = s.rem - d.score;
      if (nr < 0 || nr === 1 || (nr === 0 && !d.dbl)) {
        s.msg = 'BUST'; s.ev = 'bust'; s.rem = s.visitStart; s.last = s.cur; s.cur = []; return;
      }
      s.rem = nr;
      if (nr === 0) { s.done = true; s.last = s.cur; s.cur = []; return; }
      if (s.cur.length === 3) {
        const vs = s.visitStart - s.rem;
        s.ev = vs === 180 ? 'max' : vs >= 100 ? 'good' : '';   // 100+ = fluitje
        s.last = s.cur; s.cur = []; s.visitStart = s.rem;
      }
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
      s.ev = ''; s.vh = s.vh || 0;
      s.darts++; s.cur.push(d);
      if (d.n === s.target) {
        s.hits++; s.vh++; s.ev = 'hit';
        if (s.target === 25) s.done = true; else s.target = s.target === 20 ? 25 : s.target + 1;
      }
      if (s.cur.length === 3 || s.done) {
        if (s.vh === 3) s.ev = 'good';                      // 3x raak = fluitje
        s.last = s.cur; s.cur = []; s.vh = 0;
      }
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
      s.ev = '';
      s.cur.push(d);
      if (d.n === t && d.m === 2) { s.score += v; s.rh++; s.hits++; s.ev = 'hit'; }
      if (s.cur.length === 3) {
        s.ev = s.rh === 3 ? 'good' : s.rh ? s.ev : 'miss';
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
      s.ev = '';
      if (!end) { s.msg = ''; return; }
      s.ev = end === 'ok' ? 'good' : 'miss';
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
    }
  },
  // gebeurtenis uit een spel -> geluid
  forEvent(ev) { this.play({ hit: 'hit', good: 'whistle', max: 'max', bust: 'bust', miss: 'miss' }[ev] || 'dart'); },
  toggle() { this.on = !this.on; store.set('dt_sound', this.on); if (this.on) this.play('hit'); return this.on; },
};
addEventListener('pointerdown', () => Snd.unlock(), { once: true });

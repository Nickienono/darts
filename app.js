'use strict';
/* DART TRAINER — telefoon-app: spel, camera, koppelen. Logica staat in core.js */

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
  Sync.changed();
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
  Sync.changed();
  if (S.state.done) finish();
}

function undo() {
  if (!S || !S.darts.length) return;
  S.darts.pop();
  rebuild();
  Cam.awaitClear = S.state.cur.length === 0 && S.darts.length > 0;
  mult = GAMES[S.key].mult;
  renderGame();
  Sync.changed();
}

function finish() {
  const g = GAMES[S.key];
  const res = store.get('dt_results', []);
  res.push({ g: S.key, t: Date.now(), ...g.result(S.state) });
  store.set('dt_results', res);
  S.saved = true;
  Sync.changed();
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
    if (b.dataset.undo) { if (S && S.saved) unsave(); return undo(); }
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
  // tik op een pijl in de beurt om hem te verbeteren
  $('#gview').addEventListener('click', e => {
    const sp = e.target.closest('.slots span'); if (!sp || !S) return;
    const j = [...sp.parentElement.children].indexOf(sp);
    const idx = visitIndices(S.state, S.darts.length)[j];
    if (idx == null) return;
    Picker.open(`Pijl ${j + 1} aanpassen`, GAMES[S.key].pad === 'hm', d => fixDart(idx, d));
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
  if (page === 'koppel') renderKoppel();
  updateCam();
  Sync.changed();
  window.scrollTo(0, 0);
}

function renderHome() {
  const res = store.get('dt_results', []);
  $('#gameList').innerHTML = Object.entries(GAMES).map(([k, g]) => {
    const b = bestOf(k, res);
    return `<button class="gcard" data-game="${k}">${b != null ? `<span class="best">best ${fmt(b, g.stat.dec)}</span>` : ''}
      <b>${g.name}</b><p>${g.desc}</p></button>`;
  }).join('');
}

function renderStats() { $('#statList').innerHTML = statsHTML(store.get('dt_results', [])); }

/* =========================================================
   KOPPELEN — via relay.js (online, versleuteld). Werkt overal:
   telefoon en computer hoeven niet op hetzelfde wifi te zitten.
   Elke gekoppelde computer heeft een eigen kanaal + sleutel.
   ========================================================= */
const Sync = {
  computers: store.get('dt_computers', []),   // [{id, name, ch, key, created}]
  keys: {},                                   // ch -> CryptoKey
  pairing: null,                              // {code, until, kp?}
  seenCmd: new Set(),
  timer: null,

  async init() {
    for (const c of this.computers) this.keys[c.ch] = await aesKey(c.key);
    Relay.onStatus(() => renderKoppel());
    Relay.on((t, s) => this.onMsg(t, s));
    this.computers.forEach(c => Relay.sub(T.cmd(c.ch)));
    Relay.onStatus(ok => { if (ok) this.pushAll(); });
    Relay.start();
    setInterval(() => this.beat(), 5000);
    renderKoppel();
  },

  save() { store.set('dt_computers', this.computers); },

  // status gewijzigd -> na korte pauze naar alle computers sturen
  changed() { clearTimeout(this.timer); this.timer = setTimeout(() => this.pushAll(), 250); },

  async pushAll() {
    if (!Relay.ok || !this.computers.length) return;
    const snap = snapshot();
    for (const c of this.computers) Relay.pub(T.state(c.ch), await seal(this.keys[c.ch], snap), true);
  },

  async beat() {
    if (!Relay.ok) return;
    for (const c of this.computers) Relay.pub(T.beat(c.ch), await seal(this.keys[c.ch], { t: Date.now(), cam: !!Cam.stream }));
  },

  // ---- koppelen ----
  newCode() {
    if (this.pairing) Relay.unsub(T.pair(this.pairing.code));
    const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
    this.pairing = { code, until: Date.now() + 10 * 60e3 };
    Relay.sub(T.pair(code));
    renderKoppel();
  },

  async onMsg(topic, text) {
    const p = this.pairing;
    if (p && topic === T.pair(p.code)) {
      if (Date.now() > p.until || p.busy) return;      // alleen het eerste verzoek telt
      p.busy = true;
      try {
        const hello = JSON.parse(text);
        if (typeof hello.pub !== 'string' || typeof hello.nonce !== 'string' || !/^[0-9a-f]{8,64}$/.test(hello.nonce)) throw new Error();
        const { kp, pub } = await ecdhPair();
        const shared = await ecdhShared(kp, hello.pub);
        const comp = { id: rid(6), name: String(hello.name || 'Computer').slice(0, 40), ch: rid(16), key: newAesRaw(), created: Date.now() };
        this.keys[comp.ch] = await aesKey(comp.key);
        this.computers.push(comp); this.save();
        Relay.sub(T.cmd(comp.ch));
        Relay.pub(T.reply(p.code, hello.nonce), JSON.stringify({ pub, box: await seal(shared, { ch: comp.ch, key: comp.key, id: comp.id }) }));
        Relay.unsub(T.pair(p.code));
        this.pairing = null;
        toast('Computer gekoppeld ✓');
        renderKoppel();
        this.pushAll();
      } catch (e) { p.busy = false; }
      return;
    }
    const comp = this.computers.find(c => topic === T.cmd(c.ch));
    if (!comp) return;
    try {
      const cmd = await unseal(this.keys[comp.ch], text);
      // oude of dubbele opdrachten negeren
      if (!cmd || Math.abs(Date.now() - cmd.ts) > 120e3 || this.seenCmd.has(cmd.n)) return;
      this.seenCmd.add(cmd.n);
      if (cmd.type === 'bye') return this.remove(comp.id, false);
      applyCmd(cmd);
    } catch (e) {}
  },

  async remove(id, tellComputer = true) {
    const c = this.computers.find(x => x.id === id); if (!c) return;
    if (tellComputer) Relay.pub(T.state(c.ch), await seal(this.keys[c.ch], { revoked: true }), true);
    else Relay.pub(T.state(c.ch), '', true);   // bewaarde status wissen
    Relay.unsub(T.cmd(c.ch));
    this.computers = this.computers.filter(x => x.id !== id); this.save();
    delete this.keys[c.ch];
    renderKoppel();
  },
};

// Wat de computer te zien krijgt.
function snapshot() {
  return {
    results: store.get('dt_results', []).slice(-300),
    session: S ? { key: S.key, opts: S.opts, darts: S.darts, done: S.state.done } : null,
    page: curPage, cam: !!Cam.stream, t: Date.now(),
  };
}

// Opdracht van de computer uitvoeren (alleen voor het spel dat nu loopt).
function applyCmd(c) {
  if (!S || !c || c.seed !== S.opts.seed) return;
  if (c.type === 'undo') { if (S.saved) unsave(); undo(); toast('Computer: laatste pijl terug'); }
  if (c.type === 'fix' && Number.isInteger(c.i)) {
    const d = dartFromSpec(c.d);
    if (d) fixDart(c.i, d, 'Computer');
  }
}

function unsave() {
  const r = store.get('dt_results', []); r.pop(); store.set('dt_results', r);
  S.saved = false; $('#done').hidden = true;
}

// Een eerder gegooide pijl verbeteren; het spel wordt opnieuw doorgerekend.
function fixDart(i, d, who) {
  if (!S || i < 0 || i >= S.darts.length) return;
  if (S.saved) unsave();
  S.darts[i] = d;
  rebuild();
  Cam.awaitClear = S.state.cur.length === 0 && S.darts.length > 0;
  mult = GAMES[S.key].mult;
  renderGame();
  Sync.changed();
  toast(`${who ? who + ': ' : ''}pijl aangepast naar ${d.label}`);
  if (S.state.done) finish();
}

function renderKoppel() {
  const el = $('#kpBody'); if (!el || curPage !== 'koppel') return;
  const viewUrl = location.origin + location.pathname.replace(/[^/]*$/, '') + 'kijk.html';
  const conn = Relay.ok ? '<p class="ok">● Online — koppelen werkt overal</p>'
    : '<p class="red">○ Geen verbinding met de koppeldienst (internet nodig)</p>';
  const p = Sync.pairing, left = p ? Math.max(0, Math.round((p.until - Date.now()) / 1000)) : 0;
  const codeHTML = p && left > 0
    ? `<div class="kpcode">${p.code.slice(0, 3)} ${p.code.slice(3)}</div><p class="empty">Nog ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} geldig · werkt één keer</p>`
    : '';
  el.innerHTML = `
    <div class="scard">${conn}
      <p>Open op je computer, waar je ook bent:</p>
      <div class="mono big-url">${viewUrl}</div>
    </div>
    <div class="scard"><h2>Koppelcode</h2>
      <p class="empty">Vul deze code in op de computer. Elke computer krijgt daarna een eigen unieke sleutel.</p>
      ${codeHTML}
      <button id="btnNewCode" ${Relay.ok ? '' : 'disabled'}>${codeHTML ? 'Nieuwe code' : 'Maak koppelcode'}</button>
    </div>
    <div class="scard"><h2>Gekoppelde computers (${Sync.computers.length})</h2>
      ${Sync.computers.map(c => `<div class="kprow"><span>${c.name.replace(/[<>&]/g, '')}<br><span class="empty">sinds ${new Date(c.created).toLocaleDateString('nl-NL')}</span></span>
        <button class="ghost small" data-unpair="${c.id}">Ontkoppel</button></div>`).join('') || '<p class="empty">Nog geen</p>'}
    </div>`;
  $('#btnNewCode').onclick = () => Sync.newCode();
  el.querySelectorAll('[data-unpair]').forEach(b => b.onclick = () => {
    if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Zeker?'; return; }
    Sync.remove(b.dataset.unpair); toast('Computer ontkoppeld');
  });
}
setInterval(() => { if (curPage === 'koppel' && Sync.pairing) renderKoppel(); }, 1000);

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
    dart.pt = [Math.round(this.bx[tip] * 10) / 10, Math.round(this.by[tip] * 10) / 10];   // echte plek, voor de computer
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
    store.set('dt_results', []); wipeArm = false; e.target.textContent = 'Alle stats wissen'; renderStats(); Sync.changed();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) Cam.stop(); else updateCam();
  });
}

buildPad();
Cam.init();
wire();
show('home');
Sync.init();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js');

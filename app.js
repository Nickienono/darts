'use strict';
/* DART TRAINER — telefoon-app: spel, camera, koppelen. Logica staat in core.js */

// ---------- sessie ----------
let S = null;         // huidige spel-sessie
let mult = 1;         // gekozen multiplier
let curPage = 'home';

function startGame(key, extra = {}) {
  const { mp, ...o } = extra;   // mp = {mid, set} bij een potje tegen een vriend
  S = { key, opts: { seed: (Date.now() % 2147483647) | 0, ...o }, darts: [], saved: false, mp: mp || null };
  S.state = GAMES[key].create(S.opts);
  mult = GAMES[key].mult;
  $('#gtitle').textContent = GAMES[key].name;
  Cam.resetBoard();
  show('game');
  Sync.changed();
  const go = () => {
    Snd.play('start');
    // eerste keer dit spel? meteen de uitleg laten zien
    if (!store.get('dt_seen_' + key, false)) { store.set('dt_seen_' + key, true); showRules(key); }
  };
  // camera aan? eerst checken of de kalibratie nog klopt, dan pas starten
  if (Cam.enabled) Wiz.open(go); else go();
}

function showRules(key) {
  $('#rulesTitle').textContent = GAMES[key].name;
  $('#rulesText').innerHTML = GAMES[key].rules;
  $('#rules').hidden = false;
}

// ---------- keuzemenu: bot-niveau (501, Around the Clock) of getallen (Vak-training) ----------
let setupSel = store.get('dt_setup', { key: 'x01', lvl: 5, nums: [20] });
function renderSetup() {
  const s = setupSel, g = GAMES[s.key];
  $('#setupTitle').textContent = g.name.toUpperCase();
  if (g.setup === 'bot') {
    $('#setupBody').innerHTML = `<p class="rules small">Je speelt tegen de bot. Na elke beurt van jou gooit hij. Kies zijn niveau.</p>
      <div class="zones lvls">${[...Array(10)].map((_, i) => `<button data-lvl="${i + 1}" class="${s.lvl === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('')}</div>
      <div class="zlabel">Niveau ${s.lvl}: ${s.lvl === 10 ? 'absolute pro' : s.lvl >= 8 ? 'sterke speler' : s.lvl >= 5 ? 'clubspeler' : s.lvl >= 3 ? 'kroegspeler' : 'amateur'} · gooit 501 gemiddeld uit in ± ${Math.round(BOT_DARTS[s.lvl])} pijlen (gem. ${fmt(501 / BOT_DARTS[s.lvl] * 3)})</div>
      <p class="empty small">Tegen een vriend spelen? Dat doe je via Samen.</p>`;
  } else {
    s.nums = zoneNums(s.nums);
    $('#setupBody').innerHTML = `<p class="rules small">Kies 1 tot 4 getallen. Je mikt per beurt op het volgende getal.</p>
      <div id="setupBoard">${boardSVG(s.nums, 'all')}<div class="zlabel">${s.nums.map(numLabel).join(' · ')}</div></div>
      <div class="snums">${ZONE_NUMS.map(n => `<button data-sn="${n}" class="${s.nums.includes(n) ? 'on' : ''}">${numLabel(n)}</button>`).join('')}</div>
      <p class="empty small">${s.nums.length}/4 gekozen · tik nog eens om weg te halen</p>`;
  }
}
function openSetup(key) { setupSel.key = key; renderSetup(); $('#setup').hidden = false; }
function setupOpts() { return GAMES[setupSel.key].setup === 'bot' ? { bot: setupSel.lvl } : { nums: zoneNums(setupSel.nums) }; }

function rebuild() {
  const g = GAMES[S.key];
  S.state = g.create(S.opts);
  for (const d of S.darts) g.apply(S.state, d);
  if (S.ended) S.state.done = true;   // eindeloos spel dat al op Einde stond
}

// Einde (Vak-training, Lekker smijten)
function endGame() {
  if (!S || S.state.done) return;
  if (!S.darts.length) return show('home');
  S.ended = true; S.state.done = true; renderGame(); Sync.changed(); finish();
}

function throwDart(d, fromCam) {
  if (!S || S.state.done) return;
  S.darts.push(d);
  GAMES[S.key].apply(S.state, d);
  mult = GAMES[S.key].mult;
  if (navigator.vibrate) navigator.vibrate(fromCam ? [30, 40, 30] : 15);
  if (!S.state.done) Snd.forEvent(S.state.ev, S.key === 'x01' || S.key === 'smijt' ? d : null);   // bij raak-spellen telt alleen raak/mis
  if (S.state.cur.length === 0) {
    Cam.awaitClear = true;   // beurt klaar -> volgende verandering = pijlen eruit
    Voice.visit(S.state);    // stem: totaal van de 3 pijlen (Engels)
  }
  if (S.state.note) toast(S.state.note);              // bv. Vak-training: uitslag van een blok van 30
  else if (fromCam) toast('📷 ' + d.label);
  renderGame();
  Sync.changed();
  if (S.state.done) finish();
}

function undo() {
  if (!S || !S.darts.length) return;
  S.darts.pop(); S.ended = false;
  rebuild();
  Cam.awaitClear = S.state.cur.length === 0 && S.darts.length > 0;
  mult = GAMES[S.key].mult;
  renderGame();
  Sync.changed();
}

function finish() {
  const g = GAMES[S.key];
  const res = store.get('dt_results', []);
  res.push({ g: S.key, t: Date.now(), ...g.result(S.state), ...gameExtras(S.key, S.opts, S.darts), d: S.darts.map(x => x.label) });   // d = elke pijl
  store.set('dt_results', res);
  S.saved = true;
  Snd.play('done');
  Sync.changed();
  if (window.DB) DB.soon();                                // online opslaan
  if (window.MP) MP.publishRank();                       // ranking bijwerken (180's, hoogste finish)
  if (S.mp && window.MP) return MP.setDone();          // tegen een vriend: set-uitslag + klassement
  $('#doneText').innerHTML = g.summary(S.state);
  $('#btnDoneUndo').textContent = g.endless ? '↶ Toch verder gooien' : '↶ Laatste pijl terug';
  $('#done').hidden = false;
}

function renderGame() {
  if (!S) return;
  $('#gview').innerHTML = GAMES[S.key].view(S.state);
  const hm = GAMES[S.key].pad === 'hm';
  $('#pad').hidden = hm; $('#padHM').hidden = !hm;
  $('#btnEnd').hidden = !GAMES[S.key].endless || S.state.done;
  $$('.mult button').forEach(b => b.classList.toggle('on', +b.dataset.m === mult));
  $('#btnCamToggle').classList.toggle('on', Cam.enabled);
  if (window.MP) MP.bar();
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
  if (page === 'samen' && window.MP) MP.render();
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
    Relay.onStatus(ok => { if (ok) { this.sentRes = {}; this.pushAll(); } });
    Relay.start();
    setInterval(() => this.beat(), 5000);
    setInterval(() => this.sendPeek(), 1000);
    renderKoppel();
  },

  save() { store.set('dt_computers', this.computers); },

  // status gewijzigd -> meteen (gebundeld) naar alle computers sturen
  changed() { clearTimeout(this.timer); this.timer = setTimeout(() => { this.pushAll(); if (window.MP) MP.progress(); }, 30); },

  // spelstatus is klein en gaat direct; de scorelijst alleen als die veranderd is
  sentRes: {},
  async pushAll() {
    if (!Relay.ok || !this.computers.length) return;
    const snap = snapshot(), res = store.get('dt_results', []).slice(-300).map(({ d, ...r }) => r);   // pijlen-lijst niet naar de pc (te groot)
    const rk = res.length + ':' + (res.length ? res[res.length - 1].t : 0);
    for (const c of this.computers) {
      const k = this.keys[c.ch];
      Relay.pub(T.state(c.ch), await seal(k, snap), true);
      if (this.sentRes[c.ch] !== rk) { Relay.pub(T.res(c.ch), await seal(k, res), true); this.sentRes[c.ch] = rk; }
    }
  },

  // camerabeeld (met raster) naar computers die erom vroegen — klein JPEG, ±1x per seconde
  peek: {},
  async sendPeek() {
    const now = Date.now(), list = this.computers.filter(c => this.peek[c.ch] > now);
    if (!Relay.ok || !list.length) return;
    let img = null;
    if (Cam.stream && Cam.vw) {
      if (Cam.cal && !Cam.calMode && Cam.drag < 0) { Cam.q = Cam.score(); renderCalQ(); }   // live meten
      Cam.draw();
      const W = 560, H = Math.round(560 * Cam.vh / Cam.vw);
      const c = this.peekCv || (this.peekCv = document.createElement('canvas'));
      c.width = W; c.height = H;
      const x = c.getContext('2d');
      x.drawImage(Cam.video, 0, 0, W, H); x.drawImage(Cam.ov, 0, 0, W, H);
      img = c.toDataURL('image/jpeg', .6);
    }
    const msg = { img, t: now, q: Cam.cal ? Cam.q : null, d: calScore.last || null, cal: !!Cam.cal,
      page: curPage, wiz: Wiz.isOpen ? Wiz.state : '', status: ($('.camstatus') || {}).textContent || '' };
    for (const c of list) Relay.pub(T.cam(c.ch), await seal(this.keys[c.ch], msg));
  },

  async beat() {
    if (!Relay.ok) return;
    for (const c of this.computers) Relay.pub(T.beat(c.ch), await seal(this.keys[c.ch], camInfo()));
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
      if (cmd.type === 'peek') { this.peek[comp.ch] = Date.now() + 15000; this.sendPeek(); return; }
      applyCmd(cmd);
    } catch (e) {}
  },

  async remove(id, tellComputer = true) {
    const c = this.computers.find(x => x.id === id); if (!c) return;
    if (tellComputer) Relay.pub(T.state(c.ch), await seal(this.keys[c.ch], { revoked: true }), true);
    else Relay.pub(T.state(c.ch), '', true);   // bewaarde status wissen
    Relay.pub(T.res(c.ch), '', true);
    Relay.unsub(T.cmd(c.ch));
    this.computers = this.computers.filter(x => x.id !== id); this.save();
    delete this.keys[c.ch];
    renderKoppel();
  },
};

// Wat de computer te zien krijgt.
function snapshot() {
  return {
    session: S ? { key: S.key, opts: S.opts, darts: S.darts, done: S.state.done } : null,
    page: curPage, ...camInfo(),
  };
}
function camInfo() { return { t: Date.now(), cam: !!Cam.stream, q: Cam.stream && Cam.cal ? Cam.q : null }; }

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
  const r = store.get('dt_results', []), gone = r.pop(); store.set('dt_results', r);
  if (window.DB) DB.drop(gone);                                  // ook online weghalen
  S.saved = false; $('#done').hidden = true;
}

// Een eerder gegooide pijl verbeteren; het spel wordt opnieuw doorgerekend.
function fixDart(i, d, who) {
  if (!S || i < 0 || i >= S.darts.length) return;
  if (S.saved) unsave();
  const c0 = S.state.cur.length;
  S.darts[i] = d;
  rebuild();
  // alleen als de beurt erdoor anders afloopt (bv. bust/uit); anders weet de camera zelf al of het bord leeg is
  if (S.state.cur.length !== c0) Cam.awaitClear = S.state.cur.length === 0 && Cam.count > 0;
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

/* ---------- Hoe goed is de kalibratie? (0 – 1) ----------
   Een dartbord heeft een vast patroon: de vakken wisselen donker/licht
   (20 = donker) en de dubbel- en triple-ring wisselen rood/groen (20 = rood).
   We kijken op 1000 plekken of het beeld precies dat patroon laat zien.
   Klopt het raster niet, dan vallen de meetpunten naast de ringen -> lage score. */
const Q_OK = 0.6, Q_BAD = 0.42;
// meetpunten: s = enkel vak (donker/licht), r = ring (rood/groen), e = net naast een ring (geen kleur)
const CAL_R = [[58, 's'], [135, 's'], [101, 'r'], [105, 'r'], [164, 'r'], [168, 'r'], [96, 'e'], [110, 'e'], [159, 'e'], [174, 'e']];
function calScore(pts, fr, raw) {
  let H; try { H = solveH(BOARD_CAL, pts); } catch (e) { return 0; }
  if (!H || H.some(v => !isFinite(v))) return 0;
  const sl = [], sp = [], rq = [], rp = [], satR = [], satS = [];
  const qR = [0, 0, 0, 0], qRn = [0, 0, 0, 0], qS = [0, 0, 0, 0], qSn = [0, 0, 0, 0];   // per kwart van het bord
  let miss = 0;
  for (let i = 0; i < 20; i++) {
    const dark = i % 2 === 0 ? 1 : -1;          // 20, 18, 13 … zijn donker met rode ringen
    for (const da of [-7.5, -3, 0, 3, 7.5]) {          // ±7,5° = vlak bij de draad: verraadt draaiing
      const a = (i * 18 + da) * Math.PI / 180, sa = Math.sin(a), ca = Math.cos(a);
      for (const [r, kind] of CAL_R) {
        const p = applyH(H, r * sa, r * ca), x = Math.round(p[0] * fr.s), y = Math.round(p[1] * fr.s);
        if (x < 1 || y < 1 || x >= fr.W - 1 || y >= fr.H - 1) { miss++; continue; }
        let R = 0, G = 0, B = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const j = ((y + dy) * fr.W + x + dx) * 4; R += fr.d[j]; G += fr.d[j + 1]; B += fr.d[j + 2];
        }
        R /= 9; G /= 9; B /= 9;
        const sat = Math.max(R, G, B) - Math.min(R, G, B), qd = (i / 5) | 0;
        if (kind === 's') { sl.push(.3 * R + .59 * G + .11 * B); sp.push(-dark); satS.push(sat); }
        else if (kind === 'e') satS.push(sat);
        else { rq.push(R - G); rp.push(dark); satR.push(sat); }
        if (kind === 'r') { qR[qd] += sat; qRn[qd]++; } else { qS[qd] += sat; qSn[qd]++; }
      }
    }
  }
  const corr = (v, p) => {
    if (v.length < 10) return 0;
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    let num = 0, den = 0;
    for (let k = 0; k < v.length; k++) { num += (v[k] - m) * p[k]; den += (v[k] - m) ** 2; }
    return den > 1e-6 ? num / Math.sqrt(den * v.length) : 0;
  };
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const cL = corr(sl, sp), cR = corr(rq, rp);
  const cS = (avg(satR) - avg(satS)) / (avg(satR) + avg(satS) + 10);
  const keep = 1 - miss / (100 * CAL_R.length);
  if (!raw) calScore.last = { vakken: +cL.toFixed(2), ringen: +cR.toFixed(2), kleur: +cS.toFixed(2), inBeeld: +keep.toFixed(2) };
  if (cL < 0) return cL * .1;              // negatief = patroon omgekeerd (90° gedraaid getikt)
  // raw = voor het uitlijnen: ook kleine verbeteringen tellen (scherper op de ringen)
  if (raw) return (.4 * cL + .3 * Math.max(cR, 0) + .3 * cS) * keep;
  // elk kwart moet zijn ringen laten zien: ligt het raster aan één kant ernaast, dan zakt de score
  let qMin = 1;
  for (let k = 0; k < 4; k++) {
    if (qRn[k] < 10 || qSn[k] < 10) continue;          // kwart buiten beeld: telt al mee in 'keep'
    const r = qR[k] / qRn[k], s = qS[k] / qSn[k];
    qMin = Math.min(qMin, Math.max(0, (r - s) / (r + s + 10)) / .3);
  }
  if (calScore.last) calScore.last.kwart = +Math.min(1, qMin).toFixed(2);
  return (.4 * cL + .3 * Math.max(cR, 0) + .3 * Math.min(1, Math.max(0, cS / .45))) * keep * (1 - calScore.qw + calScore.qw * Math.min(1, qMin));
}
calScore.qw = .4;   // hoe zwaar een slecht kwart weegt

// Kleine stapjes met de 4 punten schuiven zolang de score beter wordt.
function climb(pts, fr, size) {
  let best = pts.map(p => [...p]), bs = calScore(best, fr, true), step = size / 40, loops = 0;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (step >= size / 2000 && loops++ < 500) {
    let better = false;
    for (let k = 0; k < 4; k++) for (const [dx, dy] of dirs) {
      const t = best.map(p => [...p]); t[k][0] += dx * step; t[k][1] += dy * step;
      const s = calScore(t, fr, true);
      if (s > bs + 1e-5) { bs = s; best = t; better = true; }
    }
    if (!better) step /= 2;
  }
  return best;
}
/* ---------- Bord automatisch vinden (geen tikken nodig) ----------
   1. kleurmasker: rode en groene pixels (dubbel, triple, bull)
   2. midden schatten; per straal de buitenste kleurpixel = buitenrand dubbel
   3. ellips passen met RANSAC (negeert rode/groene dingen op de achtergrond)
   4. 4 startpunten op de ellips; draaiing kiezen met het vakken-patroon,
      de 20 = de kandidaat die het meest bovenaan zit (borden hangen altijd 20-boven)
   5. fijn uitlijnen met refineCal                                              */
function ringMask(fr, st) {
  const w = Math.floor(fr.W / st), h = Math.floor(fr.H / st), m = new Uint8Array(w * h), d = fr.d;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = ((y * st) * fr.W + x * st) * 4, R = d[j], G = d[j + 1], B = d[j + 2];
    const mx = Math.max(R, G, B), mn = Math.min(R, G, B), c = mx - mn;
    if (mx < 30 || c < 26 || c / mx < .28) continue;
    let hu = mx === R ? ((G - B) / c) % 6 : mx === G ? (B - R) / c + 2 : (R - G) / c + 4;
    hu *= 60; if (hu < 0) hu += 360;
    if (hu < 22 || hu > 335) m[y * w + x] = 1; else if (hu > 75 && hu < 175) m[y * w + x] = 2;
  }
  // losse pixels weg
  const o = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!m[i]) continue;
    let n = 0; for (const q of [i - 1, i + 1, i - w, i + w, i - w - 1, i - w + 1, i + w - 1, i + w + 1]) if (m[q]) n++;
    if (n >= 3) o[i] = m[i];
  }
  return { m: o, w, h };
}

// Alleen een dartbord heeft rood en groen vlak naast elkaar (om en om in de ringen).
// Vakjes met allebei = "bordvakjes"; daarmee vinden we midden en grootte, los van rommel op de achtergrond.
function boardCells(m, w, h) {
  const cs = 6, cw = Math.ceil(w / cs), ch = Math.ceil(h / cs), red = new Uint16Array(cw * ch), grn = new Uint16Array(cw * ch);
  for (let i = 0; i < m.length; i++) if (m[i]) { const c = ((i / w / cs) | 0) * cw + (((i % w) / cs) | 0); m[i] === 1 ? red[c]++ : grn[c]++; }
  const cells = [];
  for (let c = 0; c < cw * ch; c++) if (red[c] >= 2 && grn[c] >= 2) cells.push([(c % cw + .5) * cs, ((c / cw) | 0) * cs + cs / 2]);
  return cells;
}

// kegelsnede A x² + B xy + C y² + D x + E y = 1 door punten (kleinste kwadraten)
function fitConic(P) {
  const M = [...Array(5)].map(() => [0, 0, 0, 0, 0]), b = [0, 0, 0, 0, 0];
  for (const [x, y] of P) {
    const r = [x * x, x * y, y * y, x, y];
    for (let i = 0; i < 5; i++) { b[i] += r[i]; for (let k = 0; k < 5; k++) M[i][k] += r[i] * r[k]; }
  }
  try { const s = gauss(M, b); return s.every(isFinite) ? s : null; } catch (e) { return null; }
}
function conicToEllipse([A, B, C, D, E]) {
  if (B * B - 4 * A * C >= 0) return null;
  const det = 4 * A * C - B * B, x0 = (B * E - 2 * C * D) / det, y0 = (B * D - 2 * A * E) / det;
  const F = A * x0 * x0 + B * x0 * y0 + C * y0 * y0 + D * x0 + E * y0 - 1;
  const tr = A + C, df = Math.sqrt((A - C) ** 2 + B * B), l1 = (tr + df) / 2, l2 = (tr - df) / 2;
  if (l1 <= 0 || l2 <= 0 || F >= 0) return null;
  const th = .5 * Math.atan2(B, A - C);           // as bij l1
  const a1 = Math.sqrt(-F / l1), a2 = Math.sqrt(-F / l2);
  return { x0, y0, e1: [Math.cos(th), Math.sin(th)], e2: [-Math.sin(th), Math.cos(th)], a1, a2 };
}
const conicErr = (c, x, y) => {
  const v = c[0] * x * x + c[1] * x * y + c[2] * y * y + c[3] * x + c[4] * y - 1;
  const gx = 2 * c[0] * x + c[1] * y + c[3], gy = c[1] * x + 2 * c[2] * y + c[4];
  return Math.abs(v) / (Math.hypot(gx, gy) + 1e-9);
};

function findBoardEllipse(fr) {
  const st = 2, { m, w, h } = ringMask(fr, st);
  const pts = boardCells(m, w, h);
  if (pts.length < 8) return null;
  // midden: mediaan van de bordvakjes, daarna uitschieters weg
  const med = a => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };
  let cx = med(pts.map(p => p[0])), cy = med(pts.map(p => p[1])), core = pts;
  for (let it = 0; it < 4; it++) {
    const ds = pts.map(p => Math.hypot(p[0] - cx, p[1] - cy)), md = med(ds);
    core = pts.filter((p, k) => ds[k] < md * 1.8 + 6);
    cx = core.reduce((s, p) => s + p[0], 0) / core.length; cy = core.reduce((s, p) => s + p[1], 0) / core.length;
  }
  const cd = core.map(p => Math.hypot(p[0] - cx, p[1] - cy)).sort((a, b) => a - b);
  const rMax = cd[Math.floor(cd.length * .95)] * 1.2 + 6;
  // stralen: buitenste kleurpixel (= buitenrand dubbel)
  const edge = [];
  for (let k = 0; k < 180; k++) {
    const a = k / 180 * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
    let last = -1;
    for (let r = 2; r < rMax; r += .7) {
      const x = Math.round(cx + dx * r), y = Math.round(cy + dy * r);
      if (x < 0 || y < 0 || x >= w || y >= h) break;
      if (m[y * w + x]) last = r;
    }
    if (last > 5) edge.push([(cx + dx * last) / 50 - cx / 50, (cy + dy * last) / 50 - cy / 50]);   // geschaald, t.o.v. midden
  }
  if (edge.length < 40) return null;
  // RANSAC
  let best = null, bestIn = [];
  const tol = 1.6 / 50;
  for (let it = 0; it < 250; it++) {
    const s = []; while (s.length < 5) { const p = edge[(Math.random() * edge.length) | 0]; if (!s.includes(p)) s.push(p); }
    const c = fitConic(s), e = c && conicToEllipse(c);
    if (!e || Math.min(e.a1, e.a2) / Math.max(e.a1, e.a2) < .25 || Math.max(e.a1, e.a2) * 50 > rMax * 1.4 || Math.hypot(e.x0, e.y0) * 50 > rMax * .5) continue;
    const inl = edge.filter(p => conicErr(c, p[0], p[1]) < tol);
    if (inl.length > bestIn.length) { bestIn = inl; best = c; }
  }
  if (!best || bestIn.length < edge.length * .45) return null;
  const c = fitConic(bestIn), el = c && conicToEllipse(c);
  if (!el) return null;
  const k = 50 * st / fr.s;                            // terug naar videopixels (zoals de kalibratiepunten)
  const E = { x0: (el.x0 + cx / 50) * k, y0: (el.y0 + cy / 50) * k, e1: el.e1, e2: el.e2, a1: el.a1 * k, a2: el.a2 * k, fit: bestIn.length / edge.length };
  // bull zoeken: binnen de triple-ring is alleen de bull rood/groen. Bij schuin kijken ligt hij NIET in het midden van de ovaal.
  let su = 0, sv = 0, sn = 0;
  for (let i = 0; i < m.length; i++) if (m[i]) {
    const [u, v] = toUnit(E, (i % w) * st / fr.s, ((i / w) | 0) * st / fr.s);
    if (u * u + v * v < .35 * .35) { su += u; sv += v; sn++; }
  }
  if (sn >= 4) E.bull = [su / sn, sv / sn];
  return E;
}
// ellips <-> eenheidscirkel
const toUnit = (E, x, y) => { const dx = x - E.x0, dy = y - E.y0; return [(dx * E.e1[0] + dy * E.e1[1]) / E.a1, (dx * E.e2[0] + dy * E.e2[1]) / E.a2]; };
const fromUnit = (E, u, v) => [E.x0 + E.a1 * u * E.e1[0] + E.a2 * v * E.e2[0], E.y0 + E.a1 * u * E.e1[1] + E.a2 * v * E.e2[1]];
// lijn door c in richting d snijden met de eenheidscirkel
function chord(c, d) {
  const b = c[0] * d[0] + c[1] * d[1], cc = c[0] * c[0] + c[1] * c[1] - 1, D = Math.sqrt(Math.max(0, b * b - cc));
  return [[c[0] + d[0] * (-b + D), c[1] + d[1] * (-b + D)], [c[0] + d[0] * (-b - D), c[1] + d[1] * (-b - D)]];
}
// Exacte perspectief-truc: koorden door de bull = beelden van middellijnen. Twee middellijnen staan loodrecht
// als hun beeldlijnen "geconjugeerd" zijn: de pool van de ene lijn ligt op de andere.
function candFromBull(E, t) {
  const c = E.bull, [A, A2] = chord(c, [Math.cos(t), Math.sin(t)]);
  const l = [A[1] - A2[1], A2[0] - A[0], A[0] * A2[1] - A2[0] * A[1]];   // lijn door A en A2
  const P = [l[0], l[1], -l[2]];                                         // pool t.o.v. eenheidscirkel
  let d = Math.abs(P[2]) < 1e-9 ? [P[0], P[1]] : [P[0] / P[2] - c[0], P[1] / P[2] - c[1]];
  const dn = Math.hypot(d[0], d[1]) || 1; d = [d[0] / dn, d[1] / dn];
  const [B, B2] = chord(c, d), pts = [A, B, A2, B2].map(p => fromUnit(E, p[0], p[1]));
  const cr = (pts[1][0] - pts[0][0]) * (pts[2][1] - pts[1][1]) - (pts[1][1] - pts[0][1]) * (pts[2][0] - pts[1][0]);
  return cr > 0 ? pts : [pts[0], pts[3], pts[2], pts[1]];               // 20 → 6 → 3 → 11 met de klok mee
}

function autoDetect(fr, size) {
  const el = findBoardEllipse(fr);
  if (!el) return { pts: null, q: 0, why: 'geen bord gevonden' };
  const P = t => [el.x0 + el.a1 * Math.cos(t) * el.e1[0] + el.a2 * Math.sin(t) * el.e2[0],
                  el.y0 + el.a1 * Math.cos(t) * el.e1[1] + el.a2 * Math.sin(t) * el.e2[1]];
  // richting zo kiezen dat 20 → 6 → 3 → 11 met de klok mee gaat op het scherm
  const p0 = P(0), p1 = P(Math.PI / 2), p2 = P(Math.PI);
  const dir = ((p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0])) > 0 ? 1 : -1;
  const cand = el.bull ? (psi => candFromBull(el, psi)) : (psi => [0, 1, 2, 3].map(k => P(psi + dir * k * Math.PI / 2)));
  // draaiing: patroon herhaalt elke 36°, dus 0–36° fijn zoeken
  const tries = [], flat = Math.min(el.a1, el.a2) / Math.max(el.a1, el.a2);
  // met bull: koordrichting 0–180° (perspectief maakt hoeken ongelijk); de juiste 20 kiezen we na het uitlijnen
  for (let deg = 0; deg < (el.bull ? 180 : 36); deg += el.bull ? 2 : 1.5) tries.push({ psi: deg * Math.PI / 180, s: calScore(cand(deg * Math.PI / 180), fr) });
  tries.sort((a, b) => b.s - a.s);
  // van de 10 mogelijke draaiingen: de 20 het meest bovenaan
  const upright = psi => {
    let pick = null, up = Infinity;
    for (let k = 0; k < 10; k++) {
      const c = cand(psi + k * Math.PI / 5), a = Math.atan2(c[0][0] - el.x0, -(c[0][1] - el.y0));
      if (Math.abs(a) < up) { up = Math.abs(a); pick = c; }
    }
    return pick;
  };
  // beste 3 (verschillende) draaiingen fijn uitlijnen, beste houden
  let best = { q: -1 };
  const used = [];
  for (const t of tries) {
    if (used.some(u => Math.abs(u - t.psi) < .1)) continue;
    used.push(t.psi);
    const r = refineCal(el.bull ? cand(t.psi) : upright(t.psi), fr, size);
    if (r.q > best.q) best = r;
    if (best.q >= .8 || used.length >= (flat < .6 ? 6 : 3)) break;   // heel schuin: meer startposities
  }
  // na het uitlijnen nog eens checken welke kant de 20 is
  // De 20 = het vak dat recht boven het midden ligt. Zwaartekracht van de telefoon gebruiken als die er is
  // (telefoon scheef in de houder), anders gewoon "boven in beeld".
  if (best.pts) {
    const c = best.pts, H = solveH(BOARD_CAL, c), mid = applyH(H, 0, 0), up = upDir();
    const rots = [...Array(10)].map((_, k) => rotateBy(c, k));
    // hoek van het 20-punt t.o.v. "omhoog", gemeten op het bord zelf (niet scheefgetrokken door de hoek)
    const Hi = solveH(c, BOARD_CAL), u = applyH(Hi, mid[0] + up[0] * 40, mid[1] + up[1] * 40), ua = Math.atan2(u[0], u[1]);
    const off = p => { const b = applyH(Hi, p[0], p[1]); let d = Math.atan2(b[0], b[1]) - ua; d = Math.atan2(Math.sin(d), Math.cos(d)); return Math.abs(d); };
    best.pts = rots.reduce((a, b) => off(b[0]) < off(a[0]) ? b : a);
  }
  return { ...best, el, why: best.q >= Q_OK ? '' : 'bord gevonden, uitlijnen lukt niet goed' };
}

// "omhoog" in het camerabeeld (telefoon staat rechtop in de houder)
function upDir() { return window.UP_OVERRIDE || [0, -1]; }

// kalibratie k × 36° draaien (patroon blijft kloppen, alleen de nummers schuiven)
function rotateBy(pts, k) {
  const Hb = solveH(BOARD_CAL, pts), a = k * Math.PI / 5;
  return BOARD_CAL.map(([x, y]) => applyH(Hb, x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a)));
}
// De 20 zit ergens anders? Draai naar het getikte punt.
function rotateCalTo(pts, tap) {
  let best = pts, bd = Infinity;
  for (let k = 0; k < 10; k++) {
    const img = rotateBy(pts, k), d = Math.hypot(img[0][0] - tap[0], img[0][1] - tap[1]);
    if (d < bd) { bd = d; best = img; }
  }
  return best;
}

// Niet goed? Nog een paar keer proberen vanaf iets andere startpunten.
function refineCal(pts, fr, size) {
  let best = climb(pts, fr, size), bq = calScore(best, fr);
  for (let t = 0; t < 6 && bq < .8; t++) {
    const start = pts.map(([x, y]) => [x + (Math.random() - .5) * size / 25, y + (Math.random() - .5) * size / 25]);
    const c = climb(start, fr, size), q = calScore(c, fr);
    if (q > bq) { bq = q; best = c; }
  }
  return { pts: best, q: bq };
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
    if (this.cal) { this.computeH(); this.q = this.cal.q != null ? this.cal.q : null; }

    const toVid = e => {
      const r = this.ov.getBoundingClientRect();
      // canvas gebruikt object-fit: contain -> rekening houden met randen
      const s = Math.min(r.width / this.ov.width, r.height / this.ov.height);
      const ox = (r.width - this.ov.width * s) / 2, oy = (r.height - this.ov.height * s) / 2;
      return [(e.clientX - r.left - ox) / s, (e.clientY - r.top - oy) / s];
    };
    this.ov.addEventListener('pointerdown', e => {
      if (!['camBig', 'camWiz'].includes(this.wrap.parentElement.id) || !this.stream) return;
      const p = toVid(e);
      if (Wiz.isOpen && Wiz.state === 'tap20') { Snd.play('dart'); Wiz.tap20(p); return; }
      if (this.calMode) {
        this.calPts.push(p);
        Snd.play('dart');
        if (this.calPts.length === 4) { this.calMode = false; Wiz.tapsDone(this.calPts); }
        Wiz.render(); return;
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
    // na slepen: score opnieuw meten (en in de wizard: bijstellen + doorgaan als het goed is)
    const up = () => { if (this.drag >= 0) { this.drag = -1; Wiz.dragDone(); } };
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
    if (this.cal && !Wiz.isOpen) setTimeout(() => { if (this.stream && this.cal) { this.q = this.score(); renderCalQ(); } }, 1200);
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
    this.wrap.style.setProperty('--ar', (vw / vh).toFixed(4));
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

  // grijsbeeld op volle resolutie (max 1280 breed), om de pijlpunt precies te vinden
  fullLum() {
    const W = Math.min(this.vw, 1280), H = Math.round(W * this.vh / this.vw);
    if (!this.fc) { this.fc = document.createElement('canvas'); this.fctx = this.fc.getContext('2d', { willReadFrequently: true }); }
    if (this.fc.width !== W) { this.fc.width = W; this.fc.height = H; }
    this.fctx.drawImage(this.video, 0, 0, W, H);
    return { d: this.fctx.getImageData(0, 0, W, H).data, W, H, s: W / this.vw };   // kleur, niet alleen grijs
  },
  setRef(g) { this.ref = g; this.refFull = this.fullLum(); },

  // punt bijschaven: in een klein venster rond de grove punt, op volle resolutie, het veranderde pixel
  // dat het dichtst bij de camera-kant ligt (= de punt in het bord)
  sharpTip(bx, by, old, cur) {
    if (!old || !cur || old.W !== cur.W) return [bx, by];
    const W = cur.W, H = cur.H, s = cur.s, [vx, vy] = applyH(this.Hb2i, bx, by);
    const x0 = Math.round(vx * s), y0 = Math.round(vy * s), R = Math.ceil(16 * W / this.PW);
    // venster schuift richting camera: de echte punt ligt altijd aan die kant van de grove punt (nooit erachter)
    const [Fx0, Fy0] = this.F, f0 = Math.hypot(Fx0 - bx, Fy0 - by) || 1, vf = applyH(this.Hb2i, bx + (Fx0 - bx) / f0 * 10, by + (Fy0 - by) / f0 * 10);
    const fdx = vf[0] * s - x0, fdy = vf[1] * s - y0, fdl = Math.hypot(fdx, fdy) || 1;
    const wx = x0 + fdx / fdl * R * .6, wy = y0 + fdy / fdl * R * .6;
    const lo = this.sens * .55;                         // lagere drempel: ook de vage schacht meenemen
    // kleurverschil: grijs metaal op een crème vak is even licht, maar wél een andere kleur
    const A = cur.d, B = old.d, diff = i => { const j = i * 4; return Math.max(Math.abs(A[j] - B[j]), Math.abs(A[j + 1] - B[j + 1]), Math.abs(A[j + 2] - B[j + 2])); };
    // startpunt: veranderd pixel vlak bij de grove punt
    let start = -1, sd = Infinity;
    const r0 = Math.ceil(2 * W / this.PW);
    for (let y = Math.max(1, y0 - r0); y <= Math.min(H - 2, y0 + r0); y++) for (let x = Math.max(1, x0 - r0); x <= Math.min(W - 2, x0 + r0); x++) {
      const i = y * W + x; if (diff(i) > this.sens) { const d = (x - x0) ** 2 + (y - y0) ** 2; if (d < sd) { sd = d; start = i; } }
    }
    if (start < 0) return [bx, by];
    // groeien over aaneengesloten veranderde pixels (zelfde pijl), binnen het venster
    const seen = new Set([start]), st = [start], reg = [];
    while (st.length && reg.length < 8000) {
      const i = st.pop(), x = i % W, y = (i / W) | 0; reg.push(i);
      for (const q of [i - 1, i + 1, i - W, i + W]) {
        const qx = q % W, qy = (q / W) | 0;
        if (seen.has(q) || qx < 1 || qy < 1 || qx > W - 2 || qy > H - 2 || Math.abs(qx - wx) > R || Math.abs(qy - wy) > R) continue;
        seen.add(q); if (diff(q) > lo) st.push(q);
      }
    }
    // punt = uiterste kant richting camera; daarvan het midden over de breedte (geen afwijking naar één rand)
    const [Fx, Fy] = this.F, fl = Math.hypot(Fx - bx, Fy - by) || 1;
    const vF = applyH(this.Hb2i, bx + (Fx - bx) / fl * 10, by + (Fy - by) / fl * 10);   // 10 mm richting camera, in beeld
    let dx = vF[0] * s - x0, dy = vF[1] * s - y0;
    // lengterichting van de pijl (hoofdas van de vlek); de kant richting camera = de punt
    if (reg.length > 12) {
      let mx0 = 0, my0 = 0; for (const i of reg) { mx0 += i % W; my0 += (i / W) | 0; } mx0 /= reg.length; my0 /= reg.length;
      let a = 0, b = 0, c = 0; for (const i of reg) { const X = i % W - mx0, Y = ((i / W) | 0) - my0; a += X * X; b += X * Y; c += Y * Y; }
      const th = .5 * Math.atan2(2 * b, a - c), ex = Math.cos(th), ey = Math.sin(th);
      const elong = (a + c + Math.hypot(a - c, 2 * b)) / (a + c - Math.hypot(a - c, 2 * b) + 1e-9);
      if (elong > 4) { const sg = ex * dx + ey * dy >= 0 ? 1 : -1; dx = ex * sg; dy = ey * sg; }   // duidelijk langwerpig
    }
    const dl = Math.hypot(dx, dy) || 1, ux = dx / dl, uy = dy / dl;
    let mx = -Infinity; const pr = reg.map(i => { const p = (i % W) * ux + ((i / W) | 0) * uy; if (p > mx) mx = p; return p; });
    let sx = 0, sy = 0, n = 0;
    reg.forEach((i, k) => { if (pr[k] > mx - 1.5) { sx += i % W; sy += (i / W) | 0; n++; } });
    return applyH(this.Hi2b, (sx / n + .5) / s, (sy / n + .5) / s);
  },

  // ---- kalibratie ----
  frame() {   // kleurenbeeld (640 breed) om de kalibratie te meten
    const W = 640, H = Math.round(640 * this.vh / this.vw);
    if (!this.qc) { this.qc = document.createElement('canvas'); this.qctx = this.qc.getContext('2d', { willReadFrequently: true }); }
    this.qc.width = W; this.qc.height = H;
    this.qctx.drawImage(this.video, 0, 0, W, H);
    return { W, H, d: this.qctx.getImageData(0, 0, W, H).data, s: W / this.vw };
  },
  score(pts = this.cal && this.cal.pts) { return pts ? calScore(pts, this.frame()) : 0; },

  // getikte punten -> beste kalibratie (ook als je op de verkeerde plek begon)
  autoCal(pts) {
    const fr = this.frame(), rot = k => [0, 1, 2, 3].map(i => pts[(i + k) % 4]);
    let base = pts;
    if (calScore(rot(1), fr) > calScore(pts, fr) + .15)
      base = [rot(1), rot(3)].sort((a, b) => a[0][1] - b[0][1])[0];   // de 20 zit bovenaan
    return refineCal(base, fr, Math.max(this.vw, this.vh));
  },

  findBoard() { return autoDetect(this.frame(), Math.max(this.vw, this.vh)); },

  locked: store.get('dt_lock', true),
  setLock(on) { this.locked = on; store.set('dt_lock', on); renderCalQ(); },

  setCal(pts, q) {
    this.cal = { pts, q, t: Date.now() }; this.q = q; this.lowQ = 0;
    store.set('dt_cal', this.cal); this.computeH(); renderCalQ();
  },

  // tijdens het spel om de ±8 s: ligt het raster nog goed? Zo niet: zelf bijstellen of waarschuwen
  checkCal() {
    const q = this.score();
    this.q = q; renderCalQ();
    if (q >= Q_OK) { this.lowQ = 0; return; }
    if (++this.lowQ < 2) return;
    // vastgezet (🔒): raster nooit zelf verschuiven, alleen waarschuwen als de camera echt bewogen is
    if (this.locked) {
      if (q < Q_BAD && this.lowQ === 2) { Snd.play('warn'); toast('Camera bewogen? Tik op de kalibratie om opnieuw te doen'); Sync.changed(); }
      return;
    }                 // eerst twee keer onder 'goed', dan pas bijstellen
    const r = this.autoCal(this.cal.pts);
    if (r.q >= Q_OK || r.q > q + .1) {
      this.setCal(r.pts, r.q);
      if (r.q >= Q_OK) { if (q < Q_BAD) toast('Camera bijgesteld ✓'); return; }
    }
    if (this.q < Q_BAD && this.lowQ === 2) { Snd.play('warn'); toast('Camera verschoven? Tik op Kalibratie om opnieuw te doen'); Sync.changed(); }
  },

  process() {
    if (!this.mask || this.calMode || this.drag >= 0 || Wiz.isOpen) return;
    const g = this.grab(), m = this.mask, th = this.sens;
    if (!this.ref) { this.setRef(g); this.empty = this.count ? null : g; this.prev = g; this.still = 0; this.moving = false; return; }   // empty = beeld van het lege bord
    let motion = 0;
    for (let i = 0; i < g.length; i++) if (m[i] && Math.abs(g[i] - this.prev[i]) > th) motion++;
    this.prev = g;
    if (motion > Math.max(8, this.maskCount * 0.001)) {
      if (!this.moving) this.status('Beweging…');
      this.moving = true; this.still = 0;
    } else this.still++;

    if (this.moving && this.still >= 4) { this.moving = false; this.analyze(g); }
    else if (!this.moving && this.still > 0 && this.still % 30 === 0) {
      // langzame lichtverandering opvangen
      let c = 0; for (let i = 0; i < g.length; i++) if (m[i] && Math.abs(g[i] - this.ref[i]) > th) c++;
      // kleine verandering die NIET als beweging telde = misschien een dunne pijl: eerst kijken, nooit zomaar wegpoetsen
      if (c >= 8 && !this.awaitClear && this.analyze(g, true)) return;
      if (c < this.maskCount * 0.01) { this.setRef(g); if (!this.count) this.empty = g; }
    }
    if (!this.moving && this.still > 0 && this.still % 70 === 0) this.checkCal();
  },

  // quiet = zachte controle (geen beweging gezien): alleen een duidelijke, compacte vlek telt als pijl
  analyze(g, quiet) {
    const { PW, PH, mask: m, ref } = this, n = PW * PH, th = this.sens;
    const bin = new Uint8Array(n); let total = 0;
    for (let i = 0; i < n; i++) if (m[i] && Math.abs(g[i] - ref[i]) > th) { bin[i] = 1; total++; }
    if (total < (quiet ? 8 : 10)) { if (!quiet) this.status('Klaar — gooi maar!'); return false; }   // ruis
    if (quiet && total > this.maskCount * 0.05) return false;           // licht veranderd, geen pijl
    const oldFull = this.refFull;
    // lijkt het beeld weer op het lege bord? Dan zijn de pijlen eruit gehaald (ook als de beurt nog niet vol was)
    let empty = false;
    if (!quiet && this.count > 0 && this.empty && !this.awaitClear) {
      let e = 0; for (let i = 0; i < n; i++) if (m[i] && Math.abs(g[i] - this.empty[i]) > th) e++;
      empty = e < Math.max(10, total * .25);
    }
    if (!quiet) this.setRef(g);
    if (!quiet && (this.awaitClear || empty || total > this.maskCount * 0.12)) {
      this.awaitClear = false; this.count = 0; this.empty = g;
      this.status('Bord leeg — gooi maar!');
      // handsfree: pijlen eruit gehaald terwijl de beurt nog niet vol was = de rest was mis (naast het bord / eruit gevallen)
      if (curPage === 'game' && S && !S.state.done && S.state.cur.length > 0) {
        const k = 3 - S.state.cur.length;
        for (let i = 0; i < k && S && !S.state.done && S.state.cur.length > 0; i++) throwDart(mkDart(0), true);
        toast(`${k} pijl${k > 1 ? 'en' : ''} niet gezien → mis geteld (tik ↶ om te wijzigen)`);
        this.awaitClear = false;
      }
      return;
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
    if (quiet) {
      if (best.length < 8 || best.length < total * .4) return false;   // verspreide ruis/licht: geen pijl
      this.setRef(g);
    } else if (best.length < 8) { this.status('Niets herkend — handmatig invoeren'); return false; }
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
    const [tx, ty] = this.sharpTip(this.bx[tip], this.by[tip], oldFull, this.refFull);
    const dart = boardScore(tx, ty);
    dart.pt = [Math.round(tx * 10) / 10, Math.round(ty * 10) / 10];   // echte plek, voor de computer
    this.last = { x: tx, y: ty, label: dart.label, t: Date.now() };
    this.count++;
    this.status('Pijl: ' + dart.label);
    this.onDart(dart);
    return true;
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
    $('#calText').innerHTML = this.cal ? 'Sleep een rood bolletje om bij te stellen.' : 'Nog niet gekalibreerd — tik op <b>Kalibreren</b>.';
    renderCalQ();
  },

  draw() {
    const c = this.octx, W = this.ov.width, H = this.ov.height;
    c.clearRect(0, 0, W, H);
    const lw = Math.max(2, W / 450);
    const P = (x, y) => applyH(this.Hb2i, x, y);
    if (this.cal && !this.calMode) {
      // raster kleurt mee met de kwaliteit: groen = goed, oranje = matig, rood = slecht
      c.strokeStyle = this.q == null ? 'rgba(255,255,255,.8)' : this.q >= Q_OK ? 'rgba(47,211,107,.9)' : this.q >= Q_BAD ? 'rgba(255,170,0,.9)' : 'rgba(215,25,33,.9)';
      c.lineWidth = lw;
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

// kwaliteit overal tonen waar een .calq staat
function renderCalQ() {
  const q = Cam.q;
  $$('.calq').forEach(el => {
    if (q == null || !Cam.cal) { el.textContent = Cam.cal ? 'Kalibratie: meten…' : 'Niet gekalibreerd'; el.className = 'calq'; return; }
    const p = Math.max(0, Math.round(q * 100));
    el.textContent = `Kalibratie ${p}% · ${q >= Q_OK ? 'goed' : q >= Q_BAD ? 'matig' : 'slecht'}`;
    el.className = 'calq ' + (q >= Q_OK ? 'good' : q >= Q_BAD ? 'mid' : 'bad');
  });
  $$('.lockbtn').forEach(b => { b.textContent = Cam.locked ? '🔒 Vast' : '🔓 Los'; b.classList.toggle('on', Cam.locked); b.hidden = !Cam.cal; });
}

/* =========================================================
   KALIBRATIE-WIZARD — snel en altijd hetzelfde:
   1. camera aan  2. bestaande kalibratie nog goed? -> klaar
   3. anders zelf bijstellen  4. lukt dat niet: 4x tikken
   Gelukt = fluitje + melding, daarna start het spel vanzelf.
   ========================================================= */
const Wiz = {
  isOpen: false, cb: null, state: '',

  async open(cb, forceTaps = false) {
    this.cb = cb; this.isOpen = true; $('#calwiz').hidden = false;
    Cam.attach('#camWiz');
    this.set('start', 'Camera starten…');
    if (!await Cam.start()) return this.set('fail', 'Geen camera (toestemming geweigerd?). Je kunt ook zonder camera spelen.');
    await new Promise(r => setTimeout(r, 700));          // camera even laten scherpstellen
    if (!this.isOpen) return;
    if (Cam.cal && !forceTaps) {
      const q = Cam.score();
      if (q >= Q_OK || (Cam.locked && q >= Q_BAD)) { Cam.setCal(Cam.cal.pts, q); return this.success(q); }   // vast = niet opnieuw zoeken
      this.set('busy', 'Camera verschoven? Even zelf bijstellen…');
      await new Promise(r => setTimeout(r, 50));
      const r = Cam.autoCal(Cam.cal.pts);
      if (r.q >= Q_OK) { Cam.setCal(r.pts, r.q); return this.success(r.q); }
    }
    // automatisch het bord zoeken: blijft proberen (± 30 s), jij hoeft alleen de telefoon goed te zetten
    const id = this.run = (this.run || 0) + 1, t0 = Date.now();
    let best = { q: 0 };
    this.set('search');
    while (this.isOpen && this.run === id && this.state === 'search' && Date.now() - t0 < 30000) {
      await new Promise(r => setTimeout(r, 120));
      if (!this.isOpen || this.run !== id || this.state !== 'search') return;
      const r = Cam.findBoard();
      if (r.q > best.q) best = r;
      this.hint = !r.el ? 'Geen bord in beeld — zet het <b>hele bord</b> in beeld' : r.q >= Q_BAD ? 'Bijna… telefoon stil houden' : 'Bord gezien, uitlijnen… (meer licht helpt)';
      if (r.pts && r.q >= Q_BAD) { Cam.cal = { pts: r.pts, q: r.q }; Cam.q = r.q; Cam.computeH(); }   // laat zien wat hij ziet
      this.render();
      if (r.q >= Q_OK) { Cam.setCal(r.pts, r.q); return this.success(r.q, true); }
    }
    if (this.isOpen && this.run === id && this.state === 'search') {
      if (best.q >= Q_BAD) { Cam.setCal(best.pts, best.q); Snd.play('warn'); return this.set('bad'); }
      this.taps(true);
    }
  },

  taps(notFound) { clearTimeout(this.t); Cam.calMode = true; Cam.calPts = []; this.notFound = !!notFound; this.set('tap'); },

  async tapsDone(pts) {
    this.set('busy', 'Bezig met precies uitlijnen…');
    await new Promise(r => setTimeout(r, 50));            // scherm eerst bijwerken
    let r = Cam.autoCal(pts);
    if (r.q < Q_OK) { const a = Cam.findBoard(); if (a.q > r.q) r = a; }   // tikken mislukt? toch automatisch proberen
    Cam.setCal(r.pts, r.q);
    if (r.q >= Q_OK) this.success(r.q);
    else { Snd.play('warn'); this.set('bad'); }
  },

  // na automatisch vinden: "de 20 zit ergens anders" -> 1 tik op de 20
  fix20() { clearTimeout(this.t); this.set('tap20'); },
  tap20(p) {
    const pts = rotateCalTo(Cam.cal.pts, p);
    Cam.setCal(pts, calScore(pts, Cam.frame()));
    this.success(Cam.q);
  },

  dragDone() {
    if (!Cam.cal) return;
    const r = Cam.autoCal(Cam.cal.pts);
    Cam.setCal(r.pts, r.q);
    if (this.isOpen && r.q >= Q_OK) this.success(r.q);
    else if (this.isOpen) this.set('bad');
  },

  success(q, auto) {
    Cam.setLock(true);                                    // goed = vastzetten, blijft zo tot jij opnieuw kalibreert
    Cam.enabled = true; store.set('dt_camon', true); $('#camOn').checked = true;   // gekalibreerd = camera telt mee in het spel
    Snd.play('whistle');
    if (navigator.vibrate) navigator.vibrate([40, 60, 40]);
    this.auto = !!auto;
    this.set('ok', `${auto ? 'Dartbord herkend' : 'Kalibratie gelukt'} ✓ (${Math.round(q * 100)}%)`);
    clearTimeout(this.t);
    this.t = setTimeout(() => this.close(true), auto ? 2600 : 1300);   // even tijd om te zien of de 20 bovenaan klopt
  },

  close(run) {
    if (!this.isOpen) return;
    clearTimeout(this.t);
    this.isOpen = false; Cam.calMode = false; $('#calwiz').hidden = true;
    const cb = this.cb; this.cb = null;
    Cam.resetBoard(); updateCam(); renderGame(); Sync.changed();
    if (run && cb) cb();
  },

  set(state, text) { this.state = state; this.text = text || ''; this.render(); },

  render() {
    if (!this.isOpen) { Cam.calText(); return; }
    const s = this.state, n = Cam.calPts.length;
    $('#wizStep').innerHTML = s === 'tap'
      ? `${this.notFound && !n ? '<span class="empty">Niet automatisch gevonden — tik het zelf aan.</span><br>' : ''}<b>${n + 1}/4</b> Tik op de <b>buitenrand van de dubbel</b> bij ${CAL_NAMES[n]}.<br><span class="empty">Niet precies? Geeft niks, de app lijnt daarna zelf uit.</span>`
      : s === 'tap20' ? 'Tik op de <b>20</b> in het beeld.'
      : s === 'search' ? `<b>Dartbord zoeken…</b><br><span class="empty">${this.hint || 'Zet je telefoon neer, hele bord in beeld. Schuin mag.'}</span>`
      : s === 'ok' && this.auto ? `${this.text}<br><span class="empty">Staat de 20 niet bij de 20? Tik op de knop hieronder.</span>`
      : s === 'bad'
        ? `Raster ligt nog niet goed. Sleep de bolletjes tot de lijnen op de draden liggen, of tik opnieuw.<br><span class="empty">Tip: meer licht en het hele bord in beeld.</span>`
        : this.text;
    $('#wizStep').className = 'caltext' + (s === 'ok' ? ' okbig' : '');
    $('#wizRedo').hidden = !['bad', 'tap', 'search'].includes(s) && !(s === 'ok' && this.auto);
    $('#wizRedo').textContent = s === 'tap' ? 'Opnieuw beginnen' : s === 'ok' || s === 'search' ? 'Zelf tikken' : 'Opnieuw tikken';
    $('#wizAuto').hidden = !['bad', 'tap'].includes(s);
    $('#wizAnyway').hidden = s !== 'bad';
    $('#wizSkip').hidden = s === 'ok';
    $('#wiz20').hidden = !(s === 'ok' && this.auto);
    $('#wizSkip').textContent = this.cb ? 'Zonder camera spelen' : 'Sluiten';
    renderCalQ();
  },
};

function updateCam() {
  if (Wiz.isOpen) return;                     // wizard regelt de camera zelf
  if (curPage !== 'camera') updateCam.page = curPage;
  const inGame = curPage === 'game' && Cam.enabled && Cam.cal;
  $('#camMini').hidden = $('#miniBar').hidden = $('#miniStatus').hidden = !inGame;
  $('#camOffBar').hidden = !(curPage === 'game' && !inGame);
  renderCalQ();
  if (curPage === 'camera') {
    Cam.attach('#camBig'); Cam.calText();
    // nog niet (goed) gekalibreerd? dan meteen vanzelf het bord zoeken, 1x per bezoek
    if (updateCam.page !== 'camera' && (!Cam.cal || (Cam.q != null && Cam.q < Q_OK))) { updateCam.page = 'camera'; return Wiz.open(null, true); }
    Cam.start();
  }
  else if (inGame) { Cam.attach('#camMini'); Cam.start(); }
  else Cam.stop();
}

// ---------- events ----------
function wire() {
  $('#nav').addEventListener('click', e => { const b = e.target.closest('button'); if (b) show(b.dataset.page); });
  $('#gameList').addEventListener('click', e => {
    const b = e.target.closest('[data-game]'); if (!b) return;
    const k = b.dataset.game;
    if (GAMES[k].setup) openSetup(k); else startGame(k);
  });
  $('#setup').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.lvl) setupSel.lvl = +b.dataset.lvl;
    if (b.dataset.sn) {
      const n = +b.dataset.sn, a = zoneNums(setupSel.nums);
      setupSel.nums = a.includes(n) ? (a.length > 1 ? a.filter(x => x !== n) : a) : a.length < 4 ? [...a, n] : (toast('Maximaal 4 getallen'), a);
    }
    renderSetup();
  });
  $('#btnSetupGo').onclick = () => { store.set('dt_setup', setupSel); $('#setup').hidden = true; startGame(setupSel.key, setupOpts()); };
  $('#btnEnd').onclick = endGame;
  $('#btnSetupCancel').onclick = () => $('#setup').hidden = true;
  $('#btnRules').onclick = () => S && showRules(S.key);
  $('#btnRulesOk').onclick = () => $('#rules').hidden = true;
  $('#btnBack').onclick = () => show('home');
  $('#btnAgain').onclick = () => { const { seed, ...o } = S.opts; startGame(S.key, o); };   // nieuwe seed = andere bot-pijlen
  $('#btnMenu').onclick = () => show('home');
  $('#btnDoneUndo').onclick = () => {
    if (S.saved) unsave();                     // ook online weghalen
    $('#done').hidden = true;
    if (S.ended) { S.ended = false; rebuild(); renderGame(); Sync.changed(); } else undo();   // Einde terugdraaien = verder gooien
  };
  $('#btnCamToggle').onclick = () => {
    Cam.enabled = !Cam.enabled; store.set('dt_camon', Cam.enabled); $('#camOn').checked = Cam.enabled;
    renderGame();
    if (Cam.enabled) Wiz.open(() => {}); else updateCam();     // aanzetten = eerst controleren
  };
  $('#btnCal').onclick = () => Wiz.open(null, true);
  $('#btnCalMini').onclick = () => Wiz.open(null, true);
  $('#wizRedo').onclick = () => Wiz.taps();
  $('#wiz20').onclick = () => Wiz.fix20();
  $$('.lockbtn').forEach(b => b.onclick = () => { Cam.setLock(!Cam.locked); toast(Cam.locked ? 'Kalibratie vastgezet 🔒' : 'Kalibratie los: stelt zichzelf bij'); });
  $('#btnCamOnMini').onclick = () => { Cam.enabled = true; store.set('dt_camon', true); $('#camOn').checked = true; Wiz.open(() => {}); };
  $('#wizAuto').onclick = () => { const cb = Wiz.cb; Cam.calMode = false; Wiz.isOpen = false; Wiz.open(cb, true); };
  $('#wizAnyway').onclick = () => Wiz.close(true);
  $('#wizSkip').onclick = () => {
    if (Wiz.cb) { Cam.enabled = false; store.set('dt_camon', false); $('#camOn').checked = false; }
    Wiz.close(true);
  };
  const sb = $('#btnSound');
  sb.classList.toggle('off', !Snd.on);
  sb.onclick = () => sb.classList.toggle('off', !Snd.toggle());
  const vb = $('#btnVoice');
  vb.classList.toggle('off', !Voice.on); vb.hidden = !Voice.ok();
  vb.onclick = () => { vb.classList.toggle('off', !Voice.toggle()); toast(Voice.on ? 'Stem aan (Engels)' : 'Stem uit'); };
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
    if (document.hidden) Cam.stop(); else if (Wiz.isOpen) Cam.start(); else updateCam();
  });
}

buildPad();
Cam.init();
wire();
show('home');
Sync.init();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js');

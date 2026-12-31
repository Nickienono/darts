'use strict';
/* =========================================================
   SAMEN — tegen je vrienden. Ieder gooit op zijn eigen bord
   (camera of tikken), waar je ook bent.
   - Vriend toevoegen: vul zijn vriendcode in (beide app open).
     Elk vriendenpaar krijgt een eigen versleuteld kanaal.
   - Potje: kies spel + aantal sets. Elke set speel je allebei
     hetzelfde spel (zelfde finishes). Beste score wint de set.
   - Alles wat de ander moet weten zit in één bericht dat steeds
     opnieuw gaat: valt er eentje weg, dan herstelt het vanzelf.
   ========================================================= */
const MP_METRIC = {
  x01: { k: 'darts', hi: false, u: 'darts' },
  atc: { k: 'darts', hi: false, u: 'darts' },
  bobs: { k: 'score', hi: true, u: 'punten' },
  co: { k: 'ok', hi: true, u: 'uit' },
  zone: { k: 'hits', hi: true, u: 'raak' },
};
const TF = {
  hi: code => RELAY_PREFIX + 'fr/' + code,                 // vriendverzoeken voor deze code
  re: (code, nonce) => RELAY_PREFIX + 'fr/' + code + '/' + nonce,
  ch: ch => RELAY_PREFIX + 'm/' + ch,                      // versleuteld kanaal per vriendenpaar
};
const esc = s => String(s == null ? '' : s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
const cleanName = s => String(s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20) || 'Vriend';
const newRec = () => ({ w: 0, l: 0, d: 0, sw: 0, sl: 0 });

const MP = {
  me: null, friends: [], match: null, keys: {}, seen: new Set(), helloSeen: new Set(), declined: new Set(),
  adding: null, pick: null,

  async init() {
    this.me = store.get('dt_me', null);
    if (!this.me || !/^\d{6}$/.test(this.me.code)) {
      this.me = { id: rid(8), code: String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0'), name: 'Speler' };
    }
    this.friends = store.get('dt_friends', []);
    this.match = store.get('dt_match', null);
    this.save();
    for (const f of this.friends) { this.keys[f.ch] = await aesKey(f.key); Relay.sub(TF.ch(f.ch)); }
    Relay.sub(TF.hi(this.me.code));
    Relay.on((t, s) => this.onMsg(t, s));
    Relay.onStatus(ok => { if (ok) this.beat(); this.refresh(); });
    setInterval(() => this.beat(), 6000);
    setInterval(() => this.refresh(), 2000);
    this.refresh();
  },

  save() { store.set('dt_me', this.me); store.set('dt_friends', this.friends); store.set('dt_match', this.match); },
  friend(id) { return this.friends.find(f => f.id === id); },
  online(f) { return !!f && Date.now() - (f.seen || 0) < 20000; },
  active() { const m = this.match; return !!m && ['invite', 'invited', 'play'].includes(m.status); },
  mySet() { const m = this.match; let i = 0; while (i < m.sets && m.mine[i]) i++; return i; },
  fmtV(v, m = this.match) { return `${v} ${MP_METRIC[m.game].u}`; },
  totals() {
    const t = newRec();
    for (const f of this.friends) { const r = f.rec || {}; for (const k in t) t[k] += r[k] || 0; }
    return { w: t.w, l: t.l, d: t.d };
  },

  // ---------- berichten ----------
  async send(f, msg) {
    if (!Relay.ok || !f || !this.keys[f.ch]) return false;
    Object.assign(msg, { from: this.me.id, ts: Date.now(), n: rid(6) });
    return Relay.pub(TF.ch(f.ch), await seal(this.keys[f.ch], msg));
  },
  msgFor(f) {
    const m = this.match;
    const base = { type: 'on', name: this.me.name, tot: this.totals() };
    if (m && m.fid === f.id) base.m = { mid: m.mid, host: m.host, game: m.game, opts: m.opts, sets: m.sets, seeds: m.seeds, status: m.status, mine: m.mine, prog: m.prog };
    return base;
  },
  beat() { for (const f of this.friends) this.send(f, this.msgFor(f)); },
  push() { const m = this.match; const f = m && this.friend(m.fid); if (f) this.send(f, this.msgFor(f)); },

  async onMsg(topic, text) {
    if (topic === TF.hi(this.me.code)) return this.onHello(text);
    if (this.adding && topic === this.adding.reply) return this.onReply(text);
    const f = this.friends.find(x => topic === TF.ch(x.ch)); if (!f) return;
    let m; try { m = await unseal(this.keys[f.ch], text); } catch (e) { return; }
    if (!m || m.from === this.me.id || m.from !== f.id || this.seen.has(m.n) || Math.abs(Date.now() - m.ts) > 600e3) return;
    if (this.seen.size > 3000) this.seen.clear();
    this.seen.add(m.n);
    f.seen = Date.now();
    if (m.name) f.name = cleanName(m.name);
    if (m.tot && typeof m.tot === 'object') f.tot = { w: +m.tot.w || 0, l: +m.tot.l || 0, d: +m.tot.d || 0 };
    if (m.type === 'bye') return this.dropFriend(f.id, false);
    if (m.m) this.applyMatch(f, m.m);
    this.save(); this.refresh();
  },

  // vriendverzoek binnen: meteen accepteren (je code delen = toestemming)
  async onHello(text) {
    try {
      const h = JSON.parse(text);
      if (typeof h.pub !== 'string' || !/^[0-9a-f]{8,64}$/.test(h.nonce || '') || !/^[0-9a-f]{8,32}$/.test(h.id || '') || h.id === this.me.id) return;
      if (this.helloSeen.has(h.nonce)) return; this.helloSeen.add(h.nonce);
      const { kp, pub } = await ecdhPair(), shared = await ecdhShared(kp, h.pub);
      let f = this.friend(h.id);
      if (f) Relay.unsub(TF.ch(f.ch));                      // opnieuw gekoppeld: altijd een nieuwe sleutel
      else { f = { id: h.id, rec: newRec() }; this.friends.push(f); }
      Object.assign(f, { name: cleanName(h.name), ch: rid(16), key: newAesRaw(), seen: Date.now() });
      this.keys[f.ch] = await aesKey(f.key); Relay.sub(TF.ch(f.ch));
      Relay.pub(TF.re(this.me.code, h.nonce), JSON.stringify({ pub, box: await seal(shared, { ch: f.ch, key: f.key, id: this.me.id, name: this.me.name }) }));
      this.save(); Snd.play('whistle'); toast(`${f.name} is nu je vriend ✓`); this.refresh(true);
    } catch (e) {}
  },

  async addFriend(code) {
    code = String(code || '').replace(/\D/g, '');
    if (code.length !== 6) return toast('Een vriendcode heeft 6 cijfers');
    if (code === this.me.code) return toast('Dat is je eigen code 🙂');
    if (!Relay.ok) return toast('Geen internet — probeer zo opnieuw');
    if (this.adding) { clearTimeout(this.adding.t); Relay.unsub(this.adding.reply); }
    const { kp, pub } = await ecdhPair(), nonce = rid(8), reply = TF.re(code, nonce);
    this.adding = { kp, reply, code, t: setTimeout(() => {
      if (!this.adding || this.adding.reply !== reply) return;
      Relay.unsub(reply); this.adding = null;
      toast('Geen antwoord. Heeft je vriend de app open en de code goed?'); this.refresh(true);
    }, 20000) };
    Relay.sub(reply);
    setTimeout(() => Relay.pub(TF.hi(code), JSON.stringify({ pub, nonce, id: this.me.id, name: this.me.name })), 300);
    this.refresh(true);
  },

  async onReply(text) {
    const a = this.adding;
    try {
      const r = JSON.parse(text), box = await unseal(await ecdhShared(a.kp, r.pub), r.box);
      if (!/^[0-9a-f]{32}$/.test(box.ch) || !/^[0-9a-f]{8,32}$/.test(box.id)) return;
      clearTimeout(a.t); Relay.unsub(a.reply); this.adding = null;
      let f = this.friend(box.id);
      if (f) Relay.unsub(TF.ch(f.ch)); else { f = { id: box.id, rec: newRec() }; this.friends.push(f); }
      Object.assign(f, { name: cleanName(box.name), ch: box.ch, key: box.key, seen: Date.now() });
      this.keys[f.ch] = await aesKey(f.key); Relay.sub(TF.ch(f.ch));
      this.save(); Snd.play('whistle'); toast(`${f.name} toegevoegd ✓`); this.beat(); this.refresh(true);
    } catch (e) {}
  },

  dropFriend(id, tell = true) {
    const f = this.friend(id); if (!f) return;
    if (tell) this.send(f, { type: 'bye' });
    setTimeout(() => Relay.unsub(TF.ch(f.ch)), 500);
    if (this.match && this.match.fid === id && this.active()) this.match.status = 'quit';
    this.friends = this.friends.filter(x => x.id !== id);
    this.save(); this.refresh(true);
  },

  // ---------- potje ----------
  invite(fid, game, sets) {
    const f = this.friend(fid); if (!f || !MP_METRIC[game]) return;
    if (this.active()) return toast('Je zit al in een potje');
    const opts = game === 'zone' ? { n: setupSel.n, zone: setupSel.zone, visits: setupSel.visits } : {};
    this.match = { mid: rid(6), fid, host: this.me.id, game, opts, sets,
      seeds: [...Array(sets)].map(() => crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff),
      status: 'invite', mine: [], theirs: [], prog: '', tprog: '', t: Date.now() };
    this.pick = null;
    this.save(); this.push(); this.refresh(true);
    toast(`Uitnodiging naar ${f.name} gestuurd`);
  },

  cleanOpts(game, o) {
    if (game !== 'zone') return {};
    o = o || {};
    const n = [...Array(20)].map((_, i) => i + 1).concat(25).includes(+o.n) ? +o.n : 20;
    const zone = zoneOpts(n).some(z => z[0] === o.zone) ? o.zone : zoneOpts(n)[0][0];
    return { n, zone, visits: [5, 10, 20].includes(+o.visits) ? +o.visits : 10 };
  },

  applyMatch(f, r) {
    let m = this.match;
    if (!m || m.mid !== r.mid) {
      // nieuwe uitnodiging?
      if (r.status !== 'invite' || r.host !== f.id || this.active() || this.declined.has(r.mid)) return;
      const sets = +r.sets;
      if (!MP_METRIC[r.game] || ![1, 3, 5].includes(sets) || !Array.isArray(r.seeds) || r.seeds.length !== sets || !r.seeds.every(Number.isInteger)) return;
      this.match = { mid: String(r.mid).slice(0, 16), fid: f.id, host: f.id, game: r.game, opts: this.cleanOpts(r.game, r.opts), sets, seeds: r.seeds,
        status: 'invited', mine: [], theirs: [], prog: '', tprog: '', t: Date.now() };
      Snd.play('start'); if (navigator.vibrate) navigator.vibrate([60, 80, 60]);
      toast(`⚔ ${f.name} daagt je uit: ${GAMES[r.game].name}`);
      const busy = curPage === 'game' && S && !S.state.done && S.darts.length;   // midden in een training: niet wegtrekken, balk laat het zien
      if (!busy) { this.closeBoard(); show('samen'); } else this.bar();
      return;
    }
    if (m.fid !== f.id) return;
    m.theirs = Array.isArray(r.mine) ? r.mine.slice(0, m.sets).map(x => x && Number.isFinite(+x.v) ? { v: +x.v } : null) : [];
    m.tprog = String(r.prog || '').slice(0, 48);
    if (r.status === 'play' && m.status === 'invite') { m.status = 'play'; Snd.play('whistle'); toast(`${f.name} doet mee! Start set 1`); if (curPage !== 'game') show('samen'); }
    if (r.status === 'no' && m.status === 'invite') { m.status = 'declined'; toast(`${f.name} doet nu niet mee`); }
    if (r.status === 'quit' && this.active()) { m.status = 'quit'; toast(`${f.name} is gestopt met het potje`); this.endGameLink(); }
    this.check();
  },

  accept() {
    const m = this.match; if (!m || m.status !== 'invited') return;
    m.status = 'play'; this.save(); this.push(); this.startSet();
  },
  decline() {
    const m = this.match; if (!m || m.status !== 'invited') return;
    m.status = 'no'; this.declined.add(m.mid); this.save(); this.push(); this.refresh(true);
  },
  quit() {
    const m = this.match; if (!m || !this.active()) return;
    m.status = 'quit'; this.save(); this.push(); this.endGameLink(); this.closeBoard(); this.refresh(true);
  },
  endGameLink() { if (S && S.mp) S.mp = null; this.bar(); },

  tally(m = this.match) {
    const met = MP_METRIC[m.game]; let a = 0, b = 0;
    const rows = [...Array(m.sets)].map((_, i) => {
      const x = m.mine[i], y = m.theirs[i];
      let w = null;
      if (x && y) w = x.v === y.v ? 'd' : (met.hi ? x.v > y.v : x.v < y.v) ? 'me' : 'them';
      if (w === 'me') a++; else if (w === 'them') b++;
      return { i, x, y, w };
    });
    const need = Math.floor(m.sets / 2) + 1, played = rows.filter(r => r.w).length;
    return { a, b, rows, need, played, over: a >= need || b >= need || played === m.sets };
  },

  check() {
    const m = this.match; if (!m) return;
    if (m.status === 'play') {
      const t = this.tally();
      if (t.over && !m.rec) {
        m.rec = true; m.status = 'done';
        const f = this.friend(m.fid);
        if (f) {
          const r = f.rec || (f.rec = newRec());
          r.sw += t.a; r.sl += t.b;
          if (t.a > t.b) r.w++; else if (t.b > t.a) r.l++; else r.d++;
        }
        const h = store.get('dt_mphist', []); h.push({ t: Date.now(), fid: m.fid, game: m.game, a: t.a, b: t.b }); store.set('dt_mphist', h.slice(-200));
        Snd.play(t.a > t.b ? 'max' : 'done');
        this.save(); this.push(); this.openBoard();
      }
    }
    this.renderBoard(); this.bar();
  },

  startSet() {
    const m = this.match; if (!m || m.status !== 'play') return;
    const t = this.tally(), i = this.mySet();
    if (t.over || i >= m.sets) return this.openBoard();
    if (i > 0 && !m.theirs[i - 1]) return toast('Wacht even: je vriend speelt set ' + i + ' nog');
    this.closeBoard();
    if (S && S.mp && S.mp.mid === m.mid && S.mp.set === i && !S.state.done) return show('game');   // verder waar je was
    startGame(m.game, { ...m.opts, seed: m.seeds[i], mp: { mid: m.mid, set: i } });
  },

  // set klaar (aangeroepen vanuit finish)
  setDone() {
    const m = this.match;
    if (!m || !S.mp || S.mp.mid !== m.mid || m.status !== 'play') { $('#doneText').innerHTML = GAMES[S.key].summary(S.state); $('#done').hidden = false; return; }
    const res = GAMES[S.key].result(S.state), v = res[MP_METRIC[m.game].k];
    m.mine[S.mp.set] = { v: Math.round(v * 10) / 10 };
    m.prog = '';
    this.save(); this.push(); this.openBoard(); this.check();
  },

  // tijdens het spel: korte stand naar je vriend
  progress() {
    const m = this.match;
    if (!m || !S || !S.mp || S.mp.mid !== m.mid || m.status !== 'play') return;
    if (!S.state.done && m.mine[S.mp.set]) { m.mine[S.mp.set] = null; this.closeBoard(); }   // laatste pijl teruggezet
    const line = this.line();
    if (line !== m.prog) { m.prog = line; this.save(); clearTimeout(this.pt); this.pt = setTimeout(() => this.push(), 150); }
    this.bar();
  },
  line() {
    const s = S.state, k = S.key;
    const t = k === 'x01' ? `${s.rem} over · ${s.darts} darts`
      : k === 'atc' ? `op ${s.target === 25 ? 'Bull' : s.target} · ${s.darts} darts`
      : k === 'bobs' ? `${s.score} punten · ronde ${Math.min(s.round + 1, 21)}/21`
      : k === 'co' ? `${s.ok} uit · poging ${Math.min(s.i + 1, 10)}/10`
      : `${s.hits}/${s.darts} raak · beurt ${Math.min(s.round + 1, s.visits)}/${s.visits}`;
    return `Set ${S.mp.set + 1}: ${t}`;
  },

  // ---------- weergave ----------
  bar() {
    const el = $('#mpBar'); if (!el) return;
    const m = this.match;
    if (m && m.status === 'invited' && curPage === 'game') {
      const f = this.friend(m.fid);
      el.hidden = false;
      el.innerHTML = `<b>⚔ ${esc(f ? f.name : 'Vriend')} daagt je uit</b> · ${GAMES[m.game].name}<button class="small" data-act="goto">Bekijk</button>`;
      return;
    }
    const on = !!(S && S.mp && m && S.mp.mid === m.mid && curPage === 'game');
    el.hidden = !on; if (!on) return;
    const f = this.friend(m.fid), nm = esc(f ? f.name : 'Vriend'), t = this.tally(), y = m.theirs[S.mp.set];
    const theirs = y ? 'klaar met ' + this.fmtV(y.v) : m.tprog && m.tprog.startsWith('Set ' + (S.mp.set + 1)) ? esc(m.tprog.replace(/^Set \d+: /, '')) : 'nog niet begonnen';
    el.innerHTML = `<b>⚔ Set ${S.mp.set + 1}/${m.sets}</b> · Jij <b>${t.a}–${t.b}</b> ${nm}<br><span class="empty">${nm}: ${theirs}${this.online(f) ? '' : ' · offline'}</span>`;
  },

  openBoard() { $('#mpBoard').hidden = false; $('#done').hidden = true; this.renderBoard(); },
  closeBoard() { $('#mpBoard').hidden = true; },

  boardHTML() {
    const m = this.match, f = this.friend(m.fid), nm = esc(f ? f.name : 'Vriend'), t = this.tally(), i = this.mySet();
    let head;
    if (m.status === 'done') head = t.a > t.b ? '🏆 Jij wint!' : t.b > t.a ? `${nm} wint` : 'Gelijkspel';
    else if (m.status === 'quit') head = 'Potje gestopt';
    else if (i > 0 && !m.theirs[i - 1]) head = `Wachten op ${nm}…`;
    else if (i > 0) { const r = t.rows[i - 1]; head = r.w === 'me' ? `Set ${i}: gewonnen ✓` : r.w === 'them' ? `Set ${i}: ${nm} wint` : `Set ${i}: gelijk`; }
    else head = 'Klaar voor set 1';
    const cell = (v, r, mine) => v ? this.fmtV(v.v, m) : (!mine && r.i === i - 1 && m.tprog ? `<span class="empty">bezig</span>` : '–');
    const rows = t.rows.map(r => `<tr class="${r.w === 'me' ? 'win' : r.w === 'them' ? 'lose' : ''}"><td>Set ${r.i + 1}</td><td>${cell(r.x, r, true)}</td><td>${cell(r.y, r, false)}</td></tr>`).join('');
    const wait = m.status === 'play' && i > 0 && !m.theirs[i - 1];
    let btns = '';
    if (m.status === 'play' && !t.over && i < m.sets) btns += `<button data-act="next" ${wait ? 'disabled' : ''}>${wait ? 'Wachten op ' + nm + '…' : 'Start set ' + (i + 1)}</button>`;
    if (m.status === 'done' || m.status === 'quit') btns += `<button data-act="rematch">Revanche</button>`;
    btns += `<button data-act="close" class="ghost">${m.status === 'play' ? 'Naar Samen' : 'Klaar'}</button>`;
    if (m.status === 'play' && i > 0 && !m.theirs[i - 1] && S && S.mp && S.mp.set === i - 1 && S.saved) btns += `<button data-act="undo" class="ghost small">↶ Laatste pijl terug</button>`;
    if (m.status === 'play') btns += `<button data-act="quit" class="ghost small">Stoppen</button>`;
    return `<h2>${GAMES[m.game].name.toUpperCase()}</h2><div class="mphead">${head}</div>
      <div class="mpscore">Jij <b>${t.a}</b> – <b>${t.b}</b> ${nm}</div>
      ${wait && m.tprog ? `<p class="empty">${nm}: ${esc(m.tprog)}</p>` : ''}
      <table class="mpt"><tr><th></th><th>Jij</th><th>${nm}</th></tr>${rows}</table>
      <p class="empty small">${MP_METRIC[m.game].hi ? 'Hoogste' : 'Laagste'} ${MP_METRIC[m.game].u} wint de set · best of ${m.sets}</p>
      ${this.leaderHTML()}${btns}`;
  },
  renderBoard() { if ($('#mpBoard').hidden) return; if (!this.match) return this.closeBoard(); $('#mpBoardCard').innerHTML = this.boardHTML(); },

  leaderHTML() {
    const list = [{ name: this.me.name + ' (jij)', me: true, ...this.totals() }, ...this.friends.map(f => ({ name: f.name, ...(f.tot || { w: 0, l: 0, d: 0 }) }))];
    list.forEach(p => { p.p = p.w + p.l + p.d; p.pct = p.p ? p.w / p.p * 100 : 0; });
    list.sort((a, b) => b.w - a.w || b.pct - a.pct || a.l - b.l);
    return `<div class="label">Klassement</div><table class="mpt lb"><tr><th>#</th><th>Speler</th><th>W</th><th>V</th><th>%</th></tr>
      ${list.map((p, k) => `<tr class="${p.me ? 'me' : ''}"><td>${k + 1}</td><td>${esc(p.name)}</td><td>${p.w}</td><td>${p.l}</td><td>${fmt(p.pct)}</td></tr>`).join('')}</table>`;
  },

  refresh(force) {
    const nb = $('nav [data-page="samen"]');
    if (nb) nb.classList.toggle('dot', !!this.match && this.match.status === 'invited');
    this.bar(); this.renderBoard();
    if (curPage !== 'samen') return;
    const body = $('#mpBody');
    if (!force && body.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;   // niet storen tijdens typen
    body.innerHTML = this.html();
  },
  render() { this.refresh(true); },

  html() {
    const m = this.match, conn = Relay.ok ? '' : '<p class="red">○ Geen internet — samen spelen werkt pas als je online bent</p>';
    let mh = '';
    if (m) {
      const f = this.friend(m.fid), nm = esc(f ? f.name : 'Vriend'), g = GAMES[m.game].name;
      const what = `<b>${g}</b>${m.game === 'zone' ? ' · ' + esc(zoneLabel(m.opts.n, m.opts.zone)) : ''} · best of ${m.sets}`;
      if (m.status === 'invited') mh = `<div class="scard hot"><h2>⚔ Uitdaging</h2><p>${nm} daagt je uit: ${what}</p>
        <div class="btnrow"><button data-act="accept">Meedoen</button><button data-act="decline" class="ghost">Nee</button></div></div>`;
      else if (m.status === 'invite') mh = `<div class="scard"><h2>Uitnodiging verstuurd</h2><p>Wachten tot ${nm} meedoet… (${what})</p>
        ${this.online(f) ? '' : `<p class="empty">${nm} is nu offline. Hij krijgt hem zodra hij de app opent.</p>`}
        <button data-act="quit" class="ghost">Annuleren</button></div>`;
      else if (m.status === 'play') {
        const t = this.tally(), i = this.mySet(), busy = S && S.mp && S.mp.mid === m.mid && !S.state.done;
        const wait = i > 0 && !m.theirs[i - 1] && !busy;
        mh = `<div class="scard hot"><h2>Bezig tegen ${nm}</h2><p>${what}</p><div class="mpscore">Jij <b>${t.a}</b> – <b>${t.b}</b> ${nm}</div>
          ${m.tprog ? `<p class="empty">${nm}: ${esc(m.tprog)}</p>` : ''}
          <div class="btnrow"><button data-act="next" ${wait ? 'disabled' : ''}>${busy ? 'Verder spelen' : wait ? 'Wachten op ' + nm + '…' : 'Start set ' + (i + 1)}</button>
          <button data-act="board" class="ghost">Uitslag</button><button data-act="quit" class="ghost small">Stoppen</button></div></div>`;
      } else if (m.status === 'done') {
        const t = this.tally();
        mh = `<div class="scard"><h2>Laatste potje</h2><p>${what}</p><div class="mpscore">${t.a > t.b ? '🏆 ' : ''}Jij <b>${t.a}</b> – <b>${t.b}</b> ${nm}</div>
          <div class="btnrow"><button data-act="rematch">Revanche</button><button data-act="board" class="ghost">Uitslag</button></div></div>`;
      } else if (m.status === 'declined') mh = `<div class="scard"><p>${nm} deed niet mee.</p></div>`;
    }
    const fl = this.friends.map(f => {
      const r = f.rec || newRec(), on = this.online(f), pk = this.pick && this.pick.fid === f.id ? this.pick : null;
      const chooser = pk ? `<div class="mppick"><div class="label">Spel</div><div class="zones">${Object.keys(MP_METRIC).map(k => `<button data-act="pg" data-g="${k}" class="${pk.game === k ? 'on' : ''}">${GAMES[k].name}</button>`).join('')}</div>
          ${pk.game === 'zone' ? `<p class="empty small">Vak: ${esc(zoneLabel(setupSel.n, setupSel.zone))} · ${setupSel.visits} beurten (kies anders eerst via Spelen → Vak-training)</p>` : ''}
          <div class="label">Sets</div><div class="zones">${[1, 3, 5].map(n => `<button data-act="ps" data-s="${n}" class="${pk.sets === n ? 'on' : ''}">${n === 1 ? '1 set' : 'Best of ' + n}</button>`).join('')}</div>
          <div class="btnrow"><button data-act="send" data-f="${f.id}">Uitdagen</button><button data-act="pc" class="ghost">Annuleren</button></div></div>` : '';
      return `<div class="kprow"><span><b>${esc(f.name)}</b> <span class="${on ? 'ok' : 'empty'}">${on ? '● online' : '○ offline'}</span><br>
          <span class="empty">Onderling: ${r.w} gewonnen · ${r.l} verloren${r.d ? ' · ' + r.d + ' gelijk' : ''} (sets ${r.sw}–${r.sl})</span></span>
          <span class="fbtns">${this.active() ? '' : `<button class="small" data-act="pick" data-f="${f.id}">Uitdagen</button>`}<button class="ghost small" data-act="del" data-f="${f.id}">✕</button></span></div>${chooser}`;
    }).join('') || '<p class="empty">Nog geen vrienden. Voeg er hieronder een toe.</p>';
    const meCard = `<div class="scard"><h2>Jij</h2>
        <div class="label">Jouw vriendcode</div><div class="kpcode">${this.me.code.slice(0, 3)} ${this.me.code.slice(3)}</div>
        <p class="empty">Geef deze code aan je vriend. Hij vult hem in bij Samen → Vriend toevoegen.</p>
        <div class="label">Jouw naam</div><input id="mpName" maxlength="20" value="${esc(this.me.name)}"></div>`;
    const addCard = `<div class="scard"><h2>Vriend toevoegen</h2>
        <p class="empty">Vul de vriendcode van je vriend in. Hij moet de app open hebben.</p>
        <div class="btnrow"><input id="mpCode" inputmode="numeric" maxlength="7" placeholder="123 456" autocomplete="off">
        <button data-act="add" ${this.adding ? 'disabled' : ''}>${this.adding ? 'Verbinden…' : 'Toevoegen'}</button></div></div>`;
    const friendsCard = `<div class="scard"><h2>Vrienden (${this.friends.length})</h2>${fl}</div>`;
    return this.friends.length
      ? `${conn}${mh}${friendsCard}<div class="scard">${this.leaderHTML()}</div>${addCard}${meCard}`
      : `${conn}${mh}${meCard}${addCard}`;   // nieuw: eerst je eigen code en toevoegen
  },

  click(e) {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const a = b.dataset.act, m = this.match;
    if (a === 'add') return this.addFriend($('#mpCode').value);
    if (a === 'pick') { this.pick = { fid: b.dataset.f, game: (this.pick && this.pick.game) || 'x01', sets: (this.pick && this.pick.sets) || 3 }; return this.render(); }
    if (a === 'pg') { this.pick.game = b.dataset.g; return this.render(); }
    if (a === 'ps') { this.pick.sets = +b.dataset.s; return this.render(); }
    if (a === 'pc') { this.pick = null; return this.render(); }
    if (a === 'send') return this.invite(b.dataset.f, this.pick.game, this.pick.sets);
    if (a === 'del') { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Zeker?'; return; } return this.dropFriend(b.dataset.f); }
    if (a === 'accept') return this.accept();
    if (a === 'decline') return this.decline();
    if (a === 'quit') { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Zeker stoppen?'; return; } return this.quit(); }
    if (a === 'next') return this.startSet();
    if (a === 'board') return this.openBoard();
    if (a === 'goto') { this.closeBoard(); return show('samen'); }
    if (a === 'undo') { this.closeBoard(); show('game'); unsave(); return undo(); }
    if (a === 'close') { this.closeBoard(); return show('samen'); }
    if (a === 'rematch' && m) { this.closeBoard(); if (curPage !== 'samen') show('samen'); return this.invite(m.fid, m.game, m.sets); }
  },
};
window.MP = MP;

$('#mpBody').addEventListener('click', e => MP.click(e));
$('#mpBoard').addEventListener('click', e => MP.click(e));
$('#mpBar').addEventListener('click', e => MP.click(e));
$('#mpBody').addEventListener('change', e => {
  if (e.target.id === 'mpName') { MP.me.name = cleanName(e.target.value) === 'Vriend' ? 'Speler' : cleanName(e.target.value); MP.save(); MP.beat(); toast('Naam opgeslagen'); }
});
$('#mpBody').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'mpCode') MP.addFriend(e.target.value); });
MP.init();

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
};
const TF = {
  hi: code => RELAY_PREFIX + 'fr/' + code,                 // vriendverzoeken voor deze code
  re: (code, nonce) => RELAY_PREFIX + 'fr/' + code + '/' + nonce,
  ch: ch => RELAY_PREFIX + 'm/' + ch,                      // versleuteld kanaal per vriendenpaar
  id: code => RELAY_PREFIX + 'id/' + code,                 // wie heeft deze spelerscode (bewaard bericht)
  rank: code => RELAY_PREFIX + 'rank/' + code,             // openbare ranking-stats per speler
};
const normCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const CODE_RE = /^[A-Z0-9]{3,12}$/;
const PIN_RE = /^[0-9]{4,8}$/;
const esc = s => String(s == null ? '' : s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' }[c]));
const cleanName = s => String(s || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20) || 'Vriend';
const newRec = () => ({ w: 0, l: 0, d: 0, sw: 0, sl: 0 });

const MP = {
  me: null, friends: [], match: null, keys: {}, seen: new Set(), helloSeen: new Set(), declined: new Set(),
  adding: null, pick: null, waiters: {}, rank: {}, rankView: 'all', claimText: '',

  async init() {
    this.me = store.get('dt_me', null);
    if (!this.me || !/^[0-9a-f]{16}$/.test(this.me.id)) this.me = { id: rid(8), name: 'Speler' };
    if (!this.me.claimed) { this.me.claimed = false; this.me.code = ''; }   // oude automatische code: zelf een unieke kiezen
    this.friends = store.get('dt_friends', []);
    this.match = store.get('dt_match', null);
    this.save();
    for (const f of this.friends) { this.keys[f.ch] = await aesKey(f.key); Relay.sub(TF.ch(f.ch)); }
    if (this.me.claimed) Relay.sub(TF.hi(this.me.code));
    Relay.sub(TF.rank('+'));
    Relay.on((t, s) => this.onMsg(t, s));
    Relay.onStatus(ok => { if (ok) { this.beat(); this.reassert(); this.publishRank(); } this.refresh(); });
    setInterval(() => this.beat(), 6000);
    setInterval(() => this.refresh(), 2000);
    setInterval(() => this.reassert(), 5 * 60e3);
    this.refresh();
  },

  // ---------- unieke spelerscode: wie hem eerst pakt ----------
  // Een bewaard (retained) bericht op id/<CODE> zegt van wie de code is.
  read(topic, ms = 1600) {
    return new Promise(res => {
      let last = null;
      this.waiters[topic] = t => { last = t; };
      Relay.sub(topic);
      setTimeout(() => { delete this.waiters[topic]; Relay.unsub(topic); res(last); }, ms);
    });
  },
  parseClaim(t) {
    try { const c = JSON.parse(t); return c && /^[0-9a-f]{16}$/.test(c.id) && Number.isFinite(c.since) ? c : null; } catch (e) { return null; }
  },
  claimMsg(t) { this.claimText = t; this.renderClaim(); this.refresh(true); },

  async claim(raw, pin) {
    const code = normCode(raw);
    if (!CODE_RE.test(code)) return this.claimMsg('Kies 3 tot 12 letters of cijfers');
    if (code === this.me.code && this.me.claimed) return this.claimMsg(`${code} is al van jou`);
    if (!PIN_RE.test(pin || '')) return this.claimMsg('Kies een pincode van 4 tot 8 cijfers (die heb je nodig op een ander toestel)');
    if (!Relay.ok) return this.claimMsg('Geen internet — probeer zo opnieuw');
    if (this.claiming) return;
    this.claiming = true; this.claimMsg(`Kijken of ${code} vrij is…`);
    try {
      const cur = this.parseClaim(await this.read(TF.id(code)));
      if (cur && cur.id !== this.me.id) return this.claimMsg(`${code} is al bezet — kies een andere`);
      // de database beslist: wie hem daar eerst vastlegt, is de eigenaar
      let r; try { r = await DB.claim(code, pin, this.me.name, this.me.id); } catch (e) { return this.claimMsg('Geen verbinding met de online opslag — probeer zo opnieuw'); }
      if (!r.ok) return this.claimMsg(r.err === 'bezet' ? `${code} is al bezet — kies een andere (of log in als hij van jou is)` : 'Dat lukte niet — probeer opnieuw');
      const since = cur ? cur.since : Date.now();
      Relay.pub(TF.id(code), JSON.stringify({ id: this.me.id, since, name: this.me.name }), true);   // zodat vrienden je vinden
      if (this.me.claimed && this.me.code) {            // oude code vrijgeven
        Relay.unsub(TF.hi(this.me.code)); Relay.pub(TF.id(this.me.code), '', true); Relay.pub(TF.rank(this.me.code), '', true); delete this.rank[this.me.code];
      }
      Object.assign(this.me, { code, claimed: true, since });
      this.save(); Relay.sub(TF.hi(code)); this.beat(); this.publishRank();
      Snd.play('whistle'); toast(`✓ ${code} is van jou`);
      this.claimText = ''; $('#mpClaim').hidden = true; this.refresh(true);
    } finally { this.claiming = false; this.renderClaim(); this.refresh(true); }   // knop weer bruikbaar
  },

  // bij elke start: staat mijn claim er nog? (gratis dienst kan bewaarde berichten kwijtraken)
  async reassert() {
    if (!this.me.claimed || !Relay.ok || this.claiming) return;
    const code = this.me.code, cur = this.parseClaim(await this.read(TF.id(code)));
    const mine = window.DB && DB.on() && DB.acct.code === code;     // online vastgelegd = zeker van ons
    if (mine || !cur || cur.id === this.me.id || cur.since > (this.me.since || 0)) {
      if (!cur || cur.id !== this.me.id) Relay.pub(TF.id(code), JSON.stringify({ id: this.me.id, since: this.me.since || Date.now(), name: this.me.name }), true);
      return;
    }
    // iemand had hem eerder: dan is hij niet van ons
    this.me.claimed = false; this.me.code = ''; this.save(); Relay.unsub(TF.hi(code));
    toast(`Code ${code} is van iemand anders — kies een nieuwe`); this.askedClaim = false; this.refresh(true);
  },

  // ---------- ranking ----------
  stats() {
    const res = store.get('dt_results', []), h = store.get('dt_mphist', []);
    let hf = 0, n180 = 0;
    for (const r of res) { hf = Math.max(hf, r.fin || 0); n180 += r.n180 || 0; }
    const x = h.filter(m => m.game === 'x01');
    return { hf, n180, w501: x.filter(m => m.a > m.b).length, p501: x.length, s501: x.reduce((a, m) => a + m.a, 0) };
  },
  publishRank() {
    clearTimeout(this.rt);
    this.rt = setTimeout(() => {
      if (!this.me.claimed || !Relay.ok) return;
      const st = { id: this.me.id, code: this.me.code, name: this.me.name, ...this.stats(), t: Date.now() };
      Relay.pub(TF.rank(this.me.code), JSON.stringify(st), true);
      this.rank[this.me.code] = st; this.refresh();
    }, 250);
  },
  // ranking uit de database (betrouwbaar, ook spelers die nu niet online zijn)
  dbRank: new Set(),
  mergeRank(rows) {
    const n = v => Math.max(0, Math.min(1e6, Math.floor(+v || 0)));
    this.dbRank = new Set();
    for (const r of rows) {
      if (!r || !CODE_RE.test(r.code)) continue;
      this.dbRank.add(r.code);
      const id = /^[0-9a-f]{16}$/.test(r.mp_id || '') ? r.mp_id : 'db-' + r.code;
      this.rank[r.code] = { id, code: r.code, name: cleanName(r.name), hf: Math.min(170, n(r.hf)), n180: n(r.n180), w501: n(r.w501), p501: n(r.p501), t: Date.now() };
    }
    this.refresh();
  },

  // ---------- account (online opslag) ----------
  // bestaande code (van vóór de database) online vastleggen met een pincode
  async secure(pin) {
    if (!PIN_RE.test(pin || '')) return this.claimMsg('Kies een pincode van 4 tot 8 cijfers');
    this.claimMsg('Online vastleggen…');
    let r; try { r = await DB.claim(this.me.code, pin, this.me.name, this.me.id); } catch (e) { return this.claimMsg('Geen verbinding — probeer zo opnieuw'); }
    if (!r.ok) return this.claimMsg(r.err === 'bezet' ? `${this.me.code} staat online al op naam van iemand anders. Is hij van jou? Log dan in met je pincode.` : 'Dat lukte niet — probeer opnieuw');
    this.claimText = ''; Snd.play('whistle'); toast('☁ Online opslag aan — je data staat nu veilig online'); this.refresh(true);
  },
  async login(raw, pin) {
    const code = normCode(raw); this.lcode = code;    // code blijft staan als de pincode fout was
    if (!CODE_RE.test(code) || !PIN_RE.test(pin || '')) return this.claimMsg('Vul je spelerscode en pincode in');
    this.loggingIn = true; this.claimMsg('Inloggen…');
    try {
      let r; try { r = await DB.login(code, pin); } catch (e) { return this.claimMsg('Geen verbinding — probeer zo opnieuw'); }
      if (!r.ok) return this.claimMsg({ onbekend: `${code} bestaat nog niet — claim hem eerst`, pin: 'Verkeerde pincode', wacht: 'Te vaak fout — probeer het over 15 minuten opnieuw' }[r.err] || 'Inloggen lukte niet');
      this.loginMode = false; this.claimText = ''; $('#mpClaim').hidden = true;
      Snd.play('whistle'); toast(`✓ Ingelogd als ${code} — al je data is terug`);
    } finally { this.loggingIn = false; this.refresh(true); }
  },
  // na inloggen op een (nieuw) toestel: identiteit, vrienden en potjes van het account overnemen
  async adopt(code, r) {
    const p = r.profile || {};
    if (this.me.claimed && this.me.code && this.me.code !== code) Relay.unsub(TF.hi(this.me.code));
    const id = /^[0-9a-f]{16}$/.test(r.mp_id || '') ? r.mp_id : this.me.id;
    Object.assign(this.me, { id, code, claimed: true, name: cleanName(r.name || this.me.name), since: (p.me && p.me.since) || this.me.since || Date.now() });
    const have = new Set(this.friends.map(f => f.id));
    for (const f of Array.isArray(p.friends) ? p.friends : []) {
      if (!f || !f.id || !f.ch || !f.key || have.has(f.id)) continue;
      this.friends.push(f); have.add(f.id);
      try { this.keys[f.ch] = await aesKey(f.key); Relay.sub(TF.ch(f.ch)); } catch (e) {}
    }
    const hkey = m => (m.fid || '') + '|' + (m.t || ''), h = store.get('dt_mphist', []), hk = new Set(h.map(hkey));
    const add = (Array.isArray(p.mphist) ? p.mphist : []).filter(m => m && !hk.has(hkey(m)));
    if (add.length) store.set('dt_mphist', h.concat(add).sort((a, b) => (a.t || 0) - (b.t || 0)));
    this.save(); Relay.sub(TF.hi(code)); this.beat(); this.reassert(); this.publishRank();
  },
  async logout() {
    await DB.logout();
    toast('Uitgelogd — je data blijft online bewaard'); this.refresh(true);
  },
  accountHTML() {
    if (!window.DB) return '';
    if (DB.on()) {
      const at = DB.acct.at ? new Date(DB.acct.at).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' }) : '…';
      return `<p class="${DB.err ? 'red' : 'ok'}">${DB.err ? '○ ' + esc(DB.err === 'offline' ? 'Offline — wordt later online gezet' : DB.err) : '☁ Online bewaard · laatst ' + at}</p>
        <button data-act="logout" class="ghost small">Uitloggen op dit toestel</button>`;
    }
    if (this.me.claimed) return `<div class="label">Online opslag</div><p class="empty">Leg je code vast met een pincode. Dan staat al je data online en log je op elk toestel in.</p>
      <div class="btnrow"><input id="secPin" type="password" inputmode="numeric" maxlength="8" placeholder="Pincode (4–8 cijfers)" autocomplete="new-password"><button data-act="secure">Vastleggen</button></div>
      <p class="caltext">${esc(this.claimText)}</p>`;
    return '';
  },
  loginFormHTML(p) {
    return `<h2>Inloggen</h2><p class="empty">Al een spelerscode? Log in en al je data komt terug op dit toestel.</p>
      <div class="label">Spelerscode</div><input id="${p}LCode" maxlength="12" placeholder="bv. NICK180" autocomplete="username" autocapitalize="characters" value="${esc(this.lcode || '')}">
      <div class="label">Pincode</div><input id="${p}LPin" type="password" inputmode="numeric" maxlength="8" placeholder="4–8 cijfers" autocomplete="current-password">
      <p class="caltext">${esc(this.claimText)}</p>
      <button data-act="login" data-p="${p}" ${this.loggingIn ? 'disabled' : ''}>${this.loggingIn ? 'Bezig…' : 'Inloggen'}</button>
      <button data-act="loginx" class="ghost small">Nieuwe code maken</button>`;
  },

  onRank(code, text) {
    if (this.dbRank.has(code)) return;        // database is leidend
    if (!text) { delete this.rank[code]; return; }
    try {
      const r = JSON.parse(text), n = v => Math.max(0, Math.min(1e6, Math.floor(+v || 0)));
      if (r.code !== code || !CODE_RE.test(code) || !/^[0-9a-f]{16}$/.test(r.id)) return;
      this.rank[code] = { id: r.id, code, name: cleanName(r.name), hf: Math.min(170, n(r.hf)), n180: n(r.n180), w501: n(r.w501), p501: n(r.p501), s501: n(r.s501), t: n(r.t) };
    } catch (e) {}
  },
  rankList(view = this.rankView) {
    const fr = new Set(this.friends.map(f => f.id).concat(this.me.id));
    return Object.values(this.rank).filter(r => view === 'all' || fr.has(r.id))
      .sort((a, b) => b.w501 - a.w501 || b.n180 - a.n180 || b.hf - a.hf || a.code.localeCompare(b.code));
  },
  rankHTML() {
    const list = this.rankList(), fr = new Set(this.friends.map(f => f.id));
    const rows = list.slice(0, 100).map((r, k) => `<tr class="${r.id === this.me.id ? 'me' : fr.has(r.id) ? 'fr' : ''}"><td>${k + 1}</td>
      <td>${esc(r.name)}<br><span class="empty small">${esc(r.code)}</span></td><td>${r.w501}<span class="empty small">/${r.p501}</span></td><td>${r.n180}</td><td>${r.hf || '–'}</td></tr>`).join('');
    return `<h2>Ranking</h2><div class="zones"><button data-act="rk" data-v="all" class="${this.rankView === 'all' ? 'on' : ''}">Iedereen</button><button data-act="rk" data-v="fr" class="${this.rankView === 'fr' ? 'on' : ''}">Vrienden</button></div>
      ${rows ? `<table class="mpt lb"><tr><th>#</th><th>Speler</th><th>501 W</th><th>180</th><th>Fin</th></tr>${rows}</table>` : '<p class="empty">Nog niemand in de ranking.</p>'}
      <p class="empty small">501 W = gewonnen 501-potjes / gespeeld · 180 = alle spellen · Fin = hoogste finish</p>`;
  },

  // p = voorvoegsel voor de ids (de vorm staat soms op de pagina én in de pop-up)
  claimFormHTML(title, p, code = '') {
    return `<h2>${title}</h2>
      <p class="empty">Uniek: wie hem het eerst pakt, krijgt hem. Je vrienden vinden je ermee en je komt ermee in de ranking.</p>
      <div class="label">Jouw naam</div><input id="${p}Name" class="cname" maxlength="20" value="${esc(this.me.name)}">
      <div class="label">Spelerscode (3–12 letters/cijfers)</div><input id="${p}Code" maxlength="12" placeholder="bv. NICK180" autocomplete="off" autocapitalize="characters" value="${esc(code)}">
      <div class="label">Pincode (4–8 cijfers) — hiermee log je in op een ander toestel</div><input id="${p}Pin" type="password" inputmode="numeric" maxlength="8" placeholder="bv. 4 cijfers die je onthoudt" autocomplete="new-password">
      <p class="caltext">${esc(this.claimText)}</p>
      <button data-act="claim" data-p="${p}" ${this.claiming ? 'disabled' : ''}>${this.claiming ? 'Bezig…' : 'Claim deze code'}</button>
      ${this.me.claimed ? '' : '<button data-act="loginform" class="ghost small">Ik heb al een code — inloggen</button>'}`;
  },
  renderClaim() {
    const m = $('#mpClaim'); if (!m || m.hidden) return;
    const c = $('#mcCode') ? $('#mcCode').value : '';
    $('#mpClaimCard').innerHTML = (this.loginMode ? this.loginFormHTML('mc') : this.claimFormHTML('KIES JE SPELERSCODE', 'mc', c)) + '<button data-act="later" class="ghost">Later</button>';
  },
  maybeAskClaim() {
    if (this.me.claimed || this.askedClaim || !Relay.ok || curPage !== 'home' || $$('.modal').some(x => !x.hidden)) return;
    this.askedClaim = true; $('#mpClaim').hidden = false; this.renderClaim();
  },

  save() { store.set('dt_me', this.me); store.set('dt_friends', this.friends); store.set('dt_match', this.match); if (window.DB) DB.soon(); },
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
    const base = { type: 'on', name: this.me.name, code: this.me.claimed ? this.me.code : '', tot: this.totals() };
    if (m && m.fid === f.id) base.m = { mid: m.mid, host: m.host, game: m.game, opts: m.opts, sets: m.sets, seeds: m.seeds, status: m.status, mine: m.mine, prog: m.prog };
    return base;
  },
  beat() { for (const f of this.friends) this.send(f, this.msgFor(f)); },
  push() { const m = this.match; const f = m && this.friend(m.fid); if (f) this.send(f, this.msgFor(f)); },

  async onMsg(topic, text) {
    if (this.waiters[topic]) return this.waiters[topic](text);
    if (topic.startsWith(RELAY_PREFIX + 'rank/')) { this.onRank(topic.slice((RELAY_PREFIX + 'rank/').length), text); return this.refresh(); }
    if (this.me.claimed && topic === TF.hi(this.me.code)) return this.onHello(text);
    if (this.adding && topic === this.adding.reply) return this.onReply(text);
    const f = this.friends.find(x => topic === TF.ch(x.ch)); if (!f) return;
    let m; try { m = await unseal(this.keys[f.ch], text); } catch (e) { return; }
    if (!m || m.from === this.me.id || m.from !== f.id || this.seen.has(m.n) || Math.abs(Date.now() - m.ts) > 600e3) return;
    if (this.seen.size > 3000) this.seen.clear();
    this.seen.add(m.n);
    f.seen = Date.now();
    if (m.name) f.name = cleanName(m.name);
    if (typeof m.code === 'string' && (m.code === '' || CODE_RE.test(m.code))) f.code = m.code;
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
      this.helloRe = this.helloRe || {};
      if (this.helloSeen.has(h.nonce)) {   // zelfde verzoek nog eens = ons antwoord kwam niet aan: opnieuw sturen
        const re = this.helloRe[h.nonce]; if (re) Relay.pub(TF.re(this.me.code, h.nonce), re, true); return;
      }
      this.helloSeen.add(h.nonce);
      const { kp, pub } = await ecdhPair(), shared = await ecdhShared(kp, h.pub);
      let f = this.friend(h.id);
      if (f) Relay.unsub(TF.ch(f.ch));                      // opnieuw gekoppeld: altijd een nieuwe sleutel
      else { f = { id: h.id, rec: newRec() }; this.friends.push(f); }
      Object.assign(f, { name: cleanName(h.name), code: CODE_RE.test(normCode(h.code)) ? normCode(h.code) : '', ch: rid(16), key: newAesRaw(), seen: Date.now() });
      this.keys[f.ch] = await aesKey(f.key); Relay.sub(TF.ch(f.ch));
      // bewaard (retain) bericht: komt ook aan als de ander net iets te laat luistert
      const re = JSON.stringify({ pub, box: await seal(shared, { ch: f.ch, key: f.key, id: this.me.id, name: this.me.name, code: this.me.code }) });
      this.helloRe[h.nonce] = re; Relay.pub(TF.re(this.me.code, h.nonce), re, true);
      this.save(); Snd.play('whistle'); toast(`${f.name} is nu je vriend ✓`); this.refresh(true);
    } catch (e) {}
  },

  async addFriend(code) {
    code = normCode(code);
    if (!this.me.claimed) { toast('Kies eerst je eigen spelerscode'); this.askedClaim = false; return this.maybeAskClaim(); }
    if (!CODE_RE.test(code)) return toast('Een spelerscode heeft 3 tot 12 letters of cijfers');
    if (code === this.me.code) return toast('Dat is je eigen code 🙂');
    if (!Relay.ok) return toast('Geen internet — probeer zo opnieuw');
    if (this.adding) { clearTimeout(this.adding.t); clearInterval(this.adding.rt); Relay.unsub(this.adding.reply); }
    this.adding = { code, reply: null, t: 0 }; this.refresh(true);
    const owner = this.parseClaim(await this.read(TF.id(code), 1500));
    if (!owner) { this.adding = null; this.refresh(true); return toast(`Spelerscode ${code} bestaat niet`); }
    if (this.friend(owner.id) && this.friend(owner.id).ch) toast('Al je vriend — sleutel wordt vernieuwd');
    const { kp, pub } = await ecdhPair(), nonce = rid(8), reply = TF.re(code, nonce);
    const hello = JSON.stringify({ pub, nonce, id: this.me.id, name: this.me.name, code: this.me.code });
    this.adding = { kp, reply, code, t: setTimeout(() => {
      if (!this.adding || this.adding.reply !== reply) return;
      clearInterval(this.adding.rt); Relay.unsub(reply); this.adding = null;
      toast('Geen antwoord. Heeft je vriend de app open en de code goed?'); this.refresh(true);
    }, 20000) };
    Relay.sub(reply);
    setTimeout(() => Relay.pub(TF.hi(code), hello), 300);
    this.adding.rt = setInterval(() => Relay.pub(TF.hi(code), hello), 4000);   // geen antwoord? verzoek nog eens
    this.refresh(true);
  },

  async onReply(text) {
    const a = this.adding;
    try {
      const r = JSON.parse(text), box = await unseal(await ecdhShared(a.kp, r.pub), r.box);
      if (!/^[0-9a-f]{32}$/.test(box.ch) || !/^[0-9a-f]{8,32}$/.test(box.id)) return;
      clearTimeout(a.t); clearInterval(a.rt); Relay.unsub(a.reply); Relay.pub(a.reply, '', true); this.adding = null;   // bewaard antwoord opruimen
      let f = this.friend(box.id);
      if (f) Relay.unsub(TF.ch(f.ch)); else { f = { id: box.id, rec: newRec() }; this.friends.push(f); }
      Object.assign(f, { name: cleanName(box.name), code: CODE_RE.test(normCode(box.code)) ? normCode(box.code) : a.code, ch: box.ch, key: box.key, seen: Date.now() });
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
    const opts = {};
    this.match = { mid: rid(6), fid, host: this.me.id, game, opts, sets,
      seeds: [...Array(sets)].map(() => crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff),
      status: 'invite', mine: [], theirs: [], prog: '', tprog: '', t: Date.now() };
    this.pick = null;
    this.save(); this.push(); this.refresh(true);
    toast(`Uitnodiging naar ${f.name} gestuurd`);
  },

  cleanOpts(game, o) {
    return {};   // 501 en Around the Clock: geen opties (en geen bot)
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
        this.save(); this.push(); this.openBoard(); this.publishRank();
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
      : `op ${s.target === 25 ? 'Bull' : s.target} · ${s.darts} darts`;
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
    this.bar(); this.renderBoard(); this.maybeAskClaim();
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
      const what = `<b>${g}</b> · best of ${m.sets}`;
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
          <div class="label">Sets</div><div class="zones">${[1, 3, 5].map(n => `<button data-act="ps" data-s="${n}" class="${pk.sets === n ? 'on' : ''}">${n === 1 ? '1 set' : 'Best of ' + n}</button>`).join('')}</div>
          <div class="btnrow"><button data-act="send" data-f="${f.id}">Uitdagen</button><button data-act="pc" class="ghost">Annuleren</button></div></div>` : '';
      return `<div class="kprow"><span><b>${esc(f.name)}</b> <span class="${on ? 'ok' : 'empty'}">${on ? '● online' : '○ offline'}</span><br>
          <span class="empty">Onderling: ${r.w} gewonnen · ${r.l} verloren${r.d ? ' · ' + r.d + ' gelijk' : ''} (sets ${r.sw}–${r.sl})</span></span>
          <span class="fbtns">${this.active() ? '' : `<button class="small" data-act="pick" data-f="${f.id}">Uitdagen</button>`}<button class="ghost small" data-act="del" data-f="${f.id}">✕</button></span></div>${chooser}`;
    }).join('') || '<p class="empty">Nog geen vrienden. Voeg er hieronder een toe.</p>';
    const spCode = $('#spCode') ? $('#spCode').value : '';
    const meCard = this.me.claimed && !this.changeCode
      ? `<div class="scard"><h2>Jij</h2>
        <div class="label">Jouw spelerscode</div><div class="kpcode">${esc(this.me.code)}</div>
        <p class="empty">Uniek en van jou. Geef hem aan je vriend: hij vult hem in bij Vriend toevoegen.</p>
        <div class="label">Jouw naam</div><input id="mpName" class="cname" maxlength="20" value="${esc(this.me.name)}">
        ${this.accountHTML()}
        ${window.DB && DB.on() ? '' : '<button data-act="chg" class="ghost small">Andere code kiezen</button>'}</div>`
      : this.loginMode && !this.me.claimed ? `<div class="scard hot">${this.loginFormHTML('sp')}</div>`
      : `<div class="scard hot">${this.claimFormHTML(this.me.claimed ? 'Andere spelerscode' : 'Kies je spelerscode', 'sp', spCode)}
        ${this.me.claimed ? '<button data-act="chgx" class="ghost small">Annuleren</button>' : ''}</div>`;
    const addCard = `<div class="scard"><h2>Vriend toevoegen</h2>
        <p class="empty">Vul de spelerscode van je vriend in. Hij moet de app open hebben.</p>
        <div class="btnrow"><input id="mpCode" maxlength="12" placeholder="SPELERSCODE" autocomplete="off" autocapitalize="characters">
        <button data-act="add" ${this.adding ? 'disabled' : ''}>${this.adding ? 'Verbinden…' : 'Toevoegen'}</button></div></div>`;
    const friendsCard = `<div class="scard"><h2>Vrienden (${this.friends.length})</h2>${fl}</div>`;
    const rankCard = `<div class="scard">${this.rankHTML()}</div>`;
    return this.friends.length
      ? `${conn}${mh}${friendsCard}<div class="scard">${this.leaderHTML()}</div>${rankCard}${addCard}${meCard}`
      : `${conn}${mh}${meCard}${addCard}${rankCard}`;   // nieuw: eerst je eigen code en toevoegen
  },

  click(e) {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const a = b.dataset.act, m = this.match;
    if (a === 'add') return this.addFriend($('#mpCode').value);
    if (a === 'claim') { const p = b.dataset.p; this.setName($('#' + p + 'Name').value); return this.claim($('#' + p + 'Code').value, $('#' + p + 'Pin').value).then(() => { if (this.me.claimed) this.changeCode = false; this.refresh(true); }); }
    if (a === 'login') { const p = b.dataset.p; return this.login($('#' + p + 'LCode').value, $('#' + p + 'LPin').value); }
    if (a === 'loginform') { this.loginMode = true; this.claimText = ''; this.renderClaim(); return this.render(); }
    if (a === 'loginx') { this.loginMode = false; this.claimText = ''; this.renderClaim(); return this.render(); }
    if (a === 'secure') return this.secure($('#secPin').value);
    if (a === 'logout') { if (!b.dataset.arm) { b.dataset.arm = 1; b.textContent = 'Zeker uitloggen?'; return; } return this.logout(); }
    if (a === 'later') { $('#mpClaim').hidden = true; return; }
    if (a === 'chg') { this.changeCode = true; this.claimText = ''; return this.render(); }
    if (a === 'chgx') { this.changeCode = false; return this.render(); }
    if (a === 'rk') { this.rankView = b.dataset.v; return this.render(); }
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
MP.setName = function (v) {
  const n = cleanName(v) === 'Vriend' ? 'Speler' : cleanName(v);
  if (n === this.me.name) return;
  this.me.name = n; this.save(); this.beat(); this.publishRank();
};
$('#mpClaim').addEventListener('click', e => MP.click(e));
for (const el of [$('#mpBody'), $('#mpClaim')]) {
  el.addEventListener('change', e => { if (e.target.classList.contains('cname')) { MP.setName(e.target.value); toast('Naam opgeslagen'); } });
  el.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'mpCode') MP.addFriend(e.target.value);
    const p = (e.target.id.match(/^(sp|mc)(Code|Pin)$/) || [])[1];
    if (p) MP.click({ target: el.querySelector(`[data-act=claim][data-p=${p}]`) });
    const q = (e.target.id.match(/^(sp|mc)L(Code|Pin)$/) || [])[1];
    if (q) MP.click({ target: el.querySelector(`[data-act=login][data-p=${q}]`) });
    if (e.target.id === 'secPin') MP.secure(e.target.value);
  });
}
MP.init();

'use strict';
/* =========================================================
   ONLINE OPSLAG (Supabase-database)
   - Account = jouw spelerscode + pincode. Op elk toestel inloggen = al je data terug.
   - Alle uitslagen (met elke pijl), vrienden, potjes en ranking staan online.
   - Geen internet? Alles blijft op de telefoon en gaat online zodra het weer kan.
   De sleutel hieronder is publiek (zo bedoeld): de database laat alleen
   de eigen functies toe en controleert zelf code + pincode / sessie.
   ========================================================= */
const DB = {
  URL: 'https://qayueyrutejkqvtiesaw.supabase.co',
  KEY: 'sb_publishable_3JV5uZaFx9t5gmQ6qqIHPg_YeUbFRQU',
  acct: store.get('dt_acct', null),        // { code, token, pushed, pulled, at }
  busy: false, err: '', again: false,

  save() { store.set('dt_acct', this.acct); },
  on() { return !!(this.acct && this.acct.token); },

  async rpc(fn, args, ms = 12000) {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), ms);
    try {
      const r = await fetch(`${this.URL}/rest/v1/rpc/${fn}`, {
        method: 'POST', headers: { apikey: this.KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify(args || {}), signal: ac.signal,
      });
      if (!r.ok) throw new Error('http ' + r.status);
      return await r.json();
    } finally { clearTimeout(to); }
  },

  // nieuwe spelerscode vastleggen (wie hem eerst pakt)
  async claim(code, pin, name, mpId) {
    const r = await this.rpc('dt_claim', { p_code: code, p_pin: pin, p_name: name, p_mp_id: mpId });
    if (r && r.ok) { this.acct = { code, token: r.token, pushed: 0, pulled: 0, at: 0 }; this.save(); this.sync(); }
    return r || { ok: false, err: 'net' };
  },
  // inloggen op dit toestel
  async login(code, pin) {
    const r = await this.rpc('dt_login', { p_code: code, p_pin: pin });
    if (!r || !r.ok) return r || { ok: false, err: 'net' };
    this.acct = { code, token: r.token, pushed: 0, pulled: 0, at: 0 }; this.save();
    if (window.MP) await MP.adopt(code, r);
    await this.sync();
    return r;
  },
  async logout() {
    const tok = this.acct && this.acct.token;
    this.acct = null; this.save();
    if (tok) try { await this.rpc('dt_logout', { p_token: tok }); } catch (e) {}
  },

  profile() {
    const M = window.MP, h = store.get('dt_mphist', []), x = h.filter(m => m.game === 'x01');
    return {
      me: M ? { id: M.me.id, name: M.me.name, since: M.me.since } : null,
      friends: M ? M.friends : [], mphist: h.slice(-500),
      st: { w501: x.filter(m => m.a > m.b).length, p501: x.length },
    };
  },

  // alles gelijk trekken: nieuwe uitslagen omhoog, die van andere toestellen omlaag, profiel bijwerken
  async sync() {
    if (!this.on()) return false;
    if (this.busy) { this.again = true; return false; }
    this.busy = true;
    const a = this.acct, tok = a.token;
    try {
      await this.flushDrops();
      const res = store.get('dt_results', []), todo = res.filter(r => (r.t || 0) > (a.pushed || 0));
      for (let i = 0; i < todo.length; i += 200) {
        const r = await this.rpc('dt_push', { p_token: tok, p_rows: todo.slice(i, i + 200) });
        if (!r.ok) return this.fail(r.err);
      }
      if (todo.length) a.pushed = Math.max(a.pushed || 0, ...todo.map(r => r.t || 0));
      const p = await this.rpc('dt_pull', { p_token: tok, p_since: a.pulled || 0 });
      if (!p.ok) return this.fail(p.err);
      if (p.rows.length) {
        const cur = store.get('dt_results', []), have = new Set(cur.map(r => r.g + '|' + r.t));
        const add = p.rows.filter(r => !have.has(r.g + '|' + r.t));
        if (add.length) { store.set('dt_results', cur.concat(add).sort((x, y) => (x.t || 0) - (y.t || 0))); this.pulledNew = (this.pulledNew || 0) + add.length; }
        a.pulled = Math.max(a.pulled || 0, ...p.rows.map(r => r.t || 0));
        a.pushed = Math.max(a.pushed || 0, a.pulled);
      }
      const M = window.MP;
      const q = await this.rpc('dt_profile', { p_token: tok, p_name: M ? M.me.name : null, p_mp_id: M ? M.me.id : null, p_profile: this.profile() });
      if (!q.ok) return this.fail(q.err);
      a.at = Date.now(); this.err = ''; this.save();
      if (window.MP) MP.refresh();
      return true;
    } catch (e) { this.err = 'offline'; return false; }
    finally {
      this.busy = false;
      if (this.again) { this.again = false; setTimeout(() => this.sync(), 50); }
    }
  },
  fail(err) {
    if (err === 'sessie') { this.acct.token = null; this.save(); this.err = 'Log opnieuw in met je pincode'; toast('Online opslag: log opnieuw in met je pincode'); }
    else this.err = err || 'fout';
    if (window.MP) MP.refresh(true);
    return false;
  },
  // uitslag ingetrokken (laatste pijl terug / toch verder gooien): ook online weghalen
  drop(r) {
    if (!r || !this.on()) return;
    const tok = this.acct.token;
    this.rpc('dt_drop', { p_token: tok, p_g: r.g, p_t: r.t }).catch(() => {
      const q = store.get('dt_dropq', []); q.push([r.g, r.t]); store.set('dt_dropq', q.slice(-50));   // later opnieuw
    });
  },
  async flushDrops() {
    const q = store.get('dt_dropq', []); if (!q.length || !this.on()) return;
    store.set('dt_dropq', []);
    for (const [g, t] of q) try { await this.rpc('dt_drop', { p_token: this.acct.token, p_g: g, p_t: t }); } catch (e) { store.set('dt_dropq', store.get('dt_dropq', []).concat([[g, t]])); }
  },
  soon() { clearTimeout(this.st); this.st = setTimeout(() => this.sync(), 400); },

  async ranking() {
    try { const rows = await this.rpc('dt_ranking', {}); if (Array.isArray(rows) && window.MP) MP.mergeRank(rows); return rows; } catch (e) { return null; }
  },
};
window.DB = DB;
addEventListener('online', () => DB.sync());
document.addEventListener('visibilitychange', () => { if (document.hidden) DB.sync(); });
setInterval(() => DB.sync(), 60e3);
setInterval(() => { if (curPage === 'samen') DB.ranking(); }, 30e3);
setTimeout(() => { DB.sync(); DB.ranking(); }, 1500);

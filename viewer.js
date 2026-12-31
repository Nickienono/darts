'use strict';
/* DART TRAINER — computer-scherm. Werkt overal: praat versleuteld met je telefoon via relay.js. */

const V = {
  link: store.get('dt_link', null),     // {ch, key, id} — de unieke sleutel van deze browser
  key: null, lastBeat: 0, sess: null, lastKey: '',
};

function showMode() {
  $('#pairBox').hidden = !!V.link;
  $('#live').hidden = !V.link;
  status();
}

function status() {
  const st = $('#vstatus');
  if (!V.link) { st.textContent = Relay.ok ? '' : '○ Verbinden…'; return; }
  const online = Date.now() - V.lastBeat < 12000;
  const q = V.cam && V.cam.cam && V.cam.q != null ? ` · camera ${Math.round(V.cam.q * 100)}%${V.cam.q < 0.6 ? ' ⚠' : ''}` : V.cam && V.cam.cam ? ' · camera aan' : '';
  st.textContent = !Relay.ok ? '○ Geen internetverbinding' : online ? '● Telefoon verbonden' + q : '○ Telefoon offline — laatste gegevens';
  st.classList.toggle('off', !Relay.ok || !online);
}
setInterval(status, 2000);

async function activate() {
  V.key = await aesKey(V.link.key);
  Relay.sub(T.state(V.link.ch));
  Relay.sub(T.res(V.link.ch));
  Relay.sub(T.beat(V.link.ch));
  Relay.sub(T.cam(V.link.ch));
  // laatst bekende stand tonen tot er verse data is
  V.results = store.get('dt_cache_res', []);
  renderStats();
  const cached = store.get('dt_cache', null);
  if (cached) render(cached);
}

function forget(msg) {
  if (V.link) { [T.state, T.res, T.beat, T.cam].forEach(f => Relay.unsub(f(V.link.ch))); }
  V.link = null; V.key = null; store.set('dt_link', null); store.set('dt_cache', null); store.set('dt_cache_res', []); V.lastKey = '';
  showMode(); $('#pairMsg').textContent = msg || '';
}

Relay.on(async (topic, text) => {
  if (!V.link || !V.key) return;
  try {
    if (topic === T.beat(V.link.ch)) { V.cam = await unseal(V.key, text); V.lastBeat = Date.now(); status(); return; }
    if (topic === T.res(V.link.ch)) {
      if (!text) return;
      V.results = await unseal(V.key, text);
      store.set('dt_cache_res', V.results); renderStats(); return;
    }
    if (topic === T.state(V.link.ch)) {
      if (!text) return;
      const state = await unseal(V.key, text);
      if (state.revoked) return forget('Je telefoon heeft deze computer ontkoppeld. Maak een nieuwe code om opnieuw te koppelen.');
      if (Date.now() - state.t < 15000) { V.lastBeat = Date.now(); V.cam = state; }   // verse status = telefoon is online
      store.set('dt_cache', state);
      render(state); status();
    }
  } catch (e) { /* niet voor ons / beschadigd */ }
});
Relay.onStatus(status);

function renderStats() { $('#vstats').innerHTML = statsHTML(V.results || []); }

function render(state) {
  V.state = state;
  const key = JSON.stringify(state.session);
  if (key === V.lastKey) return;
  V.lastKey = key;
  const s = state.session;
  if (!s || !GAMES[s.key]) {
    V.sess = null;
    $('#vtitle').textContent = 'Geen spel bezig';
    $('#vview').innerHTML = '<p class="empty">Start een spel op je telefoon.</p>';
    $('#vboard').innerHTML = boardSVG(null, null, []);
    $('#vdarts').innerHTML = '';
    return;
  }
  const g = GAMES[s.key];
  const darts = s.darts.map(dartFromSpec2);
  const gs = replay(s.key, s.opts, darts);
  V.sess = { key: s.key, seed: s.opts.seed, hm: g.pad === 'hm' };
  $('#vtitle').textContent = g.name + (s.done ? ' · klaar' : '');
  $('#vview').innerHTML = g.view(gs);

  const idx = visitIndices(gs, darts.length);
  const items = idx.map((i, k) => {
    const vis = gs.cur.length ? gs.cur : gs.last, d = darts[i], ok = s.key === 'zone' && vis[k] ? vis[k].ok : undefined;
    return { i, k, d, ok, pt: dartPoint(d, s.opts) };
  });
  const zone = s.key === 'zone' ? [gs.nums, 'all'] : [null, null];
  $('#vboard').innerHTML = boardSVG(zone[0], zone[1], items.map(x => ({ pt: x.pt, ok: x.ok })));
  $('#vdarts').innerHTML = items.length ? items.map(x => `
    <div class="vdart${x.ok === true ? ' ok' : x.ok === false ? ' no' : ''}">
      <span><span class="n">Pijl ${x.k + 1}</span>&nbsp; ${x.d.label}${x.d.pt ? ' <span class="n">· camera</span>' : ''}</span>
      <button class="ghost" data-fix="${x.i}" data-k="${x.k}">Wijzig</button>
    </div>`).join('') : '<p class="empty">Nog geen pijlen gegooid.</p>';
}

// pijl uit de opgeslagen status (behoudt camera-positie)
function dartFromSpec2(raw) {
  const d = dartFromSpec(raw) || mkDart(0, 0);
  if (raw && Array.isArray(raw.pt) && raw.pt.length === 2) d.pt = [+raw.pt[0], +raw.pt[1]];
  return d;
}

async function sendCmd(cmd, quiet) {
  if (!V.link) return;
  const ok = Relay.pub(T.cmd(V.link.ch), await seal(V.key, { ...cmd, ts: Date.now(), n: rid(8) }));
  if (!quiet || !ok) toast(ok ? 'Verstuurd naar je telefoon' : 'Geen verbinding');
}

// meteen zelf tonen (de telefoon bevestigt een fractie later)
function optimistic(fn) {
  if (!V.state || !V.state.session) return;
  const st = JSON.parse(JSON.stringify(V.state));
  fn(st.session); st.session.done = false;
  render(st);
}

$('#vdarts').addEventListener('click', e => {
  const b = e.target.closest('[data-fix]'); if (!b || !V.sess) return;
  const i = +b.dataset.fix, seed = V.sess.seed;
  Picker.open(`Pijl ${+b.dataset.k + 1} aanpassen`, V.sess.hm, d => {
    sendCmd({ type: 'fix', i, seed, d: specOf(d) });
    optimistic(s => { s.darts[i] = specOf(d); });
  });
});
$('#vUndo').onclick = () => {
  if (!V.sess) return;
  sendCmd({ type: 'undo', seed: V.sess.seed });
  optimistic(s => { s.darts.pop(); });
};

// ---- koppelen met code ----
$('#pairForm').addEventListener('submit', async e => {
  e.preventDefault();
  const code = $('#pairCode').value.replace(/\D/g, '');
  const msg = $('#pairMsg');
  if (code.length !== 6) { msg.textContent = 'Vul 6 cijfers in'; return; }
  if (!Relay.ok) { msg.textContent = 'Nog geen verbinding, probeer zo opnieuw'; return; }
  msg.textContent = 'Bezig met koppelen…';
  const { kp, pub } = await ecdhPair();
  const nonce = rid(8), replyTopic = T.reply(code, nonce);
  let done = false;
  const handler = async (topic, text) => {
    if (done || topic !== replyTopic) return;
    try {
      const r = JSON.parse(text);
      const shared = await ecdhShared(kp, r.pub);
      const link = await unseal(shared, r.box);
      done = true; Relay.unsub(replyTopic);
      V.link = { ch: link.ch, key: link.key, id: link.id }; store.set('dt_link', V.link);
      msg.textContent = ''; $('#pairCode').value = '';
      showMode(); activate();
    } catch (err) { /* hoort niet bij ons */ }
  };
  Relay.on(handler);
  Relay.sub(replyTopic);
  const name = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || 'Computer';
  setTimeout(() => Relay.pub(T.pair(code), JSON.stringify({ pub, nonce, name: name + ' · browser' })), 400);
  setTimeout(() => { if (!done) { Relay.unsub(replyTopic); msg.textContent = 'Geen antwoord. Klopt de code, en staat de Koppel-tab open op je telefoon?'; } }, 15000);
});

// ---- camera live bekijken ----
const Peek = {
  on: false, timer: null, last: 0,
  toggle() {
    this.on = !this.on;
    $('#vCamBody').hidden = !this.on;
    $('#vCamBtn').textContent = this.on ? 'Stop camerabeeld' : 'Toon camerabeeld';
    clearInterval(this.timer);
    if (this.on) {
      $('#vCamInfo').textContent = 'Wachten op beeld van je telefoon…';
      const ask = () => sendCmd({ type: 'peek' }, true);
      ask(); this.timer = setInterval(ask, 10000);   // telefoon stuurt 15 s lang, wij vragen elke 10 s opnieuw
    }
  },
  show(m) {
    if (!this.on) return;
    this.last = Date.now();
    if (m.img) $('#vCamImg').src = m.img; else $('#vCamImg').removeAttribute('src');
    const q = m.q != null ? Math.round(m.q * 100) + '%' + (m.q >= .6 ? ' goed' : m.q >= .42 ? ' matig' : ' slecht') : '–';
    const d = m.d ? ` · vakken ${m.d.vakken} · ringen ${m.d.ringen} · kleur ${m.d.kleur} · in beeld ${Math.round(m.d.inBeeld * 100)}%` : '';
    $('#vCamInfo').textContent = !m.img
      ? 'Camera staat uit op je telefoon. Open de Camera-tab of start een spel met CAM aan.'
      : `Kalibratie ${m.cal ? q : 'nog niet gedaan'}${m.cal ? d : ''}${m.wiz ? ' · wizard: ' + m.wiz : ''} · ${m.status}`;
  },
};
$('#vCamBtn').onclick = () => Peek.toggle();
Relay.on(async (topic, text) => {
  if (!V.link || !V.key || topic !== T.cam(V.link.ch)) return;
  try { Peek.show(await unseal(V.key, text)); } catch (e) {}
});

let logoutArm = false;
$('#vLogout').onclick = async e => {
  if (!logoutArm) { logoutArm = true; e.target.textContent = 'Zeker weten? Klik nog een keer'; return; }
  await sendCmd({ type: 'bye' });
  forget('Ontkoppeld.');
};

Relay.start();
showMode();
if (V.link) activate();

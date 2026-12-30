'use strict';
/* DART TRAINER — computer-scherm. Leest de status van je telefoon via de telefoon-server. */

const V = { token: store.get('dt_token', null), timer: null, lastKey: '', sess: null };

async function api(url, opts = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (V.token) headers['X-Token'] = V.token;      // unieke sleutel van deze browser (niet in de URL)
  const r = await fetch(url, { cache: 'no-store', ...opts, headers });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { forget('Deze computer is ontkoppeld. Vraag een nieuwe code op je telefoon.'); throw new Error('401'); }
  if (!r.ok) throw new Error(j.error || 'Fout');
  return j;
}

function forget(msg) {
  V.token = null; store.set('dt_token', null); V.lastKey = '';
  showMode(); $('#pairMsg').textContent = msg || '';
}

function showMode() {
  $('#pairBox').hidden = !!V.token;
  $('#live').hidden = !V.token;
  if (!V.token) $('#vstatus').textContent = '';
}

async function poll() {
  clearTimeout(V.timer);
  if (!V.token) return;
  try {
    const j = await api('api/state');
    const st = $('#vstatus');
    st.textContent = j.online ? '● Telefoon verbonden' : '○ Telefoon offline';
    st.classList.toggle('off', !j.online);
    const key = JSON.stringify(j.state);
    if (key !== V.lastKey) { V.lastKey = key; render(j.state); }
  } catch (e) {
    if (e.message === '401') return;
    $('#vstatus').textContent = '○ Telefoon-server niet bereikbaar';
    $('#vstatus').classList.add('off');
  }
  V.timer = setTimeout(poll, 1000);
}

function render(state) {
  if (!state) { $('#vtitle').textContent = 'Nog geen gegevens'; return; }
  $('#vstats').innerHTML = statsHTML(state.results || []);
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

  // laatste beurt: posities op het bord + lijst met wijzig-knoppen
  const idx = visitIndices(gs, darts.length);
  const items = idx.map((i, k) => {
    const d = darts[i], ok = s.key === 'zone' ? GAMES.zone.hit(gs, d) : undefined;
    return { i, k, d, ok, pt: dartPoint(d, s.opts) };
  });
  const zone = s.key === 'zone' ? [s.opts.n, s.opts.zone] : [null, null];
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
  if (Array.isArray(raw.pt) && raw.pt.length === 2) d.pt = [+raw.pt[0], +raw.pt[1]];
  return d;
}

async function sendCmd(cmd) {
  try { await api('api/cmd', { method: 'POST', body: JSON.stringify({ cmd }) }); toast('Verstuurd naar je telefoon'); }
  catch (e) { if (e.message !== '401') toast('Mislukt: ' + e.message); }
}

$('#vdarts').addEventListener('click', e => {
  const b = e.target.closest('[data-fix]'); if (!b || !V.sess) return;
  const i = +b.dataset.fix, seed = V.sess.seed;
  Picker.open(`Pijl ${+b.dataset.k + 1} aanpassen`, V.sess.hm, d => sendCmd({ type: 'fix', i, seed, d: specOf(d) }));
});
$('#vUndo').onclick = () => V.sess && sendCmd({ type: 'undo', seed: V.sess.seed });

$('#pairForm').addEventListener('submit', async e => {
  e.preventDefault();
  const code = $('#pairCode').value.replace(/\D/g, '');
  if (code.length !== 6) { $('#pairMsg').textContent = 'Vul 6 cijfers in'; return; }
  try {
    const j = await api('api/pair/claim', { method: 'POST', body: JSON.stringify({ code, name: navigator.platform || 'computer' }) });
    V.token = j.token; store.set('dt_token', j.token);
    $('#pairMsg').textContent = ''; $('#pairCode').value = '';
    showMode(); poll();
  } catch (err) { $('#pairMsg').textContent = err.message; }
});

let logoutArm = false;
$('#vLogout').onclick = async e => {
  if (!logoutArm) { logoutArm = true; e.target.textContent = 'Zeker weten? Klik nog een keer'; return; }
  try { await api('api/logout', { method: 'POST', body: '{}' }); } catch (err) {}
  forget('Ontkoppeld.');
};

showMode();
poll();

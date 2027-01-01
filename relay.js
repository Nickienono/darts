'use strict';
/* =========================================================
   RELAY — telefoon en computer praten via een gratis openbare
   MQTT-dienst. Alles is end-to-end versleuteld (AES-GCM):
   de dienst ziet alleen onleesbare tekst.

   Koppelen: computer en telefoon maken elk een tijdelijke sleutel
   (ECDH) en spreken zo een geheim af dat niemand anders kent.
   Daarmee stuurt de telefoon de computer zijn EIGEN unieke kanaal + sleutel.
   ========================================================= */
const RELAY_BROKERS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
const RELAY_PREFIX = 'nwdarts/v1/';

// ---------- crypto-hulpjes ----------
function b64(buf) {
  const a = new Uint8Array(buf); let s = '';
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(s);
}
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const rid = (n = 16) => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, '0')).join('');

const aesKey = raw => crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
const newAesRaw = () => b64(crypto.getRandomValues(new Uint8Array(32)));

async function seal(key, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return JSON.stringify({ iv: b64(iv), ct: b64(ct) });
}
async function unseal(key, text) {
  const { iv, ct } = JSON.parse(text);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, key, unb64(ct));
  return JSON.parse(new TextDecoder().decode(pt));
}

// tijdelijke ECDH-sleutel voor het koppelen
async function ecdhPair() {
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  const pub = b64(await crypto.subtle.exportKey('raw', kp.publicKey));
  return { kp, pub };
}
async function ecdhShared(kp, otherPub) {
  const other = await crypto.subtle.importKey('raw', unb64(otherPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return crypto.subtle.deriveKey({ name: 'ECDH', public: other }, kp.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

// ---------- verbinding ----------
const Relay = {
  client: null, ok: false, idx: 0, subs: new Set(), handlers: [], statusCbs: [],

  start() {
    if (this.client) return;
    if (typeof mqtt === 'undefined') { this.status(); return; }   // geen internet / lib niet geladen
    this.connect();
  },

  fails: 0, wd: null,

  connect() {
    const url = RELAY_BROKERS[this.idx % RELAY_BROKERS.length];
    const c = this.client = mqtt.connect(url, {
      clientId: 'nwd_' + rid(8), clean: true, reconnectPeriod: 4000, connectTimeout: 8000, keepalive: 30,
    });
    this.watch(c, 12000);
    c.on('connect', () => {
      clearTimeout(this.wd); this.wd = null; this.fails = 0; this.ok = true; this.url = url;
      if (this.subs.size) c.subscribe([...this.subs], { qos: 1 });
      this.status();
    });
    c.on('close', () => { if (this.ok) { this.ok = false; this.status(); } this.watch(c, 10000); });
    c.on('message', (topic, payload) => {
      const s = payload.toString();
      for (const h of this.handlers) { try { h(topic, s); } catch (e) { console.error(e); } }
    });
  },

  // waakhond: komt de verbinding niet (terug)? Nieuwe verbinding maken (mqtt kan blijven hangen);
  // pas na 2 mislukte pogingen naar de andere dienst (dan ligt die dienst er echt uit, ook voor de pc)
  watch(c, ms) {
    if (this.wd || this.client !== c) return;
    this.wd = setTimeout(() => {
      this.wd = null;
      if (this.ok || this.client !== c) return;
      try { c.end(true); } catch (e) {}
      this.client = null; if (!this.url || ++this.fails >= 2) { this.fails = 0; this.idx++; }   // nog nooit verbonden: meteen de volgende
      this.connect();
    }, ms);
  },
  retry() { if (this.client && !this.ok) { clearTimeout(this.wd); this.wd = null; this.watch(this.client, 500); } },

  sub(topic) { this.subs.add(topic); if (this.ok) this.client.subscribe(topic, { qos: 1 }); },
  unsub(topic) { this.subs.delete(topic); if (this.ok) this.client.unsubscribe(topic); },
  pub(topic, text, retain = false) { if (this.ok) this.client.publish(topic, text, { qos: 1, retain }); return this.ok; },
  on(h) { this.handlers.push(h); },
  onStatus(cb) { this.statusCbs.push(cb); },
  status() { for (const cb of this.statusCbs) cb(this.ok); },
};

// internet terug of app weer open: meteen opnieuw verbinden
addEventListener('online', () => Relay.retry());
document.addEventListener('visibilitychange', () => { if (!document.hidden) Relay.retry(); });

const T = {
  pair: code => RELAY_PREFIX + 'pair/' + code,
  reply: (code, nonce) => RELAY_PREFIX + 'pair/' + code + '/' + nonce,
  state: ch => RELAY_PREFIX + ch + '/s',   // versleutelde spelstatus (blijft bewaard)
  res: ch => RELAY_PREFIX + ch + '/r',     // versleutelde scorelijst (blijft bewaard)
  beat: ch => RELAY_PREFIX + ch + '/h',    // "ik ben online"
  cmd: ch => RELAY_PREFIX + ch + '/c',     // opdrachten van de computer
  cam: ch => RELAY_PREFIX + ch + '/v',     // camerabeeld (alleen als de computer erom vraagt)
};

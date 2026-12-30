#!/usr/bin/env python3
"""
Dart Trainer thuis-server.

Draait op je telefoon (Termux) of op elke computer met Python 3.
- Telefoon opent:  http://localhost:8080          (camera werkt op localhost)
- Computer opent:  http://<ip-van-telefoon>:8080/kijk.html

Alleen standaard Python, niets extra's installeren.
Starten:  python server.py        (andere poort: PORT=9000 python server.py)
"""
import json
import os
import re
import secrets
import socket
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

PORT = int(os.environ.get('PORT', 8080))
HOST = os.environ.get('HOST', '0.0.0.0')   # 0.0.0.0 = bereikbaar in je wifi
ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(ROOT, 'data.json')

# Alleen deze bestanden worden geserveerd (data.json met tokens dus nooit).
STATIC = {
    '/', '/index.html', '/kijk.html', '/app.js', '/core.js', '/viewer.js', '/style.css',
    '/manifest.json', '/sw.js', '/icon-192.png', '/icon-512.png',
}
CODE_TTL = 600          # koppelcode 10 minuten geldig
ONLINE_SECS = 6         # telefoon telt als online als hij < 6 s geleden synchroniseerde
DEV_RE = re.compile(r'^[0-9a-f]{16,64}$')

lock = threading.Lock()
codes = {}              # code -> (device, verloopt_om)
seen = {}               # device -> laatste sync (alleen in geheugen)
fails = []              # tijdstippen van foute koppelpogingen (tegen raden)


def load():
    try:
        with open(DATA, encoding='utf-8') as f:
            d = json.load(f)
        d.setdefault('devices', {})
        d.setdefault('tokens', {})
        return d
    except Exception:
        return {'devices': {}, 'tokens': {}}


db = load()


def save():
    tmp = DATA + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(db, f)
    os.replace(tmp, DATA)


def lan_ips():
    ips = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(('10.255.255.255', 1))   # verstuurt niets, kiest alleen de juiste netwerkkaart
        ips.add(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except Exception:
        pass
    return sorted(i for i in ips if not i.startswith('127.'))


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=ROOT, **k)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        super().end_headers()

    def send_json(self, obj, code=200):
        b = json.dumps(obj).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def read_body(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > 2_000_000:
            raise ValueError('te groot')
        raw = self.rfile.read(n) if n else b'{}'
        d = json.loads(raw or b'{}')
        if not isinstance(d, dict):
            raise ValueError('geen object')
        return d

    def static_ok(self):
        return urlparse(self.path).path in STATIC

    def do_HEAD(self):
        if not self.static_ok():
            return self.send_error(404)
        return super().do_HEAD()

    def do_GET(self):
        p = urlparse(self.path).path
        if p.startswith('/api/'):
            return self.api('GET', p, {})
        if p not in STATIC:
            return self.send_error(404)
        return super().do_GET()

    def do_POST(self):
        p = urlparse(self.path).path
        try:
            d = self.read_body()
        except Exception:
            return self.send_json({'error': 'Ongeldige gegevens'}, 400)
        return self.api('POST', p, d)

    def token_rec(self):
        tok = self.headers.get('X-Token', '')
        t = db['tokens'].get(tok)
        return tok, t

    def api(self, method, path, d):
        now = time.time()
        with lock:
            # ---- info: werkt de server, en op welk adres? ----
            if path == '/api/info':
                return self.send_json({'ok': True, 'ips': lan_ips(), 'port': PORT})

            # ---- telefoon: stuur status, haal opdrachten op ----
            if path == '/api/sync' and method == 'POST':
                dev = d.get('device')
                if not isinstance(dev, str) or not DEV_RE.match(dev):
                    return self.send_json({'error': 'device'}, 400)
                rec = db['devices'].setdefault(dev, {'state': None, 'updated': 0, 'cmds': []})
                seen[dev] = now
                changed = False
                if 'state' in d:
                    rec['state'] = d['state']
                    rec['updated'] = now
                    changed = True
                cmds = rec.get('cmds', [])
                if cmds:
                    rec['cmds'] = []
                    changed = True
                if changed:
                    save()
                paired = sum(1 for t in db['tokens'].values() if t['device'] == dev)
                return self.send_json({'cmds': cmds, 'paired': paired})

            # ---- telefoon: nieuwe koppelcode ----
            if path == '/api/pair/new' and method == 'POST':
                dev = d.get('device')
                if not isinstance(dev, str) or not DEV_RE.match(dev):
                    return self.send_json({'error': 'device'}, 400)
                for c in [c for c, v in codes.items() if v[1] < now or v[0] == dev]:
                    del codes[c]
                code = f'{secrets.randbelow(10 ** 6):06d}'
                while code in codes:
                    code = f'{secrets.randbelow(10 ** 6):06d}'
                codes[code] = (dev, now + CODE_TTL)
                return self.send_json({'code': code, 'ttl': CODE_TTL})

            # ---- telefoon: alle computers ontkoppelen ----
            if path == '/api/unpair' and method == 'POST':
                dev = d.get('device')
                if not isinstance(dev, str) or not DEV_RE.match(dev):
                    return self.send_json({'error': 'device'}, 400)
                for tok in [k for k, v in db['tokens'].items() if v['device'] == dev]:
                    del db['tokens'][tok]
                save()
                return self.send_json({'ok': True})

            # ---- computer: code invullen -> eigen unieke token ----
            if path == '/api/pair/claim' and method == 'POST':
                fails[:] = [t for t in fails if t > now - 60]
                if len(fails) >= 20:
                    return self.send_json({'error': 'Te veel pogingen, wacht een minuut'}, 429)
                code = re.sub(r'\D', '', str(d.get('code', '')))
                entry = codes.get(code)
                if not entry or entry[1] < now:
                    fails.append(now)
                    return self.send_json({'error': 'Code onjuist of verlopen'}, 404)
                del codes[code]
                tok = secrets.token_urlsafe(24)
                db['tokens'][tok] = {'device': entry[0], 'created': now, 'name': str(d.get('name', ''))[:60]}
                save()
                return self.send_json({'token': tok})

            # ---- computer: status ophalen ----
            if path == '/api/state':
                _, t = self.token_rec()
                if not t:
                    return self.send_json({'error': 'Niet gekoppeld'}, 401)
                dev = t['device']
                rec = db['devices'].get(dev) or {}
                return self.send_json({
                    'state': rec.get('state'),
                    'updated': rec.get('updated', 0),
                    'online': now - seen.get(dev, 0) < ONLINE_SECS,
                    'now': now,
                })

            # ---- computer: opdracht naar telefoon (pijl aanpassen / terug) ----
            if path == '/api/cmd' and method == 'POST':
                _, t = self.token_rec()
                if not t:
                    return self.send_json({'error': 'Niet gekoppeld'}, 401)
                cmd = d.get('cmd')
                if not isinstance(cmd, dict) or cmd.get('type') not in ('fix', 'undo'):
                    return self.send_json({'error': 'Ongeldige opdracht'}, 400)
                rec = db['devices'].setdefault(t['device'], {'state': None, 'updated': 0, 'cmds': []})
                rec.setdefault('cmds', []).append(cmd)
                rec['cmds'] = rec['cmds'][-50:]
                save()
                return self.send_json({'ok': True})

            # ---- computer: zichzelf ontkoppelen ----
            if path == '/api/logout' and method == 'POST':
                tok, t = self.token_rec()
                if t:
                    del db['tokens'][tok]
                    save()
                return self.send_json({'ok': True})

        return self.send_json({'error': 'Onbekend'}, 404)


def main():
    srv = ThreadingHTTPServer((HOST, PORT), Handler)
    print('=' * 46)
    print(' DART TRAINER server draait')
    print(f' Telefoon : http://localhost:{PORT}')
    for ip in lan_ips():
        print(f' Computer : http://{ip}:{PORT}/kijk.html')
    print(' Stoppen  : Ctrl+C')
    print('=' * 46)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()

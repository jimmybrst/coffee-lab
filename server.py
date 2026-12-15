"""Loopback-only test server for the existing PWA. Run python3 server.py."""
import json
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from backend import ledger, artisan

ROOT = Path(__file__).resolve().parent
TYPES = {'.js':'text/javascript', '.html':'text/html', '.css':'text/css',
         '.webmanifest':'application/manifest+json', '.png':'image/png'}


class Handler(BaseHTTPRequestHandler):
    def respond(self, body, code=200, mime='application/json'):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False, allow_nan=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('X-Frame-Options', 'DENY')
        try:
            self.end_headers()
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            # A tab may close or go offline after the request has completed.
            self.close_connection = True

    def allowed(self):
        host = self.headers.get('Host')
        port = self.server.server_port
        return host in (f'localhost:{port}', f'127.0.0.1:{port}')

    def do_GET(self):
        if not self.allowed():
            return self.send_error(403)
        path = urlsplit(self.path).path
        if path == '/api/stock':
            return self.respond(ledger.read(self.server.db))
        if path.startswith('/api/profile/'):
            with ledger.closing(ledger.connect(self.server.db)) as db:
                row = db.execute('SELECT profile FROM lots WHERE id=?', (path.split('/')[-1],)).fetchone()
                return self.respond(json.loads(row[0]) if row and row[0] else None)
        path = 'index.html' if path == '/' else path[1:]
        file = (ROOT / path).resolve()
        if (file.is_file() and file.suffix in TYPES and
                (file in (ROOT/'index.html', ROOT/'sw.js', ROOT/'manifest.webmanifest')
                 or file.parent in (ROOT/'css', ROOT/'js', ROOT/'assets'))):
            body = file.read_bytes()
            if file == ROOT/'index.html':
                # Also identify local servers running on an ephemeral test port.
                body = body.replace(b'<head>', b'<head><meta name="coffee-lab-server" content="sqlite">', 1)
            return self.respond(body, mime=TYPES[file.suffix])
        self.send_error(404)

    def do_POST(self):
        if (not self.allowed() or self.headers.get('Origin') != 'http://' + self.headers['Host']
                or self.headers.get('X-Coffee-Lab') != '1'):
            return self.send_error(403)
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= (5000000 if self.path == '/api/artisan' else 160000):
                return self.respond({'error':'文件为空或超出大小限制'}, 413)
            raw = self.rfile.read(size)
            if self.path == '/api/artisan':
                return self.respond(artisan.parse(raw))
            if self.path == '/api/stock':
                return self.respond(ledger.apply(self.server.db, json.loads(raw)))
            self.send_error(404)
        except (ValueError, SyntaxError, TypeError, OverflowError, RecursionError) as exc:
            message = str(exc) if isinstance(exc, ValueError) and str(exc)[:1] > '\u3000' else '文件或输入格式不正确'
            self.respond({'error':message}, 400)
        except sqlite3.Error:
            self.respond({'error':'数据库暂不可用，请刷新核对流水'}, 503)


def serve(db, port=8765):
    ledger.initialize(db)
    server = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    server.db = db
    return server


if __name__ == '__main__':
    folder = ROOT/'.local'
    folder.mkdir(exist_ok=True, mode=0o700)
    with serve(folder/'test.sqlite') as server:
        print('Tianny Coffee Lab  http://127.0.0.1:8765  ·  本机测试库', flush=True)
        server.serve_forever()

"""Serve a disposable copy under the same URL prefix as the phone Pages site."""
import subprocess
import tempfile
import shutil
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread


class Static(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


with tempfile.TemporaryDirectory() as folder:
    site = Path(folder)/'coffee-lab-dev'
    site.mkdir()
    for filename in ('index.html', 'manifest.webmanifest', 'sw.js'):
        shutil.copy(filename, site)
    for assets in ('css', 'js', 'assets'):
        shutil.copytree(assets, site/assets)
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Static, directory=folder)) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        try:
            for test in ('glass','phone'):
                subprocess.run(['node', f'tests/{test}.cjs', f'http://127.0.0.1:{server.server_port}/coffee-lab-dev/'],check=True)
        finally:
            server.shutdown()

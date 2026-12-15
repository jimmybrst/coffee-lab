"""Offline suite by default. --chrome adds real browser tests of both Pages paths."""
import sys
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


root = Path(__file__).resolve().parents[1]
subprocess.run([sys.executable, '-B', '-m', 'unittest', 'discover', '-s', 'tests', '-v'],
               cwd=root, check=True)
if '--chrome' not in sys.argv:
    sys.exit(0)

with tempfile.TemporaryDirectory() as folder:
    site = Path(folder)/'coffee-lab-dev'
    site.mkdir()
    for filename in ('index.html', 'manifest.webmanifest', 'sw.js'):
        shutil.copy(root/filename, site)
    for assets in ('css', 'js', 'assets'):
        shutil.copytree(root/assets, site/assets)
    shutil.copytree(site, Path(folder)/"coffee-lab")
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Static, directory=folder)) as server:
        Thread(target=server.serve_forever,daemon=True).start()
        try:
            for test in ('recovery','glass','phone'):
                subprocess.run(['node', f'tests/{test}.cjs', f'http://127.0.0.1:{server.server_port}/coffee-lab-dev/'],cwd=root,check=True)
        finally:
            server.shutdown()

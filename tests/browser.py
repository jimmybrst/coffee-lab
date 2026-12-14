"""Runs against an isolated temporary database. Requires Node and Playwright."""
import subprocess
import tempfile
from pathlib import Path
from threading import Thread
from server import serve

with tempfile.TemporaryDirectory() as folder, serve(Path(folder)/'db', 0) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    try:
        subprocess.run(['node', 'tests/flow.cjs', f'http://127.0.0.1:{server.server_port}'],check=True)
    finally:
        server.shutdown()

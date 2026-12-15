"""Offline macOS regression. No package installs, HTTP port or browser required."""
import json
import re
import shutil
import subprocess
import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JSC = shutil.which('jsc') or '/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc'


class Markup(HTMLParser):
    def __init__(self):
        super().__init__()
        self.nodes = {}
        self.targets = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            if attrs['id'] in self.nodes:
                raise ValueError('Duplicate ID: '+attrs['id'])
            self.nodes[attrs['id']] = dict(attrs, tag=tag)
        for name in ('for', 'aria-controls', 'aria-labelledby', 'data-close-modal',
                     'data-step-target', 'data-preset-target'):
            self.targets.update(attrs.get(name, '').split())


class Native(unittest.TestCase):
    def test_bindings_and_cache(self):
        page = Markup()
        page.feed((ROOT/'index.html').read_text())
        app = (ROOT/'js/app.js').read_text()
        stock = (ROOT/'js/stock.js').read_text()
        glass = (ROOT/'js/glass.js').read_text()
        page.targets.update(re.findall(r'(?:\$|getElementById)\("([^"]+)"\)', app+glass+stock))
        page.targets.update(re.findall(r'"(input-[\w-]+)"', app))
        dynamic = set(re.findall(r'id="(stock-[\w-]+)"', stock))
        dynamic.update('stock-'+key for key in re.findall(r'(?:numberField|field)\("(\w+)"', stock))
        dynamic.add('stock-reason')
        self.assertEqual(page.targets-page.nodes.keys()-dynamic, set())
        sw = (ROOT/'sw.js').read_text()
        assets = re.findall(r'^  "\./(.*)",$', sw, re.M)
        self.assertEqual(len(assets), len(set(assets)))
        for asset in assets:
            self.assertTrue((ROOT/(asset or 'index.html')).is_file(), asset)
        for script in (ROOT/'js').glob('*.js'):
            self.assertIn('js/'+script.name, assets)

    def test_javascriptcore(self):
        for path in ('/coffee-lab/', '/coffee-lab-dev/'):
            with self.subTest(path=path):
                url = dict(pathname=path, hostname='example.test', port='')
                setup = ('globalThis.ready=[];globalThis.document={querySelector(){},'
                         'addEventListener(type,fn){if(type==="DOMContentLoaded")ready.push(fn)}};'
                         'globalThis.location='+json.dumps(url))
                result = subprocess.run([JSC, '-e', setup,
                                         '--module-file=tests/native.js'], cwd=ROOT, text=True,
                                        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=20)
                self.assertEqual(result.returncode, 0, result.stdout)
                self.assertIn('PASS '+path, result.stdout)
                print(result.stdout.strip())

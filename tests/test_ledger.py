import json
import tempfile
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path

from backend import ledger, artisan


def line(lot, grams):
    return dict(lot=lot, grams=grams)


class Inventory(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.db = Path(tmp.name)/'db'
        ledger.initialize(self.db)

    def post(self, kind, **kw):
        return ledger.apply(self.db, dict(kind=kind, day=date.today().isoformat(),
                                          token=kw.pop('token', str(uuid.uuid4())), **kw))

    def buy(self, price=120, grams=1000):
        return self.post('buy', name='花魁', grams=grams, price=price)

    def roast(self):
        self.buy()
        return self.post('roast', name='花魁', lines=[line(1,1000)], output=850)

    def test_chain(self):
        self.roast()
        after = self.post('sale',lines=[line(2,400)],amount=136)
        self.assertEqual(after['events'][0]['cost'],5647)
        self.assertEqual(after['lots'][0]['mg'],450000)
        self.post('brew',lines=[line(2,15.5)])
        self.post('sample',lines=[line(2,12)])
        self.post('gift',lines=[line(2,20)])
        after = self.post('loss',lines=[line(2,402.5)])
        self.assertEqual(sum(l['mg'] for l in after['lots']),0)
        self.assertEqual(sum(l['fen'] for l in after['lots']),0)

    def test_blends_and_history(self):
        self.buy(100)
        self.buy(150)
        self.post('roast',name='生拼',lines=[line(1,600),line(2,400)],output=850)
        self.post('roast',name='第二锅',lines=[line(1,400)],output=340)
        state = self.post('blend',name='熟拼',lines=[line(3,425),line(4,170)])
        self.assertEqual(state['lots'][0]['fen'],8000)
        self.assertEqual(state['lots'][0]['mg'],595000)
        self.assertEqual(sum(l['fen'] for l in state['lots']),25000)
        self.assertEqual(self.buy(50)['lots'][3]['original'],12000)

    def test_undo(self):
        self.roast()
        self.post('sale',lines=[line(2,25)],amount=10)
        with self.assertRaises(ValueError):
            self.post('void',target=2)
        self.post('void',target=3)
        with self.assertRaises(ValueError):
            self.post('void',target=3)
        self.assertEqual(self.post('void',target=2)['lots'][0]['mg'],1000000)
        self.assertEqual(self.post('void',target=1)['lots'],[])

    def test_atomic(self):
        before = self.buy()
        for lines in ([line(1,0)], [line(1,0.0001)], [line(1,500),line(1,500)],
                      [line(1,500),line(999,500)], [line(1,1001)], [line(1,-1)]):
            with self.assertRaises(ValueError):
                self.post('roast',name='错误',lines=lines,output=30)
        with self.assertRaises(ValueError):
            self.post('sale',lines=[line(1,20)],amount=2)
        with self.assertRaises(ValueError):
            self.post('roast',name='',lines=[line(1,250)],output=200)
        self.assertEqual(ledger.read(self.db),before)

    def test_retry(self):
        data = dict(name='花魁',grams=1000,price=120,token=str(uuid.uuid4()))
        self.assertEqual(self.post('buy',**data),self.post('buy',**data))
        data['price']=300
        with self.assertRaises(ValueError):
            self.post('buy',**data)

    def test_two_devices(self):
        self.roast()
        def sell(_):
            try:
                self.post('sale',lines=[line(2,500)],amount='120.25')
                return True
            except ValueError:
                return False
        with ThreadPoolExecutor(max_workers=2) as pool:
            self.assertEqual(sum(pool.map(sell,range(2))),1)
        self.assertEqual(ledger.read(self.db)['lots'][0]['mg'],350000)

    def test_artisan(self):
        value = dict(weight=[1,.85,'Kg'],timex=[0,120,360,420],temp2=[200,110,190,201],
                     timeindex=[0,1,2,0,0,0,3,0])
        result = artisan.parse(str(value).encode())
        self.assertEqual(result['output'],850)
        self.assertEqual(result['events']['下豆'],[420,201])
        value['end_weight_est']=True
        self.assertNotIn('output', artisan.parse(json.dumps(value).encode()))
        with self.assertRaises(ValueError):
            artisan.parse(b'{"temp2": do_not_execute()}')

    def test_small_draw_and_clear(self):
        before = self.buy(100, '1.04')
        with self.assertRaisesRegex(ValueError, '0.1 g'):
            self.post('loss', lines=[line(1, '0.04')])
        self.assertEqual(ledger.read(self.db), before)
        for _ in range(10):
            after = self.post('loss', lines=[line(1, '0.1')])
        self.assertEqual(after['lots'][0]['mg'], 40)
        end = self.post('loss', lines=[line(1, '0.04')])
        self.assertEqual((end['lots'][0]['mg'], end['lots'][0]['fen']), (0, 0))
        self.assertEqual(sum(e['cost'] for e in end['events'] if e['kind']=='loss'), 10)

    def test_profile_validation_and_rollback(self):
        before = self.buy()
        def roast(profile):
            return self.post('roast', name='豆', lines=[line(1,500)], output=400, profile=profile)
        valid = dict(points=[[0,180],[120,193]], events={'投豆':[0,180]}, unit='°C')
        for bad in (None, [], [[0,10]], [[0,0],[0,1]], [[1,1],[0,2]],
                    [[0,10],['x',2]], [[0,10],[1,True]], [[0,0],[1,10**9]]):
            with self.assertRaises(ValueError):
                roast(dict(valid,points=bad))
        for bad in (None, [], {'投豆':[0]}, {'投豆':[0,'<img>']}, {'unknown':[0,100]}):
            with self.assertRaises(ValueError):
                roast(dict(valid, events=bad))
        with self.assertRaises(ValueError):
            roast(dict(points=valid['points']))
        self.assertEqual(ledger.read(self.db), before)
        self.assertEqual(roast(valid)['lots'][0]['hasProfile'], 1)

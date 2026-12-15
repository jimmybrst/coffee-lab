"""Local inventory. All weights are milligrams, all booked amounts are fen."""
import json
import re
import sqlite3
from datetime import date
from contextlib import closing

SCHEMA = """
CREATE TABLE IF NOT EXISTS events(
  id INTEGER PRIMARY KEY, token TEXT UNIQUE NOT NULL, payload TEXT NOT NULL,
  kind TEXT NOT NULL, day TEXT NOT NULL, note TEXT NOT NULL,
  revenue INTEGER NOT NULL, cost INTEGER NOT NULL,
  reverses INTEGER UNIQUE REFERENCES events(id),
  created TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL
);
CREATE TABLE IF NOT EXISTS lots(
  id INTEGER PRIMARY KEY REFERENCES events(id), name TEXT NOT NULL,
  stage TEXT NOT NULL CHECK(stage IN ('green','roasted')),
  initial INTEGER NOT NULL CHECK(initial>0), price INTEGER, profile TEXT
);
CREATE TABLE IF NOT EXISTS moves(
  event INTEGER NOT NULL REFERENCES events(id), lot INTEGER NOT NULL REFERENCES lots(id),
  mg INTEGER NOT NULL CHECK(mg!=0), fen INTEGER NOT NULL,
  PRIMARY KEY(event,lot)
);
CREATE INDEX IF NOT EXISTS moves_lot ON moves(lot);
CREATE VIEW IF NOT EXISTS balances AS
 SELECT l.id,l.name,l.stage,l.initial,l.price,l.profile IS NOT NULL AS hasProfile,e.day,e.cost AS original,
        sum(m.mg) AS mg,sum(m.fen) AS fen
 FROM lots l JOIN events e ON l.id=e.id JOIN moves m ON m.lot=l.id
 WHERE NOT EXISTS (SELECT 1 FROM events r WHERE r.reverses=l.id)
 GROUP BY l.id;
"""


def connect(path):
    db = sqlite3.connect(path, timeout=8)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA foreign_keys=ON')
    return db


def initialize(path):
    with closing(connect(path)) as db:
        db.executescript(SCHEMA)


def check(condition, message='请检查输入格式'):
    if not condition:
        raise ValueError(message)


def number(value, digits=3):
    text = str(value).strip()
    check(re.fullmatch(r'[0-9]{1,8}(?:\.[0-9]{1,%d})?' % digits, text),
          f'请输入正数，最多 {digits} 位小数')
    whole, _, fraction = text.partition('.')
    result = int(whole + fraction.ljust(digits, '0'))
    check(result > 0, '重量或金额必须大于零')
    return result


def rounded(n, d):
    return (2 * n + d) // (2 * d)


def validate_profile(profile):
    def point(pair):
        return (isinstance(pair, list) and len(pair) == 2 and
                all(type(n) in (int, float) and abs(n) <= 1000000 for n in pair))

    check(isinstance(profile, dict) and len(json.dumps(profile)) <= 90000)
    points, events = profile.get('points'), profile.get('events')
    check(isinstance(points, list) and 2 <= len(points) <= 1000 and all(map(point, points))
          and points[-1][0] > points[0][0], '豆温曲线数据无效')
    labels = {'投豆', '转黄', '一爆', '一爆结束', '二爆', '二爆结束', '下豆', '冷却'}
    check(isinstance(events, dict) and events.keys() <= labels and all(map(point, events.values())),
          '豆温事件无效')
    check(profile.get('unit', '°C') in ('°C', '°F'))


def snapshot(db):
    lots = [dict(row) for row in db.execute('SELECT * FROM balances ORDER BY id DESC')]
    events = {r['id']: dict(r, lines=[]) for r in db.execute("""
        SELECT e.id,e.token,e.kind,e.day,e.note,e.revenue,e.cost,e.reverses,e.created,r.id AS voided
        FROM events e LEFT JOIN events r ON e.id=r.reverses ORDER BY e.id DESC""")}
    for row in db.execute('SELECT m.*,l.name FROM moves m JOIN lots l ON m.lot=l.id ORDER BY event,lot'):
        events[row['event']]['lines'].append(dict(row))
    return dict(lots=lots, events=list(events.values()), revision=max(events, default=0))


def read(path):
    with closing(connect(path)) as db:
        db.execute('BEGIN')
        return snapshot(db)


def apply(path, data):
    check(isinstance(data, dict))
    token = data.get('token')
    check(isinstance(token, str) and re.fullmatch('[a-zA-Z0-9-]{16,64}', token))
    payload = json.dumps(data, ensure_ascii=False, sort_keys=True, allow_nan=False)
    with closing(connect(path)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        previous = db.execute('SELECT payload FROM events WHERE token=?', (token,)).fetchone()
        if previous:
            check(previous[0] == payload, '相同请求编号不能更改内容')
        else:
            post(db, data, payload)
        return snapshot(db)


def post(db, data, payload):
    kind = data.get('kind')
    check(kind in ('buy','roast','blend','sale','brew','sample','gift','loss','void'))
    day = data.get('day')
    check(isinstance(day, str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', day)
          and day <= date.today().isoformat(), '业务日期不能晚于今天')
    date.fromisoformat(day)
    note = data.get('note', '')
    check(isinstance(note, str) and len(note) <= 400)
    moves = []
    cost = revenue = total = 0
    target = price = None
    if kind == 'void':
        target = data.get('target')
        check(type(target) is int and 0 < target < 2**63)
        old = db.execute('SELECT * FROM events WHERE id=?', (target,)).fetchone()
        check(old and old['kind'] != 'void' and day >= old['day'] and not db.execute(
            'SELECT 1 FROM events WHERE reverses=?', (target,)).fetchone(), '流水不存在、日期错误或已经撤销')
        for row in db.execute('SELECT * FROM moves WHERE event=?', (target,)):
            if row['mg'] > 0:
                balance = db.execute('SELECT mg FROM balances WHERE id=?', (row['lot'],)).fetchone()
                check(balance and balance[0] == row['mg'], '该批次已被使用，请先撤销下游流水')
            moves.append((row['lot'], -row['mg'], -row['fen']))
        cost, revenue = -old['cost'], -old['revenue']
    elif kind == 'buy':
        output = number(data.get('grams'))
        price = number(data.get('price'), 2)
        cost = rounded(output * price, 1000000)
        check(cost < 10**13, '采购总额过大')
    else:
        lines = data.get('lines')
        check(isinstance(lines, list) and 1 <= len(lines) <= 30, '请选择来源批次')
        seen = set()
        for line in lines:
            check(isinstance(line, dict))
            lot = line.get('lot')
            check(type(lot) is int and 0 < lot < 2**63 and lot not in seen, '批次无效或重复')
            seen.add(lot)
            row = db.execute('SELECT * FROM balances WHERE id=?', (lot,)).fetchone()
            check(row and day >= row['day'], '来源批次不存在或日期早于入库')
            stage = 'green' if kind == 'roast' else 'roasted'
            check(kind == 'loss' or row['stage'] == stage, '来源批次类型错误')
            mg = number(line.get('grams'))
            check(mg <= row['mg'], f"批次 #{lot} 库存不足，剩余 {row['mg']/1000:g} g")
            check(mg >= 100 or mg == row['mg'], '每批至少出库 0.1 g，清仓除外')
            # Allocate the remaining book value proportionally, including the last fen.
            fen = rounded(row['fen'] * mg, row['mg'])
            moves.append((lot, -mg, -fen))
            cost += fen
            total += mg
        if kind == 'sale':
            revenue = number(data.get('amount'), 2)
        elif kind == 'roast':
            output = number(data.get('output'))
            check(output <= total, '熟豆重量不能大于投豆量')
        elif kind == 'blend':
            check(len(lines) >= 2, '熟拼需至少两个批次')
            output = total

    event = db.execute("""INSERT INTO events(token,payload,kind,day,note,revenue,cost,reverses)
        VALUES(?,?,?,?,?,?,?,?)""", (data['token'], payload, kind, day, note, revenue, cost, target)).lastrowid
    if kind in ('buy','roast','blend'):
        name = data.get('name')
        check(isinstance(name, str) and 0 < len(name.strip()) <= 80, '请填写批次名称')
        stage = 'green' if kind == 'buy' else 'roasted'
        profile = data.get('profile') if kind == 'roast' else None
        if profile is not None:
            validate_profile(profile)
        db.execute('INSERT INTO lots VALUES(?,?,?,?,?,?)',
                   (event, name.strip(), stage, output, price, json.dumps(profile) if profile else None))
        moves.append((event, output, cost))
    db.executemany('INSERT INTO moves VALUES(?,?,?,?)',
                   [(event, lot, mg, fen) for lot, mg, fen in moves])

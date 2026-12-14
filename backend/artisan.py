"""Read a single Artisan profile without running expressions from the file."""
import ast
import json
import math


def parse(raw):
    text = raw.decode('utf-8-sig').strip()
    try:
        record = json.loads(text)
    except json.JSONDecodeError:
        record = ast.literal_eval(text)
    if not isinstance(record, dict):
        raise ValueError('无法识别 Artisan 文件')
    times, temps = record.get('timex'), record.get('temp2')
    if not all(isinstance(v, (list, tuple)) for v in (times, temps)) or len(times) != len(temps) or len(times) < 2:
        raise ValueError('缺少匹配的时间和豆温序列')

    def valid(x):
        return type(x) in (float, int) and abs(x) < 1000000 and math.isfinite(x)

    def point(i):
        if type(i) is int and 0 <= i < len(times) and valid(times[i]) and valid(temps[i]) and temps[i] != -1:
            return [round(times[i], 2), round(temps[i], 2)]

    step = math.ceil(len(times)/1000)
    points = [p for p in (point(i) for i in range(0, len(times), step)) if p]
    if len(points) < 2 or points[-1][0] <= points[0][0]:
        raise ValueError('豆温曲线数据不足')
    events = {}
    indices = record.get('timeindex')
    if isinstance(indices, (list, tuple)):
        for i, label in enumerate(['投豆','转黄','一爆','一爆结束','二爆','二爆结束','下豆','冷却']):
            if i < len(indices) and (i == 0 or indices[i]) and point(indices[i]):
                events[label] = point(indices[i])
    result = dict(points=points, events=events, unit='°F' if record.get('mode') == 'F' else '°C')
    weight = record.get('weight')
    if isinstance(weight, (tuple, list)) and len(weight) >= 3:
        scale = {'g':1, 'kg':1000, 'lb':453.59237, 'lbs':453.59237, 'oz':28.349523125}.get(str(weight[2]).lower())
        if scale and valid(weight[0]) and weight[0] > 0:
            result['input'] = round(weight[0] * scale, 3)
            if valid(weight[1]) and 0 < weight[1] <= weight[0] and not record.get('end_weight_est'):
                result['output'] = round(weight[1] * scale, 3)
    return result

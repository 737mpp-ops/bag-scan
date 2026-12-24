"""Списъкът с чанти на Hermès: добавя прочетеното от един магазин и отбелязва новото.

python3 tools/hermes.py МАГАЗИН < редове      (МАГАЗИН: nl, fr или uk)

Всеки ред: КОД;име;цвят;цена   например  H087914CK18;Besace Attelee bag;Beige/Natural;6700
Име и цвят може да липсват, ако кодът вече е познат. Редовете TOTAL се пропускат.
--old         редовете са от по-стара снимка: само се запомнят като вече виждани
--partial     не всички страници са прочетени: липсващите чанти остават онлайн
--time СЕК    час на проверката (по подразбиране сега)
"""
import argparse
import json
import os
import re
import sys
import time
import unicodedata

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'hermes.json')
STORES = {
    'nl': {'name': 'Нидерландия', 'path': 'nl/en', 'currency': 'EUR'},
    'fr': {'name': 'Франция', 'path': 'fr/fr', 'currency': 'EUR'},
    'uk': {'name': 'Великобритания', 'path': 'uk/en', 'currency': 'GBP'},
}
CODE = re.compile(r'^(H\d{6})[A-Z0-9]{2,8}$')
COLORS = {
    'naturel': 'beige', 'beige': 'beige', 'noir': 'black', 'black': 'black', 'rouge': 'red', 'red': 'red',
    'marron': 'brown', 'brown': 'brown', 'gris': 'grey', 'grey': 'grey', 'gray': 'grey', 'blanc': 'white',
    'white': 'white', 'bleu': 'blue', 'blue': 'blue', 'navy': 'blue', 'vert': 'green', 'green': 'green',
    'jaune': 'yellow', 'yellow': 'yellow', 'orange': 'orange', 'rose': 'pink', 'pink': 'pink',
    'violet': 'purple', 'purple': 'purple', 'multi': 'multi', 'multicolore': 'multi',
}


def fold(s):
    s = unicodedata.normalize('NFKD', s)
    return ''.join(c for c in s if not unicodedata.combining(c)).lower()


def family(name):
    """Моделът без вид и размер: „Sac Halzan mini“ и „Halzan 25 bag“ са едно и също."""
    words = re.findall(r'[a-z0-9]+', fold(name).replace("'", '').replace('’', '').replace('24/24', '2424'))
    skip = {'sac', 'bag', 'clutch', 'pouch', 'pochette', 'minaudiere', 'hermes', 'mini', 'pm', 'mm', 'gm', 'tpm',
            'slim', 'ii', 'iii', 'strap', 'handbag'}
    kept = [w for w in words if w not in skip and not (w.isdigit() and len(w) < 4)]
    return ' '.join(kept if len(''.join(kept)) > 1 else words)


def clean(name):
    name = re.sub(r'\s+', ' ', name).strip()
    name = re.sub(r'^(Sac|Pochette|Minaudière) (.+)$', r'\2', name)
    name = re.sub(r'\s(bag|handbag)$', '', name)
    name = re.sub(r'\sbag (I+)$', r' \1', name)
    return name.replace('Hermes ', 'Hermès ').replace('In-the-Loop', 'In the Loop')


def slug(name):
    """Името както е в адреса на страницата."""
    s = fold(name).replace('&', 'and').replace('/', '')
    return re.sub(r'[^a-z0-9.]+', '-', s).strip('-')


def color(text):
    for w in re.findall(r'[a-z]+', fold(text)):
        if w in COLORS:
            return COLORS[w]
    return 'multi' if text else ''


def parse(lines):
    rows = []
    for line in lines:
        line = line.strip()
        if not line or line.upper().startswith('TOTAL'):
            continue
        parts = [p.strip() for p in line.split(';')]
        if len(parts) != 4 or not CODE.match(parts[0]) or not re.fullmatch(r'\d{3,6}', parts[3]):
            raise SystemExit(f'Неразбран ред: {line!r}')
        rows.append((parts[0], parts[1], parts[2], int(parts[3])))
    return rows


def update(data, store, rows, now, old=False, partial=False):
    """Връща новите събития. Първата проверка на магазин само запомня какво има."""
    items = data['items']
    info = data['stores'].setdefault(store, {**STORES[store], 'checked': 0})
    first_time = not info['checked']
    by_ref = {i['code'][:7]: i for i in items.values()}
    families = {family(i['name']) for i in items.values()}
    events = []
    for code, name, col, price in rows:
        it = items.get(code)
        if not it:
            known = by_ref.get(code[:7])
            if not name and not known:
                raise SystemExit(f'{code} е непознат и няма име')
            full = clean(name) if name else known['name']
            it = {'code': code, 'name': known['name'] if known else full,
                  'family': family(known['name'] if known else full), 'color': color(col), 'price': {}, 'url': {}, 'last': {}}
            if not first_time and not old:
                kind = 'color' if known else 'version' if family(full) in families else 'model'
                it['first'] = now
                events.append({'t': now, 'kind': kind, 'code': code, 'store': store})
            items[code] = it
            by_ref.setdefault(code[:7], it)
            families.add(family(full))
        elif not old and not first_time and info['checked'] and store not in it['last'] and it['last']:
            events.append({'t': now, 'kind': 'store', 'code': code, 'store': store})
        if name:
            it['url'][store] = f"{STORES[store]['path']}/product/{slug(name)}-{code}/"
        it['url'].setdefault(store, f"{STORES[store]['path']}/product/{slug(it['name'] + ' bag')}-{code}/")
        it['price'][store] = price
        if not old:
            it['last'][store] = now
    if not old:
        if partial and info['checked']:
            for it in items.values():
                if it['last'].get(store) == info['checked']:
                    it['last'][store] = now
        info['checked'] = now
        data['updated'] = now
        data.setdefault('since', now)
    data['events'] = (events + data['events'])[:400]
    return events


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('store', choices=STORES)
    ap.add_argument('--old', action='store_true')
    ap.add_argument('--partial', action='store_true')
    ap.add_argument('--time', type=int, default=int(time.time()))
    a = ap.parse_args()
    data = {'v': 1, 'updated': 0, 'stores': {}, 'items': {}, 'events': []}
    if os.path.exists(FILE):
        with open(FILE, encoding='utf-8') as f:
            data = json.load(f)
    rows = parse(sys.stdin)
    if not rows:
        raise SystemExit('Няма редове: списъкът не е променен.')
    events = update(data, a.store, rows, a.time, a.old, a.partial)
    with open(FILE, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
        f.write('\n')
    print(f'{a.store}: {len(rows)} реда, нови: {len(events)}, общо познати: {len(data["items"])}')
    for e in events:
        print(' ', e['kind'], e['code'], data['items'][e['code']]['name'])


if __name__ == '__main__':
    main()

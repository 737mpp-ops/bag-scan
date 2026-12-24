"""Събира новите чанти от публичните списъци на магазините в един JSON файл.

python3 tools/shops.py ИЗХОД [ПРЕДИШЕН]
Само стандартната библиотека. Ако магазин не отговори, остават старите му обяви.
"""
import datetime as dt
import html
import json
import os
import re
import sys
import time
import unicodedata
import urllib.request
import urllib.robotparser
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor

UA = 'BagScan/1.0'
PER_STORE = 900   # най-новите чанти от всеки магазин
MAX_PAGES = 8     # по 250 продукта
PAUSE = 1.5       # секунди между заявките към един магазин
DAY = 86400
IMG = 'https://cdn.shopify.com/s/files/1/'

STORES = [
    # id, име, адрес, държава, валута, ако магазинът не я съобщи
    ('fp', 'Fashionphile', 'https://www.fashionphile.com', 'US', 'USD'),
    ('rb', 'Rebag', 'https://shop.rebag.com', 'US', 'USD'),
    ('cu', 'Couture USA', 'https://www.coutureusa.com', 'US', 'USD'),
    ('mg', 'myGemma', 'https://www.mygemma.com', 'US', 'USD'),
    ('af', "Ann's Fabulous Finds", 'https://www.annsfabulousfinds.com', 'US', 'USD'),
    ('sk', 'Sellier', 'https://www.sellierknightsbridge.com', 'GB', 'GBP'),
    ('ba', 'Bagista', 'https://www.bagista.co.uk', 'GB', 'GBP'),
    ('lx', 'Luxe.It.Fwd', 'https://luxeitfwd.com.au', 'AU', 'AUD'),
    ('vs', 'VSP Consignment', 'https://vspconsignment.com', 'CA', 'CAD'),
]

BRANDS = {
    'Hermès': ['hermes'], 'Chanel': [], 'Louis Vuitton': ['lv'], 'Dior': ['christian dior'],
    'Gucci': [], 'Prada': [], 'Saint Laurent': ['yves saint laurent', 'ysl'], 'Celine': [],
    'Fendi': [], 'Bottega Veneta': [], 'Loewe': [], 'Goyard': [], 'Balenciaga': [],
    'Givenchy': [], 'Valentino': ['valentino garavani'], 'Burberry': [], 'Chloé': ['chloe'],
    'Miu Miu': [], 'The Row': [], 'Jacquemus': [], 'Coach': [], 'Mulberry': [],
    'Alexander McQueen': [], 'Alexander Wang': [], 'Ferragamo': ['salvatore ferragamo'],
    'Versace': [], 'Dolce & Gabbana': ['dolce and gabbana'], 'Marni': [], 'Tom Ford': [],
    'Stella McCartney': [], 'Christian Louboutin': [], 'Jimmy Choo': [], 'Delvaux': [],
    'Moynat': [], 'Proenza Schouler': [], 'Polène': ['polene'], 'Bvlgari': ['bulgari'],
    'Cartier': [], 'MCM': [], 'Kate Spade': [], 'Tory Burch': [], 'Michael Kors': [],
    'Marc Jacobs': [], 'Mansur Gavriel': [], 'Khaite': [], 'Alaïa': ['alaia'], 'Telfar': [],
    'Ganni': [], 'Acne Studios': [], 'Maison Margiela': [], 'Off-White': [], 'Moschino': [],
    'Judith Leiber': [], 'Isabel Marant': [], 'Longchamp': [], 'Rimowa': [], 'Tods': ["tod's"],
    'Mark Cross': [], 'Nancy Gonzalez': [], 'By Far': [], 'Zac Posen': [], 'Etro': [],
    'Rick Owens': [], 'Chrome Hearts': [], 'Senreve': [], 'Strathberry': [], 'Oscar de la Renta': [],
}

BAG_TYPE = re.compile(
    r'\b(bags?|handbags?|totes?|hobos?|cross ?body|backpacks?|clutch(es)?|satchels?|'
    r'shoulder|top handle|holdall|duffles?|messenger|bucket|vanity|pochettes?|briefcase)\b', re.I)
NOT_BAG = re.compile(
    r"\b(boots?|booties|sandals?|pumps?|sneakers?|loafers?|flats|heels|mules?|slides?|espadrilles?|"
    r"slingbacks?|oxfords?|shoes?|trainers|ballerinas?|"
    r"dress|skirt|jeans|coat|jacket|shirt|blouse|sweater|cardigan|pants|trousers|shorts|hoodie|"
    r"scarf|shawl|twilly|gloves?|hat|cap|sunglasses|eyeglasses|"
    r"necklace|bracelet|earrings?|brooch|pendant|cuff|bangle|watch|ring|"
    r"(card|key|passport|pen|cigarette|phone|glasses|pencil) ?(holder|case|cases)|cardholder|"
    r"wallet(?! on| with chain| with strap)|coin purse|key pouch|key ring|cles|agenda|notebook|"
    r"cosmetic|toiletry|dust ?bag|bag charm|charm|keychain|bag strap|shoulder strap only|"
    r"bandeau|blanket|pillow case|bag insert|organizer|belt(?! bag))\b", re.I)

CONDITIONS = [
    # по-дългите изрази са първи
    (1, r'brand new|new with tags|store fresh|never (?:used|worn)|unused|giftable|\bnew\b'),
    (2, r'pristine|excellent|like new|mint'),
    (3, r'very good|great'),
    (4, r'\bgood\b|gently used|shows wear'),
    (5, r'\bfair\b|as is|worn|flawed|poor'),
]


def fold(s):
    s = unicodedata.normalize('NFKD', s or '')
    return ''.join(c for c in s if not unicodedata.combining(c)).lower().replace('’', "'")


ALIASES = sorted(((fold(a), b) for b, al in BRANDS.items() for a in [b, *al]),
                 key=lambda x: -len(x[0]))


def has_word(text, word):
    return re.search(r'(?<!\w)' + re.escape(word) + r'(?!\w)', text)


def find_brand(vendor, title, tags):
    v, t = fold(vendor), fold(title)
    for a, b in ALIASES:
        if a == v:
            return b
    # най-ранното име в заглавието: „Louis Vuitton x Supreme“ е Louis Vuitton
    hits = [(m.start(), -len(a), b) for a, b in ALIASES if (m := has_word(t, a))]
    if hits:
        return min(hits)[2]
    tagset = {fold(x) for x in tags}
    for a, b in ALIASES:
        if a in tagset:
            return b
    return None


def is_bag(p):
    ptype, title = p.get('product_type') or '', p.get('title') or ''
    if NOT_BAG.search(title) and not re.search(r'belt bag', title, re.I):
        return False
    if ptype:
        return bool(BAG_TYPE.search(ptype))
    return any(fold(t) == 'designer bags' for t in p.get('tags') or [])


def grade(text):
    text = fold(text)
    # „very good“ съдържа „good“, затова редът в CONDITIONS е важен
    for n, rx in CONDITIONS:
        if re.search(rx, text):
            return n
    return 0


def condition(p, variant):
    for part in re.split(r'\s[|/]\s', variant.get('title') or ''):
        n = grade(part) if len(part) < 25 else 0
        if n:
            return n
    for t in p.get('tags') or []:
        m = re.match(r'(?:.*_)?condition[ _:]+(.+)', t, re.I)
        if m and (n := grade(m.group(1))):
            return n
    body = html.unescape(re.sub(r'<[^>]+>', ' ', p.get('body_html') or ''))
    m = re.search(r'condition\s*(?:rating)?\s*[:\-–]?\s*((?:\S+\s*){1,4})', body, re.I)
    if m and (n := grade(m.group(1))):
        return n
    m = re.search(r'((?:\S+\s+){1,2})condition', body, re.I)
    return grade(m.group(1)) if m else 0


def clean_title(title, brand):
    t = html.unescape(re.sub(r'\s+', ' ', title)).strip()
    for a in [brand, *BRANDS[brand]]:
        rx = ''.join(c if c.isascii() else '.' for c in a)
        n = re.sub(r'^(authentic |pre-owned )?' + re.escape(rx).replace(r'\.', '.') + r'\b[\s:\-–]*', '', t, flags=re.I)
        if n != t and len(n) > 3:
            t = n
            break
    return t[:110]


def ts(s):
    return int(dt.datetime.fromisoformat(s).timestamp())


def convert(p):
    """Продукт на магазина -> запис, или None ако не е налична чанта от позната марка."""
    if not p.get('images') or not p.get('published_at') or not is_bag(p):
        return None
    variants = [v for v in p.get('variants') or []
                if v.get('available') and 'layaway' not in (v.get('title') or '').lower()
                and float(v.get('price') or 0) >= 20]
    if not variants:
        return None
    brand = find_brand(p.get('vendor'), p['title'], p.get('tags') or [])
    if not brand:
        return None
    v = min(variants, key=lambda x: float(x['price']))
    img = p['images'][0]['src'].split('?')[0]
    return {
        'id': str(p['id']), 'b': brand, 't': clean_title(p['title'], brand),
        'p': round(float(v['price'])), 'i': img.removeprefix(IMG),
        'h': p['handle'], 'f': ts(p['published_at']), 'c': condition(p, v),
    }


def get(url, tries=3):
    for n in range(tries):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': '*/*'})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except Exception:
            if n == tries - 1:
                raise
            time.sleep(5 * (n + 1))


def allowed(base):
    rp = urllib.robotparser.RobotFileParser()
    rp.parse(get(base + '/robots.txt').decode('utf-8', 'replace').splitlines())
    return rp.can_fetch(UA, base + '/products.json')


def read_store(base):
    if not allowed(base):
        raise RuntimeError('магазинът не разрешава автоматично четене')
    currency = None
    try:
        currency = json.loads(get(base + '/meta.json')).get('currency')
    except Exception as e:
        print('  meta.json:', e)
    items = {}
    for page in range(1, MAX_PAGES + 1):
        time.sleep(PAUSE)
        products = json.loads(get(f'{base}/products.json?limit=250&page={page}'))['products']
        for p in products:
            try:
                if it := convert(p):
                    items[it['id']] = it
            except (KeyError, ValueError, TypeError) as e:
                print('  пропуснат продукт', p.get('id'), repr(e))
        if len(products) < 250 or len(items) >= PER_STORE:
            break
    if not items:
        raise RuntimeError('няма намерени чанти')
    newest = sorted(items.values(), key=lambda x: -x['f'])[:PER_STORE]
    return currency, newest


def merge(new, old, now):
    """Пази кога сме видели чантата за пръв път и отбелязва поевтиняване."""
    for it in new:
        prev = old.get(it['id'])
        if prev:
            it['f'] = prev['f']
            if it['p'] < prev['p']:
                it['w'] = prev['p']
            elif it['p'] == prev['p'] and prev.get('w'):
                it['w'] = prev['w']
        elif old and now - it['f'] < 3 * DAY:
            it['f'] = now   # видяна сега: известията не бива да я пропуснат
    return new


def rates(old):
    """Колко единици от валутата струва едно евро (ЕЦБ)."""
    try:
        root = ET.fromstring(get('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'))
        r = {e.get('currency'): float(e.get('rate')) for e in root.iter() if e.get('currency')}
        return {'EUR': 1, **{k: r[k] for k in ('USD', 'GBP', 'AUD', 'CAD')}}
    except Exception as e:
        print('Курсове:', e)
        if old.get('rates'):
            return old['rates']
        raise


def news(old):
    """Нови статии за Hermès от PurseBop: само заглавие, дата и връзка."""
    keep = {n['url']: n for n in old.get('news', [])}
    ns = {'s': 'http://www.sitemaps.org/schemas/sitemap/0.9', 'n': 'http://www.google.com/schemas/sitemap-news/0.9'}
    try:
        for u in ET.fromstring(get('https://www.pursebop.com/news.xml')).findall('s:url', ns):
            title = u.findtext('n:news/n:title', '', ns).strip()
            if title and re.search(r'herm[eè]s|birkin|kelly', title, re.I):
                url = u.findtext('s:loc', '', ns).strip()
                keep.setdefault(url, {'url': url, 'title': title, 'source': 'PurseBop',
                                      't': ts(u.findtext('n:news/n:publication_date', '', ns))})
    except Exception as e:
        print('Новини:', repr(e))
    return sorted(keep.values(), key=lambda n: -n['t'])[:30]


def main(out, old_path=None):
    old = {}
    if old_path and os.path.exists(old_path):
        with open(old_path, encoding='utf-8') as f:
            old = json.load(f)
    now = int(time.time())
    old_stores = {s['id']: s for s in old.get('stores', [])}
    stores, items = [], []
    # Различните магазини се четат едновременно, всеки със своите паузи.
    pool = ThreadPoolExecutor(len(STORES))
    jobs = {st[0]: pool.submit(read_store, st[2]) for st in STORES}
    for sid, name, base, country, currency in STORES:
        prev = {i['id']: i for i in old.get('items', []) if i['s'] == sid}
        info = {'id': sid, 'name': name, 'url': base, 'country': country, 'currency': currency}
        try:
            cur, new = jobs[sid].result()
            info.update(currency=cur or currency, checked=now)
            new = merge(new, prev, now)
        except Exception as e:
            print(f'{name}: ГРЕШКА {e!r}')
            new = list(prev.values())
            info.update(currency=old_stores.get(sid, info)['currency'],
                        checked=old_stores.get(sid, {}).get('checked', 0), error=True)
        for it in new:
            it['s'] = sid
        info['count'] = len(new)
        print(f"{name}: {len(new)} чанти, {info['currency']}")
        stores.append(info)
        items += new
    if all(s.get('error') for s in stores):
        sys.exit('Нито един магазин не отговори; старите обяви остават.')
    items.sort(key=lambda x: -x['f'])
    data = {'v': 1, 'updated': now, 'rates': rates(old), 'stores': stores, 'items': items, 'news': news(old)}
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print('Общо', len(items), 'чанти,', os.path.getsize(out) // 1024, 'KB')


if __name__ == '__main__':
    main(*sys.argv[1:])

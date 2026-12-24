"""Прави текста на съобщението (GitHub issue) за новото от последната проверка на Hermès.

python3 tools/notify.py ПРЕДИ.json СЕГА.json ТЕКСТ.md   -> печата заглавието; нищо, ако няма ново.
"""
import json
import sys

KINDS = [('model', 'Нов модел', 'Нови модели'), ('version', 'Нова версия', 'Нови версии')]
SITE = 'https://www.hermes.com/'
SIGN = {'EUR': '€', 'GBP': '£'}


def main(before, after, out):
    with open(after, encoding='utf-8') as f:
        data = json.load(f)
    try:
        with open(before, encoding='utf-8') as f:
            seen = {(e['t'], e['code'], e['store']) for e in json.load(f)['events']}
    except (OSError, ValueError):
        seen = set()
    fresh = [e for e in data['events'] if (e['t'], e['code'], e['store']) not in seen]
    title, body = [], []
    for kind, one, many in KINDS:
        rows = [e for e in fresh if e['kind'] == kind]
        if not rows:
            continue
        names = list(dict.fromkeys(data['items'][e['code']]['name'] for e in rows))
        title.append(f"{one if len(names) == 1 else many}: {', '.join(names)}")
        body.append(f'### {many}\n')
        for e in rows:
            it, st = data['items'][e['code']], data['stores'][e['store']]
            price = f"{it['price'][e['store']]:,}".replace(',', ' ')
            body.append(f"- [{it['name']}]({SITE}{it['url'][e['store']]}), {price} {SIGN[st['currency']]}, {st['name']}")
        body.append('')
    if not title:
        return
    with open(out, 'w', encoding='utf-8') as f:
        f.write('\n'.join(body))
    print(('Hermès. ' + '; '.join(title))[:200])


if __name__ == '__main__':
    main(*sys.argv[1:])

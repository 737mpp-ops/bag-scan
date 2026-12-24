import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'tools'))
import shops as fetch


def prod(title, ptype='', vendor='', tags=(), price='1000.00', vt='Default Title', avail=True, body=''):
    return {'id': 1, 'title': title, 'product_type': ptype, 'vendor': vendor, 'tags': list(tags),
            'body_html': body, 'handle': 'x', 'published_at': '2026-12-24T01:00:00-08:00',
            'images': [{'src': fetch.IMG + '1/files/a.jpg?v=1'}],
            'variants': [{'title': vt, 'price': price, 'available': avail}]}


class T(unittest.TestCase):
    def test_bags(self):
        yes = [prod('Lambskin Quilted CC Pearl Crush Wallet on Chain WOC Dark Green', 'Bags', 'Chanel'),
               prod('GG Marmont Belt Bag Matelasse Leather', 'Belt bag', 'Gucci'),
               prod('Chanel Boy Small', '', 'Luxe.It.Fwd', ['Designer bags', 'Chanel']),
               prod('Hermès Birkin 25 - Rouge H Togo | Palladium Hardware', 'Tote Bag', 'Hermès'),
               prod('Vintage Alma Handbag Monogram Canvas PM', 'Top handle', 'Louis Vuitton')]
        no = [prod('Vitello Womens Fendigraphy Slide Sandals 39 Black', 'Bags', 'Fendi'),
              prod('Lambskin Quilted Card Holder with Chain Black', 'Bags', 'Chanel'),
              prod('Cartier Small Love Bracelet 18k', '', 'Luxe.It.Fwd', ['Jewellery']),
              prod('Ophidia Continental Wallet GG', 'Wallets', 'Gucci'),
              prod('Chanel Boy Small', 'Bags', 'Chanel', avail=False)]
        for p in yes: self.assertIsNotNone(fetch.convert(p), p['title'])
        for p in no: self.assertIsNone(fetch.convert(p), p['title'])

    def test_fields(self):
        r = fetch.convert(prod('Hermès Picotin Lock 18 Bag in Noir', 'Bag', 'Sellier Monaco', vt='Pristine / Black'))
        self.assertEqual((r['b'], r['t'], r['c'], r['p'], r['i']), ('Hermès', 'Picotin Lock 18 Bag in Noir', 2, 1000, '1/files/a.jpg'))
        self.assertEqual(fetch.convert(prod('Christian Dior Small Book Tote', 'Bag', 'Sellier'))['t'], 'Small Book Tote')
        self.assertEqual(fetch.convert(prod('A Bag', 'Bags', 'Gucci', ['Condition Great']))['c'], 3)
        self.assertEqual(fetch.convert(prod('A Bag', 'Bags', 'Gucci', body='<p>Condition: Very Good. x</p>'))['c'], 3)
        self.assertEqual(fetch.convert(prod('A Bag', 'Bags', 'Gucci', vt='Good | Item # 4 / brown'))['c'], 4)
        self.assertEqual(fetch.convert(prod('A Bag', 'Bags', 'Gucci', vt='Pre-Loved / Black / Epsom'))['c'], 0)

    def test_layaway(self):
        p = prod('Kelly Bag', 'Handbags', 'Hermès', vt='Purchase', price='7500')
        p['variants'].append({'title': 'Layaway 30 Days', 'price': '2250', 'available': True})
        self.assertEqual(fetch.convert(p)['p'], 7500)

    def test_merge(self):
        now = 10**9
        old = {'1': {'id': '1', 'f': 5, 'p': 100}, '2': {'id': '2', 'f': 6, 'p': 80, 'w': 90}}
        r = fetch.merge([{'id': '1', 'f': 7, 'p': 70}, {'id': '2', 'f': 7, 'p': 80},
                         {'id': '3', 'f': now - 9000, 'p': 1}, {'id': '4', 'f': 50, 'p': 1}], old, now)
        self.assertEqual([(x['f'], x.get('w')) for x in r], [(5, 100), (6, 90), (now, None), (50, None)])


unittest.main()

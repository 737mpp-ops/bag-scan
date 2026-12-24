import os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'tools'))
import hermes as h


def new(): return {'v': 1, 'updated': 0, 'stores': {}, 'items': {}, 'events': []}


class T(unittest.TestCase):
    def test_names(self):
        self.assertEqual(h.family('Sac Halzan mini'), h.family('Halzan 25 bag'))
        self.assertEqual(h.family('Sac Hermès In the Loop 23'), h.family('Hermes In-the-Loop 18 bag'))
        self.assertEqual(h.family('24/24 - 29 bag'), h.family('Sac 24/24 - 21 strap'))
        self.assertNotEqual(h.family('Arçon slim bag'), h.family("P'tit Arçon bag"))
        self.assertEqual(h.slug('24/24 - 29 bag'), '2424-29-bag')
        self.assertEqual(h.slug("P'tit Arçon Toile & Cuir bag"), 'p-tit-arcon-toile-and-cuir-bag')
        self.assertEqual(h.clean('Hermes Della Cavalleria mini bag II'), 'Hermès Della Cavalleria mini II')

    def test_events(self):
        d = new()
        base = [('H087914CK18', 'Besace Attelee bag', 'Beige/Natural', 6700), ('H069523CKBS', 'Halzan mini bag', 'Red', 4500)]
        self.assertEqual(h.update(d, 'nl', base, 100), [])
        h.update(d, 'nl', [('H090000CK18', 'Sabot bag', 'Red', 1)], 150, old=True)
        rows = base + [('H090000CK19', '', 'Black', 10), ('H091111CK18', 'Halzan 25 bag', 'Red', 10), ('H092222CK18', 'Saut bag', 'Red', 10)]
        self.assertEqual([e['kind'] for e in h.update(d, 'nl', rows, 200)], ['color', 'version', 'model'])
        self.assertEqual(h.update(d, 'nl', rows, 300), [])
        self.assertEqual(h.update(d, 'fr', [('H087914CK18', 'Sac Besace Attelée', 'Beige/Naturel', 6700)], 300), [])
        self.assertEqual([e['kind'] for e in h.update(d, 'fr', [('H069523CKBS', '', '', 4500)], 400)], ['store'])
        self.assertEqual(d['items']['H087914CK18']['name'], 'Besace Attelee')

    def test_partial(self):
        d = new()
        h.update(d, 'nl', [('H087914CK18', 'Besace bag', 'Red', 1000), ('H069523CKBS', 'Halzan bag', 'Red', 4500)], 100)
        h.update(d, 'nl', [('H087914CK18', '', '', 1000)], 200, partial=True)
        self.assertEqual(d['items']['H069523CKBS']['last']['nl'], 200)
        h.update(d, 'nl', [('H087914CK18', '', '', 1000)], 300)
        self.assertEqual(d['items']['H069523CKBS']['last']['nl'], 200)

    def test_bad_row(self):
        with self.assertRaises(SystemExit): h.parse(['H087914CK18;x;y'])


unittest.main()

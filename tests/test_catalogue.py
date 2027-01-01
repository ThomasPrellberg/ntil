import sys
from pathlib import Path
import unittest
from unittest.mock import call, patch
import tempfile
import json
import subprocess

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import catalogue as c

class TestCatalogue(unittest.TestCase):
    def test_browser_limits(self):
        self.assertEqual(Path('docs/limits.js').read_text(), c.browser_limits())
        self.assertLessEqual(c.PLOT_LIMIT, c.LIMIT)

    def test_codec(self):
        n,p=c.parse_rle('#C example\nx = 4, y = 4, rule = B3/S23\n2o2$2bo$3bo!')
        self.assertEqual(p,[(0,0),(1,0),(2,2),(3,3)])
        self.assertEqual(c.parse_rle(c.encode_rle(n,p)),(n,p))

    def test_reject_malformed(self):
        for s in ['o!o','3o!','2$3bo!','!','4$o!','0bo!','2o2!','2o','99bo!']:
            with self.assertRaises(ValueError):
                c.parse_rle('x=3,y=3\n'+s)

    def test_corners(self):
        pts=[(2,0),(3,0),(2,1),(0,3)]
        b=c.bounds([dict(n=4,k=4,rle=c.encode_rle(4,pts))])
        self.assertIn([2,3,4,1],b)
        self.assertEqual(b[-1],[4,4,4,0])

    def test_hjsw_sizes(self):
        for n, k in [(1,0),(5,0),(6,6),(8,6),(9,10),(10,12),(18,18),(21,28),
                     (22,30),(755,1125),(9025,13534),(9176,13749),
                     (41962,62940),(64000,95985),(131072,196602),(1000000,1499934)]:
            with self.subTest(n=n):
                self.assertEqual(c.hjsw_bound(n),k)

    def test_hjsw_explicit_crops(self):
        for p in (3, 5, 7, 11, 13, 23, 37, 101, 379, 4513, 4591):
            h = p // 2
            points = []
            for y in range(1, p):
                x = pow(y, -1, p)
                a, b = (x + h) % p, y - 1
                for i in (0, 1):
                    for j in (0, 1):
                        if j == (y > h) or i == (x <= h):
                            points.append((a + i*p, b + j*p))
            self.assertEqual(len(points), 3*(p-1))
            for d in range(min(p, 41)):
                n = 2*p - d
                self.assertEqual(c.hjsw_crop(p, d),
                                 sum(x < n and y < n for x,y in points), (p,d))

    def test_submission_bound_includes_hjsw(self):
        with patch.object(c,'bounds',return_value=[[300,528,300,0],[755,1055,755,0]]):
            self.assertEqual(c.bound(353),528)   # Existing padding wins
            self.assertEqual(c.bound(358),534)   # HJSW improves the padding
            self.assertEqual(c.bound(755),1125)  # A crop beats both padding and a direct entry

    def test_improvement_preserves_earlier_crop(self):
        old=[(0,0),(1,0),(0,1),(1,1)]
        new=[(0,0),(3,0),(1,1),(0,3),(2,3)]
        records=[dict(n=4,k=len(p),source='',rle=c.encode_rle(4,p)) for p in (old,new)]
        with patch.object(c,'read',return_value=records):
            self.assertEqual(c.bound(2),4)
            self.assertEqual(c.bound(4),5)
            with tempfile.TemporaryDirectory() as tmp:
                docs=Path(tmp)/'docs'
                with patch.object(c,'verify') as verify:
                    c.build(docs)
                    verify.assert_not_called()
                    c.check()
                    self.assertEqual(verify.call_args_list, [call(4,old),call(4,new)])
                data=json.loads((docs/'catalogue.json').read_text())
                self.assertIn([2,4,4,0,'4-4'], data['lookup'])
                self.assertEqual(data['archive'][0]['archive'],'4-4')
                self.assertEqual((docs/'boards/4-4.rle').read_text(),records[0]['rle'])
                self.assertEqual((docs/'boards/4.rle').read_text(),records[1]['rle'])

    def test_missing_marker_checks_only_the_parent_records(self):
        previous=[dict(n=1,k=1,source='',rle=c.encode_rle(1,[(0,0)]))]
        with patch.object(subprocess,'check_output',return_value=json.dumps(previous).encode()) as git, \
                patch.object(c,'read',side_effect=AssertionError), patch.object(c,'verify') as verify:
            c.check_parent()
            git.assert_called_once_with(['git','show','HEAD^:data/records.json'])
            verify.assert_called_once_with(1,[(0,0)])

    def test_build_checks_record_integrity(self):
        original=dict(n=2,k=1,source='',rle=c.encode_rle(2,[(0,0)]))
        for change in [dict(n=3),dict(k=2),dict(source='http://example.org'),
                       dict(rle='#C extra comment\n'+original['rle'])]:
            with self.subTest(change=change), tempfile.TemporaryDirectory() as tmp, \
                    patch.object(c,'read',return_value=[dict(original,**change)]), \
                    self.assertRaises(ValueError):
                c.build(Path(tmp))

    @unittest.skipUnless(Path('verify').is_file(),'Build verifier first')
    def test_integer_check(self):
        for data,ok in [('4 3 0 3 1 2 3 0',False),('3 2 1 1 1 1',False),
                        ('3 3 2 2 2 0 2 1',False),('3 3 0 0 1 0 2 1',True)]:
            run=subprocess.run(['./verify'],input=data,text=True,capture_output=True)
            self.assertEqual(run.returncode==0,ok)

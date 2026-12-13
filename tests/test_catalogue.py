import sys
from pathlib import Path
import unittest
import json
import subprocess

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import catalogue as c

class TestCatalogue(unittest.TestCase):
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

    @unittest.skipUnless(Path('verify').is_file(),'Build verifier first')
    def test_integer_check(self):
        for data,ok in [('4 3 0 3 1 2 3 0',False),('3 2 1 1 1 1',False),
                        ('3 3 2 2 2 0 2 1',False),('3 3 0 0 1 0 2 1',True)]:
            run=subprocess.run(['./verify'],input=data,text=True,capture_output=True)
            self.assertEqual(run.returncode==0,ok)

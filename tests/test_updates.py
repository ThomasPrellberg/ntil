import sys
import json
from hashlib import sha256
from tempfile import TemporaryDirectory
from pathlib import Path
import unittest
from unittest.mock import patch
from itertools import islice

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tools'))
import updates as u


class TestUpdates(unittest.TestCase):
    def test_publish_matches_exact_catalogue_and_legacy_feed(self):
        with TemporaryDirectory() as directory:
            docs = Path(directory)
            latest = [dict(type='grid', n=80, k=160)]
            for data in (b'{"records":[]}\n', b'{"records":[{"n":80}]}\n'):
                (docs / 'catalogue.json').write_bytes(data)
                u.publish(latest, docs)
                self.assertEqual(json.loads((docs / 'updates.json').read_text()), latest)
                self.assertEqual(json.loads((docs / 'live.json').read_text()),
                                 dict(revision=sha256(data).hexdigest(), updates=latest))

    def test_history(self):
        log = ('abc123\t2026-12-14T10:05:00Z\n\nM\tdata/records.json\n'
               'def456\t2026-12-13T10:00:00Z\n\nA\tdocs/bounds.json\n')
        with patch.object(u, 'git', return_value=log):
            self.assertEqual(list(u.history()), [
                ('abc123', '2026-12-14T10:05:00Z', u.RECORDS, False),
                ('def456', '2026-12-13T10:00:00Z', u.BOUNDS, True)])

    def test_last_three_ignore_maintenance_and_preserve_stars(self):
        bounds = dict(checked='2026-12-13', lower=dict(label='1.56', starred=True),
                      upper=dict(label='2', starred=False))
        confirmed = dict(bounds, lower=dict(label='1.56', starred=False))
        old = dict(n=100, k=188, credit='A')
        new = dict(n=100, k=189, credit='B')
        data = {'e':dict(confirmed, checked='2026-12-20'), 'e^1':confirmed,
                'd':confirmed, 'd^1':bounds, 'c':[new, old], 'c^1':[old], 'a':[old]}
        changes = [('e', '5', u.BOUNDS, False), ('d', '4', u.BOUNDS, False),
                   ('c', '3', u.RECORDS, False), ('b', '2', u.HJSW, True),
                   ('a', '1', u.RECORDS, True)]
        with patch.object(u, 'read', side_effect=lambda rev, name: data[rev]):
            self.assertEqual(list(islice(u.events(changes), 3)), [
                dict(time='4', type='bounds', limits=['1.56', '2']),
                dict(time='3', type='grid', n=100, k=189, credit='B'),
                dict(time='2', type='hjsw')])

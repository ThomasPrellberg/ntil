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
                                 dict(revision=sha256(data).hexdigest(), updates=latest, history=latest))

    def test_long_history_and_three_entry_preview(self):
        latest = [dict(type='grid', n=n, k=n*2) for n in range(79, 19, -1)]
        source = iter(latest)
        with TemporaryDirectory() as directory:
            docs = Path(directory)
            (docs / 'catalogue.json').write_bytes(b'{}')
            u.publish(source, docs)
            live = json.loads((docs / 'live.json').read_text())
            self.assertEqual(live['history'], latest[:50])
            self.assertEqual(next(source), latest[50])
            self.assertEqual(live['updates'], latest[:3])
            self.assertEqual(json.loads((docs / 'updates.json').read_text()), latest[:3])

    def test_history(self):
        log = ('abc123\t2026-12-14T10:05:00Z\n\nM\tdata/records.json\n'
               'def456\t2026-12-13T10:00:00Z\n\nA\tdocs/bounds.json\n')
        with patch.object(u, 'git', side_effect=['false\n', log]) as git:
            self.assertEqual(list(u.history()), [
                ('abc123', '2026-12-14T10:05:00Z', u.RECORDS, False),
                ('def456', '2026-12-13T10:00:00Z', u.BOUNDS, True)])
            self.assertNotIn('--min-parents=1', git.call_args.args)

    def test_shallow_boundary_is_not_catalogue_launch(self):
        with patch.object(u, 'git', side_effect=['true\n', '']) as git:
            self.assertEqual(list(u.history()), [])
            self.assertIn('--min-parents=1', git.call_args.args)

    def test_batched_improvements_and_one_read_per_revision(self):
        first = dict(n=100, k=188, credit='A')
        second = dict(n=100, k=189, credit='B')
        third = dict(n=79, k=158, credit='C')
        fourth = dict(n=100, k=192, credit='D')
        initial = [first]
        middle = [first, second]
        data = {'d': [first, second, fourth, third], 'd^1': middle, 'b^1': initial}
        changes = [('d', '4', u.RECORDS, False), ('c', '3', u.HJSW, True),
                   ('b', '2', u.RECORDS, False), ('a', '1', u.RECORDS, True)]
        with patch.object(u, 'read', side_effect=lambda rev, name: data[rev]) as read:
            self.assertEqual(list(u.events(changes)), [
                dict(time='4', type='grid', n=79, k=158, credit='C'),
                dict(time='4', type='grid', n=100, k=192, credit='D'),
                dict(time='3', type='hjsw'),
                dict(time='2', type='grid', n=100, k=189, credit='B'),
                dict(time='1', type='launch', count=1, n=100)])
            self.assertEqual(read.call_count, 3)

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

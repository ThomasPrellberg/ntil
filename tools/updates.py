"""Publish the last three updates alongside the matching catalogue digest."""
from hashlib import sha256
import json
from itertools import islice
from pathlib import Path
import subprocess

RECORDS = 'data/records.json'
BOUNDS = 'docs/bounds.json'
HJSW = 'docs/hjsw.js'


def git(*args):
    return subprocess.check_output(['git', *args], encoding='utf-8')


def history():
    # First-parent order dates a merged contribution at its arrival on main.
    log = git('log', '--first-parent', '--format=%H%x09%cI', '--name-status',
              '--no-renames', '--', RECORDS, BOUNDS, HJSW)
    for line in log.splitlines():
        if not line:
            continue
        key, value = line.split('\t', 1)
        if len(key) > 1:
            commit, when = key, value
        elif key in ('A', 'M'):
            yield commit, when, value, key == 'A'


def read(commit, name):
    return json.loads(git('show', f'{commit}:{name}'))


def best(rows):
    records = {}
    for row in rows:
        n = row['n']
        if n not in records or row['k'] > records[n]['k']:
            records[n] = row
    return records


def limits(data):
    # A refresh of the check date alone should never push a record off the list.
    return [b['label'] + ('*' if b['starred'] else '') for b in (data['lower'], data['upper'])]


def events(changes):
    for commit, when, name, added in changes:
        if name == HJSW:
            if added:
                yield dict(time=when, type='hjsw')
        elif name == BOUNDS:
            pair = limits(read(commit, name))
            if added or pair != limits(read(commit + '^1', name)):
                yield dict(time=when, type='bounds', limits=pair)
        elif name == RECORDS:
            current = best(read(commit, name))
            if added:
                yield dict(time=when, type='launch', count=len(current), n=max(current))
                continue
            previous = best(read(commit + '^1', name))
            for n, row in sorted(current.items()):
                if n not in previous or row['k'] > previous[n]['k']:
                    yield dict(time=when, type='grid', n=n, k=row['k'], credit=row['credit'])


def publish(latest, docs=Path('docs')):
    revision = sha256((docs / 'catalogue.json').read_bytes()).hexdigest()
    # Keep the array available to older pages and existing feed readers.
    (docs / 'updates.json').write_text(json.dumps(latest, indent=2) + '\n', encoding='utf-8')
    payload = dict(revision=revision, updates=latest)
    (docs / 'live.json').write_text(json.dumps(payload) + '\n', encoding='utf-8')


if __name__ == '__main__':
    publish(list(islice(events(history()), 3)))

"""Publish recent updates alongside the matching catalogue digest."""
from hashlib import sha256
import json
from itertools import islice
from pathlib import Path
import subprocess

RECORDS = 'data/records.json'
BOUNDS = 'docs/bounds.json'
HJSW = 'docs/hjsw.js'
HISTORY_SIZE = 50


def git(*args):
    return subprocess.check_output(['git', *args], encoding='utf-8')


def history():
    # First-parent order dates a merged contribution at its arrival on main.
    # In a shallow checkout Git reports every file at the cutoff as newly added.
    shallow = git('rev-parse', '--is-shallow-repository').strip() == 'true'
    parents = ['--min-parents=1'] if shallow else []
    log = git('log', '--first-parent', *parents, '--format=%H%x09%cI', '--name-status',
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
            # Do not retain the RLE strings between revisions.
            records[n] = dict(k=row['k'], credit=row['credit'])
    return records


def limits(data):
    # A refresh of the check date alone should never push a record off the list.
    return [b['label'] + ('*' if b['starred'] else '') for b in (data['lower'], data['upper'])]


def events(changes):
    previous = None
    for commit, when, name, added in changes:
        if name == HJSW:
            if added:
                yield dict(time=when, type='hjsw')
        elif name == BOUNDS:
            pair = limits(read(commit, name))
            if added or pair != limits(read(commit + '^1', name)):
                yield dict(time=when, type='bounds', limits=pair)
        elif name == RECORDS:
            # The parent snapshot is also the next records revision in this
            # first-parent walk, even when other files changed in between.
            current = previous if previous is not None else best(read(commit, name))
            if added:
                previous = None
                yield dict(time=when, type='launch', count=len(current), n=max(current))
                continue
            previous = best(read(commit + '^1', name))
            for n, row in sorted(current.items()):
                if n not in previous or row['k'] > previous[n]['k']:
                    yield dict(time=when, type='grid', n=n, k=row['k'], credit=row['credit'])


def publish(latest, docs=Path('docs')):
    revision = sha256((docs / 'catalogue.json').read_bytes()).hexdigest()
    recent = list(islice(latest, HISTORY_SIZE))
    # Keep the three-entry preview for older pages and existing feed readers.
    preview = recent[:3]
    (docs / 'updates.json').write_text(json.dumps(preview, indent=2) + '\n', encoding='utf-8')
    payload = dict(revision=revision, updates=preview, history=recent)
    (docs / 'live.json').write_text(json.dumps(payload) + '\n', encoding='utf-8')


if __name__ == '__main__':
    publish(events(history()))

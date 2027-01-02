"""Storage, exact checking and static export of the no-three-in-line catalogue."""
from collections import defaultdict
import json
from math import isqrt
from pathlib import Path
import re
import subprocess
import sys

# Larger source boards remain available for cropping at the plot boundary.
PLOT_LIMIT = 2**17
LIMIT = 1_000_000
PATH = Path('data/records.json')
HEADER = re.compile(r'x\s*=\s*([0-9]{1,7})\s*,\s*y\s*=\s*([0-9]{1,7})(?:\s*,\s*rule\s*=\s*[a-z0-9/]+)?',re.I)


class PointLimitExceeded(ValueError):
    """The submission as a whole exceeds its checking budget."""


def parse_rle(text, *, point_budget=None):
    lines = [s.strip() for s in text.splitlines() if s.strip() and not s.lstrip().startswith('#')]
    h = HEADER.fullmatch(lines[0]) if lines else None
    if not h or int(h[1]) != int(h[2]) or not 1 <= int(h[1]) <= LIMIT:
        raise ValueError('Expected x = n, y = n for a square grid')
    n = int(h[1])
    data = ''.join(''.join(lines[1:]).split()).lower()
    if not data.endswith('!'):
        raise ValueError('Missing !')
    points = []
    i = x = y = 0
    while i < len(data)-1:
        j = i
        while i < len(data)-1 and '0' <= data[i] <= '9':
            i += 1
        if i-j>7 or data[j]=='0':
            raise ValueError('Invalid run length')
        run = int(data[j:i] or 1)
        cell = data[i]
        i += 1
        if cell == '$':
            x = 0
            y += run
            if y > n:
                raise ValueError('Too many rows')
        elif cell in 'bo':
            if x+run>n or y>=n:
                raise ValueError('Cell outside the board')
            if cell == 'o':
                if run>2 or len(points)+run>2*n:
                    raise ValueError('Too many points')
                if point_budget is not None and len(points)+run > point_budget:
                    raise PointLimitExceeded('Exceeded automatic point limit')
                points.extend((a,y) for a in range(x,x+run))
            x += run
        else:
            raise ValueError('Invalid RLE character')
    if not points:
        raise ValueError('Empty configuration')
    return n,points


def encode_rle(n,points):
    tokens = []
    def push(d,c):
        if d: tokens.append((str(d) if d>1 else '')+c)
    x = y = 0
    for a,b in sorted(points,key=lambda p:(p[1],p[0])):
        if b != y:
            push(b-y,'$')
            x,y = 0,b
        if a < x or a >= n or b < 0 or b >= n:
            raise ValueError('Duplicate or out of bounds')
        push(a-x,'b')
        if x==a and tokens and tokens[-1]=='o':
            tokens[-1]='2o'
        else:
            push(1,'o')
        x = a+1
    tokens.append('!')
    lines = ['x = %d, y = %d'%(n,n)]
    line = ''
    for token in tokens:
        if len(line)+len(token)>70:
            lines.append(line)
            line = ''
        line += token
    return '\n'.join(lines+[line])+'\n'


def verify(n,points, *, capture_error=False):
    data = f'{n} {len(points)}\n'+''.join(f'{x} {y}\n' for x,y in points)
    subprocess.run(['./verify'],input=data,text=True,check=True,
                   stderr=subprocess.PIPE if capture_error else None)
    return True


def write_records(records):
    PATH.write_text(json.dumps(sorted(records,key=lambda r:(r['n'],r['k'])),
                               ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


def read():
    return json.loads(PATH.read_text(encoding='utf-8'))


def sources():
    # Improving a grid need not improve its corner crops. Give superseded
    # configurations stable filenames so every earlier crop stays reproducible.
    records = sorted(read(), key=lambda r: (r['n'], -r['k']))
    seen = set()
    for r in records:
        if r['n'] in seen:
            r = dict(r, archive=f"{r['n']}-{r['k']}")
        seen.add(r['n'])
        yield r


def bounds(records):
    # An anchored square of side m contains a point iff its two distances
    # from the chosen corner are both strictly less than m. The best attained
    # count then extends to every larger board by adding empty rows and columns.
    changes = {}
    for r in records:
        n,p = parse_rle(r['rle'])
        extra = (r['archive'],) if 'archive' in r else ()
        for corner in range(4):
            hist = defaultdict(int)
            for x,y in p:
                hist[max(n-x if corner&1 else x+1,n-y if corner&2 else y+1)] += 1
            total = 0
            for size in sorted(hist):
                total += hist[size]
                if size==n: continue
                if total>changes.get(size,(0,))[0]:
                    changes[size]=(total,n,corner,*extra)
        if r['k'] >= changes.get(n,(0,))[0]:
            changes[n]=(r['k'],n,0)
    result = []
    score = 0
    for size in sorted(changes):
        k,n,c,*extra = changes[size]
        if k > score or (k==score and n==size):
            result.append([size,k,n,c,*extra])
            score=k
    return result


def hjsw_crop(p, depth):
    """Top-left crop of side 2p-depth, for 0 <= depth < p."""
    h = (p - 1) // 2
    count = 3 * (p - 1)
    for col in range(p - depth, p):
        # Remove the right strip, then the bottom strip except for the
        # bottom-right overlap. The last row and column h+p are empty.
        count -= 2 if col > h else 0 if col == h else 1
        y = col + 1
        if y == p:
            continue
        count -= 2 if y > h else 1
        x = pow(y, -1, p)
        if (y > h or x <= h) and (x + h) % p >= p - depth:
            count += 1
    return count


def hjsw_bound(n):
    """Compare padding with a crop of the next HJSW board within LIMIT."""
    if n < 6:
        return 0
    def prime(p):
        return all(p % d for d in range(3, isqrt(p) + 1, 2))
    p = n // 2
    if p % 2 == 0:
        p -= 1
    while not prime(p):
        p -= 2
    padded = 3 * (p - 1)
    if n == 2 * p:
        return padded
    q = n // 2 + 1
    if q % 2 == 0:
        q += 1
    while 2 * q <= LIMIT and not prime(q):
        q += 2
    if 2 * q > LIMIT:
        return padded
    return max(padded, hjsw_crop(q, 2 * q - n))


def bound(n, lookup=None):
    # The browser generates HJSW configurations on demand, outside the static lookup.
    if lookup is None:
        lookup = bounds(sources())
    stored = next((row[1] for row in reversed(lookup) if row[0]<=n),0)
    return max(stored, hjsw_bound(n))


def symmetry(n,p):
    q=set(p)
    if all((n-1-y,x) in q for x,y in p): return 'rot4'
    if all((n-1-x,n-1-y) in q for x,y in p): return 'rot2'
    return 'none'


def validate_record(r):
    n,p = parse_rle(r['rle'])
    if n!=r['n'] or len(p)!=r['k'] or encode_rle(n,p)!=r['rle']:
        raise ValueError(f'Inconsistent record for {n}')
    if r['source'] and not r['source'].startswith('https://'):
        raise ValueError('Expected HTTPS')
    return n,p


def check(records=None):
    for r in (read() if records is None else records):
        verify(*validate_record(r))


def check_parent():
    # The issue job verified all additions to this snapshot.
    previous = subprocess.check_output(['git','show',f'HEAD^:{PATH}'])
    check(json.loads(previous))


def browser_limits():
    limits = dict(plotLimit=PLOT_LIMIT, lookupLimit=LIMIT)
    return ('// Generated by tools/catalogue.py build.\n'
            f'globalThis.NTILLimits = Object.freeze({json.dumps(limits)});\n')


def build(docs=Path('docs')):
    records = list(sources())
    directory=docs/'boards'
    directory.mkdir(parents=True,exist_ok=True)
    (docs/'limits.js').write_text(browser_limits(), encoding='ascii')
    output=[]
    archive=[]
    for r in records:
        n,p=validate_record(r)
        filename=r.get('archive',n)
        (directory/f'{filename}.rle').write_text(r['rle'],encoding='ascii')
        target=archive if 'archive' in r else output
        target.append(dict({k:v for k,v in r.items() if k!='rle'},sym=symmetry(n,p)))
    lookup=bounds(records)
    print(f'{len(output)} source configurations, {len(lookup)} changes in the lower bound')
    data=dict(records=output,lookup=lookup)
    if archive: data['archive']=archive
    (docs/'catalogue.json').write_text(json.dumps(data,
                                     ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')


if __name__=='__main__':
    {'check':check,'check-parent':check_parent,'build':build}[sys.argv[1]]()

"""Storage, exact checking and static export of the no-three-in-line catalogue."""
from collections import defaultdict
import json
from pathlib import Path
import re
import subprocess
import sys

LIMIT = 1_000_000
PATH = Path('data/records.json')
HEADER = re.compile(r'x\s*=\s*([0-9]{1,7})\s*,\s*y\s*=\s*([0-9]{1,7})(?:\s*,\s*rule\s*=\s*[a-z0-9/]+)?',re.I)


def parse_rle(text):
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


def verify(n,points):
    data = f'{n} {len(points)}\n'+''.join(f'{x} {y}\n' for x,y in points)
    subprocess.run(['./verify'],input=data,text=True,check=True)
    return True


def write_records(records):
    PATH.write_text(json.dumps(sorted(records,key=lambda r:(r['n'],r['k'])),
                               ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


def read():
    return json.loads(PATH.read_text(encoding='utf-8'))


def latest():
    best = {}
    for r in read():
        if r['n'] not in best or best[r['n']]['k'] < r['k']:
            best[r['n']] = r
    return sorted(best.values(),key=lambda r:r['n'])


def bounds(records):
    # An anchored square of side m contains a point iff its two distances
    # from the chosen corner are both strictly less than m. The best attained
    # count then extends to every larger board by adding empty rows and columns.
    changes = {}
    for r in records:
        n,p = parse_rle(r['rle'])
        for corner in range(4):
            hist = defaultdict(int)
            for x,y in p:
                hist[max(n-x if corner&1 else x+1,n-y if corner&2 else y+1)] += 1
            total = 0
            for size in sorted(hist):
                total += hist[size]
                if size==n: continue
                if total>changes.get(size,(0,))[0]:
                    changes[size]=(total,n,corner)
        if r['k'] >= changes.get(n,(0,))[0]:
            changes[n]=(r['k'],n,0)
    result = []
    score = 0
    for size in sorted(changes):
        k,n,c = changes[size]
        if k > score or (k==score and n==size):
            result.append([size,k,n,c])
            score=k
    return result


def bound(n):
    return next((k for size,k,_,_ in reversed(bounds(latest())) if size<=n),0)


def symmetry(n,p):
    q=set(p)
    if all((n-1-y,x) in q for x,y in p): return 'rot4'
    if all((n-1-x,n-1-y) in q for x,y in p): return 'rot2'
    return 'none'


def check():
    for r in read():
        n,p = parse_rle(r['rle'])
        if n!=r['n'] or len(p)!=r['k'] or encode_rle(n,p)!=r['rle']:
            raise ValueError(f'Inconsistent record for {n}')
        if r['source'] and not r['source'].startswith('https://'):
            raise ValueError('Expected HTTPS')
        verify(n,p)


def build():
    records = latest()
    docs=Path('docs')
    directory=docs/'boards'
    directory.mkdir(parents=True,exist_ok=True)
    output=[]
    for r in records:
        n,p=parse_rle(r['rle'])
        if n!=r['n'] or len(p)!=r['k']: raise ValueError('Size or count mismatch')
        (directory/f'{n}.rle').write_text(r['rle'],encoding='ascii')
        output.append(dict({k:v for k,v in r.items() if k!='rle'},sym=symmetry(n,p)))
    lookup=bounds(records)
    print(f'{len(output)} source configurations, {len(lookup)} changes in the lower bound')
    (docs/'catalogue.json').write_text(json.dumps(dict(records=output,lookup=lookup),
                                     ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8')


if __name__=='__main__':
    {'check':check,'build':build}[sys.argv[1]]()

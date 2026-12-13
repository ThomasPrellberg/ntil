'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { existsSync } = require('node:fs');
const { resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const HJSW = require('../docs/hjsw.js');
require('../docs/rle.js');

test('largest admissible odd prime at boundaries and on padded grids', () => {
  for (const [n, p] of [[1, 0], [5, 0], [6, 3], [9, 3], [10, 5], [755, 373], [1e6, 499979]]) {
    assert.equal(HJSW.prime(n), p);
  }
  for (const p of [0, 1, 2, 4, 9, 25, 500009]) assert.throws(() => HJSW.points(p), RangeError);
});

test('generated points have the correct hyperbola residues, count and RLE order', () => {
  for (const p of [3, 5, 7, 179, 373, 2719]) {
    const points = HJSW.points(p);
    assert.equal(points.length, 3 * (p - 1));
    const multiplicities = new Uint8Array(p);
    for (const [x, y] of points) {
      assert.ok(0 <= x && x < 2 * p && 0 <= y && y < 2 * p);
      const a = (x - (p - 1) / 2 + p) % p;
      assert.equal(a * (y + 1) % p, 1);
      multiplicities[a]++;
    }
    assert.equal(multiplicities[0], 0);
    assert.ok(multiplicities.subarray(1).every(m => m === 3));
    const n = 2 * p + 1;
    assert.deepEqual(RLE.parse(RLE.encode(n, points)), {n, points});
  }
});

test('merging restores archived provenance on ties and respects the requested range', () => {
  const stored = [[1, 1, 1, 0], [7, 5, 9, 1], [8, 6, 15, 2, '15-20'],
                  [10, 12, 10, 0], [15, 19, 15, 0]];
  assert.deepEqual(HJSW.merge(stored, 14),
    [stored[0], [6, 6, 6, -1], stored[2], stored[3], [14, 18, 14, -1]]);
  assert.deepEqual(HJSW.merge(stored, 15).at(-1), stored[4]);
});

test('the challenge skips n = 1, treats equality as success and moves after a contribution', () => {
  const stored = [[1, 1, 1, 0], [2, 4, 2, 0], [3, 6, 3, 0]];
  assert.equal(HJSW.gap(stored, 4), null);
  assert.equal(HJSW.gap(stored, 10), 5);
  stored.push([5, 8, 5, 0]);
  assert.equal(HJSW.gap(stored, 10), 6);
});

const verifier = resolve(__dirname, '..', 'verify');
test('the exact verifier accepts small primes and larger padded examples',
  {skip: !existsSync(verifier)}, () => {
    let input = '', expected = '';
    for (const n of [6, 10, 14, 22, 26, 34, 38, 46, 358, 375, 705, 755, 5438]) {
      const points = HJSW.points(HJSW.prime(n));
      input += n + ' ' + points.length + '\n' + points.map(pt => pt.join(' ')).join('\n') + '\n';
      expected += 'OK ' + n + ' ' + points.length + '\n';
    }
    assert.equal(execFileSync(verifier, [], {input, encoding: 'utf8'}), expected);
  });

'use strict';
importScripts('limits.js?v=1', 'rle.js?v=3');
const maxPoints = 2 * NTILLimits.plotLimit;

function check(points, report) {
  const k = points.length;
  const x = Int32Array.from(points, p => p[0]);
  const y = Int32Array.from(points, p => p[1]);
  const bins = 4 * k;
  const heads = new Uint32Array(bins + 1);
  const stamp = new Uint32Array(bins + 1);
  const next = new Uint32Array(k);
  let last = performance.now();
  for (let i = 0; i + 2 < k; i++) {
    const a = x[i], b = y[i];
    for (let j = i + 1; j < k; j++) {
      const dx = x[j] - a, dy = y[j] - b;
      // RLE.parse gives row-major order, so dy >= 0 and a horizontal
      // vector points right. Equal directions have the same rational
      // (1 + dx/(|dx|+dy))/2. Its scaled numerator and denominator are
      // exact integers below 2^53. The quotient only selects a bucket.
      const bin = Math.floor(bins * (dx < 0 ? dy : 2 * dx + dy) / (2 * (Math.abs(dx) + dy)));
      const head = stamp[bin] === i + 1 ? heads[bin] : 0;
      for (let h = head; h !== 0; h = next[h]) {
        // Exact determinant, both products below 10^12.
        if (dx * (y[h] - b) === dy * (x[h] - a)) {
          const triple = [i, h, j].map(v => '(' + x[v] + ', ' + y[v] + ')');
          throw Error('Collinear points (zero-based): ' + triple.join(', ') + '.');
        }
      }
      next[j] = head;
      heads[bin] = j;
      stamp[bin] = i + 1;
    }
    if ((i & 15) === 0 && performance.now() - last > 100) {
      const left = k - i - 1;
      report(1 - left * (left - 1) / (k * (k - 1)));
      last = performance.now();
    }
  }
}

self.onmessage = ({data: {text, n: fallback}}) => {
  try {
    self.postMessage({progress: 0});
    const parts = RLE.splitBoards(text);
    const count = parts.length;
    // Enforce the shared budget before doing any quadratic geometry checks.
    let remaining = maxPoints;
    const boards = parts.map(part => {
      try {
        const board = RLE.parse(part, count === 1 ? fallback : undefined, remaining);
        remaining -= board.points.length;
        return board;
      } catch (err) {
        if (err instanceof RangeError) {
          throw Error('Submit at most ' + maxPoints.toLocaleString('en-GB') + ' points in total. For larger checks, use the offline C++ checker in tools/verify.cpp.');
        }
        return {error: err.message};
      }
    });
    const entries = boards.map(({n, points, error}, i) => {
      if (error) return {ok: false, error};
      const report = progress => self.postMessage({progress, index: i + 1, count});
      if (count > 1) report(0);
      try {
        check(points, report);
        const rle = RLE.encode(n, points);
        return {ok: true, n, k: points.length, rle};
      } catch (err) {
        return {ok: false, n, error: err.message};
      }
    });
    self.postMessage({progress: 1});
    if (count === 1 && entries[0].ok) entries[0].sym = RLE.symmetry(boards[0].n, boards[0].points);
    self.postMessage(count === 1 ? entries[0] : {ok: true, entries});
  } catch (err) {
    self.postMessage({ok: false, error: err.message});
  }
};

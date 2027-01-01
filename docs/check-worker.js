'use strict';
importScripts('limits.js?v=1', 'rle.js?v=2');
const maxPoints = 2 * NTILLimits.plotLimit;

function check(points) {
  const k = points.length;
  if (k > maxPoints) {
    throw Error('For more than ' + maxPoints.toLocaleString('en-GB') + ' points, use the offline C++ checker in tools/verify.cpp in the GitHub repository.');
  }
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
      self.postMessage({progress: 1 - left * (left - 1) / (k * (k - 1))});
      last = performance.now();
    }
  }
}

self.onmessage = ({data: {text, n: fallback}}) => {
  try {
    self.postMessage({progress: 0});
    const {n, points} = RLE.parse(text, fallback);
    check(points);
    const sym = RLE.symmetry(n, points);
    const rle = RLE.encode(n, points);
    self.postMessage({progress: 1});
    self.postMessage({ok: true, n, k: points.length, sym, rle});
  } catch (err) {
    self.postMessage({ok: false, error: err.message});
  }
};

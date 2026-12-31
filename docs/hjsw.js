// Hall, Jackson, Sudbery and Wild (1975), doi:10.1016/0097-3165(75)90043-6.
// For the twelve blocks used below see arXiv:2508.07632, Construction 2.7.
const HJSW = (() => {
  'use strict';
  const limit = 1_000_000;
  const primes = [];
  const composite = new Uint8Array(limit / 2 + 1);
  for (let p = 3; p < composite.length; p += 2) {
    if (composite[p]) continue;
    primes.push(p);
    for (let m = p * p; m < composite.length; m += 2 * p) composite[m] = 1;
  }

  function prime(n) {
    if (!Number.isInteger(n) || n < 0 || n > limit) throw RangeError('Invalid grid size');
    let lo = 0, hi = primes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (2 * primes[mid] <= n) lo = mid + 1;
      else hi = mid;
    }
    return primes[lo - 1] || 0;
  }

  function points(p, n = 2 * p) {
    if (!Number.isInteger(p) || p < 3 || p % 2 === 0 || p > limit / 2 || composite[p]) {
      throw RangeError('Expected an odd prime up to 500,000');
    }
    const h = (p - 1) / 2;
    const inverse = new Uint32Array(p);
    inverse[1] = 1;
    const result = new Array(3 * (p - 1));
    let top = 0, bottom = 3 * h;
    for (let y = 1; y < p; y++) {
      // xy = 1 mod p. Products are below p² and fit exactly in a JS number.
      if (y > 1) inverse[y] = p - Math.floor(p / y) * inverse[p % y] % p;
      const x = inverse[y];
      // Translate by (h, -1) to obtain zero-based coordinates. Each residue
      // class keeps three corners of a square of side p. The row with one
      // point keeps the outer column. Fill both halves in row-major order.
      const left = (x + h) % p, right = left + p;
      const outer = x <= h ? right : left;
      if (y <= h) {
        result[top++] = [left, y - 1];
        result[top++] = [right, y - 1];
        result[bottom++] = [outer, y + p - 1];
      } else {
        result[top++] = [outer, y - 1];
        result[bottom++] = [left, y + p - 1];
        result[bottom++] = [right, y + p - 1];
      }
    }
    return n < 2 * p ? result.filter(([x, y]) => x < n && y < n) : result;
  }

  // Count the top-left crops between consecutive prime boards without
  // generating either board. By Bertrand's postulate, depth < p. Each
  // removed row or column is therefore in the bottom or right half.
  function cropCounts(p, depth) {
    const h = (p - 1) / 2;
    const counts = new Int32Array(depth + 1);
    // Bottom-right points are lost twice, once per strip. Credit each back
    // at the first depth where both strips contain it. Row b+p has y=b+1.
    for (let t = 1; t < depth; t++) {
      // y = p-t; find its inverse using Euclid, not a table of length p.
      let u = p, v = p - t, a = 0, b = 1;
      while (v) {
        const q = Math.floor(u / v);
        [u, v] = [v, u - q * v];
        [a, b] = [b, a - q * b];
      }
      const x = (a + p) % p;
      if (p - t <= h && x > h) continue; // missing bottom-right corner
      const d = Math.max(t + 1, p - (x + h) % p);
      if (d <= depth) counts[d]++;
    }
    let k = 3 * (p - 1);
    counts[0] = k;
    for (let d = 1; d <= depth; d++) {
      const col = p - d, y = col + 1;
      k -= col > h ? 2 : col === h ? 0 : 1;
      k -= y === p ? 0 : y > h ? 2 : 1;
      k += counts[d];
      counts[d] = k;
    }
    return counts;
  }

  // A corner of -1 denotes a generated board. Its source side determines
  // whether to crop or pad. Keep stored provenance, then padding, on ties.
  function merge(lookup, maxN = limit) {
    if (!Number.isInteger(maxN) || maxN < 1 || maxN > limit) throw RangeError('Invalid grid size');
    const rows = [];
    let i = 0, j = 0, stored, padded, previous, crops;
    let next = 2 * primes[0];
    for (let n = 1; n <= maxN; n++) {
      if (lookup[i]?.[0] === n) stored = lookup[i++];
      if (n === next) {
        padded = [n, 3 * (primes[j] - 1), n, -1];
        j++;
        next = j < primes.length ? 2 * primes[j] : Infinity;
        crops = next <= limit ? cropCounts(primes[j], next - n - 1) : null;
      }
      let best = !stored || (padded && padded[1] > stored[1]) ? padded : stored;
      if (crops && n > padded[0] && crops[next - n] > best[1]) {
        const k = crops[next - n];
        if (previous?.[1] === k && previous[2] === next && previous[3] === -1) continue;
        best = [n, k, next, -1];
      }
      if (best && best !== previous) rows.push(best);
      previous = best;
    }
    return rows;
  }

  function gap(merged, maxN = limit) {
    // On a plateau of k points the first failure is at floor(2k/3) + 1.
    // The one-point grid is exceptional and excluded from the challenge.
    for (let i = 0; i < merged.length; i++) {
      const [start, k] = merged[i];
      const n = Math.max(2, start, Math.floor(2 * k / 3) + 1);
      if (n <= maxN && n < (merged[i + 1]?.[0] ?? Infinity)) return n;
    }
    return null;
  }

  return Object.freeze({ prime, points, cropCounts, merge, gap });
})();
if (typeof module !== 'undefined') module.exports = HJSW;

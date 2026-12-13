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

  function points(p) {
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
    return result;
  }

  // Sweep both sorted lists of changes. A corner of -1 denotes a generated
  // board. On ties keep the stored configuration and its full provenance.
  function merge(lookup, maxN = limit) {
    if (!Number.isInteger(maxN) || maxN < 1 || maxN > limit) throw RangeError('Invalid grid size');
    const rows = [];
    let i = 0, j = 0, stored, generated, previous;
    while (true) {
      const a = lookup[i]?.[0] ?? Infinity;
      const b = j < primes.length ? 2 * primes[j] : Infinity;
      const n = Math.min(a, b);
      if (n > maxN) break;
      if (a === n) stored = lookup[i++];
      if (b === n) generated = [n, 3 * (primes[j++] - 1), n, -1];
      const best = !stored || (generated && generated[1] > stored[1]) ? generated : stored;
      if (best !== previous) rows.push(best);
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

  return Object.freeze({ prime, points, merge, gap });
})();
if (typeof module !== 'undefined') module.exports = HJSW;

// The catalogue's README table is authoritative. Ignore links in its news feed.
const TaoBounds = (() => {
  'use strict';
  const link = /^\[98a?\]\((?:https:\/\/teorth\.github\.io\/optimizationproblems\/|\.\/)?constants\/98a\.html\)$/;
  const cells = line => line.slice(1, -1).split('|').map(cell => cell.trim());

  function check(ok) {
    if (!ok) throw Error('Unrecognised or inconsistent bounds for catalogue entry 98a');
  }

  // Compare as rationals so rounding cannot hide a small change or a crossed pair.
  const difference = (a, b) => a.n * b.d - b.n * a.d;

  function candidate(text, lower) {
    const star = /(?:\^\{\\?\*\}|\^?\\?\*)$/;
    const outside = star.test(text);
    if (outside) text = text.replace(star, '').trim();
    if (/^\$[^$]+\$$/.test(text)) text = text.slice(1, -1).trim();
    const inside = star.test(text);
    check(!inside || !outside);
    const sign = text.match(/^(>=?|<=?|≥|≤|\\[gl]eq?)/)?.[0] || '';
    if (sign) check(lower === /^(>|≥|\\g)/.test(sign));
    const label = text.slice(sign.length).replace(star, '').trim().replace(/^\\frac\{(\d+)\}\{(\d+)\}$/, '$1/$2');
    const match = label.match(/^(\d{1,64})(?:([./])(\d{1,64}))?$/);
    check(match);
    const [, whole, sep, digits] = match;
    const n = BigInt(sep === '.' ? whole + digits : whole);
    const d = sep === '.' ? 10n ** BigInt(digits.length) : BigInt(digits || '1');
    check(d > 0n && 3n * d <= 2n * n && n <= 2n * d);
    const value = sep === '/' ? Number(n) / Number(d) : Number(label);
    return { n, d, strict: sign === '<' || sign === '>', bound: { value, label, starred: outside || inside } };
  }

  // A provisional improvement is usually given in parentheses after a verified value.
  function best(text, lower) {
    if (/^\$[^$]*\([^$]*\)[^$]*\$$/.test(text)) text = text.slice(1, -1).trim();
    const pair = text.match(/^([^()]+)(?:\(([^()]+)\))?$/);
    check(pair);
    const first = candidate(pair[1].trim(), lower);
    if (!pair[2]) return first;
    const second = candidate(pair[2].trim(), lower);
    const delta = difference(second, first);
    if (delta === 0n) {
      const preferred = first.bound.starred ? second : first;
      return { ...preferred, strict: first.strict || second.strict };
    }
    return (delta > 0n) === lower ? second : first;
  }

  function parse(markdown) {
    const lines = markdown.split('\n').map(line => line.trim());
    const rows = lines.flatMap((line, i) => line.startsWith('|') && line.includes('constants/98a.html') ? [i] : []);
    check(rows.length === 1);
    const index = rows[0];
    let start = index;
    while (start && lines[start - 1].startsWith('|')) start--;
    check(index >= start + 2 && [start, start + 1, index].every(i => lines[i].endsWith('|')));
    const headings = cells(lines[start].toLowerCase());
    const divider = cells(lines[start + 1]);
    const row = cells(lines[index]);
    check(divider.length === headings.length && row.length === headings.length);
    check(divider.every(cell => /^:?-+:?$/.test(cell)));
    function column(name) {
      const i = headings.indexOf(name);
      check(i >= 0 && i === headings.lastIndexOf(name));
      return row[i];
    }
    check(link.test(column('number')));
    const lower = best(column('best lower bound'), true);
    const upper = best(column('best upper bound'), false);
    const gap = difference(upper, lower);
    check(gap > 0n || (gap === 0n && !lower.strict && !upper.strict));
    return { lower: lower.bound, upper: upper.bound };
  }

  const url = 'https://raw.githubusercontent.com/teorth/optimizationproblems/main/README.md';
  const fallbackAge = 24 * 60 * 60 * 1000;

  // Recheck stored data, including the agreement between labels and plot heights.
  function validate(data) {
    check(data && typeof data.checked === 'string' && Number.isFinite(Date.parse(data.checked)));
    const stamp = new Date(data.checked).toISOString();
    // Older snapshots and browser caches used only the UTC calendar date.
    check(data.checked === stamp || data.checked === stamp.slice(0, 10));
    const pair = ['lower', 'upper'].map((key, i) => {
      const { label, value, starred } = data[key];
      const parsed = candidate(label, i === 0);
      check(typeof starred === 'boolean' && parsed.bound.label === label && parsed.bound.value === value);
      return parsed;
    });
    check(difference(pair[0], pair[1]) <= 0n);
    return data;
  }

  // The site normally needs just its own small snapshot. If publishing stops,
  // read the public table directly and keep the last good result on failure.
  async function load(show, request = fetch, now = Date.now(), storage) {
    let saved;
    const key = 'ntil-98a';
    try {
      const res = await request('bounds.json', { cache: 'no-cache', signal: AbortSignal.timeout?.(10000) });
      if (res.ok) saved = validate(await res.json());
    } catch {}
    try {
      if (!storage) storage = window.localStorage;
      const raw = storage.getItem(key);
      const local = raw && validate(JSON.parse(raw));
      const localTime = local && Date.parse(local.checked);
      if (local && localTime <= now && (!saved || localTime > Date.parse(saved.checked))) saved = local;
    } catch {}
    if (saved) show(saved, false);
    if (saved && now - Date.parse(saved.checked) < fallbackAge) return;
    let fresh;
    try {
      const res = await request(url, { cache: 'no-cache', credentials: 'omit',
        referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(12000) });
      if (!res.ok) throw Error('Catalogue unavailable');
      fresh = { checked: new Date(now).toISOString(), ...parse(await res.text()) };
    } catch {
      show(saved, true);
      return;
    }
    try { storage?.setItem(key, JSON.stringify(fresh)); } catch {}
    show(fresh, false);
  }

  return Object.freeze({ parse, url, validate, load });
})();
if (typeof module !== 'undefined') module.exports = TaoBounds;

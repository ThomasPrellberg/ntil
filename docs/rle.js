/* Conway RLE for a square grid. Coordinates start at (0, 0) in the top left. */
globalThis.RLE = (() => {
  'use strict';
  const header = /^x\s*=\s*([0-9]{1,7})\s*,\s*y\s*=\s*([0-9]{1,7})(?:\s*,\s*rule\s*=\s*[a-z0-9/]+)?$/i;
  function size(n) {
    if (!Number.isInteger(n) || n < 1 || n > 1000000) {
      throw Error('Enter a square grid size from 1 to 1,000,000.');
    }
    return n;
  }

  // Split only on dimension lines, never on blank lines inside a pattern.
  // Headerless input remains available for a single board with a supplied n.
  function splitBoards(text) {
    const starts = [];
    for (const match of text.matchAll(/^[^\S\r\n]*x[^\S\r\n]*=/gim)) {
      starts.push(match.index);
      if (starts.length > 256) throw Error('Submit at most 256 boards at a time.');
    }
    if (starts.length < 2) return [text];
    if (text.slice(0, starts[0]).split(/[\r\n]+/).some(line => !/^\s*(?:#.*)?$/.test(line))) {
      throw Error('Only blank lines and # comments may precede the first board. Give each board its own x, y header.');
    }
    return starts.map((start, i) => text.slice(start, starts[i + 1]));
  }

  function parse(text, fallbackSize, pointBudget = Infinity) {
    if (typeof text !== 'string') throw Error('Paste a configuration in RLE format.');
    const lines = text.split(/[\r\n]+/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));
    if (!lines.length) throw Error('Paste a configuration in RLE format.');
    const h = header.exec(lines[0]);
    if (!h && (/^x/i.test(lines[0]) || !fallbackSize)) {
      throw Error('Use a header such as x = 100, y = 100 or specify the grid size.');
    }
    if (h && Number(h[1]) !== Number(h[2])) throw Error('The board must be square. Check x and y.');
    const n = size(h ? Number(h[1]) : Number(fallbackSize));
    const data = lines.slice(h ? 1 : 0).join('').replace(/\s/g, '').toLowerCase();
    if (!data.endsWith('!')) throw Error('End the RLE with !');
    const points = [];
    let x = 0, y = 0, i = 0;
    while (i < data.length - 1) {
      const start = i;
      while (data[i] >= '0' && data[i] <= '9') i++;
      if (data[start] === '0' || i - start > 7) throw Error('Use positive run lengths of at most seven digits.');
      const run = Number(data.slice(start, i) || 1);
      const cell = data[i++];
      if (cell === '$') {
        x = 0;
        y += run;
        if (y > n) throw Error('The RLE has more rows than the grid allows.');
      } else if (cell === 'b' || cell === 'o') {
        if (x + run > n || y >= n) throw Error('A run extends outside the grid in row ' + y + ' (zero-based).');
        if (cell === 'o') {
          if (run > 2) {
            throw Error('Collinear points (zero-based): (' + x + ', ' + y + '), (' +
              (x + 1) + ', ' + y + '), (' + (x + 2) + ', ' + y + ').');
          }
          if (points.length + run > 2 * n) throw Error('More than 2n points force three points in a row.');
          if (points.length + run > pointBudget) throw RangeError('The submission exceeds the total point limit.');
          for (let a = x; a < x + run; a++) points.push([a, y]);
        }
        x += run;
      } else {
        throw Error('Unexpected symbol at position ' + i + '. Use b, o, $, positive counts and a final !');
      }
    }
    if (!points.length) throw Error('The configuration contains no points.');
    return { n, points };
  }

  function encode(n, points) {
    size(n);
    if (!points.length) throw Error('The configuration contains no points.');
    const tokens = [];
    const push = (count, c) => { if (count) tokens.push((count > 1 ? String(count) : '') + c); };
    let x = 0, y = 0;
    for (const [a, b] of points.slice().sort((p, q) => p[1] - q[1] || p[0] - q[0])) {
      if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= n || b >= n) {
        throw Error('Point outside the grid.');
      }
      if (b !== y) {
        push(b - y, '$');
        x = 0;
        y = b;
      }
      if (a < x) throw Error('Duplicate point (' + a + ', ' + b + ').');
      push(a - x, 'b');
      if (a === x && tokens[tokens.length - 1] === 'o') tokens[tokens.length - 1] = '2o';
      else push(1, 'o');
      x = a + 1;
    }
    tokens.push('!');
    const lines = ['x = ' + n + ', y = ' + n];
    let line = '';
    for (const token of tokens) {
      if (line.length + token.length > 70) {
        lines.push(line);
        line = '';
      }
      line += token;
    }
    return lines.concat(line).join('\n') + '\n';
  }

  function symmetry(n, points) {
    const set = new Set(points.map(([x, y]) => y * n + x));
    if (points.every(([x, y]) => set.has(x * n + (n - 1 - y)))) return 'rot4';
    if (points.every(([x, y]) => set.has((n - 1 - y) * n + (n - 1 - x)))) return 'rot2';
    return 'none';
  }

  // GitHub issue text is limited; valid large configurations use a .txt
  // attachment in the same submission issue instead of requiring a maintainer.
  function submission(n, k, rle, credit, count = 1) {
    const preamble = credit ? 'Credit to: ' + credit + '\n\n' : '';
    const inline = preamble + '```rle\n' + rle + '```';
    if (new TextEncoder().encode(inline).length <= 65000) {
      return { body: inline, filename: null };
    }
    const filename = count > 1 ? 'ntil-bulk.rle.txt' : 'ntil-' + n + '-' + k + '.rle.txt';
    const description = count > 1 ? 'Bulk submission: ' + count + ' configurations.'
      : 'Configuration: ' + k + ' points on a ' + n + ' × ' + n + ' grid.';
    return {
      body: preamble + description + '\n\n' +
        'Attach the downloaded ' + filename + ' below before submitting.\n',
      filename
    };
  }

  return Object.freeze({ splitBoards, parse, encode, symmetry, submission });
})();

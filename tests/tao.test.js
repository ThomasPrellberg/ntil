'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { parse, load, validate, url } = require('../docs/tao.js');
const { update } = require('../tools/update-bounds.js');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const entry = '[98](https://teorth.github.io/optimizationproblems/constants/98a.html)';
const header = '| Number | Description | Best lower bound | Best upper bound |\n' +
               '| ------ | ----------- | ---------------- | ---------------- |';
const row = (lower, upper) => '| ' + entry + ' | Asymptotic lower density in the no-three-in-line problem | ' +
                              lower + ' | ' + upper + ' |';
const table = (lower, upper = '2') => header + '\n' + row(lower, upper);
const bound = (label, starred = false, value = Number(label)) => ({ value, label, starred });

test('main and proposed 98a rows, ignoring news links and neighbouring constants', () => {
  const current = table('3/2 (1.5630813*)') + '\n' + row('1.99', '2').replace('98a.html', '98b.html') +
                  '\n\n- ' + entry + ' improved to 1.999*';
  assert.deepEqual(parse(current), { lower: bound('1.5630813', true), upper: bound('2') });
  assert.deepEqual(parse(table('1.56400215')), { lower: bound('1.56400215'), upper: bound('2') });
});

test('columns follow their headers, including a revised upper bound', () => {
  const shifted = [
    '| Number | Note | Best upper bound | Description | Best lower bound |',
    '| :----- | ---- | ---------------: | ----------- | ---------------- |',
    '| [98a](constants/98a.html) | 1.777 | 2 ($<1.950$\\*) | Dudeney | 1.60 |'
  ].join('\r\n');
  assert.deepEqual(parse(shifted), { lower: bound('1.60'), upper: bound('1.950', true) });
});

test('asterisks follow the strongest candidates independently, including equal values', () => {
  assert.deepEqual(parse(table('$3/2$ ($>1.565^*$)', '2 (1.93*)')), {
    lower: bound('1.565', true), upper: bound('1.93', true)
  });
  assert.deepEqual(parse(table('$1.565 (1.5650\\*)$', '1.93* (1.930)')), {
    lower: bound('1.565'), upper: bound('1.930')
  });
  assert.deepEqual(parse(table('1.570 (1.56*)', '1.90 (1.91*)')), {
    lower: bound('1.570'), upper: bound('1.90')
  });
  assert.deepEqual(parse(table('$\\frac{3}{2}$', '$\\leq 2$')), {
    lower: bound('3/2', false, 1.5), upper: bound('2')
  });
});

test('missing, ambiguous, mislabelled or incomplete tables fail closed', () => {
  const source = table('1.57');
  for (const text of [
    '', entry, source.replace('98a.html', '98b.html'), source.replace('[98]', '[97]'),
    source.replace('Best lower bound', 'Estimate'), source.replace('Best upper', 'Best lower'),
    source.replace('------', 'title'), source.replace(' | 2 |', ' |'), source + '\n' + row('1.60', '2')
  ]) assert.throws(() => parse(text), /98a/);
});

test('reject unsupported syntax, implausible values, and contradictory bounds', () => {
  for (const lower of [
    '', '3/0', '1.49', '2.01', '1.55 (2.1*)', '1.57 approx.', '1.56**', '$1.57', '1.55 ()',
    '1.57 (pending)', '1.57 (1.58*) (1.59*)', '<1.58', '$>2$', '1.4999999999999999999', '1\\frac{5}{9}'
  ]) assert.throws(() => parse(table(lower)), /98a/);
  for (const upper of ['2.1', '1.57', '2 (1.57*)', '1.5999999999999999999', '$<1.60$', '>1.95']) {
    assert.throws(() => parse(table('1.6', upper)), /98a/);
  }
});

test('publication tracks asterisk-only and numerical changes, and never overwrites on error', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ntil-98a-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'bounds.json');
  const read = () => validate(JSON.parse(fs.readFileSync(file, 'utf8')));
  const run = (source, day) => update(file, source, new Date('2026-12-' + day + 'T16:27:00Z'));
  const old = table('3/2 (1.5630813*)');
  assert.equal(run(old, 13), true);
  assert.equal(run(old, 19), false);
  assert.equal(read().checked, '2026-12-13T16:27:00.000Z');
  assert.equal(update(file, old, new Date('2026-12-20T10:27:00Z')), false);
  assert.equal(run(old, 20), true);
  assert.equal(read().checked, '2026-12-20T16:27:00.000Z');
  assert.equal(run(table('1.5630813'), 21), true);
  assert.equal(read().lower.starred, false);
  assert.equal(run(table('1.56400215'), 22), true);
  assert.equal(run(table('1.56400215', '1.99*'), 23), true);
  assert.throws(() => run('Unexpected table', 24));
  assert.deepEqual(read(), { checked: '2026-12-23T16:27:00.000Z', lower: bound('1.56400215'), upper: bound('1.99', true) });
});

test('a fresh site snapshot needs no remote requests and has consistent labels', async () => {
  const snapshot = validate(require('../docs/bounds.json'));
  assert.throws(() => validate({ ...snapshot, lower: { ...snapshot.lower, value: 0 } }));
  const calls = [], shown = [];
  const request = async name => { calls.push(name); return {ok:true, json:async () => snapshot}; };
  await load((...args) => shown.push(args), request, Date.parse(snapshot.checked));
  assert.deepEqual(calls, ['bounds.json']);
  assert.deepEqual(shown, [[snapshot, false]]);
});

test('the fallback uses 24 elapsed hours for both sources and survives outages', async () => {
  const cached = { checked: '2026-12-13T22:27:00.000Z', ...parse(table('1.5630813*')) };
  const source = table('1.56400215');
  const updated = { checked: '2026-12-14T22:27:00.000Z', ...parse(source) };
  const cache = new Map();
  const storage = {getItem: k => cache.get(k), setItem: (k, v) => cache.set(k, v)};
  async function simulate(day, remote) {
    const shown = [];
    const request = async name => {
      if (name === 'bounds.json') return { ok:true, json:async () => cached };
      assert.equal(name, url);
      if (!remote) throw Error('offline');
      return { ok:true, text:async () => remote };
    };
    await load((...args) => shown.push(args), request, Date.parse(day), storage);
    return shown;
  }
  assert.deepEqual(await simulate('2026-12-14T22:26:59.999Z'), [[cached, false]]);
  assert.deepEqual(await simulate(updated.checked, 'invalid'), [[cached, false], [cached, true]]);
  assert.deepEqual(await simulate(updated.checked, source), [[cached, false], [updated, false]]);
  assert.deepEqual(await simulate('2026-12-15T22:26:59.999Z'), [[updated, false]]);
  assert.deepEqual(await simulate('2026-12-15T22:27:00Z'), [[updated, false], [updated, true]]);
});

test('a newer same-day publication wins and a future browser timestamp is ignored', async () => {
  const published = { checked: '2026-12-14T10:27:00.000Z', ...parse(table('1.56400215')) };
  const request = async () => ({ok:true, json:async () => published});
  for (const checked of ['2026-12-14', '2026-12-14T04:27:00.000Z', '2026-12-15T16:27:00.000Z']) {
    const stored = validate({ checked, ...parse(table('1.5630813*')) });
    const shown = [];
    await load((...args) => shown.push(args), request, Date.parse('2026-12-14T11:00:00Z'),
      { getItem: () => JSON.stringify(stored) });
    assert.deepEqual(shown, [[published, false]]);
  }
});

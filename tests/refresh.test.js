'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash, webcrypto } = require('node:crypto');
const { runInNewContext } = require('node:vm');
const read = file => readFileSync(__dirname + '/../docs/' + file, 'utf8');
require('../docs/rle.js');

// Only the parts of the DOM used for the table, details and updates.
function element() {
  return {
    children: [], dataset: {}, setAttribute() {}, insertAdjacentHTML() {}, getBoundingClientRect: () => ({ top: 60 }),
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    insertRow() { const row = element(); this.append(row); return row; },
    insertCell() { return this.insertRow(); },
    querySelector() { return this.children.find(row => row.className === 'active'); },
    getContext: () => ({ scale() {} })
  };
}

function release(last) {
  const records = JSON.parse(read('catalogue.json')).records
    .filter(r => [1, 78, 80].includes(r.n) && r.n <= last);
  const body = JSON.stringify({ records, lookup: records.map(r => [r.n, r.k, r.n, 0]) });
  const revision = createHash('sha256').update(body).digest('hex');
  const updates = [{ ...records.at(-1), type: 'grid', time: '2026-12-14T18:40:23Z' }];
  return { body, revision, updates };
}

test('an open grid follows a verified release from padding to a direct record', async () => {
  const old = release(78), next = release(80);
  let live = old, served = old, now = Date.now(), tick;
  const nodes = {}, el = id => nodes[id] ??= element();
  const requests = [];
  const app = {
    document: { getElementById: el, createElement: element, createTextNode: text => ({ textContent: text }),
      querySelectorAll: () => [], addEventListener() {} },
    location: { hash: '#n=80' }, ResizeObserver: class { observe() {} },
    Date: class extends Date { static now() { return now; } },
    setInterval(fn, ms) { if (ms === 60000) tick = fn; },
    createBoardViewer: () => () => {}, TaoBounds: { load() {} },
    HJSW: require('../docs/hjsw.js'), RLE, TextDecoder, AbortSignal, crypto: webcrypto,
    async fetch(url) {
      requests.push(url);
      if (url.startsWith('live.json?')) return Response.json({ revision: live.revision, updates: live.updates });
      if (url === 'catalogue.json?v=' + live.revision) return new Response(served.body);
      return new Response(read(url.split('?')[0]));
    }
  };
  app.window = app;
  app.addEventListener = () => {};
  // The first feed render follows the asynchronous digest check and board fetch.
  await new Promise((resolve, reject) => {
    const feed = el('updates');
    feed.replaceChildren = (...children) => { feed.children = children; resolve(); };
    app.console = { warn: reject, error: reject };
    runInNewContext(read('app.js'), app);
  });
  const minute = async () => { now += 61000; await tick(); };
  const row = () => el('rows').querySelector('.active').children.slice(1).map(cell => cell.textContent);
  assert.deepEqual(row(), ['156', '1.9500', 'Padded from 78']);
  assert.equal(RLE.parse(el('code').value).points.length, 156);
  await minute();
  assert.equal(requests.filter(u => u.startsWith('catalogue.json')).length, 1);

  live = next; // The update list is fresh but an edge still serves the previous catalogue.
  await minute();
  assert.equal(row()[0], '156');
  const latest = () => el('updates').children[0].children[0].children[1].textContent;
  assert.equal(latest(), 'Thomas Prellberg');

  served = next;
  await minute();
  assert.deepEqual(row(), ['160', '2.0000', 'Harrison Green']);
  assert.equal(el('credit').children[0].textContent, 'Harrison Green');
  assert.equal(latest(), 'Harrison Green');
  assert.equal(el('code').value, read('boards/80.rle'));
  assert.equal(app.location.hash, '#n=80');
  assert.ok(requests.includes('boards/80.rle?k=160&v=' + next.revision));
});

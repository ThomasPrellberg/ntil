'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash, webcrypto } = require('node:crypto');
const { runInNewContext } = require('node:vm');
const read = file => readFileSync(__dirname + '/../docs/' + file, 'utf8');
require('../docs/limits.js');
require('../docs/rle.js');

// Only the parts of the DOM used for the table, details, plot and updates.
function element() {
  return {
    children: [], dataset: {}, style: {}, setAttribute(name, value) { this[name] = String(value); },
    showModal() { this.open = true; },
    focus() {}, insertAdjacentHTML() {}, getBoundingClientRect: () => ({ top: 60 }),
    append(...nodes) { this.children.push(...nodes); },
    replaceChildren(...nodes) { this.children = nodes; },
    insertRow() { const row = element(); this.append(row); return row; },
    insertCell() { return this.insertRow(); },
    querySelector() { return this.children.find(row => row.className === 'active'); },
    getContext: () => ({ scale() {} })
  };
}

function release(last, sizes = [1, 78, 80]) {
  const records = JSON.parse(read('catalogue.json')).records
    .filter(r => sizes.includes(r.n) && r.n <= last);
  const body = JSON.stringify({ records, lookup: records.map(r => [r.n, r.k, r.n, 0]) });
  const revision = createHash('sha256').update(body).digest('hex');
  const updates = [{ ...records.at(-1), type: 'grid', time: '2026-12-14T18:40:23Z' }];
  return { body, revision, updates };
}

async function openGrid(initial, HJSW = require('../docs/hjsw.js')) {
  let live = initial, served = initial, now = Date.now(), tick;
  const nodes = {}, el = id => nodes[id] ??= element();
  const requests = [];
  const app = {
    document: { getElementById: el, createElement: element, createTextNode: text => ({ textContent: text }),
      querySelectorAll: () => [], addEventListener() {} },
    location: { hash: initial.hash || '#n=80' }, ResizeObserver: class { observe() {} },
    history: { replaceState(a, b, hash) { app.location.hash = hash; } },
    Date: class extends Date { static now() { return now; } },
    setInterval(fn, ms) { if (ms === 60000) tick = fn; },
    createBoardViewer: () => () => {}, TaoBounds: { load() {} },
    HJSW, RLE, NTILLimits, TextDecoder, AbortSignal, crypto: webcrypto,
    async fetch(url) {
      requests.push(url);
      if (url.startsWith('live.json?')) return Response.json({
        revision: live.revision, updates: live.updates, history: live.history
      });
      if (url === 'catalogue.json?v=' + live.revision) return new Response(served.body);
      return new Response(read(url.split('?')[0]));
    }
  };
  app.window = app;
  app.addEventListener = () => {};
  // The first feed render follows the asynchronous digest check and board fetch.
  await new Promise((resolve, reject) => {
    const feed = el('updates');
    feed.replaceChildren = (...children) => {
      feed.children = children;
      children.forEach((row, i) => Object.assign(row, { offsetTop: i * 60, offsetHeight: 60 }));
      resolve();
    };
    app.console = { warn: reject, error: reject };
    runInNewContext(read('app.js'), app);
  });
  const minute = async (feed = live, files = feed) => {
    live = feed; served = files; now += 61000; await tick();
  };
  return { app, el, minute, requests };
}

test('the public submission link opens the form on load and from a selected grid', async () => {
  const { app, el } = await openGrid({...release(80), hash:'#submit'});
  assert.equal(el('submitDlg').open,true);
  assert.equal(app.location.hash,'#n=100');
  el('submitDlg').open=false;
  app.location.hash='#submit';
  app.onhashchange();
  assert.equal(el('submitDlg').open,true);
});

test('the form submits only the strongest improvements in size order with a shared credit', async () => {
  const { app, el } = await openGrid(release(78));
  const board = (n, body) => {
    const rle = 'x = ' + n + ', y = ' + n + '\n' + body + '!\n';
    return {ok:true, n, k:RLE.parse(rle).points.length, rle};
  };
  const large = board(3, '2o$obo$b2o'), small = board(2, '2o$2o');
  let entries = [large, board(2, 'o'), small, small, board(4, '2o$2o'),
    {ok:false, error:'Incomplete RLE'}, board(1, 'o')];
  let runs = 0;
  app.Worker = class {
    postMessage(){ runs++; this.onmessage({data: {ok:true, entries}}); }
    terminate(){}
  };
  app.TextEncoder = TextEncoder; app.URL = URL;
  el('issue').removeAttribute = key => { delete el('issue')[key]; };
  el('verdict').classList = { toggle(){} };
  el('entry').value = entries.map(e => e.rle).join('\n');
  el('creditTo').value = 'Sample team';
  el('check').onclick();
  const params = () => new URL(el('issue').href).searchParams;
  assert.equal(params().get('title'), '[NTIL] bulk');
  assert.equal(params().get('body'), 'Credit to: Sample team\n\n```rle\n'+small.rle+'\n'+large.rle+'```');
  assert.match(el('verdict').textContent, /2 of 7 boards.*1 invalid/);
  const rows = el('bulkResults').children;
  assert.match(rows[1].textContent,/Fewer points than board 3/);
  assert.match(rows[3].textContent,/Tied with board 3/);
  assert.match(rows[4].textContent,/padding/);
  assert.match(rows[5].textContent,/Incomplete RLE/);
  assert.match(rows[6].textContent,/Matches the catalogue/);
  el('creditTo').value = 'New credit';
  el('creditTo').oninput();
  assert.match(params().get('body'), /^Credit to: New credit/);
  assert.equal(runs,1);
  entries = [small, small];
  el('check').onclick();
  assert.equal(params().get('title'), '[NTIL] n = 2');
  assert.equal(params().get('body'), 'Credit to: New credit\n\n```rle\n'+small.rle+'```');
  entries = [board(1,'o'), board(1,'o')];
  el('check').onclick();
  assert.equal(el('issue').href, undefined);
  assert.equal(el('send').hidden, true);
  assert.match(el('verdict').textContent, /No improvements/);
  el('entry').oninput();
  assert.equal(el('bulkReview').hidden, true);
});

test('an open grid follows a verified release from padding to a direct record', async () => {
  const old = release(78), next = release(80);
  const { app, el, minute, requests } = await openGrid(old);
  const row = () => el('rows').querySelector('.active').children.slice(1).map(cell => cell.textContent);
  assert.deepEqual(row(), ['156', '1.9500', 'Padded from 78']);
  assert.equal(el('rows').querySelector('.active').dataset.solved, undefined);
  assert.equal(RLE.parse(el('code').value).points.length, 156);
  await minute();
  assert.equal(requests.filter(u => u.startsWith('catalogue.json')).length, 1);

  await minute(next, old); // The feed is fresh but an edge still serves the previous catalogue.
  assert.equal(row()[0], '156');
  const latest = () => el('updates').children[0].children[0].children[1].textContent;
  assert.equal(latest(), 'Thomas Prellberg');

  await minute(next);
  assert.deepEqual(row(), ['160', '2.0000', 'Harrison Green']);
  assert.equal(el('rows').querySelector('.active').dataset.solved, 'true');
  assert.equal(el('updates').children[0].dataset.solved, 'true');
  assert.equal(el('credit').children[0].textContent, 'Harrison Green');
  assert.equal(latest(), 'Harrison Green');
  assert.equal(el('code').value, read('boards/80.rle'));
  assert.equal(app.location.hash, '#n=80');
  assert.ok(requests.includes('boards/80.rle?k=160&v=' + next.revision));
});

test('all sizes keeps derived rows visible when a neighbouring source grid is selected', async () => {
  const { app, el } = await openGrid(release(80));
  const sizes = () => el('rows').children.map(row => +row.dataset.n);
  const row = n => el('rows').children.find(r => +r.dataset.n === n);
  const showAll = checked => {
    el('showAll').checked = checked;
    el('showAll').onchange();
  };
  assert.deepEqual(sizes(), [1, 78, 80]);
  assert.equal(app.neighbour(-1), 78);
  assert.equal(el('forward').disabled, true);
  showAll(true);
  assert.equal(app.neighbour(-1), 79);
  assert.equal(app.neighbour(1), 81);
  assert.equal(el('forward').disabled, false);
  app.location.hash = '#n=79';
  await app.select(79);
  app.location.hash = '#n=80';
  await app.select(80);
  assert.deepEqual(row(79).children.slice(1).map(cell => cell.textContent),
    ['156', '1.9747', 'Padded from 78']);
  assert.equal(row(79).dataset.solved, undefined);
  assert.equal(row(80).dataset.solved, 'true');
  assert.equal(row(80).children[3].textContent, 'Harrison Green');
  el('metricDefect').checked = true;
  el('metricDefect').onchange();
  assert.equal(row(79).children[2].textContent, '2');
  assert.equal(row(80).children[2].textContent, '0');

  app.location.hash = '#n=81';
  await app.select(81);
  showAll(false);
  assert.deepEqual(sizes(), [1, 78, 80, 81]);
  assert.equal(row(81).className, 'active');
  assert.equal(row(81).children[3].textContent, 'Padded from 80');
  assert.equal(el('forward').disabled, true);
  assert.ok(!app.neighbour(1));
});

test('all sizes pages independently of the selected grid up to the lookup limit', async () => {
  // Use padding at the upper limit to avoid generating a million-point board.
  const { app, el, requests } = await openGrid(release(80), { merge: rows => rows, gap: () => null });
  const checkPage = first => {
    assert.deepEqual(el('rows').children.map(row => +row.dataset.n),
      Array.from({ length: 100 }, (_, i) => first + i));
    assert.equal(el('prevPage').disabled, first === 1);
    assert.equal(el('nextPage').disabled, first === 999901);
  };
  const before = requests.length;
  el('showAll').checked = true;
  el('showAll').onchange();
  checkPage(1);
  el('nextPage').onclick();
  checkPage(101);
  assert.equal(el('rows').querySelector('.active'), undefined);
  assert.equal(app.location.hash, '#n=80');
  assert.equal(el('code').value, read('boards/80.rle'));
  el('prevPage').onclick();
  checkPage(1);
  assert.equal(+el('rows').querySelector('.active').dataset.n, 80);
  assert.equal(requests.length, before);

  app.location.hash = '#n=1';
  await app.select(1);
  assert.ok(!app.neighbour(-1));
  assert.equal(el('back').disabled, true);
  app.location.hash = '#n=1000000';
  await app.select(1000000);
  checkPage(999901);
  assert.equal(+el('rows').querySelector('.active').dataset.n, 1000000);
  assert.equal(app.neighbour(-1), 999999);
  assert.ok(!app.neighbour(1));
  assert.equal(el('forward').disabled, true);
});

test('cropped HJSW provenance and coordinates reach the viewer and downloads', async () => {
  const { app, el } = await openGrid(release(80));
  app.location.hash = '#n=9025';
  await app.select(9025);
  const expected = app.HJSW.points(4513).filter(([x, y]) => x < 9025 && y < 9025);
  assert.equal(expected.length, 13534);
  assert.deepEqual(RLE.parse(el('code').value), { n: 9025, points: expected });
  assert.match(el('credit').children[2], /Top-left crop of 9,026/);
  assert.match(el('rows').querySelector('.active').children[3].textContent, /HJSW crop/);
  let csv;
  app.download = (_, text) => { csv = text; };
  el('csv').onclick();
  assert.match(csv, /^75,.*?,74,hjsw$/m);
  assert.match(csv, /^73,.*?,74,hjsw-crop$/m);
  assert.equal(csv.trimEnd().split('\n').length, 1 + NTILLimits.plotLimit);
  assert.ok(csv.endsWith('131072,196602,1.4999542236,131074,hjsw-crop\n'));
});

test('a live refresh shows the full history, with a fallback for three-entry feeds', async () => {
  const data = release(80);
  const history = [80, 78, 76, 74, 72].map(n => ({ ...data.updates[0], n, k: 2 * n }));
  const preview = { ...data, updates: history.slice(0, 3) };
  const { el, minute, requests } = await openGrid(preview);
  const links = () => el('updates').children.map(row => row.children[0].children[0].href);
  assert.deepEqual(links(), ['#n=80', '#n=78', '#n=76']);
  await minute({ ...preview, history });
  assert.deepEqual(links(), history.map(r => '#n=' + r.n));
  // The reader is ten pixels into the second entry when another arrives.
  el('updates').scrollTop = 70;
  const newer = [{ ...history[0], n: 82, k: 164 }, ...history];
  await minute({ ...data, updates: newer.slice(0, 3), history: newer });
  assert.equal(el('updates').scrollTop, 130);
  assert.equal(requests.filter(u => u.startsWith('catalogue.json')).length, 1);
});

function plotSpy(el) {
  const graph = el('graph');
  graph.clientWidth = 560;
  graph.clientHeight = 240;
  graph.getBoundingClientRect = () => ({ top: 0, left: 0 });
  const marker = {}, slopes = [];
  let prev;
  graph.getContext = () => ({
    scale() { slopes.length = 0; }, beginPath() { prev = null; }, fill() {}, fillText() {}, fillRect() {},
    moveTo(x, y) { prev = { x, y }; },
    lineTo(x, y) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      if (prev && prev.x !== x && prev.y !== y) slopes.push([prev.y, y]);
      prev = { x, y };
    },
    stroke() {}, closePath() {}, setLineDash() {}, arc(x, y) { Object.assign(marker, { x, y }); },
    measureText: text => ({ width: text.length * 7 }),
    createLinearGradient: () => ({ addColorStop() {} })
  });
  return { graph, marker, slopes };
}

test('the plot can end on a crop of a larger HJSW grid', async () => {
  const { app, el } = await openGrid(release(80));
  const { graph, marker } = plotSpy(el);
  assert.equal(el('rangeMax').value, '131,072');
  app.location.hash = '#n=131072';
  await app.select(131072);
  assert.equal(graph['aria-valuenow'], '131072');
  assert.equal(el('outsidePlot').hidden, true);
  assert.equal(el('k').textContent, '196,602');
  assert.equal(el('boardValue').textContent, '1.499954');
  assert.equal(el('rows').querySelector('.active').children[2].textContent, '1.499954');
  assert.ok(+app.metricText({ n: 131071, k: 196606 },4) < 1.5);
  assert.ok(+app.metricText({ n: 131072, k: 262143 },4) < 2);
  assert.match(el('credit').children[2], /65,537 .*Top-left crop of 131,074/);
  assert.equal(RLE.parse(el('code').value).points.length, 196602);
  assert.ok(marker.x + '131,072'.length * 7 / 2 < graph.clientWidth);
  el('metricDefect').checked = true;
  el('metricDefect').onchange();
  assert.equal(el('boardValue').textContent, '65,542');
  assert.ok(Number.isFinite(marker.y));
  app.location.hash = '#n=131073';
  await app.select(131073);
  assert.equal(el('outsidePlot').hidden, false);
  assert.match(el('outsidePlot').textContent, /131,072/);
});

test('defect defaults to log spacing above a separate zero row, independently of grid scale', async () => {
  const { app, el } = await openGrid(release(78));
  const { graph, marker, slopes } = plotSpy(el);
  app.applyRange(78, 82);
  el('metricDefect').checked = true;
  el('metricDefect').onchange();
  const position = async n => {
    app.location.hash = '#n=' + n;
    await app.select(n);
    return marker.y;
  };
  // Padding the 156 points on the solved 78 × 78 board gives defects 0, 2, 4, 6, 8.
  const zero = await position(78), two = await position(79), four = await position(80);
  const x = marker.x;
  const eight = await position(82);
  assert.equal(zero, graph.clientHeight - 27);
  assert.ok(zero > two && two > four && four > eight);
  assert.ok(Math.abs((two - four) - (four - eight)) < 1e-8);
  assert.ok(slopes.every(pair => Math.max(...pair) < zero));
  el('scaleLinear').onchange();
  assert.equal(await position(80), four);
  assert.notEqual(marker.x, x);
  const linearX = marker.x;
  el('defectLinear').checked = true;
  el('defectLinear').onchange();
  assert.equal(marker.x, linearX);
  assert.notEqual(marker.y, four);
  assert.equal(el('boardValue').textContent, '4');
  el('defectLinear').checked = false;
  el('defectLog').onchange();
  assert.equal(marker.y, four);
});

test('a wholly solved range needs no positive logarithmic ticks', async () => {
  const { app, el } = await openGrid(release(80, [1, 78, 79, 80]));
  const { graph, marker } = plotSpy(el);
  app.applyRange(78, 80);
  el('metricDefect').checked = true;
  el('metricDefect').onchange();
  assert.equal(marker.y, graph.clientHeight - 27);
  assert.equal(el('boardValue').textContent, '0');
  assert.equal(el('zeroCount').textContent, '3 sizes');
  assert.equal(app.logDefectAxis(0, 0, 200).ticks.length, 0);
});

test('log ticks stay positive and fit the visible defects on wide and narrow ranges', async () => {
  const { app } = await openGrid(release(80));
  for (const [lo, hi] of [[0,1], [0,16], [0,27789],[0,65542], [1500,26000], [23189,23191], [200,200]]) {
    const { floor, ceiling, ticks } = app.logDefectAxis(lo, hi, 210);
    assert.ok(floor > 0 && floor <= Math.max(1, lo) && ceiling >= hi && ceiling > floor);
    assert.ok(floor >= lo / 2);
    assert.ok(ticks.includes(floor) && ticks.includes(ceiling));
    assert.ok(ticks.every(t => Number.isInteger(t) && t >= floor && t <= ceiling));
  }
});

test('defect uses the current point count and survives a live improvement', async () => {
  const { app, el, minute, requests } = await openGrid(release(78));
  const { graph, marker } = plotSpy(el);
  const cell = () => el('rows').querySelector('.active').children[2].textContent;
  el('rangeMin').value = '78';
  el('rangeMax').value = '80';
  el('rangeForm').onsubmit({ preventDefault() {} });
  el('scaleLinear').onchange();
  const before = requests.length;
  el('metricDefect').checked = true;
  el('metricDefect').onchange();
  assert.equal(requests.length, before);
  assert.equal(el('columnMetric').textContent, 'Defect');
  assert.equal(el('boardMetric').textContent, 'Defect');
  assert.equal(el('boardValue').textContent, '4');
  assert.equal(cell(), '4');
  assert.equal(el('densityGuides').hidden, true);
  assert.match(graph['aria-valuetext'], /defect 4/);
  assert.equal(marker.y, 13); // Upper endpoint of a constant-k interval.
  graph.onpointermove({ clientX: marker.x, clientY: marker.y });
  assert.match(el('tip').innerHTML, /Defect 4 · Padded/);
  graph.onpointerleave();
  await minute(release(80));
  assert.equal(cell(), '0');
  assert.equal(el('boardValue').textContent, '0');
  assert.equal(marker.y, graph.clientHeight - 27);
  assert.match(graph['aria-valuetext'], /defect 0/);
  assert.equal(app.location.hash, '#n=80');
  assert.deepEqual([graph['aria-valuemin'],graph['aria-valuemax']], ['78','80']);
  el('metricDefect').checked = false;
  el('metricDensity').onchange();
  assert.equal(el('densityGuides').hidden, false);
  assert.equal(el('boardValue').textContent, '2.00000');
  assert.equal(cell(), '2.0000');
  assert.ok(Math.abs(marker.y - 13) < 1e-9);
});

test('defect ticks span all-solved grids, local differences and the full plot', async () => {
  const { app } = await openGrid(release(80));
  for (const [min,max] of [[0,0],[0,2],[23189,23191],[0,27789],[0,65542]]) {
    const {floor,ceiling,step} = app.verticalAxis(min,max,true);
    assert.ok(floor >= 0 && floor <= min && ceiling >= max && ceiling > floor);
    assert.ok(Number.isInteger(step) && step >= 1 && (ceiling-floor)/step <= 8);
    if (max-min <= 2) assert.equal(step,1);
  }
});

test('linear plot boundaries survive a new catalogue revision', async () => {
  const { el, minute } = await openGrid(release(78));
  const { graph, marker } = plotSpy(el);
  el('scaleLog').checked = true;
  el('rangeMin').value = '75';
  el('rangeMax').value = '200';
  el('rangeForm').onsubmit({ preventDefault() {} });
  const logX = marker.x;
  el('scaleLinear').checked = true;
  el('scaleLog').checked = false;
  el('scaleLinear').onchange();
  const linearX = marker.x;
  assert.ok(linearX < logX);
  const range = () => [graph['aria-valuemin'], graph['aria-valuemax'], graph['aria-valuenow']];
  assert.deepEqual(range(), ['75', '200', '80']);
  await minute(release(80));
  assert.deepEqual(range(), ['75', '200', '80']);
  assert.equal(marker.x, linearX);
  assert.equal(el('scaleLinear').checked, true);
  assert.equal(el('k').textContent, '160');
  el('resetRange').onclick();
  assert.deepEqual(range(), ['2', '131072', '80']);
  assert.equal(el('scaleLog').checked, true);
});

test('plot bounds must be increasing whole numbers from 1 through 131,072', async () => {
  const { el } = await openGrid(release(80));
  const apply = (min, max) => {
    el('rangeMin').value = min;
    el('rangeMax').value = max;
    el('rangeForm').onsubmit({ preventDefault() {} });
    return el('rangeError').hidden;
  };
  for (const [min, max] of [['0', '100'], ['70.5', '80'], ['80', '80'], ['90', '80'], ['2', '131,073']]) {
    assert.equal(apply(min, max), false);
  }
  assert.equal(apply('1', '64,000'), true);
  assert.equal(apply('1', '131,072'), true);
});

test('both endpoint labels fit on narrow and wide plots, including adjacent sizes', async () => {
  const { app } = await openGrid(release(80));
  const width = n => n.toLocaleString('en-GB').length * 7;
  for (const [min, max] of [[1, 2], [75, 200], [2, 64000], [813, 15000], [2, 131072], [131071, 131072]]) {
    for (const log of [true, false]) for (const span of [220, 650]) {
      const f = log ? Math.log : n => n;
      const x = n => span * (f(n) - f(min)) / (f(max) - f(min));
      const ticks = app.gridTicks(min, max, log, x, width);
      assert.equal(ticks[0], min);
      assert.equal(ticks.at(-1), max);
      if (max - min > 1) assert.ok(ticks.length > 2);
      for (let i = 1; i < ticks.length; i++) {
        const [a, b] = [ticks[i - 1], ticks[i]];
        assert.ok(Number.isInteger(b) && x(b) - x(a) >= (width(a) + width(b)) / 2 + 12);
      }
    }
  }
});

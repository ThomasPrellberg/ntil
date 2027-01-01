const test = require('node:test');
const assert = require('node:assert/strict');
require('../docs/rle.js');

test('small submissions retain the existing inline form and credit', () => {
  const rle='x = 2, y = 2\n2o$2o!\n';
  const s=RLE.submission(2,4,rle,'Example team');
  assert.equal(s.filename,null);
  assert.equal(s.body,'Credit to: Example team\n\n```rle\n'+rle+'```');
});
test('large submissions have a short issue body and deterministic .txt attachment', () => {
  const rle='x = 16000, y = 16000\n'+'bo$'.repeat(24000)+'!\n';
  const s=RLE.submission(16000,26727,rle,'Example team');
  assert.equal(s.filename,'ntil-16000-26727.rle.txt');
  assert.match(s.body,/^Credit to: Example team/);
  assert.match(s.body,/Attach the downloaded ntil-16000-26727.rle.txt/);
  assert.ok(new TextEncoder().encode(s.body).length<65000);
  assert.ok(!s.body.includes(rle));
});
test('threshold is based on UTF-8 bytes including the attribution', () => {
  const rle='a'.repeat(64960);
  assert.equal(RLE.submission(2,4,rle,'').filename,null);
  assert.ok(RLE.submission(2,4,rle,'王'.repeat(40)).filename);
});

test('browser checks up to 2n points at the plot limit and rejects larger uploads', () => {
  const { runInNewContext } = require('node:vm');
  const { readFileSync } = require('node:fs');
  const read = path => readFileSync(__dirname + '/../docs/' + path.split('?')[0], 'utf8');
  let result;
  const worker = { performance, self: { postMessage: msg => { result = msg; } },
    importScripts(...paths) { for (const path of paths) runInNewContext(read(path), worker); } };
  runInNewContext(read('check-worker.js'), worker);
  // Two points per row with an immediate vertical triple avoid a quadratic test.
  const rows = '2o$'.repeat(131071) + '2o';
  worker.self.onmessage({ data: { n: 131072, text: rows + '!' } });
  assert.match(result.error, /Collinear points/);
  worker.self.onmessage({ data: { n: 131073, text: rows + '$o!' } });
  assert.match(result.error, /262,144 points/);
});

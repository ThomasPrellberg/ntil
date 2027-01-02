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

function check(text, n) {
  const { runInNewContext } = require('node:vm');
  const { readFileSync } = require('node:fs');
  const read = path => readFileSync(__dirname + '/../docs/' + path.split('?')[0], 'utf8');
  let result;
  const worker = { performance, self: { postMessage: msg => { result = msg; } },
    importScripts(...paths) { for (const path of paths) runInNewContext(read(path), worker); } };
  runInNewContext(read('check-worker.js'), worker);
  worker.self.onmessage({ data: { n, text } });
  return result;
}

test('browser checks up to 2n points at the plot limit and rejects larger uploads', () => {
  // Two points per row with an immediate vertical triple avoid a quadratic test.
  const rows = '2o$'.repeat(131071) + '2o';
  assert.match(check(rows + '!', 131072).error, /Collinear points/);
  assert.match(check(rows + '$o!', 131073).error, /262,144 points/);
  assert.match(check('x=131072,y=131072\n'+rows+'!\nx=2,y=2\no!').error, /262,144 points/);
});

test('individual errors do not hide other boards or permit a missing header', () => {
  const first = 'x=2, y=2\n2o$2o!\n';
  const last = ' X = 3, Y = 3\n2o$\n\n# comment\nobo$b2o!\n';
  const result = check(('# sample\n'+first+'x=3,y=3\no$bo$2bo!\nx=5,y=5\no\n'+last).replaceAll('\n','\r\n'), 9);
  assert.equal(result.entries.length,4);
  assert.equal(result.entries[0].k,4);
  assert.match(result.entries[1].error,/Collinear points/);
  assert.match(result.entries[2].error,/End the RLE/);
  assert.equal(result.entries[3].n,3);
  assert.equal(result.entries[3].k,6);
  assert.match(check('o!\n'+first+last,1).error,/first board/);
  assert.equal(check('2o$2o!',2).k,4);
  assert.equal(check(first.repeat(256)).entries.length,256);
  assert.match(check(first.repeat(257)).error,/256 boards/);
});

test('a large batch has one attachment and one credit', () => {
  const text = 'x=8000,y=8000\n'+'bo$'.repeat(7000)+'!\n';
  const result = RLE.submission(8000,7000,text.repeat(4),'Example',4);
  assert.equal(result.filename,'ntil-bulk.rle.txt');
  assert.match(result.body,/^Credit to: Example\n\nBulk submission: 4 configurations\./);
  assert.ok(!result.body.includes(text));
});

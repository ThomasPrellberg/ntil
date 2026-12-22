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

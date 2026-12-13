// Fetch only the public catalogue. Never evaluate markup or read PR branches.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const { parse, url, validate } = require('../docs/tao.js');

function update(file, markdown, now = new Date(), manual = false) {
  const bounds = parse(markdown);
  const checked = now.toISOString().slice(0, 10);
  if (!manual && fs.existsSync(file)) {
    const { checked: last, ...old } = validate(JSON.parse(fs.readFileSync(file, 'utf8')));
    // Publish a new check date weekly even when the numbers haven't moved.
    if (isDeepStrictEqual(old, bounds) && Date.parse(checked) - Date.parse(last) < 7 * 86400000)
      return false;
  }
  const snapshot = validate({ checked, ...bounds });
  fs.writeFileSync(file + '.tmp', JSON.stringify(snapshot, null, 2) + '\n');
  fs.renameSync(file + '.tmp', file);
  return true;
}

if (require.main === module) {
  const file = path.join(__dirname, '../docs/bounds.json');
  const markdown = execFileSync('curl', ['-fsSL', '--max-time', '25', '--retry', '2', url],
    { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  const written = update(file, markdown, new Date(), process.env.GITHUB_EVENT_NAME === 'workflow_dispatch');
  console.log(written ? 'Refreshed entry 98a' : 'Entry 98a unchanged', fs.readFileSync(file, 'utf8'));
}

module.exports = { update };

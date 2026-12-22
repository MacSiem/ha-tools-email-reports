'use strict';
// The served bundle is minified (since 4.10.4). Checks that compare it with the sources read the readable
// form from the same build script; `scripts/build-bundle.mjs --check` proves the served file is built from them.
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ROOT = path.join(__dirname, '..', '..');
let cached = null;
const readableBundle = (cwd = ROOT) => {
  if (cwd === ROOT && cached) return cached;
  const text = execFileSync(process.execPath, ['scripts/build-bundle.mjs', '--readable'], { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (cwd === ROOT) cached = text;
  return text;
};
module.exports = { readableBundle };

'use strict';
// One release version everywhere it is shown or pinned.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
const VERSION = '4.10.3';

test(`release ${VERSION}: Log Email source, manifest, bundle, README and CHANGELOG agree`, () => {
  const log = read('ha-log-email.js'), bundle = read('ha-tools-email-reports.js');
  const manifest = JSON.parse(read('generated-sources.json'));
  assert.equal(manifest['ha-log-email.js'].version, VERSION);
  assert.ok(log.startsWith(`/* HA Tools split — ha-log-email v${VERSION} — single-tool standalone repo */\n`));
  assert.match(log, new RegExp(` \\* HA Log Email Card v${VERSION.replace(/\./g, '\\.')}\\n`));
  assert.match(log, new RegExp(`console\\.log\\('\\[ha-log-email\\] v${VERSION.replace(/\./g, '\\.')} registered'\\)`));
  assert.match(bundle, new RegExp(`^/\\* GENERATED FILE — DO NOT EDIT\\n \\* HA Tools Email Reports bundle v${VERSION.replace(/\./g, '\\.')}\\n`));
  assert.match(bundle, new RegExp(`%c v${VERSION.replace(/\./g, '\\.')} — Log Email \\+ Smart Reports`));
  assert.doesNotMatch(log + bundle.replace(/ha-smart-reports\.js[^\n]*/g, ''), /v4\.10\.[12]\b/);
  assert.match(read('README.md'), new RegExp(`\\| \`ha-log-email\` — Log Email \\| ${VERSION.replace(/\./g, '\\.')} \\|`));
  assert.match(read('README.md'), /\| `ha-smart-reports` — Smart Reports \| 4\.4\.2 \|/);
  const changelog = read('CHANGELOG.md');
  assert.ok(changelog.indexOf(`## ${VERSION} (Unreleased)`) > 0 && changelog.indexOf(`## ${VERSION} (Unreleased)`) < changelog.indexOf('## 4.10.2 (2026-12-07)'));
  assert.match(changelog.slice(0, changelog.indexOf('## 4.10.2')), /Smart Reports card 4\.4\.2/);
  assert.match(changelog.slice(0, changelog.indexOf('## 4.10.2')), /card layout 1\.0\.4/);
});

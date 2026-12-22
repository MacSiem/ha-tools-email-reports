'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { JSDOM } = require('jsdom');
const { readableBundle } = require('./helpers/readable-bundle.cjs');

const ROOT = path.resolve(__dirname, '..');
const VENDORED = path.join(ROOT, 'ha-smart-reports.js');
const BUNDLE = path.join(ROOT, 'ha-tools-email-reports.js');
const MANIFEST = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated-sources.json'), 'utf8'));
const CROSS_REPO_CANONICAL = process.env.CANONICAL_SMART_REPORTS_PATH || null;
const SOURCE_NAMES = ['ha-energy-email.js', 'ha-log-email.js', 'ha-smart-reports.js'];

function fixtureRepo() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'smart-reports-bundle-'));
  fs.mkdirSync(path.join(directory, 'scripts'));
  fs.mkdirSync(path.join(directory, 'shared'));
  for (const relative of [...SOURCE_NAMES, 'generated-sources.json', 'ha-tools-email-reports.js', 'scripts/build-bundle.mjs', 'shared/ha-tools-card-layout.js']) {
    fs.copyFileSync(path.join(ROOT, relative), path.join(directory, relative));
  }
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(directory, 'node_modules'));
  return directory;
}

function check(directory) {
  return spawnSync(process.execPath, ['scripts/build-bundle.mjs', '--check'], { cwd: directory, encoding: 'utf8' });
}

function occurrences(haystack, needle) {
  let count = 0;
  let offset = 0;
  while ((offset = haystack.indexOf(needle, offset)) !== -1) {
    count += 1;
    offset += needle.length;
  }
  return count;
}

function loadOrder(files) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'http://localhost/lovelace/demo',
  });
  const { window } = dom;
  Object.defineProperty(window.navigator, 'language', { configurable: true, value: 'en-US' });
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const banners = [];
  window.console.info = (...args) => banners.push(args.map(String).join(' '));
  for (const file of files) window.eval(fs.readFileSync(file, 'utf8'));
  const Card = window.customElements.get('ha-smart-reports');
  const card = window.document.createElement('ha-smart-reports');
  const editor = typeof Card.getConfigElement === 'function' ? Card.getConfigElement() : null;
  card._energyViewState = {
    status: 'not_configured',
    period: {
      key: '7d',
      start: '2026-08-23T22:00:00.000Z',
      end: '2026-08-30T12:00:00.000Z',
      time_zone: 'Europe/Warsaw',
    },
    source_mode: 'energy_dashboard',
    total: { value: null, unit: 'kWh', source_statistic_ids: [] },
    cost: { value: null, currency: null, method: 'unavailable', rate: null, source_statistic_ids: [], reason: 'not_configured' },
    devices: [], warnings: [],
  };
  const document = card._buildExportDocument(new Date('2026-08-30T12:00:00.000Z'));
  return {
    dom,
    className: Card.name,
    document,
    smartMetadataCount: (window.customCards || []).filter((entry) => entry.type === 'ha-smart-reports').length,
    hasEditor: Boolean(window.customElements.get('ha-smart-reports-editor')),
    hasEditorContract: Boolean(editor && editor.localName === 'ha-smart-reports-editor'),
    smartBannerCount: banners.filter((line) => line.includes('HA-SMART-REPORTS')).length,
  };
}

test('vendored Smart Reports matches its declared source digest and optional canonical path', () => {
  const vendored = fs.readFileSync(VENDORED);
  const digest = crypto.createHash('sha256').update(vendored).digest('hex');
  assert.equal(digest, MANIFEST['ha-smart-reports.js'].sha256);
  if (CROSS_REPO_CANONICAL) {
    assert.equal(fs.readFileSync(CROSS_REPO_CANONICAL, 'utf8'), vendored.toString('utf8'));
  }
});

// 4.10.4: Smart Reports 4.4.3 (byte copy of src/ha-smart-reports.js at the standalone commit 110ebea) and card layout 1.0.4.
test('manifest pins Smart Reports 4.4.3 and card layout 1.0.4 with their digests', () => {
  const digest = relative => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, relative))).digest('hex');
  assert.deepEqual(MANIFEST['ha-smart-reports.js'], { owner: 'MacSiem/ha-smart-reports', path: 'ha-smart-reports.js', version: '4.4.3', sha256: '432075caea69e3b6ebd157473757a42c274c846a123fc704475d5410f7683197', sourcePath: 'src/ha-smart-reports.js', sourceCommit: '110ebea8a2b3f19c59abc02679d7c6a3023d4a85' });
  assert.equal(digest('ha-smart-reports.js'), MANIFEST['ha-smart-reports.js'].sha256);
  assert.deepEqual(MANIFEST['ha-log-email.js'].sharedCardLayout, { path: 'shared/ha-tools-card-layout.js', version: '1.0.4', sha256: 'd20f816edec8c73720bcc5c4726f1997be417d1387d1d00f165248f4156010bd' });
  assert.equal(digest('shared/ha-tools-card-layout.js'), MANIFEST['ha-log-email.js'].sharedCardLayout.sha256);
  for (const name of ['ha-log-email.js', 'ha-smart-reports.js']) {
    const source = fs.readFileSync(path.join(ROOT, name), 'utf8');
    assert.equal(occurrences(source, '// Provenance: ha-tools-shared shared/ha-tools-card-layout.js 1.0.4 SHA256 d20f816edec8c73720bcc5c4726f1997be417d1387d1d00f165248f4156010bd\n// HA_CARD_LAYOUT_START\n'), 1, name);
  }
});

test('bundle contains each source exactly once and --check is clean', () => {
  const bundle = readableBundle();
  for (const name of ['ha-energy-email.js', 'ha-log-email.js', 'ha-smart-reports.js']) {
    // Each source is bundled without its own card layout copy; the bundle holds that module once.
    const source = fs.readFileSync(path.join(ROOT, name), 'utf8').trimEnd()
      .replace(/^\/\/ Provenance: ha-tools-shared shared\/ha-tools-card-layout\.js [^\n]*\n\/\/ HA_CARD_LAYOUT_START\n[\s\S]*?\n\/\/ HA_CARD_LAYOUT_END\n/m, '');
    assert.equal(occurrences(bundle, source), 1, name);
  }
  const layout = fs.readFileSync(path.join(ROOT, 'shared/ha-tools-card-layout.js'));
  const sha = crypto.createHash('sha256').update(layout).digest('hex');
  assert.equal(occurrences(bundle, '// HA_CARD_LAYOUT_START'), 1);
  assert.equal(occurrences(bundle, 'function createCardLayoutV1('), 1);
  assert.equal(occurrences(bundle, `// Provenance: ha-tools-shared shared/ha-tools-card-layout.js 1.0.4 SHA256 ${sha}\n// HA_CARD_LAYOUT_START\n${layout.toString('utf8').split('// Node tests use the canonical factory;')[0].trimEnd()}\n// HA_CARD_LAYOUT_END\n`), 1);
  assert.equal(sha, MANIFEST['ha-log-email.js'].sharedCardLayout.sha256);
  const result = spawnSync(process.execPath, ['scripts/build-bundle.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});

test('vendored then bundle and bundle then vendored produce identical Smart Reports behavior', () => {
  const first = loadOrder([VENDORED, BUNDLE]);
  const second = loadOrder([BUNDLE, VENDORED]);
  assert.deepEqual(JSON.parse(JSON.stringify(first.document)), JSON.parse(JSON.stringify(second.document)));
  assert.equal(first.document.schema_version, 2);
  first.dom.window.close(); second.dom.window.close();
});

test('version banner, customCards metadata and editor exist once per loaded runtime', () => {
  for (const files of [[VENDORED, BUNDLE], [BUNDLE, VENDORED]]) {
    const result = loadOrder(files);
    assert.equal(result.smartBannerCount, 1);
    assert.equal(result.smartMetadataCount, 1);
    assert.equal(result.hasEditor, true);
    assert.equal(result.hasEditorContract, true);
    result.dom.window.close();
  }
});

test('generated bundle passes shared behavior and rendered-theme contrast suites', () => {
  // A nested runner inherits child-v8 and skips files unless its runner context is removed.
  const env = { ...process.env, SMART_REPORTS_SOURCE_PATH: BUNDLE };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/smart-reports-fix-pass-2.test.cjs', 'tests/smart-reports-theme-contrast.test.cjs'], {
    cwd: ROOT,
    encoding: 'utf8',
    env,
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.doesNotMatch(result.stderr, /skipping running files/, 'shared behavior suite must execute');
  assert.match(result.stdout, /# tests 25(?:\r?\n|$)/, 'all fifteen behavior and ten contrast cases must run');
  for (const id of ['N-01', 'N-02', 'N-03', 'N-04', 'N-05']) assert.ok(result.stdout.includes(id), `${id} must run against the generated bundle`);
});

test('generated bundle counts triggers in HA calendar days including DST and excludes future timestamps', () => {
  const env = { ...process.env, SMART_REPORTS_SOURCE_PATH: BUNDLE };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap',
    '--test-name-pattern=Triggered today uses HA local midnight|Automations renders absent', 'tests/smart-reports-lifecycle.test.cjs'], {
    cwd: ROOT, encoding: 'utf8', env,
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.doesNotMatch(result.stderr, /skipping running files/);
  assert.match(result.stdout, /# pass 5(?:\r?\n|$)/);
  assert.match(result.stdout, /# fail 0(?:\r?\n|$)/);
  for (const name of ['Warsaw calendar boundary', 'Warsaw spring DST day', 'Warsaw autumn 25-hour day', 'Kathmandu fractional UTC offset', 'Automations renders absent']) {
    assert.ok(result.stdout.includes(name), `${name} must execute against the bundle`);
  }
});

test('F08 manifest owns all and only three sources with repository, path, version and digest', () => {
  assert.deepEqual(Object.keys(MANIFEST).sort(), SOURCE_NAMES.slice().sort());
  for (const name of SOURCE_NAMES) {
    const entry = MANIFEST[name];
    assert.equal(typeof entry.owner, 'string');
    assert.equal(entry.path, name);
    assert.match(entry.version, /^\d+\.\d+\.\d+$/);
    assert.match(entry.sha256, /^[a-f0-9]{64}$/);
  }
});

for (const name of SOURCE_NAMES) test(`F08 builder rejects tampered ${name} by digest`, () => {
  const directory = fixtureRepo();
  fs.appendFileSync(path.join(directory, name), '\n/* tampered */\n');
  const result = check(directory);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}\n${result.stderr}`, new RegExp(`digest mismatch.*${name}`, 'i'));
  fs.rmSync(directory, { recursive: true, force: true });
});

test('F08 builder rejects missing and extra manifest sources', () => {
  for (const mutation of ['missing', 'extra']) {
    const directory = fixtureRepo();
    const manifestPath = path.join(directory, 'generated-sources.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (mutation === 'missing') delete manifest['ha-log-email.js'];
    else manifest['unexpected.js'] = { owner: 'MacSiem/ha-tools-email-reports', path: 'unexpected.js', version: '1.0.0', sha256: '0'.repeat(64) };
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    const result = check(directory);
    assert.notEqual(result.status, 0, mutation);
    assert.match(`${result.stdout}\n${result.stderr}`, /manifest source set mismatch/i);
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('F08 generated header is deterministic provenance and two builds are byte-identical', () => {
  const directory = fixtureRepo();
  try {
    const fixtureBundle = path.join(directory, 'ha-tools-email-reports.js');
    const first = spawnSync(process.execPath, ['scripts/build-bundle.mjs'], { cwd: directory, encoding: 'utf8' });
    assert.equal(first.status, 0, first.stderr);
    const one = fs.readFileSync(fixtureBundle);
    const second = spawnSync(process.execPath, ['scripts/build-bundle.mjs'], { cwd: directory, encoding: 'utf8' });
    assert.equal(second.status, 0, second.stderr);
    const two = fs.readFileSync(fixtureBundle);
    assert.deepEqual(one, two);
    const header = two.toString('utf8').split('\n').slice(0, 8).join('\n');
    assert.match(header, /DO NOT EDIT/);
    for (const name of SOURCE_NAMES) {
      assert.match(header, new RegExp(name.replace('.', '\\.')));
      assert.match(header, new RegExp(MANIFEST[name].sha256));
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('F08 CI runs Python persistence tests as well as JavaScript tests', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/validate.yml'), 'utf8');
  assert.match(workflow, /python3\s+-m\s+unittest\s+discover/);
});


test('generated bundle handles missing Energy preferences without hiding Recorder failures', () => {
  const env = { ...process.env, SMART_REPORTS_SOURCE_PATH: BUNDLE };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/smart-reports-unconfigured-energy.test.cjs'], { cwd: ROOT, encoding: 'utf8', env });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.doesNotMatch(result.stderr, /skipping running files/);
  assert.match(result.stdout, /# tests 7(?:\r?\n|$)/);
  assert.match(result.stdout, /# fail 0(?:\r?\n|$)/);
});

for(const [label,files]of [['standalone',[VENDORED]],['bundle',[BUNDLE]],['bundle first',[BUNDLE,VENDORED]],['standalone first',[VENDORED,BUNDLE]]])test(`active ${label} Smart exposes calendar and independent Recorder entry`,()=>{
 const result=loadOrder(files);try{const w=result.dom.window,card=w.document.createElement('ha-smart-reports');w.document.body.append(card);assert.ok(card.shadowRoot.querySelector('[data-smart-analysis="calendar"]'),'winning custom element must implement the current calendar consumer');assert.ok(card.shadowRoot.querySelector('[data-smart-analysis="recorded"]'));assert.equal(card.shadowRoot.querySelector('#periodSelect').value,'7d');assert.equal(result.smartMetadataCount,1);}finally{result.dom.window.close();}
});

function sharedLayoutBlock() {
  const layout = fs.readFileSync(path.join(ROOT, 'shared/ha-tools-card-layout.js'));
  const sha = crypto.createHash('sha256').update(layout).digest('hex');
  return `// Provenance: ha-tools-shared shared/ha-tools-card-layout.js 1.0.4 SHA256 ${sha}\n// HA_CARD_LAYOUT_START\n${layout.toString('utf8').split('// Node tests use the canonical factory;')[0].trimEnd()}\n// HA_CARD_LAYOUT_END\n`;
}

function repin(directory, name, contents) {
  fs.writeFileSync(path.join(directory, name), contents);
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'generated-sources.json'), 'utf8'));
  manifest[name].sha256 = crypto.createHash('sha256').update(contents).digest('hex');
  fs.writeFileSync(path.join(directory, 'generated-sources.json'), JSON.stringify(manifest, null, 2) + '\n');
}

// Smart Reports 4.4.0+ carries its own marked copy; an older vendored file gets one injected
// here, so the dedupe step is proven for any Smart Reports file with the marked block.
function withInlineCopy(name) {
  const original = fs.readFileSync(path.join(ROOT, name), 'utf8');
  if (original.includes('// HA_CARD_LAYOUT_START')) return original;
  const at = original.indexOf('\n', original.indexOf('(function')) + 1;
  return original.slice(0, at) + sharedLayoutBlock() + original.slice(at);
}

for (const name of ['ha-log-email.js', 'ha-smart-reports.js']) test(`DB1 builder dedupes the inline card layout copy in ${name} and rejects one that differs`, () => {
  const directory = fixtureRepo();
  const target = path.join(directory, name);
  const original = withInlineCopy(name);
  assert.equal(occurrences(original, '// HA_CARD_LAYOUT_START'), 1, `${name} carries one inline copy`);
  repin(directory, name, original);
  const built = spawnSync(process.execPath, ['scripts/build-bundle.mjs'], { cwd: directory, encoding: 'utf8' });
  assert.equal(built.status, 0, built.stderr);
  const bundle = readableBundle(directory);
  assert.equal(occurrences(bundle, '// HA_CARD_LAYOUT_START'), 1);
  assert.equal(occurrences(bundle, sharedLayoutBlock()), 1);
  assert.equal(occurrences(bundle, original.trimEnd().replace(sharedLayoutBlock(), '')), 1);
  const tampered = original.replace('const MAX_QUICK_ACTIONS = 3;', 'const MAX_QUICK_ACTIONS = 4;');
  assert.notEqual(tampered, original);
  fs.writeFileSync(target, tampered);
  // The whole-file digest is checked before stripping, so a re-pinned digest is needed to reach the block check.
  assert.match(`${check(directory).stderr}`, new RegExp(`digest mismatch for ${name.replace('.', '\\.')}`));
  repin(directory, name, tampered);
  const result = check(directory);
  assert.notEqual(result.status, 0);
  assert.match(`${result.stdout}\n${result.stderr}`, new RegExp(`card layout copy in ${name.replace('.', '\\.')} does not match`));
  fs.rmSync(directory, { recursive: true, force: true });
});

test('DB1 builder rejects a shared layout module that is not the pinned hash', () => {
  const directory = fixtureRepo();
  fs.writeFileSync(path.join(directory, 'shared/ha-tools-card-layout.js'), fs.readFileSync(path.join(ROOT, 'shared/ha-tools-card-layout.js'), 'utf8') + '\n');
  const result = check(directory);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /card layout module hash [a-f0-9]{64} is not the pinned d20f816e/);
  fs.rmSync(directory, { recursive: true, force: true });
});

// 4.10.2: the HACS frontend check reads a generated bundle's version from its header. The
// vendored card layout (1.0.3 and later; 1.0.4 since 4.10.3) names its own version LAYOUT_VERSION, so the bundle carries no
// `const VERSION` literal for the layout module.
test('bundle header names the release and the vendored layout declares no VERSION constant', () => {
  const bundle = fs.readFileSync(BUNDLE, 'utf8');
  const release = MANIFEST['ha-log-email.js'].version;
  assert.equal(bundle.startsWith('/* GENERATED FILE'), true);
  assert.match(bundle, new RegExp(`^ \\* HA Tools Email Reports bundle v${release.replace(/\./g, '\\.')}$`, 'm'));
  const block = readableBundle().split('// HA_CARD_LAYOUT_START\n')[1].split('\n// HA_CARD_LAYOUT_END')[0];
  assert.equal([...block.matchAll(/const VERSION = ['"]\d+\.\d+\.\d+['"]/g)].length, 0);
  assert.match(block, /^  const LAYOUT_VERSION = '1\.0\.4';$/m);
});

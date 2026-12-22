import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceNames = ['ha-energy-email.js', 'ha-log-email.js', 'ha-smart-reports.js'];
const outputPath = path.join(root, 'ha-tools-email-reports.js');
const manifestPath = path.join(root, 'generated-sources.json');
// The served file is minified with this exact esbuild (a different version can emit different bytes),
// as in Smart Reports and Energy Optimizer. HACS downloads only this one file (content_in_root).
const ESBUILD_VERSION = '0.25.12';
const footer = `\nconsole.info('%c HA Tools — Email & Reports %c v4.10.4 — Log Email + Smart Reports (+ Energy Email compatibility)',
  'background:#3b82f6;color:#fff;font-weight:bold;padding:2px 6px;border-radius:4px 0 0 4px;',
  'background:#e0f2fe;color:#1e40af;font-weight:bold;padding:2px 6px;border-radius:0 4px 4px 0;');\n`;

function digest(contents) {
  return crypto.createHash('sha256').update(contents).digest('hex');
}

function loadSources() {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const actualNames = Object.keys(manifest).sort();
  const expectedNames = sourceNames.slice().sort();
  if (JSON.stringify(actualNames) !== JSON.stringify(expectedNames)) {
    throw new Error(`manifest source set mismatch: expected ${expectedNames.join(', ')}, got ${actualNames.join(', ')}`);
  }
  return sourceNames.map((name) => {
    const entry = manifest[name];
    if (!entry || entry.path !== name || typeof entry.owner !== 'string' || !entry.owner || typeof entry.version !== 'string' || !/^\d+\.\d+\.\d+$/u.test(entry.version) || !/^[a-f0-9]{64}$/u.test(entry.sha256 || '')) {
      throw new Error(`invalid manifest entry: ${name}`);
    }
    const contents = fs.readFileSync(path.join(root, entry.path), 'utf8');
    const actualDigest = digest(contents);
    if (actualDigest !== entry.sha256) throw new Error(`digest mismatch for ${name}: expected ${entry.sha256}, got ${actualDigest}`);
    return { name, entry, contents: contents.replace(/\s+$/u, '') };
  });
}

// DB1 card layout module (ha-tools-shared). Log Email and Smart Reports each carry an
// inline copy so they also work as standalone resources. The module exposes no global or
// registry (only the createCardLayoutV1 factory), so the bundle cannot reuse one card's
// copy from the other. Chosen approach: every source is first checked whole against its
// sha256 in generated-sources.json (loadSources), then its inline block is stripped,
// but only if it is byte-identical to the pinned module, and the bundle holds one copy
// at the top of a closure shared by all sources. The copy never becomes a window global
// and cannot clash with another bundle's copy (Energy Optimizer keeps its own).
const layoutPath = 'shared/ha-tools-card-layout.js';
const layoutMarker = '// HA_CARD_LAYOUT_START';
// ha-tools-shared 1.0.4 (e2128b9, branch module-1.0.4): the 9bb8e47 module plus the full name in the title of a
// cut-off button/tile name, a missing entity named with its editor field label and Compact's notice shown whole
// (SR-3, accepted in Smart Reports 4.4.2 b6f7a2f); pinned here until the shared release.
const pinnedLayoutSha256 = 'd20f816edec8c73720bcc5c4726f1997be417d1387d1d00f165248f4156010bd';

export function cardLayoutBlock() {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const raw = fs.readFileSync(path.join(root, layoutPath));
  const expected = manifest['ha-log-email.js']?.sharedCardLayout;
  const provenance = { path: layoutPath, version: '1.0.4', sha256: digest(raw) };
  if (provenance.sha256 !== pinnedLayoutSha256) throw new Error(`card layout module hash ${provenance.sha256} is not the pinned ${pinnedLayoutSha256}`);
  if (JSON.stringify(expected) !== JSON.stringify(provenance)) throw new Error('card layout provenance mismatch: run node scripts/sync-email-schedules.cjs --write');
  const inline = raw.toString('utf8').split('// Node tests use the canonical factory;')[0].trimEnd();
  return `// Provenance: ha-tools-shared shared/ha-tools-card-layout.js ${provenance.version} SHA256 ${provenance.sha256}\n${layoutMarker}\n${inline}\n// HA_CARD_LAYOUT_END\n`;
}

// The bundled form of a source: its card layout copy removed (it must be the exact shared block).
export function withoutCardLayout(name, contents, block) {
  const copies = contents.split(layoutMarker).length - 1;
  if (copies === 0) {
    if (name === 'ha-log-email.js') throw new Error('ha-log-email.js must carry the card layout block');
    return contents;
  }
  const at = contents.indexOf(block);
  if (copies !== 1 || at < 0) throw new Error(`card layout copy in ${name} does not match ${layoutPath}`);
  return contents.slice(0, at) + contents.slice(at + block.length);
}

// Shared helpers that no card in the bundle calls. The sources keep them, equal to shared/* and to the
// standalone Smart Reports; the served file leaves them out. A helper that gets a caller stops the build.
const UNUSED = { 'ha-log-email.js': ['createHaToolsMailPresentation'], 'ha-smart-reports.js': ['energyTariffProfileV3'] };
function withoutUnused(name, contents) {
  return (UNUSED[name] || []).reduce((text, helper) => {
    const start = text.indexOf(`\nfunction ${helper}(`), end = text.indexOf('\n}\n', start);
    if (start < 0 || end < 0 || text.split(new RegExp(`\\b${helper}\\b`, 'u')).length !== 2) throw new Error(`${helper} in ${name} is missing or used: update UNUSED in scripts/build-bundle.mjs`);
    return text.slice(0, start) + text.slice(end + 2);
  }, contents);
}

// The readable bundle: every source whole, except the shared card layout copy. `--readable` prints it.
export function buildReadable() {
  return assemble((name, contents) => contents);
}

function assemble(prepare) {
  const sources = loadSources();
  const block = cardLayoutBlock();
  const provenance = sources.map(({ name, entry }) => ` * ${name} — ${entry.owner}/${entry.path} v${entry.version} sha256:${entry.sha256}`).join('\n');
  const header = `/* GENERATED FILE — DO NOT EDIT\n * HA Tools Email Reports bundle v4.10.4\n${provenance}\n */\n`;
  const body = sources.map(({ name, contents }) => prepare(name, withoutCardLayout(name, contents, block))).join('\n');
  const bundle = `${header}(function() {\n${block}${body}\n})();\n${footer}`;
  if (bundle.split(layoutMarker).length !== 2 || bundle.split('function createCardLayoutV1(').length !== 2) throw new Error('the bundle must hold exactly one card layout block');
  if (bundle.split(`SHA256 ${pinnedLayoutSha256}\n${layoutMarker}\n`).length !== 2) throw new Error('the bundle card layout block must carry the pinned module hash');
  return bundle;
}

// The served file. Property names, strings, element names, CSS and events stay as written, and keepNames
// keeps function and class names, so errors in the browser console still name the failing function.
// The header (release version, source hashes) and the version line in the console stay readable.
export async function buildBundle() {
  const readable = assemble(withoutUnused);
  const { default: esbuild } = await import('esbuild');
  if (esbuild.version !== ESBUILD_VERSION) throw new Error(`esbuild ${esbuild.version} found, ${ESBUILD_VERSION} pinned: run npm ci`);
  const split = readable.indexOf('*/\n') + 3;
  const header = readable.slice(0, split).replace(' */\n', ` * Minified by scripts/build-bundle.mjs with esbuild ${ESBUILD_VERSION}; readable code: the files above.\n */\n`);
  const { code } = esbuild.transformSync(readable.slice(split, -footer.length), {
    loader: 'js', charset: 'utf8', legalComments: 'none',
    minifyWhitespace: true, minifySyntax: true, minifyIdentifiers: true, keepNames: true,
  });
  // The arrow function keeps esbuild's own helpers out of the page's scope.
  return `${header}(()=>{${code.trimEnd()}})();\n${footer}`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) try {
  const expected = process.argv.includes('--readable') ? buildReadable() : await buildBundle();
  if (process.argv.includes('--readable')) process.stdout.write(expected);
  else if (process.argv.includes('--check')) {
    const current = fs.readFileSync(outputPath, 'utf8');
    if (current !== expected) {
      console.error('bundle parity mismatch: run node scripts/build-bundle.mjs');
      process.exitCode = 1;
    } else {
      console.log('bundle parity: clean');
    }
  } else {
    fs.writeFileSync(outputPath, expected, 'utf8');
    console.log(`wrote ${path.relative(root, outputPath)}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

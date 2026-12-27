'use strict';
// 4.10.3 (V8): the Log Email card lost only style rules that match no element. Every
// render of a fixed matrix (administrator and household, English and Polish, light and
// dark, every tab, the full card and Compact, Tile and Button, with and without HA Tools
// Email entities) has the same markup before and after, and every removed selector matches
// nothing in any of them. Before = commit b11a63e (4.10.3 with the missing entity notice,
// before the removal). The negative test shows the proof catches a used rule.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { JSDOM } = require('jsdom');
const installDialogHarness = require('./helpers/native-dialog.cjs');
const { assertOnlyUnusedCssRemoved, cssRules } = require('./helpers/css-diff.cjs');

const ROOT = path.join(__dirname, '..');
const BEFORE_COMMIT = 'b11a63e';
// The only reviewed text change since b11a63e: Home Assistant's Polish menu name
// "Urządzenia oraz usługi" (was "Urządzenia i usługi"). It is applied to the before source
// once per known spot, so every other byte of markup must still match.
const MENU_RENAMES = [
  ['Urz\\u0105dzenia i us\\u0142ugi \\u2192 HA Tools Email', 'Urz\\u0105dzenia oraz us\\u0142ugi \\u2192 HA Tools Email'],
  ['dodaj w <a href="/config/integrations">Urządzenia i usługi</a>', 'dodaj w <a href="/config/integrations">Urządzenia oraz usługi</a>'],
];
// The 4.10.3 kit fixes (tests/helpers/kit-fixes-4103.cjs) are applied the same way.
// So are the SR-3 module and notice changes (the module's own wording and Compact notice).
const { KIT_FIXES, KIT_SOURCE_FIXES, SR3_SOURCE_FIXES } = require('./helpers/kit-fixes-4103.cjs');
// EMR-1: a narrow Button or Tile with a missing entity shows the short warning instead of the value
// (marker attribute plus one container rule; tests/v4103-log-missing-narrow.test.cjs).
const EMR1_FIXES = [
  ['@media (prefers-reduced-motion:reduce){.toast{transition:none}}`;', `@media (prefers-reduced-motion:reduce){.toast{transition:none}}
/* 4.10.3: below 240 px the layout drops the second part of the line; a missing entity then shows its short warning there
   instead of the value, so a narrow Button or Tile never reads "4 errors" next to an unexplained amber tint (as in Smart Reports). */
@container (max-width:239px){[data-log-missing] .hat-l .hat-l-line .hat-l-value{display:none}[data-log-missing] .hat-l[data-variant] .hat-l-line .hat-l-secondary{display:inline}[data-log-missing] .hat-l .hat-l-line .hat-l-secondary::before{content:none}}\`;`],
  ['    const html = LOG_LAYOUT_API.renderSummary(this._layout, summary, _esc);\n    if (html !== this._lastSmallHtml) {', "    host.toggleAttribute('data-log-missing', missing.length > 0);\n    const html = LOG_LAYOUT_API.renderSummary(this._layout, summary, _esc);\n    if (html !== this._lastSmallHtml) {"],
];
const before = [...MENU_RENAMES, ...KIT_FIXES, ...KIT_SOURCE_FIXES, ...SR3_SOURCE_FIXES, ...EMR1_FIXES].reduce((text, [from, to]) => {
  assert.equal(text.split(from).length, 2, `one ${from} in ${BEFORE_COMMIT}`);
  return text.replace(from, () => to);
}, execFileSync('git', ['show', `${BEFORE_COMMIT}:ha-log-email.js`], { cwd: ROOT, encoding: 'utf8' }));
// After = the released 4.10.3 card. 4.10.4 changes texts and behaviour; its own proofs are the golden renders in
// tests/log-card-layout-variants.test.cjs and tests/v4104-*.test.cjs.
const after = execFileSync('git', ['show', '32b1b7641369c9f4eb344aa855515c1fc05e495b:ha-log-email.js'], { cwd: ROOT, encoding: 'utf8' });
const FIXED = Date.parse('2026-12-16T10:30:00Z');
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };

function page(t, code) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/dashboard-test/logs' });
  t.after(() => dom.window.close());
  const { window } = dom;
  window.eval(`{const R=Date;class F extends R{constructor(...a){super(...(a.length?a:[${FIXED}]))}static now(){return ${FIXED}}};Date=F;}`);
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  window.console.log = () => {}; window.console.info = () => {}; window.console.debug = () => {}; window.console.warn = () => {};
  installDialogHarness(window);
  window.eval(code);
  return window;
}
function contract() {
  const entities = {}, states = {};
  const add = (id, key, state, extra = {}) => { entities[id] = { entity_id: id, platform: 'ha_tools_email', translation_key: key, ...extra }; states[id] = { entity_id: id, state, attributes: {} }; };
  add('sensor.ha_tools_email_errors_last_day', 'log_errors_24h', '3');
  add('sensor.ha_tools_email_warnings_last_day', 'log_warnings_24h', '2');
  add('binary_sensor.ha_tools_email_reports_problem', 'reports_problem', 'on');
  add('binary_sensor.ha_tools_email_smtp', 'smtp_configured', 'on');
  add('sensor.ha_tools_email_last_sent', 'last_sent', '2026-12-16T06:00:00+00:00');
  add('sensor.log_report_daily_errors', 'email_errors_24h', '1', { device_id: 'dev-log' });
  add('sensor.log_report_daily_next', 'email_next_report', '2026-12-17T06:00:00+00:00', { device_id: 'dev-log' });
  return { entities, states };
}
function makeHass({ admin, language, dark, withEntities }) {
  const now = FIXED / 1000;
  const logs = [
    { name: 'homeassistant.components.a', message: ['boom <b>'], level: 'ERROR', timestamp: now - 60, first_occurred: now - 600, count: 2, source: ['a.py', 1] },
    { name: 'custom_components.b', message: ['slow'], level: 'WARNING', timestamp: now - 3600, count: 1, source: ['b.py', 2] },
    { name: 'c', message: ['crit'], level: 'CRITICAL', timestamp: now - 7200, count: 1, source: ['c.py', 3] },
  ];
  const schedules = [{ id: 's1', kind: 'log_digest', name: 'Daily', enabled: true, recipients: ['a@example.com'], schedule: { frequency: 'daily', time: '07:00' } }];
  const connection = new EventTarget(); connection.connected = true;
  const { entities, states } = withEntities ? contract() : { entities: {}, states: { 'sensor.other': { entity_id: 'sensor.other', state: '1', attributes: {} } } };
  return { user: { id: admin ? 'admin-a' : 'member-b', is_admin: admin, name: 'User' }, language, locale: { language, time_format: '24', time_zone: 'server' },
    config: { time_zone: 'Europe/Warsaw' }, connected: true, connection, themes: { darkMode: dark }, selectedTheme: null, entities, states,
    services: { ha_tools_email: { send_now: {}, send: {}, test: {}, get_config: {}, preview: {} } },
    callWS: async m => m.type === 'system_log/list' ? logs : m.type === 'manifest/get' ? { domain: 'ha_tools_email', version: '2.5.0' } : m.type === 'ha_tools_email/list_schedules' ? { schedules } : [],
    callService: async () => ({}) };
}
const TABS = ['overview', 'errors', 'warnings', 'schedule', 'preview', 'send', 'history'];
async function renders(t, code) {
  const out = [];
  for (const admin of [true, false]) for (const language of ['en', 'pl']) for (const dark of [false, true]) for (const withEntities of [true, false]) {
    const window = page(t, code);
    const hass = makeHass({ admin, language, dark, withEntities });
    const key = `${admin ? 'admin' : 'household'} ${language} ${dark ? 'dark' : 'light'} entities=${withEntities}`;
    const card = window.document.createElement('ha-log-email');
    card.setConfig({ type: 'custom:ha-log-email', tap_entity: 'sensor.renamed_meter' });
    window.document.body.append(card); card.hass = hass; await settle();
    for (const tab of admin ? TABS : ['overview']) {
      card._activeTab = tab; card._render(); await settle();
      out.push([`${key} full ${tab}`, card.shadowRoot.innerHTML]);
    }
    for (const variant of ['compact', 'tile', 'button']) {
      const small = window.document.createElement('ha-log-email');
      small.setConfig({ type: 'custom:ha-log-email', variant });
      window.document.body.append(small); small.hass = hass; await settle();
      out.push([`${key} ${variant}`, small.shadowRoot.innerHTML]);
    }
  }
  return out;
}

test('4.10.3 removes only unused Log Email style rules, proven on every render of the matrix', async t => {
  const a = await renders(t, before), b = await renders(t, after);
  assert.equal(a.length, b.length);
  assert.ok(a.length >= 100, `matrix size ${a.length}`);
  const removed = new Map();
  let fullRenders = 0;
  for (let i = 0; i < a.length; i++) {
    assert.equal(b[i][0], a[i][0]);
    const result = assertOnlyUnusedCssRemoved(a[i][1], b[i][1], a[i][0]);
    if (/ full /.test(a[i][0])) {
      fullRenders++;
      if (result.removed.length) for (const r of result.removed) removed.set(`${r.at}|${r.selector}`, r);
    }
  }
  assert.ok(fullRenders >= 60, `full renders ${fullRenders}`);
  // Only the full administrator card carries the shared Bento sheet; the household notice
  // and small sizes are unchanged byte for byte.
  for (let i = 0; i < a.length; i++) if (!/^admin .* full /.test(a[i][0])) assert.equal(b[i][1], a[i][1], a[i][0]);
  const reviewed = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/v4103-log-removed-css.json'), 'utf8')).rules;
  if (process.env.WRITE_V4103_FIXTURE) fs.writeFileSync(path.join(__dirname, 'fixtures/v4103-log-removed-css.json'), JSON.stringify({ before: BEFORE_COMMIT, rules: [...removed.values()] }, null, 1) + '\n');
  else assert.deepEqual([...removed.values()], reviewed, 'reviewed removal set');
  // 15.8 kB of rules removed; EMR-1 / EMR-2 (narrow missing-entity line, unset-mail notice) added about 1.3 kB of code.
  assert.ok(after.length < before.length - 14000, `bytes ${before.length} -> ${after.length}`);
});

test('the proof fails when a removed rule is used or a kept rule changes (negative)', () => {
  const html = '<div class="tab-content"></div><div class="kept"></div>';
  assert.throws(() => assertOnlyUnusedCssRemoved(`<style>.tab-content{a:b}.kept{c:d}</style>${html}`, `<style>.kept{c:d}</style>${html}`, 'neg'), /removed rule is used: \.tab-content/);
  assert.throws(() => assertOnlyUnusedCssRemoved(`<style>.kept{c:d}</style>${html}`, `<style>.kept{c:e}</style>${html}`, 'neg'), /unchanged rule order and content/);
  assert.throws(() => assertOnlyUnusedCssRemoved(`<style>.kept{c:d}</style>${html}`, `<style>.kept{c:d}</style>${html}<i></i>`, 'neg'), /markup unchanged/);
  const ok = assertOnlyUnusedCssRemoved(`<style>.gone,.kept{c:d}@media (x){.gone{e:f}}</style>${html}`, `<style>.kept{c:d}</style>${html}`, 'pos');
  assert.deepEqual(ok.removed.map(r => r.selector), ['.gone', '.gone']);
  assert.equal(cssRules('@container c (width<1px){.x{a:b}}')[0].at, '@container c (width<1px)');
});

test('Log Email source and served bundle sizes (V8 report)', () => {
  const size = name => fs.statSync(path.join(ROOT, name)).size;
  // The statematrix display fixes (level words, plain schedule texts, Polish title and support link) add about 1.5 kB.
  // SR-3: the shared card layout 1.0.4 (e2128b9) adds about 1.6 kB (field labels, Compact notice).
  // d223ccd: 311462 B; a73f67d: 313775 B (+2313 B for access/status UI);
  // 6334e9d: 314342 B (+567 B for per-error dedup). 316000 leaves 1658 B headroom.
  // 4.10.4 adds narrow-screen and accessibility behavior (316546 B); retain the 1658 B headroom.
  assert.ok(size('ha-log-email.js') < 318204, `ha-log-email.js ${size('ha-log-email.js')}`);
  // 4.10.4: the served file is minified (4.10.3 served 958 956 B of readable source).
  assert.ok(size('ha-tools-email-reports.js') < 690000, `bundle ${size('ha-tools-email-reports.js')}`);
});

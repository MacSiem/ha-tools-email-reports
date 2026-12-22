'use strict';
// 4.10.3 SR-3 regression: a missing entity named on the Log Email card says which field of the
// card holds it with the visual editor's label ("entity for details", "hold action"), never the
// raw YAML key (tap_entity, hold_action.entity), in English and Polish, for administrators and
// household members, on every size, in the standalone file and in the bundle. Compact shows the
// whole notice on its own wrapping line (the shared card layout 1.0.4 notice), not in a summary
// line cut by an ellipsis. Fails on 353664b (raw keys, notice in the one-line summary).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const installDialogHarness = require('./helpers/native-dialog.cjs');

const ROOT = path.join(__dirname, '..');
const SOURCES = ['ha-log-email.js', 'ha-tools-email-reports.js'];
const RAW_KEYS = /tap_entity|tap_target|hold_action|double_tap_action|\.entity\b/;
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
function page(t, source) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/dashboard-test/logs' });
  t.after(() => dom.window.close());
  const { window } = dom;
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  window.console.log = () => {}; window.console.info = () => {}; window.console.debug = () => {};
  installDialogHarness(window);
  window.eval(fs.readFileSync(path.join(ROOT, source), 'utf8'));
  return window;
}
function makeHass({ admin, language }) {
  const connection = new EventTarget(); connection.connected = true;
  return { user: { id: admin ? 'admin-a' : 'member-b', is_admin: admin, name: 'User' }, language, locale: { language, time_format: '24', time_zone: 'server' },
    config: { time_zone: 'Europe/Warsaw' }, connected: true, connection, themes: { darkMode: false }, entities: {},
    states: { 'sensor.present': { entity_id: 'sensor.present', state: '1', attributes: {} } }, services: {},
    callWS: async message => message.type === 'system_log/list' ? [] : message.type === 'ha_tools_email/list_schedules' ? { schedules: [] } : [], callService: async () => ({}) };
}
const CONFIG = {
  tap_entity: 'sensor.old_meter',
  hold_action: { action: 'more-info', entity: 'light.gone' },
  double_tap_action: { action: 'more-info', entity: 'switch.gone' },
};
const LABELS = {
  en: ['sensor.old_meter (entity for details)', 'light.gone (hold action)', 'switch.gone (double tap action)'],
  pl: ['sensor.old_meter (encja do szczegółów)', 'light.gone (akcja przytrzymania)', 'switch.gone (akcja podwójnego dotknięcia)'],
};
const texts = root => {
  const open = root.querySelector('[data-hat-open]');
  return [root.textContent, open?.getAttribute('title') || '', open?.getAttribute('aria-label') || '',
    ...[...root.querySelectorAll('[title]')].map(node => node.getAttribute('title'))];
};

for (const source of SOURCES) for (const language of ['en', 'pl']) for (const admin of [true, false]) {
  const who = admin ? 'administrator' : 'household';
  test(`${source} ${language} ${who}: the missing-entity notice names fields by their editor labels on every size`, async t => {
    const window = page(t, source);
    for (const variant of ['full', 'compact', 'tile', 'button']) {
      const card = window.document.createElement('ha-log-email');
      card.setConfig({ type: 'custom:ha-log-email', ...(variant === 'full' ? {} : { variant }), ...CONFIG });
      window.document.body.append(card);
      card.hass = makeHass({ admin, language });
      await settle();
      const root = card.shadowRoot, all = texts(root).join('\n');
      const notice = variant === 'full' ? root.querySelector('[data-log-missing-entity]') : root.querySelector('[data-hat-open]');
      assert.ok(notice, `${variant}: notice`);
      const full = variant === 'full' ? notice.textContent : notice.getAttribute('title');
      for (const label of LABELS[language]) assert.ok(full.includes(label), `${variant}: ${label} in ${full}`);
      assert.doesNotMatch(all.split('\n').filter(line => /encj|entit/i.test(line)).join('\n'), RAW_KEYS, `${variant}: no raw YAML key`);
      if (variant === 'compact') {
        const line = root.querySelector('.hat-l-notice');
        assert.ok(line, 'compact: wrapping notice line');
        assert.ok(line.textContent.length > 100 && full.startsWith(line.textContent), 'compact: the whole notice is visible (the tooltip adds the log line after it)');
        for (const label of LABELS[language]) assert.ok(line.textContent.includes(label), `compact line: ${label}`);
        assert.equal(line.getAttribute('role'), 'status');
        assert.ok(!(root.querySelector('.hat-l-summary')?.textContent || '').includes(line.textContent), 'compact: not squeezed into the one-line summary');
        assert.match(root.innerHTML, /\.hat-l-notice\{[^}]*white-space:normal/, 'compact: the notice wraps');
      }
      card.remove();
    }
  });
}

test('both sources carry the shared card layout 1.0.4 that words the notice (ha-tools-shared e2128b9)', () => {
  for (const source of SOURCES) {
    const text = source === 'ha-tools-email-reports.js' ? require('./helpers/readable-bundle.cjs').readableBundle() : fs.readFileSync(path.join(ROOT, source), 'utf8');
    assert.equal(text.split('// Provenance: ha-tools-shared shared/ha-tools-card-layout.js 1.0.4 SHA256 d20f816edec8c73720bcc5c4726f1997be417d1387d1d00f165248f4156010bd\n').length, 2, source);
    assert.ok(!text.includes('const LOG_ENTITY_REF'), `${source}: no own copy of the entity reference finder`);
  }
});

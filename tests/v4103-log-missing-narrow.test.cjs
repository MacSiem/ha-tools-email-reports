'use strict';
// EMR-1: below 240 px the card layout drops the second part of the line of a Log Email Button or Tile.
// With a missing entity the amber warning must then say why: the short "Entity not found" replaces the
// value (as in Smart Reports) instead of leaving "4 errors" next to an unexplained tint.
// jsdom has no container queries: the test checks the marker attribute and the rule that uses it.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const installDialogHarness = require('./helpers/native-dialog.cjs');

const ROOT = path.join(__dirname, '..');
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
function makeHass(language, states) {
  const connection = new EventTarget(); connection.connected = true;
  return { user: { id: 'a', is_admin: true, name: 'A' }, language, locale: { language, time_format: '24', time_zone: 'server' }, config: { time_zone: 'Europe/Warsaw' },
    connected: true, connection, themes: { darkMode: false }, entities: {}, states, services: {},
    callWS: async m => m.type === 'system_log/list' ? [] : m.type === 'ha_tools_email/list_schedules' ? { schedules: [] } : [], callService: async () => ({}) };
}
const LIVE = { 'sensor.present': { entity_id: 'sensor.present', state: '1', attributes: {} } };
async function mount(window, config, hass) {
  const card = window.document.createElement('ha-log-email');
  card.setConfig({ type: 'custom:ha-log-email', ...config }); window.document.body.append(card); card.hass = hass; await settle();
  return card;
}

for (const source of ['ha-log-email.js', 'ha-tools-email-reports.js']) {
  for (const [language, short] of [['en', 'Entity not found'], ['pl', 'Nie znaleziono encji']]) {
    test(`${source}: narrow Button and Tile mark a missing entity and carry the short text (${language})`, async t => {
      const window = page(t, source);
      for (const variant of ['button', 'tile']) {
        const card = await mount(window, { variant, tap_target: 'more-info', tap_entity: 'sensor.old' }, makeHass(language, LIVE));
        const root = card.shadowRoot;
        assert.ok(root.querySelector('[data-log-small]').hasAttribute('data-log-missing'), variant);
        assert.equal(root.querySelector('.hat-l-secondary').textContent, short, variant);
        const css = [...root.querySelectorAll('style')].map(n => n.textContent).join('');
        assert.match(css, /@container \(max-width:239px\)\{\[data-log-missing\] \.hat-l \.hat-l-line \.hat-l-value\{display:none\}/);
        assert.match(css, /\[data-log-missing\] \.hat-l\[data-variant\] \.hat-l-line \.hat-l-secondary\{display:inline\}/);
      }
    });
  }
  test(`${source}: the marker goes away when the entity exists or none is configured`, async t => {
    const window = page(t, source);
    for (const config of [{ variant: 'tile' }, { variant: 'button', tap_target: 'more-info', tap_entity: 'sensor.present' }]) {
      const card = await mount(window, config, makeHass('en', LIVE));
      assert.equal(card.shadowRoot.querySelector('[data-log-small]').hasAttribute('data-log-missing'), false);
    }
    const card = await mount(window, { variant: 'tile', tap_target: 'more-info', tap_entity: 'sensor.old' }, makeHass('en', LIVE));
    card.hass = makeHass('en', { ...LIVE, 'sensor.old': { entity_id: 'sensor.old', state: '1', attributes: {} } }); await settle();
    assert.equal(card.shadowRoot.querySelector('[data-log-small]').hasAttribute('data-log-missing'), false, 'entity came back');
  });
}

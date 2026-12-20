'use strict';
// EMR-2: HA Tools Email is installed but its mail settings are not (smtp_configured is off). The full card
// must not call that "available" with working send buttons: it says the mail is not set up, links to the
// integration's Configure page and keeps Send test and the report buttons off. With mail set up nothing changes.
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
function makeHass(language, smtp) {
  const connection = new EventTarget(); connection.connected = true;
  const entities = { 'sensor.e': { entity_id: 'sensor.e', platform: 'ha_tools_email', translation_key: 'log_errors_24h' },
    'binary_sensor.s': { entity_id: 'binary_sensor.s', platform: 'ha_tools_email', translation_key: 'smtp_configured' } };
  const states = { 'sensor.e': { entity_id: 'sensor.e', state: '1', attributes: {} }, 'binary_sensor.s': { entity_id: 'binary_sensor.s', state: smtp, attributes: {} } };
  return { user: { id: 'a', is_admin: true, name: 'A' }, language, locale: { language, time_format: '24', time_zone: 'server' }, config: { time_zone: 'Europe/Warsaw' },
    connected: true, connection, themes: { darkMode: false }, entities, states, services: { ha_tools_email: { send: {}, test: {}, send_now: {} } },
    callWS: async m => m.type === 'system_log/list' ? [] : m.type === 'ha_tools_email/list_schedules' ? { schedules: [] } : [], callService: async () => ({}) };
}
for (const source of ['ha-log-email.js', 'ha-tools-email-reports.js']) {
  for (const [language, title] of [['en', 'Mail is not set up'], ['pl', 'Poczta nie jest skonfigurowana']]) {
    test(`${source}: mail not set up is named and send is off (${language})`, async t => {
      const window = page(t, source);
      const card = window.document.createElement('ha-log-email'); card.setConfig({ type: 'custom:ha-log-email' }); window.document.body.append(card); card.hass = makeHass(language, 'off'); await settle();
      const root = card.shadowRoot;
      assert.equal(card._mailUnset(), true);
      card._activeTab = 'send'; card._render(); await settle();
      assert.match(root.innerHTML, new RegExp(title));
      for (const c of ['daily', 'weekly', 'monthly']) assert.ok(root.querySelector(`#btn-send-${c}`).disabled, c);
      assert.ok(root.querySelector('#btn-smtp-test').disabled);
      assert.doesNotMatch(root.innerHTML, /HA Tools Email (available|dostępne)/);
    });
  }
  test(`${source}: mail set up keeps the buttons and the old wording`, async t => {
    const window = page(t, source);
    const card = window.document.createElement('ha-log-email'); card.setConfig({ type: 'custom:ha-log-email' }); window.document.body.append(card); card.hass = makeHass('en', 'on'); await settle();
    card._activeTab = 'send'; card._render(); await settle();
    assert.equal(card._mailUnset(), false);
    assert.ok(!card.shadowRoot.querySelector('#btn-send-daily').disabled);
    assert.match(card.shadowRoot.innerHTML, /Recipient from the HA Tools Email settings/);
  });
}

'use strict';
// 4.10.3 (V4): an entity named in the Log Email card's YAML (tap_entity, or the entity of a
// more-info tap, hold or double tap) that no longer exists is named on the card in English
// and Polish with what to do: administrators edit the card, household members ask an
// administrator. Full card (and the household notice card), Compact, Tile and Button, in the
// standalone file and in the bundle. Cards without such references are unchanged.
// Smart Reports 4.4.2 carries its own notice (tests in its repository; byte copy here).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const installDialogHarness = require('./helpers/native-dialog.cjs');

const ROOT = path.join(__dirname, '..');
const SOURCES = ['ha-log-email.js', 'ha-tools-email-reports.js'];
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
const LIVE = { 'sensor.present': { entity_id: 'sensor.present', state: '1', attributes: {} } };
function makeHass({ admin = true, language = 'en', states = LIVE } = {}) {
  const connection = new EventTarget(); connection.connected = true;
  return { user: { id: admin ? 'admin-a' : 'member-b', is_admin: admin, name: 'User' }, language, locale: { language, time_format: '24', time_zone: 'server' },
    config: { time_zone: 'Europe/Warsaw' }, connected: true, connection, themes: { darkMode: false }, entities: {}, states: { ...states }, services: {},
    callWS: async message => message.type === 'system_log/list' ? [] : message.type === 'ha_tools_email/list_schedules' ? { schedules: [] } : [], callService: async () => ({}) };
}
function mount(window, config, hass) {
  const card = window.document.createElement('ha-log-email');
  card.setConfig({ type: 'custom:ha-log-email', ...config });
  window.document.body.append(card);
  card.hass = hass;
  return card;
}
const note = root => [...root.children].find(node => node.hasAttribute('data-log-missing-entity'));
const EN_ADMIN = 'Entity not found: sensor.old_meter (entity for details). It may have been renamed or removed. Edit this card and choose an existing entity in the visual editor, or correct the entity id in YAML.';
const PL_HOUSE = 'Nie znaleziono encji: sensor.old_meter (encja do szczegółów). Mogła zostać przemianowana lub usunięta. Poproś administratora o aktualizację tej karty.';

for (const source of SOURCES) {
  test(`${source}: full card names the missing entity above the card (EN, administrator) and drops it when it is back`, async t => {
    const window = page(t, source), hass = makeHass();
    const card = mount(window, { tap_target: 'more-info', tap_entity: 'sensor.old_meter' }, hass);
    await settle();
    const n = note(card.shadowRoot);
    assert.ok(n, 'notice'); assert.equal(card.shadowRoot.firstChild, n); assert.equal(n.getAttribute('role'), 'status');
    assert.equal(n.textContent, EN_ADMIN);
    assert.ok(card.shadowRoot.querySelector('ha-card'), 'the card still renders');
    card._render(); assert.equal(note(card.shadowRoot)?.textContent, EN_ADMIN, 'kept across a redraw');
    card.hass = { ...hass, states: { ...hass.states, 'sensor.old_meter': { entity_id: 'sensor.old_meter', state: '1', attributes: {} } } };
    await settle();
    assert.equal(note(card.shadowRoot), undefined);
  });

  test(`${source}: household full card (read-only notice) says to ask an administrator (PL); several entities listed once`, async t => {
    const window = page(t, source);
    const card = mount(window, { tap_entity: 'sensor.old_meter' }, makeHass({ admin: false, language: 'pl' }));
    await settle();
    assert.equal(note(card.shadowRoot).textContent, PL_HOUSE);
    const other = mount(window, { tap_entity: 'sensor.a', hold_action: { action: 'more-info', entity: 'light.b' }, double_tap_action: { action: 'more-info', entity: 'sensor.a' } }, makeHass());
    await settle();
    assert.match(note(other.shadowRoot).textContent, /^Entities not found: sensor\.a \(entity for details\), light\.b \(hold action\)\. They may have been renamed or removed\. /);
  });

  test(`${source}: compact shows the whole notice as its wrapping notice line; button and tile warn briefly; all keep it in the tooltip`, async t => {
    const window = page(t, source);
    for (const variant of ['compact', 'tile', 'button']) {
      const card = mount(window, { variant, tap_target: 'more-info', tap_entity: 'sensor.old_meter' }, makeHass({ admin: false, language: 'pl' }));
      await settle();
      const root = card.shadowRoot, surface = root.querySelector('.hat-l');
      assert.equal(surface.dataset.state, 'warn', variant);
      assert.equal(note(root), undefined, `${variant}: no separate notice above a small card`);
      if (variant === 'compact') {
        // SR-3: the module's notice line wraps, so the whole text is visible, not cut by an ellipsis.
        const line = root.querySelector('.hat-l-notice');
        assert.equal(line.textContent, PL_HOUSE); assert.equal(line.getAttribute('role'), 'status');
        assert.notEqual(root.querySelector('.hat-l-summary')?.textContent, PL_HOUSE, 'the summary line keeps its own text');
      } else assert.equal(root.querySelector('.hat-l-secondary').textContent, 'Nie znaleziono encji');
      const open = root.querySelector('[data-hat-open]');
      assert.ok(open.getAttribute('title').startsWith(PL_HOUSE), variant);
      assert.ok(open.getAttribute('aria-label').includes(PL_HOUSE), variant);
      assert.ok(root.querySelector('.hat-l-value').textContent.length > 0, `${variant}: the value stays`);
    }
  });

  test(`${source}: existing entities, cards without references and a hass without states show no notice`, async t => {
    const window = page(t, source);
    for (const config of [{}, { tap_entity: 'sensor.present' }, { variant: 'compact' }, { variant: 'button', hold_action: { action: 'more-info', entity: 'sensor.present' } }]) {
      const card = mount(window, config, makeHass());
      await settle();
      assert.equal(note(card.shadowRoot), undefined, JSON.stringify(config));
      assert.notEqual(card.shadowRoot.querySelector('.hat-l')?.dataset.state, 'warn', JSON.stringify(config));
    }
    const card = mount(window, { tap_entity: 'sensor.x' }, makeHass({ states: {} }));
    await settle();
    assert.equal(note(card.shadowRoot), undefined, 'before HA sent states');
  });
}

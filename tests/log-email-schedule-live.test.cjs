'use strict';
// Ordinary Home Assistant state pushes must not rebuild the Schedule tab or read
// computed styles; schedule-relevant values still stay live.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
const HOUR = 3600000;

for (const file of ['ha-log-email.js', 'ha-tools-email-reports.js']) {
  async function fixture(t, rows) {
    const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
    t.after(() => dom.window.close());
    const { window } = dom;
    window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    window.console.info = () => {}; window.console.log = () => {};
    window.eval(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
    const hass = { user: { id: 'admin-a', is_admin: true }, connected: true, connection: { connected: true },
      locale: { language: 'en' }, config: { time_zone: 'Europe/Warsaw' }, themes: { darkMode: false },
      states: { 'automation.ha_tools_log_email_daily': { state: 'off', attributes: {} } },
      services: { ha_tools_email: { send: {}, test: {} } },
      callService: async () => ({}),
      callWS: async msg => {
        if (msg.type === 'manifest/get') return { domain: 'ha_tools_email', version: '2.3.0' };
        if (msg.type === 'system_log/list') return [];
        if (msg.type === 'ha_tools_email/list_schedules') return { schedules: rows };
        throw new Error('Unexpected read: ' + msg.type);
      } };
    const card = window.document.createElement('ha-log-email');
    card.setConfig({ show_support: false }); window.document.body.append(card); card.hass = hass;
    await settle();
    card.setActiveTab('schedule'); await settle();
    return { window, card, root: card.shadowRoot, hass };
  }
  const push = (hass, i, extra = {}) => ({ ...hass, states: { ...hass.states, [`sensor.unrelated_${i}`]: { state: String(i), attributes: {} }, ...extra } });

  test(`${file}: 50 unrelated hass pushes keep Schedule DOM nodes, drafts and focus`, async t => {
    const nextFire = new Date(Date.now() + 5 * HOUR).toISOString();
    const f = await fixture(t, [{ id: 'log-a', kind: 'log_digest', cadence: 'daily', time: '08:30', enabled: true,
      weekday: 0, recipients: [], next_fire: nextFire, effective_timezone: 'Europe/Warsaw' }]);
    f.root.querySelector('[data-schedule-edit]').click(); await settle();
    const time = f.root.getElementById('schedule-time');
    const zone = f.root.getElementById('schedule-timezone');
    const section = f.root.querySelector('.server-schedules');
    const nextNode = f.root.querySelector('[data-schedule-next-fire]');
    assert.ok(time && zone && section && nextNode);
    zone.value = 'Europe/Berl'; // typed, not yet committed
    zone.focus();
    let styleReads = 0;
    const nativeStyle = f.window.getComputedStyle.bind(f.window);
    f.window.getComputedStyle = (...args) => { styleReads++; return nativeStyle(...args); };
    let hass = f.hass;
    for (let i = 0; i < 50; i++) { hass = push(hass, i); f.card.hass = hass; }
    await settle();
    assert.equal(f.root.getElementById('schedule-time'), time, 'time input node kept');
    assert.equal(f.root.getElementById('schedule-timezone'), zone, 'timezone input node kept');
    assert.equal(f.root.querySelector('.server-schedules'), section, 'schedule section kept');
    assert.equal(f.root.querySelector('[data-schedule-next-fire]'), nextNode, 'next-fire node kept');
    assert.equal(zone.value, 'Europe/Berl', 'uncommitted draft kept');
    assert.equal(time.value, '08:30');
    assert.equal(f.root.activeElement, zone, 'focus kept');
    assert.equal(styleReads, 0, 'state-only pushes do not read computed styles');

    // Relative next-fire text is refreshed in place.
    const before = nextNode.textContent;
    const realNow = f.window.Date.now;
    f.window.Date.now = () => realNow() + 3 * HOUR;
    hass = push(hass, 99); f.card.hass = hass;
    f.window.Date.now = realNow;
    assert.equal(f.root.querySelector('[data-schedule-next-fire]'), nextNode);
    assert.notEqual(nextNode.textContent, before, 'relative next-fire text follows time');

    // A new themes object recomputes the theme.
    hass = { ...hass, themes: { darkMode: true } }; f.card.hass = hass;
    assert.ok(styleReads > 0, 'theme change reads styles');
  });

  test(`${file}: Schedule tab still shows legacy automation state changes`, async t => {
    const f = await fixture(t, []);
    const legacy = () => f.root.querySelector('.schedule-legacy').textContent;
    assert.match(legacy(), /Disabled/);
    let hass = f.hass;
    hass = push(hass, 1); f.card.hass = hass;
    assert.match(legacy(), /Disabled/);
    hass = push(hass, 2, { 'automation.ha_tools_log_email_daily': { state: 'on', attributes: {} } }); f.card.hass = hass;
    assert.match(legacy(), /Enabled/);
    assert.match(legacy(), /Duplicate reports are possible/);
    hass = push(hass, 3, { 'automation.ha_tools_log_email_weekly': { state: 'off', attributes: {} } }); f.card.hass = hass;
    assert.equal((legacy().match(/Disable legacy automation|Enable legacy automation/g) || []).length, 2, 'new weekly entity appears');
  });
}

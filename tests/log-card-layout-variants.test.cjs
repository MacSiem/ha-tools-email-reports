'use strict';
// DB1 card sizes for Log Email: grids, summary from HA Tools Email entities,
// household read-only, administrator fallback, Send now, editor, tabs, XSS,
// full-card dialog and S1 (one persistent notification per event).
// Synthetic hass only; no live HA, no SMTP, no real send.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { JSDOM } = require('jsdom');
const installDialogHarness = require('./helpers/native-dialog.cjs');

const ROOT = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(ROOT, name), 'utf8');
const SOURCES = ['ha-log-email.js', 'ha-tools-email-reports.js'];
const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setTimeout(r, 0)); };
const plain = value => JSON.parse(JSON.stringify(value));

function page(t, source = 'ha-log-email.js', code = null) {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/dashboard-test/logs' });
  t.after(() => dom.window.close());
  const { window } = dom;
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  window.console.log = () => {}; window.console.info = () => {}; window.console.debug = () => {};
  installDialogHarness(window);
  window.eval(code ?? read(source));
  return window;
}

// Contract entities (platform ha_tools_email, found by translation_key), plus the
// per-schedule next-report sensors of one log and one energy schedule.
function contractEntities({ errors = '3', warnings = '2', problem = 'off', smtp = 'on', lastSent = null, nextLog = null, nextEnergy = null } = {}) {
  const entities = {}, states = {};
  const add = (entity_id, translation_key, state, extra = {}) => {
    entities[entity_id] = { entity_id, platform: 'ha_tools_email', translation_key, ...extra };
    if (state !== undefined) states[entity_id] = { entity_id, state, attributes: {} };
  };
  add('sensor.ha_tools_email_errors_last_day', 'log_errors_24h', errors);
  add('sensor.ha_tools_email_warnings_last_day', 'log_warnings_24h', warnings);
  add('binary_sensor.ha_tools_email_reports_problem', 'reports_problem', problem);
  add('binary_sensor.ha_tools_email_smtp', 'smtp_configured', smtp);
  add('sensor.ha_tools_email_last_sent', 'last_sent', lastSent ?? 'unknown');
  add('sensor.log_report_daily_errors', 'email_errors_24h', '1', { device_id: 'dev-log' });
  add('sensor.log_report_daily_next', 'email_next_report', nextLog ?? 'unknown', { device_id: 'dev-log' });
  add('sensor.energy_report_daily_next', 'email_next_report', nextEnergy ?? 'unknown', { device_id: 'dev-energy' });
  entities['sensor.unrelated'] = { entity_id: 'sensor.unrelated', platform: 'other', translation_key: 'log_errors_24h' };
  states['sensor.unrelated'] = { entity_id: 'sensor.unrelated', state: '99', attributes: {} };
  return { entities, states };
}

function makeHass({ admin = true, language = 'en', entities = {}, states = {}, services = {}, logs = [], schedules = [] } = {}) {
  const calls = { ws: [], services: [] };
  const connection = new EventTarget(); connection.connected = true;
  const hass = {
    user: { id: admin ? 'admin-a' : 'member-b', is_admin: admin, name: 'User' }, language, locale: { language, time_format: '24', time_zone: 'server' },
    config: { time_zone: 'Europe/Warsaw' }, connected: true, connection, themes: { darkMode: false }, entities, states, services,
    callWS: async message => {
      calls.ws.push(plain(message));
      if (message.type === 'system_log/list') return logs;
      if (message.type === 'manifest/get') return { domain: 'ha_tools_email', version: '2.5.0' };
      if (message.type === 'ha_tools_email/list_schedules') return { schedules };
      return [];
    },
    callService: async (...args) => { calls.services.push(plain(args)); return {}; },
  };
  return { hass, calls };
}

function mount(window, config, hass) {
  const card = window.document.createElement('ha-log-email');
  card.setConfig(config);
  window.document.body.append(card);
  card.hass = hass;
  return card;
}
const small = card => card.shadowRoot.querySelector('.hat-l');
const text = node => node?.textContent.replace(/\s+/g, ' ').trim();

for (const source of SOURCES) {
  test(`${source}: no variant keeps the 4.9.7 grid, card size and compact behaviour`, t => {
    const window = page(t, source);
    const Card = window.customElements.get('ha-log-email');
    const card = new Card();
    card.setConfig({ type: 'custom:ha-log-email' });
    assert.deepEqual(plain(card.getGridOptions()), { columns: 12, min_rows: 3, min_columns: 6 });
    assert.equal(card.getCardSize(), 5);
    card.setConfig({ type: 'custom:ha-log-email', compact: true, show_errors: false, show_warnings: 'no' });
    assert.deepEqual(plain(card.getGridOptions()), { columns: 12, min_rows: 3, min_columns: 6 });
    assert.equal(card.getCardSize(), 5);
    assert.equal(card._isSmall(), false);
  });

  test(`${source}: button, tile, compact and full grids come from the layout module`, t => {
    const window = page(t, source);
    const card = new (window.customElements.get('ha-log-email'))();
    const grid = variant => { card.setConfig({ variant }); return [plain(card.getGridOptions()), card.getCardSize()]; };
    assert.deepEqual(grid('button'), [{ columns: 6, rows: 1, min_columns: 3, min_rows: 1, max_rows: 1 }, 1]);
    assert.deepEqual(grid('tile'), [{ columns: 6, rows: 1, min_columns: 3, min_rows: 1, max_rows: 2 }, 1]);
    assert.deepEqual(grid('compact'), [{ columns: 12, rows: 'auto', min_rows: 2, min_columns: 6 }, 3]);
    assert.deepEqual(grid('full'), [{ columns: 12, min_rows: 3, min_columns: 6 }, 5]);
    assert.throws(() => card.setConfig({ variant: 'huge' }), /variant/);
  });
}

// Golden render of 4.9.7 (cbadde8). CI checks out without history, so the baseline
// is stored as a fixture; regenerate with WRITE_LEGACY_GOLDEN=1 in a full clone.
const LEGACY_GOLDEN = path.join(ROOT, 'tests/fixtures/log-email-4.9.7-full.html');

test('legacy full card renders byte for byte like 4.9.7 without variant', async t => {
  const html = async code => {
    const window = page(t, null, code);
    const { hass } = makeHass({ logs: [] });
    const card = mount(window, { type: 'custom:ha-log-email', title: 'Logs <b>', show_errors: true, max_entries: 20 }, hass);
    await settle();
    return card.shadowRoot.innerHTML;
  };
  if (process.env.WRITE_LEGACY_GOLDEN === '1') {
    const previous = execFileSync('git', ['show', 'cbadde8:ha-log-email.js'], { cwd: ROOT, encoding: 'utf8' });
    fs.writeFileSync(LEGACY_GOLDEN, await html(previous));
  }
  assert.equal(await html(read('ha-log-email.js')), fs.readFileSync(LEGACY_GOLDEN, 'utf8'));
});

test('entity summary for a household member: value, secondary line, state and zero WS calls', async t => {
  const window = page(t);
  const next = new Date(Date.now() + 2 * 3600000).toISOString();
  const { entities, states } = contractEntities({ nextLog: next, nextEnergy: new Date(Date.now() + 600000).toISOString() });
  const { hass, calls } = makeHass({ admin: false, entities, states, services: { ha_tools_email: { send_now: {} } } });
  const card = mount(window, { variant: 'tile' }, hass);
  await settle();
  const root = small(card);
  assert.equal(root.dataset.state, 'error');
  assert.equal(text(root.querySelector('.hat-l-name')), 'Logs');
  assert.equal(text(root.querySelector('.hat-l-value')), '3 errors');
  const clock = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(next));
  assert.equal(text(root.querySelector('.hat-l-secondary')), `2 warnings · next report ${clock}`);
  assert.equal(root.querySelectorAll('[data-hat-action]').length, 0, 'no admin action for a household member');
  assert.deepEqual(calls.ws, []);
  assert.deepEqual(calls.services, []);
});

test('entity summary for an administrator uses entities only (no system_log read)', async t => {
  const window = page(t);
  const { entities, states } = contractEntities({ errors: '0', warnings: '4' });
  const { hass, calls } = makeHass({ entities, states });
  const card = mount(window, { variant: 'button' }, hass);
  await settle();
  assert.equal(small(card).dataset.state, 'warn');
  assert.equal(text(small(card).querySelector('.hat-l-value')), '0 errors');
  assert.deepEqual(calls.ws, []);
});

test('states: ok without problems, error on reports_problem, idle when counters are unknown', async t => {
  const window = page(t);
  const cases = [[{ errors: '0', warnings: '0' }, 'ok'], [{ errors: '0', warnings: '0', problem: 'on' }, 'error'], [{ errors: 'unknown', warnings: 'unknown' }, 'idle']];
  for (const [values, expected] of cases) {
    const { entities, states } = contractEntities(values);
    const card = mount(window, { variant: 'tile' }, makeHass({ admin: false, entities, states }).hass);
    await settle();
    assert.equal(small(card).dataset.state, expected, JSON.stringify(values));
  }
});

test('last_sent fills the secondary line when no log report is scheduled', async t => {
  const window = page(t);
  const sent = new Date(Date.now() - 3600000).toISOString();
  const { entities, states } = contractEntities({ errors: '1', warnings: '0', lastSent: sent });
  const card = mount(window, { variant: 'compact', show_name: true }, makeHass({ admin: false, entities, states }).hass);
  await settle();
  assert.match(text(card.shadowRoot.querySelector('.hat-l-summary')), /^0 warnings · sent \d{2}:\d{2}$/);
});

test('Polish summary wording', async t => {
  const window = page(t);
  const next = new Date(Date.now() + 3600000).toISOString();
  const { entities, states } = contractEntities({ errors: '3', warnings: '5', nextLog: next });
  const card = mount(window, { variant: 'tile' }, makeHass({ admin: false, language: 'pl', entities, states }).hass);
  await settle();
  assert.equal(text(small(card).querySelector('.hat-l-name')), 'Logi');
  assert.equal(text(small(card).querySelector('.hat-l-value')), '3 błędy');
  assert.match(text(small(card).querySelector('.hat-l-secondary')), /^5 ostrzeżeń · następny raport \d{2}:\d{2}$/);
});

test('household member without counter entities sees "No access · administrator only" and no WS call', async t => {
  for (const language of ['en', 'pl']) {
    const window = page(t);
    const { hass, calls } = makeHass({ admin: false, language });
    const card = mount(window, { variant: 'tile' }, hass);
    await settle();
    // The " · " separator is CSS (::before) between value and secondary text.
    assert.equal(text(small(card).querySelector('.hat-l-value')), language === 'pl' ? 'Brak dostępu' : 'No access');
    assert.equal(text(small(card).querySelector('.hat-l-secondary')), language === 'pl' ? 'tylko administrator' : 'administrator only');
    assert.deepEqual(calls.ws, []);
  }
});

test('administrator without counter entities falls back to today\'s system_log/list', async t => {
  const window = page(t);
  const now = Date.now() / 1000;
  const logs = [
    { name: 'a', message: ['boom'], level: 'ERROR', timestamp: now - 60, count: 2 },
    { name: 'b', message: ['bad'], level: 'CRITICAL', timestamp: now - 120, count: 1 },
    { name: 'c', message: ['old'], level: 'ERROR', timestamp: now - 3 * 86400, count: 1 },
    { name: 'd', message: ['careful'], level: 'WARNING', timestamp: now - 30, count: 1 },
  ];
  const { hass, calls } = makeHass({ logs });
  const card = mount(window, { variant: 'tile' }, hass);
  await settle();
  assert.deepEqual(calls.ws.map(c => c.type), ['system_log/list']);
  assert.equal(text(small(card).querySelector('.hat-l-value')), '2 errors');
  assert.equal(text(small(card).querySelector('.hat-l-secondary')), '1 warning');
  assert.equal(small(card).dataset.state, 'error');
  card.hass = { ...hass };
  await settle();
  assert.equal(calls.ws.length, 1, 'no polling and no repeated read from a small card');
});

test('Send now: administrator only, only with ha_tools_email.send_now, confirmed, never another service', async t => {
  const window = page(t);
  const { entities, states } = contractEntities();
  const schedules = [
    { id: 'log-daily', kind: 'log_digest', cadence: 'daily', time: '07:00', enabled: true, next_fire: null },
    { id: 'energy-1', kind: 'energy_report', cadence: 'daily', time: '08:00', enabled: true, next_fire: null },
  ];
  const member = makeHass({ admin: false, entities, states, services: { ha_tools_email: { send_now: {} } } });
  assert.equal(mount(window, { variant: 'compact' }, member.hass).shadowRoot.querySelectorAll('[data-hat-action]').length, 0);
  const old = makeHass({ entities, states, services: { ha_tools_email: { send: {} } } });
  assert.equal(mount(window, { variant: 'compact' }, old.hass).shadowRoot.querySelectorAll('[data-hat-action]').length, 0, 'no send_now service, no action');

  const admin = makeHass({ entities, states, schedules, services: { ha_tools_email: { send_now: {}, send: {} } } });
  const card = mount(window, { variant: 'compact' }, admin.hass);
  await settle();
  const action = card.shadowRoot.querySelector('[data-hat-action="send_now"]');
  assert.ok(action && !action.disabled);
  action.click();
  await settle();
  const dialog = card.shadowRoot.querySelector('dialog[data-send-confirm]');
  assert.ok(dialog?.open, 'confirmation is shown before sending');
  assert.deepEqual(admin.calls.services, []);
  assert.match(text(dialog), /Log report · daily · 07:00/);
  assert.doesNotMatch(text(dialog), /energy/i);
  dialog.querySelector('[data-confirm-cancel]').click();
  await settle();
  assert.equal(card.shadowRoot.querySelector('dialog[data-send-confirm]'), null);
  assert.deepEqual(admin.calls.services, []);

  card.shadowRoot.querySelector('[data-hat-action="send_now"]').click();
  await settle();
  card.shadowRoot.querySelector('dialog[data-send-confirm] [data-confirm-send]').click();
  await settle();
  assert.deepEqual(admin.calls.services, [['ha_tools_email', 'send_now', { schedule_id: 'log-daily' }]]);
  assert.match(text(card.shadowRoot.querySelector('.toast')), /Log report sent/);
  assert.ok(admin.calls.ws.every(c => ['manifest/get', 'ha_tools_email/list_schedules'].includes(c.type)), 'only the schedule list is read for the action');
});

test('Send now is disabled when smtp_configured is off and offers a choice between log schedules', async t => {
  const window = page(t);
  const off = contractEntities({ smtp: 'off' });
  const card = mount(window, { variant: 'compact' }, makeHass({ ...off, services: { ha_tools_email: { send_now: {} } } }).hass);
  await settle();
  assert.equal(card.shadowRoot.querySelector('[data-hat-action="send_now"]').disabled, true);

  const on = contractEntities();
  const schedules = [
    { id: 'log-daily', kind: 'log_digest', cadence: 'daily', time: '07:00', enabled: true },
    { id: 'log-weekly', kind: 'log_digest', cadence: 'weekly', time: '09:30', enabled: true, weekday: 0 },
  ];
  const admin = makeHass({ ...on, schedules, services: { ha_tools_email: { send_now: {} } } });
  const two = mount(window, { variant: 'compact' }, admin.hass);
  await settle();
  two.shadowRoot.querySelector('[data-hat-action="send_now"]').click();
  await settle();
  const radios = two.shadowRoot.querySelectorAll('input[name="log-send-schedule"]');
  assert.equal(radios.length, 2);
  radios[1].checked = true; radios[1].dispatchEvent(new window.Event('change', { bubbles: true }));
  two.shadowRoot.querySelector('[data-confirm-send]').click();
  await settle();
  assert.deepEqual(admin.calls.services, [['ha_tools_email', 'send_now', { schedule_id: 'log-weekly' }]]);
});

test('XSS: name, title and appearance values are escaped on every small size', async t => {
  const window = page(t);
  const { entities, states } = contractEntities();
  for (const variant of ['button', 'tile', 'compact']) {
    const card = mount(window, { variant, name: '<img src=x onerror=alert(1)>', title: '"><script>x</script>' }, makeHass({ admin: false, entities, states }).hass);
    await settle();
    assert.equal(card.shadowRoot.querySelector('img, script'), null, variant);
    assert.equal(text(small(card).querySelector('.hat-l-name')), '<img src=x onerror=alert(1)>');
  }
});

test('tap opens the full card in the module dialog; Esc closes it and hass is forwarded', async t => {
  const window = page(t);
  const { entities, states } = contractEntities();
  const { hass } = makeHass({ admin: false, entities, states });
  const card = mount(window, { variant: 'button', title: 'System logs', tabs: ['errors', 'warnings'] }, hass);
  await settle();
  card.shadowRoot.querySelector('[data-hat-open]').click();
  await settle();
  const dialog = window.document.querySelector('ha-tools-full-card-dialog-v1');
  assert.ok(dialog);
  assert.equal(dialog.shadowRoot.querySelector('#t').textContent, 'System logs');
  const inner = dialog.card;
  assert.equal(inner.localName, 'ha-log-email');
  assert.equal(inner._layout.variant, 'full');
  assert.deepEqual(plain(inner._layout.tabs), ['errors', 'warnings']);
  assert.match(text(inner.shadowRoot), /administrator/, 'the full card stays read-only for a household member');
  const next = { ...hass, states: { ...hass.states } };
  card.hass = next;
  assert.equal(inner._hass, next);
  dialog.shadowRoot.querySelector('dialog').dispatchEvent(new window.Event('cancel', { cancelable: true }));
  await settle();
  assert.equal(window.document.querySelector('ha-tools-full-card-dialog-v1'), null);
  card.shadowRoot.querySelector('[data-hat-open]').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
  await settle();
  assert.ok(window.document.querySelector('ha-tools-full-card-dialog-v1'), 'Enter opens it too');
});

test('tabs and default_tab limit the full card; invalid values throw, retired keys do not', async t => {
  const window = page(t);
  const { hass } = makeHass({ logs: [] });
  const card = mount(window, { tabs: ['errors', 'send'], default_tab: 'send', show_errors: false, show_warnings: false }, hass);
  await settle();
  assert.deepEqual([...card.shadowRoot.querySelectorAll('.tab-btn')].map(b => b.dataset.tab), ['errors', 'send']);
  assert.equal(card._activeTab, 'send');
  card.setActiveTab('history');
  assert.equal(card._activeTab, 'send', 'a hidden tab cannot be opened');
  card.setConfig({ show_header: false });
  await settle();
  assert.equal(card.shadowRoot.querySelector('.header'), null);
  assert.equal(card._activeTab, 'overview');
  assert.throws(() => card.setConfig({ tabs: ['errors'], default_tab: 'send' }), /default_tab/);
  assert.throws(() => card.setConfig({ tabs: ['nope'] }), /tabs/);
  assert.doesNotThrow(() => card.setConfig({ show_errors: 'yes', show_warnings: 0, email_recipient: '', compact: 'x' }));
});

test('getStubConfig has no e-mail address', t => {
  const window = page(t);
  const stub = window.customElements.get('ha-log-email').getStubConfig();
  assert.deepEqual(plain(stub), { type: 'custom:ha-log-email', title: 'Log Email Summary' });
  assert.doesNotMatch(JSON.stringify(stub), /@/);
});

test('editor: ha-form schema with size, title, recipient, tabs and appearance; minimal YAML', t => {
  const window = page(t);
  const editor = window.customElements.get('ha-log-email').getConfigElement();
  assert.equal(editor.localName, 'ha-log-email-editor');
  const events = [];
  window.document.body.addEventListener('config-changed', event => events.push(plain(event.detail.config)));
  const original = { type: 'custom:ha-log-email', title: 'Logs', email_recipient: 'ops@example.invalid', max_entries: 20, show_errors: false };
  editor.setConfig(original);
  editor.hass = { language: 'pl', locale: { language: 'pl' } };
  window.document.body.append(editor);
  const form = editor.shadowRoot.querySelector('ha-form');
  const names = []; const walk = list => list.forEach(item => item.schema ? walk(item.schema) : names.push(item.name)); walk(form.schema);
  for (const name of ['variant', 'title', 'email_recipient', 'tabs', 'default_tab', 'appearance', 'accent', 'show_header', 'show_support', 'tap_target']) assert.ok(names.includes(name), name);
  assert.equal(names.includes('show_help'), false);
  assert.equal(form.computeLabel({ name: 'email_recipient' }), 'Odbiorca e-mail (puste = ustawienie centralne)');
  assert.equal(form.computeLabel({ name: 'variant' }), 'Rozmiar karty');
  // Choosing a size, then clearing it, restores the original YAML exactly.
  const emit = value => form.dispatchEvent(new window.CustomEvent('value-changed', { detail: { value } }));
  emit({ ...form.data, variant: 'button' });
  assert.deepEqual(events.at(-1), { ...original, variant: 'button' });
  emit({ ...form.data, variant: undefined });
  assert.deepEqual(events.at(-1), original);
  emit({ ...form.data, tabs: ['errors', 'warnings'], default_tab: 'warnings', appearance: 'pill' });
  assert.deepEqual(events.at(-1), { ...original, tabs: ['errors', 'warnings'], default_tab: 'warnings', appearance: 'pill' });
});

test('editor: a chosen size keeps legacy compact so clearing the size restores it', t => {
  const window = page(t);
  const editor = window.customElements.get('ha-log-email').getConfigElement();
  const events = [];
  window.document.body.addEventListener('config-changed', event => events.push(plain(event.detail.config)));
  editor.setConfig({ type: 'custom:ha-log-email', compact: true });
  window.document.body.append(editor);
  const form = editor.shadowRoot.querySelector('ha-form');
  form.dispatchEvent(new window.CustomEvent('value-changed', { detail: { value: { ...form.data, variant: 'compact' } } }));
  assert.deepEqual(events.at(-1), { type: 'custom:ha-log-email', compact: true, variant: 'compact' });
  form.dispatchEvent(new window.CustomEvent('value-changed', { detail: { value: { ...form.data, variant: '' } } }));
  assert.deepEqual(events.at(-1), { type: 'custom:ha-log-email', compact: true });
});

test('S1: one persistent notification per new-error event across cards, renders and browser tabs', async t => {
  const now = Date.now() / 1000;
  const first = { name: 'zha', message: ['radio lost'], level: 'ERROR', timestamp: now - 30, first_occurred: now - 40 };
  const second = { name: 'mqtt', message: ['broker gone'], level: 'ERROR', timestamp: now - 5, first_occurred: now - 5 };
  const tab = async (logs, cards = 2) => {
    const window = page(t);
    const { hass, calls } = makeHass({ logs: [] });
    const list = [];
    for (let i = 0; i < cards; i++) list.push(mount(window, { type: 'custom:ha-log-email' }, hass));
    await settle();
    hass.callWS = async message => { calls.ws.push(message); return message.type === 'system_log/list' ? logs : []; };
    for (const card of list) { await card._pollForNewErrors(); card._render(); await card._pollForNewErrors(); }
    return calls.services.filter(call => call[0] === 'persistent_notification');
  };
  const one = await tab([first]);
  assert.equal(one.length, 1, 'two cards and repeated polls on one page create one notification');
  const other = await tab([first], 1);
  assert.equal(other[0][2].notification_id, one[0][2].notification_id, 'another browser tab reuses the id, so HA replaces it');
  assert.match(one[0][2].notification_id, /^ha_log_email_poll_[0-9a-f]{8}$/);
  const next = await tab([first, second], 1);
  assert.notEqual(next[0][2].notification_id, one[0][2].notification_id, 'a new error is a new event');
});

test('bundle: the layout module is not a window global and loading twice does not throw', t => {
  const window = page(t, 'ha-tools-email-reports.js');
  assert.equal(typeof window.createCardLayoutV1, 'undefined');
  assert.doesNotThrow(() => window.eval(read('ha-tools-email-reports.js')));
  assert.equal(window.customCards.filter(card => card.type === 'ha-log-email').length, 1);
});

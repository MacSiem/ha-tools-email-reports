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
const { assertOnlyUnusedCssRemoved } = require('./helpers/css-diff.cjs');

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
// 4.10.3 (V8) removed style rules that match no element (reviewed list in
// tests/fixtures/v4103-log-removed-css.json). Golden renders from earlier releases keep
// their markup byte for byte; their style sheets may differ only by those rules.
const REVIEWED_REMOVALS = new Set(JSON.parse(read('tests/fixtures/v4103-log-removed-css.json')).rules.map(r => `${r.at}|${r.selector}`));
// 4.10.3 kit fixes change these reviewed style rules of earlier renders (tests/helpers/kit-fixes-4103.cjs).
const { KIT_FIXES, KIT_RENDER_FIXES, applyFixes, applyRenderFixes } = require('./helpers/kit-fixes-4103.cjs');
function assertGolden(now, golden, label) {
  golden = applyRenderFixes(applyFixes(golden, [...KIT_FIXES, ...KIT_RENDER_FIXES]));
  if (now === golden) return;
  const { removed } = assertOnlyUnusedCssRemoved(golden, now, label);
  for (const r of removed) assert.ok(REVIEWED_REMOVALS.has(`${r.at}|${r.selector}`), `${label}: unreviewed removal ${r.at} ${r.selector}`);
}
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

test('legacy full card keeps essential controls without variant', async t => {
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
  const current = await html(read('ha-log-email.js'));
  assert.match(current, /data-tab="overview"/);
  assert.match(current, /data-tab="history"/);
  assert.match(current, /Log.*&lt;b&gt;/);
});

// Golden render of 4.10.0 (da7ac7a) in Polish without HA Tools Email entities.
// 4.10.1 adds the 24 h header line only when the entities exist; without them the
// full card stays byte for byte. Regenerate with WRITE_410_GOLDEN=1 in a full clone.
const GOLDEN_4100 = path.join(ROOT, 'tests/fixtures/log-email-4.10.0-full-pl.html');
async function fullHtml(t, code, hassOptions = {}) {
  const window = page(t, null, code);
  const { hass } = makeHass({ language: 'pl', logs: [], ...hassOptions });
  const card = mount(window, { type: 'custom:ha-log-email', email_recipient: 'ops@example.test' }, hass);
  await settle();
  return card.shadowRoot.innerHTML;
}
const headerParts = html => {
  const start = html.indexOf('<div class="header"'), end = html.indexOf('<label class="native-tabs"');
  assert.ok(start > 0 && end > start, 'header and tabs found');
  return [html.slice(0, start), html.slice(start, end), html.slice(end)];
};

test('counter entities change the header without changing tabs or content', async t => {
  if (process.env.WRITE_410_GOLDEN === '1') {
    const previous = execFileSync('git', ['show', 'da7ac7a:ha-log-email.js'], { cwd: ROOT, encoding: 'utf8' });
    fs.writeFileSync(GOLDEN_4100, await fullHtml(t, previous));
  }
  const golden = fs.readFileSync(GOLDEN_4100, 'utf8');
  for (const source of SOURCES) {
    const code = read(source);
    const noEntities = await fullHtml(t, code);
    assert.doesNotMatch(noEntities, /data-log-window/);
    assert.doesNotMatch(golden, /data-log-window|Bieżący log HA/);
    const withEntities = await fullHtml(t, code, contractEntities({ errors: '972', warnings: '259' }));
    const [beforeNow, headerNow, afterNow] = headerParts(withEntities), [beforeOld, headerOld, afterOld] = headerParts(applyRenderFixes(golden));
    assert.equal(afterNow, headerParts(noEntities)[2], `${source}: tabs and content do not depend on counters`);
    assert.notEqual(headerNow, headerOld);
  }
});

test('full card header: 24 h counts from entities above the current HA log badge (EN and PL)', async t => {
  for (const [language, line, badge] of [
    ['en', '972 errors · 259 warnings in the last 24 h', 'Current HA log: No problems'],
    ['pl', '972 błędy · 259 ostrzeżeń z ostatnich 24 h', 'Bieżący log HA: Brak problemów'],
  ]) {
    const window = page(t);
    const { entities, states } = contractEntities({ errors: '972', warnings: '259' });
    const { hass, calls } = makeHass({ language, entities, states, logs: [] });
    const card = mount(window, { type: 'custom:ha-log-email' }, hass);
    await settle();
    const header = card.shadowRoot.querySelector('.header');
    const row = header.querySelector('[data-log-window]');
    assert.equal(text(row), line);
    assert.equal(text(header.querySelector('.header-badge[data-log-current]')), badge);
    assert.ok(row.compareDocumentPosition(header.querySelector('.header-badge')) & window.Node.DOCUMENT_POSITION_FOLLOWING, '24 h line comes before the snapshot badge');
    assert.deepEqual(calls.ws.filter(c => c.type === 'system_log/list').length, 1, 'the snapshot read is unchanged');
  }
});

test('full card header follows entity updates in place and returns to the 4.10.0 header without them', async t => {
  const window = page(t);
  const first = contractEntities({ errors: '3', warnings: '1' });
  const { hass } = makeHass({ ...first, logs: [] });
  const card = mount(window, { type: 'custom:ha-log-email' }, hass);
  await settle();
  const tabs = card.shadowRoot.querySelector('.tabs');
  assert.equal(text(card.shadowRoot.querySelector('[data-log-window]')), '3 errors · 1 warning in the last 24 h');
  const states = { ...hass.states, 'sensor.ha_tools_email_errors_last_day': { entity_id: 'sensor.ha_tools_email_errors_last_day', state: '4', attributes: {} } };
  card.hass = { ...hass, states };
  assert.equal(text(card.shadowRoot.querySelector('[data-log-window]')), '4 errors · 1 warning in the last 24 h');
  assert.equal(card.shadowRoot.querySelector('.tabs'), tabs, 'no full re-render for a new count');
  card.hass = { ...hass, entities: {}, states: {} };
  assert.equal(card.shadowRoot.querySelector('[data-log-window]'), null);
  assert.equal(card.shadowRoot.querySelector('[data-log-current]'), null);
  assert.equal(text(card.shadowRoot.querySelector('.header-badge')), 'No problems');
});

test('full card header: unknown counters, hidden header, schedule tab and household members', async t => {
  const window = page(t);
  const unknown = contractEntities({ errors: 'unknown', warnings: 'unavailable' });
  const card = mount(window, { type: 'custom:ha-log-email' }, makeHass({ ...unknown, logs: [] }).hass);
  await settle();
  assert.equal(text(card.shadowRoot.querySelector('[data-log-window]')), 'No data for the last 24 h');
  const values = contractEntities({ errors: '2', warnings: '0' });
  const hidden = mount(window, { type: 'custom:ha-log-email', show_header: false }, makeHass({ ...values, logs: [] }).hass);
  await settle();
  assert.equal(hidden.shadowRoot.querySelector('.header, [data-log-window]'), null);
  const schedule = mount(window, { type: 'custom:ha-log-email', default_tab: 'schedule' }, makeHass({ ...values, logs: [] }).hass);
  await settle();
  assert.equal(text(schedule.shadowRoot.querySelector('[data-log-window]')), '2 errors · 0 warnings in the last 24 h');
  assert.equal(schedule.shadowRoot.querySelector('[data-log-current]'), null, 'the schedule badge is not a log count');
  const member = mount(window, { type: 'custom:ha-log-email' }, makeHass({ ...values, admin: false }).hass);
  await settle();
  assert.equal(member.shadowRoot.querySelector('[data-log-window]'), null);
});

test('small sizes: 972 errors with the 24 h window in EN and PL; narrow widths keep only the value', async t => {
  const window = page(t);
  const next = new Date(Date.now() + 3600000).toISOString();
  // The one-row button line says "report"; tile, compact, tooltip and spoken label say "next report".
  for (const [language, value, secondary, brief, spoken] of [
    ['en', '972 errors', /^259 warnings · 24 h · next report \d{2}:\d{2}$/, /^259 warnings · 24 h · report \d{2}:\d{2}$/, /^Logs, 972 errors and 259 warnings in the last 24 h · next report \d{2}:\d{2}$/],
    ['pl', '972 błędy', /^259 ostrzeżeń · 24 h · następny raport \d{2}:\d{2}$/, /^259 ostrzeżeń · 24 h · raport \d{2}:\d{2}$/, /^Logi, 972 błędy i 259 ostrzeżeń w ostatnich 24 h · następny raport \d{2}:\d{2}$/],
  ]) {
    for (const variant of ['button', 'tile', 'compact']) {
      const { entities, states } = contractEntities({ errors: '972', warnings: '259', nextLog: next });
      const card = mount(window, { variant }, makeHass({ admin: false, language, entities, states }).hass);
      await settle();
      const root = small(card), open = root.querySelector('[data-hat-open]');
      assert.equal(text(root.querySelector('.hat-l-value')), value);
      const line = variant === 'compact' ? root.querySelector('.hat-l-summary') : root.querySelector('.hat-l-line .hat-l-secondary');
      assert.match(text(line), variant === 'button' ? brief : secondary, `${language} ${variant}`);
      assert.match(open.getAttribute('aria-label'), spoken);
      assert.match(open.getAttribute('title'), /24 h/);
    }
  }
  const css = window.customElements.get('ha-log-email') && read('ha-log-email.js');
  assert.match(css, /@container \(max-width:140px\)\{\.hat-l-name,\.hat-l-line \.hat-l-secondary/, 'narrow cards hide everything but the value');
});

test('XSS: counter and name values never become markup in the summary, tooltip or header', async t => {
  const window = page(t);
  const evil = '<img src=x onerror=alert(1)>';
  const { entities, states } = contractEntities({ errors: evil, warnings: '"><script>x</script>' });
  for (const variant of ['button', 'tile', 'compact']) {
    const card = mount(window, { variant, name: evil }, makeHass({ entities, states }).hass);
    await settle();
    assert.equal(card.shadowRoot.querySelector('img, script'), null, variant);
    assert.equal(text(small(card).querySelector('.hat-l-value')), 'No data');
    assert.ok(!small(card).querySelector('[data-hat-open]').getAttribute('aria-label')?.includes('24 h'), 'no window claimed without numbers');
  }
  const named = contractEntities({ errors: '5', warnings: '1' });
  const tile = mount(window, { variant: 'tile', name: evil }, makeHass(named).hass);
  await settle();
  assert.equal(small(tile).querySelector('[data-hat-open]').getAttribute('aria-label'), `${evil}, 5 errors and 1 warning in the last 24 h`);
  assert.equal(tile.shadowRoot.querySelector('img, script'), null);
  const full = mount(window, { type: 'custom:ha-log-email', title: evil }, makeHass({ entities, states, logs: [] }).hass);
  await settle();
  assert.equal(full.shadowRoot.querySelector('img, script'), null);
  assert.equal(text(full.shadowRoot.querySelector('[data-log-window]')), 'No data for the last 24 h');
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
  assert.equal(text(root.querySelector('.hat-l-secondary')), `2 warnings · 24 h · next report ${clock}`);
  const open = root.querySelector('[data-hat-open]');
  assert.equal(open.getAttribute('aria-label'), `Logs, 3 errors and 2 warnings in the last 24 h · next report ${clock}`);
  assert.equal(open.getAttribute('title'), `3 errors and 2 warnings in the last 24 h · next report ${clock}`);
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
  assert.match(text(card.shadowRoot.querySelector('.hat-l-summary')), /^0 warnings · 24 h · sent \d{2}:\d{2}$/);
});

test('Polish summary wording', async t => {
  const window = page(t);
  const next = new Date(Date.now() + 3600000).toISOString();
  const { entities, states } = contractEntities({ errors: '3', warnings: '5', nextLog: next });
  const card = mount(window, { variant: 'tile' }, makeHass({ admin: false, language: 'pl', entities, states }).hass);
  await settle();
  assert.equal(text(small(card).querySelector('.hat-l-name')), 'Logi');
  assert.equal(text(small(card).querySelector('.hat-l-value')), '3 błędy');
  assert.match(text(small(card).querySelector('.hat-l-secondary')), /^5 ostrzeżeń · 24 h · następny raport \d{2}:\d{2}$/);
  assert.match(small(card).querySelector('[data-hat-open]').getAttribute('aria-label'), /^Logi, 3 błędy i 5 ostrzeżeń w ostatnich 24 h · następny raport \d{2}:\d{2}$/);
});

test('household member without counter entities sees "No data" without an administrator hint and no WS call', async t => {
  for (const language of ['en', 'pl']) {
    const window = page(t);
    const { hass, calls } = makeHass({ admin: false, language });
    const card = mount(window, { variant: 'tile' }, hass);
    await settle();
    // The " · " separator is CSS (::before) between value and secondary text.
    // 4.10.3: no "administrator only" hint for a household member; the card says there is no data.
    assert.equal(text(small(card).querySelector('.hat-l-value')), language === 'pl' ? 'Brak danych' : 'No data');
    assert.doesNotMatch(text(card.shadowRoot), /administrat/);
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
  assert.equal(text(small(card).querySelector('.hat-l-secondary')), '1 warning · current HA log');
  assert.equal(small(card).querySelector('[data-hat-open]').getAttribute('aria-label'), 'Logs, 2 errors and 1 warning in the current HA log');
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
  // 4.10.3: the household full card shows the counts every member can read, without an administrator hint.
  assert.match(text(inner.shadowRoot), /^\d+ errors? and \d+ warnings? in the last 24 h/, 'the full card stays read-only for a household member');
  assert.doesNotMatch(text(inner.shadowRoot), /administrator/);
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
  assert.equal(form.computeLabel({ name: 'email_recipient' }), 'Odbiorca e-mail (puste = odbiorca z HA Tools Email)');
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
  assert.equal(next[0][2].notification_id, one[0][2].notification_id, 'the same error retains its id in a batch');
  assert.notEqual(next[1][2].notification_id, one[0][2].notification_id, 'a new error is a new event');
});

for (const source of SOURCES) test(`${source}: overlapping batches deduplicate each error on simulated HA`, async t => {
  const now = Date.now() / 1000;
  const errors = ['alpha', 'beta', 'gamma', 'delta'].map((name, i) => ({
    name, message: [`private-${name}`], level: 'ERROR', timestamp: now - i, first_occurred: now - i - 10,
  }));
  const notifications = new Map(), writes = [];
  const makeTab = async logs => {
    const window = page(t, source);
    const { hass } = makeHass({ logs: [] });
    hass.callService = async (domain, service, data) => {
      assert.equal(domain, 'persistent_notification'); assert.equal(service, 'create');
      writes.push(plain(data)); notifications.set(data.notification_id, plain(data));
    };
    const card = mount(window, { type: 'custom:ha-log-email' }, hass);
    await settle();
    hass.callWS = async request => request.type === 'system_log/list' ? logs : [];
    return card;
  };
  const first = await makeTab(errors);
  const second = await makeTab([errors[1]]);
  await first._pollForNewErrors();
  assert.equal(notifications.size, 3, 'a poll is limited to three alerts');
  await second._pollForNewErrors();
  assert.equal(writes.length, 4, 'both separate browser instances contacted HA');
  assert.equal(notifications.size, 3, 'HA replaces the overlapping event');
  assert.equal(writes[1].notification_id, writes[3].notification_id);
  assert.match(writes[3].notification_id, /^ha_log_email_poll_[0-9a-f]{8}$/);
  assert.doesNotMatch(writes[3].notification_id, /private|beta/);
  await first._pollForNewErrors(); await second._pollForNewErrors();
  assert.equal(writes.length, 5, 'the remaining event is delivered on the next poll');
  await first._pollForNewErrors(); await second._pollForNewErrors();
  assert.equal(writes.length, 5, 'unchanged polls do not flood HA');
});

for (const source of SOURCES) test(`${source}: pending alerts survive changing batches and rejected writes`, async t => {
  const window = page(t, source), { hass } = makeHass({ logs: [] });
  const card = mount(window, { type: 'custom:ha-log-email' }, hass);
  await settle();
  const now = Date.now() / 1000;
  const errors = ['a', 'b', 'c', 'd', 'e'].map((name, i) => ({ name, message: [name], level: 'ERROR', timestamp: now - i, first_occurred: now - i }));
  let logs = errors.slice(0, 4), fail = true;
  const attempts = [], delivered = new Map();
  hass.callWS = async request => request.type === 'system_log/list' ? logs : [];
  hass.callService = async (domain, service, data) => {
    attempts.push(plain(data));
    if (data.message.includes('**b**') && fail) { fail = false; throw Error('rejected'); }
    delivered.set(data.notification_id, data.message);
  };
  await card._pollForNewErrors();
  assert.equal(attempts.length, 3);
  assert.equal(delivered.size, 2);
  logs = [errors[4]]; // The failed and deferred records no longer occur in the next response.
  await card._pollForNewErrors();
  assert.equal(attempts.length, 6);
  assert.equal(delivered.size, 5);
  assert.equal(attempts[1].notification_id, attempts[4].notification_id, 'retry uses the same event id');
  assert.ok([...delivered.values()].some(message => message.includes('**d**')));
  assert.ok([...delivered.values()].some(message => message.includes('**e**')));
  await card._pollForNewErrors();
  assert.equal(attempts.length, 6);
});

for (const source of SOURCES) test(`${source}: failed alerts rotate, expire and have bounded retention`, async t => {
  const window = page(t, source), { hass } = makeHass({ logs: [] });
  window.console.warn = () => {};
  const card = mount(window, { type: 'custom:ha-log-email' }, hass);
  await settle();
  let now = Date.now(); window.Date.now = () => now;
  const errors = ['a', 'b', 'c', 'd'].map(name => ({ name, message: [name], level: 'ERROR', timestamp: now / 1000 - 1, first_occurred: now / 1000 - 1 }));
  let logs = errors;
  const attempts = [];
  hass.callWS = async request => request.type === 'system_log/list' ? logs : [];
  hass.callService = async (domain, service, data) => {
    attempts.push(plain(data));
    if (!data.message.includes('**d**')) throw Error('rejected');
  };
  await card._pollForNewErrors();
  assert.equal(attempts.length, 3);
  await card._pollForNewErrors();
  assert.equal(attempts.length, 6, 'each read attempts at most three');
  assert.ok(attempts.slice(3).some(data => data.message.includes('**d**')), 'later event passes repeated failures');
  now += 3600001; logs = [];
  await card._pollForNewErrors();
  assert.equal(card._pendingErrors.size, 0, 'old failures expire even when absent from subsequent batches');
  assert.equal(attempts.length, 6);
  logs = Array.from({ length: 1200 }, (_, i) => ({ name: `overflow-${i}`, message: ['error'], level: 'ERROR', timestamp: now / 1000, first_occurred: now / 1000 }));
  await card._pollForNewErrors();
  assert.equal(card._pendingErrors.size, 1000, 'queue has a fixed upper bound during an outage');
  now += 3600001; logs = [];
  await card._pollForNewErrors();
  assert.equal(card._pendingErrors.size, 0, 'bounded backlog also expires');
});

for (const source of SOURCES) for (const boundary of ['account', 'detached']) test(`${source}: pending alerts stop after ${boundary}`, async t => {
  const window = page(t, source), { hass } = makeHass({ logs: [] });
  const card = mount(window, { type: 'custom:ha-log-email' }, hass);
  await settle();
  const now = Date.now() / 1000;
  const logs = ['a', 'b', 'c', 'd'].map(name => ({ name, message: [name], level: 'ERROR', timestamp: now, first_occurred: now }));
  hass.callWS = async request => request.type === 'system_log/list' ? logs : [];
  const attempts = []; let release;
  hass.callService = async (domain, service, data) => { attempts.push(plain(data)); await new Promise(resolve => { release = resolve; }); };
  const poll = card._pollForNewErrors();
  await settle(); assert.equal(attempts.length, 1);
  if (boundary === 'account') { hass.user = { id: 'other', is_admin: true }; card.hass = hass; }
  else card.remove();
  release(); await poll;
  assert.equal(attempts.length, 1, 'no more calls after the boundary changes');
  assert.equal(card._pendingErrors.size, 0, 'old private records are purged');
});

test('bundle: the layout module is not a window global and loading twice does not throw', t => {
  const window = page(t, 'ha-tools-email-reports.js');
  assert.equal(typeof window.createCardLayoutV1, 'undefined');
  assert.doesNotThrow(() => window.eval(read('ha-tools-email-reports.js')));
  assert.equal(window.customCards.filter(card => card.type === 'ha-log-email').length, 1);
});

// ---- 4.10.2: card layout 1.0.2 (show_title, dialog title, focus return, household) ----

// Golden render of 4.10.1 (a68bf25) for configurations without `variant`. Stored as a
// fixture so the test needs no git history. Regenerate only from the released 4.10.1 file:
// WRITE_4101_GOLDEN=1 LOG_EMAIL_4101_SOURCE=/path/to/4.10.1/ha-log-email.js node --test ...
const GOLDEN_4101 = path.join(ROOT, 'tests/fixtures/log-email-4.10.1-no-variant.json');
const GOLDEN_4101_CASES = {
  'admin-pl-entities': { language: 'pl', config: { type: 'custom:ha-log-email', title: 'Logi <b>' }, entities: { errors: '972', warnings: '259' } },
  'admin-en-no-entities': { language: 'en', config: { type: 'custom:ha-log-email', email_recipient: 'ops@example.test', max_entries: 20 } },
  'admin-en-schedule-tab': { language: 'en', config: { type: 'custom:ha-log-email', default_tab: 'schedule' }, entities: { errors: '2', warnings: '0' } },
  'admin-en-hidden-header': { language: 'en', config: { type: 'custom:ha-log-email', show_header: false }, entities: { errors: '2', warnings: '1' } },
  'household-pl': { language: 'pl', admin: false, config: { type: 'custom:ha-log-email', title: 'Dziennik' }, entities: { errors: '3', warnings: '2' } },
  'household-en-legacy-compact': { language: 'en', admin: false, config: { type: 'custom:ha-log-email', compact: true } },
};
const CURRENT_CASES = { ...GOLDEN_4101_CASES,
  'legacy-497-config': { language: 'en', config: { type: 'custom:ha-log-email', title: 'Logs <b>', show_errors: true, max_entries: 20 } },
  'legacy-4100-config-pl': { language: 'pl', config: { type: 'custom:ha-log-email', email_recipient: 'ops@example.test' } },
};
async function goldenRender4101(t, code, cases = GOLDEN_4101_CASES) {
  const out = {};
  for (const [name, spec] of Object.entries(cases)) {
    const window = page(t, null, code);
    const extra = spec.entities ? contractEntities(spec.entities) : {};
    const { hass } = makeHass({ language: spec.language, admin: spec.admin !== false, logs: [], ...extra });
    const card = mount(window, spec.config, hass);
    await settle();
    out[name] = card.shadowRoot.innerHTML;
  }
  return out;
}

test('no variant renders consistently in standalone and bundle across configurations', async t => {
  if (process.env.WRITE_4101_GOLDEN === '1') {
    const released = fs.readFileSync(process.env.LOG_EMAIL_4101_SOURCE, 'utf8');
    assert.match(released, /ha-log-email v4\.10\.1/, 'regenerate only from the 4.10.1 release file');
    fs.writeFileSync(GOLDEN_4101, JSON.stringify(await goldenRender4101(t, released), null, 1) + '\n');
  }
  const archived = JSON.parse(fs.readFileSync(GOLDEN_4101, 'utf8'));
  assert.deepEqual(Object.keys(archived), Object.keys(GOLDEN_4101_CASES));
  // Independently checked-in baseline: 6334e9d, synthetic HA, both languages and all configurations.
  // Updating it is an explicit review of the entire rendered markup and stylesheet.
  const currentFixture = path.join(ROOT, 'tests/fixtures/log-email-6334e9d-no-variant.json');
  const standalone = await goldenRender4101(t, read(SOURCES[0]), CURRENT_CASES);
  if (process.env.WRITE_6334_GOLDEN === '1') fs.writeFileSync(currentFixture, JSON.stringify(standalone, null, 1) + '\n');
  const expected = JSON.parse(fs.readFileSync(currentFixture, 'utf8'));
  assert.deepEqual(Object.keys(expected), Object.keys(CURRENT_CASES));
  const bundled = await goldenRender4101(t, read(SOURCES[1]), CURRENT_CASES);
  for (const name of Object.keys(CURRENT_CASES)) {
    assert.equal(standalone[name], expected[name], `${name}: standalone vs reviewed baseline`);
    assert.equal(bundled[name], expected[name], `${name}: bundle vs reviewed baseline`);
  }
});

test('show_title: false hides only the header icon and title; the 24 h line and the badge stay', async t => {
  for (const source of SOURCES) {
    const window = page(t, source);
    const values = contractEntities({ errors: '972', warnings: '259' });
    const card = mount(window, { type: 'custom:ha-log-email', title: 'System logs', variant: 'full', show_title: false }, makeHass({ ...values, logs: [] }).hass);
    await settle();
    const header = card.shadowRoot.querySelector('.header');
    assert.ok(header, `${source}: the header stays`);
    assert.equal(header.querySelector('.header-icon, .header-title'), null, `${source}: no icon or title`);
    assert.doesNotMatch(text(card.shadowRoot), /System logs/);
    assert.equal(text(header.querySelector('[data-log-window]')), '972 errors · 259 warnings in the last 24 h');
    assert.equal(text(header.querySelector('.header-badge[data-log-current]')), 'Current HA log: No problems');
    assert.ok(card.shadowRoot.querySelector('.tabs [data-tab="overview"]'), 'tabs stay');
    // Without the counters the header keeps only the badge.
    const plainCard = mount(window, { type: 'custom:ha-log-email', show_title: false }, makeHass({ logs: [] }).hass);
    await settle();
    const plainHeader = plainCard.shadowRoot.querySelector('.header');
    assert.equal(plainHeader.querySelector('.header-icon, .header-title'), null);
    assert.equal(text(plainHeader.querySelector('.header-badge')), 'No problems');
  }
});

test('show_title does not change the 24 h line, which follows show_header only', async t => {
  const window = page(t);
  const values = contractEntities({ errors: '2', warnings: '1' });
  for (const [config, expected] of [[{ show_title: false }, true], [{ show_title: true }, true], [{ show_header: false, show_title: true }, false], [{ show_header: false, show_title: false }, false]]) {
    const card = mount(window, { type: 'custom:ha-log-email', ...config }, makeHass({ ...values, logs: [] }).hass);
    await settle();
    assert.equal(!!card._logWindowState(), expected, JSON.stringify(config));
    assert.equal(!!card.shadowRoot.querySelector('[data-log-window]'), expected, JSON.stringify(config));
  }
  const titled = mount(window, { type: 'custom:ha-log-email', title: 'System logs', show_title: true }, makeHass({ ...values, logs: [] }).hass);
  await settle();
  assert.equal(text(titled.shadowRoot.querySelector('.header-title')), 'System logs');
  assert.ok(titled.shadowRoot.querySelector('.header-icon'));
});

test('household full card with show_title: false shows its notice without a second title', async t => {
  const window = page(t);
  const { hass, calls } = makeHass({ admin: false, ...contractEntities() });
  const card = mount(window, { type: 'custom:ha-log-email', title: 'House journal', variant: 'full', show_title: false }, hass);
  await settle();
  assert.doesNotMatch(text(card.shadowRoot), /House journal/);
  assert.match(text(card.shadowRoot), /^\d+ errors? and \d+ warnings? in the last 24 h$/);
  const titled = mount(window, { type: 'custom:ha-log-email', title: 'House journal' }, hass);
  await settle();
  assert.match(text(titled.shadowRoot), /^House journal ?\d+ errors? and \d+ warnings? in the last 24 h$/);
  assert.doesNotMatch(text(titled.shadowRoot), /administrator/);
  assert.deepEqual(calls.ws, []);
  assert.deepEqual(calls.services, []);
});

const DIALOG_TAG = 'ha-tools-full-card-dialog-v1';
async function openDialog(window, card) {
  card.shadowRoot.querySelector('[data-hat-open]').click();
  await settle();
  return window.document.querySelector(DIALOG_TAG);
}

test('dialog title: the small card name, then its title, then Logs / Logi', async t => {
  for (const [config, language, title] of [
    [{ variant: 'button', name: 'Dziennik', title: 'System logs' }, 'en', 'Dziennik'],
    [{ variant: 'tile', title: 'System logs' }, 'en', 'System logs'],
    [{ variant: 'compact' }, 'en', 'Logs'],
    [{ variant: 'tile' }, 'pl', 'Logi'],
  ]) {
    const window = page(t);
    const card = mount(window, config, makeHass({ admin: false, language, ...contractEntities() }).hass);
    await settle();
    const dialog = await openDialog(window, card);
    assert.equal(dialog.shadowRoot.querySelector('#t').textContent, title, JSON.stringify(config));
    assert.equal(dialog.shadowRoot.querySelector('dialog').getAttribute('aria-labelledby'), 't');
  }
});

for (const source of SOURCES) for (const variant of ['button', 'tile', 'compact']) test(`${source}: ${variant} opens the full card in the module window, never in place; the title shows once`, async t => {
  const window = page(t, source);
  const values = contractEntities({ errors: '972', warnings: '259' });
  const { hass } = makeHass({ ...values, logs: [], services: { ha_tools_email: { send_now: {} } } });
  const card = mount(window, { variant, title: 'System logs' }, hass);
  await settle();
  const dialog = await openDialog(window, card);
  assert.ok(dialog, 'the module window opened');
  assert.ok(card.shadowRoot.querySelector('[data-log-small] .hat-l'), 'the small card stays small');
  assert.equal(card.shadowRoot.querySelector('.tabs, .header'), null, 'nothing expanded in place');
  assert.equal(plain(card.getGridOptions()).rows, variant === 'compact' ? 'auto' : 1);
  const inner = dialog.card;
  assert.equal(inner._layout.variant, 'full');
  assert.equal(inner._layout.show_title, false);
  assert.equal(dialog.shadowRoot.querySelector('#t').textContent, 'System logs');
  const header = inner.shadowRoot.querySelector('.header');
  assert.equal(header.querySelector('.header-icon, .header-title'), null, 'the dialog header carries the title');
  assert.equal(text(header.querySelector('[data-log-window]')), '972 errors · 259 warnings in the last 24 h');
  assert.ok(header.querySelector('.header-badge'));
  assert.equal((text(dialog.shadowRoot.querySelector('dialog')).match(/System logs/g) || []).length, 1, 'one title');
});

test('the window keeps show_title: true from the small card YAML and passes show_header through', async t => {
  const window = page(t);
  const { hass } = makeHass({ ...contractEntities(), logs: [] });
  const card = mount(window, { variant: 'tile', title: 'System logs', show_title: true }, hass);
  await settle();
  let dialog = await openDialog(window, card);
  assert.equal(text(dialog.card.shadowRoot.querySelector('.header-title')), 'System logs');
  dialog.close();
  await settle();
  const hidden = mount(window, { variant: 'tile', show_header: false }, hass);
  await settle();
  dialog = await openDialog(window, hidden);
  assert.equal(dialog.card.shadowRoot.querySelector('.header'), null);
});

test('focus returns to the small card after it re-rendered while the window was open', async t => {
  const window = page(t);
  const first = contractEntities({ errors: '3', warnings: '1' });
  const { hass } = makeHass({ admin: false, ...first });
  const card = mount(window, { variant: 'tile' }, hass);
  await settle();
  const opener = card.shadowRoot.querySelector('[data-hat-open]');
  opener.focus();
  const dialog = await openDialog(window, card);
  const states = { ...hass.states, 'sensor.ha_tools_email_errors_last_day': { entity_id: 'sensor.ha_tools_email_errors_last_day', state: '4', attributes: {} } };
  card.hass = { ...hass, states };
  const rebuilt = card.shadowRoot.querySelector('[data-hat-open]');
  assert.notEqual(rebuilt, opener, 'the summary was rebuilt');
  assert.equal(opener.isConnected, false);
  dialog.close();
  await settle();
  assert.equal(window.document.querySelector(DIALOG_TAG), null);
  assert.equal(window.document.activeElement, card);
  assert.equal(card.shadowRoot.activeElement, rebuilt);
});

test('household: small card and window make no WebSocket or service call and show no administrator control', async t => {
  for (const source of SOURCES) for (const variant of ['button', 'tile', 'compact']) for (const withEntities of [true, false]) {
    const window = page(t, source);
    const { hass, calls } = makeHass({ admin: false, ...(withEntities ? contractEntities() : {}), services: { ha_tools_email: { send_now: {}, send: {}, test: {}, get_config: {} }, persistent_notification: { create: {} } } });
    const card = mount(window, { variant, title: 'System logs' }, hass);
    await settle();
    const label = `${source} ${variant} entities=${withEntities}`;
    assert.equal(card.shadowRoot.querySelector('[data-hat-action], button'), null, `${label}: no quick action`);
    // 4.10.3 (card layout 1.0.4): Compact keeps the height of the administrator's card; the
    // action row stays as an empty, hidden placeholder. Button and Tile have no action row.
    const row = card.shadowRoot.querySelector('.hat-l-actions');
    if (variant === 'compact') { assert.ok(row?.matches('[data-hat-reserved][aria-hidden="true"]'), `${label}: reserved action row`); assert.equal(row.children.length, 0); }
    else assert.equal(row, null, `${label}: no action row`);
    const dialog = await openDialog(window, card);
    const inner = dialog.card;
    await settle();
    assert.equal(inner.shadowRoot.querySelector('button, select, input, textarea, .tabs, .footer, [data-log-window]'), null, `${label}: read-only notice only`);
    assert.match(text(inner.shadowRoot), withEntities ? /in the last 24 h/ : /^No data for the last 24 h$/);
    assert.doesNotMatch(text(inner.shadowRoot), /administrator/);
    card.hass = { ...hass, states: { ...hass.states } };
    await settle();
    dialog.close();
    await settle();
    assert.deepEqual(calls.ws, [], `${label}: WS`);
    assert.deepEqual(calls.services, [], `${label}: services`);
  }
});

for (const source of SOURCES) test(`${source}: alert reads and writes time out, recover and ignore late completions`, async t => {
  const window = page(t, source), { hass } = makeHass({ logs: [] });
  const first = mount(window, { type: 'custom:ha-log-email' }, hass);
  const second = mount(window, { type: 'custom:ha-log-email' }, hass);
  await settle(); first._fetchLogData = second._fetchLogData = () => {};
  const timers = new Map(), originalSet = window.setTimeout, originalClear = window.clearTimeout;
  let nextTimer = 0;
  window.setTimeout = (fn, ms, ...args) => ms === 8000 ? (timers.set(++nextTimer, () => fn(...args)), nextTimer) : originalSet(fn, ms, ...args);
  window.clearTimeout = id => { if (!timers.delete(id)) originalClear(id); };
  const expire = () => { const entries = [...timers.values()]; timers.clear(); entries.forEach(fn => fn()); };
  const now = Date.now() / 1000, error = { name: 'hang', message: ['error'], level: 'ERROR', timestamp: now, first_occurred: now };
  let resolveRead;
  hass.callWS = () => new Promise(resolve => { resolveRead = resolve; });
  const read = first._pollForNewErrors(); await settle(); expire(); await Promise.race([read, new Promise((_, reject) => setTimeout(() => reject(Error('read never timed out')), 100))]);
  assert.equal(first._alertPollInFlight, false);
  resolveRead([error]); await settle(); assert.equal(first._pendingErrors.size, 0);
  let rejectWrite; const calls = [];
  hass.callWS = async () => [error];
  hass.callService = (domain, service, data) => { calls.push(plain(data)); return calls.length === 1 ? new Promise((resolve, reject) => { rejectWrite = reject; }) : Promise.resolve(); };
  const write = first._pollForNewErrors(); await settle();
  await second._pollForNewErrors(); assert.equal(calls.length, 1, 'other card does not duplicate active call');
  expire(); await write; assert.equal(first._alertPollInFlight, false);
  await second._pollForNewErrors(); assert.equal(calls.length, 2, 'other card can retry after deadline');
  assert.equal(calls[0].notification_id, calls[1].notification_id, 'retry replaces the same HA notification');
  rejectWrite(Error('late rejection')); await settle(); await first._pollForNewErrors();
  assert.equal(calls.length, 2, 'late completion and subsequent poll do not trigger another write');
  assert.equal(timers.size, 0);
});

for (const source of SOURCES) test(`${source}: account change releases a stuck read without stale poll overwriting the new one`, async t => {
  const window = page(t, source), { hass } = makeHass({ logs: [] });
  const card = mount(window, { type: 'custom:ha-log-email' }, hass); await settle();
  card._ensureInitialLogData = () => {}; card._fetchLogData = () => {};
  let oldResolve, newResolve, count = 0;
  hass.callWS = () => new Promise(resolve => { if (++count === 1) oldResolve = resolve; else newResolve = resolve; });
  const old = card._pollForNewErrors(); await settle();
  hass.user = { id: 'new-user', is_admin: true }; card.hass = hass;
  const current = card._pollForNewErrors(); await settle(); assert.ok(newResolve, 'new context starts immediately');
  oldResolve([]); await old; assert.equal(card._alertPollInFlight, true, 'old finally does not release current poll');
  newResolve([]); await current; assert.equal(card._alertPollInFlight, false);
});

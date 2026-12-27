'use strict';
// 4.10.4: many schedules, "not loaded", the report's own time zone, plain texts and the minified bundle.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { JSDOM } = require('jsdom');
const installDialogHarness = require('./helpers/native-dialog.cjs');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setTimeout(r, 0)); };
const NOT_LOADED = { code: 'not_loaded', message: 'HA Tools Email is not loaded.' };
const SERVICE_NOT_LOADED = { code: 'service_validation_error', translation_domain: 'ha_tools_email', translation_key: 'not_loaded' };
const row = (i, extra = {}) => ({ id: `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`, kind: 'log_digest', cadence: 'daily', time: '07:15', enabled: true,
  timezone: '', effective_timezone: 'Europe/Warsaw', next_fire: '2099-01-01T06:15:00Z', recipients: [], ...extra });

// legacy: an integration before 2.5.1, whose list_schedules refuses any extra key.
function fixture(t, source, { language = 'en', admin = true, rows = [], error = null, entities = null, config = {}, zone = 'Europe/Warsaw', legacy = false } = {}) {
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true });
  t.after(() => dom.window.close());
  const w = dom.window, calls = [], services = [];
  w.console.log = w.console.info = w.console.debug = w.console.warn = () => {};
  installDialogHarness(w);
  w.eval(read(source));
  const states = {}, registry = {};
  for (const [key, id] of [['log_errors_24h', 'sensor.e'], ['log_warnings_24h', 'sensor.w'], ['smtp_configured', 'binary_sensor.s']]) if (entities) {
    registry[id] = { entity_id: id, platform: 'ha_tools_email', translation_key: key };
    states[id] = { entity_id: id, state: entities[key] ?? 'unavailable', attributes: {} };
  }
  const stored = structuredClone(rows);
  const connection = Object.assign(new w.EventTarget(), { connected: true });
  const hass = { user: { id: 'u', is_admin: admin }, language, locale: { language, time_format: '24', time_zone: 'server' }, config: { time_zone: zone }, connected: true, connection,
    states, entities: registry, services: { ha_tools_email: { send: {}, test: {}, send_now: {}, get_config: {} } },
    callWS: async m => {
      calls.push(m);
      if (m.type === 'manifest/get') return { domain: 'ha_tools_email', version: legacy ? '2.2.0' : '2.5.1' };
      if (m.type === 'system_log/list') return [];
      if (error) throw error;
      if (m.type === 'ha_tools_email/list_schedules') { if (legacy && Object.keys(m).length > 1) throw { code: 'invalid_format' }; return { schedules: structuredClone(stored) }; }
      if (m.type === 'ha_tools_email/set_schedule') { const { type, id, ...data } = m, at = stored.findIndex(x => x.id === (id || data.schedule_id)); if (at >= 0) Object.assign(stored[at], data.schedule || data); return { schedule: stored[at] }; }
      return {};
    },
    callService: async (...args) => { services.push(args); if (error) throw SERVICE_NOT_LOADED; return { response: {} }; } };
  const card = w.document.createElement('ha-log-email');
  card.setConfig({ type: 'custom:ha-log-email', ...config });
  w.document.body.append(card); card.hass = hass;
  const root = card.shadowRoot;
  return { w, card, root, hass, calls, services, edits: () => root.querySelectorAll('[data-schedule-edit]').length, count: () => root.querySelector('[data-schedule-count]')?.textContent };
}

for (const source of ['ha-log-email.js', 'ha-tools-email-reports.js']) {
  for (const legacy of [true, false]) test(`${source}: 130 schedules appear 25 at a time, integration ${legacy ? '2.2.0' : '2.5.1'}`, async t => {
    // Energy schedules in the same list neither use up a page nor count.
    const rows = [...Array(40)].map((_, i) => row(900 + i, { kind: 'energy_report' })).concat([...Array(130)].map((_, i) => row(i)));
    const f = fixture(t, source, { rows, legacy }); f.card.setActiveTab('schedule'); await settle();
    assert.equal(f.edits(), 25); assert.equal(f.count(), 'Shown 25 of 130');
    f.root.getElementById('schedule-more').click();
    assert.equal(f.edits(), 50); assert.equal(f.root.activeElement.id, 'schedule-edit-25', 'focus: first new schedule');
    for (let i = 0; i < 4; i++) f.root.getElementById('schedule-more').click();
    assert.equal(f.edits(), 130); assert.equal(f.root.getElementById('schedule-more'), null); assert.equal(f.count(), 'Shown 130 of 130');
    assert.equal(f.root.activeElement.id, 'schedule-edit-125');
    assert.deepEqual(f.calls.filter(m => m.type.endsWith('list_schedules')).map(m => Object.keys(m)), [['type']], 'one read, without parameters old versions refuse');
  });
  test(`${source}: 25 schedules need no counter; more than 500 are still listed`, async t => {
    const few = fixture(t, source, { rows: [...Array(25)].map((_, i) => row(i)) }); few.card.setActiveTab('schedule'); await settle();
    assert.equal(few.edits(), 25); assert.equal(few.count(), undefined);
    const many = fixture(t, source, { rows: [...Array(620)].map((_, i) => row(i)), language: 'pl' }); many.card.setActiveTab('schedule'); await settle();
    assert.equal(many.count(), 'Pokazano 25 z 620');
  });
  test(`${source}: Edit moves to the form, Cancel back to the schedule`, async t => {
    const f = fixture(t, source, { rows: [...Array(60)].map((_, i) => row(i)) }); f.card.setActiveTab('schedule'); await settle();
    f.root.getElementById('schedule-edit-7').click(); assert.equal(f.root.activeElement.id, 'schedule-cadence');
    f.root.getElementById('schedule-cancel').click(); assert.equal(f.root.activeElement.id, 'schedule-edit-7');
    f.root.getElementById('schedule-new').click(); assert.equal(f.root.activeElement.id, 'schedule-cadence');
    f.root.getElementById('schedule-cancel').click(); assert.equal(f.root.activeElement.id, 'schedule-new');
  });
  test(`${source}: a saved schedule beyond the first page stays on screen without unfolding the rest`, async t => {
    const f = fixture(t, source, { rows: [...Array(60)].map((_, i) => row(i)) }); f.card.setActiveTab('schedule'); await settle();
    f.card._schedulePinned = row(55).id; f.card._render();
    assert.equal(f.edits(), 26); assert.ok(f.root.getElementById('schedule-edit-55')); assert.equal(f.count(), 'Shown 26 of 60');
  });

  for (const [language, what, where] of [['en', /installed but not running/, /Settings → Devices & services → HA Tools Email/], ['pl', /zainstalowana, ale nie działa/, /Ustawienia → Urządzenia oraz usługi → HA Tools Email/]])
    test(`${source}: not_loaded says what to do in schedules, preview, history and sends (${language})`, async t => {
      const f = fixture(t, source, { language, error: NOT_LOADED });
      const shown = selector => f.root.querySelector(selector).textContent;
      const both = (text, name) => { assert.match(text, what, name); assert.match(text, where, name); };
      f.card.setActiveTab('schedule'); await settle(); both(shown('.server-schedules'), 'schedules');
      assert.equal(f.root.querySelector('.schedule-result').dataset.state, 'error');
      assert.doesNotMatch(shown('.smtp-section'), /available|dostępne/);
      f.root.getElementById('btn-smtp-test').click(); await settle(); both(shown('[data-email-result]'), 'test mail');
      f.card.setActiveTab('preview'); f.root.getElementById('btn-refresh-preview').click(); await settle(); both(shown('.content'), 'preview');
      f.card.setActiveTab('history'); f.root.getElementById('history-refresh').click(); await settle(); both(shown('.attempt-history'), 'history');
      f.card.setActiveTab('send'); f.root.getElementById('btn-send-daily').click(); await settle(); both(shown('[data-email-result]'), 'send');
      assert.equal(f.root.querySelector('[data-email-result]').dataset.emailResult, 'error');
    });
  test(`${source}: other errors are not called "not running"`, async t => {
    const f = fixture(t, source, { error: { code: 'home_assistant_error', message: 'boom' } }); f.card.setActiveTab('schedule'); await settle();
    assert.doesNotMatch(f.root.querySelector('.server-schedules').textContent, /not running/); assert.match(f.root.textContent, /could not be loaded/);
  });
  test(`${source}: not_loaded in a small card's Send now`, async t => {
    const f = fixture(t, source, { error: NOT_LOADED, config: { variant: 'compact' } }); await settle();
    f.root.querySelector('[data-hat-action="send_now"]').click(); await settle();
    assert.match(f.root.querySelector('dialog').textContent, /installed but not running/);
  });
  test(`${source}: a household member is told whom to ask, never how to reload an integration`, async t => {
    for (const [language, ask] of [['en', /Ask an administrator/], ['pl', /Poproś administratora/]]) {
      const full = fixture(t, source, { admin: false, language, entities: {} }); await settle();
      assert.match(full.root.textContent, ask); assert.doesNotMatch(full.root.textContent, /reload|przeładuj/);
      for (const variant of ['compact', 'tile', 'button']) {
        const small = fixture(t, source, { admin: false, language, entities: {}, config: { variant } }); await settle();
        assert.match(small.root.querySelector('[data-hat-open]').title, ask, variant); assert.match(small.root.textContent, /Unavailable|Niedostępne/, variant);
      }
      const works = fixture(t, source, { admin: false, language, entities: { log_errors_24h: '3', log_warnings_24h: '2', smtp_configured: 'on' } }); await settle();
      assert.doesNotMatch(works.root.textContent, ask);
    }
  });

  test(`${source}: the preview shows the period in the report's time zone, not the viewer's`, t => {
    const f = fixture(t, source, { zone: 'Asia/Tokyo' }), box = f.w.document.createElement('div');
    const preview = { subject: 's', html: '<p>x</p>', period: { from: '2026-12-21T05:00:00Z', to: '2026-12-22T05:00:00Z' }, generated_at: '2026-12-22T07:00:00Z', effective_timezone: 'America/New_York', source: { name: 'system_log', complete: false } };
    box.innerHTML = f.card._renderMailFrame(preview, 'x');
    const summary = box.querySelector('[data-source-summary]').textContent;
    assert.match(summary, /Dec 21, 2026, 00:00.* — Dec 22, 2026, 00:00/); assert.match(box.textContent, /Time zone: America\/New_York/); assert.doesNotMatch(box.textContent, /Asia\/Tokyo/);
    // A zone the browser does not know falls back to the viewer's zone and names that one.
    box.innerHTML = f.card._renderMailFrame({ ...preview, effective_timezone: 'Not/AZone' }, 'x'); assert.match(box.textContent, /Time zone: Asia\/Tokyo/);
  });
}

test('replaced texts are gone from the card, their plain wording is there', () => {
  const card = read('ha-log-email.js'), own = card.slice(card.indexOf('const LOG_WINDOW_TEXT')), texts = require('./fixtures/v4104-texts.json');
  assert.ok(texts.length > 150, String(texts.length));
  for (const [before, after] of texts) {
    assert.equal(["'", '"', '`'].some(q => own.includes(q + before + q)), false, `old: ${before}`);
    // Each intentional replacement must have its exact, independently named successor.
    const replacements = {
      'Wpisy od–do': ['Najstarszy wpis', 'Najnowszy wpis'],
      'Entries from–to': ['Oldest entry', 'Newest entry'],
      'Dziennik jest niedostępny albo jeszcze niewczytany. Kliknij „Odśwież dane”.': ['Dziennik jest niedostępny albo jeszcze niewczytany.'],
      'The log is unavailable or not loaded yet. Select “Refresh data”.': ['The log is unavailable or not loaded yet.'],
    };
    for (const expected of replacements[after] || [after]) assert.ok(own.includes(expected), `new: ${expected}`);
    assert.doesNotMatch(after, /backend|readback|snapshot|migawk|metada|agregat|aggregate|Recorder|retained|zachowan/i, after);
    assert.doesNotMatch(after, /\bIANA\b/, after);
  }
  const mentions = texts.filter(([, after]) => /SMTP/.test(after)).map(([, after]) => after);
  assert.deepEqual(mentions, ['Ustawienia poczty (SMTP)', 'Mail settings (SMTP)'], 'SMTP only names the administrator mail settings');
  const { createHaToolsEmailHistory } = require('../shared/ha-tools-email-history.js');
  for (const language of ['pl', 'en']) assert.doesNotMatch(createHaToolsEmailHistory({}).render(language), /SMTP|metadat|metadan|backend|TLS/i);
});

for (const source of ['ha-log-email.js', 'ha-tools-email-reports.js']) for (const language of ['pl', 'en']) {
  test(`${source}: log disclosure has translated bounds and a clear failure (${language})`, async t => {
    const f = fixture(t, source, { language });
    await settle();
    const section = f.root.querySelector('.retained-logs');
    const detail = section.querySelector('details[data-log-disclosure-key="retained"]');
    assert.ok(detail); assert.equal(detail.open, false);
    assert.match(detail.textContent, language === 'pl' ? /Najstarszy wpis:.*Najnowszy wpis:/s : /Oldest entry:.*Newest entry:/s);
    const summary = section.querySelector('[data-log-source-summary]').textContent;
    assert.match(summary, language === 'pl' ? /Źródło:.*Wybrany okres: 24 h/s : /Source:.*Selected period: 24 h/s);
    assert.doesNotMatch(summary, /backend|snapshot|readback|system_log\/list|Recorder|IANA/i);
    f.hass.callWS = async () => { throw { code: 'permission_denied' }; };
    await f.card._fetchLogData();
    const updated = f.root.querySelector('.retained-logs');
    const statuses = [...updated.querySelectorAll('[role="status"]')].filter(el => !el.closest('details')).map(el => el.textContent).join(' ');
    assert.match(statuses, language === 'pl' ? /Brak uprawnień do odczytu dziennika Home Assistant/ : /Permission to read the Home Assistant log was denied/);
    assert.doesNotMatch(statuses, language === 'pl' ? /Brak wpisów dla wybranego okresu/ : /No entries for the selected period/);
    assert.doesNotMatch(statuses, /backend|snapshot|readback|system_log\/list|Recorder|IANA/i);
  });
}

test('the served file is minified, keeps function names for readable errors, and stays small', () => {
  const bundle = read('ha-tools-email-reports.js');
  assert.ok(Buffer.byteLength(bundle) < 690000, String(Buffer.byteLength(bundle)));
  assert.match(bundle.slice(0, 1400), /Minified by scripts\/build-bundle\.mjs with esbuild 0\.25\.12/);
  const dom = new JSDOM('<body></body>', { runScripts: 'outside-only', url: 'http://localhost/' });
  dom.window.console.info = dom.window.console.log = () => {};
  const globals = new Set(Object.getOwnPropertyNames(dom.window)); dom.window.eval(bundle);
  assert.equal(dom.window.customElements.get('ha-log-email').name, 'HALogEmail');
  assert.deepEqual(Object.getOwnPropertyNames(dom.window).filter(name => !globals.has(name) && name.length < 3), [], 'no short helper names leak to the page');
  dom.window.close();
});

test('no tracked text file names a folder of the maintainer\'s computer', () => {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(name => /\.(json|md|html|mjs|cjs|js|py|ya?ml)$/.test(name) && path.join(ROOT, name) !== __filename);
  assert.deepEqual(files.filter(name => /\/private\/tmp\/|\/Volumes\/[A-Z]|\/Users\/[a-z]+\//.test(read(name))), []);
  assert.equal(JSON.parse(read('docs/screenshots/marketing/shots.json')).root, '<root>');
});

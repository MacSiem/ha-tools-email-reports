'use strict';
// 4.10.3 statematrix findings on the full Log Email card: what a user reads must be words in the
// view's language, not Home Assistant keys, WebSocket commands or abbreviations. Each check failed
// on 8b29ac6 (raw ERROR / WARNING options, "system_log/list", English support link in Polish,
// "30s" / "1min", "Polling … persistent_notification", "IANA" / "DST" and the schedule ID up front,
// "Next fire from server", "ha_tools_email (central config)", "Send history").
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

const SOURCES = ['ha-log-email.js', 'ha-tools-email-reports.js'];
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setTimeout(r, 2)); };

async function mount(t, file, language) {
  const dom = new JSDOM('', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  t.after(() => dom.window.close());
  const w = dom.window; w.console.info = () => {}; w.console.log = () => {};
  w.eval(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
  const now = Date.now();
  const logs = [{ name: 'htk.qa.garage', level: 'ERROR', timestamp: now / 1000 - 120, first_occurred: now / 1000 - 7200, count: 2, message: ['Timeout while fetching'], source: ['garage.py', 10] },
    { name: 'htk.qa.zigbee', level: 'WARNING', timestamp: now / 1000 - 4000, first_occurred: now / 1000 - 4000, count: 1, message: ['Device has not reported'], source: ['z.py', 3] }];
  const schedules = [{ id: 'htk-log-weekly', kind: 'log_digest', cadence: 'weekly', weekday: 2, time: '21:00', recipients: ['a@example.invalid'], enabled: true,
    next_fire: new Date(now + 3 * 86400e3).toISOString(), effective_timezone: 'Europe/Warsaw' },
  { id: 'htk-log-off', kind: 'log_digest', cadence: 'daily', time: '07:30', recipients: ['a@example.invalid'], enabled: false, next_fire: null, effective_timezone: 'Europe/Warsaw' }];
  const hass = { user: { id: 'admin', is_admin: true }, connection: { connected: true }, language, locale: { language }, config: { time_zone: 'Europe/Warsaw', components: ['ha_tools_email'] },
    states: {}, services: {}, callService: async () => {}, callWS: async m => {
      if (m.type === 'system_log/list') return logs;
      if (m.type === 'manifest/get') return { domain: 'ha_tools_email', version: '2.5.0' };
      if (m.type === 'ha_tools_email/list_schedules') return { schedules };
      if (m.type === 'ha_tools_email/get_attempt_history') return { schema: 1, limit: 128, retention_days: 90, attempts: [] };
      return {};
    } };
  const card = w.document.createElement('ha-log-email'); card.setConfig({}); w.document.body.append(card); card.hass = hass; await settle();
  const visible = () => {
    // Text a user sees without opening a disclosure: leave out styles, scripts and closed <details> bodies.
    const out = [];
    const walk = node => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) { if (child.textContent.trim()) out.push(child.textContent.trim()); continue; }
        if (child.nodeType !== 1 || ['STYLE', 'SCRIPT', 'OPTION'].includes(child.tagName) || child.hidden) continue;
        if (child.tagName === 'DETAILS' && !child.open) { const summary = child.querySelector(':scope > summary'); if (summary) walk(summary); continue; }
        walk(child);
      }
    };
    walk(card.shadowRoot);
    return out.join(' | ');
  };
  const tab = async name => { card.setActiveTab(name); await settle(); };
  return { card, root: card.shadowRoot, visible, tab };
}

for (const file of SOURCES) for (const language of ['pl', 'en']) {
  const pl = language === 'pl';
  test(`${file} ${language}: levels, source and period read as words in the log list`, async t => {
    const f = await mount(t, file, language);
    const options = [...f.root.getElementById('log-severity').options].map(o => o.textContent);
    assert.deepEqual(options, pl ? ['Wszystkie', 'Błąd', 'Krytyczny', 'Ostrzeżenie'] : ['All', 'Error', 'Critical', 'Warning']);
    const cells = [...f.root.querySelectorAll('table.history-records tbody tr')].map(r => r.cells[0].textContent);
    assert.deepEqual(cells, pl ? ['Błąd', 'Ostrzeżenie'] : ['Error', 'Warning']);
    const summary = f.root.querySelector('[data-log-source-summary]').textContent;
    assert.match(summary, pl ? /Źródło: Dziennik Home Assistant · Wybrany okres: 24 h/ : /Source: Home Assistant log · Selected period: 24 h/);
    assert.doesNotMatch(f.visible(), /system_log|ERROR|WARNING|CRITICAL|agregat|aggregates|\b24h\b/);
  });

  test(`${file} ${language}: the support link speaks the view's language`, async t => {
    const f = await mount(t, file, language);
    const link = f.root.querySelector('.donate-section a');
    assert.equal(link.textContent, pl ? 'Dobrowolne wsparcie HA Tools' : 'Optional support for HA Tools');
    assert.equal(f.root.querySelector('.support-dismiss').getAttribute('aria-label'), pl ? 'Ukryj link wsparcia' : 'Dismiss support link');
  });

  test(`${file} ${language}: Send Now explains polling and the integration without jargon`, async t => {
    const f = await mount(t, file, language);
    await f.tab('send');
    const text = f.visible();
    assert.doesNotMatch(text, /ha_tools_email|persistent_notification|Polling|central config|centralna konfiguracja|ERROR w system_log|ERROR in system_log/);
    const intervals = [...f.root.querySelectorAll('option')].map(o => o.textContent).filter(x => /^\d/.test(x));
    assert.deepEqual(intervals.filter(x => /s$|min$/.test(x)), ['30 s', '1 min', '2 min', '5 min']);
  });

  test(`${file} ${language}: schedules say when the next e-mail goes out, technical details stay folded`, async t => {
    const f = await mount(t, file, language);
    await f.tab('schedule');
    const text = f.visible();
    assert.doesNotMatch(text, /IANA|DST|offset|ID:|htk-log-weekly|next fire|Next fire|Follows HA|Podąża za HA|efektywna|effective/);
    assert.match(text, pl ? /Następna wysyłka: / : /Next send: /);
    assert.match(text, pl ? /Wyłączony — bez terminu wysyłki/ : /Disabled — not scheduled/);
    const details = [...f.root.querySelectorAll('.server-schedule-list details')];
    assert.ok(details.length > 0 && details.every(d => !d.open), 'schedule details start folded');
    const folded = details.map(d => d.textContent).join(' ');
    assert.match(folded, pl ? /Strefa czasowa: Europe\/Warsaw/ : /Time zone: Europe\/Warsaw/);
    assert.match(folded, /ID: htk-log-weekly/);
  });

  test(`${file} ${language}: the History header names send history, not SMTP attempts`, async t => {
    const f = await mount(t, file, language);
    await f.tab('history');
    assert.doesNotMatch(f.root.querySelector('.header').textContent, /SMTP/);
    assert.match(f.root.querySelector('.header').textContent, pl ? /Historia wysyłek/ : /Send history/);
  });

  test(`${file} ${language}: before the first read the send history shows no count and nothing to discard`, async t => {
    const f = await mount(t, file, language);
    await f.tab('history');
    const heading = f.root.querySelector('.attempt-history h3').textContent;
    assert.doesNotMatch(heading, /\(\d+\)/, 'an unread history must not claim 0 attempts');
    assert.equal(f.root.getElementById('history-discard').disabled, true);
    f.root.getElementById('history-refresh').click(); await settle();
    assert.match(f.root.querySelector('.attempt-history h3').textContent, /\(0\)/);
    assert.equal(f.root.getElementById('history-discard').disabled, false);
  });

  test(`${file} ${language}: mail settings guidance names the menu path in plain words`, async t => {
    const f = await mount(t, file, language);
    f.card._hass = { ...f.card._hass, services: { ha_tools_email: { send: {} } } };
    await f.tab('schedule');
    const text = f.root.querySelector('.smtp-section').textContent;
    assert.match(text, pl ? /Ustawienia poczty zmienisz w Ustawieniach → Urządzenia oraz usługi/ : /Change the mail settings in Settings → Devices & services/);
    f.card._hass = { ...f.card._hass, services: {} }; f.card._render();
    assert.doesNotMatch(f.root.querySelector('.smtp-section').textContent, /SMTP/);
    assert.equal(f.root.querySelector('.donate-section').style.paddingLeft, '12px');
  });

  test(`${file} ${language}: the log refresh button looks enabled and reads in sentence case`, async t => {
    const f = await mount(t, file, language);
    const button = f.root.getElementById('log-refresh');
    assert.equal(button.disabled, false);
    assert.equal(button.textContent, pl ? 'Odśwież dane' : 'Refresh data');
    // The last .refresh-btn rule wins: no grey fill, no secondary text, readable size, visible outline.
    const css = [...f.root.querySelectorAll('style')].map(x => x.textContent).join('\n');
    const rule = [...css.matchAll(/(?:^|[\s}])\.refresh-btn\s*\{([^}]*)\}/g)].pop()[1];
    assert.doesNotMatch(rule, /background:\s*var\(--bento-border\)|color:\s*var\(--bento-text-secondary\)|font-size:\s*11px|border:\s*none/);
    assert.match(rule, /border:\s*1px solid/);
  });

  test(`${file} ${language}: Send now without HA Tools Email offers no send and explains the setup; with it the recipient is named`, async t => {
    const f = await mount(t, file, language);
    await f.tab('send');
    for (const c of ['daily', 'weekly', 'monthly']) assert.equal(f.root.getElementById(`btn-send-${c}`).disabled, true, `${c} without the integration`);
    assert.match(f.visible(), pl ? /Integracja HA Tools Email nie jest zainstalowana/ : /HA Tools Email integration is not installed/);
    assert.doesNotMatch(f.visible(), pl ? /Wysyła e-mail przez integrację/ : /Sends the e-mail through/);
    f.card._hass = { ...f.card._hass, services: { ha_tools_email: { send: {}, get_config: {} } } };
    f.card._render();
    assert.equal(f.root.getElementById('btn-send-daily').disabled, false);
    assert.match(f.root.querySelector('.info-card').textContent, pl ? /Odbiorca z ustawień HA Tools Email/ : /Recipient from the HA Tools Email settings/);
    f.card._centralRecipient = 'home@example.invalid'; f.card._render();
    assert.match(f.root.querySelector('.info-card').textContent, /home@example\.invalid/);
    f.card._pollingEnabled = true; f.card._pollingIntervalSec = 60; f.card._render();
    assert.match(f.visible(), pl ? /sprawdzanie co 1 min/ : /checking every 1 min/);
    assert.doesNotMatch(f.visible(), /\b60s\b/);
    f.card._pollingEnabled = false; f.card._render();
  });

  test(`${file} ${language}: the default title follows the language; a title from the card stays`, async t => {
    const f = await mount(t, file, language);
    assert.equal(f.root.querySelector('.header-title').textContent, pl ? 'Podsumowanie logów' : 'Log Email Summary');
    f.card.setConfig({ title: 'Mój dziennik' }); f.card.hass = f.card._hass; await new Promise(r => setTimeout(r, 30));
    assert.equal(f.root.querySelector('.header-title').textContent, 'Mój dziennik');
  });
}

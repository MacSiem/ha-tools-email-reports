'use strict';
// 4.10.3 kit fixes (classes found in Device Health 5.4.3 and Energy Optimizer 4.1.2 QA): each test fails on b1cf180.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const { readableBundle } = require('./helpers/readable-bundle.cjs');
// The served bundle is minified, so its source text is checked in the readable form of the same build.
const read = file => file === 'ha-tools-email-reports.js' ? readableBundle() : fs.readFileSync(path.join(ROOT, file), 'utf8');
const { createFormatUi } = require('../shared/ha-tools-format.js');
const { createCardLayoutV1 } = require('../shared/ha-tools-card-layout.js');
const SOURCES = ['ha-log-email.js', 'ha-tools-email-reports.js'];

test('K1: Log Email history and legacy schedules say "No data", never a raw "Unknown"', () => {
  for (const file of SOURCES) {
    const source = read(file);
    assert.match(source, /\{ manual: 'Manual', schedule: 'Scheduled', unknown: 'No data' \}/, file);
    assert.match(source, /\{ manual: 'Ręcznie', schedule: 'Harmonogram', unknown: 'Brak danych' \}/, file);
    assert.doesNotMatch(source, /unknown: 'Unknown'|unknown: 'Nieznane'|'Unknown state'/, file);
  }
});

test('K2: a 12-hour clock shows the hour like Home Assistant, a 24-hour clock keeps two digits', () => {
  const h12 = createFormatUi('en', 'UTC', { hourCycle: 'h12' }), h23 = createFormatUi('en', 'UTC', { hourCycle: 'h23' });
  assert.match(h12.clock('2026-01-01T21:00:00Z'), /^9:00\sPM$/u);
  assert.equal(h23.clock('2026-01-01T09:00:00Z'), '09:00');
  assert.match(h12.pointLabel('2026-01-01T21:00:00Z'), /[^0]9:00\sPM/u);
  for (const file of SOURCES) assert.match(read(file), /const hour = hourCycle === 'h11' \|\| hourCycle === 'h12' \? 'numeric' : '2-digit';/, file);
});

test('K4: preview and schedule buttons use the card button style; greyed ones look unavailable', () => {
  for (const file of SOURCES) {
    const source = read(file);
    assert.match(source, /\.card select, \.card input\[type="search"\], \.history-actions button, \.card #btn-refresh-preview \{ border: 1px solid var\(--bento-border\); border-radius: 8px;/, file);
    assert.match(source, /\.history-actions button:disabled, \.card #btn-refresh-preview:disabled \{ opacity: \.5; cursor: not-allowed; \}/, file);
    assert.match(source, /\.server-schedules button:disabled \{ cursor: not-allowed; color: var\(--bento-text-secondary\); opacity: \.5; \}/, file);
    // Mail preview size and theme buttons: border and background instead of the browser's button.
    assert.match(source, /data-mail-preview-\$\{group\}="\$\{value\}"[^`]*border:1px solid var\(--divider-color,#888\);border-radius:8px;background:var\(--card-background-color,#fff\);[^`]*\$\{disabled \? 'opacity:\.5;cursor:not-allowed' : 'cursor:pointer'\}/, file);
  }
});

test('K5: a button or tile name that is cut off has the full name in its title, in Log Email and the bundle', () => {
  const layout = createCardLayoutV1();
  const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  for (const variant of ['button', 'tile']) {
    const html = layout.renderSummary({ variant }, { icon: 'mdi:email', name: 'Raport logów "Dom"', value: '2', state: 'idle', actions: [] }, esc);
    assert.match(html, /<span class="hat-l-name" title="Raport logów &quot;Dom&quot;">/, variant);
  }
  for (const file of SOURCES) assert.ok(read(file).includes('<span class="hat-l-name" title="${esc(name)}">'), file);
});

test('the bundle carries Smart Reports 4.4.3 with its kit fixes', () => {
  const bundle = read('ha-tools-email-reports.js');
  assert.match(bundle, /Energy is not configured\. Set it up in Settings → Dashboards → Energy/);
  assert.match(bundle, /The HA Tools Email integration is not installed\. It adds the calendar report/);
});

// Smart Reports 4.4.2 c00f9c2 (SR-4, SR-5, SR-7, SR-8 and the export anomaly mark) reaches the bundle.
test('the bundle carries the Smart Reports 4.4.2 c00f9c2 fixes', () => {
  const bundle = read('ha-tools-email-reports.js');
  assert.match(bundle, /Negative steps are excluded\./, 'SR-4');
  assert.match(bundle, /anomaly_hours/, 'SR-4 export');
  assert.match(bundle, /_setBreakableName\(node, value\)/, 'SR-5');
  assert.match(bundle, /Energy statistic is missing or unusable\./, 'SR-7');
  assert.match(bundle, /HA Tools Email is off or not responding\. Turn it on in Settings → Devices & services\./, 'SR-8');
  assert.match(bundle, /type:'ha_tools_email\/subscribe_analysis_updates'/, 'SR-8 detection');
});

// Smart Reports 4.4.2 081f1f0: the calendar analysis view lives inside the bundled card (no separate copy here).
test('the bundle carries the Smart Reports 4.4.2 081f1f0 calendar view fixes', () => {
  const bundle = read('ha-tools-email-reports.js');
  assert.match(bundle, /toPrecision\(12\)/, 'kWh float noise is rounded to 12 significant digits');
  assert.match(bundle, /\.\\d\{10\}/, 'only long fractions are cleaned');
  assert.match(bundle, /\.energy-analysis-v53 th\{font-weight:600;overflow-wrap:break-word\}/, 'th wraps between words');
  assert.doesNotMatch(bundle, /\.energy-analysis-v53 th\{[^}]*overflow-wrap:anywhere/, 'th does not break inside words');
  const m = bundle.match(/const quantity = \(raw[^\n]*\n[^\n]*\n/);
  assert.ok(m, 'quantity() found');
  const clean = raw => String(Number(Number(raw).toPrecision(12)));
  assert.equal(clean('0.1999999999998856'), '0.2');
  assert.equal(clean('0.94200000000000724'), '0.942');
  assert.equal(clean('86.64'), '86.64');
});

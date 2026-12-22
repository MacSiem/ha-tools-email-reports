'use strict';
// 4.10.3 kit fixes (classes found in Device Health 5.4.3 and Energy Optimizer 4.1.2 QA): every
// reviewed change of the Log Email source, as [before, after] text. Golden renders and the
// before source of the style proofs apply exactly these, so nothing else may differ.
const KIT_FIXES = [
 // Disabled schedule buttons look unavailable.
 ['.server-schedules button:disabled { cursor: default; color: var(--bento-text-secondary); }',
  '.server-schedules button:disabled { cursor: not-allowed; color: var(--bento-text-secondary); opacity: .5; }'],
 // Refresh in the e-mail preview uses the card's button style instead of the browser's.
 ['.card select, .card input[type="search"], .history-actions button { border: 1px solid var(--bento-border); border-radius: 8px; padding: 8px; background: var(--bento-card); color: var(--bento-text); max-width: 100%; }',
  '.card select, .card input[type="search"], .history-actions button, .card #btn-refresh-preview { border: 1px solid var(--bento-border); border-radius: 8px; padding: 8px; background: var(--bento-card); color: var(--bento-text); max-width: 100%; }\n.history-actions button, .card #btn-refresh-preview { padding: 8px 12px; font: inherit; cursor: pointer; }\n.history-actions button:disabled, .card #btn-refresh-preview:disabled { opacity: .5; cursor: not-allowed; }'],
];
// Source-only changes (template code): rendered markup changes follow from them.
const KIT_SOURCE_FIXES = [
 ['style="min-height:44px;min-width:44px;padding:8px 12px;font:inherit;cursor:pointer">${label}</button>`;',
  'style="min-height:44px;min-width:44px;padding:8px 12px;font:inherit;border:1px solid var(--divider-color,#888);border-radius:8px;background:var(--card-background-color,#fff);color:var(--primary-text-color,#222);${disabled ? \'opacity:.5;cursor:not-allowed\' : \'cursor:pointer\'}">${label}</button>`;'],
 ["{ manual: 'Ręcznie', schedule: 'Harmonogram', unknown: 'Nieznane' }", "{ manual: 'Ręcznie', schedule: 'Harmonogram', unknown: 'Brak danych' }"],
 ["{ manual: 'Manual', schedule: 'Scheduled', unknown: 'Unknown' }", "{ manual: 'Manual', schedule: 'Scheduled', unknown: 'No data' }"],
 ["tr('Nieznany stan', 'Unknown state')", "tr('Brak danych', 'No data')"],
 ['<span class="hat-l-name"${tip(name)}>', '<span class="hat-l-name" title="${esc(name)}">'],
];
// 4.10.3 statematrix display fixes (Polish support link, level words, readable source and period,
// polling wording): reviewed source changes, generated as [before, after] whole lines.
KIT_SOURCE_FIXES.push(...require('../fixtures/v4103-display-source-fixes.json'));
// SR-3 (shared card layout 1.0.4 at ha-tools-shared e2128b9, accepted in Smart Reports 4.4.2 b6f7a2f):
// the module names a missing entity with its editor field label and shows Compact's notice whole, and
// Log Email delegates its notice to the module. Reviewed source changes as [before, after]: the module
// body as pinned at 353664b and now, then the two Log Email hunks of the SR-3 patch.
const SR3_SOURCE_FIXES = (() => {
  const fs = require('node:fs'), path = require('node:path'), { execFileSync } = require('node:child_process');
  const root = path.join(__dirname, '..', '..'), inline = text => text.split('// Node tests use the canonical factory;')[0].trimEnd();
  const before = inline(execFileSync('git', ['show', '353664b:shared/ha-tools-card-layout.js'], { cwd: root, encoding: 'utf8' }));
  const after = inline(fs.readFileSync(path.join(root, 'shared/ha-tools-card-layout.js'), 'utf8'));
  return [[before, after], ...require('../fixtures/v4103-sr3-source-fixes.json')];
})();
// The rendered form of the legacy schedule state label in earlier golden renders.
const KIT_RENDER_FIXES = [['<p>Unknown state</p>', '<p>No data</p>'], ['<p>Nieznany stan</p>', '<p>Brak danych</p>']];
// 4.10.3: the log refresh button looks like the enabled button it is, and reads "Refresh data".
KIT_RENDER_FIXES.push(['.refresh-btn { background: var(--bento-border); border: none; border-radius: 6px; padding: 4px 10px; font-size: 11px; color: var(--bento-text-secondary); cursor: pointer; font-weight: 500; }',
  '.refresh-btn { background: var(--bento-card); border: 1px solid var(--bento-border); border-radius: 6px; padding: 6px 12px; font-size: 13px; color: var(--bento-text); cursor: pointer; font-weight: 600; }'],
  ['Refresh Data', 'Refresh data'],
  // The household full card shows the counts a member can read instead of an administrator notice
  // (golden cases: household-pl with 3 errors / 2 warnings, household-en-legacy-compact without counters).
  ['<p>Dziennik systemowy i wysyłanie raportów są dostępne tylko dla administratora.</p>', '<p data-log-household="">3 błędy i 2 ostrzeżenia w ostatnich 24 h</p>'],
  ['<p>System logs and report controls require an administrator.</p>', '<p data-log-household="">No data for the last 24 h</p>']);
// The rendered form of the display fixes in earlier golden renders, per language of the render.
const DISPLAY_RENDER_FIXES = {
 en: [['>ERROR</option>', '>Error</option>'], ['>CRITICAL</option>', '>Critical</option>'], ['>WARNING</option>', '>Warning</option>'],
  ['Source: system_log/list', 'Source: Home Assistant log'], ['Selected period: 24h', 'Selected period: 24 h'],
  ['Limit max_entries:', 'Card row limit (max_entries):'], [' · Display timezone: ', ' · Time zone: '],
  ['Retained aggregates; completeness of history unknown', 'Home Assistant keeps only recent entries'],
  ['Current sensor snapshot; historical coverage unavailable', 'Current counters only, no history'],
  ['Wall time uses an IANA timezone. A missing stored timezone follows Home Assistant. DST gap: nonexistent wall time shifts forward by the offset change. Repeated time: the first (earlier) occurrence, once. Day 29–31 in a shorter month: the last day.',
   'The send time uses the Home Assistant time zone unless the schedule has its own. When clocks change, a time that does not exist moves one hour forward, and a repeated time sends once. Day 29–31 in a shorter month means the last day of the month.'],
  ['SMTP attempt history\n', 'Send history\n'],
  ['Sends email directly via ha_tools_email (central config). No separate automations required.', 'Sends the e-mail through the HA Tools Email integration with its mail settings. No separate automations required.']],
 pl: [['>ERROR</option>', '>Błąd</option>'], ['>CRITICAL</option>', '>Krytyczny</option>'], ['>WARNING</option>', '>Ostrzeżenie</option>'],
  ['Źródło: system_log/list', 'Źródło: Dziennik Home Assistant'], ['Wybrany okres: 24h', 'Wybrany okres: 24 h'],
  ['Limit max_entries:', 'Limit wierszy karty (max_entries):'], [' · Strefa widoku: ', ' · Strefa czasowa: '],
  ['Zachowane agregaty; kompletność historii nieustalona', 'Home Assistant przechowuje tylko ostatnie wpisy'],
  ['Bieżący odczyt sensora; brak pokrycia historii', 'Tylko bieżące liczniki, bez historii'],
  ['<span class="header-title">Log Email Summary</span>', '<span class="header-title">Podsumowanie logów</span>'],
  ['<strong>Log Email Summary</strong>', '<strong>Podsumowanie logów</strong>'],
  ['Godzina dotyczy strefy IANA. Brak zapisanej strefy podąża za strefą Home Assistant. Luka DST: nieistniejąca godzina przesuwa się do przodu o zmianę offsetu. Powtórzona godzina: pierwszy (wcześniejszy) termin, jeden raz. Dzień 29–31 w krótszym miesiącu: ostatni dzień.',
   'Godzina wysyłki dotyczy strefy czasowej Home Assistant, chyba że harmonogram ma własną. Przy zmianie czasu godzina, której nie ma, przesuwa się o godzinę do przodu, a powtórzona wysyła raz. Dzień 29–31 w krótszym miesiącu oznacza ostatni dzień miesiąca.'],
  ['Historia prób SMTP\n', 'Historia wysyłek\n'],
  ['Wysyła email bezpośrednio przez ha_tools_email (centralna konfiguracja). Nie wymaga osobnych automatyzacji.', 'Wysyła e-mail przez integrację HA Tools Email z jej ustawieniami poczty. Nie wymaga osobnych automatyzacji.'],
  ['>Optional support for HA Tools</a><button type="button" class="support-dismiss" aria-label="Dismiss support link"',
   '>Dobrowolne wsparcie HA Tools</a><button type="button" class="support-dismiss" aria-label="Ukryj link wsparcia"']],
};
// Both languages: the support link lines up with the card content instead of touching its edge.
const FOOTER_PADDING = ['style="margin:8px 0 0;padding:4px 0;background:none;border:0;box-shadow:none;min-height:0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;flex-direction:row;justify-content:flex-start;text-align:left"><a href="https://buymeacoffee.com/macsiem"',
  'style="margin:8px 0 0;padding:4px 12px;background:none;border:0;box-shadow:none;min-height:0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;flex-direction:row;justify-content:flex-start;text-align:left"><a href="https://buymeacoffee.com/macsiem"'];
DISPLAY_RENDER_FIXES.en.push(FOOTER_PADDING,
  ['Change in <b><a href="/config/integrations/integration/ha_tools_email">Settings', 'Change the mail settings in <b><a href="/config/integrations/integration/ha_tools_email">Settings'],
  ['then set up SMTP in Configure.', 'then set up mail in <b>Configure</b>.']);
DISPLAY_RENDER_FIXES.pl.push(FOOTER_PADDING,
  ['Zmień w <b><a href="/config/integrations/integration/ha_tools_email">Ustawienia →', 'Ustawienia poczty zmienisz w <b><a href="/config/integrations/integration/ha_tools_email">Ustawieniach →'],
  ['dodaj w <a href="/config/integrations">Urządzenia oraz usługi</a>, następnie ustaw SMTP w Konfiguruj.', 'dodaj w <a href="/config/integrations">Ustawieniach → Urządzenia oraz usługi</a>, a potem ustaw pocztę w <b>Konfiguruj</b>.']);
const renderLanguage = html => /Przegląd|Ostrzeżenia|Harmonogram|Dziennik systemowy/.test(html) ? 'pl' : 'en';
const applyFixes = (text, list) => list.reduce((out, [from, to]) => out.split(from).join(to), text);
// 4.10.4: plain wording (tests/fixtures/v4104-texts.json, reviewed [before, after] pairs), the labelled exact
// time and the style of the "Show more" row. Longest text first, so a short text never cuts into a longer one.
const V4104_TEXTS = require('../fixtures/v4104-texts.json').filter(([from]) => from.length > 9).sort((a, b) => b[0].length - a[0].length);
const V4104_RENDER_FIXES = [
 ['.server-schedule-actions { display: flex; flex-wrap: wrap; gap: 8px; }', '.server-schedule-actions { display: flex; flex-wrap: wrap; gap: 8px; }\n.server-schedule-more { align-items: center; margin-block: 12px; }\n.server-schedule-more p { margin: 0; }'],
 ['      <p>No data for log schedules.</p>', '      \n      <p>You have no schedules yet. Create the first one with “New schedule”.</p>'],
 ['      <p>Brak danych harmonogramów dziennika.</p>', '      \n      <p>Nie masz jeszcze harmonogramów. Utwórz pierwszy przyciskiem „Nowy harmonogram”.</p>'],
];
const applyRenderFixes = html => {
 const language = renderLanguage(html), list = applyFixes(html, DISPLAY_RENDER_FIXES[language]);
 const exact = ['<p>ISO: ', language === 'pl' ? '<p>Dokładny czas (UTC): ' : '<p>Exact time (UTC): '];
 return applyFixes(html.includes('.server-schedule-more {') ? list : applyFixes(list, V4104_RENDER_FIXES), [...V4104_TEXTS, exact]);
};
module.exports = { KIT_FIXES, KIT_SOURCE_FIXES, SR3_SOURCE_FIXES, KIT_RENDER_FIXES, DISPLAY_RENDER_FIXES, applyFixes, applyRenderFixes };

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
// The rendered form of the legacy schedule state label in earlier golden renders.
const KIT_RENDER_FIXES = [['<p>Unknown state</p>', '<p>No data</p>'], ['<p>Nieznany stan</p>', '<p>Brak danych</p>']];
// The rendered form of the display fixes in earlier golden renders, per language of the render.
const DISPLAY_RENDER_FIXES = {
 en: [['>ERROR</option>', '>Error</option>'], ['>CRITICAL</option>', '>Critical</option>'], ['>WARNING</option>', '>Warning</option>'],
  ['Source: system_log/list', 'Source: Home Assistant log'], ['Selected period: 24h', 'Selected period: 24 h'],
  ['Limit max_entries:', 'Card row limit (max_entries):'], [' · Display timezone: ', ' · Time zone: '],
  ['Retained aggregates; completeness of history unknown', 'Home Assistant keeps only recent entries'],
  ['Current sensor snapshot; historical coverage unavailable', 'Current counters only, no history']],
 pl: [['>ERROR</option>', '>Błąd</option>'], ['>CRITICAL</option>', '>Krytyczny</option>'], ['>WARNING</option>', '>Ostrzeżenie</option>'],
  ['Źródło: system_log/list', 'Źródło: Dziennik Home Assistant'], ['Wybrany okres: 24h', 'Wybrany okres: 24 h'],
  ['Limit max_entries:', 'Limit wierszy karty (max_entries):'], [' · Strefa widoku: ', ' · Strefa czasowa: '],
  ['Zachowane agregaty; kompletność historii nieustalona', 'Home Assistant przechowuje tylko ostatnie wpisy'],
  ['Bieżący odczyt sensora; brak pokrycia historii', 'Tylko bieżące liczniki, bez historii'],
  ['<span class="header-title">Log Email Summary</span>', '<span class="header-title">Podsumowanie logów</span>'],
  ['<strong>Log Email Summary</strong>', '<strong>Podsumowanie logów</strong>'],
  ['>Optional support for HA Tools</a><button type="button" class="support-dismiss" aria-label="Dismiss support link"',
   '>Dobrowolne wsparcie HA Tools</a><button type="button" class="support-dismiss" aria-label="Ukryj link wsparcia"']],
};
const renderLanguage = html => /Przegląd|Ostrzeżenia|Harmonogram|Dziennik systemowy/.test(html) ? 'pl' : 'en';
const applyFixes = (text, list) => list.reduce((out, [from, to]) => out.split(from).join(to), text);
const applyRenderFixes = html => applyFixes(html, DISPLAY_RENDER_FIXES[renderLanguage(html)]);
module.exports = { KIT_FIXES, KIT_SOURCE_FIXES, KIT_RENDER_FIXES, DISPLAY_RENDER_FIXES, applyFixes, applyRenderFixes };

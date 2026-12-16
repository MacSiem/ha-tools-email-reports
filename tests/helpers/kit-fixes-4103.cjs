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
// The rendered form of the legacy schedule state label in earlier golden renders.
const KIT_RENDER_FIXES = [['<p>Unknown state</p>', '<p>No data</p>'], ['<p>Nieznany stan</p>', '<p>Brak danych</p>']];
const applyFixes = (text, list) => list.reduce((out, [from, to]) => out.split(from).join(to), text);
module.exports = { KIT_FIXES, KIT_SOURCE_FIXES, KIT_RENDER_FIXES, applyFixes };

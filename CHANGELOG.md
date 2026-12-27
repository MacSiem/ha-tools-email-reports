# Changelog — HA Tools — Email & Reports

## 4.10.4 (2026-12-22)

- Clarified the product map, HACS integration installation, manual resource cache version and live-alert limitations; updated the banner for Log Email and Smart Reports.
- Live error alerts keep pending entries between polls, rotate failed attempts and bound the queue to 1,000 entries and one hour. Checking remains browser-based and delivery is not guaranteed.
- The card file is about 28% smaller (685 kB instead of 959 kB). The readable source files are in the repository.
- **Many schedules:** the **Schedule** tab shows 25 schedules at a time with **Show more** and a counter ("Shown 25 of 120"). The page does not jump when you show more. **Edit** and **New schedule** now bring the edit form into view, and **Cancel** takes you back to the schedule you were editing. A list of more than 500 schedules can be shown too. This works with every supported version of HA Tools Email.
- **HA Tools Email installed but not running:** the card now says so and tells you what to do (**Settings → Devices & services → HA Tools Email**, then reload it, turn it on or add it again) in schedules, previews, the send history, **Send now** and the test email, instead of a general error. Household members are asked to turn to an administrator. The full message needs HA Tools Email 2.5.1.
- **Simpler texts** in English and Polish in Log Email: schedules, preview, send results and the send history now use everyday words.
- The Smart Reports card in this bundle is now Smart Reports 4.4.3, with simpler texts and clear messages when a household member has no access to the energy data. See the Smart Reports changelog for details.

**Fixed**

- The email preview shows the report period in the report's own time zone. Before, a browser in another time zone could show the period starting at a wrong hour or on a wrong day.
- The preview of older HA Tools Email versions names its source **Home Assistant log** instead of "system_log".

## 4.10.3 (2026-12-20)

- Small Log Email cards in a warning or error state get a light background tint in the state colour (amber or red), not only a coloured icon. It covers Button, Tile and Compact and also `appearance: flat`; the tint is mixed from the theme's `--warning-color` and `--error-color` so the text keeps readable contrast in light and dark themes, and themes can override it with `--ha-tools-warn-tint` and `--ha-tools-error-tint`. This comes from the shared HA Tools card layout 1.0.4.
- Compact keeps one height for every user and width: a household member's Compact Log Email card, which has no **Send now**, keeps an empty space where the button would be. Long text on Compact shows its full wording in a tooltip.
- When an entity named in the card (`tap_entity`, or the `entity` of a more-info tap, hold or double tap) no longer exists, for example after a rename, the card names it and says what to do: administrators edit the card and pick an existing entity, household members ask an administrator. The full card shows it above the card, Compact as a notice line of its own, Button and Tile as **Entity not found** with the full text in the tooltip, in English and Polish.
- The missing-entity notice names the card field that holds the entity with the visual editor's label in the view's language, for example "sensor.old_meter (entity for details)" or "light.gone (akcja przytrzymania)", instead of the YAML key (`tap_entity`, `hold_action.entity`), and uses the plural when several entities are missing. On Compact the whole notice wraps on its own line below the card's line instead of being cut off by an ellipsis on the one-line summary; the card's own line stays. This comes from the shared HA Tools card layout 1.0.4 (ha-tools-shared e2128b9), the same change as in Smart Reports 4.4.2.
- Style rules for elements the Log Email card never shows were removed (15.8 kB); nothing changes on screen because of it.
- Bundle Smart Reports card 4.4.2, built from the same source as the standalone Smart Reports 4.4.2 (its `src/ha-smart-reports.js`; the standalone release serves a minified file of it): the same background tint for warnings and errors (the card no longer adds its own), and a missing or renamed entity named on the card with what to do. See the Smart Reports changelog for details.
- The bundle carries the shared HA Tools card layout 1.0.4 once for both cards.

**Fixed**

- Log Email says **No data** (Polish: **Brak danych**) where the send history or an older schedule automation showed a raw "Unknown" / "Nieznane" or "Unknown state".
- Times on a 12-hour clock show the hour like Home Assistant ("9:00 PM", not "09:00 PM"); 24-hour times stay "09:00".
- **Refresh** in the e-mail preview and the **Phone / Desktop / Light / Dark** preview buttons use the card's button style instead of the browser's, and greyed schedule, history and preview buttons look unavailable.
- A name that is cut off on a Button or Tile shows in full when you point at it. (The same change goes to the shared card layout module, ha-tools-shared 1.0.4.)
- Log Email reads as words in the view's language: levels are **Error**, **Critical** and **Warning** (Polish: **Błąd**, **Krytyczny**, **Ostrzeżenie**) instead of ERROR / WARNING, the log list names its source **Home Assistant log** (Polish: **Dziennik Home Assistant**) instead of "system_log/list" and the period "24 h" instead of "24h", and the default title (Polish: **Podsumowanie logów**) and the support link are in Polish in the Polish view.
- Log Email History no longer shows "(0)" and an active **Discard read** button before the send history has been read, the mail settings hint names the menu path in plain words (Polish: "w Ustawieniach → Urządzenia oraz usługi") without "SMTP", and the support link lines up with the card content. The log **Refresh data** button no longer looks disabled.
- Household members no longer see an "administrator only" notice in Log Email: the full card shows the error and warning counts of the last 24 hours they can already read (Polish: "3 błędy i 2 ostrzeżenia w ostatnich 24 h"), and without counters both the full and the small card say **No data** (Polish: **Brak danych**). When Energy Optimizer is missing, the Energy Email card tells a household member only that the energy report will appear once it is installed, without install steps they cannot carry out.
- A narrow Log Email Button or Tile (below 240 px, for example 6 of 12 columns in a four-column Sections view) with a missing entity says **Entity not found** (Polish: **Nie znaleziono encji**) instead of leaving only the error count next to the warning tint, like Smart Reports does.
- When the HA Tools Email integration is installed but its mail settings are not, the Log Email card no longer says "HA Tools Email available" with working send buttons: it says **Mail is not set up** (Polish: **Poczta nie jest skonfigurowana**), links to the integration's **Configure** page and keeps **Send test** and the report buttons off until the mail server is set.
- Log Email **Send now** without the HA Tools Email integration no longer offers send buttons that cannot work: they are disabled and the card explains how to add the integration. With the integration it names the recipient from the HA Tools Email settings instead of an empty box, and live error checking reads "every 1 min" instead of "60s".
- Log Email schedules show **Next send** (Polish: **Następna wysyłka**) and the time zone in plain words; the schedule ID and the exact server time are under **Time details**, and the daylight-saving note no longer uses terms such as IANA or DST. The History header says **Send history** (Polish: **Historia wysyłek**).
- **Send Now** describes live error checking and the HA Tools Email integration without internal names ("persistent_notification", "ha_tools_email"), and the check intervals read "30 s", "1 min" instead of "30s", "1min".
- Bundle Smart Reports card 4.4.2 with its fixes: **No data** on Button and Tile, the 12-hour time, "Energy is not configured" with **Settings → Dashboards → Energy**, a not-installed HA Tools Email named as such with how to install it, and styled **Close** and household access buttons, relative times in words ("3 min ago", Polish "3 min temu"), no dash for a missing cost, Polish plurals, domain names instead of ids, English status words instead of raw keys, a short **Missing entity** line on narrow Button and Tile, kWh to three places and entity names in the calendar report, and a household member asked to turn to an administrator when Energy is not configured.
- Bundle Smart Reports 4.4.2 with its later fixes: one negative hour on an energy meter no longer empties the whole period (only that hour is left out and the day reads "Anomaly: excluded 1 h", also in the JSON and CSV export), a selected energy statistic that does not exist is named instead of "Recorder statistics are unavailable", household access and the calendar report say when HA Tools Email is not responding or turned off instead of an empty section, and long path-like names in Automations wrap after their slashes.
- Bundle the final Smart Reports 4.4.2 (081f1f0) with its fixes SR-4 to SR-10: HA Tools Email is told apart as not installed, turned off or not answering in Settings and the calendar report (a household member is asked to turn to an administrator), the calendar tables wrap headers only between words, a period change while the comparison is loading no longer shows "Couldn't load energy statistics", and kWh differences and sums no longer show floating-point noise (the "Unmeasured" change reads "+0.2 kWh", Polish "+0,2 kWh", not "+0.1999999999998856 kWh"). The calendar analysis view is part of the bundled Smart Reports file; this repository has no separate copy of it.
- The bundled Smart Reports and a standalone Smart Reports 4.4.2 resource can both be loaded: whichever loads first is used and the other stays silent. Only a different Smart Reports version leaves a note in the browser console.

## 4.10.2 (2026-12-07)

- Log Email shows its title once in the window that opens from Button, Tile and Compact. The window is titled with the card's `name`, then its `title`, then **Logs**, and the full card inside it leaves out its own icon and title; the 24-hour line, the badge and the tabs stay. The new `show_title: false` option does the same on a full card.
- That window keeps keyboard focus inside while it is open, leaves the dashboard behind it inert, and returns focus to the small card even when the card refreshed meanwhile. Button and Tile follow the Bubble Card button more closely (icon circle, text sizes and the theme's button shadow).
- Household members (users who are not administrators) see the Log Email values from the HA Tools Email entities and no administrator control; the small card and its window send no administrator request.
- Log Email cards without a size (`variant`) look exactly as in 4.10.1.
- Bundle Smart Reports card 4.4.1, byte-identical to the standalone Smart Reports 4.4.1 release: a tap on Tile and **Open report** on Compact open the full report in a window instead of growing the card in place, the Tile now looks like the Button and Bubble Card's button, the report title shows once in the window, and household members no longer see the administrator-only **Open Energy configuration** link. See the Smart Reports changelog for details.
- The bundle carries the shared HA Tools card layout 1.0.3 once for both cards.

## 4.10.1 (2026-12-06)

- Log Email says which errors and warnings it counts: the small sizes mark the HA Tools Email counters as the last 24 h, and the full card header shows those 24-hour counts above the current Home Assistant log numbers.

## 4.10.0 (2026-12-06)

- Log Email has card sizes: `variant: button`, `tile`, `compact` or `full`, with `appearance`, `accent`, `name`, `icon` and tap, hold and double-tap actions from the shared HA Tools card layout. Tapping a small card opens the full card in a dialog (Esc and browser back close it; full screen on phones). Configurations without `variant` render exactly as in 4.9.7.
- The small sizes show Logs: errors in the last 24 hours, warnings and the next log report, red for errors or a report delivery problem and amber for warnings. With HA Tools Email 2.5.0+ the values come from its entities, so household members see them without administrator requests. With an older integration the administrator's card reads today's system log; members see that access is limited.
- **Send now** on the small sizes for administrators only, through `ha_tools_email.send_now` (HA Tools Email 2.5.0+), after a confirmation that names the log schedule.
- `tabs` and `default_tab` limit the full Log Email card; `show_header: false` hides its heading. The retired `show_errors` and `show_warnings` keys are still accepted and ignored.
- The Log Email editor uses Home Assistant's form (size, title, recipient, tabs, appearance, interactions) and keeps the saved YAML minimal. A new card no longer starts with a placeholder e-mail address.
- New-error alerts create one Home Assistant notification per event. Several Log Email cards, re-renders or browser tabs now replace that notification instead of adding copies.
- Log schedules follow the shared HA Tools schedule module; HA Tools Email never returns delivery channels for log schedules.
- The bundle carries the shared card layout module once, inside the bundle's own scope. Smart Reports and Log Email each keep their own copy as standalone resources; the bundle verifies both against the pinned module and drops the duplicates.
- Bundle Smart Reports 4.4.0, the standalone Smart Reports release: a Button size and Tile and Compact on the shared card layout, with today's energy, cost and tariff zone from the HA Tools Email energy sensors in the Energy Optimizer 4.1.0 format. The vendored file is byte-identical to that release; see the Smart Reports changelog for details.

## 4.9.7 (2026-12-05)

- Bundle Smart Reports 4.3.2, byte-identical to the standalone Smart Reports release, which is the primary home of that card. Earlier 4.9.x bundles contained an older Smart Reports copy labelled 4.3.0. Calendar improvements that first shipped in that copy (known readings, matched comparison, fixed fees kept separate, data gaps, missing grid meter notice, known readings in exports) are part of Smart Reports 4.3.2, which also reads Recorder statistics less often and avoids theme re-checks on every update. It also keeps its message steady when the Energy Dashboard is not configured instead of flashing **Loading** on state changes.
- Log Email no longer rebuilds the Schedule tab on every Home Assistant update. Fields you are editing, focus and open sections stay put; legacy automation states and next-run times still update.
- Log Email reads theme colours only when the Home Assistant theme or dark mode changes.
- Each card appears once in the card picker, even when the bundle and a standalone card resource are both loaded.
- The README starts with a short table of the cards in this bundle, their versions and what they need; release history lives in this changelog.

## [4.9.6] - 2026-12-04

- Keep the Energy Optimizer installation message in place as Home Assistant updates while the optional card is missing. The message still follows language changes.

## [4.9.5] - 2026-11-24

- Move actual Energy measurement gaps into a discreet data detail.

## [4.9.4] - 2026-11-18

- Allow more time for monthly Energy previews and accept native report period boundaries.

## [4.9.3] - 2026-11-18

- Include available Energy readings, costs and source coverage in Calendar CSV and JSON exports; keep the full household balance separate.

## [4.9.2] - 2026-11-03

- Search retained log messages, sources and levels before the card display limit without changing reports or sends.
- Allow selecting and copying the full retained log details, including entries without a timestamp.

## [4.9.1] - 2026-11-03

- Show concise Log Digest diagnostics with a full local disclosure and keep undated entries separate from selected-period counts.

## [4.9.0] - 2026-10-21

- Bundle the exact Smart Reports 4.3.0 source, including the optional authorized HA Energy calendar, historical rates and scoped cost comparisons, room/floor/device views and reviewed calendar exports.
- Add Smart Tile/Compact/Full layouts, selected initial tab, an independently owned full report window, safe native dashboard previews/Add/Undo and Polish/English full-view help.
- Keep standalone Recorder reports and existing Log Email behavior. Both standalone Smart and this bundle provide the same Smart implementation in either resource load order. Preserve report-window width and current-opener focus, and keep narrow tab labels whole. Include a current Polish setup and usage guide.
- Reset unsupported calendar comparisons on period changes, including year-ago to Day, so report and date controls remain available.

## [4.8.0] - 2026-10-17

- Summarize retained log source, selected period, observed range and honest coverage; keep full limitations in collapsed native details and missing/partial warnings visible.
- Format log dates, server next instants with offset and relative time, SMTP history, browser snapshots and preview headers using HA profile preferences. Preserve raw timestamps, server calendar authority and server-composed mail content.
- Collapse inactive legacy controls, warn only for enabled automations, and preserve disclosure state, keyboard focus and action feedback within the current user context.
- Rebind read controllers when Lovelace reattaches a card, so schedules and manual previews work without waiting for another Home Assistant state update.

## [4.7.1] - 2026-10-16

- Start the first Log Email read when the mounted card becomes available to an online administrator, including a later login or reconnection.
- Keep one occupied initial/display log read until it settles. Discard stale user, connection, role and detached results, then resume an unfinished first load without requiring another Home Assistant update.
- Keep current empty, invalid and failed responses settled; manual refresh remains available without adding polling or retrying sends. Preserve the optional alert interval and discard stale alert reads after a user, connection, role or mount change.
- Treat a fallback sensor with no readable record lists as unavailable, while preserving known empty lists and zero counts.

## [4.7.0] - 2026-10-16

- Preview the actual backend-composed email in an isolated frame, with daily, weekly and monthly choices and explicit rolling or completed calendar periods. Opening or refreshing a preview never sends mail.
- Send Log reports through the same backend composer and period selection; list filters and stale browser snapshots cannot change the report. Requires stable HA Tools Email 2.3.0+ for the new mail contract.
- Show readable period labels and local dates with timezone, source and partial-data limitations. Preserve raw-request single-flight, administrator gates, focus and unconfirmed outcomes without automatic retry.
- Keep the existing server schedule editor and its 2.2 summary-preview compatibility, Smart Reports 4.2.0 and the Energy Optimizer wrapper.

## [4.6.1] - 2026-10-15

- Clear Smart Reports measurements and device details immediately when the Home Assistant user, connection or timezone changes, including disconnection. Keep locale and theme changes on the current measurements.

## [4.6.0] - 2026-10-15

- Add severity, source and period filters to retained log views, with separate unique-problem and HA occurrence counts, stable aggregate deduplication, explicit limits and sensor fallback limitations. Show repetition counts before expanding narrow records. Display filters explicitly leave manual email content unchanged.
- Manage daily, weekly and monthly server log schedules with a chosen wall time, weekday or month day and IANA timezone. Drafts start disabled; previews are read-only, and a separate matching readback confirms saves.
- Require confirmed HA Tools Email 2.2.0+ calendar support before mutation; older backends cannot silently discard the selected day or timezone. Existing automation controls remain independent and warn about duplicate sending.
- Separate bounded SMTP attempt history from browser-local count snapshots. SMTP acceptance remains distinct from inbox delivery; private mail content and raw errors are absent from attempt metadata.
- Include the exact Smart Reports 4.2.0 source, previous-period comparison, device search, measured cost breakdowns and reviewed local JSON/CSV exports. Keep Energy Email as the compatibility wrapper for Energy Optimizer.
- Apply shared result states, responsive card layouts, touch targets and focus-preserving editors and actions.

## [4.5.3] - 2026-10-11

- Update vendored Smart Reports to the exact 4.1.2 source. The bundle now retains measured consumption/cost summaries with partial history and provides the current Summary, Devices and Costs views, regardless of which card resource loads first.
- A fresh Home Assistant instance without Energy preferences now shows configuration guidance; real Recorder and other preferences errors retain Retry.
- Exercise recorded subtotals, same-period refresh, daily history, labels and separate cost coverage directly in both the vendored source and generated bundle.

## [4.5.2] - 2026-10-08

- Correct the Dashboard minimum to Home Assistant Core 2024.5.0, matching the service-response frontend API used for the central Log Email recipient.
- Document the separate Core 2024.7.0 requirement of HA Tools Email and the independent Energy Optimizer dependency.
- Date the already published 4.5.1 notes. Card behavior, settings, data, exports and embedded component sources are unchanged.

## [4.5.1] - 2026-10-05

- Keep Energy Email compatibility cards at their natural Sections height while Energy Optimizer loads, so later cards remain below the report.

- Guide missing Log Email integrations through HACS installation and Add integration before SMTP Configure, in English and Polish.

- Keep schedule states, SMTP settings links, report badges and action labels readable in light and dark themes.

- Keep log email excerpts valid UTF-8 when the 200 UTF-16-unit limit crosses an emoji; retain escaping and replace malformed input surrogates.

- Use the Home Assistant profile language for Log Email and vendored Smart Reports. Translate Smart Reports views and correct Polish log counts such as “1 błąd” and “2 błędy” without changing report data or export fields.

- Clarify that Log Email toggles existing daily/weekly automations; their action supplies its own subject/body and cannot use the card's cached log snapshot. Energy Email scheduling remains in Energy Optimizer.

- Build weekly Log Email digests from retained entries in the actual seven-day window, exclude future timestamps, and withhold weekly sends when only a current fallback sensor snapshot is available. Disclose Home Assistant retention and card entry limits.

- Block repeated Log Email sends while a report is pending; disable both send buttons and restore them after success or failure.

- Show missing Smart Reports automation trigger timestamps as Never, without inventing a Unix-epoch age.

- Count Smart Reports automation triggers since Home Assistant local midnight, including long DST days, and exclude future timestamps.

- Sync canonical Smart Reports status contrast with the rendered Home Assistant card background, including custom dark themes and reconnects.

- Vendor the exact Smart Reports completed-hour boundary fix; require complete energy coverage and preserve an empty forward range before the first hour.
- Test the same period cases directly in standalone and generated bundle runtimes.

- Keep household users from reading administrator logs through the Log Email card; unavailable logs show an explicit state and an empty digest cannot be sent.
- Escape log content before rendering; keep Smart Reports at natural height in Sections and use compact administrator-only support links.
- Sync the vendored Smart Reports 4.0.1 source and regenerate the bundle with exact source digests.

## 4.5.0 (2026-09-24)

- Energy Email moved: `custom:ha-energy-email` is now maintained only in Energy Optimizer (HACS default). This plugin no longer ships its own copy, which removes the race where whichever bundle loaded first decided which version of the card you got.
- Existing `custom:ha-energy-email` cards keep working through a thin wrapper: with Energy Optimizer 3.5.0+ installed they render its card (in either load order); without it they show how to install Energy Optimizer.
- Tests cover both load orders, the missing-optimizer state and bundle parity.

## 4.4.0 (2026-09-24)

- The SMTP hints in the Log Email and Energy Email cards now link to **Settings → Devices & services → HA Tools Email → Configure** (HA Tools Email 2.1.0) instead of the retired "HA Tools → Settings → Email/SMTP" panel, and no longer suggest configuring an SMTP notify service.
- When the HA Tools Email integration is missing, the cards explain how to install and set it up.

## 4.3.0 (2026-09-01)

- Smart Reports now uses exact Home Assistant Energy Dashboard or explicit Recorder statistics, local-calendar periods, root-only totals and nested `included_in_stat` device rows.
- Smart Reports cost now prefers actual cost statistics and otherwise requires an explicit non-negative rate and currency; the old fabricated default rate and current-state fallback were removed.
- Smart Reports adds complete loading/configuration/error/no-data/partial states, latest-request-wins lifecycle guards, schema-v2 JSON and flat formula-safe CSV.
- The vendored Smart Reports source is byte-identical to the standalone canonical source; a pinned source digest and deterministic bundle check are now covered by tests without requiring a sibling checkout.
- Current Smart Reports screenshots remain pending a fresh in-app browser visual-QA run; no public image was regenerated in this remediation.
- Smart Reports now validates role metadata/currency, preserves per-source evidence in partial UI/JSON/CSV, supports current Energy preference names, excludes invalid total relationships and rejects detached Recorder buckets.
- Restored safe Smart Reports Title/Currency editor controls and per-instance tab selection; an all-disabled card performs no HA requests.
- Bundle provenance now covers all three source owners/paths/versions/digests, validates every input before deterministic generation, and CI runs both JavaScript and Python tests.

## 4.2.3 (2026-08-28)

- Isolation: persistence is now card-local in each source and bundled IIFE, removing `window._haToolsPersistence` load-order coupling while retaining existing localStorage keys.
- Isolation: removed document-wide sibling-card injectors and all shared global escape-helper/discovery dependencies from the three cards and development bundle.
- Isolation: each card renders its own support footer in its own shadow root, with no panel/discovery runtime dependency.
- Isolation: each source and bundled IIFE owns its Bento CSS and ignores any pre-existing `window.HAToolsBentoCSS` value.
- Security: every runtime value uses a local String-before-escape helper.

## 4.2.2 (2026-07-18)

- Fix (log-email): the Schedule tab no longer shows a dead Enable button for automations the card cannot create. When the daily/weekly automation does not exist it now shows Not created with a short note explaining how to add one (the log-email card sends the digest but, unlike energy-email, does not write the schedule automation itself).

## 4.2.1 (2026-07-18)

- Fix (UI): responsive tab bar, donate-footer anti-flicker, and section accent-dot alignment. This bundle was missed by the earlier family-wide UI fix waves; all three fixes are now applied to each of the three bundled cards.

## [4.2.0] - 2026-07-12

- Fix (packaging): the HACS-delivered file is now a true single-file bundle of
  all three cards (ha-energy-email, ha-log-email, ha-smart-reports). Previously
  it was a loader referencing files HACS never downloads, so fresh installs got
  three silent 404s and no cards.
- Fix: central recipient auto-fill — `ha_tools_email.get_config` is now called
  with `returnResponse` and the response envelope is read correctly.
- Version headers unified at 4.2.0 (members previously self-identified as
  4.1.3 / v1.0.0).
- Docs: Privacy section now discloses the same-origin ha-tools-discovery.js
  auto-inject; install docs describe the single bundle.

## [4.1.5] - 2026-06-15

- Theme: dark/light now follows the active Home Assistant theme (luminance of --card-background-color) instead of OS prefers-color-scheme.


## [4.1.3] - 2026-05-12

### Fixed
- Removed Google Fonts CDN @import (3 occurrence(s)); now uses system font stack with Inter as the preferred locally-installed face.
- Normalized bare `font-family: "Inter", sans-serif` declarations to a complete cross-platform system stack.
- Privacy section in README: claim now matches behaviour (no CDN dependencies).

All notable changes to **HA Tools — Email & Reports** are documented here.

## [4.0.0] - 2026-05-10

### Major
- **Split from `MacSiem/ha-tools` monorepo** into a dedicated standalone HACS plugin.
- Bundled Bento Design System CSS inline — no shared dependency required.
- Inlined `_haToolsEsc` XSS sanitizer.
- Persistence keys migrated to per-tool namespace `ha-email-reports-…` (clean break — old data under `ha-tools-…` is **not** migrated automatically).
- Donation/support footer added to the panel.
- Cross-tool discovery banner removed; each tool stands on its own.

### Included tools

- `custom:ha-energy-email`
- `custom:ha-log-email`
- `custom:ha-smart-reports`

### Compatibility

- Home Assistant ≥ 2024.1.0

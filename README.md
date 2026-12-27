# 📧 HA Tools — Email & Reports

![Email Reports — scheduled Home Assistant reports by email](banner.png)


<!-- marketing-gallery -->
<p align="center">
  <a href="docs/screenshots/marketing/showcase-01.jpg"><img src="docs/screenshots/marketing/showcase-01-800.jpg" alt="Energy at a glance" width="400"></a>
  <a href="docs/screenshots/marketing/showcase-02.jpg"><img src="docs/screenshots/marketing/showcase-02-800.jpg" alt="Preview the email first" width="400"></a><br>
  <a href="docs/screenshots/marketing/showcase-03.jpg"><img src="docs/screenshots/marketing/showcase-03-800.jpg" alt="Problems, grouped" width="400"></a>
  <a href="docs/screenshots/marketing/showcase-04.jpg"><img src="docs/screenshots/marketing/showcase-04-800.jpg" alt="Automation activity" width="400"></a>
</p>
<!-- /marketing-gallery -->

Error/warning log-digest emails and a dashboard report based on Home Assistant statistics in one
HACS plugin. The log card sends through the separate **HA Tools Email**
integration; Smart Reports reads Home Assistant energy data and statistics and does
not send email.

> **Energy Email is maintained in Energy Optimizer.** `custom:ha-energy-email`
> is now maintained in [Energy Optimizer](https://github.com/MacSiem/ha-energy-optimizer)
> (HACS default catalog). This plugin keeps a thin wrapper so existing cards
> keep working: with Energy Optimizer installed they render its card; without
> it they show how to install it. No dashboard changes are needed.

[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2024.5+-blue.svg?logo=homeassistant)](https://www.home-assistant.io/) [![Version](https://img.shields.io/github/v/release/MacSiem/ha-tools-email-reports)](https://github.com/MacSiem/ha-tools-email-reports/releases) [![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Part of the [HA Tools](https://github.com/MacSiem) ecosystem.

## What's in this bundle

| Card | Version | Requires | Primary home |
|---|---|---|---|
| `ha-log-email` — Log Email | 4.10.4 | [HA Tools Email](https://github.com/MacSiem/ha-tools-email-integration) to send mail: 2.2.0+ for server schedules, 2.3.0+ for preview and manual sends | this repository |
| `ha-smart-reports` — Smart Reports | 4.4.3 | Nothing extra for reports from Home Assistant statistics (no mail server); optional Calendar and shared tariffs need HA Tools Email 2.4.2+ | [Smart Reports](https://github.com/MacSiem/ha-smart-reports) |
| `ha-energy-email` — compatibility wrapper | 4.9.7 (unchanged) | [Energy Optimizer](https://github.com/MacSiem/ha-energy-optimizer), which provides the actual card | [Energy Optimizer](https://github.com/MacSiem/ha-energy-optimizer) |

The whole bundle needs Home Assistant 2024.5.0 or newer (see [Compatibility](#compatibility)).

The Smart Reports card in this bundle is the standalone Smart Reports 4.4.3
release: the vendored `ha-smart-reports.js` is byte-identical to its readable source, and the bundle
holds that file without its inline copy of the shared card layout module, which the
bundle carries once for all cards. The [standalone repository](https://github.com/MacSiem/ha-smart-reports)
is the primary home of that card: its README documents layouts, options, the
optional HA Energy calendar and the export schema. A [Polish quick-start guide](docs/SMART-REPORTS.pl.md)
is included here. If both resources are registered, the first one loaded defines
the card; with matching versions either order gives the same card. Bundles 4.9.6
and earlier contained an older Smart Reports copy labelled 4.3.0, so update both
products (or keep only one Smart-providing resource) and reload the browser.

Changes in earlier releases are listed in the [CHANGELOG](CHANGELOG.md).

## How it works

This plugin ships one Lovelace resource (`ha-tools-email-reports.js`) — a
single-file bundle that contains the log and Smart Reports cards plus the
Energy Email wrapper (the individual
`ha-energy-email.js` / `ha-log-email.js` / `ha-smart-reports.js` files are
kept in the repo for development only). There is **no
`custom:ha-tools-email-reports` card type**; add the individual cards you
want by their own tag:

1. **`ha-energy-email`** — compatibility wrapper only. The card itself is
   provided by [Energy Optimizer](https://github.com/MacSiem/ha-energy-optimizer);
   install it from HACS to use energy-usage emails.
2. **`ha-log-email`** — previews and sends daily, weekly and monthly digests
   of retained `system_log` errors and warnings, with a configurable entry limit and a
   history tab. Logs and report controls are available to administrators only;
   household users see an explanation without reading logs or mail server settings.
3. **`ha-smart-reports`** — an on-demand energy / automations / system-health
   report. Energy periods use exact Home Assistant `change` statistics declared by
   Home Assistant Energy (or explicit statistic IDs); Automations and System
   remain current-state operational summaries. It **does not** send email.
   Selected statistics, Automations and System work without the Email backend;
   the optional HA Energy calendar requires HA Tools Email 2.4.2+.

**`ha-log-email` (and Energy Optimizer's `ha-energy-email`) require the separate [HA Tools
Email](https://github.com/MacSiem/ha-tools-email-integration) integration**
(`ha_tools_email` domain). Detection is a client-side check for
`hass.services.ha_tools_email.send`; if it's missing, the card shows an
inline "This tool requires the HA Tools Email integration" banner with an
install link instead of failing silently. Once the integration is installed
and the mail server is set up in the integration's own settings, all email leaves through that backend. Compatible report controls use WebSocket commands for backend-composed manual sends, schedules, previews and bounded attempt history; the existing service remains available for mail server tests and custom automations. The cards never connect to the mail server themselves.

### Server schedules and existing automations

With **HA Tools Email 2.2.0 or newer**, the Schedule tab manages server-side daily, weekly and monthly log digests. Choose a wall time, weekday or month day, and an optional IANA timezone. An empty timezone follows Home Assistant. New schedules start disabled; opening the tab, editing a draft, cancelling or previewing sends nothing and saves nothing. Saving requires administrator access and a separate matching server readback before showing Success. If the outcome is unconfirmed, refresh to check it before trying another write.

Calendar support is confirmed from the loaded integration manifest before writes. Backend 2.1.2 supports basic email but silently drops the new calendar fields, so the new schedule editor remains unavailable until the backend is updated. Refresh after updating. DST gaps move forward by the offset change; a repeated wall time runs at its first occurrence, once. A month day of 29–31 uses the last day in a shorter month.

Preview reads the previous completed calendar day, week or month in the selected timezone directly from the backend. It shows the actual range and retained-log limitations, without sending mail or history/digest writes. It is separate from the explicit manual period selection below. Backend 2.2 returns a summary; 2.3+ can return the actual composed mail.

Existing `automation.ha_tools_log_email_daily` and `automation.ha_tools_log_email_weekly` controls remain available. They are independent of server schedules: review them to avoid duplicate emails. The card does not create or rewrite those automations. An existing automation calling `ha_tools_email.send` must provide its own subject and body. Energy Email scheduling belongs to Energy Optimizer.

### Retained logs and attempt history

Dates follow your Home Assistant profile date and time preferences; the display timezone is your device timezone unless your profile selects the server timezone. Raw timestamps and the server calendar zone stay available in details, and the server-composed email keeps its own calendar. Long diagnostic messages show a short summary; open the disclosure for the full retained detail. Entries without a usable timestamp stay visible separately and are not counted in the selected period.

Severity, source and 24-hour / 7-day / 30-day filters apply only to the displayed retained logs; they do not change email content or a saved schedule. A stable backend identity groups repeated aggregates without counting a duplicated row twice. Unique problems and HA occurrence counts are shown separately. The entry limit, observed range and data source remain visible. HA aggregate counts may include older repetitions, and filtering the last observed time does not establish how many occurrences happened exclusively in that window. The fallback sensor is only a current snapshot.

History separates the send attempts saved by Home Assistant from browser-local count snapshots. Refresh explicitly reads attempt metadata; timestamps, kind, period, entry count and outcome are shown without mail addresses, subjects, bodies or raw errors. "Accepted by the mail server" does not mean that the message reached the inbox. Server retention is at most 128 attempts / 90 days. Local snapshots describe this browser and account, not server delivery history.

### Actual mail preview and manual sends (4.7+)

Install **stable HA Tools Email 2.3.0 or newer** before using the new manual
preview or send controls. Preview selects daily, weekly or monthly and either
rolling 24-hour / 7-day / 30-day retained windows or the previous completed local
day / ISO week / calendar month. The backend chooses the actual inclusive start
and exclusive end; the card shows those dates with their timezone and source.
Calendar periods follow the Home Assistant timezone. The Send tab shares the
same period mode and offers a separate button for each cadence.

The preview shows the actual subject and HTML composed by the server, isolated
in a sandboxed frame with scripts, external resources and form actions blocked.
Reading it does not send mail or change schedules/history. A later send composes
again from current data, so new log records can change its contents. An older
backend shows an update explanation instead of silently sending a browser-built
report. Acceptance by the mail server is not the same as inbox delivery.

Manual reports use server-retained data, independently from this browser's list
filters, fallback sensor, latest refresh or scheduled digest state. They do not
advance the scheduled digest's last-seen keys. Future or missing timestamps are
excluded. Retention and `max_entries` (1–1000, per severity list) can limit the
report; aggregate counts are not exact events or complete historical coverage.

The browser console shows the installed bundle version when the resource loads.
Update through HACS and reload the browser before comparing it with this README.

### What is automatic vs. manual

| Automatic | Manual (optional) |
|---|---|
| Home Assistant Energy source mapping (`ha-smart-reports`) | Setting the mail server and recipient once, in the HA Tools Email integration |
| Integration-presence detection + install banner | Choosing server calendar schedules (backend 2.2+); reviewing existing automation paths to avoid duplicates |
| Error/warning digest from `system_log` (`ha-log-email`) | Choosing log filters and manual sends; configuring a tariff and currency only for energy reports |
| Automation/system operational summary (`ha-smart-reports`) | Selecting explicit Smart Reports total/device/cost statistic roles |
| Trailing local-date windows from Home Assistant statistics (`ha-smart-reports`) | Selecting the separate backend Calendar; reviewing and saving Smart Reports JSON / CSV locally |

## Screenshots

### Log Email in Home Assistant (captured with 4.8.0)

| English / light | Polish / dark |
|---|---|
| ![Readable retained source, period and local dates](docs/screenshots/card-overview-v48-en-light.jpg) | ![Zachowany zakres i czytelne daty](docs/screenshots/card-overview-v48-pl-dark.jpg) |
| ![Disabled server schedules and collapsed legacy controls](docs/screenshots/card-schedule-v48-en-light.jpg) | ![Wyłączone harmonogramy i osobny kalendarz serwera](docs/screenshots/card-schedule-v48-pl-dark.jpg) |
| ![Empty send history and separate local snapshots with friendly dates](docs/screenshots/card-history-v48-en-light.jpg) | ![Historia wysyłek i odczyty sesji przeglądarki](docs/screenshots/card-history-v48-pl-dark.jpg) |
| ![Actual server email and visible partial coverage](docs/screenshots/card-preview-v48-en-light.jpg) | ![Rzeczywista wiadomość i widoczna informacja o częściowych danych](docs/screenshots/card-preview-v48-pl-dark.jpg) |

Captured from the actual 4.8.0 bundle on a disposable HA clone with synthetic data,
HA Tools Email 2.3.1, and device-local Europe/Warsaw display time. The two test
schedules are disabled and use Europe/Warsaw. No email was sent in this batch.
The send history is empty; the separate browser snapshot records a log read.
These Polish captures use the Language date setting (paź); System date formatting
follows your device language even when your Home Assistant language differs.
The embedded email is the actual server output and retains its own calendar.
[Capture provenance](docs/screenshots/provenance.json) records source and image hashes.

### Actual 4.7 email preview

| Period metadata and email content | Same preview, scrolled to charts |
|---|---|
| ![Actual daily Log email preview in Home Assistant](docs/screenshots/card-preview-live-light.jpg) | ![Retained occurrence charts inside the actual server-composed email](docs/screenshots/card-preview-charts-live-light.jpg) |

*Captured in Chrome on a disposable Home Assistant staging clone with HA Tools Email 2.3.0.
Two controlled synthetic log groups contain three retained occurrences (two errors and one warning).
The second image shows the same preview scrolled lower. These are retained aggregates, not a complete
history or a claim about a real household. Previewing did not send mail or save a schedule.*

### Historical 4.6 reference surfaces

| Light | Dark |
|---|---|
| ![Retained logs, filters and visible repetition counts](docs/screenshots/card-overview-light.png) | ![Retained logs in dark theme](docs/screenshots/card-overview-dark.png) |
| ![Server calendar schedules and independent legacy controls](docs/screenshots/card-schedule-light.png) | ![Server schedules in dark theme](docs/screenshots/card-schedule-dark.png) |
| ![Send attempt history and separate browser snapshots](docs/screenshots/card-history-light.png) | ![Attempt history in dark theme](docs/screenshots/card-history-dark.png) |

*Historical 4.6.0 overview/schedule/history UI rendered with synthetic data at a 500 px card width. The
read-only screenshot harness has no connection to Home Assistant or a mail server. Logs
show two unique problems and 21 retained HA occurrences; schedules show a
server next-fire time and separate legacy controls. Acceptance by the mail server is not
inbox delivery. No real address, log entry or household data is shown.*

## Compatibility

The Dashboard bundle requires Home Assistant Core **2024.5.0 or newer**. Log Email uses the frontend service-response API to read the centrally configured recipient; the frontend shipped with Core 2024.1.0 ignores that response argument. Core 2024.5.0 ships frontend 20240501.0 with support for it. These floors are qualified against the official Core/frontend contracts; an old Home Assistant instance was not run for this maintenance release.

The separate integration's legacy basic send API is available from **HA Tools Email 2.1.2**. The manual Preview and Send controls introduced in this bundle's **4.7** release require **stable HA Tools Email 2.3.0 or newer**; the older basic API does not enable those controls. Server calendar schedules, summary calendar previews, attempt history and shared tariffs require **2.2.0 or newer**; previews of the actual composed email require **2.3.0 or newer**. The backend requires Core **2024.7.0 or newer**. Smart Reports works without a mail server. Energy Email is provided by Energy Optimizer and retains that product's compatibility requirements.

## Installation

### HACS (custom repository)

1. Open HACS → Frontend (Dashboard) → ⋮ → **Custom repositories**.
2. Add `https://github.com/MacSiem/ha-tools-email-reports` with category
   **Dashboard** (Lovelace plugin).
3. Install **HA Tools — Email & Reports** and reload your browser. HACS
   delivers a single file (`ha-tools-email-reports.js`) — nothing else to
   download. For `ha-energy-email`, also install **Energy Optimizer** from the
   HACS default catalog.
4. If you want `ha-log-email` (or Energy Optimizer's `ha-energy-email`), also add
   `https://github.com/MacSiem/ha-tools-email-integration` with category
   **Integration**, install it, and restart Home Assistant.
   `ha-smart-reports` works without this step.

### Manual

1. Download `ha-tools-email-reports.js` (the bundle)
   from the [latest
   release](https://github.com/MacSiem/ha-tools-email-reports/releases).
2. Copy it to `/config/www/community/ha-tools-email-reports/`.
3. Add `/local/community/ha-tools-email-reports/ha-tools-email-reports.js`
   as a Lovelace resource (type: `module`).

## Quick start

```yaml
type: custom:ha-log-email
```

### Log Email card sizes (4.10+)

Without `variant` the card is the full Log Email card, exactly as before.
`variant` makes it a small dashboard card that opens the full card in a
window over the dashboard when tapped. The window is titled with the card's
`name`, then its `title`, then **Logs**; the card inside it leaves out its own
icon and title, so the title shows once. Esc, Back or Close returns focus to
the small card:

```yaml
# Half-width button, like a bubble button: Logs · 3 errors
type: custom:ha-log-email
variant: button
grid_options:
  columns: 6
  rows: 1
```

```yaml
# Full-width pill with the warnings, the next log report and Send now
type: custom:ha-log-email
variant: button
appearance: pill
grid_options:
  columns: 12
  rows: 1
```

```yaml
# Tile, or compact (two rows with the summary line and Send now)
type: custom:ha-log-email
variant: compact
name: System log
```

```yaml
# Full card limited to two tabs, opening on Errors, without its heading
type: custom:ha-log-email
tabs: [errors, warnings]
default_tab: errors
show_header: false
```

| Option | Values | Default |
|---|---|---|
| `variant` | `button`, `tile`, `compact`, `full` | full card (no small size) |
| `appearance` / `accent` | `card`, `flat`, `pill` / `state`, `theme` | `card` / `state` |
| `name`, `icon`, `show_icon`, `show_name`, `show_state` | text, `mdi:` icon, true / false | Logs, by state, all shown |
| `tap_target`, `hold_action`, `double_tap_action` | `full`, `more-info` (with `tap_entity`), `navigate` (with `navigation_path`), `none` | open the full card / none |
| `quick_actions` | `[send_now]` or `[]` | `[send_now]` |
| `tabs`, `default_tab` | `overview`, `errors`, `warnings`, `schedule`, `preview`, `send`, `history` | all tabs / `overview` |
| `title`, `email_recipient`, `max_entries`, `show_header`, `show_support` | as before | |
| `show_title` | `false` hides only the full card's icon and title (the 24-hour line and the badge stay); the window sets it | shown |

The small sizes show **Logs**, the errors of the last 24 hours, the warnings
and the time of the next log report. The state colour is red for errors or a
report delivery problem and amber for warnings; since 4.10.3 the whole card
background of Button, Tile and Compact (and `appearance: flat`) is lightly
tinted in that colour, mixed from the theme's `--warning-color` and
`--error-color` so the text stays readable in light and dark themes. Themes can
set `--ha-tools-warn-tint` and `--ha-tools-error-tint` to choose the tint. A
household member's Compact card keeps the same height as the administrator's,
with an empty space where **Send now** would be. With HA Tools Email 2.5.0 or
later the numbers come from its entities (`log_errors_24h`,
`log_warnings_24h`, `reports_problem`, `smtp_configured`, `last_sent`), so
household members see them too and the card sends no administrator request.
These counters count every error and warning in the last 24 hours and survive
restarts, so the small sizes say **24 h** next to the warnings (and *in the
last 24 h* in the spoken label and tooltip). The full card then shows the same
24-hour counts in its header, above the numbers from Home Assistant's current
log, which lists each distinct message once and is cleared on every restart.
With an older integration an administrator's card reads the system log itself
and says **current HA log**, and a household member sees
**No access · administrator only**.

**Send now** is shown to administrators only, when HA Tools Email provides the
`ha_tools_email.send_now` service (2.5.0+). It asks for confirmation, lets you
pick the log schedule when there are several, and sends that schedule now.
Below 240 px wide (half-width on a phone) the button and tile show only the
main value, like bubble buttons; the full-width pill and compact card show the
action.

If an entity named in the card (`tap_entity`, or `entity` of a more-info tap,
hold or double tap) no longer exists, for example after a rename, the card
names it: above the full card, as the line of a Compact card, and as
**Entity not found** on Button and Tile (the full text is in the tooltip).
Administrators are asked to edit the card and pick an existing entity;
household members to ask an administrator. Polish dashboards show the same in
Polish.

The visual editor uses Home Assistant's form: size, title, recipient, tabs,
appearance and interactions. Clearing the size restores the earlier layout.

Smart Reports is added the same way:

```yaml
type: custom:ha-smart-reports
```

The minimal Smart Reports configuration uses the Home Assistant Energy
Dashboard preferences. It does not auto-detect energy entities from names or
fall back to current entity states. If no grid import statistic is configured,
the card shows a configuration state.

Use explicit roles when Selected statistics should use a different exact set.
Every entity/statistic ID below is synthetic; replace it with an existing
recorded statistic from your installation:

```yaml
type: custom:ha-smart-reports
energy_source_mode: explicit
energy_total_statistics:
  - sensor.grid_import_energy
energy_device_statistics:
  - statistic_id: sensor.heat_pump_energy
    label: Heat pump
  - statistic_id: sensor.heat_pump_indoor_energy
    label: Indoor unit
    included_in_stat: sensor.heat_pump_energy
energy_cost_statistics:
  - sensor.grid_import_cost
```

Headline totals include only root total sources. Devices never increase the
headline, and included children are nested rather than ranked twice. Cost
statistics are labeled as actual cost and must use the exact currency from
Home Assistant configuration. Without them, a flat estimate requires
both an explicit finite `energy_price >= 0` and a `currency`; Smart Reports
has no default tariff.

Selected statistics use Home Assistant's time zone. Today starts at local
midnight; 7 days includes today and six previous local dates; 30 days includes
today and 29 previous local dates. All end at the last completed UTC hour.
These are trailing local-date windows, not a calendar week or month, and are
not fixed 168/720-hour intervals around DST. **Compare previous local-calendar period** is off
by default and shifts both local boundaries back by 1, 7 or 30 days.

The separate **Calendar · HA Energy** report uses calendar days,
Monday-start weeks, months and years. For Day, references are Previous period,
Same weekday and Mean of 7 previous days. For Week, Month and Year, they are
Previous period and Same period last year. Calendar uses HA Energy sources;
`energy_source_mode: explicit` affects Selected statistics only. Choose the
calendar date, period and reference in Full Energy, not through YAML options.

Missing, invalid, unsupported or incomplete required statistics retain
per-source status and coverage. Complete totals and costs stay unavailable
when their required inputs are missing. A zero comparison baseline has no
percentage; today's flat rate does not create a historical cost
comparison.

The export dialog previews filename, format, included/excluded fields and
complete content before Save. Selected-statistics JSON uses schema 2, or schema
3 with comparison; its CSV includes metric rows and a `reviewed_full_document`
row with the complete JSON. Calendar uses schema 4 (`calendar_energy`), and its
CSV uses `row_type,path,value_type,value`, one typed field per row. Both retain
the loaded report regardless of search, measured zero and missing `null`.
Private fields default off. Parse CSV quoting before interpreting embedded JSON
or typed Calendar fields; formula-leading cells are neutralized.

Calendar's backend enforces its `energy_analysis` read policy and HA resource
access. Household users may read and export locally when allowed; administrator
settings, shared-tariff writes and email sending remain separate capabilities.
Hiding a tab is presentation, not server ACL. Selected statistics use HA
permissions for statistics.

The visual editor exposes Title, Currency, Source mode, Open report in, View,
Initial report, explicit total/device/cost IDs, Cost mode, Flat rate per kWh and
Show help. `default_tab` selects the initial enabled full-report tab, not
Calendar. Tab selection is per card instance; disabling all three report
sections shows a configuration message and makes no HA data requests.

Energy Email options are documented in the
[Energy Optimizer README](https://github.com/MacSiem/ha-energy-optimizer).

## FAQ

**Do I have to configure anything?**
`ha-smart-reports` Selected statistics work without the Email integration.
That default report expects a configured Home Assistant Energy grid-import
statistic, or explicit statistic roles as shown above. The separate
**Calendar · HA Energy** report requires a compatible HA Tools Email backend
and confirmed access; it does not require a mail server. `ha-log-email` needs the HA Tools
Email integration and its mail server settings saved once.

**What happens if the HA Tools Email integration isn't installed?**
`ha-log-email` shows an inline banner explaining the
integration is required and linking to it — it doesn't fail silently or send
through your `notify:` platform instead.

**Does scheduled sending require a browser tab to stay open?**
No. Server schedules in HA Tools Email 2.2+ run inside Home Assistant. Existing standalone automations also run without a browser, independently of those schedules. Review both paths to avoid duplicate sends. Opening the dashboard does not create an additional scheduler. Energy Email is maintained by Energy Optimizer.

**Where do the emails actually go out through?**
Your own mail server, configured once in the HA Tools Email integration.
This plugin's cards never talk to any mail server directly — they use Home Assistant services and the integration's WebSocket commands.

**Does this send data anywhere else, or use any CDN?**
No. There are no `fetch`/`XMLHttpRequest` calls in the card runtime. The cards
use Home Assistant's same-origin APIs and state objects; optional donation and
installation links open only when clicked. There is no telemetry, analytics,
remote font, CDN or panel/discovery runtime dependency.

## Smart Reports source and bundle parity

`ha-smart-reports.js` is a vendored, byte-identical copy of the standalone
Smart Reports runtime (currently 4.4.3). In the bundle, its inline card layout
block is removed only after the whole file matches its pinned digest and the block
matches the pinned shared module byte for byte; the bundle keeps one copy. `generated-sources.json` pins owner, path, version and
SHA-256 provenance for all three inputs, and `scripts/build-bundle.mjs --check`
validates the complete manifest before deterministically verifying that each
developer source appears exactly once in
`ha-tools-email-reports.js`. CI does not depend on a sibling repository;
cross-repository comparison is an additional maintainer gate.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## Support

If this tool makes your Home Assistant life easier, consider supporting
development:

- [☕ Buy Me a Coffee](https://buymeacoffee.com/macsiem)
- [💳 PayPal](https://www.paypal.com/donate/?hosted_button_id=Y967H4PLRBN8W)

The optional support link in Log Email and Smart Reports is shown only to administrators. Dismiss it in the card or set `show_support: false` in the card configuration.

## License

MIT — see [LICENSE](LICENSE).

## Privacy and data

The cards read Home Assistant logs and configured energy statistics. Reports and logs can reveal household activity, entity identifiers and error details. Sending through HA Tools Email transmits the selected content to your configured mail server. Review recipients and content, and redact exports before sharing.

See [SECURITY.md](SECURITY.md) for safe vulnerability reporting and [NOTICE](NOTICE) for licensing notices.

Smart Reports Selected-statistics ranges end at the last completed
UTC hour. Missing boundary hours or buckets extending beyond the range withhold
the complete total and estimated cost. Before the first completed hour, Today
has an empty range and no data, including timezones with fractional-hour
offsets. Calendar supplies its own calendar interval, coverage and schema-4
export. In both modes, the exported range matches the accepted report.

Log Email loads when the card is mounted and an administrator is online. A login,
reconnection or remount resumes an unfinished first read; stale results cannot
restore another user's log data. Empty or failed current reads do not trigger a
retry loop. Manual refresh and the existing optional alert polling remain available.

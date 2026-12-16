/* HA Tools split — ha-log-email v4.10.2 — single-tool standalone repo */
(function() {
'use strict';

const _esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

// Presentation only: preserve the full source in a native disclosure.
function _logDigestExcerptP2(value, limit = 320) {
  const text = String(value ?? '');
  if (text.length <= limit) return text;
  const priority = [], secondary = [];
  const pattern = /(["'])(reason|cause|error|detail|message)\1\s*:\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/gi;
  for (const match of text.matchAll(pattern)) {
    if (match[3].length > 1000) continue;
    try { const raw = match[3], v = (raw[0] === '"' ? JSON.parse(raw) : raw.slice(1,-1).replace(/\\(['\\])/g, '$1')).trim(); if (v) { const target = /^(reason|cause|error)$/i.test(match[2]) ? priority : secondary; if (target.length < 3) target.push(match[2] + ': ' + Array.from(v).slice(0,180).join('')); } } catch (_) {}
  }
  const parts = [...priority, ...secondary].slice(0,3);
  const scalar = value => value.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g, pair => pair.length === 2 ? pair : '\uFFFD');
  if (parts.length) {
    const lines = text.trimEnd().split(/\r?\n/), first = lines[0].trim(), last = lines.at(-1).trim();
    // Preserve the terminal exception separately from a nested structured reason.
    const terminal = text.includes('Traceback') && /^[A-Za-z_][\w.]*\s*:/.test(last) ? last : '';
    const chosen = terminal ? [Array.from(parts[0]).slice(0,110).join(''), Array.from(terminal).slice(0,130).join('')] : parts;
    if (first && first.length <= 160 && !/^(\{|\[|Traceback)/.test(first)) chosen.unshift(terminal ? Array.from(first).slice(0,60).join('') : first);
    return scalar(Array.from(chosen.join(' · ')).slice(0,limit).join('')) + ' …';
  }
  const half = Math.floor((limit-3)/2), chars = Array.from(text);
  return scalar(chars.slice(0,half).join('') + ' … ' + chars.slice(-half).join(''));
}

function _logDigestFullP2(row) {
  const text = value => {
    if (Array.isArray(value)) return value.map(text).join(' ');
    if (value && typeof value === 'object') { try { return JSON.stringify(value); } catch (_) { return String(value); } }
    return String(value ?? '');
  };
  const message = text(row.message), exception = text(row.exception);
  return message + (exception && !message.includes(exception) ? '\n' + exception : '');
}

// Keep the 200 UTF-16-unit limit without emitting half of a valid pair.
// Raw JSON strings can also contain lone surrogates; replace those for UTF-8 MIME.
const _logEmailExcerpt = (text) => {
  let end = Math.min(text.length, 200);
  const last = text.charCodeAt(end - 1);
  const next = text.charCodeAt(end);
  if (end < text.length && last >= 0xD800 && last <= 0xDBFF && next >= 0xDC00 && next <= 0xDFFF) end--;
  return text.substring(0, end).replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g,
    pair => pair.length === 2 ? pair : '\uFFFD');
};

// BEGIN vendored ha-tools-format factory
// Localized presentation; raw values remain available to callers for details/export.
function createFormatUi(language = 'en', timeZone = 'UTC', preferences = {}) {
  const hourCycle = preferences.hourCycle || 'h23';
  const dateLanguage = preferences.dateLanguage || language;
  const stamp = value => typeof value === 'number' ? (Number.isFinite(value) ? value : NaN) : typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) : NaN;
  const localized = (value, options, locale = language) => {
    const time = stamp(value);
    if (!Number.isFinite(time)) return null;
    try { return new Intl.DateTimeFormat(locale, {timeZone, ...options}).format(time); } catch (_) { return null; }
  };
  const clock = (value, withOffset = false) => localized(value, {hour:'2-digit', minute:'2-digit', hourCycle, ...(withOffset ? {timeZoneName:'shortOffset'} : {})});
  const date = (value, short = false) => localized(value, {day:'numeric', month:'short', ...(short ? {} : {year:'numeric'})}, dateLanguage);
  const pointLabel = value => localized(value, {year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit', hourCycle, timeZoneName:'shortOffset'}, dateLanguage);
  const chartLabels = (values, resolution = 'hour') => {
    const showDate = resolution === 'day' || values.length > 1 && stamp(values.at(-1)) - stamp(values[0]) >= 86400000;
    const labels = values.map(value => resolution === 'day' ? date(value, true) : `${showDate ? date(value, true) + ' ' : ''}${clock(value)}`);
    const counts = new Map();
    for (const label of labels) counts.set(label, (counts.get(label) || 0) + 1);
    return labels.map((label, index) => counts.get(label) < 2 ? label : resolution === 'day' ? pointLabel(values[index])
      : `${showDate ? date(values[index], true) + ' ' : ''}${clock(values[index], true)}`);
  };
  const key = JSON.stringify([language, timeZone, hourCycle, dateLanguage]);
  const numbers = new Intl.NumberFormat(language);
  const plurals = new Intl.PluralRules(language);
  const count = (value, forms) => `${numbers.format(value)} ${forms[plurals.select(value)] || forms.other}`;
  const dateTime = value => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value)) return null;
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return null;
    try { return new Intl.DateTimeFormat(dateLanguage, {timeZone, dateStyle:'medium', timeStyle:'short', hourCycle}).format(new Date(time)); }
    catch (_) { return null; }
  };
  const range = (from, to) => {
    const first = Date.parse(from), last = Date.parse(to);
    if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) return null;
    try {
      const day = new Intl.DateTimeFormat(dateLanguage, {timeZone, dateStyle:'medium'});
      const clock = new Intl.DateTimeFormat(language, {timeZone, hour:'2-digit', minute:'2-digit', hourCycle});
      return day.format(first) === day.format(last)
        ? `${day.format(first)} (${clock.format(first)}–${clock.format(last)})`
        : `${dateTime(from)} – ${dateTime(to)}`;
    } catch (_) { return null; }
  };
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const periodMarkup = ({start, end, label, source, measured, expected, unit, details = '', sourceTimeZone = ''}) => {
    const local = range(start, end);
    if (!local) return '';
    const coverage = typeof measured === 'number' && Number.isFinite(measured) && typeof expected === 'number' && Number.isFinite(expected)
      ? `${numbers.format(measured)}/${numbers.format(expected)} ${unit}` : '';
    const pl = String(language).startsWith('pl');
    return `<div class="energy-period-v4" style="overflow-wrap:anywhere"><p data-energy-period-summary>${[source, label, local, coverage, timeZone].filter(Boolean).map(escape).join(' · ')}</p><details data-energy-period-details data-energy-period-key="${escape(start + '|' + end)}"><summary style="min-height:44px;box-sizing:border-box;padding:12px 0;display:list-item;list-style-position:inside;cursor:pointer">${pl ? 'Źródło i szczegóły czasu' : 'Source and time details'}</summary><p>${escape(details)}</p>${sourceTimeZone && sourceTimeZone !== timeZone ? `<p>${escape(pl ? 'Strefa pomiarów i granic okresu' : 'Measurement calendar time zone')}: ${escape(sourceTimeZone)}</p>` : ''}<p>UTC: ${escape(start)} — ${escape(end)}</p></details></div>`;
  };
  const capturePeriods = (root, previous, current) => {
    if (!previous || ['epoch','connection','user'].some(key => previous[key] !== current[key])) return [];
    return [...root.querySelectorAll('[data-energy-period-key]')].map(element => ({
      key:element.dataset.energyPeriodKey, open:element.open, focused:root.activeElement === element.querySelector('summary')
    }));
  };
  const restorePeriods = (root, records) => {
    for (const element of root.querySelectorAll('[data-energy-period-key]')) {
      const record = records.find(row => row.key === element.dataset.energyPeriodKey);
      if (!record) continue;
      element.open = record.open;
      if (record.focused) element.querySelector('summary')?.focus({preventScroll:true});
    }
  };
  return {timeZone, key, clock, date, pointLabel, chartLabels, number:(value, options)=>options ? new Intl.NumberFormat(language, options).format(value) : numbers.format(value), count, dateTime, range, periodMarkup, capturePeriods, restorePeriods};
}
// Presentation follows the HA profile; measurement and tariff calendars remain separate.
createFormatUi.forHass = hass => {
  const locale = hass?.locale || {};
  const systemLanguage = typeof navigator !== 'undefined' ? navigator.language : undefined;
  const language = locale.language || hass?.language || systemLanguage || 'en';
  const validZone = value => {
    if (typeof value !== 'string' || !(value === 'UTC' || value.includes('/')) || /^[+-]/.test(value)) return null;
    try { new Intl.DateTimeFormat('en', {timeZone:value}).format(0); return value; } catch (_) { return null; }
  };
  let systemZone;
  try { systemZone = validZone(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch (_) {}
  const serverZone = validZone(hass?.config?.time_zone);
  const timeZone = (locale.time_zone === 'server' ? serverZone : systemZone) || serverZone || 'UTC';
  const clockLanguage = locale.time_format === 'system' ? systemLanguage || language : language;
  const hourCycle = locale.time_format === '12' ? 'h12' : locale.time_format === '24' ? 'h23'
    : new Intl.DateTimeFormat(clockLanguage, {hour:'numeric'}).resolvedOptions().hourCycle;
  return createFormatUi(language, timeZone, {hourCycle, dateLanguage:locale.date_format === 'system' ? systemLanguage || language : language});
};
// END vendored ha-tools-format factory

// BEGIN vendored ha-tools-ui factory
// HA Tools v3: vendored inside each consumer's own closure, never a window API.
function createUiV3({ language = 'en' } = {}) {
  const pl = String(language).startsWith('pl');
  const states = {
    success: ['Success', 'Sukces', '✓'],
    partial: ['Partial', 'Częściowo', '½'],
    unconfirmed: ['Unconfirmed', 'Niepotwierdzony', '?'],
    error: ['Error', 'Błąd', '✕'],
    not_checked: ['Not checked', 'Nie sprawdzono', '–'],
    no_data: ['No data', 'Brak danych', '∅'],
  };
  const status = (value) => {
    const code = typeof value === 'string' && Object.hasOwn(states, value) ? value : 'not_checked';
    const row = states[code];
    return { code, label: row[pl ? 1 : 0], icon: row[2], countsAsSuccess: code === 'success' };
  };
  const statusHtml = (value) => {
    const result = status(value);
    return `<span class="ht-result-state ht-result-state--${result.code}" data-result-state="${result.code}"><span aria-hidden="true">${result.icon}</span> ${result.label}</span>`;
  };
  // Callers supply honest source/range/coverage labels; this renderer invents no metrics.
  const sourceSummary = (parts, escape) => `<p data-source-summary>${parts.map(value => escape(value)).join(' · ')}</p>`;
  const css = `
.ht-result-state { display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border:1px solid currentColor;border-radius:6px;font-size:12px;line-height:1.4;white-space:normal; }
.ht-result-state--success { color:#237b3d;background:rgba(35,123,61,.10); }
.ht-result-state--partial { color:#966400;background:rgba(150,100,0,.10); }
.ht-result-state--unconfirmed { color:#ad5200;background:rgba(173,82,0,.10); }
.ht-result-state--error { color:#c32b2b;background:rgba(195,43,43,.10); }
.ht-result-state--not_checked,.ht-result-state--no_data { color:var(--secondary-text-color,#666);background:transparent; }
.ht-result-state--no_data { border-style:dashed; }
:host(.bento-dark) .ht-result-state--success { color:#81cf99; }
:host(.bento-dark) .ht-result-state--partial { color:#efd080; }
:host(.bento-dark) .ht-result-state--unconfirmed { color:#ffb97b; }
:host(.bento-dark) .ht-result-state--error { color:#ff9999; }
`;
  return { status, statusHtml, sourceSummary, css };
}
// END vendored ha-tools-ui factory

// BEGIN vendored ha-tools-email-schedules factory
// Pure frontend controller; the existing integration owns scheduling and DST.
// Vendor the exported factory inside consumer IIFEs; no global or second scheduler.
function createHaToolsEmailSchedules({ changed = () => {}, timeoutMs = 8000,
  kind = 'log_digest', recipientEditor = false, projectPreview = null, contextLost = () => {} } = {}) {
  if (!['log_digest', 'energy_report'].includes(kind)) throw new Error('Unsupported schedule kind');
  // Addresses are deliberately separate from controller metadata/history/export.
  recipientEditor = recipientEditor === true && kind === 'energy_report';
  let privateRows = new Map(), privateDraft = null, pendingRecipients = null;
  let connectionOffline = false, browserOffline = globalThis.navigator?.onLine === false, watchedConnection = null;
  let unwatch = () => {};
  const recipients = value => {
    if (!Array.isArray(value) || value.length > 128 || value.some(v => typeof v !== 'string' || !v.trim() || v.length > 255 || /[\r\n]/.test(v)))
      throw { code: 'invalid_recipients' };
    return [...value];
  };
  // Missing channels is the historical email contract. Never infer a target
  // from list position; native defaults/availability belong to the host UI.
  const normalizeChannels = (value, allowEmpty = false) => {
    if (!Array.isArray(value) || value.length > 32 || (!allowEmpty && !value.length)) throw {code:'invalid_channels'};
    const result=[];
    for (let target of value) {
      if (typeof target === 'string' && target.startsWith('notify:')) target='notify.'+target.slice(7);
      if (typeof target !== 'string' || !(['email','persistent_notification'].includes(target) || /^notify\.[a-z0-9_]{1,128}$/.test(target))) throw {code:'invalid_channels'};
      if (!result.includes(target)) result.push(target);
    }
    return result;
  };
  const cloneRow = row => ({...row,...(Array.isArray(row.channels)?{channels:[...row.channels]}:{})});
  const editable = ['id', 'kind', 'cadence', 'time', 'enabled', 'timezone', 'weekday', 'month_day', 'channels'];
  let hass = null, context = null, epoch = 0, checked = false, rows = [], draft = null;
  let calendarCompatible = false, mailCompatible = false;
  let reading = null, writing = false, previewing = null, pendingExpected = null, preview = null;
  let status = { state: 'not_checked', reason: 'initial' }, previewStatus = { state: 'not_checked', reason: 'initial' };
  const cancellations = new Set();
  const capture = value => ({ user: value?.user?.id ?? value?.user ?? null, admin: value?.user?.is_admin === true,
    connection: value?.connection ?? null, online: !!value && !browserOffline && !connectionOffline && value.connected !== false && value.connection?.connected !== false });
  const allowed = () => !!hass && context?.admin && context?.online && !browserOffline && !connectionOffline && hass.user?.is_admin === true && hass.connected !== false && hass.connection?.connected !== false;
  const notify = () => changed();
  const reset = () => {
    epoch++; for (const cancel of [...cancellations]) cancel(); cancellations.clear();
    calendarCompatible = false; mailCompatible = false; checked = false; rows = []; draft = null; privateRows = new Map(); privateDraft = null; pendingRecipients = null; reading = null; writing = false; previewing = null;
    pendingExpected = null; preview = null; status = { state: 'not_checked', reason: 'initial' };
    previewStatus = { state: 'not_checked', reason: 'initial' };
  };
  const request = (source, message, holder = null) => new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, value) => { if (done) return; done = true; clearTimeout(timer); cancellations.delete(cancel); fn(value); };
    const cancel = () => finish(reject, { code: 'stale_context' });
    const deadline = message.type === 'ha_tools_email/preview_energy_report' && message.cadence === 'monthly' ? 120000 : timeoutMs;
    const timer = setTimeout(() => finish(reject, { code: 'request_timeout' }), deadline);
    cancellations.add(cancel);
    if (holder) holder.cancel = cancel;
    Promise.resolve().then(() => { if (!done && allowed()) return source.callWS(message); if (!done) throw { code: 'stale_context' }; }).then(value => finish(resolve, value), error => finish(reject, error));
  });
  const same = (expected, actual) => expected.deleted ? !actual : !!actual && editable.every(key =>
    key === 'channels' ? JSON.stringify(expected.channels || ['email']) === JSON.stringify(actual.channels || ['email']) : Object.prototype.hasOwnProperty.call(expected, key) ? actual[key] === expected[key] : key !== 'timezone' || actual[key] === undefined) &&
    (pendingRecipients === null || JSON.stringify(pendingRecipients) === JSON.stringify(privateRows.get(expected.id)));
  const cleanRows = result => {
    if (!result || !Array.isArray(result.schedules) || result.schedules.length > 500) throw { code: 'invalid_response' };
    const ids = new Set(), nextPrivate = new Map();
    const cleanList = result.schedules.map(raw => {
      if (!raw || typeof raw.id !== 'string' || !/^[\w.:-]{1,255}$/.test(raw.id) || ids.has(raw.id) || typeof raw.kind !== 'string') throw { code: 'invalid_response' };
      ids.add(raw.id);
      // Only allowlisted calendar metadata is exposed; arbitrary stored fields stay on the server.
      if (recipientEditor && raw.kind === kind) nextPrivate.set(raw.id, recipients(raw.recipients ?? []));
      const clean = { id: raw.id, kind: ['log_digest', 'energy_report'].includes(raw.kind) ? raw.kind : 'unknown' };
      if (raw.kind === kind) {
        if(Object.hasOwn(raw,'channels')&&kind!=='energy_report')throw {code:'invalid_response'};
        for (const key of editable.filter(key => !['id', 'kind'].includes(key))) if (Object.prototype.hasOwnProperty.call(raw, key)) clean[key] = key === 'channels' ? normalizeChannels(raw[key]) : raw[key];
        if (raw.timezone !== undefined && typeof raw.timezone !== 'string') throw { code: 'invalid_response' };
        if (raw.weekday !== undefined && (!Number.isInteger(raw.weekday) || raw.weekday < 0 || raw.weekday > 6)) throw { code: 'invalid_response' };
        if (raw.month_day !== undefined && (!Number.isInteger(raw.month_day) || raw.month_day < 1 || raw.month_day > 31)) throw { code: 'invalid_response' };
        if (raw.timezone) try { new Intl.DateTimeFormat('en', { timeZone: raw.timezone }); } catch (_) { throw { code: 'invalid_response' }; }
        clean.next_fire = typeof raw.next_fire === 'string' && /^\d{4}-\d{2}-\d{2}T[\d:.]+(?:Z|[+-]\d{2}:\d{2})$/.test(raw.next_fire) && Number.isFinite(Date.parse(raw.next_fire)) ? raw.next_fire : null;
        clean.effective_timezone = null;
        if (typeof raw.effective_timezone === 'string' && raw.effective_timezone.length <= 128)
          try { new Intl.DateTimeFormat('en', { timeZone: raw.effective_timezone }); clean.effective_timezone = raw.effective_timezone; } catch (_) {}
      }
      if (raw.kind === kind && (!['daily', 'weekly', 'monthly'].includes(raw.cadence) ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time) || typeof raw.enabled !== 'boolean')) throw { code: 'invalid_response' };
      return clean;
    });
    privateRows = nextPrivate;
    return cleanList;
  };
  // list_schedules also exists in 2.1.2, which silently drops calendar fields.
  // Confirm the loaded integration through HA's manifest API before any mutation.
  const supportsCalendar = (manifest, minimumMinor = 2) => {
    if (manifest?.domain !== 'ha_tools_email' || typeof manifest.version !== 'string' ||
      !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest.version)) return false;
    const version = manifest.version.split('.').map(Number);
    return version.every(Number.isSafeInteger) && version.join('.') === manifest.version && (version[0] > 2 || version[0] === 2 && version[1] >= minimumMinor);
  };
  const unavailable = error => ['unknown_command', 'not_found'].includes(error?.code);
  const read = () => {
    if (!allowed()) return Promise.resolve();
    if (typeof hass.callWS !== 'function') { checked = true; status = { state: 'not_checked', reason: 'unavailable' }; notify(); return Promise.resolve(); }
    if (reading) return reading.promise;
    const token = { epoch, promise: null }, source = hass;
    reading = token; calendarCompatible = false; mailCompatible = false; checked = true; status = { state: pendingExpected ? 'unconfirmed' : 'not_checked', reason: 'loading' };
    token.promise = (async () => {
      try {
        const manifest = await request(source, { type: 'manifest/get', integration: 'ha_tools_email' }, token);
        if (epoch !== token.epoch || reading !== token || !allowed()) return;
        mailCompatible = supportsCalendar(manifest, 3);
        if (!supportsCalendar(manifest)) throw { code: 'not_found' };
        const response = await request(source, { type: 'ha_tools_email/list_schedules' }, token);
        if (epoch !== token.epoch || reading !== token || !allowed()) return;
        rows = cleanRows(response); calendarCompatible = true;
        if (pendingExpected) {
          if (same(pendingExpected, rows.find(row => row.id === pendingExpected.id))) {
            const deleted = pendingExpected.deleted;
            pendingExpected = null; pendingRecipients = null; privateDraft = null; draft = null; status = { state: 'success', reason: deleted ? 'deleted' : 'saved' };
          } else status = { state: 'unconfirmed', reason: 'readback_mismatch' };
        } else status = { state: rows.some(row => row.kind === kind) ? 'success' : 'no_data', reason: 'loaded' };
      } catch (error) {
        if (epoch !== token.epoch || reading !== token || !allowed()) return;
        rows = []; privateRows.clear();
        status = { state: pendingExpected ? 'unconfirmed' : 'not_checked',
          reason: unavailable(error) ? 'unavailable' : error?.code === 'request_timeout' ? 'read_timeout' : 'read_failed' };
      } finally { if (epoch === token.epoch && reading === token) { reading = null; notify(); } }
    })();
    notify(); return token.promise;
  };
  const validate = value => {
    if (Object.hasOwn(value,'channels')) { if(kind !== 'energy_report')throw {code:'invalid_channels'}; normalizeChannels(value.channels); }
    if (!['daily', 'weekly', 'monthly'].includes(value.cadence) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.time)) throw { code: 'invalid_fields' };
    if (value.timezone) {
      if (value.timezone.length > 128 || /^(posix\/|right\/)|^(localtime|posixrules)$/.test(value.timezone)) throw { code: 'invalid_timezone' };
      try { new Intl.DateTimeFormat('en', { timeZone: value.timezone }); } catch (_) { throw { code: 'invalid_timezone' }; }
    }
    if (value.cadence === 'weekly' && (!Number.isInteger(value.weekday) || value.weekday < 0 || value.weekday > 6)) throw { code: 'invalid_fields' };
    if (value.cadence === 'monthly' && (!Number.isInteger(value.month_day) || value.month_day < 1 || value.month_day > 31)) throw { code: 'invalid_fields' };
  };
  const save = async () => {
    if (!allowed() || !calendarCompatible || !draft || writing || reading || pendingExpected || !['success', 'no_data', 'error'].includes(status.state)) return;
    let expected;
    try {
      validate(draft);
      expected = { id: draft.id, kind, cadence: draft.cadence, time: draft.time, enabled: draft.enabled === true };
      if (Object.hasOwn(draft,'channels')) expected.channels=normalizeChannels(draft.channels);
      if (draft.timezone) expected.timezone = draft.timezone;
      if (draft.cadence === 'weekly') expected.weekday = draft.weekday;
      if (draft.cadence === 'monthly') expected.month_day = draft.month_day;
      if (recipientEditor && privateDraft !== null) expected.recipients = recipients(privateDraft);
    } catch (error) { status = { state: 'error', reason: error.code || 'invalid_fields' }; notify(); return; }
    const useHaTimezone = !!rows.find(row => row.id === draft.id)?.timezone && !draft.timezone;
    const requestEpoch = epoch, source = hass;
    pendingRecipients = expected.recipients ? [...expected.recipients] : null;
    pendingExpected = Object.fromEntries(Object.entries(expected).filter(([key]) => key !== 'recipients')); writing = true; status = { state: 'not_checked', reason: 'saving' }; notify();
    try {
      await request(source, { type: 'ha_tools_email/set_schedule', action: 'upsert', schedule: useHaTimezone ? { ...expected, use_ha_timezone: true } : expected });
      if (requestEpoch !== epoch || !allowed()) return;
      // The acknowledgement (and its embedded schedules) cannot confirm storage: use a separate read.
      await read();
    } catch (error) {
      if (requestEpoch !== epoch || !allowed()) return;
      const rejected = ['invalid_payload', 'unauthorized', 'unknown_command', 'not_found'].includes(error?.code);
      if (rejected) { pendingExpected = null; pendingRecipients = null; }
      status = { state: rejected ? 'error' : 'unconfirmed', reason: rejected ? 'save_rejected' : 'write_unknown' };
    } finally { if (requestEpoch === epoch) { writing = false; notify(); } }
  };
  const previewRead = (manual = null) => {
    if (!allowed() || (!manual && !calendarCompatible) || reading || previewing || writing || pendingExpected) return previewing?.promise || Promise.resolve();
    const selection = manual || draft || rows.find(row => row.kind === kind);
    if (!selection) return Promise.resolve();
    try { if (manual) {
      if (!['daily', 'weekly', 'monthly'].includes(selection.cadence) || !['rolling', 'calendar'].includes(selection.period_mode)) throw { code: 'invalid_fields' };
    } else validate(selection); } catch (error) { previewStatus = { state: 'error', reason: error.code }; notify(); return Promise.resolve(); }
    const token = { epoch, promise: null }, source = hass;
    const message = { type: 'ha_tools_email/' + (kind === 'energy_report' ? 'preview_energy_report' : 'preview_log_digest'), cadence: selection.cadence };
    if (kind === 'energy_report') message.calendar_period = true;
    if (selection.timezone) message.timezone = selection.timezone;
    previewing = token; preview = null; previewStatus = { state: 'not_checked', reason: 'loading' };
    token.promise = (async () => {
      try {
        if (manual) {
          const manifest = await request(source, { type: 'manifest/get', integration: 'ha_tools_email' }, token);
          if (epoch !== token.epoch || previewing !== token || !allowed()) return;
          if (!supportsCalendar(manifest, 3)) throw { code: 'mail_upgrade_required' };
        }
        if (manual || mailCompatible) {
          delete message.calendar_period;
          message.format = 'mail'; message.period_mode = manual?.period_mode || 'calendar';
          if (kind === 'log_digest' && manual?.max_entries !== undefined) message.max_entries = manual.max_entries;
        }
        const response = await request(source, message, token);
        if (epoch !== token.epoch || previewing !== token || !allowed()) return;
        if (message.format === 'mail') {
          const rawPeriod = response?.period;
          const from = rawPeriod?.from ?? (kind === 'energy_report' ? rawPeriod?.start : undefined);
          const to = rawPeriod?.to ?? (kind === 'energy_report' ? rawPeriod?.end : undefined);
          if (!response || response.cadence !== message.cadence || typeof response.subject !== 'string' ||
            typeof response.body !== 'string' || typeof response.html !== 'string' || response.html.length > 2000000 ||
            typeof from !== 'string' || typeof to !== 'string' ||
            !Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(to)) ||
            Date.parse(from) >= Date.parse(to) ||
            (rawPeriod.from != null && rawPeriod.start != null && Date.parse(rawPeriod.from) !== Date.parse(rawPeriod.start)) ||
            (rawPeriod.to != null && rawPeriod.end != null && Date.parse(rawPeriod.to) !== Date.parse(rawPeriod.end)) ||
            response.period.semantics !== (message.period_mode === 'calendar' ? 'previous_completed_calendar_period' :
              kind === 'log_digest' ? 'rolling_retained_last_observed' : 'rolling_completed_hours') ||
            typeof response.source !== 'object' || response.source === null ||
            response.source.name !== (kind === 'log_digest' ? 'system_log' : 'recorder') ||
            typeof response.source.complete !== 'boolean' ||
            typeof response.generated_at !== 'string' || !Number.isFinite(Date.parse(response.generated_at))) throw { code: 'invalid_response' };
          preview = { cadence: response.cadence, subject: response.subject, body: response.body, html: response.html,
            period: { ...response.period, from, to }, source: { ...response.source }, generated_at: response.generated_at,
            effective_timezone: response.effective_timezone };
          previewStatus = { state: response.source.status === 'no_data' ? 'no_data' : response.source.complete === false ? 'partial' : 'success', reason: 'loaded' }; return;
        }
        if (kind === 'energy_report') {
          if (typeof projectPreview !== 'function') throw { code: 'invalid_response' };
          const projected = projectPreview(response, message);
          if (!projected || !['success', 'partial', 'no_data'].includes(projected.state)) throw { code: 'invalid_response' };
          preview = projected.value; previewStatus = { state: projected.state, reason: 'loaded' };
          return;
        }
        if (!response || response.cadence !== message.cadence || !(response.total === null || (Number.isInteger(response.total) && response.total >= 0)) ||
          typeof response.period?.from !== 'string' || typeof response.period?.to !== 'string' ||
          response.period.semantics !== 'previous_completed_calendar_period' || typeof response.effective_timezone !== 'string' ||
          response.source?.name !== 'system_log' || response.source.count_semantics !== 'retained_aggregates' ||
          typeof response.source.complete !== 'boolean' || !Number.isInteger(response.source.retained_entries) ||
          response.source.retained_entries < 0) throw { code: 'invalid_response' };
        const c = response.source.coverage;
        const storedCoverage = c && typeof c === 'object' && !Array.isArray(c) &&
          typeof c.complete === 'boolean' && c.complete === response.source.complete &&
          Number.isFinite(c.covered_seconds) && c.covered_seconds >= 0 &&
          Number.isFinite(c.requested_seconds) && c.requested_seconds > 0 && c.covered_seconds <= c.requested_seconds
          ? { complete: c.complete, covered_seconds: c.covered_seconds, requested_seconds: c.requested_seconds } : null;
        preview = { cadence: response.cadence, total: response.total,
          unique_problems: Number.isInteger(response.unique_problems) && response.unique_problems >= 0 ? response.unique_problems : null,
          counts_complete: response.counts_complete === true,
          period: { from: response.period.from, to: response.period.to, semantics: response.period.semantics },
          effective_timezone: response.effective_timezone,
          source: { name: response.source.name, complete: response.source.complete, count_semantics: response.source.count_semantics, retained_entries: response.source.retained_entries, coverage: storedCoverage } };
        previewStatus = { state: response.source.complete ? (storedCoverage || response.source.retained_entries ? 'success' : 'no_data') : 'partial', reason: 'loaded' };
      } catch (error) {
        if (epoch !== token.epoch || previewing !== token || !allowed()) return;
        preview = null; previewStatus = { state: 'not_checked', reason: error?.code === 'mail_upgrade_required' ? 'mail_upgrade_required' : unavailable(error) ? 'unavailable' : error?.code === 'request_timeout' ? 'read_timeout' : 'read_failed' };
      } finally { if (epoch === token.epoch && previewing === token) { previewing = null; notify(); } }
    })();
    notify(); return token.promise;
  };
  return {
    setContext(value) {
      if (watchedConnection !== (value?.connection ?? null)) {
        unwatch(); connectionOffline = false; watchedConnection = value?.connection ?? null;
        const source = watchedConnection;
        const disconnect = () => { if (watchedConnection !== source) return; connectionOffline = true; reset(); if (context) context.online = false; contextLost(); notify(); };
        const ready = () => { if (watchedConnection !== source) return; connectionOffline = false; reset(); if (context) context.online = !browserOffline && hass?.connected !== false; contextLost(); notify(); };
        const offline = () => { browserOffline = true; reset(); if (context) context.online = false; contextLost(); notify(); };
        const online = () => { browserOffline = false; reset(); if (context) context.online = !connectionOffline && hass?.connected !== false && source?.connected !== false; contextLost(); notify(); };
        source?.addEventListener?.('disconnected', disconnect); source?.addEventListener?.('ready', ready);
        globalThis.addEventListener?.('offline', offline); globalThis.addEventListener?.('online', online);
        unwatch = () => { source?.removeEventListener?.('disconnected', disconnect); source?.removeEventListener?.('ready', ready);
          globalThis.removeEventListener?.('offline', offline); globalThis.removeEventListener?.('online', online); };
      }
      const next = capture(value);
      if (!context || Object.keys(next).some(key => next[key] !== context[key]) || !next.admin || !next.online) reset();
      hass = value; context = next;
    },
    discard() { unwatch(); watchedConnection = null; reset(); hass = null; context = null; },
    online() { return allowed(); },
    recipientsFor(id) { return allowed() && recipientEditor && privateRows.has(id) ? [...privateRows.get(id)] : null; },
    recipientModel() { return allowed() && recipientEditor && draft && privateDraft !== null ? [...privateDraft] : null; },
    updateRecipients(value) {
      if (!allowed() || !recipientEditor || !draft || writing || pendingExpected) return;
      privateDraft = [...value];
    },
    ensureRead() { if (!checked && allowed()) return read(); },
    refresh() { if (!writing) return read(); },
    edit(id) {
      if (!allowed() || !calendarCompatible || writing || pendingExpected || reading || !['success', 'no_data', 'error'].includes(status.state)) return;
      const row = rows.find(value => value.id === id && value.kind === kind);
      if (!row) return;
      previewing?.cancel?.(); previewing = null;
      privateDraft = recipientEditor ? [...(privateRows.get(id) || [])] : null;
      draft = { ...cloneRow(row), timezone: row.timezone || '', weekday: row.weekday ?? 0, month_day: row.month_day ?? 1 };
      preview = null; previewStatus = { state: 'not_checked', reason: 'initial' }; notify();
    },
    create(options = {}) {
      if (!allowed() || !calendarCompatible || reading || writing || pendingExpected || !['success', 'no_data'].includes(status.state)) return;
      let newChannels;
      if(Object.hasOwn(options,'channels')) {try {if(kind!=='energy_report')throw {code:'invalid_channels'};newChannels=normalizeChannels(options.channels,true);}catch(error){status={state:'error',reason:error.code};notify();return;}}
      // New IDs are allocated only after the explicit New action, never on open.
      let id;
      try {
        if (globalThis.crypto?.randomUUID) id = globalThis.crypto.randomUUID();
        else {
          const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
          bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
          const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
          id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
        }
      } catch (_) { status = { state: 'error', reason: 'id_unavailable' }; notify(); return; }
      previewing?.cancel?.(); previewing = null;
      privateDraft = recipientEditor ? [] : null;
      draft = { id, kind, cadence: 'daily', time: '08:00', enabled: false,
        timezone: '', weekday: 0, month_day: 1, ...(newChannels?{channels:newChannels}:{}) };
      preview = null; previewStatus = { state: 'not_checked', reason: 'initial' }; notify();
    },
    update(key, value) {
      if (!allowed() || !draft || writing || pendingExpected || !editable.includes(key) || ['id', 'kind'].includes(key)) return;
      if(key==='channels') {try {if(kind!=='energy_report')throw {code:'invalid_channels'};value=normalizeChannels(value,true);}catch(error){status={state:'error',reason:error.code};notify();return;}}
      draft = { ...draft, [key]: value };
      // A preview belongs to its exact selection; invalidate callbacks after an edit.
      if (previewing) { previewing.cancel?.(); previewing = null; }
      preview = null; previewStatus = { state: 'not_checked', reason: 'initial' };
    },
    cancel() { draft = null; privateDraft = null; preview = null; previewing?.cancel?.(); previewing = null; previewStatus = { state: 'not_checked', reason: 'initial' }; notify(); },
    save, preview: () => previewRead(), previewMail: selection => previewRead({ ...selection }),
    clearPreview() { previewing?.cancel?.(); previewing = null; preview = null; previewStatus = { state: 'not_checked', reason: 'initial' }; },
    async remove(id) {
      if (!allowed() || !calendarCompatible || reading || writing || pendingExpected || !rows.some(row => row.id === id && row.kind === kind) || !['success', 'no_data', 'error'].includes(status.state)) return;
      const requestEpoch = epoch, source = hass;
      pendingExpected = { id, deleted: true }; pendingRecipients = null; writing = true;
      status = { state: 'not_checked', reason: 'saving' }; notify();
      try {
        await request(source, { type: 'ha_tools_email/set_schedule', action: 'delete', schedule_id: id });
        if (requestEpoch === epoch && allowed()) await read();
      } catch (error) {
        if (requestEpoch !== epoch || !allowed()) return;
        const rejected = ['invalid_payload', 'unauthorized', 'unknown_command', 'not_found'].includes(error?.code);
        if (rejected) pendingExpected = null;
        status = { state: rejected ? 'error' : 'unconfirmed', reason: rejected ? 'save_rejected' : 'write_unknown' };
      } finally { if (requestEpoch === epoch) { writing = false; notify(); } }
    },
    model() { return { rows: rows.map(cloneRow), draft: draft ? cloneRow(draft) : null, status: { ...status },
      reading: !!reading, writing, locked: !!pendingExpected, previewing: !!previewing,
      preview: preview ? { ...preview } : null, previewStatus: { ...previewStatus } }; }
  };
}


// Local presentation only: consumers supply the existing immutable backend HTML.
// Reuse this factory for Log manual/schedule frames without sharing card/user state.
function createHaToolsMailPresentation({ escape = value => String(value), language = () => 'en' } = {}) {
  let states = new Map();
  const stateFor = id => {
    if (!states.has(id)) states.set(id, { device: 'phone', theme: 'light' });
    return states.get(id);
  };
  const supportsTheme = html => /<meta\b(?=[^>]*\sname\s*=\s*["']ha-tools-mail-presentation["'])(?=[^>]*\scontent\s*=\s*["']1["'])[^>]*>/i.test(html.replace(/<!--[\s\S]*?-->/g, ''));
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'">`;
  const text = (pl, en) => language() === 'pl' ? pl : en;
  return {
    clear() { states = new Map(); },
    render(html, id, title) {
      const state = stateFor(id), themed = supportsTheme(html);
      if (!themed) state.theme = 'light';
      const button = (group, value, label, disabled = false) => `<button type="button" data-mail-preview-${group}="${value}" aria-pressed="${state[group] === value}" ${disabled ? 'disabled' : ''} style="min-height:44px;min-width:44px;padding:8px 12px;font:inherit;cursor:pointer">${label}</button>`;
      return `<div data-mail-presentation="${escape(id)}" style="min-width:0;max-width:100%">
        <div role="group" aria-label="${text('Rozmiar podglądu', 'Preview size')}" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0"><span>${text('Rozmiar:', 'Size:')}</span>${button('device', 'phone', text('Telefon', 'Phone'))}${button('device', 'desktop', text('Komputer', 'Computer'))}</div>
        <div role="group" aria-label="${text('Motyw podglądu', 'Preview theme')}" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0"><span>${text('Motyw:', 'Theme:')}</span>${button('theme', 'light', text('Jasny', 'Light'))}${button('theme', 'dark', text('Ciemny', 'Dark'), !themed)}</div>
        ${!themed ? `<p role="status">${text('Ciemny podgląd wymaga HA Tools Email 2.4+.', 'Dark preview requires HA Tools Email 2.4+.')}</p>` : ''}
        <div data-mail-preview-scroll style="max-width:100%;min-width:0;overflow-x:auto"><iframe id="${escape(id)}" title="${escape(title)}" sandbox="" referrerpolicy="no-referrer" style="display:block;box-sizing:border-box;width:${state.device === 'phone' ? 390 : 680}px;max-width:none;height:600px;border:1px solid var(--divider-color,#ddd);background:white"></iframe></div></div>`;
    },
    bind(root, id, html) {
      const frame = root.getElementById(id), state = stateFor(id), themed = supportsTheme(html);
      const controls = frame?.closest('[data-mail-presentation]');
      if (!controls) return;
      if (!themed) state.theme = 'light';
      const paint = () => {
        frame.style.width = `${state.device === 'phone' ? 390 : 680}px`;
        // Prefix before CSP and the untouched payload: explicit light also beats OS dark.
        const srcdoc = `<html data-mail-preview-theme="${state.theme}">` + csp + html;
        if (frame.srcdoc !== srcdoc) frame.srcdoc = srcdoc;
        for (const button of controls.querySelectorAll('button')) {
          const selected = button.dataset.mailPreviewDevice ? state.device === button.dataset.mailPreviewDevice : state.theme === button.dataset.mailPreviewTheme;
          button.setAttribute('aria-pressed', String(selected));
          button.style.fontWeight = selected ? '700' : '400';
          button.style.boxShadow = selected ? 'inset 0 0 0 2px var(--primary-color,#395fd1)' : '';
        }
      };
      for (const button of controls.querySelectorAll('button')) button.onclick = () => {
        if (button.disabled) return;
        const device = button.dataset.mailPreviewDevice, theme = button.dataset.mailPreviewTheme;
        if (device === 'phone' || device === 'desktop') state.device = device;
        if (themed && (theme === 'light' || theme === 'dark')) state.theme = theme;
        paint();
      };
      paint();
    }
  };
}
// END vendored ha-tools-email-schedules factory

// BEGIN vendored ha-tools-lists factory
// Shared list presentation. No registry writes, storage or global state.
function createListUi(language = 'en') {
  const collator = new Intl.Collator(language, {numeric:true, sensitivity:'base'});
  const compare = (a,b) => collator.compare(String(a ?? ''), String(b ?? ''));
  const createdAt = value => {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value * 1000 : 0;
    if (typeof value !== 'string' || !value.trim() || /^0(?:\.0+)?$/.test(value.trim())) return 0;
    const time = Date.parse(value);
    return Number.isFinite(time) && time > 0 ? time : 0;
  };
  const isNew = (value, now = Date.now()) => {
    const time = createdAt(value);
    return time > 0 && time <= now && now - time < 7 * 86400000;
  };
  return {compare, createdAt, isNew};
}
// END vendored ha-tools-lists factory

// BEGIN vendored ha-tools-email-history factory
// Pure ES-module factory. Vendor this function inside each consumer's own IIFE.
// Neither the controller nor renderer sends, saves, retries, or reads on open.
function createHaToolsEmailHistory({ escape = value => String(value == null ? '' : value).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]), clock = () => Date.now(),
  setTimer = setTimeout, clearTimer = clearTimeout, changed = () => {}, formatDate = null, displayTimezone = null, renderExplanation = null } = {}) {
  const kinds = new Set(['manual', 'test', 'log_digest', 'energy_report']);
  const cadences = new Set(['daily', 'weekly', 'monthly']);
  const outcomes = new Set(['accepted_by_smtp', 'preparation_failed', 'authentication_failed',
    'recipients_refused', 'partial_acceptance', 'tls_failed', 'transport_outcome_unknown',
    'send_failed', 'cancelled_outcome_unknown', 'outcome_unknown']);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const periodPattern = /^(daily:\d{4}-\d{2}-\d{2}|weekly:\d{4}-W\d{2}|monthly:\d{4}-\d{2})$/;
  let epoch = 0, context = null, pending = null, cancelPending = null;
  const empty = status => ({ status, attempts: [], limit: 128, retentionDays: 90, observedAt: null });
  const controller = { state: empty('idle'), timeoutMs: 10000 };
  const publish = state => { controller.state = state; changed(); };
  controller.discard = () => {
    epoch++;
    if (cancelPending) cancelPending();
    cancelPending = null; pending = null;
    publish(empty('idle'));
  };
  controller.setContext = hass => {
    const next = { admin: hass?.user?.is_admin === true,
      user: hass?.user?.id ?? hass?.user, connection: hass?.connection ?? null,
      online: !!hass && hass.connected !== false && hass.connection?.connected !== false,
      timezone: typeof hass?.config?.time_zone === 'string' ? hass.config.time_zone : null };
    if (context && (context.admin !== next.admin || context.user !== next.user ||
      context.connection !== next.connection || context.online !== next.online)) controller.discard();
    context = next;
    return next.admin && next.online;
  };
  function decode(value) {
    if (!value || value.schema !== 1 || value.limit !== 128 || value.retention_days !== 90 ||
      !Array.isArray(value.attempts)) return empty('unconfirmed');
    const now = clock(), cutoff = now - 90 * 86400000, seen = new Set(), rows = [];
    let partial = value.attempts.length > 128;
    for (const raw of value.attempts.slice(0, 128)) {
      const stamp = typeof raw?.timestamp === 'string' && raw.timestamp.length <= 64 &&
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(raw.timestamp) ? Date.parse(raw.timestamp) : NaN;
      if (!raw || typeof raw.id !== 'string' || !uuid.test(raw.id) ||
        !Number.isFinite(stamp) || stamp < cutoff || stamp > now || seen.has(raw.id.toLowerCase())) {
        partial = true; continue;
      }
      seen.add(raw.id.toLowerCase());
      const source = ['manual', 'schedule', 'unknown'].includes(raw.source) ? raw.source : 'unknown';
      const kind = kinds.has(raw.kind) ? raw.kind : null;
      const cadence = cadences.has(raw.cadence) ? raw.cadence : null;
      const period = typeof raw.period === 'string' && periodPattern.test(raw.period) ? raw.period : null;
      const scheduleRef = typeof raw.schedule_ref === 'string' && /^[0-9a-f]{64}$/.test(raw.schedule_ref) ? raw.schedule_ref : null;
      const recipientCount = Number.isInteger(raw.recipient_count) && raw.recipient_count >= 0 && raw.recipient_count <= 100000 ? raw.recipient_count : null;
      const outcome = outcomes.has(raw.outcome) ? raw.outcome : 'outcome_unknown';
      if (source !== raw.source || kind !== raw.kind || cadence !== raw.cadence || period !== raw.period ||
        scheduleRef !== raw.schedule_ref || recipientCount !== raw.recipient_count || outcome !== raw.outcome) partial = true;
      rows.push({ id: raw.id, timestamp: raw.timestamp, source, kind, cadence, period,
        schedule_ref: scheduleRef, recipient_count: recipientCount, outcome });
    }
    return { ...empty(partial ? 'partial' : 'ready'), attempts: rows, observedAt: new Date(now).toISOString() };
  }
  controller.refresh = hass => {
    if (!controller.setContext(hass)) return Promise.resolve(controller.state);
    if (pending) return pending;
    const token = ++epoch;
    publish(empty('loading'));
    let timer;
    const invalidated = new Promise(resolve => { cancelPending = () => resolve({ stale: true }); });
    const deadline = new Promise(resolve => { timer = setTimer(() => resolve({ timeout: true }), controller.timeoutMs); });
    const read = Promise.resolve().then(() => {
      if (token !== epoch) return { stale: true };
      return hass.callWS({ type: 'ha_tools_email/get_attempt_history' });
    }).then(value => ({ value }), () => ({ failed: true }));
    pending = Promise.race([read, deadline, invalidated]).then(result => {
      clearTimer(timer);
      if (token !== epoch) return controller.state;
      pending = null; cancelPending = null;
      if (result.stale) return controller.state;
      publish(result.timeout ? empty('unconfirmed') : result.failed ? empty('error') : decode(result.value));
      // The request epoch changes after the timeout; late results have no side effects.
      epoch++;
      return controller.state;
    });
    return pending;
  };
  controller.render = (language = 'en') => {
    const pl = language === 'pl', state = controller.state;
    let timezone = (typeof displayTimezone === 'function' ? displayTimezone() : null) || context?.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    try { new Intl.DateTimeFormat('en', { timeZone: timezone }).format(); }
    catch (_) { timezone = 'UTC'; }
    const labels = pl ? ['Data', 'Źródło', 'Rodzaj', 'Częstotliwość', 'Okres', 'Odbiorcy (liczba)', 'Wynik'] :
      ['Date', 'Source', 'Kind', 'Cadence', 'Period', 'Recipient count', 'Outcome'];
    const text = {
      idle: pl ? 'Nie sprawdzono. Odśwież, aby odczytać historię serwera.' : 'Not checked. Refresh to read server history.',
      loading: pl ? 'Wczytywanie historii serwera…' : 'Loading server history…',
      error: pl ? 'Historia niedostępna. Możesz ponownie odczytać dane.' : 'History unavailable. You can read the data again.',
      unconfirmed: pl ? 'Odczyt niepotwierdzony. Nie pokazujemy wcześniejszych wierszy.' : 'Read unconfirmed. Previous rows are not shown.',
      partial: pl ? 'Częściowy odczyt: pokazano wyłącznie poprawne metadane.' : 'Partial read: only valid metadata is shown.',
      ready: state.attempts.length ? (pl ? 'Odczytano zachowaną historię.' : 'Retained history read.') :
        (pl ? 'Brak zachowanych prób wysyłki.' : 'No retained send attempts.')
    };
    const date = stamp => {
      if (typeof formatDate === 'function') return formatDate(stamp) || '—';
      const dt = new Date(stamp);
      return `${dt.toLocaleString(pl ? 'pl-PL' : 'en-US', { timeZone: timezone })} (${stamp})`;
    };
    const range = state.attempts.map(row => row.timestamp).sort((a, b) => Date.parse(a) - Date.parse(b));
    const outcomeLabels = pl ? {
      accepted_by_smtp: 'Przyjęte przez serwer SMTP', preparation_failed: 'Błąd przygotowania',
      authentication_failed: 'Błąd uwierzytelnienia', recipients_refused: 'Odbiorcy odrzuceni',
      partial_acceptance: 'Częściowe przyjęcie przez SMTP', tls_failed: 'Błąd TLS',
      transport_outcome_unknown: 'Nieznany wynik transportu', send_failed: 'Błąd wysyłania',
      cancelled_outcome_unknown: 'Przerwano; wynik nieznany', outcome_unknown: 'Wynik nieznany'
    } : {
      accepted_by_smtp: 'Accepted by SMTP server', preparation_failed: 'Preparation failed',
      authentication_failed: 'Authentication failed', recipients_refused: 'Recipients refused',
      partial_acceptance: 'Partial SMTP acceptance', tls_failed: 'TLS failed',
      transport_outcome_unknown: 'Transport outcome unknown', send_failed: 'Send failed',
      cancelled_outcome_unknown: 'Cancelled; outcome unknown', outcome_unknown: 'Outcome unknown'
    };
    const sourceLabels = pl ? { manual: 'Ręcznie', schedule: 'Harmonogram', unknown: 'Nieznane' } :
      { manual: 'Manual', schedule: 'Scheduled', unknown: 'Unknown' };
    const kindLabels = pl ? { manual: 'Wiadomość', test: 'Test', log_digest: 'Raport dziennika', energy_report: 'Raport energii' } :
      { manual: 'Message', test: 'Test', log_digest: 'Log digest', energy_report: 'Energy report' };
    const cadenceLabels = pl ? { daily: 'Codziennie', weekly: 'Co tydzień', monthly: 'Co miesiąc' } :
      { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };
    const periodLabel = value => {
      if (value === null) return '—';
      const [cadence, key] = value.split(':');
      const prefix = pl ? { daily: 'Dzień', weekly: 'Tydzień', monthly: 'Miesiąc' } :
        { daily: 'Day', weekly: 'Week', monthly: 'Month' };
      return `${prefix[cadence]} ${key}`;
    };
    const rows = state.attempts.map(row => [date(row.timestamp), sourceLabels[row.source], kindLabels[row.kind] ?? '—', cadenceLabels[row.cadence] ?? '—',
      periodLabel(row.period), row.recipient_count ?? '—', outcomeLabels[row.outcome]]);
    const explanation = `<p>${pl ? 'Metadane prób z serwera Home Assistant. Przyjęcie przez SMTP nie potwierdza dostarczenia. Wyniki nieznane i częściowe nie uruchamiają ponownej wysyłki.' :
        'Attempt metadata from your Home Assistant server. SMTP acceptance does not confirm delivery. Unknown and partial outcomes do not trigger another send.'}</p>
      <p>${pl ? 'Strefa czasu widoku' : 'Display timezone'}: ${escape(timezone)}.</p>
      <p>${pl ? 'Maksymalnie 128 prób / 90 dni. To zachowany zakres, nie pełna historia.' : 'At most 128 attempts / 90 days. This is the retained range, not a complete history.'}</p>
      <p>${pl ? 'Odczytano o' : 'Read at'}: ${state.observedAt ? escape(date(state.observedAt)) : '—'}. ${pl ? 'Zakres dotyczy chwili odczytu.' : 'The range describes the time of this read.'}</p>
      <p>${pl ? 'Najstarsza' : 'Oldest'}: ${range.length ? escape(date(range[0])) : '—'} · ${pl ? 'Najnowsza' : 'Newest'}: ${range.length ? escape(date(range[range.length - 1])) : '—'}</p>`;
    return `<section class="attempt-history" aria-label="${pl ? 'Historia prób SMTP' : 'SMTP attempt history'}">
      <h3>${pl ? 'Serwerowa historia prób wysyłki' : 'Server send attempt history'}${typeof renderExplanation === 'function' ? ` (${rows.length})` : ''}</h3>
      ${typeof renderExplanation === 'function' ? renderExplanation(explanation, { language, state }) : explanation}
      <div class="history-actions"><button type="button" id="history-refresh" ${state.status === 'loading' ? 'aria-busy="true"' : ''}>${pl ? 'Odśwież historię' : 'Refresh history'}</button>
      <button type="button" id="history-discard">${pl ? 'Odrzuć odczyt' : 'Discard read'}</button></div>
      <p role="status" aria-live="polite">${text[state.status]}</p>
      ${rows.length ? `<table class="history-records" role="table"><caption>${pl ? 'Zachowane metadane prób' : 'Retained attempt metadata'}</caption><thead role="rowgroup"><tr role="row">${labels.map(label => `<th scope="col" role="columnheader">${label}</th>`).join('')}</tr></thead>
        <tbody role="rowgroup">${rows.map((cells, index) => {
          const row = state.attempts[index];
          return `<tr role="row" data-attempt-id="${escape(row.id)}" data-source="${escape(row.source)}" data-kind="${escape(row.kind ?? '')}" data-cadence="${escape(row.cadence ?? '')}" data-period="${escape(row.period ?? '')}" data-outcome="${escape(row.outcome)}">${cells.map((cell, i) => `<td role="cell" data-label="${labels[i]}">${escape(cell)}${i === 0 && typeof formatDate === 'function' ? `<details data-log-disclosure-key="attempt-${escape(row.id)}"><summary>${pl ? 'Surowy czas' : 'Raw time'}</summary><p>${escape(row.timestamp)}</p></details>` : ''}</td>`).join('')}</tr>`;
        }).join('')}</tbody></table>` : ''}
    </section>`;
  };
  return controller;
}
// END vendored ha-tools-email-history factory
// Provenance: ha-tools-shared shared/ha-tools-card-layout.js 1.0.4 SHA256 c5ef920d7c00567abd9a1f1fc4d7cf210d700281a125f08badf63adf5e356319
// HA_CARD_LAYOUT_START
// HA Tools card layout DB1 1.0.4 (ha-tools-shared shared/ha-tools-card-layout.js):
// variants, sections grid, appearance, tap/hold/double actions, small-card
// summary rendering, full-card dialog, ha-form editor schema and guarded
// registration. Vendored inside each consumer's closure, never a window API.
//
// Contract for consumers (one card):
//   const L = createCardLayoutV1();
//   setConfig(raw)      { this._raw = raw; this._layout = L.normalizeCardLayoutConfig(raw, SPEC); }
//   getGridOptions()    { return L.cardGridOptions(this._layout, SPEC); }
//   getCardSize()       { return L.cardSize(this._layout, SPEC); }
//   render small        root.innerHTML = `<style>${L.layoutCss}</style>` +
//                         L.renderSummary(this._layout, SPEC.summary(hass, this._layout), esc);
//                       L.bindCardActions(root.querySelector('[data-hat-open]'), {
//                         tap: () => L.fireTapAction(this, L.tapAction(this._layout), {tagName, config: L.fullConfigFor(this._raw), hass}),
//                         hold: ..., doubleTap: ... });
//   full card         reads showTitle(config): false inside the full-card dialog, where
//                       only the card's own title text is hidden (actions, status stay).
//   `variant` absent (normalized.variant === null) means the tool's own legacy
//   rendering and SPEC.fullGrid: existing YAML must render exactly as before.
//   Persist the raw config; the normalized object is runtime-only.
//
// State colours (1.0.4, one rule for the portfolio): ok and idle colour only
// the icon. warn and error also tint the card background with the theme's
// --warning-color / --error-color at STATE_TINT % over the card background
// (a translucent layer, so `flat` tints whatever is behind it the same way);
// text on a tinted card keeps >= 4.5:1 in HA's light and dark themes.
// accent: theme opts out (theme colour instead of state colour). Themes and
// card-mod override the layer with --ha-tools-warn-tint / --ha-tools-error-tint.
// Tools must not add their own state background on top of it.
// Compact (1.0.4): its height does not depend on width or the user's role.
// Every line is one line with an ellipsis and its full text in `title`;
// action buttons never wrap; when quick actions are configured but none is
// offered to this user (e.g. administrator-only actions for a household
// member) the empty action row keeps its height.
function createCardLayoutV1() {
  // Not named VERSION: frontend publish checks take a plugin's own version from
  // a version constant of that name in the asset, and this module is vendored into plugins.
  const LAYOUT_VERSION = '1.0.4';
  const VARIANTS = ['button', 'tile', 'compact', 'full'];
  const TAP_KINDS = ['full', 'more-info', 'navigate'];
  const GESTURE_KINDS = ['none', 'full', 'more-info', 'navigate'];
  const APPEARANCES = ['card', 'flat', 'pill'];
  const ACCENTS = ['state', 'theme'];
  const STATES = ['ok', 'warn', 'error', 'idle'];
  const BOOLEANS = ['show_header', 'show_help', 'show_support', 'show_icon', 'show_name', 'show_state'];
  const MAX_QUICK_ACTIONS = 3;
  const BASE_DEFAULTS = {show_header:true, show_help:true, show_support:true, show_icon:true, show_name:true,
    show_state:true, appearance:'card', accent:'state', tap_target:'full', hold_action:'none', double_tap_action:'none'};
  const GRID = {
    button: {columns:6, rows:1, min_columns:3, min_rows:1, max_rows:1},
    tile: {columns:6, rows:1, min_columns:3, min_rows:1, max_rows:2},
    compact: {columns:12, rows:'auto', min_rows:2, min_columns:6},
  };
  const DEFAULT_FULL_GRID = {columns:12, min_rows:3, min_columns:6};
  // Shared by layoutCss and estimateRows: every text line is nowrap+ellipsis
  // and actions never wrap, so heights do not depend on the card width.
  const METRICS = {row:56, gap:8, pad:8, icon:36, line:20, small:16, action:36, lineGap:4};
  // Button and tile wider than 140 px follow Bubble Card's button (measured on
  // a live dashboard): 42 px icon circle, 24 px glyph, 10 px to the text, 13/18
  // name, 12/18 state at 70 % opacity, 16 px after the text.
  const BUTTON = {icon:42, glyph:24, textGap:10, name:13, state:12, line:18, end:16, stateOpacity:0.7};
  // Background tint of warn and error cards, in % of the state colour.
  const STATE_TINT = 16;
  const ENTITY_ID = /^[a-z0-9_]+\.[a-z0-9_]+$/;
  const ICON = /^[a-z0-9-]+:[a-z0-9-]+$/;
  const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const copy = value => Array.isArray(value) ? value.map(copy) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copy(v)])) : value;
  const label = (value, language) => {
    if (value && typeof value === 'object') return String(String(language).startsWith('pl') ? value.pl ?? value.en ?? '' : value.en ?? value.pl ?? '');
    return value == null ? '' : String(value);
  };
  const validPath = value => typeof value === 'string' && value.length <= 512 && /^\/(?!\/)[^\s\\\u0000-\u001f\u007f]*$/.test(value);

  // ---- spec ---------------------------------------------------------------
  function checkSpec(spec = {}) {
    if (!spec || typeof spec !== 'object') throw new TypeError('card layout spec must be an object');
    const tabs = spec.tabs || [];
    if (!Array.isArray(tabs) || new Set(tabs).size !== tabs.length || tabs.some(id => typeof id !== 'string' || !id)) throw new TypeError('spec.tabs must be unique tab ids');
    if (spec.defaultTab !== undefined && !tabs.includes(spec.defaultTab)) throw new TypeError('spec.defaultTab must be one of spec.tabs');
    const variants = spec.variants || VARIANTS;
    if (!Array.isArray(variants) || !variants.length || variants.some(v => !VARIANTS.includes(v))) throw new TypeError('spec.variants must be a subset of ' + VARIANTS.join(', '));
    const quick = spec.quickActions || [];
    if (!Array.isArray(quick) || new Set(quick.map(a => a?.id)).size !== quick.length || quick.some(a => typeof a?.id !== 'string' || !a.id)) throw new TypeError('spec.quickActions must have unique ids');
    for (const [key, scope] of Object.entries(spec.scope || {})) {
      if (!['entity', 'area', 'select', 'text'].includes(scope?.selector)) throw new TypeError(`spec.scope.${key}.selector must be entity / area / select / text`);
      if (scope.selector === 'select' && !Array.isArray(scope.options)) throw new TypeError(`spec.scope.${key}.options must be a list`);
    }
    return {tabs, variants, quick, defaults:{...BASE_DEFAULTS, ...(spec.defaults || {})}, lenient:new Set(spec.lenientKeys || [])};
  }
  const defaultQuickActions = s => s.quick.filter(a => a.default === true).map(a => a.id).slice(0, MAX_QUICK_ACTIONS);
  const defaultTabFor = (spec, visible) => spec.defaultTab !== undefined && visible.includes(spec.defaultTab) ? spec.defaultTab : visible[0];

  // ---- normalization ------------------------------------------------------
  // Throws only for keys this module introduces. Keys listed in
  // spec.lenientKeys existed in the tool before DB1: an invalid value falls
  // back to the default exactly as the tool tolerated it. `title` never throws.
  function normalizeCardLayoutConfig(config, spec = {}) {
    if (config === undefined) config = {};
    if (!config || typeof config !== 'object' || Array.isArray(config)) throw new Error('Invalid configuration: expected an object');
    const s = checkSpec(spec);
    const out = {...config};
    const fail = (key, message) => { if (!s.lenient.has(key)) throw new Error(`${key}: ${message}`); return undefined; };
    const given = key => own(config, key) && config[key] !== undefined;

    // Variant. compact:true is the legacy flag; spec.legacyCompact keeps the
    // tool's old compact rendering (variant stays null, config.compact passes through).
    let variant = null;
    if (given('variant')) {
      variant = s.variants.includes(config.variant) ? config.variant : fail('variant', `expected one of ${s.variants.join(' / ')}`) ?? null;
    } else if (config.compact === true && !spec.legacyCompact && s.variants.includes('compact')) variant = 'compact';
    out.variant = variant;

    for (const key of BOOLEANS) out[key] = given(key) ? (typeof config[key] === 'boolean' ? config[key] : fail(key, 'expected true or false') ?? s.defaults[key]) : s.defaults[key];
    out.appearance = given('appearance') ? (APPEARANCES.includes(config.appearance) ? config.appearance : fail('appearance', 'expected card / flat / pill') ?? s.defaults.appearance) : s.defaults.appearance;
    out.accent = given('accent') ? (ACCENTS.includes(config.accent) ? config.accent : fail('accent', 'expected state / theme') ?? s.defaults.accent) : s.defaults.accent;
    if (given('icon') && !(typeof config.icon === 'string' && ICON.test(config.icon))) { fail('icon', 'expected an icon such as mdi:shield'); delete out.icon; }
    if (given('name') && typeof config.name !== 'string') { fail('name', 'expected text'); delete out.name; }
    if (given('title') && typeof config.title !== 'string' && typeof config.title !== 'number') delete out.title;

    // Entity and path used by tap/hold/double. spec.entityKey names a legacy
    // key (EO: `entity`) read when tap_entity is absent.
    const entity = given('tap_entity') ? config.tap_entity : spec.entityKey && given(spec.entityKey) ? config[spec.entityKey] : undefined;
    out.tap_entity = null;
    if (entity !== undefined) {
      if (typeof entity === 'string' && ENTITY_ID.test(entity)) out.tap_entity = entity;
      else if (given('tap_entity')) fail('tap_entity', 'expected an entity id such as sensor.example');
    }
    out.navigation_path = null;
    if (given('navigation_path')) {
      if (validPath(config.navigation_path)) out.navigation_path = config.navigation_path;
      else fail('navigation_path', 'expected a Home Assistant path starting with a single /');
    }
    const gesture = (key, kinds) => {
      if (!given(key)) return s.defaults[key];
      let value = config[key];
      if (typeof value === 'string' && value.startsWith('/') && kinds === TAP_KINDS) {
        // DH/Baby shipped `tap_target: /panel` before DB1.
        return validPath(value) ? {action:'navigate', navigation_path:value} : fail(key, 'path must start with a single /') ?? s.defaults[key];
      }
      if (typeof value === 'string' && spec.tapAliases && own(spec.tapAliases, value)) value = spec.tapAliases[value];
      if (typeof value === 'string') return kinds.includes(value) ? value : fail(key, `expected one of ${kinds.join(' / ')}`) ?? s.defaults[key];
      if (value && typeof value === 'object' && !Array.isArray(value) && kinds.includes(value.action)) {
        if (value.entity !== undefined && !(typeof value.entity === 'string' && ENTITY_ID.test(value.entity))) return fail(key, 'entity must be an entity id') ?? s.defaults[key];
        if (value.navigation_path !== undefined && !validPath(value.navigation_path)) return fail(key, 'navigation_path must start with a single /') ?? s.defaults[key];
        return {...value};
      }
      return fail(key, `expected one of ${kinds.join(' / ')}`) ?? s.defaults[key];
    };
    out.tap_target = gesture('tap_target', TAP_KINDS);
    out.hold_action = gesture('hold_action', GESTURE_KINDS);
    out.double_tap_action = gesture('double_tap_action', GESTURE_KINDS);
    for (const key of ['tap_target', 'hold_action', 'double_tap_action']) {
      const kind = typeof out[key] === 'string' ? out[key] : out[key].action;
      if (kind === 'more-info' && !(out[key].entity || out.tap_entity)) fail(key, 'more-info needs tap_entity');
      if (kind === 'navigate' && !(out[key].navigation_path || out.navigation_path)) fail(key, 'navigate needs navigation_path');
    }

    // Tabs exist only for tools that declare them; otherwise the keys pass through.
    if (s.tabs.length) {
      let visible = s.tabs;
      if (given('tabs')) {
        const tabs = config.tabs;
        if (Array.isArray(tabs) && tabs.length && new Set(tabs).size === tabs.length && tabs.every(id => s.tabs.includes(id))) visible = [...tabs];
        else fail('tabs', `expected a non-empty list of unique tabs from ${s.tabs.join(', ')}`);
      }
      out.tabs = visible;
      out.default_tab = defaultTabFor(spec, visible);
      if (given('default_tab')) {
        if (visible.includes(config.default_tab)) out.default_tab = config.default_tab;
        else fail('default_tab', `must be one of the visible tabs (${visible.join(', ')})`);
      }
    }

    if (s.quick.length) {
      out.quick_actions = defaultQuickActions(s);
      if (given('quick_actions')) {
        const ids = config.quick_actions, known = s.quick.map(a => a.id);
        if (Array.isArray(ids) && ids.length <= MAX_QUICK_ACTIONS && new Set(ids).size === ids.length && ids.every(id => known.includes(id))) out.quick_actions = [...ids];
        else fail('quick_actions', `expected up to ${MAX_QUICK_ACTIONS} unique actions from ${known.join(', ')}`);
      }
    }

    for (const [key, scope] of Object.entries(spec.scope || {})) {
      if (!given(key)) continue;
      const value = config[key], list = Array.isArray(value) ? value : [value];
      const ok = (scope.multiple ? Array.isArray(value) : !Array.isArray(value)) && list.every(item =>
        scope.selector === 'entity' ? typeof item === 'string' && ENTITY_ID.test(item) && (!scope.domain || item.startsWith(scope.domain + '.'))
          : scope.selector === 'select' ? scope.options.some(option => (option?.value ?? option) === item)
            : typeof item === 'string' && item.length > 0);
      // A lenient (pre-DB1) scope key keeps the tool's own handling of its value.
      if (!ok) fail(key, `invalid ${scope.selector}${scope.multiple ? ' list' : ''}`);
    }
    return out;
  }

  // ---- grid ---------------------------------------------------------------
  function cardGridOptions(normalized, spec = {}, state = {}) {
    const variant = normalized?.variant ?? null;
    if (state.expanded !== true && GRID[variant]) return {...GRID[variant]};
    if (variant === null && normalized?.compact === true && spec.legacyCompact?.grid) return {...spec.legacyCompact.grid};
    return {...(spec.fullGrid || DEFAULT_FULL_GRID)};
  }
  function cardSize(normalized, spec = {}, state = {}) {
    const variant = normalized?.variant ?? null;
    if (state.expanded !== true && (variant === 'button' || variant === 'tile')) return 1;
    if (state.expanded !== true && variant === 'compact') return spec.compactCardSize ?? 3;
    if (variant === null && normalized?.compact === true && spec.legacyCompact?.cardSize) return spec.legacyCompact.cardSize;
    return spec.fullCardSize ?? 6;
  }
  // Rows the small variant needs in a sections grid (56 px rows, 8 px gaps).
  function estimateRows(variant, shape = {}) {
    const m = METRICS;
    let height;
    if (variant === 'button' || variant === 'tile') height = m.row;
    else if (variant === 'compact') {
      height = m.pad * 2 + m.icon;
      if (shape.secondary) height += m.lineGap + m.line;
      if (Math.min(shape.actions || 0, MAX_QUICK_ACTIONS) > 0) height += m.lineGap + m.action;
    } else return null;
    return Math.max(1, Math.ceil((height + m.gap) / (m.row + m.gap)));
  }

  // ---- actions ------------------------------------------------------------
  // Descriptor: {kind:'open-full'|'more-info'|'navigate'|'none', entityId?, path?}
  function tapAction(normalized, which = 'tap') {
    const key = which === 'hold' ? 'hold_action' : which === 'double_tap' ? 'double_tap_action' : 'tap_target';
    const value = normalized?.[key] ?? (key === 'tap_target' ? 'full' : 'none');
    const kind = typeof value === 'string' ? value : value?.action;
    if (kind === 'more-info') {
      const entityId = value?.entity || normalized.tap_entity;
      return entityId ? {kind:'more-info', entityId} : {kind:'none'};
    }
    if (kind === 'navigate') {
      const path = value?.navigation_path || normalized.navigation_path;
      return validPath(path) ? {kind:'navigate', path} : {kind:'none'};
    }
    if (kind === 'full') return {kind:'open-full'};
    return {kind:'none'};
  }
  // Dispatches HA's own frontend events; never calls services. Returns true
  // when handled. 'open-full' needs fullCard = {tagName, config, hass?, title?, language?};
  // the dialog title is the small card's name, title or tool name (displayNameFor).
  function fireTapAction(host, descriptor, fullCard) {
    const win = host?.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
    if (!win || !descriptor) return false;
    const Custom = win.CustomEvent || (typeof CustomEvent !== 'undefined' ? CustomEvent : null);
    if (descriptor.kind === 'more-info' && typeof descriptor.entityId === 'string' && ENTITY_ID.test(descriptor.entityId)) {
      host.dispatchEvent(new Custom('hass-more-info', {detail:{entityId:descriptor.entityId}, bubbles:true, composed:true}));
      return true;
    }
    if (descriptor.kind === 'navigate' && validPath(descriptor.path)) {
      win.history.pushState(null, '', descriptor.path);
      win.dispatchEvent(new Custom('location-changed', {detail:{replace:false}}));
      return true;
    }
    if (descriptor.kind === 'open-full' && fullCard?.tagName) return !!openFullCardDialog(host, fullCard.tagName, fullCard.config, fullCard);
    return false;
  }
  // Pointer, click and keyboard (Enter/Space) on the [data-hat-open] element.
  // Without a doubleTap handler a tap fires immediately.
  function bindCardActions(element, handlers = {}, options = {}) {
    const holdMs = options.holdMs ?? 500, doubleMs = options.doubleMs ?? 250;
    let holdTimer = null, tapTimer = null, held = false;
    const clearHold = () => { if (holdTimer !== null) clearTimeout(holdTimer); holdTimer = null; };
    const tap = () => {
      if (!handlers.doubleTap) { handlers.tap?.(); return; }
      if (tapTimer !== null) { clearTimeout(tapTimer); tapTimer = null; handlers.doubleTap(); return; }
      tapTimer = setTimeout(() => { tapTimer = null; handlers.tap?.(); }, doubleMs);
    };
    const down = event => {
      if (!handlers.hold || (event.button !== undefined && event.button !== 0)) return;
      held = false; clearHold();
      holdTimer = setTimeout(() => { holdTimer = null; held = true; handlers.hold(); }, holdMs);
    };
    const click = event => { clearHold(); if (held) { held = false; event.preventDefault?.(); return; } tap(); };
    const key = event => {
      if (event.repeat || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault?.(); handlers.tap?.();
    };
    const menu = event => { if (handlers.hold) event.preventDefault?.(); };
    const listeners = [['pointerdown', down], ['pointerup', clearHold], ['pointercancel', clearHold], ['pointerleave', clearHold], ['click', click], ['keydown', key], ['contextmenu', menu]];
    for (const [type, fn] of listeners) element.addEventListener(type, fn);
    return () => { clearHold(); if (tapTimer !== null) clearTimeout(tapTimer); tapTimer = null; for (const [type, fn] of listeners) element.removeEventListener(type, fn); };
  }
  // The config given to the full card inside the dialog: same tool settings,
  // full layout, no small-card keys (prevents a dialog opening a dialog).
  // The dialog header already shows the title, so show_title: false asks the
  // card to hide only its own title text; its header actions and status stay.
  // show_header is never set here: an explicit value in the YAML passes through.
  // A card that ignores show_title shows the title twice, which is harmless.
  function fullConfigFor(config = {}) {
    const out = copy(config);
    for (const key of ['compact', 'tap_target', 'tap_entity', 'navigation_path', 'hold_action', 'double_tap_action', 'appearance', 'accent', 'show_icon', 'show_name', 'show_state', 'icon', 'name', 'quick_actions']) delete out[key];
    out.variant = 'full';
    out.show_title = config?.show_title === true;
    return out;
  }
  // Whether a card shows its own title text (false only for show_title: false).
  const showTitle = config => config?.show_title !== false;
  // The full-card dialog title of a small card: its `name`, then its `title`,
  // then the tool's name, as renderSummary writes it on the [data-hat-open]
  // element; '' when absent.
  function displayNameFor(host) {
    const el = host?.shadowRoot?.querySelector?.('[data-hat-open][data-hat-name]');
    return el ? el.getAttribute('data-hat-name') || '' : '';
  }

  // ---- full card dialog ---------------------------------------------------
  const DIALOG_TAG = 'ha-tools-full-card-dialog-v1';
  // Behaviour revision of the dialog element. A window defines the element
  // once; when an older bundle defined it first, this copy uses its own tag
  // (DIALOG_TAG-r<revision>) instead of the older behaviour.
  const DIALOG_REVISION = 2;
  const DIALOG_CSS = `:host{position:fixed;inset:0;z-index:8;pointer-events:none}
dialog{pointer-events:auto;box-sizing:border-box;inline-size:min(calc(100vw - 32px),960px);max-inline-size:none;max-block-size:calc(100dvh - 32px);padding:0;border:var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--divider-color,#e0e0e0));border-radius:var(--ha-dialog-border-radius,var(--ha-card-border-radius,12px));background:var(--ha-dialog-surface-background,var(--card-background-color,#fff));color:var(--primary-text-color,#212121);overflow:hidden;display:flex;flex-direction:column}
dialog:not([open]){display:none}
dialog::backdrop{background:var(--ha-dialog-scrim-color,var(--dialog-backdrop-color,rgba(0,0,0,.32)))}
header{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 16px;border-block-end:1px solid var(--divider-color,#e0e0e0)}
h2{flex:1;min-inline-size:0;margin:0;font-size:18px;line-height:24px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button{display:grid;place-items:center;inline-size:44px;block-size:44px;padding:0;border:0;border-radius:50%;background:transparent;color:inherit;font:inherit;cursor:pointer}
button:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:2px}
.body{overflow:auto;overscroll-behavior:contain;padding:8px;min-block-size:0}
[data-hat-guard]{position:absolute;inline-size:1px;block-size:1px;overflow:hidden;opacity:0}
@media (max-width:599px){dialog{inline-size:100vw;block-size:100dvh;max-block-size:100dvh;margin:0;border:0;border-radius:0}}`;
  // Sequential focus order of a subtree, across open shadow roots and slots
  // (flat tree order). Hidden, disabled and inert elements are skipped.
  function tabbableElements(root) {
    const out = [];
    const visible = el => typeof el.checkVisibility === 'function' ? el.checkVisibility({visibilityProperty:true, checkVisibilityCSS:true}) : el.getClientRects?.().length > 0;
    const tabbable = el => el.tabIndex >= 0 && el.disabled !== true && !el.matches?.(':disabled') && !el.inert && !el.hasAttribute?.('data-hat-guard') && visible(el);
    const children = node => {
      if (node.shadowRoot) return [...node.shadowRoot.children];
      if (node.localName === 'slot' && typeof node.assignedElements === 'function') {
        const assigned = node.assignedElements({flatten:true});
        if (assigned.length) return assigned;
      }
      return [...(node.children || [])];
    };
    const visit = node => { for (const el of children(node)) { if (el.inert) continue; if (tabbable(el)) out.push(el); visit(el); } };
    visit(root);
    return out;
  }
  // Where Tab / Shift+Tab must move focus so it never leaves the modal dialog;
  // null lets the browser move it. `inside` = focus is in the dialog,
  // `active` = the deepest focused element, `list` = tabbableElements(dialog).
  function tabTrapTarget({shift = false, inside = true, active = null, list = []} = {}) {
    if (!list.length) return null;
    const first = list[0], last = list[list.length - 1];
    if (!inside) return shift ? last : first;
    if (!shift && active === last) return first;
    if (shift && active === first) return last;
    return null;
  }
  // Where focus goes when the dialog closes: the opener while it is still in
  // the page; after the small card re-rendered (opener replaced), the
  // [data-hat-open] element of the same card, then the card itself.
  function returnTarget(opener, host) {
    if (opener?.isConnected) return opener;
    if (!host?.isConnected) return null;
    const open = host.shadowRoot?.querySelector?.('[data-hat-open]');
    return open?.isConnected ? open : host;
  }
  // Focused elements from the document down through open shadow roots.
  function activeChain(doc) {
    const chain = [];
    for (let a = doc.activeElement; a; a = a.shadowRoot?.activeElement) chain.push(a);
    return chain;
  }
  // True when `el` sits inside an open modal <dialog> other than `own`.
  function inOtherModal(el, own) {
    for (let n = el; n; n = n.parentNode || n.host) if (n !== own && n.localName === 'dialog' && n.matches?.(':modal')) return true;
    return false;
  }
  // Defined once per window, whichever bundle loads first.
  function defineFullCardDialog(win) {
    const existing = win.customElements.get(DIALOG_TAG);
    if (existing && (existing.haToolsRevision || 0) >= DIALOG_REVISION) return DIALOG_TAG;
    const tag = existing ? `${DIALOG_TAG}-r${DIALOG_REVISION}` : DIALOG_TAG;
    if (win.customElements.get(tag)) return tag;
    win.customElements.define(tag, class extends win.HTMLElement {
      static get haToolsRevision() { return DIALOG_REVISION; }
      open({tagName, config, hass, title, language, opener, host}) {
        const doc = this.ownerDocument, view = doc.defaultView, pl = String(language || '').startsWith('pl');
        const root = this.shadowRoot || this.attachShadow({mode:'open'});
        root.innerHTML = `<style>${DIALOG_CSS}</style><dialog aria-labelledby="t" aria-modal="true"><header><h2 id="t"></h2><button type="button" data-close autofocus><ha-icon icon="mdi:close" aria-hidden="true"></ha-icon></button></header><div class="body"></div><span data-hat-guard tabindex="0" aria-hidden="true"></span></dialog>`;
        root.querySelector('h2').textContent = title ? String(title) : '';
        const close = root.querySelector('[data-close]');
        close.setAttribute('aria-label', pl ? 'Zamknij' : 'Close');
        const card = doc.createElement(tagName);
        card.setConfig(copy(config || {}));
        if (hass) card.hass = hass;
        root.querySelector('.body').append(card);
        this._card = card; this._opener = opener || null; this._host = host || null;
        this._id = Math.random().toString(36).slice(2);
        this._popstate = () => { if (view.history.state?.haToolsFullCard !== this._id) this.close(true); };
        const dialog = root.querySelector('dialog');
        dialog.addEventListener('cancel', event => { event.preventDefault(); this.close(); });
        close.addEventListener('click', () => this.close());
        // Focus trap: Tab after the last control and Shift+Tab before the close
        // button wrap around, so focus never reaches the page or browser chrome.
        // A dialog Home Assistant opens on top (more-info from a row in the
        // full card) keeps its own focus; ours resumes when it closes.
        this._keydown = event => {
          if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
          const chain = activeChain(doc), active = chain[chain.length - 1] || null, inside = chain.includes(this);
          if (!inside && inOtherModal(active, dialog)) return;
          const target = tabTrapTarget({shift:event.shiftKey, inside, active, list:tabbableElements(dialog)});
          if (target) { event.preventDefault(); target.focus(); }
        };
        this._lastFocus = null;
        dialog.addEventListener('focusin', event => { this._lastFocus = event.composedPath()[0] || null; });
        this._dialogClosed = () => setTimeout(() => {
          if (!this._id) return;
          const chain = activeChain(doc), active = chain[chain.length - 1] || null;
          if (chain.includes(this) || inOtherModal(active, dialog)) return;
          (this._lastFocus?.isConnected ? this._lastFocus : close).focus({preventScroll:true});
        }, 0);
        // Navigation from inside the full card leaves the dialog behind.
        this._href = view.location.href;
        this._location = () => { if (view.location.href !== this._href) this.close(true); };
        root.querySelector('[data-hat-guard]').addEventListener('focus', () => close.focus());
        doc.addEventListener('keydown', this._keydown, true);
        view.history.pushState({...(view.history.state || {}), haToolsFullCard:this._id}, '', view.location.href);
        view.addEventListener('popstate', this._popstate);
        view.addEventListener('location-changed', this._location);
        view.addEventListener('dialog-closed', this._dialogClosed);
        dialog.showModal();
        this._setBackground(true);
        if (root.activeElement !== close) close.focus();
        return this;
      }
      // The page behind the modal is inert and hidden from assistive technology
      // while it is open; only what this dialog changed is restored. Mounted in
      // Home Assistant's root, that is the branch holding the page and the
      // opener plus the other body children; HA's own dialogs mounted beside
      // it stay usable, so more-info opened from the full card works.
      _backgroundTargets() {
        const doc = this.ownerDocument, mount = this.parentNode;
        const skip = el => el === this || el.inert || ['script', 'style', 'link', 'template', 'meta'].includes(el.localName);
        if (!mount || mount === doc.body) return [...doc.body.children].filter(el => !skip(el));
        let branch = null;
        for (let n = this._opener; n; n = n.parentNode || n.host) if (n.parentNode === mount) { branch = n; break; }
        return [...[...mount.children].filter(el => !skip(el) && (el === branch || el.localName === 'home-assistant-main')),
          ...[...doc.body.children].filter(el => el !== mount.host && !skip(el))];
      }
      _setBackground(hidden) {
        if (hidden) {
          this._background = [];
          for (const el of this._backgroundTargets()) {
            this._background.push([el, el.getAttribute('aria-hidden')]);
            el.inert = true; el.setAttribute('aria-hidden', 'true');
          }
          return;
        }
        for (const [el, aria] of this._background || []) {
          el.inert = false;
          if (aria === null) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', aria);
        }
        this._background = [];
      }
      set hass(value) { if (this._card) this._card.hass = value; }
      get card() { return this._card || null; }
      disconnectedCallback() { if (this._id) this.close(true); }
      close(fromHistory = false) {
        if (!this._id) return;
        const doc = this.ownerDocument, view = doc.defaultView, id = this._id;
        this._id = null;
        view.removeEventListener('popstate', this._popstate);
        view.removeEventListener('location-changed', this._location);
        view.removeEventListener('dialog-closed', this._dialogClosed);
        doc.removeEventListener('keydown', this._keydown, true);
        this._setBackground(false);
        this.shadowRoot?.querySelector('dialog')?.close();
        if (!fromHistory && view.history.state?.haToolsFullCard === id) view.history.back();
        this.remove();
        returnTarget(this._opener, this._host)?.focus({preventScroll:true});
        this.dispatchEvent(new view.CustomEvent('closed'));
      }
    });
    return tag;
  }
  const openDialogs = new WeakMap();
  // Native <dialog>.showModal() plus a focus trap and an inert page behind it:
  // Tab wraps inside, Esc and browser back close it, focus returns to the
  // opener, full-screen sheet below 600 px. Forward hass with handle.hass = hass.
  // Mounted where Home Assistant mounts its own dialogs (the home-assistant
  // shadow root; document.body elsewhere), so the frontend events of the full
  // card (hass-more-info, hass-action, show-dialog, hass-notification,
  // context-request ...) reach HA's root listeners on their normal path.
  // The title is the small card's name, then its title, then the tool's name
  // (displayNameFor), then options.title, then the config's title.
  function openFullCardDialog(host, tagName, fullConfig, options = {}) {
    const doc = host.ownerDocument, win = doc.defaultView;
    const current = openDialogs.get(host);
    if (current?.isConnected) return current;
    const element = doc.createElement(defineFullCardDialog(win));
    const ha = doc.querySelector('home-assistant');
    (ha?.shadowRoot || doc.body).append(element);
    const opener = options.opener || host.shadowRoot?.activeElement || host;
    try {
      element.open({tagName, config:fullConfig, hass:options.hass ?? host.hass ?? host._hass,
        title:displayNameFor(host) || options.title || fullConfig?.title, language:options.language ?? (host.hass ?? host._hass)?.language, opener, host});
    } catch (error) { element.remove(); throw error; }
    openDialogs.set(host, element);
    element.addEventListener('closed', () => { if (openDialogs.get(host) === element) openDialogs.delete(host); });
    return element;
  }

  // ---- appearance and small-card rendering --------------------------------
  // Inline custom properties for the .hat-l root. Theme and card-mod users
  // override --ha-tools-* on the card host; defaults produce no overrides.
  function appearanceVars(normalized = {}) {
    const vars = {};
    if (normalized.appearance === 'pill') vars['--hat-l-radius'] = 'var(--ha-tools-card-radius,999px)';
    if (normalized.appearance === 'flat') {
      vars['--hat-l-bg'] = 'var(--ha-tools-card-background,transparent)';
      vars['--hat-l-border'] = 'var(--ha-tools-card-border,none)';
      vars['--hat-l-shadow'] = 'var(--ha-tools-card-box-shadow,none)';
    }
    if (normalized.accent === 'theme') {
      vars['--hat-l-accent'] = 'var(--ha-tools-accent,var(--primary-color,#03a9f4))';
      vars['--hat-l-glyph'] = 'var(--hat-l-accent)';
      vars['--hat-l-tint'] = 'transparent';
    }
    return vars;
  }
  const styleAttr = vars => Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';');
  const m = METRICS, b = BUTTON;
  const layoutCss = `.hat-l{container-type:inline-size;box-sizing:border-box;min-inline-size:0;block-size:100%;overflow:hidden;font:inherit;color:var(--primary-text-color,#212121);
--hat-l-state:var(--secondary-text-color,#727272);
--hat-l-bg:var(--ha-tools-card-background,var(--ha-card-background,var(--card-background-color,#fff)));
--hat-l-border:var(--ha-tools-card-border,var(--ha-card-border-width,1px) solid var(--ha-card-border-color,var(--divider-color,#e0e0e0)));
--hat-l-radius:var(--ha-tools-card-radius,var(--ha-card-border-radius,12px));
--hat-l-shadow:var(--ha-tools-card-box-shadow,var(--bubble-button-box-shadow,var(--bubble-box-shadow,var(--ha-card-box-shadow,none))));
--hat-l-pill-h:var(--ha-tools-pill-height,${m.row}px);
--hat-l-accent:var(--ha-tools-accent,var(--hat-l-state));
--hat-l-icon-bg:var(--ha-tools-icon-background,var(--bubble-button-icon-background-color,var(--bubble-icon-background-color,var(--secondary-background-color,#e5e5e5))));
--hat-l-glyph:var(--ha-tools-icon-color,var(--bubble-icon-color,var(--primary-text-color,#212121)));
background:var(--hat-l-bg);border:var(--hat-l-border);border-radius:var(--hat-l-radius);box-shadow:var(--hat-l-shadow);display:flex;align-items:center;gap:8px;padding:0 ${m.pad}px}
.hat-l[data-state=ok]{--hat-l-state:var(--success-color,#43a047)}
.hat-l[data-state=warn]{--hat-l-state:var(--warning-color,#ffa600)}
.hat-l[data-state=error]{--hat-l-state:var(--error-color,#db4437)}
.hat-l[data-state=idle]{--hat-l-state:var(--disabled-text-color,var(--secondary-text-color,#727272))}
.hat-l[data-state=warn],.hat-l[data-state=error]{--hat-l-glyph:var(--hat-l-accent)}
.hat-l[data-state=warn]{--hat-l-tint:var(--ha-tools-warn-tint,color-mix(in srgb,var(--hat-l-state) ${STATE_TINT}%,transparent))}
.hat-l[data-state=error]{--hat-l-tint:var(--ha-tools-error-tint,color-mix(in srgb,var(--hat-l-state) ${STATE_TINT}%,transparent))}
.hat-l[data-state=warn],.hat-l[data-state=error]{background:linear-gradient(var(--hat-l-tint),var(--hat-l-tint)),var(--hat-l-bg)}
.hat-l[data-variant=compact][data-state=warn] .hat-l-line,.hat-l[data-variant=compact][data-state=error] .hat-l-line,.hat-l[data-state=warn] .hat-l-summary,.hat-l[data-state=error] .hat-l-summary{color:color-mix(in srgb,var(--primary-text-color,#212121) 80%,transparent)}
.hat-l[data-variant=button]{block-size:var(--hat-l-pill-h)}
.hat-l-main{flex:1 1 auto;min-inline-size:0;display:flex;align-items:center;gap:${b.textGap}px;align-self:stretch;cursor:pointer;border-radius:inherit;outline:none;-webkit-tap-highlight-color:transparent;user-select:none}
.hat-l-main:focus-visible,.hat-l button:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:-2px}
.hat-l-icon{flex:none;display:grid;place-items:center;inline-size:${m.icon}px;block-size:${m.icon}px;border-radius:50%;color:var(--hat-l-accent);background:color-mix(in srgb,var(--hat-l-accent) 18%,transparent);--mdc-icon-size:22px}
.hat-l-text{flex:1 1 auto;min-inline-size:0;display:grid}
.hat-l-name,.hat-l-line,.hat-l-secondary{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-inline-size:0}
.hat-l-name{font-size:14px;line-height:${m.line}px;font-weight:500}
.hat-l-line{font-size:12px;line-height:${m.small}px;color:var(--secondary-text-color,#727272)}
.hat-l-value{font-weight:600;color:var(--primary-text-color,#212121)}
.hat-l[data-variant=button] .hat-l-icon,.hat-l[data-variant=tile] .hat-l-icon{inline-size:${b.icon}px;block-size:${b.icon}px;--mdc-icon-size:${b.glyph}px;color:var(--hat-l-glyph);background:var(--hat-l-icon-bg)}
.hat-l[data-variant=button] .hat-l-text,.hat-l[data-variant=tile] .hat-l-text{padding-inline-end:${b.end - m.pad}px}
.hat-l[data-variant=button] .hat-l-name,.hat-l[data-variant=tile] .hat-l-name{font-size:${b.name}px;line-height:${b.line}px;font-weight:600}
.hat-l[data-variant=button] .hat-l-line,.hat-l[data-variant=tile] .hat-l-line{font-size:${b.state}px;line-height:${b.line}px;color:var(--primary-text-color,#212121);opacity:${b.stateOpacity}}
.hat-l[data-variant=button] .hat-l-value,.hat-l[data-variant=tile] .hat-l-value{font-weight:400;color:inherit}
.hat-l-line .hat-l-secondary::before{content:" · "}
.hat-l-actions{flex:none;display:flex;flex-wrap:nowrap;gap:4px;min-inline-size:0}
.hat-l-actions button{display:inline-flex;align-items:center;justify-content:center;gap:6px;block-size:${m.action}px;min-inline-size:${m.action}px;padding:0 8px;border:0;border-radius:var(--ha-tools-action-radius,999px);background:color-mix(in srgb,var(--hat-l-accent) 14%,transparent);color:var(--primary-text-color,#212121);font:inherit;font-size:13px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;--mdc-icon-size:20px}
.hat-l-actions button:disabled{opacity:.5;cursor:default}
.hat-l[data-variant=button] .hat-l-actions button{padding:0;inline-size:${m.action}px;border-radius:50%}
.hat-l[data-variant=button] .hat-l-action-label{display:none}
.hat-l[data-variant=compact]{display:grid;grid-template-columns:minmax(0,1fr);align-content:start;gap:${m.lineGap}px;padding:${m.pad}px}
.hat-l[data-variant=compact] .hat-l-main{align-self:auto;block-size:${m.icon}px}
.hat-l[data-variant=compact] .hat-l-text{grid-template-columns:minmax(0,1fr) auto;column-gap:8px;align-items:baseline}
.hat-l[data-variant=compact] .hat-l-line{font-size:14px;line-height:${m.line}px;text-align:end}
.hat-l-summary{font-size:13px;line-height:${m.line}px;color:var(--secondary-text-color,#727272);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hat-l[data-variant=compact] .hat-l-actions button{flex:1 1 0;min-inline-size:0}
.hat-l[data-variant=compact] .hat-l-actions[data-hat-reserved]{block-size:${m.action}px}
@container (max-width:239px){.hat-l[data-variant=button] .hat-l-actions,.hat-l[data-variant=tile] .hat-l-actions,.hat-l[data-variant=button] .hat-l-line .hat-l-secondary,.hat-l[data-variant=tile] .hat-l-line .hat-l-secondary{display:none}.hat-l-action-label{display:none}}
@container (max-width:140px){.hat-l-name,.hat-l-line .hat-l-secondary,.hat-l[data-variant=button] .hat-l-actions,.hat-l[data-variant=tile] .hat-l-actions{display:none}.hat-l-main{gap:6px}.hat-l[data-variant=button] .hat-l-icon,.hat-l[data-variant=tile] .hat-l-icon{inline-size:${m.icon}px;block-size:${m.icon}px;--mdc-icon-size:22px}.hat-l[data-variant=button] .hat-l-text,.hat-l[data-variant=tile] .hat-l-text{padding-inline-end:0}.hat-l[data-variant=button] .hat-l-line,.hat-l[data-variant=tile] .hat-l-line{line-height:${m.small}px}}
@container (max-width:90px){.hat-l-icon{display:none}}`;

  function sanitizeSummary(summary = {}) {
    const text = value => value == null ? '' : typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
    return {
      icon: typeof summary.icon === 'string' && ICON.test(summary.icon) ? summary.icon : 'mdi:information-outline',
      name: text(summary.name), value: text(summary.value), secondary: text(summary.secondary),
      state: STATES.includes(summary.state) ? summary.state : 'idle',
      actions: (Array.isArray(summary.actions) ? summary.actions : []).filter(a => a && typeof a.id === 'string' && a.id)
        .map(a => ({id:a.id, label:text(a.label) || a.id, icon:typeof a.icon === 'string' && ICON.test(a.icon) ? a.icon : '', disabled:a.disabled === true})),
    };
  }
  // Renders the button / tile / compact surface from one tool summary.
  // `esc` must escape & < > " ' (the tool's own HTML escaper). The
  // [data-hat-open] element is role=button tabindex=0: the consumer binds
  // bindCardActions() (click, hold, double tap, Enter and Space) to it, and
  // delegated clicks on [data-hat-action] buttons run quick actions.
  function renderSummary(normalized, summary, esc) {
    if (typeof esc !== 'function') throw new TypeError('renderSummary needs an HTML escape function');
    const n = normalized || {}, s = sanitizeSummary(summary);
    const variant = ['button', 'tile', 'compact'].includes(n.variant) ? n.variant : 'tile';
    const icon = typeof n.icon === 'string' && ICON.test(n.icon) ? n.icon : s.icon;
    const name = typeof n.name === 'string' && n.name ? n.name : s.name;
    // Dialog title: the card's name, then its title, then the tool's name.
    const title = (typeof n.title === 'string' || typeof n.title === 'number') ? String(n.title) : '';
    const dialogName = typeof n.name === 'string' && n.name ? n.name : title || s.name;
    const showIcon = n.show_icon !== false, showName = n.show_name !== false, showState = n.show_state !== false;
    const limit = variant === 'tile' ? 1 : MAX_QUICK_ACTIONS;
    const allowed = Array.isArray(n.quick_actions) ? n.quick_actions : null;
    const actions = (allowed ? allowed.map(id => s.actions.find(a => a.id === id)).filter(Boolean) : s.actions).slice(0, limit);
    const spoken = [name, s.value, s.secondary].filter(Boolean).join(', ');
    const style = styleAttr(appearanceVars(n));
    const compact = variant === 'compact', tip = text => compact && text ? ` title="${esc(text)}"` : '';
    const line = showState && (s.value || s.secondary) ? `<span class="hat-l-line"${tip(s.value)}>${s.value ? `<span class="hat-l-value">${esc(s.value)}</span>` : ''}${s.secondary && variant !== 'compact' ? `<span class="hat-l-secondary">${esc(s.secondary)}</span>` : ''}</span>` : '';
    const main = `<div class="hat-l-main" role="button" tabindex="0" data-hat-open data-hat-name="${esc(dialogName)}" aria-label="${esc(spoken || name || icon)}">`
      + (showIcon ? `<span class="hat-l-icon" aria-hidden="true"><ha-icon icon="${esc(icon)}"></ha-icon></span>` : '')
      + `<span class="hat-l-text">${showName && name ? `<span class="hat-l-name"${tip(name)}>${esc(name)}</span>` : ''}${line}</span></div>`;
    const summaryRow = variant === 'compact' && showState && s.secondary ? `<div class="hat-l-summary"${tip(s.secondary)}>${esc(s.secondary)}</div>` : '';
    const buttons = actions.length ? `<div class="hat-l-actions">${actions.map(a => `<button type="button" data-hat-action="${esc(a.id)}" aria-label="${esc(a.label)}"${variant === 'button' || compact ? ` title="${esc(a.label)}"` : ''}${a.disabled ? ' disabled' : ''}>${a.icon ? `<ha-icon icon="${esc(a.icon)}" aria-hidden="true"></ha-icon>` : ''}<span class="hat-l-action-label">${esc(a.label)}</span></button>`).join('')}</div>`
      : compact && Array.isArray(n.quick_actions) && n.quick_actions.length ? '<div class="hat-l-actions" data-hat-reserved aria-hidden="true"></div>' : '';
    return `<div class="hat-l" data-variant="${variant}" data-appearance="${esc(APPEARANCES.includes(n.appearance) ? n.appearance : 'card')}" data-state="${s.state}"${style ? ` style="${esc(style)}"` : ''}>${main}${summaryRow}${buttons}</div>`;
  }
  // The original DB1 tile API: one value, one secondary line, one action.
  function tileMarkup({icon, name, value, secondary, state, actionLabel} = {}, esc) {
    return renderSummary({variant:'tile'}, {icon, name, value, secondary, state, actions:actionLabel ? [{id:'primary', label:actionLabel}] : []}, esc);
  }
  // Calls spec.summary(hass, normalized) and renders it; a throwing summary
  // renders an idle surface instead of breaking the dashboard.
  function renderCardSummary(spec, hass, normalized, esc) {
    let summary;
    try { summary = typeof spec?.summary === 'function' ? spec.summary(hass, normalized) : null; } catch (_) { summary = null; }
    return renderSummary(normalized, summary || {state:'idle'}, esc);
  }

  // ---- editor ---------------------------------------------------------------
  const LABELS = {
    title:['Title', 'Tytuł'], variant:['Card size', 'Rozmiar karty'], appearance_group:['Appearance', 'Wygląd'],
    interactions_group:['Interactions', 'Interakcje'], content_group:['Content', 'Zawartość'],
    appearance:['Style', 'Styl'], accent:['Colour', 'Kolor'], icon:['Icon', 'Ikona'], name:['Name', 'Nazwa'],
    show_icon:['Show icon', 'Pokaż ikonę'], show_name:['Show name', 'Pokaż nazwę'], show_state:['Show state', 'Pokaż stan'],
    show_header:['Show header', 'Pokaż nagłówek'], show_help:['Show help', 'Pokaż pomoc'], show_support:['Show support (administrator)', 'Pokaż wsparcie (administrator)'],
    tap_target:['Tap action', 'Akcja dotknięcia'], hold_action:['Hold action', 'Akcja przytrzymania'], double_tap_action:['Double tap action', 'Akcja podwójnego dotknięcia'],
    tap_entity:['Entity for details', 'Encja do szczegółów'], navigation_path:['Navigation path', 'Ścieżka widoku'],
    tabs:['Visible tabs', 'Widoczne zakładki'], default_tab:['First tab', 'Pierwsza zakładka'], quick_actions:['Quick actions (max 3)', 'Szybkie akcje (maks. 3)'],
  };
  const OPTION_LABELS = {
    button:['Button', 'Przycisk'], tile:['Tile', 'Kafelek'], compact:['Compact', 'Kompaktowa'], full:['Full', 'Pełna'],
    card:['Card', 'Karta'], flat:['Flat (no background)', 'Płaska (bez tła)'], pill:['Pill', 'Pigułka'],
    state:['By state', 'Według stanu'], theme:['Theme colour', 'Kolor motywu'],
    none:['Nothing', 'Nic'], 'more-info':['Entity details', 'Szczegóły encji'], navigate:['Open view', 'Otwórz widok'],
  };
  const OPTION_LABEL_FULL_ACTION = ['Open full card', 'Otwórz pełną kartę'];
  function editorLabels(language = 'en') {
    const i = String(language).startsWith('pl') ? 1 : 0;
    return Object.fromEntries(Object.entries(LABELS).map(([k, v]) => [k, v[i]]));
  }
  // ha-form schema. Pass {config} to hide fields that do not apply (entity
  // only for more-info, path only for navigate); omit it for the full list.
  function editorSchema(spec = {}, options = {}) {
    const s = checkSpec(spec), language = options.language || 'en', i = String(language).startsWith('pl') ? 1 : 0;
    const config = options.config, opt = id => ({value:id, label:OPTION_LABELS[id][i]});
    const action = id => id === 'full' ? {value:'full', label:OPTION_LABEL_FULL_ACTION[i]} : opt(id);
    const select = (ids, make = opt, extra = {}) => ({select:{mode:'dropdown', options:ids.map(make), ...extra}});
    const kinds = config ? ['tap_target', 'hold_action', 'double_tap_action'].map(k => typeof config[k] === 'string' ? config[k] : config[k]?.action) : null;
    const content = [{name:'title', selector:{text:{}}}];
    if (s.tabs.length) {
      const tabOptions = s.tabs.map(id => ({value:id, label:label(spec.tabLabels?.[id] ?? id, language)}));
      const visible = config && Array.isArray(config.tabs) && config.tabs.length ? tabOptions.filter(o => config.tabs.includes(o.value)) : tabOptions;
      content.push({name:'tabs', selector:{select:{multiple:true, mode:'list', options:tabOptions}}}, {name:'default_tab', selector:{select:{mode:'dropdown', options:visible}}});
    }
    for (const [key, scope] of Object.entries(spec.scope || {})) {
      const selector = scope.selector === 'entity' ? {entity:{multiple:!!scope.multiple, ...(scope.domain ? {filter:{domain:scope.domain}} : {})}}
        : scope.selector === 'area' ? {area:{multiple:!!scope.multiple}}
          : scope.selector === 'select' ? {select:{multiple:!!scope.multiple, mode:'dropdown', options:scope.options.map(o => typeof o === 'object' ? {value:o.value, label:label(o.label ?? o.value, language)} : {value:o, label:String(o)})}}
            : {text:{}};
      content.push({name:key, selector});
    }
    if (s.quick.length) content.push({name:'quick_actions', selector:{select:{multiple:true, mode:'list', options:s.quick.map(a => ({value:a.id, label:label(a.label ?? a.id, language)}))}}});
    content.push({name:'show_header', selector:{boolean:{}}}, {name:'show_help', selector:{boolean:{}}}, {name:'show_support', selector:{boolean:{}}});
    const appearance = [
      {name:'appearance', selector:select(APPEARANCES)}, {name:'accent', selector:select(ACCENTS)},
      {name:'icon', selector:{icon:{}}}, {name:'name', selector:{text:{}}},
      {name:'show_icon', selector:{boolean:{}}}, {name:'show_name', selector:{boolean:{}}}, {name:'show_state', selector:{boolean:{}}},
    ];
    const interactions = [
      {name:'tap_target', selector:select(TAP_KINDS, action)},
      {name:'hold_action', selector:select(GESTURE_KINDS, action)},
      {name:'double_tap_action', selector:select(GESTURE_KINDS, action)},
    ];
    if (!kinds || kinds.includes('more-info')) interactions.push({name:'tap_entity', selector:{entity:{}}});
    if (!kinds || kinds.includes('navigate')) interactions.push({name:'navigation_path', selector:{navigation:{}}});
    return [
      {name:'variant', selector:select(s.variants)},
      {name:'content_group', type:'expandable', flatten:true, schema:content},
      {name:'appearance_group', type:'expandable', flatten:true, schema:appearance},
      {name:'interactions_group', type:'expandable', flatten:true, schema:interactions},
    ];
  }
  const fieldNames = schema => schema.flatMap(item => item.type === 'expandable' ? fieldNames(item.schema) : [item.name]);
  // HA getConfigForm() result (HA 2025.2+): {schema, computeLabel, assertConfig}.
  function configForm(spec = {}, options = {}) {
    const labels = editorLabels(options.language);
    return {schema:editorSchema(spec, options), computeLabel:item => labels[item.name] ?? item.name,
      assertConfig:config => { normalizeCardLayoutConfig(config, spec); }};
  }
  // Applies an ha-form value-changed value to the stored config and removes
  // every DB1 key that equals its default, so YAML stays minimal. Keys the
  // form does not own (type, tool options, unknown legacy keys) are kept.
  function mergeEditorValue(config = {}, value = {}, spec = {}) {
    const s = checkSpec(spec), out = {...config}, owned = fieldNames(editorSchema(spec));
    for (const key of owned) {
      if (own(value, key) && value[key] !== undefined && value[key] !== null && value[key] !== '') out[key] = copy(value[key]);
      else delete out[key];
    }
    for (const [key, item] of Object.entries(value)) if (!owned.includes(key) && item !== undefined) out[key] = copy(item);
    // A chosen size wins over legacy compact:true at render time, so compact is kept:
    // clearing the size brings the card back to its earlier layout. Only a pure
    // alias (variant compact on a tool without legacy compact rendering) is dropped.
    if (out.variant === 'compact' && !spec.legacyCompact) delete out.compact;
    for (const key of [...BOOLEANS, 'appearance', 'accent', 'tap_target', 'hold_action', 'double_tap_action']) if (own(out, key) && out[key] === s.defaults[key]) delete out[key];
    const kinds = ['tap_target', 'hold_action', 'double_tap_action'].map(k => typeof out[k] === 'string' ? out[k] : out[k]?.action ?? (k === 'tap_target' ? 'full' : 'none'));
    if (!kinds.includes('more-info')) delete out.tap_entity;
    if (!kinds.includes('navigate')) delete out.navigation_path;
    if (s.tabs.length) {
      const visible = Array.isArray(out.tabs) && out.tabs.length ? out.tabs : s.tabs;
      if (Array.isArray(out.tabs) && (!out.tabs.length || (out.tabs.length === s.tabs.length && out.tabs.every((id, n) => id === s.tabs[n])))) delete out.tabs;
      if (own(out, 'default_tab') && (out.default_tab === defaultTabFor(spec, visible) || !visible.includes(out.default_tab))) delete out.default_tab;
    }
    if (Array.isArray(out.quick_actions)) {
      const fallback = defaultQuickActions(s);
      if (out.quick_actions.length === fallback.length && out.quick_actions.every((id, n) => id === fallback[n])) delete out.quick_actions;
    }
    for (const key of Object.keys(spec.scope || {})) if (Array.isArray(out[key]) && !out[key].length) delete out[key];
    return out;
  }

  // ---- registration -------------------------------------------------------
  // A resource loaded twice (HACS + manual, two dashboards) must not throw.
  function registerCardOnce(win, tag, ctor, customCardEntry) {
    let defined = false, listed = false;
    if (!win.customElements.get(tag)) { win.customElements.define(tag, ctor); defined = true; }
    if (customCardEntry) {
      if (!Array.isArray(win.customCards)) win.customCards = [];
      if (!win.customCards.some(card => card && card.type === customCardEntry.type)) { win.customCards.push({...customCardEntry}); listed = true; }
    }
    return {defined, listed};
  }

  return {
    VERSION:LAYOUT_VERSION, VARIANTS, METRICS, BUTTON_METRICS:copy(BUTTON), GRID:copy(GRID), DIALOG_TAG, DIALOG_REVISION, layoutCss, tileCss:layoutCss,
    normalizeCardLayoutConfig, cardGridOptions, cardSize, estimateRows,
    tapAction, fireTapAction, bindCardActions, fullConfigFor, showTitle, displayNameFor, defineFullCardDialog, openFullCardDialog, tabbableElements, tabTrapTarget, returnTarget,
    appearanceVars, renderSummary, renderCardSummary, tileMarkup,
    editorSchema, editorLabels, configForm, mergeEditorValue, registerCardOnce,
  };
}
// HA_CARD_LAYOUT_END

// Card sizes (button / tile / compact / full) from the shared layout module.
// No `variant` keeps the 4.9 full card exactly.
const LOG_LAYOUT_API = createCardLayoutV1();
const LOG_TAG = 'ha-log-email';
const LOG_DOMAIN = 'ha_tools_email';
const LOG_TABS = ['overview', 'errors', 'warnings', 'schedule', 'preview', 'send', 'history'];
const LOG_FULL_GRID = { columns: 12, min_rows: 3, min_columns: 6 };
const LOG_LAYOUT = {
  tabs: LOG_TABS, defaultTab: 'overview',
  tabLabels: { overview: { en: 'Overview', pl: 'Przegląd' }, errors: { en: 'Errors', pl: 'Błędy' }, warnings: { en: 'Warnings', pl: 'Ostrzeżenia' },
    schedule: { en: 'Schedule', pl: 'Harmonogram' }, preview: { en: 'Preview', pl: 'Podgląd' }, send: { en: 'Send Now', pl: 'Wyślij teraz' }, history: { en: 'History', pl: 'Historia' } },
  quickActions: [{ id: 'send_now', label: { en: 'Send now', pl: 'Wyślij teraz' }, default: true }],
  scope: { email_recipient: { selector: 'text' } },
  // Keys read before 4.10 never start throwing. show_errors / show_warnings are retired and ignored.
  lenientKeys: ['title', 'email_recipient', 'max_entries', 'show_errors', 'show_warnings', 'show_support', 'compact'],
  // compact was never a Log Email option: compact: true without a size keeps the full card.
  legacyCompact: { grid: { ...LOG_FULL_GRID }, cardSize: 5 },
  fullGrid: LOG_FULL_GRID, fullCardSize: 5, compactCardSize: 3,
  summary: (hass, config) => logSummary(hass, config, null),
};
const LOG_SMALL_VARIANTS = ['button', 'tile', 'compact'];
// 4.10.3: an entity named in the card's YAML (tap_entity, or the entity of a more-info
// tap, hold or double tap) that no longer exists (renamed or removed) is named on the
// card with what to do: administrators edit the card, household members ask an
// administrator. Nothing is reported before Home Assistant has sent its states.
const LOG_ENTITY_REF = /^[a-z0-9_]+\.[a-z0-9_]+$/;
function logMissingEntities(config, hass) {
  const states = hass?.states;
  if (!states || typeof states !== 'object') return [];
  let loaded = false; for (const _ in states) { loaded = true; break; }
  if (!loaded) return [];
  const refs = [], c = config || {};
  const add = (key, id) => { id = typeof id === 'string' ? id.trim() : ''; if (LOG_ENTITY_REF.test(id) && !refs.some(ref => ref.id === id)) refs.push({ key, id }); };
  add('tap_entity', c.tap_entity);
  for (const key of ['tap_target', 'hold_action', 'double_tap_action']) if (c[key] && typeof c[key] === 'object' && !Array.isArray(c[key])) add(`${key}.entity`, c[key].entity);
  return refs.filter(ref => !Object.prototype.hasOwnProperty.call(states, ref.id));
}
function logMissingText(missing, hass) {
  const pl = logLanguage(hass) === 'pl', t = (en, polish) => pl ? polish : en;
  const short = missing.length > 1 ? t('Entities not found', 'Nie znaleziono encji') : t('Entity not found', 'Nie znaleziono encji');
  const help = hass?.user?.is_admin === true
    ? t('Edit this card and choose an existing entity in the visual editor, or correct the entity id in YAML.', 'Edytuj tę kartę i wybierz istniejącą encję w edytorze wizualnym albo popraw identyfikator encji w YAML.')
    : t('Ask an administrator to update this card.', 'Poproś administratora o aktualizację tej karty.');
  return { short, long: `${short}: ${missing.map(ref => `${ref.id} (${ref.key})`).join(', ')}. ${t('It may have been renamed or removed.', 'Mogła zostać przemianowana lub usunięta.')} ${help}` };
}
const logLanguage = hass => /^pl(?:[-_]|$)/i.test(hass?.locale?.language || hass?.language || '') ? 'pl' : 'en';
const logIsoTime = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;
const logCount = state => {
  if (!state || typeof state.state !== 'string' || !/^\d+$/.test(state.state)) return null;
  const value = Number(state.state);
  return Number.isSafeInteger(value) ? value : null;
};

// HA Tools Email entities (contract shared with the integration), found by
// platform and translation_key, never by entity_id. Cached per registry object.
const logEntityIndex = new WeakMap();
function logEntities(hass) {
  const registry = hass?.entities;
  if (!registry || typeof registry !== 'object') return null;
  let index = logEntityIndex.get(registry);
  if (!index) {
    const own = Object.values(registry).filter(item => item && item.platform === LOG_DOMAIN && typeof item.entity_id === 'string');
    const find = (key, domain) => own.find(item => item.translation_key === key && item.entity_id.startsWith(domain + '.'))?.entity_id || null;
    // Log digest schedules are the schedule devices that carry an errors-in-24-hours sensor.
    const logDevices = new Set(own.filter(item => item.translation_key === 'email_errors_24h' && item.device_id).map(item => item.device_id));
    index = {
      errors: find('log_errors_24h', 'sensor'), warnings: find('log_warnings_24h', 'sensor'),
      smtp: find('smtp_configured', 'binary_sensor'), lastSent: find('last_sent', 'sensor'), problem: find('reports_problem', 'binary_sensor'),
      nextReports: own.filter(item => item.translation_key === 'email_next_report' && item.entity_id.startsWith('sensor.') && logDevices.has(item.device_id)).map(item => item.entity_id),
    };
    logEntityIndex.set(registry, index);
  }
  return index;
}
// Values every household member can read from entity states. `counts` is false
// when the integration has no log counters (before HA Tools Email 2.5.0).
function logEntityValues(hass) {
  const index = logEntities(hass), states = hass?.states || {};
  if (!index) return { counts: false, errors: null, warnings: null, problem: false, smtp: null, lastSent: null, nextReport: null };
  const now = Date.now();
  const next = index.nextReports.map(id => logIsoTime(states[id]?.state)).filter(value => value && Date.parse(value) > now).sort((a, b) => Date.parse(a) - Date.parse(b));
  const smtp = index.smtp && ['on', 'off'].includes(states[index.smtp]?.state) ? states[index.smtp].state === 'on' : null;
  return { counts: !!index.errors && !!states[index.errors], errors: index.errors ? logCount(states[index.errors]) : null,
    warnings: index.warnings ? logCount(states[index.warnings]) : null, problem: !!index.problem && states[index.problem]?.state === 'on',
    smtp, lastSent: logIsoTime(states[index.lastSent]?.state), nextReport: next[0] || null };
}

const LOG_ERROR_FORMS = { pl: { one: 'błąd', few: 'błędy', many: 'błędów', other: 'błędu' }, en: { one: 'error', other: 'errors' } };
const LOG_WARNING_FORMS = { pl: { one: 'ostrzeżenie', few: 'ostrzeżenia', many: 'ostrzeżeń', other: 'ostrzeżenia' }, en: { one: 'warning', other: 'warnings' } };
// Where the small and full cards take their counts from, in words. The entities
// count every ERROR / WARNING occurrence of the last 24 hours (kept across
// restarts); system_log/list is HA's current, deduplicated log, cleared on restart.
const LOG_WINDOW_TEXT = {
  pl: { short: '24 h', spoken: 'w ostatnich 24 h', header: 'z ostatnich 24 h', current: 'bieżący log HA', currentSpoken: 'w bieżącym logu HA', and: 'i', noData: 'Brak danych z ostatnich 24 h' },
  en: { short: '24 h', spoken: 'in the last 24 h', header: 'in the last 24 h', current: 'current HA log', currentSpoken: 'in the current HA log', and: 'and', noData: 'No data for the last 24 h' },
};

// One summary for the button, tile and compact sizes. `snapshot` comes from the
// card (administrator fallback without counter entities); otherwise entities only.
// `spoken` and `tooltip` name the counting window for the [data-hat-open] element.
function logSummary(hass, config = {}, snapshot = null) {
  const pl = logLanguage(hass) === 'pl';
  const name = pl ? 'Logi' : 'Logs';
  const entities = logEntityValues(hass);
  const data = snapshot || (entities.counts ? { ...entities, source: 'entities' } : null);
  if (!data) {
    if (hass?.user?.is_admin === true) return { icon: 'mdi:text-box-search-outline', name, value: pl ? 'Wczytywanie…' : 'Loading…', secondary: '', state: 'idle', actions: [] };
    return { icon: 'mdi:text-box-remove-outline', name, value: pl ? 'Brak dostępu' : 'No access', secondary: pl ? 'tylko administrator' : 'administrator only', state: 'idle', actions: [] };
  }
  const actions = Array.isArray(data.actions) ? data.actions : [];
  if (data.offline) return { icon: 'mdi:text-box-remove-outline', name, value: pl ? 'Brak połączenia' : 'Disconnected', secondary: '', state: 'idle', actions: [] };
  if (data.unavailable) return { icon: 'mdi:text-box-remove-outline', name, value: pl ? 'Niedostępne' : 'Unavailable', secondary: '', state: entities.problem ? 'error' : 'idle', actions };
  const format = createFormatUi.forHass(hass);
  const lang = pl ? 'pl' : 'en', words = LOG_WINDOW_TEXT[lang];
  const errors = Number.isSafeInteger(data.errors) ? data.errors : null;
  const warnings = Number.isSafeInteger(data.warnings) ? data.warnings : null;
  const problem = data.problem === true || entities.problem;
  const errorText = errors === null ? null : format.count(errors, LOG_ERROR_FORMS[lang]);
  const warningText = warnings === null ? null : format.count(warnings, LOG_WARNING_FORMS[lang]);
  const value = errorText ?? (pl ? 'Brak danych' : 'No data');
  const when = stamp => {
    const text = format.clock(stamp);
    if (!text) return '';
    return Date.parse(stamp) - Date.now() > 20 * 3600000 || Date.now() - Date.parse(stamp) > 20 * 3600000 ? `${format.date(stamp, true)} ${text}` : text;
  };
  // Counts from entities cover the last 24 h; the administrator fallback reads the current HA log.
  const counted = errors !== null || warnings !== null;
  const scope = !counted ? '' : data.source === 'entities' ? words.short : data.source === 'system_log' ? words.current : '';
  const scopeSpoken = !counted ? '' : data.source === 'entities' ? words.spoken : data.source === 'system_log' ? words.currentSpoken : '';
  const parts = [];
  if (warningText) parts.push(warningText);
  if (scope) parts.push(scope);
  // The button line holds value and secondary text on one row, so it says "report" for the next
  // report and fits a full-width pill on a 390 px phone; tooltip and spoken label keep the full words.
  let report = '', shown = '';
  const nextReport = data.nextReport || entities.nextReport, lastSent = data.lastSent || entities.lastSent;
  if (nextReport && when(nextReport)) {
    report = `${pl ? 'następny raport' : 'next report'} ${when(nextReport)}`;
    shown = config?.variant === 'button' ? `${pl ? 'raport' : 'report'} ${when(nextReport)}` : report;
  } else if (lastSent && when(lastSent)) shown = report = `${pl ? 'wysłano' : 'sent'} ${when(lastSent)}`;
  if (shown) parts.push(shown);
  const counts = [errorText, warningText].filter(Boolean).join(` ${words.and} `);
  const tooltip = [counts ? [counts, scopeSpoken].filter(Boolean).join(' ') : value, report].filter(Boolean).join(' · ');
  const spoken = [name, tooltip].filter(Boolean).join(', ');
  const state = (errors !== null && errors > 0) || problem ? 'error' : warnings !== null && warnings > 0 ? 'warn' : errors === 0 ? 'ok' : 'idle';
  const icon = state === 'error' ? 'mdi:alert-circle-outline' : state === 'warn' ? 'mdi:alert-outline' : state === 'ok' ? 'mdi:text-box-check-outline' : 'mdi:text-box-search-outline';
  return { icon, name, value, secondary: parts.join(' · '), state, actions, spoken, tooltip };
}

// S1: one persistent notification per new-error event. The id comes from the
// newest new error (identity and first occurrence), so every card, re-render and
// browser tab that sees the same event replaces one notification instead of
// adding copies; cards on one page also skip ids they already sent.
const logNotifiedIds = new Set();
function logErrorKey(entry) {
  return (Array.isArray(entry?.message) ? entry.message.join(' ') : String(entry?.message || '')) + '|' + (entry?.name || '');
}
function logNotificationId(newErrors) {
  const stamp = entry => Number.isFinite(entry?.timestamp) ? entry.timestamp : -Infinity;
  const newest = [...newErrors].sort((a, b) => stamp(b) - stamp(a) || logErrorKey(a).localeCompare(logErrorKey(b)))[0];
  const first = Number.isFinite(newest?.first_occurred) ? newest.first_occurred : stamp(newest);
  const text = logErrorKey(newest) + '|' + (Number.isFinite(first) ? Math.floor(first) : '');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { hash ^= text.charCodeAt(i); hash = Math.imul(hash, 0x01000193) >>> 0; }
  return 'ha_log_email_poll_' + hash.toString(16).padStart(8, '0');
}

// Small sizes: state tint, the send confirmation and the result toast.
const LOG_SMALL_CSS = `:host{display:block;block-size:100%;font-family:var(--ha-font-family-body,var(--paper-font-body1_-_font-family,inherit))}
[data-log-small]{block-size:100%}
dialog[data-send-confirm]{box-sizing:border-box;inline-size:min(calc(100vw - 32px),420px);padding:20px;border:1px solid var(--divider-color,#e0e0e0);border-radius:var(--ha-dialog-border-radius,16px);background:var(--ha-dialog-surface-background,var(--card-background-color,#fff));color:var(--primary-text-color,#212121);font:inherit}
dialog[data-send-confirm]::backdrop{background:var(--ha-dialog-scrim-color,rgba(0,0,0,.32))}
dialog[data-send-confirm] h3{margin:0 0 8px;font-size:18px;line-height:1.3}
dialog[data-send-confirm] p{margin:0 0 8px;color:var(--secondary-text-color,#727272);font-size:14px;line-height:1.5;overflow-wrap:anywhere}
dialog[data-send-confirm] label{display:flex;align-items:center;gap:8px;min-block-size:44px;font-size:14px}
dialog[data-send-confirm] .form-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:12px}
dialog[data-send-confirm] .btn{min-block-size:44px;min-inline-size:44px;padding:10px 16px;border:1px solid var(--divider-color,#e0e0e0);border-radius:12px;background:var(--card-background-color,#fff);color:var(--primary-text-color,#212121);font:inherit;font-weight:700;cursor:pointer}
dialog[data-send-confirm] .btn-primary{border-color:transparent;background:var(--primary-color,#03a9f4);color:var(--text-primary-color,#fff)}
dialog[data-send-confirm] .btn:disabled{opacity:.5;cursor:default}
dialog[data-send-confirm] .btn:focus-visible,dialog[data-send-confirm] input:focus-visible{outline:2px solid var(--primary-color,#03a9f4);outline-offset:2px}
.toast{position:fixed;inset-inline-start:50%;inset-block-end:24px;z-index:10;max-inline-size:min(calc(100vw - 32px),520px);box-sizing:border-box;transform:translate(-50%,90px);opacity:0;pointer-events:none;padding:12px 16px;border-radius:12px;background:#101828;color:#fff;font-size:14px;line-height:1.45;overflow-wrap:anywhere;transition:.22s}
.toast.show{transform:translate(-50%,0);opacity:1}.toast.error{background:var(--error-color,#db4437)}
@media (prefers-reduced-motion:reduce){.toast{transition:none}}`;

// W3: adapt Device Health's container-local native records to the existing log tables.
// Move original value nodes only; disclosure and width changes never read or send.
function _disconnectLogRecords(card) {
  card._logRecordsObserver?.disconnect();
  card._logRecordsObserver = null;
}
function _logSnapshotKey(card, row) {
  // Local DOM identity follows the actual snapshot object, even at equal timestamps.
  card._logSnapshotKeys ||= new WeakMap();
  if (!card._logSnapshotKeys.has(row)) {
    card._logSnapshotSequence = (card._logSnapshotSequence || 0) + 1;
    card._logSnapshotKeys.set(row, String(card._logSnapshotSequence));
  }
  return card._logSnapshotKeys.get(row);
}
function _rememberLogRecords(card) {
  if (card._logRecordsEpoch !== card._dataEpoch) {
    card._logRecordsEpoch = card._dataEpoch;
    card._logRecordsOpen = new Set();
  }
  const root = card.shadowRoot, active = root.activeElement;
  root.querySelectorAll('.ht-log-records > details').forEach(detail => {
    if (detail.open) card._logRecordsOpen.add(detail.dataset.recordKey);
    else card._logRecordsOpen.delete(detail.dataset.recordKey);
  });
  return active?.closest('[data-log-record-key]')?.dataset.logRecordKey ||
    active?.closest('.ht-log-records > details')?.dataset.recordKey || null;
}
function _bindLogRecords(card, focusKey) {
  const root = card.shadowRoot, doc = card.ownerDocument;
  const specifications = [
    ['logs', '.retained-logs table.history-records', [3], [4, 0, 1, 2]],
    ['attempts', '.attempt-history table.history-records', [2, 0], [6]],
    ['snapshots', '.browser-snapshots table.history-records', [0], [1, 2, 3]]
  ];
  const mounts = [];
  for (const [kind, selector, nameIndices, stateIndices] of specifications) {
    const table = root.querySelector(selector);
    if (!table) continue;
    const layout = doc.createElement('div'); layout.className = 'ht-log-layout';
    const list = doc.createElement('div'); list.className = 'ht-log-records'; list.hidden = true;
    const caption = doc.createElement('p'); caption.className = 'log-record-caption';
    caption.textContent = table.caption?.textContent || ''; list.append(caption);
    table.before(layout); layout.append(table, list);
    const headers = Array.from(table.tHead.rows[0].cells, cell => cell.textContent.trim());
    const items = Array.from(table.tBodies[0].rows, row => {
      const key = JSON.stringify([kind, card._dataEpoch, row.dataset.attemptId || row.dataset.logIdentity || row.dataset.snapshotKey]);
      row.dataset.logRecordKey = key;
      const cells = Array.from(row.cells);
      const compactText = cell => { const copy = cell.cloneNode(true); copy.querySelectorAll('details').forEach(node => node.remove()); return copy.textContent; };
      const detail = doc.createElement('details'); detail.dataset.recordKey = key;
      const summary = doc.createElement('summary');
      const name = doc.createElement('strong');
      name.textContent = nameIndices.map(index => compactText(cells[index])).join(' · ');
      const state = doc.createElement('span'); state.className = 'log-record-state';
      state.textContent = stateIndices.map(index => stateIndices.length === 1 ? compactText(cells[index]) : headers[index] + ': ' + compactText(cells[index])).join(' · ');
      summary.append(name, state); detail.append(summary);
      const fields = doc.createElement('dl'); fields.className = 'record-fields'; detail.append(fields);
      const values = cells.map((cell, index) => {
        const label = doc.createElement('dt'); label.textContent = headers[index];
        const value = doc.createElement('dd'); fields.append(label, value);
        return { cell, value, nodes:Array.from(cell.childNodes) };
      });
      detail.open = card._logRecordsOpen.has(key);
      detail.addEventListener('toggle', () => {
        if (!detail.isConnected || card._logRecordsEpoch !== card._dataEpoch) return;
        if (detail.open) card._logRecordsOpen.add(key); else card._logRecordsOpen.delete(key);
      });
      list.append(detail);
      return { key, row, detail, summary, values };
    });
    const mount = { kind, layout, table, list, items, narrow:false };
    mount.apply = width => {
      if (!Number.isFinite(width) || width <= 0) return;
      const narrow = width < 500;
      if (narrow === mount.narrow) return;
      const active = root.activeElement;
      const focused = items.find(item => item.row.contains(active) || item.detail.contains(active));
      if (narrow) list.hidden = false; else table.hidden = false;
      items.forEach(item => item.values.forEach(({cell,value,nodes}) => (narrow ? value : cell).append(...nodes)));
      mount.narrow = narrow;
      if (focused) {
        const target = narrow ? focused.summary : focused.row;
        if (!narrow) target.tabIndex = -1;
        target.focus({preventScroll:true});
      }
      table.hidden = narrow; list.hidden = !narrow;
    };
    mounts.push(mount);
  }
  card._logRecordsMounts = mounts;
  if (typeof ResizeObserver === 'function' && card.isConnected && mounts.length) {
    card._logRecordWidths ||= new Map();
    const epoch = card._dataEpoch;
    const observer = new ResizeObserver(entries => {
      if (!card.isConnected || card._logRecordsObserver !== observer || card._dataEpoch !== epoch) return;
      for (const entry of entries) {
        const mount = mounts.find(item => item.layout === entry.target);
        if (!mount) continue;
        if (Number.isFinite(entry.contentRect.width) && entry.contentRect.width > 0) card._logRecordWidths.set(mount.kind, entry.contentRect.width);
        mount.apply(entry.contentRect.width);
      }
    });
    card._logRecordsObserver = observer;
    mounts.forEach(mount => {
      const style = getComputedStyle(mount.layout);
      const width = mount.layout.getBoundingClientRect().width - (parseFloat(style.paddingLeft)||0) - (parseFloat(style.paddingRight)||0) - (parseFloat(style.borderLeftWidth)||0) - (parseFloat(style.borderRightWidth)||0);
      mount.apply(width > 0 ? width : card._logRecordWidths.get(mount.kind));
      observer.observe(mount.layout);
    });
  }
  if (focusKey) {
    const mount = mounts.find(mount => mount.items.some(item => item.key === focusKey));
    const item = mount?.items.find(item => item.key === focusKey);
    if (item) {
      const target = mount.narrow ? item.summary : item.row;
      if (!mount.narrow) target.tabIndex = -1;
      target.focus({preventScroll:true});
    } else root.querySelector('#log-severity,#history-refresh')?.focus({preventScroll:true});
  }
}
const _LOG_RECORD_CSS = `
.ht-log-layout { min-width:0; max-width:100%; }
.ht-log-layout [hidden] { display:none !important; }
.ht-log-records > details { margin-block:12px; border:1px solid var(--bento-border); border-radius:10px; overflow-wrap:anywhere; }
.ht-log-records summary { cursor:pointer; min-width:44px; min-height:44px; padding:12px; box-sizing:border-box; }
.ht-log-records summary strong,.log-record-state { display:block; min-width:0; white-space:normal; overflow-wrap:anywhere; }
.log-record-state { margin-top:6px; color:var(--bento-text-secondary); font-size:12px; line-height:1.5; }
.ht-log-records .record-fields { display:grid; grid-template-columns:minmax(0,1fr); gap:4px; margin:0 12px 12px; }
.ht-log-records dt { color:var(--bento-text-secondary); font-size:12px; margin-top:8px; }
.ht-log-records dd { margin:0; min-width:0; overflow-wrap:anywhere; }
.ht-log-records summary:focus-visible { outline:3px solid var(--bento-primary); outline-offset:2px; }
.log-record-caption { font-weight:600; }
`;

// Component-local persistence retains this card's existing localStorage keys.
const haToolsPersistence = { _cache: {}, _hass: null, setHass(h) { this._hass = h; }, async save(k, d) { try { localStorage.setItem('ha-log-email-' + k, JSON.stringify(d)); } catch(e) { console.debug('[ha-log-email] caught:', e); } }, async load(k) { try { const r = localStorage.getItem('ha-log-email-' + k); return r ? JSON.parse(r) : null; } catch(e) { return null; } }, loadSync(k) { try { const r = localStorage.getItem('ha-log-email-' + k); return r ? JSON.parse(r) : null; } catch(e) { return null; } } };
const OWN_SUPPORT_FOOTER = `<div class="donate-section" data-source="own-card" style="margin:8px 0 0;padding:4px 0;background:none;border:0;box-shadow:none;min-height:0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;flex-direction:row;justify-content:flex-start;text-align:left"><a href="https://buymeacoffee.com/macsiem" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:var(--secondary-text-color,#64748b);font-weight:400;text-decoration:underline">Optional support for HA Tools</a><button type="button" class="support-dismiss" aria-label="Dismiss support link" style="margin-left:auto;padding:2px 6px;min-height:0;line-height:1;border:0;background:none;color:var(--secondary-text-color,#64748b);cursor:pointer">×</button></div>`;
const LOG_EMAIL_SUPPORT_KEY = 'ha-log-email-support-dismissed';
const logEmailSupportDismissed = () => { try { return localStorage.getItem(LOG_EMAIL_SUPPORT_KEY) === '1'; } catch (_) { return false; } };

/**
 * HA Log Email Card v4.10.2
 * Send periodic email summaries of HA errors and warnings.
 * Part of HA Tools Panel - Smart Reports
 * Author: Jeff (AI) for MacSiem
 */

/* ===== HA Tools split — inline shared infrastructure ===== */
// Component-local Bento CSS: independent of card load order.
const LOCAL_BENTO_CSS = `
/* ═══════════════════════════════════════════════
   HA Tools — Bento Design System v2.0 (Premium)
   ═══════════════════════════════════════════════ */

/* keyboard a11y */
:focus-visible { outline: 2px solid var(--bento-primary, #6366f1); outline-offset: 2px; border-radius: 3px; }

:host {
  /* Brand palette — diamond top, gradient-friendly */
  --bento-primary: #6366f1;
  --bento-primary-2: #8b5cf6;
  --bento-primary-3: #ec4899;
  --bento-primary-hover: #4f46e5;
  --bento-primary-light: rgba(99, 102, 241, 0.08);
  --bento-primary-glow: rgba(99, 102, 241, 0.35);
  --bento-success: #10B981;
  --bento-success-light: rgba(16, 185, 129, 0.10);
  --bento-success-border: rgba(16, 185, 129, 0.25);
  --bento-error: #EF4444;
  --bento-error-light: rgba(239, 68, 68, 0.10);
  --bento-error-border: rgba(239, 68, 68, 0.25);
  --bento-warning: #F59E0B;
  --bento-warning-light: rgba(245, 158, 11, 0.10);
  --bento-warning-border: rgba(245, 158, 11, 0.25);
  --bento-info: #06b6d4;
  --bento-info-light: rgba(6, 182, 212, 0.10);
  --bento-info-border: rgba(6, 182, 212, 0.25);

  /* Theme */
  --bento-bg:     var(--primary-background-color, #fafaf9);
  --bento-bg-2:   var(--card-background-color, #f5f5f4);
  --bento-card:   var(--card-background-color, #ffffff);
  --bento-glass:  rgba(255, 255, 255, 0.7);
  --bento-border: var(--divider-color, #e7e5e4);
  --bento-border-strong: rgba(0, 0, 0, 0.08);
  --bento-text:           var(--primary-text-color,   #0c0a09);
  --bento-text-secondary: var(--secondary-text-color, #57534e);
  --bento-text-muted:     var(--disabled-text-color,  #a8a29e);

  /* Radii */
  --bento-radius-xs: 8px;
  --bento-radius-sm: 12px;
  --bento-radius-md: 18px;
  --bento-radius-lg: 24px;
  --bento-radius-pill: 999px;

  /* Shadows — modern, layered */
  --bento-shadow-sm: 0 1px 2px rgba(0,0,0,0.04), 0 1px 3px rgba(0,0,0,0.02);
  --bento-shadow-md: 0 4px 12px rgba(0,0,0,0.05), 0 2px 6px rgba(0,0,0,0.03);
  --bento-shadow-lg: 0 24px 48px -12px rgba(0,0,0,0.10), 0 12px 24px -8px rgba(0,0,0,0.05);
  --bento-shadow-glow: 0 0 0 1px rgba(99,102,241,0.15), 0 8px 32px -8px rgba(99,102,241,0.25);

  /* Gradients */
  --bento-grad-primary: linear-gradient(135deg, #6366f1, #8b5cf6);
  --bento-grad-rainbow: linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #ec4899 100%);
  --bento-grad-success: linear-gradient(135deg, #10b981, #34d399);
  --bento-grad-error:   linear-gradient(135deg, #ef4444, #f87171);
  --bento-grad-warning: linear-gradient(135deg, #f59e0b, #fbbf24);

  /* Motion */
  --bento-trans-fast: 0.15s cubic-bezier(0.4, 0, 0.2, 1);
  --bento-trans:      0.25s cubic-bezier(0.4, 0, 0.2, 1);
  --bento-trans-slow: 0.4s cubic-bezier(0.4, 0, 0.2, 1);

  /* Typography */
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", system-ui, sans-serif;
  font-feature-settings: "cv11" 1, "ss01" 1;
  letter-spacing: -0.01em;
  display: block;
  color: var(--bento-text);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* ── Dark mode ───────────────────────────────── */
:host(.bento-dark) {
    --bento-bg:     var(--primary-background-color, #0a0a0f);
    --bento-bg-2:   var(--card-background-color,    #111119);
    --bento-card:   var(--card-background-color,    #16161f);
    --bento-glass:  rgba(22, 22, 31, 0.7);
    --bento-border: var(--divider-color,            #27272f);
    --bento-border-strong: rgba(255, 255, 255, 0.08);
    --bento-text:           var(--primary-text-color,   #fafaf9);
    --bento-text-secondary: var(--secondary-text-color, #d6d3d1);
    --bento-text-muted:     var(--disabled-text-color,  #78716c);
    --bento-primary:        #818cf8;
    --bento-primary-2:      #a78bfa;
    --bento-primary-3:      #f472b6;
    --bento-primary-light:  rgba(129, 140, 248, 0.12);
    --bento-primary-glow:   rgba(129, 140, 248, 0.45);
    --bento-success: #34d399;
    --bento-success-light:  rgba(52, 211, 153, 0.12);
    --bento-success-border: rgba(52, 211, 153, 0.30);
    --bento-error:   #f87171;
    --bento-error-light:    rgba(248, 113, 113, 0.12);
    --bento-error-border:   rgba(248, 113, 113, 0.30);
    --bento-warning: #fbbf24;
    --bento-warning-light:  rgba(251, 191, 36, 0.12);
    --bento-warning-border: rgba(251, 191, 36, 0.30);
    --bento-info:    #22d3ee;
    --bento-info-light:     rgba(34, 211, 238, 0.12);
    --bento-info-border:    rgba(34, 211, 238, 0.30);
    --bento-shadow-sm: 0 1px 2px rgba(0,0,0,0.4);
    --bento-shadow-md: 0 4px 12px rgba(0,0,0,0.4), 0 2px 6px rgba(0,0,0,0.2);
    --bento-shadow-lg: 0 24px 48px -12px rgba(0,0,0,0.6), 0 12px 24px -8px rgba(0,0,0,0.3);
    --bento-shadow-glow: 0 0 0 1px rgba(129,140,248,0.2), 0 8px 32px -8px rgba(129,140,248,0.5);
    --bento-grad-primary: linear-gradient(135deg, #818cf8, #a78bfa);
    --bento-grad-rainbow: linear-gradient(135deg, #818cf8, #a78bfa 50%, #f472b6);
    color-scheme: dark !important;
  }
:host(.bento-dark) .card, :host(.bento-dark) .card-container, :host(.bento-dark) .main-card, :host(.bento-dark) .panel-card {
    background: var(--bento-card) !important; color: var(--bento-text) !important; border-color: var(--bento-border) !important;
  }
:host(.bento-dark) input, :host(.bento-dark) select, :host(.bento-dark) textarea { background: var(--bento-bg-2); color: var(--bento-text); border-color: var(--bento-border); }
:host(.bento-dark) table th { background: var(--bento-bg-2); color: var(--bento-text-secondary); border-color: var(--bento-border); }
:host(.bento-dark) table td { color: var(--bento-text); border-color: var(--bento-border); }
:host(.bento-dark) pre, :host(.bento-dark) code { background: #1e1e2e !important; color: #e2e8f0 !important; }

/* ── Reset & motion preferences ──────────────── */
* { box-sizing: border-box; }
@media (prefers-reduced-motion: reduce) { * { animation-duration: 0s !important; transition-duration: 0s !important; } }

/* ── Main Card Wrapper ───────────────────────── */
.card {
  background: var(--bento-card);
  border: 1px solid var(--bento-border);
  border-radius: var(--bento-radius-md);
  box-shadow: var(--bento-shadow-md);
  color: var(--bento-text);
  font-family: "Inter", -apple-system, BlinkMacSystemFont, sans-serif;
  position: relative;
  transition: box-shadow var(--bento-trans), border-color var(--bento-trans);
}

/* ── Header ──────────────────────────────────── */
.header {
  padding: 20px 24px 0;
  display: flex; align-items: center; gap: 12px;
}
.header-icon { font-size: 24px; }
.header-title {
  font-size: 18px; font-weight: 700; letter-spacing: -0.02em;
  color: var(--bento-text);
}
.header-badge {
  margin-left: auto;
  background: var(--bento-grad-primary); color: #fff;
  font-size: 11px; padding: 4px 10px; border-radius: var(--bento-radius-pill);
  font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase;
  box-shadow: 0 4px 14px -2px var(--bento-primary-glow);
}
.content { padding: 20px 24px 24px; }

/* ── Tabs (modern pill style) ────────────────── */
.tabs, .tab-bar, .tab-nav, .tab-header {
  display: flex !important; gap: 4px !important;
  padding: 4px !important;
  background: var(--bento-bg-2) !important;
  border-radius: var(--bento-radius-pill) !important;
  margin-bottom: 20px !important;
  overflow: visible !important;
  -webkit-overflow-scrolling: touch !important;
  flex-wrap: wrap !important; border-bottom: 0 !important;
  width: 100%; max-width: 100%; box-sizing: border-box;
}
.tab, .tab-btn, .tab-button, .dtab {
  padding: 8px 16px !important;
  border: none !important; background: transparent !important; cursor: pointer !important;
  font-size: 13px !important; font-weight: 600 !important;
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif !important;
  color: var(--bento-text-secondary) !important;
  border-radius: var(--bento-radius-pill) !important;
  margin-bottom: 0 !important;
  transition: all var(--bento-trans) !important;
  white-space: nowrap !important; flex: 1 1 auto !important; text-align: center !important; min-height: 40px !important;
  letter-spacing: -0.005em !important;
}
.tab:hover, .tab-btn:hover, .tab-button:hover, .dtab:hover {
  color: var(--bento-text) !important;
  background: var(--bento-card) !important;
}
.tab.active, .tab-btn.active, .tab-button.active, .dtab.active {
  background: var(--bento-card) !important;
  color: var(--bento-primary) !important;
  box-shadow: var(--bento-shadow-sm) !important;
  font-weight: 700 !important;
}
.tab-content { display: block; }
.tab-content.active { animation: bentoFadeIn 0.35s cubic-bezier(0.4, 0, 0.2, 1); }
@keyframes bentoFadeIn {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: translateY(0); }
}

/* ── Stat / KPI cards (premium) ──────────────── */
.stat-card, .stat-item, .metric-card, .kpi-card {
  background: var(--bento-bg-2) !important;
  border: 1px solid var(--bento-border) !important;
  border-radius: var(--bento-radius-sm) !important;
  padding: 18px !important;
  text-align: left !important;
  transition: transform var(--bento-trans), box-shadow var(--bento-trans), border-color var(--bento-trans);
  position: relative; overflow: hidden;
}
.stat-card::before, .metric-card::before, .kpi-card::before {
  content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px;
  background: var(--bento-grad-primary);
  opacity: 0; transition: opacity var(--bento-trans);
}
.stat-card:hover, .stat-item:hover, .metric-card:hover, .kpi-card:hover {
  transform: translateY(-2px); box-shadow: var(--bento-shadow-lg); border-color: var(--bento-primary-light);
}
.stat-card:hover::before, .metric-card:hover::before, .kpi-card:hover::before { opacity: 1; }
.stat-icon { font-size: 22px; margin-bottom: 6px; opacity: 0.85; }
.stat-value, .stat-val, .metric-value, .kpi-val {
  font-size: 26px; font-weight: 800; line-height: 1.1;
  letter-spacing: -0.02em; color: var(--bento-text);
  font-feature-settings: "tnum" 1;
}
.stat-label, .stat-lbl, .metric-label, .kpi-lbl {
  font-size: 11px; color: var(--bento-text-secondary);
  margin-top: 4px; text-transform: uppercase; letter-spacing: 0.06em; font-weight: 600;
}
.stat-num {
  font-size: 24px; font-weight: 800; color: var(--bento-primary);
  font-feature-settings: "tnum" 1; letter-spacing: -0.02em;
}
.stat-sub { font-size: 12px; color: var(--bento-text-muted); font-weight: 500; }

/* ── Overview grid ───────────────────────────── */
.overview-grid, .stats-grid, .summary-grid, .stat-cards, .kpi-grid, .metrics-grid {
  display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 12px; margin-bottom: 20px;
}

/* ── Section headers ─────────────────────────── */
.section-header, .section-title {
  display: flex; align-items: center; justify-content: space-between;
  position: relative; padding-left: 12px;
  font-size: 12px; font-weight: 700; color: var(--bento-text-secondary);
  text-transform: uppercase; letter-spacing: 0.08em;
  margin: 16px 0 10px;
}
.section-header::before, .section-title::before {
  content: ""; width: 4px; height: 4px; border-radius: 50%; background: var(--bento-primary);
  position: absolute; left: 0; top: 50%; transform: translateY(-50%); flex-shrink: 0;
}

/* ── Loading / Empty / Info ──────────────────── */
.loading-bar {
  height: 3px; border-radius: var(--bento-radius-pill);
  background: linear-gradient(90deg, var(--bento-primary), var(--bento-primary-2), transparent);
  background-size: 200% 100%;
  animation: bentoLoad 1.5s linear infinite; margin-bottom: 12px;
}
@keyframes bentoLoad { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }

.empty-state, .no-data, .no-results {
  text-align: center; color: var(--bento-text-secondary);
  padding: 40px 20px; font-size: 14px;
  background: var(--bento-bg-2); border-radius: var(--bento-radius-md);
  border: 1px dashed var(--bento-border);
}
.info-note, .tip-box {
  font-size: 13px; color: var(--bento-text-secondary);
  background: var(--bento-primary-light);
  border-radius: var(--bento-radius-sm); padding: 12px 14px;
  border-left: 3px solid var(--bento-primary); margin-top: 12px;
  line-height: 1.55;
}
.last-updated {
  font-size: 11px; color: var(--bento-text-muted);
  text-align: right; margin-top: 12px; font-feature-settings: "tnum" 1;
}

/* ── Buttons (premium) ───────────────────────── */
.refresh-btn {
  background: var(--bento-bg-2); border: 1px solid var(--bento-border);
  border-radius: var(--bento-radius-pill); padding: 6px 14px;
  font-size: 12px; color: var(--bento-text-secondary);
  cursor: pointer; font-weight: 600; transition: all var(--bento-trans);
  font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif;
}
.refresh-btn:hover {
  background: var(--bento-card); color: var(--bento-primary);
  border-color: var(--bento-primary); transform: translateY(-1px);
  box-shadow: var(--bento-shadow-sm);
}
.toggle-btn, .action-btn {
  background: var(--bento-grad-primary); border: none;
  border-radius: var(--bento-radius-xs); padding: 8px 16px;
  font-size: 13px; color: #fff; cursor: pointer; font-weight: 600;
  transition: all var(--bento-trans); font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif;
  letter-spacing: -0.005em;
  box-shadow: 0 4px 12px -2px var(--bento-primary-glow);
}
.toggle-btn:hover, .action-btn:hover {
  transform: translateY(-1px);
  box-shadow: 0 8px 20px -4px var(--bento-primary-glow);
}
.send-btn, .btn-primary {
  width: 100%;
  background: var(--bento-grad-primary); color: #fff;
  border: none; border-radius: var(--bento-radius-sm);
  padding: 12px 20px; font-size: 14px; font-weight: 700;
  cursor: pointer; font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif;
  letter-spacing: -0.01em;
  transition: all var(--bento-trans);
  box-shadow: 0 4px 14px -2px var(--bento-primary-glow);
}
.send-btn:hover, .btn-primary:hover {
  transform: translateY(-2px);
  box-shadow: 0 12px 28px -6px var(--bento-primary-glow);
}
.send-btn:active, .btn-primary:active { transform: translateY(0); }
.send-btn:disabled, .btn-primary:disabled {
  opacity: 0.5; cursor: not-allowed; transform: none; box-shadow: none;
}

/* ── Badges / Status (modern pill) ───────────── */
.badge, .status-badge, .tag, .chip {
  padding: 4px 12px; border-radius: var(--bento-radius-pill);
  font-size: 11px; font-weight: 700; display: inline-flex; align-items: center; gap: 5px;
  letter-spacing: 0.04em; text-transform: uppercase;
  border: 1px solid;
}
.badge-ok, .badge-success { background: var(--bento-success-light); color: var(--bento-success); border-color: var(--bento-success-border); }
.badge-er, .badge-error   { background: var(--bento-error-light);   color: var(--bento-error);   border-color: var(--bento-error-border); }
.badge-warn, .badge-warning { background: var(--bento-warning-light); color: var(--bento-warning); border-color: var(--bento-warning-border); }
.badge-info { background: var(--bento-info-light); color: var(--bento-info); border-color: var(--bento-info-border); }

.count-badge {
  font-size: 11px; font-weight: 700; padding: 3px 10px;
  border-radius: var(--bento-radius-pill); display: inline-flex; align-items: center;
  font-feature-settings: "tnum" 1;
}
.error-badge { background: var(--bento-error-light); color: var(--bento-error); border: 1px solid var(--bento-error-border); }
.warn-badge  { background: var(--bento-warning-light); color: var(--bento-warning); border: 1px solid var(--bento-warning-border); }
.info-badge  { background: var(--bento-primary-light); color: var(--bento-primary); border: 1px solid var(--bento-border); }
.ok-badge    { background: var(--bento-success-light); color: var(--bento-success); border: 1px solid var(--bento-success-border); }

/* ── Tables (modern) ─────────────────────────── */
table { width: 100%; border-collapse: separate; border-spacing: 0; }
th {
  background: var(--bento-bg-2); color: var(--bento-text-secondary);
  font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
  padding: 12px 16px; text-align: left;
  border-bottom: 1px solid var(--bento-border);
}
th:first-child { border-top-left-radius: var(--bento-radius-sm); }
th:last-child  { border-top-right-radius: var(--bento-radius-sm); }
td {
  padding: 14px 16px; border-bottom: 1px solid var(--bento-border);
  color: var(--bento-text); font-size: 13px;
}
tr { transition: background var(--bento-trans-fast); }
tr:hover td { background: var(--bento-primary-light); }
tr:last-child td { border-bottom: 0; }

/* ── Forms / Inputs ──────────────────────────── */
input, select, textarea {
  padding: 10px 14px; border: 1.5px solid var(--bento-border);
  border-radius: var(--bento-radius-xs);
  background: var(--bento-card); color: var(--bento-text);
  font-size: 14px; font-family: "Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif;
  transition: all var(--bento-trans); outline: none;
  letter-spacing: -0.005em;
}
input:focus, select:focus, textarea:focus {
  border-color: var(--bento-primary);
  box-shadow: 0 0 0 4px var(--bento-primary-light);
}
input::placeholder, textarea::placeholder { color: var(--bento-text-muted); }

/* ── Code blocks ─────────────────────────────── */
code {
  background: var(--bento-bg-2); padding: 2px 6px;
  border-radius: 4px; font-size: 12px;
  font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
  border: 1px solid var(--bento-border);
}
pre {
  background: #1e1e2e; color: #e2e8f0;
  padding: 16px; border-radius: var(--bento-radius-sm);
  font-size: 12.5px; overflow-x: auto; line-height: 1.65;
  white-space: pre-wrap; word-break: break-word;
  font-family: "JetBrains Mono", ui-monospace, monospace;
  box-shadow: var(--bento-shadow-md);
}

/* ── Grid layouts ────────────────────────────── */
.schedule-grid, .send-grid {
  display: grid; grid-template-columns: 1fr 1fr; gap: 12px;
}
.schedule-card, .send-card, .info-card {
  background: var(--bento-bg-2); border: 1px solid var(--bento-border);
  border-radius: var(--bento-radius-sm); padding: 16px;
  transition: all var(--bento-trans);
}
.schedule-card:hover, .send-card:hover, .info-card:hover {
  border-color: var(--bento-primary-light); transform: translateY(-1px);
  box-shadow: var(--bento-shadow-md);
}

/* ── Log entries ─────────────────────────────── */
.log-entry {
  display: flex; flex-wrap: wrap; align-items: flex-start;
  gap: 4px 8px; padding: 10px 12px;
  border-radius: var(--bento-radius-sm); margin-bottom: 6px;
  font-size: 12.5px; min-width: 0; overflow: hidden;
  border: 1px solid transparent; transition: all var(--bento-trans-fast);
}
.error-entry { background: var(--bento-error-light); border-color: var(--bento-error-border); }
.warn-entry  { background: var(--bento-warning-light); border-color: var(--bento-warning-border); }
.log-time { color: var(--bento-text-muted); font-feature-settings: "tnum" 1; flex-shrink: 0; font-family: "JetBrains Mono", monospace; }
.log-domain {
  font-weight: 700; flex-shrink: 1; min-width: 0; max-width: 100%;
  overflow: hidden; text-overflow: ellipsis; word-break: break-all;
}
.error-domain { color: var(--bento-error); }
.warn-domain  { color: var(--bento-warning); }
.log-msg {
  color: var(--bento-text-secondary); flex-basis: 100%;
  word-break: break-word; overflow-wrap: anywhere;
  white-space: pre-wrap; min-width: 0; line-height: 1.55;
}

/* ── Send status ─────────────────────────────── */
.send-status {
  padding: 12px 16px; border-radius: var(--bento-radius-sm);
  margin-top: 14px; font-size: 13px; font-weight: 600;
  text-align: center; letter-spacing: -0.005em;
  border: 1px solid;
}
.send-status.sending { background: var(--bento-primary-light); color: var(--bento-primary); border-color: var(--bento-border); }
.send-status.success { background: var(--bento-success-light); color: var(--bento-success); border-color: var(--bento-success-border); }
.send-status.error   { background: var(--bento-error-light);   color: var(--bento-error);   border-color: var(--bento-error-border); }

/* ── Scrollbar ───────────────────────────────── */
::-webkit-scrollbar { width: 8px; height: 8px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--bento-border); border-radius: var(--bento-radius-pill); border: 2px solid transparent; background-clip: content-box; }
::-webkit-scrollbar-thumb:hover { background: var(--bento-text-muted); background-clip: content-box; }

/* ── Animations ──────────────────────────────── */
@keyframes bentoSpin  { to { transform: rotate(360deg); } }
@keyframes bentoPulse { 0%,100% { opacity: 1; } 50% { opacity: .5; } }
@keyframes bentoSlideIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
@keyframes bentoStaggerIn { from { opacity: 0; transform: translateY(12px) scale(0.98); } to { opacity: 1; transform: translateY(0) scale(1); } }

/* Apply stagger to grids of stat-cards */
.stats-grid > *, .overview-grid > *, .summary-grid > * {
  animation: bentoStaggerIn 0.35s cubic-bezier(0.4, 0, 0.2, 1) both;
}
.stats-grid > *:nth-child(1)  { animation-delay: 0.02s; }
.stats-grid > *:nth-child(2)  { animation-delay: 0.06s; }
.stats-grid > *:nth-child(3)  { animation-delay: 0.10s; }
.stats-grid > *:nth-child(4)  { animation-delay: 0.14s; }
.stats-grid > *:nth-child(5)  { animation-delay: 0.18s; }
.stats-grid > *:nth-child(6)  { animation-delay: 0.22s; }

/* ── Mobile — 768 px ─────────────────────────── */
@media (max-width: 768px) {
  .content { padding: 16px; }
  .header { padding: 16px 16px 0; }
  .tabs { gap: 2px !important; padding: 3px !important; }
  .tab, .tab-button, .tab-btn { padding: 6px 12px !important; font-size: 12px !important; }
  .overview-grid, .stats-grid, .summary-grid, .stat-cards, .kpi-grid, .metrics-grid {
    grid-template-columns: repeat(2, 1fr); gap: 10px;
  }
  .stat-value, .stat-val, .kpi-val, .metric-val { font-size: 22px; }
  .stat-label, .stat-lbl, .kpi-lbl, .metric-lbl { font-size: 10px; }
  .send-grid, .schedule-grid { grid-template-columns: 1fr; }
  .log-entry { flex-wrap: wrap; gap: 2px 6px; padding: 8px 10px; }
  .log-domain { max-width: 60%; font-size: 11.5px; }
  .log-msg { flex-basis: 100%; max-width: 100%; font-size: 11.5px; }
  pre { padding: 12px; font-size: 11.5px; }
  h2 { font-size: 18px; }
  h3 { font-size: 15px; }
  table { font-size: 12.5px; }
  th, td { padding: 10px 12px; }
}
@media (max-width: 480px) {
  .tabs { gap: 1px !important; padding: 2px !important; }
  .tab, .tab-button, .tab-btn { padding: 5px 10px !important; font-size: 11px !important; }
  .overview-grid, .stats-grid, .summary-grid { grid-template-columns: 1fr 1fr; }
  .stat-value, .stat-val, .kpi-val { font-size: 18px; }
}

.log-model-counts { display:flex;flex-wrap:wrap;gap:8px;margin:12px 0; }
[data-log-metric] { flex:1 1 130px;min-width:0;padding:12px;border:1px solid var(--divider-color,#ddd);border-radius:8px;background:var(--secondary-background-color,#f5f5f5);overflow-wrap:anywhere; }
.log-filter-chips { display:flex;flex-wrap:wrap;gap:8px; }
.log-filter-chips button { min-height:44px;max-width:100%;white-space:normal;overflow-wrap:anywhere;padding:8px 12px;border:1px solid var(--primary-color,#3b82f6);border-radius:18px;background:var(--card-background-color,#fff);color:var(--primary-text-color,#222);cursor:pointer; }
.log-filter-chips button:focus-visible { outline:2px solid var(--primary-color,#3b82f6);outline-offset:2px; }
[data-source-summary] { overflow-wrap:anywhere; }
details[data-log-disclosure-key] > summary { min-height:44px; box-sizing:border-box; padding:12px 4px; cursor:pointer; overflow-wrap:anywhere; }
details[data-log-disclosure-key] > summary:focus-visible { outline:2px solid var(--primary-color,#3b82f6); outline-offset:2px; }
`;

class HALogEmail extends HTMLElement {
  static getConfigElement() { return document.createElement('ha-log-email-editor'); }
  constructor() {
    super();
    this._toolId = this.tagName.toLowerCase().replace('ha-', '');
    this._lang = /^pl(?:[-_]|$)/i.test(navigator.language || 'en') ? 'pl' : 'en';
    this.attachShadow({ mode: 'open' });
    this._hass = null;
    this._config = {};
    this._centralRecipient = null;
    this._activeTab = 'overview';
    this._tabsScrollLeft = 0;
    this._logData = null;
    this._logHistory = [];
    // Browser counts are separate from server SMTP metadata. Never restore raw objects.
    this._legacyBrowserCounts = this._readBrowserCounts('ha-log-email-history');
    this._retainedLogs = null;
    this._logFilters = { severity: 'all', source: 'all', period: '24h', search: '' };
    this._selectedLogSourceLabel = null;
    this._dataEpoch = 0;
    this._dataContext = null;
    this._logReadToken = 0;
    this._logRead = null;
    this._initialLogSettled = false;
    this._attemptHistory = createHaToolsEmailHistory({ escape: _esc, changed: () => this._render(),
      formatDate: stamp => this._formatUi().pointLabel(stamp), displayTimezone: () => this._formatUi().timeZone,
      renderExplanation: (html, { language }) => {
        const pl = language === 'pl';
        return createUiV3({ language }).sourceSummary([
          pl ? 'Źródło: serwer Home Assistant' : 'Source: Home Assistant server',
          pl ? 'Zakres: maks. 128 prób / 90 dni' : 'Range: at most 128 attempts / 90 days',
          pl ? 'Pokrycie: zachowany zakres, nie pełna historia' : 'Coverage: retained range, not a complete history'
        ], _esc) + `<details data-log-disclosure-key="smtp-source"><summary>${pl ? 'Źródło, zakres i ograniczenia' : 'Source, range and limitations'}</summary>${html}</details>`;
      } });
    this._serverSchedules = createHaToolsEmailSchedules({ changed: () => this._render() });
    this._mailPreview = createHaToolsEmailSchedules({ changed: () => this._render() });
    this._mailCadence = 'daily'; this._mailPeriodMode = 'rolling';
    this._maxHistory = 24;
    this._loading = false;
    this._firstRender = false;
    this._lastFetch = 0;
    this._sendStatus = null;
    this._smtpStatus = null;
    this._emailEpoch = 0;
    this._emailRequest = null;
    this._legacyRequest = null;
    this._legacyStatus = null;
    // FUNC-2: Real-time error polling
    this._pollingEnabled = false;
    this._pollingTimer = null;
    this._pollingIntervalSec = 60;
    this._lastErrorCount = 0;
    this._lastErrorKeys = new Set();
    try {
      const pollCfg = localStorage.getItem('ha-tools-log-polling');
      if (pollCfg) {
        const p = JSON.parse(pollCfg);
        this._pollingEnabled = !!p.enabled;
        this._pollingIntervalSec = p.interval || 60;
      }
    } catch(e) { console.debug('[ha-log-email] caught:', e); }
  }

  _sanitize(str) {
    if (!str) return str;
    try { return decodeURIComponent(escape(str)); } catch(e) { return str; }
  }
  // Theme luminance reads computed CSS. Only a new HA themes object or selected
  // theme (or a connection, see connectedCallback) can change it; ordinary state
  // pushes reuse the same themes reference and must not force style reads.
  _syncTheme(hass) {
    this._themeSource = hass?.themes;
    this._themeSelected = hass?.selectedTheme;
    this._themeSynced = this.isConnected;
    try {
      var _style = getComputedStyle(this);
      var _bg = (_style.getPropertyValue('--card-background-color') || _style.getPropertyValue('--primary-background-color') || '').trim();
      var _d = false;
      if (_bg) {
        var _h, _r, _g, _b, _m;
        if (_bg.charAt(0) === '#') { _h = _bg.slice(1); if (_h.length === 3) _h = _h.replace(/(.)/g, '$1$1'); _r = parseInt(_h.slice(0,2),16); _g = parseInt(_h.slice(2,4),16); _b = parseInt(_h.slice(4,6),16); }
        else { _m = _bg.match(/[\d.]+/g); if (_m) { _r = +_m[0]; _g = +_m[1]; _b = +_m[2]; } }
        if (_r != null) _d = (0.2126*_r + 0.7152*_g + 0.0722*_b) / 255 < 0.5;
      } else if (hass && hass.themes) { _d = !!hass.themes.darkMode; }
      this.classList.toggle('bento-dark', _d);
    } catch (e) {}
  }

  set hass(hass) {
    if (!this._themeSynced || this._themeSource !== hass?.themes || this._themeSelected !== hass?.selectedTheme) this._syncTheme(hass);

    const previous = this._hass;
    const oldContext = this._dataContext || (previous ? this._captureLogContext(previous) : null);
    const newContext = this._captureLogContext(hass);
    const previousAdmin = oldContext?.admin;
    const online = value => this._captureLogContext(value).online;
    const identityChanged = !!oldContext && (oldContext.user !== newContext.user || oldContext.connection !== newContext.connection ||
      oldContext.admin !== newContext.admin || oldContext.online !== newContext.online);
    this._dataContext = newContext;
    const language = hass?.locale?.language || hass?.language || navigator.language || 'en';
    const nextLang = /^pl(?:[-_]|$)/i.test(language) ? 'pl' : 'en';
    const languageChanged = nextLang !== this._lang;
    const formatKey = createFormatUi.forHass(hass).key;
    const formatChanged = formatKey !== this._formatKey;
    this._formatKey = formatKey;
    this._lang = nextLang;
    this._hass = hass;
    if (this._fullDialog?.isConnected) this._fullDialog.hass = hass; else this._fullDialog = null;
    this._bindEmailContext();
    if (identityChanged || !online(hass) || hass?.user?.is_admin !== true) {
      if (oldContext && (oldContext.user !== newContext.user || oldContext.admin !== newContext.admin))
        this._logFilters = { ...this._logFilters, search: '' };
      this._scheduleSaveFocus = null;
      this._selectedLogSourceLabel = null;
      this._invalidateEmailResults();
      this._dataEpoch++;
      this._logReadToken++;
      this._initialLogSettled = false;
      this._loading = false;
      this._logData = null;
      this._retainedLogs = null;
      this._logHistory = [];
      this._browserCountsLegacy = false;
      this._centralRecipient = null;
      this._lastErrorKeys = new Set();
      if (this._pollingTimer) clearInterval(this._pollingTimer);
      this._pollingTimer = null;
    }
    this._attemptHistory.setContext(hass);
    this._serverSchedules.setContext(hass);
    this._mailPreview.setContext(hass);
    if (!previous && hass?.user?.is_admin === true && online(hass)) {
      const key = this._browserCountsKey();
      this._logHistory = key ? this._readBrowserCounts(key) : [];
      // Old unscoped counts remain useful only in this first browser context, with an explicit label.
      if (!this._logHistory.length && this._legacyBrowserCounts.length) {
        this._logHistory = this._legacyBrowserCounts;
        this._browserCountsLegacy = true;
      }
    }
    this._legacyBrowserCounts = [];
    if (this._isSmall()) {
      // Small sizes re-render only when their summary markup changes.
      this._firstRender = true;
      if (hass) this._renderSmall();
    } else if (!this._firstRender && hass) {
      this._firstRender = true;
      this._render();
    } else if (identityChanged || !hass || languageChanged || formatChanged) this._render();
    else if (previousAdmin !== hass?.user?.is_admin) this._render();
    else if (this._activeTab === 'schedule') this._syncScheduleLive();
    if (hass) this._syncLogWindow();
    this._syncMissingEntity();
    this._ensureInitialLogData();
  }

  // Home Assistant values shown on the Schedule tab. Everything else there comes
  // from the schedule controller, which requests its own re-render on change.
  _scheduleLiveSignature() {
    const states = this._hass?.states || {};
    return JSON.stringify([this._hasHaToolsEmail(),
      ...['daily', 'weekly'].map(c => { const entity = states['automation.ha_tools_log_email_' + c]; return entity ? String(entity.state) : null; })]);
  }

  // Ordinary hass pushes keep the Schedule tab's DOM, focus and input drafts.
  // Re-render only when a value it shows changes; refresh relative next-fire
  // texts in place.
  _syncScheduleLive() {
    if (!this.shadowRoot || this._scheduleLiveKey === undefined) return;
    if (this._scheduleLiveSignature() !== this._scheduleLiveKey) { this._render(); return; }
    const rows = this._serverSchedules.model().rows.filter(row => row.kind === 'log_digest');
    for (const node of this.shadowRoot.querySelectorAll('[data-schedule-next-fire]')) {
      const row = rows[Number(node.dataset.scheduleNextFire)];
      if (!row) continue;
      const markup = this._nextFireMarkup(row);
      if (node.dataset.markup !== markup) { node.innerHTML = markup; node.dataset.markup = markup; }
    }
  }

  get _t() {
    const T = {
      pl: {
        overview: "Przegląd",
        schedule: "Harmonogram",
        preview: "Podgląd",
        sendNow: "Wyślij teraz",
        history: "Historia",
        dailyReport: "Raport dzienny",
        weeklyReport: "Raport tygodniowy",
        active: "Aktywny",
        disabled: "Wyłączony",
        notCreated: "Nie utworzono",
        enable: "Włącz",
        disable: "Wyłącz",
        dailySummary: "Podsumowanie dnia",
        weeklyDigest: "Podsumowanie tygodnia",
        sendDaily: "Wyślij raport dzienny",
        sendWeekly: "Wyślij raport tygodniowy",
        recipient: "Odbiorca",
        smtpService: "Konfiguracja SMTP",
        emailPreview: "Podgląd wiadomości",
        refreshData: "Odśwież dane",
        title: 'Log Email',
        loading: 'Wczytywanie...',
        noData: 'Brak danych',
        error: 'B\u0142\u0105d',
        send: 'Wy\u015Blij',
        test: 'Test',
        errors: 'B\u0142\u0119dy',
        warnings: 'Ostrze\u017Cenia',
        info: 'Informacje',
        lastFetch: 'Ostatnie pobranie',
        sendEmail: 'Wy\u015Blij email',
        emailSent: 'Email wys\u0142any',
        emailFailed: 'B\u0142\u0105d wysy\u0142ki',
        smtpOk: 'SMTP skonfigurowany',
        smtpFail: 'B\u0142\u0105d SMTP',
        newErrorsNotif: (n) => `\u26A0\uFE0F ${n} nowy(ch) b\u0142\u0119d\u00F3w w system_log`,
        locale: (this._lang === 'pl' ? 'pl-PL' : 'en-US'),
      },
      en: {
        overview: "Overview",
        schedule: "Schedule",
        preview: "Preview",
        sendNow: "Send Now",
        history: "History",
        dailyReport: "Daily Report",
        weeklyReport: "Weekly Report",
        active: "Active",
        disabled: "Disabled",
        notCreated: "Not created",
        enable: "Enable",
        disable: "Disable",
        dailySummary: "Daily Summary",
        weeklyDigest: "Weekly Digest",
        sendDaily: "Send Daily Email",
        sendWeekly: "Send Weekly Email",
        recipient: "Recipient",
        smtpService: "SMTP Service",
        emailPreview: "Email Preview",
        refreshData: "Refresh Data",
        title: 'Log Email',
        loading: 'Loading...',
        noData: 'No data',
        error: 'Error',
        send: 'Send',
        test: 'Test',
        errors: 'Errors',
        warnings: 'Warnings',
        info: 'Info',
        lastFetch: 'Last fetch',
        sendEmail: 'Send email',
        emailSent: 'Email sent',
        emailFailed: 'Email failed',
        smtpOk: 'SMTP configured',
        smtpFail: 'SMTP error',
        newErrorsNotif: (n) => `\u26A0\uFE0F ${n} new error(s) in system_log`,
        locale: 'en-US',
      },
    };
    return T[this._lang] || T.en;
  }

  _countLabel(count, kind) {
    if (this._lang !== 'pl') return `${count} ${kind}${count === 1 ? '' : 's'}`;
    const forms = ({
      error: ['błąd', 'błędy', 'błędów'], warning: ['ostrzeżenie', 'ostrzeżenia', 'ostrzeżeń'],
      'unique problem': ['unikalny problem', 'unikalne problemy', 'unikalnych problemów'],
      occurrence: ['wystąpienie', 'wystąpienia', 'wystąpień'],
      'current snapshot row': ['wiersz bieżącego odczytu', 'wiersze bieżącego odczytu', 'wierszy bieżącego odczytu']
    })[kind];
    const few = count % 10 >= 2 && count % 10 <= 4 && !(count % 100 >= 12 && count % 100 <= 14);
    return `${count} ${forms[count === 1 ? 0 : few ? 1 : 2]}`;
  }

  setConfig(config) {
    // DB1 keys (variant, appearance, tabs, ...) are checked here; keys read before
    // 4.10 never throw. Retired show_errors / show_warnings are accepted and ignored.
    const layout = LOG_LAYOUT_API.normalizeCardLayoutConfig(config, LOG_LAYOUT);
    const previous = this._layout;
    this._raw = config;
    this._layout = layout;
    this._config = {
      title: config.title || 'Log Email Summary',
      email_recipient: config.email_recipient || '',
      max_entries: config.max_entries || 50,
      ...config
    };
    if (!previous || previous.default_tab !== layout.default_tab || !layout.tabs.includes(this._activeTab)) {
      if (this._activeTab !== layout.default_tab) this._clearActionFocus?.();
      this._activeTab = layout.default_tab;
    }
    if (this._hass) this._render();
  }

  _visibleTabs() { return this._layout?.tabs || LOG_TABS; }
  _isSmall() { return LOG_SMALL_VARIANTS.includes(this._layout?.variant); }

  // Full-card header line from HA Tools Email entities: errors and warnings of the last
  // 24 h. Null without the entities (or without a header), which keeps the 4.10.0 header.
  _logWindowState() {
    const hass = this._hass;
    if (!hass || hass.connected === false || hass.connection?.connected === false || hass.user?.is_admin !== true || this._layout?.show_header === false) return null;
    const values = logEntityValues(hass);
    if (!values.counts) return null;
    const lang = this._lang === 'pl' ? 'pl' : 'en', words = LOG_WINDOW_TEXT[lang], format = createFormatUi.forHass(hass);
    const parts = [];
    if (values.errors !== null) parts.push(format.count(values.errors, LOG_ERROR_FORMS[lang]));
    if (values.warnings !== null) parts.push(format.count(values.warnings, LOG_WARNING_FORMS[lang]));
    const text = parts.length ? `${parts.join(' · ')} ${words.header}` : words.noData;
    return { key: text, html: _esc(text) };
  }

  _currentLogLabel(status) { return `${this._lang === 'pl' ? 'Bieżący log HA' : 'Current HA log'}: ${status}`; }

  // Ordinary hass pushes update the 24 h line in place; the full card is rebuilt only
  // when the entities appear or disappear.
  _syncLogWindow() {
    if (this._renderedMode !== 'full' || this._isSmall() || this._logWindowKey === undefined) return;
    const next = this._logWindowState(), key = next ? next.key : null;
    if (key === this._logWindowKey) return;
    const element = this.shadowRoot.querySelector('[data-log-window]');
    if (next && this._logWindowKey !== null && element) { element.innerHTML = next.html; this._logWindowKey = key; }
    else this._render();
  }

  // Administrator fallback while HA Tools Email has no log counter entities:
  // today's system_log/list read by this card. Counters from entities win.
  _smallSnapshot() {
    const hass = this._hass;
    if (!hass || hass.connected === false || hass.connection?.connected === false) return { offline: true };
    const entities = logEntityValues(hass);
    const actions = this._smallActions(entities);
    if (entities.counts) return { ...entities, source: 'entities', actions };
    if (hass.user?.is_admin !== true) return null;
    const data = this._logData;
    if (!data) return null;
    if (data.unavailable) return { unavailable: true, actions };
    const now = Date.now();
    const rows = Array.isArray(this._retainedLogs) ? this._retainedLogs.filter(row => row.stamp !== null && row.stamp >= now - 86400000 && row.stamp <= now) : null;
    const errors = rows ? rows.filter(row => ['ERROR', 'CRITICAL'].includes(row.level)).length : Array.isArray(data.errors) ? data.errors.length : null;
    const warnings = rows ? rows.filter(row => row.level === 'WARNING').length : Array.isArray(data.warnings) ? data.warnings.length : null;
    return { source: 'system_log', errors, warnings, problem: entities.problem, smtp: entities.smtp,
      nextReport: entities.nextReport, lastSent: entities.lastSent, actions };
  }

  // Administrator only, and only through ha_tools_email.send_now (HA Tools Email 2.5.0+).
  _smallActions(entities = logEntityValues(this._hass)) {
    const hass = this._hass;
    if (hass?.user?.is_admin !== true || !hass.services?.[LOG_DOMAIN]?.send_now) return [];
    const pl = this._lang === 'pl';
    return [{ id: 'send_now', label: pl ? 'Wyślij teraz' : 'Send now', icon: 'mdi:email-fast-outline',
      disabled: !!this._sendNowBusy || entities.smtp === false }];
  }

  _smallGesture(which) {
    const descriptor = LOG_LAYOUT_API.tapAction(this._layout, which);
    if (descriptor.kind === 'open-full') {
      const title = typeof this._raw?.title === 'string' && this._raw.title.trim() ? this._raw.title : (this._lang === 'pl' ? 'Logi' : 'Logs');
      this._fullDialog = LOG_LAYOUT_API.openFullCardDialog(this, LOG_TAG, LOG_LAYOUT_API.fullConfigFor(this._raw), { hass: this._hass, title, language: this._lang });
      return true;
    }
    return LOG_LAYOUT_API.fireTapAction(this, descriptor, null);
  }

  _renderSmall() {
    const root = this.shadowRoot;
    if (this._renderedMode !== 'small' || !root.querySelector('[data-log-small]')) {
      this._unbindSmall?.(); this._unbindSmall = null;
      root.innerHTML = `<style>${LOG_LAYOUT_API.layoutCss}${LOG_SMALL_CSS}</style><div data-log-small></div><div data-log-confirm></div><div class="toast" role="status" aria-live="polite"></div>`;
      this._renderedMode = 'small'; this._lastSmallHtml = null;
    }
    const host = root.querySelector('[data-log-small]');
    let summary = logSummary(this._hass, this._config, this._smallSnapshot());
    // 4.10.3: a missing entity turns the line into a warning; Compact shows the whole text
    // (one line, full text in its title), Button and Tile a short line, and every size
    // keeps the full text in the tooltip and the spoken label. The value stays.
    const missing = logMissingEntities(this._raw, this._hass);
    if (missing.length) {
      const notice = logMissingText(missing, this._hass);
      summary = { ...summary, secondary: this._layout?.variant === 'compact' ? notice.long : notice.short, state: 'warn',
        tooltip: [notice.long, summary.tooltip].filter(Boolean).join(' · ') };
    }
    const html = LOG_LAYOUT_API.renderSummary(this._layout, summary, _esc);
    if (html !== this._lastSmallHtml) {
      const active = root.activeElement, focusAction = active?.dataset?.hatAction, focusOpen = active?.hasAttribute?.('data-hat-open');
      this._unbindSmall?.();
      this._lastSmallHtml = html; host.innerHTML = html;
      const open = host.querySelector('[data-hat-open]');
      // The spoken label and the tooltip name the counting window (last 24 h or the current HA log),
      // also where the secondary line is hidden (narrow button and tile).
      if (open && summary.tooltip) {
        const shown = typeof this._layout?.name === 'string' && this._layout.name ? this._layout.name : summary.name;
        open.setAttribute('aria-label', [shown, summary.tooltip].filter(Boolean).join(', '));
        open.setAttribute('title', summary.tooltip);
      }
      const gesture = which => LOG_LAYOUT_API.tapAction(this._layout, which).kind !== 'none' ? () => this._smallGesture(which) : undefined;
      this._unbindSmall = open ? LOG_LAYOUT_API.bindCardActions(open, { tap: () => this._smallGesture('tap'), hold: gesture('hold'), doubleTap: gesture('double_tap') }) : null;
      host.querySelectorAll('[data-hat-action]').forEach(button => button.addEventListener('click', event => {
        event.stopPropagation();
        if (button.dataset.hatAction === 'send_now') this._openSendConfirm();
      }));
      const refocus = focusAction ? host.querySelector(`[data-hat-action="${focusAction.replace(/[^a-z0-9_]/g, '')}"]:not([disabled])`) : focusOpen ? open : null;
      if (refocus && !this._sendConfirm) refocus.focus({ preventScroll: true });
    }
    this._syncSendConfirm();
  }

  _sendRows() { return this._serverSchedules.model().rows.filter(row => row.kind === 'log_digest'); }

  _openSendConfirm() {
    if (!this._smallActions().some(action => action.id === 'send_now' && !action.disabled)) return;
    this._sendConfirm = { selected: null };
    this._serverSchedules.ensureRead();
    this._renderSmall();
  }

  _closeSendConfirm() {
    this._sendConfirm = null;
    this._syncSendConfirm();
    this.shadowRoot.querySelector('[data-hat-action="send_now"]:not([disabled])')?.focus({ preventScroll: true });
  }

  _sendTarget() {
    const rows = this._sendRows();
    const chosen = rows.find(row => row.id === this._sendConfirm?.selected);
    return chosen || rows.find(row => row.enabled) || rows[0] || null;
  }

  _syncSendConfirm() {
    const slot = this.shadowRoot.querySelector('[data-log-confirm]');
    if (!slot) return;
    let dialog = slot.querySelector('dialog[data-send-confirm]');
    if (!this._sendConfirm) {
      if (dialog?.open) { if (typeof dialog.close === 'function') dialog.close(); else dialog.removeAttribute('open'); }
      slot.innerHTML = '';
      return;
    }
    const pl = this._lang === 'pl';
    if (!dialog) {
      slot.innerHTML = '<dialog data-send-confirm aria-labelledby="log-send-title"><h3 id="log-send-title"></h3><div data-confirm-body></div><div class="form-actions"><button type="button" class="btn" data-confirm-cancel></button><button type="button" class="btn btn-primary" data-confirm-send></button></div></dialog>';
      dialog = slot.querySelector('dialog');
      dialog.addEventListener('cancel', event => { event.preventDefault(); this._closeSendConfirm(); });
      dialog.querySelector('[data-confirm-cancel]').addEventListener('click', () => this._closeSendConfirm());
      dialog.querySelector('[data-confirm-send]').addEventListener('click', () => this._acceptSendNow());
      dialog.querySelector('[data-confirm-body]').addEventListener('change', event => {
        if (event.target?.name === 'log-send-schedule' && this._sendConfirm) this._sendConfirm.selected = event.target.value;
      });
    }
    const model = this._serverSchedules.model(), rows = this._sendRows(), target = this._sendTarget();
    const cadence = { daily: pl ? 'dzienny' : 'daily', weekly: pl ? 'tygodniowy' : 'weekly', monthly: pl ? 'miesięczny' : 'monthly' };
    const label = row => `${pl ? 'Raport dziennika' : 'Log report'} · ${cadence[row.cadence] || row.cadence} · ${row.time}${row.enabled ? '' : pl ? ' (wyłączony)' : ' (disabled)'}`;
    let body;
    if (model.reading || (model.status.state === 'not_checked' && !rows.length && model.status.reason !== 'read_failed')) body = `<p>${pl ? 'Wczytywanie harmonogramów…' : 'Loading schedules…'}</p>`;
    else if (!rows.length) body = `<p>${model.status.state === 'success' || model.status.state === 'no_data' ? (pl ? 'Brak harmonogramu raportu dziennika. Utwórz go w pełnej karcie, w zakładce Harmonogram.' : 'No log report schedule. Create one in the full card, on the Schedule tab.') : (pl ? 'Nie udało się odczytać harmonogramów.' : 'Schedules could not be read.')}</p>`;
    else if (rows.length === 1) body = `<p>${_esc(label(rows[0]))}</p><p>${pl ? 'Raport zostanie wysłany teraz do odbiorców tego harmonogramu.' : 'The report is sent now to the recipients of this schedule.'}</p>`;
    else body = `<p>${pl ? 'Wybierz harmonogram. Raport zostanie wysłany teraz do jego odbiorców.' : 'Choose a schedule. The report is sent now to its recipients.'}</p>` + rows.map(row =>
      `<label><input type="radio" name="log-send-schedule" value="${_esc(row.id)}"${row.id === target?.id ? ' checked' : ''}>${_esc(label(row))}</label>`).join('');
    const bodyNode = dialog.querySelector('[data-confirm-body]');
    if (bodyNode.dataset.markup !== body) { bodyNode.innerHTML = body; bodyNode.dataset.markup = body; }
    dialog.querySelector('#log-send-title').textContent = pl ? 'Wysłać raport dziennika teraz?' : 'Send the log report now?';
    dialog.querySelector('[data-confirm-cancel]').textContent = pl ? 'Anuluj' : 'Cancel';
    const send = dialog.querySelector('[data-confirm-send]');
    send.textContent = pl ? 'Wyślij teraz' : 'Send now';
    send.disabled = !target || !!this._sendNowBusy;
    if (!dialog.open) {
      try { if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', ''); } catch (_) { dialog.setAttribute('open', ''); }
      dialog.querySelector('[data-confirm-cancel]').focus({ preventScroll: true });
    }
  }

  async _acceptSendNow() {
    const target = this._sendTarget(), hass = this._hass;
    if (!target || this._sendNowBusy || hass?.user?.is_admin !== true || !hass.services?.[LOG_DOMAIN]?.send_now) return;
    const pl = this._lang === 'pl';
    this._sendNowBusy = true;
    this._sendConfirm = null;
    this._renderSmall();
    let ok = false;
    try { await hass.callService(LOG_DOMAIN, 'send_now', { schedule_id: target.id }); ok = true; } catch (_) { ok = false; }
    this._sendNowBusy = false;
    if (!this.isConnected || !this._isSmall()) return;
    this._renderSmall();
    this._smallToast(ok ? (pl ? 'Raport dziennika wysłany.' : 'Log report sent.') : (pl ? 'Nie udało się wysłać raportu. Szczegóły w zakładce Historia pełnej karty.' : 'The report could not be sent. See the History tab of the full card.'), !ok);
  }

  _smallToast(message, error) {
    const toast = this.shadowRoot.querySelector('.toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.toggle('error', !!error);
    toast.classList.add('show');
    clearTimeout(this._smallToastTimer);
    this._smallToastTimer = setTimeout(() => toast.classList.remove('show'), 4000);
  }

  async _loadCentralRecipient() {
    if (this._hass?.user?.is_admin !== true || !this._hasHaToolsEmail()) return;
    const hass = this._hass, epoch = this._dataEpoch;
    try {
      // get_config is SupportsResponse.ONLY — must pass returnResponse=true
      // (signature: callService(domain, service, data, target, notifyOnError, returnResponse))
      // and read the payload from result.response.
      const resp = await hass.callService('ha_tools_email', 'get_config', {}, undefined, false, true);
      if (epoch !== this._dataEpoch || this._hass?.user?.is_admin !== true) return;
      if (resp?.response?.default_recipient && !this._config.email_recipient) {
        this._centralRecipient = resp.response.default_recipient;
        this._render();
      }
    } catch(e) { /* ignore if service not available */ }
  }

  getCardSize() { return LOG_LAYOUT_API.cardSize(this._layout || { variant: null }, LOG_LAYOUT); }

  getGridOptions() { return LOG_LAYOUT_API.cardGridOptions(this._layout || { variant: null }, LOG_LAYOUT); }

  // No address: the central HA Tools Email recipient is used unless one is set.
  static getStubConfig() {
    return {
      type: 'custom:ha-log-email',
      title: 'Log Email Summary'
    };
  }

  _browserCountsKey() {
    return typeof this._hass?.user?.id === 'string' ? 'ha-log-email-history:' + this._hass.user.id : null;
  }

  _readBrowserCounts(key) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key) || '[]');
      return Array.isArray(saved) ? saved.slice(0, 24).filter(row => row && typeof row.ts === 'string' &&
        Number.isFinite(Date.parse(row.ts)) && Date.parse(row.ts) <= Date.now() && ['errors', 'warnings', 'total'].every(k => Number.isSafeInteger(row[k]) && row[k] >= 0))
        .map(({ ts, errors, warnings, total }) => ({ ts, errors, warnings, total })) : [];
    } catch (_) { return []; }
  }

  _captureLogContext(hass) {
    return { admin: hass?.user?.is_admin === true, user: hass?.user?.id ?? hass?.user,
      connection: hass?.connection ?? null, online: !!hass && hass.connected !== false && hass.connection?.connected !== false };
  }

  _refreshAttemptHistory() {
    if (!this._dataContext) this._dataContext = this._captureLogContext(this._hass);
    return this._attemptHistory.refresh(this._hass);
  }
  _discardAttemptHistory() { this._attemptHistory.discard(); }

  // Identity uses exact structured values. Presentation excerpts never affect grouping.
  _exactLogValue(value) {
    if (value === undefined) return ['undefined'];
    if (value === null) return ['null'];
    if (Array.isArray(value)) return ['array', value.map(item => this._exactLogValue(item))];
    if (typeof value === 'object') return ['object', Object.keys(value).sort().map(key => [key, this._exactLogValue(value[key])])];
    return [typeof value, value];
  }

  _groupRetainedLogs(logs, now) {
    const groups = new Map();
    for (const raw of logs) {
      if (!raw || typeof raw !== 'object') continue;
      const parsedStamp = typeof raw.timestamp === 'number' && Number.isFinite(raw.timestamp) ? raw.timestamp * 1000 : NaN;
      const stamp = Number.isFinite(parsedStamp) && Number.isFinite(new Date(parsedStamp).getTime()) ? parsedStamp : null;
      if (stamp !== null && stamp > now) continue;
      const supplied = ['id', 'entry_id', 'key', 'hash'].find(key =>
        typeof raw[key] === 'string' || (typeof raw[key] === 'number' && Number.isFinite(raw[key])));
      const backendIdentity = supplied ? raw[supplied] : null;
      const identity = supplied ? JSON.stringify(['backend', supplied, backendIdentity]) :
        JSON.stringify(['exact', ...['level', 'name', 'source', 'message', 'exception'].map(key =>
          [Object.prototype.hasOwnProperty.call(raw, key), this._exactLogValue(raw[key])])]);
      const sourceKey = JSON.stringify([this._exactLogValue(raw.name), this._exactLogValue(raw.source)]);
      const source = [typeof raw.name === 'string' ? raw.name : '',
        Array.isArray(raw.source) ? raw.source.map(value => String(value)).join(':') : typeof raw.source === 'string' ? raw.source : ''].filter(Boolean).join(' · ') || 'unknown';
      const count = Number.isSafeInteger(raw.count) && raw.count >= 0 ? raw.count : null;
      const first = typeof raw.first_occurred === 'number' && Number.isFinite(raw.first_occurred) ? raw.first_occurred * 1000 : stamp;
      const firstStamp = stamp !== null && first <= stamp && Number.isFinite(new Date(first).getTime()) ? first : stamp;
      const existing = groups.get(identity);
      if (existing) {
        // A repeated stable backend row is the same HA aggregate, not another occurrence.
        existing.count = existing.count == null || count == null ? null : supplied ? Math.max(existing.count, count) : existing.count + count;
        if (!Number.isSafeInteger(existing.count)) existing.count = null;
        if (supplied && stamp !== null && (existing.stamp === null || stamp >= existing.stamp)) {
          existing.sourceKey = sourceKey;
          existing.domain = source;
          existing.level = typeof raw.level === 'string' ? raw.level : 'unknown';
          existing.message = _logDigestFullP2(raw);
        }
        if (firstStamp !== null) existing.firstStamp = existing.firstStamp === null ? firstStamp : Math.min(existing.firstStamp, firstStamp);
        if (stamp !== null) existing.stamp = existing.stamp === null ? stamp : Math.max(existing.stamp, stamp);
        existing.when = existing.stamp === null ? '' : new Date(existing.stamp).toISOString();
      } else {
        groups.set(identity, { identity, backendIdentity, sourceKey, domain: source, level: typeof raw.level === 'string' ? raw.level : 'unknown',
          message: _logDigestFullP2(raw),
          count, stamp, firstStamp, when: stamp === null ? '' : new Date(stamp).toISOString() });
      }
    }
    return [...groups.values()].sort((a, b) => (b.stamp ?? -Infinity) - (a.stamp ?? -Infinity) || a.identity.localeCompare(b.identity));
  }

  _logEntryCap() {
    const cap = Number(this._config.max_entries);
    return Number.isFinite(cap) && cap >= 1 ? Math.min(Math.floor(cap), 500) : 50;
  }

  _retainedModel(filters = this._logFilters, tab = this._activeTab) {
    const duration = { '24h': 86400000, '7d': 7 * 86400000, '30d': 30 * 86400000 };
    const period = Object.prototype.hasOwnProperty.call(duration, filters.period) ? filters.period : '24h';
    const now = Date.now(), cap = this._logEntryCap();
    if (!Array.isArray(this._retainedLogs)) {
      const data = this._logData;
      const canShow = !!data && !data.unavailable && period === '24h';
      const rows = canShow ? [...(Array.isArray(data.errors) ? data.errors : []).map(row => ({ ...row, level: row.level || 'ERROR' })),
        ...(Array.isArray(data.warnings) ? data.warnings : []).map(row => ({ ...row, level: row.level || 'WARNING' }))].map((row, index) => ({
          identity: 'sensor:' + index, sourceKey: JSON.stringify(String(row.domain || row.name || 'unknown')),
          domain: String(row.domain || row.name || 'unknown'), message: Array.isArray(row.message) ? row.message.join(' ') : String(row.message ?? ''),
          level: row.level, count: Number.isSafeInteger(row.count) && row.count >= 0 ? row.count : null, when: typeof row.when === 'string' && Number.isFinite(Date.parse(row.when)) && Date.parse(row.when) <= now ? row.when : ''
        })) : [];
      return this._filterLogModel(rows, filters, tab, { period, cap, partial: true, source: data && !data.unavailable ? 'sensor.ha_log_summary' : 'system_log/list / sensor.ha_log_summary (unavailable)',
        currentOnly: true, unavailable: !canShow, first: null, last: null });
    }
    const undated = this._retainedLogs.filter(row => row.stamp === null);
    const retained = this._retainedLogs.filter(row => row.stamp !== null && row.stamp <= now);
    const range = retained.flatMap(row => [row.firstStamp, row.stamp]).filter(stamp => Number.isFinite(stamp) && stamp <= now);
    const candidates = retained.filter(row => row.stamp >= now - duration[period]);
    return this._filterLogModel(candidates, filters, tab, { period, cap, partial: false, source: 'system_log/list', currentOnly: false,
      unavailable: false, undated, first: range.length ? Math.min(...range) : null, last: range.length ? Math.max(...range) : null });
  }

  _filterLogModel(candidates, filters, tab, metadata) {
    // Search full retained messages before the visible row cap; the query is
    // presentation-only and is never included in a server preview or send.
    const query = String(filters.search ?? '').trim().toLocaleLowerCase();
    const matches = row => (filters.severity === 'all' || row.level === filters.severity) &&
      (filters.source === 'all' || row.sourceKey === filters.source) &&
      (tab !== 'errors' || ['ERROR', 'CRITICAL'].includes(row.level)) && (tab !== 'warnings' || row.level === 'WARNING') &&
      (!query || [row.message, row.domain, row.level].some(value => String(value ?? '').toLocaleLowerCase().includes(query)));
    const filtered = candidates.filter(matches);
    const rows = filtered.slice(0, metadata.cap);
    const occurrences = rows.some(row => row.count == null) ? null : rows.reduce((sum, row) => sum + row.count, 0);
    const undated = (metadata.undated || []).filter(matches);
    return { ...metadata, undated, rows, unique: rows.length, occurrences: Number.isSafeInteger(occurrences) ? occurrences : null,
      filteredUnique: filtered.length, sources: [...new Map([...candidates, ...(metadata.undated || [])].map(row => [row.sourceKey, row.domain])).entries()],
      severities: [...new Set([...candidates, ...(metadata.undated || [])].map(row => row.level))].sort() };
  }

  _ensureInitialLogData() {
    // Small sizes read counters from entities; only without them does an administrator read system_log.
    if (this._isSmall() && logEntityValues(this._hass).counts) return;
    const context = this._captureLogContext(this._hass);
    if (this.isConnected && context.admin && context.online && !this._initialLogSettled && !this._logData && !this._logRead) this._fetchLogData();
  }

  async _fetchLogData() {
    // Context invalidation purges data, but cannot release an occupied raw WS read.
    if (this._logRead) return this._logRead.promise;
    const context = this._captureLogContext(this._hass);
    if (!context.admin || !context.online) return;
    const read = { promise: null };
    this._logRead = read;
    read.promise = this._readLogData().finally(() => {
      if (this._logRead !== read) return;
      this._logRead = null;
      // Resume only an unsettled first load; a current error/fallback is settled too.
      this._ensureInitialLogData();
    });
    return read.promise;
  }

  async _readLogData() {
    const hass = this._hass;
    if (hass?.user?.is_admin !== true || hass.connected === false || hass.connection?.connected === false) return;
    if (!this._dataContext) this._dataContext = this._captureLogContext(hass);
    const epoch = this._dataEpoch, readToken = ++this._logReadToken;
    const context = this._captureLogContext(hass), attached = this.isConnected;
    const current = () => epoch === this._dataEpoch && readToken === this._logReadToken && this.isConnected === attached &&
      Object.keys(context).every(key => context[key] === this._captureLogContext(this._hass)[key]);
    this._loading = true;
    this._render();
    try {
      const logs = await hass.callWS({ type: 'system_log/list' });
      if (!current()) return;
      if (!Array.isArray(logs)) throw new Error('invalid_log_response');
      const now = Date.now();
      this._retainedLogs = this._groupRetainedLogs(logs, now);
      // Preserve daily/weekly report buckets and the existing per-severity send cap.
      // UI filters do not change the prepared report periods or payload.
      const split = duration => {
        const rows = this._retainedLogs.filter(row => row.stamp >= now - duration && row.stamp <= now);
        return { errors: rows.filter(row => ['ERROR', 'CRITICAL'].includes(row.level)).slice(0, this._logEntryCap()),
          warnings: rows.filter(row => row.level === 'WARNING').slice(0, this._logEntryCap()), total: rows.length };
      };
      this._logData = { ...split(86400000), weekly: split(7 * 86400000), allLogs: logs.length, fetchedAt: new Date(now).toISOString() };
    } catch (_) {
      if (!current()) return;
      this._retainedLogs = null;
      this._logData = this._getLogFromSensor();
    }
    if (!current()) return;
    this._loading = false;
    this._initialLogSettled = true;
    this._lastFetch = Date.now();
    if (this._logData && this._logData.errors) {
      const snapshot = { ts: new Date().toISOString(), errors: this._logData.errors.length, warnings: this._logData.warnings.length, total: this._logData.total };
      this._logHistory.unshift(snapshot);
      this._logHistory = this._logHistory.slice(0, this._maxHistory);
      const key = this._browserCountsKey();
      if (key) try { sessionStorage.setItem(key, JSON.stringify(this._logHistory.map(({ ts, errors, warnings, total }) => ({ ts, errors, warnings, total })))); } catch (_) {}
    }
    this._render();
    // Preserve the existing explicitly enabled alerts setting.
    if (this._pollingEnabled && !this._pollingTimer && !this._isSmall()) this._startPolling();
  }

  // FUNC-2: Real-time error polling
  _startPolling() {
    if (!this._hass?.user?.is_admin) return;
    this._stopPolling();
    this._pollingEnabled = true;
    this._savePollingConfig();
    // Snapshot current errors as baseline
    if (this._logData?.errors) {
      this._lastErrorKeys = new Set(this._logData.errors.map(e => (Array.isArray(e.message) ? e.message.join(' ') : String(e.message || '')) + '|' + (e.name || '')));
      this._lastErrorCount = this._logData.errors.length;
    }
    this._pollingTimer = setInterval(() => this._pollForNewErrors(), this._pollingIntervalSec * 1000);
  }

  _stopPolling() {
    if (this._pollingTimer) {
      clearInterval(this._pollingTimer);
      this._pollingTimer = null;
    }
    this._pollingEnabled = false;
    this._savePollingConfig();
  }

  _savePollingConfig() {
    try {
      localStorage.setItem('ha-tools-log-polling', JSON.stringify({
        enabled: this._pollingEnabled,
        interval: this._pollingIntervalSec
      }));
    } catch(e) { console.debug('[ha-log-email] caught:', e); }
  }

  async _pollForNewErrors() {
    const hass = this._hass, context = this._captureLogContext(hass), epoch = this._dataEpoch;
    const current = () => this.isConnected && epoch === this._dataEpoch &&
      Object.keys(context).every(key => context[key] === this._captureLogContext(this._hass)[key]);
    if (!this.isConnected || !context.admin || !context.online) return;
    try {
      const logs = await hass.callWS({ type: 'system_log/list' });
      if (!current()) return;
      if (!Array.isArray(logs)) return;
      const now = Date.now();
      const h1 = 60 * 60 * 1000;
      const recentErrors = logs
        .filter(e => (e.level === 'ERROR' || e.level === 'CRITICAL') && e.timestamp && (now - e.timestamp * 1000) < h1);
      const newErrors = recentErrors.filter(e => {
        const key = (Array.isArray(e.message) ? e.message.join(' ') : String(e.message || '')) + '|' + (e.name || '');
        return !this._lastErrorKeys.has(key);
      });
      if (newErrors.length > 0) {
        // Update baseline
        this._lastErrorKeys = new Set(recentErrors.map(e => (Array.isArray(e.message) ? e.message.join(' ') : String(e.message || '')) + '|' + (e.name || '')));
        this._lastErrorCount = recentErrors.length;
        // One HA persistent notification per event: a stable id replaces instead of duplicating.
        const notificationId = logNotificationId(newErrors);
        if (!logNotifiedIds.has(notificationId)) {
          logNotifiedIds.add(notificationId);
          if (logNotifiedIds.size > 200) logNotifiedIds.delete(logNotifiedIds.values().next().value);
          try {
            await hass.callService('persistent_notification', 'create', {
              title: this._t.newErrorsNotif(newErrors.length),
              message: newErrors.slice(0, 3).map(e => `**${e.name || 'unknown'}**: ${(Array.isArray(e.message) ? e.message[0] : String(e.message || '')).substring(0, 150)}`).join('\n\n'),
              notification_id: notificationId
            });
          } catch(notifErr) {
            console.warn('[ha-log-email] Could not create notification:', notifErr);
          }
        }
        if (!current()) return;
        // Also refresh the log data display
        this._fetchLogData();
      }
      this._lastPollTime = Date.now();
    } catch(e) {
      console.warn('[ha-log-email] Polling error:', e);
    }
  }

    _getLogFromSensor() {
    if (!this._hass) return null;
    const sensor = this._hass.states['sensor.ha_log_summary'];
    if (!sensor || sensor.state === 'unavailable' || sensor.state === 'unknown') return {
      unavailable: true,
      note: 'Sensor sensor.ha_log_summary not found. Install log_email.yaml package.',
      fetchedAt: new Date().toISOString()
    };
    const attrs = sensor.attributes || {};
    if (!Array.isArray(attrs.errors) && !Array.isArray(attrs.warnings)) return {
      unavailable: true,
      note: 'Sensor sensor.ha_log_summary has no readable log records.',
      fetchedAt: new Date().toISOString()
    };
    return {
      errors: Array.isArray(attrs.errors) ? attrs.errors : [],
      warnings: Array.isArray(attrs.warnings) ? attrs.warnings : [],
      total: Number.isSafeInteger(attrs.total) && attrs.total >= 0 ? attrs.total : (Array.isArray(attrs.errors) ? attrs.errors.length : 0) + (Array.isArray(attrs.warnings) ? attrs.warnings.length : 0),
      lastUpdated: sensor.last_updated,
      fetchedAt: new Date().toISOString()
    };
  }

  // ── HA Tools Email (built-in SMTP) ────────────────────────────────
  _hasHaToolsEmail() {
    return !!this._hass?.services?.ha_tools_email?.send;
  }

  // UI context may expire before the raw service promise settles. Keep the
  // shared request lock until settlement, even after discarding its UI result.
  _invalidateEmailResults() {
    this._emailEpoch++;
    this._mailPreview?.clearPreview();
    this._legacyStatus = null;
    this._sendStatus = null;
    this._smtpStatus = null;
    this._smtpTesting = false;
    this._clearActionFocus();
  }

  _unbindEmailContext() {
    for (const [target, event, listener] of this._emailListeners || []) target?.removeEventListener?.(event, listener);
    this._emailListeners = null;
  }

  _bindEmailContext() {
    const connection = this._hass?.connection;
    if (this._emailListeners && this._emailConnection === connection) return;
    this._unbindEmailContext();
    if (this._emailConnection !== connection) this._emailConnectionOffline = false;
    this._emailConnection = connection;
    this._emailBrowserOffline = navigator.onLine === false;
    const listen = (target, event, offline, key) => {
      const listener = () => {
        this[key] = offline;
        this._invalidateEmailResults();
        if (this.isConnected) this._render();
      };
      target?.addEventListener?.(event, listener);
      return [target, event, listener];
    };
    const win = this.ownerDocument.defaultView;
    this._emailListeners = [listen(win, 'offline', true, '_emailBrowserOffline'),
      listen(win, 'online', false, '_emailBrowserOffline'),
      listen(connection, 'disconnected', true, '_emailConnectionOffline'),
      listen(connection, 'ready', false, '_emailConnectionOffline')];
  }

  _emailAllowed() {
    const context = this._captureLogContext(this._hass);
    return context.admin && context.online && navigator.onLine !== false &&
      !this._emailBrowserOffline && !this._emailConnectionOffline;
  }

  _beginEmailRequest(kind, period) {
    this._bindEmailContext();
    this._rememberActionFocus(kind === 'smtp' ? 'btn-smtp-test' : 'btn-send-' + period);
    const request = { kind, period, epoch: this._emailEpoch, attached: this.isConnected, context: this._captureLogContext(this._hass) };
    this._emailRequest = request;
    this[kind === 'smtp' ? '_smtpStatus' : '_sendStatus'] = { status: 'not_checked', reason: 'sending', period };
    this._smtpTesting = kind === 'smtp';
    this._render();
    return request;
  }

  _finishEmailRequest(request, reason) {
    const context = this._captureLogContext(this._hass);
    const current = request.epoch === this._emailEpoch && this._emailAllowed() &&
      Object.keys(context).every(key => context[key] === request.context[key]);
    this._emailRequest = null;
    this._smtpTesting = false;
    if (!current) this._invalidateEmailResults();
    if (current) this[request.kind === 'smtp' ? '_smtpStatus' : '_sendStatus'] = {
      status: ['prepare_failed', 'mail_upgrade_required'].includes(reason) ? 'error' : reason === 'accepted_by_smtp' ? 'success' : 'unconfirmed', reason, period: request.period
    };
    if (this.isConnected || (!request.attached && current)) this._render();
  }

  _renderEmailResult(result) {
    if (!result) return '';
    const tr = (pl, en) => this._lang === 'pl' ? pl : en;
    const messages = {
      mail_upgrade_required: tr('Wymagana integracja HA Tools Email 2.3.0+. Zaktualizuj ją i ponów świadomie.', 'HA Tools Email 2.3.0+ is required. Update it and retry explicitly.'),
      accepted_by_smtp: tr('Serwer pocztowy przyjął raport. Dostarczenie do skrzynki niepotwierdzone.', 'The mail server accepted the report. Inbox delivery remains unconfirmed.'),
      sending: tr('Żądanie wysyłki trwa. Dostarczenie niepotwierdzone.', 'Send request in progress. Delivery unconfirmed.'),
      completed: tr('Żądanie zakończone. Dostarczenie niepotwierdzone.', 'Request completed. Delivery unconfirmed.'),
      transport_unknown: tr('Nie udało się potwierdzić wyniku żądania. Dostarczenie niepotwierdzone. Sprawdź historię prób przed ponowną wysyłką.', 'The request outcome could not be confirmed. Delivery unconfirmed. Check attempt history before sending again.'),
      prepare_failed: tr('Nie udało się przygotować żądania wysyłki.', 'The send request could not be prepared.'),
      integration_missing: tr('Integracja HA Tools Email lub wymagana usługa jest niedostępna. Sprawdź konfigurację integracji.', 'The HA Tools Email integration or required service is unavailable. Check the integration configuration.'),
      no_data: tr('Dane dziennika są niedostępne. Odśwież dziennik systemowy.', 'Log data is unavailable. Refresh the system log.'),
      no_weekly_data: tr('Dane tygodniowe dziennika są niedostępne. Odśwież dziennik systemowy.', 'Weekly log data is unavailable. Refresh the system log.')
    };
    const ui = createUiV3({ language: this._lang });
    const state = ui.status(result.status).code;
    return `<div class="send-status" data-email-result="${state}" role="status" aria-live="polite">${ui.statusHtml(state)} <span>${_esc(messages[result.reason] || '')}</span></div>`;
  }

  async _sendViaHaToolsEmail(to, subject, body, html) {
    const data = { subject, body };
    if (html) data.html = html;
    if (to) data.to = to;
    await this._hass.callService('ha_tools_email', 'send', data, undefined, false);
  }

  async _testSmtp() {
    if (!this._emailAllowed() || this._emailRequest) return;
    if (!this._hasHaToolsEmail() || !this._hass.services.ha_tools_email.test) {
      this._smtpStatus = { status: 'error', reason: 'integration_missing' };
      this._render();
      return;
    }
    const request = this._beginEmailRequest('smtp');
    let reason = 'completed';
    try {
      await this._hass.callService('ha_tools_email', 'test', {}, undefined, false);
    } catch (_) {
      reason = 'transport_unknown';
    }
    this._finishEmailRequest(request, reason);
  }

  _renderSmtpSection() {
    if (this._hasHaToolsEmail()) {
      const statusBadge = this._renderEmailResult(this._smtpStatus);
      return '<div class="smtp-section">' +
        '<div class="smtp-header">' +
          '<span class="smtp-icon">\u2709\uFE0F</span>' +
          '<div>' +
            '<div class="smtp-title">' + (this._lang === 'pl' ? 'HA Tools Email dostępne' : 'HA Tools Email available') + '</div>' +
            '<div class="smtp-sub">' + (this._lang === 'pl' ? 'Zmie\u0144 w <b><a href="/config/integrations/integration/ha_tools_email">Ustawienia \u2192 Urz\u0105dzenia i us\u0142ugi \u2192 HA Tools Email \u2192 Konfiguruj</a></b>' : 'Change in <b><a href="/config/integrations/integration/ha_tools_email">Settings \u2192 Devices &amp; services \u2192 HA Tools Email \u2192 Configure</a></b>') + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="smtp-actions">' +
          '<button class="send-btn" id="btn-smtp-test" aria-label="' + (this._lang === 'pl' ? 'Wyślij email testowy' : 'Send test email') + '" style="width:auto;padding:8px 16px" ' + (this._emailRequest || !this._emailAllowed() ? 'disabled' : '') + '>' +
            (this._smtpTesting ? (this._lang === 'pl' ? '\u23F3 Wysyłam...' : '\u23F3 Sending...') : (this._lang === 'pl' ? '\u{1F4E8} Wyślij test' : '\u{1F4E8} Send test')) +
          '</button>' +
          statusBadge +
        '</div>' +
      '</div>';
    }
    return this._renderEmailResult(this._smtpStatus) + '<div class="smtp-section smtp-missing">' +
      '<div class="smtp-header">' +
        '<span class="smtp-icon">\u26A0\uFE0F</span>' +
        '<div class="smtp-info">' +
          '<div class="smtp-title">' + (this._lang === 'pl' ? 'Integracja HA Tools Email nie jest zainstalowana.' : 'The HA Tools Email integration is not installed.') + '</div>' +
          '<div class="smtp-sub">' + (this._lang === 'pl' ? 'Zainstaluj ją z <a href="/hacs">HACS</a>, dodaj w <a href="/config/integrations">Urządzenia i usługi</a>, następnie ustaw SMTP w Konfiguruj.' : 'Install it from <a href="/hacs">HACS</a>, add it in <a href="/config/integrations">Devices &amp; services</a>, then set up SMTP in Configure.') + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }
  _mailSelection(cadence = this._mailCadence) {
    const cap = Number(this._config.max_entries);
    return { cadence, period_mode: this._mailPeriodMode,
      max_entries: Number.isInteger(cap) && cap > 0 ? Math.min(cap, 1000) : 50 };
  }

  async _sendEmailNow(period) {
    if (!this._emailAllowed() || this._emailRequest || !['daily', 'weekly', 'monthly'].includes(period)) return;
    const source = this._hass, selection = this._mailSelection(period);
    const request = this._beginEmailRequest('send', period);
    let reason = 'completed', dispatched = false;
    const current = () => request.epoch === this._emailEpoch && this._emailAllowed() &&
      Object.keys(request.context).every(key => request.context[key] === this._captureLogContext(this._hass)[key]);
    try {
      // Bound the readonly capability check; the raw send promise keeps the write lock until settlement.
      let timer;
      const manifest = await Promise.race([
        Promise.resolve().then(() => source.callWS({ type: 'manifest/get', integration: 'ha_tools_email' })),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Manifest timeout')), 8000); })
      ]).finally(() => clearTimeout(timer));
      if (!current()) { this._finishEmailRequest(request, 'prepare_failed'); return; }
      const version = manifest?.version;
      const parts = typeof version === 'string' && /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version) ? version.split('.').map(Number) : [];
      if (manifest?.domain !== 'ha_tools_email' || parts.length !== 3 || !parts.every(Number.isSafeInteger) || parts.join('.') !== version ||
        !(parts[0] > 2 || parts[0] === 2 && parts[1] >= 3)) {
        reason = 'mail_upgrade_required';
      } else {
        const raw = this._config.email_recipient || this._centralRecipient || '';
        const recipients = Array.isArray(raw) ? [...raw] : String(raw).split(/[,;]+/).map(value => value.trim()).filter(Boolean);
        if (recipients.length > 128 || recipients.some(value => typeof value !== 'string' || !value.trim() || value.length > 255 || /[\r\n]/.test(value))) throw new Error('Invalid recipients');
        dispatched = true;
        const result = await source.callWS({ type: 'ha_tools_email/send_now', kind: 'log_digest', ...selection, recipients });
        if (result?.ok === true && result.status === 'accepted_by_smtp' && typeof result.attempt_id === 'string' && result.attempt_id)
          reason = 'accepted_by_smtp';
      }
    } catch (_) { reason = dispatched ? 'transport_unknown' : 'prepare_failed'; }
    this._finishEmailRequest(request, reason);
  }

  _formatUi() { return createFormatUi.forHass(this._hass); }

  _nextFireMarkup(row) {
    const pl = this._lang === 'pl', format = this._formatUi();
    if (!row.enabled) return pl ? 'Wyłączony — brak następnego terminu' : 'Disabled — no next fire';
    const label = format.pointLabel(row.next_fire), stamp = Date.parse(row.next_fire);
    if (!label || !Number.isFinite(stamp)) return pl ? 'Brak danych' : 'No data';
    const seconds = (stamp - Date.now()) / 1000;
    const [unit, size] = Math.abs(seconds) >= 86400 ? ['day', 86400] : Math.abs(seconds) >= 3600 ? ['hour', 3600] : Math.abs(seconds) >= 60 ? ['minute', 60] : ['second', 1];
    let relative = '';
    try { relative = new Intl.RelativeTimeFormat(this._hass?.locale?.language || this._hass?.language || navigator.language || 'en', { numeric: 'always' }).format(Math.round(seconds / size), unit); } catch (_) {}
    return `${_esc(label)}${relative ? ' · ' + _esc(relative) : ''} · ${_esc(format.timeZone)}`;
  }

  _renderMailFrame(preview, id) {
    if (!preview || typeof preview.html !== 'string') return '';
    const pl = this._lang === 'pl', format = this._formatUi();
    const date = value => format.pointLabel(value) || (pl ? 'Czas niedostępny' : 'Time unavailable');
    const source = preview.source?.name === 'system_log' ? (pl ? 'Zachowane wpisy dziennika HA' : 'Retained HA log entries') : (pl ? 'Statystyki energii Recorder' : 'Recorder energy statistics');
    return `<section class="schedule-preview"><h4>${_esc(preview.subject)}</h4>
      ${createUiV3({ language: this._lang }).sourceSummary([
        source, (pl ? 'Zakres: ' : 'Range: ') + date(preview.period.from) + ' — ' + date(preview.period.to),
        preview.source?.complete === false ? (pl ? 'Pokrycie: częściowe dane' : 'Coverage: partial data') : (pl ? 'Pokrycie: kompletność nieustalona' : 'Coverage: completeness unknown')
      ], _esc)}
      <details data-log-disclosure-key="mail-${_esc(id)}"><summary>${pl ? 'Źródło, zakres i znaczniki czasu' : 'Source, range and timestamps'}</summary>
      <dl><dt>${pl ? 'Od (włącznie)' : 'From (inclusive)'}</dt><dd>${_esc(date(preview.period.from))}</dd>
      <dt>${pl ? 'Do (wyłącznie)' : 'To (exclusive)'}</dt><dd>${_esc(date(preview.period.to))}</dd>
      <dt>${pl ? 'Wygenerowano' : 'Generated'}</dt><dd>${_esc(date(preview.generated_at))}</dd>
      <dt>${pl ? 'Źródło' : 'Source'}</dt><dd>${_esc(source)}</dd></dl>
      <p>${pl ? 'Strefa czasu widoku' : 'Display timezone'}: ${_esc(format.timeZone)} · ${pl ? 'Strefa kalendarza serwera' : 'Server calendar timezone'}: ${_esc(preview.effective_timezone || '—')}</p>
      <p>${_esc(preview.period.from)} / ${_esc(preview.period.to)} · ${_esc(preview.generated_at)}</p></details>
      <iframe id="${id}" title="${_esc(this._t.emailPreview)}" sandbox="" referrerpolicy="no-referrer" style="width:100%;height:600px;border:1px solid var(--divider-color,#ddd);background:white"></iframe></section>`;
  }

  _bindMailFrame(id, preview) {
    const frame = this.shadowRoot.getElementById(id);
    if (!frame || typeof preview?.html !== 'string') return;
    // No allow-same-origin/scripts/navigation permissions. CSP precedes all backend content.
    frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src 'none'; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'">` + preview.html;
  }

  _renderMailControls(showCadence = true) {
    const pl = this._lang === 'pl';
    const i = Math.max(0, ['daily', 'weekly', 'monthly'].indexOf(this._mailCadence));
    const rolling = showCadence ? (pl ? ['Ostatnie 24 godziny', 'Ostatnie 7 dni', 'Ostatnie 30 dni'] : ['Last 24 hours', 'Last 7 days', 'Last 30 days'])[i] : (pl ? 'Ostatni okres' : 'Rolling period');
    const calendar = showCadence ? (pl ? ['Poprzedni pełny dzień', 'Poprzedni pełny tydzień', 'Poprzedni pełny miesiąc'] : ['Previous completed day', 'Previous completed ISO week', 'Previous completed month'])[i] : (pl ? 'Pełny okres kalendarzowy' : 'Completed calendar period');
    const field = 'display:grid;gap:4px;min-width:0', select = 'width:100%;min-width:0;min-height:44px';
    return `<div class="mail-controls" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:12px">${showCadence ? `<label style="${field}">${pl ? 'Częstotliwość' : 'Cadence'} <select style="${select}" id="mail-cadence">${['daily', 'weekly', 'monthly'].map((value, i) => `<option value="${value}" ${this._mailCadence === value ? 'selected' : ''}>${(pl ? ['Dzienny', 'Tygodniowy', 'Miesięczny'] : ['Daily', 'Weekly', 'Monthly'])[i]}</option>`).join('')}</select></label>` : ''}
      <label style="${field}">${pl ? 'Okres' : 'Period'} <select style="${select}" id="mail-period-mode"><option value="rolling" ${this._mailPeriodMode === 'rolling' ? 'selected' : ''}>${rolling}</option><option value="calendar" ${this._mailPeriodMode === 'calendar' ? 'selected' : ''}>${calendar}</option></select></label></div>`;
  }

    _getScheduleState(entityId) {
    if (!this._hass || !this._hass.states[entityId]) return 'unknown';
    return this._hass.states[entityId].state;
  }

  async _toggleAutomation(entityId) {
    if (!this._emailAllowed() || this._legacyRequest || this._serverSchedules.model().writing) return;
    const cadence = ['daily', 'weekly'].find(value => entityId === 'automation.ha_tools_log_email_' + value);
    const state = this._getScheduleState(entityId);
    if (!cadence || !['on', 'off'].includes(state)) return;
    this._bindEmailContext();
    this._rememberActionFocus('btn-' + cadence + '-toggle', 'legacy');
    const request = { entityId, desired: state === 'on' ? 'off' : 'on', epoch: this._emailEpoch,
      attached: this.isConnected, context: this._captureLogContext(this._hass) };
    const hass = this._hass;
    // The raw lock survives discarded UI context until this exact promise settles.
    this._legacyRequest = request;
    this._legacyStatus = { entityId, desired: request.desired, status: 'not_checked', reason: 'pending' };
    this._render();
    let reason = 'state_unconfirmed';
    try {
      await hass.callService('automation', request.desired === 'on' ? 'turn_on' : 'turn_off',
        { entity_id: entityId }, undefined, false);
      if (this._getScheduleState(entityId) === request.desired) reason = 'state_confirmed';
    } catch (_) {
      reason = 'transport_unknown';
    }
    const context = this._captureLogContext(this._hass);
    const current = request.epoch === this._emailEpoch && this._emailAllowed() &&
      Object.keys(context).every(key => context[key] === request.context[key]);
    this._legacyRequest = null;
    this._legacyStatus = current ? { entityId, desired: request.desired,
      status: reason === 'state_confirmed' ? 'success' : 'unconfirmed', reason } : null;
    if (this.isConnected || (!request.attached && current)) this._render();
  }

  _renderLegacyResult(entityId) {
    const result = this._legacyStatus;
    if (!result || result.entityId !== entityId) return '';
    const tr = (pl, en) => this._lang === 'pl' ? pl : en;
    const action = result.desired === 'on' ? tr('Żądanie włączenia.', 'Enable requested.') : tr('Żądanie wyłączenia.', 'Disable requested.');
    const messages = {
      pending: tr('Żądanie trwa. Zmiana stanu niepotwierdzona.', 'Request in progress. State change unconfirmed.'),
      state_confirmed: tr('Bieżący stan encji HA potwierdza żądany stan.', 'The current HA entity state confirms the requested state.'),
      state_unconfirmed: tr('Żądanie zakończone. Bieżący stan encji HA nie potwierdza żądanej zmiany.', 'Request completed. The current HA entity state does not confirm the requested change.'),
      transport_unknown: tr('Nie udało się potwierdzić wyniku żądania. Zmiana stanu niepotwierdzona. Sprawdź encję w HA przed ponowną próbą.', 'The request outcome could not be confirmed. State change unconfirmed. Check the entity in HA before trying again.')
    };
    const ui = createUiV3({ language: this._lang });
    const state = ui.status(result.status).code;
    return `<p class="legacy-result" data-legacy-result="${state}" role="status" aria-live="polite">${ui.statusHtml(state)} <span>${_esc(action)} ${_esc(messages[result.reason] || '')}</span></p>`;
  }

  _renderServerSchedules() {
    const m = this._serverSchedules.model(), pl = this._lang === 'pl';
    const tr = (polish, english) => pl ? polish : english;
    const statusUi = createUiV3({ language: this._lang });
    const state = status => `<p class="schedule-result" data-state="${status.state}" role="status" aria-live="polite">${statusUi.statusHtml(status.state)}</p>`;
    const reason = { initial: tr('Nie odczytano harmonogramów.', 'Schedules have not been read.'),
      loading: tr('Odczytywanie…', 'Reading…'), loaded: tr('Dane odczytane z serwera.', 'Data read from the server.'),
      saved: tr('Zapis potwierdzony osobnym odczytem identycznego rekordu.', 'Save confirmed by a separate read of the exact expected row.'),
      saving: tr('Zapisywanie…', 'Saving…'), unavailable: tr('Harmonogramy serwerowe niedostępne. Wymagana integracja HA Tools Email 2.2.0+. Odśwież po jej aktualizacji.', 'Server schedules unavailable. HA Tools Email 2.2.0+ is required. Refresh after updating.'),
      read_timeout: tr('Odczyt przekroczył limit czasu. Odśwież świadomie.', 'Read timed out. Refresh explicitly.'),
      read_failed: tr('Nie udało się odczytać danych. Odśwież świadomie.', 'Data could not be read. Refresh explicitly.'),
      readback_mismatch: tr('Odczyt nie potwierdził zapisanego rekordu. Nie zapisuj ponownie; odśwież, aby sprawdzić.', 'Readback did not confirm the expected row. Do not repeat the save; refresh to check.'),
      write_unknown: tr('Wynik zapisu nieznany. Serwer mógł go wykonać. Nie ponawiaj zapisu; odśwież, aby sprawdzić.', 'Save outcome unknown. The server may have applied it. Do not repeat the write; refresh to check.'),
      save_rejected: tr('Serwer odrzucił zapis. Sprawdź pola oraz dostępność integracji.', 'The server rejected the save. Check the fields and integration availability.'),
      invalid_fields: tr('Sprawdź częstotliwość, godzinę i dzień.', 'Check cadence, time and day.'),
      invalid_timezone: tr('Podaj poprawną strefę IANA, np. Europe/Warsaw.', 'Enter a valid IANA timezone, such as Europe/Warsaw.'),
      cannot_clear_timezone: tr('Zapis scala pola. Istniejącej jawnej strefy nie można usunąć pustym polem; podaj strefę IANA.', 'Save merges fields. An existing explicit timezone cannot be cleared with a blank field; enter an IANA timezone.'),
      id_unavailable: tr('Nie można utworzyć bezpiecznego ID w tej przeglądarce.', 'A safe ID cannot be created in this browser.') };
    const cadence = value => ({ daily: tr('Codziennie', 'Daily'), weekly: tr('Co tydzień', 'Weekly'), monthly: tr('Co miesiąc', 'Monthly') })[value] || value;
    const days = pl ? ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota', 'Niedziela'] :
      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const busy = m.reading || m.writing || m.locked;
    const editable = !busy && ['success', 'no_data', 'error'].includes(m.status.state);
    const logRows = m.rows.filter(row => row.kind === 'log_digest');
    const d = m.draft;
    const select = (id, label, options, selected) => `<label for="${id}">${label}<select id="${id}" ${busy ? 'disabled' : ''}>${options.map(([value, label]) => `<option value="${_esc(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${_esc(label)}</option>`).join('')}</select></label>`;
    const editor = d ? `<fieldset class="schedule-editor"><legend>${tr('Edycja harmonogramu', 'Edit schedule')}</legend>
      <p>ID: <code>${_esc(d.id)}</code></p><div class="server-schedule-fields">
      ${select('schedule-cadence', tr('Częstotliwość', 'Cadence'), ['daily', 'weekly', 'monthly'].map(v => [v, cadence(v)]), d.cadence)}
      <label for="schedule-time">${tr('Godzina lokalna (HH:MM)', 'Local wall time (HH:MM)')}<input id="schedule-time" type="time" value="${_esc(d.time)}" required ${busy ? 'disabled' : ''}></label>
      <label for="schedule-timezone">${tr('Strefa IANA (puste: strefa HA)', 'IANA timezone (blank: HA timezone)')}<input id="schedule-timezone" type="text" maxlength="128" value="${_esc(d.timezone)}" placeholder="Europe/Warsaw" ${busy ? 'disabled' : ''}></label>
      ${d.cadence === 'weekly' ? select('schedule-weekday', tr('Dzień tygodnia', 'Weekday'), days.map((v, i) => [i, v]), d.weekday) : ''}
      ${d.cadence === 'monthly' ? `<label for="schedule-month-day">${tr('Dzień miesiąca (1–31)', 'Day of month (1–31)')}<input id="schedule-month-day" type="number" min="1" max="31" step="1" value="${_esc(d.month_day)}" ${busy ? 'disabled' : ''}></label>` : ''}
      <label class="schedule-checkbox" for="schedule-enabled"><input id="schedule-enabled" type="checkbox" ${d.enabled ? 'checked' : ''} ${busy ? 'disabled' : ''}>${tr('Włączony', 'Enabled')}</label>
      </div><p>${tr('Zapis włączonego harmonogramu uruchamia przyszłe wysyłki serwerowe. Nowy harmonogram jest domyślnie wyłączony.', 'Saving an enabled schedule activates future server deliveries. A new schedule is disabled by default.')}</p>
      <p>${tr('Odbiorcy i inne zapisane ustawienia zostają na serwerze; brak odbiorców używa konfiguracji centralnej.', 'Recipients and other stored settings remain on the server; no recipients uses the central configuration.')}</p>
      <div class="server-schedule-actions"><button type="button" id="schedule-save" ${editable ? '' : 'disabled'}>${tr('Zapisz', 'Save')}</button>
      <button type="button" id="schedule-cancel">${tr('Anuluj edycję', 'Cancel edits')}</button>
      <button type="button" id="schedule-preview" ${m.previewing || m.writing ? 'disabled' : ''}>${tr('Podgląd okresu z serwera (tylko odczyt)', 'Preview server period (readonly)')}</button></div></fieldset>` : '';
    const p = m.preview;
    const preview = p?.html !== undefined ? this._renderMailFrame(p, 'schedule-mail-frame') : p ? `<section class="schedule-preview"><h4>${tr('Podgląd serwerowy', 'Server preview')} — ${_esc(cadence(p.cadence))}</h4>${state(m.previewStatus)}
      ${createUiV3({ language: this._lang }).sourceSummary([
        p.source.name, (pl ? 'Zakres: ' : 'Range: ') + (this._formatUi().pointLabel(p.period.from) || p.period.from) + ' — ' + (this._formatUi().pointLabel(p.period.to) || p.period.to),
        p.source.coverage && p.source.complete ? (pl ? 'Pokrycie: pełny okres' : 'Coverage: complete period') : p.source.complete === false ? (pl ? 'Pokrycie: częściowe dane' : 'Coverage: partial data') : (pl ? 'Pokrycie: kompletność nieustalona' : 'Coverage: completeness unknown')
      ], _esc)}
      ${p.unique_problems == null || p.total == null || p.source.retained_entries == null ? `<p role="status">${tr('Brak danych dla części liczników zachowanych wpisów; nie oznacza to zera.', 'No data for some retained-entry counts; this does not mean zero.')}</p>` : ''}
      <details data-log-disclosure-key="summary-preview"><summary>${tr('Źródło, zakres i ograniczenia', 'Source, range and limitations')}</summary>
      <p>${tr('Poprzedni zakończony okres kalendarzowy; do nie obejmuje końca przedziału.', 'Previous completed calendar period; the end is exclusive.')}</p>
      <dl><dt>${tr('Od / do', 'From / to')}</dt><dd>${_esc(this._formatUi().pointLabel(p.period.from) || p.period.from)} / ${_esc(this._formatUi().pointLabel(p.period.to) || p.period.to)}</dd>
      <dt>${tr('Efektywna strefa', 'Effective timezone')}</dt><dd>${_esc(p.effective_timezone)}</dd>
      <dt>${tr('Źródło / metoda zliczania', 'Source / count semantics')}</dt><dd>${_esc(p.source.name)} / ${tr('zachowane agregaty Home Assistant', 'retained Home Assistant aggregates')}</dd>
      <dt>${tr('Zachowane wpisy / różne problemy / wystąpienia (HA)', 'Retained entries / unique problems / occurrences (HA)')}</dt><dd>${_esc(p.source.retained_entries)} / ${_esc(p.unique_problems ?? tr('Brak danych', 'No data'))} / ${_esc(p.total ?? tr('Brak danych', 'No data'))}</dd></dl>
      <p>${_esc(p.period.from)} / ${_esc(p.period.to)}</p>
      <p>${p.source.coverage ? tr('Liczby dotyczą zapisanych godzinowych agregatów. Pokrycie dotyczy obserwacji okresu; podgląd nie wysyła emaila.', 'Counts describe stored hourly aggregates. Coverage describes observation of the period; preview does not send email.') : tr('Zachowane agregaty ostatniej obserwacji, nie pełna historia zdarzeń. Liczniki mogą obejmować całe życie wpisu; brakujące znaczniki czasu ograniczają kompletność. Nie wysyła emaila i nie zapisuje historii ani digestu.', 'Retained last-observed aggregates, not full event history. Counts may cover the lifetime of an entry; missing timestamps limit completeness. This does not send email or write history or a digest.')}</p></details></section>` :
      m.previewStatus.reason !== 'initial' ? `<section class="schedule-preview">${state(m.previewStatus)}<p>${_esc(reason[m.previewStatus.reason] || reason.read_failed)}</p></section>` : '';
    const legacy = ['daily', 'weekly'].map(c => {
      const id = 'automation.ha_tools_log_email_' + c, entity = this._hass?.states?.[id], value = entity?.state;
      const known = value === 'on' || value === 'off';
      return `<article class="schedule-card"><strong>${_esc(cadence(c))}</strong><p><code>${id}</code></p>
        <p>${known ? (value === 'on' ? tr('Włączona', 'Enabled') : tr('Wyłączona', 'Disabled')) : tr('Nieznany stan', 'Unknown state')}</p>
        ${value === 'on' ? `<p class="schedule-legacy-warning">⚠ ${tr('Skonfigurowana starsza automatyzacja może wysyłać ten sam raport. Możliwe duplikaty po włączeniu obu torów. Sprawdź powyższe ID w HA.', 'A configured legacy automation may send the same report. Duplicate reports are possible if both paths are enabled. Inspect this ID in HA.')}</p>` :
          !entity ? `<p>${tr('Brak encji w odczycie; nie potwierdza to braku automatyzacji.', 'Entity absent from the read; this does not confirm that no automation exists.')}</p>` : ''}
        ${known ? `<button type="button" class="toggle-btn" id="btn-${c}-toggle" ${m.writing || this._legacyRequest || !this._emailAllowed() ? 'disabled' : ''}>${value === 'on' ? tr('Wyłącz starszą automatyzację', 'Disable legacy automation') : tr('Włącz starszą automatyzację', 'Enable legacy automation')}</button>` : ''}${this._renderLegacyResult(id)}</article>`;
    }).join('');
    return `<section class="server-schedules"><h3>${tr('Harmonogramy serwerowe dziennika', 'Server log schedules')} (${logRows.length})</h3>
      ${state(m.status)}<p>${_esc(reason[m.status.reason] || reason.read_failed)}</p>
      <div class="server-schedule-actions"><button type="button" id="schedule-refresh" ${m.reading || m.writing ? 'disabled' : ''}>${tr('Odśwież harmonogramy', 'Refresh schedules')}</button>
      <button type="button" id="schedule-new" ${!busy && ['success', 'no_data'].includes(m.status.state) ? '' : 'disabled'}>${tr('Nowy harmonogram', 'New schedule')}</button></div>
      <p>${tr('Godzina dotyczy strefy IANA. Brak zapisanej strefy podąża za strefą Home Assistant. Luka DST: nieistniejąca godzina przesuwa się do przodu o zmianę offsetu. Powtórzona godzina: pierwszy (wcześniejszy) termin, jeden raz. Dzień 29–31 w krótszym miesiącu: ostatni dzień.', 'Wall time uses an IANA timezone. A missing stored timezone follows Home Assistant. DST gap: nonexistent wall time shifts forward by the offset change. Repeated time: the first (earlier) occurrence, once. Day 29–31 in a shorter month: the last day.')}</p>
      <div class="server-schedule-list">${logRows.map((row, i) => `<article class="schedule-card"><h4>${_esc(cadence(row.cadence))} — ${_esc(row.time)}</h4>
        <p>ID: <code>${_esc(row.id)}</code></p><p>${row.enabled ? tr('Włączony', 'Enabled') : tr('Wyłączony', 'Disabled')}</p>
        <p>${tr('Strefa', 'Timezone')}: ${_esc(row.timezone || tr('Podąża za HA', 'Follows HA'))}; ${tr('efektywna', 'effective')}: ${_esc(row.effective_timezone || tr('Brak danych', 'No data'))}</p>
        ${row.cadence === 'weekly' ? `<p>${tr('Dzień tygodnia', 'Weekday')}: ${_esc(days[row.weekday ?? 0])}</p>` : ''}
        ${row.cadence === 'monthly' ? `<p>${tr('Dzień miesiąca', 'Day of month')}: ${_esc(row.month_day ?? 1)}</p>` : ''}
        <p>${tr('Następny termin z serwera', 'Next fire from server')}: ${(markup => `<span data-schedule-next-fire="${i}" data-markup="${_esc(markup)}">${markup}</span>`)(this._nextFireMarkup(row))}</p>
        <details data-log-disclosure-key="next-${_esc(row.id)}"><summary>${tr('Szczegóły terminu', 'Time details')}</summary>
          <p>${tr('Surowy termin z serwera', 'Raw server instant')}: ${_esc(row.next_fire || tr('Brak danych', 'No data'))}</p>
          <p>${tr('Strefa kalendarza serwera', 'Server calendar timezone')}: ${_esc(row.effective_timezone || tr('Brak danych', 'No data'))}</p></details>
        <button type="button" id="schedule-edit-${i}" data-schedule-edit="${i}" ${editable ? '' : 'disabled'}>${tr('Edytuj', 'Edit')}</button></article>`).join('')}</div>
      ${!logRows.length ? `<p>${tr('Brak danych harmonogramów dziennika.', 'No data for log schedules.')}</p>` : ''}${editor}${preview}
      <details class="schedule-legacy" data-log-disclosure-key="legacy" ${['daily', 'weekly'].some(c => this._hass?.states?.['automation.ha_tools_log_email_' + c]?.state === 'on') ? 'open' : ''}><summary>${tr('Starsze automatyzacje HA — osobny tor', 'Legacy HA automations — separate path')}</summary>
        <p>${tr('Otwarcie i zapis harmonogramu nie przełączają, nie usuwają i nie migrują automatyzacji. Ich przyciski działają tylko po świadomym wyborze. Ostrzeżenie nie sprawdza treści innych automatyzacji.', 'Opening or saving a schedule does not toggle, delete or migrate automations. Their buttons act only on explicit selection. This warning does not inspect other automation contents.')}</p>
        <div class="server-schedule-list">${legacy}</div></details></section>`;
  }

  _bindServerSchedules() {
    const controller = this._serverSchedules, root = this.shadowRoot;
    const actions = { refresh: () => controller.refresh(), new: () => controller.create(), save: () => {
      this._scheduleSaveFocus = root.activeElement?.id === 'schedule-save' ? controller.model().draft?.id : null;
      return controller.save();
    },
      cancel: () => controller.cancel(), preview: () => controller.preview() };
    for (const [id, action] of Object.entries(actions)) root.getElementById('schedule-' + id)?.addEventListener('click', action);
    const rows = controller.model().rows.filter(row => row.kind === 'log_digest');
    root.querySelectorAll('[data-schedule-edit]').forEach(button => button.addEventListener('click', () => controller.edit(rows[Number(button.dataset.scheduleEdit)]?.id)));
    for (const [id, key] of [['cadence', 'cadence'], ['time', 'time'], ['timezone', 'timezone'], ['weekday', 'weekday'], ['month-day', 'month_day'], ['enabled', 'enabled']]) {
      const field = root.getElementById('schedule-' + id);
      field?.addEventListener('input', () => {
        const value = key === 'enabled' ? field.checked : ['weekday', 'month_day'].includes(key) ? Number(field.value) : key === 'timezone' ? field.value.trim() : field.value;
        controller.update(key, value);
        root.querySelector('.schedule-preview')?.remove();
        const previewButton = root.getElementById('schedule-preview');
        if (previewButton && !controller.model().writing) previewButton.disabled = false;
      });
      if (key === 'cadence') field?.addEventListener('change', () => this._render());
    }
  }

  _buildEmailPreview() {
    const data = this._logData;
    if (!data || data.unavailable) return '<p style="color:var(--bento-text-secondary)">Log data unavailable.</p>';

    const errors = data.errors || [];
    const warnings = data.warnings || [];
    const date = this._formatUi().pointLabel(Date.now());

    return `
      <div style="font-family:Arial,sans-serif;background:#1a1a2e;color:#e2e8f0;padding:16px;border-radius:8px;font-size:13px;max-height:300px;overflow-y:auto">
        <h3 style="margin:0 0 8px;color:#3b82f6">\uD83D\uDEA8 Home Assistant Log Summary</h3>
        <p style="margin:0 0 8px;color:#94a3b8">Generated: ${date}</p>
        
        <div style="margin-bottom:12px">
          <h4 style="color:#ef4444;margin:0 0 6px">\u274C Errors (${errors.length})</h4>
          ${errors.length === 0 ? '<p style="color:#10b981">\u2705 No errors in last 24h</p>' :
            errors.slice(0, 10).map(e => `
              <div style="background:#2d1b1b;border-left:3px solid #ef4444;padding:6px 8px;margin-bottom:4px;border-radius:0 4px 4px 0">
                <span style="color:#94a3b8;font-size:11px">${e.when ? this._formatUi().pointLabel(e.when) || '—' : ''}</span>
                ${e.domain ? `<span style="color:#f87171;font-size:11px"> [${_esc(e.domain)}]</span>` : ''}
                <div style="margin-top:2px">${_esc((e.message || '').substring(0, 120))}${(e.message || '').length > 120 ? '...' : ''}</div>
              </div>
            `).join('') + (errors.length > 10 ? `<p style="color:#94a3b8;font-size:11px">...and ${errors.length - 10} more</p>` : '')
          }
        </div>
        
        <div>
          <h4 style="color:#f59e0b;margin:0 0 6px">\u26A0\uFE0F Warnings (${warnings.length})</h4>
          ${warnings.length === 0 ? '<p style="color:#10b981">\u2705 No warnings in last 24h</p>' :
            warnings.slice(0, 10).map(e => `
              <div style="background:#2d2410;border-left:3px solid #f59e0b;padding:6px 8px;margin-bottom:4px;border-radius:0 4px 4px 0">
                <span style="color:#94a3b8;font-size:11px">${e.when ? this._formatUi().pointLabel(e.when) || '—' : ''}</span>
                ${e.domain ? `<span style="color:#fbbf24;font-size:11px"> [${_esc(e.domain)}]</span>` : ''}
                <div style="margin-top:2px">${_esc((e.message || '').substring(0, 120))}${(e.message || '').length > 120 ? '...' : ''}</div>
              </div>
            `).join('') + (warnings.length > 10 ? `<p style="color:#94a3b8;font-size:11px">...and ${warnings.length - 10} more</p>` : '')
          }
        </div>
      </div>
    `;
  }

  _cancelFilterFocus() {
    this._filterFocus?.cancel();
  }

  _focusFilterAfterPaint(id) {
    this._cancelFilterFocus();
    const root = this.shadowRoot, target = root.getElementById(id);
    const wrapper = target?.closest('ha-card'), win = this.ownerDocument.defaultView;
    const context = this._captureLogContext(this._hass);
    if (!target || !this.isConnected || !context.admin || !context.online) return;
    const pending = { target, wrapper, tab: this._activeTab, epoch: this._dataEpoch, context, frame: null };
    const cancel = pending.cancel = () => {
      if (this._filterFocus === pending) this._filterFocus = null;
      if (pending.frame != null) win.cancelAnimationFrame?.(pending.frame);
      this.ownerDocument.removeEventListener('focusin', onFocus, true);
      this.ownerDocument.removeEventListener('keydown', cancel, true);
      this.ownerDocument.removeEventListener('pointerdown', cancel, true);
      win.removeEventListener('blur', cancel);
      win.removeEventListener('offline', cancel);
      context.connection?.removeEventListener?.('disconnected', cancel);
      context.connection?.removeEventListener?.('ready', cancel);
    };
    const onFocus = event => { if (!event.composedPath().includes(target)) cancel(); };
    const finish = () => {
      const current = this._filterFocus === pending;
      cancel();
      const now = this._captureLogContext(this._hass);
      if (!current || !this.isConnected || pending.epoch !== this._dataEpoch || pending.tab !== this._activeTab ||
          Object.keys(context).some(key => context[key] !== now[key]) ||
          root.getElementById(id) !== target || root.querySelector('ha-card') !== wrapper ||
          !target.isConnected || target.disabled || !target.getClientRects().length) return;
      target.focus({ preventScroll: true });
    };
    this._filterFocus = pending;
    this.ownerDocument.addEventListener('focusin', onFocus, true);
    this.ownerDocument.addEventListener('keydown', cancel, true);
    this.ownerDocument.addEventListener('pointerdown', cancel, true);
    win.addEventListener('blur', cancel);
    win.addEventListener('offline', cancel);
    context.connection?.addEventListener?.('disconnected', cancel);
    context.connection?.addEventListener?.('ready', cancel);
    target.focus({ preventScroll: true });
    // A new HA-CARD exposes its slot asynchronously. Complete this one transfer
    // after its paint, as in Encoding Fixer's native keyboard focus fix.
    Promise.resolve(wrapper?.updateComplete).then(() => {
      if (this._filterFocus !== pending) return;
      if (typeof win.requestAnimationFrame === 'function') pending.frame = win.requestAnimationFrame(finish);
      else finish();
    }, cancel);
  }

  _clearActionFocus() {
    const pending = this._actionFocus;
    if (!pending) return;
    this.ownerDocument.removeEventListener('focusin', pending.onFocus, true);
    this.ownerDocument.defaultView.removeEventListener('blur', pending.onBlur);
    this.ownerDocument.defaultView.removeEventListener('offline', pending.onBlur);
    pending.context.connection?.removeEventListener?.('disconnected', pending.onBlur);
    pending.context.connection?.removeEventListener?.('ready', pending.onBlur);
    this._actionFocus = null;
  }

  _rememberActionFocus(id, kind = 'email') {
    const origin = this.shadowRoot.activeElement;
    if (!this.isConnected || origin?.id !== id) return;
    this._clearActionFocus();
    const pending = { id, kind, anchor: origin, tab: this._activeTab, epoch: this._dataEpoch,
      context: this._captureLogContext(this._hass) };
    // Keep intent only while focus remains on our temporary anchor. Moving away,
    // even briefly, belongs to the user and must not be undone by a late response.
    pending.onFocus = event => {
      if (!event.composedPath().includes(pending.anchor)) this._clearActionFocus();
    };
    pending.onBlur = () => this._clearActionFocus();
    this._actionFocus = pending;
    this.ownerDocument.addEventListener('focusin', pending.onFocus, true);
    this.ownerDocument.defaultView.addEventListener('blur', pending.onBlur);
    this.ownerDocument.defaultView.addEventListener('offline', pending.onBlur);
    pending.context.connection?.addEventListener?.('disconnected', pending.onBlur);
    pending.context.connection?.addEventListener?.('ready', pending.onBlur);
  }

  _restoreActionFocus() {
    const pending = this._actionFocus;
    if (!pending) return;
    const root = this.shadowRoot;
    const visible = el => el && !el.disabled && el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility !== 'hidden';
    const busy = pending.kind === 'legacy' ? !!this._legacyRequest : !!this._emailRequest;
    const origin = root.getElementById(pending.id);
    const tab = [...root.querySelectorAll('[data-tab]')].find(el => el.dataset.tab === pending.tab);
    const anchor = root.querySelector('.content');
    const target = busy ? anchor : [origin, tab, root.getElementById('log-tab-select'), anchor].find(visible);
    if (visible(target)) {
      pending.anchor = target;
      target.focus({ preventScroll: true });
    }
    if (!busy || root.activeElement !== pending.anchor) this._clearActionFocus();
  }

  _render() {
    this._renderBody();
    this._syncMissingEntity();
  }

  // 4.10.3: full card (administrator and household notice): one line above the card,
  // kept across the card's own redraws. Small sizes carry it in their summary.
  _syncMissingEntity() {
    const root = this.shadowRoot;
    if (!root) return;
    const missing = this._isSmall() ? [] : logMissingEntities(this._raw, this._hass);
    let note = [...root.children].find(node => node.hasAttribute('data-log-missing-entity'));
    if (!missing.length) { note?.remove(); return; }
    if (!note) {
      note = document.createElement('div'); note.dataset.logMissingEntity = ''; note.setAttribute('role', 'status');
      note.style.cssText = 'margin:0 0 8px;padding:8px 12px;border-inline-start:4px solid var(--warning-color,#b45309);border-radius:8px;background:var(--secondary-background-color,#f3f4f6);color:var(--primary-text-color,#111827);font-size:14px;line-height:20px;overflow-wrap:break-word';
    }
    if (root.firstChild !== note) root.prepend(note);
    const text = logMissingText(missing, this._hass).long;
    if (note.textContent !== text) note.textContent = text;
  }

  _renderBody() {
    if (this._isSmall()) { this._renderSmall(); return; }
    if (this._renderedMode === 'small') { this._unbindSmall?.(); this._unbindSmall = null; this._lastSmallHtml = null; this._sendConfirm = null; }
    this._renderedMode = 'full';
    this._logWindowKey = null;
    this._cancelFilterFocus();
    const pending = this._actionFocus;
    if (pending) {
      const context = this._captureLogContext(this._hass);
      if (!this.isConnected || pending.tab !== this._activeTab || pending.epoch !== this._dataEpoch ||
          !context.online || !context.admin || Object.keys(context).some(key => context[key] !== pending.context[key]) ||
          this.shadowRoot.activeElement !== pending.anchor) this._clearActionFocus();
    }
    const newLegacyResult = !!this._legacyStatus && this._legacyStatus !== this._legacyDisclosureStatus;
    this._legacyDisclosureStatus = this._legacyStatus;
    const sameDisclosureContext = this._disclosureEpoch === this._dataEpoch;
    if (!sameDisclosureContext) this._disclosures = new Map();
    this._disclosureEpoch = this._dataEpoch;
    const activeDisclosure = sameDisclosureContext && this.shadowRoot.activeElement?.closest('details[data-log-disclosure-key]');
    const disclosureFocus = activeDisclosure && this.shadowRoot.activeElement === activeDisclosure.querySelector('summary') ? activeDisclosure.dataset.logDisclosureKey : null;
    if (sameDisclosureContext) for (const element of this.shadowRoot.querySelectorAll('details[data-log-disclosure-key]'))
      this._disclosures.set(element.dataset.logDisclosureKey, element.open);
    const recordFocus = _rememberLogRecords(this);
    _disconnectLogRecords(this);
    const focused = this.shadowRoot.activeElement;
    const focusId = focused?.id;
    const focusSelection = focused && typeof focused.selectionStart === 'number' ? [focused.selectionStart, focused.selectionEnd] : null;
    const focusTab = focused?.dataset?.tab;
    if (!this._hass || this._hass.connected === false || this._hass.connection?.connected === false) {
      this.shadowRoot.innerHTML = `<ha-card style="padding:20px"><p>${this._lang === 'pl' ? 'Brak połączenia. Dane odrzucono.' : 'Disconnected. Data discarded.'}</p></ha-card>`;
      return;
    }
    if (this._hass.user?.is_admin !== true) {
      this.shadowRoot.innerHTML = `<ha-card style="padding:20px">${LOG_LAYOUT_API.showTitle(this._layout) ? `<strong>${_esc(this._config.title || 'Log Email Summary')}</strong>` : ''}<p>${this._lang === 'pl' ? 'Dziennik systemowy i wysyłanie raportów są dostępne tylko dla administratora.' : 'System logs and report controls require an administrator.'}</p></ha-card>`;
      return;
    }
    const logView = ['overview', 'errors', 'warnings'].includes(this._activeTab);
    const data = this._logData;
    const retained = logView ? this._retainedModel() : null;
    const unavailable = !data || data.unavailable || (logView && retained.unavailable);
    const errors = retained ? retained.rows.filter(row => ['ERROR', 'CRITICAL'].includes(row.level)) : data ? (data.errors || []) : [];
    const warnings = retained ? retained.rows.filter(row => row.level === 'WARNING') : data ? (data.warnings || []) : [];
    const totalErrors = errors.length;
    const totalWarnings = warnings.length;
    let statusLabel;
    if (this._activeTab === 'schedule') statusLabel = this._lang === 'pl' ? 'Harmonogramy serwerowe' : 'Server schedules';
    else if (this._activeTab === 'history') statusLabel = this._lang === 'pl' ? 'Historia prób SMTP' : 'SMTP attempt history';
    else if (unavailable) statusLabel = this._lang === 'pl' ? 'Niedostępne' : 'Unavailable';
    else if (retained && totalErrors > 0) statusLabel = this._countLabel(totalErrors, 'error');
    else if (retained && totalWarnings > 0) statusLabel = this._countLabel(totalWarnings, 'warning');
    else if (retained?.partial) statusLabel = this._lang === 'pl' ? 'Częściowe dane' : 'Partial data';
    else if (retained) statusLabel = this._lang === 'pl' ? 'Brak zachowanych problemów' : 'No retained problems';
    else statusLabel = totalErrors > 0 ? this._countLabel(totalErrors, 'error') : totalWarnings > 0 ? this._countLabel(totalWarnings, 'warning') :
      (this._lang === 'pl' ? 'Brak zachowanych problemów' : 'No retained problems');
    // With HA Tools Email 2.5.0+ entities the header also shows the 24 h counts, and the
    // badge says it counts the current (deduplicated, cleared on restart) HA log.
    const logWindow = this._logWindowState();
    this._logWindowKey = logWindow ? logWindow.key : null;
    const badgeLabel = logWindow && logView ? this._currentLogLabel(statusLabel) : statusLabel;
    // show_title: false (set by the full-card window, whose header carries the title) hides
    // only the icon and title; the 24 h line and the badge stay.
    const headerTitle = LOG_LAYOUT_API.showTitle(this._layout) ? `          <span class="header-icon">\uD83D\uDEA8</span>
          <span class="header-title">${_esc(this._config.title || 'Log Email Summary')}</span>` : '';

    const tabs = [
      { id: 'overview', label: this._t.overview, icon: '\uD83D\uDCCA' },
      { id: 'errors', label: this._t.errors, icon: '❌' },
      { id: 'warnings', label: this._t.warnings, icon: '⚠️' },
      { id: 'schedule', label: this._t.schedule, icon: '\uD83D\uDCC5' },
      { id: 'preview', label: this._t.preview, icon: '\uD83D\uDC41\uFE0F' },
      { id: 'send', label: this._t.sendNow, icon: '\uD83D\uDCE7' },
      { id: 'history', label: this._t.history, icon: '\uD83D\uDCDC' }
    ].filter(tab => this._visibleTabs().includes(tab.id));

    const sendStatusHTML = this._renderEmailResult(this._sendStatus);

    const smtpHtml = this._renderSmtpSection();
    let tabContent = '';

    if (['overview', 'errors', 'warnings'].includes(this._activeTab)) {
      tabContent = this._renderRetainedLogs();
    } else if (this._activeTab === 'schedule') {
      this._serverSchedules.ensureRead();
      this._scheduleLiveKey = this._scheduleLiveSignature();
      tabContent = this._renderServerSchedules() + `<section aria-label="${this._t.smtpService}"><div class="section-header">${this._t.smtpService}</div>${smtpHtml}</section>`;
    } else if (this._activeTab === 'preview') {
      const m = this._mailPreview.model();
      const messages = { initial: this._lang === 'pl' ? 'Wybierz okres i odczytaj podgląd.' : 'Select a period and read the preview.',
        loading: this._lang === 'pl' ? 'Odczytywanie…' : 'Reading…', loaded: '',
        mail_upgrade_required: this._lang === 'pl' ? 'Wymagana integracja HA Tools Email 2.3.0+.' : 'HA Tools Email 2.3.0+ is required.',
        read_timeout: this._lang === 'pl' ? 'Odczyt przekroczył limit czasu. Odśwież świadomie.' : 'Read timed out. Refresh explicitly.' };
      tabContent = `<div class="section-header">${this._t.emailPreview}</div>${this._renderMailControls()}
        <button id="btn-refresh-preview" ${m.previewing || !this._emailAllowed() ? 'disabled' : ''}>${this._t.refreshData}</button>
        <p role="status">${_esc(messages[m.previewStatus.reason] ?? (this._lang === 'pl' ? 'Nie udało się odczytać podglądu.' : 'Preview could not be read.'))}</p>
        <p>${this._lang === 'pl' ? 'Rzeczywista treść maila z serwera. Filtry listy nie zmieniają raportu.' : 'Actual email content from the server. List filters do not change the report.'}</p>
        ${this._renderMailFrame(m.preview, 'manual-mail-frame')}`;
    } else if (this._activeTab === 'send') {
      tabContent = `
        ${this._renderMailControls(false)}
        <p>${this._lang === 'pl' ? 'Raport przygotowuje serwer. Brakujące dane pozostają oznaczone w mailu.' : 'The server prepares the report. Missing data remains labelled in the email.'}</p>
        <div class="send-grid">${['daily', 'weekly', 'monthly'].map((cadence, i) => {
          const pl = this._lang === 'pl';
          const title = (pl ? ['Dzienny', 'Tygodniowy', 'Miesięczny'] : ['Daily', 'Weekly', 'Monthly'])[i];
          const scope = this._mailPeriodMode === 'calendar'
            ? (pl ? ['Poprzedni pełny dzień', 'Poprzedni pełny tydzień od poniedziałku', 'Poprzedni pełny miesiąc'] : ['Previous completed day', 'Previous completed ISO week', 'Previous completed month'])[i]
            : (pl ? ['Ostatnie 24 godziny', 'Ostatnie 7 dni', 'Ostatnie 30 dni'] : ['Last 24 hours', 'Last 7 days', 'Last 30 days'])[i];
          const label = (pl ? ['Wyślij raport dzienny', 'Wyślij raport tygodniowy', 'Wyślij raport miesięczny'] : ['Send daily report', 'Send weekly report', 'Send monthly report'])[i];
          return `<div class="send-card"><div class="send-title">${title}</div><div class="send-desc">${scope}</div><button class="send-btn" id="btn-send-${cadence}" aria-label="${label}" ${this._emailRequest || !this._emailAllowed() ? 'disabled' : ''}>${label}</button></div>`;
        }).join('')}</div>
        ${sendStatusHTML}
        <div class="section-header" style="margin-top:16px">${this._t.recipient}</div>
        <div class="info-card">\uD83D\uDCE7 ${_esc(this._config.email_recipient || '')}</div>
        <div class="info-note" style="margin-top:8px">
          ${this._lang === 'pl' ? 'ℹ️ Wysyła email bezpośrednio przez ha_tools_email (centralna konfiguracja). Nie wymaga osobnych automatyzacji.' : 'ℹ️ Sends email directly via ha_tools_email (central config). No separate automations required.'}
        </div>

        <div class="section-header" style="margin-top:20px">${this._lang === 'pl' ? 'Natychmiastowe powiadomienie o błędzie' : 'Instant Error Notification'}</div>
        <div class="info-card" style="padding:16px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <div>
              <p style="margin:0;font-weight:600;font-size:13px">🔔 ${this._lang === 'pl' ? 'Bieżące sprawdzanie błędów' : 'Live error polling'}</p>
              <p style="margin:4px 0 0;font-size:11px;color:var(--bento-text-secondary,#64748B)">
                ${this._pollingEnabled ? (this._lang === 'pl' ? '🟢 Aktywne — sprawdzanie co ' : '🟢 Active — checking every ') + this._pollingIntervalSec + 's' : (this._lang === 'pl' ? '⚫ Wyłączone' : '⚫ Disabled')}
              </p>
            </div>
            <div style="display:flex;gap:6px;align-items:center;">
              <select id="poll-interval" style="padding:4px 8px;border-radius:6px;font-size:11px;border:1px solid var(--bento-border,#e2e8f0);background:var(--bento-bg,#f8fafc);color:var(--bento-text,#1e293b);">
                ${[30,60,120,300].map(s => `<option value="${s}" ${this._pollingIntervalSec === s ? 'selected' : ''}>${s < 60 ? s + 's' : (s/60) + 'min'}</option>`).join('')}
              </select>
              <button class="toggle-btn" id="btn-poll-toggle" style="padding:6px 14px;font-size:11px;">
                ${this._pollingEnabled ? (this._lang === 'pl' ? 'Wyłącz' : 'Disable') : (this._lang === 'pl' ? 'Włącz' : 'Enable')}
              </button>
              ${this._pollingEnabled && this._lastPollTime ? '<span style="font-size:10px;color:var(--bento-text-secondary,#64748B);margin-left:6px">' + (this._lang === 'pl' ? 'ostatnio: ' : 'last: ') + this._formatUi().clock(this._lastPollTime) + '</span>' : ''}
            </div>
          </div>
          <p style="margin:0 0 8px 0;font-size:11px;color:var(--bento-text-secondary,#64748B)">
            ${this._lang === 'pl' ? 'Polling wysyła persistent_notification w HA przy wykryciu nowego ERROR. Alternatywnie użyj automatyzacji:' : 'Polling sends a persistent_notification in HA when a new ERROR is detected. Alternatively, use an automation:'}
          </p>
          <p style="margin:0 0 8px 0;font-weight:600;font-size:13px">${this._lang === 'pl' ? 'Automatyczne powiadomienia przy nowym błędzie' : 'Automatic notifications on new errors'}</p>
          <p style="margin:0 0 12px 0;font-size:12px;color:var(--bento-text-secondary)">
            ${this._lang === 'pl' ? 'Skopiuj poniższą automatyzację do <code>automations.yaml</code> aby otrzymywać natychmiastowy email/powiadomienie przy każdym nowym ERROR w system_log.' : 'Copy the automation below into <code>automations.yaml</code> to receive an instant email/notification for every new ERROR in system_log.'}
          </p>
          <details style="margin-top:8px">
            <summary style="cursor:pointer;font-weight:600;font-size:12px;color:var(--bento-primary)">${this._lang === 'pl' ? 'Pokaż YAML automatyzacji' : 'Show automation YAML'}</summary>
            <pre style="background:#1e293b;color:#e2e8f0;padding:12px;border-radius:8px;font-size:11px;overflow-x:auto;line-height:1.5;margin-top:8px">alias: "Log Email - Instant Error Alert"
description: "${this._lang === 'pl' ? 'Wyślij powiadomienie przy nowym błędzie w system_log' : 'Send notification on new system_log error'}"
trigger:
  - platform: event
    event_type: system_log_event
    event_data:
      level: ERROR
condition:
  - condition: template
    value_template: >
      {{ (as_timestamp(now()) - as_timestamp(
        state_attr('automation.log_email_instant_error_alert','last_triggered')
        | default(0))) > 300 }}
action:
  - service: persistent_notification.create
    data:
      title: "HA Error Detected"
      message: "{{ trigger.event.data.message[:200] }}"
      notification_id: "log_error_{{ now().timestamp()|int }}"
mode: queued
max: 3</pre>
          </details>
        </div>
      `;
    }

    if (this._activeTab === 'history') {
      tabContent = this._renderHistory();
    }

    this.shadowRoot.innerHTML = `
      <style>${LOCAL_BENTO_CSS}
/* === HA Tools split — premium banners (donate / intro / prereq) === */

/* Donation footer — diamond top */
.donate-section {  margin: 24px 0 4px; padding: 20px 24px; position: relative; overflow: hidden;  background: linear-gradient(135deg, rgba(99,102,241,0.06), rgba(236,72,153,0.06));  border: 1px solid rgba(99,102,241,0.18); border-radius: var(--bento-radius-md, 18px);  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px;  font-family: 'Inter', -apple-system, sans-serif;}
.donate-section:not([data-source="own-card"])::before {  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;  background: linear-gradient(90deg, #6366f1, #8b5cf6, #ec4899);}
.donate-section .donate-text { flex: 1; min-width: 240px; }
.donate-section h3 {  margin: 0 0 6px; font-size: 16px; font-weight: 700; letter-spacing: -0.02em;  background: linear-gradient(135deg, #6366f1, #ec4899);  -webkit-background-clip: text; background-clip: text; color: transparent;}
.donate-section p { margin: 0; font-size: 13px; line-height: 1.55; color: var(--bento-text-secondary, #57534e); letter-spacing: -0.005em; }
.donate-buttons { display: flex; gap: 10px; flex-wrap: wrap; }
.donate-btn {  display: inline-flex; align-items: center; gap: 6px; padding: 10px 18px;  border-radius: 12px; font-weight: 700; font-size: 13px; letter-spacing: -0.005em;  text-decoration: none; transition: transform 0.2s cubic-bezier(0.4,0,0.2,1), box-shadow 0.2s, filter 0.2s;  border: 1px solid transparent;}
.donate-btn:hover { transform: translateY(-2px); filter: brightness(1.05); }
.donate-btn.coffee {  background: linear-gradient(135deg, #FFDD00, #FFC700); color: #000;  box-shadow: 0 4px 14px -2px rgba(255, 221, 0, 0.4);}
.donate-btn.coffee:hover { box-shadow: 0 8px 24px -4px rgba(255, 221, 0, 0.55); }
.donate-btn.paypal {  background: linear-gradient(135deg, #0070ba, #005ea6); color: #fff;  box-shadow: 0 4px 14px -2px rgba(0, 112, 186, 0.45);}
.donate-btn.paypal:hover { box-shadow: 0 8px 24px -4px rgba(0, 112, 186, 0.6); }
:host(.bento-dark) .donate-section { background: linear-gradient(135deg, rgba(129,140,248,0.10), rgba(244,114,182,0.10)); border-color: rgba(129,140,248,0.25); }
:host(.bento-dark) .donate-section h3 { background: linear-gradient(135deg, #a5b4fc, #f9a8d4); -webkit-background-clip: text; background-clip: text; color: transparent; }
:host(.bento-dark) .donate-section p { color: #d6d3d1; }
@media (max-width: 600px) {  .donate-section { flex-direction: column; text-align: center; padding: 18px; }  .donate-buttons { justify-content: center; width: 100%; } }

/* Prereq banner — premium */
.prereq-banner {  display: flex; align-items: flex-start; gap: 14px; padding: 16px 20px;  border-radius: var(--bento-radius-sm, 12px); margin: 0 0 16px;  font-size: 13px; line-height: 1.55; border: 1px solid;  font-family: 'Inter', sans-serif; letter-spacing: -0.005em;  position: relative; overflow: hidden;}
.prereq-banner::before {  content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 3px;}
.prereq-banner.prereq-error { background: rgba(239,68,68,0.06); border-color: rgba(239,68,68,0.25); color: #991b1b; }
.prereq-banner.prereq-error::before { background: linear-gradient(180deg, #ef4444, #f87171); }
.prereq-banner.prereq-info  { background: rgba(99,102,241,0.06); border-color: rgba(99,102,241,0.25); color: #4338ca; }
.prereq-banner.prereq-info::before  { background: linear-gradient(180deg, #6366f1, #8b5cf6); }
.prereq-banner .prereq-icon { font-size: 22px; line-height: 1; padding-top: 2px; flex-shrink: 0; }
.prereq-banner .prereq-text { flex: 1; min-width: 0; }
.prereq-banner .prereq-text strong { font-weight: 700; letter-spacing: -0.01em; }
.prereq-banner code {  background: rgba(0,0,0,0.06); padding: 1px 7px; border-radius: 5px;  font-size: 12px; font-family: 'JetBrains Mono', ui-monospace, monospace;  border: 1px solid rgba(0,0,0,0.08);}
.prereq-banner .prereq-cta {  display: inline-flex; align-items: center; padding: 8px 16px; border-radius: 10px;  background: linear-gradient(135deg, #6366f1, #8b5cf6); color: #fff !important;  text-decoration: none; font-weight: 700; font-size: 12.5px; flex-shrink: 0;  letter-spacing: -0.005em;  box-shadow: 0 4px 14px -2px rgba(99,102,241,0.45);  transition: all 0.2s cubic-bezier(0.4,0,0.2,1);}
.prereq-banner .prereq-cta:hover { transform: translateY(-1px); box-shadow: 0 8px 24px -4px rgba(99,102,241,0.6); }
:host(.bento-dark) .prereq-banner.prereq-error { background: rgba(248,113,113,0.10); border-color: rgba(248,113,113,0.30); color: #fca5a5; }
:host(.bento-dark) .prereq-banner.prereq-info { background: rgba(129,140,248,0.10); border-color: rgba(129,140,248,0.30); color: #c7d2fe; }
:host(.bento-dark) .prereq-banner code { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.10); }
@media (max-width: 600px) {  .prereq-banner { flex-direction: column; align-items: stretch; padding-left: 20px; }  .prereq-banner .prereq-cta { align-self: flex-start; } }

/* First-run intro banner — premium */
.intro-banner {  position: relative; padding: 18px 52px 18px 22px; margin: 0 0 18px;  background: linear-gradient(135deg, rgba(99,102,241,0.08), rgba(236,72,153,0.06));  border: 1px solid rgba(99,102,241,0.20);  border-radius: var(--bento-radius-sm, 12px);  font-size: 13px; line-height: 1.55; overflow: hidden;  font-family: 'Inter', sans-serif; letter-spacing: -0.005em;  animation: bentoSlideIn 0.4s cubic-bezier(0.4, 0, 0.2, 1);}
.intro-banner::before {  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;  background: linear-gradient(90deg, #6366f1, #8b5cf6, #ec4899);}
.intro-banner .intro-headline {  font-weight: 700; font-size: 14.5px; margin-bottom: 10px; letter-spacing: -0.02em;  background: linear-gradient(135deg, #6366f1, #ec4899);  -webkit-background-clip: text; background-clip: text; color: transparent;  display: flex; align-items: center; gap: 8px;}
.intro-banner .intro-steps {  margin: 8px 0 0; padding: 0; list-style: none; counter-reset: introstep;}
.intro-banner .intro-steps li {  margin-bottom: 8px; line-height: 1.55; color: var(--bento-text, #0c0a09);  padding-left: 32px; position: relative; counter-increment: introstep;  font-size: 12.5px;}
.intro-banner .intro-steps li::before {  content: counter(introstep); position: absolute; left: 0; top: -1px;  width: 22px; height: 22px; border-radius: 50%;  background: var(--bento-card, #fff); border: 1px solid rgba(99,102,241,0.25);  display: flex; align-items: center; justify-content: center;  font-size: 11px; font-weight: 800; color: #6366f1;  font-family: 'JetBrains Mono', ui-monospace, monospace;  font-feature-settings: 'tnum' 1;}
.intro-banner .intro-dismiss {  position: absolute; top: 12px; right: 14px;  background: var(--bento-card, transparent); border: 1px solid var(--bento-border, transparent);  cursor: pointer; font-size: 14px; line-height: 1;  color: var(--bento-text-secondary, #64748B);  padding: 4px 8px; border-radius: 999px;  transition: all 0.15s ease;}
.intro-banner .intro-dismiss:hover {  background: var(--bento-bg-2, #e7e5e4); color: var(--bento-text, #0c0a09);  transform: rotate(90deg);}
:host(.bento-dark) .intro-banner { background: linear-gradient(135deg, rgba(129,140,248,0.14), rgba(244,114,182,0.10)); border-color: rgba(129,140,248,0.30); }
:host(.bento-dark) .intro-banner .intro-headline { background: linear-gradient(135deg, #a5b4fc, #f9a8d4); -webkit-background-clip: text; background-clip: text; color: transparent; }
:host(.bento-dark) .intro-banner .intro-steps li { color: #fafaf9; }
:host(.bento-dark) .intro-banner .intro-steps li::before { background: #16161f; border-color: rgba(129,140,248,0.35); color: #a5b4fc; }
:host(.bento-dark) .intro-banner .intro-dismiss { background: #16161f; border-color: #27272f; color: #d6d3d1; }
:host(.bento-dark) .intro-banner .intro-dismiss:hover { background: #27272f; color: #fafaf9; }


        
/* ===== BENTO DESIGN SYSTEM (local fallback) ===== */

:host {
  --bento-primary: #3B82F6;
  --bento-primary-hover: #2563EB;
  --bento-primary-light: rgba(59, 130, 246, 0.08);
  --bento-success: #10B981;
  --bento-success-light: rgba(16, 185, 129, 0.08);
  --bento-error: #EF4444;
  --bento-error-light: rgba(239, 68, 68, 0.08);
  --bento-warning: #F59E0B;
  --bento-warning-light: rgba(245, 158, 11, 0.08);
  --bento-bg: var(--primary-background-color, #F8FAFC);
  --bento-card: var(--card-background-color, #FFFFFF);
  --bento-border: var(--divider-color, #E2E8F0);
  --bento-text: var(--primary-text-color, #1E293B);
  --bento-text-secondary: var(--secondary-text-color, #64748B);
  --bento-text-muted: var(--disabled-text-color, #94A3B8);
  --bento-radius-xs: 6px;
  --bento-radius-sm: 10px;
  --bento-radius-md: 16px;
  --bento-shadow-sm: 0 1px 3px rgba(0,0,0,0.04), 0 1px 2px rgba(0,0,0,0.06);
  --bento-shadow-md: 0 4px 12px rgba(0,0,0,0.05), 0 2px 4px rgba(0,0,0,0.04);
  --bento-shadow-lg: 0 8px 25px rgba(0,0,0,0.06), 0 4px 10px rgba(0,0,0,0.04);
  --bento-transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

:host {
          --bg: var(--bento-bg); --card: var(--bento-card); --border: var(--bento-border);
          --text: var(--bento-text); --text2: var(--bento-text-secondary); --text3: var(--bento-text-muted);
          --primary: var(--bento-primary); --success: var(--bento-success); --error: var(--bento-error);
          --warning: var(--bento-warning); --radius: var(--bento-radius-sm); --radius-sm: var(--bento-radius-xs);
          display: block; font-family: Inter, sans-serif;
          color-scheme: light dark;
        }
        :host(.bento-dark) {
            --bg: #0f172a; --card: #1e293b; --border: #334155;
            --text: #f1f5f9; --text2: #94a3b8; --text3: #64748b;
          }
        * { box-sizing: border-box; }
        .card { background: var(--bento-card); border-radius: var(--bento-radius-md); overflow: visible; max-width: 100%; box-sizing: border-box; }
        .header { padding: 16px 20px 0; display: flex; align-items: center; gap: 10px; }
        .header-icon { font-size: 22px; }
        .header-title { font-size: 16px; font-weight: 700; color: var(--bento-text); }
        .header-badge { margin-left: auto; background: var(--bento-border); color: var(--bento-text-secondary); font-size: 11px; padding: 3px 8px; border-radius: 20px; font-weight: 500; }
        .tabs { display: flex; border-bottom: 1px solid var(--bento-border); margin-top: 12px; }
        .tab-btn { flex: 1; padding: 10px 4px; font-size: 12px; font-weight: 600; text-align: center; cursor: pointer; color: var(--bento-text-secondary); border: none; background: none; transition: all .2s; }
        .tab-btn:hover { color: var(--bento-primary); }
        .tab-btn.active { color: var(--bento-primary); border-bottom: 2px solid var(--bento-primary); margin-bottom: -1px; }
        .content { padding: 16px; }

        .overview-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; margin-bottom: 16px; }
        .stat-card { background: var(--bento-bg); border-radius: var(--bento-radius-sm); padding: 10px 8px; text-align: center; border: 1px solid var(--bento-border); }
        .stat-card.stat-error { border-color: #ef444440; background: #ef444408; }
        .stat-card.stat-warn { border-color: #f59e0b40; background: #f59e0b08; }
        .stat-card.stat-ok { border-color: #10b98140; background: #10b98108; }
        .stat-icon { font-size: 18px; margin-bottom: 4px; }
        .stat-value { font-size: 20px; font-weight: 700; color: var(--bento-text); }
        .stat-label { font-size: 10px; text-transform: uppercase; color: var(--bento-text-secondary); letter-spacing: 0.3px; margin-top: 2px; }

        .section-header { display: flex; align-items: center; justify-content: space-between; font-size: 12px; font-weight: 600; color: var(--bento-text-secondary); text-transform: uppercase; letter-spacing: .5px; margin: 12px 0 8px; }
        .loading-bar { height: 3px; background: linear-gradient(90deg, var(--bento-primary), transparent); border-radius: 2px; animation: load 1s infinite; margin-bottom: 8px; }
        @keyframes load { 0%{background-position:0} 100%{background-position:200px} }

        .log-entry { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 4px 6px; padding: 8px; border-radius: var(--bento-radius-sm); margin-bottom: 4px; font-size: 12px; min-width: 0; overflow: hidden; }
        .error-entry { background: #ef444408; border: 1px solid #ef444420; }
        .warn-entry { background: #f59e0b08; border: 1px solid #f59e0b20; }
        .log-time { color: var(--bento-text-muted); flex-shrink: 0; }
        .log-domain { font-weight: 600; flex-shrink: 1; min-width: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; word-break: break-all; }
        .error-domain { color: #ef4444; }
        .warn-domain { color: #f59e0b; }
        .log-msg { color: var(--bento-text-secondary); flex-basis: 100%; word-break: break-word; overflow-wrap: anywhere; white-space: pre-wrap; min-width: 0; }
        .empty-state { text-align: center; color: var(--bento-text-secondary); padding: 16px; font-size: 13px; background: var(--bento-bg); border-radius: var(--bento-radius-sm); }
        .last-updated { font-size: 11px; color: var(--bento-text-muted); text-align: right; margin-top: 8px; }
        .info-note { font-size: 12px; color: var(--bento-text-secondary); background: var(--bento-bg); border-radius: var(--bento-radius-sm); padding: 8px 10px; border-left: 3px solid var(--bento-primary); margin-top: 8px; }

        .refresh-btn { background: var(--bento-border); border: none; border-radius: 6px; padding: 4px 10px; font-size: 11px; color: var(--bento-text-secondary); cursor: pointer; font-weight: 500; }
        .refresh-btn:hover { background: var(--bento-primary); color: white; }

        .schedule-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .schedule-card { background: var(--bento-bg); border: 1px solid var(--bento-border); border-radius: var(--bento-radius-sm); padding: 12px; overflow: hidden; word-break: break-word; }
        .schedule-title { font-weight: 600; font-size: 14px; color: var(--bento-text); margin-bottom: 4px; }
        .schedule-desc { font-size: 12px; color: var(--bento-text-secondary); line-height: 1.4; margin-bottom: 10px; }
        .schedule-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
        .schedule-status { font-size: 12px; font-weight: 600; }
        .status-on { color: #10b981; }
        .status-off { color: var(--bento-text-muted); }
        .toggle-btn { background: var(--bento-primary); border: none; border-radius: 6px; padding: 5px 12px; font-size: 12px; color: white; cursor: pointer; font-weight: 500; }
        .toggle-btn:hover { opacity: .85; }
        .info-card { background: var(--bento-bg); border: 1px solid var(--bento-border); border-radius: var(--bento-radius-sm); padding: 12px; font-size: 13px; color: var(--bento-text-secondary); }
        .setup-steps { line-height: 1.8; }
        .setup-steps p { margin: 6px 0; }
        .setup-steps pre { background: var(--bento-card); border: 1px solid var(--bento-border); border-radius: 4px; padding: 8px; font-size: 12px; color: var(--bento-primary); margin: 4px 0; overflow-x: auto; }
        code { background: var(--bento-border); padding: 1px 4px; border-radius: 3px; font-size: 12px; }

        .smtp-section { background: var(--bento-bg); border: 1px solid var(--bento-border); border-radius: 12px; padding: 14px; margin-bottom: 14px; }
    .smtp-missing { border-color: #f59e0b40; background: #fef3c710; }
    .smtp-header { display: flex; align-items: center; gap: 10px; }
    .smtp-icon { font-size: 22px; }
    .smtp-title { font-weight: 700; font-size: 13px; color: var(--bento-text); }
    .smtp-sub { font-size: 11px; color: var(--bento-text-secondary); margin-top: 2px; }
    .smtp-sub code { background: var(--bento-border); padding: 1px 5px; border-radius: 4px; font-size: 10px; }
    .smtp-actions { display: flex; align-items: center; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
    .smtp-guide { margin-top: 12px; font-size: 12px; line-height: 1.6; color: var(--bento-text-secondary); }
    .smtp-guide p { margin: 6px 0; }
    .smtp-guide code { background: var(--bento-border); padding: 1px 5px; border-radius: 3px; font-size: 11px; }
    .badge-ok { color: #10b981; font-size: 12px; font-weight: 600; }
    .badge-er { color: #ef4444; font-size: 12px; font-weight: 600; }
    .send-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        .send-card { background: var(--bento-bg); border: 1px solid var(--bento-border); border-radius: var(--bento-radius-sm); padding: 16px; text-align: center; }
        .send-icon { font-size: 28px; margin-bottom: 6px; }
        .send-title { font-weight: 700; color: var(--bento-text); margin-bottom: 4px; }
        .send-desc { font-size: 12px; color: var(--bento-text-secondary); margin-bottom: 10px; }
        .send-counts { display: flex; gap: 6px; justify-content: center; margin-bottom: 12px; flex-wrap: wrap; }
        .count-badge { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 20px; }
        .error-badge { background: #ef444420; color: #ef4444; }
        .warn-badge { background: #f59e0b20; color: #f59e0b; }
        .info-badge { background: #3b82f620; color: #3b82f6; }
        .send-btn { width: 100%; background: var(--bento-primary); color: white; border: none; border-radius: 8px; padding: 10px; font-size: 13px; font-weight: 600; cursor: pointer; transition: .2s; }
        .send-btn:hover { background: #2563eb; transform: translateY(-1px); }
        .send-btn:active { transform: translateY(0); }
        .send-status { padding: 10px 14px; border-radius: var(--bento-radius-sm); margin-top: 12px; font-size: 13px; font-weight: 500; text-align: center; }
        .send-status.sending { background: #3b82f620; color: #3b82f6; }
        .send-status.success { background: #10b98120; color: #10b981; }
        .send-status.error { background: #ef444420; color: #ef4444; }
      
        /* === MOBILE FIX === */
        
        .tabs, .tab-bar { scrollbar-width: thin; scrollbar-color: var(--bento-border, #E2E8F0) transparent; }
        .tabs::-webkit-scrollbar, .tab-bar::-webkit-scrollbar { height: 4px; }
        .tabs::-webkit-scrollbar-track, .tab-bar::-webkit-scrollbar-track { background: transparent; }
        .tabs::-webkit-scrollbar-thumb, .tab-bar::-webkit-scrollbar-thumb { background: var(--bento-border, #E2E8F0); border-radius: 4px; }
@media (max-width: 768px) {
          .card { overflow: hidden; }
          .content { overflow: hidden; padding: 12px; }
          .log-entry { flex-wrap: wrap; gap: 2px 6px; }
          .log-domain { max-width: 60%; font-size: 11px; }
          .log-msg { flex-basis: 100%; max-width: 100%; overflow-wrap: anywhere; font-size: 11px; }
          .overview-grid { grid-template-columns: repeat(2, 1fr); gap: 8px; }
          .send-grid { grid-template-columns: 1fr; }
          .schedule-grid { grid-template-columns: 1fr; }
          .schedule-card { padding: 10px; }
          .toggle-btn { font-size: 11px; padding: 4px 10px; }
          pre { white-space: pre-wrap; word-break: break-all; max-width: calc(100vw - 80px); overflow-x: auto; }
          .tabs { flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; gap: 2px; }
          .tab-btn, .tab-btn, .tab-btn { padding: 6px 10px; font-size: 12px; white-space: nowrap; }
          .card, .card-container { padding: 14px; }
          .stats, .stats-grid, .summary-grid, .stat-cards, .kpi-grid, .metrics-grid { grid-template-columns: repeat(2, 1fr); gap: 8px; }
          .stat-val, .kpi-val, .metric-val { font-size: 18px; }
          .stat-lbl, .kpi-lbl, .metric-lbl { font-size: 10px; }
          .panels, .board { flex-direction: column; }
          .column { min-width: unset; }
          h2 { font-size: 18px; }
          h3 { font-size: 15px; }
        }
        @media (max-width: 480px) {
          .tabs { gap: 1px; }
          .tab-btn, .tab-btn, .tab-btn { padding: 5px 8px; font-size: 11px; }
          .stats, .stats-grid, .summary-grid, .stat-cards, .kpi-grid, .metrics-grid { grid-template-columns: 1fr 1fr; }
          .stat-val, .kpi-val, .metric-val { font-size: 16px; }
          .stat-icon { font-size: 16px; }
          .stat-value { font-size: 16px; }
          .overview-grid { gap: 6px; }
        }
      

/* Text controls use readable foregrounds in both HA themes. Muted colour is
   reserved for disabled controls, not the current schedule state or links. */
:host {
  --log-email-action-bg: #1d4ed8;
  --log-email-link: #1d4ed8;
  --log-email-error: #b91c1c;
  --log-email-warning: #92400e;
  --log-email-success: #047857;
}
:host(.bento-dark) {
  --log-email-action-bg: #4338ca;
  --log-email-link: #c7d2fe;
  --log-email-error: #fecaca;
  --log-email-warning: #fde68a;
  --log-email-success: #a7f3d0;
}
.content a, .content a:visited, .tab-btn.active, .tab-btn:hover,
.setup-steps pre, .send-status.sending, .info-badge { color: var(--log-email-link); }
.content a { text-decoration: underline; }
.tab-btn.active, .tab-btn:hover { color: var(--log-email-link) !important; }
.toggle-btn, .send-btn, .send-btn:hover, .refresh-btn:hover {
  background: var(--log-email-action-bg); color: #fff;
}
.toggle-btn:hover { opacity: 1; }
.status-on, .badge-ok, .send-status.success { color: var(--log-email-success); }
.badge-er, .error-domain, .error-badge, .send-status.error { color: var(--log-email-error); }
.warn-domain, .warn-badge { color: var(--log-email-warning); }
.status-off, .log-time, .last-updated, .stat-sub { color: var(--bento-text); }
.header-badge { color: var(--bento-text) !important; }

/* Container width, not browser width, determines the alternate record layout. */
.card { display: block; container: log-email-card / inline-size; min-width: 0; }
.card .tabs { flex-wrap: wrap; overflow: visible; }
.card button, .card select, .card input[type="search"], .card .tab-btn { min-height: 44px !important; min-width: 44px !important; box-sizing: border-box; }
.card :is(button, select, input, a, [tabindex]):focus-visible { outline: 3px solid var(--log-email-link); outline-offset: 3px; }
.native-tabs { display: none; padding: 12px; color: var(--bento-text); }
.native-tabs select { width: 100%; }
.log-filters, .history-actions { display: flex; flex-wrap: wrap; align-items: end; gap: 12px; margin-block: 12px; }
.log-filters label { display: grid; gap: 4px; min-width: 0; flex: 1 1 120px; }
.card select, .card input[type="search"], .history-actions button { border: 1px solid var(--bento-border); border-radius: 8px; padding: 8px; background: var(--bento-card); color: var(--bento-text); max-width: 100%; }
.retained-logs, .attempt-history, .browser-snapshots { overflow-wrap: anywhere; min-width: 0; }
.retained-logs p, .attempt-history p, .browser-snapshots p { color: var(--bento-text-secondary); line-height: 1.6; }
.history-records { width: 100%; border-collapse: collapse; table-layout: fixed; color: var(--bento-text); }
.history-records caption { text-align: left; font-weight: 600; padding-block: 12px; }
.history-records th, .history-records td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--bento-border); vertical-align: top; overflow-wrap: anywhere; }
.log-model-counts { font-weight: 600; }
@container log-email-card (max-width: 499px) {
  .send-grid { grid-template-columns: minmax(0, 1fr); }
  .send-card { min-width: 0; overflow-wrap: anywhere; }
  .history-records, .history-records tbody, .history-records tr, .history-records td { display: block; width: auto; }
  .history-records thead { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); }
  .history-records tr { border: 1px solid var(--bento-border); border-radius: 10px; margin-block: 12px; padding: 8px; }
  .history-records td { display: grid; grid-template-columns: minmax(80px, 35%) minmax(0, 1fr); gap: 8px; }
  .history-records td::before { content: attr(data-label); font-weight: 600; }
}
@container log-email-card (max-width: 279px) {
  .native-tabs { display: block; }
  .card .tabs { display: none !important; }
  .history-records td { grid-template-columns: 1fr; }
  .history-actions button { width: 100%; }
}

${createUiV3({ language: this._lang }).css}
:host(.bento-dark) .ht-result-state--not_checked,
:host(.bento-dark) .ht-result-state--no_data { color:var(--bento-text-secondary, #d6d3d1); }
.legacy-result { line-height:1.6; }
${_LOG_RECORD_CSS}
.server-schedules { min-width: 0; overflow-wrap: anywhere; }
.server-schedules h3, .server-schedules h4 { margin: 12px 0 8px; }
.server-schedule-list, .server-schedule-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.server-schedule-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.server-schedules button, .server-schedules input:not([type="checkbox"]), .server-schedules select {
  min-height: 44px; min-width: 44px; box-sizing: border-box; font: inherit;
  border: 1px solid var(--bento-border); border-radius: 8px; color: var(--bento-text); background: var(--bento-bg);
}
.server-schedules button { padding: 8px 12px; cursor: pointer; }
.server-schedules button:disabled { cursor: default; color: var(--bento-text-secondary); }
.server-schedules button:focus-visible, .server-schedules input:focus-visible, .server-schedules select:focus-visible { outline: 3px solid var(--log-email-link); outline-offset: 2px; }
.server-schedule-fields label { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.server-schedule-fields input:not([type="checkbox"]), .server-schedule-fields select { width: 100%; padding: 8px; }
.server-schedule-fields .schedule-checkbox { flex-direction: row; align-items: center; min-height: 44px; cursor: pointer; }
.schedule-checkbox input { width: 24px; height: 24px; }
.schedule-editor { min-width: 0; margin: 12px 0; border: 1px solid var(--bento-border); border-radius: 8px; }
.schedule-result { font-weight: 600; color: var(--bento-text); }
.schedule-legacy-warning { color: var(--log-email-warning); }
.server-schedules dl { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 8px; }
.server-schedules dd { margin: 0; }
@container log-email-card (max-width: 499px) {
  .server-schedule-list, .server-schedule-fields, .server-schedules dl { grid-template-columns: minmax(0, 1fr); }
  .server-schedule-actions button { flex: 1 1 150px; }
}
</style>

      <ha-card class="card">
        ${this._layout?.show_header === false ? '' : logWindow ? `<div class="header" style="flex-wrap:wrap;row-gap:6px">
${headerTitle}
          <p class="header-window" data-log-window style="flex:1 0 100%;margin:0;font-size:13px;line-height:1.4;font-weight:600;color:var(--bento-text);overflow-wrap:anywhere">${logWindow.html}</p>
          <span class="header-badge"${logView ? ' data-log-current' : ''} style="margin-left:0;background:var(--bento-bg-2);color:var(--bento-text)">${badgeLabel}</span>
        </div>` : `<div class="header">
${headerTitle}
          <span class="header-badge" style="background:var(--bento-bg-2);color:var(--bento-text)">${statusLabel}</span>
        
        </div>`}

        <label class="native-tabs" for="log-tab-select">${this._lang === 'pl' ? 'Widok' : 'View'}<select id="log-tab-select">${tabs.map(t => `<option value="${t.id}" ${this._activeTab === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}</select></label>
        <div class="tabs" aria-label="${this._lang === 'pl' ? 'Widok' : 'View'}">
          ${tabs.map(t => `
            <button type="button" class="tab-btn ${this._activeTab === t.id ? 'active' : ''}" data-tab="${t.id}" aria-pressed="${this._activeTab === t.id}">
              ${t.icon} ${t.label}
            </button>
          `).join('')}
        </div>

        <div class="content" tabindex="-1" role="region" aria-label="${_esc(tabs.find(tab => tab.id === this._activeTab)?.label || this._t.overview)}">
          ${tabContent}
        </div>
        ${this._hass?.user?.is_admin && this._config?.show_support !== false && !logEmailSupportDismissed() ? OWN_SUPPORT_FOOTER : ''}
      </ha-card>
    `;

    this.shadowRoot.querySelector('.support-dismiss')?.addEventListener('click', () => {
      try { localStorage.setItem(LOG_EMAIL_SUPPORT_KEY, '1'); } catch (_) {}
      this.shadowRoot.querySelector('.donate-section[data-source="own-card"]')?.remove();
    });

    // Restore tabs scroll position
    if (this._tabsScrollLeft) {
      requestAnimationFrame(() => {
        const tabsEl = this.shadowRoot.querySelector('.tabs');
        if (tabsEl) tabsEl.scrollLeft = this._tabsScrollLeft;
      });
    }

    // Bind events
    this.shadowRoot.querySelectorAll('.tab-btn').forEach(el => {
      el.addEventListener('click', (e) => {
        const tabsEl = this.shadowRoot.querySelector('.tabs');
        this._tabsScrollLeft = tabsEl ? tabsEl.scrollLeft : 0;
        this.setActiveTab(e.currentTarget.dataset.tab);
        history.replaceState(null, '', location.pathname + '#' + this._toolId + '/' + this._activeTab);
      });
    });

    const tabSelect = this.shadowRoot.getElementById('log-tab-select');
    tabSelect?.addEventListener('change', event => this.setActiveTab(event.target.value));
    this.shadowRoot.getElementById('history-refresh')?.addEventListener('click', () => this._refreshAttemptHistory());
    this.shadowRoot.getElementById('history-discard')?.addEventListener('click', () => this._discardAttemptHistory());
    this.shadowRoot.getElementById('log-refresh')?.addEventListener('click', () => this._fetchLogData());
    const search = this.shadowRoot.getElementById('log-search');
    const updateSearch = event => {
      if (event.isComposing) return;
      this._logFilters = { ...this._logFilters, search: event.target.value };
      this._renderSearchResults();
    };
    search?.addEventListener('input', updateSearch);
    search?.addEventListener('compositionend', updateSearch);
    for (const key of ['severity', 'source', 'period']) {
      this.shadowRoot.getElementById('log-' + key)?.addEventListener('change', event => {
        if (key === 'source') this._selectedLogSourceLabel = event.target.selectedOptions[0]?.textContent || null;
        this._logFilters = { ...this._logFilters, [key]: event.target.value };
        this._render();
      });
    }

    for (const chip of this.shadowRoot.querySelectorAll('[data-log-clear-filter]')) {
      chip.addEventListener('click', () => {
        const key = chip.dataset.logClearFilter;
        if (!['severity', 'source', 'period'].includes(key)) return;
        this._logFilters = { ...this._logFilters, [key]: key === 'period' ? '24h' : 'all' };
        this._render();
        this._focusFilterAfterPaint('log-' + key);
      });
    }

    // btn-refresh removed

    const btnRefreshPreview = this.shadowRoot.getElementById('btn-refresh-preview');
    if (btnRefreshPreview) btnRefreshPreview.addEventListener('click', () => this._mailPreview.previewMail(this._mailSelection()));
    for (const [id, key] of [['mail-cadence', '_mailCadence'], ['mail-period-mode', '_mailPeriodMode']]) {
      const field = this.shadowRoot.getElementById(id);
      if (field) { field.disabled = !!this._emailRequest; field.addEventListener('change', () => { this[key] = field.value; this._mailPreview.clearPreview(); this._render(); }); }
    }
    this._bindMailFrame('manual-mail-frame', this._mailPreview.model().preview);
    this._bindMailFrame('schedule-mail-frame', this._serverSchedules.model().preview);

    this._bindServerSchedules();

    // Legacy automation toggle buttons
    const btnDailyToggle = this.shadowRoot.getElementById('btn-daily-toggle');
    if (btnDailyToggle) btnDailyToggle.addEventListener('click', () => this._toggleAutomation('automation.ha_tools_log_email_daily'));
    const btnWeeklyToggle = this.shadowRoot.getElementById('btn-weekly-toggle');
    if (btnWeeklyToggle) btnWeeklyToggle.addEventListener('click', () => this._toggleAutomation('automation.ha_tools_log_email_weekly'));

    

    const btnSmtpTest = this.shadowRoot.getElementById('btn-smtp-test');
    if (btnSmtpTest) {
      btnSmtpTest.addEventListener('click', () => this._testSmtp());
    }
    const btnSendDaily = this.shadowRoot.getElementById('btn-send-daily');
    if (btnSendDaily) btnSendDaily.addEventListener('click', () => this._sendEmailNow('daily'));

    this.shadowRoot.getElementById('btn-send-monthly')?.addEventListener('click', () => this._sendEmailNow('monthly'));
    const btnSendWeekly = this.shadowRoot.getElementById('btn-send-weekly');
    if (btnSendWeekly) btnSendWeekly.addEventListener('click', () => this._sendEmailNow('weekly'));

    // FUNC-2: Polling toggle
    const btnPollToggle = this.shadowRoot.getElementById('btn-poll-toggle');
    if (btnPollToggle) {
      btnPollToggle.addEventListener('click', () => {
        if (this._pollingEnabled) { this._stopPolling(); } else {
          const sel = this.shadowRoot.getElementById('poll-interval');
          if (sel) this._pollingIntervalSec = parseInt(sel.value) || 60;
          this._startPolling();
        }
        this._render();
      });
    }
    const pollIntervalSel = this.shadowRoot.getElementById('poll-interval');
    if (pollIntervalSel) {
      pollIntervalSel.addEventListener('change', (e) => {
        this._pollingIntervalSec = parseInt(e.target.value) || 60;
        if (this._pollingEnabled) { this._startPolling(); }
        this._savePollingConfig();
      });
    }

    for (const element of this.shadowRoot.querySelectorAll('details[data-log-disclosure-key]')) {
      const key = element.dataset.logDisclosureKey;
      if (this._disclosures.has(key)) element.open = this._disclosures.get(key);
      // A new result keeps its focus anchor reachable; later user collapse stays respected.
      if (key === 'legacy' && (newLegacyResult || this._legacyRequest || focusId?.startsWith('btn-daily-') || focusId?.startsWith('btn-weekly-'))) element.open = true;
    }
    if (focusId) {
      const target = this.shadowRoot.getElementById(focusId) || (focusId.startsWith('schedule-') ? this.shadowRoot.getElementById('schedule-refresh') : null);
      target?.focus({ preventScroll: true });
      if (focusSelection && target?.setSelectionRange) try { target.setSelectionRange(...focusSelection); } catch (_) {}
    }
    else if (focusTab) {
      const tab = [...this.shadowRoot.querySelectorAll('[data-tab]')].find(el => el.dataset.tab === focusTab);
      const target = tab?.getBoundingClientRect().width ? tab : this.shadowRoot.getElementById('log-tab-select');
      target?.focus({ preventScroll: true });
    }

    _bindLogRecords(this, disclosureFocus ? null : recordFocus);
    if (disclosureFocus) {
      const element = [...this.shadowRoot.querySelectorAll('details[data-log-disclosure-key]')].find(node => node.dataset.logDisclosureKey === disclosureFocus);
      const record = element?.parentElement?.closest('.ht-log-records > details');
      if (record) record.open = true;
      element?.querySelector('summary')?.focus({ preventScroll: true });
    }
    const scheduleModel = this._serverSchedules.model();
    if (this._scheduleSaveFocus && !scheduleModel.writing && !scheduleModel.reading) {
      const ownerRoot = this.getRootNode(), active = ownerRoot.activeElement;
      if (!active || active === this || active === this.ownerDocument.body) {
        const rows = scheduleModel.rows.filter(row => row.kind === 'log_digest');
        const index = rows.findIndex(row => row.id === this._scheduleSaveFocus);
        const target = scheduleModel.status.reason === 'saved' && index >= 0 ?
          this.shadowRoot.getElementById('schedule-edit-' + index) : this.shadowRoot.getElementById('schedule-save');
        if (target && !target.disabled) target.focus({ preventScroll: true });
      }
      this._scheduleSaveFocus = null;
    }
    this._restoreActionFocus();

  }

  _renderSearchResults() {
    // Keep the native input node mounted during typing. Replacing it inside
    // the input event can drop subsequent keys in real nested shadow roots.
    const root = this.shadowRoot, current = root.querySelector('[data-log-search-results]');
    if (!current) return;
    for (const detail of current.querySelectorAll('details[data-log-disclosure-key]'))
      this._disclosures.set(detail.dataset.logDisclosureKey, detail.open);
    _rememberLogRecords(this);
    _disconnectLogRecords(this);
    const template = this.ownerDocument.createElement('template');
    template.innerHTML = this._renderRetainedLogs();
    const next = template.content.querySelector('[data-log-search-results]');
    if (!next) return;
    current.replaceWith(next);
    for (const detail of next.querySelectorAll('details[data-log-disclosure-key]'))
      if (this._disclosures.has(detail.dataset.logDisclosureKey)) detail.open = this._disclosures.get(detail.dataset.logDisclosureKey);
    _bindLogRecords(this, null);
    const model = this._retainedModel();
    const errors = model.rows.filter(row => ['ERROR', 'CRITICAL'].includes(row.level)).length;
    const warnings = model.rows.filter(row => row.level === 'WARNING').length;
    const unavailable = !this._logData || this._logData.unavailable || model.unavailable;
    const status = unavailable ? (this._lang === 'pl' ? 'Niedostępne' : 'Unavailable') :
      errors ? this._countLabel(errors, 'error') : warnings ? this._countLabel(warnings, 'warning') :
      model.partial ? (this._lang === 'pl' ? 'Częściowe dane' : 'Partial data') :
      (this._lang === 'pl' ? 'Brak zachowanych problemów' : 'No retained problems');
    const badge = root.querySelector('.header-badge');
    if (badge) badge.textContent = badge.hasAttribute('data-log-current') ? this._currentLogLabel(status) : status;
  }

  _renderRetainedLogs() {
    const pl = this._lang === 'pl', model = this._retainedModel();
    const format = this._formatUi();
    const rangeDate = stamp => stamp == null ? '—' : format.pointLabel(stamp) || '—';
    const rawDate = stamp => stamp == null || !Number.isFinite(stamp) ? '—' : new Date(stamp).toISOString();
    const select = (key, label, options) => `<label for="log-${key}">${label}<select id="log-${key}">${options.map(([value, text]) =>
      `<option value="${_esc(value)}" ${this._logFilters[key] === value ? 'selected' : ''}>${_esc(text)}</option>`).join('')}</select></label>`;
    const severities = [...new Set(['ERROR', 'CRITICAL', 'WARNING', ...model.severities, this._logFilters.severity])].filter(value => value !== 'all');
    const sources = [...model.sources];
    const selectedSource = sources.find(([value]) => value === this._logFilters.source);
    if (selectedSource) this._selectedLogSourceLabel = selectedSource[1];
    if (this._logFilters.source !== 'all' && !selectedSource) sources.push([this._logFilters.source,
      (this._selectedLogSourceLabel ? this._selectedLogSourceLabel + ' — ' : '') + (pl ? 'Wybrane źródło (brak w tym okresie)' : 'Selected source (absent in this period)')]);
    const list = createListUi(this._hass?.locale?.language || this._hass?.language || navigator.language || 'en');
    sources.sort((a, b) => list.compare(a[1], b[1]) || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const periods = [['24h', '24 h'], ['7d', pl ? '7 dni' : '7 days'], ['30d', pl ? '30 dni' : '30 days']];
    const filterLabels = { severity: pl ? 'Poziom' : 'Severity', source: pl ? 'Źródło' : 'Source', period: pl ? 'Okres' : 'Period' };
    const activeFilters = ['severity', 'source', 'period'].filter(key => this._logFilters[key] !== (key === 'period' ? '24h' : 'all'));
    const filterValue = key => key === 'source' ? sources.find(([value]) => value === this._logFilters.source)?.[1] :
      key === 'period' ? periods.find(([value]) => value === this._logFilters.period)?.[1] : this._logFilters[key];
    const labels = pl ? ['Poziom', 'Źródło', 'Ostatnie wystąpienie', 'Komunikat', 'Wystąpienia (HA)'] :
      ['Severity', 'Source', 'Last occurrence', 'Message', 'Occurrences (HA)'];
    return `<section class="retained-logs" aria-label="${pl ? 'Zachowany dziennik' : 'Retained log'}">
      <div class="log-filters">
        <label for="log-search">${pl ? 'Szukaj w dzienniku' : 'Search logs'}<input type="search" id="log-search" value="${_esc(this._logFilters.search || '')}" autocomplete="off"></label>
        ${select('severity', pl ? 'Poziom' : 'Severity', [['all', pl ? 'Wszystkie' : 'All'], ...severities.map(value => [value, value])])}
        ${select('source', pl ? 'Źródło' : 'Source', [['all', pl ? 'Wszystkie źródła' : 'All sources'], ...sources])}
        ${select('period', pl ? 'Zachowany okres' : 'Retained period', periods)}
        <button type="button" class="refresh-btn" id="log-refresh">${this._t.refreshData}</button>
      </div>
      <div class="log-filter-chips">${activeFilters.map(key => `<button type="button" data-log-clear-filter="${key}" aria-label="${_esc((pl ? 'Zresetuj filtr' : 'Reset filter') + ': ' + filterLabels[key] + ' — ' + filterValue(key))}">${_esc(filterLabels[key])}: ${_esc(filterValue(key))} <span aria-hidden="true">×</span></button>`).join('')}</div>
      <div data-log-search-results>
      <div class="log-model-counts">
        <div data-log-metric="unique">${this._countLabel(model.unavailable ? '—' : model.unique, model.partial ? 'current snapshot row' : 'unique problem')}</div>
        <div data-log-metric="occurrences">${this._countLabel(model.unavailable || model.occurrences == null ? '—' : model.occurrences, 'occurrence')}</div>
        ${model.filteredUnique > model.unique ? `<div data-log-metric="shown">${pl ? 'pokazano' : 'shown'} ${model.unique}/${model.filteredUnique} (${pl ? 'limit karty' : 'card cap'})</div>` : ''}
      </div>
      ${this._loading ? `<p role="status">${this._t.loading}</p>` : ''}
      ${!model.rows.length ? `<p role="status">${pl ? 'Brak zachowanych wpisów dla wybranego okresu i filtrów.' : 'No retained entries for the selected period and filters.'}</p>` :
        `<table class="history-records" role="table"><caption>${pl ? 'Wyświetlone problemy' : 'Displayed problems'} (${model.unique})</caption><thead role="rowgroup"><tr role="row">${labels.map(label => `<th scope="col" role="columnheader">${label}</th>`).join('')}</tr></thead><tbody role="rowgroup">
        ${model.rows.map(row => `<tr role="row" data-log-identity="${_esc(row.identity)}">${[row.level, row.domain, row.when ? rangeDate(Date.parse(row.when)) : '—', row.message, row.count ?? '—'].map((value, i) => `<td role="cell" data-label="${labels[i]}">${i === 3 && String(value ?? '').length > 320 ? `<span data-log-excerpt>${_esc(_logDigestExcerptP2(value))}</span><details data-log-disclosure-key="log-message-${_esc(row.identity)}"><summary>${pl ? 'Pełne zachowane szczegóły' : 'Full retained details'}</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%;user-select:text;-webkit-user-select:text">${_esc(value)}</pre></details>` : _esc(value)}${i === 2 && row.when ? `<details data-log-disclosure-key="log-time-${_esc(row.identity)}"><summary>${pl ? 'Surowy czas' : 'Raw time'}</summary><p>${_esc(row.when)}</p></details>` : ''}</td>`).join('')}</tr>`).join('')}
        </tbody></table>`}
      <p data-log-source-summary>${pl ? 'Źródło' : 'Source'}: ${_esc(model.source)} · ${pl ? 'Wybrany okres' : 'Selected period'}: ${_esc(model.period)} · ${pl ? 'Zaobserwowany zakres' : 'Observed retained range'}: ${_esc(rangeDate(model.first))} — ${_esc(rangeDate(model.last))} · ${pl ? 'Pokazano / limit' : 'Shown / cap'}: ${model.unique} / ${model.cap} · ${pl ? 'Strefa widoku' : 'Display timezone'}: ${_esc(format.timeZone)} · ${model.unavailable ? (pl ? 'Dane niedostępne' : 'Data unavailable') : model.partial ? (pl ? 'Bieżący odczyt sensora; brak pokrycia historii' : 'Current sensor snapshot; historical coverage unavailable') : (pl ? 'Zachowane agregaty; kompletność historii nieustalona' : 'Retained aggregates; completeness of history unknown')}</p>
      ${model.occurrences == null && !model.unavailable ? `<p role="status">${pl ? 'Liczba wystąpień (HA) nieznana.' : 'HA occurrence count unknown.'}</p>` : ''}
      ${model.partial ? `<p role="status">${!this._logData || this._logData.unavailable ? (pl ? 'Dane dziennika niedostępne lub jeszcze niesprawdzone. Nie pokazujemy wcześniejszych wierszy.' : 'Log data unavailable or not checked yet. Previous rows are not shown.') : (pl ? 'Częściowe dane — tylko bieżący odczyt sensora. Nie stanowi historii dla wybranego zachowanego okresu.' : 'Partial — current sensor snapshot only. This cannot establish the selected retained period.')}</p>` : ''}
      ${model.undated?.length ? `<details data-log-disclosure-key="undated"><summary>${pl ? 'Nieznany czas · poza liczbami okresu' : 'Unknown time · outside period counts'} (${model.undated.length})</summary><ul>${model.undated.slice(0,model.cap).map(row => `<li>${_esc(row.level)} · ${_esc(row.domain)} · ×${_esc(row.count ?? '—')}: <span>${_esc(_logDigestExcerptP2(row.message))}</span>${row.message.length > 320 ? `<details data-log-disclosure-key="undated-message-${_esc(row.identity)}"><summary>${pl ? 'Pełne zachowane szczegóły' : 'Full retained details'}</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;user-select:text;-webkit-user-select:text">${_esc(row.message)}</pre></details>` : ''}</li>`).join('')}</ul>${model.undated.length>model.cap?`<p>${pl ? 'Pokazano' : 'Shown'} ${model.cap}/${model.undated.length}</p>`:''}</details>` : ''}
      <details data-log-disclosure-key="retained"><summary>${pl ? 'Źródło, zakres i ograniczenia' : 'Source, range and limitations'}</summary>
      <p class="log-filter-scope">${pl ? 'Filtry dotyczą tylko tej listy. Nie zmieniają podglądu emaila, wysyłki ani harmonogramów.' : 'Filters apply only to this list. They do not change the email preview, sends or schedules.'}</p>
      <p>${pl ? 'Źródło' : 'Source'}: ${_esc(model.source)}. ${pl ? 'Limit' : 'Limit'} max_entries: ${model.cap}. ${pl ? 'Wybrany okres' : 'Selected period'}: ${_esc(model.period)}.</p>
      <p>${pl ? 'Pierwszy zachowany' : 'First retained'}: ${_esc(rangeDate(model.first))} · ${pl ? 'Ostatni zachowany' : 'Last retained'}: ${_esc(rangeDate(model.last))}</p>
      <p>${model.partial && (!this._logData || this._logData.unavailable) ? (pl ? 'Dane dziennika niedostępne lub jeszcze niesprawdzone. Nie pokazujemy wcześniejszych wierszy.' : 'Log data unavailable or not checked yet. Previous rows are not shown.') : model.partial ? (pl ? 'Częściowe dane — tylko bieżący odczyt sensora. Nie stanowi historii dla wybranego zachowanego okresu.' : 'Partial — current sensor snapshot only. This cannot establish the selected retained period.') :
        (pl ? 'Zachowane dane Home Assistant, nie pełna historia. Okres filtruje ostatni znany czas. Licznik HA może obejmować wcześniejsze powtórzenia; nie dowodzi liczby wystąpień wyłącznie w tym okresie.' :
        'Home Assistant retained data, not a complete history. The period filters the last known time. HA aggregate counts can include older repetitions; they do not establish occurrences exclusively within this period.')}</p>
      <p>ISO: ${_esc(rawDate(model.first))} — ${_esc(rawDate(model.last))}</p></details>
      </div>
    </section>`;


  }

  _renderHistory() {
    const pl = this._lang === 'pl';
    const labels = pl ? ['Czas odczytu', 'Błędy (wpisy)', 'Ostrzeżenia (wpisy)', 'Razem (wpisy)'] :
      ['Read time', 'Errors (entries)', 'Warnings (entries)', 'Total (entries)'];
    const rows = (Array.isArray(this._logHistory) ? this._logHistory : []).filter(row => row && typeof row.ts === 'string' &&
      Number.isFinite(Date.parse(row.ts)) && Date.parse(row.ts) <= Date.now() && ['errors', 'warnings', 'total'].every(key => Number.isSafeInteger(row[key]) && row[key] >= 0)).slice(0, 24);
    return this._attemptHistory.render(this._lang) + `<section class="browser-snapshots">
      <h3>${pl ? 'Odczyty dziennika w sesji przeglądarki' : 'Browser session log snapshots'} (${rows.length})</h3>
      ${createUiV3({ language: this._lang }).sourceSummary([
        pl ? 'Źródło: lokalna sesja przeglądarki' : 'Source: local browser session',
        pl ? 'Zakres: maks. 24 odczyty w sesji' : 'Range: at most 24 snapshots in the session',
        pl ? 'Pokrycie: tylko odczyty lokalne, nie pełna historia' : 'Coverage: local snapshots only, not a complete history'
      ], _esc)}
      <details data-log-disclosure-key="snapshots-source"><summary>${pl ? 'Źródło, zakres i ograniczenia' : 'Source, range and limitations'}</summary>
      <p>${pl ? 'Lokalne liczniki odczytów, nie próby SMTP ani dowód dostarczenia. Maksymalnie 24 odczyty w sesji przeglądarki.' :
        'Local read counts, not SMTP attempts or evidence of delivery. At most 24 snapshots in the browser session.'}</p></details>
      ${this._browserCountsLegacy ? `<p role="status">${pl ? ' Starsze liczniki nie mają potwierdzonej tożsamości użytkownika.' : ' Legacy counts have no confirmed user identity.'}</p>` : ''}
      ${rows.length ? `<table class="history-records" role="table"><caption>${pl ? 'Lokalne odczyty liczników' : 'Local count snapshots'}</caption><thead role="rowgroup"><tr role="row">${labels.map(label => `<th scope="col" role="columnheader">${label}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows.map(row =>
        `<tr role="row" data-snapshot-key="${_logSnapshotKey(this,row)}">${[this._formatUi().pointLabel(row.ts) || '—' , row.errors, row.warnings, row.total].map((value, i) => `<td role="cell" data-label="${labels[i]}">${_esc(value)}${i === 0 ? `<details data-log-disclosure-key="snapshot-time-${_logSnapshotKey(this,row)}"><summary>${pl ? 'Surowy czas' : 'Raw time'}</summary><p>${_esc(row.ts)}</p></details>` : ''}</td>`).join('')}</tr>`).join('')}</tbody></table>` :
        `<p>${pl ? 'Brak lokalnych odczytów.' : 'No local snapshots.'}</p>`}
    </section>`;
  }

  connectedCallback() {
    this._syncTheme(this._hass);
    this._bindEmailContext();
    // Lovelace can reattach the same card without assigning hass again.
    this._attemptHistory.setContext(this._hass);
    this._serverSchedules.setContext(this._hass);
    this._mailPreview.setContext(this._hass);
    if (this._hass) this._render();
    this._ensureInitialLogData();
  }

  disconnectedCallback() {
    this._unbindSmall?.(); this._unbindSmall = null; this._lastSmallHtml = null; this._sendConfirm = null;
    this._cancelFilterFocus();
    this._invalidateEmailResults();
    this._unbindEmailContext();
    _disconnectLogRecords(this);
    this._logRecordWidths?.clear();
    this._dataEpoch++;
    this._logReadToken++;
    this._initialLogSettled = false;
    this._loading = false;
    this._retainedLogs = null;
    this._logData = null;
    this._logHistory = [];
    this._attemptHistory.discard();
    this._serverSchedules.discard();
    this._mailPreview.discard();
    this._scheduleSaveFocus = null;
    this.shadowRoot.innerHTML = '';
    if (this._pollingTimer) {
      clearInterval(this._pollingTimer);
      this._pollingTimer = null;
    }
  }

  setActiveTab(tabId) {
    if (!this._visibleTabs().includes(tabId)) return;
    if (tabId !== this._activeTab) this._clearActionFocus();
    this._activeTab = tabId;
    if (tabId === 'send') this._loadCentralRecipient();
    this._render();
  }
}

LOG_LAYOUT_API.registerCardOnce(window, 'ha-log-email', HALogEmail, { type: 'ha-log-email', name: 'Log Email Summary', description: 'Email digest of HA errors and warnings', preview: false });

window.customElements.whenDefined('ha-log-email').then(() => {
  console.log('[ha-log-email] v4.10.2 registered');
});

// Visual editor: Home Assistant's own form with the shared layout schema
// (size, title, recipient, tabs, appearance, interactions). mergeEditorValue
// keeps the saved YAML minimal; keys the form does not own are kept.
const LOG_FORM_DEFAULTS = ['show_header', 'show_support', 'show_icon', 'show_name', 'show_state', 'appearance', 'accent', 'tabs', 'default_tab', 'quick_actions'];
class HaLogEmailEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._config = {};
  }
  setConfig(config) {
    this._config = { ...(config || {}) };
    this._render();
  }
  set hass(hass) {
    this._hass = hass;
    this._render();
  }
  _language() { return /^pl(?:[-_]|$)/i.test(this._hass?.locale?.language || this._hass?.language || navigator.language || '') ? 'pl' : 'en'; }
  _schema(language) {
    // Log Email has no help panel, so show_help is not offered.
    return LOG_LAYOUT_API.editorSchema(LOG_LAYOUT, { language, config: this._config }).map(item => item.name === 'content_group'
      ? { ...item, schema: item.schema.filter(field => field.name !== 'show_help') } : item);
  }
  // Defaults are shown as values so toggles and lists start in their real state.
  _formData() {
    let normalized = {};
    try { normalized = LOG_LAYOUT_API.normalizeCardLayoutConfig(this._config, LOG_LAYOUT); } catch (_) { /* invalid YAML keeps its own message */ }
    const data = { ...this._config };
    for (const key of LOG_FORM_DEFAULTS) if (data[key] === undefined && normalized[key] !== undefined) data[key] = normalized[key];
    for (const key of ['tap_target', 'hold_action', 'double_tap_action']) if (data[key] === undefined && typeof normalized[key] === 'string') data[key] = normalized[key];
    return data;
  }
  _render() {
    const language = this._language();
    let form = this.shadowRoot.querySelector('ha-form');
    if (!form) {
      this.shadowRoot.innerHTML = '<style>:host{display:block}</style>';
      form = document.createElement('ha-form');
      form.addEventListener('value-changed', event => {
        event.stopPropagation();
        const config = LOG_LAYOUT_API.mergeEditorValue(this._config, event.detail?.value || {}, LOG_LAYOUT);
        this._config = config;
        this._render();
        this.dispatchEvent(new CustomEvent('config-changed', { detail: { config: { ...config } }, bubbles: true, composed: true }));
      });
      this.shadowRoot.append(form);
    }
    const labels = { ...LOG_LAYOUT_API.editorLabels(language),
      email_recipient: language === 'pl' ? 'Odbiorca e-mail (puste = ustawienie centralne)' : 'Email recipient (empty = central setting)' };
    form.hass = this._hass;
    form.data = this._formData();
    form.schema = this._schema(language);
    form.computeLabel = item => labels[item.name] ?? item.name;
  }
  connectedCallback() { this._render(); }
}
LOG_LAYOUT_API.registerCardOnce(window, 'ha-log-email-editor', HaLogEmailEditor, null);

})();

'use strict';
// Every card in the bundle registers once in the card picker, whatever loads first.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { readableBundle } = require('./helpers/readable-bundle.cjs');

const file = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const TYPES = ['ha-energy-email', 'ha-log-email', 'ha-smart-reports'];

function load(order, preset) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  window.console.info = () => {}; window.console.log = () => {}; window.console.warn = () => {};
  if (preset) window.customCards = preset;
  for (const name of order) assert.doesNotThrow(() => window.eval(file(name)), name);
  const counts = Object.fromEntries(TYPES.map(type => [type, window.customCards.filter(card => card && card.type === type).length]));
  dom.window.close();
  return counts;
}

for (const order of [
  ['ha-tools-email-reports.js', 'ha-tools-email-reports.js'],
  ['ha-tools-email-reports.js', 'ha-log-email.js', 'ha-energy-email.js', 'ha-smart-reports.js'],
  ['ha-log-email.js', 'ha-energy-email.js', 'ha-smart-reports.js', 'ha-tools-email-reports.js'],
]) test(`card picker lists each card once: ${order.join(' then ')}`, () => {
  assert.deepEqual(load(order), { 'ha-energy-email': 1, 'ha-log-email': 1, 'ha-smart-reports': 1 });
});

test('card picker registration tolerates foreign entries from other resources', () => {
  assert.deepEqual(load(['ha-tools-email-reports.js'], [null, { type: 'ha-log-email', name: 'Log Email Summary' }]),
    { 'ha-energy-email': 1, 'ha-log-email': 1, 'ha-smart-reports': 1 });
});

// 4.10.3: the bundle and a standalone Smart Reports resource of the same version (4.4.3) load in
// either order without an error or a "was not loaded … already defined" console note.
function loadQuiet(order) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const notes = [];
  window.console.info = () => {}; window.console.log = () => {};
  window.console.warn = (...args) => notes.push(['warn', args.join(' ')]);
  window.console.error = (...args) => notes.push(['error', args.join(' ')]);
  window.addEventListener('error', event => notes.push(['uncaught', String(event.message)]));
  for (const name of order) assert.doesNotThrow(() => window.eval(file(name)), name);
  const version = window.customElements.get('ha-smart-reports').version;
  dom.window.close();
  return { notes, version };
}

for (const order of [
  ['ha-smart-reports.js', 'ha-tools-email-reports.js'],
  ['ha-tools-email-reports.js', 'ha-smart-reports.js'],
]) test(`bundle and standalone Smart Reports of the same version coexist silently: ${order.join(' then ')}`, () => {
  const bundledVersion = readableBundle().match(/const SMART_REPORTS_VERSION = '([^']+)'/)[1];
  assert.equal(bundledVersion, file('ha-smart-reports.js').match(/const SMART_REPORTS_VERSION = '([^']+)'/)[1]);
  const { notes, version } = loadQuiet(order);
  assert.equal(version, bundledVersion);
  assert.deepEqual(notes, []);
});

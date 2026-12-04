'use strict';
// Every card in the bundle registers once in the card picker, whatever loads first.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');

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

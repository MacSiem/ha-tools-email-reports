// Runtime render smoke (jsdom) — instantiates this repo's card(s) with a mock hass
// and fails if a card throws or renders nothing. Catches runtime errors that
// `node --check` cannot (e.g. a render() calling an undefined method).
const { JSDOM } = require('jsdom');
const fs = require('fs');
const path = require('path');
const ROOT = process.cwd();

function listCardFiles() {
  const out = [];
  for (const f of fs.readdirSync(ROOT)) {
    if (f.endsWith('.js') && !/editor|\.min\./.test(f)) out.push(path.join(ROOT, f));
  }
  const cc = path.join(ROOT, 'custom_components');
  if (fs.existsSync(cc)) for (const d of fs.readdirSync(cc)) {
    const www = path.join(cc, d, 'www');
    if (fs.existsSync(www)) for (const f of fs.readdirSync(www)) {
      if (f.endsWith('.js') && !/editor|\.min\./.test(f)) out.push(path.join(www, f));
    }
  }
  return out;
}
function tagsIn(code) {
  return [...code.matchAll(/(?:customElements\.define\(|registerCardOnce\(\s*window,)\s*['"]([a-z0-9-]+)['"]/g)]
    .map(m => m[1]).filter(t => !/editor$/.test(t));
}
function mockHass() {
  return {
    states: {}, themes: { darkMode: false, themes: {} }, language: 'en',
    locale: { language: 'en', number_format: 'language', time_format: '24' },
    user: { id: 'u', name: 'Demo', is_admin: true, is_owner: true },
    config: { unit_system: { temperature: 'C' }, version: '2025.6.0' },
    callApi: () => Promise.resolve({}), callService: () => Promise.resolve({}),
    callWS: () => Promise.resolve([]), sendWS: () => Promise.resolve([]),
    formatEntityState: (s) => (s && s.state != null) ? String(s.state) : '',
    formatEntityAttributeValue: () => '',
    connection: {
      subscribeEvents: () => Promise.resolve(() => {}),
      subscribeMessage: () => Promise.resolve(() => {}),
      sendMessagePromise: () => Promise.resolve([]), socket: { readyState: 1 }
    }
  };
}
function stub(window) {
  try { Object.defineProperty(window.navigator, 'language', { configurable: true, get: () => 'en-US' }); } catch (e) {}
  window.requestAnimationFrame = (cb) => setTimeout(() => { try { cb(Date.now()); } catch (e) {} }, 0);
  window.cancelAnimationFrame = () => {};
  window.matchMedia = window.matchMedia || (() => ({ matches: false, media: '', onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } }));
  class RO { observe() {} unobserve() {} disconnect() {} }
  window.ResizeObserver = window.ResizeObserver || RO;
  window.IntersectionObserver = window.IntersectionObserver || RO;
  const store = () => { let m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; }, clear: () => { m = {}; }, key: () => null, get length() { return Object.keys(m).length; } }; };
  try { Object.defineProperty(window, 'localStorage', { configurable: true, value: store() }); } catch (e) {}
  try { Object.defineProperty(window, 'sessionStorage', { configurable: true, value: store() }); } catch (e) {}
}
// ha-energy-email is a thin compatibility wrapper around Energy Optimizer's card (HA Tools 7a).
const COMPAT_SHIMS = new Set(['ha-energy-email']);
const delay = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const files = listCardFiles();
  const forbiddenPersistence = 'window._haToolsPersistence';
  if (files.some(f => fs.readFileSync(f, 'utf8').includes(forbiddenPersistence))) {
    console.error('smoke: residual global persistence singleton');
    process.exit(1);
  }
  const targets = [];
  for (const f of files) {
    const code = fs.readFileSync(f, 'utf8');
    const residual = ['window.HAToolsBentoCSS', '_injectDiscovery', 'HAToolsDiscovery', 'ha-tools-discovery.js'].find(token => code.includes(token));
    if (residual) {
      console.error('smoke: residual global/discovery dependency: ' + residual + ' (' + path.basename(f) + ')');
      process.exit(1);
    }
    for (const t of tagsIn(code)) targets.push({ file: f, tag: t });
  }
  // The served bundle is minified; the readable form comes from the same build (its --check gate proves the served file).
  const bundle = require('child_process').execFileSync(process.execPath, ['scripts/build-bundle.mjs', '--readable'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  for (const sourceName of ['ha-energy-email.js', 'ha-log-email.js', 'ha-smart-reports.js']) {
    const source = fs.readFileSync(path.join(ROOT, sourceName), 'utf8');
    // The bundle holds the shared card layout module once, so each source is bundled without its own copy.
    const bundled = source.replace(/^\/\/ Provenance: ha-tools-shared shared\/ha-tools-card-layout\.js [^\n]*\n\/\/ HA_CARD_LAYOUT_START\n[\s\S]*?\n\/\/ HA_CARD_LAYOUT_END\n/m, '');
    if (!bundle.includes(bundled)) {
      console.error('smoke: source/bundle parity mismatch: ' + sourceName);
      process.exit(1);
    }
  }
  if (bundle.split('// HA_CARD_LAYOUT_START').length !== 2 || bundle.split('function createCardLayoutV1(').length !== 2) {
    console.error('smoke: the bundle must hold the card layout module exactly once');
    process.exit(1);
  }
  if (!targets.length) { console.log('smoke: no custom elements found — skipping'); process.exit(0); }
  let pass = 0; const fail = [];
  for (const t of targets) {
    let problem = null;
    try {
      const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
      const { window } = dom;
      stub(window);
      Object.defineProperty(window, 'HAToolsBentoCSS', {
        configurable: true,
        get() { throw new Error('global Bento CSS must not be read'); },
        set() { throw new Error('global Bento CSS must not be written'); }
      });
      const NativeMutationObserver = window.MutationObserver;
      let documentWideObservers = 0;
      window.MutationObserver = class extends NativeMutationObserver {
        observe(target, options) {
          if (target === window.document.body && options && options.subtree) documentWideObservers++;
          return super.observe(target, options);
        }
      };
      class ForeignCard extends window.HTMLElement {
        constructor() {
          super();
          this.attachShadow({ mode: 'open' });
          this.shadowRoot.innerHTML = '<div data-foreign-marker="true">foreign card</div>';
        }
      }
      window.customElements.define('ha-yaml-checker', ForeignCard);
      const foreign = window.document.createElement('ha-yaml-checker');
      window.document.body.appendChild(foreign);
      const foreignHtml = foreign.shadowRoot.innerHTML;
      let asyncErr = null;
      window.addEventListener('error', e => { asyncErr = asyncErr || (e.error && e.error.message) || e.message; });
      window.onerror = (m) => { asyncErr = asyncErr || m; };
      window.eval(fs.readFileSync(t.file, 'utf8'));
      const el = window.document.createElement(t.tag);
      if (typeof el.setConfig === 'function') el.setConfig({ type: 'custom:' + t.tag });
      el.hass = mockHass();
      window.document.body.appendChild(el);
      el.hass = mockHass();
      await delay(250);
      const len = el.shadowRoot ? el.shadowRoot.innerHTML.length : 0;
      if (!el.shadowRoot) problem = 'no shadowRoot';
      else if (len < 50) problem = 'empty render (len=' + len + ')';
      else if (asyncErr) problem = 'async error: ' + asyncErr;
      else if (foreign.shadowRoot.innerHTML !== foreignHtml) problem = 'foreign HA Tools card was mutated';
      else if (documentWideObservers !== 0) problem = 'document-wide MutationObserver was registered';
      else if (COMPAT_SHIMS.has(t.tag)) { /* compatibility wrapper: contract covered by tests/energy-email-shim.test.cjs */ }
      else {
        const footer = el.shadowRoot.querySelector('.donate-section[data-source="own-card"]');
        const coffee = footer && footer.querySelector('a[href="https://buymeacoffee.com/macsiem"][target="_blank"][rel="noopener noreferrer"]');
        if (el.shadowRoot.querySelectorAll('.donate-section[data-source="own-card"]').length !== 1 || !coffee || footer.querySelectorAll('a').length !== 1) {
          problem = 'card-owned support footer contract is incomplete';
        }
      }
      if (!problem && (t.tag === 'ha-log-email' || t.tag === 'ha-smart-reports')) {
        const visible = () => {
          const footer = el.shadowRoot.querySelector('.donate-section[data-source="own-card"]');
          return Boolean(footer && !footer.hidden);
        };
        if (!visible()) problem = 'admin support link missing';
        el.setConfig({ type: 'custom:' + t.tag, show_support: false });
        if (visible()) problem = 'show_support false did not hide link';
        el.setConfig({ type: 'custom:' + t.tag });
        const guestHass = mockHass(); guestHass.user.is_admin = false;
        el.hass = guestHass;
        if (visible()) problem = 'guest saw support link';
        el.hass = mockHass();
        const dismiss = el.shadowRoot.querySelector('.support-dismiss');
        if (!dismiss) problem = 'admin support dismiss button missing';
        else {
          dismiss.click();
          if (visible() || window.localStorage.getItem(t.tag + '-support-dismissed') !== '1') problem = 'support dismissal was not persisted';
        }
      }
      window.close();
    } catch (e) { problem = (e && e.message) ? e.message : String(e); }
    if (problem) fail.push(`${t.tag}  (${path.basename(t.file)})  -> ${problem}`); else pass++;
  }
  console.log(`smoke: ${targets.length} element(s) | PASS ${pass} | FAIL ${fail.length}`);
  fail.forEach(f => console.log('  FAIL ' + f));
  process.exit(fail.length ? 1 : 0);
})();

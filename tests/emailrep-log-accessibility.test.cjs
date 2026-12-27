'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {JSDOM}=require('jsdom');
function fixture(source,lang,code){
 const dom=new JSDOM('<body></body>',{runScripts:'outside-only',pretendToBeVisual:true,url:'http://localhost/'}),w=dom.window;
 w.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});w.eval(fs.readFileSync(source,'utf8'));
 const card=w.document.createElement('ha-log-email');card.setConfig({type:'custom:ha-log-email',show_support:false});
 const hass={locale:{language:lang},language:lang,user:{id:'admin',is_admin:true},connected:true,states:{},services:{},callWS:async()=>{throw {code}}};
 card._initialLogSettled=true;w.document.body.append(card);card.hass=hass;return {dom,w,card};
}
for(const source of ['ha-log-email.js','ha-tools-email-reports.js'])for(const [lang,code,expected] of [['pl','unauthorized',/Brak uprawnień/],['en','unauthorized',/Permission.*denied/],['pl','request_timeout',/trwał zbyt długo/],['en','connection_lost',/connection.*interrupted/i],['de','forbidden',/Permission.*denied/],['en','other',/could not be read/]])test(`${source} ${lang} ${code}: truthful read status`,async t=>{
 const {dom,card}=fixture(source,lang,code);t.after(()=>dom.window.close());await card._fetchLogData();const text=card.shadowRoot.textContent;assert.match(text,expected);assert.doesNotMatch(text,/No entries for the selected period|Brak wpisów dla wybranego okresu/);
});
for(const source of ['ha-log-email.js','ha-tools-email-reports.js'])test(`${source}: tabs expose selected state and keyboard navigation`,t=>{
 const {dom,w,card}=fixture(source,'en','other');t.after(()=>dom.window.close());const root=card.shadowRoot,first=root.querySelector('[role=tab][aria-selected=true]');assert.equal(first.dataset.tab,'overview');assert.equal(root.querySelector('[role=tabpanel]').getAttribute('aria-labelledby'),first.id);first.focus();first.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.equal(root.activeElement.dataset.tab,'errors');assert.equal(root.activeElement.getAttribute('aria-selected'),'true');assert.equal(root.querySelectorAll('[role=tab][tabindex="0"]').length,1);assert.doesNotMatch(root.querySelector('[role=tablist]').textContent,/\p{Extended_Pictographic}/u);
});
test('pending log read times out visibly without starting another request',async t=>{
 const {dom,w,card}=fixture('ha-log-email.js','en','other');t.after(()=>dom.window.close());let fire,resolve,calls=0;
 w.setTimeout=(fn,ms)=>{if(ms===10000)fire=fn;return 99};w.clearTimeout=()=>{};
 card._hass.callWS=()=>{calls++;return new Promise(done=>{resolve=done})};
 const pending=card._fetchLogData();assert.equal(calls,1);assert.equal(typeof fire,'function');fire();
 assert.match(card.shadowRoot.textContent,/Still waiting for Home Assistant/);assert.equal(card._loading,false);card._fetchLogData();assert.equal(calls,1);
 resolve([]);await pending;assert.doesNotMatch(card.shadowRoot.textContent,/Still waiting for Home Assistant/);
});

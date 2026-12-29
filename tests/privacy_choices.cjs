// Offline DOM stubs. Never create a browser, contact Google or send an ad request.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const source = name => fs.readFileSync(path.join(__dirname, "../static/js", name + ".js"), "utf8");

function simulate(choices = {}) {
  const appended = [], listeners = {}, recent = new Map();
  const location = {protocol:"https:", origin:"https://example.org", hostname:"example.org",
    pathname:"/guides/compress-image-to-target-size", search:"", hash:"",
    reload(){listeners.reloaded=true;}, ...choices.location};
  const panel = {dataset:{}, append(){}, replaceChildren(){}, hidden:true};

  const document = {cookie:"", currentScript:{dataset:{analytics:"test-marker"}},
    getElementById:id=>["guide-privacy", "guide-unit", "guide-consent-status"].includes(id) ? panel : null,
    createElement:()=>({style:{},dataset:{},remove(){this.removed=true;}}), head:{append:el=>appended.push(el)}};
  const window = {addEventListener:(event,handler)=>listeners[event]=handler};
  if (choices.adapter) document.currentScript.dataset.adapter = "/mock-bridge";
  if (choices.blocked) recent.set("qs-block-ads-consent","yes");
  const localStorage = {getItem:key=>{
    if (choices.unavailable) throw Error("Storage unavailable");
    return recent.get(key);
  }};
  if (choices.analytics) recent.set("qs-analytics-consent","yes");
  if (choices.provider) {
    window.__tcfapi = (command, version, callback) => {
      assert.equal(command, "addEventListener");
      assert.equal(version, 2);
      listeners.tcf = callback;
    };
    window.quickShareCMP = {subscribe:cb=>listeners.decision=cb, open:()=>{}};
  }
  vm.runInNewContext(source(choices.ads?"guide-ad":"privacy-choices"),
    {document, window, navigator:choices.navigator || {}, location, localStorage});
  return {appended, listeners, window, recent};
}

for (const opts of [{}, {analytics:true,location:{search:"?private"}}, {analytics:true,location:{hash:"#private"}},
                    {analytics:true,navigator:{globalPrivacyControl:true}}, {ads:true}]) {
  assert.equal(simulate(opts).appended.length,0);
}
const page=simulate({analytics:true});
assert.equal(page.appended.length,1);
page.recent.clear();
page.listeners.storage();
assert.equal(page.window["ga-disable-test-marker"],true);

for (const opts of [{blocked:true},{unavailable:true}]) {
  const veto=simulate({...opts,ads:true,adapter:true});
  assert.equal(veto.appended.length,0);
}
const guide=simulate({ads:true,provider:true});
guide.listeners.decision({status:"pending",googleAdsAllowed:true});
guide.listeners.decision({status:"complete",googleAdsAllowed:false,tcfReady:true});
assert.equal(guide.appended.length,0);
for (let i=0; i<2; i++) guide.listeners.decision({status:"complete",googleAdsAllowed:true,tcfReady:true});
assert.equal(guide.appended.length,0);
guide.listeners.tcf({cmpStatus:"loaded", eventStatus:"tcloaded"}, true);
assert.equal(guide.appended.length,0);
guide.listeners.tcf({}, false);
assert.equal(guide.appended.length,0);
guide.listeners.decision({status:"complete",googleAdsAllowed:false,tcfReady:true});
assert.equal(guide.appended.length,0);
// Opaque, inert markers for event correlation. No real CMP, DOM or network.
const event = {cmpStatus:"loaded",eventStatus:"useractioncomplete",tcString:"offline-A",purpose:{consents:{1:true}}};
const vote = {status:"complete",googleAdsAllowed:true,tcfReady:true,personalized:true,tcString:event.tcString};
guide.listeners.decision({...vote,tcString:"offline-B"});
guide.listeners.tcf(event,true);
assert.equal(guide.appended.length,0);
guide.recent.set("qs-block-personalization-consent","yes");
guide.listeners.decision(vote);
assert.equal(guide.appended.length,0);
guide.listeners.decision({...vote,personalized:false});
guide.listeners.storage({key:"qs-block-personalization-consent",newValue:"yes"});
assert.equal(guide.appended.length,1);
const withdrawal=simulate({ads:true,provider:true});
withdrawal.listeners.tcf(event,true);
withdrawal.listeners.decision(vote);
assert.equal(withdrawal.appended.length,1);
withdrawal.listeners.tcf({...event,tcString:"offline-revoked",purpose:{consents:{1:false}}},true);
assert.equal(withdrawal.appended[0].removed,true);
withdrawal.listeners.decision(vote);
assert.equal(withdrawal.appended.length,1);
guide.recent.set("qs-block-ads-consent","yes");
guide.listeners.storage({key:"qs-block-ads-consent",newValue:"yes"});
assert.equal(guide.listeners.reloaded,undefined);
assert.equal(guide.appended[0].removed,true);
guide.recent.clear();
guide.listeners.storage({key:null});
assert.equal(guide.appended.length,1);
for (const opts of [{location:{hash:"#secret"}},{location:{search:"?key=secret"}},
                    {navigator:{doNotTrack:"1"}},{location:{protocol:"http:"}}]) {
  const privateGuide = simulate({...opts,ads:true,provider:true});
  assert.equal(privateGuide.listeners.tcf,undefined);
  assert.equal(privateGuide.appended.length,0);
}
console.log("Offline analytics, TCF correlation, denial, personalization block and withdrawal passed.");

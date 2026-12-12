'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
function app(initial){
 const storage=new Map(initial?[['lifequest-v1',JSON.stringify(initial)]]:[]),elements=new Map();
 const c={console,URL,URLSearchParams,Blob,Date,Intl,Math,JSON,Map,Set,Promise,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},document:{getElementById:id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',setAttribute:()=>{}});return elements.get(id)},addEventListener:()=>{}},navigator:{},location:{protocol:'http:'},setInterval:()=>{},setTimeout:()=>0,clearTimeout:()=>{},confirm:()=>true};
 c.window=c;c.globalThis=c;c.scrollTo=()=>{};vm.createContext(c);
 for(const file of ['calendar-core.js','calendar.js','journey.js','daily-smart.js','rewards.js','completion.js','schedule.js','smart-rules.js','random-rewards.js','season-theme.js','tag-library.js','journal-layout.js','journey-garden.js','manual-focus.js','behavior.js','behavior-links.js','patterns.js','reflection.js','reminders.js','reminder-rules.js','drive-sync.js','drive-auto.js'])vm.runInContext(read(file),c);
 vm.runInContext(read('index.html').match(/<script>([\s\S]*?)<\/script>/)[1],c);
 return {run:code=>vm.runInContext(code,c),json:code=>JSON.parse(vm.runInContext('JSON.stringify('+code+')',c))};
}
test('registered mature art is local, versioned and precached; missing art retains legacy emoji',()=>{
 const a=app(),assets=a.json('gardenArtAssets'),version=JSON.parse(read('package.json')).version,sw=read('sw.js');
 for(const [id,asset] of Object.entries(assets)){
  assert.ok(a.run('gardenSpecies.some(r=>r[0]==='+JSON.stringify(id)+')'));
  assert.match(asset,/^assets\/garden\/[a-z0-9_-]+\.(svg|webp|png)$/);
  assert.ok(fs.existsSync(path.join(root,asset)));
  assert.ok(sw.includes("'./"+asset+"?v="+version+"'"));
 }
 const art=a.run("gardenVisual('snowdrop')");assert.match(art,/snowdrop\.svg\?v=/);assert.match(art,/onerror="this.hidden=true;this.nextElementSibling.hidden=false"/);assert.match(art,/hidden>🤍/);
 assert.match(a.run("gardenVisual('sunflower')"),/sunflower\.svg\?v=/);
 a.run("delete gardenArtAssets.sunflower");assert.equal(a.run("gardenVisual('sunflower')"),'🌻');
 a.run("gardenArtAssets.sunflower='https://example.com/x.svg'");assert.equal(a.run("gardenVisual('sunflower')"),'🌻');
 a.run("gardenArtAssets.sunflower='assets/garden/../x.svg'");assert.equal(a.run("gardenVisual('sunflower')"),'🌻');
 a.run("gardenSpeciesRow('sunflower')[2]=''");assert.equal(a.run("gardenVisual('sunflower')"),'✦');
});
test('art stays hidden before maturity and is shared by mature surfaces without changing saved IDs',()=>{
 const a=app(),art=/snowdrop\.svg\?v=/;
 a.run("var p={...journeyDefault('雪滴花测试'),plant:'snowdrop',total:10,baseline:8,start:'2020-01-01',gardenSince:'2020-01-01',records:[]};state.journeys=[p];state.gardenCollection=[];state.gardenPending=[]");
 assert.doesNotMatch(a.run('gardenCard(p)'),art);assert.doesNotMatch(a.run('gardenPlantField(p,true)'),art);
 a.run("gardenDex()");assert.doesNotMatch(a.run("el('modal').innerHTML"),art);
 a.run('p.baseline=10;save()');
 assert.match(a.run('gardenCard(p)'),art);assert.match(a.run('gardenPlantField(p,true)'),art);
 assert.match(a.run("journeyProjectSummary(p,{done:10},100)"),art);
 a.run("gardenDex()");assert.match(a.run("el('modal').innerHTML"),art);
 a.run("page='journey';el('modal').innerHTML='';state.gardenPending=['snowdrop'];gardenPresentPending()");
 assert.match(a.run("el('modal').innerHTML"),art);
 const b=app(a.json('state'));assert.equal(b.run('state.journeys[0].plant'),'snowdrop');assert.deepEqual(b.json('state.gardenCollection'),['snowdrop']);assert.match(b.run('gardenCard(state.journeys[0])'),art);
 b.run("gardenArtAssets.rose='assets/garden/snowdrop.svg';state.gardenUnlocked=['rose'];state.gardenCollection=[];gardenShop()");assert.doesNotMatch(b.run("el('modal').innerHTML"),art);
 b.run("state.gardenCollection=['rose'];gardenShop()");assert.match(b.run("el('modal').innerHTML"),art);
});

test('all registered illustrations reveal only at maturity, retain species IDs and show in the correct collection surfaces',()=>{
 const a=app(),ids=a.json('Object.keys(gardenArtAssets)');
 assert.equal(ids.length,51);
 assert.deepEqual(ids.slice().sort(),a.json('gardenSpecies.map(r=>r[0])').sort());
 assert.equal(new Set(a.json('Object.values(gardenArtAssets)')).size,ids.length);
 for(const id of ids){
  const path='assets/garden/'+id+'.svg',markup=read(path);
  assert.match(markup,/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 96 96">/);
  assert.match(markup,/<title>[^<]+<\/title>/);
  assert.doesNotMatch(markup,/<script|<foreignObject|\son\w+\s*=|\b(?:href|src)\s*=/i);
  assert.ok(markup.endsWith('</svg>\n'));
  const q=JSON.stringify(id);
  a.run("var p={...journeyDefault(),plant:"+q+",total:10,baseline:9,start:'2020-01-01',gardenSince:'2020-01-01',records:[]};state.journeys=[p];state.gardenCollection=[];state.gardenPending=[]");
  assert.ok(!a.run('gardenCard(p)').includes(path));
  assert.ok(!a.run('gardenPlantField(p,true)').includes(path));
  assert.ok(!a.run("journeyProjectSummary(p,{done:9},90)").includes(path));
  a.run('gardenDex()');assert.ok(!a.run("el('modal').innerHTML").includes(path));
  a.run('p.baseline=10;save()');
  assert.ok(a.run('gardenCard(p)').includes(path));assert.ok(a.run('gardenPlantField(p,true)').includes(path));
  assert.ok(a.run("journeyProjectSummary(p,{done:10},100)").includes(path));
  a.run('gardenDex()');assert.ok(a.run("el('modal').innerHTML").includes(path));
  if(a.run('gardenSpeciesRow('+q+')[3]')===-2){
   a.run('gardenShop()');assert.ok(a.run("el('modal').innerHTML").includes(path));
  }
  const restored=app(a.json('state'));assert.equal(restored.run('state.journeys[0].plant'),id);
  assert.ok(restored.json('state.gardenCollection').includes(id));assert.ok(restored.run('gardenCard(state.journeys[0])').includes(path));
 }
});

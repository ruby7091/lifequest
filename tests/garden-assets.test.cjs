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
 assert.equal(ids.length,95);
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
  if(a.run('gardenSpeciesRow('+q+')[3]')===-2&&id!==a.run('gardenEchoId')){
   a.run('gardenShop()');assert.ok(a.run("el('modal').innerHTML").includes(path));
  }
  const restored=app(a.json('state'));assert.equal(restored.run('state.journeys[0].plant'),id);
  assert.ok(restored.json('state.gardenCollection').includes(id));assert.ok(restored.run('gardenCard(state.journeys[0])').includes(path));
 }
});

test('expanded species metadata, seasonal availability and shop partitions preserve existing unlock rules',()=>{
 const a=app(),rows=a.json('gardenSpecies'),meta=a.json('gardenSpecies.map(r=>gardenMeta(r[0]))');
 assert.equal(rows.length,95);assert.equal(meta.length,95);
 for(let i=0;i<rows.length;i++){const r=rows[i],m=meta[i];assert.equal(m.id,r[0]);assert.equal(m.season,r[3]);assert.equal(m.unlockCost,r[4]);assert.equal(m.group,r[5]);assert.ok(['common','rare','precious','legendary'].includes(m.rarity));assert.ok(m.description.length>5);}
 assert.deepEqual(a.json("gardenShopSections(1).map(s=>s.key)"),['season','evergreen','special','legendary','shadow']);
 assert.ok(a.run("gardenShopSections(1)[0].rows.some(r=>r[0]==='peony')"));
 assert.ok(a.run("gardenSeedChoices(2).some(r=>r[0]==='hydrangea')"));
 assert.ok(!a.run("gardenSeedChoices(0).some(r=>r[0]==='hydrangea')"));
 assert.ok(!a.run("gardenSeedChoices(2).some(r=>r[0]==='bamboo')"));
 a.run("state.tomatoHalfUnits=30;state.gardenUnlocked=[]");assert.equal(a.run("gardenUnlock('hydrangea')"),false);assert.equal(a.run("gardenUnlock('nightlotus')"),true);assert.equal(a.run("gardenUnlock('nightlotus')"),false);assert.equal(a.run('tomatoCount()'),0);
 assert.ok(a.run("gardenSeedChoices(0).some(r=>r[0]==='nightlotus')"));
 const b=app(a.json('state'));assert.ok(b.run("state.gardenUnlocked.includes('nightlotus')"));
 b.run('gardenShop()');const html=b.run("el('modal').innerHTML");for(const label of ['当季种子','常青种子','特殊种子','传说种子'])assert.ok(html.includes(label));
 assert.doesNotMatch(html,/nightlotus\.svg/);assert.match(html,/已解锁/);
});
test('dex filters intersect, distinguish paid unlock and collection, and reveal descriptions only after maturity',()=>{
 const a=app();a.run("state.gardenCollection=['sunflower','peony','nightlotus'];state.gardenUnlocked=['nightlotus','dewspirit']");
 assert.deepEqual(a.json("gardenDexRows({group:'花境',season:'1',rarity:'rare',collected:'seen'}).map(r=>r[0])"),['peony']);
 assert.deepEqual(a.json("gardenDexRows({series:'fantasy',unlock:'unlocked',collected:'unseen'}).map(r=>r[0])"),['dewspirit']);
 assert.deepEqual(a.json("gardenDexRows({series:'fantasy',unlock:'unlocked',collected:'seen'}).map(r=>r[0])"),['nightlotus']);
 assert.ok(a.run("gardenDexRows({unlock:'free'}).every(r=>r[3]!==-2)"));
 const before=a.json('state');a.run("gardenDex({group:'幻境',collected:'seen'})");let html=a.run("el('modal').innerHTML");assert.match(html,/nightlotus\.svg/);assert.doesNotMatch(html,/peony\.svg|dewspirit\.svg/);assert.match(html,/清除筛选/);assert.doesNotMatch(html,/即使身处漫长黑夜/);assert.equal(a.run("gardenDexDetail('nightlotus')"),true);assert.match(a.run("el('modal').innerHTML"),/即使身处漫长黑夜/);a.run('gardenDex(gardenDexFilters)');
 a.run("gardenDexFilter('collected','unseen')");html=a.run("el('modal').innerHTML");assert.match(html,/晨露精灵/);assert.doesNotMatch(html,/dewspirit\.svg|在新的一天，收集细小/);
 a.run("gardenDex({group:'花境',series:'fantasy'})");assert.match(a.run("el('modal').innerHTML"),/暂无符合筛选条件/);a.run('gardenDex()');assert.match(a.run("el('modal').innerHTML"),/3 \/ 94/);
 assert.deepEqual(a.json('state'),before);
});

test('each of the five free seasonal pools contains exactly seven species and new seeds are free and season-limited',()=>{
 const a=app();
 a.run('state.gardenUnlocked=[];state.tomatoHalfUnits=100');
 assert.deepEqual(a.json("[-1,0,1,2,3].map(s=>gardenSeedChoices(s).length)"),[7,7,7,7,7]);
 const added=[["magnolia",1],["spiderlily",3],["cottonrose",3],["cosmos",3],["wintersweet",0],["narcissus",0],["cyclamen",0],["christmasrose",0],["snakeplant",-1],["monstera",-1]];
 for(const [id,season] of added){
  const q=JSON.stringify(id),m=a.json('gardenMeta('+q+')');
  assert.equal(m.rarity,'rare');assert.equal(m.unlockCost,0);assert.equal(m.season,season);
  for(const s of [-1,0,1,2,3])assert.equal(a.run('gardenSeedChoices('+s+').some(r=>r[0]==='+q+')'),s===season);
  assert.equal(a.run('gardenUnlock('+q+')'),false);
  assert.ok(a.run('gardenDexRows({unlock:"free",season:'+JSON.stringify(String(season))+'}).some(r=>r[0]==='+q+')'));
 }
 assert.equal(a.run('state.tomatoHalfUnits'),100);
 assert.equal(a.run('gardenSpecies.filter(r=>r[3]===-2&&r[0]!==gardenEchoId&&!gardenPoisonCost(r[0])).length'),53);
 a.run("state.gardenCollection=['sunflower','peony'];state.gardenUnlocked=['nightlotus']");
 const restored=app(a.json('state'));
 assert.deepEqual(restored.json('state.gardenCollection'),['sunflower','peony']);
 assert.deepEqual(restored.json('state.gardenUnlocked'),['nightlotus']);
});

test('new aquatic, bird and fantasy species follow permanent paid unlock, rarity and catalog rules',()=>{
 const a=app(),added=[["waterlily",4,"水境","waterplant"],["seahorse",5,"水境","marine"],["koi",6,"水境","marine"],["starfish",4,"水境","marine"],["seaturtle",8,"水境","marine"],["kingfisher",6,"灵境","bird"],["owl",7,"灵境","bird"],["hummingbird",8,"灵境","bird"],["crane",10,"灵境","bird"],["auroradeer",15,"幻境","fantasy"],["starwing",15,"幻境","fantasy"]];
 a.run("state.gardenUnlocked=[];state.gardenCollection=[];state.tomatoHalfUnits=0");
 for(const [id,cost,group,kind] of added){
  const q=JSON.stringify(id),m=a.json('gardenMeta('+q+')');
  assert.equal(m.season,-2);assert.equal(m.unlockCost,cost);assert.equal(m.group,group);
  assert.equal(m.rarity,cost>=12?'legendary':cost>=6?'precious':'rare');
  assert.equal(a.run('gardenSpeciesRow('+q+')[6]'),kind);
  for(const s of [-1,0,1,2,3])assert.ok(!a.run('gardenSeedChoices('+s+').some(r=>r[0]==='+q+')'));
  a.run('state.tomatoHalfUnits='+String(cost*2-1));assert.equal(a.run('gardenUnlock('+q+')'),false);
  a.run('state.tomatoHalfUnits='+String(cost*2));assert.equal(a.run('gardenUnlock('+q+')'),true);assert.equal(a.run('state.tomatoHalfUnits'),0);
  assert.equal(a.run('gardenUnlock('+q+')'),false);
  for(const s of [-1,0,1,2,3])assert.ok(a.run('gardenSeedChoices('+s+').some(r=>r[0]==='+q+')'));
  assert.ok(a.run('gardenDexRows({unlock:"unlocked",group:'+JSON.stringify(group)+'}).some(r=>r[0]==='+q+')'));
  const section=cost>=12?'legendary':'special';
  assert.ok(a.run('gardenShopSections(1).find(s=>s.key==='+JSON.stringify(section)+').rows.some(r=>r[0]==='+q+')'));
 }
 const b=app(a.json('state'));assert.deepEqual(b.json('state.gardenUnlocked'),added.map(r=>r[0]));assert.deepEqual(b.json('state.gardenCollection'),[]);
 assert.deepEqual(b.json("['水境','灵境','幻境'].map(g=>gardenSpecies.filter(r=>r[5]===g).length)"),[9,10,17]);
});

test('four new trees preserve free seed pools and obey permanent unlock, tree stages and rarity rules',()=>{
 const a=app(),added=[["ginkgo",5],["cathaya",8],["birch",4],["willow",5]];
 a.run("state.gardenUnlocked=[];state.gardenCollection=[];state.tomatoHalfUnits=0");
 assert.equal(a.run("gardenSpecies.filter(r=>r[5]==='树境').length"),10);
 assert.deepEqual(a.json("[-1,0,1,2,3].map(s=>gardenSeedChoices(s).length)"),[7,7,7,7,7]);
 for(const [id,cost] of added){
  const q=JSON.stringify(id),m=a.json('gardenMeta('+q+')');
  assert.equal(m.group,'树境');assert.equal(m.unlockCost,cost);assert.equal(m.season,-2);
  assert.equal(m.rarity,cost>=6?'precious':'rare');
  assert.equal(a.run('gardenSpeciesRow('+q+')[6]'),'tree');
  assert.ok(!a.run('gardenSeedChoices(1).some(r=>r[0]==='+q+')'));
  a.run('state.tomatoHalfUnits='+String(cost*2-1));assert.equal(a.run('gardenUnlock('+q+')'),false);
  a.run('state.tomatoHalfUnits='+String(cost*2));assert.equal(a.run('gardenUnlock('+q+')'),true);assert.equal(a.run('state.tomatoHalfUnits'),0);
  assert.equal(a.run('gardenUnlock('+q+')'),false);
  for(const s of [-1,0,1,2,3])assert.ok(a.run('gardenSeedChoices('+s+').some(r=>r[0]==='+q+')'));
  assert.ok(a.run('gardenDexRows({group:"树境",unlock:"unlocked"}).some(r=>r[0]==='+q+')'));
  assert.ok(a.run('gardenShopSections(1).find(s=>s.key==="special").rows.some(r=>r[0]==='+q+')'));
 }
 const b=app(a.json('state'));assert.deepEqual(b.json('state.gardenUnlocked'),added.map(r=>r[0]));assert.deepEqual(b.json('state.gardenCollection'),[]);
});

test('catalog progress is independent of filters and mature details preserve collection privacy',()=>{
 const a=app();a.run("state.gardenCollection=['sunflower','peony','nightlotus'];state.gardenUnlocked=['nightlotus','dewspirit']");
 const before=a.json('state');
 a.run("gardenDex({group:'花境',collected:'seen'})");let html=a.run("el('modal').innerHTML");
 assert.match(html,/收藏 2 \/ 28/);assert.match(html,/筛选结果 2 \/ 2/);assert.match(html,/aria-label="花境收藏进度"/);assert.match(html,/garden-rarity-rare/);
 assert.match(html,/gardenDexDetail\('peony'\)/);assert.doesNotMatch(html,/不慌不忙/);
 assert.equal(a.run("gardenDexDetail('dewspirit')"),false);
 assert.equal(a.run("gardenDexDetail('peony')"),true);html=a.run("el('modal').innerHTML");assert.match(html,/peony\.svg/);assert.match(html,/不慌不忙/);
 a.run('gardenDex(gardenDexFilters)');assert.equal(a.run('gardenDexFilters.group'),'花境');assert.equal(a.run('gardenDexFilters.collected'),'seen');
 a.run("gardenDexFilter('season','1')");html=a.run("el('modal').innerHTML");assert.match(html,/garden-dex-advanced" open/);assert.match(html,/收藏 2 \/ 28/);assert.match(html,/筛选结果 1 \/ 1/);
 assert.deepEqual(a.json('state'),before);
});
test('shop filters respect seasonal availability, affordability, owned and collection state',()=>{
 const a=app();a.run("state.gardenUnlocked=['rose'];state.gardenCollection=['rose'];state.tomatoHalfUnits=10");
 const before=a.json('state');
 const q=a.json("gardenShopFilteredSections({status:'affordable'},1).flatMap(s=>s.rows)");
 assert.ok(q.length>0);assert.ok(q.every(r=>r[3]===-2&&r[4]<=5&&r[0]!=='rose'));assert.ok(q.some(r=>r[0]==='birch'));assert.ok(!q.some(r=>r[0]==='cathaya'));
 assert.deepEqual(a.json("gardenShopFilteredSections({status:'unlocked'},1).flatMap(s=>s.rows.map(r=>r[0]))"),['rose']);
 const available=a.json("gardenShopFilteredSections({status:'available'},1).flatMap(s=>s.rows.map(r=>r[0]))");
 assert.equal(available.length,8);assert.ok(available.includes('peony'));assert.ok(available.includes('rose'));assert.ok(!available.includes('bamboo'));
 a.run("gardenShop({section:'special',group:'树境',status:'affordable'})");let html=a.run("el('modal').innerHTML");assert.match(html,/data-garden-id="birch"/);assert.doesNotMatch(html,/data-garden-id="cathaya"/);assert.match(html,/清除筛选/);
 a.run("gardenShopFilter('status','unlocked')");assert.match(a.run("el('modal').innerHTML"),/暂无符合筛选条件的种子/);
 assert.deepEqual(a.json('state'),before);
 a.run("gardenShop({section:'special',group:'树境',status:'affordable'});gardenBuy('birch')");assert.equal(a.run("gardenShopFilters.group"),'树境');assert.equal(a.run("gardenShopFilters.status"),'affordable');assert.ok(a.run("state.gardenUnlocked.includes('birch')"));assert.equal(a.run('tomatoCount()'),1);
});

test('all nine growth types have five local distinct precached illustrations and no early mature reveal',()=>{
 const a=app(),assets=a.json('gardenStageAssets'),version=JSON.parse(read('package.json')).version,sw=read('sw.js');
 assert.equal(Object.keys(assets).length,9);assert.equal(new Set(Object.values(assets).flat()).size,45);
 for(const [kind,paths] of Object.entries(assets)){
  assert.equal(paths.length,5);
  for(const [i,p] of paths.entries()){
   assert.equal(p,'assets/garden/stages/'+kind+'-'+i+'.svg');assert.ok(fs.existsSync(path.join(root,p)));
   const s=read(p);assert.match(s,/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 96 96">/);assert.match(s,/<title>[^<]+<\/title>/);assert.doesNotMatch(s,/<script|<foreignObject|\son\w+\s*=|\b(?:href|src)\s*=/i);
   assert.ok(sw.includes("'./"+p+"?v="+version+"'"));
  }
  assert.equal(new Set(paths.map(read)).size,5);
 }
 const species=a.json('gardenSpecies');
 for(const [id,,,,,,kind] of species){
  const q=JSON.stringify(id);a.run("var p={...journeyDefault(),plant:"+q+",total:100,baseline:0,start:'2020-01-01',gardenSince:'2020-01-01',records:[]}");
  for(const [stage,baseline] of [0,1,20,50,80,100].entries()){
   a.run('p.baseline='+baseline);assert.equal(a.run('gardenState(p).stageIndex'),stage);
   const html=a.run('journeyProjectSummary(p,{done:'+baseline+'},'+baseline+')');
   if(stage<5){assert.ok(html.includes(assets[kind][stage]));assert.ok(!html.includes('assets/garden/'+id+'.svg'));assert.doesNotMatch(html,/🌱|🌰/);assert.doesNotMatch(a.run('gardenCard(p)'),/garden-stage-art|garden-illustration/);}
   else {assert.ok(html.includes('assets/garden/'+id+'.svg'));assert.doesNotMatch(html,/garden-stage-art/);}
  }
 }
 a.run("gardenStageAssets.flower[0]='https://example.com/x.svg'");assert.equal(a.run("gardenStageVisual('sunflower',0)"),'✦');
 assert.equal(a.run("gardenStageVisual('sunflower',-1)"),'✦');assert.equal(a.run("gardenStageVisual('sunflower',6)"),'✦');
});

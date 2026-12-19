'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function app(initial, fresh=false, rawInput=false) {
  const storage=new Map(initial?[['lifequest-v1',rawInput?initial:JSON.stringify(initial)]]:[]),elements=new Map();
  const context={console,URL,URLSearchParams,Blob,Date,Intl,Math,JSON,Map,Set,Promise,
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k),key:i=>Array.from(storage.keys())[i]??null,get length(){return storage.size}},
    document:{getElementById:id=>{if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',setAttribute:()=>{}});return elements.get(id);},addEventListener:()=>{}},
    navigator:{},location:{protocol:'http:'},setInterval:()=>{},setTimeout:()=>0,clearTimeout:()=>{},confirm:()=>true};
  context.window=context;context.globalThis=context;context.scrollTo=()=>{};
  vm.createContext(context);
  for(const file of ['calendar-core.js','calendar.js','journey.js','daily-smart.js','rewards.js','completion.js','schedule.js','smart-rules.js','random-rewards.js','season-theme.js','tag-library.js','journal-layout.js','journey-garden.js','manual-focus.js','behavior.js','behavior-links.js','patterns.js','reflection.js','reminders.js','reminder-rules.js','drive-sync.js','drive-auto.js'])vm.runInContext(fs.readFileSync(require.resolve('../'+file),'utf8'),context);
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  let source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  // Synthetic fixtures live only in tests; fresh=true exercises the unmodified app shell.
  if(!initial&&!fresh)source=source.replace('tasks:[],shop:',"tasks:[['背单词 30 个',4,15,15],['阅读一篇文章',4,20,20],['系统学习 15 分钟',4,15,15],['完成一项工作任务',0,30,30],['运动 30 分钟',3,25,25],['写下今天的一件快乐小事',5,10,10]].map(a=>({id:uid(),name:a[0],cat:a[1],coins:a[2],xp:a[3],energy:[-5,-6,-8,-15,-10,3][a[1]===4?(a[0].startsWith('背')?0:a[0].startsWith('阅读')?1:2):a[1]===0?3:a[1]===3?4:5],repeat:'daily',done:''})),journeys:[journeyDefault('阅读计划')],shop:");
  vm.runInContext(source,context);
  return {context,storage,run:code=>vm.runInContext(code,context),json:code=>JSON.parse(vm.runInContext('JSON.stringify('+code+')',context))};
}


const raw=a=>a.storage.get('lifequest-v1');
const backup=s=>({text:async()=>JSON.stringify(s)});
test('integrity rejects duplicate ledger identities, invalid dates and negative minutes before migration',async()=>{
 const a=app(),before=raw(a),s=a.json('state');
 const row={id:'audit',type:'focus',text:'阅读',date:a.run('date()'),minutes:20,coins:0,xp:0};
 for(const logs of [[row,{...row}],[{...row,date:'2026-02-30'}],[{...row,minutes:-1}],[null]]){
  const broken={...s,log:logs};assert.equal(await a.run('importData')(backup(broken)),false);assert.equal(raw(a),before);
 }
});
test('valid legacy records without log identifiers and new optional fields remain importable',async()=>{
 const a=app(),s=a.json('state');delete s.journeys;delete s.behaviors;delete s.lifeNotes;s.log=[{text:'旧记录',date:'2026-01-01',coins:0,xp:0,type:'other'}];
 assert.equal(await a.run('importData')(backup(s)),true);assert.equal(a.run('state.log[0].text'),'旧记录');
});
test('startup quarantines corrupt raw data without replacing it or reporting temporary seed as original',()=>{
 for(const original of ['null','false','{broken json',JSON.stringify({...app().json('state'),version:99}),JSON.stringify({...app().json('state'),timer:{duration:0}})]){
  const a=app(original,true,true);assert.equal(a.run('storageQuarantined'),true);assert.equal(raw(a),original);assert.equal(a.run('save()'),false);assert.equal(raw(a),original);assert.equal([...a.storage.keys()].some(k=>k.startsWith('lifequest-v1-pre-')),false);assert.match(a.run("el('storage-warning').innerHTML"),/导出原始存档/);
 }
});
test('startup rejects duplicate focus IDs before migration can regenerate them',()=>{
 const s=app().json('state'),l={id:'repeat',type:'focus',text:'阅读',date:'2026-12-01',minutes:20,coins:0,xp:0};s.log=[l,{...l}];const initial=JSON.stringify(s),a=app(initial,true,true);assert.equal(a.run('storageQuarantined'),true);assert.equal(raw(a),initial);
});
test('quarantined local data can be replaced only by explicit valid import with exact original recovery bytes',async()=>{
 const a=app('{broken',true,true),s=app().json('state');s.coins=42;
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1-import-recovery')throw Error('quota');a.storage.set(k,v)};
 assert.equal(await a.run('importData')(backup(s)),false);assert.equal(raw(a),'{broken');
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(await a.run('importData')(backup(s)),true);assert.equal(a.storage.get('lifequest-v1-import-recovery'),'{broken');assert.equal(a.run('state.coins'),42);assert.equal(a.run('storageQuarantined'),false);
});
test('quarantined original is protected from automatic cloud restore; explicit verified manual restore preserves it',()=>{
 const a=app('{broken',true,true),s=app().json('state');s.coins=77;a.context.nextSnapshot=s;
 assert.throws(()=>a.run("driveApplyRestore(nextSnapshot,'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','auto')"));assert.equal(raw(a),'{broken');
 assert.equal(a.run("driveApplyRestore(nextSnapshot,'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','manual')"),true);assert.equal(a.run("driveRecoveryHistory()[0].raw"),'{broken');assert.equal(a.run('state.coins'),77);assert.equal(a.run('storageQuarantined'),false);
});
test('future local export version is rejected, compatible marker is not stored in live state',async()=>{
 const a=app(),s=a.json('state'),before=raw(a);assert.equal(await a.run('importData')(backup({...s,backupAppVersion:'99.0.0'})),false);assert.equal(raw(a),before);
 assert.equal(await a.run('importData')(backup({...s,backupAppVersion:'0.36.18'})),true);assert.equal(a.run("Object.hasOwn(state,'backupAppVersion')"),false);
});
test('duplicate journey records and behavior entries are rejected, old deleted task references remain allowed',()=>{
 const a=app();a.run("var snapshot=JSON.parse(JSON.stringify(state)),j={...journeyDefault('test')},r={id:'r',day:date(),minutes:10,quantity:1};snapshot.journeys=[{...j,records:[r,{...r}]}]");assert.equal(a.run('valid(snapshot)'),false);
 a.run("snapshot.journeys=[];var b={...bdefault()},e={id:'entry',day:date(),minutes:10,count:1};snapshot.behaviors=[{...b,entries:[e,{...e}]}]");assert.equal(a.run('valid(snapshot)'),false);
 a.run("snapshot.behaviors=[];snapshot.log=[{id:'record',taskId:'deletedtask',type:'task',text:'历史任务',date:date(),minutes:10,coins:0,xp:0}]");assert.equal(a.run('valid(snapshot)'),true);
});

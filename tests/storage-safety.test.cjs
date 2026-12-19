'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function app(initial, fresh=false) {
  const storage=new Map(initial?[['lifequest-v1',JSON.stringify(initial)]]:[]),elements=new Map();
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

const disk=a=>JSON.parse(a.storage.get('lifequest-v1'));
function fault(a,all=false){a.context.localStorage.setItem=(k,v)=>{if(all||k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)}}
function restore(a){a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v)}
test('energy event add edit and delete roll back all linked data on write failure',()=>{
 const a=app();a.run("state.log=[];save()");const before=a.json('state');fault(a);
 assert.equal(a.run("energyEventPut('audit',date(),'阅读',3)"),false);assert.deepEqual(a.json('state'),before);assert.deepEqual(disk(a),before);
 restore(a);assert.equal(a.run("energyEventPut('audit',date(),'阅读',3)"),true);const recorded=a.json('state');fault(a);
 assert.equal(a.run("energyEventPut('audit',date(),'阅读修改',4)"),false);assert.deepEqual(a.json('state'),recorded);
 assert.equal(a.run("energyEventDelete('audit')"),false);assert.deepEqual(a.json('state'),recorded);assert.deepEqual(disk(a),recorded);
 restore(a);assert.equal(a.run("energyEventDelete('audit')"),true);assert.equal(a.run("state.log.some(l=>l.id==='audit')"),false);
});
test('failed reward redemption and use keep wallet inventory and ledger unchanged',()=>{
 const a=app();a.run('state.coins=500;save()');const before=a.json('state');fault(a);
 assert.equal(a.run('buy(state.shop[0].id)'),false);assert.deepEqual(a.json('state'),before);
 restore(a);assert.equal(a.run('buy(state.shop[0].id)'),true);const bought=a.json('state');fault(a);
 assert.equal(a.run('useItem(state.inventory[0].id)'),false);assert.deepEqual(a.json('state'),bought);assert.deepEqual(disk(a),bought);
 restore(a);assert.equal(a.run('useItem(state.inventory[0].id)'),true);assert.equal(a.run('state.inventory[0].used'),true);
});
test('behavior weekly settlement returns failure rolls back and can retry exactly once',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'observe',name:'游戏',created:'2026-11-02',resumeFrom:'2026-11-02',rules:[brule({from:'2026-11-02',direction:'reduce',metric:'count',reward:10,xp:5,penalty:8})],entries:[{day:'2026-11-03',count:7},{day:'2026-11-10',count:4}]}];state.coins=3;settleBehavior('observe','2026-11-02',true,'2026-11-09');save()");
 const before=a.json('state');fault(a);assert.equal(a.run("settleBehavior('observe','2026-11-09',true,'2026-11-16')"),false);assert.deepEqual(a.json('state'),before);assert.deepEqual(disk(a),before);
 restore(a);assert.equal(a.run("settleBehavior('observe','2026-11-09',true,'2026-11-16')"),true);assert.equal(a.run("settleBehavior('observe','2026-11-09',true,'2026-11-16')"),false);assert.equal(a.run('state.coins'),13);
});
test('retry of rolled back state cannot discard distinct failed candidate',()=>{
 const a=app();a.run("state.tasks=[{id:'work',...quickTaskDraft('备课',30),done:''}];save()");fault(a);
 assert.equal(a.run("complete('work',{minutes:30,energy:-2})"),false);const key=a.run('storageRecoveryKey'),raw=a.storage.get(key);assert.ok(raw);restore(a);
 a.run('retryLocalSave()');assert.equal(a.storage.get(key),raw);assert.equal(a.run('storageRecoveryMemory.has(storageRecoveryKey)'),true);assert.match(a.run('unsavedRecoveryButtons()'),/导出未保存恢复副本/);assert.equal(disk(a).log.some(l=>l.taskId==='work'),false);
 assert.equal(a.run("complete('work',{minutes:30,energy:-2})"),true);assert.equal(disk(a).log.filter(l=>l.taskId==='work').length,1);
});
test('distinct failures retain independent snapshots and exact successful retry removes only its own',()=>{
 const a=app();fault(a);a.run('state.coins=10;save()');const first=a.run('storageRecoveryKey');a.run('state.coins=20;save()');const second=a.run('storageRecoveryKey');assert.notEqual(first,second);assert.equal(JSON.parse(a.storage.get(first)).coins,10);assert.equal(JSON.parse(a.storage.get(second)).coins,20);
 restore(a);a.run('retryLocalSave()');assert.equal(a.storage.has(first),true);assert.equal(a.storage.has(second),false);assert.equal(disk(a).coins,20);
});
test('quota failure on both primary and backup retains exportable candidate in session',()=>{
 const a=app();fault(a,true);a.run("energyEventPut('audit',date(),'阅读',3)");const key=a.run('storageRecoveryKey');assert.equal(a.storage.has(key),false);assert.equal(a.run('storageVolatileRecovery()'),true);assert.match(a.run("el('storage-warning').innerHTML"),/导出未保存修改/);
 assert.equal(a.run("JSON.parse(storageRecoveryMemory.get(storageRecoveryKey)).log.some(l=>l.id==='audit')"),true);assert.equal(a.run("state.log.some(l=>l.id==='audit')"),false);restore(a);a.run('retryLocalSave()');assert.equal(a.storage.has(key),true);assert.equal(a.run('storageVolatileRecovery()'),false);assert.match(a.run('unsavedRecoveryButtons()'),/导出未保存恢复副本/);
});
test('failed task deletion retains original and does not create a trash entry',()=>{
 const a=app();const before=a.json('state');fault(a);assert.equal(a.run('deleteTask(state.tasks[0].id)'),false);assert.deepEqual(a.json('state'),before);assert.deepEqual(disk(a),before);restore(a);assert.equal(a.run('deleteTask(state.tasks[0].id)'),true);assert.equal(a.run('state.deletedTasks.length'),1);
});

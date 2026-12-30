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


function setup(mode='ongoing'){const a=app();a.run("var d=date(),y=addPlanDays(d,-1);state.log=[];state.journeys=[{...journeyDefault('阅读'),id:'read',start:y,goalType:"+JSON.stringify(mode)+",goalPeriod:'day',goalMinutes:120,goalSince:y,unit:'分钟',total:240}];var p=state.journeys[0];state.tasks=[{...quickTaskDraft('阅读',30),id:'work',done:'',linkedJourneyId:'read'}];save()");return a}
test('linked manual focus contributes immediately and across days; task completion only adds same-day residual',()=>{
 const a=setup();assert.ok(a.run("recordManualFocus({subject:'task:work',minutes:20,cat:4,reward:false})"));
 assert.equal(a.run('journeyDailyMinutes(p,d)'),20);assert.equal(a.run('state.log[0].taskJourneyId'),'read');assert.equal(a.run('state.log[0].journeyId'),'');
 a.run('state.log[0].date=y;save()');assert.equal(a.run('journeyDailyMinutes(p,y)'),20);assert.ok(a.run("recordManualFocus({subject:'task:work',minutes:10,cat:4,reward:false})"));
 assert.equal(a.run("complete('work',{minutes:30,energy:0})"),true);assert.equal(a.run('journeyDailyMinutes(p,y)'),20);assert.equal(a.run('journeyDailyMinutes(p,d)'),30);assert.equal(a.run('reflectElements(y,d).totalMinutes'),50);
 assert.equal(a.run('state.log.filter(l=>l.type==="focus").length'),2);assert.equal(a.run('p.records.length'),0);assert.equal(a.run('journeyRecords(p).filter(r=>r.sourceType==="focus").length'),2);
 const b=app(a.json('state'));assert.equal(b.run('journeyRecords(state.journeys[0]).reduce((n,r)=>n+r.minutes,0)'),50);
});
test('completed task undo keeps original focus contribution and removes only its residual',()=>{
 const a=setup();a.run("recordManualFocus({subject:'task:work',minutes:20,cat:4,reward:false});complete('work',{minutes:30,energy:0})");assert.equal(a.run('journeyDailyMinutes(p,d)'),30);
 assert.equal(a.run("undoCompletion('work',state.log.find(l=>l.type==='task').id)"),true);assert.equal(a.run('journeyDailyMinutes(state.journeys[0],d)'),20);
});
test('snapshot remains attributed after editing task link, and task completion in new journey does not double count',()=>{
 const a=setup();a.run("state.journeys.push({...journeyDefault('其他'),id:'other',start:y,goalType:'ongoing',goalMinutes:120,goalPeriod:'day',goalSince:y,unit:'分钟',total:0});recordManualFocus({subject:'task:work',minutes:20,cat:4,reward:false});state.tasks[0].linkedJourneyId='other';save()");
 assert.equal(a.run('journeyDailyMinutes(p,d)'),20);assert.equal(a.run("complete('work',{minutes:30,energy:0})"),true);assert.equal(a.run('journeyDailyMinutes(p,d)'),20);assert.equal(a.run('journeyDailyMinutes(jproject("other"),d)'),10);
});
test('exact separate task/focus intervals add only uncovered duration and same interval counts once',()=>{
 const a=setup();a.run("var at=h=>+new Date(y+'T'+h+':00');state.log=[{id:'f',type:'focus',taskId:'work',taskJourneyId:'read',date:y,minutes:30,sessionStartedAt:at('09:00'),sessionEndedAt:at('09:30'),coins:0,xp:0,text:'阅读',cat:4},{id:'t',type:'task',taskId:'work',linkedJourneyId:'read',linkedJourneyMode:'minute',date:y,minutes:30,actualPlacement:{start:at('09:20'),end:at('09:50'),kind:'actual'},coins:0,xp:0,text:'阅读',cat:4}]");
 assert.equal(a.run('journeyDailyMinutes(p,y)'),50);assert.equal(a.run('reflectElements(y,y).totalMinutes'),50);a.run("state.log[1].actualPlacement={start:at('09:00'),end:at('09:30'),kind:'actual'}");assert.equal(a.run('journeyDailyMinutes(p,y)'),30);
});
test('completion-type project counts focus time without assigning completion quantity until task settles',()=>{
 const a=setup('complete');a.run("p.unit='页';p.total=100;recordManualFocus({subject:'task:work',minutes:20,cat:4,reward:false})");assert.equal(a.run('journeyDailyMinutes(p,d)'),20);assert.equal(a.run('jdone(p)'),0);
 assert.equal(a.run("complete('work',{minutes:30,energy:0,linkedJourneyQuantity:5})"),true);assert.equal(a.run('journeyDailyMinutes(p,d)'),30);assert.equal(a.run('jdone(p)'),5);
});
test('timer snapshots at start, not on end, and failed focus save does not alter journey',()=>{
 const a=setup();a.run("state.journeys.push({...journeyDefault('其他'),id:'other',start:y,goalType:'ongoing',goalMinutes:120,goalPeriod:'day',goalSince:y,unit:'分钟',total:0});applyFocusSettings(25,'task:work',4);toggleTimer();state.tasks[0].linkedJourneyId='other';state.timer.end=null;state.timer.remaining=300;state.timer.sessionPausedAt=Date.now();save()");
 const before=a.json('state');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("settleFocusSession(20,'rest')"),false);assert.deepEqual(a.json('state'),before);assert.equal(a.run('journeyDailyMinutes(state.journeys[0],d)'),0);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("settleFocusSession(20,'rest')"),true);assert.equal(a.run('state.log[0].taskJourneyId'),'read');assert.equal(a.run('journeyDailyMinutes(state.journeys[0],d)'),20);assert.equal(a.run('journeyDailyMinutes(jproject("other"),d)'),0);
});
test('legacy unassigned focus is not retrospectively attributed and deleting captured focus updates journey',()=>{
 const a=setup();a.run("state.log=[{id:'old',type:'focus',taskId:'work',date:y,minutes:20,cat:4,coins:0,xp:0,text:'历史专注'}];save()");assert.equal(a.run('journeyDailyMinutes(p,y)'),0);
 assert.ok(a.run("recordManualFocus({subject:'task:work',minutes:20,cat:4,reward:false})"));assert.equal(a.run('journeyDailyMinutes(p,d)'),20);assert.equal(a.run("focusRevisionApply(state.log[0].id,10)"),true);assert.equal(a.run('journeyDailyMinutes(p,d)'),10);assert.equal(a.run("focusRevisionApply(state.log[0].id,0,true)"),true);assert.equal(a.run('journeyDailyMinutes(p,d)'),0);
});

test('paused focus cannot create a second clock beside a confirmed actual task interval',()=>{
 const a=setup();a.run("var at=h=>+new Date(y+'T'+h+':00');state.log=[{id:'f',type:'focus',taskId:'work',taskJourneyId:'read',date:y,minutes:40,coins:0,xp:0,text:'阅读',cat:4},{id:'t',type:'task',taskId:'work',linkedJourneyId:'read',linkedJourneyMode:'minute',date:y,minutes:30,actualPlacement:{start:at('09:20'),end:at('09:50'),kind:'actual'},coins:0,xp:0,text:'阅读',cat:4}]");assert.equal(a.run('journeyDailyMinutes(p,y)'),30);assert.equal(a.run('reflectElements(y,y).totalMinutes'),30);assert.equal(a.run('state.log[0].minutes'),40);
});
test('cumulative journey reached during linked focus accepts completion without duplicate progress',()=>{
 const a=setup('cumulative');a.run("p.unit='分钟';p.total=20;recordManualFocus({subject:'task:work',minutes:20,cat:4,reward:false})");assert.equal(a.run('jdone(p)'),20);assert.equal(a.run('journeyCompletionLinkDefault(state.tasks[0])'),'read');
 assert.equal(a.run("complete('work',{minutes:30,energy:0})"),true);assert.equal(a.run('jdone(p)'),30);assert.equal(a.run("state.log.find(l=>l.type==='task').linkedJourneyId"),'read');
});

test('linked focus and matching energy interval share one investment across review, detail and journey',()=>{
 const a=setup('cumulative');a.run("var at=h=>+new Date(y+'T'+h+':00');state.log=[{id:'f',type:'focus',taskId:'work',taskJourneyId:'read',date:y,minutes:30,sessionStartedAt:at('09:00'),sessionEndedAt:at('09:30'),coins:3,xp:4,energy:-1,focusMood:'心流',focusTitle:'阅读',cat:4},{id:'e',type:'energy_event',date:y,text:' 阅读 ',cat:4,energy:2,energyStartedAt:at('09:00'),time:at('09:30'),linkedJourneyId:'read',linkedJourneyMode:'minute'}]");
 const before=a.json('state');
 assert.equal(a.run('reflectElements(y,y).totalMinutes'),30);
 assert.equal(a.run('reflectElements(y,y).totalXP'),4);
 assert.equal(a.run('journeyDailyMinutes(p,y)'),30);
 assert.equal(a.run('jdone(p)'),30);
 const rows=a.json("recordTraceInvestmentRows(y,y,'minutes')");
 assert.equal(rows.find(r=>r.source==='focus').amount,30);
 assert.equal(rows.find(r=>r.source==='energy_event').amount,0);
 assert.equal(rows.find(r=>r.source==='energy_event').rawMinutes,30);
 assert.equal(rows.find(r=>r.source==='energy_event').ref.id,'e');
 assert.deepEqual(a.json('state'),before);
 // Partial overlap: 20 mins duplicate + 10 independent, across both reports.
 a.run("state.log[1].energyStartedAt=at('09:10');state.log[1].time=at('09:40')");
 assert.equal(a.run('reflectElements(y,y).totalMinutes'),40);
 assert.equal(a.run('journeyDailyMinutes(p,y)'),40);
 assert.equal(a.run('jdone(p)'),40);
 a.run('state.log.reverse()');
 assert.equal(a.run('reflectElements(y,y).totalMinutes'),40);
 assert.equal(a.run('journeyDailyMinutes(p,y)'),40);
 // Completion owns its linked focus, not a third copy of those minutes.
 a.run("state.log.push({id:'t',type:'task',taskId:'work',linkedJourneyId:'read',linkedJourneyMode:'minute',date:y,minutes:30,actualPlacement:{start:at('09:00'),end:at('09:30'),kind:'actual'},text:'阅读',cat:4})");
 assert.equal(a.run('reflectElements(y,y).totalMinutes'),40);
 assert.equal(a.run('journeyDailyMinutes(p,y)'),40);
});
test('different activities, distinct same-name tasks and ambiguous events are not silently merged',()=>{
 const a=setup();a.run("var at=h=>+new Date(y+'T'+h+':00'),f={id:'f',type:'focus',taskId:'work',taskJourneyId:'read',date:y,minutes:30,sessionStartedAt:at('09:00'),sessionEndedAt:at('09:30'),focusTitle:'阅读',cat:4},e={id:'e',type:'energy_event',date:y,text:'听英语',cat:4,energyStartedAt:at('09:00'),time:at('09:30'),linkedJourneyId:'read',linkedJourneyMode:'minute'};state.log=[f,e]");
 const check=n=>{assert.equal(a.run('reflectElements(y,y).totalMinutes'),n);assert.equal(a.run('journeyDailyMinutes(p,y)'),n)};
 check(60);a.run("e.text='阅读';e.cat=3");check(60);
 a.run("e.cat=4;state.log.push({...f,id:'f2',taskId:'other'})");check(90);
 a.run("e.energyFeedbackOnly=true");check(60);
 a.run("state.log=[f,{...e,energyFeedbackOnly:false}];f.sessionHadPause=true");check(60);
 a.run("f.sessionHadPause=false;state.log[1].energyStartedAt=at('10:00');state.log[1].time=at('10:30')");check(60);
});
test('journey energy dedup is scoped to its credited sources and leaves explicit quantity intact',()=>{
 const a=setup('complete');a.run("var at=h=>+new Date(y+'T'+h+':00');p.unit='页';p.total=100;state.log=[{id:'f',type:'focus',taskId:'work',taskJourneyId:'read',date:y,minutes:30,sessionStartedAt:at('09:00'),sessionEndedAt:at('09:30'),focusTitle:'阅读',cat:4},{id:'e',type:'energy_event',date:y,text:'阅读',cat:4,energyStartedAt:at('09:00'),time:at('09:30'),linkedJourneyId:'read',linkedJourneyMode:'quantity',linkedJourneyQuantity:5}]");
 assert.equal(a.run('journeyDailyMinutes(p,y)'),30);
 assert.equal(a.run('jdone(p)'),5);
 a.run("state.log[0].taskJourneyId='other'");
 assert.equal(a.run('reflectElements(y,y).totalMinutes'),30);
 assert.equal(a.run('journeyDailyMinutes(p,y)'),30);
 assert.equal(a.run('jdone(p)'),5);
 a.run("state.log[0].taskId='';state.log[0].journeyId='read';p.records=[{id:'own',focusId:'f',day:y,minutes:30,quantity:2}]");
 assert.equal(a.run('journeyDailyMinutes(p,y)'),30);
 assert.equal(a.run('jdone(p)'),7);
});

test('same-name free focus and repeated energy events deduplicate, independent completed task identities do not',()=>{
 const a=setup();a.run("var at=h=>+new Date(y+'T'+h+':00'),f={id:'f',type:'focus',journeyId:'read',date:y,minutes:30,sessionStartedAt:at('09:00'),sessionEndedAt:at('09:30'),focusTitle:'阅读',cat:4},e={id:'e',type:'energy_event',date:y,text:'阅读',cat:4,energyStartedAt:at('09:00'),time:at('09:30'),linkedJourneyId:'read',linkedJourneyMode:'minute'};state.log=[f,e,{...e,id:'e2'}];p.records=[{id:'own',focusId:'f',day:y,minutes:30,quantity:0}]");
 assert.equal(a.run('reflectElements(y,y).totalMinutes'),30);
 assert.equal(a.run('journeyDailyMinutes(p,y)'),30);
 a.run("state.log=state.log.filter(l=>l.type==='energy_event');p.records=[]");
 assert.equal(a.run('reflectElements(y,y).totalMinutes'),30);
 assert.equal(a.run('journeyDailyMinutes(p,y)'),30);
 a.run("var t={id:'t',type:'task',taskId:'one',linkedJourneyId:'read',linkedJourneyMode:'minute',date:y,minutes:30,actualPlacement:{start:at('09:00'),end:at('09:30'),kind:'actual'},text:'阅读',cat:4};state.log=[t,{...t,id:'t2',taskId:'two'}]");
 assert.equal(a.run('reflectElements(y,y).totalMinutes'),60);
 assert.equal(a.run('journeyDailyMinutes(p,y)'),60);
});

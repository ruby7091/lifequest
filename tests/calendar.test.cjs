'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const C=require('../calendar-core.js');
const today=new Date(2026,11,9,12),b=C.bounds(today);
const stamp=(h,m=0)=>new Date(2026,11,9,h,m).toISOString();
const event=(id,start=stamp(9),end=stamp(10),summary='会议')=>({id,summary,start:{dateTime:start},end:{dateTime:end}});
test('local-day bounds use calendar days, including DST',()=>{
  assert.equal(b.day,'2026-12-09');
  // Separate process: changing TZ at runtime is not reliably reversible on Windows.
  const {spawnSync}=require('node:child_process');
  const check=spawnSync(process.execPath,['-e',`const C=require('./calendar-core.js');for(const [m,d,h] of [[2,8,23],[10,1,25]]){const b=C.bounds(new Date(2026,m,d,12));if(b.end-b.start!==h*3600000)process.exit(1);}`],{cwd:require('node:path').resolve(__dirname,'..'),env:{...process.env,TZ:'America/New_York'}});
  assert.equal(check.status,0,check.stderr.toString());
});
test('recurrences dedup by calendar and original occurrence, even when moved',()=>{
  const e={...event('instance'),recurringEventId:'series',originalStartTime:{dateTime:stamp(8)}};
  const moved={...e,start:{dateTime:stamp(11)},end:{dateTime:stamp(12)}};
  const next={...e,id:'next',originalStartTime:{dateTime:stamp(10)}};
  const list=C.normalizeAll([{calendarId:'A',items:[e,moved,next]},{calendarId:'B',items:[e]}],today);
  assert.equal(list.length,3);assert.equal(list.find(x=>x.key===C.occurrenceKey('A',e)).start,Date.parse(stamp(11)));
  assert.notEqual(C.occurrenceKey('A',e),C.occurrenceKey('B',e));
  assert.equal(C.occurrenceKey('A',event('single')),C.occurrenceKey('A',event('single',stamp(14),stamp(15))));
});
test('cancelled, malformed and out-of-day events excluded; overlap and all-day exclusive end',()=>{
  const all={id:'all',start:{date:'2026-12-08'},end:{date:'2026-12-10'}};
  const ended={...all,id:'ended',end:{date:'2026-12-09'}};
  const list=C.normalizeAll([{calendarId:'A',items:[all,ended,{...event('cancel'),status:'cancelled'},
    event('bad','no','no'),event('overnight',new Date(b.start-3600000).toISOString(),stamp(1)),event('late',stamp(23),new Date(b.end+3600000).toISOString())]}],today);
  assert.deepEqual(list.map(x=>[x.title,x.minutes,x.allDay]),[['未命名日程',0,true],['会议',60,false],['会议',60,false]]);
});
test('keyword rules are configurable, first match wins, unmatched is neutral',()=>{
  const rules=[{keywords:'MEETING，会议',cat:0,level:-3},{keywords:'会议',cat:1,level:2}];
  assert.deepEqual(C.classify({title:'team meeting'},rules),{cat:0,energyLevel:-3});
  assert.deepEqual(C.classify({title:'会议'},rules),{cat:0,energyLevel:-3});
  assert.deepEqual(C.classify({title:'other'},rules),{cat:6,energyLevel:0});
});
test('explicit timezone offsets sort by instant rather than text',()=>{
  const list=C.normalizeAll([{calendarId:'A',items:[event('later','2026-12-09T09:00:00+08:00','2026-12-09T10:00:00+08:00'),event('earlier','2026-12-09T00:30:00Z','2026-12-09T01:00:00Z')]}],new Date('2026-12-09T12:00:00+08:00'));
  assert.deepEqual(list.map(e=>JSON.parse(e.key)[1]),['earlier','later']);
});
test('forecast orders timed activities before unscheduled; imported/done/deleted never double counted',()=>{
  const es=C.normalizeAll([{calendarId:'A',items:[event('late',stamp(15),stamp(16)),event('early',stamp(8),stamp(9)),event('done')]}],today);
  const tasks=[{name:'unscheduled'},{name:'imported late',calendarKey:es[2].key,scheduledStart:es[2].start,scheduledDay:b.day},
    {name:'completed',calendarKey:es[1].key,scheduledDay:b.day,done:true},
    {name:'yesterday',calendarKey:'old',scheduledDay:'2026-12-08'}];
  const plan=C.plan(tasks,es,[],C.defaults(),t=>!!t.done,today);
  assert.deepEqual(plan.map(t=>t.name),['会议','imported late','unscheduled']);
  assert.equal(C.plan([],es,es.map(e=>e.key),[],()=>false,today).length,0);
});
function app(initial, fresh=false) {
  const storage=new Map(initial?[['lifequest-v1',JSON.stringify(initial)]]:[]),elements=new Map();
  const context={console,URL,URLSearchParams,Blob,Date,Intl,Math,JSON,Map,Set,Promise,
    localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)},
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
test('V0.3 round trip retains balances, EP, cycle, timer, inventory, logs; no repeat migration',()=>{
  const a=app(),s=a.json('state');s.coins=321;s.xp=456;s.attr[1]=99;
  s.rhythm.cycle={enabled:true,start:'2026-12-01',length:28,bleed:5};s.rhythm.starts=['2026-12-01'];
  s.rhythm.days['2026-12-09']={initial:30,adjust:2,cap:40,season:'2',notes:'synthetic'};
  s.tasks[0].energy=-2.5;delete s.calendar;
  const before=structuredClone(s),restored=app(s).json('state');delete restored.calendar;
  assert.deepEqual(restored,before);
  assert.equal(a.run('valid(state)'),true);
});
test('pre-V0.3 migration and original snapshot remain available',()=>{
  const source=app().json('state');delete source.epModel;delete source.calendar;
  source.tasks[0].energy=-15;const a=app(source);
  assert.equal(a.run('state.tasks[0].energy'),-6);
  assert.equal(a.storage.get('lifequest-v1-pre-v03'),JSON.stringify(source));
  a.run('state=migrate(state)');assert.equal(a.run('state.tasks[0].energy'),-6);
});
test('import is explicit, no reward/EP until manual completion; ledger survives deletion, reload and backup',()=>{
  const a=app();a.run(`state.tasks=[];state.log=[];calendarSession.events=LifeCalendar.normalizeAll([{calendarId:'synthetic',items:[{id:'e',summary:'会议',start:{dateTime:new Date(new Date().setHours(9,0,0,0)).toISOString()},end:{dateTime:new Date(new Date().setHours(10,0,0,0)).toISOString()}}]}]);calendarSession.syncedDay=date();`);
  const before=a.json('[state.coins,state.xp,state.completions,energyToday().raw]');
  a.run('importCalendarEvent(0);importCalendarEvent(0)');assert.equal(a.run('state.tasks.length'),1);
  assert.deepEqual(a.json('[state.coins,state.xp,state.completions,energyToday().raw]'),before);
  assert.equal(a.run('plannedActivities().length'),1);
  assert.equal(a.run('energyToday().planned'),-3.9);
  a.run('complete(state.tasks[0].id);complete(state.tasks[0].id)');
  assert.equal(a.run('state.coins'),before[0]+68);assert.equal(a.run('state.completions'),before[2]+1);
  assert.equal(a.run('energyToday().raw'),before[3]-3.9);assert.equal(a.run('plannedActivities().length'),0);
  a.run('state.tasks=[];importCalendarEvent(0);save()');assert.equal(a.run('state.tasks.length'),0);
  const restored=app(a.json('state'));assert.equal(restored.run('state.calendar.imported.length'),1);
  assert.equal(restored.run('valid(state)'),true);
});
test('session token/event preview is never saved and imported backup calendar fields are whitelisted',()=>{
  const a=app();a.run("calendarSession.token='SYNTHETIC_TOKEN';calendarSession.events=[{title:'PRIVATE_PREVIEW'}];save()");
  const saved=a.storage.get('lifequest-v1');assert.ok(!saved.includes('SYNTHETIC_TOKEN'));assert.ok(!saved.includes('PRIVATE_PREVIEW'));
  const s=a.json('state');s.calendar.token='bad';s.calendar.events=[{}];
  assert.deepEqual(Object.keys(app(s).json('state.calendar')).sort(),['imported','rules','selected']);
});
test('forecast applies per-activity cap in chronological order and ignores yesterday preview',()=>{
  const a=app();a.run(`state.rhythm.days[date()]={initial:40,cap:40,adjust:0};state.tasks=[{id:'restore',name:'rest',repeat:'once',done:'',energyMode:'manual',energy:10,scheduledStart:Date.now()+2000},{id:'work',name:'work',repeat:'once',done:'',energyMode:'manual',energy:-10,scheduledStart:Date.now()+1000}];`);
  assert.equal(a.run('energyToday().forecast'),40);
  a.run('state.tasks[0].scheduledStart=Date.now();');assert.equal(a.run('energyToday().forecast'),30);
  a.run("calendarSession.syncedDay='2026-01-01';calendarSession.events=[{key:'old',title:'old'}]");
  assert.equal(a.run('todayCalendarEvents().length'),0);
});
test('mock GIS only requests two read-only scopes; explicit paginated sync uses GET and atomically replaces',async()=>{
  const a=app();let config,requested,requests=[];
  a.context.google={accounts:{oauth2:{initTokenClient:c=>(config=c,{requestAccessToken:x=>requested=x}),hasGrantedAllScopes:()=>true,revoke:()=>{}}}};
  a.context.fetch=async(url,options)=>{
    requests.push({url,options});let data;
    if(url.includes('calendarList')) data=url.includes('pageToken')?{items:[{id:'B',summary:'B',accessRole:'reader'}]}:{items:[{id:'A',primary:true,accessRole:'owner'}],nextPageToken:'page2'};
    else data=url.includes('pageToken')?{items:[]}:{items:[event('test',new Date(new Date().setHours(9,0,0,0)).toISOString(),new Date(new Date().setHours(10,0,0,0)).toISOString())],nextPageToken:'page2'};
    return {ok:true,json:async()=>data};
  };
  a.run('connectCalendar()');assert.equal(requested.prompt,'select_account');
  assert.deepEqual(config.scope.split(' '),['https://www.googleapis.com/auth/calendar.calendarlist.readonly','https://www.googleapis.com/auth/calendar.events.readonly']);
  assert.equal(config.include_granted_scopes,false);
  await config.callback({access_token:'fake',expires_in:3600});
  assert.equal(a.run('calendarSession.calendars.length'),2);assert.equal(a.run('calendarSession.events.length'),0);
  await a.run('syncCalendar()');assert.equal(a.run('calendarSession.events.length'),1);
  assert.ok(requests.every(r=>r.options.method==='GET'&&r.options.cache==='no-store'));
  assert.ok(requests.find(r=>r.url.includes('/events')).url.includes('singleEvents=true'));
  a.context.fetch=async()=>({ok:false,status:403});await a.run('syncCalendar()');
  assert.equal(a.run('calendarSession.events.length'),1);assert.match(a.run('calendarSession.message'),/拒绝/);
  a.run('disconnectCalendar()');assert.equal(a.run('calendarSession.token'),'');assert.equal(a.run('calendarSession.events.length'),0);
});
test('OAuth rejection/partial scope, expiry, popup closure and disconnect races are recoverable',async()=>{
  const a=app();let config,grant=false,resolve;
  a.context.google={accounts:{oauth2:{initTokenClient:c=>(config=c,{requestAccessToken:()=>{}}),hasGrantedAllScopes:()=>grant,revoke:()=>{}}}};
  a.run('connectCalendar()');await config.callback({access_token:'partial',expires_in:3600});assert.equal(a.run('calendarSession.token'),'');
  assert.match(a.run('calendarSession.message'),/两项/);
  a.run('connectCalendar()');config.error_callback({type:'popup_closed'});assert.equal(a.run('calendarSession.busy'),false);
  a.run('connectCalendar()');grant=true;a.context.fetch=()=>new Promise(r=>resolve=r);
  const pending=config.callback({access_token:'fake',expires_in:3600});a.run('disconnectCalendar()');resolve({ok:true,json:async()=>({items:[{id:'leak'}]})});await pending;
  assert.equal(a.run('calendarSession.calendars.length'),0);assert.equal(a.run('calendarSession.token'),'');
  a.run("calendarSession.token='expired';calendarSession.expires=1");await a.run('syncCalendar()');assert.match(a.run('calendarSession.message'),/重新连接/);
});
test('service worker only caches app shell, cache bumped for V0.10',()=>{
  const sw=fs.readFileSync(require.resolve('../sw.js'),'utf8');assert.ok(sw.includes("const CACHE='lifequest-v"+JSON.parse(fs.readFileSync(require.resolve('../package.json'),'utf8')).version+"'"));assert.match(sw,/rewards.js/);assert.match(sw,/calendar-core.js/);assert.match(sw,/calendar.js/);assert.match(sw,/journey.js/);assert.match(sw,/daily-smart.js/);
  assert.match(sw,/origin!==self.location.origin/);
});

test('V0.4 snapshot preserves existing state, does not inject a default journey, import is idempotent',()=>{
 const old=app().json('state');delete old.journeys;delete old.journeyModel;delete old.timer.journeyId;delete old.timer.noteDraft;old.coins=200;old.xp=123;old.calendar.selected=['sample'];old.rhythm.cycle.enabled=true;
 const a=app(old),s=a.json('state');assert.equal(s.coins,200);assert.equal(s.xp,123);assert.equal(s.rhythm.cycle.enabled,true);assert.deepEqual(s.calendar.selected,['sample']);assert.deepEqual(s.journeys,[]);assert.equal(a.storage.get('lifequest-v1-pre-v05'),JSON.stringify(old));assert.deepEqual(app(s).json('state'),s);
});
test('journey rolling estimate distinguishes actual and planned pace and respects caps',()=>{
 const a=app();a.run("var p={...journeyDefault(),total:24,baseline:6,start:'2026-12-01',target:'2026-12-31',unitMinutes:45,sessionMinutes:90,frequency:3,cap:2};");
 let f=a.json("jforecast(p,'2026-12-09')");assert.equal(f.remaining,18);assert.equal(f.observed,false);assert.equal(f.cap,2);
 a.run("p.records=[{day:'2026-12-02',minutes:45,quantity:1},{day:'2026-12-05',minutes:45,quantity:1},{day:'2026-12-08',minutes:45,quantity:1}]");
 f=a.json("jforecast(p,'2026-12-09')");assert.equal(f.observed,true);assert.equal(f.remaining,15);assert.equal(f.perUnit,45);assert.ok(f.next<=2);
 a.run("p.target='2026-12-09'");assert.equal(a.run("jforecast(p,'2026-12-09').infeasible"),true);
 a.run("p.records=[{day:'2026-12-03',minutes:45,quantity:0},{day:'2026-12-06',minutes:45,quantity:0},{day:'2026-12-09',minutes:45,quantity:0}]");assert.equal(a.run("jforecast(p,'2026-12-09').finish"),'');assert.equal(a.run("jforecast(p,'2026-12-09').pace"),0);
 a.run("p.baseline=24");assert.equal(a.run("jforecast(p,'2026-12-09').remaining"),0);
});
test('journey session settlement links a note and progress once, ordinary focus still no EP',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];state.journeys[0].total=10;state.journeys[0].level=-2;state.timer.journeyId=state.journeys[0].id;state.timer.duration=30;state.timer.remaining=0;state.timer.end=Math.max(+new Date(date()+'T00:00:00'),Date.now()-1);state.timer.noteDraft='synthetic thought';");
 const before=a.json('[state.coins,state.xp,energyToday().raw]');
 a.run('tick();tick();focusPause();finishFocusConfirmed(30)');assert.equal(a.run('state.coins'),before[0]+20);assert.equal(a.run('state.xp'),before[1]+29);assert.equal(a.run('energyToday().raw'),before[2]-3);assert.equal(a.run('state.journeys[0].records.length'),1);assert.equal(a.run('state.log[0].note'),'synthetic thought');assert.equal(a.run('state.log[0].notePending'),true);
 a.run("saveFocusDraft(state.log[0].id,'edited');skipFocusNote(state.log[0].id)");assert.equal(a.run('state.log[0].note'),'edited');assert.equal(a.run('state.log[0].notePending'),false);assert.equal(a.run('state.coins'),before[0]+20);
 a.run("state.timer.end=Math.max(+new Date(date()+'T00:00:00'),Date.now()-1);state.timer.remaining=0;tick();focusPause();finishFocusConfirmed(30)");assert.equal(a.run('energyToday().raw'),before[2]-3);assert.equal(a.run('state.journeys[0].records.length'),1);
});

test('daily check-in preserves previous ledger and uses the chosen budget',()=>{
 const a=app();assert.equal(a.run('dailyChosen()'),false);assert.match(a.run('tasksView()'),/开启今日旅程/);assert.doesNotMatch(a.run('tasksView()'),/今天感觉怎么样/);a.run('wakeDailyJourney()');assert.match(a.run('tasksView()'),/今天感觉怎么样/);
 a.run("chooseDailyMode(2)");assert.equal(a.run('dailyChosen()'),true);assert.equal(a.run('energyToday().raw'),30);assert.equal(a.run('energyToday().cap'),50);
 a.run("state.log.unshift({date:date(),energy:-5,type:'task',coins:0,xp:0,text:'test'});chooseDailyMode(3)");
 assert.equal(a.run('energyToday().raw'),15);assert.equal(a.run('state.log.length'),1);
 const restored=app(a.json('state'));assert.equal(restored.run('dailyChosen()'),true);assert.equal(restored.run('energyToday().raw'),15);
});
test('quick matching differentiates work, learning and recovery; feedback calibrates future estimates once',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];chooseDailyMode(1)");
 assert.equal(a.run("energyOf(quickTaskDraft('上课',180))"),-9.5);assert.equal(a.run("energyOf(quickTaskDraft('午休',30))"),5);assert.equal(a.run("quickTaskDraft('系统学习',45).cat"),4);
 a.run("state.tasks.push({id:'testtask',...quickTaskDraft('备课',60),done:''})");
 const before=a.json('[state.coins,state.xp,state.completions]');
 a.run("complete('testtask',{energy:-7,minutes:60,note:'synthetic note',calibrate:true});complete('testtask',{energy:-7,minutes:60,calibrate:true})");
 assert.equal(a.run('state.coins'),before[0]+68);assert.equal(a.run('state.xp'),before[1]+19);assert.equal(a.run('state.completions'),before[2]+1);
 assert.equal(a.run('state.log[0].estimatedEnergy'),-3.9);assert.equal(a.run('state.log[0].energy'),-7);assert.equal(a.run('state.log[0].note'),'synthetic note');assert.equal(a.run('energyToday().raw'),33);
 assert.equal(a.run("energyOf(quickTaskDraft('备课',30))"),-3);
 a.run("state.tasks[0].smartEstimate=false");assert.equal(a.run('energyOf(state.tasks[0])'),-3.9);
 const restored=app(a.json('state'));assert.equal(restored.run('state.log[0].note'),'synthetic note');assert.equal(restored.run('energyToday().raw'),33);
});
test('reward tabs replace two bottom navigation entries, inventory remains unchanged',()=>{
 const a=app();assert.equal(a.run("pages.some(p=>p[0]==='reward')"),true);assert.equal(a.run("pages.some(p=>p[0]==='shop'||p[0]==='bag')"),false);
 a.run("switchPage('reward');chooseRewardTab('bag')");assert.match(a.run('rewardView()'),/我的仓库/);assert.match(a.run('rewardView()'),/心愿商店/);
 const n=a.run('state.inventory.length');a.run("chooseRewardTab('shop')");assert.equal(a.run('state.inventory.length'),n);
});
test('V0.5 snapshot and imported learning data retained',()=>{
 const a=app(),old=a.json('state');delete old.smartModel;old.coins=70;old.journeys[0].total=20;
 const restored=app(old);assert.equal(restored.run('state.coins'),70);assert.equal(restored.run('state.journeys[0].total'),20);assert.equal(restored.storage.get('lifequest-v1-pre-v06'),JSON.stringify(old));
});

test('floating quick-create overlays task content without consuming a layout row',()=>{
 const a=app(); const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/<\/main><div class="task-dock" id="taskDock" hidden><button[^>]*onclick="quickAddMenu\(\)"/);
 assert.match(html,/\.task-screen main\{[^}]*overflow-y:auto[^}]*padding-bottom:80px/);
 assert.match(html,/\.task-dock\{position:fixed;[^}]*bottom:calc\(88px \+ env\(safe-area-inset-bottom\)\)[^}]*width:52px;height:52px[^}]*pointer-events:none/);
 assert.match(html,/\.task-fab\{pointer-events:auto/);
 assert.equal(a.run("el('taskDock').hidden"),false);
 assert.doesNotMatch(a.run('tasksView()'),/onclick="quickTaskForm\(\)"/);
 a.run("switchPage('focus')");assert.equal(a.run("el('taskDock').hidden"),true);
 a.run("switchPage('tasks')");assert.equal(a.run("el('taskDock').hidden"),false);
});

test('frosted navigation protects labels and renders six inline line icons',()=>{
 const a=app();const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.nav\{background:#fffdf8;border-top:1px solid #294d3e12/);
 assert.match(html,/background:rgba\(255,253,248,\.95\);-webkit-backdrop-filter:blur\(12px\);backdrop-filter:blur\(12px\)/);
 assert.match(html,/\.nav button \.nav-icon\{[^}]*border-radius:50%;background:#fffdf8/);
 assert.match(html,/\.task-dock\{background:transparent/);
 const nav=a.run("el('nav').innerHTML");
 assert.equal((nav.match(/<svg /g)||[]).length,6);
 assert.equal((nav.match(/aria-current="page"/g)||[]).length,1);
 for(const name of ['任务','专注','旅程','节律','奖励','角色'])assert.ok(nav.includes('aria-label="'+name+'"'));
 a.run("switchPage('reward')");
 assert.match(a.run("el('nav').innerHTML"),/aria-current="page" aria-label="奖励"/);
 assert.equal(a.run("el('taskDock').hidden"),true);
});


test('version checker reads explicit release metadata and compares numeric versions',()=>{
 const a=app(),html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const version=JSON.parse(fs.readFileSync(require.resolve('../package.json'),'utf8')).version;assert.equal(a.run('APP_VERSION'),version);
 assert.equal(a.run('extractAppVersion('+JSON.stringify(html)+')'),version);
 assert.equal(a.run("extractAppVersion('<html>offline</html>')"),'');
 assert.equal(a.run("compareAppVersion('0.10.0','0.9.4')"),1);
 assert.equal(a.run("compareAppVersion('0.6.4','0.9.3')"),-1);
 assert.equal(a.run("compareAppVersion('0.9.3','0.9.3')"),0);
 a.run("switchPage('profile');profileSetTab('settings')");assert.match(a.run("el('main').innerHTML"),/检查更新/);
 const sw=fs.readFileSync(require.resolve('../sw.js'),'utf8');
 assert.ok(sw.includes("const CACHE='lifequest-v"+JSON.parse(fs.readFileSync(require.resolve('../package.json'),'utf8')).version+"'"));
 assert.match(sw,/searchParams\.has\('lifequest-check'\)/);
 assert.match(sw,/cache:'reload'/);assert.match(sw,/cache:'no-store'/);
});

test('reward multipliers are independent, actual minutes determine auto rewards, EP unchanged',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];chooseDailyMode(1);state.tasks.push({id:'testtask',...quickTaskDraft('背单词',30),done:''})");
 assert.deepEqual(a.json('taskReward(state.tasks[0])'),{coins:20,xp:29});
 a.run("setRewardMultiplier(4,'coins',2);setRewardMultiplier(-1,'xp',1)");
 assert.deepEqual(a.json('taskReward(state.tasks[0])'),{coins:30,xp:58});
 a.run("complete('testtask',{minutes:15,energy:-1,note:'test',calibrate:true});complete('testtask')");
 assert.equal(a.run('state.coins'),15);assert.equal(a.run('state.xp'),29);assert.equal(a.run('state.attr[4]'),29);
 assert.equal(a.run('energyToday().raw'),39);assert.deepEqual(a.json('displayTaskReward(state.tasks[0]).coins'),15);
 a.run("resetRewardSettings()");assert.equal(a.run('displayTaskReward(state.tasks[0]).coins'),15);
 assert.equal(a.run('valid(state)'),true);
});
test('existing fixed tasks stay fixed, explicit conversion preserves historical balances and records',()=>{
 const old=app().json('state');delete old.rewardSettings;old.coins=123;old.xp=456;delete old.tasks[0].rewardMode;
 const a=app(old);assert.equal(a.run('state.tasks[0].rewardMode'),'manual');assert.equal(a.storage.get('lifequest-v1-pre-v07'),JSON.stringify(old));
 a.run("setRewardMultiplier(1,'coins',3)");assert.equal(a.run('taskReward(state.tasks[0]).coins'),old.tasks[0].coins);
 a.run('convertLegacyRewards()');assert.equal(a.run('state.tasks[0].rewardMode'),'auto');assert.equal(a.run('state.coins'),123);assert.equal(a.run('state.xp'),456);
 assert.equal(app(a.json('state')).run('state.rewardSettings.coins[1]'),3);
});
test('linked focus logs minutes without duplicate payout, legacy credits offset later task reward',()=>{
 const a=app();a.run("state.tasks=[{id:'linked',...quickTaskDraft('备课',60),rewardType:'work',done:''}];state.timer.task='linked';state.timer.cat=0;state.timer.duration=30;state.timer.end=Math.max(+new Date(date()+'T00:00:00'),Date.now()-1);state.timer.remaining=0;tick();focusPause();finishFocusConfirmed(30)");
 assert.equal(a.run('state.coins'),0);assert.equal(a.run('state.xp'),0);assert.equal(a.run('state.focusMinutes'),30);assert.equal(a.run('state.log[0].minutes'),30);
 a.run("state.log.push({type:'focus',taskId:'linked',date:date(),coins:5,xp:4});complete('linked',{minutes:60,energy:-4})");
 assert.equal(a.run('state.coins'),49);assert.equal(a.run('state.xp'),25);
 assert.equal(a.run('displayTaskReward(state.tasks[0]).coins'),49);
});
test('profile reward settings use independent accessible native range inputs',()=>{
 const a=app();const view=a.run('rewardSettingsView()');
 assert.equal((view.match(/type="range"/g)||[]).length,16);assert.match(view,/step="0.1"/);
 assert.match(view,/全局倍率/);assert.match(view,/木 · 创造/);assert.match(view,/土 · 积淀/);
 a.run("setRewardMultiplier(4,'xp',0);setRewardMultiplier(4,'coins',3)");
 assert.deepEqual(a.json("rewardAmount({...quickTaskDraft('做饭',60),cat:4})"),{coins:72,xp:0});
});


test('undo removes actual settlement once, restores task and draft, excludes feedback and supports repeat completion',()=>{
 const a=app();a.run("state.tasks=[{id:'learn',...quickTaskDraft('背单词',30,'daily'),done:''}];state.log=[];chooseDailyMode(1);complete('learn',{minutes:15,energy:-3,note:'keep this',calibrate:true})");
 const id=a.run('state.log[0].id');assert.equal(a.run('state.coins'),10);assert.equal(a.run('state.xp'),14);assert.equal(a.run('state.attr[4]'),14);assert.equal(a.run('energyToday().raw'),37);
 a.run("todayPending()");assert.match(a.run('todayPendingSummary()'),/completedTaskOptions\('learn'\)/);a.run("todayPending()");
 assert.equal(a.run("undoCompletion('learn',"+JSON.stringify(id)+")"),true);
 assert.equal(a.run("undoCompletion('learn',"+JSON.stringify(id)+")"),false);
 assert.deepEqual(a.json('[state.coins,state.xp,state.attr[4],state.completions,energyToday().raw,state.log.length]'),[0,0,0,0,40,0]);
 assert.equal(a.run('done(state.tasks[0])'),false);assert.equal(a.run('taskSamples(state.tasks[0]).length'),0);
 const restored=app(a.json('state'));assert.equal(restored.run('state.tasks[0].completionDraft.note'),'keep this');assert.equal(restored.run('state.tasks[0].completionDraft.minutes'),15);
 restored.run("taskCompletionForm('learn')");assert.match(restored.run("el('modal').innerHTML"),/keep this/);
 restored.run("complete('learn',{minutes:15,energy:-1,note:'keep this',calibrate:true});complete('learn')");
 assert.deepEqual(restored.json('[state.coins,state.xp,state.completions,state.log.length,energyToday().raw]'),[10,14,1,1,39]);assert.equal(restored.run('state.tasks[0].completionDraft'),undefined);
});
test('edit uses historical reward receipt after multiplier and category changes, adjusts original element and EP',()=>{
 const a=app();a.run("state.tasks=[{id:'learn',...quickTaskDraft('背单词',30),done:''}];state.log=[];chooseDailyMode(1);complete('learn',{minutes:30,energy:-2,note:'before',calibrate:true});setRewardMultiplier(4,'coins',3);setRewardMultiplier(4,'xp',3);state.tasks[0].cat=1");
 let id=a.run('state.log[0].id');const edit="editCompletion("+JSON.stringify(id)+",{minutes:60,energy:-5,note:'after',calibrate:false})";
 assert.equal(a.run(edit),true);assert.equal(a.run(edit),true);
 assert.deepEqual(a.json('[state.coins,state.xp,state.attr[4],state.attr[1],state.completions,state.log.length,energyToday().raw]'),[39,58,58,0,1,1,35]);
 assert.equal(a.run('state.log[0].note'),'after');assert.equal(a.run('state.log[0].calibrate'),false);assert.equal(a.run('state.log[0].minutes'),60);
 assert.equal(a.run('state.log[0].cat'),4);assert.equal(a.run('valid(state)'),true);
});
test('insufficient coins block undo or downward reward edit without changing record, manual and legacy rewards remain fixed',()=>{
 const a=app();a.run("state.tasks=[{id:'work',...quickTaskDraft('备课',60),rewardType:'work',done:''}];state.log=[];complete('work',{minutes:60,energy:-4,note:'before'});state.coins=0");
 const id=JSON.stringify(a.run('state.log[0].id')),before=a.json('state');
 assert.equal(a.run("undoCompletion('work',"+id+")"),false);
 assert.equal(a.run("editCompletion("+id+",{minutes:30,energy:-2,note:'bad'})"),false);
 assert.deepEqual(a.json('state'),before);
 a.run("delete state.log[0].rewardReceipt");assert.equal(a.run("editCompletion("+id+",{minutes:30,energy:-2,note:'legacy'})"),true);assert.equal(a.run('state.log[0].coins'),54);
 const b=app();b.run("state.tasks=[{id:'fixed',...quickTaskDraft('备课',60),rewardMode:'manual',coins:12,xp:8,done:''}];state.log=[];complete('fixed',{minutes:60,energy:-4})");
 assert.equal(b.run("editCompletion(state.log[0].id,{minutes:10,energy:-1,note:'fixed'})"),true);assert.deepEqual(b.json('[state.coins,state.xp]'),[12,8]);
});
test('calendar completion can be undone and recompleted without duplicate import or reward',()=>{
 const a=app();a.run("state.tasks=[{id:'calendar',...quickTaskDraft('上课',60),calendarKey:'event-key',scheduledDay:date(),done:''}];state.calendar.imported=['event-key'];state.log=[];complete('calendar',{minutes:60,energy:-6})");
 a.run("undoCompletion('calendar',state.log[0].id)");assert.equal(a.run('state.calendar.imported.length'),1);assert.equal(a.run('state.log.length'),0);
 a.run("complete('calendar',{minutes:60,energy:-6});complete('calendar')");assert.equal(a.run('state.log.length'),1);assert.equal(a.run('state.log[0].calendarKey'),'event-key');assert.equal(a.run('state.coins'),68);
});
test('undo replays capped recovery in chronological order, retains other task settlement',()=>{
 const a=app();a.run("state.tasks=[{id:'work',...quickTaskDraft('备课',60),done:''},{id:'rest',...quickTaskDraft('午休',30),done:''}];state.log=[];state.rhythm.energySettings.cap=40;chooseDailyMode(1);complete('work',{minutes:60,energy:-4});complete('rest',{minutes:30,energy:2})");
 assert.equal(a.run('energyToday().raw'),38);
 a.run("undoCompletion('work',state.log.find(l=>l.taskId==='work').id)");
 assert.equal(a.run('energyToday().raw'),40);assert.equal(a.run('state.log.length'),1);assert.equal(a.run('state.completions'),1);assert.equal(a.run('done(state.tasks[1])'),true);
});


test('weekly tasks only count on selected local weekdays, repeat independently per day',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];chooseDailyMode(1);var todayN=new Date().getDay();var otherN=(todayN+1)%7;state.tasks=[{id:'weeklya',...quickTaskDraft('备课',60,'weekly'),weekdays:[todayN,otherN],tags:['备课'],done:''},{id:'weeklyb',...quickTaskDraft('整理房间',30,'weekly'),weekdays:[otherN],tags:['家务'],done:''}]");
 assert.equal(a.run('visibleTasks().length'),1);
 assert.equal(a.run('plannedActivities().length'),1);
 assert.equal(a.run('energyToday().planned'),-3.9);
 a.run("complete('weeklyb')");assert.equal(a.run('state.completions'),0);
 a.run("complete('weeklya',{minutes:60,energy:-4});complete('weeklya')");
 assert.equal(a.run('state.completions'),1);assert.equal(a.run('energyToday().raw'),36);
 assert.deepEqual(a.json('state.log[0].tags'),['备课']);
 a.run("setTaskScope('all')");assert.equal(a.run('visibleTasks().length'),2);
 assert.match(a.run('tasksView()'),/非今日任务/);
 a.run("undoCompletion('weeklya',state.log[0].id)");assert.equal(a.run('done(state.tasks[0])'),false);assert.equal(a.run('energyToday().raw'),40);
 a.run("state.tasks[0].done='2020-01-01'");assert.equal(a.run('done(state.tasks[0])'),false);
 const restored=app(a.json('state'));assert.equal(restored.run('state.tasks[0].repeat'),'weekly');assert.equal(restored.run('valid(state)'),true);
});
test('multi-tag filters combine with element and scope; labels escaped and deduplicated',()=>{
 const a=app();a.run("state.tasks=[{id:'one',...quickTaskDraft('备课',60),tags:cleanTags('工作，备课, 工作, #英语') ,done:''},{id:'two',...quickTaskDraft('背单词',15),tags:cleanTags('英语，学习'),done:''}]");
 assert.deepEqual(a.json('state.tasks[0].tags'),['工作','备课','英语']);
 a.run("setTaskTagFilter('英语')");assert.equal(a.run('visibleTasks().length'),2);
 a.run("filter='0'");assert.equal(a.run('visibleTasks().length'),1);
 a.run("filter='all';setTaskTagFilter('学习')");assert.equal(a.run('visibleTasks()[0].id'),'two');
 assert.equal(a.run("taskTagBadges({tags:['<x>']}).includes('&lt;x&gt;')"),true);
 assert.match(a.run('taskScopeControls()'),/标签筛选/);
});
test('weekly form rejects empty selection and calendar tasks stay one-time',()=>{
 const a=app();assert.equal(a.run("readRepeat({elements:{repeat:{value:'weekly'}}})"),null);
 assert.deepEqual(a.json("readRepeat({elements:{repeat:{value:'weekly'},weekday1:{checked:true},weekday5:{checked:true}}})"),{repeat:'weekly',weekdays:[1,5]});
 assert.deepEqual(a.json("readRepeat({elements:{}},true)"),{repeat:'once',weekdays:[]});
 assert.match(a.run("repeatSelect({repeat:'weekly'},'quick')"),/value="weekly" selected/);
 assert.match(a.run("weekdayFields({repeat:'weekly',weekdays:[1,5]},'quick')"),/name="weekday5" checked/);
});
test('weekly rewards only offset same-day focus and historical completion does not block next occurrence',()=>{
 const a=app();a.run("state.tasks=[{id:'week',...quickTaskDraft('备课',60,'weekly'),rewardType:'work',weekdays:[new Date().getDay()],done:'2020-01-01'}];state.log=[{id:'old',type:'focus',taskId:'week',date:'2020-01-01',coins:15,xp:15},{id:'now',type:'focus',taskId:'week',date:date(),coins:5,xp:5}]");
 assert.equal(a.run('done(state.tasks[0])'),false);
 assert.deepEqual(a.json('taskReward(state.tasks[0])'),{coins:49,xp:24});
 a.run("complete('week',{minutes:60,energy:-4})");assert.equal(a.run('state.coins'),49);
});


test('monthly recurrence clamps absent dates to month end and returns to original day next month',()=>{
 const a=app();
 for(const [day,expected] of [['2026-01-31',true],['2026-02-27',false],['2026-02-28',true],['2026-03-30',false],['2026-03-31',true],['2024-02-29',true],['2100-02-28',true],['2000-02-29',true],['2026-04-30',true]]){
   assert.equal(a.run("scheduledToday({repeat:'monthly',monthDay:31},"+JSON.stringify(day)+")"),expected,day);
 }
 assert.equal(a.run("scheduledToday({repeat:'monthly',monthDay:'last'},'2026-02-28')"),true);
 assert.equal(a.run("scheduledToday({repeat:'monthly',monthDay:'last'},'2026-02-30')"),false);
 assert.equal(a.run("scheduledToday({repeat:'monthly',monthDay:15},'2026-02-15')"),true);
});
test('anchored intervals use calendar days, not completion date or DST-sensitive elapsed hours',()=>{
 const a=app();
 for(const [d,expected] of [['2026-03-05',false],['2026-03-06',true],['2026-03-08',false],['2026-03-09',true],['2026-03-12',true]]){
  assert.equal(a.run("scheduledToday({repeat:'interval',intervalDays:3,intervalStart:'2026-03-06',done:'2026-03-07'},"+JSON.stringify(d)+")"),expected);
 }
 assert.equal(a.run("scheduledToday({repeat:'interval',intervalDays:2,intervalStart:'2024-02-28'},'2024-03-01')"),true);
 assert.equal(a.run("scheduledToday({repeat:'interval',intervalDays:3,intervalStart:'2026-12-30'},'2027-01-02')"),true);
 assert.equal(a.run("scheduledToday({repeat:'interval',intervalDays:3,intervalStart:'2026-02-30'},'2026-03-02')"),false);
});
test('monthly and interval form controls validate and migrate; switching repeat modes removes obsolete fields',()=>{
 const a=app();
 assert.deepEqual(a.json("readRepeat({elements:{repeat:{value:'monthly'},monthDay:{value:'last'}}})"),{repeat:'monthly',weekdays:[],monthDay:'last'});
 assert.deepEqual(a.json("readRepeat({elements:{repeat:{value:'interval'},intervalDays:{value:'3'},intervalStart:{value:'2026-12-09'}}})"),{repeat:'interval',weekdays:[],intervalDays:3,intervalStart:'2026-12-09'});
 assert.equal(a.run("readRepeat({elements:{repeat:{value:'interval'},intervalDays:{value:'0'},intervalStart:{value:'2026-12-09'}}})"),null);
 assert.equal(a.run("readRepeat({elements:{repeat:{value:'interval'},intervalDays:{value:'3'},intervalStart:{value:'2026-02-30'}}})"),null);
 assert.match(a.run("repeatExtraFields({repeat:'monthly',monthDay:'last'},'edit')"),/value="last" checked/);
 assert.match(a.run("repeatExtraFields({repeat:'interval',intervalDays:4,intervalStart:'2026-12-09'},'quick')"),/value="2026-12-09"/);
 assert.deepEqual(a.json("applyRepeatSettings({repeat:'interval',intervalDays:3,intervalStart:'2026-12-09',tags:['生活']},{repeat:'monthly',monthDay:31,weekdays:[]})"),{repeat:'monthly',tags:['生活'],monthDay:31});
});
test('monthly and interval tasks integrate with today scope, energy, rewards and undo',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];chooseDailyMode(1);var md=new Date().getDate();var nextMd=md===1?2:1;state.tasks=[{id:'month',...quickTaskDraft('月度复盘',60,'monthly'),monthDay:md,tags:['复盘'],done:'2020-01-01'},{id:'later',...quickTaskDraft('清洁',30,'monthly'),monthDay:nextMd,done:''},{id:'interval',...quickTaskDraft('运动',30,'interval'),intervalDays:3,intervalStart:date(),done:'2020-01-01'},{id:'future',...quickTaskDraft('运动',30,'interval'),intervalDays:3,intervalStart:'9999-01-01',done:''}]");
 assert.equal(a.run('visibleTasks().length'),2);assert.equal(a.run('plannedActivities().length'),2);
 a.run("complete('future');complete('later')");assert.equal(a.run('state.completions'),0);
 a.run("complete('month',{minutes:60,energy:-4});complete('month');complete('interval',{minutes:30,energy:-2})");
 assert.equal(a.run('state.completions'),2);assert.equal(a.run('energyToday().raw'),34);
 a.run("undoCompletion('interval',state.log.find(l=>l.taskId==='interval').id)");assert.equal(a.run('state.completions'),1);assert.equal(a.run('energyToday().raw'),36);
 assert.equal(a.run('valid(state)'),true);
 const restored=app(a.json('state'));assert.equal(restored.run('state.tasks[0].monthDay'),a.run('md'));assert.equal(restored.run('state.tasks[2].intervalDays'),3);
 assert.equal(restored.run('state.tasks[2].intervalStart'),a.run('date()'));assert.equal(restored.run('visibleTasks().length'),2);
 restored.run("setTaskScope('all')");assert.equal(restored.run('visibleTasks().length'),4);
});


test('activity defaults migrate old data without changing prior rewards, new types persist and use stable identity',()=>{
 const a=app(),old=a.json('state');delete old.activityTypes;old.coins=123;old.xp=456;old.tasks[0].rewardType='study';old.tasks[0].rewardMode='auto';
 const b=app(old);assert.equal(b.run('activityTypes().length'),9);assert.equal(b.run('state.coins'),123);assert.equal(b.run('state.xp'),456);
 assert.equal(b.run("saveActivityType('study','英语成长',1.8,2)"),true);
 assert.equal(b.run("rewardType(state.tasks[0])[1]"),'英语成长');assert.equal(b.run("rewardType(quickTaskDraft('背单词',30))[1]"),'英语成长');
 assert.deepEqual(b.json("rewardAmount(quickTaskDraft('背单词',30))"),{coins:35,xp:48});
 assert.equal(b.run("saveActivityType('','深度阅读',2,1.5)"),true);let id=b.run('activityTypes().at(-1)[0]');assert.match(id,/^custom[a-z0-9]+$/);
 b.run("state.tasks[0].rewardType="+JSON.stringify(id));
 const c=app(b.json('state'));assert.equal(c.run('rewardType(state.tasks[0])[1]'),'深度阅读');assert.equal(c.run('activityTypes().length'),10);assert.equal(c.run('valid(state)'),true);
 assert.equal(c.run('deleteActivityType('+JSON.stringify(id)+')'),false);
 c.run("delete state.tasks[0].rewardType");assert.equal(c.run('deleteActivityType('+JSON.stringify(id)+')'),true);
 assert.equal(c.run("deleteActivityType('study')"),false);assert.equal(c.run("restoreActivityType('study')"),true);
 assert.equal(c.run("rewardType(quickTaskDraft('背单词',30))[1]"),'学习积累');
});
test('activity factors only affect future settlements, edits use the historical receipt',()=>{
 const a=app();a.run("state.tasks=[{id:'task',...quickTaskDraft('备课',60),rewardType:'work',done:''}];state.log=[];complete('task',{minutes:60,energy:-4})");
 assert.deepEqual(a.json('[state.coins,state.xp,state.log[0].coins,state.log[0].xp]'),[54,29,54,29]);
 a.run("saveActivityType('work','普通工作',2,3)");
 assert.deepEqual(a.json("rewardAmount({...quickTaskDraft('备课',60),rewardType:'work'})"),{coins:90,xp:72});
 assert.equal(a.run('state.coins'),54);assert.equal(a.run('state.xp'),29);
 a.run("editCompletion(state.log[0].id,{minutes:30,energy:-2})");
 assert.deepEqual(a.json('[state.coins,state.xp,state.log[0].coins,state.log[0].xp]'),[27,14,27,14]);
 assert.deepEqual(a.json("rewardAmount({...quickTaskDraft('备课',60),rewardMode:'manual',coins:9,xp:7})"),{coins:9,xp:7});
});
test('activity type settings reject duplicate names and invalid factors, expose sliders and show inferred type',()=>{
 const a=app();assert.equal(a.run("saveActivityType('','学习积累',2,2)"),false);
 assert.equal(a.run("saveActivityType('work','普通工作',-1,2)"),false);assert.equal(a.run("saveActivityType('work','普通工作',2,4)"),false);
 assert.equal(a.run("saveActivityType('','  ',1,1)"),false);
 assert.match(a.run('rewardSettingsView()'),/活动类型管理/);a.run('activityTypesForm()');assert.match(a.run("el('modal').innerHTML"),/新增活动类型/);
 a.run("activityTypeEdit('study')");assert.equal((a.run("el('modal').innerHTML").match(/type="range"/g)||[]).length,2);
 assert.match(a.run("rewardTaskFields(quickTaskDraft('背单词',30))"),/智能匹配（学习积累）/);
 assert.equal(a.run("saveActivityType('','<自定义>',1,1)"),true);assert.match(a.run("rewardTaskFields(quickTaskDraft('备课',30))"),/&lt;自定义&gt;/);
});


test('new default rules put reading in earth, exercise in fire and distinguish deep learning from routine study',()=>{
 const a=app();
 assert.deepEqual(a.json("[smartMatch('阅读经济学人').cat,smartMatch('尊巴课程').cat,smartMatch('Speakout 学习').cat,smartMatch('上课').cat]"),[4,3,4,0]);
 assert.equal(a.run("quickTaskDraft('尊巴课程',45).rewardType"),'sport');
 assert.equal(a.run("quickTaskDraft('阅读经济学人',30).cat"),4);
 assert.equal(a.run("smartMatch('系统学习').minutes"),45);
});
test('editable keyword rules prefer specific keywords, can reorder, validate, persist and select custom activity types',()=>{
 const a=app();a.run("saveActivityType('','专题积累',1.4,1.6);var customId=activityTypes().at(-1)[0]");
 assert.equal(a.run("matchRuleSave('',{keywords:'阅读经济学人',cat:4,rewardType:customId,level:-2,minutes:50,enabled:true})"),true);
 a.run("var id=state.matchRules.at(-1).id;while(state.matchRules[0].id!==id)matchRuleMove(id,-1)");
 assert.equal(a.run("smartMatch('阅读经济学人').minutes"),50);assert.equal(a.run("quickTaskDraft('阅读经济学人',50).rewardType"),a.run('customId'));
 assert.equal(a.run("deleteActivityType(customId)"),false);
 a.run("state.matchRules[0].enabled=false");assert.equal(a.run("smartMatch('阅读经济学人').minutes"),30);
 a.run("state.matchRules[0].enabled=true;save()");
 const b=app(a.json('state'));assert.equal(b.run("smartMatch('阅读经济学人').minutes"),50);
 assert.equal(b.run("matchRuleSave('',{keywords:'，',cat:4,rewardType:'study',level:-1,minutes:30})"),false);
 assert.equal(b.run("matchRuleSave('',{keywords:'foo',cat:4,rewardType:'missing',level:-1,minutes:30})"),false);
 b.run("smartRulesForm()");assert.match(b.run("el('modal').innerHTML"),/智能匹配规则/);assert.match(b.run("el('modal').innerHTML"),/专题积累/);
});
test('personal preset preserves user-modified types and existing task data; optional custom types persist',()=>{
 const a=app();a.run("saveActivityType('work','我的工作',2.2,2.3);state.tasks=[{id:'old',...quickTaskDraft('阅读',25),cat:1,rewardType:'study',done:''}];state.coins=222;state.xp=111");
 const old=a.json('state.tasks[0]');
 assert.equal(a.run('applyPersonalPreset()'),true);
 assert.equal(a.run('activityTypes().length'),9);
 assert.equal(a.run("activityTypes().find(x=>x[0]==='work')[1]"),'我的工作');
 assert.equal(a.run("activityTypes().find(x=>x[0]==='work')[2]"),2.2);
 assert.deepEqual(a.json('state.tasks[0]'),old);
 assert.deepEqual(a.json('[state.coins,state.xp]'),[222,111]);
 assert.equal(a.run("rewardType(quickTaskDraft('阅读经济学人',30))[1]"),'学习积累');
 assert.equal(a.run("rewardType(quickTaskDraft('精听',30))[1]"),'学习积累');
 assert.equal(a.run("rewardType(quickTaskDraft('尊巴',45))[1]"),'身体锻炼');
 assert.equal(a.run('applyPersonalPreset()'),true);assert.equal(a.run('activityTypes().length'),9);
 const b=app(a.json('state'));assert.equal(b.run("rewardType(quickTaskDraft('阅读经济学人',30))[1]"),'学习积累');
});
test('calendar forecast and import share matching and real event duration; custom calendar overrides remain available',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];calendarSession.events=[{key:'s',title:'健身',start:Date.now(),end:Date.now()+3600000,day:date(),minutes:60,allDay:false}];calendarSession.syncedDay=date()");
 assert.equal(a.run("plannedActivities()[0].cat"),3);assert.equal(a.run("plannedActivities()[0].minutes"),60);
 assert.equal(a.run("plannedActivities()[0].energyLevel"),-2);
 a.run("importCalendarEvent(0)");assert.equal(a.run('state.tasks[0].cat'),3);assert.equal(a.run('state.tasks[0].rewardType'),'sport');assert.equal(a.run('state.tasks[0].minutes'),60);
 assert.equal(a.run('plannedActivities().length'),1);
 a.run("state.calendar.rules=[{keywords:'健身',cat:5,level:1}];state.matchCalendarOverrides=true");
 assert.equal(a.run("calendarMatch({title:'健身'}).cat"),5);
 a.run("state.matchCalendarOverrides=false");assert.equal(a.run("calendarMatch({title:'健身'}).cat"),3);
});


test('random rewards are opt-in, independent, per-task override and non-random previews',()=>{
 const a=app();a.run("state.tasks=[{id:'work',...quickTaskDraft('备课',60),rewardType:'work',done:''}];state.log=[]");
 assert.deepEqual(a.json('state.randomRewards'),{enabled:false,coins:30,xp:10});
 assert.deepEqual(a.json('taskRewardRange(state.tasks[0])'),{coins:[54,54],xp:[29,29]});
 a.run("state.randomRewards.enabled=true");
 assert.deepEqual(a.json('taskRewardRange(state.tasks[0])'),{coins:[38,70],xp:[26,32]});
 assert.deepEqual(a.json("taskRewardRange({...state.tasks[0],randomMode:'off'})"),{coins:[54,54],xp:[29,29]});
 assert.deepEqual(a.json("taskRewardRange({...state.tasks[0],randomMode:'percent',randomCoins:50,randomXp:0})"),{coins:[27,81],xp:[29,29]});
 assert.deepEqual(a.json("taskRewardRange({...state.tasks[0],rewardMode:'manual',coins:10,xp:20})"),{coins:[10,10],xp:[20,20]});
 a.run("var savedRandom=Math.random;var draws=0;Math.random=()=>{draws++;return .4}");
 try {a.run("taskRewardRange(state.tasks[0]);tasksView();taskCompletionForm('work')");assert.equal(a.run('draws'),0)} finally {a.run("Math.random=savedRandom")}
});
test('random settlement persists on undo and reload; corrections use the original draw and factors',()=>{
 const a=app();a.run("state.tasks=[{id:'work',...quickTaskDraft('备课',60),rewardType:'work',done:''}];state.log=[];state.randomRewards.enabled=true;chooseDailyMode(1)");
 a.run("complete('work',{minutes:60,energy:-4})");const receipt=a.json('state.log[0].rewardReceipt'),coins=a.run('state.coins'),xp=a.run('state.xp');
 assert.ok(coins>=38&&coins<=70);assert.ok(xp>=26&&xp<=32);
 assert.equal(a.run('energyToday().raw'),36);assert.equal(a.run('receiptValid(state.log[0].rewardReceipt)'),true);
 a.run("complete('work')");assert.equal(a.run('state.log.length'),1);
 a.run("undoCompletion('work',state.log[0].id);state.randomRewards.enabled=false;setRewardMultiplier(-1,'coins',3)");
 const b=app(a.json('state'));b.run("complete('work',{minutes:60,energy:-4})");
 assert.deepEqual(b.json('state.log[0].rewardReceipt'),receipt);assert.equal(b.run('state.coins'),coins);assert.equal(b.run('state.xp'),xp);
 b.run("var expected=receiptAmount(state.log[0].rewardReceipt,30);editCompletion(state.log[0].id,{minutes:30,energy:-2})");
 assert.equal(b.run('state.coins'),b.run('expected.coins'));assert.equal(b.run('state.xp'),b.run('expected.xp'));
 assert.deepEqual(b.json('state.log[0].rewardReceipt'),receipt);assert.equal(b.run('energyToday().raw'),38);
});
test('manual interval draws inclusive integer bounds independently and remain unchanged when time is corrected',()=>{
 const a=app();a.run("state.tasks=[{id:'range',...quickTaskDraft('备课',60),rewardMode:'manual',randomMode:'range',coinRange:[10,20],xpRange:[1,3],done:''}];state.log=[];state.randomRewards.enabled=true");
 assert.deepEqual(a.json('taskRewardRange(state.tasks[0])'),{coins:[10,20],xp:[1,3]});
 assert.equal(a.run("randomValue({mode:'range',coins:[10,20]},'coins',0,0)"),10);
 assert.equal(a.run("randomValue({mode:'range',coins:[10,20]},'coins',0,.999999)"),20);
 a.run("complete('range',{minutes:60,energy:-4})");let c=a.run('state.coins'),x=a.run('state.xp');
 a.run("editCompletion(state.log[0].id,{minutes:10,energy:0})");assert.equal(a.run('state.coins'),c);assert.equal(a.run('state.xp'),x);
 const b=app(a.json('state'));assert.equal(b.run('state.tasks[0].randomMode'),'range');assert.equal(b.run('valid(state)'),true);
});
test('repeating tasks only lock a random receipt for the same occurrence; focus uses global settings without double payout',()=>{
 const a=app();a.run("state.tasks=[{id:'daily',...quickTaskDraft('备课',60,'daily'),done:''}];state.log=[];state.randomRewards.enabled=true;complete('daily',{minutes:60,energy:-4});undoCompletion('daily',state.log[0].id)");
 assert.ok(a.run('lockedReceipt(state.tasks[0])'));
 assert.equal(a.run("lockedReceipt(state.tasks[0],'2000-01-01')"),null);
 a.run("state.timer.task='daily'");assert.deepEqual(a.json('timerRewardRange(state.timer)'),{coins:[0,0],xp:[0,0]});
 a.run("state.timer.task='';state.timer.cat=0;state.timer.duration=60;state.timer.end=Math.max(+new Date(date()+'T00:00:00'),Date.now()-1);state.timer.remaining=0;tick();focusPause();finishFocusConfirmed(60)");
 assert.equal(a.run('state.log.length'),1);assert.equal(a.run('state.log[0].type'),'focus');assert.equal(a.run('receiptValid(state.log[0].rewardReceipt)'),true);assert.equal(a.run('state.focusMinutes'),60);
});
test('task reward choice validation, legacy migration and settings controls',()=>{
 const a=app();const old=a.json('state');delete old.randomRewards;const b=app(old);
 assert.equal(b.run('state.randomRewards.enabled'),false);
 assert.match(b.run('rewardSettingsView()'),/随机奖励设置/);
 b.run('randomSettingsForm()');assert.match(b.run("el('modal').innerHTML"),/金币浮动/);
 assert.match(b.run("rewardTaskFields(quickTaskDraft('备课',30))"),/区间随机/);
 assert.equal(b.run("readRewardChoice({rewardChoice:{value:'range'},coinMin:{value:'20'},coinMax:{value:'10'},xpMin:{value:'0'},xpMax:{value:'3'}})"),null);
 assert.equal(b.run("readRewardChoice({rewardChoice:{value:'percent'},randomCoins:{value:'51'},randomXp:{value:'10'}})"),null);
 assert.equal(b.run("readRewardChoice({rewardChoice:{value:'fixedAuto'}}).randomMode"),'off');
});


test('journey page shows approximate remaining duration, progress and actions without changing forecast or state',()=>{
 const a=app();a.run("state.journeys=[{...journeyDefault('Speakout 3rd Edition'),id:'journey',total:8,baseline:6,unit:'单元',unitMinutes:45,sessionMinutes:45,frequency:3,cap:2,target:'',start:date()}]");
 const before=a.json('state'),forecast=a.json('jforecast(state.journeys[0])'),view=a.run('journeyView()');
 const days=Math.max(1,Math.round((Date.parse(forecast.finish)-Date.parse(a.run('date()')))/86400000)+1);
 const expected=days<7?'约 '+days+' 天':'约 '+Math.round(days/7*10)/10+' 周';
 assert.ok(view.includes('<small>预计剩余</small><strong class="journey-date">'+expected+'</strong>'));
 assert.match(view,/按设定计划估算/);
 assert.match(view,/<strong class="journey-hours">1\.5 <span>h<\/span><\/strong>/);
 assert.match(view,/75%/);assert.match(view,/<small>已记录<\/small><strong class="journey-hours">0 <span>h<\/span><\/strong>/);
 assert.match(view,/计划节奏/);assert.match(view,/每周 3 单元/);assert.match(view,/journey-next-head/);
 assert.match(view,/journeyStart\('journey'\)/);assert.match(view,/journeyRecordForm\('journey'\)/);assert.match(view,/journeyHistory\('journey'\)/);assert.match(view,/class="journey-plan"/);
 assert.deepEqual(a.json('state'),before);assert.deepEqual(a.json('jforecast(state.journeys[0])'),forecast);
});
test('journey card handles completed, unset and infeasible projects; responsive styles scoped',()=>{
 const a=app();a.run("state.journeys=[{...journeyDefault('未设置'),id:'unset',total:0},{...journeyDefault('已完成'),id:'done',total:8,baseline:8},{...journeyDefault('困难目标'),id:'hard',total:100,baseline:0,target:date(),start:date(),unitMinutes:45,sessionMinutes:45,frequency:3,cap:1}]");
 const view=a.run('journeyView()');
 assert.match(view,/请先设置项目总量和已完成量/);assert.match(view,/✓ 旅程已完成/);assert.match(view,/现有频率与舒适上限无法按期完成/);
 assert.doesNotMatch(view,/journeyStart\('done'\)/);assert.match(view,/journeyHistory\('done'\)/);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.journey-date\{[^}]*white-space:nowrap/);
 assert.match(html,/@media\(max-width:350px\)\{[^}]*\}[^}]*\.journey-metrics\{grid-template-columns:1fr/);
 assert.ok(html.includes('journey.js?v='+JSON.parse(fs.readFileSync(require.resolve('../package.json'),'utf8')).version));
});

 test('inner seasons card uses a flat outline instead of shadow and heavy top stripe',()=>{const a=app();a.run("state.rhythm.cycle.enabled=true");const view=a.run('rhythmView()');assert.match(view,/class="card season-card"/);assert.doesNotMatch(view,/border-top:4px solid/);assert.match(view,/记录今天为月经第一天/);assert.match(view,/seasonwheel/);a.run("state.rhythm.cycle.enabled=false");assert.match(a.run('rhythmView()'),/class="card season-card"/);const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(html,/\.season-card\{box-shadow:none;border:1px solid var\(--line\)\}/);});


test('season theme follows actual cycle records and ignores legacy overrides, with safe default for uncertain or disabled cycles',()=>{
 const a=app();
 assert.equal(a.run("state.themeMode"),'white');
 assert.equal(a.run("activeTheme('auto')"),'white');
 a.run("state.rhythm.cycle.enabled=true;state.rhythm.cycle.length=28;state.rhythm.cycle.bleed=5;state.themeMode='auto'");
 for(const [day,expected] of [[1,'winter'],[8,'spring'],[14,'summer'],[23,'autumn'],[35,'white']]){
  a.run("state.rhythm.cycle.start=LifeCalendar.localDate?LifeCalendar.localDate():'';var tmp=new Date();tmp.setDate(tmp.getDate()-"+(day-1)+");state.rhythm.cycle.start=tmp.getFullYear()+'-'+String(tmp.getMonth()+1).padStart(2,'0')+'-'+String(tmp.getDate()).padStart(2,'0')");
  a.run("state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={}");if(day>5)a.run("state.rhythm.ends[state.rhythm.cycle.start]=addPlanDays(state.rhythm.cycle.start,4)");
  assert.equal(a.run('activeTheme()'),expected);
 }
 a.run("state.rhythm.days[date()]={...dayRecord(),season:'2'}");
 assert.equal(a.run("activeTheme()"),'white');
 a.run("state.rhythm.cycle.enabled=false");assert.equal(a.run('activeTheme()'),'white');
 assert.equal(a.run("activeTheme('autumn')"),'autumn');
});
test('theme setting persists, does not modify balances, daily state, or cycle records',()=>{
 const a=app();const before=a.json('state');
 assert.equal(a.run("setThemeMode('winter')"),true);
 assert.equal(a.run("activeTheme()"),'winter');
 const after=a.json('state');assert.deepEqual(after,{...before,themeMode:'winter'});
 assert.equal(app(after).run("activeTheme()"),'winter');
 assert.equal(a.run("setThemeMode('unknown')"),false);
 assert.equal(a.run("activeTheme()"),'winter');
 assert.equal(app({...after,themeMode:'bad'}).run("state.themeMode"),'white');
});
test('all four seasonal palettes are connected to the root, navigation, focus and appearance controls',()=>{
 const a=app();const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 for(const key of ['winter','spring','summer','autumn'])assert.ok(html.includes(':root[data-theme="'+key+'"]'));
 assert.match(html,/\.nav button\.active \.nav-icon\{background:var\(--nav-selected\)/);
 assert.match(html,/stroke="var\(--focus-ring\)" stroke-opacity="\.82" stroke-width="1\.9"/);
 assert.match(html,/class="focus-year-rings"/);
 assert.match(html,/class="focus-ring-core"[^>]*fill="var\(--light\)"/);assert.doesNotMatch(html,/focus-mist-gradient/);
 assert.match(html,/stroke="var\(--accent-border\)"/);
 assert.match(a.run("navIcon('timer')"),/url\(#nav-grad-timer\)/);
 for(const key of ['winter','spring','summer','autumn'])assert.ok(html.includes(':root[data-theme="'+key+'"]{--gradient-start:'));
 assert.match(a.run("profileView('settings')"),/主题设置/);
 assert.match(a.run('rhythmView()'),/主题外观/);
 a.run("themeSettingsForm()");assert.match(a.run("el('modal').innerHTML"),/随内在四季/);
 assert.match(a.run("themePreviewHtml('winter')"),/冬日雾蓝/);
});

test('summer rose palette is consistent with previews, seasonal accent and persisted theme selection',()=>{
 const a=app();const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const summer=html.match(/:root\[data-theme="summer"\]\{([^}]+)\}/)[1],winter=html.match(/:root\[data-theme="winter"\]\{([^}]+)\}/)[1];
 const row=a.json("themeChoices.find(t=>t[0]==='summer')");
 assert.equal(row[1],'盛夏玫瑰');assert.ok(summer.includes('--theme-accent:'+row[3]));assert.ok(summer.includes('--bg:'+row[4]));assert.ok(summer.includes('--light:'+row[5]));assert.notEqual(summer,winter);
 assert.equal(a.run('seasonInfo[2][3]'),'#d64354');
 assert.match(a.run("themePreviewHtml('summer')"),/盛夏玫瑰/);
 a.run("setThemeMode('summer')");assert.equal(app(a.json('state')).run('activeTheme()'),'summer');
});

test('warm white is default and automatic fallback, classic stays selectable and existing choices persist',()=>{
 const a=app();assert.equal(a.run('state.themeMode'),'white');assert.equal(a.run("activeTheme('auto',-1)"),'white');
 assert.deepEqual(a.json("[0,1,2,3].map(i=>activeTheme('auto',i))"),['winter','spring','summer','autumn']);
 for(const mode of ['classic','white','auto','winter','spring','summer','autumn']){
  const b=app({...a.json('state'),themeMode:mode});assert.equal(b.run('state.themeMode'),mode);
 }
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),manifest=JSON.parse(fs.readFileSync(require.resolve('../manifest.webmanifest'),'utf8'));
 const white=html.match(/:root\[data-theme="white"\]\{([^}]+)\}/)[1],row=a.json("themeChoices.find(t=>t[0]==='white')");
 assert.ok(white.includes('--green:'+row[3]));assert.ok(white.includes('--bg:'+row[4]));assert.ok(white.includes('--light:'+row[5]));
 assert.equal(manifest.background_color,row[4]);assert.equal(manifest.theme_color,row[4]);assert.match(html,/data-theme="white"/);
 assert.match(a.run("themePreviewHtml('white')"),/暖瓷米白/);assert.match(a.run("themePreviewHtml('classic')"),/常青松绿/);
});

test('character progression uses increasing XP requirements, with exact thresholds and no XP loss',()=>{
 const a=app();const expected=[[0,1,0,100],[99,1,99,100],[100,2,0,120],[219,2,119,120],[220,3,0,140],[360,4,0,160],[519,4,159,160],[520,5,0,180],[1620,10,0,280],[5320,20,0,480]];
 // Cumulative threshold: 10*(level-1)*(level+8).
 for(const [xp,level,earned,required] of expected){
  const p=a.json('characterProgress('+xp+')');assert.equal(p.level,level);assert.equal(p.earned,earned);assert.equal(p.required,required);assert.equal(p.remaining,required-earned);assert.ok(p.percent>=0&&p.percent<100);
 }
 for(const level of [1,2,10,50,100,10000]){
  const n=a.run('characterThreshold('+level+')');assert.equal(a.run('characterProgress('+n+').level'),level);
  if(level>1)assert.equal(a.run('characterProgress('+(n-1)+').level'),level-1);
 }
 const p=a.json('characterProgress(Number.MAX_SAFE_INTEGER)');assert.ok(p.percent>=0&&p.percent<100);assert.ok(Number.isSafeInteger(p.level));
 a.run("state.xp=1000;state.attr=[200,300,500,0,0,0,0];state.coins=42");const before=a.json('state');const b=app(before);const view=b.run('profileView()');
 assert.deepEqual(b.json('state'),before);assert.match(view,/Lv\. 7 /);assert.match(view,/100 \/ 220 XP/);assert.match(view,/距下一级 120 XP/);assert.doesNotMatch(view,/累计 1000 XP/);assert.match(view,/Lv\. 3 · 200 XP/);assert.match(view,/Lv\. 6 · 500 XP/);
});
test('character progression updates on task completion and undo without altering element progression',()=>{
 const a=app();a.run("state.xp=95;state.attr=[95,0,0,0,0,0,0];state.tasks=[{id:'leveltest',...quickTaskDraft('备课',30),rewardMode:'manual',coins:1,xp:10,done:''}];state.log=[]");
 a.run("complete('leveltest',{minutes:30,energy:-2})");assert.equal(a.run('characterProgress(state.xp).level'),2);assert.equal(a.run('state.xp'),105);assert.equal(a.run('state.attr[0]'),105);
 a.run("undoCompletion('leveltest',state.log[0].id)");assert.equal(a.run('characterProgress(state.xp).level'),1);assert.equal(a.run('state.xp'),95);assert.equal(a.run('state.attr[0]'),95);
});

test('shop icons and edit controls are fixed independently of redeem buttons; stored products are unchanged',()=>{
 const a=app();a.run("state.shop=[{id:'coffee',name:'咖啡时光',icon:'☕',price:45,desc:'享受饮品'},{id:'game',name:'游戏时间 30 分钟',icon:'🎮',price:60,desc:'安心玩一会儿'}];state.coins=57");
 const before=a.json('state'),view=a.run('shopView()');
 assert.match(view,/<div class="shopcard-head"><div class="shopicon" aria-hidden="true">☕<\/div><h3>咖啡时光<\/h3><button class="ghost shop-edit" aria-label="编辑商品：咖啡时光"/);
 assert.match(view,/onclick="shopForm\('coffee'\)"/);assert.match(view,/class="shop-redeem"  onclick="buy\('coffee'\)"/);assert.match(view,/class="shop-redeem" disabled onclick="buy\('game'\)"/);
 assert.match(view,/class="shop-price"><svg class="resource-icon resource-coin"[^>]*>[\s\S]*?<\/svg> 45<\/span>/);assert.deepEqual(a.json('state'),before);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(html,/\.shopicon\{width:48px;height:48px;min-width:48px;max-width:48px;flex:0 0 48px/);assert.match(html,/\.shopcard \.shop-edit\{width:44px;height:44px/);assert.doesNotMatch(html,/\.shopcard button\{width:100%/);
 a.run("state.inventory=[{id:'gift',name:'咖啡时光',icon:'☕',desc:'享受饮品',price:45,used:false}]");assert.match(a.run('bagView()'),/class="shopicon" aria-hidden="true">☕/);
});

test('profile folds start collapsed, preserve expansion across rendering and never change user data',()=>{
 const a=app(),before=a.json('state'),view=a.run("profileView('growth')")+a.run("profileView('review')")+a.run("profileView('settings')");
 for(const key of ['achievements','rewards','multipliers','reward-tools','appearance','updates','data']){
  assert.ok(view.includes('data-profile-fold="'+key+'"'));assert.ok(!view.includes('data-profile-fold="'+key+'" open'));
 }
 assert.match(view,/七元素属性/);assert.match(view,/累计专注 · 分钟/);assert.match(view,/onclick="checkForUpdate\(\)"/);
 assert.match(view,/onclick="exportData\(\)"/);assert.match(view,/onclick="activityTypesForm\(\)"/);assert.match(view,/onclick="smartRulesForm\(\)"/);assert.match(view,/onclick="randomSettingsForm\(\)"/);
 assert.match(view,/onclick="taskArchive\(\)"/);assert.doesNotMatch(view,/onclick="focusArchive\(\)"/);
 a.run("var foldNode={open:false};var foldEvent={preventDefault(){},currentTarget:{parentElement:foldNode}};profileToggle(foldEvent,'updates')");
 assert.equal(a.run('foldNode.open'),true);assert.match(a.run("profileView('settings')"),/data-profile-fold="updates" open/);
 a.run("profileToggle(foldEvent,'updates')");assert.equal(a.run('foldNode.open'),false);assert.doesNotMatch(a.run("profileView('settings')"),/data-profile-fold="updates" open/);
 assert.deepEqual(a.json('state'),before);
 assert.doesNotMatch(app(before).run("profileView('settings')"),/data-profile-fold="updates" open/);
});

test('shared tag library migrates tasks, task history and focus notes, deduplicates and remembers deleted assignments',()=>{
 const a=app();a.run("state.tasks=[{id:'lesson',...quickTaskDraft('英语备课',30),tags:['备课','English'],done:''}];state.log=[{id:'old',type:'task',text:'上课',date:date(),coins:0,xp:0,tags:['授课','english']},{id:'focus',type:'focus',text:'专注 阅读',date:date(),coins:0,xp:0,tags:'阅读，灵感'}];delete state.tagLibrary");
 const b=app(a.json('state'));
 assert.equal(b.run('tagIndex(state).size'),5);assert.equal(b.run("tagIndex(state).get('english').tasks"),1);assert.equal(b.run("tagIndex(state).get('english').history"),1);
 b.run("rememberTags(['长期积累']);state.tasks=[];state.log=[];save()");
 const c=app(b.json('state'));assert.equal(c.run('tagIndex(state).size'),6);assert.match(c.run("tagEditor({tags:[]})"),/搜索或创建标签/);
 assert.deepEqual(c.json("tagSuggestions('English').map(x=>x.name)"),['English']);
});
test('tag suggestions prioritize related task names, exclude selected tags and use historical labels',()=>{
 const a=app();a.run("state.tasks=[{id:'lesson',...quickTaskDraft('英语备课',30),tags:['教研','英语'],done:''}];state.log=[{type:'task',text:'英语备课',tags:['课件'],date:date(),coins:0,xp:0}];state.tagLibrary=[{name:'常用',uses:100,last:123}]");
 assert.equal(a.run("tagSuggestions('',[],'英语备课')[0].related"),true);
 assert.deepEqual(a.json("tagSuggestions('英语',['英语'],'英语备课')"),[]);
 assert.deepEqual(a.json("tagSuggestions('课',[],'英语备课').map(t=>t.name)"),['课件']);
 assert.match(a.run("tagEditor({name:'英语备课',tags:['英语']})"),/data-tag="英语"/);
 assert.match(a.run("tagEditorSuggestions('新标签',[],'')"),/创建「新标签」/);
});
test('tag chips can be selected, removed and committed without mutating the library before saving',()=>{
 const a=app();a.run("state.tagLibrary=[{name:'English',uses:3,last:0}];var tagForm={elements:{tags:{value:'[]'},tagQuery:{value:'english',dataset:{mode:'task',initialCount:'0'}}}}");
 assert.equal(a.run('commitTagQuery(tagForm)'),true);assert.deepEqual(a.json('tagSelection(tagForm)'),['English']);
 a.run("tagForm.elements.tagQuery.value='新标签，阅读';commitTagQuery(tagForm)");assert.deepEqual(a.json('tagSelection(tagForm)'),['English','新标签','阅读']);
 a.run("removeEditorTag(tagForm,'english')");assert.deepEqual(a.json('tagSelection(tagForm)'),['新标签','阅读']);
 assert.equal(a.run('state.tagLibrary.length'),1);
 a.run("rememberTags(tagEditorValue(tagForm))");assert.equal(a.run('tagIndex(state).size'),3);
 a.run("tagForm.elements.tagQuery.value='长'.repeat(31)");assert.equal(a.run('tagEditorValue(tagForm)'),null);
});
test('renaming, merging and deleting update all shared references without changing rewards or notes',()=>{
 const a=app();a.run("state.tasks=[{id:'lesson',...quickTaskDraft('备课',30),tags:['备课','教学'],done:''}];state.log=[{id:'old',type:'task',text:'备课',date:date(),coins:7,xp:5,tags:['备课','教学'],note:'备课笔记'},{id:'focus',type:'focus',text:'专注',date:date(),coins:2,xp:1,tags:'备课，灵感',note:'备课想法'}];state.coins=9;state.xp=6;state.tagLibrary=tagStorage(tagIndex(state));taskTagFilter=taskTagKey('备课')");
 assert.equal(a.run("changeTag(taskTagKey('备课'),'教学')"),true);
 assert.deepEqual(a.json('state.tasks[0].tags'),['教学']);assert.deepEqual(a.json('state.log[0].tags'),['教学']);assert.equal(a.run('state.log[1].tags'),'教学，灵感');assert.equal(a.run('taskTagFilter'),'教学');
 assert.equal(a.run("changeTag(taskTagKey('教学'),'教研')"),true);assert.equal(a.run("tagIndex(state).has('教学')"),false);
 assert.equal(a.run("changeTag(taskTagKey('教研'),null)"),true);assert.deepEqual(a.json('state.tasks[0].tags'),[]);assert.equal(a.run('state.log[1].tags'),'灵感');assert.equal(a.run('taskTagFilter'),'');
 assert.deepEqual(a.json('[state.coins,state.xp,state.log[0].note,state.log[1].note]'),[9,6,'备课笔记','备课想法']);
 const b=app(a.json('state'));assert.equal(b.run("tagIndex(state).has('教研')"),false);
 assert.match(b.run("profileView('settings')"),/标签管理/);b.run('tagManager()');assert.match(b.run("el('modal').innerHTML"),/灵感/);
});

test('journal cards group dates, distinguish actual EP, omit empty notes and keep both actions',()=>{
 const a=app();a.run("state.log=[{id:'one',type:'task',text:'快乐小事',date:'2026-12-09',minutes:2,energy:1.2,estimatedEnergy:1.2,note:'开心！\\n第二行',tags:['日记'],coins:1,xp:1},{id:'two',type:'task',text:'文1',date:'2026-12-09',minutes:180,energy:-12,note:'',coins:0,xp:0},{id:'three',type:'task',text:'旧记录',date:'2026-12-08',coins:0,xp:0}];taskArchive()");
 const view=a.run("el('modal').innerHTML");assert.match(view,/class="sheet journal-sheet report-header-sheet task-archive-sheet"/);assert.equal((view.match(/2026年12月9日/g)||[]).length,1);
 assert.match(view,/class="journal-ep ep-positive">\+1.2 EP/);assert.match(view,/class="journal-ep ep-negative">-12 EP/);assert.doesNotMatch(view,/预计 \+1.2/);
 assert.match(view,/class="journal-note">开心！\n第二行/);assert.equal((view.match(/class="journal-note"/g)||[]).length,1);
 assert.match(view,/onclick="editTaskNote\('one'\)"/);assert.match(view,/onclick="editCompletionForm\('two'\)"/);assert.match(view,/写下想法/);assert.doesNotMatch(view,/暂无想法/);
 assert.match(view,/#日记/);a.run("taskArchiveQuery='开心';taskArchive()");assert.doesNotMatch(a.run("el('modal').innerHTML"),/文1/);
});
test('focus, journey and daily notes use shared typography without changing saved data or actions',()=>{
 const a=app();a.run("state.log=[{id:'focus',type:'focus',text:'专注 30 分钟',date:date(),minutes:30,note:'<idea>',tags:'学习，阅读',focusMood:'心流',cat:1,coins:1,xp:1}];state.journeys=[{...journeyDefault('学习'),id:'project',total:8,records:[{id:'manual',day:date(),minutes:30,quantity:1,note:'学习心得',focusId:''},{id:'linked',day:date(),minutes:30,quantity:1,note:'',focusId:'focus'}]}];state.rhythm.days[date()]={...dayRecord(),notes:'状态良好'}");
 const before=a.json('state');a.run('focusArchive()');let v=a.run("el('modal').innerHTML");
 assert.match(v,/&lt;idea&gt;/);assert.match(v,/#学习/);assert.match(v,/心流/);assert.match(v,/focusNoteForm\('focus'\)/);assert.doesNotMatch(v,/focusNoteTask\('focus'\)/);assert.match(v,/exportFocusNotes\(\)/);
 a.run("journeyHistory('project')");v=a.run("el('modal').innerHTML");assert.match(v,/journey-history-activity-grid/);
 a.run("journeyHistoryActivity('project','学习')");v=a.run("el('modal').innerHTML");assert.match(v,/学习心得/);assert.match(v,/查看原记录 · 学习/);
 const manualTrace=Number(v.match(/recordTraceInvoke\((\d+)\)/)[1]);assert.equal(a.run('recordTraceInvoke('+manualTrace+')'),true);assert.match(a.run("el('modal').innerHTML"),/编辑手动记录/);a.run('closeModal()');
 a.run("journeyHistoryActivity('project','自由专注')");v=a.run("el('modal').innerHTML");assert.match(v,/&lt;idea&gt;/);const focusTrace=Number(v.match(/recordTraceInvoke\((\d+)\)/)[1]);assert.equal(a.run('recordTraceInvoke('+focusTrace+')'),true);assert.match(a.run("el('modal').innerHTML"),/fnform/);a.run('closeModal()');
 a.run('rhythmStateArchive()');assert.match(a.run("el('modal').innerHTML"),/class="journal-note">状态良好/);assert.deepEqual(a.json('state'),before);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(html,/\.journal-card\{[^}]*background:var\(--paper\)[^}]*box-shadow:none/);assert.match(html,/\.journal-note\{font-size:14px;[^}]*color:var\(--ink\)/);assert.match(html,/\.journal-actions\{display:flex;justify-content:space-between/);assert.match(html,/\.journal-action\{[^}]*min-height:44px;[^}]*font-size:12px/);
});

test('garden progress is independent of missed planned days; valid records revive plants and rest days do not count',()=>{
 const a=app();a.run("var p={...journeyDefault(),total:10,baseline:2,start:'2026-12-01',gardenSince:'2026-12-01',weekdays:[1,3,5],plant:'cactus'}");
 assert.equal(a.run("gardenState(p,'2026-12-02').missed"),0);
 assert.equal(a.run("gardenState(p,'2026-12-04').missed"),1);
 assert.equal(a.run("gardenState(p,'2026-12-08').health"),'dry');
 assert.equal(a.run("gardenState(p,'2026-12-15').health"),'dormant');
 assert.equal(a.run("gardenState(p,'2026-12-15').percent"),20);
 a.run("p.records.push({day:'2026-12-15',minutes:30,quantity:0})");
 assert.equal(a.run("gardenState(p,'2026-12-15').health"),'healthy');
 assert.equal(a.run("gardenState(p,'2026-12-15').percent"),20);
 a.run("p.baseline=10");assert.equal(a.run("gardenState(p,'2027-01-01').health"),'complete');assert.equal(a.run("gardenState(p,'2027-01-01').icon"),'🌵');
});
test('garden migration grants a fresh start; pause/resume and archive retain all records, XP and coins',()=>{
 const a=app();a.run("state.journeys=[{...journeyDefault('旧项目'),id:'old',total:10,baseline:2,start:'2020-01-01',records:[]}];delete state.journeys[0].gardenSince;delete state.journeys[0].plant;delete state.journeys[0].paused");
 const b=app(a.json('state'));assert.equal(b.run("gardenState(state.journeys[0]).health"),'healthy');assert.equal(b.run("state.journeys[0].plant"),'sunflower');
 const before=b.json('[state.coins,state.xp,state.journeys[0].records,state.journeys[0].baseline]');
 assert.equal(b.run("gardenTogglePause('old')"),true);assert.equal(b.run("gardenState(state.journeys[0],'2099-01-01').health"),'paused');
 assert.match(b.run('journeyView()'),/休养中的旅程/);assert.doesNotMatch(b.run('journeyView()'),/journeyStart\('old'\)/);
 assert.equal(b.run("gardenTogglePause('old')"),true);assert.equal(b.run("gardenState(state.journeys[0]).missed"),0);assert.deepEqual(b.json('[state.coins,state.xp,state.journeys[0].records,state.journeys[0].baseline]'),before);
 b.run("state.journeys[0].baseline=10");assert.match(b.run('journeyView()'),/成长花园/);assert.doesNotMatch(b.run('journeyView()'),/journeyStart\('old'\)/);
});
test('focus archive emphasizes subject, duration, time and note; old records stay readable',()=>{
 const a=app();a.run("var l={id:'focus',type:'focus',text:'专注 30 分钟 · 阅读',date:date(),minutes:30,cat:4,note:'心得',tags:'阅读',focusMood:'心流',energy:-2,sessionStartedAt:Date.now()-1800000,sessionEndedAt:Date.now(),notePending:true};state.log=[l]");
 const v=a.run('focusJournalCard(l)');assert.match(v,/<h3>阅读<\/h3>/);assert.match(v,/30 分钟/);assert.match(v,/class="focus-record-detail"/);assert.match(v,/编辑想法/);assert.doesNotMatch(v,/转为待办/);assert.match(v,/心得/);
 a.run("focusNoteForm('focus')");assert.match(a.run("el('modal').innerHTML"),/focus-record-heading/);assert.match(a.run("el('modal').innerHTML"),/稍后填写/);
 a.run("l.notePending=false;focusNoteForm('focus')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/跳过本次笔记/);
 assert.equal(a.run("focusRecordTitle({text:'专注 25 分钟'})"),'自由专注');
});

test('seasonal seed choices follow inner seasons, not visual theme; existing species survive season changes',()=>{
 const a=app();assert.deepEqual(a.json("[-1,0,1,2,3].map(i=>gardenSeedChoices(i).map(r=>r[0]))"),[['bamboo','cactus','pine','fern','ivy','snakeplant','monstera'],['plum','camellia','snowdrop','wintersweet','narcissus','cyclamen','christmasrose'],['tulip','cherry','daisy','lilyofthevalley','peony','wisteria','magnolia'],['sunflower','lotus','lavender','hydrangea','gardenia','jasmine','lily'],['oak','maple','chrysanthemum','osmanthus','spiderlily','cottonrose','cosmos']]);
 a.run("state.rhythm.cycle.enabled=false;state.themeMode='summer'");assert.equal(a.run('gardenSeedSeason()'),-1);assert.match(a.run("gardenPlantField(journeyDefault())"),/常青专属种子/);assert.doesNotMatch(a.run("gardenPlantField(journeyDefault())"),/向日葵/);
 a.run("state.rhythm.cycle.enabled=true;state.rhythm.cycle.start=addPlanDays(date(),-7);state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={[state.rhythm.cycle.start]:addPlanDays(date(),-3)};state.rhythm.days[date()]={...dayRecord(),season:'3'}");assert.equal(a.run('gardenSeedSeason()'),1);assert.match(a.run("gardenPlantField(journeyDefault())"),/春季专属种子/);assert.doesNotMatch(a.run("gardenPlantField(journeyDefault())"),/仙人掌/);
 a.run("state.journeys[0].plant='cactus';state.journeys[0].seedSeason=-1");assert.match(a.run("gardenPlantField(state.journeys[0],true)"),/仙人掌/);assert.doesNotMatch(a.run("gardenPlantField(state.journeys[0],true)"),/name="plant"/);
 const b=app(a.json('state'));assert.equal(b.run('state.journeys[0].plant'),'cactus');assert.equal(b.run('gardenState(state.journeys[0]).seedSeason'),-1);
});
test('timer-first view keeps countdown, presets, subject settings, notes and history; active sessions lock changes',()=>{
 const a=app();a.run("state.timer.duration=25;state.timer.remaining=1500;state.timer.end=null;state.timer.sessionStartedAt=null;state.timer.noteDraft='';state.tasks=[{id:'study',...quickTaskDraft('阅读',30),cat:4,done:'',planDay:date(),planInbox:false}];state.journeys=[{...journeyDefault('Speakout'),id:'learn',total:10,cat:1}]");
 let v=a.run('focusView()');assert.match(v,/id="clock" aria-label="25:00"/);assert.match(v,/focus-settings-link/);assert.match(v,/onclick="focusArchive\(\)"/);assert.ok(v.indexOf('id="clock"')<v.indexOf('专注随手记'));assert.doesNotMatch(v,/id="duration"/);
 assert.equal(a.run("applyFocusSettings(45,'task:study',0)"),true);assert.deepEqual(a.json('[state.timer.duration,state.timer.remaining,state.timer.cat,state.timer.task,state.timer.journeyId]'),[45,2700,4,'study','']);
 assert.equal(a.run("applyFocusSettings(30,'journey:learn',0)"),true);assert.deepEqual(a.json('[state.timer.cat,state.timer.task,state.timer.journeyId]'),[1,'','learn']);
 a.run("state.timer.remaining=600;state.timer.sessionStartedAt=Date.now()-1000;state.timer.noteDraft='保留笔记'");assert.equal(a.run("applyFocusSettings(25,'',3)"),false);assert.equal(a.run('focusLocked()'),true);v=a.run('focusView()');assert.match(v,/已暂停/);assert.match(v,/id="clock" aria-label="10:00"/);assert.match(v,/继续/);assert.match(v,/保留笔记/);assert.match(v,/focus-note-fold">[\s\S]*已有草稿/);
 a.run("state.timer.end=Date.now()+600000");assert.match(a.run('focusView()'),/专注进行中/);assert.equal(a.run("applyFocusSettings(15,'',0)"),false);
});

test('manual focus preserves timer, records real minutes and optional reward once; duplicates need confirmation',()=>{
 const a=app();a.run("state.log=[];state.tasks=[];state.timer.end=null;state.timer.sessionStartedAt=null;state.timer.remaining=state.timer.duration*60;var d={name:'阅读英文文章',minutes:45,cat:4,subject:'',quantity:0,note:'心得',tags:['阅读'],reward:false};var before=JSON.stringify(state.timer);var c=state.coins,x=state.xp,m=state.focusMinutes");
 assert.ok(a.run('recordManualFocus(d)'));assert.equal(a.run('recordManualFocus(d)'),false);
 assert.deepEqual(a.json('[state.coins-c,state.xp-x,state.focusMinutes-m,state.log[0].source,state.log[0].sessionStartedAt,state.log[0].note]'),[0,0,45,'manual',null,'心得']);
 assert.equal(a.run('JSON.stringify(state.timer)===before'),true);assert.match(a.run('focusJournalCard(state.log[0])'),/手动补录/);assert.match(a.run('focusView()'),/补录专注/);
 a.run("state.timer.end=Date.now()+100000");assert.equal(a.run("recordManualFocus({...d,allowDuplicate:true})"),false);
});
test('manual linked focus awards no duplicate task rewards and nourishes a journey only once',()=>{
 const a=app();a.run("state.log=[];state.tasks=[{id:'work',...quickTaskDraft('备课',30),cat:0,done:''}];state.journeys=[{...journeyDefault('Speakout'),id:'learn',total:10,cat:1,level:-2}];var c=state.coins,x=state.xp;var d={name:'',minutes:30,cat:6,subject:'task:work',tags:[],reward:true}");
 assert.ok(a.run('recordManualFocus(d)'));assert.deepEqual(a.json('[state.coins-c,state.xp-x,state.log[0].taskId,state.log[0].cat]'),[0,0,'work',0]);
 a.run("d={...d,subject:'journey:learn',quantity:2}");assert.ok(a.run('recordManualFocus(d)'));assert.equal(a.run('recordManualFocus(d)'),false);
 assert.equal(a.run('state.journeys[0].records.length'),1);assert.equal(a.run('jdone(state.journeys[0])'),2);assert.equal(a.run('state.journeys[0].records[0].focusId===state.log[0].id'),true);
 assert.equal(a.run('gardenState(state.journeys[0]).health'),'healthy');assert.equal(a.run('state.log[0].energy'),-3);assert.equal(a.run('valid(state)'),true);
});

test('behavior weekly regulation rewards improvements without deductions, XP or EP changes',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'observe',name:'游戏',created:'2026-11-02',resumeFrom:'2026-11-02',rules:[brule({from:'2026-11-02',direction:'reduce',metric:'count',reward:10,xp:5,penalty:8})],entries:[{day:'2026-11-03',count:7},{day:'2026-11-10',count:4},{day:'2026-11-17',count:6}]}];state.coins=3;var e=energyToday().raw,x=state.xp");
 assert.equal(a.run("settleBehavior('observe','2026-11-02',true,'2026-11-09')"),true);assert.equal(a.run("state.behaviors[0].reviews[0].status"),'baseline');
 assert.equal(a.run("settleBehavior('observe','2026-11-09',true,'2026-11-16')"),true);assert.deepEqual(a.json('[state.coins,state.xp-x,energyToday().raw-e]'),[13,0,0]);
 assert.equal(a.run("settleBehavior('observe','2026-11-09',true,'2026-11-16')"),false);
 a.run("state.coins=3");assert.equal(a.run("settleBehavior('observe','2026-11-16',true,'2026-11-23')"),true);assert.deepEqual(a.json('[state.coins,state.xp-x,energyToday().raw-e]'),[3,0,0]);assert.equal(a.run('state.behaviors[0].reviews.at(-1).status'),'worse');assert.equal(a.run('state.behaviors[0].reviews.at(-1).coins'),0);assert.equal(a.run('state.log[0].type'),'behavior_week');assert.equal(a.run('state.log[0].energy'),undefined);
});
test('behavior missing weeks are not zero baselines, targets protect stable success, skip has no penalty',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'observe',name:'游戏',created:'2026-11-02',resumeFrom:'2026-11-02',rules:[brule({from:'2026-11-02',direction:'reduce',metric:'count',target:3,maintain:true,reward:10,xp:5,penalty:8})],entries:[{day:'2026-11-03',count:1},{day:'2026-11-10',count:2},{day:'2026-11-17',count:8}]}];var c=state.coins,x=state.xp");
 assert.equal(a.run("settleBehavior('observe','2026-11-02',true,'2026-11-09')"),true);
 assert.equal(a.run("behaviorPreview(state.behaviors[0],'2026-11-09','2026-11-16').status"),'maintained');
 assert.equal(a.run("settleBehavior('observe','2026-11-09',true,'2026-11-16')"),true);
 assert.equal(a.run("settleBehavior('observe','2026-11-16',false,'2026-11-23')"),true);assert.deepEqual(a.json('[state.coins-c,state.xp-x]'),[10,0]);
 assert.equal(a.run("behaviorPreview(state.behaviors[0],'2026-11-23','2026-11-30').status"),'baseline');
 assert.equal(a.run("behaviorPreview(state.behaviors[0],'2026-11-30','2026-11-30')"),null);
});
test('behavior records track time, count and quantity independently; real EP only, local backup and undo',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'sample',name:'阅读',created:date(),rules:[brule({from:bweek(),metric:'minutes'})]}];var c=state.coins,x=state.xp,e=energyToday().raw");
 assert.equal(a.run("behaviorAdd('sample',{count:1})"),false);
 assert.equal(a.run("behaviorAdd('sample',{count:2,minutes:30,quantity:5,energy:-1,note:'真实感受'})"),true);
 assert.deepEqual(a.json("[behaviorSum(state.behaviors[0],date(),date(),'count'),behaviorSum(state.behaviors[0],date(),date(),'minutes'),behaviorSum(state.behaviors[0],date(),date(),'quantity'),state.coins-c,state.xp-x,energyToday().raw-e]"),[2,30,5,0,0,-1]);
 assert.match(a.run('behaviorView()'),/日常观察/);a.run("behaviorHistory('sample')");assert.match(a.run("el('modal').innerHTML"),/每日行为记录趋势/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/热力图|日均记录/);assert.match(a.run("el('modal').innerHTML"),/真实感受/);
 const b=app(a.json('state'));assert.equal(b.run("state.behaviors[0].entries.length"),1);assert.equal(b.run("behaviorRemove('sample',state.behaviors[0].entries[0].id)"),true);assert.equal(b.run("state.log.some(l=>l.type==='behavior_activity')"),false);
 assert.equal(a.run('valid(state)'),true);
});

test('behavior links combine task, tag, element and type filters without duplicate task focus or journey records',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'reading',links:[{from:date(),config:blConfig({sources:['task','focus','journey'],tags:['阅读'],cats:[4],logic:'all'})}]}];state.tasks=[{id:'read',...quickTaskDraft('阅读',45),cat:4,tags:['阅读'],done:date()}];state.log=[{id:'tasklog',text:'阅读',date:date(),type:'task',taskId:'read',cat:4,tags:['阅读'],activityType:'study',minutes:45,coins:0,xp:0},{id:'focuslog',text:'专注 45 分钟 · 阅读',date:date(),type:'focus',taskId:'read',cat:4,tags:'阅读',minutes:45,coins:0,xp:0},{id:'journeylog',text:'专注 30 分钟 · 学习',date:date(),type:'focus',journeyId:'learn',cat:4,tags:'阅读',minutes:30,coins:0,xp:0}];state.journeys=[{...journeyDefault('学习'),id:'learn',cat:4,total:10,records:[{id:'rec',day:date(),minutes:30,quantity:2,focusId:'journeylog'}]}]");
 assert.deepEqual(a.json("['count','minutes','quantity'].map(m=>behaviorSum(state.behaviors[0],date(),date(),m))"),[2,75,2]);
 a.run("state.log[0].minutes=60");assert.equal(a.run("behaviorSum(state.behaviors[0],date(),date(),'minutes')"),90);
 a.run("state.log=state.log.filter(x=>x.id!=='tasklog')");assert.equal(a.run("behaviorSum(state.behaviors[0],date(),date(),'minutes')"),75);
 a.run("state.behaviors[0].links[0].config=blConfig({sources:['focus'],tasks:['read']})");assert.equal(a.run("behaviorSum(state.behaviors[0],date(),date(),'count')"),1);
 a.run("state.behaviors[0].links[0].config=blConfig({sources:['focus'],cats:[4],types:['study'],logic:'all'});state.log[0].activityType='study'");assert.equal(a.run("behaviorSum(state.behaviors[0],date(),date(),'count')"),2);
 a.run("state.log[1].activityType='explore'");assert.equal(a.run("behaviorSum(state.behaviors[0],date(),date(),'count')"),1);
});
test('behavior linked weekly snapshots survive source changes and local backups without new reward or EP entries',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'reading',created:'2026-11-02',resumeFrom:'2026-11-02',rules:[brule({from:'2026-11-02',direction:'increase',metric:'minutes',reward:10,xp:5})],links:[{from:'2026-11-02',config:blConfig({sources:['task'],tags:['阅读']})}]}];state.log=[{id:'one',text:'阅读',date:'2026-11-03',type:'task',tags:['阅读'],minutes:30,cat:4,coins:0,xp:0},{id:'two',text:'阅读',date:'2026-11-10',type:'task',tags:['阅读'],minutes:45,cat:4,coins:0,xp:0}];var e=energyToday().raw,c=state.coins");
 assert.equal(a.run("settleBehavior('reading','2026-11-02',true,'2026-11-09')"),true);assert.equal(a.run("settleBehavior('reading','2026-11-09',true,'2026-11-16')"),true);
 a.run("state.log=state.log.filter(x=>x.id!=='two')");assert.equal(a.run("behaviorSum(state.behaviors[0],'2026-11-09','2026-11-15','minutes')"),45);assert.equal(a.run('state.coins-c'),10);assert.equal(a.run('energyToday().raw-e'),0);
 const b=app(a.json('state'));assert.equal(b.run("behaviorSum(state.behaviors[0],'2026-11-09','2026-11-15','minutes')"),45);assert.match(b.run("behaviorView()"),/联动设置/);
});
test('behavior link backfill and rule changes establish a fresh baseline and rename tags without broadening deleted predicates',()=>{
 const a=app();a.run("state.log=[{id:'old',text:'阅读',date:'2026-11-01',type:'task',tags:['阅读'],minutes:30,cat:4,coins:0,xp:0}];state.behaviors=[{...bdefault(),id:'reading'}];var b=state.behaviors[0];var c=state.coins");
 assert.equal(a.run("blSet(b,{sources:['task'],tags:['阅读']},true)"),true);assert.equal(a.run("behaviorSum(b,'2026-11-01','2026-11-01','count')"),1);assert.equal(a.run('b.resumeFrom===bnext(date())'),true);assert.equal(a.run('state.coins-c'),0);
 a.run("blTagChange(taskTagKey('阅读'),'精读');state.log[0].tags=['精读']");assert.equal(a.run("behaviorSum(b,'2026-11-01','2026-11-01','count')"),1);
 a.run("blTagChange(taskTagKey('精读'),null);state.log[0].tags=[]");assert.equal(a.run("behaviorSum(b,'2026-11-01','2026-11-01','count')"),0);
});

test('element report uses actual records, deduplicates linked sessions, excludes projections and preserves unknown categories',()=>{
 const a=app();a.run("state.log=[{id:'tasklog',type:'task',text:'阅读',date:date(),taskId:'read',cat:4,minutes:45,xp:20,coins:0},{id:'focuslog',type:'focus',text:'专注 45 分钟',date:date(),taskId:'read',cat:4,minutes:45,xp:0,coins:0},{id:'journeylog',type:'focus',text:'专注 30 分钟',date:date(),journeyId:'learn',cat:1,minutes:30,xp:12,coins:0},{id:'old',type:'task',text:'旧记录',date:date(),xp:5,coins:0},{id:'weekly',type:'behavior_week',text:'周奖励',date:date(),cat:3,xp:5,coins:10},{id:'ep',type:'behavior_activity',text:'活动',date:date(),cat:3,minutes:20,xp:0,coins:0,energy:-1}];state.journeys=[{...journeyDefault('学习'),id:'learn',cat:1,total:10,records:[{id:'rec',day:date(),focusId:'journeylog',minutes:30,quantity:1},{id:'manual',day:date(),minutes:15,quantity:1,focusId:''}]}];state.behaviors=[{...bdefault(),id:'game',cat:3,entries:[{id:'entry',day:date(),minutes:20,count:1,quantity:0}]}]");
 const r=a.json('reflectElements(date(),date())');assert.equal(r.totalMinutes,110);assert.equal(r.totalXP,42);assert.equal(r.totalTasks,2);assert.equal(r.missing,1);assert.equal(r.values[4].minutes,45);assert.equal(r.values[1].minutes,45);assert.equal(r.values[3].minutes,20);assert.equal(r.values[7].xp,5);
 let before=a.json('state');a.run("periodReview('week','minutes','effort')");assert.match(a.run("el('modal').innerHTML"),/七境投入/);assert.deepEqual(a.json('state'),before);
});
test('historical energy replays capped recovery, tracks intraday overdraw, and leaves absent budgets unknown',()=>{
 const a=app();a.run("state.rhythm.days={'2026-12-07':{initial:5,cap:10,adjust:0,notes:'',season:'1'}};state.log=[{type:'task',text:'休息',date:'2026-12-07',energy:20},{type:'task',text:'学习',date:'2026-12-07',energy:-8},{type:'behavior_activity',text:'活动',date:'2026-12-08',energy:-2},{type:'behavior_week',text:'旧结算',date:'2026-12-07',energy:-10}]");
 const r=a.json("reflectEnergy(7,'2026-12-09')");assert.equal(r.known,1);assert.equal(r.averageInitial,5);assert.equal(r.averageEnd,10);assert.equal(r.overdraw,1);assert.equal(r.recovery,20);assert.equal(r.drain,10);assert.equal(r.rows.find(d=>d.day==='2026-12-08').raw,null);assert.equal(r.rows.find(d=>d.day==='2026-12-07').low,-3);
 a.run('energyReport()');assert.match(a.run("el('modal').innerHTML"),/个人能量图谱/);
});
test('unified journal deduplicates linked focus, includes original notes, supports personal notes and local backup',()=>{
 const a=app();a.run("state.log=[{id:'tasklog',type:'task',text:'阅读',date:date(),note:'任务想法',tags:['阅读'],cat:4,coins:0,xp:0},{id:'focuslog',type:'focus',text:'专注 30 分钟 · 学习',date:date(),note:'专注心得',tags:'学习',cat:1,minutes:30,coins:0,xp:0}];state.journeys=[{...journeyDefault('学习'),id:'learn',total:10,records:[{id:'rec',day:date(),focusId:'focuslog',minutes:30,quantity:1,note:'独立旧笔记'},{id:'manual',day:date(),focusId:'',minutes:15,quantity:1,note:'手动学习'}]}];state.rhythm.days[date()]={...dayRecord(),notes:'真实感受'};state.behaviors=[{...bdefault(),id:'game',name:'休息',entries:[{id:'entry',day:date(),count:1,minutes:20,quantity:0,note:'活动心得'}]}]");
 assert.equal(a.run('lifeEntries().length'),5);assert.equal(a.run("lifeEntries().filter(e=>e.also==='focus').length"),1);assert.match(a.run("lifeEntries().find(e=>e.id==='focuslog').note"),/独立旧笔记/);
 const before=a.json('[state.coins,state.xp,energyToday().raw]');assert.equal(a.run("lifeSaveNote('',{day:date(),title:'随笔',note:'<私人记录>',cat:null,tags:['记录']})"),true);assert.equal(a.run('lifeEntries().length'),6);assert.deepEqual(a.json('[state.coins,state.xp,energyToday().raw]'),before);assert.match(a.run('lifeMarkdown()'),/<私人记录>/);
 a.run("lifeJournal('focus')");assert.equal(a.run('lifeFiltered().length'),1);a.run("lifeJournal('all')");assert.match(a.run("el('modal').innerHTML"),/&lt;私人记录&gt;/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/lifeNoteForm\(\)|lifeJournal\('personal'\)|＋ 随笔/);assert.equal(a.run("lifeKinds.some(x=>x[0]==='personal')"),false);
 const b=app(a.json('state'));assert.equal(b.run('state.lifeNotes.length'),1);assert.equal(b.run("changeTag(taskTagKey('记录'),'随记')"),true);assert.deepEqual(b.json('state.lifeNotes[0].tags'),['随记']);
});

test('life journal and task archive use top-right icon actions',()=>{
 const a=app(),html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.life-card-edit\{position:absolute;top:1px;right:2px;[^}]*width:44px;height:44px/);
 assert.match(html,/\.life-card-edit \.journal-icon\{width:18px;height:18px/);
 a.run("var e={kind:'personal',id:'sample',title:'随笔',note:'示例',day:date(),tags:[]}");
 assert.match(a.run('lifeCard(e)'),/<h3>随笔<\/h3>[\s\S]*?<div class="life-note-controls"><button type="button" class="life-card-edit" aria-label="编辑随笔"[^>]*onclick="lifeNoteForm\('sample'\)"/);
 assert.doesNotMatch(a.run('lifeCard(e)'),/journal-actions/);
 assert.match(a.run("taskJournalCard({id:'task',text:'任务',note:'示例'})"),/life-note-controls[^]*life-card-edit[^]*life-card-edit/);
 assert.doesNotMatch(a.run("lifeCard({...e,kind:'journey',edit:'none'})"),/life-card-edit/);
});
test('life journal reads energy feelings from original records with filter, export and edit link',()=>{
 const a=app();a.run("state.log=[];energyEventPut('eventa',date(),'午休',3,'custom',null,undefined,'感到 <放松>');energyEventPut('eventb',date(),'家务',-2)");
 assert.equal(a.run("lifeEntries().filter(e=>e.kind==='energy').length"),1);
 a.run("lifeJournal('energy')");assert.equal(a.run('lifeFiltered().length'),1);
 let html=a.run("el('modal').innerHTML");assert.match(html,/感到 &lt;放松&gt;/);assert.match(html,/onclick="lifeEnergyEdit\('eventa'\)"/);assert.match(html,/\+3 EP/);
 assert.match(a.run('lifeMarkdown()'),/来源：能量/);assert.match(a.run('lifeMarkdown()'),/感到 <放松>/);
 a.run("lifeEnergyEdit('eventa')");assert.match(a.run("el('modal').innerHTML"),/返回手记/);assert.match(a.run("el('modal').innerHTML"),/感到 &lt;放松&gt;/);
 a.run("energyEventPut('eventa',date(),'午休',3,'custom',null,undefined,'更新感受')");assert.match(a.run('lifeMarkdown()'),/更新感受/);
 a.run("energyEventPut('eventa',date(),'午休',3,'custom',null,undefined,'')");assert.equal(a.run('lifeFiltered().length'),0);assert.equal(a.run('state.log.length'),2);
});

test('reminder parser accepts marked titles and structured JSON, skips completed and duplicate rows, escapes preview',()=>{
 const a=app();let raw=JSON.stringify({source:'apple-reminders',version:1,items:[{id:'stable-a',title:'<示例>',list:'工作',due:'2027-01-02',notes:'引号 " 与换行\n第二行'},{id:'stable-a',title:'重复'},{title:'已完成',completed:true},{title:'仅标题'},{title:''}]});
 assert.equal(a.run('reminderLoad('+JSON.stringify(raw)+')'),2);assert.equal(a.run('reminderSession.rows[0].selected'),false);assert.equal(a.run('reminderSession.rows[0].notes'), '引号 " 与换行\n第二行');
 a.run('reminderView()');let html=a.run("el('modal').innerHTML");assert.match(html,/&lt;示例&gt;/);assert.doesNotMatch(html,/<示例>/);assert.match(html,/工作/);
 assert.equal(a.run("reminderLoad('LQ-REMINDER-TITLES/1\\n整理资料\\n阅读')"),2);
 assert.equal(a.run("reminderLoad('LQ-REMINDERS/1')"),0);
 assert.throws(()=>a.run("reminderLoad('普通剪贴板文字')"));
});
test('reminder import is selected, local-only, once per identity, and preserves metadata without rewards',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];var before=JSON.stringify([state.coins,state.xp,state.completions,energyToday().raw]);reminderLoad(JSON.stringify([{id:'a',title:'备课',list:'工作',due:'2027-01-02',notes:'原始备注'},{title:'阅读',list:'个人'}]));reminderSession.rows[0].minutes=60");
 assert.equal(a.run('reminderImport([0,0])'),1);assert.equal(a.run('state.tasks.length'),1);assert.equal(a.run('state.tasks[0].minutes'),60);assert.equal(a.run('state.tasks[0].repeat'),'once');assert.equal(a.run('state.tasks[0].reminderNote'),'原始备注');assert.equal(a.run('state.tasks[0].reminderDue'),'2027-01-02');assert.equal(a.run('state.tasks[0].done'),'');assert.equal(a.run('JSON.stringify([state.coins,state.xp,state.completions,energyToday().raw])===before'),true);assert.equal(a.run('state.log.length'),0);
 a.run("state.tasks=[];reminderLoad(JSON.stringify([{id:'a',title:'已改名',list:'工作',due:'2027-01-03'}]))");assert.equal(a.run('reminderImport([0])'),0);
 const b=app(a.json('state'));assert.equal(b.run("reminderLoad(JSON.stringify([{id:'a',title:'已改名'}]))"),1);assert.equal(b.run('reminderImport([0])'),0);
 assert.equal(b.run('valid(state)'),true);
});
test('reminder fingerprint fallback detects same list and date, keeps distinct lists, and preview is transient',()=>{
 const a=app();a.run("state.tasks=[];reminderLoad(JSON.stringify([{title:'阅读',list:'个人',due:'2026-12-10'},{title:' 阅读 ',list:'个人',due:'2026-12-10'},{title:'阅读',list:'工作',due:'2026-12-10'}]))");assert.equal(a.run('reminderSession.rows.length'),2);assert.equal(a.run('reminderImport([0])'),1);assert.equal(a.run('reminderImport([1])'),1);
 assert.equal(a.run("reminderLoad(JSON.stringify([{title:'阅读',list:'个人',due:'2026-12-10',id:'newid'}]))"),1);assert.equal(a.run('reminderImport([0])'),0);assert.equal(a.run('JSON.stringify(state).includes("reminderSession")'),false);assert.match(a.run('tasksView()'),/导入与工具/);a.run('homeSources()');assert.match(a.run("el('modal').innerHTML"),/苹果提醒事项/);a.run('closeModal()');assert.match(a.run('reminderTaskDetails(state.tasks[0])'),/原截止日期/);
});
test('reminder independent rules are ordered, list matching is explicit, and global mode remains the default',()=>{
 const a=app();assert.equal(a.run('state.reminderRules.mode'),'global');
 a.run("state.tasks=[];state.reminderRules.mode='custom';var base={cat:0,rewardType:'work',level:-1,minutes:20,tags:['重要']}");
 assert.equal(a.run("reminderRuleSave('fallback',base)"),true);
 assert.equal(a.run("reminderRuleSave('',{...base,keywords:'阅读',list:'工作',minutes:60})"),true);
 assert.equal(a.run("reminderRuleSave('',{...base,keywords:'阅读',list:'',cat:4,rewardType:'study',minutes:45,tags:['阅读']})"),true);
 a.run("reminderLoad(JSON.stringify([{title:'阅读资料',list:'工作'},{title:'阅读书籍'},{title:'缴费'}]))");
 assert.deepEqual(a.json('reminderSession.rows.map(r=>[reminderDraft(r).cat,r.minutes,reminderDraft(r).tags])'),[[0,60,['重要']],[4,45,['阅读']],[0,20,['重要']]]);
 a.run("state.reminderRules.rules.reverse();reminderRefreshDefaults()");assert.equal(a.run('reminderSession.rows[0].minutes'),45);
 const b=app(a.json('state'));assert.equal(b.run('state.reminderRules.rules.length'),2);assert.equal(b.run('state.reminderRules.mode'),'custom');
 assert.equal(b.run("reminderMatching({title:'阅读书籍',list:''}).minutes"),45);
});
test('reminder item overrides retain tags, reward settings and edited duration; import does not settle rewards',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];reminderLoad('LQ-REMINDER-TITLES/1\\n事项甲\\n事项乙');var before=JSON.stringify([state.coins,state.xp,state.completions,energyToday().raw]);var v={cat:4,rewardType:'study',energyLevel:-2,minutes:50,coins:12,xp:8,rewardMode:'manual',randomMode:'inherit',tags:['自定义'],smartEstimate:false}");
 assert.equal(a.run('reminderOverride(0,v)'),true);assert.equal(a.run("reminderOverride(1,{...v,minutes:-1})"),false);
 a.run("state.reminderRules.mode='custom';reminderRuleSave('fallback',{cat:2,rewardType:'life',level:0,minutes:15,tags:['默认']})");
 assert.deepEqual(a.json("reminderSession.rows.map(r=>[reminderDraft(r).cat,r.minutes,reminderDraft(r).tags])"),[[4,50,['自定义']],[2,15,['默认']]]);
 assert.equal(a.run('reminderImport([0,1])'),2);assert.deepEqual(a.json('state.tasks.map(t=>[t.cat,t.minutes,t.rewardMode,t.tags])'),[[4,50,'manual',['自定义']],[2,15,'auto',['默认']]]);
 assert.equal(a.run('JSON.stringify([state.coins,state.xp,state.completions,energyToday().raw])===before'),true);
 assert.equal(a.run('valid(state)'),true);
 a.run("reminderView()");assert.match(a.run("el('modal').innerHTML"),/导入规则设置/);
});
test('reminder rules share tags and protect referenced custom activity types',()=>{
 const a=app();a.run("saveActivityType('', '测试类别',1,1);var typ=activityTypes().find(r=>r[1]==='测试类别')[0];reminderRuleSave('fallback',{cat:0,rewardType:typ,level:-1,minutes:20,tags:['重要']})");
 assert.equal(a.run('deleteActivityType(typ)'),false);
 assert.equal(a.run("changeTag(taskTagKey('重要'),'待办')"),true);assert.deepEqual(a.json('state.reminderRules.fallback.tags'),['待办']);
 assert.equal(a.run("changeTag(taskTagKey('待办'),null)"),true);assert.deepEqual(a.json('state.reminderRules.fallback.tags'),[]);
});

test('Drive immutable version graph detects races and missing/corrupt ancestry',()=>{
 const a=app();a.run("var r1='1'.repeat(32),r2='2'.repeat(32),r3='3'.repeat(32),r4='4'.repeat(32);var dfile=(r,p)=>({id:r,appProperties:{rev:r,p:p.join(',')},createdTime:'2026-12-10T01:00:00Z'});var root=dfile(r1,[]),b=dfile(r2,[r1]),c=dfile(r3,[r1]),merge=dfile(r4,[r2,r3])");
 assert.equal(a.run("drivePlan(driveGraph([]),'')"),'first');assert.equal(a.run("drivePlan(driveGraph([]),r1)"),'missing');
 assert.equal(a.run("drivePlan(driveGraph([root]),r1)"),'ready');assert.equal(a.run("drivePlan(driveGraph([root,b]),r1)"),'different');
 assert.equal(a.run("drivePlan(driveGraph([root,b,c]),r2)"),'conflict');assert.equal(a.run("drivePlan(driveGraph([root,b,c,merge]),r4)"),'ready');
 assert.throws(()=>a.run('driveGraph([b])'));assert.throws(()=>a.run('driveGraph([root,root])'));assert.throws(()=>a.run('driveGraph([dfile(r1,[r2]),dfile(r2,[r1])])'));
});
test('Drive restore preserves original local backup, validates revisions and does not settle rewards',()=>{
 const a=app();a.run("var rev='a'.repeat(32),f={rev,parents:[]},original=JSON.stringify(state);var next=JSON.parse(original);next.coins=987;var snap=driveSnapshot(next,rev,[])");
 assert.equal(a.run("driveParse(JSON.stringify(snap),f).coins"),987);
 assert.throws(()=>a.run("driveParse(JSON.stringify({...snap,appVersion:'99.0.0'}),f)"));
 assert.throws(()=>a.run("driveParse(JSON.stringify({...snap,rev:'b'.repeat(32)}),f)"));
 assert.equal(a.run('driveApplyRestore(next,rev)'),true);assert.equal(a.run('state.coins'),987);assert.equal(a.run('driveBase()'),'a'.repeat(32));assert.equal(a.run('driveRecoveryHistory()[0].raw'),a.run('original'));assert.equal(JSON.parse(a.storage.get('lifequest-v1')).coins,987);
 assert.equal(a.run('state.log.length'),0);a.run("driveInvalidate()");assert.equal(a.run('driveBase()'),'');
});
test('Drive refuses active/paused timer and recovery storage failure leaves local state intact',()=>{
 const a=app();a.run("var rev='f'.repeat(32),before=JSON.stringify(state),next=JSON.parse(before);next.coins=123;state.timer.remaining-=1");
 assert.throws(()=>a.run('driveApplyRestore(next,rev)'));a.run('state.timer.remaining=state.timer.duration*60');
 a.context.localStorage.setItem=(k,v)=>{if(k.endsWith('-drive-recovery-history'))throw Error('quota');a.storage.set(k,v)};
 assert.throws(()=>a.run('driveApplyRestore(next,rev)'));assert.equal(a.run('JSON.stringify(state)===before'),true);
 assert.equal(a.run('driveBase()'),'');assert.match(a.run("profileView('settings')"),/Google Drive 云存档/);
});

test('Drive smart sync only uploads known-base changes and only downloads clean local data',()=>{
 const a=app();a.run("var r1='1'.repeat(32),r2='2'.repeat(32),r3='3'.repeat(32);var f=(r,p)=>({id:r,appProperties:{rev:r,p:p.join(',')}});var root=f(r1,[]),b=f(r2,[r1]),c=f(r3,[r1])");
 assert.equal(a.run("driveAutoDecision(driveGraph([root]),r1,true)"),'same');
 assert.equal(a.run("driveAutoDecision(driveGraph([root]),r1,false)"),'upload');
 assert.equal(a.run("driveAutoDecision(driveGraph([root,b]),r1,true)"),'download');
 assert.equal(a.run("driveAutoDecision(driveGraph([root,b]),r1,false)"),'conflict');
 assert.equal(a.run("driveAutoDecision(driveGraph([root,b,c]),r1,true)"),'conflict');
 assert.equal(a.run("driveAutoDecision(driveGraph([root]),r2,true)"),'unbound');
 assert.equal(a.run("driveAutoDecision(driveGraph([root]),'',false)"),'unbound');
});
test('Drive canonical baseline uses normalized snapshots; preferences remain device local',()=>{
 const a=app();assert.equal(a.run('driveAutoEnabled()'),false);a.run("var r='a'.repeat(32);driveAutoRemember(r,state)");
 assert.equal(a.run("driveAutoCanonical(state)===driveAutoCache.canonical"),true);
 assert.equal(a.run("driveAutoCanonical({b:2,a:1})===driveAutoCanonical({a:1,b:2})"),true);
 a.run("state.coins+=1");assert.equal(a.run("driveAutoCanonical(state)===driveAutoCache.canonical"),false);
 a.run("localStorage.setItem(KEY+'-drive-auto','1')");assert.equal(a.run('driveAutoEnabled()'),true);assert.equal(a.run("JSON.stringify(state).includes('driveAuto')"),false);
});
test('Drive auto guard rejects unsaved changes, changed base, active timer, other window and modal',()=>{
 const a=app();a.run("var r='a'.repeat(32);driveSetBase(r);localStorage.setItem(KEY+'-drive-auto','1');save();var raw=JSON.stringify(state)");
 assert.equal(a.run('driveAutoGuard(raw,r)'),true);a.run("state.coins++");assert.equal(a.run('driveAutoGuard(raw,r)'),false);a.run("state.coins--;state.timer.remaining--");assert.equal(a.run('driveAutoGuard(raw,r)'),false);
 a.run("state.timer.remaining++;el('modal').innerHTML='editing'");assert.equal(a.run('driveAutoGuard(raw,r)'),false);a.run("el('modal').innerHTML='';driveOtherTab=true");assert.equal(a.run('driveAutoGuard(raw,r)'),false);
});

test('Drive smart sync integration uploads saved changes then downloads newer cloud snapshot',async()=>{
 const a=app();a.run("var r1='1'.repeat(32),r2='2'.repeat(32),r3='3'.repeat(32);var file=(rev,parents)=>({id:rev,appProperties:{rev,p:parents.join(',')}});var cloud=[file(r1,[])],snapshots={};snapshots[r1]=JSON.parse(JSON.stringify(state));driveSetBase(r1);driveSession.token='test-token';driveSession.expires=Date.now()+60000;driveList=async()=>{driveSession.files=cloud;driveSession.checked=true;return driveGraph(cloud)};driveRead=async f=>JSON.parse(JSON.stringify(snapshots[f.rev]));driveWrite=async(s,parents)=>{snapshots[r2]=s;cloud.push(file(r2,parents));return r2};state.coins+=5;save()");
 await a.run('driveAutoSync(true)');
 assert.equal(a.run('driveBase()'),'2'.repeat(32));assert.equal(a.run('snapshots[r2].coins'),5);assert.equal(a.run('driveAutoStatus'),'已同步');
 a.run("snapshots[r3]=JSON.parse(JSON.stringify(snapshots[r2]));snapshots[r3].coins+=7;cloud.push(file(r3,[r2]))");
 await a.run('driveAutoSync(true)');
 assert.equal(a.run('state.coins'),12);assert.equal(a.run('driveBase()'),'3'.repeat(32));assert.equal(JSON.parse(a.run('driveRecoveryHistory()[0].raw')).coins,5);assert.equal(a.run('driveRecoveryHistory()[0].source'),'auto');
});
test('Drive smart sync integration pauses when both sides changed and never overwrites edits during download',async()=>{
 const a=app();a.run("var r1='1'.repeat(32),r2='2'.repeat(32);var file=(rev,parents)=>({id:rev,appProperties:{rev,p:parents.join(',')}});var cloud=[file(r1,[]),file(r2,[r1])],original=JSON.parse(JSON.stringify(state)),remote=JSON.parse(JSON.stringify(state));remote.coins=20;driveSetBase(r1);driveSession.token='test-token';driveSession.expires=Date.now()+60000;driveList=async()=>{driveSession.files=cloud;driveSession.checked=true;return driveGraph(cloud)};driveRead=async f=>f.rev===r1?original:remote;driveWrite=async()=>{throw Error('unexpected upload')};state.coins=3;save()");
 await a.run('driveAutoSync(true)');
 assert.equal(a.run('driveAutoBlocked'),true);assert.equal(a.run('state.coins'),3);assert.equal(a.run('driveBase()'),'1'.repeat(32));
 a.run("state.coins=original.coins;save();driveAutoBlocked=false;driveRead=async f=>{if(f.rev===r2){state.coins=6;save();return remote}return original}");
 await a.run('driveAutoSync(true)');
 assert.equal(a.run('state.coins'),6);assert.equal(a.run('driveBase()'),'1'.repeat(32));assert.equal(a.storage.has('lifequest-v1-drive-recovery-history'),false);
});

test('Drive indicator stays visible with automatic sync off, reflects manual changes and connection',()=>{
 const a=app();assert.equal(a.run('driveAutoEnabled()'),false);assert.equal(a.run("el('drive-indicator').hidden"),false);assert.equal(a.run('driveIndicatorText()'),'云同步 · 待连接');
 a.run("driveSession.busy=true");assert.equal(a.run('driveIndicatorText()'),'云同步 · 连接中');
 a.run("driveSession.token='mock';driveSession.expires=Date.now()+60000;driveSession.busy=false;driveAutoStatus='已同步';driveAutoIndicator()");assert.equal(a.run("el('drive-indicator').textContent"),'手动同步 · 已同步');
 a.run('state.coins+=1;save()');assert.equal(a.run("el('drive-indicator').textContent"),'手动同步 · 待同步');
 a.run("localStorage.setItem(KEY+'-drive-auto','1');driveAutoIndicator()");assert.equal(a.run("el('drive-indicator').textContent"),'云同步 · 待同步');
 a.run("driveAutoBlocked=true;driveAutoIndicator()");assert.equal(a.run("el('drive-indicator').textContent"),'云同步 · 待处理');
});

test('Task energy setup is implicit, preserves legacy settings, and actual feeling scales by minutes',()=>{
 const a=app();assert.deepEqual(a.json("taskEnergyDefaults({},'备课',false)"),{energyMode:'auto',energyLevel:-2,energy:0,smartEstimate:true});
 assert.deepEqual(a.json("taskEnergyDefaults({energyMode:'manual',energy:-7,energyLevel:-1,smartEstimate:false},'阅读',true)"),{energyMode:'manual',energyLevel:-1,energy:-7,smartEstimate:false});
 assert.equal(a.run('completionFeelingEnergy(-2,60)'),-3.9);assert.equal(a.run('completionFeelingEnergy(1,15)'),1.6);assert.equal(a.run('completionFeelingEnergy(0,90)'),0);assert.equal(a.run('completionFeelingEnergy(-3,1440)'),-16.5);
});
test('Task reward preview separates coin and XP results without multiplier formulas',()=>{
 const a=app();assert.match(a.run('rewardTaskFields(state.tasks[0])'),/预计金币/);assert.match(a.run('rewardTaskFields(state.tasks[0])'),/预计经验/);a.run("compactRewardPreview({coins:[10,20],xp:[8,8]})");assert.equal(a.run("el('rewardCoinsPreview').textContent"),'10–20');assert.equal(a.run("el('rewardXpPreview').textContent"),'8');assert.equal(a.run("el('rewardPreview').textContent"),'');
});

test('Zero energy is represented by bubble icon consistently in task and feedback labels',()=>{const a=app();assert.equal(a.run("levels.find(x=>x[0]===0)[1]"),'🫧 能量持平');assert.equal(a.run("completionFeelings.find(x=>x[0]===0)[1]"),'🫧 能量持平');assert.equal(a.run("completionFeelingEnergy(0,60)"),0)});

test('resource preview retains random ranges and stable resource icons',()=>{
 const a=app();assert.doesNotMatch(a.run("resourcePreviewMarkup({coins:[10,20],xp:[5,5]},-4,false)"),/resource-ep|预计能量/);
 assert.match(a.run("resourcePreviewMarkup({coins:[10,20],xp:[5,5]},-4,false)"),/10–20/);
 assert.doesNotMatch(a.run("resourcePreviewMarkup({coins:[10,20],xp:[5,5]},-4,false)"),/negative/);
});

test('flexible planning separates deadline, today budget and early completion',()=>{
 const a=app();a.run("state.tasks=[{id:'future',...quickTaskDraft('备课',60),done:'',planDay:'2099-01-01',deadline:'2099-01-02'},{id:'inbox',...quickTaskDraft('阅读',30),done:'',planInbox:true,deadline:'2099-01-02'},{id:'legacy',...quickTaskDraft('运动',30),done:''}]");
 assert.equal(a.run('plannedActivities().length'),1);assert.equal(a.run('taskToday(state.tasks[0])'),false);
 assert.equal(a.run('scheduledToday(state.tasks[0])'),true);a.run("complete('future')");assert.equal(a.run('state.tasks[0].done'),a.run('date()'));assert.equal(a.run('plannedActivities().length'),1);
 assert.equal(a.run("validPlanning({repeat:'once',planDay:'2026-02-30'})"),false);
 assert.equal(a.run("validPlanning({repeat:'once',planTime:'24:00'})"),false);
 assert.match(a.run('tasksView()'),/时间线/);
});

test('future preview does not change today budget and recurring tasks stay recurring',()=>{
 const a=app();a.run("var nextPlanDay=addPlanDays(date(),1);state.tasks=[{id:'future',...quickTaskDraft('备课',60),done:'',planDay:nextPlanDay,planTime:'09:00'},{id:'daily',...quickTaskDraft('阅读',30,'daily'),done:'',planTime:'10:00'}]");
 assert.equal(a.run('futureTasks(nextPlanDay).length'),2);assert.equal(a.run('plannedActivities().length'),1);
 a.run('setPlanningDay(nextPlanDay)');assert.match(a.run('tasksView()'),/计划预览/);assert.equal(a.run('plannedActivities().length'),1);
 a.run("complete('future')");assert.equal(a.run('futureTasks(nextPlanDay).length'),1);
});
test('calendar source plan remains unmodified on unrelated edit, including cross-midnight',()=>{
 const a=app();a.run("var calCross={calendarKey:'k',scheduledDay:'2026-12-10',scheduledStart:+new Date('2026-12-09T23:00:00')}");
 assert.equal(a.run('sourcePlanTime(calCross)'),'00:00');
 assert.equal(a.run("preserveCalendarPlan(calCross,{planDay:'2026-12-10',planTime:'00:00',deadline:'',planInbox:false}).planDay"),undefined);
 assert.equal(a.run("preserveCalendarPlan(calCross,{planDay:'2026-12-11',planTime:'08:00',deadline:'',planInbox:false}).planDay"),'2026-12-11');
});

test('compact planning exposes fast date choices and independent clearable fields',()=>{
 const a=app();const html=a.run("planningFields({repeat:'once'},'quick')");assert.match(html,/data-plan-range-panel hidden/);assert.doesNotMatch(html,/data-plan-choice=/);
 assert.match(html,/name="planPlacement" value="flex"/);assert.match(html,/name="deadline"/);
 const recurring=a.run("planningFields({repeat:'daily',planTime:'08:00'},'edit')");assert.match(recurring,/id="edit-once-plan" hidden/);assert.match(recurring,/重复时间/);
 a.run("var planForm={elements:{repeat:{value:'once'},planPlacement:{value:'flex',dataset:{}},planDay:{value:''},planTime:{value:''},deadline:{value:''}}}");
 a.run("choosePlanDate(planForm,'tomorrow')");assert.equal(a.run('readPlanning(planForm,"once").planDay'),a.run('addPlanDays(date(),1)'));
 a.run("planForm.elements.deadline.value='2099-01-01';choosePlanDate(planForm,'inbox')");assert.equal(a.run('readPlanning(planForm,"once").planInbox'),true);assert.equal(a.run('readPlanning(planForm,"once").deadline'),'2099-01-01');
 a.run("choosePlanDate(planForm,'flex')");assert.equal(a.run('readPlanning(planForm,"once").planInbox'),false);assert.equal(a.run('readPlanning(planForm,"once").planDay'),'');
 a.run("clearPlanField(planForm,'deadline')");assert.equal(a.run('readPlanning(planForm,"once").deadline'),'');
});

test('custom date picker retains existing date if dismissed, no date clears stale time',()=>{
 const a=app();a.run("var form={elements:{repeat:{value:'once'},planPlacement:{value:'dated',dataset:{}},planDay:{value:'2099-03-05'},planTime:{value:'10:30'},deadline:{value:'2099-04-01'}}}");
 a.run("choosePlanDate(form,'custom')");assert.equal(a.run('form.elements.planDay.value'),'2099-03-05');assert.equal(a.run('form.elements.planTime.value'),'10:30');
 a.run("choosePlanDate(form,'flex')");assert.equal(a.run('form.elements.planTime.value'),'');assert.equal(a.run('form.elements.deadline.value'),'2099-04-01');
 a.run("choosePlanDate(form,'today');clearPlanField(form,'planDay')");assert.equal(a.run('readPlanning(form,"once").planDay'),'');
});

test('unknown duration differs from zero and preserves known fixed rewards',()=>{
 const a=app();a.run("state.tasks=[{id:'unknown',...quickTaskDraft('备课',null),done:'',planInbox:true},{id:'zero',...quickTaskDraft('备课',0),done:'',planDay:date()}]");
 assert.equal(a.run('taskEstimateEnergy(state.tasks[0])'),null);assert.equal(a.run('taskEstimateReward(state.tasks[0])'),null);
 assert.equal(a.run('taskEstimateEnergy(state.tasks[1])'),0);assert.equal(a.run('energyToday().unknown'),0);
 assert.equal(a.run('addTaskToday("unknown")'),true);assert.equal(a.run('energyToday().unknown'),1);assert.equal(a.run('energyToday().planned'),0);
 a.run("todayPending()");assert.match(a.run('todayPendingSummary()'),/时长未预设/);a.run("todayPending()");assert.equal(a.run('state.tasks[0].minutes'),null);
 assert.deepEqual(a.json("taskEstimateReward({...state.tasks[0],rewardMode:'manual',coins:12,xp:9})"),{coins:[12,12],xp:[9,9]});
 a.run("complete('unknown')");assert.equal(a.run('state.tasks[0].done'),'');
 a.run("complete('unknown',{minutes:60,energy:-4})");assert.equal(a.run('state.log[0].minutes'),60);assert.equal(a.run('state.log[0].estimatedEnergy'),null);assert.equal(a.run('energyToday().unknown'),0);
});
test('inbox presentation is concise, future and old today placement remain intact',()=>{
 const a=app();a.run("state.tasks=[{id:'inbox',...quickTaskDraft('研究问题',null),done:'',planInbox:true,deadline:'2099-01-01'},{id:'old',...quickTaskDraft('阅读',20),done:''}]");
 const html=a.run('inboxTaskRow(state.tasks[0])');assert.match(html,/加入今天/);assert.doesNotMatch(html,/XP|EP|金币|时长待/);
 assert.equal(a.run('taskToday(state.tasks[0])'),false);assert.equal(a.run('taskToday(state.tasks[1])'),true);
 const fresh=a.run("planningFields({repeat:'once',planInbox:true},'quick')");assert.match(fresh,/name="planPlacement" value="inbox"/);assert.doesNotMatch(fresh,/data-plan-choice="flex"/);
 assert.equal(app(a.json('state')).run('state.tasks[0].minutes'),null);
});

test('zero stays zero despite calibration; canceling custom date preserves inbox',()=>{
 const a=app();a.run("state.tasks=[{id:'zero',...quickTaskDraft('备课',0),done:''}];state.log=[{type:'task',taskId:'zero',text:'备课',cat:0,minutes:30,energy:-4,calibrate:true}]");
 assert.equal(a.run('taskEstimateEnergy(state.tasks[0])'),0);
 a.run("var form={elements:{repeat:{value:'once'},planPlacement:{value:'inbox',dataset:{}},planDay:{value:''},planTime:{value:''},deadline:{value:''}}};choosePlanDate(form,'custom')");
 assert.equal(a.run('readPlanning(form,"once").planInbox'),true);
 assert.equal(a.run("readTaskMinutes({elements:{minutes:{value:''}}})"),null);
 assert.equal(a.run("readTaskMinutes({elements:{minutes:{value:'0'}}})"),0);
});

test('agenda compact rows keep actions and hide rewards while preserving full task details',()=>{
 const a=app();a.run("state.tasks=[{id:'flex',...quickTaskDraft('备课',60),done:'',planDay:date(),tags:['专用标签']},{id:'timed',...quickTaskDraft('阅读',null),done:'',planDay:date(),planTime:'09:00'}]");
 const before=a.json('state');let html=a.run('timelineHome()');assert.match(html,/agenda-timed-row/);a.run("todayPending()");html+=a.run('todayPendingSummary()');assert.match(html,/agenda-flex-row/);assert.match(html,/安排具体时间/);assert.match(html,/待定/);assert.doesNotMatch(html,/EP 待估算|agenda-ep/);assert.doesNotMatch(html,/专用标签|XP|金币|自动|手动/);
 assert.match(a.run('taskCard(state.tasks[0])'),/专用标签/);assert.deepEqual(a.json('state'),before);
 assert.match(html,/taskCompletionForm\('flex'\)/);assert.match(html,/taskForm\('timed'\)/);
});
test('future timeline shares layout without completing recurring tasks early',()=>{
 const a=app();a.run("var next=addPlanDays(date(),1);state.tasks=[{id:'future',...quickTaskDraft('备课',60),done:'',planDay:next,planTime:'09:00'},{id:'repeat',...quickTaskDraft('阅读',30,'daily'),done:'',planTime:'10:00'}]");
 const html=a.run('futureTimeline(next)');assert.match(html,/agenda-timed-row/);assert.match(html,/提前完成/);assert.match(html,/非今日任务" disabled/);assert.doesNotMatch(html,/现在/);assert.equal(a.run('plannedActivities().length'),1);
});

test('compact flexible spacing and timed duration heading stay independent',()=>{
 const a=app();a.run("var sample={id:'sample',...quickTaskDraft('制作复习课件',60),done:'',planDay:date(),planTime:'09:00'}");
 const flex=a.run('compactFlexibleRow(sample)'),timed=a.run('agendaTaskContent(sample)');
 assert.match(flex,/agenda-flex-row compact-flexible/);assert.doesNotMatch(flex,/class="agenda-duration"/);
 assert.match(timed,/<span class="agenda-name-line"><strong>制作复习课件<\/strong><span class="agenda-duration">60 分钟<\/span><\/span>/);
 assert.doesNotMatch(timed,/agenda-meta"><span>60 分钟/);assert.match(timed,/taskCompletionForm/);
 assert.match(a.run('agendaTaskContent({...sample,minutes:null})'),/class="agenda-duration">时长未预设/);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(html,/\.compact-flexible \.agenda-check,\.compact-flexible \.agenda-schedule\{width:44px;height:44px;min-height:44px\}/);
});

test('timed tasks use centered rail completion node without changing flexible controls',()=>{
 const a=app();a.run("state.tasks=[{id:'timed',...quickTaskDraft('备课',60),done:'',planDay:date(),planTime:'09:00'},{id:'flex',...quickTaskDraft('阅读',30),done:'',planDay:date()}]");
 const before=a.json('state'),html=a.run('agendaTimeRow(agendaTaskItem(state.tasks[0],date()),LifeCalendar.bounds())');
 assert.match(html,/agenda-rail"><button[^>]*class="agenda-node-action/);assert.match(html,/taskCompletionForm\('timed'\)/);assert.doesNotMatch(html,/class="agenda-check"/);
 assert.match(a.run('compactFlexibleRow(state.tasks[1])'),/class="agenda-check"/);assert.deepEqual(a.json('state'),before);
 a.run("complete('timed',{minutes:60,energy:-4})");
 assert.match(a.run('agendaCompletionNode(state.tasks[0])'),/node-completed/);assert.match(a.run('agendaCompletionNode(state.tasks[0])'),/completedTaskOptions\('timed'\)/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-timed-row \.agenda-rail\{align-items:center;justify-content:center;padding:0\}/);
});

test('completed timed task preserves original element glyph',()=>{
 const a=app();a.run("state.tasks=[{id:'timed',...quickTaskDraft('备课',60),done:'',planDay:date(),planTime:'09:00'}]");
 const before=a.run('agendaCompletionNode(state.tasks[0])').match(/<svg[\s\S]*?<\/svg>/)[0];
 a.run("complete('timed',{minutes:60,energy:-4})");
 const after=a.run('agendaCompletionNode(state.tasks[0])');assert.equal(after.match(/<svg[\s\S]*?<\/svg>/)[0],before);assert.match(after,/completedTaskOptions\('timed'\)/);
 assert.match(a.run('agendaTaskContent(state.tasks[0],{rail:true})'),/agenda-done/);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.doesNotMatch(html,/\.agenda-node-action\.node-completed \.agenda-node\{/);assert.match(html,/\.agenda-done \.agenda-title strong\{text-decoration:line-through/);
});

test('completed timeline rail is muted without changing element glyph or other task rows',()=>{
 const a=app();a.run("state.tasks=[{id:'timed',...quickTaskDraft('备课',60),done:'',planDay:date(),planTime:'09:00'}]");
 const row="agendaTimeRow(agendaTaskItem(state.tasks[0],date()),LifeCalendar.bounds())";
 assert.doesNotMatch(a.run(row),/agenda-timed-completed/);
 a.run("complete('timed',{minutes:60,energy:-4})");
 assert.match(a.run(row),/class="agenda-timed-row agenda-timed-completed"/);
 assert.doesNotMatch(a.run('compactFlexibleRow(state.tasks[0])'),/agenda-timed-completed/);
 assert.doesNotMatch(a.run("agendaTimeRow(agendaTaskItem(state.tasks[0],date(),true),LifeCalendar.bounds())"),/agenda-timed-completed/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-timed-completed \.agenda-rail\{--agenda-accent:var\(--muted\);--agenda-tint:var\(--line\)\}/);
});

test('timeline-first home shows compact summaries and expands flexible tasks directly below the summary',()=>{
 const a=app();a.run("state.tasks=[{id:'flex',...quickTaskDraft('阅读',30),done:'',planDay:date()}]");
 const html=a.run('timelineHome()');assert.match(html,/home-timeline-shortcuts/);assert.match(html,/灵活 1/);assert.doesNotMatch(html,/pending-deadline-count|截止 0/);assert.doesNotMatch(html,/taskCompletionForm\('flex'\)|<details class="agenda-section flexible-agenda"/);assert.match(html,/时间线/);
 const before=a.json('state');a.run("todayPending()");const sheet=a.run('todayPendingSummary()');assert.match(sheet,/任务板/);assert.match(sheet,/taskCompletionForm\('flex'\)/);assert.match(sheet,/灵活 1/);assert.doesNotMatch(sheet,/today-pending-tabs/);
 assert.match(sheet,/aria-expanded="true"/);assert.equal(a.run("el('modal').innerHTML"),'');assert.ok(a.run('timelineHome()').indexOf('today-pending-panel')<a.run('timelineHome()').indexOf('id="today-journey-timeline"'));a.run("todayPending()");assert.match(a.run('todayPendingSummary()'),/aria-expanded="false"/);assert.doesNotMatch(a.run('todayPendingSummary()'),/taskCompletionForm/);assert.equal(a.run('homeMode'),'timeline');assert.deepEqual(a.json('state'),before);
});
test('themed date selector opens a month grid and supports return-to-today',()=>{
 const a=app(),today=a.run('date()'),html=a.run('dateStrip()');assert.match(html,/planning-date-chip/);assert.match(html,/aria-expanded="false"/);assert.doesNotMatch(html,/type="date"|回到今天|前七天|后七天/);
 a.run('planningMonthToggle()');let open=a.run('dateStrip()');assert.match(open,/aria-expanded="true"/);assert.match(open,/id="planning-month"/);assert.match(open,new RegExp('aria-label="'+today+'" aria-current="date" aria-pressed="true"'));
 a.run('planningMonthMove(-1)');assert.equal(a.run('planningMonthView'),a.run('planningMonthShift(date(),-1)'));a.run('planningMonthMove(1)');
 a.run('planningMonthChoose(addPlanDays(date(),1))');assert.match(a.run('dateStrip()'),/回到今天/);assert.equal(a.run('planningMonthOpen'),false);assert.equal(a.run('previewDay()'),a.run('addPlanDays(date(),1)'));
 a.run('planningMonthChoose(date())');assert.equal(a.run('previewDay()'),today);
});

test('element emoji extraction preserves complete clusters and plain labels fall back to line icons',()=>{
 const a=app();for(const [label,want] of [['金 · 💼 工作','💼'],['学习 📚🌱','📚'],['👩🏽‍💻 工作','👩🏽‍💻'],['🇨🇳 探索','🇨🇳'],['1️⃣ 学习','1️⃣'],['水 · 身心 2',''],['❤️ 身心','❤️']])assert.equal(a.run('elementEmoji('+JSON.stringify(label)+')'),want);
 a.run("state.cats[0]='💼 金 · 工作';state.tasks=[{id:'work',...quickTaskDraft('备课',60),cat:0,done:'',planDay:date(),planTime:'09:00'}]");
 assert.match(a.run('agendaCompletionNode(state.tasks[0])'),/class="element-emoji"[^>]*>💼/);assert.match(a.run('compactFlexibleRow(state.tasks[0])'),/class="element-emoji"[^>]*>💼/);
 const inbox=a.run('inboxTaskRow(state.tasks[0])');assert.match(inbox,/inbox-element-icon/);assert.equal((inbox.match(/💼/g)||[]).length,1);
 a.run("complete('work',{minutes:60,energy:-4})");assert.match(a.run('agendaCompletionNode(state.tasks[0])'),/💼/);assert.match(a.run('agendaTimeRow(agendaTaskItem(state.tasks[0],date()),LifeCalendar.bounds())'),/agenda-timed-completed/);
 a.run("state.cats[0]='金 · 工作'");assert.match(a.run('timelineGlyph(0)'),/<svg/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-timed-completed \.agenda-rail \.element-emoji\{filter:grayscale\(1\)/);
});

test('timed glyph fits inset rail while completion hit target stays 44px',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.agenda-timed-row \.agenda-rail \.agenda-node\{width:calc\(var\(--agenda-rail-width\) - 8px\);height:calc\(var\(--agenda-rail-width\) - 8px\);border:0;background:transparent/);
 assert.match(css,/\.agenda-timed-row \.agenda-rail \.agenda-node \.element-emoji\{font-size:16px/);
 assert.match(css,/\.agenda-node-action\{[^}]*width:44px;min-width:44px;height:44px;min-height:44px/);
 assert.match(css,/\.agenda-timed-completed \.agenda-rail \.agenda-node-action \.agenda-node\{background:transparent;border:0\}/);
});

test('complete timeline includes leading trailing and interior gaps without counting overlap twice',()=>{
 const a=app();a.run("var bb=LifeCalendar.bounds(new Date(2099,0,1,12)),at=h=>bb.start+h*3600000,items=[{start:at(9),end:at(11),cat:0,html:'A'},{start:at(10),end:at(12),cat:1,html:'B'},{start:at(15),end:at(16),cat:2,html:'C'}]");
 assert.deepEqual(a.json('agendaSegments(items,bb).filter(s=>s.kind==="gap").map(s=>[(s.start-bb.start)/3600000,(s.end-bb.start)/3600000,s.uncertain])'),[[0,9,false],[12,15,false],[16,24,false]]);
 const html=a.run('agendaTimelineRows(items,bb,false)');assert.match(html,/00:00/);assert.match(html,/24:00/);assert.match(html,/时间重叠/);
 assert.equal(a.run('agendaSegments([],bb).length'),1);assert.match(a.run('agendaTimelineRows([],bb,false)'),/24小时/);
 const now=a.run('agendaTimelineRows(items,bb,true,at(13))');assert.match(now,/agenda-marker now/);assert.doesNotMatch(now,/>现在</);assert.match(now,/可安排时段/);assert.match(now,/未排程/);
 assert.deepEqual(a.json('agendaSegments([{start:at(9),end:null,cat:0}],bb).filter(s=>s.kind==="gap").map(s=>s.uncertain)'),[false,true]);
 assert.match(a.run('agendaTimelineRows([{start:at(9),end:null,cat:0,html:"X"}],bb,false)'),/间隔待确认/);
});
test('gap planning changes only chosen one-off task placement and validates available time',()=>{
 const a=app();a.run("var day=addPlanDays(date(),2),b2=LifeCalendar.bounds(new Date(day+'T12:00:00')),s2=+new Date(day+'T09:00:00'),e2=+new Date(day+'T10:00:00');state.tasks=[{id:'pool',...quickTaskDraft('备课',30),done:'',planInbox:true,deadline:'2099-01-01'},{id:'long',...quickTaskDraft('阅读',90),done:'',planInbox:true},{id:'daily',...quickTaskDraft('散步',20,'daily'),done:''}]");
 assert.equal(a.run('agendaGapTasks(day).length'),3);assert.equal(a.run("applyAgendaGapTask('long',day,s2,e2,'09:00')"),false);
 assert.equal(a.run("applyAgendaGapTask('pool',day,s2,e2,'09:15')"),true);assert.equal(a.run('state.tasks[0].planDay'),a.run('day'));assert.equal(a.run('state.tasks[0].planTime'),'09:15');assert.equal(a.run('state.tasks[0].planInbox'),false);assert.equal(a.run('state.tasks[0].deadline'),'2099-01-01');assert.equal(a.run('state.tasks[0].done'),'');
 assert.equal(a.run('agendaGapWindow(day,s2,e2)'),null);assert.equal(a.run('plannedForDay(state.tasks[0])'),false);
});

test('open home timeline separates backlog and date dots reflect planned categories',()=>{
 const a=app();a.run("var next=addPlanDays(date(),1);state.tasks=[{id:'one',...quickTaskDraft('备课',30),cat:0,done:'',planDay:date()},{id:'two',...quickTaskDraft('工作',30),cat:0,done:'',planDay:date()},{id:'later',...quickTaskDraft('学习',30),cat:1,done:'',planDay:next},{id:'pool',...quickTaskDraft('未安排事项',null),cat:2,done:'',planInbox:true}]");
 assert.deepEqual(a.json('agendaDateCategories(date())'),[0]);assert.deepEqual(a.json('agendaDateCategories(next)'),[1]);assert.match(a.run('dateStrip()'),/agenda-date-dots/);
 assert.doesNotMatch(a.run('timelineHome()'),/未安排事项/);assert.match(a.run('homeInbox()'),/未安排事项/);
 a.run("setHomeMode('inbox')");assert.match(a.run('tasksView()'),/未安排事项/);a.run("setHomeMode('timeline')");assert.doesNotMatch(a.run('tasksView()'),/未安排事项/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-timed-row \.agenda-content\{background:transparent;border:0/);assert.doesNotMatch(css,/border-left:3px dashed/);
});
test('create directly in a gap preserves unknown duration and rejects overlap',()=>{
 const a=app();a.run("var day=addPlanDays(date(),2),s=+new Date(day+'T09:00:00'),e=+new Date(day+'T10:00:00');state.tasks=[]");
 assert.equal(a.run("newAgendaGapTask(day,s,e,'太长',90,'09:00')"),false);
 assert.equal(a.run("newAgendaGapTask(day,s,e,'备课',null,'09:15')"),true);
 assert.equal(a.run('state.tasks[0].minutes'),null);assert.equal(a.run('state.tasks[0].planTime'),'09:15');assert.equal(a.run('state.tasks[0].done'),'');assert.equal(a.run('state.tasks[0].planInbox'),false);
 assert.equal(a.run("newAgendaGapTask(day,s,e,'重叠',10,'09:30')"),false);
});

test('behavior observation lives in rhythm and profile, not import tools',()=>{
 const a=app();a.run("var observed=bdefault();observed.name='观察阅读';state.behaviors=[observed]");
 assert.match(a.run('rhythmView()'),/日常观察/);assert.match(a.run('rhythmBehaviorSummary()'),/观察阅读/);assert.match(a.run('rhythmBehaviorSummary()'),/本周/);assert.match(a.run('reflectionLinks()'),/日常观察/);a.run('homeSources()');assert.doesNotMatch(a.run("el('modal').innerHTML"),/日常观察/);
 a.run("openBehaviorFrom('profile')");assert.match(a.run('behaviorView()'),/返回角色/);a.run("openBehaviorFrom('rhythm')");assert.match(a.run('behaviorView()'),/返回节律/);
});
test('elapsed same-day gaps backfill without automatic reward or repeat settlement',()=>{
 const a=app();a.run("var realNow=Date.now;Date.now=()=>+new Date(date()+'T12:00:00');var day=date(),s=+new Date(day+'T09:00:00'),e=+new Date(day+'T10:00:00');state.tasks=[]");
 try{
 assert.match(a.run('agendaGapRow(s,e,LifeCalendar.bounds(),false,false)'),/补录/);assert.doesNotMatch(a.run('agendaGapRow(s,e,LifeCalendar.bounds(),true,false)'),/补录/);
 assert.equal(a.run("backfillAgendaTask(day,s,e,'','阅读',190,'09:00')"),false);
 const balance=a.json('[state.coins,state.xp,state.completions,state.log.length]');
 assert.equal(a.run("backfillAgendaTask(day,s,e,'','阅读',30,'09:15',false)"),true);
 assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log.length]'),balance);assert.equal(a.run('state.tasks[0].done'),'');assert.equal(a.run('state.tasks[0].planTime'),undefined);assert.equal(a.run('clockLabel(state.tasks[0].actualDraft.start)'),'09:15');
 a.run("state.tasks.push({id:'flex',...quickTaskDraft('备课',20),done:'',planDay:date()});complete('flex',{minutes:25,energy:-3})");
 const settled=a.json('[state.coins,state.xp,state.completions,state.log]');
 assert.equal(a.run("backfillAgendaTask(day,+new Date(day+'T10:00:00'),+new Date(day+'T11:00:00'),'flex','',20,'10:00')"),false);
 assert.equal(a.run("backfillAgendaTask(day,+new Date(day+'T10:00:00'),+new Date(day+'T11:00:00'),'flex','',25,'10:00')"),true);
 assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log.map(({actualPlacement,...l})=>({...l,actualPlacement:null}))]'),settled);assert.equal(a.run('completionRecord(state.tasks[1]).actualPlacement.kind'),'backfill');assert.equal(a.run('state.tasks[1].planTime'),undefined);assert.equal(a.run('state.tasks[1].minutes'),20);assert.equal(a.run('state.tasks[1].done'),a.run('day'));
 assert.equal(a.run("agendaBackfillWindow(day,+new Date(day+'T13:00:00'),+new Date(day+'T14:00:00'))"),null);
 }finally{a.run('Date.now=realNow')}
});

test('daily journey wake and sleep are non-settlement boundaries and can be corrected',()=>{
 const a=app();a.run("var originalNow=Date.now;Date.now=()=>+new Date(date()+'T12:00:00');state.tasks=[]");
 try{const before=a.json('[state.coins,state.xp,state.completions,state.log]');
 assert.match(a.run('journeyHeaderButton()'),/开启旅程吧/);
 assert.equal(a.run("setJourneyBoundary(date(),'07:30')"),true);
 assert.equal(a.run('dailyJourney().wake'),'07:30');assert.equal(a.run('dailyChosen()'),false);
 assert.match(a.run('timelineHome()'),/07:30/);assert.match(a.run('timelineHome()'),/开启旅程/);
 assert.equal(a.run("setJourneyBoundary(date(),'07:30','13:00')"),false);
 assert.equal(a.run('sleepDailyJourney()'),true);assert.equal(a.run('dailyJourney().sleep'),'12:00');assert.match(a.run('journeyHeaderButton()'),/旅程已结束/);
 assert.doesNotMatch(a.run('timelineHome()'),/在此空档安排任务/);
 assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log]'),before);
 const restored=app(a.json('state'));assert.equal(restored.run('dailyJourney().wake'),'07:30');
 assert.equal(a.run('reopenDailyJourney()'),true);assert.equal(a.run('dailyJourney().sleep'),'');
 }finally{a.run('Date.now=originalNow')}
});
test('journey bounds do not delete out-of-window tasks, and cross-midnight close stays on previous day',()=>{
 const a=app();a.run("var originalNow=Date.now;Date.now=()=>+new Date(date()+'T12:00:00');var yesterday=addPlanDays(date(),-1);state.rhythm.days[yesterday]={initial:40,cap:40,wakeTime:'07:00'};state.tasks=[{id:'early',...quickTaskDraft('早班',30),done:'',planDay:date(),planTime:'06:00'}]");
 try{assert.equal(a.run("setJourneyBoundary(yesterday,'07:00','00:30',true)"),true);assert.equal(a.run('dailyJourney(yesterday).next'),true);assert.equal(a.run('dailyJourney().wake'),'');
 assert.equal(a.run("setJourneyBoundary(date(),'07:30')"),true);assert.match(a.run('timelineHome()'),/早班/);assert.equal(a.run('dailyJourneyWindow().start'),a.run("+new Date(date()+'T07:30:00')"));
 assert.equal(a.run("agendaBackfillWindow(date(),+new Date(date()+'T05:00:00'),+new Date(date()+'T06:00:00'))"),null);
 }finally{a.run('Date.now=originalNow')}
});

test('historical dates render only saved completion records and boundaries, not current repeats or current energy',()=>{
 const a=app();a.run("var old=addPlanDays(date(),-3);state.tasks=[{id:'repeat',...quickTaskDraft('现有重复任务',30,'daily'),done:'',planTime:'08:00'}];state.rhythm.days[old]={wakeTime:'07:30',sleepTime:'22:30',initial:40,cap:40};state.log=[{id:'oldrecord',text:'当日阅读',date:old,type:'task',minutes:25,energy:-1,cat:1,coins:4,xp:5},{id:'todayrecord',text:'今天的记录',date:date(),type:'task',minutes:15,coins:1,xp:1}];setPlanningDay(old)");
 let html=a.run('tasksView()');assert.match(html,/历史回顾/);assert.match(html,/当日阅读/);assert.match(html,/未记录具体时间/);assert.match(html,/07:30/);assert.match(html,/22:30/);assert.doesNotMatch(html,/现有重复任务|今天的记录|今天感觉怎么样|在此空档安排任务/);assert.equal(a.run('previewDay()'),a.run('old'));assert.deepEqual(a.json('agendaDateCategories(old)'),[1]);
 a.run("setPlanningDay(date())");assert.match(a.run('tasksView()'),/时间线/);
});
test('completion snapshots retain historical planned placement after task edits, backfill mode is conditional',()=>{
 const a=app();a.run("state.tasks=[{id:'work',...quickTaskDraft('备课',60),done:'',planDay:date(),planTime:'09:00'}];complete('work',{minutes:40,energy:-2});var record=state.log[0];state.tasks[0].planTime='15:00'");
 assert.equal(a.run("clockLabel(record.agendaPlacement.start)"),'09:00');assert.equal(a.run("clockLabel(record.agendaPlacement.end)"),'10:00');assert.match(a.run('historyTimeline(date())'),/计划<\/span> 09:00 – 10:00/);
 a.run("var now0=Date.now;Date.now=()=>+new Date(date()+'T12:00:00');state.tasks=[];openAgendaBackfill(date(),+new Date(date()+'T08:00:00'),+new Date(date()+'T09:00:00'))");
 try{let html=a.run("el('modal').innerHTML");assert.match(html,/data-backfill-existing hidden/);assert.match(html,/data-backfill-new/);assert.match(html,/backfill-actual-grid/);assert.match(html,/name="end"/);assert.match(html,/data-backfill-duration/);assert.match(html,/name="task" disabled/)}finally{a.run('Date.now=now0')}
});

test('rolling seven-day strip starts today and stays stable when selecting a visible date',()=>{
 const a=app(),today=a.run('date()'),dates=()=>[...a.run('dateStrip()').matchAll(/aria-label="(\d{4}-\d{2}-\d{2})" aria-pressed=/g)].map(m=>m[1]);
 const expected=Array.from({length:7},(_,i)=>a.run('addPlanDays(date(),'+i+')'));assert.deepEqual(dates(),expected);
 a.run('setPlanningDay(addPlanDays(date(),3))');assert.deepEqual(dates(),expected);assert.equal(a.run('previewDay()'),expected[3]);
 a.run('shiftPlanningWeek(-1)');assert.equal(dates()[0],a.run('addPlanDays(date(),-7)'));assert.equal(a.run('previewDay()'),a.run('addPlanDays(date(),-4)'));
 a.run('shiftPlanningWeek(1)');assert.deepEqual(dates(),expected);assert.equal(a.run('previewDay()'),expected[3]);
 a.run('setPlanningDay(addPlanDays(date(),-20))');assert.equal(dates()[0],a.run('addPlanDays(date(),-20)'));
 a.run('setPlanningDay(date())');assert.deepEqual(dates(),expected);assert.equal(a.run('previewDay()'),today);
});

test('actual placement is separate from original plan and controls today and history without double reward',()=>{
 const a=app();a.run("var oldNow=Date.now;Date.now=()=>+new Date(date()+'T12:00:00');state.tasks=[{id:'work',...quickTaskDraft('批改',90),done:'',planDay:date(),planTime:'09:00'}];var s=+new Date(date()+'T09:10:00'),e=+new Date(date()+'T10:00:00')");
 try{assert.equal(a.run("complete('work',{minutes:50,energy:-3,actualPlacement:{start:s,end:e,kind:'actual'}})"),true);
 assert.equal(a.run('state.tasks[0].minutes'),90);assert.equal(a.run('state.tasks[0].planTime'),'09:00');assert.equal(a.run('state.log[0].planSnapshot.minutes'),90);assert.equal(a.run('agendaDayData(date()).timed[0].start'),a.run('s'));assert.equal(a.run('agendaDayData(date()).timed[0].end'),a.run('e'));assert.match(a.run('historyTimeline(date())'),/实际<\/span> 09:10 – 10:00/);
 const balance=a.json('[state.coins,state.xp,state.completions]');
 assert.equal(a.run("editCompletion(state.log[0].id,{minutes:50,energy:-3,actualPlacement:{start:s+600000,end:e+600000}})"),true);assert.deepEqual(a.json('[state.coins,state.xp,state.completions]'),balance);
 assert.equal(a.run("editCompletion(state.log[0].id,{minutes:50,energy:-3,actualPlacement:{start:s,end:e+60000}})"),false);
 assert.equal(a.run("editCompletion(state.log[0].id,{minutes:50,energy:-3,actualPlacement:null})"),true);assert.equal(a.run('recordedActual(state.log[0])'),null);assert.equal(a.run("clockLabel(agendaDayData(date()).timed[0].start)"),'09:00');
 }finally{a.run('Date.now=oldNow')}
});
test('backfilled pending task keeps original estimates, preserves actual draft and settles once',()=>{
 const a=app();a.run("var oldNow=Date.now;Date.now=()=>+new Date(date()+'T12:00:00');state.tasks=[{id:'work',...quickTaskDraft('备课',90),done:'',planInbox:true}];var s=+new Date(date()+'T09:00:00'),e=+new Date(date()+'T10:00:00')");
 try{assert.equal(a.run("backfillAgendaTask(date(),s,e,'work','',40,'09:10',false)"),true);assert.equal(a.run('state.tasks[0].minutes'),90);assert.equal(a.run('state.tasks[0].planInbox'),true);assert.equal(a.run('taskToday(state.tasks[0])'),true);assert.equal(a.run('agendaDayData(date()).timed.length'),1);assert.equal(a.run('plannedActivities()[0].minutes'),40);
 a.run("taskCompletionForm('work')");let html=a.run("el('modal').innerHTML");assert.match(html,/actual-time-grid/);assert.match(html,/实际开始时间/);assert.doesNotMatch(html,/采用系统预计|EP \/ 30分/);assert.deepEqual(a.json('completionFeelings.map(x=>x[0])'),[2,1,0,-1,-2,-3]);
 assert.equal(a.run("complete('work',{minutes:40,energy:-2})"),true);assert.equal(a.run('state.log[0].actualPlacement.kind'),'backfill');assert.equal(a.run('state.tasks[0].actualDraft'),undefined);assert.equal(a.run('state.log.filter(l=>l.type==="task").length'),1);a.run("complete('work',{minutes:40})");assert.equal(a.run('state.log.filter(l=>l.type==="task").length'),1);
 }finally{a.run('Date.now=oldNow')}
});
test('current-time marker can render inside an ongoing planned slot',()=>{const a=app();a.run("var b2=LifeCalendar.bounds(),s2=b2.start+9*3600000,e2=s2+3600000");let html=a.run("agendaTimelineRows([{start:s2,end:e2,cat:0,html:'task'}],b2,true,s2+1800000)");assert.match(html,/agenda-now-in-slot/);const position=Number(html.match(/--now-position:([\d.]+)%/)[1]);assert.ok(Math.abs(position-a.run('agendaFocusPosition(s2,e2,s2+1800000,s2+1800000)'))<1e-8);assert.ok(position>45&&position<50);assert.doesNotMatch(html,/agenda-marker now/);});

test('actual time controls derive custom duration, accept explicit unknown time and reject future or reversed intervals',()=>{
 const a=app();a.run("var oldNow=Date.now;Date.now=()=>+new Date(date()+'T12:00:00');state.tasks=[{id:'work',...quickTaskDraft('备课',90),done:'',planDay:date(),planTime:'09:00'}];var f={id:'taskcompletion',dataset:{taskId:'work'},elements:{timeMode:{value:'custom'},actualStart:{value:'09:10'},actualEnd:{value:'10:00'},minutes:{value:'90'}}}");
 try{assert.equal(a.run('actualTimeRead(f,false).minutes'),50);assert.equal(a.run('f.elements.minutes.value'),'50');assert.equal(a.run("f.elements.actualEnd.value='08:00';actualTimeRead(f,false)"),null);assert.equal(a.run("f.elements.actualEnd.value='13:00';actualTimeRead(f,false)"),null);
 assert.equal(a.run("f.elements.timeMode.value='unknown';f.elements.minutes.value='35';actualTimeRead(f,false).actualPlacement"),null);assert.equal(a.run("actualTimeRead(f,false).minutes"),35);assert.equal(a.run("f.elements.timeMode.value='plan';actualTimeRead(f,false).actualPlacement.end"),a.run("+new Date(date()+'T10:30:00')"));
 let html=a.run("completionTimeFields(date(),planSnapshot(state.tasks[0]),null,90,'custom','taskcompletion')");assert.match(html,/data-actual-plan hidden/);assert.match(html,/data-actual-custom /);assert.match(html,/name="minutes"[^>]*readonly/);assert.match(html,/actual-time-grid/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.energy-feedback button,\.energy-feedback button\.active\{display:flex;align-items:center;justify-content:center;text-align:center/);assert.match(css,/\.energy-feedback button\[data-feeling="2"\]\.active\{background:#bdd6b6/);assert.match(css,/\.energy-feedback button\[data-feeling="-3"\]\.active\{background:#dda39d/);
 }finally{a.run('Date.now=oldNow')}
});

test('gap creation uses equal-column start and optional duration; planning labels reserve full width',()=>{
 const a=app();a.run("var day=addPlanDays(date(),2),s=+new Date(day+'T09:00:00'),e=+new Date(day+'T10:00:00');state.tasks=[];openNewAgendaGapTask(day,s,e)");
 const html=a.run("el('modal').innerHTML");assert.match(html,/<div class="planned-time-grid"><label class="field">计划开始时间<input type="time" name="start"[^>]*required><\/label><label class="field">预计时长（分钟）<input type="number" name="minutes"[^>]*><\/label><\/div>/);assert.doesNotMatch(html,/name="minutes"[^>]*required/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.planned-time-grid\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);assert.match(css,/\.sheet \.field input\[type=time\]::-webkit-date-and-time-value,[^{]+\{[^}]*text-align:center/);assert.match(css,/\.plan-row\{grid-template-columns:max-content minmax\(0,1fr\) 44px/);assert.match(css,/\.plan-row label\{white-space:nowrap/);
});

test('modal time display uses a fixed shell, keeps native control and synchronizes values',()=>{
 const a=app();a.run("var toggles=[],display={textContent:'',classList:{toggle:(name,on)=>toggles.push([name,on])}},input={value:'12:50',parentElement:{querySelector:()=>display}};syncTimeControl(input)");
 assert.equal(a.run('display.textContent'),'12:50');a.run("input.value='';syncTimeControl(input)");assert.equal(a.run('display.textContent'),'未设置');assert.deepEqual(a.json('toggles'),[['time-control-placeholder',false],['time-control-placeholder',true]]);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.sheet \.field \.time-control\{[^}]*height:46px;min-height:46px;max-height:46px/);assert.match(css,/\.sheet \.field \.time-control input\[type=time\]\{[^}]*opacity:0;[^}]*min-height:0!important/);assert.match(css,/#agenda-gap-form \.field select\{[^}]*height:46px;min-height:46px;max-height:46px/);assert.match(css,/;\s*initModalTimeControls\(\)/);
 a.run("var day=addPlanDays(date(),1),s=+new Date(day+'T09:00:00'),e=+new Date(day+'T10:00:00');state.tasks=[{...quickTaskDraft('阅读',20,'once'),id:'pick',done:'',planInbox:true}];openAgendaGap(day,s,e)");assert.match(a.run("el('modal').innerHTML"),/type="time" name="start" value="09:00" required/);
});
test('only the current time marker is emphasized in gaps and inside task slots',()=>{
 const a=app();a.run("var b2=LifeCalendar.bounds(),s2=b2.start+9*3600000,e2=s2+3600000");
 assert.match(a.run("agendaTimelineRows([],b2,true,s2)"),/agenda-marker now/);
 let html=a.run("agendaTimelineRows([{start:s2,end:e2,cat:0,html:'task'}],b2,true,s2+1800000)");assert.match(html,/agenda-now-in-slot/);assert.match(html,/agenda-now-clock/);assert.doesNotMatch(html,/agenda-now-caption|>现在</);assert.match(html,/aria-label="当前时间 /);assert.doesNotMatch(html,/agenda-marker now/);
 assert.doesNotMatch(a.run("agendaTimelineRows([],b2,false,s2)"),/agenda-marker now|agenda-now-in-slot/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/--agenda-now-color:#a52837/);assert.doesNotMatch(css,/\.agenda-marker\.now:after\{/);assert.doesNotMatch(css,/\.agenda-now-in-slot\{[^}]*border-top:/);
});

test('completion energy uses explicit feedback only, fixed task EP cannot be overridden by learned feedback',()=>{
 const a=app();a.run("state.tasks=[{id:'energy',...quickTaskDraft('备课',60),done:'',energyMode:'auto',energyLevel:-2,smartEstimate:true}];state.log=[];var t=state.tasks[0]");
 assert.deepEqual(a.json("completionEnergyResult(t,60,'estimate')"),{energy:-3.9,calibrate:false,energySource:'estimate'});assert.deepEqual(a.json("completionEnergyResult(t,60,'-1')"),{energy:-1.3,calibrate:true,energyModel:1,energyFeedbackLevel:-1});assert.deepEqual(a.json("completionEnergyResult(t,0,'-1')"),{energy:0,calibrate:false,energyModel:1,energyFeedbackLevel:-1});
 a.run("state.rhythm.energySettings.autoCalibrate=false");assert.deepEqual(a.json("completionEnergyResult(t,60,'-1')"),{energy:-1.3,calibrate:false,energyModel:1,energyFeedbackLevel:-1});a.run("state.rhythm.energySettings.autoCalibrate=true;t.energyMode='manual';t.energy=-7;state.log=[{type:'task',taskId:t.id,text:t.name,cat:t.cat,calibrate:true,minutes:60,energy:-2}]");
 assert.equal(a.run('energyOf(t)'),-7);assert.deepEqual(a.json("completionEnergyResult(t,30,'-1')"),{energy:-7,calibrate:false});a.run("taskCompletionForm('energy')");let html=a.run("el('modal').innerHTML");assert.doesNotMatch(html,/data-feeling=|自定义实际 EP|用于校准以后预计能量/);assert.match(html,/completion-note/);assert.match(html,/-7 EP/);
 assert.equal(a.run("complete('energy',{minutes:30,energy:2,calibrate:true})"),true);assert.equal(a.run('state.log[0].energy'),-7);assert.equal(a.run('state.log[0].calibrate'),false);
});
test('normal completion retains six feelings and a single note row, custom time displays calculated duration inline',()=>{
 const a=app();a.run("state.tasks=[{id:'work',...quickTaskDraft('备课',60),done:'',energyMode:'auto'}];taskCompletionForm('work')");let html=a.run("el('modal').innerHTML");assert.equal([...html.matchAll(/data-feeling="/g)].length,6);assert.doesNotMatch(html,/自定义实际 EP|用于校准以后预计能量|name="learn"/);assert.match(html,/class="completion-note"/);
 html=a.run("completionTimeFields(date(),null,null,48,'custom','taskcompletion')");assert.match(html,/data-actual-duration-value aria-label="实际时长" aria-live="polite">—/);assert.match(html,/data-actual-minutes hidden/);assert.match(a.run("completionTimeFields(date(),null,null,48,'unknown','taskcompletion')"),/data-actual-duration hidden/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.actual-time-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);assert.match(css,/\.completion-note summary\{[^}]*min-height:46px/);
});

test('moving current-time line is deep red and has no visible now label',()=>{
 const a=app();a.run("var b2=LifeCalendar.bounds(),s2=b2.start+9*3600000,e2=s2+3600000");
 const gap=a.run("agendaTimelineRows([],b2,true,s2)"),slot=a.run("agendaTimelineRows([{start:s2,end:e2,cat:0,html:'task'}],b2,true,s2+1800000)");
 assert.match(gap,/class="agenda-marker now" aria-label="当前时间 /);assert.match(gap,/<div class="agenda-marker-label"><\/div>/);assert.doesNotMatch(gap,/>现在</);assert.doesNotMatch(slot,/>现在<|agenda-now-caption/);assert.match(slot,/agenda-now-clock/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/--agenda-now-color:#a52837/);
});

test('custom completion time puts compact duration between equal time fields, recalculates and rejects invalid times',()=>{
 const a=app();assert.deepEqual(a.json("[0,48,60,108,180,1440,-1,NaN,null].map(compactActualDuration)"),['0m','48m','1h','1h 48m','3h','24h','—','—','—']);
 a.run("var oldNow=Date.now;Date.now=()=>+new Date(date()+'T15:00:00');state.tasks=[{id:'work',...quickTaskDraft('备课',90),done:'',planDay:date(),planTime:'09:00'}];var p={start:+new Date(date()+'T10:25:00'),end:+new Date(date()+'T12:13:00')};var disp={textContent:''},err={hidden:true,textContent:''},f={id:'taskcompletion',dataset:{taskId:'work'},elements:{timeMode:{value:'custom'},actualStart:{value:'10:25'},actualEnd:{value:'12:13'},minutes:{value:'90'}},querySelector:k=>k==='[data-actual-duration-value]'?disp:err}");
 try{let html=a.run("completionTimeFields(date(),null,p,108,'custom','taskcompletion')");assert.match(html,/name="actualStart"[\s\S]*actual-duration-middle[\s\S]*1h 48m[\s\S]*name="actualEnd"/);assert.doesNotMatch(html,/actual-duration-result/);assert.match(html,/data-actual-minutes hidden/);assert.equal(a.run('actualTimeRead(f).minutes'),108);assert.equal(a.run('disp.textContent'),'1h 48m');assert.equal(a.run("f.elements.actualEnd.value='10:25';actualTimeRead(f).minutes"),0);assert.equal(a.run('disp.textContent'),'0m');assert.equal(a.run("f.elements.actualEnd.value='10:00';actualTimeRead(f)"),null);assert.equal(a.run('disp.textContent'),'—');assert.equal(a.run("f.elements.actualEnd.value='';actualTimeRead(f)"),null);assert.equal(a.run('disp.textContent'),'—');assert.equal(a.run("f.elements.actualEnd.value='16:00';actualTimeRead(f)"),null);assert.equal(a.run('disp.textContent'),'—');
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.actual-time-grid\{grid-template-columns:minmax\(0,1fr\) 70px minmax\(0,1fr\)/);
 }finally{a.run('Date.now=oldNow')}
});

test('journey title uses three states, requires explicit confirmation and preserves boundary editing',()=>{
 const a=app();a.run("var oldNow=Date.now;Date.now=()=>+new Date(date()+'T14:00:00');state.tasks=[];state.log=[];delete state.rhythm.days[date()]");
 try{
 let h=a.run('journeyHeaderButton()');assert.match(h,/aria-checked="false"[\s\S]*ready[\s\S]*开启旅程吧/);assert.match(h,/onpointerup="journeySwitchUp/);assert.doesNotMatch(a.run('dailyCheckin()'),/wakeDailyJourney|sleepDailyJourney/);
 a.run("setJourneyBoundary(date(),'06:31','',false,'hello <note>')");assert.equal(a.run('dailyChosen()'),false);
 h=a.run('journeyHeaderButton()');assert.match(h,/aria-checked="true"[\s\S]*active[\s\S]*旅程进行中/);assert.doesNotMatch(h,/入睡|sleepDailyJourney|06:31/);assert.match(a.run('tasksView()'),/home-journey-switch-row[\s\S]*旅程进行中/);
 a.run('journeyStatusForm()');h=a.run("el('modal').innerHTML");assert.match(h,/是否结束今日旅程/);assert.match(h,/sleepDailyJourney\(\)/);assert.match(h,/closeModal\(\)">继续今日旅程/);assert.equal(a.run('dailyJourney().sleep'),'');a.run('closeModal()');assert.equal(a.run('dailyJourney().sleep'),'');
 a.run('chooseDailyMode(1)');assert.doesNotMatch(a.run('compactHomeEnergy([],0,0)'),/sleepDailyJourney|06:31|journeyStatusForm/);assert.match(a.run('timelineHome()'),/06:31/);assert.match(a.run('timelineHome()'),/journey-marker-edit/);
 a.run('journeyBoundaryForm()');h=a.run("el('modal').innerHTML");assert.match(h,/今日随记（选填）<textarea name="note"[^>]*>hello &lt;note&gt;<\/textarea>/);
 a.run('journeyStatusForm()');assert.equal(a.run('sleepDailyJourney()'),true);assert.match(a.run('journeyHeaderButton()'),/旅程已结束/);assert.doesNotMatch(a.run('journeyHeaderButton()'),/06:31|14:00/);assert.match(a.run('timelineHome()'),/14:00/);a.run('journeyStatusForm()');assert.match(a.run("el('modal').innerHTML"),/重新开启旅程/);assert.equal(a.run('reopenDailyJourney()'),true);assert.match(a.run('journeyHeaderButton()'),/旅程进行中/);
 a.run("setPlanningDay(addPlanDays(date(),1))");assert.equal(a.run('journeyHeaderButton()'),'');
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.sheet \.field textarea\{display:block;width:100%;min-width:0;max-width:100%/);
 }finally{a.run('Date.now=oldNow')}
});

test('journey switch opens to the left and requests confirmation to the right, with no duplicate click action',()=>{
 const a=app();a.run("var oldNow=Date.now;Date.now=()=>+new Date(date()+'T14:00:00');state.tasks=[];state.log=[];delete state.rhythm.days[date()]");
 try{assert.equal(a.run("journeySwitchAction('right')"),false);assert.equal(a.run('dailyJourney().wake'),'');assert.equal(a.run("journeySwitchAction('left')"),true);assert.equal(a.run('dailyJourney().wake'),'14:00');assert.equal(a.run("journeySwitchAction('left')"),false);
 a.run("var btn={getAttribute:()=> 'true',classList:{add(){},remove(){}},style:{setProperty(){},removeProperty(){}},querySelector:()=>null,setPointerCapture(){}};journeySwitchDown({button:0,pointerId:1,clientX:10,clientY:10},btn);journeySwitchMove({pointerId:1,clientX:42,clientY:10},btn);journeySwitchUp({pointerId:1,clientX:42,clientY:10},btn)");
 assert.match(a.run("el('modal').innerHTML"),/是否结束今日旅程/);assert.equal(a.run('dailyJourney().sleep'),'');a.run("closeModal();journeySwitchClick({detail:1},btn)");assert.equal(a.run("el('modal').innerHTML"),'');assert.equal(a.run('dailyJourney().sleep'),'');a.run("journeySwitchAction('right')");assert.match(a.run("el('modal').innerHTML"),/是否结束今日旅程/);assert.equal(a.run('sleepDailyJourney()'),true);assert.match(a.run('journeyHeaderButton()'),/aria-checked="false"[\s\S]*旅程已结束/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.journey-header-button.active .journey-switch-thumb\{transform:translateX\(var\(--journey-thumb-x,0px\)\)/);
 }finally{a.run('Date.now=oldNow')}
});

test('agenda shared boundaries show once; tasks, journey markers and current line outrank gap labels',()=>{
 const a=app();a.run("var bb=LifeCalendar.bounds(),at=(h,m=0)=>+new Date(bb.day+'T'+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':00'),items=[{start:at(10,25),end:at(11,13),cat:0,html:'A',completed:true},{start:at(14,20),end:at(17,20),cat:0,html:'B'}],win={...bb,start:at(6,31),journey:{wake:'06:31',sleep:'',next:false},closed:false}");
 const html=a.run("agendaTimelineRows(items,bb,true,at(13,36)+20000,win)");for(const time of ['06:31','10:25','11:13','13:36','14:20','17:20'])assert.ok(html.includes(time),time);assert.match(html,/10:25 – 11:13/);assert.match(html,/14:20 – 17:20/);
 assert.match(html,/agenda-marker now/);assert.match(html,/可安排时段/);assert.match(html,/未排程/);assert.match(html,/24:00/);
 const adjacent=a.run("agendaTimelineRows([{start:at(9),end:at(10),cat:0,html:'A'},{start:at(10),end:at(11),cat:0,html:'B'}],bb,false)");assert.equal(adjacent.split('>10:00<').length-1,1);
 const overlap=a.run("agendaTimelineRows([{start:at(9),end:at(11),cat:0,html:'A'},{start:at(9),end:at(10),cat:0,html:'B'}],bb,false)");assert.equal(overlap.split('>09:00<').length-1,1);assert.match(overlap,/09:00 – 11:00/);assert.match(overlap,/09:00 – 10:00/);assert.match(overlap,/时间重叠/);
 const unknown=a.run("agendaTimelineRows([{start:at(9),end:null,cat:0,html:'A'}],bb,false)");assert.match(unknown,/待定/);assert.match(unknown,/间隔待确认/);
 const equal=a.run("agendaTimelineRows([],bb,true,at(6,31)+20000,win)");assert.equal((equal.match(/class="agenda-marker-time">06:31</g)||[]).length,1);assert.match(equal,/起床 · 开启旅程/);
});
test('rhythm adjustment scrolls to existing daily state form without rerendering unsaved fields',()=>{
 const a=app();a.run("page='rhythm';render();var heading=el('daily-state-heading'),scrolls=0,focuses=0;heading.scrollIntoView=o=>{if(o.block==='start')scrolls++};heading.focus=o=>{if(o.preventScroll)focuses++};el('dayform').unsaved='keep';var savedRender=render,rerenders=0;render=()=>rerenders++");
 try{assert.match(a.run('rhythmCard()'),/onclick="openDailyState\(\)"/);assert.match(a.run('rhythmView()'),/id="daily-state-heading"/);a.run('openDailyState()');assert.equal(a.run('scrolls'),1);assert.equal(a.run('focuses'),1);assert.equal(a.run('rhythmTab'),'energy');assert.equal(a.run('heading.open'),true);assert.equal(a.run('rerenders'),0);assert.equal(a.run("el('dayform').unsaved"),'keep')}finally{a.run('render=savedRender')}
});

test('rhythm uses shared EP spirit and reflection menu has seven distinct outline icons',()=>{
 const a=app(),ep=a.run("resourceIcon('ep')"),rhythm=a.run('rhythmCard()'),history=a.run('reflectionLinks()');
 assert.match(ep,/class="resource-icon resource-ep"/);assert.match(ep,/#CFC2E8/);
 assert.ok(rhythm.includes('<strong>'+ep+' 今日能量</strong>'));
 assert.deepEqual([...history.matchAll(/data-reflection-icon="([^"]+)"/g)].map(m=>m[1]),['review','portrait','atlas','journal','behavior','tasks','rewards']);
 assert.equal((history.match(/stroke-width="1.6"/g)||[]).length,7);assert.equal((history.match(/aria-hidden="true"/g)||[]).length,7);assert.ok(!history.includes(ep));assert.match(history,/data-reflection-icon="journal"[^>]*>[\s\S]*?<\/svg><\/span><div><strong>人生手记<\/strong>/);
 assert.ok(!rhythm.includes('⚡ 今日能量'));assert.ok(!history.includes('<span>⚡</span>'));
});

test('compact EP icons use larger scoped sizing without changing other resource icons',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.ok(html.includes(".home-energy-main .resource-ep,.rhythmcard .resource-ep{width:30px;height:30px;vertical-align:middle}"));
 assert.ok(html.includes(".resource-icon{width:1.15em;height:1.15em;display:inline-block;vertical-align:-.23em;flex:none}"));
 assert.ok(html.includes('.resource-cell .resource-icon{width:40px;height:40px}'));
});

test('shop omits duplicate balance hero and keeps global wallet and virtual reward notice',()=>{
 const a=app();a.run("state.coins=57;switchPage('reward')");
 const view=a.run('shopView()'),wallet=a.run("el('wallet').innerHTML");
 assert.doesNotMatch(view,/class="hero"|可用金币/);
 assert.match(view,/所有奖励均为自定义虚拟兑换券，不涉及真实付款。/);
 assert.doesNotMatch(view,/我的商品/);assert.match(view,/aria-label="新建商品"/);assert.match(view,/shop-redeem/);
 assert.equal(wallet,a.run("resourceIcon('coin')+' 57'"));
 assert.equal(a.run('state.coins'),57);
});

test('focus studio compact layout avoids duplicate subject and groups stats with manual entry',()=>{
 const a=app();a.run("state.timer.task='';state.timer.journeyId='';state.timer.end=null;state.timer.remaining=state.timer.duration*60;state.timer.sessionStartedAt=null");
 const before=a.json('state'),view=a.run('focusView()');
 assert.equal((view.match(/自由专注/g)||[]).length,1);
 assert.match(view,/class="focus-subject-meta"/);assert.match(view,/class="focus-stats">[\s\S]*?今日专注[\s\S]*?累计专注[\s\S]*?manual-focus-entry[\s\S]*?补录专注<\/button><\/div>/);
 assert.match(view,/resource-icon resource-xp/);assert.match(view,/stroke-width="1\.9"/);assert.match(view,/stroke-width="1\.4"/);assert.doesNotMatch(view,/专注于当下/);assert.deepEqual(a.json('state'),before);
 a.run('state.timer.remaining=600;state.timer.sessionStartedAt=Date.now()-1000');const paused=a.run('focusView()');assert.match(paused,/已暂停/);assert.match(paused,/本轮 \d+ 分钟/);assert.match(paused,/manual-focus-entry" onclick="manualFocusForm\(\)" disabled/);
});

test('focus primary action is centered and unifies pause and end',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),a=app();
 assert.ok(html.includes(".focus-controls{display:flex;justify-content:center;align-items:center;margin-top:9px;margin-bottom:5px}.focus-controls .focus-start{width:100%;min-width:0;padding-inline:8px}"));
 assert.match(a.run('focusView()'),/class="primary focus-start" onclick="focusControl\(\)"/);assert.doesNotMatch(a.run('focusView()'),/focus-reset|focus-finish|resetTimer/);
});

test('tomato half-units, atomic spending, and permanent seed unlocks survive migration',()=>{
 const a=app();assert.deepEqual(a.json('[15,20,25,30,45,50,60,70,75,90].map(tomatoUnits)'),[0,1,2,2,3,4,4,5,6,6]);a.run("state.tomatoHalfUnits=0;var l={};var c=state.coins,x=state.xp,w=state.attr[2]");
 assert.equal(a.run('tomatoAward(l,45)'),1.5);assert.equal(a.run('tomatoAward(l,45)'),0);assert.equal(a.run('tomatoSpend("eat",2)'),false);assert.equal(a.run('tomatoSpend("eat",1)'),true);assert.deepEqual(a.json('[tomatoCount(),state.xp-x,state.attr[2]-w,state.coins-c]'),[0.5,5,5,0]);
 a.run('state.tomatoHalfUnits=15');assert.equal(a.run('gardenUnlock("coral")'),true);assert.equal(a.run('gardenUnlock("coral")'),false);assert.equal(a.run('tomatoSpend("sell",1)'),true);assert.equal(a.run('tomatoCount()'),0.5);assert.equal(a.run('state.coins-c'),5);assert.ok(a.run('gardenSeedChoices(1).some(r=>r[0]==="coral")'));
 const b=app(a.json('state'));assert.equal(b.run('tomatoCount()'),0.5);assert.ok(b.run('state.gardenUnlocked.includes("coral")'));
});
test('all species use unique mature emoji and appropriate six-stage category copy; no icons before completion',()=>{
 const a=app(),rows=a.json('gardenSpecies'),templates=a.json('gardenStages');assert.equal(rows.length,95);assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);assert.equal(new Set(rows.filter(r=>r[2]).map(r=>r[2].replace(/\uFE0F/g,''))).size,51);
 assert.equal(Object.keys(templates).length,9);for(const r of rows){const t=templates[r[6]];assert.equal(t.length,6);assert.equal(new Set(t.map(s=>s[0])).size,6);assert.ok(t.every(s=>s.length===2&&s[1].length>5));}
 a.run("var p={...journeyDefault(),plant:'coral',total:10,baseline:8,start:'2020-01-01',gardenSince:'2020-01-01',records:[]};state.journeys=[p];state.gardenUnlocked=['coral'];state.gardenCollection=[];state.gardenPending=[]");
 assert.equal(a.run('gardenState(p).icon'),'');assert.match(a.run('gardenCard(p)'),/成形/);assert.doesNotMatch(a.run('gardenCard(p)'),/🪸|枯黄|干渴/);assert.doesNotMatch(a.run('gardenPlantField(p,true)'),/🪸/);
 a.run('p.baseline=10;save()');assert.equal(a.run('gardenState(p).icon'),'🪸');assert.deepEqual(a.json('state.gardenCollection'),['coral']);a.run('p.baseline=5;save()');assert.deepEqual(a.json('state.gardenCollection'),['coral']);assert.equal(a.run('gardenState(p).icon'),'');
});
test('timer and rewarded manual focus issue tomatoes exactly once; nonrewarded manual focus does not',()=>{
 const a=app();a.run("state.tomatoHalfUnits=0;state.timer.duration=45;state.timer.remaining=2700;state.timer.end=Date.now()-1;state.timer.sessionStartedAt=Date.now()-2700000;tick();tick();focusPause();finishFocusConfirmed(45)");
 assert.equal(a.run('tomatoCount()'),1.5);a.run("closeModal();state.log=[];var d={name:'reading',minutes:20,cat:1,subject:'',tags:[],reward:true}");assert.ok(a.run('recordManualFocus(d)'));assert.equal(a.run('recordManualFocus(d)'),false);assert.equal(a.run('tomatoCount()'),2);assert.ok(a.run('recordManualFocus({...d,name:"other",reward:false})'));assert.equal(a.run('tomatoCount()'),2);
});

test('early finish uses effective whole minutes, excludes paused time and only explicit distraction adds poison',()=>{
 const a=app();a.run("state.log=[];state.timer.duration=60;state.timer.remaining=900;state.timer.end=null;state.timer.sessionStartedAt=Date.now()-7200000;var before=state.focusMinutes;state.tomatoHalfUnits=0");
 assert.equal(a.run('focusElapsedMinutes()'),45);assert.equal(a.run('finishFocusEarly("done")'),true);assert.deepEqual(a.json('[state.focusMinutes-before,tomatoCount(),state.poisonTomatoes,state.timer.duration,state.timer.remaining,state.log[0].plannedMinutes,state.log[0].focusEndReason]'),[45,1.5,0,60,3600,60,'done']);assert.equal(a.run('finishFocusEarly("distracted")'),false);
 for(const reason of ['rest','interrupt','distracted']){a.run('state.timer.remaining=2280;state.timer.sessionStartedAt=Date.now()-9900000;closeModal()');assert.equal(a.run('finishFocusEarly('+JSON.stringify(reason)+(reason==='distracted'?',undefined,22':'')+')'),true)}
 assert.deepEqual(a.json('[state.focusMinutes-before,tomatoCount(),state.poisonTomatoes,state.log[0].poisonEarned]'),[111,3,1,1]);assert.match(a.run('focusJournalCard(state.log[0])'),/毒番茄 \+1/);
});
test('early finish while running, cancellation, mistake eligibility and expiration keep rewards consistent',()=>{
 const a=app();a.run("state.log=[];state.timer.duration=60;state.timer.remaining=3600;state.timer.end=Date.now()+900000;state.timer.sessionStartedAt=Date.now()-2700000;state.tomatoHalfUnits=0;var before=state.focusMinutes");
 a.run('focusEndForm()');assert.equal(a.run('state.timer.end'),null);assert.equal(a.run('focusElapsedMinutes()'),45);assert.match(a.run("el('modal').innerHTML"),/请选择结束原因/);assert.match(a.run("el('modal').innerHTML"),/取消并继续专注/);assert.equal(a.run('state.poisonTomatoes'),0);a.run('closeModal();toggleTimer()');assert.ok(a.run('state.timer.end'));
 assert.equal(a.run('discardFocusMistake()'),false);assert.deepEqual(a.json('[state.focusMinutes-before,tomatoCount(),state.poisonTomatoes]'),[0,0,0]);
 a.run('state.timer.end=Date.now()-1;state.timer.sessionStartedAt=Date.now()-3600000');assert.equal(a.run('finishFocusEarly("distracted")'),false);a.run('tick();tick()');assert.deepEqual(a.json('[state.focusMinutes-before,tomatoCount(),state.poisonTomatoes]'),[0,0,0]);a.run('focusPause();finishFocusConfirmed(60);tick()');assert.deepEqual(a.json('[state.focusMinutes-before,tomatoCount(),state.poisonTomatoes]'),[60,2,0]);
});
test('poison purification is atomic, persists, and never affects other resources',()=>{
 const a=app();a.run('state.poisonTomatoes=3;state.tomatoHalfUnits=9;var before=[state.coins,state.xp,...state.attr,energyToday().raw]');
 assert.equal(a.run('poisonPurify(0)'),false);assert.equal(a.run('poisonPurify(3)'),false);assert.equal(a.run('poisonPurify(2)'),true);assert.deepEqual(a.json('[tomatoCount(),state.poisonTomatoes,state.log[0].poisonPurified]'),[0.5,1,2]);assert.deepEqual(a.json('[state.coins,state.xp,...state.attr,energyToday().raw]'),a.json('before'));
 const b=app(a.json('state'));assert.deepEqual(b.json('[tomatoCount(),state.poisonTomatoes]'),[0.5,1]);assert.equal(b.run('valid(state)'),true);assert.equal(b.run('poisonPurify()'),false);
 const legacy=b.json('state');delete legacy.poisonTomatoes;assert.equal(app(legacy).run('state.poisonTomatoes'),0);
});
test('under-one-minute abandoned focus grants no ordinary rewards but explicit distraction is recorded',()=>{
 const a=app();a.run("state.timer.duration=25;state.timer.remaining=1490;state.timer.end=null;state.timer.sessionStartedAt=Date.now()-10000;var before=[state.coins,state.xp,state.focusMinutes,energyToday().raw];state.tomatoHalfUnits=0");
 assert.equal(a.run('finishFocusEarly("distracted")'),true);assert.deepEqual(a.json('[state.coins,state.xp,state.focusMinutes,energyToday().raw]'),a.json('before'));assert.deepEqual(a.json('[tomatoCount(),state.poisonTomatoes,state.log[0].poisonEarned]'),[0,1,1]);assert.equal(a.run('finishFocusEarly("distracted")'),false);
});

test('one focus control pauses into an action sheet and resumes without settling',()=>{
 const a=app();assert.match(a.run('focusView()'),/开始专注/);a.run('focusControl()');assert.ok(a.run('state.timer.end'));assert.match(a.run('focusView()'),/onclick="focusControl\(\)">暂停<\/button>/);
 a.run('state.timer.end=Date.now()+900000;state.timer.duration=25;state.timer.remaining=1500;focusControl()');assert.equal(a.run('state.timer.end'),null);assert.equal(a.run('focusElapsedMinutes()'),10);assert.match(a.run("el('modal').innerHTML"),/继续专注/);assert.match(a.run("el('modal').innerHTML"),/结束本轮专注/);assert.match(a.run('focusView()'),/继续 \/ 结束/);
 a.run('closeModal();focusControl();focusResume()');assert.ok(a.run('state.timer.end'));assert.equal(a.run('tomatoCount()'),0);assert.equal(a.run('state.poisonTomatoes'),0);
});
test('mistake reason is offered only below 60 effective seconds and cannot erase longer focus',()=>{
 const a=app();a.run("state.log=[];state.timer.duration=25;state.timer.remaining=1441;state.timer.sessionStartedAt=Date.now()-999999;var before=[state.coins,state.xp,state.focusMinutes,state.poisonTomatoes,tomatoCount()]");
 assert.equal(a.run('focusCanDiscard()'),true);a.run('focusEndForm()');assert.match(a.run("el('modal').innerHTML"),/误启动计时/);assert.equal(a.run('finishFocusEarly("mistake")'),true);assert.equal(a.run('focusLocked()'),false);assert.deepEqual(a.json('[state.coins,state.xp,state.focusMinutes,state.poisonTomatoes,tomatoCount()]'),a.json('before'));assert.equal(a.run('state.log.length'),0);
 a.run("state.timer.remaining=1440;state.timer.sessionStartedAt=Date.now()-60000;closeModal();focusEndForm()");assert.equal(a.run('focusCanDiscard()'),false);assert.doesNotMatch(a.run("el('modal').innerHTML"),/误启动计时/);assert.equal(a.run('finishFocusEarly("mistake")'),false);assert.equal(a.run('finishFocusEarly("distracted")'),true);assert.equal(a.run('state.poisonTomatoes'),1);
});

test('tomato inventory is in focus popup; focus keeps reward preview and larger typography',()=>{
 const a=app();a.run("state.tomatoHalfUnits=7;state.poisonTomatoes=2;state.timer.duration=45;state.timer.remaining=2700");const before=a.json('state'),v=a.run('focusView()');
 assert.doesNotMatch(v,/tomato-panel|番茄仓库|资源仓库/);assert.match(v,/resource-tomato tomato-icon[\s\S]*?<\/svg> 1\.5/);
 for(const tab of ['shop','bag']){a.run('chooseRewardTab('+JSON.stringify(tab)+')');const r=a.run('rewardView()');assert.doesNotMatch(r,/资源仓库|reward-coin-panel/);assert.doesNotMatch(r,/tomato-count|poison-count|poisonPurifyForm|gardenShop|tomatoSpendForm/);}a.run("switchPage('focus');focusTomatoWallet()");const popup=a.run("el('modal').innerHTML");assert.match(popup,/番茄仓库/);assert.match(popup,/tomato-count">3\.5/);assert.match(popup,/poison-count">2/);assert.match(popup,/poisonPurifyForm/);assert.match(popup,/gardenShop/);
 assert.deepEqual(a.json('state'),before);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.ok(html.includes('.focus-timer-stage .ring{width:min(280px,79.84375vw)'));assert.ok(html.includes('font-size:19.47cqi'));assert.ok(html.includes('.focus-controls button{min-height:48px;font-size:16px}'));
});

test('ordinary and poison tomatoes share custom SVG silhouette and render consistently across views',()=>{
 const a=app();a.run("state.tomatoHalfUnits=9;state.poisonTomatoes=1;state.timer.duration=45;state.timer.remaining=2700");
 const normal=a.run('tomatoIcon()'),poison=a.run('poisonIcon()');assert.match(normal,/resource-tomato tomato-icon/);assert.match(poison,/resource-poison poison-icon/);assert.match(normal,/#c87d69/);assert.match(poison,/#786b91/);assert.equal(normal.match(/<path d="([^"]+)"/)[1],poison.match(/<path d="([^"]+)"/)[1]);
 for(const v of [a.run('focusView()'),a.run('focusTomatoBalances()'),a.run("focusRecordMeta({minutes:45,tomatoHalfUnits:3,poisonEarned:1})")]){assert.match(v,/resource-tomato/);assert.doesNotMatch(v,/🍅/);}
 a.run('gardenShop()');assert.match(a.run("el('modal').innerHTML"),/resource-tomato/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/🍅/);
 a.run("focusEndPreview('distracted',45)");assert.match(a.run("el('focus-end-preview').innerHTML"),/resource-tomato/);assert.match(a.run("el('focus-end-preview').innerHTML"),/resource-poison/);
 for(const name of ['index.html','journey-garden.js','journal-layout.js','manual-focus.js'])assert.doesNotMatch(fs.readFileSync(require.resolve('../'+name),'utf8'),/🍅/);
});

test('home add menu and journey heading create journeys without duplicate manual focus or Apple reminders import',()=>{
 const a=app(),before=a.json('state');a.run('quickAddMenu()');let v=a.run("el('modal').innerHTML");
 assert.match(v,/新建任务/);assert.doesNotMatch(v,/补录专注|manualFocusForm/);assert.match(v,/onclick="energyEventForm\(\)">[\s\S]*?<span>记录能量<\/span>/);assert.match(v,/记录观察/);assert.match(v,/onclick="journeyForm\(\)">[\s\S]*?<span>新建旅程<\/span>/);assert.doesNotMatch(v,/苹果提醒事项|reminderView/);
 assert.match(a.run('journeyView()'),/class="ghost journey-add" onclick="journeyForm\(\)" aria-label="新建旅程"/);
 const empty=app();empty.run('state.journeys=[]');assert.match(empty.run('journeyView()'),/class="ghost journey-add" onclick="journeyForm\(\)" aria-label="新建旅程"/);assert.doesNotMatch(empty.run('journeyView()'),/data-journey-fold-all/);
 a.run('journeyForm()');assert.match(a.run("el('modal').innerHTML"),/新建旅程/);assert.match(a.run("el('modal').innerHTML"),/保存旅程/);
 assert.deepEqual(a.json('state'),before);
 const p=a.json('state.journeys[0]');a.run('journeyForm('+JSON.stringify(p.id)+')');assert.match(a.run("el('modal').innerHTML"),/旅程设置/);
 a.run('homeSources()');assert.match(a.run("el('modal').innerHTML"),/苹果提醒事项/);
});

test('ongoing agenda keeps accurate marker and reserves independent collision-free clock placement near both boundaries',()=>{
 const a=app();a.run("var b2=LifeCalendar.bounds(),s2=b2.start+14*3600000+20*60000,e2=s2+3*3600000");
 const late=a.run("agendaTimeRow({start:s2,end:e2,cat:0,html:'task'},b2,s2+140*60000)");assert.match(late,/agenda-current-slot/);assert.match(late,/--now-position:77\.777/);assert.match(late,/class="agenda-task-range"><span>计划<\/span> 14:20 – 17:20<\/span>/);assert.match(late,/<div class="agenda-now-in-slot" aria-label="当前时间 16:40"><i/);
 const near=a.run("agendaTimeRow({start:s2,end:s2+5*60000,cat:0,html:'task'},b2,s2+4*60000)");assert.match(near,/--slot-height:104px;--now-position:80%/);
 const early=a.run("agendaTimeRow({start:s2,end:s2+5*60000,cat:0,html:'task'},b2,s2+60000)");assert.match(early,/--slot-height:104px;--now-position:20%/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-current-slot \.agenda-times \.agenda-now-clock\{[^}]*top:var\(--now-position\)/);
});
test('reward resource card shows only coins without duplicating the global wallet',()=>{
 const a=app();a.run("state.coins=84;state.tomatoHalfUnits=7;state.poisonTomatoes=2;switchPage('reward')");const before=a.json('state');assert.equal(a.run("el('wallet').hidden"),false);assert.equal(a.run("el('wallet').innerHTML"),a.run("resourceIcon('coin')+' 84'"));
 for(const tab of ['shop','bag']){a.run('chooseRewardTab('+JSON.stringify(tab)+')');const r=a.run('rewardView()');assert.doesNotMatch(r,/资源仓库|reward-coin-panel/);assert.equal(a.run("el('wallet').innerHTML"),a.run("resourceIcon('coin')+' 84'"));assert.doesNotMatch(r,/tomato-count|poison-count|tomatoSpendForm|poisonPurifyForm|gardenShop/);}
 a.run("switchPage('focus')");assert.equal(a.run("el('wallet').hidden"),true);assert.equal(a.run("el('focus-tomato-wallet').hidden"),false);assert.deepEqual(a.json('state'),before);
});

test('current time stays aligned and secondary labels yield based on rendered pixel bounds and recover',()=>{
 const a=app();a.run("var rect=(top,bottom,left=0,right=43)=>({top,bottom,left,right});var label=(text,top,bottom)=>({textContent:text,style:{},getBoundingClientRect:()=>rect(top,bottom)});var startLabel=label('14:20',10,27),endLabel=label('17:20',101,114),nextLabel=label('18:00',145,160),nowTop=91,nowLabel={textContent:'16:40',style:{},getBoundingClientRect:()=>rect(nowTop,nowTop+16)};var labels=[startLabel,endLabel,nextLabel],timeline={querySelectorAll:s=>s.startsWith('.agenda-now-clock')?[nowLabel]:s==='.agenda-hour-tick'?labels:[]},root={querySelectorAll:()=>[timeline]};agendaAvoidNowLabels(root)");
 assert.deepEqual(a.json('labels.map(n=>n.style.visibility)'),['','hidden','']);
 a.run('nowTop=10;agendaAvoidNowLabels(root)');assert.deepEqual(a.json('labels.map(n=>n.style.visibility)'),['hidden','','']);
 a.run('nowTop=48;agendaAvoidNowLabels(root)');assert.deepEqual(a.json('labels.map(n=>n.style.visibility)'),['','','']);
 a.run("nowTop=140;agendaAvoidNowLabels(root)");assert.deepEqual(a.json('labels.map(n=>n.style.visibility)'),['','','hidden']);
 a.run("timeline.querySelectorAll=s=>s==='.agenda-hour-tick'?labels:[];agendaAvoidNowLabels(root)");assert.deepEqual(a.json('labels.map(n=>n.style.visibility)'),['','','']);
 assert.equal(a.run('agendaClockCollision(rect(10,20),rect(24,40))'),false);
 assert.equal(a.run('agendaClockCollision(rect(10,20),rect(23,40))'),true);
});
test('current minute wins at both task boundaries, including adjoining tasks, and labels restore afterward',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),at=(h,m)=>+new Date(b.day+'T'+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':00'),items=[{start:at(14,20),end:at(17,20),cat:0,html:'A'},{start:at(17,20),end:at(18,0),cat:1,html:'B'}]");
 for(const [h,m,t] of [[14,20,'14:20'],[17,20,'17:20'],[18,0,'18:00']]){const v=a.run('agendaTimelineRows(items,b,true,at('+h+','+m+')+20000)');assert.equal(v.split('>'+t+'<').length-1,1,t);assert.match(v,new RegExp('aria-label="当前时间 '+t+'"'));}
 const later=a.run('agendaTimelineRows(items,b,true,at(18,5))');assert.match(later,/14:20 – 17:20/);assert.match(later,/17:20 – 18:00/);assert.equal(later.split('>18:00<').length-1,1);
});

test('active agenda capsule fills with its element color in sync with the current-time line',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),s=b.start+9*3600000,e=s+100*60000,item={start:s,end:e,cat:1,html:'task'}");
 for(const n of [1,25,50,75,99]){const v=a.run('agendaTimeRow(item,b,s+'+n+'*60000)');assert.match(v,/agenda-current-slot/);assert.match(v,new RegExp('--now-position:'+n+'%'));assert.match(v,/data-element="1"/);}
 for(const t of ['s-1','e','e+1','null']){const v=a.run('agendaTimeRow(item,b,'+t+')');assert.doesNotMatch(v,/agenda-current-slot|--now-position/);}
 const done=a.run('agendaTimeRow({...item,completed:true},b,s+60000)');assert.match(done,/agenda-timed-completed agenda-current-slot/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-current-slot:not\(\.agenda-timed-completed\) \.agenda-rail:before\{[^}]*background-image:linear-gradient\(to bottom,color-mix\(in srgb,var\(--agenda-accent\) 47%,var\(--agenda-tint\)\) 0 var\(--now-position\),var\(--agenda-tint\) var\(--now-position\) 100%\)/);assert.match(css,/background-size:100% calc\(100% \+ 8px\);background-position:center/);
});

test('hourly agenda moves precise plan and actual ranges above task titles and deduplicates ticks',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),at=(h,m=0)=>+new Date(b.day+'T'+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':00'),title='<div class=\"agenda-title\"><span class=\"agenda-name-line\"><strong>阅读</strong></span></div>',items=[{start:at(14,20),end:at(17,20),kind:'plan',cat:1,html:title},{start:at(17,20),end:at(18),kind:'actual',completed:true,cat:1,html:title}]");
 const v=a.run('agendaTimelineRows(items,b,true,at(16,40))');assert.match(v,/计划<\/span> 14:20 – 17:20<\/span><span class="agenda-name-line">/);assert.match(v,/实际<\/span> 17:20 – 18:00<\/span><span class="agenda-name-line">/);
 const ticks=[...v.matchAll(/class="agenda-hour-tick"[^>]*>([^<]+)</g)].map(m=>m[1]);assert.ok(ticks.length<24&&ticks.length>=12);assert.ok(ticks.every(t=>/^\d{2}:00$/.test(t)));assert.equal(new Set(ticks).size,ticks.length);assert.ok(ticks.includes('15:00'));assert.ok(ticks.includes('16:00'));assert.ok(!ticks.includes('14:20'));assert.match(v,/agenda-now-clock[^>]*>16:40</);
 const exact=a.run('agendaTimelineRows(items,b,true,at(16))');assert.doesNotMatch(exact,/class="agenda-hour-tick"[^>]*>16:00</);assert.match(exact,/agenda-now-clock[^>]*>16:00</);
 const unknown=a.run('agendaTimeRow({start:at(10,25),end:null,kind:"plan",cat:1,html:title},b)');assert.match(unknown,/10:25 – 待定/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-hour-tick\{[^}]*top:var\(--hour-position\)/);assert.match(css,/\.agenda-task-range\{display:block/);
});

test('ongoing planned task displays remaining minutes instead of total duration without changing state',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),s=b.start+9*3600000,e=s+60*60000,item={start:s,end:e,kind:'plan',cat:1,html:'<div class=\"agenda-title\"><span class=\"agenda-name-line\"><strong>阅读</strong><span class=\"agenda-duration\">60 分钟</span></span></div>'}");const before=a.json('state');
 for(const [elapsed,remaining] of [[0,60],[17,43],[45,15],[59,1],[59.9,1]]){const v=a.run('agendaTimeRow(item,b,s+'+elapsed+'*60000)');assert.match(v,new RegExp('class="agenda-duration agenda-remaining" aria-label="计划剩余 '+remaining+' 分钟">剩余 '+remaining+' 分钟<'));assert.doesNotMatch(v,/class="agenda-duration">60 分钟/);assert.match(v,/agenda-task-range/);}
 for(const expr of ['agendaTimeRow(item,b,s-1)','agendaTimeRow(item,b,e)','agendaTimeRow(item,b,e+1)','agendaTimeRow(item,b)','agendaTimeRow({...item,completed:true},b,s+1200000)' ,'agendaTimeRow({...item,end:null},b,s+1200000)']){const v=a.run(expr);assert.doesNotMatch(v,/agenda-remaining/);assert.match(v,/class="agenda-duration">60 分钟/);}
 assert.doesNotMatch(a.run('agendaTimeRow({...item,kind:"actual"},b,s+1200000)'),/agenda-duration/);
 assert.deepEqual(a.json('state'),before);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-duration\.agenda-remaining\{color:var\(--agenda-remaining-color,var\(--agenda-accent\)\);font-weight:600\}/);
});

test('focus header opens tomato inventory with exchange actions and other pages retain their wallet',()=>{
 const a=app();a.run("state.coins=84;state.tomatoHalfUnits=7;state.poisonTomatoes=2;switchPage('focus')");const before=a.json('state');
 assert.equal(a.run("el('wallet').hidden"),true);assert.equal(a.run("el('focus-tomato-wallet').hidden"),false);
 const header=a.run("el('focus-tomato-wallet').innerHTML");assert.match(header,/resource-tomato/);assert.match(header,/<\/svg> 3\.5$/);assert.doesNotMatch(header,/resource-coin|resource-poison|🍅/);
 a.run('focusTomatoWallet()');const modal=a.run("el('modal').innerHTML");assert.match(modal,/番茄仓库/);assert.match(modal,/普通番茄/);assert.match(modal,/tomato-count">3\.5/);assert.match(modal,/毒番茄/);assert.match(modal,/poison-count">2/);for(const action of ['tomatoSpendForm','poisonPurifyForm','gardenShop'])assert.ok(modal.includes(action));assert.doesNotMatch(modal,/resource-coin-count/);assert.deepEqual(a.json('state'),before);
 a.run("closeModal();switchPage('tasks')");assert.equal(a.run("el('wallet').hidden"),true);assert.equal(a.run("el('focus-tomato-wallet').hidden"),true);assert.doesNotMatch(a.run('tasksView()'),/id="wallet"|id="focus-tomato-wallet"/);
 a.run("switchPage('reward')");assert.equal(a.run("el('wallet').hidden"),false);assert.equal(a.run("el('focus-tomato-wallet').hidden"),true);assert.deepEqual(a.json('state'),before);
 a.run("switchPage('focus');state.tomatoHalfUnits+=2;state.poisonTomatoes++;render()");assert.match(a.run("el('focus-tomato-wallet').innerHTML"),/<\/svg> 4\.5$/);a.run('focusTomatoWallet()');assert.match(a.run("el('modal').innerHTML"),/poison-count">3/);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(html,/id="focus-tomato-wallet" type="button" onclick="focusTomatoWallet\(\)"/);
});

test('tomato exchange actions respect balances and preserve reward coins system',()=>{
 const a=app();a.run("state.coins=84;state.tomatoHalfUnits=7;state.poisonTomatoes=2;switchPage('focus');focusTomatoWallet()");
 const v=a.run("el('modal').innerHTML");assert.match(v,/食用/);assert.match(v,/兑换金币/);assert.match(v,/种子商店/);assert.match(v,/净化毒番茄/);
 assert.equal(a.run("tomatoSpend('sell',1)"),true);assert.equal(a.run('state.coins'),89);assert.equal(a.run('tomatoCount()'),2.5);assert.equal(a.run('poisonPurify(1)'),true);assert.equal(a.run('tomatoCount()'),.5);assert.equal(a.run('state.poisonTomatoes'),1);
 a.run('render();focusTomatoWallet()');assert.match(a.run("el('modal').innerHTML"),/tomato-count">0\.5/);assert.match(a.run('tomatoActions()'),/class="tomato-purify"[^>]*disabled/);assert.match(a.run("el('focus-tomato-wallet').innerHTML"),/<\/svg> 0\.5$/);
 a.run("closeModal();switchPage('reward')");assert.equal(a.run("el('wallet').innerHTML"),a.run("resourceIcon('coin')+' 89'"));assert.doesNotMatch(a.run('rewardView()'),/tomatoSpendForm|poisonPurifyForm|gardenShop/);
});

test('backfill accepts actual times outside the source gap, warns about plans, and confirms actual overlaps',()=>{
 const a=app();a.run("var realNow=Date.now;Date.now=()=>+new Date(date()+'T17:47:00');var day=date(),at=t=>+new Date(day+'T'+t+':00'),s=at('17:20'),e=at('17:47');state.tasks=[{id:'plan',...quickTaskDraft('工作',180),done:'',planDay:day,planTime:'14:20',planInbox:false}]");
 try{const before=a.json('[state.coins,state.xp,state.completions,state.log.length]');
 const c=a.json("agendaBackfillConflicts(day,{start:at('17:17'),end:at('17:35')})");assert.equal(c.planned[0].minutes,3);assert.equal(c.actual.length,0);
 assert.equal(a.run("backfillAgendaTask(day,s,e,'','通勤',18,'17:17',false)"),true);assert.equal(a.run("clockLabel(state.tasks[1].actualDraft.start)"),'17:17');assert.equal(a.run("clockLabel(state.tasks[1].actualDraft.end)"),'17:35');assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log.length]'),before);
 a.run("var originalConfirm=confirm;confirm=()=>false");assert.equal(a.run("backfillAgendaTask(day,s,e,'','重叠',5,'17:30',false)"),false);assert.equal(a.run('state.tasks.length'),2);
 a.run("confirm=()=>true");assert.equal(a.run("backfillAgendaTask(day,s,e,'','重叠',5,'17:30',false)"),true);assert.equal(a.run('state.tasks.length'),3);assert.equal(a.run("backfillAgendaTask(day,s,e,'','未来',18,'17:40')"),false);assert.equal(a.run("backfillAgendaTask(day,s,e,'','零',0,'17:20')"),false);assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log.length]'),before);
 }finally{a.run('Date.now=realNow')}
});
test('backfill form calculates duration from start and end and preserves completed duration',()=>{
 const a=app();a.run("var realNow=Date.now;Date.now=()=>+new Date(date()+'T17:47:00');var day=date(),at=t=>+new Date(day+'T'+t+':00');state.tasks=[];var f={dataset:{day},elements:{mode:{value:'new'},start:{value:'17:17'},end:{value:'17:35'}},querySelector:()=>({})}");
 try{assert.deepEqual(a.json('agendaBackfillRead(f,false)'),{minutes:18,time:'17:17'});a.run("f.elements.end.value='17:50'");assert.equal(a.run('agendaBackfillRead(f,false)'),null);a.run("f.elements.end.value='17:10'");assert.equal(a.run('agendaBackfillRead(f,false)'),null);
 a.run("state.tasks.push({id:'done',...quickTaskDraft('已完成',20),done:'',planDay:day});complete('done',{minutes:25,energy:-2});f.elements.mode.value='existing';f.elements.task={value:'done'};f.elements.start.value='16:30'");assert.deepEqual(a.json('agendaBackfillRead(f,false)'),{minutes:25,time:'16:30'});assert.equal(a.run('f.elements.end.value'),'16:55');
 }finally{a.run('Date.now=realNow')}
});

test('element attribute progress shares report palette and retains independent 100 XP levels',()=>{
 const a=app();a.run("state.attr=[147,37,0,85,200,19,99]");const before=a.json('state');
 const palette=a.json('reflectColors');assert.deepEqual(palette,['#b49a60','#78916e','#6f9bab','#bd826c','#a38b70','#51485f','#72998f']);
 const v=a.run('profileView()');assert.doesNotMatch(v,/每 100 XP 升一级 · 各元素独立积累/);assert.match(v,/七元素属性/);assert.match(v,/修改名称/);
 const bars=[...v.matchAll(/<div class="attr" data-element="(\d+)"[^>]*><div class="flex between"><strong>[^<]*<\/strong><small>Lv\. (\d+) · (\d+) XP<\/small><\/div><div class="bar"><span style="width:(\d+)%"/g)].map(m=>[+m[1],+m[2],+m[3],+m[4]]);
 assert.deepEqual(bars,[147,37,0,85,200,19,99].map((xp,i)=>[i,Math.floor(xp/100)+1,xp,xp%100]));assert.deepEqual(a.json('state'),before);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(html,/\.attr \.bar\{background:var\(--line\)\}/);
});

test('backfill completes by default using actual duration and one ordinary settlement; optional draft stays pending',()=>{
 const a=app();a.run("var realNow=Date.now;Date.now=()=>+new Date(date()+'T17:47:00');var day=date(),at=t=>+new Date(day+'T'+t+':00'),s=at('17:20'),e=at('17:47');state.tasks=[]");
 try{const before=a.json('[state.coins,state.xp,state.completions,state.log.length]');
 a.run('openAgendaBackfill(day,s,e)');assert.match(a.run("el('modal').innerHTML"),/name="completeNow" checked/);
 assert.equal(a.run("backfillAgendaTask(day,s,e,'','通勤',18,'17:17')"),true);assert.equal(a.run('state.tasks[0].done'),a.run('day'));assert.equal(a.run('state.log[0].minutes'),18);assert.equal(a.run('state.log[0].actualPlacement.kind'),'backfill');assert.equal(a.run('clockLabel(state.log[0].actualPlacement.start)'),'17:17');assert.equal(a.run('clockLabel(state.log[0].actualPlacement.end)'),'17:35');assert.equal(a.run('state.log[0].calibrate'),false);assert.equal(a.run('state.log[0].energy'),a.run('completionEstimate(state.tasks[0],18)'));assert.equal(a.run('state.completions'),before[2]+1);assert.equal(a.run('state.coins'),before[0]+a.run('state.log[0].coins'));assert.equal(a.run('state.xp'),before[1]+a.run('state.log[0].xp'));assert.match(a.run('agendaTimeRow(agendaTaskItem(state.tasks[0],day),LifeCalendar.bounds())'),/agenda-timed-completed/);
 const settled=a.json('[state.coins,state.xp,state.completions,state.log.length]');a.run('complete(state.tasks[0].id,{minutes:18})');assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log.length]'),settled);
 assert.equal(a.run("backfillAgendaTask(day,s,e,'','阅读',5,'17:40',false)"),true);assert.equal(a.run('state.tasks[1].done'),'');assert.equal(a.run('state.tasks[1].actualDraft.minutes'),5);assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log.length]'),settled);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-marker\.overlap\{min-height:18px;margin:0 0 2px\}/);
 }finally{a.run('Date.now=realNow')}
});

test('timeline time captions appear once, original plan appears only when different, pending backfill remains operable',()=>{
 const a=app();a.run("var oldNow=Date.now;Date.now=()=>+new Date(date()+'T18:00:00');var day=date(),at=t=>+new Date(day+'T'+t+':00');state.tasks=[{id:'same',...quickTaskDraft('文1',180),done:'',planDay:day,planTime:'14:20',planInbox:false},{id:'changed',...quickTaskDraft('阅读',30),done:'',planDay:day,planTime:'09:00',planInbox:false}]");
 try{
 a.run("complete('same',{minutes:180,actualPlacement:{start:at('14:20'),end:at('17:20'),kind:'actual'}});complete('changed',{minutes:30,actualPlacement:{start:at('09:10'),end:at('09:40'),kind:'actual'}});backfillAgendaTask(day,at('17:20'),at('18:00'),'','通勤',18,'17:17',false)");
 const row=i=>a.run('agendaTimeRow(agendaTaskItem(state.tasks['+i+'],day),LifeCalendar.bounds())');
 const same=row(0);assert.match(same,/实际<\/span> 14:20 – 17:20/);assert.equal((same.match(/<span>实际<\/span>/g)||[]).length,1);assert.doesNotMatch(same,/原计划/);
 const changed=row(1);assert.doesNotMatch(changed,/原计划|09:00 – 09:30/);assert.match(changed,/实际<\/span> 09:10 – 09:40/);
 const pending=row(2);assert.match(pending,/补录<\/span> 17:17 – 17:35/);assert.doesNotMatch(pending,/补录待确认|agenda-timed-completed/);assert.match(pending,/taskCompletionForm/);
 const historySame=a.run("historyTaskContent(state.log.find(l=>l.taskId==='same'),true)");assert.doesNotMatch(historySame,/实际时间|原计划/);const historyChanged=a.run("historyTaskContent(state.log.find(l=>l.taskId==='changed'),true)");assert.doesNotMatch(historyChanged,/原计划|09:00 – 09:30/);assert.doesNotMatch(historyChanged,/实际时间/);
 const before=a.json('state');row(0);row(1);row(2);a.run('historyTimeline(day)');assert.deepEqual(a.json('state'),before);
 }finally{a.run('Date.now=oldNow')}
});

test('timeline duration matches title typography at normal and narrow widths and active duration shares element report palette',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),s=b.start+9*3600000,e=s+60*60000,item={start:s,end:e,kind:'plan',cat:1,html:'<span class=\"agenda-name-line\"><strong>阅读</strong><span class=\"agenda-duration\">60 分钟</span></span>'}");const before=a.json('state'),palette=a.json('reflectColors');
 for(let cat=0;cat<7;cat++){const v=a.run('agendaTimeRow({...item,cat:'+cat+'},b,s+60000)');assert.ok(v.includes('--agenda-remaining-color:'+palette[cat]));assert.match(v,/剩余 59 分钟/);}
 for(const expr of ['agendaTimeRow(item,b,e)','agendaTimeRow({...item,completed:true},b,s+60000)','agendaTimeRow(item,b,s-1)'])assert.doesNotMatch(a.run(expr),/--agenda-remaining-color|agenda-remaining"/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-timed-row \.agenda-title strong,\.agenda-timed-row \.agenda-duration\{font-size:16px;line-height:1\.45\}/);assert.match(css,/\.agenda-timed-row \.agenda-title strong,\.agenda-timed-row \.agenda-duration\{font-size:14px\}/);assert.match(css,/\.agenda-duration\{[^}]*color:var\(--muted\)/);assert.deepEqual(a.json('state'),before);
});

test('flexible recurring tasks are eligible on their own dates and gap scheduling changes only one occurrence',()=>{
 const a=app();a.run("var day=addPlanDays(date(),2),next=addPlanDays(day,1),s=+new Date(day+'T09:00:00'),e=+new Date(day+'T10:00:00');state.tasks=[{id:'daily',...quickTaskDraft('散步',20,'daily'),done:date()},{id:'weekly',...quickTaskDraft('阅读',20,'weekly'),weekdays:[localWeekday(day)],done:''},{id:'monthly',...quickTaskDraft('月度',20,'monthly'),monthDay:Number(day.slice(-2)),done:''},{id:'interval',...quickTaskDraft('间隔',20,'interval'),intervalDays:3,intervalStart:day,done:''},{id:'wrongday',...quickTaskDraft('其他日',20,'weekly'),weekdays:[localWeekday(next)],done:''},{id:'fixed',...quickTaskDraft('固定时间',20,'daily'),planTime:'11:00',done:''}]");
 assert.deepEqual(a.json('agendaGapTasks(day).map(t=>t.id)'),['daily','weekly','monthly','interval']);assert.ok(!a.json('agendaGapTasks(date()).map(t=>t.id)').includes('daily'));
 a.run('openAgendaGap(day,s,e)');assert.match(a.run("el('modal').innerHTML"),/>散步<\/option>/);
 assert.equal(a.run("applyAgendaGapTask('daily',day,s,e,'09:10')"),true);assert.equal(a.run("clockLabel(localPlanStart(state.tasks[0],day))"),'09:10');assert.equal(a.run('localPlanStart(state.tasks[0],next)'),null);assert.equal(a.run('state.tasks[0].planTime'),undefined);assert.equal(a.run('state.tasks[0].repeat'),'daily');assert.equal(a.run('state.tasks[0].done'),a.run('date()'));assert.equal(a.run('agendaDayData(day).timed[0].start'),a.run("s+10*60000"));assert.ok(!a.json('agendaGapTasks(day).map(t=>t.id)').includes('daily'));assert.equal(a.run('valid(state)'),true);
 const b=app(a.json('state'));assert.equal(b.run("clockLabel(localPlanStart(state.tasks[0],addPlanDays(date(),2)))"),'09:10');assert.equal(b.run("localPlanStart(state.tasks[0],addPlanDays(date(),3))"),null);
 a.run("setPlanningDay(day)");assert.match(a.run("planningFields(state.tasks[0],'edit')"),/调整本次安排/);a.run("openOccurrenceScheduling('daily',day)");assert.match(a.run("el('modal').innerHTML"),/09:10/);a.run("el('occurrence-schedule').onsubmit({preventDefault(){},target:{elements:{start:{value:''}}}})");assert.equal(a.run('localPlanStart(state.tasks[0],day)'),null);
});

test('gap task picker only shows names and computes read-only duration and end from selected task and start',()=>{
 const a=app();a.run("var day=addPlanDays(date(),1),at=t=>+new Date(day+'T'+t+':00'),s=at('18:45'),e=LifeCalendar.bounds(new Date(day+'T12:00:00')).end;state.tasks=[{id:'daily',...quickTaskDraft('快乐小事',2,'daily'),done:''},{id:'unknown',...quickTaskDraft('阅读',null),planInbox:true,done:''},{id:'long',...quickTaskDraft('长任务',600),planInbox:true,done:''}]");
 a.run('openAgendaGap(day,s,e)');const v=a.run("el('modal').innerHTML");assert.match(v,/>快乐小事<\/option>/);assert.match(v,/>阅读<\/option>/);assert.match(v,/value="long" disabled>长任务<\/option>/);assert.doesNotMatch(v,/快乐小事 ·|阅读 ·/);assert.match(v,/data-gap-duration/);assert.match(v,/<output class="gap-end-value" data-gap-end/);assert.match(v,/data-gap-submit disabled/);
 const preview=(id,time)=>a.json('agendaGapPreview(day,s,e,'+JSON.stringify(id)+','+JSON.stringify(time)+')');
 assert.deepEqual(preview('daily','18:45'),{duration:'2m',end:'18:47',valid:true,message:''});
 assert.deepEqual(preview('daily','23:58'),{duration:'2m',end:'24:00',valid:true,message:''});
 assert.equal(preview('daily','23:59').valid,false);assert.equal(preview('daily','18:44').valid,false);
 assert.deepEqual(preview('unknown','18:45'),{duration:'待定',end:'待定',valid:true,message:''});
 assert.equal(preview('','18:45').valid,false);assert.equal(preview('long','18:45').valid,false);
 const before=a.json('state');a.run("var fields={},f={dataset:{day,start:String(s),end:String(e)},elements:{task:{value:'daily'},start:{value:'20:00'}},querySelector:k=>fields[k]||(fields[k]={})};refreshAgendaGapPreview(f)");assert.equal(a.run("fields['[data-gap-end]'].textContent"),'20:02');assert.equal(a.run("fields['[data-gap-submit]'].disabled"),false);assert.deepEqual(a.json('state'),before);
});

test('agenda focus label totals saved linked sessions by task and date without extra rows or settlement',()=>{
 const a=app();a.run("var day=date(),old=addPlanDays(day,-1),next=addPlanDays(day,1);state.tasks=[{id:'read',...quickTaskDraft('阅读',60,'daily'),planTime:'09:00',done:''},{id:'other',...quickTaskDraft('整理',30,'daily'),done:''}];state.log=[{id:'f1',type:'focus',taskId:'read',date:day,minutes:25},{id:'f2',type:'focus',taskId:'read',date:day,minutes:20,source:'manual'},{id:'f3',type:'focus',taskId:'read',date:old,minutes:15},{id:'f4',type:'focus',taskId:'',date:day,minutes:30},{id:'f5',type:'focus',taskId:'other',date:day,minutes:0},{id:'task1',type:'task',taskId:'read',date:old,minutes:60,text:'阅读',cat:1,energy:-2}]");
 const before=a.json('state');
 const row=a.run("agendaTaskContent(state.tasks[0],{rail:true})");assert.match(row,/class="agenda-focus-shortcut agenda-focus-label".*专注 45\/60 分钟/);assert.equal((row.match(/agenda-focus-label/g)||[]).length,1);
 assert.doesNotMatch(a.run("agendaTaskContent(state.tasks[1],{flex:true})"),/agenda-focus-label/);
 assert.doesNotMatch(a.run("agendaTaskItem(state.tasks[0],next,true).html"),/agenda-focus-label/);
 assert.match(a.run("historyTaskContent(state.log.find(l=>l.id==='task1'),true)"),/专注 15 分钟/);
 assert.match(a.run("historyTimeline(old)"),/专注 15 分钟/);assert.equal(a.run("agendaDayData(day).timed.length"),1);
 a.run("state.tasks[0].done=day");assert.match(a.run("agendaTaskContent(state.tasks[0])"),/专注 45 分钟/);a.run("state.tasks[0].done=''");assert.deepEqual(a.json('state'),before);
 a.run("state.tasks=state.tasks.filter(t=>t.id!=='read')");assert.match(a.run("historyTimeline(old)"),/专注 15 分钟/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-meta \.agenda-focus-label\{[^}]*background:var\(--agenda-tint,#e5eddf\);color:var\(--agenda-accent,#527449\)/);
});

 test('focus task choices follow today agenda and exclude completed or unscheduled tasks',()=>{const a=app();a.run("state.tasks=[{id:'today',name:'今日',repeat:'once',planDay:date(),planInbox:false,done:'',cat:1},{id:'inbox',name:'待办池',repeat:'once',planInbox:true,done:'',cat:1},{id:'future',name:'明天',repeat:'once',planDay:addPlanDays(date(),1),done:'',cat:1},{id:'finished',name:'完成',repeat:'once',planDay:date(),done:date(),cat:1},{id:'daily',name:'每日',repeat:'daily',done:'',cat:1},{id:'doneDaily',name:'完成重复',repeat:'daily',done:date(),cat:1}]");assert.deepEqual(a.json('state.tasks.filter(eligibleFocusTask).map(t=>t.id)'),['today','daily']);assert.equal(a.run("focusSettingTarget('task:inbox')===undefined"),true);a.run("state.timer.task='finished';normalizeIdleFocusTask()");assert.equal(a.run('state.timer.task'),'');a.run("state.timer.task='finished';state.timer.sessionStartedAt=Date.now();state.timer.remaining=600;normalizeIdleFocusTask()");assert.equal(a.run('state.timer.task'),'finished')});
 test('global focus status follows running, paused, focus page and idle timer',()=>{const a=app();a.run("page='tasks';state.timer.task='';state.timer.duration=25;state.timer.remaining=1500;state.timer.end=null;state.timer.sessionStartedAt=null;renderGlobalFocus()");assert.equal(a.run("el('global-focus').hidden"),true);a.run("state.timer.sessionStartedAt=Date.now();state.timer.end=Date.now()+600000;renderGlobalFocus()");assert.equal(a.run("el('global-focus').hidden"),false);assert.equal(a.run("el('global-focus-status').textContent"),'专注中');assert.match(a.run("el('global-focus-clock').textContent"),/^10:00$|^09:59$/);a.run("state.timer.end=null;state.timer.remaining=600;renderGlobalFocus()");assert.equal(a.run("el('global-focus-status').textContent"),'已暂停');a.run("page='focus';renderGlobalFocus()");assert.equal(a.run("el('global-focus').hidden"),true);a.run("page='journey';state.timer.sessionStartedAt=null;state.timer.remaining=1500;renderGlobalFocus()");assert.equal(a.run("el('global-focus').hidden"),true)});

 test('now indicator retains the left micro pointer for ongoing tasks and hides the gap dot',()=>{const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.doesNotMatch(css,/\.agenda-marker\.now:after\{/);assert.doesNotMatch(css,/\.agenda-marker\.now \.agenda-marker-(rail|label):after\{/);assert.match(css,/\.agenda-marker\.journey-wake \.agenda-marker-rail i,\.agenda-marker\.journey-sleep \.agenda-marker-rail i,\.agenda-marker\.now \.agenda-marker-rail i\{border-radius:50%;box-shadow:none;z-index:1\}/);assert.match(css,/\.agenda-marker\.journey-wake \.agenda-marker-rail i,\.agenda-marker\.journey-sleep \.agenda-marker-rail i\{width:8px;height:8px\}/);assert.match(css,/\.agenda-marker\.now \.agenda-marker-rail i\{visibility:hidden\}/);assert.match(css,/\.agenda-now-in-slot\{position:absolute;top:var\(--now-position\);left:calc\(var\(--agenda-time-width\) \+ var\(--agenda-gap\)\);width:0;height:0;border:0;pointer-events:none;z-index:3\}/);assert.match(css,/\.agenda-now-in-slot i\{[^}]*width:5px;height:7px;[^}]*clip-path:polygon\(0 0,100% 50%,0 100%\);transform:translate\(-60%,-50%\);box-shadow:none/);assert.match(css,/\.agenda-current-slot \.agenda-content\{position:relative;z-index:4\}/)});

 test('now marker has no horizontal stroke and retains the red clock color',()=>{const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/--agenda-now-color:#a52837/);assert.doesNotMatch(css,/\.agenda-now-in-slot\{[^}]*border-top:/);assert.doesNotMatch(css,/\.agenda-marker\.now:after\{/);assert.match(css,/\.agenda-current-slot \.agenda-times \.agenda-now-clock\{[^}]*color:var\(--agenda-now-color\)/)});

 test('journey editor groups fields, keeps date inputs native and weekday values intact',()=>{const a=app();a.run('journeyForm()');const html=a.run("el('modal').innerHTML");assert.match(html,/journey-target-area/);assert.match(html,/journey-preferences/);assert.match(html,/data-journey-date-mode="complete"/);assert.match(html,/class="journey-date-control"/);assert.match(html,/type="date" name="start"[^>]* required/);assert.match(html,/type="date" name="target"/);assert.equal((html.match(/name="weekday"/g)||[]).length,7);assert.match(html,/class="weekday-grid" role="group"/);assert.match(html,/name="level"/);const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/#jform \.fieldgrid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);assert.match(css,/#jform \.journey-date-control input\[type=date\]\{[^}]*width:100%!important[^}]*min-width:0!important/)});

 test('minimal garden card shows six growth stages and reveals species emoji only on completion',()=>{const a=app();a.run("var gp={...journeyDefault('例'),plant:'sunflower',total:8,baseline:6}");let html=a.run('gardenCard(gp)');assert.match(html,/garden-minimal/);assert.match(html,/生长 · 4\/6/);assert.match(html,/下一阶段：含苞/);assert.match(html,/aria-valuenow="4"/);assert.equal((html.match(/class="reached"/g)||[]).length,3);assert.equal((html.match(/class="current"/g)||[]).length,1);assert.doesNotMatch(html,/🌻|garden-illustration|尚无学习记录/);a.run("gp.plant='phoenix'");html=a.run('gardenCard(gp)');assert.match(html,/成形 · 4\/6/);assert.match(html,/下一阶段：蜕变/);assert.doesNotMatch(html,/garden-illustration/);a.run("gp.baseline=8;gp.plant='sunflower'");html=a.run('gardenCard(gp)');assert.match(html,/🌻/);assert.match(html,/盛放 · 6\/6/);assert.match(html,/最终形态已揭晓/);assert.match(html,/aria-valuenow="6"/)});

 test('global focus strip is compact and raises the home add button by its full occupied height',()=>{const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/#global-focus\{[^}]*margin:0 auto 4px;[^}]*height:44px;min-height:44px;max-height:44px/);assert.match(css,/#global-focus \.global-focus-copy\{[^}]*display:flex;align-items:center/);assert.match(css,/#global-focus \.global-focus-name\{[^}]*white-space:nowrap;text-overflow:ellipsis/);assert.match(css,/body\.global-focus-visible \.task-dock\{bottom:calc\(136px \+ env\(safe-area-inset-bottom\)\)/)});

 test('daily opening confirms wake before energy and allows deferral without mutating records',()=>{const a=app(),before=a.json('state');let html=a.run('tasksView()');assert.match(html,/开启今日旅程/);assert.match(html,/补填起床时间/);assert.doesNotMatch(html,/今天感觉怎么样/);a.run('deferDailyWake()');assert.match(a.run('tasksView()'),/今日旅程尚未开启/);assert.deepEqual(a.json('state'),before);assert.equal(a.run('wakeDailyJourney()'),true);assert.equal(a.run('dailyChosen()'),false);html=a.run('tasksView()');assert.match(html,/今天感觉怎么样/);assert.doesNotMatch(html,/开启今日旅程/);a.run('chooseDailyMode(1)');assert.equal(a.run('dailyChosen()'),true);assert.doesNotMatch(a.run('tasksView()'),/今天感觉怎么样|开启今日旅程/);const b=app(a.json('state'));assert.doesNotMatch(b.run('tasksView()'),/今天感觉怎么样|开启今日旅程/)});

 test('pending flexible and timed tasks hide EP; completion requires explicit feeling and completed task retains actual EP',()=>{const a=app();a.run("state.tasks=[{id:'actualep',...quickTaskDraft('备课',30),done:''}];state.log=[];var t=state.tasks[0]");for(const code of ['compactFlexibleRow(t)','agendaTaskContent(t)','taskCard(t)'])assert.doesNotMatch(a.run(code),/agenda-ep|EP 待估算|[-+]\d+ EP/);a.run("taskCompletionForm('actualep')");let html=a.run("el('modal').innerHTML");assert.match(html,/data-energy-choice="unselected"/);assert.match(html,/id="completion-ep">请选择/);assert.match(html,/id="completeReward" disabled/);a.run("complete('actualep',{minutes:30,energy:-1,calibrate:false})");assert.match(a.run('compactFlexibleRow(t)'),/-1 EP/);assert.match(a.run('taskCard(t)'),/-1 EP/)});

 test('actual energy chart excludes planned forecast points',()=>{const a=app();assert.doesNotMatch(a.run('energyCurve(energyToday())'),/stroke-dasharray="5 4"|实际与预计/);assert.match(a.run('energyCurve(energyToday())'),/实际能量曲线/)});

 test('flexible task scheduling displays three fields and immediately moves task into today timeline',()=>{const a=app();a.run("state.tasks=[{id:'flexschedule',...quickTaskDraft('阅读',30),done:'',planDay:date(),planTime:'',planInbox:false}];state.log=[];homeMode='list'");assert.equal(a.run('agendaDayData(date()).flex.length'),1);a.run("openTaskScheduling('flexschedule')");let html=a.run("el('modal').innerHTML");assert.match(html,/class="actual-time-grid gap-preview-grid"/);assert.match(html,/class="actual-duration-arrow"/);assert.match(html,/M2 5h59m-5-4 5 4-5 4/);assert.match(html,/name="start" type="time"/);assert.match(html,/name="minutes" type="number"[^>]*value="30"/);assert.match(html,/预计结束<\/span><output class="gap-end-value"/);assert.equal(a.run("scheduleFinishPreview(date(),'15:30',45).text"),'16:15');assert.equal(a.run("scheduleFinishPreview(date(),'23:30',60).text"),'次日 00:30');assert.equal(a.run("scheduleFinishPreview(date(),'15:30',null).text"),'不预设');assert.equal(a.run("saveTaskSchedule('flexschedule','15:30',45)"),true);assert.equal(a.run('homeMode'),'timeline');assert.equal(a.run('agendaDayData(date()).flex.length'),0);assert.equal(a.run('agendaDayData(date()).timed.length'),1);assert.equal(a.run('state.tasks[0].minutes'),45);assert.equal(a.run('agendaDayData(date()).timed[0].end-agendaDayData(date()).timed[0].start'),2700000)});

 test('task editor unifies duration and time range with one canonical minutes field and independent deadline',()=>{const a=app();let html=a.run("planningFields({repeat:'once',planDay:date(),planTime:'19:45',minutes:90},'edit')");assert.match(html,/data-plan-range-label/);assert.equal((html.match(/name="minutes"/g)||[]).length,1);assert.match(html,/data-plan-minutes/);assert.match(html,/actual-time-grid gap-preview-grid/);assert.match(html,/预计结束<\/span><output[^>]*>21:15/);assert.ok(html.indexOf('data-plan-range-panel')<html.indexOf('data-plan-end'));let flex=a.run("planningFields({repeat:'once',planDay:date(),minutes:30},'edit')");assert.match(flex,/data-plan-time-panel hidden/);assert.match(flex,/安排具体时间/);a.run("var pf={elements:{repeat:{value:'once'},planPlacement:{value:'dated',dataset:{}},planDay:{value:date()},planTime:{value:'19:45'},deadline:{value:'2099-01-01'},minutes:{value:'90'}}};clearPlanField(pf,'planTime')");assert.equal(a.run('readPlanning(pf,"once").planDay'),a.run('date()'));assert.equal(a.run('readPlanning(pf,"once").planTime'),'');assert.equal(a.run('readPlanning(pf,"once").deadline'),'2099-01-01');assert.equal(a.run('readTaskMinutes(pf)'),90)});

 test('planning shows only one duration editor at a time and preserves quick choices',()=>{const a=app();let timed=a.run("planningFields({repeat:'daily',planTime:'09:00',minutes:30},'edit')");assert.match(timed,/data-duration-standalone hidden/);assert.match(timed,/value="30" selected/);assert.match(timed,/data-plan-minutes/);let flex=a.run("planningFields({repeat:'daily',minutes:30},'edit')");assert.doesNotMatch(flex,/data-duration-standalone hidden/);assert.match(flex,/data-plan-time-panel hidden/);let inbox=a.run("planningFields({repeat:'once',planInbox:true,minutes:30},'quick')");assert.doesNotMatch(inbox,/data-duration-standalone hidden/);a.run("var durationToggleNodes={'[data-plan-time-panel]':{dataset:{expanded:'1'}},'[data-plan-time-toggle]':{},'[data-duration-standalone]':{},'[data-plan-minutes]':{value:''},'[data-plan-end]':{dataset:{}}};var durationRoot={querySelector:k=>durationToggleNodes[k]};var durationForm={elements:{minutes:{value:'30'},planTime:{value:''}}};refreshPlanTimeEditor(durationForm,durationRoot,true,'flex',date(),'')");assert.equal(a.run("durationToggleNodes['[data-duration-standalone]'].hidden"),true);assert.equal(a.run("durationToggleNodes['[data-plan-minutes]'].value"),'30');a.run("delete durationToggleNodes['[data-plan-time-panel]'].dataset.expanded;refreshPlanTimeEditor(durationForm,durationRoot,true,'flex',date(),'')");assert.equal(a.run("durationToggleNodes['[data-duration-standalone]'].hidden"),false);assert.equal(a.run('durationForm.elements.minutes.value'),'30')});

 test('unknown duration choice is explicitly not preset and remains null',()=>{const a=app();let html=a.run("durationFields({minutes:null},'edit')");assert.match(html,/value="unknown" selected/);assert.match(html,/value="smart"/);assert.match(html,/value="custom"/);assert.match(html,/data-duration-custom hidden/);assert.doesNotMatch(html,/待估算/);assert.equal(a.run("readTaskMinutes({elements:{minutes:{value:''}}})"),null);assert.equal(a.run("scheduleFinishPreview(date(),'09:00',null).text"),'不预设')});

 test('correction energy uses textual feelings and preserves historical EP unless explicitly changed',()=>{const a=app();a.run("var legacy={minutes:90,energy:-2};var exact={minutes:90,energy:-6}");let html=a.run('correctionEnergyFields(legacy)');assert.match(html,/select name="energyChoice"/);for(const label of ['能量持平','轻度消耗','中度消耗','重度消耗','轻度恢复','深度恢复'])assert.ok(html.includes(label));assert.doesNotMatch(html,/input name="energy"/);assert.match(html,/value="keep" selected>保留原记录/);assert.match(a.run('correctionEnergyFields(exact)'),/value="keep" selected>保留原记录<\/option>/);assert.equal((a.run("correctionEnergyFields({minutes:30,energy:0})").match(/能量持平/g)||[]).length,1);assert.equal((a.run('correctionEnergyFields(exact)').match(/中度消耗/g)||[]).length,1);assert.equal(a.run("correctionEnergyChoice(legacy,'keep',120)"),-2);assert.equal(a.run("correctionEnergyChoice(legacy,'-2',90)"),-4.5);assert.equal(a.run("correctionEnergyChoice(legacy,'1',90)"),3);assert.equal(a.run("correctionEnergyChoice(legacy,'0',90)"),0);assert.equal(a.run("correctionEnergyChoice(legacy,'bad',90)"),null)});

 test('energy feeling labels use four Chinese characters without changing EP rates',()=>{const a=app();assert.deepEqual(a.json("completionFeelings.map(([v,n])=>[v,n.split(' ').pop()])"),[[2,'深度恢复'],[1,'轻度恢复'],[0,'能量持平'],[-1,'轻度消耗'],[-2,'中度消耗'],[-3,'重度消耗']]);assert.equal(a.run('completionFeelingEnergy(-3,30)'),-5)});

 test('correction dropdown keeps original first followed by descending energy rates',()=>{const a=app();const html=a.run('correctionEnergyFields({minutes:30,energy:0})');assert.deepEqual([...html.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]),['keep','2','1','0','-1','-2','-3'])});

 test('ten character titles follow existing XP thresholds and show current title and collection',()=>{const a=app(),rows=[[1,"初行者"],[5,"探索者"],[10,"寻迹者"],[20,"修行者"],[30,"御境者"],[40,"守境者"],[50,"织境者"],[70,"造境者"],[90,"悟境者"],[100,"七境旅人"]];for(const [level,name] of rows){const xp=a.run('characterThreshold('+level+')');assert.equal(a.run('characterTitleProgress('+xp+').current[1]'),name);if(level>1)assert.notEqual(a.run('characterTitleProgress('+(xp-1)+').current[1]'),name)}a.run('state.xp=220');const before=a.json('state'),html=a.run('profileView()');assert.match(html,/初行者/);assert.doesNotMatch(html,/下一称号|称号解锁进度|title-next|还需 300 XP/);assert.match(html,/距下一级 140 XP/);assert.doesNotMatch(html,/累计 220 XP/);assert.match(html,/data-profile-fold="titles"/);assert.match(html,/1 \/ 10 已解锁/);assert.deepEqual(a.json('state'),before);assert.equal(a.run('characterTitleProgress(characterThreshold(100)).next'),null);assert.equal(a.run('characterTitleProgress(characterThreshold(1000)).current[1]'),'七境旅人')});
 test('earned XP triggers title promotion without changing reward values or replaying on profile render',()=>{const a=app();a.run('state.xp=519;gain(3,1,0)');assert.equal(a.run('state.xp'),520);assert.match(a.run('characterPromotionMarkup()'),/称号晋升/);assert.equal(a.run('characterPromotionMarkup()'),'');a.run('state.xp=219;gain(0,1,0)');assert.match(a.run('characterPromotionMarkup()'),/等级提升 · Lv. 3/);assert.equal(a.run('characterPromotionMarkup()'),'');});

test('stale tab cannot overwrite primary save and failed saves do not display success',()=>{const a=app();const original=a.storage.get('lifequest-v1');const other=JSON.parse(original);other.coins=900;a.storage.set('lifequest-v1',JSON.stringify(other));a.run("state.coins=50");assert.equal(a.run('save()'),false);assert.equal(JSON.parse(a.storage.get('lifequest-v1')).coins,900);assert.equal(JSON.parse(a.storage.get(a.run('storageRecoveryKey'))).coins,50);a.run("toast('任务完成！')");assert.doesNotMatch(a.run("el('toast').innerHTML"),/任务完成/);assert.equal(a.run("el('storage-warning').hidden"),false);const b=app();b.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');b.storage.set(k,v)};b.run('state.coins=10');assert.equal(b.run('save()'),false);b.run("toast('已保存')");assert.match(b.run("el('toast').innerHTML"),/尚未保存/);b.context.localStorage.setItem=(k,v)=>b.storage.set(k,v);assert.equal(b.run('save()'),true);assert.equal(JSON.parse(b.storage.get('lifequest-v1')).coins,10)});
test('actual EP order is chronological in both today and historical reports',()=>{const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00');state.rhythm.days[day]={initial:40,cap:40,adjust:0};state.log=[{type:'task',date:day,energy:-10,time:at('18:00'),actualPlacement:{start:at('08:00'),end:at('09:00')}},{type:'task',date:day,energy:6,time:at('12:00'),actualPlacement:{start:at('11:00'),end:at('12:00')}}]");assert.equal(a.run('energyToday().raw'),36);assert.equal(a.run('reflectEnergyDay(day).raw'),36)});
test('late timer settlement dates ledger to actual end even after midnight',()=>{const a=app();a.run("var yesterday=addPlanDays(date(),-1),end=+new Date(yesterday+'T23:30:00');state.timer.duration=30;state.timer.end=end;state.timer.remaining=1800;state.timer.sessionStartedAt=end-1800000;state.timer.task='';state.timer.journeyId=''");assert.equal(a.run('settleFocusSession(30,\'\',end)'),true);assert.equal(a.run('state.log[0].date'),a.run('yesterday'));assert.equal(a.run('state.log[0].time'),a.run('end'));assert.equal(a.run('state.log[0].sessionEndedAt'),a.run('end'));assert.equal(a.run('settleFocusSession(30,\'\',end)'),false)});
test('same-name new tasks and note-derived tasks use actual energy feedback',()=>{const a=app();a.run("state.tasks=[{id:'old',...quickTaskDraft('固定任务',30),energyMode:'manual',energy:-5,done:''}];state.log=[{id:'note',type:'focus',note:'固定任务',cat:0,date:date()}]");assert.equal(a.run("quickTaskDraft('固定任务',30).energyMode"),'auto');a.run("focusNoteTask('note')");assert.equal(a.run('state.tasks[1].energyMode'),'auto');assert.equal(a.run('state.tasks[0].energyMode'),'manual')});
test('prior-day pending backfill survives reload and settles once on original day',()=>{const a=app();a.run("var yesterday=addPlanDays(date(),-1),start=+new Date(yesterday+'T09:00:00');state.tasks=[{id:'pending',...quickTaskDraft('补录',null),planInbox:true,done:'',actualDraft:{day:yesterday,start,end:start+1800000,minutes:30,kind:'backfill'}}];state.log=[];save()");const b=app(a.json('state'));assert.match(b.run('tasksView()'),/待确认补录/);b.run("taskCompletionForm('pending')");assert.match(b.run("el('modal').innerHTML"),/补录 /);assert.equal(b.run("complete('pending',{minutes:30,energy:-2})"),true);assert.equal(b.run('state.log[0].date'),a.run('yesterday'));assert.equal(b.run('state.log[0].actualPlacement.kind'),'backfill');assert.equal(b.run("complete('pending',{minutes:30,energy:-2})"),undefined);assert.equal(b.run('state.log.length'),1)});
test('repeat time and duration overrides affect only one day and survive reload',()=>{const a=app();a.run("state.tasks=[{id:'repeat',...quickTaskDraft('阅读',30,'daily'),done:'',planTime:'08:00'}];var tomorrow=addPlanDays(date(),1)");assert.equal(a.run("saveTaskSchedule('repeat','10:00',45)"),true);assert.equal(a.run('state.tasks[0].minutes'),30);assert.equal(a.run('state.tasks[0].planTime'),'08:00');assert.equal(a.run('plannedMinutes(state.tasks[0])'),45);assert.equal(a.run('plannedMinutes(state.tasks[0],tomorrow)'),30);assert.equal(a.run('displayedPlacement(state.tasks[0]).end-displayedPlacement(state.tasks[0]).start'),2700000);const b=app(a.json('state'));assert.equal(b.run('plannedMinutes(state.tasks[0])'),45);assert.equal(b.run('planSnapshot(state.tasks[0]).minutes'),45)});
test('late deadline confirmation is shared by scheduling and adding to today',()=>{const a=app();a.run("state.tasks=[{id:'late',...quickTaskDraft('逾期任务',30),done:'',planDay:date(),deadline:addPlanDays(date(),-1)}]");let prompts=0;a.context.confirm=()=>{prompts++;return false};assert.equal(a.run("saveTaskSchedule('late','10:00',30)"),false);assert.equal(a.run("addTaskToday('late')"),false);assert.equal(prompts,2);assert.equal(a.run('state.tasks[0].planTime'),undefined)});

test('late journey focus retains the original activity day and EP rather than changing today',()=>{const a=app();a.run("var yesterday=addPlanDays(date(),-1),end=+new Date(yesterday+'T23:30:00');state.rhythm.days[yesterday]={initial:40,cap:40,adjust:0};state.journeys[0].total=10;state.journeys[0].level=-2;state.timer.journeyId=state.journeys[0].id;state.timer.duration=30;state.timer.remaining=0;state.timer.end=end;state.timer.sessionStartedAt=end-1800000");a.run("tick();tick();settleFocusSession(30,'',end)");assert.equal(a.run('state.log[0].date'),a.run('yesterday'));assert.equal(a.run('state.journeys[0].records[0].day'),a.run('yesterday'));assert.equal(a.run('reflectEnergyDay(yesterday).raw'),37);assert.equal(a.run('energyToday().raw'),40);assert.equal(a.run('state.journeys[0].records.length'),1)});
test('actual failed completion stays recoverable without a false success toast',()=>{const a=app();a.run("state.tasks=[{id:'work',...quickTaskDraft('备课',30),done:''}];save()");const before=a.storage.get('lifequest-v1');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};a.run("complete('work',{minutes:30,energy:-2})");assert.equal(a.storage.get('lifequest-v1'),before);assert.match(a.run("el('toast').innerHTML"),/尚未保存/);assert.doesNotMatch(a.run("el('toast').innerHTML"),/任务完成/);assert.equal(JSON.parse(a.storage.get(a.run('storageRecoveryKey'))).log[0].taskId,'work');assert.equal(a.run("done(state.tasks[0])"),false);assert.equal(a.run("state.log.filter(l=>l.taskId==='work').length"),0);a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("complete('work',{minutes:30,energy:-2})"),true);assert.equal(JSON.parse(a.storage.get('lifequest-v1')).log.filter(l=>l.taskId==='work').length,1)});
test('prior-day pending task does not appear as a new planned activity today or tomorrow',()=>{const a=app();a.run("var yesterday=addPlanDays(date(),-1),start=+new Date(yesterday+'T09:00:00');state.tasks=[{id:'past',...quickTaskDraft('补录',30),done:'',actualDraft:{day:yesterday,start,end:start+1800000,minutes:30,kind:'backfill'}}]");assert.equal(a.run('taskToday(state.tasks[0])'),false);assert.equal(a.run("saveTaskSchedule('past','10:00',30)"),false);assert.match(a.run('pastPendingSection(yesterday)'),/待确认补录/);assert.equal(a.run('futureTasks(addPlanDays(date(),1)).length'),0)});
test('implicit today plan uses the same deadline check as explicit date',()=>{const a=app();a.context.confirm=()=>false;a.run("var f={elements:{planPlacement:{value:'flex'},planDay:{value:''},deadline:{value:addPlanDays(date(),-1)},planTime:{value:''}}}");assert.equal(a.run("readPlanning(f,'once')"),null);a.run("f.elements.planPlacement.value='inbox'");assert.equal(a.run("readPlanning(f,'once').planInbox"),true)});

 test('deadline reminder uses the compact row with schedule and completion actions',()=>{const a=app();a.run("state.tasks=[{id:'due',...quickTaskDraft('小班半月测',30),done:'',deadline:addPlanDays(date(),1),planInbox:true}];state.cats[0]='🪙 金';state.tasks[0].cat=0");const v=a.run('deadlinePanel()');assert.match(v,/class="agenda-fold-title">截止提醒<\/span>/);assert.match(v,/class="agenda-fold-count">1 项<\/span>/);assert.match(v,/class="agenda-flex-row compact-flexible deadline-row"/);assert.match(v,/小班半月测/);assert.match(v,/明天截止/);assert.match(v,/🪙/);assert.match(v,/openTaskScheduling\('due',true\)/);assert.match(v,/class="agenda-check"/);assert.match(v,/taskCompletionForm\('due'\)/)});


 test('deadline and flexible task rows share schedule and completion controls',()=>{const a=app();a.run("state.tasks=[{id:'due',...quickTaskDraft('备课',30),cat:0,done:'',planDay:date(),deadline:addPlanDays(date(),1)}]");const v=a.run('deadlinePanel()');assert.match(v,/class="agenda-flex-row compact-flexible deadline-row" data-element="0"/);assert.match(v,/class="agenda-schedule"/);assert.match(v,/agenda-check/);const row=a.run('compactFlexibleRow(state.tasks[0])');assert.match(row,/class="agenda-schedule"/);assert.match(row,/M17\.5 13\.5v8M13\.5 17\.5h8/);assert.match(v,/M17\.5 13\.5v8M13\.5 17\.5h8/);assert.match(row,/class="agenda-check"/);assert.match(a.run('taskCard(state.tasks[0],true)'),/M17\.5 13\.5v8M13\.5 17\.5h8/);});


 test('schedule calendar has a 26px canvas and full contrast while maintaining 44px touch target',()=>{const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(html,/\.compact-flexible \.agenda-schedule svg,\.task-schedule svg\{width:26px;height:26px;opacity:1;flex:none\}/);assert.match(html,/\.compact-flexible \.agenda-check,\.compact-flexible \.agenda-schedule\{width:44px;height:44px;min-height:44px\}/);});

 test('calendar-plus is only used for scheduling, not logged focus time',()=>{const a=app();assert.match(a.run('scheduleCalendarIcon()'),/M16 2v4M8 2v4M3 10h18/);assert.match(a.run('timelineClockIcon()'),/<circle/);assert.doesNotMatch(a.run('timelineClockIcon()'),/<rect/)});

 test('schedule calendar-plus keeps focus duration clock distinct',()=>{const a=app(),svg=a.run('scheduleCalendarIcon()');assert.doesNotMatch(svg,/<circle/);assert.match(svg,/M17\.5 13\.5v8M13\.5 17\.5h8/);assert.match(a.run('timelineClockIcon()'),/M12 7.5V12H16/);});


test('period review compares equal elapsed calendar days and avoids short-month overflow',()=>{
 const a=app();assert.deepEqual(a.json("reviewPrevious(reviewPeriod('week','2026-12-10'),'week')"),{from:'2026-11-30',to:'2026-12-03'});
 assert.deepEqual(a.json("reviewPrevious(reviewPeriod('month','2026-03-31'),'month')"),{from:'2026-02-01',to:'2026-02-28'});
 assert.deepEqual(a.json("reviewPrevious(reviewPeriod('lastmonth','2026-01-10'),'lastmonth')"),{from:'2025-11-01',to:'2025-11-30'});
});
test('energy atlas includes explicit zero, excludes absent EP and rewards, normalizes only timed samples',()=>{
 const a=app();a.run("state.log=[{type:'task',date:'2026-12-09',text:'阅读',cat:1,energy:4,minutes:60},{type:'task',date:'2026-12-08',text:'阅读',cat:1,energy:0,minutes:30},{type:'task',date:'2026-12-07',text:'阅读',cat:1,energy:-2,minutes:0},{type:'task',date:'2026-12-07',text:'阅读',cat:1,minutes:30},{type:'behavior_week',date:'2026-12-07',text:'阅读',cat:1,energy:9,minutes:30},{type:'task',date:'2026-12-07',text:'阅读',cat:2,energy:-3,minutes:30},{type:'task',date:'2026-11-30',text:'阅读',cat:1,energy:10,minutes:30}]");
 const rows=a.json("reviewEnergyAtlas('2026-12-07','2026-12-10')");assert.equal(rows.length,1);assert.equal(rows[0].count,4);assert.equal(rows[0].total,-1);assert.equal(rows[0].timedMinutes,120);assert.equal(rows[0].neutral,1);const filtered=a.json("reviewEnergyAtlas('2026-12-07','2026-12-10','all','1')");assert.equal(filtered[0].count,3);assert.equal(filtered[0].total,2);assert.equal(filtered[0].timedCount,2);assert.equal(filtered[0].per30,a.run('epRound(4*30/90)'));
});
test('period reports use existing deduplication, preserve state, and offer existing journal editor',()=>{
 const a=app();a.run("state.log=[];state.journeys=[];state.behaviors=[];state.lifeNotes=[];var d=date();state.log=[{id:'task1',type:'task',date:d,taskId:'t',text:'备课',cat:0,minutes:60,energy:-3,xp:12},{id:'focus1',type:'focus',date:d,taskId:'t',focusTitle:'备课',cat:0,minutes:25,xp:0}];");
 const before=a.json('state');const r=a.json("reviewData('week')");assert.equal(r.current.totalMinutes,60);assert.equal(r.focusMinutes,25);assert.equal(r.current.totalTasks,1);assert.equal(r.current.totalXP,12);assert.equal(r.atlas.length,1);
 a.run("periodReview('week')");assert.match(a.run("el('modal').innerHTML"),/旅程复盘|本期复盘/);a.run("energyAtlas('week','all','average','subjective')");assert.match(a.run("el('modal').innerHTML"),/当前周期与筛选下暂无活动能量记录/);a.run("energyAtlas('week','all','average','all')");assert.match(a.run("el('modal').innerHTML"),/样本不足/);assert.match(a.run('reflectionLinks()'),/个人能量图谱/);assert.deepEqual(a.json('state'),before);
});


test('deep reviews have stable period keys, optional drafts, and one saved journal projection',()=>{
 const a=app();a.run("var w=bweek(date());state.lifeNotes=[];delete state.periodReviews");assert.equal(a.run("deepReviewPut('week',w,{memory:'',feeling:'',change:''})"),true);assert.equal(a.run('state.periodReviews'),undefined);
 assert.equal(a.run("deepReviewPut('week',w,{memory:'记忆',feeling:'',change:'散步'})"),true);assert.equal(a.run('state.periodReviews.length'),1);assert.equal(a.run('lifeEntries().filter(e=>e.review).length'),0);
 assert.equal(a.run("deepReviewPut('week',w,{memory:'记忆',feeling:'发现',change:'散步'},true)"),true);assert.equal(a.run('lifeEntries().filter(e=>e.review).length'),1);
 const b=app(a.json('state'));assert.equal(b.run('state.periodReviews.length'),1);assert.equal(b.run('state.periodReviews[0].feeling'),'发现');assert.equal(b.run('lifeEntries().filter(e=>e.review).length'),1);assert.match(b.run('lifeMarkdown(lifeEntries().filter(e=>e.review))'),/散步/);
});
test('deep review links previous week and overlapping saved weeks, with guarded calendar boundaries',()=>{
 const a=app();a.run("var w=bweek(date()),prev=jfrom(jord(w)-7);deepReviewPut('week',prev,{memory:'',feeling:'',change:'保留休息'},true);");
 assert.equal(a.run("deepReviewPrior('week',w).change"),'保留休息');assert.match(a.run("deepReviewPriorMarkup('week',w)"),/保留休息/);
 assert.deepEqual(a.json("deepReviewBounds('month','2024-02-01','2024-03-01')"),{from:'2024-02-01',to:'2024-02-29',end:'2024-02-29'});
 assert.equal(a.run("deepReviewBounds('week','2026-12-08','2026-12-10')"),null);assert.equal(a.run("deepReviewBounds('month','2099-01-01')"),null);
 a.run("state.periodReviews=[{kind:'week',start:'2024-01-29',memory:'跨月记录',feeling:'',change:'',saved:true,updated:1}]");assert.match(a.run("deepReviewMonthlyMarkup({mode:'month',p:{from:'2024-02-01',to:'2024-02-29'}})"),/跨月记录/);
});
test('deep review renders independent fields without changing state or granting rewards',()=>{
 const a=app();const before=a.json('state');a.run("periodReview('week','minutes','review')");const html=a.run("el('modal').innerHTML");
 for(const label of ['本周最值得记住的事情','本周感受与发现','下周想做出的改变','保存本期复盘','复盘档案'])assert.ok(html.includes(label),label);assert.match(html,/name="memory"/);assert.match(html,/name="feeling"/);assert.match(html,/name="change"/);assert.deepEqual(a.json('state'),before);
});
test('deep review reports failed storage without falsely marking persisted and escapes user text',()=>{
 const a=app();a.run("var w=bweek(date())");const before=a.storage.get('lifequest-v1');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("deepReviewPut('week',w,{memory:'<script>x</script>',feeling:'',change:''},true)"),false);assert.equal(a.storage.get('lifequest-v1'),before);assert.match(a.run("deepReviewFormMarkup('week',w)"),/&lt;script&gt;/);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("deepReviewPut('week',w,{memory:'<script>x</script>',feeling:'',change:''},true)"),true);assert.equal(JSON.parse(a.storage.get('lifequest-v1')).periodReviews.length,1);
});


test('deadline and flexible task typography and row spacing match on regular and narrow screens',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.agenda-fold-heading\{[^}]*min-height:44px/);
 assert.match(html,/\.agenda-fold-title\{font-size:14px;font-weight:600;line-height:1\.3/);
 assert.match(html,/\.agenda-flex-row\.compact-flexible\{padding:2px 0/);
 assert.match(html,/\.compact-flexible \.agenda-title strong\{font-size:15px;line-height:1\.3/);
 assert.match(html,/\.compact-flexible \.agenda-meta\{[^}]*font-size:11\.5px;line-height:1\.3/);
});


test('unified pending list prioritizes deadlines and preserves flexible completion actions without duplicate rows',()=>{
 const a=app();a.run("state.tasks=[{id:'flex',...quickTaskDraft('普通阅读',30),done:'',planDay:date()},{id:'due',...quickTaskDraft('截止任务',30),done:'',planDay:date(),deadline:addPlanDays(date(),1)},{id:'inboxDue',...quickTaskDraft('收件箱截止',30),done:'',planInbox:true,deadline:date()}];homeMode='timeline'");
 const html=a.run('tasksView()');assert.ok(html.indexOf('home-timeline-shortcuts')<html.indexOf('home-timeline-toolbar'));assert.ok(html.indexOf('home-timeline-toolbar')<html.indexOf('id="today-journey-timeline"'));assert.doesNotMatch(html,/home-deadlines|截止任务/);
 a.run("todayPending()");const sheet=a.run('todayPendingSummary()');assert.match(sheet,/截止 2/);assert.match(sheet,/灵活 1/);assert.doesNotMatch(sheet,/today-pending-tabs/);assert.equal((sheet.match(/<strong>截止任务<\/strong>/g)||[]).length,1);assert.ok(sheet.indexOf('收件箱截止')<sheet.indexOf('截止任务'));assert.ok(sheet.indexOf('截止任务')<sheet.indexOf('普通阅读'));assert.match(sheet,/taskCompletionForm\('due'\)/);assert.match(sheet,/openTaskScheduling\('inboxDue',true\)/);assert.match(sheet,/pending-due-text/);
 a.run("state.tasks=[];render()");assert.match(a.run('todayPendingSummary()'),/今天暂无任务/);
});

test('fold cards use the EP metric surface even when expanded',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.flexible-agenda\{margin:10px 0 12px;min-width:0;border:1px solid var\(--line\);border-radius:12px;background:var\(--metric\);padding:0 10px;box-shadow:none/);
 assert.match(html,/\.flexible-agenda \.agenda-list\{[^}]*background:transparent;box-shadow:none/);
 assert.match(html,/\.flexible-agenda \.agenda-empty\{[^}]*background:transparent/);
 assert.match(html,/\.home-energy-compact,\.flexible-agenda\{padding:0 7px/);
});


test('today timeline uses one heading with jump and task management',()=>{
 const a=app(),html=a.run('timelineHome()');
 assert.match(html,/<div class="agenda-heading agenda-today-heading home-timeline-toolbar"><h2>时间线<\/h2><div class="home-timeline-actions"><button type="button" class="ghost agenda-now-jump" onclick="jumpToNow\(\)"/);assert.match(html,/home-task-management/);assert.equal((html.match(/<h2>时间线<\/h2>/g)||[]).length,1);assert.doesNotMatch(html,/<h2>时间轴<\/h2>/);
 assert.doesNotMatch(html,/项定时|留白无需填满|含已同步日程|agenda-day-note/);
 assert.match(html,/id="today-journey-timeline"/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.agenda-heading h2\{font-size:18px;font-weight:650/);
 assert.match(css,/\.agenda-today-heading\{align-items:center;margin-bottom:4px/);
 assert.match(css,/\.agenda-today-heading \.agenda-now-jump\{font-size:15px;font-weight:500;line-height:1\.4;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:44px;min-width:44px/);assert.match(css,/\.agenda-today-heading \.agenda-now-jump svg\{width:18px;height:18px/);
});


test('axis elapsed coloring follows clock instead of completion and works across dates',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),s=b.start+9*3600000,e=s+3600000");
 assert.deepEqual(a.json('agendaAxisPhase(s,e,s+1800000)'),{phase:'current',cut:50});
 assert.equal(a.run("agendaAxisPhase(s,e,e).phase"),'past');assert.equal(a.run("agendaAxisPhase(s,e,s).phase"),'future');
 const html=a.run("agendaTimelineRows([{start:s,end:e,cat:0,html:'A'},{start:e+3600000,end:e+7200000,cat:1,html:'B'}],b,true,s+1800000)");
 assert.match(html,/data-axis-mode="live"/);assert.match(html,/data-axis-phase="past"/);const cut=Number(html.match(/data-axis-phase="current" data-axis-cut="([\d.]+)"/)[1]),position=Number(html.match(/--now-position:([\d.]+)%/)[1]),fill=Number(html.match(/--agenda-elapsed-cut:([\d.]+)%" data-axis-phase="current"/)[1]);assert.ok(Math.abs(cut-a.run('agendaFocusPosition(s,e,s+1800000,s+1800000)'))<1e-8);assert.equal(position,cut);assert.equal(fill,cut);assert.match(html,/data-axis-phase="future"/);
 assert.match(a.run('agendaTimelineRows([],b,false,b.end+1)'),/data-axis-mode="past"/);assert.match(a.run('agendaTimelineRows([],b,false,b.start-1)'),/data-axis-mode="future"/);
});
test('axis split aligns with rendered now line and falls back to row boundary',()=>{
 const a=app();a.run("var axisValue='', marker={getBoundingClientRect:()=>({top:149,height:2})}, axisRow={dataset:{axisCut:'25'},getBoundingClientRect:()=>({top:200,height:100})}, timeline={dataset:{axisMode:'live'},style:{setProperty:(k,v)=>axisValue=v},getBoundingClientRect:()=>({top:100,bottom:300,height:200}),querySelector:q=>q.includes('agenda-now')?marker:axisRow};agendaAxisPosition(timeline)");
 assert.equal(a.run('axisValue'),'25%');assert.equal(a.run('timeline.dataset.axisNow'),'true');a.run('marker=null;agendaAxisPosition(timeline)');assert.equal(a.run('timeline.dataset.axisNow'),'false');assert.equal(a.run('axisValue'),'62.5%');
 a.run("timeline.dataset.axisMode='past';agendaAxisPosition(timeline)");assert.equal(a.run('axisValue'),'100%');a.run("timeline.dataset.axisMode='future';agendaAxisPosition(timeline)");assert.equal(a.run('axisValue'),'0%');
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/width:3px;background:linear-gradient\(to bottom,var\(--agenda-axis-past\)/);assert.doesNotMatch(css,/border-left:3px dashed var\(--agenda-axis-future\)/);
});


test('manual energy events update chronological EP and reports without creating tasks or rewards',()=>{
 const a=app();a.run("state.log=[];state.rhythm.days[date()]={initial:20,cap:40,adjust:0};var d=date(),before=[state.tasks.length,state.coins,state.xp,state.completions,state.focusMinutes]");
 assert.equal(a.run("energyEventPut('eventa',d,'午休',5)"),true);assert.equal(a.run('energyToday().raw'),25);
 assert.equal(a.run("energyEventPut('eventb',d,'家务',-3)"),true);assert.equal(a.run('energyToday().raw'),22);
 assert.deepEqual(a.json('[state.tasks.length,state.coins,state.xp,state.completions,state.focusMinutes]'),a.json('before'));
 assert.equal(a.run('reflectEnergyDay(d).raw'),22);assert.equal(a.run('reflectElements(d,d).totalMinutes'),0);assert.equal(a.run('reflectElements(d,d).totalTasks'),0);assert.equal(a.run('reviewEnergyAtlas(d,d).length'),2);
 assert.equal(a.run("energyEventPut('eventa',d,'午休',3)"),true);assert.equal(a.run('energyToday().raw'),20);assert.equal(a.run('energyEventRows(d).length'),2);
 const b=app(a.json('state'));assert.equal(b.run('energyToday().raw'),20);assert.equal(b.run('energyEventRows().length'),2);
});
test('energy events respect cap, validate input and retain the ledger record entry',()=>{
 const a=app();a.run("state.log=[];state.rhythm.days[date()]={initial:39,cap:40,adjust:0};var d=date()");
 assert.equal(a.run("energyEventPut('a',d,'休息',5)"),true);assert.equal(a.run('energyToday().raw'),40);
 for(const expr of ["energyEventPut('b',d,'',2)","energyEventPut('b',d,'家务',0)","energyEventPut('b',d,'家务',201)","energyEventPut('b',addPlanDays(d,1),'休息',2)"])assert.equal(a.run(expr),false);
 assert.doesNotMatch(a.run('compactHomeEnergy([],0,0)'),/aria-label="记录能量变化"/);a.run('energyLedgerModal()');assert.match(a.run("el('modal').innerHTML"),/onclick="energyEventForm\(\)">± 记录能量/);
 a.run('energyEventForm()');assert.match(a.run("el('modal').innerHTML"),/name="event" type="text"/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/自定义事件|name="custom"/);
});


test('energy event six feelings use fixed EP without duration, neutral records and no default choice',()=>{
 const a=app();a.run("state.log=[];state.rhythm.days[date()]={initial:20,cap:40,adjust:0};var d=date()");
 assert.deepEqual(a.json('energyEventFeelings.map(x=>x[4])'),[5,2,0,-1,-3,-5]);
 assert.equal(a.run("energyEventFeelingValue('',2)"),null);
 assert.equal(a.run("energyEventFeelingValue('custom','')"),null);
 assert.equal(a.run("energyEventFeelingValue('custom',0)"),null);
 assert.equal(a.run("energyEventFeelingValue('custom',1.7)"),1.7);
 assert.equal(a.run("energyEventPut('neutral',d,'用餐',0,'neutral')"),true);
 assert.equal(a.run('energyToday().raw'),20);assert.equal(a.run('energyEventRows().length'),1);
 assert.equal(a.run("energyEventPut('recover',d,'午休',99,'light-recovery')"),true);
 assert.equal(a.run('energyToday().raw'),22);
 assert.equal(a.run("energyEventPut('drain',d,'家务',0,'heavy-drain')"),true);
 assert.equal(a.run('energyToday().raw'),17);
 assert.equal(a.run('reviewEnergyAtlas(d,d).find(x=>x.name==="用餐").neutral'),1);
 assert.equal(a.run('state.log[0].energyFeeling'),'heavy-drain');
 assert.equal(app(a.json('state')).run('energyToday().raw'),17);
 a.run('energyEventForm()');const html=a.run("el('modal').innerHTML");assert.match(html,/这件事让你感觉怎么样/);assert.equal((html.match(/name="feeling"/g)||[]).length,7);assert.doesNotMatch(html,/name="feeling"[^>]*checked/);assert.match(html,/id="energy-event-amount" hidden/);assert.match(html,/name="amount"[^>]*disabled/);
});
test('energy event editing preserves previous numeric value and advanced input is optional',()=>{
 const a=app();
 assert.equal(a.run("energyEventFeelingChoice({energy:5})"),'deep-recovery');
 assert.equal(a.run("energyEventFeelingChoice({energy:3})"),'custom');
 assert.equal(a.run("energyEventFeelingChoice({energy:2,energyFeeling:'custom'})"),'custom');
 assert.equal(a.run("energyEventFeelingChoice({energy:0,energyFeeling:'neutral'})"),'neutral');
 a.run("energyEventPut('legacy',date(),'午休',3);energyEventForm('legacy')");
 const html=a.run("el('modal').innerHTML");assert.match(html,/value="custom" checked/);assert.match(html,/name="amount"[^>]*value="3"/);assert.doesNotMatch(html,/id="energy-event-amount" hidden/);
});


test('energy timeline markers split visual intervals without changing task or gap actions and retain chronological order',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),at=(h,m=0)=>b.start+(h*60+m)*60000,task={start:at(9),end:at(11),cat:0,html:'UNIQUE_TASK'},events=[{id:'a',type:'energy_event',date:b.day,time:at(9,10),text:'FIRST',energy:2},{id:'b',type:'energy_event',date:b.day,time:at(9,10),text:'SECOND',energy:-1},{id:'c',type:'energy_event',date:b.day,time:at(10,15),text:'THIRD',energy:0},{id:'d',type:'energy_event',date:b.day,time:at(11,10),text:'GAP',energy:5}];state.log=events.slice().reverse();state.rhythm.days[b.day]={initial:20,cap:40,adjust:0}");
 const html=a.run("agendaTimelineRows([task,{...task,html:'OVERLAP_TASK'}],b,true,at(11,30))");
 assert.equal((html.match(/UNIQUE_TASK/g)||[]).length,1);assert.match(html,/09:00 – 11:00/);assert.match(html,/aria-label="未排程 20分"/);assert.equal((html.match(/data-energy-id=/g)||[]).length,4);
 for(const [x,y] of [['UNIQUE_TASK','FIRST'],['FIRST','SECOND'],['SECOND','THIRD'],['THIRD','GAP']])assert.ok(html.indexOf(x)<html.indexOf(y),x+' before '+y);
 assert.match(html,/agenda-energy-continuation/);assert.match(html,/energy-neutral/);assert.match(html,/20 → 22 EP/);assert.match(html,/22 → 21 EP/);
 const during=a.run("agendaTimelineRows([task,{...task,html:'OVERLAP_TASK'}],b,true,at(10,30))");assert.equal((during.match(/class="agenda-now-in-slot"/g)||[]).length,1);assert.ok(during.indexOf('THIRD')<during.indexOf('class="agenda-now-in-slot"'));
 assert.equal(a.run('agendaSegments([task],b).filter(x=>x.kind==="task").length'),1);
 a.run("var oldNow=Date.now;Date.now=()=>at(12)");try{assert.match(a.run('historyTimeline(b.day)'),/FIRST/)}finally{a.run('Date.now=oldNow')}
});
test('energy event time is editable, rejects future, keeps rewards and sorts the energy balance',()=>{
 const a=app();a.run("var now=Date.now;Date.now=()=>+new Date(date()+'T15:00:00');var d=date();state.log=[];state.rhythm.days[d]={initial:39,cap:40,adjust:0}");
 try{
  assert.equal(a.run("energyEventPut('a',d,'午休',5,'deep-recovery','12:30')"),true);
  assert.equal(a.run("energyEventPut('b',d,'家务',-3,'medium-drain','11:00')"),true);
  assert.equal(a.run("energyEventPut('c',d,'未来',2,'light-recovery','16:00')"),false);
  assert.equal(a.run('energyToday().raw'),40);assert.deepEqual(a.json("energyEventBalances(d).get('a')"),{before:36,after:40,actual:4});
  assert.equal(a.run("energyEventPut('a',d,'午休',5,'deep-recovery','10:00')"),true);
  assert.equal(a.run('energyToday().raw'),37);assert.deepEqual(a.json("energyEventBalances(d).get('a')"),{before:39,after:40,actual:1});
  a.run("energyEventForm('a')");assert.match(a.run("el('modal').innerHTML"),/name="eventTime" type="time" value="10:00"/);
 }finally{a.run('Date.now=now')}
});
test('energy marker uses auto-height flow, preserves expansion and handles long names',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),l={id:'long',text:'很长的事件名称'.repeat(10),time:b.start+60000,energy:-3,energyFeeling:'medium-drain'}");
 const html=a.run('agendaEnergyMarker(l,b,{before:10,after:7,actual:-3})');assert.match(html,/<details class="agenda-energy-event energy-drain" data-energy-id="long" ontoggle=/);assert.match(html,/能量变化/);
 a.run("agendaExpandedEnergyEvents.add('long')");assert.match(a.run('agendaEnergyMarker(l,b,null)'),/data-energy-id="long" open /);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-energy-event summary\{[^}]*min-height:44px/);assert.match(css,/\.agenda-energy-summary strong\{[^}]*overflow-wrap:anywhere/);assert.match(css,/\.agenda-energy-detail\{[^}]*display:flex;flex-direction:column/);assert.doesNotMatch(css,/\.agenda-energy-event summary\{[^}]*position:absolute/);
});


test('energy event choices show six compact icons and reveal only the selected description',()=>{
 const a=app(),html=a.run("energyEventFeelingMarkup('',null)");
 assert.equal((html.match(/class="energy-event-emoji"/g)||[]).length,6);
 assert.equal((html.match(/class="energy-event-short"/g)||[]).length,6);
 assert.match(html,/id="energy-event-description" aria-live="polite" hidden><\/p>/);
 assert.match(a.run("energyEventFeelingMarkup('medium-drain',null)"),/id="energy-event-description" aria-live="polite" >明显疲惫，想休息一下<\/p>/);
 assert.deepEqual(a.json('energyEventFeelings.map(x=>x[1])'),['🌿','🪷','🫧','🕯️','🥀','🪫']);
 assert.deepEqual(a.json("completionFeelings.map(x=>x[1].split(' ')[0])"),a.json('energyEventFeelings.map(x=>x[1])'));
 assert.deepEqual(a.json('levels'),a.json('completionFeelings'));
 assert.deepEqual(a.json('energyEventFeelings.map(x=>x[4])'),[5,2,0,-1,-3,-5]);
 assert.match(html,/<legend>.*自定义数值 .*<\/legend>/);assert.match(html,/id="energy-event-amount" hidden/);
 a.run("var form={elements:{feeling:{value:'medium-drain'},amount:{}}};energyEventFeelingChanged(form)");
 assert.equal(a.run("el('energy-event-description').hidden"),false);assert.equal(a.run("el('energy-event-description').textContent"),'明显疲惫，想休息一下');
 a.run("form.elements.feeling.value='custom';energyEventFeelingChanged(form)");assert.equal(a.run("el('energy-event-description').hidden"),true);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.energy-event-feeling-grid\{display:grid;grid-template-columns:repeat\(6,minmax\(0,1fr\)\)/);
});


test('drive archive shows latest three and folds older snapshots without changing the version graph',()=>{
 const a=app();a.run("var df=(n,parents)=>({id:'f'+n,createdTime:'2026-12-0'+n+'T00:00:00Z',appProperties:{rev:String(n).repeat(32),p:parents.map(x=>String(x).repeat(32)).join(',')}}),graph=driveGraph([df(1,[]),df(2,[1]),df(3,[2]),df(4,[3]),df(5,[4])])");
 const html=a.run('driveHistoryMarkup(graph)');
 assert.equal((html.split('<details')[0].match(/恢复 ›/g)||[]).length,3);
 assert.match(html,/<details class="drive-history-fold" ontoggle=/);assert.match(html,/更早的历史存档/);assert.match(html,/2 份/);assert.equal((html.match(/恢复 ›/g)||[]).length,5);assert.equal(a.run('graph.all.length'),5);
 a.run('driveHistoryExpanded=true');assert.match(a.run('driveHistoryMarkup(graph)'),/class="drive-history-fold" open /);
 assert.doesNotMatch(a.run('driveHistoryMarkup(driveGraph([df(1,[]),df(2,[1])]))'),/drive-history-fold/);
 a.run("graph=driveGraph([df(1,[]),df(2,[1]),df(3,[1]),df(4,[3]),df(5,[4]),df(6,[5])])");
 const conflict=a.run('driveHistoryMarkup(graph)');
 assert.match(conflict,/其他最新分支/);assert.ok(conflict.split('<details')[0].includes('22222222'));assert.equal(a.run('graph.heads.length'),2);
});


test('daily recovery cap is independent of the selected starting mode',()=>{
 const a=app();a.run("state.log=[];state.rhythm.days={};var d=date()");
 assert.equal(a.run('state.rhythm.energySettings.cap'),50);
 assert.equal(a.run('energyToday().initial'),40);
 for(const [i,n] of [[0,45],[1,40],[2,30],[3,20]]){
  a.run('chooseDailyMode('+i+')');assert.equal(a.run('energyToday().initial'),n);assert.equal(a.run('energyToday().cap'),50);
 }
 a.run("energyEventPut('restore',d,'午休',5,'deep-recovery')");
 assert.equal(a.run('energyToday().raw'),25);assert.equal(a.run('reflectEnergyDay(d).raw'),25);
 a.run("energyEventPut('extra',d,'休息',40)");assert.equal(a.run('energyToday().raw'),50);
 assert.equal(a.run("energyEventBalances(d).get('extra').after"),50);
});
test('independent cap migration preserves historical days and custom settings',()=>{
 const a=app();a.run("var past=addPlanDays(date(),-1);state.rhythm.days[past]={initial:20,cap:20,adjust:0,mode:3};state.rhythm.energySettings={cap:40,presets:[40,30,20,10],autoCalibrate:false}");
 const b=app(a.json('state'));assert.equal(b.run('state.rhythm.energySettings.cap'),50);assert.deepEqual(b.json('state.rhythm.energySettings.presets'),[40,30,20,10]);assert.equal(b.run('state.rhythm.energySettings.autoCalibrate'),false);assert.deepEqual(b.json('state.rhythm.days[addPlanDays(date(),-1)]'),{initial:20,cap:20,adjust:0,mode:3});
 a.run("state.rhythm.energySettings.cap=60");const c=app(a.json('state'));assert.equal(c.run('state.rhythm.energySettings.cap'),60);c.run('chooseDailyMode(3)');assert.equal(c.run('energyToday().cap'),60);assert.equal(c.run('energyToday().initial'),10);
 c.run("state.rhythm.energySettings.cap=40");assert.equal(app(c.json('state')).run('state.rhythm.energySettings.cap'),40);
 c.run("state.rhythm.days[date()]={initial:10,cap:25,capOverride:true};chooseDailyMode(0)");assert.equal(c.run('energyToday().cap'),25);assert.equal(c.run('energyToday().initial'),25);
});


test('energy event editor uses compact two-column editable event and time fields',()=>{
 const a=app();a.run('energyEventForm()');const html=a.run("el('modal').innerHTML");
 assert.match(html,/type="hidden" name="eventMode" value="point"/);assert.match(html,/id="energy-event-fields" class="energy-event-fields"/);assert.match(html,/name="eventTime" type="time"/);assert.match(html,/id="energy-event-start" hidden/);assert.match(html,/name="eventStart"[^>]*disabled/);
 assert.doesNotMatch(html,/class="energy-event-mode"/);assert.match(html,/id="energy-event-mode-toggle" aria-expanded="false"[^>]*>＋ 时间段/);assert.match(html,/id="energy-event-duration" hidden/);
 assert.match(html,/energy-event-current flex between/);assert.match(html,/<span>当前剩余能量<\/span><strong>\d+(?:\.\d+)? \/ \d+(?:\.\d+)? EP<\/strong>/);
 const home=a.run('compactHomeEnergy([],0,0)');assert.match(home,/<strong>\d+(?:\.\d+)?<\/strong><small> \/ \d+(?:\.\d+)? EP<\/small>/);assert.doesNotMatch(html,/仅记录实际感受，不额外结算奖励|data-energy-link-entry/);assert.match(html,/energy-event-note-fold/);
 assert.equal((html.match(/class="energy-event-short"/g)||[]).length,6);
 assert.match(html,/查看能量事件记录/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.energy-event-fields\{display:grid;grid-template-columns:minmax\(0,1\.45fr\) minmax\(0,1fr\)/);
 assert.match(css,/#energy-event-form \.energy-event-option>span\{[^}]*min-height:44px/);
 assert.match(css,/\.energy-event-current strong\{color:#9B85C4/);
 assert.match(css,/\.sheet \.energy-event-mode-toggle\{[^}]*color:var\(--muted\)/);
 assert.match(css,/\.energy-event-fields>\.energy-event-name\{[^}]*grid-template-rows:18px 46px;row-gap:5px/);
 assert.match(css,/\.energy-event-fields:not\(\.is-period\) \.energy-event-time-grid\.actual-time-grid>\.energy-event-end\{grid-template-rows:46px;min-height:46px/);
 assert.match(css,/\.energy-event-fields\.is-period \.energy-event-time-grid\.actual-time-grid>\.field\{grid-template-rows:18px 46px;row-gap:6px/);
});


test('energy history date uses compact inline date selector with native date input and existing filter',()=>{
 const a=app();a.run("energyEventHistory('2020-01-01')");const html=a.run("el('modal').innerHTML");
 assert.match(html,/<div class="energy-history-date-row"><span id="energy-history-date-label">记录日期<\/span><label class="energy-history-date-control">/);
 assert.match(html,/aria-hidden="true">2020-01-01<\/span>/);
 assert.match(html,/type="date" aria-labelledby="energy-history-date-label" value="2020-01-01" max="[^"]+" onchange="if\(this.value\)energyEventHistory\(this.value\)"/);
 assert.match(html,/补录这一天的能量事件/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.energy-history-date-row\{display:grid;grid-template-columns:max-content minmax\(0,1fr\)/);
 assert.match(css,/\.energy-history-date-control\{[^}]*height:44px;min-height:44px/);
 assert.match(css,/\.energy-history-date-control input\[type=date\]\{[^}]*opacity:0/);
});


test('rhythm status keeps historical adjustment and uses compact records after saving',()=>{
 const a=app();a.run("state.rhythm.days[date()]={...dayRecord(),initial:30,cap:50,mode:2,adjust:3,season:'1'};state.rhythm.cycle.enabled=true;state.rhythm.starts=['2026-11-05'];state.log=[]");
 const before=a.run('energyToday().raw');
 assert.equal(a.run("saveRhythmDay({cap:50,initial:30,notes:'睡眠不错\\n精神良好',season:'1'})"),true);
 assert.equal(a.run('energyToday().raw'),before);assert.equal(a.run('dayRecord().adjust'),3);
 assert.equal(a.run('dayRecord().mode'),2);
 const html=a.run('rhythmView()');
 assert.match(html,/rhythm-state-summary/);assert.doesNotMatch(html,/<details class="rhythm-state-advanced">|name="adjust"/);
 a.run('rhythmStateEdit()');const editing=a.run('rhythmView()');assert.match(editing,/<details class="rhythm-state-advanced">/);assert.doesNotMatch(editing,/name="adjust"/);assert.match(editing,/旧版额外调整 \+3 EP/);a.run('rhythmStateCancel()');
 a.run('rhythmStateArchive()');const archived=a.run("el('modal').innerHTML");assert.match(archived,/class="journal-note">睡眠不错\n精神良好/);
 assert.match(archived,/当前 33 \/ 30 EP/);a.run("rhythmCycleArchive('2026-11')");const cycleArchive=a.run("el('modal').innerHTML");assert.match(cycleArchive,/class="journal-list rhythm-cycle-journal"/);assert.match(cycleArchive,/2026年11月5日/);
 assert.doesNotMatch(html,/未填写感受/);
 assert.equal(a.run("saveRhythmDay({cap:20,initial:30,notes:'bad',season:'auto'})"),false);
 assert.equal(a.run('dayRecord().initial'),30);
});
test('empty rhythm notes stay compact and historical records share date styling',()=>{
 const a=app();a.run("var day=addPlanDays(date(),-1);state.rhythm.days[day]={initial:20,cap:20,adjust:0,notes:''};state.rhythm.starts=[day]");
 const before=a.json('state'),html=a.run('rhythmJournal()'),cycle=a.run('rhythmCycleJournal()');
 assert.match(html,/记录余额 20 \/ 20 EP/);assert.doesNotMatch(html,/未填写感受|class="journal-note"/);assert.match(html,/rhythm-record-head/);assert.match(cycle,/rhythm-record-head/);assert.deepEqual(a.json('state'),before);
});


test('deadline scheduling directly moves inbox or future tasks to today only after saving',()=>{
 const a=app();a.run("var tomorrow=addPlanDays(date(),1);state.tasks=[{id:'inbox',...quickTaskDraft('半月测',30),done:'',planInbox:true,deadline:tomorrow},{id:'future',...quickTaskDraft('复习',45),done:'',planDay:tomorrow,planTime:'08:00',deadline:tomorrow}];state.log=[]");
 const before=a.json('state.tasks');a.run("openTaskScheduling('inbox',true)");assert.match(a.run("el('modal').innerHTML"),/原截止日期不变/);assert.deepEqual(a.json('state.tasks'),before);
 assert.equal(a.run("saveTaskSchedule('inbox','10:00',30)"),false);
 assert.equal(a.run("saveTaskSchedule('inbox','10:00',30,date(),true)"),true);
 assert.equal(a.run("state.tasks[0].planInbox"),false);assert.equal(a.run("state.tasks[0].deadline"),a.run('tomorrow'));
 assert.equal(a.run("saveTaskSchedule('future','11:00',45,date(),true)"),true);
 assert.equal(a.run("agendaDayData(date()).timed.length"),2);assert.equal(a.run("state.tasks.length"),2);assert.equal(a.run("state.log.length"),0);
 assert.match(a.run('deadlinePanel()'),/已安排 10:00 – 10:30/);
 a.run("state.tasks[0].deadline=addPlanDays(date(),-1)");a.context.confirm=()=>false;assert.equal(a.run("saveTaskSchedule('inbox','12:00',30,date(),true)"),false);
 assert.equal(a.run("state.tasks[0].planTime"),'10:00');
});


test('straight silk axis highlights live time and preserves task capsule gradients',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/clip-path:polygon\(50% 0,78% 3%,100% 10%,100% 90%,78% 97%,50% 100%/);
 assert.match(css,/mask-image:linear-gradient\(to bottom,transparent 0,#000 8%,#000 92%,transparent 100%\)/);
 assert.match(css,/\.agenda-timeline:before\{content:'';position:absolute;top:0;bottom:0;left:calc\(var\(--agenda-time-width\) \+ var\(--agenda-gap\) \+ var\(--agenda-rail-width\)\/2 - 1\.5px\);width:3px;/);
 assert.doesNotMatch(css,/\.agenda-timeline:before\{[^}]*mask-image:url\("data:image\/svg\+xml/);
 assert.match(css,/\.agenda-gap-row \.agenda-marker-rail\{position:relative;background:transparent\}/);
 assert.match(css,/\.agenda-gap-row \.agenda-marker-rail:before\{content:none\}/);
 assert.match(css,/data-axis-now="true"\]:before\{[^}]*max\(0%,calc\(var\(--agenda-axis-cut\) - 12px\)\),var\(--agenda-now-color\) var\(--agenda-axis-cut\),var\(--agenda-ribbon-future\) min\(100%,calc\(var\(--agenda-axis-cut\) \+ 12px\)\)/);
 assert.match(css,/\.agenda-timeline \.agenda-timed-row\[data-axis-phase="current"\]:not\(\.agenda-timed-completed\) \.agenda-rail:before\{background:linear-gradient/);
 assert.match(css,/--agenda-ribbon-past:color-mix\(in srgb,var\(--agenda-axis-past\) 52%,transparent\);--agenda-ribbon-future:color-mix\(in srgb,var\(--agenda-axis-future\) 68%,transparent\)/);
});


test('hourglass capsules use fine vertical gradients without shadows and preserve the elapsed cut',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/--capsule-color-top:color-mix\(in srgb,var\(--agenda-accent\) 4%,var\(--agenda-tint\)\);--capsule-color-upper:color-mix\(in srgb,var\(--agenda-accent\) 10%,var\(--agenda-tint\)\);--capsule-color-lower:color-mix\(in srgb,var\(--agenda-accent\) 21%,var\(--agenda-tint\)\);--capsule-color-bottom:color-mix\(in srgb,var\(--agenda-accent\) 31%,var\(--agenda-tint\)\)/);
 assert.match(css,/--capsule-cut:var\(--agenda-elapsed-cut,var\(--now-position,50%\)\)/);
 assert.match(css,/--capsule-elapsed-fill:var\(--capsule-gray-top\) 0%,var\(--capsule-gray-upper\) calc\(var\(--capsule-cut\) \* \.34\),var\(--capsule-gray-lower\) calc\(var\(--capsule-cut\) \* \.72\),var\(--capsule-gray-bottom\) var\(--capsule-cut\);--capsule-remaining-fill:var\(--capsule-color-top\) var\(--capsule-cut\)/);
 assert.match(css,/background:linear-gradient\(to bottom,var\(--capsule-color-top\) 0%,var\(--capsule-color-upper\) 34%,var\(--capsule-color-lower\) 72%,var\(--capsule-color-bottom\) 100%\);box-shadow:none/);
 assert.match(css,/background:linear-gradient\(to bottom,var\(--capsule-gray-top\) 0%,var\(--capsule-gray-upper\) 34%,var\(--capsule-gray-lower\) 72%,var\(--capsule-gray-bottom\) 100%\);box-shadow:none/);
 assert.match(css,/background:linear-gradient\(to bottom,var\(--capsule-elapsed-fill\),var\(--capsule-remaining-fill\)\);background-size:100% calc\(100% \+ 8px\);background-position:center;background-repeat:no-repeat;box-shadow:none/);
 assert.match(css,/\.agenda-timeline \.agenda-energy-continuation \.agenda-rail:before\{content:none\}/);
});


test('current clock has priority over energy timestamps and neighboring ticks, with automatic restoration',()=>{
 const a=app();
 a.run("var rect=(top,bottom,left=0,right=37)=>({top,bottom,left,right});var node=(name,top,bottom)=>({textContent:name,style:{},top,bottom,getBoundingClientRect(){return rect(this.top,this.bottom)}});var clock=node('10:01',40,56),energy=node('10:00',36,50),near=node('11:00',60,74),far=node('12:00',100,114),crowded=node('13:00',112,126);var timeline={querySelectorAll:s=>s.startsWith('.agenda-now-clock')?[clock]:s.startsWith('.agenda-energy-time')?[energy]:[near,far,crowded]},root={querySelectorAll:()=>[timeline]};agendaAvoidNowLabels(root)");
 assert.deepEqual(a.json('[clock,energy,near,far,crowded].map(n=>n.style.visibility)'),['','hidden','hidden','','hidden']);
 a.run('clock.top=150;clock.bottom=166;crowded.top=125;crowded.bottom=139;agendaAvoidNowLabels(root)');
 assert.deepEqual(a.json('[clock,energy,near,far,crowded].map(n=>n.style.visibility)'),['','','','','']);
 a.run('clock.top=95;clock.bottom=111;agendaAvoidNowLabels(root)');
 assert.deepEqual(a.json('[clock,energy,near,far,crowded].map(n=>n.style.visibility)'),['','','','hidden','']);
});

test('optional energy duration settles once at end, survives reload and can be removed',()=>{
 const a=app();a.run("var oldNow=Date.now,d=date();Date.now=()=>+new Date(d+'T15:00:00');state.log=[];state.rhythm.days[d]={initial:20,cap:50,adjust:0}");
 try{
  assert.equal(a.run("energyEventPut('p',d,'午休',5,'deep-recovery','12:30','11:50')"),true);
  assert.equal(a.run("energyEventDuration(energyEventRows(d)[0])"),40);assert.equal(a.run('energyToday().raw'),25.6);
  assert.equal(a.run("energyEventPut('bad',d,'午休',5,'deep-recovery','12:30','12:30')"),false);
  assert.equal(a.run("energyEventPut('bad',d,'午休',5,'deep-recovery','12:30','13:00')"),false);
  assert.equal(a.run("energyEventPut('bad',d,'午休',5,'deep-recovery','12:30','')"),false);
  assert.equal(app(a.json('state')).run("energyEventDuration(energyEventRows()[0])"),40);
  const html=a.run("agendaEnergyMarker(energyEventRows()[0],LifeCalendar.bounds(),{before:20,after:25.6,actual:5.6})");
  assert.match(html,/agenda-energy-duration/);assert.match(html,/11:50 – 12:30/);assert.match(html,/能量变化/);assert.match(html,/aria-label="编辑能量事件"/);assert.doesNotMatch(html,/深度恢复/);
  a.run("energyEventForm('p')");assert.match(a.run("el('modal').innerHTML"),/type="hidden" name="eventMode" value="period"/);
   assert.match(a.run("el('modal').innerHTML"),/aria-expanded="true"[^>]*>切回时间点/);
   assert.match(a.run("el('modal').innerHTML"),/id="energy-event-duration-value"[^>]*>40m/);
   assert.equal(a.run("energyEventDurationPreview(d,'11:50','12:30')"),'40m');
   assert.equal(a.run("energyEventDurationPreview(d,'12:30','12:30')"),'—');
   assert.equal(a.run("energyEventDurationPreview(d,'12:30','16:00')"),'—');
  assert.equal(a.run("energyEventPut('p',d,'午休',5,'deep-recovery','12:30',null)"),true);assert.equal(a.run("energyEventDuration(energyEventRows(d)[0])"),null);assert.equal(a.run('energyToday().raw'),25.6);assert.equal(a.run('energyEventRows(d).length'),1);
 }finally{a.run('Date.now=oldNow')}
});
test('focus density is continuous, monotonic and preserves shared clock mapping',()=>{
 const a=app();a.run("var n=1000000000,m=60000");
 assert.ok(Math.abs(a.run('agendaFocusScale(n,n+60*m,n)')-1.225)<1e-8);
 assert.ok(Math.abs(a.run('agendaFocusScale(n-120*m,n-60*m,n)')-.78)<1e-8);
 assert.ok(Math.abs(a.run('agendaFocusScale(n+60*m,n+120*m,n)')-.85)<1e-8);
 assert.ok(a.run('agendaFocusScale(n,n+30*m,n)')>a.run('agendaFocusScale(n+30*m,n+60*m,n)'));
 assert.ok(a.run('agendaFocusScale(n-30*m,n,n)')>a.run('agendaFocusScale(n-60*m,n-30*m,n)'));
 assert.ok(Math.abs(a.run('agendaFocusMeasure(n-90*m,n+90*m,n)-agendaFocusMeasure(n-90*m,n,n)-agendaFocusMeasure(n,n+90*m,n)'))<1e-6);
 assert.ok(a.run('agendaFocusPosition(n-60*m,n+60*m,n,n)')<50);
 assert.equal(a.run('agendaFocusPosition(n,n+60*m,n,n)'),0);
 assert.equal(a.run('agendaFocusPosition(n,n+60*m,n+60*m,n)'),100);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-energy-edit svg\{width:18px;height:18px/);assert.match(css,/\.agenda-energy-detail \.agenda-energy-edit\{position:absolute;top:-12px;right:-6px;[^}]*width:44px;height:44px/);assert.match(css,/\.agenda-energy-detail-head strong\{display:block;font-size:14px/);
});

test('daily energy summaries use selected starting energy instead of recovery ceiling',()=>{
 const a=app();a.run("state.log=[];state.rhythm.energySettings.cap=50;state.rhythm.energySettings.presets=[45,40,30,20]");
 for(const [i,n] of [45,40,30,20].entries()){
  a.run('chooseDailyMode('+i+')');
  assert.equal(a.run('energyToday().cap'),50);
  assert.ok(a.run('compactHomeEnergy([],0,0)').includes('<strong>'+n+'</strong><small> / '+n+' EP</small>'));
  assert.ok(a.run('rhythmCard()').includes(n+'<small> / '+n+' EP</small>'));
  a.run('energyEventForm()');assert.ok(a.run("el('modal').innerHTML").includes('<strong>'+n+' / '+n+' EP</strong>'));
  assert.equal(a.run('dailyEnergyPercent(energyToday())'),100);
 }
 a.run("chooseDailyMode(2);energyEventPut('rest',date(),'午休',5,'deep-recovery')");
 assert.equal(a.run('energyToday().remaining'),35);assert.equal(a.run('energyToday().cap'),50);
 assert.ok(a.run('compactHomeEnergy([],0,0)').includes('<strong>35</strong><small> / 30 EP</small>'));
 assert.ok(a.run('rhythmCard()').includes('35<small> / 30 EP</small>'));
 assert.equal(a.run('dailyEnergyPercent(energyToday())'),100);
 assert.equal(a.run('dailyEnergyPercent({initial:0,remaining:0})'),0);
 assert.equal(a.run('dailyEnergyPercent({initial:0,remaining:5})'),100);
 assert.equal(a.run('dailyEnergyPercent({initial:30,remaining:15})'),50);
});


test('nonlinear felt energy: unified rates, diminishing increments, point and zero-minute semantics',()=>{
 const a=app();
 for(const [m,expected] of [[1,[2.6,1,0,-0.5,-1.6,-2.6]],[5,[3.1,1.2,0,-0.6,-1.8,-3.1]],[13,[3.8,1.5,0,-0.8,-2.3,-3.8]],[15,[4,1.6,0,-0.8,-2.4,-4]],[30,[5,2,0,-1,-3,-5]],[60,[6.5,2.6,0,-1.3,-3.9,-6.5]],[120,[7.5,3,0,-1.7,-5,-8.3]],[180,[7.5,3,0,-1.9,-5.7,-9.5]],[240,[7.5,3,0,-2.1,-6.3,-10.4]]]) assert.deepEqual(a.json('completionFeelings.map(([v])=>completionFeelingEnergy(v,'+m+'))'),expected);
 assert.equal(a.run('nonlinearEnergy(5,null)'),5);assert.equal(a.run('completionFeelingEnergy(-3,0)'),0);
 a.run("state.tasks=[];state.log=[];chooseDailyMode(1);state.tasks.push({id:'energyvone',...quickTaskDraft('授课',180),done:''});var t=state.tasks[0]");
 assert.equal(a.run("complete(t.id,{minutes:180,...completionEnergyResult(t,180,'-3')})"),true);assert.equal(a.run('state.log[0].energy'),-9.5);assert.equal(a.run('state.log[0].energyFeedbackLevel'),-3);
 assert.equal(a.run("energyOf({...t,minutes:30})"),-5);
 assert.equal(app(a.json('state')).run('state.log[0].energy'),-9.5);
});
test('nonlinear event changes only on new feeling, not metadata-only edits',()=>{
 const a=app();a.run("var oldNow=Date.now,d=date();Date.now=()=>+new Date(d+'T15:00:00');state.log=[];state.rhythm.days[d]={initial:30,cap:50,adjust:0}");
 try{assert.equal(a.run("energyEventPut('classa',d,'授课',0,'heavy-drain','12:00','09:00')"),true);assert.equal(a.run('state.log[0].energy'),-9.5);assert.equal(a.run("energyEventFeelingChoice(state.log[0])"),'heavy-drain');assert.equal(a.run("energyEventPut('classa',d,'授课备注',0,'heavy-drain','12:00','10:00')"),true);assert.equal(a.run('state.log[0].energy'),-9.5);assert.equal(a.run("energyEventPut('classa',d,'授课备注',0,'medium-drain','12:00','10:00')"),true);assert.equal(a.run('state.log[0].energy'),-5);}finally{a.run('Date.now=oldNow')}
});


test('completion feeling grid groups recovery and neutral on left, drain on right',()=>{
 const a=app();a.run("state.tasks=[{id:'energycols',...quickTaskDraft('备课',30),done:''}];taskCompletionForm('energycols')");
 const html=a.run("el('modal').innerHTML");
 assert.deepEqual([...html.matchAll(/data-feeling="(-?\d+)"/g)].map(m=>Number(m[1])),[0,-1,1,-2,2,-3]);
 assert.deepEqual(a.json('completionFeelings.map(([v])=>completionFeelingEnergy(v,30))'),[5,2,0,-1,-3,-5]);
});


test('reflection menu icons use consistent scoped sizing and preserve destinations',()=>{const a=app(),html=a.run('reflectionLinks()'),css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.reflection-menu-icon svg\{width:26px;height:26px;display:block\}/);for(const fn of ['periodReview()','monthlyLifePortrait()','energyAtlas()','lifeJournal()',"openBehaviorFrom('profile')",'taskArchive()','rewardLedger()'])assert.ok(html.includes('onclick="'+fn+'"'));});


test('decimal precision agrees across task feedback and manual energy events, preserves point values and stored history',()=>{
 const a=app();a.run("var d=date(),oldNow=Date.now;Date.now=()=>+new Date(d+'T15:00:00');state.tasks=[];state.log=[];state.rhythm.days[d]={initial:20,cap:50,adjust:0};var t={id:'decimal',...quickTaskDraft('通勤',13),done:''};state.tasks.push(t)");
 try{
  const levels=[2,1,0,-1,-2,-3],keys=['deep-recovery','light-recovery','neutral','light-drain','medium-drain','heavy-drain'],expected=[3.8,1.5,0,-0.8,-2.3,-3.8],points=[5,2,0,-1,-3,-5];
  for(let i=0;i<levels.length;i++){
   assert.equal(a.run("completionEnergyResult(t,13,'"+levels[i]+"').energy"),expected[i]);
   assert.equal(a.run("energyEventPut('period"+i+"',d,'活动',0,'"+keys[i]+"','12:13','12:00')"),true);assert.equal(a.run("state.log.find(l=>l.id==='period"+i+"').energy"),expected[i]);
   assert.equal(a.run("energyEventPut('point"+i+"',d,'事件',0,'"+keys[i]+"','13:00')"),true);assert.equal(a.run("state.log.find(l=>l.id==='point"+i+"').energy"),points[i]);
  }
  assert.equal(a.run("complete(t.id,{minutes:13,...completionEnergyResult(t,13,'-1')})"),true);assert.equal(a.run("state.log.find(l=>l.taskId==='decimal').energy"),-0.8);
  a.run("state.log.push({id:'oldinteger',type:'energy_event',text:'旧记录',date:d,time:+new Date(d+'T09:00:00'),energy:-2,energyFeeling:'medium-drain',coins:0,xp:0});save()");
  const b=app(a.json('state'));assert.equal(b.run("state.log.find(l=>l.id==='oldinteger').energy"),-2);assert.equal(b.run("state.log.find(l=>l.taskId==='decimal').energy"),-0.8);
  assert.equal(a.run("epText(5)"),'+5');assert.equal(a.run("epText(-0.8)"),'-0.8');assert.equal(a.run("energyToday().raw"),a.run("reflectEnergyDay(d).raw"));
 }finally{a.run('Date.now=oldNow')}
});

test('energy event name suggestions are hidden until typing, recent unique history only, at most five',()=>{
 const a=app();a.run("state.log=[{type:'energy_event',text:'阅读杂志',recordedAt:2},{type:'energy_event',text:'阅读书籍',recordedAt:8},{type:'energy_event',text:'阅读杂志',recordedAt:9},{type:'energy_event',text:'英文阅读',recordedAt:7},{type:'energy_event',text:'阅读报纸',recordedAt:6},{type:'energy_event',text:'阅读文章',recordedAt:5},{type:'energy_event',text:'阅读新闻',recordedAt:4},{type:'task',text:'阅读任务',recordedAt:10}]");
 assert.deepEqual(a.json("energyEventSuggestions('  ')"),[]);assert.deepEqual(a.json("energyEventSuggestions('读')"),['阅读杂志','阅读书籍','英文阅读','阅读报纸','阅读文章']);assert.deepEqual(a.json("energyEventSuggestions('阅读书籍')"),['阅读书籍']);assert.deepEqual(a.json("energyEventSuggestions('阅读')"),['阅读杂志','阅读书籍','阅读报纸','阅读文章','阅读新闻']);assert.deepEqual(a.json("energyEventSuggestions('新事件')"),[]);
 a.run("energyEventForm()");const html=a.run("el('modal').innerHTML");assert.match(html,/name="event" type="text" maxlength="100" required value=""/);assert.match(html,/role="combobox" aria-autocomplete="list" aria-expanded="false"/);assert.match(html,/role="listbox" aria-label="历史事件" hidden/);assert.doesNotMatch(html,/onfocus="energyEventSuggest|阅读杂志|name="custom"/);
 a.run("var input=el('energy-event-name-input'),menu=el('energy-event-suggestions');input.dataset={};input.value='读';energyEventSuggest(input,{isComposing:true})");assert.equal(a.run('menu.hidden'),false);
 a.run("energyEventSuggest(input,{isComposing:false})");assert.equal(a.run('menu.hidden'),false);assert.equal((a.run('menu.innerHTML').match(/role="option"/g)||[]).length,5);
 a.run("energyEventChooseSuggestion({textContent:'阅读杂志'})");assert.equal(a.run('input.value'),'阅读杂志');assert.equal(a.run('menu.hidden'),true);
 a.run("input.value='读';energyEventSuggest(input);energyEventHideSuggestions(input)");assert.equal(a.run('menu.hidden'),true);
 a.run("input.value='';energyEventSuggest(input)");assert.equal(a.run('menu.hidden'),true);
 a.run("input.value='新事件';energyEventSuggest(input)");assert.equal(a.run('menu.hidden'),true);
});
test('energy event free text saves directly and edit prepopulates name without opening suggestions',()=>{
 const a=app();a.run("state.log=[];var d=date();energyEventForm();var form=el('energy-event-form');form.onsubmit({preventDefault(){},target:{elements:{event:{value:'  新的事件  '},feeling:{value:'light-drain'},amount:{value:''},eventTime:{value:journeyMinute()},eventMode:{value:'point'},eventStart:{value:''}}}})");
 assert.equal(a.run('state.log[0].text'),'新的事件');assert.equal(a.run('state.log[0].energy'),-1);
 a.run("energyEventForm(state.log[0].id)");assert.match(a.run("el('modal').innerHTML"),/name="event" type="text" maxlength="100" required value="新的事件"/);assert.match(a.run("el('modal').innerHTML"),/role="listbox" aria-label="历史事件" hidden/);
});

test('home add energy shortcut reuses event form and keeps ongoing timer and rewards intact',()=>{
 const a=app();a.run("state.log=[];state.timer.end=Date.now()+600000;state.timer.sessionStartedAt=Date.now()-300000;state.timer.remaining=600;var before=JSON.stringify([state.timer,state.coins,state.xp,state.completions,state.focusMinutes]);var d=date()");
 const view=a.run('focusView()');assert.match(view,/manual-focus-entry" onclick="manualFocusForm\(\)" disabled/);assert.doesNotMatch(view,/focus-energy-entry|能量调整/);a.run('quickAddMenu()');assert.match(a.run("el('modal').innerHTML"),/onclick="energyEventForm\(\)">[\s\S]*?<span>记录能量<\/span>/);
 a.run("energyEventForm()");assert.match(a.run("el('modal').innerHTML"),/name="event" type="text"/);
 a.run("el('energy-event-form').onsubmit({preventDefault(){},target:{elements:{event:{value:'短暂休息'},feeling:{value:'light-recovery'},amount:{value:''},eventTime:{value:journeyMinute()},eventMode:{value:'point'},eventStart:{value:''}}}})");
 assert.equal(a.run('state.log[0].type'),'energy_event');assert.equal(a.run('state.log[0].energy'),2);assert.equal(a.run('JSON.stringify([state.timer,state.coins,state.xp,state.completions,state.focusMinutes])'),a.run('before'));
});


test('home add menu uses four ordered retro line icons with original actions and compact labels',()=>{
 const a=app(),before=a.json('state');a.run('quickAddMenu()');const html=a.run("el('modal').innerHTML");
 assert.deepEqual([...html.matchAll(/data-add-icon="([^"]+)"/g)].map(m=>m[1]),['task','energy','behavior','journey']);
 assert.deepEqual([...html.matchAll(/data-add-icon="[^"]+" style="color:(#[A-Fa-f0-9]+)"/g)].map(m=>m[1]),['#748675','#9582B5','#748A91','#A58D61']);
 assert.match(html,/onclick="quickTaskForm\(\)"/);assert.match(html,/onclick="energyEventForm\(\)"/);assert.match(html,/onclick="closeModal\(\);switchPage\(/);assert.match(html,/onclick="journeyForm\(\)"/);
 assert.equal((html.match(/data-add-icon=/g)||[]).length,4);assert.doesNotMatch(html,/计划接下来做的事|记录实际能量感受|记录次数、时长与数量|开启长期项目/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.add-menu\{display:grid;grid-template-columns:minmax\(0,1fr\)/);assert.match(css,/\.add-menu-icon\{display:block;width:26px;height:26px/);assert.match(css,/\.quick-add-popover\{[^}]*width:min\(164px/);assert.match(css,/\.quick-add-popover \.add-menu>button\{[^}]*flex-direction:row;[^}]*min-height:46px;[^}]*font-size:16px;font-weight:400/);assert.doesNotMatch(css,/\.quick-add-popover \.add-menu>button\+button\{/);assert.match(css,/\.quick-add-popover\{[^}]*padding:6px 8px/);assert.deepEqual(a.json('state'),before);
});


test('home quick add popover anchors 12px above FAB and follows active focus strip',()=>{
 const a=app(),before=a.json('state');a.run('quickAddMenu()');const html=a.run("el('modal').innerHTML");assert.match(html,/class="quick-add-overlay"/);assert.match(html,/class="quick-add-popover" role="dialog" aria-label="添加记录"/);assert.doesNotMatch(html,/class="sheet|class="overlay"/);assert.match(html,/if\(event.target===this\)closeModal\(\)/);assert.equal((html.match(/data-add-icon=/g)||[]).length,4);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.quick-add-popover\{position:absolute;right:[^;]+;bottom:calc\(152px \+ env\(safe-area-inset-bottom\)\)/);assert.match(css,/body\.global-focus-visible \.quick-add-popover\{bottom:calc\(200px \+ env\(safe-area-inset-bottom\)\)/);assert.match(css,/\.quick-add-popover \.add-menu>button\{[^}]*font-size:16px/);assert.match(css,/\.quick-add-popover::after\{/);a.run('closeModal()');assert.equal(a.run("el('modal').innerHTML"),'');assert.deepEqual(a.json('state'),before);
});


test('focus target becomes overtime once, no automatic settlement, and pause/resume/reload keep effective time',()=>{
 const a=app();a.run("var oldNow=Date.now,now=+new Date(date()+'T12:00:00');Date.now=()=>now;state.log=[];state.timer.duration=25;state.timer.remaining=1500;state.timer.task='';state.timer.journeyId='';state.tomatoHalfUnits=0;var before=state.focusMinutes");
 try{
  a.run('toggleTimer();now+=25*60000;tick();tick()');assert.equal(a.run('focusClockText()'),'00:00');assert.equal(a.run('state.timer.goalNotified'),true);assert.equal(a.run('state.log.length'),0);assert.equal(a.run('tomatoCount()'),0);
  a.run('now+=12*60000;tick()');assert.equal(a.run('focusClockText()'),'12:00');assert.equal(a.run('focusElapsedMinutes()'),37);assert.match(a.run('focusView()'),/已达目标 · 继续专注/);assert.match(a.run('focusView()'),/实际专注 37 分钟/);
  a.run("page='tasks';renderGlobalFocus()");assert.equal(a.run("el('global-focus-clock').textContent"),'12:00');
  a.run('focusControl();now+=8*60000;tick()');assert.equal(a.run('focusClockText()'),'12:00');assert.equal(a.run('state.timer.remaining'),-720);assert.equal(a.run('valid(state)'),true);
  const b=app(a.json('state'));assert.equal(b.run('focusClockText()'),'12:00');assert.equal(b.run('focusElapsedMinutes()'),37);assert.equal(b.run('state.timer.goalNotified'),true);assert.equal(b.run('valid(state)'),true);
  a.run('focusResume();now+=8*60000;tick();focusEndForm()');assert.equal(a.run('focusElapsedMinutes()'),45);assert.match(a.run("el('modal').innerHTML"),/正常完成专注/);assert.match(a.run("el('modal').innerHTML"),/忘记结束计时/);assert.equal(a.run('state.timer.end'),null);
  a.run('now+=10*60000;tick()');assert.equal(a.run('focusElapsedMinutes()'),45);assert.equal(a.run('finishFocusConfirmed(45)'),true);assert.equal(a.run('state.focusMinutes-before'),45);assert.equal(a.run('state.log[0].minutes'),45);assert.equal(a.run('state.log[0].plannedMinutes'),25);assert.equal(a.run('tomatoCount()'),1.5);assert.equal(a.run('state.log[0].sessionEndedAt'),a.run('now-10*60000'));assert.equal(a.run('state.log[0].sessionHadPause'),true);assert.equal(a.run('finishFocusConfirmed(45)'),false);assert.equal(a.run('state.timer.goalNotified'),undefined);
 }finally{a.run('Date.now=oldNow')}
});

test('overtime correction validates integer minutes and settles confirmed duration, not accumulated timer',()=>{
 const a=app();a.run("var oldNow=Date.now,now=+new Date(date()+'T12:00:00');Date.now=()=>now;state.log=[];state.timer.duration=25;state.timer.remaining=1500;state.timer.journeyId=state.journeys[0].id;state.journeys[0].total=10;state.journeys[0].level=-2;state.tomatoHalfUnits=0;var before=state.focusMinutes");
 try{
  a.run('toggleTimer();now+=58*60000;tick();focusEndForm()');assert.match(a.run("el('modal').innerHTML"),/max="58"/);assert.match(a.run("el('modal').innerHTML"),/id="focus-corrected-duration" hidden/);
  for(const value of ['', '59','-1','40.5','NaN'])assert.equal(a.run('focusConfirmedMinutes({elements:{overtimeChoice:{value:"correct"},actualMinutes:{value:'+JSON.stringify(value)+'}}},58,true)'),null);
  assert.equal(a.run('focusConfirmedMinutes({elements:{overtimeChoice:{value:"actual"}}},58,true)'),58);
  assert.equal(a.run('focusConfirmedMinutes({elements:{overtimeChoice:{value:"correct"},actualMinutes:{value:"40"}}},58,true)'),40);
  assert.equal(a.run('finishFocusConfirmed(59,true)'),false);assert.equal(a.run('finishFocusConfirmed(40,false)'),false);
  a.run("el('focusgoalend').onsubmit({preventDefault(){},target:{elements:{overtimeChoice:{value:'correct'},actualMinutes:{value:'40'}}}})");
  assert.equal(a.run('state.focusMinutes-before'),40);assert.equal(a.run('state.log[0].minutes'),40);assert.equal(a.run('state.log[0].focusCountedMinutes'),58);assert.equal(a.run('state.log[0].energy'),a.run('journeyFocusEnergy(state.journeys[0].level,40)'));assert.equal(a.run('state.journeys[0].records[0].minutes'),40);assert.equal(a.run('tomatoCount()'),1);assert.equal(a.run('state.poisonTomatoes'),0);assert.match(a.run('focusJournalCard(state.log[0])'),/计时修正/);assert.equal(a.run('finishFocusConfirmed(40,true)'),false);
 }finally{a.run('Date.now=oldNow')}
});

test('exact target supports correction and distraction without early-end reasons, zero correction earns nothing',()=>{
 const a=app();a.run("var oldNow=Date.now,now=+new Date(date()+'T12:00:00');Date.now=()=>now;state.log=[];state.timer.duration=25;state.timer.remaining=1500;state.timer.task='';state.timer.journeyId='';state.tomatoHalfUnits=0;var before=state.focusMinutes");
 try{
  a.run('toggleTimer();now+=25*60000;focusEndForm()');assert.doesNotMatch(a.run("el('modal').innerHTML"),/请选择结束原因/);assert.equal(a.run('finishFocusConfirmed(25)'),true);assert.equal(a.run('tomatoCount()'),1);a.run('closeModal();toggleTimer();now+=30*60000;focusEndForm()');assert.equal(a.run('finishFocusConfirmed(0,true)'),true);assert.equal(a.run('state.focusMinutes-before'),25);assert.equal(a.run('state.log.length'),1);assert.equal(a.run('tomatoCount()'),1);assert.equal(a.run('state.poisonTomatoes'),0);
 }finally{a.run('Date.now=oldNow')}
});


test('global focus strip reuses configured element glyph and displays a clear pause mark without changing timer state',()=>{
 const a=app();a.run("page='tasks';state.cats[1]='📚 木 · 学习';state.timer.cat=1;state.timer.task='';state.timer.duration=25;state.timer.remaining=1500;state.timer.sessionStartedAt=Date.now();state.timer.end=Date.now()+600000;var before=JSON.stringify(state);renderGlobalFocus()");
 assert.match(a.run("el('global-focus-element').innerHTML"),/📚/);assert.equal(a.run("el('global-focus-pause').hidden"),true);assert.equal(a.run('JSON.stringify(state)'),a.run('before'));
 a.run("state.cats[1]='木 · 学习';renderGlobalFocus()");assert.match(a.run("el('global-focus-element').innerHTML"),/<svg/);
 a.run("state.timer.end=null;state.timer.remaining=-720;renderGlobalFocus()");assert.equal(a.run("el('global-focus-pause').hidden"),false);assert.equal(a.run("el('global-focus-clock').textContent"),'12:00');
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/#global-focus \.global-focus-status\{position:absolute;[^}]*clip-path:inset\(50%\)/);assert.match(css,/#global-focus \.global-focus-clock\{[^}]*font-size:18px;font-weight:500/);assert.match(css,/#global-focus \.global-focus-pause svg\{width:20px;height:20px/);assert.match(css,/#global-focus \.global-focus-clock\.focus-paused\{color:#97856B\}/);assert.match(css,/#global-focus \.global-focus-name\{[^}]*font-size:15px;font-weight:400/);
});


test('global focus strip explicitly overrides vertical nav button layout and preserves horizontal name space',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.nav button\{display:flex;flex-direction:column/);
 assert.match(css,/#global-focus\{display:flex;flex-direction:row;flex:0 0 auto;align-items:center;line-height:1\.3/);
 assert.match(css,/#global-focus \.global-focus-copy\{flex:1 1 0;min-width:0;display:flex/);
 assert.match(css,/#global-focus \.global-focus-clock\{flex:none;[^}]*line-height:1\.2/);
 assert.match(css,/#global-focus \.global-focus-name\{flex:1;min-width:0;[^}]*line-height:1\.3;[^}]*text-overflow:ellipsis/);
});


test('focus pause dialog separates the two actions and explanatory text without changing controls',()=>{
 const a=app();a.run("state.timer.duration=25;state.timer.remaining=-1080;state.timer.end=null;state.timer.sessionStartedAt=Date.now()-2580000;var before=JSON.stringify(state);focusControl()");
 const html=a.run("el('modal').innerHTML");assert.match(html,/<div class="focus-pause-dialog">/);assert.match(html,/<div class="focus-pause-actions"><button class="primary full" onclick="focusResume\(\)">继续专注<\/button><button class="full" onclick="focusEndForm\(\)">结束本轮专注<\/button><\/div>/);assert.equal(a.run("JSON.stringify(state)"),a.run("before"));
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.focus-pause-dialog\{display:grid;gap:12px;margin-top:12px\}/);assert.match(css,/\.focus-pause-actions\{display:grid;gap:8px\}/);
});

test('task completion defaults to any positive same-day linked focus without inventing a time range',()=>{
 const a=app();
 a.run("state.tasks=[{...quickTaskDraft('备课',30),id:'focuswork',done:''}];var t=state.tasks[0];state.log=[{type:'focus',taskId:t.id,date:date(),minutes:25},{type:'focus',taskId:t.id,date:date(),minutes:30},{type:'focus',taskId:'other',date:date(),minutes:90},{type:'focus',taskId:t.id,date:addPlanDays(date(),-1),minutes:90}]");
 assert.deepEqual(a.json('completionDurationDefaults(t,date(),null,{})'),{minutes:55,fromFocus:true,focus:55,planned:30});
 a.run("taskCompletionForm('focuswork')");let html=a.run("el('modal').innerHTML");
 assert.match(html,/name="minutes"[^>]*value="55"/);assert.match(html,/已采用关联专注 55 分钟/);assert.match(html,/name="timeMode" value="unknown" checked/);
 assert.equal(a.run("completionDurationDefaults(t,date(),null,{minutes:35}).minutes"),35);
 assert.equal(a.run("completionDurationDefaults(t,date(),{minutes:40},{}).minutes"),40);
 a.run("state.log=state.log.slice(0,1)");assert.equal(a.run("completionDurationDefaults(t,date(),null,{}).minutes"),25);
 a.run("t.minutes=25");assert.equal(a.run("completionDurationDefaults(t,date(),null,{}).fromFocus"),true);
 a.run("t.minutes=30");
 a.run("t.minutes=null");assert.equal(a.run("completionDurationDefaults(t,date(),null,{}).minutes"),25);
 a.run("state.log=[]");assert.equal(a.run("completionDurationDefaults(t,date(),null,{}).minutes"),null);
});

test('linked focus uses custom time only when real timestamps match settled minutes',()=>{
 const a=app();
 a.run("var day=addPlanDays(date(),-1),start=+new Date(day+'T09:00:00');state.tasks=[{...quickTaskDraft('备课',30),id:'actualfocus',done:''}];var t=state.tasks[0],l={type:'focus',taskId:t.id,date:day,minutes:20,sessionStartedAt:start,sessionEndedAt:start+20*60000};state.log=[l]");
 assert.deepEqual(a.json('completionFocusPlacement(t,day,20)'),a.json("({start,end:start+20*60000,kind:'actual'})"));
 assert.equal(a.run("l.sessionEndedAt=start+25*60000;completionFocusPlacement(t,day,20)"),null);
 assert.equal(a.run("l.sessionEndedAt=start+20*60000;l.focusCountedMinutes=25;completionFocusPlacement(t,day,20)"),null);
 assert.equal(a.run("delete l.focusCountedMinutes;l.source='manual';completionFocusPlacement(t,day,20)"),null);
 a.run("delete l.source;state.log.push({...l,minutes:10,sessionStartedAt:start+30*60000,sessionEndedAt:start+40*60000})");
 assert.equal(a.run("completionFocusPlacement(t,day,30)"),null);
 a.run("state.log[1].sessionStartedAt=start+20*60000;state.log[1].sessionEndedAt=start+30*60000");
 assert.equal(a.run("completionFocusPlacement(t,day,30).end"),a.run("start+30*60000"));
 a.run("state.log=[{...l,date:date(),sessionStartedAt:+new Date(date()+'T00:00:00'),sessionEndedAt:+new Date(date()+'T00:00:00')+20*60000}];taskCompletionForm('actualfocus')");
 if(a.run("Date.now()>=state.log[0].sessionEndedAt")){
 const html=a.run("el('modal').innerHTML");assert.match(html,/name="timeMode" value="custom" checked/);assert.match(html,/name="actualStart"[^>]*value="00:00"/);assert.match(html,/name="actualEnd"[^>]*value="00:20"/);assert.match(html,/已采用关联专注 20 分钟/);assert.match(html,/仅记时长/);}
});

test('rhythm energy trend displays recorded aggregates and ledger is on demand',()=>{
 const a=app();
 a.run("state.log=[{id:'meal',type:'energy_event',date:date(),text:'测试午餐',energy:2,time:Date.now()},{id:'task',type:'task',date:date(),text:'测试备课',energy:-3,time:Date.now()-60000},{id:'neutral',type:'energy_event',date:date(),text:'持平记录',energy:0,time:Date.now()-120000},{id:'old',type:'energy_event',date:addPlanDays(date(),-1),text:'昨天',energy:20},{type:'behavior_week',date:date(),energy:10}]");
 assert.deepEqual(a.json('energyLedgerSummary()'),{recovery:2,drain:3,net:-1,count:3,positive:1,negative:1,neutral:1});
 let view=a.run('rhythmView()');assert.match(view,/energy-trend-summary/);assert.match(view,/energy-gridline/);assert.match(view,/onclick="energyLedgerModal\(\)"/);assert.match(view,/3 条记录 · 1 次恢复 · 1 次消耗 · 1 次持平/);assert.doesNotMatch(view,/class="energy-ledger-row"/);
 a.run('energyLedgerModal()');let html=a.run("el('modal').innerHTML");assert.match(html,/测试午餐/);assert.match(html,/测试备课/);assert.match(html,/energyEventForm\('meal'\)/);assert.doesNotMatch(html,/昨天/);
 a.run("state.log=[];energyLedgerModal()");assert.match(a.run("el('modal').innerHTML"),/今日暂无能量记录/);
});

test('rhythm categories default to seasons and reuse energy adjustment without a duplicate archive',()=>{
 const a=app();a.run("page='rhythm';render()");let v=a.run('rhythmView()');
 assert.match(v,/id="rhythm-tab-season"[^>]*aria-pressed="true"/);assert.doesNotMatch(v,/id="rhythm-(?:tab|panel)-body"/);assert.match(v,/id="rhythm-panel-energy"[^>]*hidden/);assert.deepEqual([...v.matchAll(/id="rhythm-tab-(body|season|behavior|energy)"/g)].map(m=>m[1]),['season','behavior','energy']);
 assert.doesNotMatch(v,/rhythmStateArchive\(\)|身心记录档案/);assert.match(v,/<details class="rhythm-energy-adjust"[^>]*ontoggle=/);assert.match(v,/rhythmCycleArchive\(\)|开启周期记录/);
 a.run("el('dayform').unsaved='keep';rhythmSelectTab('energy');rhythmSelectTab('season');rhythmSelectTab('energy')");
 assert.equal(a.run('rhythmTab'),'energy');assert.equal(a.run("el('dayform').unsaved"),'keep');
});
test('season date estimates have unequal ranges and follow configured cycle length',()=>{
 const a=app();
 assert.deepEqual(a.json('rhythmCycleRanges({length:28,bleed:5})'),[{i:0,from:1,to:5},{i:1,from:6,to:11},{i:2,from:12,to:16},{i:3,from:17,to:28}]);
 assert.deepEqual(a.json('rhythmCycleRanges({length:32,bleed:5})').find(x=>x.i===2),{i:2,from:16,to:20});
 assert.equal(a.run('rhythmCycleRanges({length:15,bleed:10})'),null);
 a.run("state.rhythm.cycle={enabled:true,start:addPlanDays(date(),-32),length:32,bleed:5};state.rhythm.days[date()]={...dayRecord(),season:'auto'}");
 assert.equal(a.run('cycleInfo().i'),-1);
});

test('compact behavior charts use three calendar weeks, real amounts, no invented historical zeros',()=>{
 const a=app();a.run("var b={...bdefault(),created:'2026-11-23',rules:[brule({from:'2026-11-23',direction:'reduce',metric:'count',target:2})],entries:[{day:'2026-11-24',count:3},{day:'2026-12-08',count:5}]};state.behaviors=[b]");
 assert.deepEqual(a.json("behaviorWeeklySeries(b,'2026-12-09').map(x=>x.value)"),[3,null,5]);
 a.run("b.reviews=[{week:'2026-11-30',status:'observe',value:0,metric:'count',linked:[]}]");
 assert.deepEqual(a.json("behaviorWeeklySeries(b,'2026-12-09').map(x=>x.value)"),[3,0,5]);
 assert.match(a.run("behaviorCard(b)"),/behavior-compact-card behavior-reduce/);
 assert.match(a.run("behaviorCard(b)"),/aria-expanded="false"/);
 assert.match(a.run("behaviorCard(b)"),/联动设置/);
 a.run("behaviorExpandedId=b.id");assert.match(a.run("behaviorCard(b)"),/aria-expanded="true"/);
});
test('ordinary observation intervals distinguish exact time and date-only records',()=>{
 const a=app();a.run("var n=+new Date(2026,11,9,12),b={...bdefault(),entries:[{day:'2026-12-08',time:+new Date(2026,11,8,8),count:2},{day:'2026-12-09',time:+new Date(2026,11,9,8),count:1}]}");
 assert.deepEqual(a.json("behaviorIntervals(b,n,b.entries)"),{since:'4小时',recent:'1天',average:'1天'});
 a.run("b.entries[0].time=null");
 assert.deepEqual(a.json("behaviorIntervals(b,n,b.entries)"),{since:'4小时',recent:'1天（仅日期）',average:'1天（按日期估算）'});
 a.run("b.entries[1].time=null");assert.equal(a.run("behaviorIntervals(b,n,b.entries).since"),'同一天（仅日期）');
 assert.equal(a.run("behaviorIntervals(b,n,[]).since"),'暂无记录');
});

test('season overview shows actual cycle day without repeating settings',()=>{
 const a=app();
 const html=a.run("rhythmSeasonPanel({enabled:true,length:28,bleed:7},{i:3,day:37,label:'手动标记'},seasonInfo[3],{season:'3'})");
 assert.match(html,/周期第 37 天/);
 assert.doesNotMatch(html,/rhythm-season-range|预计各阶段长度/);
 assert.doesNotMatch(html,/通常 28 天周期|经期 7 天/);
 assert.match(html,/周期设置/);assert.match(html,/第 17–28 天/);
 assert.doesNotMatch(html,/不用于避孕、备孕或诊断/);
 assert.doesNotMatch(a.run("rhythmSeasonPanel({enabled:true,length:28,bleed:7},{i:-1,day:0,label:'请记录月经开始日'},null,{season:'auto'})"),/周期第 0 天|通常 28 天周期/);
 a.run("cycleForm()");assert.match(a.run("el('modal').innerHTML"),/>周期长度</);assert.match(a.run("el('modal').innerHTML"),/>经期长度</);
});

test('character hero follows theme colors while gold XP and wallet retain identity',()=>{
 const a=app(),html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.hero\.character-hero\{background:var\(--light\);color:var\(--ink\);box-shadow:none;border:1px solid var\(--line\)\}/);
 assert.match(html,/\.hero\.character-hero small,\.hero\.character-hero p\{color:var\(--muted\)\}/);
 assert.match(html,/\.character-hero \.bar>span\{background:var\(--gold-gradient\)\}/);assert.match(html,/\.character-hero \.bar\{background:var\(--line\);border:0;height:7px/);assert.match(html,/\.hero\.character-hero:after\{content:none\}/);assert.match(html,/\.hero\.character-hero>\.character-landscape\{position:absolute;z-index:0;right:0;bottom:0;width:49%;height:100%;color:var\(--green\);opacity:\.23;pointer-events:none\}/);assert.match(html,/\.hero\.character-hero>\*\{position:relative;z-index:1\}/);
 assert.match(html,/#wallet\{color:#98702e;background:#f2ebdd\}/);
 const coin=a.run("resourceIcon('coin')");
 for(const theme of ['white','classic','winter','spring','summer','autumn','auto']){
  a.run("state.themeMode="+JSON.stringify(theme));const view=a.run("profileView()");assert.match(view,/class="hero character-hero"/);assert.match(view,/<svg class="character-landscape"[^>]*aria-hidden="true"[^>]*>.*<circle cx="246" cy="29" r="12"\/>/);assert.match(view,/<small>冒险者<\/small>/);assert.doesNotMatch(view,/冒险者 · V/);
  assert.equal(a.run("resourceIcon('coin')"),coin);
 }
});

test('cycle settings use a bounded native date control without altering stored dates',()=>{
 const a=app();a.run("state.rhythm.cycle.start='2026-11-05';cycleForm()");
 const html=a.run("el('modal').innerHTML"),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/class="cycle-date-control"/);
 assert.match(html,/data-empty="false">2026-11-05<\/span>/);
 assert.match(html,/name="start" type="date"[^>]*max="[^"]+"[^>]*value="2026-11-05"/);
 assert.match(html,/oninput="syncJourneyDateControl\(this\)"/);
 assert.match(css,/#cycleform \.cycle-date-control\{[^}]*width:100%[^}]*height:46px/);
 assert.match(css,/#cycleform \.cycle-date-control input\[type=date\]\{[^}]*opacity:0[^}]*width:100%!important/);
 a.run("var v={textContent:'',dataset:{}};syncJourneyDateControl({value:'2026-11-06',previousElementSibling:v})");
 assert.equal(a.run('v.textContent'),'2026-11-06');assert.equal(a.run('state.rhythm.cycle.start'),'2026-11-05');
 a.run("state.rhythm.cycle.start='';cycleForm()");assert.match(a.run("el('modal').innerHTML"),/data-empty="true">未设置/);
});

test('journey switch combines seasonal emoji and consistent state labels',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 a.run("state.rhythm.cycle={enabled:true,start:date(),length:28,bleed:7};state.rhythm.starts=[date()];state.rhythm.ends={};state.rhythm.days[date()]={...dayRecord(),season:'3'}");
 assert.match(a.run('journeyHeaderButton()'),/开启旅程吧<\/span><span class="journey-switch-thumb">❄️<\/span>/);
 for(const [day,icon] of [[1,'❄️'],[8,'🌱'],[14,'🌹'],[23,'🍂']]){
  a.run("state.rhythm.cycle.start=addPlanDays(date(),"+(1-day)+");state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={}");if(day>7)a.run("state.rhythm.ends[state.rhythm.cycle.start]=addPlanDays(state.rhythm.cycle.start,6)");
  assert.ok(a.run('journeyHeaderButton()').includes('class="journey-switch-thumb">'+icon+'</span>'));
 }
 a.run("state.rhythm.cycle.start=addPlanDays(date(),-13);state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={[state.rhythm.cycle.start]:addPlanDays(state.rhythm.cycle.start,6)};state.rhythm.days[date()].wakeTime='06:30'");
 assert.match(a.run('journeyHeaderButton()'),/旅程进行中<\/span><span class="journey-switch-thumb">🌹<\/span>/);
 a.run("state.rhythm.days[date()].sleepTime='22:00'");
 assert.match(a.run('journeyHeaderButton()'),/旅程已结束<\/span><span class="journey-switch-thumb">🌹<\/span>/);
 assert.doesNotMatch(a.run('tasksView()'),/home-season-mark|黄体期/);
 assert.match(css,/\.journey-switch-thumb\{background:transparent;box-shadow:none;border-radius:0;font-size:20px/);
 a.run("state.rhythm.cycle.enabled=false");assert.match(a.run('journeyHeaderButton()'),/class="journey-switch-thumb">✓/);
 a.run('setPlanningDay(addPlanDays(date(),1))');assert.equal(a.run('journeyHeaderButton()'),'');
 assert.match(a.run('homeModeControls()'),/任务管理/);assert.match(a.run('taskManagementTabs()'),/>任务<\/button>.*>收件箱<\/button>/);
});

test('active journey switch inherits current theme colors',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.journey-header-button\.active \.journey-switch-track\{background:var\(--light\);color:var\(--green\);border-color:var\(--accent-border\)\}/);
 assert.match(css,/\.journey-header-button\.active \.journey-switch-thumb\{[^}]*color:var\(--green\)/);
});

test('compact journey switch uses a 13px label without adding a pink theme',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.equal(a.run("themeModeValid('pink')"),false);
 assert.equal(a.run("activeTheme('pink',0)"),'white');
 assert.equal(a.run("activeTheme('auto',2)"),'summer');
 assert.match(css,/\.journey-switch-track\{width:124px;height:34px;--journey-travel:69px\}/);
 assert.match(css,/\.journey-switch-label\{font-size:13px;font-weight:600;left:14px;right:auto;width:65px\}/);
 assert.match(css,/\.journey-header-button.active .journey-switch-label\{left:42px;right:auto\}/);
});

test('home tools use a toolbox icon and retain only calendar and reminders imports',()=>{
 const a=app();
 assert.match(a.run('homeToolsButton()'),/aria-label="导入与工具"/);
 assert.match(a.run('homeToolsButton()'),/<rect x="4" y="7" width="16" height="13"/);
 a.run('homeSources()');const html=a.run("el('modal').innerHTML");
 assert.match(html,/日历导入/);assert.match(html,/苹果提醒事项/);const calendar=a.run('calendarView()');assert.match(calendar,/Google 日历/);assert.match(calendar,/苹果日历/);
 assert.doesNotMatch(html,/journeyBoundaryForm|调整旅程时间|随记/);
});

test('home import toolbox icon uses a more legible 22px size',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.home-tools svg\{width:22px;height:22px\}/);
});

test('energy activities reserve time and separate compact gaps without double counting',()=>{
 const a=app();
 a.run("var b=LifeCalendar.bounds(),at=(h,m=0)=>+new Date(b.day+'T'+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':00'),items=[{start:at(9),end:at(12),cat:0,html:'CLASS'},{start:at(16,5),end:at(16,35),cat:0,html:'NEXT'}],events=[{id:'lunch',type:'energy_event',date:b.day,time:at(12,50),text:'午饭',energy:2},{id:'repair',type:'energy_event',date:b.day,time:at(15,1),energyStartedAt:at(13,26),text:'家庭维修',energy:-1.5}];state.log=events.slice().reverse()");
 assert.deepEqual(a.json('agendaFreeSegments(items,b,events).filter(x=>x.kind==="gap"&&x.start>=at(12)&&x.end<=at(16,5)).map(x=>[(x.end-x.start)/60000])'),[[50],[36],[64]]);
 const html=a.run('agendaTimelineRows(items,b,true,at(18))');
 assert.doesNotMatch(html,/agenda-gap-range/);
 for(const d of ['50分','36分','1小时4分'])assert.ok(html.includes('aria-label="未排程 '+d+'"'));
 assert.equal((html.match(/data-energy-id=/g)||[]).length,2);
 assert.match(html,/家庭维修/);assert.match(html,/1小时35分/);
 assert.match(a.run('agendaGapRow(at(12),at(12,10),b)'),/agenda-gap-short/);
 assert.doesNotMatch(a.run('agendaGapRow(at(12),at(12,10),b)'),/未排程|补录/);
 assert.deepEqual(a.json('agendaGapTicks(at(12),at(18),b).map(t=>t.label)'),['12:00','14:00','16:00','18:00']);
 a.run("var savedNow=Date.now;Date.now=()=>at(18);state.tasks=[]");
 try{assert.equal(a.run('agendaBackfillWindow(b.day,at(13,30),at(14))'),null);assert.ok(a.run('agendaBackfillWindow(b.day,at(12,50),at(13,26))!==null'))}finally{a.run('Date.now=savedNow')}
});

test('fixed calendar rows use boundary ticks, ordinary actual rows keep range without redundant duration',()=>{
 const a=app();
 a.run("var b=LifeCalendar.bounds(),at=(h,m=0)=>+new Date(b.day+'T'+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')+':00'),item={start:at(9),end:at(12),kind:'actual',fixed:true,cat:0,completed:true,html:'<span class=\"agenda-name-line\"><strong>文2</strong><span class=\"agenda-duration\">180 分钟</span></span><span>Google 日历</span>'}");
 const fixed=a.run('agendaTimeRow(item,b)');assert.match(fixed,/class="agenda-task-range">09:00 – 12:00</);assert.doesNotMatch(fixed,/实际时间|180 分钟/);
 assert.deepEqual([...fixed.matchAll(/class="agenda-hour-tick"[^>]*>([^<]+)</g)].map(m=>m[1]),['09:00','12:00']);
 const ordinary=a.run('agendaTimeRow({...item,fixed:false},b)');assert.match(ordinary,/<span>实际<\/span>/);assert.doesNotMatch(ordinary,/180 分钟/);assert.match(ordinary,/>10:00</);
 const gap=a.run('agendaGapRow(at(12),at(12,50),b)');
 assert.match(gap,/aria-label="未排程 50分"/);assert.match(gap,/<small>50分<\/small>/);assert.doesNotMatch(gap,/>未排程</);
 assert.deepEqual(a.json('agendaFixedTicks({...item,start:at(9,15),end:at(12,25)},at(9,15),at(12,25),b).map(x=>x.label)'),['09:15','12:25']);
});

test('gap height distinguishes half-hour and hour gaps while compressing longer spans',()=>{
 const a=app();
 const heights=a.json('[15,30,36,50,59,60,120,240,360].map(n=>agendaGapHeight(n))');
 assert.deepEqual(heights,[20,24,31,52,70,72,90,104,119]);
 assert.ok(heights[4]/heights[1]>2);
 assert.ok(heights[8]<heights[5]*3);
 assert.equal(a.run('agendaGapHeight(10,true)'),7);
 assert.equal(a.run('agendaGapHeight(360,false,9)'),162);
});

test('gap rows enforce computed height and remove fixed margins from adjacent energy markers',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.agenda-gap-row:not\(\.agenda-gap-short\):not\(\.agenda-energy-continuation\)\{height:var\(--gap-height\);min-height:var\(--gap-height\);margin:0;grid-template-rows:minmax\(0,1fr\)/);
 assert.match(css,/\.agenda-energy-event:has\(\+ \.agenda-gap-row\)\{margin-bottom:0\}/);
 assert.match(css,/\.agenda-gap-row \+ \.agenda-energy-event\{margin-top:0\}/);
 assert.match(css,/\.agenda-gap-row:not\(\.agenda-energy-continuation\) \.agenda-gap-add\{height:20px;min-height:20px/);
});

test('gap rows share the moving focus scale while retaining compact base proportions',()=>{
 const a=app();
 a.run("var b=LifeCalendar.bounds(new Date(2099,0,1,12)),n=b.start+12*3600000,m=60000");
 const height=expr=>Number(a.run(expr).match(/--gap-height:(\d+)px/)[1]);
 assert.equal(height("agendaGapRow(n,n+30*m,b)"),24);
 assert.equal(height("agendaGapRow(n,n+30*m,b,false,true,{focusNow:n,hours:[]})"),35);
 assert.equal(height("agendaGapRow(n,n+59*m,b,false,true,{focusNow:n,hours:[]})"),86);
 assert.equal(height("agendaGapRow(n-120*m,n-90*m,b,false,false,{focusNow:n,hours:[]})"),20);
 assert.equal(height("agendaGapRow(n-120*m,n-61*m,b,false,false,{focusNow:n,hours:[]})"),54);
 assert.equal(height("agendaGapRow(n+300*m,n+359*m,b,false,true,{focusNow:n,hours:[]})"),59);
 assert.equal(height("agendaGapRow(n,n+10*m,b,false,true,{focusNow:n,hours:[]})"),10);
 const future=a.run("agendaTimelineRows([],b,false,n)");
 assert.equal(Number(future.match(/--gap-height:(\d+)px/)[1]),a.run("agendaGapHeight(1440,false,13)"));
 const live=a.run("agendaTimelineRows([],b,true,n,{start:n,end:n+30*m,closed:false})");
 assert.match(live,/--gap-height:35px/);
});

test('older timeline entries become denser without shrinking the near-current focus window',()=>{
 const a=app();
 a.run("var b=LifeCalendar.bounds(new Date(2099,0,1,12)),n=b.start+18*3600000,m=60000,item={start:n-540*m,end:n-360*m,fixed:true,completed:true,kind:'actual',cat:0,html:'CLASS'}");
 assert.deepEqual(a.json('[0,60,90,120,300].map(d=>agendaPastDensity(n-d*m,n))'),[1,1,.875,.75,.75]);
 const height=expr=>Number(a.run(expr).match(/--gap-height:(\d+)px/)[1]);
 assert.equal(height("agendaGapRow(n-240*m,n-181*m,b,false,false,{focusNow:n,hours:[]})"),41);
 assert.equal(height("agendaGapRow(n,n+59*m,b,false,true,{focusNow:n,hours:[]})"),86);
 assert.equal(height("agendaGapRow(n-60*m,n-30*m,b,false,false,{focusNow:n,hours:[]})"),a.run("agendaGapHeight(30,false,0,agendaFocusScale(n-60*m,n-30*m,n))"));
 const row=a.run("agendaTimeRow(item,b,null,{focusNow:n})");
 assert.match(row,/data-compact-past="true"/);
 assert.match(row,/--slot-height:77px/);
 assert.doesNotMatch(a.run("agendaTimeRow({...item,start:n,end:n+180*m,completed:false},b,null,{focusNow:n})"),/data-compact-past/);
 const event=a.run("agendaEnergyMarker({id:'old',text:'早饭',time:n-180*m,date:b.day,energy:2},b,null,n)");
 assert.match(event,/data-compact-past="true"/);
});

test('quiet gap duration is the full-width action with an adjacent plus, no repeated action text',()=>{
 const a=app();
 a.run("var savedNow=Date.now;Date.now=()=>+new Date(date()+'T12:00:00');var b=LifeCalendar.bounds(),s=+new Date(b.day+'T09:00:00'),e=s+50*60000,f=+new Date(b.day+'T13:00:00')");
 try{
 const past=a.run('agendaGapRow(s,e,b,false,false)');
 assert.match(past,/class="agenda-gap-add agenda-gap-hit agenda-gap-backfill"/);
 assert.match(past,/aria-label="补录过去时段 · 50分"/);
 assert.match(past,/onclick="openAgendaBackfill\(/);
 assert.match(past,/<small>50分<\/small><span class="agenda-gap-plus" aria-hidden="true">＋<\/span><\/button>/);
 assert.doesNotMatch(past,/>＋ 补录</);
 const future=a.run('agendaGapRow(f,f+50*60000,b,false,true)');
 assert.match(future,/onclick="openAgendaGap\(/);assert.doesNotMatch(future,/>＋ 安排</);
 assert.doesNotMatch(a.run('agendaGapRow(s,e,b,true,false)'),/agenda-gap-hit/);
 assert.doesNotMatch(a.run('agendaGapRow(s,s+5*60000,b,false,false)'),/agenda-gap-hit/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.agenda-gap-row:not\(\.agenda-energy-continuation\) \.agenda-gap-hit\{[^}]*width:100%;height:100%/);
 assert.match(css,/\.agenda-gap-row:not\(\.agenda-energy-continuation\) \.agenda-gap-hit\{-webkit-tap-highlight-color:transparent\}/);
 assert.match(css,/\.agenda-gap-row:not\(\.agenda-energy-continuation\) \.agenda-gap-hit:active\{background:transparent;box-shadow:none\}/);
 assert.match(css,/\.agenda-gap-hit:active \.agenda-gap-plus\{color:var\(--green\);opacity:1\}/);
 assert.match(css,/\.agenda-gap-hit:focus-visible\{outline:2px solid/);
 }finally{a.run('Date.now=savedNow')}
});

test('completed timeline puts recorded EP beside title, hides plan snapshot, opens complete detail',()=>{
 const a=app();a.run("var now0=Date.now;Date.now=()=>+new Date(date()+'T20:00:00');var day=date(),at=t=>+new Date(day+'T'+t+':00');state.tasks=[{id:'read',...quickTaskDraft('背单词',15),done:'',planDay:day,planTime:'17:27',planInbox:false}];complete('read',{minutes:19,energy:-.9,note:'今日随记',actualPlacement:{start:at('17:27'),end:at('17:46'),kind:'actual'}});state.log.push({id:'f1',type:'focus',taskId:'read',date:day,minutes:19})");
 try{
 const before=a.json('state'),html=a.run('agendaTimeRow(agendaTaskItem(state.tasks[0],day),LifeCalendar.bounds())');
 assert.match(html,/实际<\/span> 17:27 – 17:46/);assert.doesNotMatch(html,/17:42|原计划|今天截止/);
 assert.match(html,/<strong>背单词<\/strong><span class="agenda-ep negative">-0.9 EP<\/span>/);
 assert.match(html,/class="agenda-focus-label">.*专注 19 分钟/);assert.equal((html.match(/class="agenda-focus-label"/g)||[]).length,1);assert.doesNotMatch(html,/class="agenda-duration"/);assert.match(html,/onclick="completedTaskOptions\('read'\)"/);
 for(const minutes of [12,0,19]){a.run('state.log.find(l=>l.id==="f1").minutes='+minutes);const current=a.run('agendaTimeRow(agendaTaskItem(state.tasks[0],day),LifeCalendar.bounds())'),historic=a.run('historyTimeline(day)');for(const row of [current,historic]){assert.doesNotMatch(row,/class="agenda-duration"/);if(minutes)assert.match(row,new RegExp('class="agenda-focus-label">.*专注 '+minutes+' 分钟'));else assert.doesNotMatch(row,/agenda-focus-label/);}}

 a.run("state.tasks[0].planTime='09:00';completedTaskOptions('read')");
 const detail=a.run("el('modal').innerHTML");
 for(const value of ['任务详情','17:27 – 17:42','17:27 – 17:46','15 分钟','19 分钟','+4 分钟','专注时长','今日随记','金币','经验','修改完成记录','编辑任务','撤销完成'])assert.ok(detail.includes(value),value);
 assert.equal(a.run('state.log.find(l=>l.type==="task").planSnapshot.start'),a.run("at('17:27')"));
 a.run("state.tasks=[];completionDetail(state.log.find(l=>l.type==='task').id)");
 assert.doesNotMatch(a.run("el('modal').innerHTML"),/撤销完成|编辑任务/);
 }finally{a.run('Date.now=now0')}
});


test('energy event specific feeling is optional, editable, escaped, persisted and never changes EP',()=>{
 const a=app();a.run("state.log=[];var d=date();energyEventForm();var form=el('energy-event-form');form.onsubmit({preventDefault(){},target:{elements:{event:{value:'休息'},feeling:{value:'light-recovery'},amount:{value:''},eventTime:{value:journeyMinute()},eventMode:{value:'point'},eventStart:{value:''},energyNote:{value:'  放松 <测试>  '}}}})");
 assert.equal(a.run('state.log[0].energyNote'),'放松 <测试>');
 const ep=a.run('energyToday().raw'),id=a.run('state.log[0].id');
 a.run('energyEventForm('+JSON.stringify(id)+')');assert.match(a.run("el('modal').innerHTML"),/name="energyNote" rows="2" maxlength="1000"/);assert.match(a.run("el('modal').innerHTML"),/放松 &lt;测试&gt;/);
 const marker=()=>a.run('agendaEnergyMarker(state.log[0],LifeCalendar.bounds(),{before:10,after:11,actual:1})');
 assert.match(marker(),/<div class="agenda-energy-note"><span>具体感受<\/span><p>放松 &lt;测试&gt;<\/p>/);assert.doesNotMatch(marker(),/放松 <测试>/);
 assert.equal(a.run('valid(JSON.parse(JSON.stringify(state)))'),true);a.run('state=JSON.parse(JSON.stringify(state));migrate(state)');assert.equal(a.run('state.log[0].energyNote'),'放松 <测试>');
 const edit=note=>a.run('energyEventPut('+JSON.stringify(id)+',d,"休息",1,"light-recovery",null,undefined'+(note===undefined?'':','+JSON.stringify(note))+')');
 assert.equal(edit(undefined),true);assert.equal(a.run('state.log[0].energyNote'),'放松 <测试>');assert.equal(edit('新的感受'),true);assert.match(marker(),/新的感受/);assert.equal(a.run('energyToday().raw'),ep);
 assert.equal(edit('   '),true);assert.doesNotMatch(marker(),/agenda-energy-note|具体感受/);assert.equal(a.run('energyToday().raw'),ep);
 a.run('delete state.log[0].energyNote');assert.doesNotMatch(marker(),/agenda-energy-note/);
});


test('timeline task EP and independent energy EP follow the updated readable hierarchy',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.agenda-timed-row \.agenda-name-line \.agenda-ep,\.history-untimed \.agenda-name-line \.agenda-ep\{flex:none;font-size:16px;font-weight:650;margin-right:18px\}/);
 assert.match(css,/@media\(max-width:370px\)\{\.agenda-timed-row \.agenda-name-line \.agenda-ep,\.history-untimed \.agenda-name-line \.agenda-ep\{font-size:14px\}\}/);
 assert.match(css,/\.agenda-energy-value\{font-size:16px;font-weight:650/);
 assert.match(css,/--type-energy:16px;/);
 assert.match(css,/\.agenda-energy-summary strong,\.agenda-energy-value\{font-size:var\(--type-energy\)\}/);
});


test('life journal shows seven equal-width filter tabs in a single row without changing other reports',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 a.run("lifeJournal('all')");const html=a.run("el('modal').innerHTML"),tabs=html.match(/<div class="tabs reflect-tabs life-journal-tabs">([\s\S]*?)<\/div>/);
 assert.ok(tabs);assert.deepEqual([...tabs[1].matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(m=>m[1]),['全部','任务','专注','旅程','身心','能量','行为']);
 assert.match(css,/\.reflect-tabs\.life-journal-tabs\{display:grid;grid-template-columns:repeat\(7,minmax\(0,1fr\)\);gap:3px;[^}]*overflow:visible/);
 assert.match(css,/\.life-journal-tabs button\{min-width:0;width:100%;padding:6px 2px;font-size:12px;white-space:nowrap/);
 assert.doesNotMatch(a.run("reflectTabs([['all','全部']],'all',v=>'noop()')"),/life-journal-tabs/);
});


test('inner seasons show phase-specific advice inside card and move disclaimer into cycle settings',()=>{
 const a=app(),before=a.json('state'),titles=['休养与沉淀','探索与萌芽','行动与绽放','收束与整理'];
 for(let i=0;i<4;i++){
  const html=a.run("rhythmSeasonPanel({enabled:true,length:28,bleed:7},{i:"+i+",day:10,label:'手动标记'},seasonInfo["+i+"],{season:'"+i+"'})");
  assert.match(html,/<div class="rhythm-season-advice"><strong>/);assert.ok(html.includes(titles[i]));assert.ok(html.indexOf('rhythm-season-advice')>html.indexOf('seasonwheel'));assert.ok(html.indexOf('rhythm-season-advice')<html.indexOf('rhythm-season-controls'));assert.doesNotMatch(html,/不用于避孕、备孕或诊断/);
 }
 for(const expr of ["rhythmSeasonPanel({enabled:true,length:28,bleed:7},{i:-1,day:0,label:'请记录月经开始日'},null,{season:'auto'})","rhythmSeasonPanel({enabled:false,length:28,bleed:7},{i:-1,day:0,label:'未开启'},null,{season:'auto'})"])assert.doesNotMatch(a.run(expr),/rhythm-season-advice/);
 a.run('cycleForm()');assert.match(a.run("el('modal').innerHTML"),/不用于避孕、备孕或诊断/);assert.match(a.run("el('modal').innerHTML"),/以实际身心感受为准/);assert.deepEqual(a.json('state'),before);
});


test('rhythm opens seasons by default when navigating from another main page',()=>{
 const a=app();a.run("switchPage('rhythm');rhythmSelectTab('energy');switchPage('tasks');switchPage('rhythm')");
 assert.equal(a.run('rhythmTab'),'season');
});


test('saved body state stays in its original panel with actual save time and editable content',()=>{
 const a=app();a.run("state.rhythm.days={};var savedAt=Date.now()");
 assert.match(a.run('rhythmView()'),/id="dayform"/);
 assert.equal(a.run("saveRhythmDay({cap:50,initial:30,notes:'睡眠良好 <记录>',season:'auto'})"),true);
 assert.equal(a.run('dayRecord().stateRecordedAt>=savedAt'),true);
 let html=a.run('rhythmView()');assert.match(html,/rhythm-state-saved-note">睡眠良好 &lt;记录&gt;/);assert.match(html,/记录于 <time datetime="/);assert.match(html,/onclick="rhythmStateEdit\(\)"/);assert.doesNotMatch(html,/id="dayform"/);
 a.run('rhythmStateEdit()');assert.match(a.run('rhythmView()'),/id="dayform"/);assert.match(a.run('rhythmView()'),/睡眠良好 &lt;记录&gt;/);assert.match(a.run('rhythmView()'),/取消编辑/);
 a.run('rhythmStateCancel()');assert.doesNotMatch(a.run('rhythmView()'),/id="dayform"/);
 a.run('delete state.rhythm.days[date()].stateRecordedAt');assert.match(a.run('rhythmView()'),/时间未保存/);
});


test('saved body state recording time is right aligned',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.rhythm-state-saved-time\{text-align:right;/);
});


test('saved body state compresses lower spacing without changing font sizes',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.rhythm-panel \.rhythm-state-panel\.rhythm-state-saved\{padding-bottom:10px\}/);
 assert.match(css,/\.rhythm-state-saved-note\{[^}]*margin-top:5px;padding-top:5px;[^}]*font-size:14px/);
 assert.match(css,/\.rhythm-state-saved-time\{text-align:right;margin-top:3px;font-size:12px/);
});




test('rhythm uses three aligned category tabs and keeps embedded behavior controls',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 a.run("state.rhythm.cycle.enabled=true");
 const v=a.run('rhythmView()');
 assert.match(v,/<details class="rhythm-energy-adjust" id="daily-state-heading"/);assert.doesNotMatch(v,/<div class="card rhythm-state-panel"/);
 assert.doesNotMatch(v,/<h2[^>]*>今日状态<\/h2>|<h2>近期状态记录<\/h2>/);
 assert.match(v,/class="card season-card"[^>]*><div class="rhythm-season-heading"><div class="big">[^<]+<\/div><button type="button" class="ghost" onclick="cycleForm\(\)">周期设置/);
 assert.doesNotMatch(v,/近期变化|<small>本周记录<\/small>/);
 assert.match(v,/<h2>日常观察<\/h2><button type="button" class="primary behavior-create" onclick="behaviorForm\(\)">＋ 新建观察/);
 assert.match(v,/今日能量/);assert.match(a.run('behaviorCompactList()'),/近期变化/);
 assert.match(css,/\.rhythm-panel \.rhythm-state-summary strong,\.rhythm-panel \.rhythm-season-heading \.big,\.rhythm-panel \.behavior-compact-heading h2,\.rhythm-panel \.rhythmcard>\.flex:first-child>strong\{font-size:20px;font-weight:600;/);
 a.run("state.rhythm.cycle.enabled=false");assert.match(a.run('rhythmView()'),/class="rhythm-season-heading"><div class="big">内在四季<\/div><button[^>]*>开启周期记录/);
});


test('rhythm energy header restores full-size icon and season heading follows seasonal color',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.rhythm-panel \.rhythmcard>\.flex:first-child\{align-items:center;gap:10px;margin-bottom:8px\}/);
 assert.match(css,/\.rhythm-panel \.rhythmcard>\.flex:first-child>strong\{display:flex;align-items:center;gap:7px;/);
 assert.match(css,/\.rhythm-panel \.rhythmcard>\.flex:first-child \.resource-ep\{width:30px;height:30px;flex:none\}/);
 assert.match(css,/\.rhythm-season-heading \.big\{[^}]*color:var\(--season,var\(--ink\)\)/);
 for(let i=0;i<4;i++){const panel=a.run("rhythmSeasonPanel({enabled:true,length:28,bleed:5},{i:"+i+",day:10,label:'手动标记'},seasonInfo["+i+"],{season:'"+i+"'})");assert.ok(panel.includes('--season:'+a.run('seasonInfo['+i+'][3]')))}
});


test('behavior energy-event links use exact names and actual duration without duplicating EP or rewards',()=>{
 const a=app();
 a.run("var start=+new Date(date()+'T08:00:00'),end=start+1800000;state.behaviors=[{...bdefault(),id:'exercise',links:[{from:date(),config:blConfig({sources:['energy_event','task'],energyNames:[' 健身 ','午睡'],tags:['运动'],logic:'all'})}]}];var b=state.behaviors[0];state.log=[{id:'gym',type:'energy_event',text:'健身',date:date(),time:end,energyStartedAt:start,energy:-3,energyNote:'舒服'},{id:'nap',type:'energy_event',text:'午睡',date:date(),time:end,energy:0},{id:'other',type:'energy_event',text:'健身准备',date:date(),time:end,energy:-1},{id:'tasklog',type:'task',text:'运动',date:date(),tags:['运动'],minutes:20,energy:-2},{id:'wrong',type:'task',text:'午睡',date:date(),tags:[],minutes:10}]");
 let before=a.json('state');
 assert.deepEqual(a.json("['count','minutes','quantity'].map(m=>behaviorSum(b,date(),date(),m))"),[3,50,0]);
 assert.equal(a.run("blProjected(b).find(e=>e.id==='energy_event:gym').note"),'舒服');
 assert.equal(a.run("blProjected(b).find(e=>e.id==='energy_event:gym').energy"),null);
 assert.deepEqual(a.json('state'),before);
 a.run("state.log[0].time+=600000");assert.equal(a.run("behaviorSum(b,date(),date(),'minutes')"),60);
 a.run("state.log[0].text='跑步'");assert.equal(a.run("behaviorSum(b,date(),date(),'count')"),2);
 a.run("state.log=state.log.filter(x=>x.id!=='nap')");assert.equal(a.run("behaviorSum(b,date(),date(),'count')"),1);
 a.run("b.links[0].config=blConfig({sources:['energy_event','task'],energyNames:['跑步'],logic:'all'})");
 assert.equal(a.run("behaviorSum(b,date(),date(),'count')"),1);
 a.run("b.links[0].config=blConfig({sources:['energy_event'],tags:['运动']})");assert.equal(a.run("blEnabled(b.links[0].config)"),false);
 a.run("b.links[0].config=blConfig({sources:['energy_event'],energyNames:['跑步']});behaviorLinkForm('exercise')");
 assert.match(a.run("el('modal').innerHTML"),/能量事件名称/);assert.match(a.run("el('modal').innerHTML"),/value="energy_event" checked/);
 const restored=app(a.json('state'));assert.equal(restored.run("behaviorSum(state.behaviors[0],date(),date(),'count')"),1);
});
test('energy-event linked history respects backfill and settled weekly snapshots',()=>{
 const a=app();
 a.run("state.log=[{id:'oldnap',type:'energy_event',text:'午睡',date:'2026-11-03',time:+new Date('2026-11-03T14:30:00'),energyStartedAt:+new Date('2026-11-03T14:00:00'),energy:2}];state.behaviors=[{...bdefault(),id:'nap',created:'2026-11-02',resumeFrom:'2026-11-02',rules:[brule({from:'2026-11-02',direction:'observe',metric:'minutes'})]}];var b=state.behaviors[0]");
 assert.equal(a.run("blSet(b,{sources:['energy_event'],energyNames:['午睡']},true)"),true);
 assert.equal(a.run("behaviorSum(b,'2026-11-02','2026-11-08','minutes')"),30);
 a.run("b.reviews.push({week:'2026-11-02',linked:blFreeze(b,'2026-11-02')});state.log=[]");
 assert.equal(a.run("behaviorSum(b,'2026-11-02','2026-11-08','minutes')"),30);
});


test('energy event behavior tags are limited to active observations, support multiple IDs and preserve archived history',()=>{
 const a=app();a.run("state.behaviors=[];state.log=[];var d=date()");assert.equal(a.run('energyEventBehaviorMarkup()'),'');
 a.run("state.behaviors=[{...bdefault(),id:'sport',name:'运动'},{...bdefault(),id:'rest',name:'休息'},{...bdefault(),id:'old',name:'旧行为',archived:true}]");
 const html=a.run('energyEventBehaviorMarkup()');assert.match(html,/value="sport"/);assert.match(html,/value="rest"/);assert.doesNotMatch(html,/旧行为/);
 assert.equal(a.run("energyEventPut('eventa',d,'随意描述',0,'neutral',null,undefined,'',['sport','rest','sport','old','invalid'])"),true);
 assert.deepEqual(a.json('state.log[0].behaviorIds'),['sport','rest']);
 assert.deepEqual(a.json("state.behaviors.map(b=>behaviorSum(b,d,d,'count'))"),[1,1,0]);
 assert.deepEqual(a.json("energyEventBehaviorDefaults('随意描述')"),['sport','rest']);
 a.run("state.behaviors[0].name='锻炼';state.behaviors[1].archived=true");
 assert.deepEqual(a.json("energyEventBehaviorDefaults('随意描述')"),['sport']);
 assert.doesNotMatch(a.run('energyEventBehaviorMarkup(state.log[0])'),/value="rest"/);
 assert.equal(a.run("behaviorSum(state.behaviors[1],d,d,'count')"),1);
 a.run("var form={dataset:{behaviorTouched:'1'},querySelectorAll:()=>[{value:'sport',checked:false}]};var picked=energyEventFormBehaviors(form,state.log[0])");
 assert.deepEqual(a.json('picked'),['rest']);
 assert.equal(a.run("energyEventPut('eventa',d,'修改名称',0,'neutral',null,undefined,'',picked)"),true);
 assert.deepEqual(a.json("state.behaviors.map(b=>behaviorSum(b,d,d,'count'))"),[0,1,0]);
 const restored=app(a.json('state'));assert.deepEqual(restored.json('state.log[0].behaviorIds'),['rest']);
 a.run("state.behaviors.forEach(b=>b.archived=true)");assert.equal(a.run('energyEventBehaviorMarkup(state.log[0])'),'');
});
test('explicit energy behavior selections override name rules without duplicate statistics or new rewards',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'nap',name:'午睡',links:[{from:date(),config:blConfig({sources:['energy_event'],energyNames:['午睡']})}]}];state.log=[];var d=date();var b=state.behaviors[0]");
 a.run("energyEventPut('legacy',d,'午睡',0,'neutral')");
 assert.equal(a.run("behaviorSum(b,d,d,'count')"),1);
 a.run("energyEventPut('selected',d,'午睡',0,'neutral',null,undefined,'',['nap'])");
 assert.equal(a.run("behaviorSum(b,d,d,'count')"),2);
 a.run("energyEventPut('selected',d,'午睡',0,'neutral',null,undefined,'',[])");
 assert.equal(a.run("behaviorSum(b,d,d,'count')"),1);
 assert.deepEqual(a.json("energyEventBehaviorDefaults('午睡')"),[]);
 a.run("energyEventPut('free',d,'随便写',0,'neutral',null,undefined,'',['nap'])");
 assert.equal(a.run("behaviorSum(b,d,d,'count')"),2);
 let before=a.json('state');a.run('blProjected(b)');assert.deepEqual(a.json('state'),before);
 a.run("state.log=state.log.filter(l=>l.id!=='free')");assert.equal(a.run("behaviorSum(b,d,d,'count')"),1);
});


test('compact home calendar places week arrows around month picker and retains seven selectable days',()=>{
 const a=app(),html=a.run('dateStrip()'),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.doesNotMatch(html,/旅程日期/);assert.match(html,/\d{4}年\d{1,2}月/);
 assert.doesNotMatch(html,/前七天|后七天/);assert.ok(html.indexOf('planning-date-chip')<html.indexOf('home-journey-switch-row'));assert.ok(html.indexOf('home-journey-switch-row')<html.indexOf('planning-week-nav'));
 assert.equal((html.match(/aria-pressed=/g)||[]).length,7);
 assert.match(css,/\.planning-date \.planning-week-nav\{display:block\}/);
 a.run('shiftPlanningWeek(1)');assert.match(a.run('dateStrip()'),/回到今天/);
});
test('today shortcut row stays a constant-size summary and keeps task management separate',()=>{
 const a=app();a.run("state.tasks=[{id:'due',...quickTaskDraft('截止任务',30),done:'',planDay:date(),deadline:addPlanDays(date(),1)}];homeMode='timeline'");
 const html=a.run('tasksView()'),css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(html,/home-timeline-shortcuts/);assert.equal((html.match(/onclick="todayPending\(\)"/g)||[]).length,1);assert.match(html,/pending-deadline-count">截止 1/);assert.match(html,/灵活 0/);assert.doesNotMatch(html,/flexible-agenda home-deadlines/);
 assert.match(css,/\.pending-deadline-count\{color:#9b4545/);assert.match(css,/\.pending-shortcut\{display:flex;[^}]*width:100%/);
 assert.doesNotMatch(css,/\.home-timeline-shortcuts:has/);
 a.run("setHomeMode('list')");let view=a.run('tasksView()');assert.match(view,/任务管理/);assert.match(view,/收件箱/);assert.match(view,/返回时间线/);assert.doesNotMatch(view,/home-timeline-shortcuts|today-journey-timeline/);
 a.run("setHomeMode('inbox')");assert.match(a.run('tasksView()'),/待安排|待改期/);assert.doesNotMatch(a.run('tasksView()'),/待办池/);a.run("setHomeMode('timeline')");assert.match(a.run('tasksView()'),/home-timeline-shortcuts/);
});
test('energy event behavior tags follow specific feeling notes',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'sport',name:'运动'}];energyEventForm()");
 const html=a.run("el('modal').innerHTML");assert.ok(html.indexOf('name="energyNote"')<html.indexOf('class="energy-event-behaviors"'));assert.ok(html.indexOf('class="energy-event-behaviors"')<html.indexOf('class="edit-action-bar"'));
});


test('energy custom value entry stays in the feeling heading and toggles its amount field',()=>{
 const a=app(),html=a.run("energyEventFeelingMarkup('',null)");
 assert.match(html,/<legend><span class="energy-event-feeling-heading"><span>这件事让你感觉怎么样？<\/span><label class="energy-event-custom-choice">/);
 assert.equal((html.match(/name="feeling"/g)||[]).length,7);
 assert.ok(html.indexOf('自定义数值')<html.indexOf('class="energy-event-option"'));
 a.run("var f={elements:{feeling:{value:'custom'},amount:{disabled:true,required:false}}};energyEventFeelingChanged(f)");
 assert.equal(a.run("el('energy-event-amount').hidden"),false);assert.equal(a.run('f.elements.amount.required'),true);
 a.run("f.elements.feeling.value='medium-drain';energyEventFeelingChanged(f)");
 assert.equal(a.run("el('energy-event-amount').hidden"),true);assert.equal(a.run('f.elements.amount.disabled'),true);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.energy-event-feeling-heading\{display:flex;align-items:center;justify-content:space-between/);
});


test('behavior link settings use compact condition rows and source-dependent sections',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'sport',name:'运动',links:[{from:date(),config:blConfig({sources:['task'],cats:[1,2],logic:'all'})}]}];behaviorLinkForm('sport')");
 const html=a.run("el('modal').innerHTML");
 assert.match(html,/data-bl-task >/);assert.match(html,/data-bl-energy hidden/);
 assert.equal((html.match(/class="bl-condition-row"/g)||[]).length,4);
 assert.match(html,/七元素<\/span><small data-bl-count>2 项/);
 assert.match(html,/name="cats" value="1" checked/);
 assert.match(html,/name="logic" value="all" checked/);
 assert.doesNotMatch(html,/select name="tasks"|textarea name="energyNames"/);
 a.run("var sections={task:{},energy:{}};var f={querySelectorAll:()=>[{value:'energy_event'}],querySelector:s=>s==='[data-bl-task]'?sections.task:sections.energy};blRefreshSections(f)");
 assert.equal(a.run('sections.task.hidden'),true);assert.equal(a.run('sections.energy.hidden'),false);
});
test('behavior energy history is capped, searchable, retains selected older names and supports arbitrary names',()=>{
 const a=app();a.run("state.log=Array.from({length:45},(_,i)=>({type:'energy_event',text:'活动'+i,recordedAt:i}));state.log.push({type:'energy_event',text:'活动44',recordedAt:100});");
 assert.deepEqual(a.json("blHistoryRows('').map(r=>r[1])"),['活动44','活动43','活动42','活动41','活动40']);
 assert.equal(a.run("blHistoryRows('活动').length"),20);
 assert.deepEqual(a.json("blHistoryRows('活动0')"),[['活动0','活动0']]);
 assert.match(a.run("blHistoryChips(['活动0'])"),/name="energyNames" value="活动0"/);
 assert.match(a.run("blHistoryResults('活动0',['活动0'])"),/aria-pressed="true"/);
 assert.match(a.run("blHistoryResults('新活动',[])"),/添加「新活动」/);
 a.run("state.behaviors=[{...bdefault(),id:'activity',name:'活动',links:[{from:date(),config:blConfig({sources:['energy_event'],energyNames:['活动0']})}]}];behaviorLinkForm('activity')");
 const html=a.run("el('modal').innerHTML");
 assert.match(html,/data-bl-task hidden/);assert.match(html,/data-bl-energy >/);
 assert.equal((html.match(/class="bl-history-result"/g)||[]).length,5);
 assert.match(html,/name="energyNames" value="活动0"/);assert.doesNotMatch(html,/活动39/);
});


test('primary page headings use one title scale and home restores its English subtitle',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 for(const view of ['tasksView','focusView','journeyView','rhythmView','shopView','bagView','profileView']){const html=a.run(view+'()');assert.match(html,/<div class="subtle[^"]*">[^<]+<\/div>/);assert.match(html,/<h1>[^<]+<\/h1>/)}
 assert.match(a.run('tasksView()'),/TODAY’S JOURNEY<\/div><h1>今日旅程<\/h1>/);
 assert.match(css,/main h1\{font-size:29px;line-height:1.25/);
});
test('reward tab buttons are in the title row and product grid precedes the disclaimer',()=>{
 const a=app();let html=a.run('rewardView()');
 assert.match(html,/<h1>心愿商店<\/h1>[\s\S]*?id="wallet"[\s\S]*?class="reward-page-tabs"><div class="reward-header-tabs"/);
 assert.ok(html.indexOf('class="two shopgrid"')<html.indexOf('reward-disclaimer'));
 a.run("chooseRewardTab('bag')");html=a.run('rewardView()');
 assert.match(html,/<h1>我的仓库<\/h1>[\s\S]*?id="wallet"[\s\S]*?class="reward-page-tabs"><div class="reward-header-tabs"/);
 assert.match(html,/aria-pressed="true" onclick="chooseRewardTab\('bag'\)"/);
});
test('behavior setup uses compact choices and automatic count and minute units',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'game',name:'游戏',unit:'分钟',rules:[brule({direction:'reduce',metric:'minutes',target:180,reward:10,xp:5})]}];behaviorForm('game')");
 let html=a.run("el('modal').innerHTML");assert.match(html,/class="behavior-setting-name"/);assert.match(html,/name="metric" value="minutes" checked/);assert.match(html,/data-behavior-unit hidden/);assert.match(html,/data-behavior-target-unit>分钟\/周/);assert.match(html,/data-behavior-rewards >/);assert.match(html,/name="target"[^>]*value="180"/);
 a.run("behaviorForm()");html=a.run("el('modal').innerHTML");assert.match(html,/data-behavior-goal hidden/);assert.match(html,/data-behavior-rewards hidden/);assert.match(html,/name="reward"[^>]*disabled/);
 a.run("var controls={unit:{value:'杯'},metric:{value:'quantity'},direction:{value:'increase'},target:{},reward:{},xp:{},penalty:{},maintain:{}};var nodes={};var form={elements:controls,querySelector:s=>nodes[s]||(nodes[s]={})};behaviorFormRefresh(form)");
 assert.equal(a.run("nodes['[data-behavior-unit]'].hidden"),false);assert.equal(a.run("nodes['[data-behavior-target-unit]'].textContent"),'杯/周');
 a.run("controls.metric.value='minutes';controls.direction.value='observe';behaviorFormRefresh(form)");
 assert.equal(a.run("nodes['[data-behavior-unit]'].hidden"),true);assert.equal(a.run("nodes['[data-behavior-rewards]'].hidden"),true);assert.equal(a.run("nodes['[data-behavior-target-unit]'].textContent"),'分钟/周');assert.equal(a.run('controls.unit.value'),'杯');
});


test('primary page descriptions share the reward introduction typography without adding new copy',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 for(const view of ['journeyView','rhythmView','shopView','bagView','profileView'])assert.doesNotMatch(a.run(view+'()'),/<p class="page-intro">/);
 for(const view of ['tasksView','focusView'])assert.doesNotMatch(a.run(view+'()'),/class="page-intro"/);
 assert.match(css,/main \.page-intro\{font-size:12px;line-height:1.4;margin:3px 0 6px;color:var\(--muted\);font-weight:400\}/);
});


test('historical overview keeps four centered metrics and removes duplicate completed count',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1);state.log=[{id:'abc',type:'task',text:'阅读',date:d,coins:130,xp:106,cat:1,minutes:30}]");
 const html=a.run('historyTimeline(d)');
 assert.match(html,/历史回顾<\/h2><button[^>]*>＋ 补录任务<\/button><\/div>/);assert.doesNotMatch(html,/1 项完成/);
 assert.match(html,/<div class="journey-day-summary"><div><small>完成任务<\/small><strong>1 项<\/strong>/);
 assert.match(html,/<small>剩余能量<\/small>/);assert.match(html,/<small>获得金币<\/small><strong>\+130<\/strong>/);assert.match(html,/<small>获得经验<\/small><strong>\+106 XP<\/strong>/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.history-summary \.journey-day-summary\{grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
 assert.match(css,/\.history-summary \.journey-day-summary strong\{[^}]*text-align:center/);
 assert.match(css,/\.history-summary \.journey-day-summary small\{[^}]*text-align:center/);
});

test('historical next-day sleep marker stays inside the timeline and appears once',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),bb=LifeCalendar.bounds(new Date(d+'T12:00:00'));state.rhythm.days[d]={...state.rhythm.days[d],wakeTime:'07:00',sleepTime:'00:02',sleepNextDay:true};state.log=[{id:'abc',type:'task',text:'阅读',date:d,coins:0,xp:0,cat:1,minutes:30,actualPlacement:{start:bb.start+9*3600000,end:bb.start+9.5*3600000,kind:'actual'}}]");
 const before=a.json('state'),html=a.run('historyTimeline(d)');
 assert.match(html,/24:00/);
 assert.equal((html.match(/class="agenda-marker journey-sleep"/g)||[]).length,1);
 assert.match(html,/次日 00:02<\/span> 🌙 入睡 · 结束旅程<\/button><\/div><\/div><\/section>/);
 assert.ok(html.indexOf('24:00')<html.indexOf('次日 00:02',html.indexOf('class="agenda-timeline"')));
 assert.deepEqual(a.json('state'),before);
 a.run("state.rhythm.days[d].sleepTime='23:48';state.rhythm.days[d].sleepNextDay=false");
 const normal=a.run('historyTimeline(d)');
 assert.equal((normal.match(/class="agenda-marker journey-sleep"/g)||[]).length,1);
 assert.match(normal,/23:48<\/span> 🌙 入睡 · 结束旅程<\/button><\/div><\/div><\/section>/);
 a.run("state.log=[];state.rhythm.days[d].sleepTime='00:02';state.rhythm.days[d].sleepNextDay=true");
 const empty=a.run('historyTimeline(d)');
 assert.equal((empty.match(/class="agenda-marker journey-sleep"/g)||[]).length,1);
 assert.match(empty,/次日 00:02<\/span> 🌙 入睡 · 结束旅程<\/button><\/div><\/div><\/section>/);
});

test('journey sleep timeline marker has no background card',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.agenda-marker\.journey-sleep\{background:transparent\}/);
 assert.doesNotMatch(css,/(?:^|})\s*\.journey-sleep\s*\{[^}]*background/);
 const a=app(),sleep=a.run("journeyTimelineMarker('sleep','23:48')"),wake=a.run("journeyTimelineMarker('wake','07:00')");
 assert.match(sleep,/class="agenda-marker journey-sleep"/);
 assert.match(wake,/class="agenda-marker journey-wake"/);
 for(const marker of [sleep,wake])assert.match(marker,/class="agenda-marker-label journey-marker-edit"/);
});

test('current energy calibration stores a separate correction and never grants rewards or creates activity samples',()=>{
 const a=app();a.run("chooseDailyMode(1);state.log=[];var day=date();state.rhythm.days[day]={...dayRecord(),initial:30,cap:50,adjust:0};energyEventPut('ordinary',day,'上课',-7)");
 const before=a.json('[state.coins,state.xp,state.attr,state.completions,state.focusMinutes,state.tomatoHalfUnits,state.behaviors]');
 assert.equal(a.run("energyCalibrationPut('cal1',day,12,'累了 <测试>')"),true);
 assert.equal(a.run('energyToday().raw'),12);assert.equal(a.run('energyToday().initial'),30);
 assert.equal(a.run('reflectEnergyDay(day).raw'),12);assert.equal(a.run('reflectEnergyDay(day).calibration'),-11);
 assert.equal(a.run('state.log[0].type'),'energy_calibration');assert.equal(a.run('state.log[0].energy'),-11);
 assert.equal(a.run('state.log[0].cat'),undefined);assert.equal(a.run('state.log[0].minutes'),undefined);
 assert.deepEqual(a.json('[state.coins,state.xp,state.attr,state.completions,state.focusMinutes,state.tomatoHalfUnits,state.behaviors]'),before);
 assert.equal(a.run('energyEventRows(day).length'),1);
 assert.equal(a.run('reviewEnergyAtlas(day,day).length'),1);
 assert.equal(a.run('reflectEnergy(7).sources.length'),1);assert.equal(a.run('reflectEnergyDay(day).drain'),7);
 assert.deepEqual(a.json('energyLedgerSummary()'),{recovery:0,drain:7,net:-18,count:2,positive:0,negative:1,neutral:0,calibration:-11,calibrationCount:1});
 assert.match(a.run('energyCurve(energyToday())'),/当前能量校准/);
 assert.equal(app(a.json('state')).run('energyToday().raw'),12);
 assert.equal(a.run("energyCalibrationPut('cal1',day,20)"),false);assert.equal(a.run("energyCalibrationPut('cal2',day,12)"),false);
 assert.equal(a.run("energyCalibrationPut('cal2',day,51)"),false);assert.equal(a.run("energyCalibrationPut('cal2',day,-1)"),false);
 assert.equal(a.run("energyCalibrationPut('cal2',addPlanDays(day,-1),20)"),false);
 assert.equal(a.run("energyCalibrationPut('cal2',day,35)"),true);assert.equal(a.run('energyToday().raw'),35);
 assert.equal(a.run("energyCalibrationDelete('cal2')"),true);assert.equal(a.run('energyToday().raw'),12);
});
test('energy calibration can correct overdraw to zero and respects an individual cap',()=>{
 const a=app();a.run("var day=date();state.rhythm.days[day]={initial:5,cap:25,adjust:0};state.log=[];energyEventPut('drain',day,'活动',-8)");
 assert.equal(a.run('energyToday().raw'),-3);
 assert.equal(a.run("energyCalibrationPut('zero',day,0)"),true);assert.equal(a.run('energyToday().raw'),0);assert.equal(a.run('state.log[0].energy'),3);
 assert.equal(a.run("energyCalibrationPut('high',day,25)"),true);assert.equal(a.run('energyToday().raw'),25);
 assert.equal(a.run("energyCalibrationPut('bad',day,25.1)"),false);
 assert.equal(a.run('reflectEnergyDay(day).raw'),25);assert.equal(a.run('reflectEnergyDay(day).recovery'),0);
});
test('energy calibration form uses the day cap, optional note, explicit confirmation and independent history',()=>{
 const a=app();a.run("chooseDailyMode(1);state.rhythm.days[date()].cap=35;energyCalibrationForm()");
 let html=a.run("el('modal').innerHTML");assert.match(html,/校准当前能量/);assert.match(html,/type="range" name="target"[^>]*max="35"/);assert.match(html,/name="note"/);assert.match(html,/确认校准/);
 assert.match(a.run('compactHomeEnergy([],0,0)'),/onclick="energyCalibrationForm\(\)"/);
 assert.match(a.run('rhythmCard()'),/onclick="energyCalibrationForm\(\)"/);
 a.run("energyCalibrationPut('note',date(),12,'<测试>');energyCalibrationDetail('note')");
 assert.match(a.run("el('modal').innerHTML"),/&lt;测试&gt;/);
 a.run('energyCalibrationHistory()');assert.match(a.run("el('modal').innerHTML"),/能量校准记录/);
});

test('expanded home energy card has one compact row of three actions in the requested order',()=>{
 const a=app(),html=a.run('compactHomeEnergy([],0,0)'),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.doesNotMatch(html,/按实际完成情况记录|energy-calibration-link|校准当前能量/);
 const row=html.match(/<div class="home-energy-actions">([\s\S]*?)<\/div>/)?.[1];assert.ok(row);
 assert.deepEqual([...row.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(m=>m[1]),['调整状态','校准能量','能量与节律 ›']);
 assert.match(row,/onclick="dailyModeForm\(\)"/);assert.match(row,/onclick="energyCalibrationForm\(\)"/);assert.match(row,/onclick="switchPage\('rhythm'\)"/);
 assert.doesNotMatch(html,/aria-label="记录能量变化"/);assert.match(html,/home-energy-caret/);
 assert.match(css,/\.home-energy-actions\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
 assert.match(css,/\.home-energy-detail \.home-energy-actions button\{[^}]*min-height:44px/);
});

test('atlas uses timeline energy event durations, point samples, neutral samples and independent calibration',()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00');state.log=[];state.behaviors=[];state.rhythm.days[day]={initial:30,cap:50,adjust:0};var oldNow=Date.now;Date.now=()=>at('18:00')");
 try{
 assert.equal(a.run("energyEventPut('period',day,'午休',6,'custom','13:00','12:00','安静休息')"),true);
 assert.equal(a.run("energyEventPut('point',day,'午休',2,'custom','14:00',null)"),true);
 assert.equal(a.run("energyEventPut('neutral',day,'午休',0,'neutral','15:00',null)"),true);
 assert.equal(a.run("energyCalibrationPut('cal',day,20,'状态调整')"),true);
 const g=a.json('reviewEnergyAtlas(day,day)[0]');assert.equal(g.name,'午休');assert.equal(g.count,3);assert.equal(g.total,8);assert.equal(g.timedCount,1);assert.equal(g.timedMinutes,60);assert.equal(g.per30,3);assert.equal(g.sources.subjective,3);assert.equal(g.neutral,1);assert.equal(a.run("reviewAtlasClass(reviewEnergyAtlas(day,day)[0],'per30')"),'small');
 assert.equal(a.run('reviewEnergyAtlas(day,day).length'),1);
 a.run("energyAtlas('week','all','per30','subjective')");let html=a.run("el('modal').innerHTML");assert.match(html,/能量事件 3 次/);assert.match(html,/样本不足/);assert.doesNotMatch(html,/状态校准/);a.run('energyReport(30)');assert.match(a.run("el('modal').innerHTML"),/状态校准/);
 a.run("energyAtlasDetail('week','all','per30','subjective',0)");html=a.run("el('modal').innerHTML");assert.match(html,/安静休息/);assert.match(html,/60 分钟/);assert.match(html,/未记录时长/);assert.match(html,/能量事件/);
 assert.equal(a.run("energyEventPut('period',day,'午休',4,'custom','13:00','12:00')"),true);assert.equal(a.run('reviewEnergyAtlas(day,day)[0].per30'),2);
 }finally{a.run('Date.now=oldNow')}
});
test('atlas source filters distinguish feedback, configured focus estimate and unverified old records',()=>{
 const a=app();a.run("var day=date();state.log=[{id:'a',type:'task',date:day,text:'阅读',cat:1,energy:-3,minutes:30,energyModel:1,energyFeedbackLevel:-2},{id:'b',type:'task',date:day,text:'阅读',cat:1,energy:-4,minutes:40},{id:'c',type:'focus',date:day,text:'专注',focusTitle:'阅读',journeyId:'project',cat:1,energy:-2,minutes:20},{id:'d',type:'behavior_activity',date:day,text:'实际活动 · 运动',cat:3,energy:3,minutes:45}];state.behaviors=[]");
 assert.equal(a.run("reviewEnergyAtlas(day,day,'subjective').reduce((s,g)=>s+g.count,0)"),2);
 assert.equal(a.run("reviewEnergyAtlas(day,day,'estimate')[0].total"),-2);
 assert.equal(a.run("reviewEnergyAtlas(day,day,'other')[0].total"),-4);
 const before=a.json('state');a.run("energyAtlas('month','all','total','subjective')");assert.match(a.run("el('modal').innerHTML"),/净合计/);assert.deepEqual(a.json('state'),before);
});
test('journey review shows recorded-only daily trends, energy calibration separately and retained writing',()=>{
 const a=app();a.run("state.log=[];state.journeys=[];state.behaviors=[];state.rhythm.days={};var day=date();state.rhythm.days[day]={initial:30,cap:50,adjust:0};energyCalibrationPut('cal',day,20);state.log.unshift({type:'task',date:day,text:'阅读',cat:1,minutes:30,energy:-2,xp:5,coins:0})");
 const before=a.json('state'),r=a.json("reviewData('month')");assert.equal(r.daily.find(d=>d.day===a.run('day')).minutes,30);assert.equal(r.energy.calibration,-8);assert.equal(r.energy.calibrationCount,1);assert.equal(r.energy.drain,2);assert.equal(r.daily.find(d=>d.day===a.run('day')).raw,20);assert.ok(r.daily.filter(d=>d.day!==a.run('day')).every(d=>d.minutes===null&&!d.known));
 a.run("periodReview('month','xp')");let html=a.run("el('modal').innerHTML");assert.doesNotMatch(html,/>生活发现</);a.run("periodReview('month','xp','effort')");html=a.run("el('modal').innerHTML");assert.match(html,/七境投入/);a.run("periodReview('month','xp','rhythm')");html=a.run("el('modal').innerHTML");assert.match(html,/查看本期能量节律/);assert.doesNotMatch(html,/平均起始|状态校准/);a.run("reviewDailyReport('month','xp')");html=a.run("el('modal').innerHTML");assert.match(html,/每日趋势/);assert.match(html,/空白表示没有时长记录/);a.run("periodReview('month','xp','review')");assert.match(a.run("el('modal').innerHTML"),/我的复盘/);assert.deepEqual(a.json('state'),before);
});

test('compact review and unified energy atlas preserve stored events and calibration separately',()=>{
 const a=app();a.run("var d=date();state.log=[];state.behaviors=[];state.journeys=[];state.rhythm.days[d]={initial:30,cap:50,adjust:0};for(let i=0;i<3;i++){state.log.push({type:'energy_event',id:'r'+i,date:d,text:'散步',energy:4,time:Date.now()},{type:'energy_event',id:'n'+i,date:d,text:'工作',energy:-8,time:Date.now()})}state.log.push({type:'energy_calibration',date:d,id:'c',energy:-3,time:Date.now()})");
 const before=a.json('state');a.run("energyAtlas('30days','all','average','subjective')");let html=a.run("el('modal').innerHTML");
 for(const label of ['本周','近30天','活动能量分布','恢复倾向','消耗倾向','更多统计','能量事件 6 次'])assert.ok(html.includes(label),label);
 assert.match(html,/中位数<\/small><strong class="ep-positive">\+4 EP/);assert.match(html,/中位数<\/small><strong class="ep-negative">[-−]8 EP/);assert.doesNotMatch(html,/平均能量变化/);
 a.run("energyAtlasDetail('30days','all','average','all',0)");assert.match(a.run("el('modal').innerHTML"),/历次能量变化/);
 a.run("periodReview('week')");html=a.run("el('modal').innerHTML");assert.match(html,/review-main-summary/);a.run("periodReview('week','minutes','effort')");html=a.run("el('modal').innerHTML");assert.match(html,/element-donut/);assert.match(html,/每日趋势与逐日记录/);assert.deepEqual(a.json('state'),before);
});

test('report headers and period segments match compact design without altering other dialogs',()=>{
 const a=app(),before=a.json('state');
 a.run("periodReview('week')");let html=a.run("el('modal').innerHTML");
 for(const x of ['review-report-sheet','JOURNEY REFLECTION','review-period-toolbar','review-main-tabs','本周','上周','本月','上月','report-top-summary'])assert.ok(html.includes(x),x);
 assert.match(html,/<option value="week" selected>本周/);
 assert.match(html,/aria-label="统计周期" onchange="periodReview\(this.value,[^"]*minutes[^"]*overview[^"]*\)"/);assert.doesNotMatch(html,/report-date-nav/);
 a.run("periodReview('lastweek')");assert.match(a.run("el('modal').innerHTML"),/<option value="lastweek" selected>上周/);
 a.run("energyAtlas('30days','all','average','subjective')");html=a.run("el('modal').innerHTML");
 for(const x of ['atlas-report-sheet','PERSONAL ENERGY ATLAS','review-period-toolbar','本周','近30天','report-filters'])assert.ok(html.includes(x),x);assert.doesNotMatch(html,/report-metrics/);
 a.run("lifeJournal()");assert.doesNotMatch(a.run("el('modal').innerHTML"),/report-heading/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/JOURNEY REFLECTION/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.report-segments\{display:grid;grid-template-columns:repeat\(var\(--report-columns\),minmax\(0,1fr\)\)/);
 assert.deepEqual(a.json('state'),before);
});

test('energy event suggestions keep multi-character and exact matches during Chinese composition',()=>{
 const a=app();a.run("state.log=[{type:'energy_event',text:'力量训练',recordedAt:1},{type:'energy_event',text:'力量训练课',recordedAt:2},{type:'energy_event',text:'下午力量训练',recordedAt:3},{type:'energy_event',text:'尊巴',recordedAt:4},{type:'energy_event',text:'Zumba',recordedAt:5},{type:'energy_event',text:'ＺＵＭＢＡ',recordedAt:6}];energyEventForm();var input=el('energy-event-name-input'),menu=el('energy-event-suggestions');input.dataset={}");
 assert.deepEqual(a.json("energyEventSuggestions('力量')"),['力量训练课','力量训练','下午力量训练']);
 assert.deepEqual(a.json("energyEventSuggestions('力量训练')"),['力量训练','力量训练课','下午力量训练']);
 assert.deepEqual(a.json("energyEventSuggestions('尊巴')"),['尊巴']);
 assert.deepEqual(a.json("energyEventSuggestions('zumba')"),['ＺＵＭＢＡ']);
 a.run("input.value='力量';energyEventSuggest(input,{isComposing:true})");assert.equal(a.run('menu.hidden'),false);assert.match(a.run('menu.innerHTML'),/力量训练/);
 a.run("input.value='力量训练';energyEventSuggest(input,{isComposing:false})");assert.equal(a.run('menu.hidden'),false);assert.match(a.run('menu.innerHTML'),/力量训练/);
 a.run("energyEventChooseSuggestion({textContent:'力量训练'})");assert.equal(a.run('input.value'),'力量训练');assert.equal(a.run('menu.hidden'),true);
});

test('atlas shows first activity sample immediately and distinguishes empty filters from low samples',()=>{
 const a=app();a.run("var d=date();state.log=[{type:'energy_event',id:'walk',date:d,text:'散步',energy:4,time:Date.now()},{type:'energy_event',id:'work',date:d,text:'备课',energy:-8,time:Date.now()}];state.behaviors=[]");
 const before=a.json('state');a.run("energyAtlas('30days','all','average','subjective')");let html=a.run("el('modal').innerHTML");assert.match(html,/>仍在观察的活动</);assert.match(html,/散步/);assert.match(html,/备课/);assert.match(html,/样本不足/);assert.doesNotMatch(html,/当前周期与筛选下暂无活动能量记录/);assert.match(html,/\+4 EP/);assert.match(html,/[-−]8 EP/);
 a.run("energyAtlas('30days','recovery','average','subjective')");html=a.run("el('modal').innerHTML");assert.match(html,/散步/);assert.doesNotMatch(html,/备课/);
 a.run("energyAtlas('30days','drain','average','subjective')");html=a.run("el('modal').innerHTML");assert.match(html,/备课/);assert.doesNotMatch(html,/散步/);
 a.run("energyAtlas('30days','all','per30')");html=a.run("el('modal').innerHTML");assert.match(html,/没有明确的持续时长/);assert.doesNotMatch(html,/当前周期与筛选下暂无活动能量记录/);
 assert.deepEqual(a.json('state'),before);
});

test('period review removes duplicate atlas link while retaining independent access',()=>{
 const a=app(),before=a.json('state');a.run("periodReview('week','minutes','rhythm')");const html=a.run("el('modal').innerHTML");
 assert.doesNotMatch(html,/onclick="energyAtlas\(/);assert.match(html,/查看本期能量节律/);
 assert.match(a.run('reflectionLinks()'),/onclick="energyAtlas\(\)"/);
 assert.deepEqual(a.json('state'),before);
});

test('element and historical energy reports share header and segmented period style with unchanged data',()=>{
 const a=app(),before=a.json('state');
 a.run("periodReview('month','xp','effort')");let html=a.run("el('modal').innerHTML");
 for(const x of ['review-report-sheet','JOURNEY REFLECTION','review-period-toolbar','本周','上周','本月','上月','report-metrics'])assert.ok(html.includes(x),x);
 assert.match(html,/<option value="month" selected>本月/);
 a.run('energyReport(30)');html=a.run("el('modal').innerHTML");
 for(const x of ['atlas-report-sheet','PERSONAL ENERGY ATLAS','review-period-toolbar','review-period-dates','本周','上周','本月','上月','近30天','能量节律'])assert.ok(html.includes(x),x);
 assert.match(html,/<option value="30days" selected disabled>近30天/);
 assert.deepEqual(a.json('state'),before);
});

test('activity observation uses actual clock and excludes unknown time',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),at=h=>+new Date(d+'T'+h+':00');state.behaviors=[];delete state.rhythm.days[d];state.log=[{id:'a',type:'energy_event',date:d,text:'散步',energy:5,time:at('09:00'),energyStartedAt:at('08:30')},{id:'b',type:'energy_event',date:d,text:'散步',energy:-2,time:at('16:00')},{id:'c',type:'task',date:d,text:'阅读',cat:1,minutes:30,energy:-1,time:at('19:00')},{id:'d',type:'focus',date:d,text:'阅读',cat:1,minutes:30,energy:-1,source:'manual',time:at('19:00')},{id:'e',type:'task',date:d,text:'备课',cat:0,minutes:30,energy:-3,time:at('19:00'),actualPlacement:{start:at('10:00'),end:at('10:30'),kind:'actual'}}]");
 const rows=a.json('reviewEnergySamples(d,d)');assert.equal(rows.find(x=>x.id==='a').timeKind,'range');assert.equal(rows.find(x=>x.id==='b').timeKind,'point');assert.equal(rows.find(x=>x.id==='c').at,null);assert.equal(rows.find(x=>x.id==='d').at,null);assert.equal(rows.find(x=>x.id==='e').at,a.run("at('10:00')"));
 const z=a.json("patternActivityAnalysis(reviewEnergyAtlas(d,d).find(g=>g.name==='散步').samples)");assert.equal(z.stats.median,1.5);assert.equal(z.stats.min,-2);assert.equal(z.stats.max,5);assert.equal(z.timedCount,2);assert.equal(z.slots[0].average,5);assert.equal(z.slots[1].average,-2);assert.equal(z.contextCount,0);
});
test('activity pre-state reconstructs capped ledger with calibration; ambiguous clocks omitted',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),at=h=>+new Date(d+'T'+h+':00');state.behaviors=[];state.rhythm.days[d]={initial:20,cap:30,adjust:0};state.log=[{id:'event',type:'energy_event',date:d,text:'散步',energy:6,time:at('10:00'),energyStartedAt:at('09:00')},{id:'cal',type:'energy_calibration',date:d,energy:-22,time:at('08:30')},{id:'rest',type:'energy_event',date:d,text:'休息',energy:20,time:at('08:00')}]");
 const before=a.json('state'),z=a.json("patternActivityAnalysis(reviewEnergyAtlas(d,d).find(g=>g.name==='散步').samples)");assert.equal(z.contextCount,1);assert.equal(z.bands[0].average,6);assert.equal(z.bands[0].count,1);
 a.run("energyAtlasDetail('30days','all','average','all',reviewEnergyAtlas(atlasPeriod('30days').from,atlasPeriod('30days').to).findIndex(g=>g.name==='散步'))");const html=a.run("el('modal').innerHTML");
 for(const label of ['ACTIVITY ENERGY PROFILE','恢复占比','变化与稳定性','不同时段的能量变化','数据来源与口径'])assert.ok(html.includes(label),label);assert.deepEqual(a.json('state'),before);
 a.run("state.log.push({id:'unknown',type:'task',date:d,energy:-1})");assert.equal(a.run("patternActivityAnalysis(reviewEnergyAtlas(d,d).find(g=>g.name==='散步').samples).contextCount"),0);
 a.run("state.log.pop();state.log.push({id:'tie',type:'energy_event',date:d,energy:1,time:at('09:00')})");assert.equal(a.run("patternActivityAnalysis(reviewEnergyAtlas(d,d).find(g=>g.name==='散步').samples).contextCount"),0);
});

test('rhythm observation excludes default starts, missing ledgers and current unfinished day',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-2),next=addPlanDays(d,1),now=date(),at=(day,h)=>+new Date(day+'T'+h+':00');state.rhythm.days={[d]:{initial:30,cap:50,adjust:0},[next]:{initial:20,cap:50,adjust:0,checkedAt:at(next,'08:00')},[now]:{initial:40,cap:50,adjust:0}};state.log=[{type:'energy_event',date:d,time:at(d,'12:00'),energy:-40},{type:'energy_event',date:now,time:Date.now(),energy:-5}]");
 const before=a.json('state'),r=a.json('patternRhythm(30)');assert.equal(r.initialCount,1);assert.equal(r.initial,20);assert.equal(r.endCount,1);assert.equal(r.end,-10);assert.equal(r.cross[0].count,1);assert.equal(r.cross[0].average,20);assert.equal(r.difference,null);
 a.run('rhythmPatternReport(60)');const html=a.run("el('modal').innerHTML");for(const x of ['能量节律','近30天','逐日能量节律','近期节律变化'])assert.ok(html.includes(x),x);assert.deepEqual(a.json('state'),before);
});
test('focus patterns preserve denominator distinctions and apply filters',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),at=h=>+new Date(d+'T'+h+':00');state.rhythm.days[d]={initial:30,cap:50,adjust:0};state.log=[{id:'a',type:'focus',date:d,text:'专注',focusTitle:'阅读',cat:1,minutes:30,plannedMinutes:25,sessionStartedAt:at('09:00'),sessionEndedAt:at('09:30'),focusMood:'心流',tags:'学习'},{id:'b',type:'focus',date:d,text:'专注',focusTitle:'阅读',cat:1,minutes:10,plannedMinutes:25,sessionStartedAt:at('19:00'),sessionEndedAt:at('19:10'),focusMood:'分心'},{id:'c',type:'focus',date:d,text:'专注',focusTitle:'备课',cat:0,minutes:20,source:'manual',time:at('20:00'),plannedMinutes:25}]");
 const before=a.json('state'),r=a.json('patternFocus(30)');assert.equal(r.count,3);assert.equal(r.minutes,60);assert.equal(r.timedCount,2);assert.equal(r.plannedCount,2);assert.equal(r.achieved,1);assert.equal(r.early,1);assert.equal(r.over,1);assert.equal(r.feedbackCount,2);assert.equal(r.flow,50);assert.equal(r.contextCount,2);assert.equal(a.run("patternFocus(30,{cat:'1',tag:'学习'}).count"),1);
 for(const [tab,label] of [['time','专注时段分布'],['duration','计划时长与目标达成'],['context','专注体验']]){a.run("focusPatternReport(30,'"+tab+"')");const html=a.run("el('modal').innerHTML");assert.ok(html.includes(label));assert.match(html,/ACTIVITY ARCHIVE/)}
 a.run('focusArchive()');assert.match(a.run("el('modal').innerHTML"),/专注规律/);assert.deepEqual(a.json('state'),before);
});

test('focus patterns stay inside archive without duplicate workshop action',()=>{
 const a=app(),before=a.json('state');const html=a.run('focusView()');assert.match(html,/onclick="focusArchive\(\)"/);assert.doesNotMatch(html,/onclick="focusPatternReport\(\)"/);
 a.run('focusArchive()');assert.match(a.run("el('modal').innerHTML"),/onclick="focusPatternReport\(\)"/);a.run('focusPatternReport()');assert.match(a.run("el('modal').innerHTML"),/专注时段分布/);assert.deepEqual(a.json('state'),before);
});

test('compact focus report shows column chart with missing averages, count mode and collapsible controls',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),at=h=>+new Date(d+'T'+h+':00');state.log=[{type:'focus',date:d,text:'专注',focusTitle:'阅读',cat:1,minutes:43,sessionStartedAt:at('14:00'),sessionEndedAt:at('14:43')},{type:'focus',date:d,text:'专注',focusTitle:'备课',cat:0,minutes:11,sessionStartedAt:at('19:00'),sessionEndedAt:at('19:11')}]");
 const before=a.json('state');a.run('focusPatternReport()');let html=a.run("el('modal').innerHTML");assert.match(html,/id="focus-pattern-filters" hidden/);assert.match(html,/class="focus-slot-chart"/);assert.match(html,/专注时段次数柱状图/);assert.match(html,/>0<\/text>/);assert.match(html,/>1<\/text>/);assert.match(html,/<strong>54<\/strong><span>分钟/);assert.match(html,/class="focus-pattern-tabs"/);assert.match(html,/当前可比较样本较少/);assert.doesNotMatch(html,/focus-slot-experience|时段统计指标/);
 a.run("focusPatternReport(30,'time','count')");html=a.run("el('modal').innerHTML");assert.match(html,/专注时段次数柱状图/);assert.match(html,/>0<\/text>/);assert.match(html,/>1<\/text>/);
 a.run("focusPatternToggleFilters(30,'time','count')");html=a.run("el('modal').innerHTML");assert.doesNotMatch(html,/id="focus-pattern-filters" hidden/);assert.match(html,/aria-expanded="true"/);
 a.run("focusPatternFilterChange('cat','1',30,'time','count')");html=a.run("el('modal').innerHTML");assert.match(html,/已筛选 1\/2 次/);assert.match(html,/<strong>43<\/strong><span>分钟/);assert.deepEqual(a.json('state'),before);
});

test('compact focus cards filter exact tags across all history and preserve state',()=>{
 const a=app();a.run("state.log=[{id:'one',type:'focus',date:date(),focusTitle:'甲',minutes:43,tags:'Job，English',note:'想法',focusMood:'分心',cat:0},{id:'two',type:'focus',date:date(),focusTitle:'乙',minutes:11,tags:['job'],cat:1},{id:'three',type:'focus',date:date(),focusTitle:'丙',minutes:25,tags:'Jobless',cat:1},{id:'four',type:'focus',date:date(),focusTitle:'丁',minutes:10,tags:'<tag>',cat:1}]");
 const before=a.json('state');a.run('focusArchive()');let v=a.run("el('modal').innerHTML");assert.match(v,/focus-compact-card/);assert.match(v,/data-tag="Job"/);assert.match(v,/data-tag="&lt;tag&gt;"/);assert.match(v,/focusArchiveSelectTag\(this.dataset.tag\)/);assert.match(v,/focus-compact-edit/);assert.doesNotMatch(v,/转为待办/);assert.match(v,/4 次/);
 a.run("focusQuery='甲';focusArchiveSelectTag('Job')");v=a.run("el('modal').innerHTML");assert.match(v,/2 次 · 54 min/);assert.match(v,/<h3>甲<\/h3>/);assert.match(v,/<h3>乙<\/h3>/);assert.doesNotMatch(v,/<h3>丙<\/h3>/);assert.match(v,/focus-active-tag/);assert.match(v,/exportFocusNotes\(\)/);
 a.run("focusArchiveSelectTag('job')");assert.match(a.run("el('modal').innerHTML"),/4 次/);a.run("focusArchiveSelectTag('English')");assert.match(a.run("el('modal').innerHTML"),/1 次 · 43 min/);a.run('focusArchiveClearTag()');assert.deepEqual(a.json('state'),before);
 a.run("state.log=Array.from({length:205},(_,i)=>({id:'id'+i,type:'focus',date:date(),focusTitle:'专注'+i,minutes:1,tags:'Job'}));focusArchiveSelectTag('Job')");v=a.run("el('modal').innerHTML");assert.match(v,/205 次/);assert.match(v,/已显示 200\/205 条/);a.run('focusArchiveMore()');v=a.run("el('modal').innerHTML");assert.match(v,/<h3>专注204<\/h3>/);assert.doesNotMatch(v,/加载更多/);
});

test('focus history uses life journal layout and the exact timeline clock icon',()=>{
 const a=app();a.run("var l={id:'f',type:'focus',focusTitle:'阅读',date:date(),cat:1,minutes:43,energy:-5,focusMood:'心流',tags:'English',note:'心得',sessionStartedAt:Date.now()-2580000,sessionEndedAt:Date.now(),tomatoHalfUnits:2};state.log=[l]");
 const before=a.json('state'),v=a.run('focusJournalCard(l)'),clock=a.run('timelineClockIcon()');
 assert.match(v,/journal-card life-journal-card focus-compact-card has-edit/);assert.match(v,/life-card-edit focus-compact-edit/);assert.ok(v.includes(clock+'<span>43 min</span>'));assert.match(v,/focus-inline-metrics/);assert.match(v,/focus-inline-tags/);assert.ok(v.indexOf('focus-inline-tags')<v.indexOf('class="journal-note"'));assert.match(v,/EP/);assert.doesNotMatch(v,/focus-compact-duration|转为待办/);assert.deepEqual(a.json('state'),before);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(html,/\.focus-compact-card \.focus-inline-duration,\.focus-compact-card \.focus-inline-reward\{display:inline-flex;align-items:center/);assert.match(html,/\.focus-inline-duration>svg\{display:block;width:13px;height:13px/);
});

test('life journal shares focus cards, filters tags across types and exports filtered notes',()=>{
 const a=app();a.run("var d=date();state.log=[{id:'f',type:'focus',date:d,focusTitle:'阅读',cat:1,minutes:43,energy:-5,focusMood:'心流',tags:'Job',note:'专注心得',sessionStartedAt:Date.now()-2580000,sessionEndedAt:Date.now(),tomatoHalfUnits:2},{id:'t',type:'task',date:d,text:'备课',cat:0,minutes:60,energy:-8,tags:['job'],note:'任务心得'},{id:'x',type:'task',date:d,text:'其他',cat:0,minutes:20,tags:'Jobless',note:'其他心得'}];state.lifeNotes=[{id:'personal',day:d,title:'随笔',note:'随笔心得',tags:['JOB'],cat:null}];");
 const before=a.json('state');a.run("lifeJournal('all')");let html=a.run("el('modal').innerHTML");assert.match(html,/journal-card life-journal-card focus-compact-card has-edit/);assert.ok(html.includes(a.run('timelineClockIcon()')+'<span>43 min</span>'));assert.match(html,/心流/);assert.match(html,/resource-tomato/);assert.match(html,/lifeJournalSelectTag\(this.dataset.tag\)/);assert.match(html,/60 min/);assert.match(html,/EP/);
 a.run("lifeJournal('focus');lifeJournalSelectTag('Job')");assert.equal(a.run('lifeFilter'),'all');assert.equal(a.run('lifeFiltered().length'),3);assert.match(a.run("el('modal').innerHTML"),/3 条手记/);const md=a.run('lifeMarkdown()');assert.match(md,/专注心得/);assert.match(md,/任务心得/);assert.match(md,/随笔心得/);assert.doesNotMatch(md,/其他心得/);a.run("lifeJournalSelectTag('job')");assert.equal(a.run('lifeFiltered().length'),4);assert.deepEqual(a.json('state'),before);
 a.run("lifeJournalSelectTag('Job');focusArchive()");assert.equal(a.run('focusArchiveTag'),'');a.run('lifeJournalClearTag()');
 a.run("state.lifeNotes=Array.from({length:205},(_,i)=>({id:'note'+i,day:d,title:'随笔'+i,note:'正文',tags:['Test'],cat:null}));lifeJournalSelectTag('Test')");assert.match(a.run("el('modal').innerHTML"),/已显示 200\/205 条/);a.run('lifeJournalMore()');assert.match(a.run("el('modal').innerHTML"),/<h3>随笔204<\/h3>/);
});

test('life journal keeps tags beside elements even with secondary details; focus archive retains shared layout',()=>{
 const a=app();a.run("var d=date();state.log=[{id:'t',type:'task',date:d,text:'备课',cat:0,minutes:60,energy:-8,tags:['Job'],note:'任务心得'},{id:'f',type:'focus',date:d,focusTitle:'阅读',cat:1,minutes:43,tags:'job',note:'专注心得',sessionStartedAt:Date.now()-2580000,sessionEndedAt:Date.now()},{id:'m',type:'focus',date:d,focusTitle:'旧记录',cat:1,minutes:15,tags:'Job',note:'旧笔记'},{id:'x',type:'task',date:d,text:'其他',cat:0,tags:'Jobless',note:'其他心得'}];state.lifeNotes=[{id:'p',day:d,title:'随笔',note:'随笔心得',tags:['JOB'],cat:null}]");
 const before=a.json('state'),task=a.run("lifeCard(lifeEntries().find(e=>e.id==='t'))"),personal=a.run("lifeCard(lifeEntries().find(e=>e.id==='p'))"),focus=a.run("lifeCard(lifeEntries().find(e=>e.id==='f'))"),old=a.run("focusJournalCard(state.log[2])");
 for(const v of [task,personal,old]){assert.match(v,/class="journal-tags focus-inline-tags inline-meta-tags"/);assert.doesNotMatch(v,/focus-inline-detail/);assert.ok(v.indexOf('inline-meta-tags')<v.indexOf('focus-inline-metrics'));assert.ok(v.indexOf('inline-meta-tags')<v.indexOf('class="journal-note"'))}
 assert.match(focus,/focus-inline-detail/);assert.match(focus,/inline-meta-tags/);assert.ok(focus.indexOf('inline-meta-tags')<focus.indexOf('focus-inline-metrics'));
 assert.match(task,/lifeJournalSelectTag\(this.dataset.tag\)/);assert.match(personal,/lifeJournalSelectTag\(this.dataset.tag\)/);assert.match(focus,/lifeJournalSelectTag\(this.dataset.tag\)/);assert.match(old,/focusArchiveSelectTag\(this.dataset.tag\)/);
 a.run("lifeJournalSelectTag('Job')");assert.equal(a.run('lifeFiltered().length'),4);assert.doesNotMatch(a.run('lifeMarkdown()'),/其他心得/);a.run('lifeJournalClearTag()');assert.equal(a.run('lifeFiltered().length'),5);a.run("focusArchiveSelectTag('JOB')");assert.match(a.run("el('modal').innerHTML"),/2 次 · 58 min/);a.run('focusArchiveClearTag()');assert.deepEqual(a.json('state'),before);
});

test('behavior association coverage distinguishes observed, confirmed absence, unknown and pre-creation dates',()=>{
 const a=app();a.run("var today='2026-12-12',b={...bdefault(),id:'exercise',name:'尊巴',created:'2026-11-16',resumeFrom:'2026-12-07',rules:[brule({from:'2026-11-16',metric:'count'})],entries:[{id:'a',day:'2026-11-17',count:1,minutes:30,quantity:0},{id:'b',day:'2026-11-24',count:1,minutes:20,quantity:0},{id:'c',day:'2026-12-01',count:1,minutes:20,quantity:0},{id:'d',day:today,count:1,minutes:10,quantity:0}],reviews:[{week:'2026-11-16',status:'observe',metric:'count',value:2,linked:[{id:'energy_event:linked',day:'2026-11-19',count:1,minutes:30,quantity:0,linked:true}]},{week:'2026-11-23',status:'skipped',metric:'count',value:1,linked:[]},{week:'2026-11-30',status:'observe',metric:'count',value:3,linked:[]}],links:[]};state.behaviors=[b]");
 const before=a.json('state'),r=a.json('patternBehaviorCoverage(b,30,today)');assert.deepEqual(r.totals,{occurred:5,absent:5,unknown:17,outside:3});assert.equal(r.comparable,9);assert.equal(r.rows.find(x=>x.day==='2026-11-19').linked,1);assert.equal(r.rows.find(x=>x.day==='2026-11-18').status,'absent');assert.equal(r.rows.find(x=>x.day==='2026-11-25').status,'unknown');assert.equal(r.rows.find(x=>x.day==='2026-12-02').status,'unknown');assert.equal(r.rows.find(x=>x.day==='2026-11-13').status,'outside');assert.equal(r.rows.find(x=>x.day==='2026-12-12').status,'occurred');assert.deepEqual(a.json('state'),before);
 a.run("behaviorAssociationReport('exercise',30)");let v=a.run("el('modal').innerHTML");assert.match(v,/BEHAVIOR ANALYSIS/);assert.match(v,/样本覆盖/);assert.match(v,/确认未进行/);assert.match(v,/情况未知/);assert.match(v,/行为日与对照日/);assert.match(v,/实际能量反馈/);assert.match(v,/逐日样本明细/);a.run("behaviorTrend('exercise')");assert.match(a.run("el('modal').innerHTML"),/behavior-analysis-tabs/);assert.match(a.run("el('modal').innerHTML"),/behaviorAssociationReport\([^)]*exercise[^)]*,30,7\)/);assert.deepEqual(a.json('state'),before);
});

test('smart task matching prioritizes explicit memory, recent exact history and specific keywords',()=>{
 const a=app();a.run("state.tasks=[];state.matchRules=[{id:'a',keywords:'阅读',cat:4,rewardType:'study',level:-1,minutes:30,enabled:true},{id:'b',keywords:'阅读教学资料',cat:0,rewardType:'work',level:-2,minutes:60,enabled:true}]");
 assert.equal(a.run("smartMatch('阅读教学资料').cat"),0);assert.equal(a.run("smartMatch('阅读小说').cat"),4);
 a.run("state.tasks=[{...quickTaskDraft('阅读教学资料',30),id:'old',cat:1,rewardType:'study',matchUpdatedAt:1},{...quickTaskDraft('阅读教学资料',45),id:'new',cat:3,rewardType:'fun',matchUpdatedAt:2}]");
 assert.equal(a.run("smartMatch('阅读教学资料').cat"),3);assert.equal(a.run("rememberTaskMatch(' 阅读教学资料 ',0,'work')"),true);assert.equal(a.run("smartMatch('阅读教学资料').cat"),0);assert.equal(a.run("smartMatch('阅读小说').cat"),4);
 assert.equal(a.run("rememberTaskMatch('阅读教学资料',8,'work')"),false);a.run("save()");const b=app(a.json('state'));assert.equal(b.run("smartMatch('阅读教学资料').source"),'已记住的匹配');assert.equal(b.run("smartMatch('阅读教学资料').cat"),0);b.run('forgetTaskMatch(0)');assert.equal(b.run("smartMatch('阅读教学资料').cat"),3);
});
test('quick match correction drives preview and draft without mutating state until save',()=>{
 const a=app();a.run("state.tasks=[];quickMatchState=null;var f=el('quicktask');f.elements={name:{value:'阅读教学资料'},minutes:{value:'45'}};quickTaskPreview(false)");
 const before=a.json('state');a.run("quickMatchChange('cat','0');quickMatchChange('rewardType','work')");assert.equal(a.run('quickMatchState.remember'),true);assert.equal(a.run('quickTaskCurrentDraft(f,45).cat'),0);assert.equal(a.run('quickTaskCurrentDraft(f,45).rewardType'),'work');assert.equal(a.run('quickTaskCurrentDraft(f,45).minutes'),45);assert.match(a.run("el('quickpreview').innerHTML"),/quick-reward-summary/);assert.match(a.run("el('quickpreview').innerHTML"),/手动调整/);assert.doesNotMatch(a.run("el('quickpreview').innerHTML"),/任务预览|reward-estimate/);
 a.run("quickMatchRemember(false);quickMatchChange('cat','1')");assert.equal(a.run('quickMatchState.remember'),false);assert.deepEqual(a.json('state'),before);a.run("f.elements.name.value='尊巴';quickTaskPreview(true)");assert.equal(a.run('quickTaskCurrentDraft(f,45).cat'),3);assert.equal(a.run('quickMatchState.remember'),false);assert.deepEqual(a.json('state'),before);
});

test('compact task form keeps deadlines independent and duration clear preserves start and date',()=>{
 const a=app();let html=a.run("planningFields({repeat:'once',planDay:date(),deadline:'2099-01-01',planTime:'10:50',minutes:20},'edit')");
 assert.match(html,/class="plan-heading"><strong>时间安排<\/strong>/);assert.equal((html.match(/name="deadline"/g)||[]).length,1);assert.equal((html.match(/name="minutes"/g)||[]).length,1);assert.match(html,/value="current" selected>20 分钟/);assert.match(html,/data-duration-select/);assert.doesNotMatch(html,/data-duration-choice=/);
 a.run("var f={elements:{repeat:{value:'once'},planPlacement:{value:'dated',dataset:{}},planDay:{value:date()},deadline:{value:'2099-01-01'},planTime:{value:'10:50'},minutes:{value:'20',dataset:{}}}};chooseDuration(f,'unknown')");assert.equal(a.run('readTaskMinutes(f)'),null);assert.equal(a.run('readPlanning(f,"once").planTime'),'10:50');assert.equal(a.run('readPlanning(f,"once").deadline'),'2099-01-01');assert.equal(a.run('readPlanning(f,"once").planDay'),a.run('date()'));assert.equal(a.run("scheduleFinishPreview(date(),'10:50',null).text"),'不预设');
 a.run("taskForm(state.tasks[0].id)");html=a.run("el('modal').innerHTML");assert.match(html,/class="task-attribute-grid"/);assert.ok(html.indexOf('name="rewardType"')<html.indexOf('data-planning'));assert.equal((html.match(/name="rewardType"/g)||[]).length,1);assert.match(html,/task-tag-body" hidden/);assert.match(html,/task-editor-reward/);assert.doesNotMatch(html,/任务预览/);
});

test('deadline header uses one compact label, updates on set and clear, and hides for recurring tasks',()=>{
 const a=app();
 let html=a.run("planningFields({repeat:'once',planDay:date(),minutes:20},'edit')");
 assert.match(html,/data-plan-range-label/);
 assert.match(html,/data-plan-range-panel hidden/);
 assert.doesNotMatch(html,/无日期进入待办池；截止日期独立/);
 assert.equal((html.match(/name="deadline"/g)||[]).length,1);
 let dated=a.run("planningFields({repeat:'once',planInbox:true,deadline:date().slice(0,4)+'-12-15'},'edit')");
 assert.match(dated,/截止 12月15日/);
 assert.match(a.run("planningFields({repeat:'daily'},'edit')"),/id="edit-once-plan" hidden/);
 a.run("var dlLabel={textContent:''},dlClear={hidden:true},dlRow={querySelector:s=>s==='[data-deadline-label]'?dlLabel:dlClear};refreshDeadlineHeader(dlRow,date().slice(0,4)+'-12-15')");
 assert.equal(a.run('dlLabel.textContent'),'截止日期 · 12月15日');
 assert.equal(a.run('dlClear.hidden'),false);
 a.run("refreshDeadlineHeader(dlRow,'')");
 assert.equal(a.run('dlLabel.textContent'),'截止日期');
 assert.equal(a.run('dlClear.hidden'),true);
});

test('task editor section headings match the original task name label without restyling inputs',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.field\{[^}]*font-size:13px;font-weight:600/);
 assert.match(css,/#taskform \.plan-heading strong,#taskform \.duration-label,#taskform \.plan-time-heading>span,#taskform \.task-tag-heading>span,#taskform \.reward-settings>summary\{font-size:13px;font-weight:600;color:var\(--ink\)\}/);
});

test('completion plan uses exact saved range, custom derives duration, and only duration mode shows capsule',()=>{
 const a=app();
 a.run("var oldNow=Date.now;Date.now=()=>+new Date(date()+'T12:00:00');state.tasks=[{id:'work',...quickTaskDraft('备课',20),done:'',planDay:date(),planTime:'09:00'}];var f={id:'taskcompletion',dataset:{taskId:'work'},elements:{timeMode:{value:'plan'},actualStart:{value:'09:00'},actualEnd:{value:'09:28'},minutes:{value:'28'}}}");
 try{
  assert.equal(a.run('actualTimeRead(f,false).minutes'),20);
  assert.equal(a.run('f.elements.minutes.value'),'20');
  assert.equal(a.run('actualTimeRead(f,false).actualPlacement.end'),a.run("+new Date(date()+'T09:20:00')"));
  let html=a.run("completionTimeFields(date(),planSnapshot(state.tasks[0]),null,28,'plan','taskcompletion')");
  assert.match(html,/data-actual-minutes hidden/);assert.match(html,/name="minutes"[^>]*value="20"[^>]*readonly/);assert.match(html,/<span>20 分钟<\/span>/);
  html=a.run("completionTimeFields(date(),planSnapshot(state.tasks[0]),null,28,'unknown','taskcompletion')");
  assert.match(html,/class="field actual-minutes-inline" data-actual-minutes >/);assert.match(html,/name="minutes"[^>]*value="28"/);
  assert.match(a.run("completionTimeFields(date(),{day:date(),start:+new Date(date()+'T09:00:00'),end:null},null,28,'plan','taskcompletion')"),/name="timeMode" value="plan"[^>]*disabled/);
  assert.equal(a.run("f.elements.timeMode.value='custom';actualTimeRead(f,false).minutes"),28);
  assert.equal(a.run("f.elements.timeMode.value='unknown';actualTimeRead(f,false).actualPlacement"),null);
 }finally{a.run('Date.now=oldNow')}
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.completion-time \.actual-minutes-inline>input\{[^}]*width:60px;[^}]*height:34px;[^}]*border-radius:999px;text-align:center/);
});

test('focus studio places collapsible draft below rewards and keeps pending records below stats',()=>{
 const a=app(),html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 a.run("state.timer.noteDraft='';state.log=[{id:'pending',type:'focus',date:date(),minutes:20,notePending:true}]");
 const v=a.run('focusView()');
 for(const [first,second] of [['class="focus-subject"','id="clock"'],['id="clock"','class="focus-presets"'],['class="focus-presets"','class="focus-controls"'],['class="focus-controls"','id="focus-reward-line"'],['id="focus-reward-line"','专注随手记'],['专注随手记','class="focus-stats"'],['class="focus-stats"','补充最近的专注记录']]){assert.ok(v.indexOf(first)>=0&&v.indexOf(first)<v.indexOf(second))}
 assert.match(v,/class="focus-note-fold">/);
 assert.match(v,/oninput="focusDraft\(this\.value\);[^"]*data-focus-note-status[^"]*"/);
 const handler=v.match(/<textarea[^>]*aria-label="专注随手记"[^>]*oninput="([^"]+)"/)[1];
 const status={textContent:''},input={value:'输入灵感',closest(selector){assert.equal(selector,'details');return {querySelector(s){assert.equal(s,'[data-focus-note-status]');return status}}}};
 const invoke=new Function('focusDraft',handler);invoke.call(input,value=>a.run('focusDraft('+JSON.stringify(value)+')'));
 assert.equal(a.run('state.timer.noteDraft'),'输入灵感');assert.equal(status.textContent,'已有草稿');
 input.value='';invoke.call(input,value=>a.run('focusDraft('+JSON.stringify(value)+')'));
 assert.equal(a.run('state.timer.noteDraft'),'');assert.equal(status.textContent,'选填');
 assert.match(html,/\.focus-reward-line\{font-size:12px;[^}]*margin-bottom:8px/);
 a.run("focusDraft('保留灵感')");assert.match(a.run('focusView()'),/focus-note-fold">[\s\S]*已有草稿/);assert.match(a.run('focusView()'),/保留灵感/);
});

test('journey footprints precede collapsible active projects; seed summary follows real garden state without revealing mature form',()=>{
 const a=app();
 a.run("state.journeys=[{...journeyDefault('First'),id:'first',total:12,baseline:3},{...journeyDefault('Recent'),id:'recent',plant:'phoenix',total:10,baseline:5,records:[{day:date(),minutes:30,quantity:1}]},{...journeyDefault('Rest'),id:'rest',paused:true,total:10},{...journeyDefault('Done'),id:'done',total:10,baseline:10}]");
 const before=a.json('state'),view=a.run('journeyView()');
 for(const [x,y] of [['class="reward-header-tabs journey-header-tabs"','旅程足迹'],['旅程足迹','长期项目'],['长期项目','data-journey-fold="first"'],['data-journey-fold="recent"','休养中的旅程']])assert.ok(view.indexOf(x)>=0&&view.indexOf(x)<view.indexOf(y));
 assert.match(view,/2 个进行中/);assert.match(view,/data-journey-fold="first" data-fold-open="false"/);assert.match(view,/data-journey-fold="recent" data-fold-open="true" open/);
 const summaries=[...view.matchAll(/<summary class="journey-fold-summary">[\s\S]*?<\/summary>/g)].map(x=>x[0]);assert.equal(summaries.length,2);
 assert.match(summaries[0],/向日葵 · <strong>展叶<\/strong>/);assert.match(summaries[1],/不死鸟 · <strong>成形<\/strong>/);assert.doesNotMatch(summaries[1],/生机盎然|状态稳定/);assert.doesNotMatch(summaries.join(''),/🌻|🐦‍🔥/);
 assert.match(view,/garden-minimal/);assert.match(view,/journeyStart\('recent'\)/);assert.match(view,/journeyForm\('recent'\)/);assert.match(view,/成长花园/);
 a.run("journeyFoldPreferences().set('first',true);journeyFoldPreferences().set('recent',false);journeySaveFolds();journeyFoldPrefs=null");
 assert.match(a.run('journeyView()'),/data-journey-fold="first" data-fold-open="true" open/);assert.match(a.run('journeyView()'),/data-journey-fold="recent" data-fold-open="false"/);assert.deepEqual(a.json('state'),before);
});
test('journey bulk folding changes only display preferences and survives subsequent rendering',()=>{
 const a=app();a.run("state.journeys=[{...journeyDefault('One'),id:'one',total:10},{...journeyDefault('Two'),id:'two',total:10}];var cards=[{open:true,dataset:{journeyFold:'one',foldOpen:'true'}},{open:false,dataset:{journeyFold:'two',foldOpen:'false'}}],btn={textContent:'',closest:()=>root},root={querySelector:()=>btn,querySelectorAll:()=>cards}");
 a.run('journeyFoldAll(btn)');assert.deepEqual(a.json('cards.map(c=>c.open)'),[false,false]);assert.equal(a.run('btn.textContent'),'全部展开');
 a.run('journeyFoldAll(btn)');assert.deepEqual(a.json('cards.map(c=>c.open)'),[true,true]);assert.equal(a.run('btn.textContent'),'全部折叠');
 a.run('journeyFoldPrefs=null');assert.match(a.run('journeyView()'),/data-journey-fold="two" data-fold-open="true" open/);
});

test('journey uses reward-style header actions and a collapsed-only seed footer',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 a.run("state.journeys=[{...journeyDefault('Speakout'),id:'one',total:8,baseline:6}]");
 const v=a.run('journeyView()');
 assert.match(v,/<h1>我的旅程<\/h1>[\s\S]*?<div class="reward-header-tabs journey-header-tabs"><button type="button" onclick="gardenDex\(\)">生物图鉴 <span>\d+\/94<\/span><\/button><button type="button" onclick="gardenShop\(\)">种子商店<\/button>/);
 assert.doesNotMatch(v,/class="garden-tools"/);
 const summary=v.match(/<summary class="journey-fold-summary">[\s\S]*?<\/summary>/)[0];
 assert.ok(summary.indexOf('role="progressbar"')<summary.indexOf('class="journey-seed-summary"'));
 assert.match(summary,/class="journey-seed-summary"><small>向日葵 · <strong>生长<\/strong><\/small>/);assert.doesNotMatch(summary,/本周暂无记录|生长 4\/6/);
 assert.match(css,/\.journey-fold-card\[open\]>\.journey-fold-summary>\.journey-seed-summary\{display:none\}/);
 assert.match(css,/\.journey-fold-summary \.journey-seed-health\{margin-left:auto\}/);
 assert.match(v,/garden-minimal/);
});

test('inventory uses unified counts, compact available cards and collapsed reverse-date history without mutating rewards',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 a.run("state.inventory=[{id:'old',name:'较早记录',icon:'🎬',used:true,usedDate:'2026-12-01'},{id:'gift',name:'咖啡时光',icon:'☕',desc:'享受饮品',used:false},{id:'new',name:'最近记录',icon:'📚',used:true,usedDate:'2026-12-10'},{id:'same',name:'同日后用',icon:'🌿',used:true,usedDate:'2026-12-10'}]");
 const before=a.json('state'),v=a.run('bagView()');
 assert.match(v,/class="journey-review-summary reward-bag-counts"><div><small>待使用<\/small><strong>1 <span>件<\/span><\/strong><\/div><div><small>已享受<\/small><strong>3/);
 assert.match(v,/class="reward-bag-heading"><h2>可用物品<\/h2><small>1 件/);
 assert.match(v,/class="card flex reward-bag-item"/);assert.match(v,/onclick="useItem\('gift'\)">使用/);assert.match(v,/<details class="reward-bag-history"><summary>/);
 assert.ok(v.indexOf('同日后用')<v.indexOf('最近记录')&&v.indexOf('最近记录')<v.indexOf('较早记录'));
 assert.equal((v.match(/class="reward-history-row"/g)||[]).length,3);
 assert.match(css,/\.reward-bag-item \.shopicon\{width:38px;height:38px/);
 assert.deepEqual(a.json('state'),before);
 a.run('state.inventory=[]');const empty=a.run('bagView()');assert.match(empty,/仓库暂时空空的/);assert.match(empty,/暂无记录/);
});

test('compact wishlist cards put the name beside the icon and price beside a separate redemption button',()=>{
 const a=app(),html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 a.run("state.coins=50;state.shop=[{id:'a',name:'完整的较长商品名称',icon:'🎮',desc:'完整的商品说明',price:45},{id:'b',name:'高价奖励',icon:'📚',desc:'说明',price:100000}]");
 const before=a.json('state'),v=a.run('shopView()');
 assert.match(v,/<div class="shopcard-head"><div class="shopicon" aria-hidden="true">🎮<\/div><h3>完整的较长商品名称<\/h3><button class="ghost shop-edit"/);
 assert.match(v,/<\/button><\/div><p>完整的商品说明<\/p><div class="shopcard-footer"><span class="shop-price">[\s\S]*?45<\/span><button class="shop-redeem"  onclick="buy\('a'\)">兑换<\/button><\/div>/);
 assert.match(v,/100000<\/span><button class="shop-redeem" disabled onclick="buy\('b'\)">兑换/);
 assert.match(html,/\.shopgrid \.shopcard \.shopicon\{width:34px;height:34px/);
 assert.match(html,/\.shopcard-footer\{[^}]*flex-wrap:wrap/);
 assert.match(html,/\.shopgrid \.shopcard \.shop-redeem\{[^}]*width:auto/);
 assert.deepEqual(a.json('state'),before);assert.match(a.run('bagView()'),/reward-bag-history/);
});

test('audit: timeline completion and timed energy events propagate through review, elements, atlas and behavior projections without duplication',()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.log=[];state.tasks=[];state.journeys=[];state.behaviors=[{...bdefault(),id:'one'},{...bdefault(),id:'two'}];state.rhythm.days[day]={initial:30,cap:50,adjust:0}");
 try{
  assert.equal(a.run("backfillAgendaTask(day,at('09:00'),at('10:00'),'','备课',60,'09:00',true,-1)"),true);
  assert.equal(a.run("energyEventPut('rest',day,'午休',6,'custom','13:00','12:00','休息',['one','two'])"),true);
  assert.equal(a.run("energyEventPut('point',day,'散步',2,'custom','15:00',null)"),true);
  assert.equal(a.run("energyEventPut('zero',day,'阅读',0,'neutral','16:00','15:30')"),true);
  assert.equal(a.run("energyCalibrationPut('cal',day,20)"),true);
  assert.equal(a.run("reflectElements(day,day).totalMinutes"),150);
  assert.equal(a.run("reflectElements(day,day).values[7].minutes"),90);
  assert.equal(a.run("reviewData('week').daily.find(x=>x.day===day).minutes"),150);
  assert.equal(a.run("reviewData('week').current.totalTasks"),1);
  assert.equal(a.run("reviewData('week').focusMinutes"),0);
  assert.equal(a.run("reviewEnergyAtlas(day,day).find(g=>g.name==='午休').timedMinutes"),60);
  assert.equal(a.run("reviewEnergyAtlas(day,day).find(g=>g.name==='午休').per30"),3);
  assert.equal(a.run("reviewEnergyAtlas(day,day).find(g=>g.name==='阅读').neutral"),1);
  assert.equal(a.run("reviewEnergyAtlas(day,day).some(g=>g.name==='当前能量校准')"),false);
  assert.equal(a.run("reflectEnergyDay(day).raw"),20);
  assert.equal(a.run("energyToday().raw"),20);
  assert.equal(a.run("reviewData('week').energy.calibrationCount"),1);
  assert.equal(a.run("state.behaviors.every(b=>blProjected(b).find(e=>e.id==='energy_event:rest').minutes===60)"),true);
  assert.equal(a.run("energyEventPut('rest',day,'午休',4,'custom','13:00','12:30')"),true);
  assert.equal(a.run("reflectElements(day,day).totalMinutes"),120);
  assert.equal(a.run("reviewEnergyAtlas(day,day).find(g=>g.name==='午休').timedMinutes"),30);
  assert.equal(a.run("reviewEnergyAtlas(day,day).find(g=>g.name==='午休').per30"),4);
  const before=a.json('state');a.run("periodReview('week');energyAtlas('week','all','average','subjective');rhythmPatternReport(30)");
  assert.deepEqual(a.json('state'),before);
  a.run("energyEventDelete('rest')");assert.equal(a.run("reflectElements(day,day).totalMinutes"),90);
  assert.equal(a.run("reviewEnergyAtlas(day,day).some(g=>g.name==='午休')"),false);
  assert.equal(a.run("state.behaviors.every(b=>!blProjected(b).some(e=>e.id==='energy_event:rest'))"),true);
  const b=app(a.json('state'));assert.equal(b.run("reflectElements(date(),date()).totalMinutes"),90);
  assert.equal(b.run("reflectEnergyDay(date()).raw"),a.run("energyToday().raw"));
 }finally{a.run('Date.now=oldNow')}
});
test('audit: duration-only records do not establish an activity clock or pre-activity energy context',()=>{
 const a=app();a.run("var day=addPlanDays(date(),-1),at=h=>+new Date(day+'T'+h+':00');state.rhythm.days[day]={initial:20,cap:50,adjust:0};state.log=[{id:'event',type:'energy_event',date:day,text:'午休',energy:5,time:at('12:30'),energyStartedAt:at('12:00')},{id:'task',type:'task',date:day,text:'工作',energy:-3,minutes:30,time:at('11:00'),actualPlacement:null}]");
 assert.equal(a.run("patternLedgerAt(state.log[1])"),null);
 assert.equal(a.run("patternActivityAnalysis(reviewEnergyAtlas(day,day).find(g=>g.name==='午休').samples).contextCount"),0);
 a.run("state.log[1].actualPlacement={start:at('10:00'),end:at('10:30'),kind:'actual'}");
 assert.equal(a.run("patternActivityAnalysis(reviewEnergyAtlas(day,day).find(g=>g.name==='午休').samples).contextCount"),1);
 a.run("state.log.push({id:'manual',type:'focus',source:'manual',date:day,energy:-2,time:at('11:30'),minutes:20})");
 assert.equal(a.run("patternActivityAnalysis(reviewEnergyAtlas(day,day).find(g=>g.name==='午休').samples).contextCount"),0);
});
test('audit: new system estimates retain provenance and explicit feedback is not mislabeled',()=>{
 const a=app();a.run("state.log=[];state.tasks=[{id:'estimated',...quickTaskDraft('预估任务',30),done:''},{id:'felt',...quickTaskDraft('真实感受',30),done:''}];var day=date()");
 assert.equal(a.run("complete('estimated',{minutes:30,calibrate:false})"),true);
 assert.equal(a.run("complete('felt',{minutes:30,...completionEnergyResult(state.tasks[1],30,'-1')})"),true);
 assert.equal(a.run("reviewEnergySamples(day,day).find(x=>x.name==='预估任务').source"),'estimate');
 assert.equal(a.run("reviewEnergySamples(day,day).find(x=>x.name==='真实感受').source"),'subjective');
 const b=app(a.json('state'));assert.equal(b.run("reviewEnergySamples(date(),date()).find(x=>x.name==='预估任务').source"),'estimate');
});

test('delete confirmations identify the record and cancel without changing tasks, energy, rewards or reports',()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.tasks=[{id:'repeat',...quickTaskDraft('每日阅读',30,'daily'),done:''}];state.log=[];state.rhythm.days[day]={initial:30,cap:50,adjust:0};energyEventPut('rest',day,'午休',5,'custom','13:00','12:00')");
 try{
  const before=a.json('state'),raw=a.storage.get('lifequest-v1'),prompts=[];a.context.confirm=q=>{prompts.push(q);return false};
  assert.equal(a.run("deleteTask('repeat')"),false);assert.equal(a.run("energyEventDelete('rest')"),false);
  assert.match(prompts[0],/每日阅读/);assert.match(prompts[0],/重复任务/);assert.match(prompts[1],/午休/);assert.match(prompts[1],/60 分钟/);assert.match(prompts[1],/\+5 EP/);
  assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);
  a.context.confirm=()=>true;assert.equal(a.run("deleteTask('repeat')"),true);assert.equal(a.run("energyEventDelete('rest')"),true);assert.equal(a.run('state.tasks.length'),0);assert.equal(a.run('energyEventRows(day).length'),0);assert.equal(a.run('energyToday().raw'),30);
 }finally{a.run('Date.now=oldNow')}
});

test('Drive cleanup retains the latest twenty, seven-day grace, head and original parent integrity',()=>{
 const a=app();a.run("var rev=n=>n.toString(16).padStart(32,'0'),df=(n,p,day)=>({id:'f'+n,createdTime:day,appProperties:{rev:rev(n),p:p?rev(p):''}}),cloud=Array.from({length:25},(_,i)=>df(i+1,i,'2026-11-01T00:00:00Z')),now=Date.parse('2026-12-12T00:00:00Z'),base=rev(25)");
 assert.equal(a.run('driveCleanupPlan(driveGraph(cloud),base,now).rows.length'),5);
 assert.equal(a.run('driveCleanupPlan(driveGraph(cloud),rev(24),now).rows.length'),0);
 a.run("cloud[1].appProperties.cut=rev(1)");assert.equal(a.run("driveGraph(cloud).heads[0].rev"),a.run('base'));
 a.run('cloud.shift()');assert.equal(a.run("driveGraph(cloud).heads[0].rev"),a.run('base'));assert.equal(a.run("driveGraph(cloud).all.find(x=>x.rev===rev(2)).parents[0]"),a.run('rev(1)'));
 assert.equal(a.run("driveAutoDecision(driveGraph(cloud),rev(1),true)"),'unbound');
 a.run("cloud[0].appProperties.cut=''");assert.throws(()=>a.run('driveGraph(cloud)'));
 a.run("cloud[0].appProperties.cut=rev(1);cloud[0].createdTime='2026-12-10T00:00:00Z'");assert.equal(a.run('driveCleanupPlan(driveGraph(cloud),base,now).rows.length'),0);
 a.run("cloud.push(df(26,24,'2026-12-11T00:00:00Z'))");assert.equal(a.run('driveCleanupPlan(driveGraph(cloud),base,now).rows.length'),0);
});
test('Drive cleanup performs verified root deletion only, cancellation and failed checkpoint leave files intact',async()=>{
 const a=app();a.run("var rev=n=>n.toString(16).padStart(32,'0'),cloud=Array.from({length:21},(_,i)=>({id:'f'+(i+1),createdTime:'2020-01-01T00:00:00Z',appProperties:{rev:rev(i+1),p:i?rev(i):''}})),base=rev(21),ops=[],failPatch=false;driveSetBase(base);driveSession.token='test';driveSession.expires=Date.now()+600000;save();driveList=async()=>{driveSession.files=cloud;driveSession.checked=true;return driveGraph(cloud)};driveRead=async()=>JSON.parse(JSON.stringify(state));driveFetch=async(path,opt)=>{ops.push(opt.method);let id=path.split('/').pop().split('?')[0],f=cloud.find(x=>x.id===id);if(opt.method==='PATCH'){if(failPatch)throw Error('network');Object.assign(f.appProperties,JSON.parse(opt.body).appProperties);return {json:async()=>f}}if(opt.method==='DELETE'){cloud=cloud.filter(x=>x.id!==id);return {}}throw Error('unexpected')};driveView()");
 a.context.confirm=()=>false;await a.run('driveCleanup()');assert.equal(a.run('cloud.length'),21);assert.equal(a.run('ops.length'),0);
 a.context.confirm=()=>true;a.run('failPatch=true');await a.run('driveCleanup()');assert.equal(a.run('cloud.length'),21);assert.deepEqual(a.json('ops'),['PATCH']);
 a.run('failPatch=false;ops=[]');await a.run('driveCleanup()');assert.equal(a.run('cloud.length'),20);assert.deepEqual(a.json('ops'),['PATCH','DELETE']);assert.equal(a.run('driveGraph(cloud).heads[0].rev'),a.run('base'));assert.equal(a.run('driveBase()'),a.run('base'));
});

test('linked energy events and tasks advance the same project without duplicate global time or rewards',()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.log=[];state.behaviors=[];state.journeys=[{...journeyDefault('阅读'),id:'read',unit:'分钟',total:1000,dailyMinutes:120}];state.tasks=[{...quickTaskDraft('阅读任务',30),id:'taskread',done:'',linkedJourneyId:'read'}];var p=state.journeys[0]");
 try{
  const rewards=a.json('[state.coins,state.xp,state.focusMinutes]');
  assert.equal(a.run("energyEventPut('readone',day,'看书',3,'custom','10:00','09:00','',[],'read')"),true);
  assert.equal(a.run("journeyDailyMinutes(p)"),60);assert.equal(a.run('jdone(p)'),60);assert.deepEqual(a.json('[state.coins,state.xp,state.focusMinutes]'),rewards);
  assert.equal(a.run("journeyEventDefault('看书')"),'read');
  assert.equal(a.run("complete('taskread',{minutes:30,energy:-2})"),true);
  assert.equal(a.run('jdone(p)'),90);assert.equal(a.run('journeyDailyMinutes(p)'),90);assert.equal(a.run('reflectElements(day,day).totalMinutes'),90);assert.equal(a.run('p.records.length'),0);
  assert.match(a.run('journeyView()'),/90 \/ 120 分钟/);a.run("journeyHistory('read')");assert.match(a.run("el('modal').innerHTML"),/journey-history-activity-grid/);a.run("journeyHistoryActivity('read','看书')");assert.match(a.run("el('modal').innerHTML"),/能量事件/);
  assert.equal(a.run("energyEventPut('readone',day,'看书',3,'custom','10:00','09:30')"),true);assert.equal(a.run('jdone(p)'),60);
  assert.equal(a.run("energyEventPut('point',day,'看书',0,'neutral','11:00',null,'',[],'read')"),true);assert.equal(a.run('jdone(p)'),60);
  const b=app(a.json('state'));assert.equal(b.run('jdone(state.journeys[0])'),60);
  a.run("energyEventDelete('readone')");assert.equal(a.run('jdone(p)'),30);assert.equal(a.run('reflectElements(day,day).totalMinutes'),30);
  a.run("var lid=state.log.find(l=>l.taskId==='taskread').id;editCompletion(lid,{minutes:20,energy:-2,note:'',calibrate:false})");assert.equal(a.run('jdone(p)'),20);
  a.run("undoCompletion('taskread',lid)");assert.equal(a.run('jdone(p)'),0);
 }finally{a.run('Date.now=oldNow')}
});
test('journey source links use historical quantity modes, allow unbinding and preserve other project records',()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.log=[];state.journeys=[{...journeyDefault('教材'),id:'book',unit:'小节',total:10}];var p=state.journeys[0]");
 try{assert.equal(a.run("energyEventPut('read',day,'教材',2,'custom','10:00','09:00','',[],'book',0.5)"),true);assert.equal(a.run('jdone(p)'),.5);assert.equal(a.run('journeyDailyMinutes(p)'),60);
 assert.equal(a.run("energyEventPut('read',day,'教材',2,'custom','10:00','09:00','',[],'')"),true);assert.equal(a.run('jdone(p)'),0);assert.equal(a.run('reflectElements(day,day).totalMinutes'),60);
 }finally{a.run('Date.now=oldNow')}
});

test('journey links validate before settlement, retain undo drafts and avoid hourly rounding drift',()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.log=[];state.journeys=[{...journeyDefault('读书'),id:'read',unit:'小时',total:100}];state.tasks=[{...quickTaskDraft('阅读',30),id:'taskread',done:'',linkedJourneyId:'read'}];var p=state.journeys[0]");
 try{
 const before=a.json('state');assert.equal(a.run("complete('taskread',{minutes:30,energy:-2,linkedJourneyId:'missing'})"),false);assert.deepEqual(a.json('state'),before);
 assert.equal(a.run("energyEventPut('bad',day,'阅读',2,'custom','11:00','10:00','',[],'missing')"),false);assert.deepEqual(a.json('state'),before);
 assert.equal(a.run("energyEventPut('one',day,'阅读',2,'custom','10:00','09:00','',[],'read')"),true);
 let prompts=[];a.context.confirm=q=>{prompts.push(q);return false};const old=a.json('state');
 assert.equal(a.run("complete('taskread',{minutes:30,energy:-2,actualPlacement:{start:at('09:00'),end:at('09:30'),kind:'actual'}})"),false);
 assert.match(prompts[0],/重叠/);assert.deepEqual(a.json('state'),old);
 a.context.confirm=()=>true;assert.equal(a.run("complete('taskread',{minutes:30,energy:-2,actualPlacement:{start:at('10:00'),end:at('10:30'),kind:'actual'}})"),true);
 a.run("var lid=state.log.find(l=>l.taskId==='taskread').id");const settled=a.json('state');
 assert.equal(a.run("editCompletion(lid,{minutes:20,energy:-2,linkedJourneyId:'missing'})"),false);assert.deepEqual(a.json('state'),settled);
 assert.equal(a.run("undoCompletion('taskread',lid)"),true);assert.equal(a.run('state.tasks[0].completionDraft.linkedJourneyId'),'read');
 assert.equal(a.run("complete('taskread',{minutes:30,energy:-2})"),true);
 assert.equal(a.run('jdone(p)'),1.5);
 a.run("state.log=Array.from({length:60},(_,i)=>({id:'m'+i,type:'task',date:day,minutes:1,linkedJourneyId:'read',linkedJourneyMode:'hour'}))");
 assert.equal(a.run('jdone(p)'),1);
 }finally{a.run('Date.now=oldNow')}
});

test('goal modes keep legacy quantity projects and validate distinct time goals',()=>{
 const a=app();a.run("var p={...journeyDefault('阅读'),id:'read'},d=date(),base={start:d,frequency:3,cap:2,unit:'页',total:100,baseline:0,unitMinutes:2};state.log=[]");
 assert.equal(a.run('journeyGoalType(p)'),'complete');
 assert.equal(a.run("journeyGoalSettings(p,{...base,goalType:'ongoing',goalPeriod:'week',goalMinutes:300},false).total"),0);
 assert.equal(a.run("journeyGoalSettings(p,{...base,goalType:'ongoing',goalPeriod:'day',goalMinutes:1441},false)"),null);
 assert.equal(a.run("journeyGoalSettings(p,{...base,goalType:'ongoing',goalPeriod:'day',goalMinutes:120},true)"),null);
 assert.equal(a.run("journeyGoalSettings(p,{...base,goalType:'cumulative',cumulativeUnit:'小时',cumulativeTotal:100,cumulativeBaseline:0},false).unitMinutes"),60);
 a.run("journeyForm()");const html=a.run("el('modal').innerHTML");for(const v of ['完成型','累计型','持续型','目标周期'])assert.ok(html.includes(v));
});
test('ongoing journey links tasks, timed events, manual focus and manual records without requiring total or quantity',()=>{
 const a=app();a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.log=[];state.behaviors=[];state.journeys=[{...journeyDefault('每日阅读'),id:'read',goalType:'ongoing',goalPeriod:'day',goalMinutes:120,goalSince:d,unit:'分钟',total:0}];var p=state.journeys[0];state.tasks=[{...quickTaskDraft('阅读',30),id:'taskread',done:'',linkedJourneyId:'read'}]");
 try{
 assert.equal(a.run("journeyCanRecord(p)"),true);assert.equal(a.run("energyEventPut('readone',d,'看书',3,'custom','10:00','09:00','',[],'read')"),true);
 assert.equal(a.run("complete('taskread',{minutes:30,energy:-2})"),true);assert.equal(a.run('journeyPeriodStats(p).current.minutes'),90);
 assert.ok(a.run("recordManualFocus({subject:'journey:read',minutes:20,cat:1,quantity:0,reward:false})"));
 assert.equal(a.run("journeyAddManual(p,{day:d,minutes:10,quantity:0})"),true);
 assert.equal(a.run('journeyPeriodStats(p).current.met'),true);assert.equal(a.run('journeyPeriodStats(p).current.minutes'),120);
 assert.equal(a.run('reflectElements(d,d).totalMinutes'),120);assert.equal(a.run('gardenComplete(p)'),false);
 assert.match(a.run('journeyView()'),/今日 120 \/ 120 分钟/);assert.doesNotMatch(a.run('journeyView()'),/旅程已完成|预计完成/);
 assert.equal(a.run("energyEventDelete('readone')"),true);assert.equal(a.run('journeyPeriodStats(p).current.minutes'),60);
 const b=app(a.json('state'));assert.equal(b.run('journeyPeriodStats(state.journeys[0]).current.minutes'),60);assert.equal(b.run('state.journeys[0].goalType'),'ongoing');
 a.run("journeyStart('read')");assert.equal(a.run('state.timer.journeyId'),'read');assert.equal(a.run('state.timer.duration'),45);
 }finally{a.run('Date.now=oldNow')}
});
test('cumulative hours derive progress from all actual records and do not need quantity input',()=>{
 const a=app();a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.log=[];state.journeys=[{...journeyDefault('累计阅读'),id:'read',goalType:'cumulative',unit:'小时',unitMinutes:60,total:2,cap:3}];var p=state.journeys[0]");
 try{
 assert.equal(a.run("journeyAddManual(p,{day:d,minutes:30,quantity:0})"),true);assert.equal(a.run('jdone(p)'),.5);
 assert.ok(a.run("recordManualFocus({subject:'journey:read',minutes:25,cat:1,reward:false})"));
 assert.equal(a.run("energyEventPut('rest',d,'阅读',2,'custom','14:05','13:00','',[],'read')"),true);
 assert.equal(a.run('jdone(p)'),2);assert.equal(a.run('gardenComplete(p)'),true);assert.equal(a.run('reflectElements(d,d).totalMinutes'),120);
 assert.equal(a.run('jforecast(p).remaining'),0);
 }finally{a.run('Date.now=oldNow')}
});
test('ongoing period rates distinguish unknown and partial weeks, growth follows target cycles rather than any recorded day',()=>{
 const a=app();a.run("var today=date(),n=jord(today),start=jfrom(n-35),p={...journeyDefault('持续'),id:'habit',goalType:'ongoing',goalPeriod:'day',goalMinutes:120,goalSince:jfrom(n-6),start,total:0,unit:'分钟'};state.journeys=[p];state.log=[];p.records=[{day:jfrom(n-6),minutes:120,quantity:0},{day:jfrom(n-5),minutes:30,quantity:0},{day:today,minutes:60,quantity:0}]");
 let r=a.json('journeyPeriodStats(p)');assert.equal(r.known,2);assert.equal(r.unknown,4);assert.equal(r.met,1);assert.equal(r.rate,50);assert.equal(r.current.minutes,60);
 a.run("p.goalPeriod='week';p.goalMinutes=300;p.goalSince=jfrom(n-(new Date(n*JDAY).getUTCDay()+6)%7-3)");r=a.json('journeyPeriodStats(p)');assert.equal(r.known,0);assert.equal(r.rate,null);assert.equal(r.rows.filter(x=>x.partial).length,1);
 a.run("p.records=Array.from({length:28},(_,i)=>({id:'r'+i,day:jfrom(n-i),minutes:1,quantity:0}));save()");
 assert.equal(a.run('gardenState(p).stageIndex'),0);assert.equal(a.run('gardenComplete(p)'),false);assert.equal(a.run('gardenMature(p)'),false);assert.equal(a.run('journeyCanRecord(p)'),true);
 assert.equal(a.run('gardenState(p).missed'),0);assert.match(a.run('journeyView()'),/持续培育/);
});

test('journey editor saves an ongoing goal without hidden finite fields, and reload preserves it',()=>{
 const a=app();a.context.FormData=class {constructor(target){this.data=target.data}entries(){return Object.entries(this.data)}getAll(k){return this.data[k]||[]}};
 a.run("state.journeys=[];state.log=[];var day=date(),plant=gardenSeedChoices(gardenSeedSeason())[0][0];journeyForm();el('jform').onsubmit({preventDefault(){},target:{data:{name:'阅读习惯',cat:'1',goalType:'ongoing',goalPeriod:'week',goalMinutes:'300',start:day,sessionMinutes:'45',level:'-1',plant}}})");
 assert.equal(a.run('state.journeys.length'),1);
 const p=a.json('state.journeys[0]');assert.equal(p.total,0);assert.equal(p.target,'');assert.equal(p.goalType,'ongoing');assert.equal(p.goalMinutes,300);assert.equal(p.goalPeriod,'week');assert.equal(p.goalSince,p.start);
 assert.deepEqual(app(a.json('state')).json('state.journeys[0]'),p);
});
test('paused ongoing journeys keep task defaults but do not collect new completions until resumed',()=>{
 const a=app();a.run("var d=date();state.log=[];state.journeys=[{...journeyDefault('习惯'),id:'read',goalType:'ongoing',goalPeriod:'day',goalMinutes:120,goalSince:d,total:0,paused:true}];state.tasks=[{...quickTaskDraft('阅读',30),id:'taskread',done:'',linkedJourneyId:'read'}];var p=state.journeys[0]");
 assert.equal(a.run('journeyCompletionLinkDefault(state.tasks[0])'),'');
 const before=a.json('state');assert.equal(a.run("complete('taskread',{minutes:30,energy:-2,linkedJourneyId:'read'})"),false);assert.deepEqual(a.json('state'),before);
 assert.equal(a.run("complete('taskread',{minutes:30,energy:-2})"),true);assert.equal(a.run('journeyPeriodStats(p).current.minutes'),0);assert.equal(a.run('state.tasks[0].linkedJourneyId'),'read');
 a.run("p.paused=false;state.tasks.push({...quickTaskDraft('阅读2',30),id:'second',done:'',linkedJourneyId:'read'})");assert.equal(a.run("complete('second',{minutes:30,energy:-2})"),true);assert.equal(a.run('journeyPeriodStats(p).current.minutes'),30);
});

test('journey energy is optional, editable per session and recorded once',()=>{
 const a=app();a.run("state.log=[];state.journeys=[{...journeyDefault('阅读'),id:'read',total:10}];var p=state.journeys[0],d={subject:'journey:read',minutes:30,cat:1,quantity:0,reward:false};journeyForm()");
 assert.equal(a.run('p.level'),null);assert.match(a.run("el('modal').innerHTML"),/默认能量感受/);assert.match(a.run("el('modal').innerHTML"),/不预设/);
 assert.ok(a.run('recordManualFocus(d)'));assert.equal(a.run('Number.isFinite(state.log[0].energy)'),false);assert.equal(a.run('Number.isFinite(p.records[0].energy)'),false);
 a.run('p.level=-2');assert.ok(a.run("recordManualFocus({...d,minutes:31,feeling:'1'})"));assert.equal(a.run('state.log[0].energy'),a.run('completionFeelingEnergy(1,31)'));assert.equal(a.run("reviewSampleSource(state.log[0])"),'subjective');
 assert.ok(a.run("recordManualFocus({...d,minutes:32,feeling:''})"));assert.equal(a.run('Number.isFinite(state.log[0].energy)'),false);
 assert.ok(a.run("recordManualFocus({...d,minutes:33,feeling:'0'})"));assert.equal(a.run('state.log[0].energy'),0);
 const b=app(a.json('state'));assert.equal(b.run('state.journeys[0].level'),-2);assert.equal(b.run('Number.isFinite(state.journeys[0].records[0].energy)'),false);assert.equal(b.run('state.journeys[0].records[3].energy'),0);
});
test('journey focus end uses chosen feeling and actual minutes, not preset',()=>{
 const a=app();a.run("var p=state.journeys[0];p.total=10;p.level=-2;state.log=[];state.timer.journeyId=p.id;state.timer.duration=30;state.timer.remaining=0;state.timer.sessionStartedAt=Date.now()-1800000;state.timer.end=null;focusEndForm()");
 assert.match(a.run("el('modal').innerHTML"),/本次能量感受/);assert.match(a.run("el('modal').innerHTML"),/不记录/);
 assert.equal(a.run("finishFocusConfirmed(30,false,'2')"),true);assert.equal(a.run('state.log[0].energy'),5);assert.equal(a.run('p.records[0].energy'),5);assert.equal(a.run("reviewSampleSource(state.log[0])"),'subjective');assert.equal(a.run("finishFocusConfirmed(30,false,'2')"),false);
});

test('energy event associations share compact pickers and show quantity only for quantity journeys',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'sport',name:'运动'},{...bdefault(),id:'read',name:'阅读'}];state.journeys=[{...journeyDefault('教材'),id:'book',total:10,unit:'小节'},{...journeyDefault('累计阅读'),id:'hours',total:100,unit:'小时',goalType:'cumulative'},{...journeyDefault('习惯'),id:'habit',goalType:'ongoing',goalPeriod:'day',goalMinutes:120}];energyEventForm()");
 const html=a.run("el('modal').innerHTML");assert.match(html,/关联设置/);assert.equal((html.match(/class="energy-link-picker"/g)||[]).length,2);assert.doesNotMatch(html,/<details class="energy-link-picker"/);assert.match(html,/<select class="energy-event-behaviors" name="behaviorIds" multiple/);assert.match(html,/<select name="linkedJourneyId"/);assert.match(html,/data-journey-quantity hidden/);assert.match(html,/name="linkedJourneyQuantity"[^>]*disabled/);
 assert.match(a.run("energyEventJourneyMarkup('book',date(),2)"),/data-journey-quantity ><span>实际完成量/);assert.match(a.run("energyEventJourneyMarkup('book',date(),2)"),/data-energy-journey-unit>小节/);assert.match(a.run("energyEventJourneyMarkup('hours')"),/data-journey-quantity hidden/);assert.match(a.run("energyEventJourneyMarkup('habit')"),/data-journey-quantity hidden/);
 assert.match(fs.readFileSync(require.resolve('../index.html'),'utf8'),/\[data-journey-quantity\]\[hidden\],\.energy-link-settings \[hidden\]\{display:none!important\}/);
 a.run("var row={},unit={},hint={},summary={},options=[{dataset:{energyJourneyId:'book'},setAttribute(k,v){this[k]=v}},{dataset:{energyJourneyId:'hours'},setAttribute(k,v){this[k]=v}}],input={value:'2'},form={dataset:{},elements:{linkedJourneyId:{value:'book',dataset:{}},linkedJourneyQuantity:input},querySelector(s){return s==='[data-journey-quantity]'?row:s==='[data-energy-journey-unit]'?unit:s==='[data-energy-journey-time]'?hint:summary},querySelectorAll(){return options}};energyEventRefreshJourney(form)");
 assert.equal(a.run('row.hidden'),false);assert.equal(a.run('unit.textContent'),'小节');assert.equal(a.run('input.value'),'2');
 a.run("form.elements.linkedJourneyId.value='hours';energyEventChooseJourney({form})");assert.equal(a.run('row.hidden'),true);assert.equal(a.run('input.disabled'),true);assert.equal(a.run('input.value'),'');assert.equal(a.run('hint.hidden'),false);assert.equal(a.run('summary.textContent'),'累计阅读');
 a.run("form.elements.linkedJourneyId.value='book';energyEventChooseJourney({form})");assert.equal(a.run('row.hidden'),false);assert.equal(a.run('input.disabled'),false);assert.equal(a.run('input.value'),'');assert.equal(a.run('form.dataset.journeyTouched'),'1');
});
test('energy association summaries follow remembered behavior and explicit choices',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'sport',name:'运动'},{...bdefault(),id:'read',name:'阅读'}];state.log=[{type:'energy_event',text:'运动',date:date(),behaviorIds:['sport']}];var summary={},boxes=[{value:'sport',selected:false},{value:'read',selected:false}],form={dataset:{day:date()},elements:{behaviorIds:{options:boxes}},querySelector(){return summary}};energyEventSyncBehaviors({form,value:'运动'})");
 assert.deepEqual(a.json('boxes.map(x=>x.selected)'),[true,false]);assert.match(a.run('summary.textContent'),/运动/);
 a.run('boxes[0].selected=false;boxes[1].selected=true;energyEventBehaviorChanged(form);energyEventSyncBehaviors({form,value:"运动"})');assert.deepEqual(a.json('boxes.map(x=>x.selected)'),[false,true]);assert.match(a.run('summary.textContent'),/阅读/);
});

test('task association pickers are compact, direct and do not request actual quantity during planning',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'read',name:'阅读'}];state.journeys=[{...journeyDefault('教材'),id:'book',total:10}];quickTaskForm()");
 let html=a.run("el('modal').innerHTML");assert.match(html,/关联设置/);assert.match(html,/name="behaviorIds"/);assert.match(html,/data-association-mode="planning"/);assert.match(html,/data-energy-tag-panel[^>]*hidden/);assert.doesNotMatch(html,/确认选择|data-journey-quantity/);
 a.run("taskForm(null,{...quickTaskDraft('阅读',30),behaviorIds:['read'],linkedJourneyId:'book'})");html=a.run("el('modal').innerHTML");assert.match(html,/value="read" selected/);assert.match(html,/<option value="book" selected/);assert.match(html,/行为 1 · 教材/);assert.match(html,/data-energy-tag="behavior" data-id="read" aria-pressed="true"/);assert.match(html,/data-energy-tag="journey" data-id="book" aria-pressed="true"/);assert.doesNotMatch(html,/data-journey-quantity/);
 a.run("state.tasks=[{...quickTaskDraft('阅读',30),id:'readtask',done:'',behaviorIds:['read'],linkedJourneyId:'book'}];taskCompletionForm('readtask')");html=a.run("el('modal').innerHTML");assert.match(html,/value="read" selected/);assert.match(html,/data-journey-quantity ><span>实际完成量/);
});
test('task direct behavior and journey associations settle once, preserve history, and survive correction and undo',()=>{
 const a=app();a.run("state.log=[];state.behaviors=[{...bdefault(),id:'read',name:'阅读'}];state.journeys=[{...journeyDefault('教材'),id:'book',total:10}];state.tasks=[{...quickTaskDraft('阅读',30),id:'readtask',done:'',behaviorIds:['read'],linkedJourneyId:'book'}];var b=state.behaviors[0],p=state.journeys[0],day=date()");
 assert.equal(a.run("complete('readtask',{minutes:30,energy:-2,linkedJourneyQuantity:2})"),true);assert.equal(a.run("behaviorSum(b,day,day,'count')"),1);assert.equal(a.run("behaviorSum(b,day,day,'minutes')"),30);assert.equal(a.run('jdone(p)'),2);assert.deepEqual(a.json('state.log[0].behaviorIds'),['read']);
 a.run("var id=state.log[0].id;state.tasks[0].behaviorIds=[]");assert.equal(a.run("behaviorSum(b,day,day,'count')"),1);assert.equal(a.run("editCompletion(id,{minutes:20,energy:-1,behaviorIds:[],linkedJourneyId:'book',linkedJourneyQuantity:1})"),true);assert.equal(a.run("behaviorSum(b,day,day,'count')"),0);assert.equal(a.run('jdone(p)'),1);
 assert.equal(a.run("editCompletion(id,{minutes:20,energy:-1,behaviorIds:['read']})"),true);assert.equal(a.run("undoCompletion('readtask',id)"),true);assert.equal(a.run("behaviorSum(b,day,day,'count')"),0);assert.deepEqual(a.json('state.tasks[0].completionDraft.behaviorIds'),['read']);assert.equal(a.run("complete('readtask',{minutes:20,energy:-1})"),true);assert.equal(a.run("behaviorSum(b,day,day,'count')"),1);
});
test('direct task association deduplicates automatic task and focus behavior rules',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'read',name:'阅读',links:[{from:date(),config:blConfig({sources:['focus','task'],tasks:['readtask']})}]}];state.tasks=[{...quickTaskDraft('阅读',30),id:'readtask',done:'',behaviorIds:['read']}];var b=state.behaviors[0],day=date();state.log=[{id:'focusone',type:'focus',date:day,taskId:'readtask',minutes:25,cat:1,text:'阅读',coins:0,xp:0}]");assert.equal(a.run("complete('readtask',{minutes:30,energy:-2})"),true);assert.equal(a.run("behaviorSum(b,day,day,'count')"),1);assert.equal(a.run("behaviorSum(b,day,day,'minutes')"),30);
});

test('native multiple select preserves all chosen behavior IDs in tasks and energy events',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'sport',name:'运动'},{...bdefault(),id:'read',name:'阅读'},{...bdefault(),id:'old',name:'旧行为',archived:true}];var old={behaviorIds:['old']},options=[{value:'sport',selected:true},{value:'read',selected:true}],form={dataset:{behaviorTouched:'1'},elements:{behaviorIds:{options}}}");
 assert.deepEqual(a.json('taskBehaviorSelection(form,old)'),['old','sport','read']);assert.deepEqual(a.json('energyEventFormBehaviors(form,old)'),['old','sport','read']);
 a.run('options.forEach(o=>o.selected=false)');assert.deepEqual(a.json('taskBehaviorSelection(form,old)'),['old']);assert.deepEqual(a.json('energyEventFormBehaviors(form,old)'),['old']);
});

test('apple calendar JSON preview is read-only, date scoped and deduplicated',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];var d=date(),tomorrow=addPlanDays(d,1),at=(day,h)=>new Date(day+'T'+h+':00').toISOString(),row={title:'上课',calendar:'工作',start:at(d,'09:00'),end:at(d,'10:00'),notes:'PRIVATE_APPLE_NOTE'},future={title:'阅读',calendar:'学习',start:at(tomorrow,'09:00'),end:at(tomorrow,'10:00')};var raw=JSON.stringify([row,row,future]);appleCalendarLoad(raw)");
 assert.equal(a.run('appleCalendarSession.rows.length'),2);assert.equal(a.run('todayCalendarEvents().length'),1);assert.equal(a.run("todayCalendarEvents()[0].source"),'apple');assert.equal(a.run('appleCalendarEvents(tomorrow).length'),1);assert.equal(a.run('state.tasks.length'),0);
 a.run('save()');assert.doesNotMatch(a.storage.get('lifequest-v1'),/PRIVATE_APPLE_NOTE/);assert.throws(()=>a.run("appleCalendarLoad('not json')"));assert.equal(a.run('appleCalendarSession.rows.length'),2);
 a.run('importCalendarEvent(0);importCalendarEvent(0)');assert.equal(a.run('state.tasks.length'),1);assert.equal(a.run('state.tasks[0].calendarNotes'),'PRIVATE_APPLE_NOTE');assert.equal(a.run('state.log.length'),0);
 a.run('appleCalendarSession.day=tomorrow;appleCalendarImport(0)');assert.equal(a.run('state.tasks.length'),2);assert.equal(a.run('state.tasks[1].scheduledDay'),a.run('tomorrow'));
 a.run('appleCalendarLoad(JSON.stringify([]))');assert.equal(a.run('todayCalendarEvents().length'),0);assert.equal(a.run('state.tasks.length'),2);
});
test('apple and Google calendar identical events share a preview and do not duplicate imported tasks',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];var d=date(),start=new Date(d+'T09:00:00').toISOString(),end=new Date(d+'T10:00:00').toISOString();appleCalendarLoad(JSON.stringify([{title:'会议',calendar:'工作',start,end}]));calendarSession.events=LifeCalendar.normalizeAll([{calendarId:'g',items:[{id:'meeting',summary:'会议',start:{dateTime:start},end:{dateTime:end}}]}]);calendarSession.syncedDay=d");
 assert.equal(a.run('todayCalendarEvents().length'),1);a.run('importCalendarEvent(0)');assert.equal(a.run('state.tasks.length'),1);assert.equal(a.run('calendarAlreadyImported(appleCalendarEvents()[0])'),true);assert.equal(a.run('importCalendarRecord(appleCalendarEvents()[0])'),false);assert.equal(a.run('state.tasks.length'),1);
});
test('apple all-day and overnight events are normalized to local-day overlap',()=>{
 const a=app();a.run("var d=date(),next=addPlanDays(d,1),prev=addPlanDays(d,-1);appleCalendarLoad(JSON.stringify([{title:'全天',start:d,end:next,allDay:true},{title:'跨日',start:new Date(prev+'T23:30:00').toISOString(),end:new Date(d+'T01:00:00').toISOString()}]))");assert.deepEqual(a.json('appleCalendarEvents().map(x=>[x.title,x.minutes])'),[['全天',0],['跨日',60]]);
});

test('apple calendar preview selects nearest event date when today is empty and keeps mobile filters compact',()=>{
 const a=app();a.run("var d=date(),next=addPlanDays(d,1),later=addPlanDays(d,3),at=(d,h)=>new Date(d+'T'+h+':00').toISOString();appleCalendarLoad(JSON.stringify([{title:'课程',calendar:'线下课',start:at(next,'09:00'),end:at(next,'12:00')},{title:'阅读',calendar:'学习',start:at(later,'10:00'),end:at(later,'11:00')}]))");
 assert.equal(a.run('appleCalendarSession.day'),a.run('next'));assert.equal(a.run('todayCalendarEvents().length'),0);
 a.run('appleCalendarView()');const html=a.run("el('modal').innerHTML");assert.match(html,/class="apple-calendar-filters"/);assert.match(html,/class="apple-calendar-date"/);assert.match(html,/09:00–12:00/);assert.match(html,/180 分钟/);assert.match(html,/1 项 \/ 共 2 项/);assert.match(html,/<details id="apple-calendar-manual">/);
 a.run("appleCalendarSelectScope('学习')");assert.equal(a.run('appleCalendarSession.day'),a.run('later'));
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.apple-calendar-filters\{[^}]*repeat\(2,minmax\(0,1fr\)\)/);assert.match(css,/\.apple-calendar-date input\[type=date\]\{[^}]*min-width:0!important/);
});
test('Apple localized all-day text and inclusive last-second endings do not lose events',()=>{
 const a=app();a.run("var d=date(),at=h=>new Date(d+'T'+h).toISOString();appleCalendarLoad(JSON.stringify([{title:'全天',allDay:'是',start:at('00:00:00'),end:at('23:59:59')},{title:'课程',allDay:'否',start:at('09:00:00'),end:at('12:00:00')}]))");
 assert.deepEqual(a.json('appleCalendarEvents().map(e=>[e.title,e.allDay,e.minutes])'),[['全天',true,0],['课程',false,180]]);
});

test('calendar rules select explicit activity types and preserve legacy inference, custom types and imported duration',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];saveActivityType('', '课堂教学',1,1);var type=activityTypes().find(x=>x[1]==='课堂教学')[0];var legacy={keywords:'旧规则',cat:0,level:-2};var rule={keywords:'课程',cat:0,level:-2,rewardType:type}");
 assert.equal(a.run('calendarRuleSaveAll([legacy,rule])'),true);
 assert.equal(a.run("calendarMatch({title:'课程'}).rewardType"),a.run('type'));assert.equal(a.run("calendarMatch({title:'旧规则'}).rewardType"),a.run("inferLegacyRewardType({name:'旧规则',cat:0,energyLevel:-2})"));
 assert.equal(a.run('deleteActivityType(type)'),false);
 a.run('calendarRulesForm()');let html=a.run("el('modal').innerHTML");assert.match(html,/活动类型<select name="rewardType1"/);assert.match(html,/课堂教学/);assert.match(html,/自动推断（原规则）/);
 const b=app(a.json('state'));assert.equal(b.run("calendarMatch({title:'课程'}).rewardType"),a.run('type'));assert.equal(b.run('state.calendar.rules[0].rewardType'),undefined);
 b.run("var d=date(),at=h=>new Date(d+'T'+h+':00').toISOString();appleCalendarLoad(JSON.stringify([{title:'课程',calendar:'工作',start:at('09:00'),end:at('12:00')}]))");assert.equal(b.run('plannedActivities()[0].rewardType'),a.run('type'));assert.equal(b.run('plannedActivities()[0].minutes'),180);
 b.run('importCalendarEvent(0)');assert.equal(b.run('state.tasks[0].rewardType'),a.run('type'));assert.equal(b.run('state.tasks[0].minutes'),180);
 b.run("state.calendar.rules=[]");assert.equal(b.run('state.tasks[0].rewardType'),a.run('type'));
});

test('Apple is the primary calendar entry and Google connection controls are collapsed by default',()=>{
 const a=app();let html=a.run('calendarView()');assert.match(html,/<div class="card calendar-apple-entry">/);assert.match(html,/<details class="calendar-google-fold"\s+ontoggle=/);assert.ok(html.indexOf('苹果日历')<html.indexOf('Google 日历'));assert.match(html,/connectCalendar\(\)/);assert.match(html,/syncCalendar\(\)/);
 a.run('googleCalendarToggle({open:true})');html=a.run('calendarView()');assert.match(html,/<details class="calendar-google-fold" open /);
 a.run('googleCalendarToggle({open:false})');assert.doesNotMatch(a.run('calendarView()'),/<details class="calendar-google-fold" open /);
 assert.equal(a.run('typeof connectCalendar'),'function');assert.equal(a.run('typeof loadGIS'),'function');
});

test('fixed calendar energy events fold by time without splitting the capsule or changing state',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),at=(h,m=0)=>b.start+(h*60+m)*60000,now=at(16),fixed={start:at(14,20),end:at(17,20),cat:0,fixed:true,foldKey:'course',html:'<div class=\"agenda-task\"><div class=\"agenda-title\"><span class=\"agenda-name-line\"><strong>小班理</strong></span><span class=\"agenda-meta\"><span>Google 日历</span></span></div></div>'};state.log=[{id:'a',type:'energy_event',date:b.day,time:at(15,20),energy:2,text:'课间休息'},{id:'b',type:'energy_event',date:b.day,time:at(15,35),energy:-3,text:'学生沟通'}]");
 const before=a.json('state'),html=a.run('agendaTimelineRows([fixed],b,true,now)');
 assert.match(html,/class="agenda-fixed-energy-fold"[^>]*ontoggle/);assert.doesNotMatch(html,/class="agenda-fixed-energy-fold"[^>]* open /);
 assert.match(html,/期间能量事件 2 项/);assert.match(html,/Google 日历/);assert.match(html,/课间休息/);assert.match(html,/学生沟通/);assert.equal((html.match(/class="agenda-timed-row/g)||[]).length,1);assert.doesNotMatch(html,/agenda-energy-continuation|data-energy-id=/);assert.equal((html.match(/class="agenda-now-in-slot"/g)||[]).length,1);
 assert.match(html,/energyEventForm\('a'\)/);assert.deepEqual(a.json('state'),before);
 a.run("var key=JSON.stringify([b.day,'course']);var node={isConnected:true,dataset:{foldKey:key},open:false}");
 for(let i=0;i<20;i++){a.run('node.open=true;rememberAgendaFixedEnergy(node)');assert.match(a.run('agendaTimelineRows([fixed],b,true,now)'),/class="agenda-fixed-energy-fold"[^>]* open /);a.run('node.open=false;rememberAgendaFixedEnergy(node)');assert.equal(a.run('agendaTimelineRows([fixed],b,true,now)'),html)}
 assert.deepEqual(a.json('state'),before);
});
test('timed energy groups reject overlapping schedules, crossing intervals and ending boundaries; normal tasks fold unique events',()=>{
 const a=app();a.run("var b=LifeCalendar.bounds(),at=(h,m=0)=>b.start+(h*60+m)*60000,now=at(18),fixed={start:at(14),end:at(17),cat:0,fixed:true,foldKey:'course',html:'COURSE'},event=(id,h,m=0,start=null)=>({id,type:'energy_event',date:b.day,time:at(h,m),energy:1,text:id,energyStartedAt:start});state.log=[event('inside',15),event('crossing',14,10,at(13,50)),event('boundary',17)]");
 let html=a.run('agendaTimelineRows([fixed],b,false,now)');assert.match(html,/期间能量事件 1 项/);assert.match(html,/data-energy-id="crossing"/);assert.match(html,/data-energy-id="boundary"/);assert.doesNotMatch(html,/data-energy-id="inside"/);
 html=a.run("agendaTimelineRows([fixed,{...fixed,foldKey:'other'}],b,false,now)");assert.doesNotMatch(html,/agenda-fixed-energy-fold/);assert.match(html,/data-energy-id="inside"/);
 html=a.run('agendaTimelineRows([{...fixed,fixed:false}],b,false,now)');assert.match(html,/期间能量事件 1 项/);assert.doesNotMatch(html,/data-energy-id="inside"/);assert.match(html,/data-energy-id="crossing"/);assert.match(html,/data-energy-id="boundary"/);
 html=a.run('agendaTimelineRows([],b,false,now)');assert.match(html,/data-energy-id="inside"/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-fixed-energy-list\{[^}]*width:fit-content/);assert.match(css,/\.agenda-fixed-energy-child:after\{[^}]*border-bottom-left-radius:10px/);assert.match(css,/\.agenda-fixed-energy-chip\{[^}]*grid-template-columns:auto minmax\(0,1fr\) auto/);assert.match(css,/\.agenda-fixed-energy-chip\{[^}]*background:transparent;box-shadow:none/);
});

test('fixed schedules permit real intervals without changing calendar layout anchors',()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.log=[];state.tasks=[];state.rhythm.days[day]={initial:30,cap:50,adjust:0};state.journeys=[{...journeyDefault('阅读'),id:'read',unit:'分钟',total:1000}];var fixed={start:at('14:20'),end:at('17:20'),cat:0,fixed:true,foldKey:'course',html:'COURSE'},oldAgenda=agendaDayData;agendaDayData=()=>({timed:[fixed],flex:[],allDay:[]})");
 try{
  assert.equal(a.run("energyEventFixedAt(day,at('14:20'))"),true);assert.equal(a.run("energyEventFixedAt(day,at('17:20'))"),false);
  assert.equal(a.run("energyEventPut('inside',day,'休息',2,'custom','15:20','15:00')"),true);
  assert.equal(a.run("energyEventDuration(state.log[0])"),20);assert.match(a.run("agendaTimelineRows([fixed],LifeCalendar.bounds(),true,at('18:00'))"),/15:00 – 15:20/);a.run("state.log=[]");
  assert.equal(a.run("energyEventPut('point',day,'课间休息',2,'custom','15:20',null,'',[],'read')"),true);
  assert.equal(a.run("energyEventDuration(state.log[0])"),null);assert.equal(a.run("reflectElements(day,day).totalMinutes"),0);assert.equal(a.run("journeyDailyMinutes(state.journeys[0])"),0);assert.equal(a.run("reviewEnergyAtlas(day,day).find(g=>g.name==='课间休息').timedMinutes"),0);assert.equal(a.run('energyToday().raw'),32);
  a.run("energyEventForm('point')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/id="energy-event-mode-toggle"[^>]*hidden/);
  assert.equal(a.run("energyEventPut('outside',day,'阅读',2,'custom','18:00','17:20','',[],'read')"),true);
  assert.equal(a.run('journeyDailyMinutes(state.journeys[0])'),40);assert.equal(a.run('reflectElements(day,day).totalMinutes'),40);
  a.run("energyEventForm('outside')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/id="energy-event-mode-toggle"[^>]*hidden/);
  a.run("state.log.push({id:'legacy',type:'energy_event',date:day,time:at('16:00'),energyStartedAt:at('15:30'),energy:3,text:'旧记录',energyFeeling:'custom'})");
  assert.equal(a.run("energyEventPut('legacy',day,'旧记录',4,'custom','16:00','15:30')"),true);
  assert.equal(a.run("energyEventDuration(state.log.find(l=>l.id==='legacy'))"),30);
  assert.equal(a.run("energyEventPut('legacy',day,'旧记录',4,'custom','16:00','15:40')"),true);assert.equal(a.run("energyEventDuration(state.log.find(l=>l.id==='legacy'))"),20);
  assert.equal(a.run("energyEventPut('legacy',day,'旧记录',4,'custom','16:00',null)"),true);
  assert.equal(a.run("energyEventDuration(state.log.find(l=>l.id==='legacy'))"),null);
  // A record finishing after class, or crossing an entire fixed interval, keeps its actual duration.
  assert.equal(a.run("energyEventPut('cross',day,'课后步行',-1,'custom','17:30','17:00','冷',[],'')"),true);
  assert.equal(a.run("energyEventDuration(state.log.find(l=>l.id==='cross'))"),30);
  assert.equal(a.run("state.log.find(l=>l.id==='cross').energyNote"),'冷');
  assert.equal(a.run("energyEventPut('whole',day,'跨日程活动',0,'neutral','17:30','14:00')"),true);
  assert.equal(a.run("energyEventDuration(state.log.find(l=>l.id==='whole'))"),210);
  assert.equal(a.run("energyEventPut('boundary',day,'下课',0,'neutral','17:20','17:06')"),true);
  assert.equal(a.run("energyEventDuration(state.log.find(l=>l.id==='boundary'))"),14);
  const balanceBeforeEdit=a.run('energyToday().raw');
  assert.equal(a.run("energyEventPut('cross',day,'课后步行',-1,'custom','17:35','17:05')"),true);
  assert.equal(a.run('energyToday().raw'),balanceBeforeEdit);
  assert.equal(a.run("state.log.filter(l=>l.id==='cross').length"),1);
  assert.equal(a.run("energyEventDuration(state.log.find(l=>l.id==='cross'))"),30);
  const rendered=a.run("agendaTimelineRows([fixed],LifeCalendar.bounds(),true,at('18:00'))");
  assert.match(rendered,/data-energy-id="cross"/);assert.match(rendered,/data-energy-id="whole"/);assert.match(rendered,/data-energy-id="boundary"/);
  assert.equal((rendered.match(/COURSE/g)||[]).length,1);
 }finally{a.run('Date.now=oldNow;agendaDayData=oldAgenda')}
});

test('energy form submission uses captured day and id even when submitted controls do not expose a dataset',()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.log=[];state.tasks=[];var fixed={start:at('14:20'),end:at('17:20'),cat:0,fixed:true,foldKey:'course',html:'COURSE'},oldAgenda=agendaDayData;agendaDayData=()=>({timed:[fixed],flex:[],allDay:[],untimedActivities:[]});energyEventForm();var form=el('energy-event-form'),submit=(mode,start,end)=>form.onsubmit({preventDefault(){},target:{elements:{event:{value:'课间休息'},feeling:{value:'light-recovery'},amount:{value:''},eventTime:{value:end},eventMode:{value:mode},eventStart:{value:start}}}})");
 try{a.run("submit('period','15:00','15:20')");assert.equal(a.run('energyEventDuration(state.log[0])'),20);a.run("energyEventForm(state.log[0].id);form=el('energy-event-form');submit('point','','15:20')");assert.equal(a.run('state.log.length'),1);assert.equal(a.run('energyEventDuration(state.log[0])'),null);assert.equal(a.run('state.log[0].energy'),a.run("nonlinearEnergy(2,20)"));
 a.run("energyEventForm();form=el('energy-event-form');submit('period','17:06','17:20')");
 assert.equal(a.run('state.log.length'),2);assert.equal(a.run('energyEventDuration(state.log[0])'),14);
 a.run("var formFields={eventMode:{value:'period'},eventStart:{value:'17:00'},eventTime:{value:'17:30'}},formSave={disabled:true},formMock={dataset:{day,id:'new'},elements:formFields,querySelector(s){return s==='.energy-event-save'?formSave:null}};energyEventRefreshDuration(formMock)");
 assert.equal(a.run('formSave.disabled'),false);assert.equal(a.run("el('energy-event-fixed-hint').hidden"),true);
 }
 finally{a.run('Date.now=oldNow;agendaDayData=oldAgenda')}
});

test('release version stays synchronized across runtime, HTML metadata, package, service worker and cached scripts',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),sw=fs.readFileSync(require.resolve('../sw.js'),'utf8'),pkg=JSON.parse(fs.readFileSync(require.resolve('../package.json'),'utf8')),readme=fs.readFileSync(require.resolve('../README.md'),'utf8');
 const version=pkg.version;
 assert.match(version,/^\d+\.\d+\.\d+$/);
 assert.ok(html.includes('name="lifequest-version" content="'+version+'"'));
 assert.ok(html.includes("const APP_VERSION='"+version+"'"));
 assert.ok(sw.includes("const CACHE='lifequest-v"+version+"'"));
 const scripts=[...html.matchAll(/<script src="([^"]+\.js\?v=[^"]+)"/g)].map(m=>m[1]);
 assert.ok(scripts.length>0);
 for(const script of scripts){assert.ok(script.endsWith('?v='+version),script);assert.ok(sw.includes("'./"+script+"'"),script);}
 assert.ok(readme.includes('## V'+version+' ·'));
});

test('mature life labels match every species category without changing completion or growth',()=>{
 const a=app();a.run("var p={...journeyDefault('完成'),total:8,baseline:8};");
 const expected={flower:'亭亭玉立',tree:'枝繁叶茂',herb:'郁郁葱葱',fungus:'茁壮长成',fruit:'硕果累累',waterplant:'清姿绰约',marine:'生机焕发',bird:'羽翼丰满',fantasy:'灵光焕发'};
 const species=a.json('gardenSpecies');
 for(const [id,name,icon,, , ,kind] of species){a.run('p.plant='+JSON.stringify(id));const g=a.json('gardenState(p)');assert.equal(g.label,expected[kind]);assert.equal(g.health,'complete');assert.equal(g.stageIndex,5);assert.equal(g.icon,icon||'✦');assert.equal(a.run('gardenComplete(p)'),true);assert.ok(a.run('gardenCard(p)').includes(expected[kind]));}
 a.run("p.plant='sunflower';p.baseline=6;p.paused=true");assert.equal(a.run('gardenState(p).label'),'休养中');assert.equal(a.run('gardenComplete(p)'),false);
});
test('long-term project preview emphasizes percentage and stage using one neutral status area',()=>{
 const a=app();a.run("var p={...journeyDefault('Speakout'),total:8,baseline:6,plant:'sunflower'}");const summary=a.run('journeyProjectSummary(p,jforecast(p),75)'),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(summary,/<strong class="journey-fold-percent">75%<\/strong>/);assert.match(summary,/向日葵 · <strong>生长<\/strong>/);assert.equal((summary.match(/assets\/garden\/stages\/flower-3\.svg/g)||[]).length,1);assert.doesNotMatch(summary,/🌻|🌱|🌰/);
 assert.match(css,/\.journey-fold-percent\{font-size:13px/);assert.match(css,/\.journey-fold-summary \.journey-seed-summary\{[^}]*background:transparent/);assert.match(summary,/journey-fold-copy[\s\S]*journey-fold-progress[\s\S]*role="progressbar"/);assert.match(css,/\.journey-seed-health:before\{[^}]*background:currentColor/);
});

test('actual menstrual end confirmation and grace boundary drive season, theme and seeds together',()=>{
 const a=app();a.run("state.rhythm.cycle={enabled:true,start:'',length:28,bleed:5};state.themeMode='auto';state.rhythm.days={};state.rhythm.starts=[];state.rhythm.ends={}");
 assert.equal(a.run('cycleInfo().i'),-1);assert.match(a.run('rhythmPeriodControls()'),/记录今天为月经第一天/);
 for(const [day,phase,theme] of [[1,0,'winter'],[5,0,'winter'],[6,0,'winter'],[8,0,'winter'],[9,-1,'white'],[15,-1,'white'],[29,-1,'white']]){
  a.run("state.rhythm.cycle.start=addPlanDays(date(),"+(1-day)+");state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={}");
  assert.equal(a.run('cycleInfo().i'),phase);assert.equal(a.run('activeTheme()'),theme);assert.equal(a.run('gardenSeedSeason()'),phase);
  assert.match(a.run('rhythmPeriodControls()'),/确认月经结束/);
  if(day<=28)assert.doesNotMatch(a.run('rhythmPeriodControls()'),/记录今天为月经第一天/);
 }
 a.run("state.rhythm.cycle.start=addPlanDays(date(),-8);state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={}");
 assert.equal(a.run('recordStart()'),false);
 assert.equal(a.run("rhythmPeriodPut(state.rhythm.cycle.start,state.rhythm.cycle.start,addPlanDays(date(),1))"),false);
 assert.equal(a.run("rhythmPeriodPut(state.rhythm.cycle.start,state.rhythm.cycle.start,addPlanDays(state.rhythm.cycle.start,-1))"),false);
 assert.equal(a.run("rhythmPeriodPut(state.rhythm.cycle.start,state.rhythm.cycle.start,date())"),true);
 assert.equal(a.run('cycleInfo().i'),0);assert.equal(a.run('rhythmPeriodStatus().duration'),9);
 assert.equal(a.run("rhythmPeriodPut(state.rhythm.cycle.start,state.rhythm.cycle.start,addPlanDays(date(),-1))"),true);
 assert.equal(a.run('cycleInfo().i'),1);assert.equal(a.run('activeTheme()'),'spring');assert.equal(a.run('gardenSeedSeason()'),1);
 assert.match(a.run('rhythmPeriodControls()'),/本次经期已结束/);assert.match(a.run('rhythmPeriodControls()'),/8 天/);
 a.run("state.rhythm.days[date()]={...dayRecord(),season:'3'}");assert.equal(a.run('cycleInfo().i'),1);assert.equal(a.run('rhythmPeriodStatus().duration'),8);
});
test('actual period records migrate without fabricated ends, round trip, prevent overlap, support correction and clear',()=>{
 const a=app();a.run("var old=addPlanDays(date(),-40),start=addPlanDays(date(),-9);state.rhythm.cycle={enabled:true,start,length:28,bleed:5};state.rhythm.starts=[old,start];delete state.rhythm.ends");
 const b=app(a.json('state'));assert.deepEqual(b.json('state.rhythm.ends'),{});assert.equal(b.run('cycleInfo().i'),-1);assert.match(b.run('rhythmCycleJournal()'),/结束未记录/);
 b.run("var old=state.rhythm.starts[0],start=state.rhythm.cycle.start");
 assert.equal(b.run("rhythmPeriodPut(old,old,start)"),false);assert.equal(b.run("rhythmPeriodPut(old,old,addPlanDays(old,4))"),true);
 assert.equal(b.run("rhythmPeriodPut(start,start,addPlanDays(start,5))"),true);
 assert.equal(b.run("rhythmPeriodPut(start,old,'')"),false);assert.equal(b.run("rhythmPeriodPut(start,addPlanDays(start,1),addPlanDays(start,5))"),true);
 b.run('save()');const c=app(b.json('state'));assert.deepEqual(c.json('state.rhythm'),b.json('state.rhythm'));assert.match(c.run('rhythmCycleJournal()'),/实际结束/);
 c.run('removeStart(state.rhythm.cycle.start)');assert.equal(c.run('state.rhythm.starts.length'),1);assert.equal(c.run('Object.keys(state.rhythm.ends).length'),1);
 c.run('clearCycle()');assert.deepEqual(c.json('state.rhythm.ends'),{});assert.deepEqual(c.json('state.rhythm.starts'),[]);
});
test('start and end controls prevent duplicates and support missing prior end after full cycle',()=>{
 const a=app();a.context.FormData=class {constructor(target){this.data=target.data}get(k){return this.data[k]??null}};a.run("state.rhythm.cycle={enabled:true,start:'',length:28,bleed:5};state.rhythm.starts=[];state.rhythm.ends={}");
 assert.equal(a.run('recordStart()'),true);assert.equal(a.run('recordStart()'),false);assert.equal(a.run('state.rhythm.starts.length'),1);
 assert.equal(a.run('rhythmPeriodEndForm()'),true);assert.match(a.run("el('modal').innerHTML"),/月经结束日/);
 a.run("el('cycleform').onsubmit({preventDefault(){},target:{data:{end:date()}}})");
 assert.equal(a.run('rhythmPeriodEnd(date())'),a.run('date()'));assert.equal(a.run('recordStart()'),false);
 a.run("state.rhythm.cycle.start=addPlanDays(date(),-30);state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={}");
 assert.equal(a.run('recordStart()'),true);assert.equal(a.run('state.rhythm.starts.length'),2);assert.deepEqual(a.json('state.rhythm.ends'),{});
});

test('period end action retains a visible border and fill instead of a text-only action',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 a.run("state.rhythm.cycle={enabled:true,start:date(),length:28,bleed:5};state.rhythm.starts=[date()];state.rhythm.ends={}");
 assert.match(a.run('rhythmPeriodControls()'),/<button type="button" class="full rhythm-period-end" onclick="rhythmPeriodEndForm\(\)">确认月经结束<\/button>/);
 assert.match(css,/\.rhythm-period-end\{[^}]*min-height:44px[^}]*border:1px solid var\(--season\)[^}]*background:var\(--light\)[^}]*color:var\(--ink\)/);
});

test('season card removes manual controls and repeated cycle day while preserving legacy notes as history only',()=>{
 const a=app();a.run("state.rhythm.cycle={enabled:true,start:date(),length:30,bleed:6};state.rhythm.starts=[date()];state.rhythm.ends={};state.rhythm.days[date()]={...dayRecord(),notes:'旧记录',season:'3'};state.themeMode='auto'");
 const before=a.json('state'),html=a.run('rhythmView()');
 assert.doesNotMatch(html,/今日四季标记|rhythmSeasonMark|月经开始已记录|<small>第 1 天<\/small>/);
 assert.match(html,/周期第 1 天/);assert.match(html,/确认月经结束/);assert.match(html,/经期进行中/);
 assert.doesNotMatch(a.run('rhythmDailyState(energyToday(),dayRecord(),state.rhythm.cycle)'),/今日四季标记|name="season"/);
 assert.equal(a.run('cycleInfo().i'),0);assert.equal(a.run('activeTheme()'),'winter');assert.equal(a.run('gardenSeedSeason()'),0);
 assert.deepEqual(a.json('state'),before);
 assert.equal(a.run("saveRhythmDay({cap:50,initial:30,notes:'新的感受',season:'2'})"),true);
 assert.equal(a.run('dayRecord().season'),'3');assert.equal(a.run('cycleInfo().i'),0);assert.match(a.run('rhythmJournal()'),/旧版标记/);
 const b=app(a.json('state'));assert.equal(b.run('dayRecord().season'),'3');assert.equal(b.run('cycleInfo().i'),0);
 b.run("state.rhythm.cycle.start=addPlanDays(date(),-9);state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={}");
 assert.equal(b.run('cycleInfo().i'),-1);assert.equal(b.run('activeTheme()'),'white');assert.equal(b.run('gardenSeedSeason()'),-1);
});

test('archived behaviors open from a single low-emphasis footer, preserving restore and history actions',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'activeone',name:'当前行为'},{...bdefault(),id:'archivedone',name:'旧行为',archived:true}]");
 const before=a.json('state'),html=a.run('behaviorCompactList(true)');
 assert.match(html,/class="behavior-archive-footer"/);assert.match(html,/onclick="behaviorArchive\(\)">已归档行为 · 1/);assert.doesNotMatch(html,/behavior-heading-actions/);
 assert.doesNotMatch(html,/behavior-compact-archive|旧行为/);assert.match(html,/当前行为/);
 a.run('behaviorArchive()');let modal=a.run("el('modal').innerHTML");assert.match(modal,/已归档行为/);assert.match(modal,/旧行为/);assert.match(modal,/behaviorHistory\('archivedone'\)/);assert.match(modal,/behaviorToggleArchive\('archivedone'\)/);assert.doesNotMatch(modal,/当前行为/);
 assert.deepEqual(a.json('state'),before);
 a.run("behaviorToggleArchive('archivedone')");assert.equal(a.run("behaviorById('archivedone').archived"),false);
 a.run('behaviorArchive()');assert.match(a.run("el('modal').innerHTML"),/暂无归档行为/);
});

test('archive link appears once after all active behaviors, including empty lists and standalone view',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'firstone',name:'第一项'},{...bdefault(),id:'secondone',name:'第二项'},{...bdefault(),id:'thirdone',name:'第三项'},{...bdefault(),id:'oldone',name:'已归档项目',archived:true}]");
 for(const embedded of [true,false]){
  const html=a.run('behaviorCompactList('+embedded+')');assert.equal((html.match(/onclick="behaviorArchive\(\)"/g)||[]).length,1);
  assert.ok(html.indexOf('新建行为')<html.indexOf('第一项'));assert.ok(html.indexOf('第三项')<html.indexOf('class="behavior-archive-footer"'));assert.match(html,/已归档行为 · 1/);assert.doesNotMatch(html,/已归档项目/);
 }
 a.run("state.behaviors=[]");const empty=a.run('behaviorCompactList(true)');assert.match(empty,/还没有观察行为/);assert.match(empty,/onclick="behaviorArchive\(\)">已归档行为 <span/);assert.doesNotMatch(empty,/已归档行为 · 0/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.behavior-archive-footer\{[^}]*justify-content:flex-end[^}]*border:0/);
});

test('energy ranking merges names across elements, keeps directional counts, totals and averages, excludes calibration',()=>{
 const a=app();a.run("var day=date();state.rhythm.days[day]={initial:40,cap:50,adjust:0};state.log=[{type:'task',date:day,cat:0,text:'文1',energy:-12},{type:'energy_event',date:day,cat:1,text:' 文1 ',energy:-6},{type:'task',date:day,cat:2,text:'文1',energy:3},{type:'energy_event',date:day,text:'文1',energy:0},{type:'energy_event',date:day,text:'午饭',energy:4},{type:'energy_event',date:day,text:'午饭',energy:2},{type:'energy_calibration',date:day,text:'文1',energy:10},{type:'behavior_week',date:day,text:'文1',energy:-20}]");
 const before=a.json('state'),r=a.json('reflectEnergy(7)');
 assert.equal(r.drain,18);assert.equal(r.recovery,9);assert.equal(r.sources.length,2);
 a.run("energyReport(30,'recovery')");let html=a.run("el('modal').innerHTML");assert.doesNotMatch(html,/energy-rank-recovery/);assert.match(html,/<option value="week" >本周/);a.run("energyAtlas('30days','recovery','gross','all')");html=a.run("el('modal').innerHTML");assert.match(html,/data-tone="recovery"><h3>能量来源/);assert.doesNotMatch(html,/data-tone="drain"/);assert.doesNotMatch(html,/单次平均/);assert.match(html,/\+6 EP/);
 assert.match(html,/2 次/);assert.match(html,/午饭/);assert.match(html,/文1/);assert.deepEqual(a.json('state'),before);
});
test('unified energy atlas lists all directional activities and preserves explicit empty state',()=>{
 const a=app();a.run("state.log=Array.from({length:12},(_,i)=>({type:'energy_event',date:date(),text:'活动'+i,energy:-i-1}));state.behaviors=[];energyAtlas('7days','drain','gross','all')");
 const before=a.json('state'),h=a.run("el('modal').innerHTML");assert.match(h,/累计消耗/);for(let i=0;i<12;i++)assert.ok(h.includes('活动'+i));assert.doesNotMatch(h,/单次平均/);
 a.run("energyAtlas('7days','recovery','gross','all')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/活动11/);assert.deepEqual(a.json('state'),before);
});

test('period record edit uses consistent start and end labels without changing stored dates',()=>{
 const a=app();a.run("state.rhythm.cycle={enabled:true,start:addPlanDays(date(),-6),length:28,bleed:5};state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={[state.rhythm.cycle.start]:addPlanDays(date(),-2)}");
 const before=a.json('state');assert.equal(a.run('rhythmPeriodEdit(state.rhythm.cycle.start)'),true);
 const html=a.run("el('modal').innerHTML");assert.match(html,/月经开始日/);assert.match(html,/月经结束日/);assert.match(html,/经期尚未结束时，结束日期可留空/);assert.doesNotMatch(html,/实际出血最后一天|实际月经开始日|实际月经结束日/);assert.deepEqual(a.json('state'),before);
});

test('compact cycle settings switch and inline controls preserve validation, saved dates and clear confirmation',()=>{
 const a=app();a.context.FormData=class {constructor(target){this.data=target.data}get(k){return this.data[k]??null}};
 a.run("state.rhythm.cycle={enabled:true,start:addPlanDays(date(),-8),length:30,bleed:6};state.rhythm.starts=[state.rhythm.cycle.start];state.rhythm.ends={[state.rhythm.cycle.start]:addPlanDays(date(),-3)};cycleForm()");
 const before=a.json('state.rhythm'),html=a.run("el('modal').innerHTML");
 assert.match(html,/class="cycle-settings-form"/);assert.match(html,/type="checkbox" role="switch" name="enabled" value="1"[^>]*checked/);
 assert.match(html,/<details class="cycle-setting-about"><summary>关于内在四季/);assert.match(html,/不用于避孕、备孕或诊断/);
 assert.match(html,/class="cycle-setting-clear"><button type="button" class="ghost" onclick="clearCycle\(\)"/);
 assert.match(html,/name="length"[^>]*min="15" max="90"/);assert.match(html,/name="bleed"[^>]*min="1" max="14"/);
 assert.deepEqual(a.json('state.rhythm'),before);
 a.run("el('cycleform').onsubmit({preventDefault(){},target:{data:{start:state.rhythm.cycle.start,length:'12',bleed:'6'}}})");assert.deepEqual(a.json('state.rhythm'),before);
 a.run("el('cycleform').onsubmit({preventDefault(){},target:{data:{start:state.rhythm.cycle.start,length:'30',bleed:'6'}}})");assert.equal(a.run('state.rhythm.cycle.enabled'),false);assert.deepEqual(a.json('state.rhythm.ends'),before.ends);
 a.run('cycleForm()');assert.doesNotMatch(a.run("el('modal').innerHTML"),/name="enabled"[^>]*checked/);
 a.run("el('cycleform').onsubmit({preventDefault(){},target:{data:{enabled:'1',start:state.rhythm.cycle.start,length:'31',bleed:'6'}}})");assert.equal(a.run('state.rhythm.cycle.enabled'),true);assert.equal(a.run('state.rhythm.cycle.length'),31);assert.deepEqual(a.json('state.rhythm.ends'),before.ends);
 a.context.confirm=()=>false;a.run('clearCycle()');assert.deepEqual(a.json('state.rhythm.ends'),before.ends);
});

test('quick add labels use consistent action names and retain original destinations',()=>{
 const a=app(),before=a.json('state');a.run('quickAddMenu()');const html=a.run("el('modal').innerHTML");
 assert.deepEqual([...html.matchAll(/<span>(新建任务|记录能量|记录观察|新建旅程)<\/span>/g)].map(m=>m[1]),['新建任务','记录能量','记录观察','新建旅程']);
 assert.doesNotMatch(html,/<span>(能量调整|日常观察|开启旅程)<\/span>/);
 assert.match(html,/onclick="quickTaskForm\(\)"/);assert.match(html,/onclick="energyEventForm\(\)"/);assert.match(html,/onclick="journeyForm\(\)"/);assert.match(html,/switchPage\([^)]*behavior[^)]*\)/);
 assert.deepEqual(a.json('state'),before);
});

test('reward ledger periods, signed amounts, chart totals and filters are read-only',()=>{
 const a=app();a.run("state.log=[{date:'2026-12-12',text:'工作',coins:87,xp:72,cat:0},{date:'2026-12-12',text:'午饭',coins:0,xp:0},{date:'2026-12-12',text:'兑换',coins:-50,xp:0},{date:'2026-12-12',text:'旧记录',coins:5,xp:3},{date:'2026-12-11',text:'阅读',coins:15,xp:14,cat:1},{date:'2026-12-06',text:'备课',coins:20,xp:10,cat:0},{date:'2026-11-30',text:'专注',coins:4,xp:2,cat:6},{date:'2026-12-13',text:'未来',coins:100,xp:100,cat:0}]");
 const before=a.json('state'),today=a.json("rewardLedgerData('today','2026-12-12')");assert.deepEqual([today.income,today.expense,today.xp,today.rows.length],[92,50,75,3]);assert.equal(today.values[7].coins,5);assert.equal(today.values[7].xp,3);
 assert.equal(a.run("rewardLedgerData('week','2026-12-12').income"),107);assert.equal(a.run("rewardLedgerData('lastweek','2026-12-12').income"),24);assert.equal(a.run("rewardLedgerData('month','2026-12-12').income"),127);
 const donut=a.run("rewardLedgerDonut(rewardLedgerData('today','2026-12-12'),'coins')");assert.match(donut,/reward-ledger-7/);assert.match(donut,/获得金币 92/);assert.match(a.run("rewardLedgerDonut(rewardLedgerData('today','2026-12-10'),'xp')"),/暂无/);
 a.run("var LedgerOriginalDate=Date;Date=class extends LedgerOriginalDate{constructor(...args){super(...(args.length?args:[2026,11,12,12]))}static now(){return +new Date()}};rewardLedger('today','coins','spend')");const m=a.run("el('modal').innerHTML");assert.match(m,/奖励流水/);assert.match(m,/兑换/);assert.doesNotMatch(m,/午饭|旧记录|>工作</);assert.match(m,/获得金币/);assert.match(m,/上周/);assert.match(m,/本月/);a.run("Date=LedgerOriginalDate");
 const profile=a.run("profileView('review')");assert.match(profile,/onclick="rewardLedger\(\)"[^>]*>[\s\S]*?<strong>奖励流水<\/strong>/);assert.doesNotMatch(profile,/成长流水|data-profile-fold="ledger"/);assert.deepEqual(a.json('state'),before);
});

test('daily journey notes join existing journey filter, retain original day and edit original data',()=>{
 const a=app();a.run("var d=date(),oldDay=addPlanDays(d,-10);state.rhythm.days[d]={...dayRecord(),wakeTime:'07:00',journeyNote:'今天心得'};state.rhythm.days[oldDay]={initial:40,cap:40,wakeTime:'07:00',sleepTime:'23:00',journeyNote:'历史心得',notes:'身心感受'};state.journeys=[];state.log=[]");
 const before=a.json('state');a.run("lifeJournal('journey')");const rows=a.json('lifeFiltered()');assert.equal(rows.length,2);assert.ok(rows.every(e=>e.kind==='journey'&&e.journeyKind==='daily'&&e.title==='旅程随记'));assert.equal(rows[1].day,a.run('oldDay'));
 const v=a.run("el('modal').innerHTML");assert.match(v,/<div class="life-note-source"><span>每日<\/span>/);assert.doesNotMatch(v,/life-journey-source/);assert.match(v,/lifeDailyNoteEdit/);assert.match(v,/历史心得/);assert.doesNotMatch(v,/身心感受/);assert.match(a.run('lifeMarkdown()'),/来源：每日旅程/);assert.deepEqual(a.json('state'),before);
 a.run('lifeDailyNoteEdit(oldDay)');assert.match(a.run("el('modal').innerHTML"),/历史心得/);
 assert.equal(a.run("lifeDailyNoteSave(oldDay,'修改历史心得')"),true);assert.equal(a.run('dailyJourney(oldDay).note'),'修改历史心得');assert.match(a.run('lifeMarkdown()'),/修改历史心得/);assert.equal(a.run('lifeDailyNoteSave(oldDay,"x".repeat(1001))'),false);
 const after=a.json('state');before.rhythm.days[a.run('oldDay')].journeyNote='修改历史心得';assert.deepEqual(after,before);assert.equal(app(after).run("lifeEntries().filter(e=>e.journeyKind==='daily').length"),2);
 assert.equal(a.run("lifeDailyNoteSave(oldDay,'')"),true);assert.equal(a.run("lifeEntries().filter(e=>e.journeyKind==='daily').length"),1);
});
test('long-term journey notes show project titles, source labels and inline tags without duplicate linked focus',()=>{
 const a=app();a.run("state.log=[{id:'focus',type:'focus',date:date(),focusTitle:'旧项目名',cat:1,minutes:45,energy:-5,note:'专注心得',tags:['阅读'],sessionStartedAt:Date.now()-2700000,sessionEndedAt:Date.now()}];state.journeys=[{...journeyDefault('英文阅读'),id:'project',name:'英文阅读',cat:1,records:[{id:'manual',day:date(),minutes:30,energy:-2,note:'手动心得',focusId:''},{id:'linked',day:date(),minutes:45,note:'专注心得',focusId:'focus'}]}]");
 const before=a.json('state'),rows=a.json("lifeEntries().filter(e=>e.kind==='journey')");assert.equal(rows.length,2);assert.ok(rows.every(e=>e.title==='英文阅读'&&e.journeyKind==='long'));const v=a.run("lifeCard(lifeEntries().find(e=>e.id==='focus'))");assert.match(v,/<div class="life-note-source"><span>长期<\/span>/);assert.doesNotMatch(v,/life-journey-source/);assert.match(v,/#阅读/);assert.ok(v.indexOf('inline-meta-tags')<v.indexOf('focus-inline-metrics'));assert.match(v,/45 min/);assert.match(v,/-5 EP/);assert.match(v,/focusNoteForm/);assert.match(a.run("lifeCard(lifeEntries().find(e=>e.id==='manual'))"),/-2 EP/);a.run("lifeJournal('focus')");assert.equal(a.run('lifeFiltered().length'),1);assert.deepEqual(a.json('state'),before);
});

test('archive tags use plain theme text and retain accessible filter state',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.journal-sheet button\.focus-compact-tag\{background:transparent;border:0;border-radius:0;padding:2px 0;color:var\(--green\);box-shadow:none\}/);
 assert.match(css,/button\.focus-compact-tag\.active\{font-weight:600;text-decoration:underline/);
 assert.match(css,/button\.focus-compact-tag,\.journal-tag-static,\.tasktag\{[^}]*background:var\(--light\)/);
 for(const scope of ['task','focus','life']){const v=a.run("journalInlineTags(['阅读'],'"+scope+"')");assert.match(v,/#阅读/);assert.match(v,/aria-pressed="false"/);assert.match(v,/this\.dataset\.tag/)}
 a.run("lifeJournalSelectTag('阅读')");assert.match(a.run("journalInlineTags(['阅读'],'life')"),/class="focus-compact-tag active"[^>]*aria-pressed="true"/);
});

test('minimal tag manager live search keeps edit links and does not change saved tags',()=>{
 const a=app();a.run("state.tasks=[{id:'t',...quickTaskDraft('备课',30),tags:['Job']}];state.log=[];state.lifeNotes=[{id:'n',day:date(),title:'随笔',note:'正文',tags:['English'],cat:null}];state.tagLibrary=[{name:'Unused',uses:1,last:0}];tagManagerQuery='';tagManager()");
 const before=a.json('state'),html=a.run("el('modal').innerHTML");assert.match(html,/id="tag-manager-count">3 个标签/);assert.match(html,/oninput="tagManagerRefresh\(this.value\)"/);assert.match(html,/class="tag-manager-item"/);assert.match(html,/任务 1/);assert.match(html,/手记 1/);assert.doesNotMatch(html,/任务 0|专注 0|>搜索<\/button>|>关闭<\/button>|>编辑 ›/);
 a.run("tagManagerRefresh('#Eng')");assert.equal(a.run("el('tag-manager-count').textContent"),'1 个标签');assert.match(a.run("el('tag-manager-list').innerHTML"),/#English/);assert.doesNotMatch(a.run("el('tag-manager-list').innerHTML"),/#Job/);
 a.run("tagManagerRefresh('none')");assert.match(a.run("el('tag-manager-list').innerHTML"),/没有匹配/);a.run("tagManagerClear()");assert.equal(a.run("el('tag-manager-count').textContent"),'3 个标签');assert.deepEqual(a.json('state'),before);
});

test('nine-type reward preset preserves saved records, custom type rates and matching rules',()=>{
 const a=app();a.run("state.coins=123;state.xp=456;state.log=[{id:'x',type:'task',date:date(),text:'历史',coins:20,xp:10,cat:1}];saveActivityType('study','我的学习',2,2);saveActivityType('','自定义学习',1.4,1.6);saveActivityType('','长期积累',2,2);state.tasks=[{id:'manual',...quickTaskDraft('固定任务',30),rewardMode:'manual',coins:9,xp:7,done:''}];state.matchRules.find(r=>r.id==='deep').minutes=50");
 const before=a.json('state');a.run('balancedRewardPresetForm()');assert.match(a.run("el('modal').innerHTML"),/应用推荐倍率/);assert.match(a.run("el('modal').innerHTML"),/创造表达/);assert.deepEqual(a.json('state'),before);assert.equal(a.run('applyBalancedRewardPreset()'),true);
 const after=a.json('state');assert.deepEqual(after.rewardSettings,{globalCoins:.5,globalXp:.5,coins:[1.5,1.3,.8,1.3,1.3,.8,1],xp:[.8,1.6,1.2,1.6,1.6,1.2,1.4]});
 assert.deepEqual(after.activityTypes.find(x=>x[0]==='study'),['study','我的学习',1,1.2]);assert.deepEqual(after.activityTypes.find(x=>x[1]==='自定义学习'),before.activityTypes.find(x=>x[1]==='自定义学习'));assert.deepEqual(after.activityTypes.find(x=>x[1]==='长期积累'),before.activityTypes.find(x=>x[1]==='长期积累'));
 for(const k of ['coins','xp','attr','tasks','log','matchFallback'])assert.deepEqual(after[k],before[k]);
 assert.deepEqual(after.matchRules.find(x=>x.id==='deep'),before.matchRules.find(x=>x.id==='deep'));
 assert.equal(a.run("rewardType(quickTaskDraft('英文阅读',60))[1]"),'我的学习');assert.equal(a.run("rewardType(quickTaskDraft('朋友聚会',60))[1]"),'生活经营');assert.equal(a.run("rewardType(quickTaskDraft('七境设计',60))[1]"),'创造表达');assert.equal(a.run("quickTaskDraft('七境设计',60).cat"),3);
 assert.deepEqual(a.json("rewardAmount({cat:0,rewardType:'hard',rewardMode:'auto'},60)"),{coins:68,xp:19});assert.deepEqual(a.json("rewardAmount({cat:1,rewardType:'study',rewardMode:'auto'},60)"),{coins:39,xp:58});assert.deepEqual(a.json("rewardAmount({cat:3,rewardType:'fun',rewardMode:'auto'},60)"),{coins:12,xp:5});assert.deepEqual(a.json('rewardAmount(state.tasks[0])'),{coins:9,xp:7});
 assert.equal(a.run('applyBalancedRewardPreset()'),true);assert.deepEqual(a.json('state.activityTypes'),after.activityTypes);assert.deepEqual(a.json('state.matchRules'),after.matchRules);const b=app(after);assert.deepEqual(b.json('state.rewardSettings'),after.rewardSettings);assert.deepEqual(b.json('state.activityTypes'),after.activityTypes);assert.equal(b.run('valid(state)'),true);
});
test('nine-type preset works at the type limit without adding any types',()=>{
 const a=app();a.run("for(let i=0;i<32;i++)saveActivityType('','自定义'+i,1,1)");const before=a.json('state');assert.equal(a.run('activityTypes().length'),40);assert.equal(a.run('applyBalancedRewardPreset()'),true);assert.deepEqual(a.json('state'),before);
});

test('nine-type preset preserves renamed core IDs without adding old specialized types',()=>{
 const a=app();a.run("saveActivityType('work','长期积累',2,2)");assert.equal(a.run('applyBalancedRewardPreset()'),true);const p=a.json('balancedRewardPresetData()');assert.equal(p.types.length,9);assert.equal(p.types.filter(x=>x[1]==='长期积累').length,1);assert.equal(p.types.find(x=>x[0]===p.ids.work)[2],1.2);assert.equal(p.types.find(x=>x[0]===p.ids.study)[3],1.2);assert.equal(a.run('applyBalancedRewardPreset()'),true);assert.deepEqual(a.json('state.activityTypes'),p.types);
});

test('learning migration preserves customized matches and historical categories; creation preset uses wood',()=>{
 const a=app();a.run("state.matchRules.find(r=>r.id==='study').cat=1;state.matchRules.find(r=>r.id==='deep').cat=1;state.matchRules.find(r=>r.id==='deep').minutes=50;delete state.learningMatchModel;state.tasks[0].cat=1;state.cats[1]='木 · 学习';state.cats[4]='土 · 生活';state.cats[3]='自定义火'");
 const old=a.json('state'),b=app(old);assert.equal(b.run("state.matchRules.find(r=>r.id==='study').cat"),4);assert.equal(b.run("state.matchRules.find(r=>r.id==='deep').cat"),1);assert.deepEqual(b.json('state.tasks'),old.tasks);assert.deepEqual(b.json('state.cats').slice(1,5),['木 · 创造','水 · 身心','自定义火','土 · 积淀']);
 assert.equal(b.run('applyBalancedRewardPreset()'),true);assert.equal(b.run("quickTaskDraft('英文创作',30).cat"),1);assert.equal(b.run("rewardType(quickTaskDraft('英文创作',30))[1]"),'创造表达');assert.equal(b.run("quickTaskDraft('背单词',30).cat"),4);assert.equal(b.run("quickTaskDraft('学习数学',30).cat"),4);assert.equal(b.run("quickTaskDraft('七境设计',30).cat"),3);
});

test('calendar import omits duplicated energy dashboard and keeps import and forecast logic intact',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];var d=date(),start=+new Date(d+'T09:00:00');calendarSession.syncedDay=d;calendarSession.events=[{key:'event1',title:'备课',day:d,start,end:start+3600000,minutes:60,allDay:false,source:'google'}]");
 const before=a.json('state'),forecast=a.json('energyToday()'),html=a.run('calendarView()');
 assert.match(html,/苹果日历/);assert.match(html,/Google 日历/);assert.match(html,/今天的日程 <small>\d{2}\/\d{2}/);assert.match(html,/关键词规则/);assert.match(html,/备课/);assert.match(html,/导入待办/);assert.doesNotMatch(html,/能量预估|今日能量|校准能量|全天日程单列|自己决定何时行动|未导入日程也参与预估/);
 assert.deepEqual(a.json('state'),before);assert.deepEqual(a.json('energyToday()'),forecast);assert.equal(a.run('importCalendarEvent(0)'),true);assert.match(a.run('calendarView()'),/已导入/);assert.equal(a.run('plannedActivities().length'),1);
});

test('current reward defaults align with recommendation and preserve existing saved multipliers',()=>{
 const a=app();assert.deepEqual(a.json('state.rewardSettings'),a.json('balancedRewardDefaults()'));assert.deepEqual(a.json('activityTypes()'),a.json('defaultRewardTypes'));
 a.run("setRewardMultiplier(4,'coins',2.7)");const b=app(a.json('state'));assert.equal(b.run('state.rewardSettings.coins[4]'),2.7);b.run('resetRewardSettings()');assert.deepEqual(b.json('state.rewardSettings'),b.json('balancedRewardDefaults()'));
 b.run("saveActivityType('fun','娱乐',2,2);restoreActivityType('fun')");assert.deepEqual(b.json("activityTypes().find(x=>x[0]==='fun')"),['fun','休闲娱乐',.3,.1]);
});
test('classification review changes future tasks only and explicit remembered match remains authoritative',()=>{
 const a=app();a.run("state.tasks=[{id:'learn',...quickTaskDraft('学习英语',30,'daily'),cat:1,done:''},{id:'finished',...quickTaskDraft('学习数学',30),cat:1,done:date()}];state.log=[{type:'task',taskId:'finished',text:'学习数学',date:date(),cat:1,coins:12,xp:12}];state.coins=12;state.xp=12");
 assert.equal(a.run("smartMatch('学习英语').cat"),4);assert.equal(a.run('taskClassificationRows().length'),1);const old=a.json('state');a.run('taskClassificationReview()');assert.match(a.run("el('modal').innerHTML"),/学习英语/);assert.equal(a.run("applyTaskClassification('learn')"),true);assert.equal(a.run("applyTaskClassification('finished')"),false);assert.equal(a.run('state.tasks[0].cat'),4);assert.deepEqual(a.json('state.log'),old.log);assert.equal(a.run('state.coins'),12);
 a.run("rememberTaskMatch('学习英语',1,'study')");assert.equal(a.run("smartMatch('学习英语').cat"),1);
});
test('free and manually named focus share matching reward and receipt type',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];applyBalancedRewardPreset();var d={name:'英文阅读',minutes:60,cat:4,subject:'',reward:true};var draft=manualFocusDraft(d);");
 assert.equal(a.run("rewardType(timerRewardTask(draft.timer))[1]"),'学习积累');assert.deepEqual(a.json('timerRewardRange(draft.timer,60)'),{coins:[39,39],xp:[58,58]});assert.deepEqual(a.json('timerReward(draft.timer,60)'),{coins:39,xp:58});
 assert.ok(a.run('recordManualFocus(d)'));assert.equal(a.run('state.log[0].coins'),39);assert.equal(a.run('state.log[0].xp'),58);assert.equal(a.run("matchTypeName(state.log[0].activityType)"),'学习积累');
 assert.equal(a.run("rewardType(timerRewardTask({cat:1}))[1]"),'创造表达');assert.equal(a.run("rewardType(timerRewardTask({cat:4}))[1]"),'学习积累');assert.equal(a.run("rewardType(timerRewardTask({cat:3}))[1]"),'创造表达');
});

test('behavior analysis sibling tabs preserve independent periods and object, leaving details separate',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'sample',name:'阅读'},{...bdefault(),id:'other',name:'运动',archived:true}]");
 a.run("behaviorHistory('sample',30,'trend',60)");let v=a.run("el('modal').innerHTML");assert.match(v,/BEHAVIOR ANALYSIS/);assert.match(v,/aria-label="行为分析"/);assert.match(v,/behaviorAssociationReport\([^)]*sample[^)]*,60,30\)/);assert.match(v,/每日行为记录趋势/);assert.doesNotMatch(v,/热力图|日均记录|实际记录（最近200条）/);
 a.run("behaviorAssociationReport('sample',60,30)");v=a.run("el('modal').innerHTML");assert.match(v,/BEHAVIOR ANALYSIS/);assert.match(v,/behaviorHistory\([^)]*sample[^)]*,30,[^)]*trend[^)]*,60\)/);assert.match(v,/behaviorAssociationReport\(this.value,60,30\)/);assert.match(v,/样本覆盖/);assert.doesNotMatch(v,/返回行为趋势/);
 a.run("behaviorDetails('sample')");v=a.run("el('modal').innerHTML");assert.match(v,/记录明细/);assert.doesNotMatch(v,/behavior-analysis-tabs/);
});

test('unified energy atlas exposes three sibling tabs, folds statistics and preserves independent periods',()=>{
 const a=app(),before=a.json('state');
 assert.doesNotMatch(a.run('reflectionLinks()'),/历史能量分析/);
 a.run("energyAtlas('7days','all','total','subjective')");let html=a.run("el('modal').innerHTML");
 assert.doesNotMatch(html,/>能量发现</);assert.match(html,/活动能量分布/);assert.match(html,/<details class="journal-card atlas-more" ontoggle=/);assert.doesNotMatch(html,/状态校准/);
 for(const label of ['能量收支','星期规律','四季规律'])assert.ok(html.includes(label),label);
 a.run('energyReport(30)');html=a.run("el('modal').innerHTML");assert.match(html,/状态校准/);assert.doesNotMatch(html,/主要能量活动/);
 a.run('rhythmPatternReport(60)');html=a.run("el('modal').innerHTML");assert.doesNotMatch(html,/>节律发现</);assert.match(html,/逐日能量节律/);
 a.run("energyTabOpen('activity')");html=a.run("el('modal').innerHTML");assert.match(html,/<option value="30days" selected disabled>近30天/);
 assert.deepEqual(a.json('state'),before);
});

test('journey review tabs isolate panels, preserve period and metric, and retain independent records',()=>{
 const a=app(),before=a.json('state');
 a.run("periodReview('week')");let h=a.run("el('modal').innerHTML");
 for(const label of ['总览','投入','节律','复盘','本期复盘'])assert.ok(h.includes(label),label);
 assert.doesNotMatch(h,/id="deep-review-form"|id="vitality-goals-form"|review-element-line|review-energy"/);
 a.run("periodReview('week','xp','effort')");h=a.run("el('modal').innerHTML");assert.doesNotMatch(h,/七元素活跃度|vitality-goals-form/);assert.match(h,/class="element-donut review-ring"/);assert.match(h,/periodReview\(this.value,[^"]*xp[^"]*effort[^"]*\)/);assert.match(h,/<option value="lastweek" >上周/);assert.doesNotMatch(h,/id="deep-review-form"/);assert.match(h,/recordTraceInvoke\(\d+\)">\<strong>每日趋势与逐日记录/);
 a.run("reviewDailyReport('week','xp')");h=a.run("el('modal').innerHTML");assert.match(h,/periodReview\('week','xp','effort'\)/);
 a.run("periodReview('lastmonth','xp','rhythm')");h=a.run("el('modal').innerHTML");assert.match(h,/查看本期能量节律/);assert.match(h,/periodReview\(this.value,[^"]*xp[^"]*rhythm[^"]*\)/);assert.match(h,/<option value="lastmonth" selected>上月/);assert.doesNotMatch(h,/vitality-goals-form|id="deep-review-form"/);
 a.run("periodReview('month','xp','review')");h=a.run("el('modal').innerHTML");assert.match(h,/id="deep-review-form"/);assert.match(h,/本月关联周复盘/);assert.doesNotMatch(h,/review-element-line/);
 assert.deepEqual(a.json('state'),before);
});

test('review header separates compact period picker from lightweight section tabs',()=>{
 const a=app(),before=a.json('state');
 a.run("periodReview('lastmonth','xp','review')");const h=a.run("el('modal').innerHTML");
 assert.match(h,/review-period-toolbar/);assert.match(h,/review-period-dates/);assert.match(h,/<option value="lastmonth" selected>上月/);
 assert.match(h,/periodReview\(this.value,[^"]*xp[^"]*review[^"]*\)/);assert.match(h,/aria-pressed="true" onclick="periodReview\('lastmonth','xp','review'\)">复盘/);
 assert.doesNotMatch(h,/class="report-date-nav"|aria-label="上一周期"|aria-label="下一周期"/);
 assert.deepEqual(a.json('state'),before);
});

test('energy findings appear only for meaningful within-activity contrasts and escape names',()=>{
 const a=app();
 a.run("var d=addPlanDays(date(),-1),at=h=>+new Date(d+'T'+h+':00');state.log=[];state.behaviors=[];for(let i=0;i<3;i++){state.log.push({type:'energy_event',id:'fr'+i,date:d,text:'阅读<笔记>',energy:4,time:at('09:00')},{type:'energy_event',id:'fd'+i,date:d,text:'阅读<笔记>',energy:-2,time:at('19:00')})}");
 const before=a.json('state');a.run("energyAtlas('30days','all','average','subjective')");const h=a.run("el('modal').innerHTML");
 assert.match(h,/阅读&lt;笔记&gt; · 时段差异/);assert.match(h,/上午 \+4 EP（3 次），晚上 -2 EP（3 次）|上午 \+4 EP（3 次），晚上 −2 EP（3 次）/);
 assert.ok(h.indexOf('活动能量分布')<h.indexOf('更多统计')&&h.indexOf('更多统计')<h.indexOf('能量发现'));assert.deepEqual(a.json('state'),before);
 a.run("state.log.pop();energyAtlas('30days','all','average','subjective')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/>能量发现</);
});

test('profile tabs retain shared hero and isolate growth, review and settings without altering personal state',()=>{
 const a=app(),before=a.json('state');
 const g=a.run("profileView('growth')"),r=a.run("profileView('review')"),s=a.run("profileView('settings')");
 assert.match(g,/class="hero character-hero"/);for(const html of [r,s])assert.doesNotMatch(html,/class="hero character-hero"/);for(const html of [g,r,s]){assert.match(html,/profile-main-tabs/);for(const label of ['成长','回顾','设置'])assert.ok(html.includes(label))}
 assert.match(g,/七元素属性/);assert.match(g,/称号图鉴/);assert.doesNotMatch(g,/onclick="periodReview\(\)"|data-profile-fold="data"/);
 for(const fn of ['periodReview()','energyAtlas()','taskArchive()','rewardLedger()'])assert.ok(r.includes('onclick="'+fn+'"'));
 assert.doesNotMatch(r,/七元素属性|data-profile-fold="rewards"/);
 for(const key of ['rewards','records','appearance','updates','cloud','data'])assert.ok(s.includes('data-profile-fold="'+key+'"'));
 assert.match(s,/id="importFile"/);assert.doesNotMatch(s,/七元素属性|onclick="periodReview\(\)"/);
 a.run("profileTab='review'");assert.match(a.run('profileView()'),/data-profile-tab="review"/);
 assert.deepEqual(a.json('state'),before);
});

test('primary navigation distinguishes section tabs from period filters without changing underlying data',()=>{
 const a=app(),before=a.json('state'),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.report-segments\.energy-main-tabs,\.report-segments\.focus-main-tabs,\.report-segments\.behavior-analysis-tabs,\.rhythm-tabs/);
 assert.match(css,/border-bottom-color:var\(--green\)/);
 a.run("energyAtlas('30days','all','average','subjective')");let h=a.run("el('modal').innerHTML");assert.match(h,/energy-main-tabs[^>]*aria-label="能量分析栏目"/);assert.match(h,/<select aria-label="统计周期" onchange="energySelectPeriod\(this.value\)"/);
 a.run("focusPatternReport()");h=a.run("el('modal').innerHTML");assert.match(h,/focus-main-tabs[^>]*aria-label="活动档案栏目"/);
 assert.match(a.run("profileView('review')"),/profile-main-tabs[^>]*aria-label="成长档案栏目"/);
 a.run("rhythmPatternReport(30)");h=a.run("el('modal').innerHTML");assert.equal((h.match(/>跨日能量关联</g)||[]).length,0);assert.equal((h.match(/>近期节律变化</g)||[]).length,1);
 a.run("energyAtlas('30days','drain','gross','all')");h=a.run("el('modal').innerHTML");assert.match(h,/energy-main-tabs/);assert.match(h,/当前周期与筛选下暂无活动能量记录/);assert.match(h,/累计消耗/);
 assert.deepEqual(a.json('state'),before);
});
test('energy findings respect selected direction while preserving the full period summary',()=>{
 const a=app();a.run("var d=date();state.log=[];state.behaviors=[];for(let i=0;i<3;i++){state.log.push({type:'energy_event',id:'fr'+i,date:d,text:'阅读',energy:4,time:Date.now()},{type:'energy_event',id:'fd'+i,date:d,text:'上课',energy:-8,time:Date.now()},{type:'energy_event',id:'fn'+i,date:d,text:'静坐',energy:0,time:Date.now()})}");
 const before=a.json('state');
 a.run("energyAtlas('30days','recovery','average','subjective')");let h=a.run("el('modal').innerHTML");assert.match(h,/>阅读</);assert.doesNotMatch(h,/>上课<|>能量发现</);
 a.run("energyAtlas('30days','drain','average','subjective')");h=a.run("el('modal').innerHTML");assert.match(h,/>上课</);assert.doesNotMatch(h,/>阅读<|>能量发现</);
 a.run("energyAtlas('30days','neutral','average','subjective')");h=a.run("el('modal').innerHTML");assert.doesNotMatch(h,/>能量发现</);assert.match(h,/多为持平/);assert.match(h,/>静坐</);
 assert.deepEqual(a.json('state'),before);
});

test('profile review presents seven equally structured single-line destinations with unique icons',()=>{
 const a=app(),before=a.json('state'),html=a.run("profileView('review')"),menu=a.run('reflectionLinks()');
 assert.equal((menu.match(/<button type="button" onclick=/g)||[]).length,7);
 assert.equal((menu.match(/<div><strong>[^<]+<\/strong><\/div><b>›<\/b><\/button>/g)||[]).length,7);
 assert.doesNotMatch(menu,/<small>/);assert.doesNotMatch(html,/profile-record-links/);
 assert.equal(new Set([...menu.matchAll(/data-reflection-icon="([^"]+)"/g)].map(m=>m[1])).size,7);
 assert.deepEqual(a.json('state'),before);
});

test('local JSON import is transactional and preserves pre-import state and cloud base on write failure',async()=>{
 const a=app();a.run("state.coins=42;save();driveSetBase('a'.repeat(32));var next=JSON.parse(JSON.stringify(state));next.coins=987;var file={text:async()=>JSON.stringify(next)}");
 const before=a.run('JSON.stringify(state)'),stored=a.storage.get('lifequest-v1');
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1-import-recovery')throw Error('quota');a.storage.set(k,v)};
 assert.equal(await a.run('importData(file)'),false);assert.equal(a.run('JSON.stringify(state)'),before);assert.equal(a.storage.get('lifequest-v1'),stored);assert.equal(a.run('driveBase()'),'a'.repeat(32));
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(await a.run('importData(file)'),false);assert.equal(a.run('JSON.stringify(state)'),before);assert.equal(a.storage.get('lifequest-v1'),stored);assert.equal(a.run('driveBase()'),'a'.repeat(32));assert.equal(a.storage.get('lifequest-v1-import-recovery'),before);assert.doesNotMatch(a.run("el('toast').innerHTML"),/导入成功/);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run('save()'),true);
 assert.equal(await a.run('importData(file)'),true);assert.equal(a.run('state.coins'),987);assert.equal(JSON.parse(a.storage.get('lifequest-v1')).coins,987);assert.equal(a.storage.get('lifequest-v1-import-recovery'),before);assert.equal(a.run('driveBase()'),'');
 assert.match(a.run("profileView('settings')"),/导出导入前备份/);
});
test('local JSON import cancellation, current paused focus and stale tab do not replace state',async()=>{
 const a=app();a.run("state.coins=42;save();driveSetBase('b'.repeat(32));var next=JSON.parse(JSON.stringify(state));next.coins=987;var file={text:async()=>JSON.stringify(next)}");
 const before=a.run('JSON.stringify(state)'),stored=a.storage.get('lifequest-v1');
 a.context.confirm=()=>false;assert.equal(await a.run('importData(file)'),false);assert.equal(a.run('JSON.stringify(state)'),before);assert.equal(a.storage.get('lifequest-v1-import-recovery'),undefined);
 a.context.confirm=()=>true;a.run('state.timer.remaining=state.timer.duration*60-1');const paused=a.run('JSON.stringify(state)');assert.equal(await a.run('importData(file)'),false);assert.equal(a.run('JSON.stringify(state)'),paused);assert.equal(a.storage.get('lifequest-v1'),stored);
 a.run('state.timer.remaining=state.timer.duration*60');a.storage.set('lifequest-v1',JSON.stringify({...JSON.parse(stored),coins:900}));
 assert.equal(await a.run('importData(file)'),false);assert.equal(a.run('JSON.stringify(state)'),before);assert.equal(JSON.parse(a.storage.get('lifequest-v1')).coins,900);assert.equal(a.run('driveBase()'),'b'.repeat(32));
});
test('actual JSON import round trip preserves timed energy, linked behavior, review and calibration statistics',async()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00');Date.now=()=>at('18:00');state.tasks=[];state.log=[];state.journeys=[];state.behaviors=[{...bdefault(),id:'one'}];state.rhythm.days[day]={initial:30,cap:50,adjust:0}");
 assert.equal(a.run("energyEventPut('rest',day,'午休',6,'custom','13:00','12:00','休息',['one'])"),true);
 assert.equal(a.run("energyCalibrationPut('cal',day,20)"),true);
 a.run("var snapshot=JSON.stringify(state);var file={text:async()=>snapshot}");
 const summary=a.json("reviewData('week')"),atlas=a.json("reviewEnergyAtlas(day,day)"),linked=a.json("blProjected(state.behaviors[0])"),raw=a.run("energyToday().raw");
 a.run("energyEventDelete('rest')");assert.equal(a.run("reflectElements(day,day).totalMinutes"),0);
 assert.equal(await a.run('importData(file)'),true);
 assert.equal(a.run("reflectElements(day,day).totalMinutes"),60);assert.equal(a.run("energyToday().raw"),raw);
 assert.deepEqual(a.json("reviewData('week')").current,summary.current);assert.deepEqual(a.json("reviewData('week')").energy,summary.energy);assert.deepEqual(a.json("reviewEnergyAtlas(day,day)"),atlas);assert.deepEqual(a.json("blProjected(state.behaviors[0])"),linked);
});

test('single pending entry hides zero deadlines and preserves the expanded list on completion',()=>{
 const a=app();a.run("state.tasks=[{id:'flex',...quickTaskDraft('阅读',30),done:'',planDay:date()}];homeMode='timeline'");
 const before=a.json('state');let h=a.run('todayPendingSummary()');assert.equal((h.match(/<button /g)||[]).length,1);assert.match(h,/任务板/);assert.match(h,/灵活 1/);assert.doesNotMatch(h,/截止|pending-separator/);
 a.run('todayPending()');h=a.run('todayPendingSummary()');assert.match(h,/aria-expanded="true"/);assert.match(h,/taskCompletionForm\('flex'\)/);assert.doesNotMatch(h,/today-pending-tabs/);assert.deepEqual(a.json('state'),before);
 a.run("state.tasks.push({id:'due',...quickTaskDraft('备课',30),done:'',planInbox:true,deadline:date()});render()");h=a.run('todayPendingSummary()');assert.match(h,/pending-deadline-count">截止 1/);assert.match(h,/pending-separator/);assert.ok(h.indexOf('备课')<h.indexOf('阅读'));
 a.run("state.tasks.find(t=>t.id==='due').done=date();render()");h=a.run('todayPendingSummary()');assert.match(h,/aria-expanded="true"/);assert.doesNotMatch(h,/pending-deadline-count|pending-separator/);a.run("todayPending()");assert.match(a.run('todayPendingSummary()'),/aria-expanded="false"/);
});

 test('inline pending panel collapses when switching date or task management and preserves expansion across render',()=>{
 const a=app();a.run("state.tasks=[{id:'flex',...quickTaskDraft('阅读',30),done:'',planDay:date()}];todayPending();render()");assert.match(a.run('todayPendingSummary()'),/aria-expanded="true"/);assert.match(a.run('todayPendingSummary()'),/taskCompletionForm/);a.run("setPlanningDay(addPlanDays(date(),1));setPlanningDay(date())");assert.match(a.run('todayPendingSummary()'),/aria-expanded="false"/);a.run("todayPending();setHomeMode('list');setHomeMode('timeline')");assert.match(a.run('todayPendingSummary()'),/aria-expanded="false"/);
 });

 test('pending summary has a distinct quest scroll icon and the inline list follows timeline styling',()=>{
 const a=app(),summary=a.run('todayPendingSummary()'),management=a.run('homeTaskManagementButton()'),css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(summary,/M8 21h12a2 2 0 0 0 2-2/);assert.doesNotMatch(management,/M8 21h12a2 2 0 0 0 2-2/);assert.match(summary,/class="pending-chevron"/);assert.match(css,/\.today-pending-list \.agenda-list\{[^}]*border:0;[^}]*background:transparent/);assert.match(css,/\.pending-title\{color:var\(--ink\);font-size:15px;font-weight:600;line-height:1\.4/);assert.match(css,/\.today-pending-list \.agenda-title strong\{font-size:15px;font-weight:500;line-height:1\.4/);assert.match(css,/\.pending-title,\.today-pending-list \.agenda-title strong\{font-size:14px/);assert.match(css,/\.pending-shortcut\[aria-expanded=true\] \.pending-chevron\{transform:rotate\(180deg\)/);
 });

 test('home labels are concise and scheduled deadline reminders remain visible without duplicate flexible counts',()=>{
 const a=app();a.run("state.tasks=[{id:'timed',...quickTaskDraft('定时临期任务',30),done:'',planDay:date(),planTime:'09:00',deadline:date()},{id:'normal',...quickTaskDraft('定时普通任务',30),done:'',planDay:date(),planTime:'11:00'},{id:'flex',...quickTaskDraft('灵活阅读',30),done:'',planDay:date()}]");
 const home=a.run('timelineHome()');assert.match(home,/<h2>时间线<\/h2>/);assert.match(home,/class="pending-title">任务板<\/span>/);assert.doesNotMatch(home,/<h2>今日时间线|class="pending-title">今日待办/);assert.match(home,/定时临期任务/);assert.match(home,/定时普通任务/);a.run('todayPending()');const pending=a.run('todayPendingSummary()');assert.match(pending,/定时临期任务/);assert.doesNotMatch(pending,/定时普通任务/);assert.match(pending,/灵活阅读/);assert.match(pending,/截止 1/);assert.match(pending,/灵活 1/);
 });

 test('imported timed calendar events retain rail-only completion while unimported previews remain import-only',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];var d=date(),start=+new Date(d+'T09:00:00');calendarSession.syncedDay=d;calendarSession.events=[{key:'event1',title:'授课',day:d,start,end:start+3600000,minutes:60,allDay:false,source:'google'}]");
 let html=a.run('timelineHome()');assert.match(html,/aria-label="导入待办"/);assert.doesNotMatch(html,/class="agenda-check"/);const before=a.json('[state.coins,state.xp,state.completions,energyToday().raw]');assert.equal(a.run('importCalendarEvent(0)'),true);html=a.run('timelineHome()');assert.doesNotMatch(html,/class="agenda-check"/);assert.match(html,/class="agenda-node-action/);assert.match(html,/aria-label="完成任务"/);assert.doesNotMatch(html,/aria-label="导入待办"/);assert.deepEqual(a.json('[state.coins,state.xp,state.completions,energyToday().raw]'),before);a.run('complete(state.tasks[0].id)');assert.doesNotMatch(a.run('timelineHome()'),/class="agenda-check"/);assert.match(a.run('timelineHome()'),/aria-label="已完成，查看任务详情"/);assert.equal(a.run('state.completions'),before[2]+1);
 });
 test('pending summary sits above the timeline heading with a compact transition into the axis',()=>{const a=app(),html=a.run('timelineHome()'),css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.ok(html.indexOf('home-timeline-shortcuts')<html.indexOf('home-timeline-toolbar'));assert.match(html,/<\/button><\/div><\/div><section class="agenda-section home-main-timeline">/);assert.match(css,/\.home-timeline-toolbar\+\.home-main-timeline\{margin-top:0\}/);});

 test('imported Apple reminders with a deadline can complete directly from task board without scheduling first',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];reminderLoad(JSON.stringify([{id:'r1',title:'交材料',due:date(),minutes:30}]))");const before=a.run('state.completions');assert.equal(a.run('reminderImport([0])'),1);assert.equal(a.run('state.tasks[0].planInbox'),true);a.run('todayPending()');const html=a.run('todayPendingSummary()');assert.match(html,/交材料/);assert.match(html,/class="agenda-schedule"/);assert.match(html,/class="agenda-check" aria-label="完成任务"/);assert.match(html,/taskCompletionForm/);assert.equal(a.run('state.completions'),before);a.run('taskCompletionForm(state.tasks[0].id)');assert.match(a.run("el('modal').innerHTML"),/确认完成/);a.run("complete(state.tasks[0].id,{minutes:30,energy:-2});complete(state.tasks[0].id,{minutes:30,energy:-2})");assert.equal(a.run('state.completions'),before+1);assert.equal(a.run('state.log.filter(l=>l.type==="task").length'),1);assert.doesNotMatch(a.run('todayPendingSummary()'),/pending-deadline-count|taskCompletionForm/);assert.match(a.run('todayPendingSummary()'),/agenda-done/);assert.match(a.run('todayPendingSummary()'),/completedTaskOptions/);assert.match(a.run('todayPendingSummary()'),/aria-expanded="true"/);
 });

 test('task management uses compact rows and one filter row without removing editing, completion or scheduling',()=>{const a=app();a.run("state.tasks=[{id:'today',...quickTaskDraft('阅读',30),done:'',planDay:date(),tags:['英语']},{id:'inbox',...quickTaskDraft('交材料',30),done:'',planInbox:true,deadline:date()},{id:'timed',...quickTaskDraft('备课',30),done:'',planDay:date(),planTime:'09:00'}];setHomeMode('list')");let h=a.run('tasksView()');assert.match(h,/返回时间线/);assert.doesNotMatch(h,/返回时间轴|class="card task| XP|金币/);assert.match(h,/management-filters/);assert.match(h,/标签筛选/);assert.match(h,/management-task-row/);assert.match(h,/taskForm\('today'\)/);assert.match(h,/taskCompletionForm\('today'\)/);assert.match(h,/openTaskScheduling\('today'\)/);a.run("setTaskScope('all');setTaskTagFilter('英语')");assert.match(a.run('tasksView()'),/阅读/);assert.doesNotMatch(a.run('tasksView()'),/交材料|备课/);a.run("setHomeMode('inbox')");h=a.run('tasksView()');assert.match(h,/交材料/);assert.match(h,/addTaskToday\('inbox'\)/);assert.match(h,/taskCompletionForm\('inbox'\)/);assert.doesNotMatch(h,/未来计划|management-filters/);});

 test('season palettes match settings swatches and maintain readable contrast',()=>{const a=app(),html=fs.readFileSync(require.resolve('../index.html'),'utf8');const luminance=hex=>[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);const contrast=(a,b)=>(Math.max(luminance(a),luminance(b))+.05)/(Math.min(luminance(a),luminance(b))+.05);for(const key of ['winter','spring','summer','autumn']){const rule=html.match(new RegExp(':root\\[data-theme="'+key+'"\\]\\{--bg:[^}]+\\}'))[0],color=k=>rule.match(new RegExp('--'+k+':#([0-9a-f]{6})'))[1],row=a.json("themeChoices.find(t=>t[0]==='"+key+"')");assert.equal('#'+color('theme-accent'),row[3]);assert.equal('#'+color('bg'),row[4]);assert.equal('#'+color('light'),row[5]);assert.equal('#'+color('green'),row[6]);assert.equal('#'+color('theme-action'),row[7]);assert.equal('#'+color('theme-action-ink'),row[8]);assert.equal(color('ink'),({winter:'293e50',spring:'35482b',summer:'494549',autumn:'513d2e'})[key]);assert.equal(color('muted'),({winter:'556879',spring:'5b6b51',summer:'656168',autumn:'75614e'})[key]);assert.ok(contrast(color('theme-action'),color('theme-action-ink'))>=4.5,key+' primary');assert.ok(contrast(color('green'),color('light'))>=4.5,key+' link');assert.ok(contrast(color('muted'),color('light'))>=4.5,key+' secondary');assert.ok(contrast(color('ink'),color('light'))>=4.5,key+' body');}});

 test('inbox add-today uses the calendar icon while retaining flexible planning and completion',()=>{const a=app();a.run("state.tasks=[{id:'inbox',...quickTaskDraft('句法复习',30),done:'',planInbox:true,deadline:date()}];setHomeMode('inbox')");const html=a.run('tasksView()');assert.match(html,/class="agenda-schedule management-add-today" aria-label="加入今天"/);assert.match(html,/M17\.5 13\.5v8M13\.5 17\.5h8/);assert.doesNotMatch(html,/＋ 今天/);assert.match(html,/taskCompletionForm\('inbox'\)/);assert.equal(a.run("addTaskToday('inbox')"),true);assert.equal(a.run('state.tasks[0].planDay'),a.run('date()'));assert.equal(a.run('state.tasks[0].planTime'),'');assert.equal(a.run('state.tasks[0].planInbox'),false);assert.equal(a.run('state.tasks[0].deadline'),a.run('date()'));assert.equal(a.run('homeMode'),'timeline');});

test('profile review cards share settings geometry and observation page has one compact heading',()=>{
 const a=app(),before=a.json('state'),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.profile-tab-panel \.reflection-links>button,\.profile-tab-panel \.reflection-links>button:last-child\{background:var\(--paper\);border:1px solid var\(--line\);border-radius:13px/);
 assert.match(css,/\.profile-tab-panel \.reflection-links strong\{font-size:14px;font-weight:650;line-height:1\.5\}/);
 const menu=a.run("profileView('review')");assert.match(menu,/openBehaviorFrom\('profile'\)/);
 a.run("openBehaviorFrom('profile')");let html=a.run('behaviorView()');
 assert.equal((html.match(/日常观察/g)||[]).length,1);
 assert.equal((html.match(/新建观察/g)||[]).length,1);
 assert.match(html,/behavior-page-top[\s\S]*返回角色/);
 assert.match(html,/behavior-page-heading[\s\S]*近期变化/);
 assert.match(html,/onclick="behaviorArchive\(\)"/);
 assert.match(a.run('behaviorCompactList(true)'),/behavior-compact-heading/);
 a.run("openBehaviorFrom('rhythm')");assert.match(a.run('behaviorView()'),/返回节律/);
 assert.deepEqual(a.json('state'),before);
});

test('energy associations use bounded flow tags, preserve native form values and support toggle selection',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'read',name:'阅读'},{...bdefault(),id:'run',name:'运动'}];state.journeys=[{...journeyDefault('教材'),id:'book',total:10,unit:'小节'}]");
 let html=a.run("energyEventLinkSettings(null,date(),'测试')");
 assert.match(html,/data-energy-tag-panel hidden/);assert.match(html,/data-energy-link-summary[^>]*>添加关联<\/span>/);
 assert.match(html,/name="behaviorIds"/);assert.match(html,/name="linkedJourneyId"/);
 assert.match(html,/energy-note-composer[\s\S]*测试[\s\S]*energy-note-tools/);
 html=a.run("energyEventLinkSettings({behaviorIds:['read'],linkedJourneyId:'book',linkedJourneyQuantity:2,date:date()},date())");
 assert.match(html,/行为 1 · 旅程 1/);assert.match(html,/value="read" selected/);assert.match(html,/value="book" selected/);assert.match(html,/data-energy-tag="behavior" data-id="read" aria-pressed="true"/);
 a.run("var foldSummary={},behaviorSummary={},journeySummary={},panel={tagName:'DIV',hidden:true},entry={setAttribute(k,v){this[k]=v}},tag={dataset:{energyTag:'behavior',id:'read'},setAttribute(k,v){this[k]=v}},form={dataset:{day:date()},elements:{event:{value:'阅读'},behaviorIds:{options:[{value:'read',selected:true},{value:'run',selected:false}]},linkedJourneyId:{value:'book',dataset:{}},linkedJourneyQuantity:{value:'2'}},querySelector(s){return s==='[data-energy-tag-panel]'?panel:s==='[data-energy-link-entry]'?entry:s==='[data-energy-link-summary]'?foldSummary:s.includes('behavior')?behaviorSummary:s.includes('journey')?journeySummary:null},querySelectorAll(s){return s==='[data-energy-tag]'?[tag]:[]}};tag.form=form;form.elements.linkedJourneyId.form=form;energyEventBehaviorChanged(form)");
 assert.equal(a.run('foldSummary.textContent'),'行为 1 · 旅程 1');assert.deepEqual(a.json('energyEventFormBehaviors(form,null)'),['read']);
 a.run("energyEventTagChoose({form,dataset:{energyTag:'behavior',id:'run'}})");assert.equal(a.run('foldSummary.textContent'),'行为 2 · 旅程 1');
 a.run("energyEventTagChoose(tag);energyEventTagChoose({form,dataset:{energyTag:'behavior',id:'run'}});energyEventTagChoose({form,dataset:{energyTag:'journey',id:'book'}})");
 assert.equal(a.run('foldSummary.textContent'),'添加关联');assert.equal(a.run("tag['aria-pressed']"),'false');
 a.run('energyEventLinkToggle(form,true)');assert.equal(a.run('panel.hidden'),false);a.run('energyEventLinkToggle(form,false)');assert.equal(a.run('panel.hidden'),true);
 assert.match(a.run('taskLinkSettings({},date(),true)'),/data-energy-tag-panel[^>]*hidden/);
});

test('manual task and energy names are independent, excluding imported tasks and preserving deleted suggestion records',()=>{
 const a=app();a.run("state.tasks=[{id:'manual',name:'阅读书籍',cat:4,minutes:30,tags:['阅读']},{id:'imported',name:'阅读日程',calendarKey:'cal'},{id:'rem',name:'阅读提醒',reminderKey:'rem'}];state.reminderImports=[{taskId:'removedrem'}];state.log=[{type:'task',taskId:'manual',text:'阅读书籍',cat:4,minutes:45,time:4},{type:'task',taskId:'manual',text:'阅读书籍',cat:4,minutes:75,time:3},{type:'task',taskId:'removedrem',text:'阅读旧提醒',time:2},{type:'task',text:'阅读旧日历',calendarKey:'cal',time:1},{type:'energy_event',text:'阅读书籍',time:5}]");
 assert.deepEqual(a.json("taskNameSuggestions('阅读')"),['阅读书籍']);
 assert.deepEqual(a.json("energyEventSuggestions('阅读')"),['阅读书籍']);
 assert.equal(a.run("taskNameSuggestionData('阅读书籍').minutes"),60);
 a.run("nameSuggestionSet('task',[nameSuggestionKey('阅读书籍')])");assert.deepEqual(a.json("taskNameSuggestions('阅读')"),[]);assert.deepEqual(a.json("energyEventSuggestions('阅读')"),['阅读书籍']);assert.equal(a.run('state.log.length'),5);
 a.run("nameSuggestionRestore('task','阅读书籍')");assert.deepEqual(a.json("taskNameSuggestions('阅读')"),['阅读书籍']);
 a.run("nameSuggestionSet('energy',[nameSuggestionKey('阅读书籍')])");assert.deepEqual(a.json("energyEventSuggestions('阅读')"),[]);assert.deepEqual(a.json("taskNameSuggestions('阅读')"),['阅读书籍']);
 assert.match(a.run("taskNameField('任务名称')"),/role="listbox" aria-label="历史任务" hidden/);
 assert.match(a.run("nameSuggestionRow('task','阅读书籍',0,'60 分')"),/移除联想 阅读书籍/);
});

test('record management has one entry per tool, separate from rewards, with independent searchable name lists',()=>{
 const a=app(),view=a.run("profileView('settings')"),rewards=a.run('rewardSettingsView()');
 assert.match(view,/data-profile-fold="records"/);assert.doesNotMatch(view,/data-profile-fold="tags"/);
 for(const action of ['tagManager()','nameSuggestionManager()','smartRulesForm()','taskClassificationReview()']){assert.ok(view.includes('onclick="'+action+'"'));assert.ok(!rewards.includes('onclick="'+action+'"'))}
 a.run("state.tasks=[{id:'manual',name:'阅读书籍'},{id:'cal',name:'阅读日程',calendarKey:'cal'}];state.log=[{type:'energy_event',text:'阅读杂志',time:4},{type:'energy_event',text:'散步',time:3}]");
 assert.deepEqual(a.json("nameManagerNames('task')"),['阅读书籍']);assert.deepEqual(a.json("nameManagerNames('energy','阅读')"),['阅读杂志']);
 a.run("nameSuggestionManager('task')");assert.match(a.run("el('modal').innerHTML"),/阅读书籍/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/阅读日程|阅读杂志/);
 a.run("nameSuggestionManager('energy')");assert.match(a.run("el('modal').innerHTML"),/阅读杂志/);
 a.run("nameSuggestionSet('energy',[nameSuggestionKey('阅读杂志')])");assert.deepEqual(a.json("nameManagerNames('energy')"),['散步']);assert.equal(a.run('state.log.length'),2);
 a.run("smartRulesForm()");assert.doesNotMatch(a.run("el('modal').innerHTML"),/清空任务联想|清空能量联想/);
});

test('timeline focus shortcut selects a saved today task without starting or replacing a session',()=>{
 const a=app();a.run("state.tasks=[{id:'work',...quickTaskDraft('备课',90),planDay:date(),planInbox:false,done:''},{id:'read',...quickTaskDraft('阅读',30),planDay:date(),planInbox:false,done:''},{id:'future',...quickTaskDraft('明天备课',60),planDay:addPlanDays(date(),1),planInbox:false,done:''}];state.timer.duration=45;state.timer.remaining=2700;state.timer.task='';state.timer.journeyId='';state.timer.end=null;state.timer.sessionStartedAt=null");
 assert.match(a.run("agendaTaskContent(state.tasks[0],{rail:true})"),/agenda-focus-shortcut/);
 assert.match(a.run("agendaTaskContent(state.tasks[0],{flex:true})"),/agenda-meta">.*agenda-focus-shortcut.*agenda-check/);
 assert.equal(a.run("agendaFocusShortcut(state.tasks[2],true)"),'');
 assert.equal(a.run("agendaFocusShortcut({...state.tasks[0],calendarKey:'cal'})"),'');
 assert.equal(a.run("agendaFocusShortcut({...state.tasks[0],done:date()})"),'');
 assert.equal(a.run("taskFocusEntry('work')"),true);assert.deepEqual(a.json('[state.timer.task,state.timer.cat,state.timer.duration,state.timer.remaining,state.timer.end,page]'),['work',0,90,5400,null,'focus']);
 a.run("state.timer.sessionStartedAt=Date.now();state.timer.end=Date.now()+100000;var oldEnd=state.timer.end");
 assert.equal(a.run("taskFocusEntry('read')"),false);assert.equal(a.run('state.timer.end===oldEnd'),true);assert.equal(a.run("taskFocusEntry('work')"),true);assert.equal(a.run('state.timer.end===oldEnd'),true);assert.match(a.run("agendaFocusShortcut(state.tasks[0])"),/data-focus-active="true".*返回专注/);
 assert.match(a.run("agendaTaskContent(state.tasks[0],{rail:true})"),/专注中/);
 a.run("state.timer.end=null");assert.match(a.run("agendaFocusShortcut(state.tasks[0])"),/专注已暂停/);
 const index=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.doesNotMatch(index,/task-detail-execution|taskDetailActions\(/);
});

test('inline sprout combines action with focus history without nested buttons or duplicate labels',()=>{
 const a=app();a.run("var day=date();state.tasks=[{id:'read',...quickTaskDraft('阅读',60,'daily'),done:''}];state.log=[{type:'focus',taskId:'read',date:day,minutes:25}];state.timer.task='';state.timer.end=null;state.timer.sessionStartedAt=null");
 let h=a.run("agendaTaskContent(state.tasks[0],{rail:true})");assert.match(h,/agenda-title-hit[^>]*>.*<\/button><span class="agenda-meta">.*agenda-focus-shortcut agenda-focus-label/);
 assert.equal((h.match(/agenda-focus-shortcut/g)||[]).length,1);assert.equal((h.match(/专注 25\/60 分钟/g)||[]).length,1);assert.match(h,/M32 56Q35 37 31 23/);
 a.run("state.timer.task='read';state.timer.sessionStartedAt=Date.now();state.timer.end=Date.now()+60000");h=a.run("agendaTaskContent(state.tasks[0],{rail:true})");assert.match(h,/专注中 · 已 25 分/);assert.equal((h.match(/agenda-focus-shortcut/g)||[]).length,1);
 a.run("state.tasks[0].done=day");h=a.run("agendaTaskContent(state.tasks[0],{rail:true})");assert.doesNotMatch(h,/agenda-focus-shortcut/);assert.match(h,/class="agenda-focus-label">.*专注 25 分钟/);assert.match(h,/M32 56Q35 37 31 23/);
});

test('character growth panel combines statistics and seven attributes, preserving shared hero and user data',()=>{
 const a=app();a.run("state.completions=18;state.focusMinutes=54;state.attr=[375,110,0,88,0,0,0]");const before=a.json('state'),g=a.run("profileView('growth')"),r=a.run("profileView('review')"),s=a.run("profileView('settings')");
 assert.match(g,/class="card character-growth-panel"><div class="character-growth-stats">.*<strong>18<\/strong>.*完成任务.*<strong>54<\/strong>.*累计专注 · 分钟.*character-attribute-heading.*七元素属性.*character-attributes/);
 assert.equal((g.match(/class="attr" data-element=/g)||[]).length,7);assert.match(g,/Lv\. 4 · 375 XP/);assert.match(g,/onclick="editCats\(\)"/);assert.doesNotMatch(g,/<div class="two"><div class="card"><small>完成任务/);
 assert.match(g,/class="hero character-hero"/);for(const html of [r,s])assert.doesNotMatch(html,/class="hero character-hero"/);
 for(const html of [r,s])assert.doesNotMatch(html,/character-growth-panel/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.hero\.character-hero\{min-height:165px/);assert.match(css,/\.character-growth-stats\{[^}]*border-bottom:1px solid var\(--line\)/);
 assert.deepEqual(a.json('state'),before);
});

test('experience starlight is distinct from energy spirit, coin and timeline focus sprout',()=>{
 const a=app(),xp=a.run("resourceIcon('xp')"),ep=a.run("resourceIcon('ep')"),coin=a.run("resourceIcon('coin')"),focus=a.run("timelineSproutIcon()");
 assert.match(xp,/resource-icon resource-xp/);assert.match(xp,/M32 5 40 22 59 32/);assert.match(xp,/#8FBBB9/);assert.match(xp,/cx="32" cy="32" r="4.5"/);assert.doesNotMatch(xp,/M32 54V29/);
 assert.match(ep,/M24 3 C37 17 42 24 34 36/);assert.match(coin,/fill="#E9C575"/);assert.match(focus,/M32 56Q35 37 31 23/);
 assert.match(a.run("taskEditorRewardPreview()"),/resource-xp[^>]*>.*M32 5 40 22 59 32/);
});

test('timeline and growth panel retain their sprout while the timer uses its own growth icon',()=>{
 const a=app(),icon=a.run('timelineSproutIcon()'),before=a.json('state');
 assert.match(icon,/class="focus-sprout-icon"/);assert.match(icon,/M32 35Q9 36 6 15Q29 10 32 35Z/);assert.match(icon,/--sprout-right,#88af94/);assert.match(icon,/aria-hidden="true"/);
 assert.match(a.run('focusView()'),/class="focus-clock-sprout" data-focus-state="idle" id="focus-growth"[^>]*><svg class="focus-growth-icon"/);
 assert.match(a.run("profileView('growth')"),/class="character-stat-value"><svg class="focus-sprout-icon"/);
 assert.deepEqual(a.json('state'),before);
 a.run('state.timer.remaining=600;state.timer.sessionStartedAt=Date.now()-1000');
 assert.match(a.run('focusView()'),/class="focus-clock-sprout" data-focus-state="paused"/);
 a.run('state.timer.end=Date.now()+600000');
 assert.match(a.run('focusView()'),/class="focus-clock-sprout" data-focus-state="running"/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.focus-timer-stage \.ringcontent \.focus-clock-sprout svg\{position:static;inset:auto;width:100%;height:100%;transform:translateY\(5\.46875px\)/);
});


test('task completion reuses energy association composer without altering task association defaults',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'read',name:'阅读'},{...bdefault(),id:'run',name:'运动'}];state.journeys=[{...journeyDefault('教材'),id:'book',total:10,unit:'小节'}];state.tasks=[{...quickTaskDraft('阅读',30),id:'readtask',done:'',behaviorIds:['read'],linkedJourneyId:'book'}];taskCompletionForm('readtask')");
 const html=a.run("el('modal').innerHTML");assert.match(html,/energy-note-composer[\s\S]*name="note"[\s\S]*energy-note-tools/);assert.match(html,/data-energy-tag-panel hidden/);assert.match(html,/行为 1 · 旅程 1/);assert.match(html,/data-energy-tag="behavior" data-id="read" aria-pressed="true"/);assert.match(html,/data-energy-tag="journey" data-id="book" aria-pressed="true"/);assert.match(html,/name="linkedJourneyQuantity"/);assert.doesNotMatch(html,/name="energyNote"/);
 a.run("var summary={},entry={setAttribute(k,v){this[k]=v}},panel={tagName:'DIV',hidden:true},bs={},js={},form={dataset:{taskId:'readtask',completionDay:date()},elements:{behaviorIds:{options:[{value:'read',selected:true},{value:'run',selected:false}]},linkedJourneyId:{value:'book',dataset:{}},linkedJourneyQuantity:{value:'2'}},querySelector(s){return s==='[data-energy-tag-panel]'?panel:s==='[data-energy-link-entry]'?entry:s==='[data-energy-link-summary]'?summary:s.includes('behavior')?bs:s.includes('journey')?js:null},querySelectorAll(){return []}};form.elements.linkedJourneyId.form=form;energyEventTagChoose({form,dataset:{energyTag:'behavior',id:'run'}})");
 assert.equal(a.run('summary.textContent'),'行为 2 · 旅程 1');assert.deepEqual(a.json("taskBehaviorSelection(form,state.tasks[0])"),['read','run']);a.run("energyEventTagChoose({form,dataset:{energyTag:'journey',id:'book'}})");assert.equal(a.run('summary.textContent'),'行为 2');assert.equal(a.run('form.elements.linkedJourneyQuantity.value'),'');assert.equal(a.run('state.tasks[0].linkedJourneyId'),'book');
});

test('focus investment compares equal elapsed days and counts only actual focus records',()=>{
 const a=app();a.run("state.log=[{type:'focus',date:'2026-12-07',minutes:30,cat:1},{type:'focus',date:'2026-12-09',minutes:45,cat:4,source:'manual'},{type:'task',date:'2026-12-09',minutes:90,cat:4},{type:'focus',date:'2026-11-30',minutes:20,cat:1},{type:'focus',date:'2026-12-02',minutes:10,cat:4},{type:'focus',date:'2026-12-03',minutes:99,cat:1}]");
 const w=a.json("focusInvestmentStats('week','2026-12-09')");assert.equal(w.currentMinutes,75);assert.equal(w.previousMinutes,30);assert.equal(w.minutes,75);assert.equal(w.buckets[3].current,null);assert.equal(w.elements[4].minutes,45);assert.equal(w.previous.to,'2026-12-02');assert.equal(a.run("focusInvestmentTotal('2026-12-07','2026-12-09')"),75);
 a.run("state.log=[{type:'focus',date:'2026-03-28',minutes:30,cat:1},{type:'focus',date:'2026-03-31',minutes:15,cat:4},{type:'focus',date:'2026-02-28',minutes:20,cat:1}]");
 const m=a.json("focusInvestmentStats('month','2026-03-31')");assert.equal(m.matched,28);assert.equal(m.current.to,'2026-03-28');assert.equal(m.currentMinutes,30);assert.equal(m.minutes,45);assert.equal(m.previousMinutes,20);assert.equal(m.buckets[4].current,null);
 a.run("focusInvestmentReport('week')");const html=a.run("el('modal').innerHTML");assert.match(html,/投入统计/);assert.match(html,/专注趋势/);assert.match(html,/专注元素分布/);assert.doesNotMatch(html,/element-donut/);assert.match(a.run('focusView()'),/本周专注/);
});


test('focus clock sprout is below the timer digits',()=>{const a=app();const html=a.run('focusView()');assert.ok(html.indexOf('id="focus-clock-status"')<html.indexOf('id="clock"'));assert.ok(html.indexOf('id="clock"')<html.indexOf('class="focus-clock-sprout"'));assert.match(html,/class="focus-clock-sprout" data-focus-state="idle"/);});


test('focus growth stages are visual only and follow the actual clock, including pause and overtime',()=>{
 const a=app();
 assert.equal(a.run('focusGrowthProgress({duration:25,remaining:1500,end:null})'),0);
 const g=p=>a.json('focusGrowthState('+p+')');
 assert.equal(g(0).stage,'leaf');assert.equal(g(0).leafSize,.6);assert.equal(g(0).detail,0);
 assert.equal(g(.23).leafSize,1);assert.equal(g(.23).detail,1);
 assert.equal(g(.25).stage,'flower');assert.equal(g(.25).flowerSize,.6);assert.equal(g(.25).detail,0);
 assert.equal(g(.60).flowerSize,1);assert.ok(g(.60).detail>.99);
 assert.equal(g(.65).stage,'fruit');assert.equal(g(.65).fruitSize,.78);
 assert.ok(g(.80).fruitSize<g(1).fruitSize);assert.equal(g(.80).fruitLight,'rgb(184,206,159)');assert.equal(g(1).fruitLight,'rgb(235,163,148)');assert.equal(g(1).fruitSize,1);
 assert.deepEqual(g(2),g(1));
 const now=1000000;
 const running={duration:25,end:now+750000,remaining:1500,sessionStartedAt:now-750000};
 const paused={...running,end:null,remaining:750,sessionPausedAt:now};
 a.run('var growthRunning='+JSON.stringify(running)+',growthPaused='+JSON.stringify(paused));
 assert.equal(a.run('focusGrowthProgress(growthRunning,1000000)'),.5);
 assert.equal(a.run('focusGrowthProgress(growthPaused,1000000)'),.5);
 assert.equal(a.run('focusGrowthStyle(growthPaused,1000000)'),a.run('focusGrowthStyle(growthPaused,1600000)'));
 assert.equal(a.run('focusGrowthProgress({...growthPaused,end:1600000+750000},1600000)'),.5);
 assert.equal(a.run('focusGrowthProgress(growthRunning,2000000)'),1);
 assert.equal(a.run('focusGrowthStyle(growthRunning,2000000)'),a.run('focusGrowthStyle(growthRunning,3000000)'));
 const svg=a.run('focusGrowthIcon()');assert.match(svg,/focus-growth-leaf/);assert.match(svg,/focus-growth-flower/);assert.match(svg,/focus-growth-fruit/);
 a.run("var growthNode=el('focus-growth');growthNode.setAttribute=function(k,v){this[k]=v};state.timer.duration=25;state.timer.remaining=750;state.timer.sessionStartedAt=Date.now()-750000;state.timer.end=null;drawTimer()");
 assert.match(a.run('growthNode.style'),/--growth-flower:1/);
 assert.match(a.run('growthNode.style'),/--growth-leaf:0/);
});


test('focus growth icon has no external shadow and retains its fixed position',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const css=html.match(/\.focus-timer-stage \.ringcontent \.focus-clock-sprout svg\{([^}]+)\}/)[1];
 assert.doesNotMatch(css,/filter|shadow/);assert.match(css,/transform:translateY\(5\.46875px\)/);
 assert.doesNotMatch(html,/--growth-shadow/);
 const a=app();assert.match(a.run('focusGrowthIcon()'),/linearGradient/);
});


test('focus growth scales around its centered SVG origin rather than a percentage center',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.focus-growth-layer\{transform-box:view-box;transform-origin:0px 0px;/);
 assert.match(html,/\.focus-growth-leaf\{[^}]*translate\(-\.11px,1\.96px\)/);
 assert.match(html,/\.focus-growth-flower\{[^}]*translate\(-\.01px,-\.43px\)/);
 assert.match(html,/\.focus-growth-fruit\{[^}]*translate\(-\.04px,\.06px\)/);
 assert.match(html,/\.growth-flower-center\{transform-box:view-box;transform-origin:0px 0px;/);
 const a=app();assert.match(a.run('focusGrowthIcon()'),/viewBox="-22 -22 44 44"/);
});


test('focus ring grows proportionally and note remains a compact lower entry',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.focus-timer-stage \.ring\{width:min\(280px,79\.84375vw\);max-width:100%/);
 assert.match(html,/\.focus-clock-sprout\{[^}]*width:39\.375px;height:39\.375px/);
 assert.match(html,/\.focus-note-fold\{background:transparent;border:0/);
 const a=app();a.run("focusDraft('保留灵感')");const v=a.run('focusView()');
 assert.ok(v.indexOf('id="focus-reward-line"')<v.indexOf('专注随手记')&&v.indexOf('专注随手记')<v.indexOf('class="focus-stats"'));
 assert.match(v,/class="focus-note-fold">/);assert.match(v,/已有草稿/);assert.match(v,/保留灵感/);assert.match(v,/自动保存/);
});

test('living mirror compares only observed activities, gives readable evidence and does not mutate records',()=>{
 const a=app();
 a.run("state.log=[];state.journeys=[];state.behaviors=[];for(const [d,m] of [['2026-12-01',30],['2026-12-07',50],['2026-12-08',60]])state.log.push({type:'task',date:d,text:'阅读<随记>',minutes:m,cat:4});");
 const before=a.json('state'),rows=a.json("livingReviewObservations(reviewData('week','2026-12-13'),'2026-12-13')");
 assert.ok(rows.some(x=>x.kind==='生活结构'&&x.body.includes('阅读<随记>')));
 assert.ok(rows.some(x=>x.kind==='自然生长'&&x.title.includes('阅读<随记>')));
 assert.match(a.run("deepReviewInsightMarkup(reviewData('week','2026-12-13'))"),/阅读&lt;随记&gt;/);
 assert.deepEqual(a.json('state'),before);
 a.run("state.log=state.log.filter(x=>x.date>='2026-12-07')");
 assert.ok(!a.json("livingReviewObservations(reviewData('week','2026-12-13'),'2026-12-13')").some(x=>x.kind==='生活结构'||x.kind==='自然生长'));
});
test('elemental resonance excludes unknown, future and current days and requires five paired records per group',()=>{
 const a=app();
 a.run("state.log=[];state.journeys=[];state.behaviors=[];var ds=['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11'];ds.forEach((d,i)=>{state.log.push({type:'task',date:d,text:'A',minutes:i<5?20:90,cat:0},{type:'task',date:d,text:'B',minutes:i<5?90:20,cat:4})});state.log.push({type:'task',date:'2026-12-12',text:'unpaired',minutes:999,cat:0},{type:'task',date:'2026-12-14',text:'today',minutes:999,cat:0},{type:'task',date:'2026-12-14',text:'today',minutes:999,cat:4});");
 const before=a.json('state'),r=a.json("livingResonance({to:'2026-12-14'},'2026-12-14')");
 assert.equal(r.a,0);assert.equal(r.b,4);assert.equal(r.lo.length,5);assert.equal(r.hi.length,5);assert.equal(r.delta,-70);
 assert.ok(r.lo.concat(r.hi).every(x=>x.day<'2026-12-14'));
 assert.deepEqual(a.json('state'),before);
 a.run("state.log=state.log.filter(x=>!(x.date==='2026-12-11'&&x.cat===4))");
 assert.equal(a.run("livingResonance({to:'2026-12-14'},'2026-12-14')"),null);
});
test('living energy source observations use all saved EP, separate gross recovery and drain, and ignore missing activities',()=>{
 const a=app();a.run("state.log=[];state.behaviors=[];state.journeys=[];for(const [i,d,name,energy] of [[1,'2026-12-01','散步',4],[2,'2026-12-08','散步',4],[3,'2026-12-08','散步',4],[4,'2026-12-08','散步',-2],[5,'2026-12-08','仅本期',99],[6,'2026-12-01','仅前期',-99],[7,'2026-12-01','备课',-5],[8,'2026-12-08','备课',-5],[9,'2026-12-08','备课',-5]])state.log.push({type:'energy_event',id:'lv'+i,date:d,text:name,energy});");
 const rows=a.json("livingReviewObservations(reviewData('week','2026-12-13'),'2026-12-13')"),e=rows.find(x=>x.kind==='能量节律');
 assert.deepEqual(e.visual.items.map(v=>[v.name,v.direction,v.before,v.current,v.delta]),[['散步','recovery',4,8,4],['备课','drain',5,10,5]]);
 assert.match(e.body,/恢复增加/);assert.match(e.body,/消耗增加/);assert.doesNotMatch(e.body,/仅本期|仅前期/);
});

test('journal imprints count each literal term once per note, support Chinese and English, and exclude saved reviews',()=>{
 const a=app();
 a.run("var notes=[{day:'2026-12-01',note:'今天阅读 阅读，生命感。Reading reading THE.',id:'a'},{day:'2026-12-02',note:'不焦虑，reading and creativity.',id:'b'},{day:'2026-12-03',note:'阅读',review:true},{day:'2026-11-01',note:'阅读',id:'c'},{day:'2026-12-15',note:'阅读',id:'future'}];var ix=imprintData('month','2026-12-14',notes);");
 assert.equal(a.run("ix.current.rows.length"),2);
 assert.equal(a.run("ix.current.byTerm.get('阅读').length"),1);
 assert.equal(a.run("ix.current.byTerm.get('reading').length"),2);
 assert.equal(a.run("ix.current.byTerm.has('the')"),false);
 assert.equal(a.run("ix.current.byTerm.has('今天')"),false);
 assert.equal(a.run("ix.current.byTerm.has('生命感')"),true);
 assert.equal(a.run("ix.current.byTerm.has('焦虑')"),true);
 assert.equal(a.run("ix.prior.byTerm.get('阅读').length"),1);
 assert.match(a.run('imprintCloud(ix)'),/imprintDetail/);
});
test('journal imprints support six periods, include old notes, and do not modify state or journal filters',()=>{
 const a=app();a.run("state.log=[];state.journeys=[];state.behaviors=[];state.rhythm.days={};state.lifeNotes=[{id:'one',day:date(),title:'测试',note:'阅读 阅读 creativity',tags:[]},{id:'old',day:jfrom(jord(date())-400),title:'旧记',note:'独处',tags:[]}];lifeQuery='保留搜索';lifeFilter='task';");
 const before=a.json('state');a.run("imprintOpen('month')");let h=a.run("el('modal').innerHTML");
 assert.match(h,/人生手记/);assert.match(h,/关键词云/);assert.doesNotMatch(h,/>对照</);assert.match(h,/去年/);
 a.run("imprintDetail('month','阅读')");h=a.run("el('modal').innerHTML");assert.match(h,/1 篇相关手记/);assert.match(h,/<mark class="imprint-marker">阅读<\/mark> <mark class="imprint-marker">阅读<\/mark> creativity/);
 a.run("imprintBack()");assert.equal(a.run('lifeQuery'),'保留搜索');assert.equal(a.run('lifeFilter'),'task');
 assert.deepEqual(a.json('state'),before);
 assert.equal(a.run("imprintBounds('year','2026-12-14').p.from"),'2026-01-01');
 assert.equal(a.run("imprintBounds('lastyear','2026-12-14').p.to"),'2025-12-31');
 a.run("periodReview('week','xp','overview')");assert.match(a.run("el('modal').innerHTML"),/心灵印记/);
 a.run("imprintOpen('week','review','xp');imprintReport('year');imprintBack()");h=a.run("el('modal').innerHTML");assert.match(h,/旅程复盘/);assert.match(h,/periodReview\('week','xp','overview'\)/);
});
test('journal imprints escape rendered text, retain English contractions and tolerate absent data',()=>{
 const a=app();const r=a.run("imprintAction('imprintDetail','month',\"a'bc\",false,30)");
 assert.ok(!r.includes('"'));assert.match(r,/&#39;/);
 assert.match(a.run("imprintCloud(imprintData('month','2026-12-14',[]))"),/暂未提取/);
});

test('imprints tabs display separate content, retain navigation and avoid duplicated keyword counts',()=>{
 const a=app();a.run("state.log=[];state.journeys=[];state.behaviors=[];state.rhythm.days={};state.lifeNotes=[{id:'one',day:date(),title:'测试',note:'阅读 阅读 creativity',tags:[]},{id:'prior',day:reviewPrevious(reflectPeriod('month',date()),'month').from,title:'旧记',note:'阅读',tags:[]}];");
 a.run("imprintOpen('month')");let h=a.run("el('modal').innerHTML");
 assert.match(h,/imprint-cloud/);assert.match(h,/imprint-tabs/);assert.doesNotMatch(h,/imprint-compare-row/);assert.doesNotMatch(h,/journal-list/);assert.doesNotMatch(h,/<small>1<\/small>/);
 assert.match(h,/1 篇 · [\d,]+ 字符/);
 a.run("imprintReport('month','compare')");h=a.run("el('modal').innerHTML");assert.match(h,/imprint-cloud/);assert.doesNotMatch(h,/imprint-compare-row|>对照<|journal-list/);
 a.run("imprintDetail('month','阅读',false,30,'compare')");assert.match(a.run("el('modal').innerHTML"),/返回印记/);
 assert.deepEqual(a.json("imprintTabs.map(x=>x[1])"),['印记','手记']);
 a.run("imprintReport('month','notes')");h=a.run("el('modal').innerHTML");assert.match(h,/journal-list/);assert.match(h,/阅读 阅读 creativity/);assert.doesNotMatch(h,/imprint-cloud|imprint-compare-row/);assert.equal(a.run('lifeJournalPeriod'),'month');assert.equal(a.run('lifeFiltered().length'),1);
 a.run("imprintDetail('month','阅读')");h=a.run("el('modal').innerHTML");assert.match(h,/journal-list/);assert.match(h,/<mark class="imprint-marker">阅读<\/mark> <mark class="imprint-marker">阅读<\/mark> creativity/);assert.match(h,/返回印记/);
 a.run("imprintReport('year','compare')");h=a.run("el('modal').innerHTML");assert.doesNotMatch(h,/journal-list/);
 a.run("lifeJournal()");h=a.run("el('modal').innerHTML");assert.match(h,/imprint-cloud/);assert.doesNotMatch(h,/journal-list/);
 a.run("lifeJournal('all','all')");assert.equal(a.run('lifeFiltered().length'),2);
});

test('imprint stopwords remove conversational fragments without suppressing meaningful negative or positive themes',()=>{
 const a=app();
 for(const term of ['都不','也没有','我也','并不是','不太','是不是','哈哈哈','越来越','其实','不知道','的话','别的','don’t','the']){
  assert.equal(a.run("imprintTerms("+JSON.stringify(term)+").size"),0,term);
 }
 for(const term of ['自由','生命感','不安','焦虑','独处','阅读','工作压力','疲惫','creativity','well-being']){
  assert.equal(a.run("imprintTerms("+JSON.stringify(term)+").has("+JSON.stringify(term)+")"),true,term);
 }
 assert.equal(a.run("imprintTerms('今天都不焦虑，也没有疲惫。阅读阅读。').has('都不')"),false);
 assert.equal(a.run("imprintTerms('今天都不焦虑，也没有疲惫。阅读阅读。').has('焦虑')"),true);
});
test('journal opens imprints directly without a nested entry and review retains selected period',()=>{
 const a=app();a.run("lifeJournal()");let h=a.run("el('modal').innerHTML");
 assert.match(h,/人生手记/);assert.match(h,/imprint-tabs/);assert.doesNotMatch(h,/class="ghost imprint-entry"/);assert.ok(h.indexOf('>印记<')<h.indexOf('>手记<'));assert.doesNotMatch(h,/>对照</);
 a.run("periodReview('lastmonth','minutes','overview')");h=a.run("el('modal').innerHTML");assert.match(h,/class="ghost imprint-entry"/);assert.equal((h.match(/>心灵印记</g)||[]).length,1);
 assert.ok(h.indexOf('七境投入')<h.indexOf('>心灵印记<'));
 a.run("imprintOpen('lastmonth','review','minutes');imprintBack()");assert.match(a.run("el('modal').innerHTML"),/旅程复盘/);
});

test('circular imprints layout is deterministic, horizontal, in bounds, non-overlapping and keeps all 15 terms',()=>{
 const a=app();a.run("var circleWords=['生命感','自由','独处','阅读','馄饨','探索','好吃','接纳','成长','平静','创造','散步','心流','陪伴','well-being'].map((term,i)=>({term,count:15-i}));");
 const v=a.json('imprintCloudLayout(circleWords)');assert.equal(v.length,15);assert.deepEqual(v,a.json('imprintCloudLayout(circleWords)'));assert.equal(v[0].x,160);assert.equal(v[0].y,160);
 for(const [i,w] of v.entries()){assert.ok((Math.abs(w.x-160)+w.width/2)**2+(Math.abs(w.y-160)+w.height/2)**2<=150**2);for(const q of v.slice(0,i))assert.ok(Math.abs(w.x-q.x)>=(w.width+q.width)/2||Math.abs(w.y-q.y)>=(w.height+q.height)/2);}
 assert.equal(a.run('imprintCloudLayout([]).length'),0);
});

test('imprint keyword colors remain consistent across ranks and highlighted notes',()=>{
 const a=app();
 a.run("state.lifeNotes=[{id:'tone',day:date(),title:'颜色',note:'独处，阅读，散步，心流，接纳，成长。',tags:[]}];var report=imprintData(),tone=imprintTone('独处')");
 const cloud=a.run('imprintCloud(report)'),tone=a.run('tone');
 const colorForWord=new RegExp('data-imprint-tone="'+tone+'"[^>]*aria-label="独处 · 1 篇手记"');
 assert.match(cloud,colorForWord);
 assert.equal(new Set(Array.from(cloud.matchAll(/data-imprint-tone="([^"]+)"/g),m=>m[1])).size,6);
 a.run("report.current.ranked.reverse()");
 assert.match(a.run('imprintCloud(report)'),colorForWord);
 a.run("imprintDetail('month','独处')");
 const detail=a.run("el('modal').innerHTML");
 assert.match(detail,new RegExp('class="journal-list" data-imprint-tone="'+tone+'"'));
 assert.match(detail,/<mark class="imprint-marker">独处<\/mark>/);
 assert.equal(a.run("imprintTone('ＲＥＡＤ')"),a.run("imprintTone('read')"));
});


test('imprint marker uses exact shared spans, avoids overlapping Chinese phrases, and preserves line breaks',()=>{
 const a=app(),raw='🌱越来越享受独处。\n\n孤独处境；独处！自我接纳，接纳。';
 a.run('var markerRaw='+JSON.stringify(raw));
 const spans=a.json("imprintSpans(markerRaw).filter(x=>x.term==='独处')");assert.equal(spans.length,2);assert.deepEqual(spans.map(x=>raw.slice(x.start,x.end)),['独处','独处']);assert.equal(spans[0].start,raw.indexOf('独处'));assert.equal(spans[1].start,raw.lastIndexOf('独处'));
 assert.equal(a.run("imprintHighlightedNote(markerRaw,'独处')"),'🌱越来越享受<mark class="imprint-marker">独处</mark>。\n\n孤独处境；<mark class="imprint-marker">独处</mark>！自我接纳，接纳。');
 assert.equal(a.run("imprintHighlightedNote('自我接纳，接纳。','接纳')"),'自我接纳，<mark class="imprint-marker">接纳</mark>。');
 assert.equal(a.run("imprintHighlightedNote('孤独处境','独处')"),'孤独处境');
 assert.equal(a.run("imprintTerms('孤独处境').has('独处')"),false);
 assert.equal(a.run("imprintHighlightedNote('独\\n处','独处')"),'独\n处');
});
test('imprint marker preserves original casing and normalization, avoids partial words, and escapes all original text',()=>{
 const a=app();
 assert.equal(a.run("imprintHighlightedNote('Read bread reading READ Ｒｅａｄ read2 reread <read> & read','read')"),'<mark class="imprint-marker">Read</mark> bread reading <mark class="imprint-marker">READ</mark> <mark class="imprint-marker">Ｒｅａｄ</mark> read2 reread &lt;<mark class="imprint-marker">read</mark>&gt; &amp; <mark class="imprint-marker">read</mark>');
 assert.equal(a.run("imprintHighlightedNote('well-being and wellbeing','well-being')"),'<mark class="imprint-marker">well-being</mark> and wellbeing');
 assert.equal(a.run("imprintHighlightedNote('cafe\\u0301 cafe','cafe')"),'cafe\u0301 <mark class="imprint-marker">cafe</mark>');
 assert.equal(a.run("imprintHighlightedNote('😀 ﬁne fine','fine')"),'😀 <mark class="imprint-marker">ﬁne</mark> <mark class="imprint-marker">fine</mark>');
 assert.equal(a.run("imprintHighlightedNote('<img src=x onerror=alert(1)>','独处')"),'&lt;img src=x onerror=alert(1)&gt;');
});
test('marker appears only in keyword detail, both periods; plain notes and state stay unchanged',()=>{
 const a=app();a.run("state.log=[];state.journeys=[];state.behaviors=[];state.rhythm.days={};state.lifeNotes=[{id:'one',day:date(),title:'测试',note:'独处。\\n\\n独处。',tags:[]},{id:'prior',day:reviewPrevious(reflectPeriod('month',date()),'month').from,title:'旧记',note:'独处',tags:[]}];");
 const before=a.json('state');
 a.run("imprintDetail('month','独处')");let h=a.run("el('modal').innerHTML");assert.equal((h.match(/class="imprint-marker"/g)||[]).length,2);assert.match(h,/<\/mark>。\n\n<mark/);
 a.run("imprintDetail('month','独处',true,30,'compare')");h=a.run("el('modal').innerHTML");assert.equal((h.match(/class="imprint-marker"/g)||[]).length,1);assert.match(h,/返回印记/);
 a.run("lifeJournal('all','all')");h=a.run("el('modal').innerHTML");assert.doesNotMatch(h,/imprint-marker/);assert.match(h,/独处。\n\n独处。/);assert.doesNotMatch(a.run('lifeMarkdown()'),/imprint-marker/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.journal-note\{[^}]*white-space:pre-wrap[^}]*overflow-wrap:anywhere/);assert.match(css,/\.journal-note \.imprint-marker\{[^}]*display:inline;color:var\(--imprint-tone,inherit\)[^}]*var\(--accent-border\)[^}]*-webkit-box-decoration-break:clone;box-decoration-break:clone/);
 assert.deepEqual(a.json('state'),before);
});


test('imprint report uses two tabs, legacy comparison opens the cloud, and prior notes remain accessible by date',()=>{
 const a=app();
 a.run("state.log=[];state.journeys=[];state.behaviors=[];state.rhythm.days={};state.lifeNotes=[{id:'now',day:date(),title:'当前',note:'独处',tags:[]},{id:'old',day:imprintBounds('lastmonth').p.from,title:'历史',note:'阅读',tags:[]}];");
 const before=a.json('state');
 a.run("imprintReport('month','compare')");let h=a.run("el('modal').innerHTML");assert.match(h,/imprint-cloud/);assert.doesNotMatch(h,/>对照<|imprint-compare-row|imprint-bar-row/);
 a.run("imprintReport('lastmonth','imprints')");h=a.run("el('modal').innerHTML");assert.match(h,/阅读/);assert.match(h,/<option value="lastmonth" selected>上月/);
 a.run("imprintReport('lastmonth','notes')");h=a.run("el('modal').innerHTML");assert.match(h,/历史/);assert.doesNotMatch(h,/>当前</);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.imprint-tabs\.reflect-tabs\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);assert.doesNotMatch(css,/\.imprint-compare-row|\.imprint-bar-row/);
 assert.deepEqual(a.json('state'),before);
});


test('keyword detail has one visible top return control preserving source period and tab',()=>{
 const a=app();a.run("state.log=[];state.journeys=[];state.behaviors=[];state.rhythm.days={};state.lifeNotes=[{id:'one',day:date(),title:'测试',note:'独处',tags:[]}];");
 a.run("imprintDetail('month','独处')");let h=a.run("el('modal').innerHTML");
 assert.match(h,/imprint-detail-back ghost/);assert.match(h,/返回印记/);assert.ok(h.indexOf('imprint-detail-nav')<h.indexOf('journal-list'));assert.ok(h.indexOf('imprint-detail-nav')<h.indexOf('imprint-detail-heading')&&h.indexOf('imprint-detail-heading')<h.indexOf('imprint-detail-back'));assert.match(h,/<span>印记<\/span><\/button>/);assert.match(h,/aria-label="返回印记"/);assert.equal((h.match(/返回印记/g)||[]).length,1);assert.ok(h.includes(a.run("imprintAction('imprintReport','month','imprints')")));
 a.run("imprintDetail('lastmonth','独处',true,30,'compare')");h=a.run("el('modal').innerHTML");
 assert.match(h,/返回印记/);assert.equal((h.match(/返回印记/g)||[]).length,1);assert.ok(h.includes(a.run("imprintAction('imprintReport','lastmonth','imprints')")));
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.imprint-detail-nav\{[^}]*position:sticky;top:0/);assert.match(css,/\.imprint-detail-nav\{[^}]*justify-content:space-between/);assert.doesNotMatch(css.match(/\.imprint-detail-nav\{[^}]*\}/)[0],/border-bottom/);assert.match(css,/\.imprint-detail-back\.ghost\{[^}]*min-height:44px/);
});

test('V0.33.8 historical backfill and calibrated anchors stay coherent across reports',()=>{
 const a=app();a.run("var d=date(),oldNow=Date.now,at=h=>+new Date(d+'T'+h+':00');Date.now=()=>at('18:00');state.log=[];state.rhythm.days[d]={initial:30,cap:50,adjust:0};var yesterday=addPlanDays(d,-1);delete state.rhythm.days[yesterday]");
 try{
  assert.equal(a.run("energyEventPut('earlier',yesterday,'阅读',-3,'custom','12:00','11:00','笔记',undefined,undefined,undefined,4)"),true);
  assert.equal(a.run("reflectEnergyDay(yesterday).known"),false);assert.equal(a.run("reflectElements(yesterday,yesterday).totalMinutes"),60);assert.equal(a.run("lifeEntries().find(e=>e.id==='earlier').cat"),4);
  assert.equal(a.run("energyEventPut('first',d,'工作',-10,'custom','10:00')"),true);
  assert.equal(a.run("energyCalibrationPut('anchor',d,15)"),true);
  assert.equal(a.run("energyEventPut('backfill',d,'通勤',-5,'custom','09:00')"),true);
  assert.equal(a.run("energyToday().raw"),15);assert.equal(a.run("reflectEnergyDay(d).raw"),15);assert.equal(a.run("energyLedgerOrder(d).find(l=>l.id==='anchor').energy"),0);assert.equal(a.run("state.log.find(l=>l.id==='anchor').energy"),-5);
  assert.equal(a.run("energyLedgerSummary().calibration"),0);
 }finally{a.run('Date.now=oldNow')}
});
test('V0.33.8 explicit supplemental feedback excludes duplicate duration, journey and behavior projection; reestimate is opt-in',()=>{
 const a=app();a.run("var d=date(),oldNow=Date.now;Date.now=()=>+new Date(d+'T18:00:00');state.log=[];state.journeys=[];state.behaviors=[];state.tasks=[];state.rhythm.days[d]={initial:30,cap:50,adjust:0}");
 try{
  assert.equal(a.run("energyEventPut('a',d,'阅读',0,'heavy-drain','12:00','09:00','',undefined,undefined,undefined,4)"),true);
  assert.equal(a.run("reflectElements(d,d).totalMinutes"),180);
  assert.equal(a.run("energyEventPut('a',d,'阅读',0,'heavy-drain','12:00','10:00','',undefined,undefined,undefined,4,true,true)"),true);
  assert.equal(a.run("state.log[0].energy"),a.run("nonlinearEnergy(-5,120)"));assert.equal(a.run("energyEventDuration(state.log[0])"),120);assert.equal(a.run("reflectElements(d,d).totalMinutes"),0);assert.equal(a.run("blCandidates().length"),0);
  assert.equal(a.run("reviewEnergyAtlas(d,d,'subjective')[0].count"),1);
  assert.equal(a.run("vitalityData({from:d,to:d}).rows[4].active"),0);
 }finally{a.run('Date.now=oldNow')}
});

test('world encounters are optional, calendar-based, local and independent of activity rewards',()=>{
 const a=app();a.run("state.log=[];state.journeys=[];state.gardenCollection=[];state.gardenUnlocked=[];delete state.worldEcho");
 const before=a.json('[state.coins,state.xp,state.attr,state.tomatoHalfUnits,state.completions,state.log]');
 assert.equal(a.run("worldEchoPlan('2026-12-15')"),null);
 assert.equal(a.run("worldEchoPlan('2026-12-17').kind"),'letter');
 assert.match(a.run("worldEchoMarkup('2026-12-17')"),/world-echo/);
 assert.equal(a.run('state.worldEcho'),undefined);
 assert.ok(a.run("worldEchoRead('2026-12-17',false)"));
 assert.equal(a.run("worldEchoPlan('2026-12-18')"),null);
 assert.equal(a.run("worldEchoRead('2026-12-17')"),null);
 assert.deepEqual(a.json('[state.coins,state.xp,state.attr,state.tomatoHalfUnits,state.completions,state.log]'),before);
 const b=app(a.json('state'));assert.equal(b.run("worldEchoPlan('2026-12-18')"),null);
 assert.ok(b.run("worldEchoPlan('2027-01-01')"));
 assert.equal(b.run("worldEchoMemory('2027-01-01')"),null);
 assert.match(b.run("worldEchoLetter('2027-01-01')"),/没有留下记录/);
});
test('world encounter gifts cannot be purchased, do not alter existing collections and are persisted once',()=>{
 const a=app();a.run("state.gardenUnlocked=[];state.gardenCollection=[];state.journeys=[];delete state.worldEcho;state.tomatoHalfUnits=40");
 assert.equal(a.run("gardenVisibleSpecies().length"),94);
 assert.equal(a.run("gardenUnlock(gardenEchoId)"),false);
 assert.equal(a.run("gardenShopSections(1).flatMap(x=>x.rows).some(r=>r[0]===gardenEchoId)"),false);
 assert.equal(a.run("gardenSeedChoices(0).some(r=>r[0]===gardenEchoId)"),false);
 const result=a.json("worldEchoRead('2027-01-16')");assert.equal(result.grant,true);
 assert.equal(a.run("worldEchoRead('2027-01-16')"),null);assert.equal(a.run('state.tomatoHalfUnits'),40);
 assert.equal(a.run("state.gardenCollection.length"),0);assert.equal(a.run("gardenVisibleSpecies().length"),95);
 assert.equal(a.run("gardenSeedChoices(0).some(r=>r[0]===gardenEchoId)"),true);
 assert.equal(a.run("gardenShopSections(1).flatMap(x=>x.rows).some(r=>r[0]===gardenEchoId)"),false);
 const b=app(a.json('state'));assert.equal(b.run("state.gardenUnlocked.includes(gardenEchoId)"),true);
 assert.equal(b.run("worldEchoRead('2027-01-16')"),null);
});
test('world memories quote only existing older notes, never fabricate a note or reveal it in the invitation',()=>{
 const a=app();a.run("state.lifeNotes=[{id:'oldnote',day:'2026-11-01',title:'旧手记',note:'<私人文字>',tags:[],cat:null},{id:'newnote',day:'2026-12-31',title:'新手记',note:'新文字',tags:[],cat:null}];state.log=[];state.journeys=[];state.behaviors=[];state.rhythm.days={};delete state.worldEcho");
 const m=a.json("worldEchoMemory('2027-01-01')");assert.equal(m.title,'旧手记');assert.equal(m.note,'<私人文字>');
 assert.doesNotMatch(a.run("worldEchoMarkup('2027-01-01')"),/私人文字|新文字/);
});

test('unified ring charts preserve exact proportions, zero handling and unassigned details',()=>{
 const a=app();a.run("var day=date();state.log=[{type:'task',date:day,cat:0,text:'备课',minutes:360,xp:30},{type:'task',date:day,cat:1,text:'设计',minutes:30,xp:10},{type:'energy_event',date:day,text:'通勤',energyStartedAt:+new Date(day+'T08:00:00'),time:+new Date(day+'T08:57:00'),energy:-1}];state.behaviors=[];state.journeys=[]");
 const before=a.json('state');
 a.run("periodReview('week','minutes','effort')");let h=a.run("el('modal').innerHTML");
 assert.match(h,/class="element-donut review-ring"/);assert.match(h,/review-element-0/);assert.match(h,/review-element-7/);assert.match(h,/已记录投入 7.45 h/);assert.match(h,/57m/);assert.doesNotMatch(h,/review-element-3/);
 assert.match(h,/no-comparison/);assert.doesNotMatch(h,/review-element-column-labels/);assert.match(h,/暂无投入记录的元素/);
 a.run("periodReview('week','xp','effort')");h=a.run("el('modal').innerHTML");assert.match(h,/获得经验 40 XP/);assert.match(h,/class="element-donut review-ring"/);assert.doesNotMatch(h,/review-element-7|七元素活跃度/);
 a.run("periodReview('week','tasks','effort')");h=a.run("el('modal').innerHTML");assert.match(h,/完成任务 2 项/);assert.match(h,/class="element-donut review-ring"/);assert.doesNotMatch(h,/七元素活跃度/);
 const empty=a.run("elementDonut([{cat:0,minutes:0}],'minutes','已记录投入','0 h')");assert.doesNotMatch(empty,/NaN|Infinity|stroke-dasharray/);
 assert.deepEqual(a.json('state'),before);
});
test('gross and net metrics share current source and element filters and gross retains both signs',()=>{
 const a=app();a.run("var d=date();state.log=[{type:'energy_event',date:d,cat:1,text:'散步',energy:5},{type:'energy_event',date:d,cat:1,text:'散步',energy:-5},{type:'task',date:d,cat:0,text:'工作',energy:-8,energySource:'estimate'}];state.behaviors=[]");
 const before=a.json('state');a.run("energyAtlas('30days','all','gross','subjective')");let h=a.run("el('modal').innerHTML");
 assert.match(h,/累计恢复/);assert.match(h,/累计消耗/);assert.equal((h.match(/>散步</g)||[]).length,2);assert.doesNotMatch(h,/>工作</);
 a.run("atlasSelectElement('0')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/>散步</);
 a.run("energyAtlas('30days','all','gross','all')");assert.match(a.run("el('modal').innerHTML"),/>工作</);
 assert.deepEqual(a.json('state'),before);
});
test('review energy summary links to the very same date range in the detailed atlas',()=>{
 const a=app(),before=a.json('state');
 a.run("periodReview('lastmonth','xp','rhythm')");let h=a.run("el('modal').innerHTML");
 assert.match(h,/energyReportForReview\('lastmonth','xp'\)/);assert.doesNotMatch(h,/class="reflect-line"/);
 a.run("energyReportForReview('lastmonth','xp')");h=a.run("el('modal').innerHTML");
 assert.ok(h.includes(a.run("reportDateRange(reviewPeriod('lastmonth'))")));assert.match(h,/data-return-review="lastmonth"/);a.run('energyBackToReview()');assert.match(a.run("el('modal').innerHTML"),/periodReview\('lastmonth','xp','rhythm'\)/);
 assert.deepEqual(a.json('state'),before);
});

test('focus result opens existing task confirmation without silently completing or estimating EP',()=>{
 const a=app();a.run("state.tasks=[{...quickTaskDraft('阅读',60),id:'readfocus',done:'',energyMode:'auto'}];state.log=[{id:'focusread',type:'focus',taskId:'readfocus',date:date(),minutes:55,cat:4,focusTitle:'阅读',notePending:true,coins:0,xp:0}];state.journeys=[];state.behaviors=[];var t=state.tasks[0],l=state.log[0];focusNoteForm(l.id)");
 let h=a.run("el('modal').innerHTML");assert.match(h,/type="submit" name="completeTask" value="1">保存并完成任务/);assert.match(h,/保存记录/);
 const before=a.json('[state.coins,state.xp,state.completions,energyToday().raw]');
 a.context.FormData=class{get(k){return k==='note'?'阅读感受':k==='mood'?'心流':null}};
 a.run("tagEditorValue=()=>[];el('fnform').onsubmit({preventDefault(){},target:el('fnform'),submitter:{name:'completeTask'}})");
 assert.match(a.run("el('modal').innerHTML"),/关键词确认/);a.run('imprintReviewFinish(true)');h=a.run("el('modal').innerHTML");assert.match(h,/完成任务/);assert.match(h,/已采用关联专注 55 分钟/);assert.match(h,/data-energy-choice="unselected"/);assert.match(h,/id="completeReward" disabled/);
 assert.equal(a.run('l.note'),'阅读感受');assert.equal(a.run('l.focusMood'),'心流');assert.equal(a.run('l.notePending'),false);assert.equal(a.run('done(t)'),false);assert.deepEqual(a.json('[state.coins,state.xp,state.completions,energyToday().raw]'),before);
 a.run("closeModal()");assert.equal(a.run('done(t)'),false);assert.equal(a.run("state.log.filter(x=>x.type==='task').length"),0);
 const restored=app(a.json('state'));assert.equal(restored.run("state.log.find(x=>x.id==='focusread').note"),'阅读感受');
 a.run("taskCompletionForm(t.id);complete(t.id,{minutes:55,...completionEnergyResult(t,55,'-1')})");
 assert.equal(a.run('done(t)'),true);assert.equal(a.run("state.log.filter(x=>x.type==='task').length"),1);assert.equal(a.run("state.log[0].energyFeedbackLevel"),-1);assert.equal(a.run("state.log[0].energySource"),undefined);assert.equal(a.run("reflectElements(date(),date()).totalMinutes"),55);assert.equal(a.run("reviewEnergyAtlas(date(),date(),'subjective').length"),1);
});
test('saving focus without finishing the task preserves the existing independent workflow',()=>{
 const a=app();a.run("state.tasks=[{...quickTaskDraft('阅读',30),id:'readfocus',done:''}];state.log=[{id:'focusread',type:'focus',taskId:'readfocus',date:date(),minutes:30,cat:4,focusTitle:'阅读',notePending:true,coins:0,xp:0}];focusNoteForm('focusread')");
 a.context.FormData=class{get(){return ''}};
 a.run("tagEditorValue=()=>[];el('fnform').onsubmit({preventDefault(){},target:el('fnform'),submitter:{}})");
 assert.equal(a.run("el('modal').innerHTML"),'');assert.equal(a.run("done(state.tasks[0])"),false);assert.equal(a.run("state.log[0].notePending"),false);
 a.run("state.log[0].notePending=true;state.log[0].taskId='';focusNoteForm('focusread')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/name="completeTask"/);
});

test('energy sample drill-through uses stable identity, recomputes after edit and returns to original filter',()=>{
 const a=app();a.run("var d=date();state.log=[{id:'source1',type:'energy_event',date:d,text:'散步',energy:4,cat:3,time:Date.now()},{id:'source2',type:'energy_event',date:d,text:'散步',energy:2,cat:3,time:Date.now()}];state.behaviors=[];energyNavState.element='3';energyAtlasDetail('30days','recovery','average','subjective',0)");
 const before=a.json('state');let h=a.run("el('modal').innerHTML");assert.match(h,/查看原记录/);const id=Number(h.match(/recordTraceInvoke\((\d+)\)/)[1]);a.run('recordTraceInvoke('+id+')');assert.match(a.run("el('modal').innerHTML"),/修改能量事件/);assert.match(a.run("el('modal').innerHTML"),/返回上级分析/);assert.deepEqual(a.json('state'),before);a.run("state.log.find(l=>l.id==='source1').energy=8;closeModal()");h=a.run("el('modal').innerHTML");assert.match(h,/活动能量档案/);assert.match(h,/\+5 EP/);assert.equal(a.run('energyNavState.element'),'3');assert.equal(a.run('recordTraceActive()'),false);
});
test('inline investment activities use the same deduplicated rows and return to the selected report',()=>{
 const a=app();
 a.run("var d=date();state.log=[{id:'task1',type:'task',taskId:'t',date:d,text:'阅读',cat:4,minutes:60,coins:0,xp:0},{id:'focus1',type:'focus',taskId:'t',date:d,focusTitle:'阅读',cat:4,minutes:60,coins:0,xp:0}];state.journeys=[];state.behaviors=[];periodReview('month','minutes','effort')");
 const before=a.json('state'),html=a.run("el('modal').innerHTML");
 assert.match(html,/data-trace-detail="4:阅读"><summary>/);assert.match(html,/60 min/);
 const detail=html.slice(html.indexOf('data-trace-detail="4:阅读"'));
 assert.equal((detail.match(/查看原记录/g)||[]).length,1);
 assert.equal(a.run('recordTraceInvoke('+Number(detail.match(/recordTraceInvoke\((\d+)\)/)[1])+')'),true);
 assert.match(a.run("el('modal').innerHTML"),/任务详情/);
 a.run('closeModal()');
 assert.match(a.run("el('modal').innerHTML"),/periodReview\('month','minutes','effort'\)/);
 assert.match(a.run("el('modal').innerHTML"),/data-trace-detail="4:阅读"/);
 assert.deepEqual(a.json('state'),before);
});
test('legacy samples without stable ID do not guess source and neutral behavior retains identity',()=>{
 const a=app();a.run("var d=date();state.log=[{type:'energy_event',date:d,text:'旧记录',energy:2}];state.behaviors=[{...bdefault(),id:'behavior1',name:'阅读',entries:[{id:'entry1',day:d,count:1,minutes:10,quantity:0,energy:0,note:''}]}]");
 const samples=a.json("reviewEnergySamples(d,d)");assert.equal(samples.find(s=>s.name==='旧记录').ref,null);assert.deepEqual(samples.find(s=>s.name.includes('阅读')).ref,{type:'behavior',id:'entry1',parent:'behavior1'});
});

test('focus revision uses original receipt, tomato differences and synchronized journey without extra activity',()=>{
 const a=app();a.run("state.tasks=[];state.log=[];state.journeys=[{...journeyDefault('英文阅读'),id:'reading',goalType:'ongoing',goalMinutes:120}];var id=recordManualFocus({name:'英文阅读',subject:'journey:reading',minutes:60,cat:4,quantity:0,feeling:-1,reward:true}),l=focusRevisionRecord(id),oldEnergy=l.energy;var expected=receiptAmount(l.rewardReceipt,45)");
 assert.equal(a.run('focusRevisionApply(id,45)'),true);assert.equal(a.run('state.log.length'),1);assert.equal(a.run('state.log[0].minutes'),45);assert.equal(a.run('state.coins'),a.run('expected.coins'));assert.equal(a.run('state.xp'),a.run('expected.xp'));assert.equal(a.run('state.tomatoHalfUnits'),3);assert.equal(a.run('state.focusMinutes'),45);assert.equal(a.run('journeyDailyMinutes(state.journeys[0])'),45);assert.equal(a.run('reflectElements(date(),date()).totalMinutes'),45);assert.equal(a.run('state.log[0].energy'),a.run('oldEnergy'));assert.equal(a.run('focusRevisionApply(id,30,false,true)'),true);assert.equal(a.run('state.log[0].energy'),a.run('journeyFocusEnergy(-1,30)'));assert.equal(a.run('state.journeys[0].records[0].energy'),a.run('state.log[0].energy'));assert.equal(a.run('focusRevisionApply(id,0,true)'),true);assert.equal(a.run('state.log.length'),0);assert.equal(a.run('state.journeys[0].records.length'),0);assert.deepEqual(a.json('[state.coins,state.xp,state.tomatoHalfUnits,state.focusMinutes]'),[0,0,0,0]);
});
test('focus correction keeps completed task independent and refuses to invent timestamps',()=>{
 const a=app();a.run("state.log=[];state.tasks=[{...quickTaskDraft('阅读',60),id:'task1',done:''}];var id=recordManualFocus({name:'阅读',subject:'task:task1',minutes:60,cat:4,reward:true});complete('task1',{minutes:60,...completionEnergyResult(state.tasks[0],60,'-1')});var l=focusRevisionRecord(id);l.source='timer';l.sessionStartedAt=Date.now()-3600000;l.sessionEndedAt=Date.now();var oldTask=JSON.stringify(state.log.find(x=>x.type==='task'));");
 assert.equal(a.run('focusRevisionApply(id,45)'),true);assert.equal(a.run('focusRevisionRecord(id).sessionStartedAt'),null);assert.equal(a.run('focusRevisionRecord(id).focusOriginalSession.minutes'),60);assert.equal(a.run('focusRevisionRecord(id).sessionEndedAt'),null);assert.equal(a.run('patternActivityTime(focusRevisionRecord(id)).kind'),'unknown');assert.equal(a.run('JSON.stringify(state.log.find(x=>x.type==="task"))'),a.run('oldTask'));assert.equal(a.run('reflectElements(date(),date()).totalMinutes'),60);assert.equal(a.run('focusRevisionApply(id,0,true)'),true);assert.equal(a.run('JSON.stringify(state.log.find(x=>x.type==="task"))'),a.run('oldTask'));assert.equal(a.run('reflectElements(date(),date()).totalMinutes'),60);
});
test('focus revision protects spent balances, legacy rewards and storage failures',()=>{
 const a=app();a.run("state.log=[];state.tasks=[];var id=recordManualFocus({name:'阅读',subject:'',minutes:60,cat:4,reward:true});state.tomatoHalfUnits=0");const before=a.json('state');assert.equal(a.run('focusRevisionApply(id,30)'),false);assert.equal(a.run('focusRevisionApply(id,0,true)'),false);assert.deepEqual(a.json('state'),before);
 a.run("state.tomatoHalfUnits=4;delete focusRevisionRecord(id).rewardReceipt;var legacy=focusRevisionRecord(id).coins");assert.equal(a.run('focusRevisionApply(id,30)'),true);assert.equal(a.run('focusRevisionRecord(id).coins'),a.run('legacy'));
 const b=a.json('state');a.context.localStorage.setItem=()=>{throw Error('quota')};assert.equal(a.run('focusRevisionApply(id,25)'),false);assert.deepEqual(a.json('state'),b);
});
test('focus archive revision entry and deletion preview protect original settlement',()=>{
 const a=app();a.run("state.log=[];state.tasks=[];var id=recordManualFocus({name:'阅读',subject:'',minutes:30,cat:4,reward:true});focusNoteForm(id)");assert.match(a.run("el('modal').innerHTML"),/修订专注时长/);a.run("focusRevisionForm(id)");assert.match(a.run("el('modal').innerHTML"),/金币差额/);assert.match(a.run("el('modal').innerHTML"),/id="focus-revision-save"[^>]*>保存<\/button>/);a.run("focusRevisionDeleteForm(id)");assert.match(a.run("el('modal').innerHTML"),/确认删除/);assert.match(a.run("el('modal').innerHTML"),/此操作不可撤销/);
});

test('timeline shows real standalone focus intervals and does not duplicate task linked focus',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),start=+new Date(d+'T09:00:00');state.log=[{id:'f1',type:'focus',date:d,focusTitle:'自由阅读',minutes:30,cat:4,sessionStartedAt:start,sessionEndedAt:start+1800000,coins:0,xp:0},{id:'f2',type:'focus',date:d,focusTitle:'关联阅读',taskId:'read',minutes:20,cat:4,sessionStartedAt:start+3600000,sessionEndedAt:start+4800000,coins:0,xp:0},{id:'t1',type:'task',date:d,taskId:'read',text:'已完成阅读',minutes:20,cat:4,coins:0,xp:0,actualPlacement:{start:start+3600000,end:start+4800000,kind:'actual'}}];state.journeys=[];state.behaviors=[]");
 const before=a.json('state'),html=a.run('historyTimeline(d)');assert.match(html,/自由阅读/);assert.match(html,/09:00 – 09:30/);assert.match(html,/agenda-independent-node/);assert.match(html,/专注 20 分钟/);assert.doesNotMatch(html,/关联阅读/);assert.equal(a.run("agendaRecordedActivities(d,new Set(['read'])).timed.length"),1);assert.deepEqual(a.json('state'),before);
});
test('duration-only sources appear without invented times or duplicate journey projections',()=>{
 const a=app();a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00');state.tasks=[];state.log=[{id:'f1',type:'focus',date:d,focusTitle:'补录精听',source:'manual',minutes:25,cat:4,coins:0,xp:0},{id:'f2',type:'focus',date:d,focusTitle:'暂停后专注',minutes:30,cat:4,sessionStartedAt:at('00:00'),sessionEndedAt:at('01:00'),coins:0,xp:0}];state.journeys=[{...journeyDefault('词汇积累'),id:'p1',records:[{id:'r1',day:d,minutes:20,quantity:1,focusId:''},{id:'r2',day:d,minutes:25,quantity:0,focusId:'f1'}]}];state.behaviors=[{...bdefault(),id:'b1',name:'散步',entries:[{id:'b2',day:d,minutes:15,count:1,quantity:0,energy:1,time:Date.now()},{id:'b3',day:d,minutes:0,count:1,quantity:0}]}]");
 a.run("var oldNow=Date.now;Date.now=()=>at('23:59')");const before=a.json('state');assert.equal(a.run('agendaDayData(d).timed.length'),1);assert.equal(a.run('agendaDayData(d).untimedActivities.length'),3);const h=a.run('timelineHome()');for(const name of ['补录精听','暂停后专注','词汇积累','散步','未记录具体时间'])assert.ok(h.includes(name),name);assert.equal(a.run('reflectElements(d,d).totalMinutes'),90);assert.deepEqual(a.json('state'),before);a.run('Date.now=oldNow');
});
test('standalone focus occupies a real past interval in gap detection; revised duration is untimed',()=>{
 const a=app();a.run("var d=date(),start=Date.now()-3600000,end=start+1800000;state.tasks=[];state.journeys=[];state.behaviors=[];state.log=[{id:'f1',type:'focus',date:d,focusTitle:'阅读',minutes:30,cat:4,sessionStartedAt:start,sessionEndedAt:end,coins:0,xp:0}];state.focusMinutes=30");
 if(a.run('date(start)===d')){assert.equal(a.run('agendaDayData(d).timed.length'),1);assert.equal(a.run("agendaFreeSegments(agendaDayData(d).timed,LifeCalendar.bounds()).some(x=>x.kind==='gap'&&x.start<end&&x.end>start)"),false);assert.equal(a.run('agendaBackfillConflicts(d,{start,end}).actual.length'),1)}
 assert.equal(a.run("focusRevisionApply('f1',20)"),true);assert.equal(a.run('agendaDayData(d).timed.length'),0);assert.equal(a.run('agendaDayData(d).untimedActivities.length'),1);
});

test('manual behavior links preserve one original across time, timeline, reports, edits and deletion',()=>{
 const a=app();
 a.run("var day=date(),b={...bdefault(),id:'walk',name:'散步',cat:3},p={...journeyDefault('每周运动'),id:'active',goalType:'ongoing',goalPeriod:'week',goalMinutes:100};state.behaviors=[b];state.journeys=[p];state.log=[];state.tasks=[]");
 assert.equal(a.run("behaviorAdd('walk',{minutes:30,energy:-2,linkedJourneyId:'active'})"),true);
 a.run("var eid=b.entries[0].id,lid=b.entries[0].logId");
 assert.deepEqual(a.json("[journeyDailyMinutes(p),journeyPeriodStats(p).current.minutes,reflectElements(day,day).totalMinutes,agendaDayData(day).untimedActivities.length,p.records.length,state.log.length,state.coins,state.xp]"),[30,30,30,1,0,1,0,0]);
 assert.equal(a.run("journeyRecords(p)[0].sourceId"),a.run('eid'));
 a.run("journeyHistory('active')");assert.match(a.run("el('modal').innerHTML"),/散步 · 30 分钟 · 1 次投入/);
 const groupAction=Number(a.run("el('modal').innerHTML").match(/recordTraceInvoke\((\d+)\)/)[1]);
 assert.equal(a.run('recordTraceInvoke('+groupAction+')'),true);assert.match(a.run("el('modal').innerHTML"),/手动行为/);
 const action=Number(a.run("el('modal').innerHTML").match(/recordTraceInvoke\((\d+)\)/)[1]);
 assert.equal(a.run('recordTraceInvoke('+action+')'),true);
 assert.match(a.run("el('modal').innerHTML"),/编辑行为记录/);assert.match(a.run("el('modal').innerHTML"),/每周运动/);
 a.run("behaviorRecordForm('walk',eid)");assert.match(a.run("el('modal').innerHTML"),/关联长期旅程/);
 assert.equal(a.run("behaviorSaveEntry('walk',eid,{minutes:45,energy:-3,linkedJourneyId:'active'})"),true);
 assert.deepEqual(a.json("[journeyDailyMinutes(p),reflectElements(day,day).totalMinutes,state.log.length,state.log[0].id===lid,state.log[0].energy,b.entries.length]"),[45,45,1,true,-3,1]);
 const restored=app(a.json('state'));
 assert.equal(restored.run("journeyDailyMinutes(jproject('active'))"),45);
 assert.equal(a.run("behaviorSaveEntry('walk',eid,{minutes:45,energy:-3,linkedJourneyId:''})"),true);
 assert.deepEqual(a.json("[journeyDailyMinutes(p),reflectElements(day,day).totalMinutes,state.log.length]"),[0,45,1]);
 assert.equal(a.run("behaviorSaveEntry('walk',eid,{minutes:45,energy:-3,linkedJourneyId:'active'})"),true);
 assert.equal(a.run("behaviorRemove('walk',eid)"),true);
 assert.deepEqual(a.json("[journeyDailyMinutes(p),reflectElements(day,day).totalMinutes,state.log.length]"),[0,0,0]);
});
test('manual behavior uses actual minutes or explicit journey units and respects settled weeks',()=>{
 const a=app();
 a.run("var day=date(),b={...bdefault(),id:'reading',name:'看书',unit:'次'},book={...journeyDefault('英语阅读'),id:'book',unit:'页',total:20},hours={...journeyDefault('累计阅读'),id:'hours',goalType:'cumulative',unit:'小时',total:10};state.behaviors=[b];state.journeys=[book,hours];state.log=[]");
 a.run("behaviorRecordForm('reading')");
 const html=a.run("el('modal').innerHTML");assert.match(html,/关联长期旅程/);assert.match(html,/name="linkedJourneyQuantity"/);assert.match(html,/不关联旅程/);
 a.run("var label={querySelector:()=>({})},hint={},summary={},details={},amount={},select={value:'hours',options:[0,1]},form={dataset:{journeyId:'',journeyMode:''},elements:{day:{value:day},linkedJourneyId:select,linkedJourneyQuantity:amount},querySelector:key=>({'[data-behavior-journey-quantity]':label,'[data-behavior-journey-hint]':hint,'[data-behavior-journey-name]':summary,'[data-behavior-journey]':details})[key]};behaviorJourneyRefresh(form)");
 assert.deepEqual(a.json("[label.hidden,amount.disabled,amount.required,summary.textContent]"),[true,true,false,'累计阅读']);
 a.run("select.value='book';behaviorJourneyRefresh(form)");
 assert.deepEqual(a.json("[label.hidden,amount.disabled,amount.required,summary.textContent]"),[false,false,true,'英语阅读']);
 assert.equal(a.run("behaviorAdd('reading',{quantity:9,linkedJourneyId:'book'})"),false);
 assert.equal(a.run("behaviorAdd('reading',{linkedJourneyId:'hours'})"),false);
 assert.equal(a.run("behaviorAdd('reading',{quantity:9,linkedJourneyId:'book',linkedJourneyQuantity:4})"),true);
 assert.equal(a.run('jdone(book)'),4);
 assert.equal(a.run('journeyHasHistory(book)'),true);
 assert.equal(a.run("behaviorAdd('reading',{minutes:90,linkedJourneyId:'hours'})"),true);
 assert.equal(a.run('jdone(hours)'),1.5);
 assert.equal(a.run("agendaRecordedActivities(day).untimed.length"),1);
 a.run("var eid=b.entries[0].id;b.reviews=[{week:bweek(day),linked:[]}]");
 assert.equal(a.run("behaviorSaveEntry('reading',eid,{linkedJourneyId:''})"),false);
 assert.equal(a.run("behaviorRemove('reading',eid)"),false);
 assert.equal(a.run('jdone(book)'),4);
});
test('automatic behaviors do not generate a second journey entry and manual write failures roll back',()=>{
 const a=app();
 a.run("var day=date(),b={...bdefault(),id:'read',name:'阅读'},p={...journeyDefault('每天读书'),id:'book',goalType:'ongoing',goalMinutes:60};state.behaviors=[b];state.journeys=[p];state.log=[{id:'tasklog',type:'task',date:day,text:'英文阅读',minutes:30,linkedJourneyId:'book',linkedJourneyMode:'minute',behaviorIds:['read']}];state.tasks=[]");
 assert.equal(a.run('blEntries(b).length'),1);assert.equal(a.run('journeyDailyMinutes(p)'),30);assert.equal(a.run('journeyRecords(p).length'),1);
 a.context.confirm=()=>false;
 assert.equal(a.run("behaviorAdd('read',{minutes:30,linkedJourneyId:'book'})"),false);
 assert.equal(a.run("behaviorAdd('read',{minutes:20,energy:-1,linkedJourneyId:'book'})"),true);
 a.run("var eid=b.entries[0].id");
 const before=a.json('state');
 a.context.localStorage.setItem=()=>{throw Error('quota')};
 assert.equal(a.run("behaviorSaveEntry('read',eid,{minutes:15,energy:-2,linkedJourneyId:'book'})"),false);
 assert.equal(a.run("behaviorRemove('read',eid)"),false);
 assert.equal(a.run("behaviorAdd('read',{minutes:10,linkedJourneyId:'book'})"),false);
 assert.deepEqual(a.json('state'),before);
});

test('behavior association sources keep the selected ranges and validate linked identity and date',()=>{
 const a=app();
 a.run("var day=date(),b={...bdefault(),id:'walking',name:'散步',created:addPlanDays(day,-10)};state.behaviors=[b];state.log=[];behaviorAdd(b.id,{minutes:15,energy:0});behaviorAssociationReport(b.id,60,30)");
 const follow=label=>{const html=a.run("el('modal').innerHTML"),p=html.indexOf('>'+label+' <span');assert.ok(p>0,label);const id=Number(html.slice(0,p).match(/recordTraceInvoke\((\d+)\)"$/)[1]);assert.equal(a.run('recordTraceInvoke('+id+')'),true)};
 follow('查看反馈记录');assert.match(a.run("el('modal').innerHTML"),/实际能量反馈依据/);
 follow('查看原记录');assert.match(a.run("el('modal').innerHTML"),/行为原记录/);
 a.run('closeModal();closeModal()');assert.match(a.run("el('modal').innerHTML"),/behaviorAssociationReport\(this.value,60,30\)/);
 follow('查看当日记录');assert.match(a.run("el('modal').innerHTML"),/15 分钟/);a.run('closeModal()');
 a.run("state.log.push({id:'source',type:'focus',date:day,minutes:15});var entry={id:'focus:source',day,linked:true}");
 assert.equal(a.run("behaviorAssociationSource(b,entry).id"),'source');
 assert.equal(a.run("behaviorAssociationSource(b,{...entry,day:addPlanDays(day,-1)})"),null);
 assert.equal(a.run("behaviorAssociationSource(b,{...entry,id:'task:source'})"),null);
});
test('living energy source activity opens the reused atlas detail, switches prior period and returns to review metric',()=>{
 const a=app();
 a.run("var r=reviewData('lastweek');state.log=[];state.journeys=[];state.behaviors=[];for(const [i,d,name,energy] of [[1,r.previous.from,'散步',2],[2,r.p.from,'散步',2],[3,r.p.from,'散步',2],[4,r.previous.from,'备课',-3],[5,r.p.from,'备课',-3],[6,r.p.from,'备课',-3]])state.log.push({type:'energy_event',id:'event'+i,date:d,text:name,energy});periodReview('lastweek','xp','overview')");
 const html=()=>a.run("el('modal').innerHTML"),click=rx=>{const m=html().match(rx);assert.ok(m,rx);assert.equal(a.run('recordTraceInvoke('+Number(m[1])+')'),true)};
 click(/class="living-energy-source-row recovery" aria-label="散步[^"]*" onclick="recordTraceInvoke\((\d+)\)"/);
 let h=html();assert.match(h,/activity-pattern-sheet/);assert.match(h,/散步/);assert.match(h,/累计恢复 · 本期/);assert.doesNotMatch(h,/备课/);
 click(/recordTraceInvoke\((\d+)\)">查看前期活动记录/);h=html();assert.match(h,/累计恢复 · 前期/);assert.match(h,/2 EP/);
 click(/recordTraceInvoke\((\d+)\)">查看原记录/);assert.match(html(),/修改能量事件/);
 a.run('closeModal();closeModal();closeModal()');assert.match(html(),/periodReview\('lastweek','xp','effort'\)/);
 click(/class="living-energy-source-row drain" aria-label="备课[^"]*" onclick="recordTraceInvoke\((\d+)\)"/);assert.match(html(),/累计消耗 · 本期/);assert.doesNotMatch(html(),/散步/);
 a.run('closeModal()');assert.match(html(),/生活发现/);
});
test('imprint original save returns to a historical term with updated matches',()=>{
 const a=app();
 a.run("var d=imprintBounds('month').previous.from;state.lifeNotes=[];lifeSaveNote('',{day:d,note:'今天独处了。',title:'我的手记',tags:[],cat:null});imprintDetail('month','独处',true,60,'compare')");
 let html=a.run("el('modal').innerHTML");assert.match(html,/<mark class="imprint-marker">独处/);
 const action=Number(html.match(/recordTraceInvoke\((\d+)\)/)[1]);assert.equal(a.run('recordTraceInvoke('+action+')'),true);
 assert.match(a.run("el('modal').innerHTML"),/编辑随笔/);
 a.run("state.lifeNotes[0].note='今天散步了。';closeModal()");
 html=a.run("el('modal').innerHTML");assert.match(html,/独处/);assert.match(html,/0 篇相关手记/);assert.match(html,/返回印记/);
 a.run("var noteDay=date();state.rhythm.days[noteDay]={...dayRecord(),journeyNote:'今天独处。'};imprintDetail('month','独处')");
 html=a.run("el('modal').innerHTML");const daily=Number(html.match(/recordTraceInvoke\((\d+)\)/)[1]);
 assert.equal(a.run('recordTraceInvoke('+daily+')'),true);assert.match(a.run("el('modal').innerHTML"),/编辑旅程随记/);
 a.run("el('life-daily-note').onsubmit({preventDefault(){},target:{elements:{note:{value:'继续独处。'}}}})");
 assert.match(a.run("el('modal').innerHTML"),/关键词确认/);a.run('imprintReviewFinish(true)');assert.match(a.run("el('modal').innerHTML"),/返回印记/);assert.match(a.run("el('modal').innerHTML"),/继续<mark class="imprint-marker">独处/);
});

test('journey weekly summary uses original linked quantities and durations once, excluding last week and future records',()=>{
 const a=app();
 a.run("var day=date(),prior=addPlanDays(bweek(day),-1),future=addPlanDays(day,1),p={...journeyDefault('英文阅读'),id:'book',unit:'页',total:300,baseline:110,start:prior,records:[{id:'old',day:prior,minutes:75,quantity:4},{id:'future',day:future,minutes:80,quantity:5},{id:'rf',day,minutes:60,quantity:10,focusId:'focusnew'}]};state.journeys=[p];state.log=[{id:'tasknew',type:'task',date:day,text:'英文阅读',minutes:45,linkedJourneyId:'book',linkedJourneyMode:'quantity',linkedJourneyQuantity:8},{id:'focusnew',type:'focus',date:day,minutes:60,journeyId:'book'}];state.behaviors=[{...bdefault(),id:'reading',name:'午间阅读'}];behaviorAdd('reading',{minutes:30,linkedJourneyId:'book',linkedJourneyQuantity:6})");
 assert.deepEqual(a.json("((w)=>[w.minutes,w.quantity,w.days,w.rows.length])(journeyWeek(p))"),[135,24,1,3]);
 const card=a.run("journeyProjectSummary(p,jforecast(p),46)");
 assert.doesNotMatch(card,/本周 <strong>24 页/);
 assert.match(a.run("journeyWeekMarkup(p)"),/本周 <strong>24 页<\/strong> <span>· 2 小时 15 分钟<\/span>/);
 assert.match(a.run("journeyView()"),/journey-fold-body"><div class="journey-week-line"><small>本周 <strong>24 页<\/strong> <span>· 2 小时 15 分钟<\/span>/);
 assert.match(card,/event.preventDefault\(\);event.stopPropagation\(\);journeyHistory\(&quot;book&quot;,&quot;week&quot;\)/);
 a.run("journeyHistory('book','week')");
 const week=a.run("el('modal').innerHTML");
 assert.match(week,/英文阅读 · 本周记录/);assert.match(week,/午间阅读/);assert.match(week,/完成任务/);
 assert.match(week,/有记录 1 天/);assert.doesNotMatch(week,/75 分钟|80 分钟/);
 a.run("journeyHistory('book')");
 assert.match(a.run("el('modal').innerHTML"),/投入记录/);
 assert.match(a.run("el('modal').innerHTML"),/journey-history-activity-grid/);
 a.run("journeyHistoryActivity('book','英文阅读')");assert.match(a.run("el('modal').innerHTML"),/1 小时 15 分钟/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/1 小时 20 分钟/);
});
test('journey weekly original links return to the same scope and recalculate a revised behavior',()=>{
 const a=app();
 a.run("var day=date(),p={...journeyDefault('运动'),id:'sports',goalType:'ongoing',goalMinutes:80};state.journeys=[p];state.log=[];state.behaviors=[{...bdefault(),id:'activity',name:'散步'}];behaviorAdd('activity',{minutes:45,linkedJourneyId:'sports'});journeyHistory('sports','week')");
 let html=a.run("el('modal').innerHTML");
 assert.match(html,/45 分钟/);assert.match(html,/有记录 1 天/);
 const id=Number(html.match(/recordTraceInvoke\((\d+)\)/)[1]);
 assert.equal(a.run('recordTraceInvoke('+id+')'),true);
 assert.match(a.run("el('modal').innerHTML"),/行为原记录/);
 assert.match(a.run("el('modal').innerHTML"),/返回本周记录/);
 const edited=a.run("behaviorSaveEntry('activity',state.behaviors[0].entries[0].id,{minutes:65})");
 assert.equal(edited,true);
 a.run("closeModal()");
 html=a.run("el('modal').innerHTML");
 assert.match(html,/运动 · 本周记录/);assert.match(html,/1 小时 5 分钟/);
 a.run("behaviorRemove('activity',state.behaviors[0].entries[0].id)");
 assert.match(a.run("journeyWeekMarkup(p)"),/本周暂无记录/);
 assert.doesNotMatch(a.run("journeyWeekMarkup(p)"),/journey-week-open/);
});

test('timeline energy symbols share the circle center and independent focus uses centered artwork',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const markers=a.json("[1,-1,0].map(energy=>agendaEnergyMarker({id:'sample',date:date(),time:Date.now(),text:'能量',energy},LifeCalendar.bounds(),null))");
 for(const [i,tone] of ['recover','drain','neutral'].entries()){
  assert.match(markers[i],new RegExp('agenda-energy-event energy-'+tone));
  assert.match(markers[i],/<span class="agenda-energy-node" aria-hidden="true"><\/span>/);
 }
 assert.match(css,/\.agenda-energy-node\{display:grid;grid-template:1fr \/ 1fr;place-items:center/);
 assert.match(css,/\.agenda-energy-node::before,\.energy-recover \.agenda-energy-node::after\{[^}]*grid-area:1 \/ 1/);
 assert.match(css,/\.energy-neutral \.agenda-energy-node::before\{width:3px;height:3px;border-radius:50%\}/);
 assert.match(a.run("agendaRecordedActivityIcon({source:'focus'})"),/viewBox="0 -5 64 64"/);
 assert.match(a.run('timelineSproutIcon()'),/viewBox="0 0 64 64"/);
});

test('element investment groups same-name activities, uses element totals and retains original activity rules',()=>{
 const a=app();
 a.run("var day=date(),old=addPlanDays(bweek(day),-1),at=h=>+new Date(day+'T'+h+':00');state.journeys=[];state.log=[{id:'prep',type:'task',taskId:'prept',date:day,text:'备课',minutes:60,cat:0},{id:'prepf',type:'focus',taskId:'prept',date:day,focusTitle:'备课',minutes:60,cat:0},{id:'extra',type:'energy_event',date:day,text:' 备课 ',energy:0,energyStartedAt:at('10:00'),time:at('10:30'),cat:0},{id:'feedback',type:'energy_event',date:day,text:'备课',energy:1,energyStartedAt:at('10:00'),time:at('10:30'),energyFeedbackOnly:true,cat:0},{id:'other',type:'task',date:day,text:'别的元素',minutes:40,cat:1},{id:'last',type:'task',date:old,text:'上周活动',minutes:90,cat:0}];state.behaviors=[{...bdefault(),id:'marking',name:'批改',cat:0,entries:[{id:'marked',day,count:1,minutes:30,note:'',energy:null}]}];periodReview('week','minutes','effort')");
 const before=a.json('state'),html=a.run("el('modal').innerHTML");
 assert.equal(a.run('reflectElements(bweek(day),day).values[0].minutes'),120);
 const gold=html.slice(html.indexOf('data-review-activity-element="0"'),html.indexOf('data-review-activity-element="1"'));
 assert.match(html,/data-trace-detail="1:别的元素"/);
 assert.match(html,/活动占比按所属元素内的已记录时长计算/);
 assert.match(gold,/data-trace-detail="0:备课"><summary>[\s\S]*?<strong>备课<\/strong><small>2 次<\/small>[\s\S]*?1h 30m[\s\S]*?75%/);
 assert.match(gold,/data-trace-detail="0:批改"><summary>[\s\S]*?30m[\s\S]*?25%/);
 assert.doesNotMatch(gold,/别的元素|上周活动/);
 assert.equal((gold.match(/查看原记录/g)||[]).length,3);
 assert.deepEqual(a.json('state'),before);
 a.run("recordTraceInvestment('week','minutes',null,day)");
 assert.doesNotMatch(a.run("el('modal').innerHTML"),/review-activity-group/);
 a.run("recordTraceInvestment('week','tasks',0)");
 assert.doesNotMatch(a.run("el('modal').innerHTML"),/review-activity-group/);
});
test('element investment restores the same activity after an edit changes the sort order',()=>{
 const a=app();
 a.run("var day=date();state.journeys=[];state.behaviors=[];state.log=[{id:'prep',type:'task',date:day,text:'备课',minutes:60,cat:0},{id:'grading',type:'task',date:day,text:'批改',minutes:30,cat:0}];periodReview('week','minutes','effort')");
 let html=a.run("el('modal').innerHTML");
 assert.ok(html.indexOf('data-trace-detail="0:备课"')<html.indexOf('data-trace-detail="0:批改"'));
 const source=Number(html.slice(html.indexOf('data-trace-detail="0:备课"')).match(/recordTraceInvoke\((\d+)\)/)[1]);
 a.run("var oldSheet={scrollTop:75,querySelectorAll:()=>[{dataset:{traceDetail:'0:备课'},open:true},{dataset:{traceDetail:'0:批改'},open:false}]};el('modal').querySelector=()=>oldSheet");
 assert.equal(a.run('recordTraceInvoke('+source+')'),true);
 assert.match(a.run("el('modal').innerHTML"),/任务详情/);
 a.run("state.log[0].minutes=15;var nodes=[{dataset:{traceDetail:'0:批改'},open:false},{dataset:{traceDetail:'0:备课'},open:false}],newSheet={scrollTop:0,querySelectorAll:()=>nodes};el('modal').querySelector=()=>newSheet;closeModal()");
 html=a.run("el('modal').innerHTML");
 assert.ok(html.indexOf('data-trace-detail="0:批改"')<html.indexOf('data-trace-detail="0:备课"'));
 assert.match(html,/review-activity-group-duration">15m<\/strong>/);
 assert.deepEqual(a.json('[nodes[0].open,nodes[1].open,newSheet.scrollTop]'),[false,true,75]);
});

test('experience and completed-task summaries appear inline and retain the element denominators and original records',()=>{
 const a=app();
 a.run("var day=date();state.journeys=[];state.behaviors=[];state.log=[{id:'prep',type:'task',date:day,text:'备课',minutes:30,xp:20,cat:0},{id:'prep2',type:'task',date:day,text:' 备课 ',minutes:0,xp:10,cat:0},{id:'prepf',type:'focus',date:day,text:'专注 15 分钟 · 备课',minutes:15,xp:30,cat:0},{id:'mark',type:'task',date:day,text:'批改',minutes:0,xp:0,cat:0},{id:'weekly',type:'behavior_week',date:day,text:'行为周度结算 · 备课习惯',xp:20,cat:0},{id:'other',type:'task',date:day,text:'备课',minutes:10,xp:40,cat:1},{id:'negative',type:'other',date:day,text:'负变动',xp:-5,cat:0}];periodReview('week','xp','effort')");
 const before=a.json('state');
 assert.deepEqual(a.json("[reflectElements(day,day).values[0].xp,reflectElements(day,day).values[0].tasks]"),[80,3]);
 let html=a.run("el('modal').innerHTML");
 const start=html.indexOf('data-review-activity-element="0"');
 const gold=html.slice(start,html.indexOf('data-review-activity-element="1"'));
 assert.match(gold,/data-trace-detail="0:备课"><summary>[\s\S]*?<small>3 笔<\/small>[\s\S]*?>60 XP<[\s\S]*?占本元素经验 75%/);
 assert.doesNotMatch(gold,/负变动/);
 const weekEntry=gold.slice(gold.indexOf('data-trace-detail="0:行为周度结算 · 备课习惯"'));
 assert.match(weekEntry,/占本元素经验 25%/);
 const original=Number(weekEntry.match(/recordTraceInvoke\((\d+)\)/)[1]);
 assert.equal(a.run('recordTraceInvoke('+original+')'),true);
 assert.match(a.run("el('modal').innerHTML"),/经验原记录/);
 assert.match(a.run("el('modal').innerHTML"),/\+20 XP/);
 a.run("closeModal()");
 assert.match(a.run("el('modal').innerHTML"),/periodReview\('week','xp','effort'\)/);
 a.run("periodReview('week','tasks','effort')");
 html=a.run("el('modal').innerHTML");
 const tasks=html.slice(html.indexOf('data-review-activity-element="0"'),html.indexOf('data-review-activity-element="1"'));
 assert.match(tasks,/data-trace-detail="0:备课"><summary>[\s\S]*?>2 次<[\s\S]*?占本元素任务数 66.67%/);
 assert.match(tasks,/data-trace-detail="0:批改"><summary>[\s\S]*?>1 次<[\s\S]*?占本元素任务数 33.33%/);
 assert.doesNotMatch(tasks,/行为周度结算|10 XP/);
 assert.deepEqual(a.json('state'),before);
});

test('simple activity atlas surfaces feedback distributions while folding detailed statistics and preserving the chosen metric',()=>{
 const a=app();
 a.run("var d=date();state.log=[];state.behaviors=[];for(let i=0;i<3;i++){state.log.push({type:'energy_event',id:'walk'+i,date:d,text:'散步',energy:2},{type:'energy_event',id:'course'+i,date:d,text:'上课',energy:-4})}state.log.push({type:'energy_event',id:'words',date:d,text:'背单词',energy:0});energyAtlas('30days','all','average','subjective')");
 const before=a.json('state');let html=a.run("el('modal').innerHTML");
 const more=html.indexOf('<details class="journal-card atlas-more"');
 assert.ok(more>0);
 const main=html.slice(0,more),stats=html.slice(more);
 assert.match(main,/恢复倾向/);assert.match(main,/消耗倾向/);
 assert.match(main,/3 次记录 · 全部恢复/);assert.match(main,/3 次记录 · 全部消耗/);assert.doesNotMatch(main,/review-share-track|100% ·|0% ·/);
 assert.match(main,/背单词/);assert.doesNotMatch(main,/统计方式|分向累计|记录概况/);
 assert.match(stats,/^<details class="journal-card atlas-more" ontoggle=/);
 assert.match(stats,/记录概况[\s\S]*?3 种活动 · 7 条记录/);
 assert.doesNotMatch(stats,/背单词|平均能量变化|每30分钟/);
 a.run("atlasRememberMore({isConnected:true,open:true});energyAtlas('30days','all','total','subjective')");
 html=a.run("el('modal').innerHTML");
 assert.match(html,/<details class="journal-card atlas-more" open ontoggle=/);
 assert.match(html,/净合计<\/small><strong class="ep-positive">\+6 EP/);
 a.run("energyTabOpen('overview');energyTabOpen('activity')");
 html=a.run("el('modal').innerHTML");
 assert.match(html,/<details class="journal-card atlas-more" open ontoggle=/);
 assert.match(html,/净合计<\/small><strong class="ep-positive">\+6 EP/);
 assert.deepEqual(a.json('state'),before);
});

test('rhythm report leads with thirty daily columns and folds weekday sample counts',()=>{
 const a=app();
 a.run("var now=date(),monday=bweek(now);state.log=[];state.rhythm.days={};var add=(day,energy,confirmed)=>{state.rhythm.days[day]={initial:30,cap:50,adjust:0,...(confirmed?{checkedAt:+new Date(day+'T08:00:00')}:{})};state.log.push({id:'energy'+state.log.length,type:'energy_event',date:day,text:'活动',energy,time:+new Date(day+'T10:00:00')})};for(let i=1;i<=3;i++){add(addPlanDays(monday,-7*i),-19,i!==3);add(addPlanDays(monday,1-7*i),-10,true)}add(addPlanDays(monday,2-7),-29,false);rhythmPatternReport(30)");
 const before=a.json('state'),html=a.run("el('modal').innerHTML");
 const split=html.indexOf('<details class="journal-card atlas-more">');
 assert.ok(split>0);
 const main=html.slice(0,split),more=html.slice(split);
 assert.match(more,/周一平均剩余最低<\/strong>，为 11 EP（3 天有记录）/);
 assert.match(more,/<th scope="col">平均起始<\/th><th scope="col">平均记录剩余<\/th>/);
 assert.match(more,/<th scope="row">Mon<\/th><td><strong>30 EP<\/strong><small>2 天有记录<\/small><\/td><td><strong>11 EP<\/strong><small>3 天有记录/);
 assert.match(more,/<th scope="row">Wed<\/th><td class="muted">暂无记录<\/td><td><strong>1 EP<\/strong><small>1 天有记录/);
 assert.match(main,/pattern-report-chart[^>]*aria-label="逐日能量节律，无记录留空"/);
 assert.match(main,/rhythm-chart-scroll[^>]*dir="rtl"/);
 assert.equal([...main.matchAll(/class="rhythm-axis-weekday">[A-Z][a-z]{2}<\/text>/g)].length,30);
 assert.doesNotMatch(html,/近60天|近90天/);
 assert.match(more,/按星期汇总/);
 assert.match(main,/<details class="atlas-calibration"><summary><strong>数据明细<\/strong>/);
 assert.doesNotMatch(more,/每周能量对照图/);
 assert.ok(more.includes('近期节律变化'));assert.doesNotMatch(more,/跨日能量关联/);
 assert.deepEqual(a.json('state'),before);
 a.run("state.log=[];state.rhythm.days={};rhythmPatternReport(60)");
 assert.match(a.run("el('modal').innerHTML"),/这个周期暂无可用的能量记录/);
 assert.doesNotMatch(a.run("el('modal').innerHTML"),/平均剩余最低/);
});

test('rhythm short periods show each date and distinguish missing data from zero and negative remaining energy',()=>{
 const a=app();
 a.run("var d=date(),day=n=>addPlanDays(d,-n),at=(day,h)=>+new Date(day+'T'+h+':00');state.log=[];state.rhythm.days={};for(const offset of [0,1,2,3,7,13,14]){const key=day(offset);state.rhythm.days[key]={initial:30,cap:50,adjust:0,checkedAt:at(key,'08:00')};if(offset!==3)state.log.push({type:'energy_event',date:key,time:at(key,'12:00'),energy:offset===1?-30:-40})}");
 const before=a.json('state'),recent=a.json('patternRhythm(7)'),fortnight=a.json('patternRhythm(14)');
 assert.equal(recent.rows.length,7);assert.equal(recent.initialCount,4);
 assert.equal(fortnight.rows.length,14);assert.equal(fortnight.initialCount,6);
 assert.deepEqual(recent.rows.slice(-4).map(x=>x.endValue),[null,-10,0,null]);
 a.run('rhythmPatternReport(7)');const h=a.run("el('modal').innerHTML");
 assert.match(h,/<option value="7days" selected disabled>近7天/);
 assert.match(h,/aria-label="逐日能量节律，无记录留空"/);
 assert.equal([...h.matchAll(/class="rhythm-axis-weekday">[A-Z][a-z]{2}/g)].length,7);
 assert.match(h,/<th scope="row">\d+月\d+日 [A-Z][a-z]{2}<\/th>/);
 assert.match(h,/<title>[^<]*记录剩余 0 EP/);
 assert.match(h,/<title>[^<]*记录剩余 -10 EP/);
 assert.doesNotMatch(h,/每周能量节律|平均剩余最低/);
 a.run("rhythmPatternReport(14);energyTabOpen('overview');energyTabOpen('rhythm')");
 const longer=a.run("el('modal').innerHTML");
 assert.match(longer,/<option value="14days" selected disabled>近14天/);
 assert.equal([...longer.matchAll(/class="rhythm-axis-weekday">[A-Z][a-z]{2}<\/text>/g)].length,14);
 assert.deepEqual(a.json('state'),before);
});

test('activity energy profile keeps three recent entries visible and traces older entries from more statistics',()=>{
 const a=app();
 a.run("var d=date();state.behaviors=[];state.log=Array.from({length:5},(_,i)=>({id:'e'+i,type:'energy_event',date:d,text:'散步',energy:i,time:+new Date(d+'T1'+i+':00:00'),note:'活动备注'+i}));energyAtlasDetail('30days','all','average','subjective',0)");
 const before=a.json('state'),html=a.run("el('modal').innerHTML");
 const split=html.indexOf('data-trace-detail="activity-energy-more"');
 assert.ok(split>0);
 const main=html.slice(0,split),more=html.slice(split);
 assert.match(main,/恢复倾向/);assert.match(main,/恢复 80% · 4 次/);assert.match(main,/中位数/);
 assert.match(main,/最近记录/);
 assert.equal((main.match(/查看原记录/g)||[]).length,3);
 assert.ok(main.indexOf('14:00')<main.indexOf('12:00'));
 assert.doesNotMatch(main,/10:00|11:00|历次能量变化/);
 assert.match(more,/其余活动记录<\/strong><span>2 条/);
 assert.match(more,/历次能量变化/);
 assert.equal((more.match(/查看原记录/g)||[]).length,2);
 assert.equal(a.run('recordTraceInvoke('+Number(more.match(/recordTraceInvoke\((\d+)\)/)[1])+')'),true);
 assert.match(a.run("el('modal').innerHTML"),/修改能量事件/);
 a.run('closeModal()');
 assert.match(a.run("el('modal').innerHTML"),/活动能量档案/);
 assert.deepEqual(a.json('state'),before);
});

test('behavior association prioritizes actual feedback and qualified groups before folded evidence',()=>{
 const a=app();
 a.run("var today=date(),week=addPlanDays(bweek(today),-7),day=i=>addPlanDays(week,i),b={...bdefault(),id:'walk',name:'散步',created:week,rules:[brule({from:week,metric:'count'})],entries:[day(0),day(1),day(2),today].map((day,i)=>({id:'w'+i,day,count:1,minutes:10,quantity:0,energy:0})),reviews:[{week,status:'observe',metric:'count',value:3,linked:[]}]};state.behaviors=[b];state.rhythm.days={};state.log=[];for(let i=0;i<6;i++){state.rhythm.days[day(i)]={initial:30,cap:50,adjust:0};state.log.push({id:'e'+i,type:'energy_event',date:day(i),text:'活动',energy:i<3?-30:-20,time:+new Date(day(i)+'T10:00:00')})}behaviorAssociationReport(b.id,30,7)");
 const before=a.json('state'),html=a.run("el('modal').innerHTML");
 const split=html.indexOf('data-trace-detail="behavior-association-more"');
 assert.ok(split>0);
 const main=html.slice(0,split),more=html.slice(split);
 assert.match(main,/有「散步」记录的日子<\/small><strong>0 EP<\/strong><small>3 天 · 3 天有剩余记录/);
 assert.match(main,/确认未进行的日子<\/small><strong>10 EP<\/strong><small>4 天 · 3 天有剩余记录/);
 assert.match(main,/平均差值（有记录组减对照组）[-−]10 EP/);
 assert.match(main,/实际能量反馈/);assert.ok(main.indexOf('实际能量反馈')<main.indexOf('行为日与对照日'));
 assert.doesNotMatch(main,/其他指标对照|逐日样本明细/);
 for(const label of ['样本覆盖','逐日样本明细'])assert.ok(more.includes(label),label);
 assert.doesNotMatch(more,/其他指标对照|查看逐日覆盖图|实际能量反馈/);
 assert.deepEqual(a.json('state'),before);
 a.run("state.rhythm.days={};behaviorAssociationReport(b.id)");
 const missing=a.run("el('modal').innerHTML");
 const summary=missing.slice(0,missing.indexOf('data-trace-detail="behavior-association-more"'));
 assert.equal((summary.match(/暂无剩余记录/g)||[]).length,2);
 assert.doesNotMatch(summary,/<strong>0 EP/);
});

test('review time slices preserve independent activities while merging identical events',()=>{
 const a=app();a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),clock=Date.now;Date.now=()=>at('23:59');state.tasks=[];state.journeys=[];state.behaviors=[];state.log=[{id:'task',type:'task',text:'上课',cat:0,date:d,minutes:60,actualPlacement:{start:at('09:00'),end:at('10:00'),kind:'actual'}},{id:'a',type:'energy_event',text:'阅读',cat:4,date:d,energy:1,energyStartedAt:at('09:50'),time:at('10:20')},{id:'b',type:'energy_event',text:' 阅读 ',cat:4,date:d,energy:1,energyStartedAt:at('10:05'),time:at('10:20')},{id:'c',type:'energy_event',text:'散步',cat:3,date:d,energy:1,energyStartedAt:at('10:10'),time:at('10:30')},{id:'feedback',type:'energy_event',text:'疲惫',date:d,energy:-1,energyFeedbackOnly:true,energyStartedAt:at('10:00'),time:at('11:00')}];");
 try{
  const before=a.json('state'),r=a.json('reflectElements(d,d)');
  assert.equal(r.totalMinutes,110);assert.equal(r.values[0].minutes,60);assert.equal(r.values[4].minutes,30);assert.equal(r.values[3].minutes,20);assert.equal(r.values[7].minutes,0);assert.equal(r.values[7].activities,0);
  const groups=a.json("reviewInvestmentGroups(recordTraceInvestmentRows(d,d,'minutes').filter(r=>r.cat===4))");assert.equal(groups[0].amount,30);assert.equal(groups[0].records.length,2);assert.equal(groups[0].records.reduce((n,r)=>n+r.rawMinutes,0),45);
  assert.deepEqual(a.json('state'),before);a.run('state.log.reverse()');assert.deepEqual(a.json('reflectElements(d,d)'),r);
 }finally{a.run('Date.now=clock')}
});
test('review counts overlapping actual tasks and independent focus in full',()=>{
 const a=app();a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),clock=Date.now;Date.now=()=>at('23:59');state.journeys=[];state.behaviors=[];state.log=[{id:'work',type:'task',text:'备课',cat:0,date:d,minutes:60,actualPlacement:{start:at('09:00'),end:at('10:00'),kind:'actual'}},{id:'reading',type:'task',text:'阅读',cat:4,date:d,minutes:40,actualPlacement:{start:at('09:40'),end:at('10:20'),kind:'actual'}},{id:'focus',type:'focus',text:'独立专注',cat:3,date:d,minutes:30,sessionStartedAt:at('10:10'),sessionEndedAt:at('10:40')},{id:'point',type:'energy_event',date:d,energy:2,time:at('10:00')}];");
 try{
  const before=a.json('state'),r=a.json('reflectElements(d,d)');
  assert.equal(r.totalMinutes,130);assert.equal(r.totalTasks,2);assert.equal(r.values[0].minutes,60);assert.equal(r.values[4].minutes,40);assert.equal(r.values[3].minutes,30);assert.equal(r.values[7].minutes,0);
  const detail=a.json("recordTraceInvestmentRows(d,d,'minutes')");assert.equal(detail.reduce((n,x)=>n+x.amount,0),130);assert.equal(detail.find(x=>x.source==='task'&&x.cat===0).rawMinutes,60);assert.equal(detail.find(x=>x.source==='focus').rawMinutes,30);
  assert.deepEqual(a.json('state'),before);a.run('state.log.reverse()');assert.deepEqual(a.json('reflectElements(d,d)'),r);
  a.run("state.log=state.log.filter(x=>x.id!=='reading')");assert.equal(a.run('reflectElements(d,d).totalMinutes'),90);
 }finally{a.run('Date.now=clock')}
});

test('review inherits reliable matching focus interval but never infers paused or planned intervals',()=>{
 const a=app();a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),clock=Date.now;Date.now=()=>at('23:59');state.journeys=[];state.behaviors=[];state.log=[{id:'t',type:'task',taskId:'t',text:'阅读',cat:4,date:d,minutes:60},{id:'f',type:'focus',taskId:'t',date:d,minutes:60,sessionStartedAt:at('09:00'),sessionEndedAt:at('10:00')},{id:'p',type:'focus',date:d,minutes:30,sessionStartedAt:at('11:00'),sessionEndedAt:at('12:00')},{id:'e',type:'energy_event',date:d,text:'散步',energy:1,energyStartedAt:at('09:50'),time:at('10:10')},{id:'e2',type:'energy_event',date:d,text:'休息',energy:1,energyStartedAt:at('11:15'),time:at('11:25')}];");
 try{const r=a.json('reflectElements(d,d)');assert.equal(r.totalMinutes,120);assert.equal(r.values[4].minutes,60);}finally{a.run('Date.now=clock')}
});

test('inner rhythm uses actual bleeding boundaries and historical cycle length without guessing unknown days',()=>{
 const a=app();a.run("state.rhythm.cycle={enabled:true,start:'2026-11-29',length:28,bleed:5};state.rhythm.starts=['2026-11-01','2026-11-29'];state.rhythm.ends={'2026-11-01':'2026-11-05'}");
 assert.equal(a.run("patternInnerPhase('2026-11-05','2026-12-10').i"),0);
 assert.equal(a.run("patternInnerPhase('2026-11-05','2026-12-10').estimated"),false);
 assert.equal(a.run("patternInnerPhase('2026-11-07','2026-12-10').i"),1);
 assert.equal(a.run("patternInnerPhase('2026-11-14','2026-12-10').i"),2);
 assert.equal(a.run("patternInnerPhase('2026-11-24','2026-12-10').i"),3);
 assert.equal(a.run("patternInnerPhase('2026-11-30','2026-12-10')"),null);
 assert.equal(a.run("patternInnerPhase('2026-10-30','2026-12-10')"),null);
 assert.equal(a.run("patternInnerPhase('2026-12-11','2026-12-10')"),null);
 const before=a.json('state');a.run("patternInnerRhythm(90,'2026-12-10');innerRhythmReport(60)");assert.match(a.run("el('modal').innerHTML"),/四季能量规律/);assert.match(a.run("el('modal').innerHTML"),/样本不足/);
 assert.match(a.run('rhythmView()'),/innerRhythmReport/);assert.deepEqual(a.json('state'),before);
 a.run("rhythmPatternReport(14)");assert.match(a.run("el('modal').innerHTML"),/能量节律/);assert.match(a.run("el('modal').innerHTML"),/逐日能量节律/);
});

test('inner rhythm charts show signed activity flows and hide insufficient samples',()=>{
 const a=app();
 a.run("var seasonGroups=[{label:'春',initial:30,end:10,recovery:4,drain:9,initialCount:3,endCount:3,activityCount:3},{label:'夏',initial:40,end:20,recovery:8,drain:7,initialCount:1,endCount:1,activityCount:1}]");
 const h=a.run('innerRhythmChart(seasonGroups,true)');assert.match(h,/四季能量收支/);assert.match(h,/春 · 平均消耗 -9 EP/);assert.match(h,/春 · 平均恢复 4 EP/);assert.doesNotMatch(h,/夏 · 平均恢复/);
 assert.match(a.run('innerRhythmChart(seasonGroups)'),/四季能量状态/);const stateChart=a.run('innerRhythmChart(seasonGroups)');assert.match(stateChart,/fill="#7e9d73" fill-opacity="1"/);assert.match(stateChart,/fill="#7e9d73" fill-opacity="0.42"/);assert.match(a.run('innerRhythmChart(seasonGroups.slice(1))'),/样本不足/);
 a.run('innerRhythmReport(90)');const html=a.run("el('modal').innerHTML");assert.match(html,/<h4>四季能量状态<\/h4>/);assert.match(html,/<h4>四季能量收支<\/h4>/);assert.match(html,/<details class="atlas-calibration"><summary><strong>数据明细<\/strong>/);
});

test('ongoing winter contributes recorded days and recalculates after confirming the end',()=>{
 const a=app();a.run("state.rhythm.cycle={enabled:true,start:'2026-12-10',length:28,bleed:5};state.rhythm.starts=['2026-12-10'];state.rhythm.ends={};state.rhythm.days={};state.log=[];for(let i=10;i<=16;i++){let d='2026-12-'+i;state.rhythm.days[d]={initial:20,cap:30,checkedAt:+new Date(d+'T08:00:00')};state.log.push({id:'ep'+i,type:'energy_event',date:d,energy:-3,time:+new Date(d+'T12:00:00')})}");
 const phase=a.json("patternInnerPhase('2026-12-16','2026-12-16')");assert.equal(phase.i,0);assert.equal(phase.ongoing,true);
 const before=a.json('state');let g=a.json("patternInnerRhythm(30,'2026-12-16').groups[0]");assert.equal(g.days,7);assert.equal(g.ongoing,6);assert.equal(g.initialCount,7);assert.equal(g.endCount,6);assert.equal(g.initial,20);assert.equal(g.end,17);assert.deepEqual(a.json('state'),before);
 assert.equal(a.run("patternInnerPhase('2026-12-16','2026-12-19')"),null);
 a.run("state.rhythm.ends['2026-12-10']='2026-12-14'");g=a.json("patternInnerRhythm(30,'2026-12-16').groups[0]");assert.equal(g.days,5);assert.equal(g.ongoing,0);assert.equal(a.run("patternInnerPhase('2026-12-16','2026-12-16').i"),1);
});

test('season history exclusions and manual corrections are reversible and preserve original records',()=>{
 const a=app();a.run("state.rhythm.cycle={enabled:true,start:'2026-11-01',length:28,bleed:5};state.rhythm.starts=['2026-11-01'];state.rhythm.ends={'2026-11-01':'2026-11-05'};state.rhythm.days={};state.log=[];for(let i=17;i<=20;i++){let d='2026-11-'+i;state.rhythm.days[d]={initial:30,cap:40,checkedAt:+new Date(d+'T08:00:00')};state.log.push({id:'ep'+i,type:'energy_event',date:d,energy:-3,time:+new Date(d+'T12:00:00')})}");
 const before=a.json("({days:state.rhythm.days,log:state.log,cycle:state.rhythm.cycle,starts:state.rhythm.starts,ends:state.rhythm.ends})");
 const ds="['2026-11-17','2026-11-18','2026-11-19','2026-11-20']";
 assert.equal(a.run("patternInnerRhythm(30,'2026-11-25').groups[3].initialCount"),4);
 assert.equal(a.run("seasonHistoryApply("+ds+",'excluded','2026-11-25')"),true);
 let report=a.json("patternInnerRhythm(30,'2026-11-25')");assert.equal(report.groups[3].initialCount,0);assert.equal(report.excluded,4);
 assert.equal(a.run("seasonHistoryApply("+ds+",'1','2026-11-25')"),true);
 report=a.json("patternInnerRhythm(30,'2026-11-25')");assert.equal(report.groups[1].initialCount,4);assert.equal(report.groups[1].manual,4);
 assert.equal(a.run("seasonHistoryApply("+ds+",'unknown','2026-11-25')"),true);assert.equal(a.run("patternInnerRhythm(30,'2026-11-25').unknown"),4);
 assert.equal(a.run("seasonHistoryApply("+ds+",'auto','2026-11-25')"),true);assert.equal(a.run("patternInnerRhythm(30,'2026-11-25').groups[3].initialCount"),4);
 assert.equal(a.run("seasonHistoryApply(['2026-11-25'],'excluded','2026-11-25')"),false);
 assert.deepEqual(a.json("({days:state.rhythm.days,log:state.log,cycle:state.rhythm.cycle,starts:state.rhythm.starts,ends:state.rhythm.ends})"),before);
 a.run("seasonHistoryReport(90,'3',true)");assert.match(a.run("el('modal').innerHTML"),/四季历史管理/);
 a.run("innerRhythmReport(90)");assert.doesNotMatch(a.run("el('modal').innerHTML"),/四季月历/);
});

test('season calendar and standalone season report remain separate with month-specific period records',()=>{
 const a=app();a.run("state.rhythm.cycle.enabled=true;state.rhythm.starts=['2026-10-29','2026-11-25'];state.rhythm.ends={'2026-10-29':'2026-11-03','2026-11-25':'2026-11-29'}");
 const home=a.run('rhythmView()');assert.match(home,/四季能量规律/);assert.doesNotMatch(home,/四季历史管理/);
 a.run("rhythmCycleArchive('2026-11')");const archive=a.run("el('modal').innerHTML");assert.match(archive,/四季月历/);assert.match(archive,/class="season-history-grid"/);assert.match(archive,/本月经期起止记录/);assert.match(archive,/2026年10月29日/);assert.match(archive,/2026年11月25日/);assert.doesNotMatch(archive,/class="season-calendar-entry"/);
 assert.equal(a.run('seasonCycleArchiveMonth'),'2026-11');
 a.run("rhythmCycleArchive('2026-10')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/2026年11月25日/);
 a.run('innerRhythmReport(90)');const html=a.run("el('modal').innerHTML");assert.doesNotMatch(html,/四季月历/);assert.match(html,/星期规律/);assert.match(html,/class="season-detail-list"/);assert.doesNotMatch(html,/class="rhythm-weekday-table"/);
});



test('season history monthly calendar aligns Monday-first dates and prevents editing today or the future',()=>{
 const a=app();a.run("state.rhythm.cycle.enabled=true");
 const c=a.json("seasonHistoryMonth('2026-11','2026-11-16')");
 assert.equal(c.cells.length,42);assert.equal(c.cells[6].day,'2026-11-01');assert.equal(c.cells[20].day,'2026-11-15');assert.equal(c.cells[21].disabled,true);assert.equal(c.previous,'2026-10');assert.equal(c.next,'');
 const leap=a.json("seasonHistoryMonth('2024-02','2026-11-16')");assert.equal(leap.cells.filter(Boolean).length,29);assert.equal(leap.next,'2024-03');
 assert.equal(a.run("seasonHistoryMonth('2027-01','2026-11-16').month"),'2026-11');
 a.run("state.rhythm.seasonOverrides={'2026-11-08':'excluded','2026-11-09':'unknown','2026-11-10':'3'}");
 const edited=a.json("seasonHistoryMonth('2026-11','2026-11-16').cells.filter(Boolean)");
 assert.equal(edited[7].key,'excluded');assert.equal(edited[8].key,'unknown');assert.equal(edited[9].key,'3');
 a.run("seasonHistoryReport(90,'all',true,'2024-02')");
 const h=a.run("el('modal').innerHTML");assert.match(h,/2024年2月/);assert.match(h,/class="season-history-grid"/);assert.match(h,/name="day" value="2024-02-29"/);assert.match(h,/id="season-history-save"[^>]* disabled/);assert.match(h,/未确认/);assert.match(h,/已排除/);
});

test('season calendar reuses season icons without assigning icons to excluded or unknown dates',()=>{
 const a=app();a.run("state.rhythm.cycle.enabled=true;state.rhythm.seasonOverrides={'2024-02-01':'1','2024-02-02':'2','2024-02-03':'3','2024-02-04':'0','2024-02-05':'excluded','2024-02-06':'unknown'};seasonHistoryReport(90,'all',true,'2024-02')");
 const h=a.run("el('modal').innerHTML");
 for(const [d,i] of [['01',1],['02',2],['03',3],['04',0]]){
  const tile=h.split('value="2024-02-'+d+'"')[1].split('</label>')[0];
  assert.match(tile,/class="season-history-day"/);assert.match(tile,/class="season-history-symbol"/);assert.ok(tile.includes(a.run('seasonInfo['+i+'][0]')));
 }
 for(const d of ['05','06']){const tile=h.split('value="2024-02-'+d+'"')[1].split('</label>')[0];assert.doesNotMatch(tile,/class="season-history-symbol"/);}
 assert.match(h,/class="season-history-legend-symbol"/);
});

test('standalone four-season report has no atlas tabs or external rhythm and retains standalone filters',()=>{
 const a=app();a.run("state.rhythm.cycle.enabled=true;energyNavState.tab='activity'");
 const home=a.run('rhythmView()');assert.match(home,/四季月历/);assert.doesNotMatch(home,/周期历史记录/);assert.match(home,/innerRhythmReport\(energyNavState.innerDays,true\)/);
 a.run('innerRhythmReport(60,true)');const h=a.run("el('modal').innerHTML");
 assert.match(h,/四季能量规律/);assert.match(h,/四季能量状态/);assert.match(h,/四季能量收支/);assert.match(h,/innerRhythmReport\(30,true\)/);assert.doesNotMatch(h,/外在节律|内在节律|活动图谱|能量趋势|四季月历/);
 assert.equal(a.run('energyNavState.tab'),'activity');
 a.run("energyTabOpen('rhythm')");assert.match(a.run("el('modal').innerHTML"),/逐日能量节律/);
});

test('calendar permits adding earlier periods without replacing the current cycle or altering overrides',()=>{
 const a=app();a.run("state.rhythm.cycle={enabled:true,start:'2026-12-10',length:28,bleed:5};state.rhythm.starts=['2026-12-10'];state.rhythm.ends={};state.rhythm.seasonOverrides={'2026-11-26':'excluded'}");
 const before=a.json("({log:state.log,days:state.rhythm.days,overrides:state.rhythm.seasonOverrides})");
 a.run("rhythmCycleArchive('2026-11')");assert.match(a.run("el('modal').innerHTML"),/补录经期/);
 assert.equal(a.run('rhythmPeriodAddForm()'),true);assert.match(a.run("el('modal').innerHTML"),/保存补录/);
 assert.equal(a.run("rhythmPeriodPut('','2026-11-10','2026-11-14')"),true);
 assert.equal(a.run("state.rhythm.cycle.start"),'2026-12-10');
 assert.equal(a.run("patternInnerPhase('2026-11-12','2026-12-16').i"),0);
 assert.equal(a.run("patternInnerPhase('2026-11-26','2026-12-16')"),null);
 assert.equal(a.run("rhythmPeriodPut('','2026-11-10','')"),false);
 assert.equal(a.run("rhythmPeriodPut('','2026-11-12','2026-11-16')"),false);
 assert.equal(a.run("rhythmPeriodPut('','2026-11-30','2026-12-10')"),false);
 assert.equal(a.run("rhythmPeriodPut('','2026-10-10','')"),true);
 assert.equal(a.run("rhythmPeriodEnd('2026-10-10')"),'');
 assert.deepEqual(a.json("({log:state.log,days:state.rhythm.days,overrides:state.rhythm.seasonOverrides})"),before);
 a.run('save()');const b=app(a.json('state'));assert.deepEqual(b.json('state.rhythm.starts'),['2026-10-10','2026-11-10','2026-12-10']);
});

test('manual imprint phrases support three or more characters, exact highlights, hide and restore with persisted settings',()=>{
 const a=app();a.run("state.lifeNotes=[{id:'one',day:date(),title:'随记',note:'松弛感，专注力，自我接纳，阅读 阅读。',tags:[]}];");
 const before=a.json('state.lifeNotes');
 assert.equal(a.run("imprintKeywordSave('','专注力')"),true);
 assert.equal(a.run("imprintKeywordSave('','松弛感')"),true);
 assert.equal(a.run("imprintTerms('专注力和松弛感').has('专注力')"),true);
 assert.match(a.run("imprintHighlightedNote('专注力和松弛感','专注力')"),/<mark class="imprint-marker">专注力<\/mark>/);
 assert.equal(a.run("imprintKeywordSave('阅读','自我接纳')"),true);
 assert.equal(a.run("imprintData().current.byTerm.has('阅读')"),false);
 assert.equal(a.run("imprintData().current.byTerm.get('自我接纳').length"),1);
 a.run("imprintKeywordManage('month','阅读')");
 const management=a.run("el('modal').innerHTML");
 assert.doesNotMatch(management,/阅读|已隐藏/);
 assert.match(management,/<optgroup label="自定义词">/);
 assert.match(management,/<option value="自我接纳"/);
 assert.match(management,/id="imprint-restore-term" hidden/);
 assert.equal((management.match(/恢复默认/g)||[]).length,1);
 a.run("el('imprint-keyword-selection').value='松弛感';el('imprint-keyword-selection').onchange()");
 assert.equal(a.run("el('imprint-restore-term').hidden"),false);
 a.run("el('imprint-keyword-selection').value='';el('imprint-keyword-selection').onchange()");
 assert.equal(a.run("el('imprint-restore-term').hidden"),true);
 assert.match(management,/移除原关键词/);

 assert.equal(a.run("imprintKeywordSave('阅读','','restore')"),true);
 assert.equal(a.run("imprintData().current.byTerm.has('阅读')"),true);
 assert.equal(a.run("imprintKeywordSave('','<b>')"),false);
 assert.deepEqual(a.json('state.lifeNotes'),before);
 const b=app(a.json('state'));assert.equal(b.run("imprintTerms('专注力').has('专注力')"),true);
 a.run("imprintKeywordManage('month','专注力')");assert.match(a.run("el('modal').innerHTML"),/保存关键词/);
 assert.match(a.run("el('modal').innerHTML"),/id="imprint-restore-term">恢复默认/);
 a.run("el('imprint-keyword-selection').value='松弛感';el('imprint-restore-term').onclick()");
 assert.deepEqual(a.json('imprintKeywordSettings().custom'),['专注力','自我接纳']);

 a.run("imprintDetail('month','专注力')");assert.match(a.run("el('modal').innerHTML"),/修改关键词/);
});
test('cloud sizes use finer gradation with equal counts and preserve frequency order',()=>{
 const a=app();a.run("var equalWords=['阅读','独处','松弛感','专注力','自我接纳','学习','成长','散步'].map(term=>({term,count:1}))");
 const sizes=a.json('imprintCloudLayout(equalWords)').map(w=>w.size);assert.ok(new Set(sizes).size>=4);
 a.run("var varied=equalWords.map((w,i)=>({...w,count:i<2?4:1}))");const v=a.json('imprintCloudLayout(varied)');assert.ok(v[0].size>v[2].size);
});


test('subjective energy insights distinguish equal averages, neutral feedback and insufficient samples',()=>{
 const a=app();a.run("var d=date();state.behaviors=[];state.log=[];for(const [name,values] of [['阅读',[1,2,3,1,2,3]],['社交',[8,-3,6,-4,7,-2]],['午睡',[0,0,0,2]],['散步',[3,4]]])for(const energy of values)state.log.push({type:'energy_event',date:d,text:name,energy})");
 const before=a.json('state'),groups=a.json("reviewEnergyAtlas(d,d,'subjective').map(g=>({name:g.name,average:g.average,...atlasFeedbackProfile(g)}))");
 const g=n=>groups.find(x=>x.name===n);assert.equal(g('阅读').average,g('社交').average);assert.equal(g('阅读').direction,'recovery');assert.equal(g('社交').direction,'mixed');assert.equal(g('午睡').direction,'neutral');assert.equal(g('散步').direction,'small');assert.equal(g('阅读').median,2);assert.equal(g('社交').recovery,3);
 a.run("energyAtlas('30days','all','average','subjective')");const h=a.run("el('modal').innerHTML"),main=h.slice(0,h.indexOf('<details class="journal-card atlas-more"'));assert.match(main,/变化不定/);assert.match(main,/恢复 50% · 3 次/);assert.match(main,/样本不足/);assert.deepEqual(a.json('state'),before);
});


test('living energy source comparison handles reductions, fixed estimates and unchanged totals without mutating records',()=>{
 const a=app();a.run("state.log=[];state.behaviors=[];state.journeys=[];for(const [i,d,name,energy] of [[1,'2026-12-01','阅读',-2],[2,'2026-12-01','阅读',-2],[3,'2026-12-08','阅读',-2],[4,'2026-12-01','午休',4],[5,'2026-12-08','午休',4],[6,'2026-12-08','午休',4]])state.log.push({type:'task',id:'major'+i,date:d,text:name,energy,energySource:'estimate'});");
 const before=a.json('state'),v=a.json("livingEnergySourceChanges(reviewData('week','2026-12-13'))");
 assert.deepEqual(v.map(x=>[x.direction,x.delta]),[['recovery',4],['drain',-2]]);
 assert.deepEqual(a.json('state'),before);
 a.run("state.log=state.log.filter(x=>!['major2','major6'].includes(x.id))");assert.deepEqual(a.json("livingEnergySourceChanges(reviewData('week','2026-12-13'))"),[]);
});
test('ledger insight excludes missing budget and empty days, includes current overdraft but not current low remaining',()=>{
 const a=app();const x=a.json("energyTrendInsight([{day:'2026-12-10',known:true,entries:1,low:-2,raw:3,initial:30},{day:'2026-12-11',known:true,entries:0,low:0,raw:0,initial:30},{day:'2026-12-12',known:false,entries:1,low:-2,raw:0,initial:30},{day:'2026-12-13',known:true,entries:1,low:-1,raw:-1,initial:30},{day:'2026-12-14',known:true,entries:1,low:-1,raw:-1,initial:30}],'2026-12-13')");assert.equal(x.observed,2);assert.deepEqual(x.over,['2026-12-10','2026-12-13']);assert.equal(x.complete,1);assert.deepEqual(x.low,['2026-12-10']);
});


test('journey reference requires meaningful conditions and sufficient subjective recovery records without changing state',()=>{
 const a=app();const before=a.json('state');a.run("var e={raw:7,initial:30,forecastPoints:[2,-1],unknown:1},p=[{},{}],g={name:'阅读',samples:Array.from({length:8},(_,i)=>({energy:i===0?-1:2,day:'2026-12-'+(10+i%3) }))};");const r=a.json('journeyReferenceData(e,p,[g],1)');assert.equal(r.count,2);assert.equal(r.unknown,1);assert.equal(r.candidates[0].recovery,7);assert.equal(r.candidates[0].days,3);assert.equal(a.run("journeyReferenceData({...e,raw:22,forecastPoints:[20]},p,[g],1)"),null);assert.equal(a.run("journeyReferenceData(e,p,[{...g,samples:g.samples.slice(0,3)}],1).candidates.length"),0);assert.equal(a.run("journeyReferenceData(e,p,[{...g,samples:g.samples.map(s=>({...s,day:'2026-12-10'}))}],1).candidates.length"),0);assert.deepEqual(a.json('state'),before);
});


test('journey reference suggests only selected frequency goals when energy allows and avoids already recorded or planned categories',()=>{
 const a=app();a.run("var d='2026-12-16',rows=[{cat:1,active:0,days:[]},{cat:3,active:1,days:['2026-12-15']},{cat:4,active:1,days:['2026-12-16']}],goals=[0,4,0,3,5,0,0],goal=journeyReferenceGoal(rows,goals,[{cat:1}],d),e={raw:24,initial:30,forecastPoints:[20],unknown:0}");
 const before=a.json('state');assert.equal(a.run('goal.cat'),3);assert.equal(a.run('journeyReferenceData(e,[],[],0,{goal}).goal.cat'),3);assert.equal(a.run('journeyReferenceData({...e,raw:5},[],[],1,{goal})'),null);assert.equal(a.run('journeyReferenceData({...e,forecastPoints:[-1]},[],[],0,{goal}).goal'),null);assert.equal(a.run('journeyReferenceData(e,[],[],3,{goal})'),null);assert.equal(a.run('journeyReferenceData(e,[],[],1,{goal})'),null);assert.equal(a.run('journeyReferenceData({...e,unknown:1},[],[],1,{goal})'),null);assert.equal(a.run("journeyReferenceGoal(rows,[0,0,0,0,0,0,0],[],d)"),null);assert.equal(a.run("journeyReferenceData(e,[{name:'课程',minutes:180,energyMode:'manual',energy:-3}],[],0,{goal})"),null);assert.deepEqual(a.json('state'),before);
});
test('journey reference excludes basic recovery routines, planned recovery and insufficient evidence',()=>{
 const a=app();a.run("var e={raw:5,initial:20,forecastPoints:[],unknown:0},g={name:'散步',samples:Array.from({length:9},(_,i)=>({day:'2026-12-'+(10+i%3),energy:i===0?-1:2}))}");
 assert.equal(a.run("journeyReferenceData(e,[],[{...g,name:'吃饭'}],2)"),null);
 assert.equal(a.run("journeyReferenceData(e,[],[{...g,samples:g.samples.slice(0,5)}],2)"),null);
 assert.equal(a.run("journeyReferenceData(e,[{name:'散步',minutes:20,energyMode:'manual',energy:2}],[g],2)"),null);
 const r=a.json("journeyReferenceData(e,[],[g],2)");assert.match(r.notes[0],/散步/);assert.doesNotMatch(r.notes[0],/8\/9|天有记录/);
});


test('activity portrait reuses deduplicated investment, separates point feedback and scopes element and dates',()=>{
 const a=app();a.run("var d='2026-12-08',d2='2026-12-09';state.behaviors=[];state.journeys=[];state.log=[{id:'p1',type:'task',taskId:'t',date:d,text:'阅读',minutes:60,cat:4},{id:'p2',type:'focus',taskId:'t',date:d,focusTitle:'阅读',minutes:60,cat:4},{id:'p3',type:'energy_event',date:d2,text:' 阅读 ',energy:3},{id:'p4',type:'task',date:d2,text:'阅读',minutes:20,cat:1},{id:'p5',type:'task',date:'2026-12-07',text:'阅读',minutes:30,cat:4}];");
 const before=a.json('state'),p=a.json("activityPortraitData('阅读',d,d2)");assert.equal(p.minutes,80);assert.equal(p.timedCount,2);assert.equal(p.activityDays,2);assert.equal(p.feedbackDays,1);assert.equal(p.recordDays,2);assert.equal(p.weekdays[1],1);assert.equal(p.weekdays[2],1);const q=a.json("activityPortraitData('阅读',d,d2,'4')");assert.equal(q.minutes,60);assert.equal(q.activityDays,1);assert.equal(q.feedbackDays,0);assert.deepEqual(a.json('state'),before);
});


test('investment activity portrait is reachable without feedback and preserves element, period and return navigation',()=>{
 const a=app();a.run("var d=date(),old=addPlanDays(bweek(d),-1);state.behaviors=[];state.journeys=[];state.log=[{id:'p1',type:'task',taskId:'t',date:d,text:'阅读',minutes:60,cat:4},{id:'p2',type:'focus',taskId:'t',date:d,focusTitle:'阅读',minutes:60,cat:4},{id:'p3',type:'task',date:d,text:'阅读',minutes:15,cat:1},{id:'p4',type:'task',date:old,text:'阅读',minutes:20,cat:4}];periodReview('week','minutes','effort')");
 const before=a.json('state'),html=a.run("el('modal').innerHTML"),part=html.slice(html.indexOf('data-trace-detail="4:阅读"'));const hit=part.match(/recordTraceInvoke\((\d+)\)">查看活动画像/);assert.ok(hit);assert.equal(a.run('recordTraceInvoke('+hit[1]+')'),true);const portrait=a.run("el('modal').innerHTML");assert.match(portrait,/活动画像/);assert.match(portrait,/已记录投入<\/small><strong>1h<\/strong>/);assert.match(portrait,/暂无同名活动的主观反馈/);assert.match(portrait,/活动记录日<\/small><strong>1 天/);a.run('closeModal()');assert.match(a.run("el('modal').innerHTML"),/data-trace-detail="4:阅读"/);assert.deepEqual(a.json('state'),before);
 a.run("state.log.push({id:'e1',type:'energy_event',date:d,text:'阅读',cat:4,energy:2},{id:'e2',type:'energy_event',date:d,text:'阅读',cat:1,energy:-9});periodReview('week','minutes','effort')");const current=a.run("el('modal').innerHTML").split('data-trace-detail="4:阅读"')[1];const next=current.match(/recordTraceInvoke\((\d+)\)">查看活动画像/);assert.ok(next);assert.equal(a.run('recordTraceInvoke('+next[1]+')'),true);const feedback=a.run("el('modal').innerHTML");assert.match(feedback,/1 次记录 · 全部恢复/);assert.match(feedback,/样本不足/);assert.doesNotMatch(feedback,/暂无同名活动的主观反馈/);assert.doesNotMatch(feedback,/-9 EP/);a.run('closeModal()');assert.match(a.run("el('modal').innerHTML"),/七境投入/);
});


test('monthly life portrait respects calendar boundaries, counts recorded days once and includes real notes without duplicate investment',()=>{
 const a=app();a.run("var m='2026-12-01',today='2026-12-13';state.log=[{id:'p1',type:'task',taskId:'t',date:'2026-12-02',text:'阅读',minutes:60,cat:4,note:'珍贵的阅读时光'},{id:'p2',type:'focus',taskId:'t',date:'2026-12-02',focusTitle:'阅读',minutes:60,cat:4},{id:'p3',type:'task',date:'2026-11-30',text:'上月',minutes:500,cat:0},{id:'p4',type:'task',date:'2026-12-14',text:'未来',minutes:500,cat:0}];state.behaviors=[];state.journeys=[];state.lifeNotes=[];state.periodReviews=[];for(let i=0;i<8;i++)state.log.push({id:'ep'+i,type:'energy_event',date:'2026-12-0'+(3+i%3),text:'阅读',energy:2});");const before=a.json('state'),p=a.json('monthlyLifePortraitData(m,today)');assert.equal(p.recordDays,4);assert.equal(p.totalMinutes,undefined);assert.equal(p.elements,undefined);assert.equal(p.activities,undefined);assert.equal(p.recovery,undefined);assert.equal(p.notes.length,1);assert.equal(p.review,null);assert.equal(a.run("monthlyLifePortraitData('2027-01-01',today)"),null);assert.deepEqual(a.json('state'),before);
});
test('monthly life portrait entry preserves review navigation and displays empty sections honestly',()=>{
 const a=app();a.run("state.log=[];state.behaviors=[];state.journeys=[];state.lifeNotes=[];state.periodReviews=[];periodReview('month','minutes','overview')");const before=a.json('state'),h=a.run("el('modal').innerHTML"),hit=h.match(/recordTraceInvoke\((\d+)\)">月度生命图谱/);assert.ok(hit);assert.equal(a.run('recordTraceInvoke('+hit[1]+')'),true);let html=a.run("el('modal').innerHTML");for(const label of ['月度生命图谱','留下记录','<strong>0 <small>天</small></strong>','当月暂无手记','尚未保存月度复盘'])assert.ok(html.includes(label),label);a.run('closeModal()');assert.match(a.run("el('modal').innerHTML"),/旅程复盘/);assert.deepEqual(a.json('state'),before);
});


test('yearly life portrait counts actual dates across months, excludes future months and preserves monthly navigation',()=>{
 const a=app();a.run("var year=date().slice(0,4),start=year+'-01-01';state.log=[{id:'yr1',type:'task',taskId:'t',date:start,text:'阅读',cat:4,minutes:60,note:'阅读'},{id:'yr2',type:'focus',taskId:'t',date:start,focusTitle:'阅读',cat:4,minutes:60},{id:'yr3',type:'task',date:year+'-02-01',text:'未来或次月',cat:1,minutes:20}];state.journeys=[];state.behaviors=[];state.lifeNotes=[];state.periodReviews=[];");const before=a.json('state'),p=a.json("yearlyLifePortraitData(year,year+'-01-15')");assert.equal(p.totalMinutes,undefined);assert.equal(p.elements,undefined);assert.equal(p.recordDays,1);assert.equal(p.months[0].days,1);assert.equal(p.months[1].future,true);assert.equal(p.months[1].days,0);assert.equal(p.notes.length,1);assert.equal(a.run("yearlyLifePortraitData(String(Number(year)+1))"),null);a.run("yearlyLifePortrait(year)");const h=a.run("el('modal').innerHTML");assert.match(h,/life-portrait-book/);assert.match(h,/life-year-months/);const hit=h.match(/class="life-year-month" data-recorded="true" onclick="recordTraceInvoke\((\d+)\)" aria-label="1月/);assert.ok(hit);assert.equal(a.run('recordTraceInvoke('+hit[1]+')'),true);const month=a.run("el('modal').innerHTML");assert.match(month,/月度生命图谱/);assert.match(month,/life-portrait-book/);assert.doesNotMatch(month,/monthly-life-elements|life-portrait-activity|生活的底色/);assert.match(month,/珍藏的瞬间/);a.run('closeModal()');assert.match(a.run("el('modal').innerHTML"),/年度生命图谱/);assert.deepEqual(a.json('state'),before);
});


test('life portrait is a first-level review destination and month-year tabs stay above the album',()=>{
 const a=app(),before=a.json('state');const menu=a.run('reflectionLinks()');assert.match(menu,/onclick="monthlyLifePortrait\(\)"[\s\S]*?<strong>生命图谱<\/strong>/);a.run('monthlyLifePortrait()');let h=a.run("el('modal').innerHTML");assert.ok(h.indexOf('life-portrait-tabs')<h.indexOf('life-portrait-book'));assert.match(h,/lifePortraitSwitchToYear/);a.run("lifePortraitSwitchToYear(date().slice(0,7)+'-01')");h=a.run("el('modal').innerHTML");assert.match(h,/年度生命图谱/);assert.match(h,/life-portrait-tabs/);assert.deepEqual(a.json('state'),before);
});


test('treasured memories store original references, update with edits and never auto-select recent notes',()=>{
 const a=app();a.run("var day=date(),start=day.slice(0,7)+'-01';state.log=[];state.behaviors=[];state.journeys=[];state.periodReviews=[];state.lifeNotes=[{id:'note1',day,title:'小事',note:'原始手记',tags:[],cat:null},{id:'note2',day,title:'另一件事',note:'未选中的手记',tags:[],cat:null}];delete state.lifeTreasureRefs;");
 assert.equal(a.run("monthlyLifePortraitData(start).treasured.length"),0);assert.equal(a.run("lifeTreasureSet({type:'personal',id:'note1',parent:''},true)"),true);assert.equal(a.run("lifeTreasureSet({type:'personal',id:'note1',parent:''},true)"),true);assert.deepEqual(a.json('state.lifeTreasureRefs'),[{type:'personal',id:'note1',parent:''}]);a.run("state.lifeNotes[0].note='修改后的手记';monthlyLifePortrait(start)");let html=a.run("el('modal').innerHTML");assert.match(html,/珍藏的瞬间/);assert.match(html,/修改后的手记/);assert.match(html,/从本月手记中珍藏/);assert.doesNotMatch(html,/life-portrait-activity/);assert.equal(a.run("monthlyLifePortraitData(start).treasured[0].note"),'修改后的手记');assert.equal(a.run("lifeTreasureSet({type:'personal',id:'missing',parent:''},true)"),false);assert.equal(a.run("lifeTreasureSet({type:'personal',id:'note1',parent:''},false)"),true);assert.equal(a.run('state.lifeNotes.length'),2);assert.equal(a.run("monthlyLifePortraitData(start).treasured.length"),0);assert.equal(a.run("lifeTreasureClean([{type:'bad',id:'a'},{type:'personal',id:'note1'},{type:'personal',id:'note1'}]).length"),1);
});

test('simplified review uses one main energy chart, no duplicated album rankings, and renders only the active tab',()=>{
 const a=app();a.run("var d=date();state.log=[{id:'simple1',type:'task',date:d,cat:4,text:'阅读',minutes:60}];state.behaviors=[];state.journeys=[];state.rhythm.days={[d]:{initial:30,cap:50,adjust:0,checkedAt:Date.now()}}");
 const before=a.json('state');
 a.run("periodReview('month','minutes','rhythm')");let h=a.run("el('modal').innerHTML");assert.match(h,/查看本期能量节律/);assert.doesNotMatch(h,/平均起始|review-energy|生活发现/);
 a.run("energyReportForReview('month','minutes')");h=a.run("el('modal').innerHTML");assert.equal((h.match(/aria-label="逐日能量节律，无记录留空"/g)||[]).length,1);assert.match(h,/返回旅程复盘/);
 a.run("monthlyLifePortrait()");h=a.run("el('modal').innerHTML");assert.doesNotMatch(h,/monthly-life-elements|element-donut|滋养我的活动|生活的底色/);assert.match(h,/珍藏的瞬间/);
 a.run("periodReview('month','minutes','review')");h=a.run("el('modal').innerHTML");assert.doesNotMatch(h,/月度生命图谱|值得记住的瞬间|七元素活跃度/);
 assert.deepEqual(a.json('state'),before);
});

test('activity feedback has one visible metric and only one presentation per activity',()=>{
 const a=app();a.run("var d=date();state.log=[1,2,3].map(i=>({id:'simp'+i,type:'energy_event',date:d,text:'阅读',energy:2}));state.behaviors=[];energyAtlas('30days','all','average','subjective')");
 const before=a.json('state'),h=a.run("el('modal').innerHTML");
 assert.equal((h.match(/<strong>阅读<\/strong>/g)||[]).length,1);
 assert.match(h,/活动能量分布/);assert.doesNotMatch(h,/统计方式|分向累计/);
 assert.doesNotMatch(h,/>净合计<\/button>|>每30分钟<\/button>|平均能量变化/);
 assert.deepEqual(a.json('state'),before);
});

test('growth hero stays on growth tab and all three investment metrics use rings',()=>{
 const a=app();a.run("state.log=[{type:'task',date:date(),cat:4,text:'阅读',minutes:60,xp:8}];state.journeys=[];state.behaviors=[]");
 const before=a.json('state');a.run("periodReview('week','minutes','effort')");assert.match(a.run("el('modal').innerHTML"),/class="element-donut review-ring"/);
 for(const metric of ['xp','tasks']){a.run("periodReview('week','"+metric+"','effort')");const html=a.run("el('modal').innerHTML");assert.match(html,/class="element-donut review-ring"/);assert.doesNotMatch(html,/七元素活跃度/);assert.match(html,/阅读/);assert.match(html,/<details data-review-element="4"/)}
 assert.match(a.run("profileView('growth')"),/class="hero character-hero"/);for(const tab of ['review','settings'])assert.doesNotMatch(a.run("profileView('"+tab+"')"),/class="hero character-hero"/);
 assert.deepEqual(a.json('state'),before);
});

test('optional journey planning and energy notes use compact folds without dropping native inputs',()=>{
 const a=app(),before=a.json('state');a.run('journeyForm()');let h=a.run("el('modal').innerHTML");
 assert.match(h,/<details class="journey-form-advanced"><summary>/);assert.match(h,/name="sessionMinutes"/);assert.match(h,/name="frequency"/);assert.match(h,/name="dailyMinutes"/);assert.match(h,/name="weekday"/);
 a.run("state.behaviors=[];state.journeys=[];energyEventForm()");h=a.run("el('modal').innerHTML");
 assert.match(h,/<details class="energy-event-note-fold" ><summary>/);assert.match(h,/name="energyNote"/);assert.doesNotMatch(h,/data-energy-link-entry/);
 a.run("state.journeys=[{...journeyDefault('阅读'),id:'reading',total:10}];energyEventForm()");h=a.run("el('modal').innerHTML");assert.match(h,/data-energy-tag-tab="journey" aria-pressed="true"/);assert.match(h,/data-energy-tag-tab="behavior" hidden/);
 assert.equal(a.run("journeyReferenceData({raw:28,initial:30,forecastPoints:[25],unknown:0},[],[],0)"),null);
});

test('unified activity archive shares navigation, keeps source records and filters separate',()=>{
 const a=app();a.run("state.log=[{id:'taskrec',type:'task',date:date(),text:'独立任务',minutes:30,cat:0,note:'任务原记',tags:['Work']},{id:'focusrec',type:'focus',date:date(),focusTitle:'独立专注',minutes:20,cat:1,note:'专注原记',tags:['Study']}];taskArchive()");
 const before=a.json('state'),menu=a.run('reflectionLinks()');assert.match(menu,/<strong>活动档案<\/strong>/);assert.doesNotMatch(menu,/<strong>任务档案<\/strong>|<strong>专注档案<\/strong>/);
 let h=a.run("el('modal').innerHTML");assert.match(h,/ACTIVITY ARCHIVE/);assert.match(h,/aria-pressed="true" onclick="taskArchive\(\)">任务记录/);assert.match(h,/独立任务/);assert.doesNotMatch(h,/独立专注/);
 a.run("taskArchiveSelectTag('Work');focusArchive()");h=a.run("el('modal').innerHTML");assert.match(h,/aria-pressed="true" onclick="focusArchive\(\)">专注记录/);assert.match(h,/独立专注/);assert.doesNotMatch(h,/独立任务/);
 a.run("focusArchiveSelectTag('Study');taskArchive()");assert.equal(a.run('taskArchiveTag'),'Work');assert.equal(a.run('focusArchiveTag'),'Study');
 a.run('focusInvestmentReport()');assert.match(a.run("el('modal').innerHTML"),/aria-pressed="true" onclick="focusInvestmentReport\(\)">投入统计/);
 a.run('focusPatternReport()');assert.match(a.run("el('modal').innerHTML"),/aria-pressed="true" onclick="focusPatternReport\(\)">专注规律/);
 assert.deepEqual(a.json('state'),before);
});

test('period ledger groups each day without changing calibration or same-time ordering, and never caches stale records',()=>{
 const a=app();a.run("var today=date(),y=addPlanDays(today,-1),at=+new Date(today+'T09:00:00');state.rhythm.days[today]={initial:30,cap:50,adjust:0};state.rhythm.days[y]={initial:25,cap:50,adjust:0};state.log=[{id:'c',type:'energy_calibration',date:today,time:at,energy:0,calibrationTarget:20},{id:'a',type:'energy_event',date:today,time:at,energy:-5,text:'上课'},{id:'y',type:'energy_event',date:y,energy:3,text:'休息'}]");
 const before=a.json('state');assert.deepEqual(a.json("reflectLogsByDay(state.log).get(today).map(x=>x.id)"),['c','a']);
 let expected=a.json("reflectEnergyDay(today,state.log)"),actual=a.json("reviewData('week').daily.find(x=>x.day===today)");delete actual.minutes;assert.deepEqual(actual,expected);
 assert.deepEqual(a.json("energyToday(energyLedgerOrder(today),plannedActivities())"),a.json("energyToday()"));
 assert.deepEqual(a.json("lifeEntries(y,today)"),a.json("lifeEntries().filter(n=>reflectIn(n.day,y,today))"));
 assert.deepEqual(a.json('state'),before);a.run("state.log[1].energy=-10");assert.equal(a.run("reviewData('week').daily.find(x=>x.day===today).drain"),10);
});
test('journey reference avoids scanning history when neither risk nor a selected goal is relevant',()=>{
 const a=app();a.run("var e={raw:26,initial:30,forecastPoints:[25],unknown:0};state.elementVitalityGoals=[0,0,0,0,0,0,0];var savedChosen=dailyChosen,savedJourney=dailyJourney,savedAtlas=reviewEnergyAtlas,savedVitality=vitalityData;dailyChosen=()=>true;dailyJourney=()=>({wake:1,sleep:null});reviewEnergyAtlas=()=>{throw Error('unneeded atlas')};vitalityData=()=>{throw Error('unneeded vitality')}");
 try{assert.equal(a.run("journeyReferenceMarkup(e,{mode:1},[])"),'');assert.equal(a.run("journeyReferenceEligibility(e,[],1).recovery"),false);assert.equal(a.run("journeyReferenceEligibility({...e,raw:5},[],1).recovery"),true)}finally{a.run("dailyChosen=savedChosen;dailyJourney=savedJourney;reviewEnergyAtlas=savedAtlas;vitalityData=savedVitality")}
});


test('neutral feedback is observed in atlas and rhythm, missing and calibration-only activity are not zero samples',()=>{
 const a=app();a.run("var now=date(),day=n=>addPlanDays(now,-n),at=(d,h)=>+new Date(d+'T'+h+':00');state.rhythm.days={};for(let n=1;n<=5;n++){let d=day(n);state.rhythm.days[d]={initial:30,cap:50,adjust:0,checkedAt:at(d,'08:00')}}state.log=[{id:'neutral',type:'energy_event',date:day(1),text:'阅读',energy:0,time:at(day(1),'12:00')},{id:'missing',type:'focus',date:day(2),minutes:30,energy:null},{id:'cal',type:'energy_calibration',date:day(3),energy:0,calibrationTarget:30,time:at(day(3),'12:00')},{id:'zeroend',type:'energy_event',date:day(5),text:'备课',energy:-30,time:at(day(5),'12:00')}];state.behaviors=[{...bdefault(),id:'b1',name:'散步',entries:[{id:'b0',day:day(4),count:1,minutes:10,energy:0},{id:'b2',day:day(2),count:1,minutes:10,energy:null}]}]");
 const before=a.json('state'),r=a.json('patternRhythm(7)'),rows=Object.fromEntries(r.rows.map(x=>[x.day,x]));
 const get=n=>rows[a.run('day('+n+')')];
 assert.equal(get(1).endValue,30);assert.equal(get(1).neutral,1);assert.equal(get(1).activityEntries,1);
 assert.equal(get(2).endValue,null);assert.equal(get(2).entries,0);assert.equal(get(2).activityEntries,0);
 assert.equal(get(3).endValue,30);assert.equal(get(3).activityEntries,0);assert.equal(get(3).neutral,0);
 assert.equal(get(4).endValue,30);assert.equal(get(4).neutral,1);assert.equal(get(5).endValue,0);
 assert.equal(a.run('reflectEnergy(7).rows.find(x=>x.day===day(1)).entries'),1);
 assert.equal(a.run('reflectEnergy(7).sources.length'),1);
 assert.equal(a.run("reviewEnergySamples(day(5),now).filter(x=>x.energy===0).length"),2);
 assert.equal(a.run("reviewEnergyText(undefined)"),'—');
 a.run('rhythmPatternReport(7)');assert.match(a.run("el('modal').innerHTML"),/持平 1 次/);assert.match(a.run("el('modal').innerHTML"),/暂无活动能量记录/);
 assert.deepEqual(a.json('state'),before);
});
test('energy navigation keeps the exact review range and origin through tabs, filters, details and return',()=>{
 const a=app();a.run("var p=reviewPeriod('lastmonth'),d=p.from;state.log=[{id:'sample',type:'energy_event',date:d,text:'阅读',cat:4,energy:0,time:+new Date(d+'T10:00:00')},{id:'anchor',type:'energy_calibration',date:d,energy:0,calibrationBefore:30,calibrationTarget:30,time:+new Date(d+'T12:00:00')}];state.behaviors=[];state.rhythm.days[d]={initial:30,cap:50,adjust:0};periodReview('lastmonth','xp','rhythm')");
 const before=a.json('state'),range=a.run('reportDateRange(p)');
 a.run("energyReportForReview('lastmonth','xp');energyTabOpen('activity');atlasSelectElement('4')");
 let h=a.run("el('modal').innerHTML");assert.ok(h.includes(range));assert.match(h,/阅读/);assert.match(h,/data-return-review="lastmonth"/);
 const detail=Number(h.match(/onclick="recordTraceInvoke\((\d+)\)"[^>]*>(?:<span class="atlas-reading-name">)?<strong>阅读<\/strong>/)?.[1]);assert.ok(detail);a.run('recordTraceInvoke('+detail+')');assert.match(a.run("el('modal').innerHTML"),/活动能量档案/);a.run('closeModal()');assert.equal(a.run('energyNavState.element'),'4');assert.ok(a.run("el('modal').innerHTML").includes(range));
 a.run("energyTabOpen('season')");assert.ok(a.run("el('modal').innerHTML").includes(range));a.run("energyTabOpen('rhythm')");h=a.run("el('modal').innerHTML");assert.ok(h.includes(range));
 const cal=Number(h.match(/onclick="recordTraceInvoke\((\d+)\)">详情/)?.[1]);assert.ok(cal);a.run('recordTraceInvoke('+cal+')');assert.match(a.run("el('modal').innerHTML"),/当前能量校准/);a.run('closeModal()');assert.ok(a.run("el('modal').innerHTML").includes(range));
 a.run("energySelectPeriod('week');energyTabOpen('activity')");assert.ok(a.run("el('modal').innerHTML").includes(a.run("reportDateRange(reviewPeriod('week'))")));a.run('energyBackToReview()');h=a.run("el('modal').innerHTML");assert.match(h,/periodReview\('lastmonth','xp','rhythm'\)/);assert.equal(a.run('recordTraceActive()'),false);
 a.run("rhythmPatternReport(14);energyTabOpen('activity');energyTabOpen('season');energyTabOpen('rhythm')");assert.equal(a.run('energyNavState.mode'),'14days');assert.ok(a.run("el('modal').innerHTML").includes(a.run("reportDateRange(atlasPeriod('14days'))")));assert.deepEqual(a.json('state'),before);
});

test('simplified energy and focus screens retain history and subjective feedback without redundant analysis',()=>{
 const a=app();a.run("var d=date();state.behaviors=[];state.log=[{id:'a',type:'energy_event',text:'阅读',date:d,cat:4,energy:0},{id:'f',type:'focus',date:d,focusTitle:'阅读',cat:4,minutes:30,focusMood:'心流'}];energyAtlas('30days','all','average','subjective')");
 const before=a.json('state');let h=a.run("el('modal').innerHTML");assert.match(h,/阅读/);assert.doesNotMatch(h,/分向累计|统计方式|每30分钟<\/button>/);
 a.run("energyAtlasDetail('30days','all','average','subjective',0)");h=a.run("el('modal').innerHTML");assert.match(h,/历次能量变化/);assert.doesNotMatch(h,/活动前能量状态|平均时长/);
 a.run('rhythmPatternReport(30)');h=a.run("el('modal').innerHTML");assert.match(h,/逐日能量节律/);assert.doesNotMatch(h,/跨日能量关联/);
 a.run("focusPatternReport(30,'context')");h=a.run("el('modal').innerHTML");assert.match(h,/专注体验|心流/);assert.doesNotMatch(h,/专注前能量与表现|专注对象分析/);
 a.run("focusPatternReport(30,'duration')");h=a.run("el('modal').innerHTML");assert.match(h,/单次专注时长分布|计划时长与目标达成/);assert.doesNotMatch(h,/达成率<\/span>/);
 assert.deepEqual(a.json('state'),before);
});

test('simplified behavior trends distinguish unknown, confirmed absence and explicit zero without changing records',()=>{
 const a=app();
 a.run("var today=date(),week=addPlanDays(bweek(today),-7),d=i=>addPlanDays(week,i),b={...bdefault(),id:'practice',name:'练习',created:week,rules:[brule({from:week,metric:'minutes'})],entries:[{id:'a',day:d(0),count:1,minutes:20,quantity:0,energy:0},{id:'b',day:d(1),count:1,minutes:0,quantity:0,energy:null}],reviews:[{week,status:'observe',metric:'minutes',value:20,linked:[]}]};state.behaviors=[b];state.log=[]");
 const before=a.json('state'),r=a.json('behaviorTrendData(b,30,today)'),get=i=>r.series.find(x=>x.day===a.run('d('+i+')'));
 assert.equal(get(0).value,20);assert.equal(get(1).value,0);assert.equal(get(1).status,'occurred');assert.equal(get(2).value,0);assert.equal(get(2).status,'absent');
 assert.equal(get(7).value,null);assert.equal(get(7).status,'unknown');assert.equal(r.sum,20);assert.equal(r.occurred,2);
 a.run("behaviorHistory(b.id,30,'trend',60)");let h=a.run("el('modal').innerHTML");assert.match(h,/每日行为记录趋势，无记录留空/);assert.match(h,/确认未进行/);assert.match(h,/情况未知/);assert.doesNotMatch(h,/热力图|日均记录/);assert.match(h,/<summary><strong>周度回顾/);
 a.run("behaviorAssociationReport(b.id,60,30)");h=a.run("el('modal').innerHTML");assert.match(h,/实际能量反馈/);assert.doesNotMatch(h,/其他指标对照|查看逐日覆盖图/);
 a.run("behaviorDetails(b.id)");h=a.run("el('modal').innerHTML");assert.match(h,/0 EP/);assert.doesNotMatch(h,/undefined EP/);
 assert.deepEqual(a.json('state'),before);
});

test('life album puts treasures first and indexes recorded dates without recalculating time',()=>{
 const a=app();
 a.run("var day=date(),start=day.slice(0,7)+'-01',year=day.slice(0,4);state.log=[{id:'a',type:'task',date:day,cat:4,text:'阅读',minutes:60},{id:'b',type:'focus',date:day,cat:4,minutes:60}];state.behaviors=[];state.journeys=[];state.lifeNotes=[{id:'n',day,title:'周末',note:'值得珍藏的时光',tags:[],cat:null}];state.periodReviews=[];lifeTreasureSet({type:'personal',id:'n',parent:''},true)");
 const before=a.json('state'),portrait=a.json('monthlyLifePortraitData(start)'),yearly=a.json('yearlyLifePortraitData(year)');
 assert.equal(portrait.recordDays,1);assert.equal(portrait.treasured.length,1);assert.equal(yearly.months[Number(a.run('day.slice(5,7)'))-1].treasures,1);assert.equal(yearly.months[Number(a.run('day.slice(5,7)'))-1].minutes,undefined);
 a.run('monthlyLifePortrait(start)');let h=a.run("el('modal').innerHTML");assert.ok(h.indexOf('珍藏的瞬间')<h.indexOf('心灵印记'));assert.doesNotMatch(h,/monthly-life-elements|生活的底色|主要投入/);
 a.run('yearlyLifePortrait(year)');h=a.run("el('modal').innerHTML");assert.match(h,/1 个珍藏/);assert.doesNotMatch(h,/year-life-elements|这一年的底色|主要投入/);
 a.run("periodReview('month','minutes','effort')");h=a.run("el('modal').innerHTML");assert.match(h,/七境投入|element-donut/);assert.equal(a.run("reviewData('month').current.totalMinutes"),120);
 assert.deepEqual(a.json('state'),before);
});

test('daily review distinguishes confirmed initial, neutral and missing energy and returns via the common trace stack',()=>{
 const a=app(),anchor=new Date(2026,11,15,12); // Keep the three sample days in the same month, including on the first day of a real month.
 a.context.Date=class extends Date{constructor(...args){super(...(args.length?args:[+anchor]))}static now(){return +anchor}};a.run("var now=date(),d=i=>addPlanDays(now,-i);state.behaviors=[];state.log=[{id:'neutral',type:'energy_event',date:d(2),text:'散步',energy:0},{id:'t1',type:'task',date:d(1),text:'阅读',cat:4,minutes:20}];state.rhythm.days=Object.fromEntries([0,1,2,3].map(i=>[d(i),{initial:30,cap:50,adjust:0,...(i===3?{}:{checkedAt:+new Date(d(i)+'T08:00:00')})}]))");
 const before=a.json('state');
 assert.equal(a.run("reviewDailyEnergyLabel(reflectEnergyDay(d(1)))"),'起始 30 EP · 剩余未记录');
 assert.equal(a.run("reviewDailyEnergyLabel(reflectEnergyDay(d(2)))"),'起始 30 EP · 剩余 30 EP');
 assert.equal(a.run("reviewDailyEnergyLabel(reflectEnergyDay(d(3)))"),'起始未确认 · 剩余未记录');
 a.run("periodReview('month','xp','effort')");let h=a.run("el('modal').innerHTML");let m=h.match(/recordTraceInvoke\((\d+)\)"><strong>每日趋势与逐日记录/);assert.ok(m);assert.equal(a.run('recordTraceInvoke('+m[1]+')'),true);h=a.run("el('modal').innerHTML");assert.match(h,/剩余未记录/);assert.match(h,/剩余 30 EP/);assert.match(h,/onclick="closeModal\(\)">返回投入/);
 a.run('closeModal()');h=a.run("el('modal').innerHTML");assert.match(h,/<option value="month" selected>本月/);assert.match(h,/periodReview\(this.value,[^"]*xp[^"]*effort[^"]*\)/);
 assert.deepEqual(a.json('state'),before);
});
test('behavior weekly cards distinguish unrecorded from explicit zero',()=>{
 const a=app();a.run("var b={...bdefault(),id:'missing',name:'阅读',created:date(),rules:[brule({from:bweek(),metric:'minutes',direction:'increase',target:60})]};state.behaviors=[b]");
 let h=a.run('behaviorCard(b)');assert.match(h,/— \/ 60 分钟/);assert.match(h,/<small>本周<\/small> —/);
 a.run("b.entries=[{id:'zero',day:date(),count:1,minutes:0,quantity:0,energy:0}]");h=a.run('behaviorCard(b)');assert.match(h,/0 \/ 60 分钟/);assert.match(h,/<small>本周<\/small> 0 分钟/);
});
test('long energy periods retain bounds and valid samples while limiting chart and ledger rendering',()=>{
 const a=app();a.run("var now=date(),d=i=>addPlanDays(now,-i);state.behaviors=[];state.rhythm.days={};state.log=[];for(let i=1;i<=500;i++){state.rhythm.days[d(i)]={initial:30,cap:50,adjust:0,checkedAt:+new Date(d(i)+'T08:00:00')};state.log.push({id:'l'+i,type:'energy_event',date:d(i),text:'散步',energy:i%2?0:-2})}energyAtlas('alltime','all','average','subjective')");
 const before=a.json('state');a.run("energyTabOpen('rhythm')");let h=a.run("el('modal').innerHTML");assert.match(h,/按月汇总能量节律/);assert.match(h,/查看更多记录/);assert.doesNotMatch(h,/近30天逐日能量/);assert.equal(a.run('energyNavState.mode'),'alltime');
 const g=a.json("rhythmDisplayGroups(patternRhythm(30,now,atlasPeriod('alltime',now)))");assert.ok(g.rows.length<25);assert.equal(g.rows.reduce((n,x)=>n+x.initialCount,0),500);assert.equal(g.rows.reduce((n,x)=>n+x.endCount,0),500);
 assert.equal((h.match(/class="reflect-day"/g)||[]).length,60);
 a.run("rhythmPatternReport(30,null,'alltime',120)");h=a.run("el('modal').innerHTML");assert.equal((h.match(/class="reflect-day"/g)||[]).length,120);assert.match(h,/data-trace-detail="rhythm-ledger" open/);
 assert.deepEqual(a.json('state'),before);
});

test('report-specific analysis skips retired dimensions without changing retained results',()=>{
 const a=app();a.run("var now=date(),d=addPlanDays(now,-1),at=h=>+new Date(d+'T'+h+':00');state.log=[{id:'f',type:'focus',date:d,cat:4,text:'阅读',minutes:30,plannedMinutes:20,sessionStartedAt:at('09:00'),sessionEndedAt:at('09:30'),focusMood:'心流'},{id:'e',type:'energy_event',date:d,text:'散步',energy:0,time:at('10:00')}];state.rhythm.days={[d]:{initial:30,cap:50,adjust:0}};state.behaviors=[]");
 const before=a.json('state'),full=a.json("patternFocus(30,{},now)"),time=a.json("patternFocus(30,{},now,'time')"),duration=a.json("patternFocus(30,{},now,'duration')"),mood=a.json("patternFocus(30,{},now,'context')");
 assert.deepEqual(time.slots,full.slots);assert.deepEqual(duration.buckets,full.buckets);assert.deepEqual(mood.moods,full.moods);
 for(const r of [time,duration,mood]){assert.deepEqual(r.objects,[]);assert.deepEqual(r.bands,[]);assert.deepEqual(r.plans,[]);assert.equal(r.contextCount,0)}
 assert.deepEqual(time.buckets,[]);assert.deepEqual(mood.slots,[]);assert.deepEqual(mood.buckets,[]);
 const fullEnergy=a.json("patternActivityAnalysis(reviewEnergySamples(d,d))"),light=a.json("patternActivityAnalysis(reviewEnergySamples(d,d),[],false)");assert.deepEqual(light.slots,fullEnergy.slots);assert.deepEqual(light.stats,fullEnergy.stats);assert.deepEqual(light.bands,[]);
 const fullRhythm=a.json("patternRhythm(7,now)"),shortRhythm=a.json("patternRhythm(7,now,null,false)");assert.deepEqual(shortRhythm.rows,fullRhythm.rows);assert.deepEqual(shortRhythm.weeks,fullRhythm.weeks);assert.deepEqual(shortRhythm.cross,[]);
 assert.deepEqual(a.json('state'),before);
});
test('neutral behavior evidence is indexed once and deduplicated consistently across daily and activity reports',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),b={...bdefault(),id:'b',name:'散步',created:d,entries:[{id:'a',day:d,count:1,minutes:10,energy:0},{id:'z',day:d,count:1,minutes:10,energy:0,logId:'logz'}]};state.behaviors=[b];state.log=[{id:'logz',type:'behavior_activity',date:d,text:'实际活动 · 散步',behaviorId:'b',behaviorEntryId:'z',energy:0}];state.rhythm.days={[d]:{initial:30,cap:50,adjust:0}}");
 const before=a.json('state');assert.equal(a.run('reflectManualNeutralLogs(d,d).length'),1);assert.equal(a.run('reviewEnergySamples(d,d).length'),2);assert.equal(a.run('reflectEnergyDay(d).neutral'),2);assert.equal(a.run("patternRhythm(7).rows.find(x=>x.day===d).neutral"),2);assert.deepEqual(a.json('state'),before);
});

test('uniform energy feedback is compact, mixed feedback keeps distribution and all records remain accessible',()=>{
 const a=app();a.run("var d=date();state.behaviors=[];state.log=[];for(const [name,values] of [['午饭',[2,2,3]],['通勤',[-1,-2,-1]],['休息',[0,0]],['阅读',[2,0,-1,3]]])for(const [i,energy] of values.entries())state.log.push({id:name+i,type:'energy_event',date:d,text:name,energy});energyAtlas('30days','all','average','subjective')");
 const before=a.json('state'),h=a.run("el('modal').innerHTML"),main=h.split('<details class="journal-card atlas-more"')[0];
 assert.equal((main.match(/class="atlas-insight atlas-uniform"/g)||[]).length,3);assert.equal((main.match(/class="review-share-track"/g)||[]).length,1);
 for(const label of ['3 次记录 · 全部恢复','3 次记录 · 全部消耗','2 次记录 · 全部持平 · 样本不足','恢复 50% · 2 次','持平 25% · 1 次','消耗 25% · 1 次'])assert.ok(main.includes(label),label);
 const hit=main.match(/class="atlas-insight atlas-uniform"><button class="atlas-reading-row" type="button" onclick="recordTraceInvoke\((\d+)\)"/);assert.ok(hit);assert.equal(a.run('recordTraceInvoke('+hit[1]+')'),true);assert.match(a.run("el('modal').innerHTML"),/最近记录/);a.run('closeModal()');assert.match(a.run("el('modal').innerHTML"),/atlas-uniform/);
 assert.deepEqual(a.json('state'),before);
});
test('journal root defaults to current week, selected period persists between tabs and review entry retains its period',()=>{
 const a=app();a.run("state.log=[];state.journeys=[];state.behaviors=[];state.rhythm.days={};state.lifeNotes=[{id:'a',day:date(),title:'本周',note:'阅读',tags:[]},{id:'b',day:addPlanDays(bweek(),-1),title:'之前',note:'旅行',tags:[]}];lifeJournal()");
 let h=a.run("el('modal').innerHTML");assert.match(h,/<option value="week" selected>本周/);assert.match(h,/imprint-cloud/);assert.match(h,/1 篇/);
 a.run("imprintReport('week','notes')");assert.equal(a.run('lifeJournalPeriod'),'week');assert.equal(a.run('lifeFiltered().length'),1);
 a.run("imprintReport('year','compare')");h=a.run("el('modal').innerHTML");assert.match(h,/<option value="year" selected>今年/);
 a.run("imprintReport('year','notes')");assert.equal(a.run('lifeJournalPeriod'),'year');
 a.run("imprintOpen('lastmonth','review','xp')");h=a.run("el('modal').innerHTML");assert.match(h,/<option value="lastmonth" selected>上月/);a.run('imprintBack()');h=a.run("el('modal').innerHTML");assert.match(h,/<option value="lastmonth" selected>上月/);
 a.run('lifeJournal()');assert.match(a.run("el('modal').innerHTML"),/<option value="week" selected>本周/);
});

test('task focus continuation suggests only remaining same-day planned minutes, without completing the task',()=>{
 const a=app();a.run("var day=date(),old=addPlanDays(day,-1);state.tasks=[{id:'vocab',...quickTaskDraft('背单词',15),planDay:day,planInbox:false,done:''}];state.log=[{id:'old',type:'focus',taskId:'vocab',date:old,minutes:20},{id:'f',type:'focus',taskId:'vocab',date:day,minutes:10}];state.timer.duration=25;state.timer.remaining=1500;state.timer.end=null;state.timer.sessionStartedAt=null;state.timer.task='';state.timer.journeyId=''");
 assert.deepEqual(a.json('taskFocusRemaining(state.tasks[0])'),{planned:15,recorded:10,remaining:5});
 const before=a.json('state.log');let h=a.run('agendaFocusShortcut(state.tasks[0])');assert.match(h,/继续专注/);assert.match(h,/专注 10\/15 分钟/);
 assert.equal(a.run("taskFocusEntry('vocab')"),true);assert.deepEqual(a.json('[state.timer.duration,state.timer.remaining,state.timer.end,state.tasks[0].done]'),[5,300,null,'']);assert.deepEqual(a.json('state.log'),before);
 a.run('setDuration(12)');assert.equal(a.run('state.timer.duration'),12);
 a.run("state.log.push({id:'next',type:'focus',taskId:'vocab',date:day,minutes:5})");assert.equal(a.run('taskFocusRemaining(state.tasks[0]).remaining'),0);assert.equal(a.run("taskFocusEntry('vocab')"),true);assert.equal(a.run('state.timer.duration'),12);
 a.run("state.tasks[0].minutes=null");assert.equal(a.run('taskFocusRemaining(state.tasks[0]).remaining'),null);assert.equal(a.run("taskFocusEntry('vocab')"),true);assert.equal(a.run('state.timer.duration'),12);
 a.run("state.tasks[0].minutes=15;state.log=[]");assert.equal(a.run('taskFocusRemaining(state.tasks[0]).recorded'),0);assert.equal(a.run("taskFocusEntry('vocab')"),true);assert.equal(a.run('state.timer.duration'),15);
});

test('completion guards running and paused associated focus without altering timer or ledger',()=>{
 const a=app();a.run("state.tasks=[{id:'guard',...quickTaskDraft('备课',30),done:''},{id:'other',...quickTaskDraft('阅读',20),done:''}];state.timer.task='guard';state.timer.duration=30;state.timer.remaining=1200;state.timer.end=Date.now()+1200000;state.timer.sessionStartedAt=Date.now()-600000");
 const before=a.json('[state.timer,state.log,state.coins,state.xp,state.completions]');
 a.run("taskCompletionForm('guard')");assert.match(a.run("el('modal').innerHTML"),/专注尚未结束/);
 assert.equal(a.run("complete('guard',{minutes:30,energy:-2})"),false);
 assert.deepEqual(a.json('[state.timer,state.log,state.coins,state.xp,state.completions]'),before);
 a.run("closeModal();taskCompletionForm('other')");assert.doesNotMatch(a.run("el('modal').innerHTML"),/专注尚未结束/);
 assert.deepEqual(a.json('state.timer'),before[0]);
 a.run("focusPause();taskCompletionForm('guard')");assert.match(a.run("el('modal').innerHTML"),/专注尚未结束/);assert.equal(a.run("complete('guard',{minutes:30,energy:-2})"),false);
 assert.equal(a.run("focusEndForTask('guard')"),true);assert.match(a.run("el('modal').innerHTML"),/结束本轮专注/);
 assert.equal(a.run("finishFocusEarly('done')"),true);a.run("taskCompletionForm('guard')");assert.match(a.run("el('modal').innerHTML"),/完成任务/);
 assert.equal(a.run("state.tasks[0].done"),'');
});
test('overdue associated focus opens existing overtime correction instead of completing task',()=>{
 const a=app();a.run("state.tasks=[{id:'guard',...quickTaskDraft('备课',15),done:''}];state.timer.task='guard';state.timer.duration=15;state.timer.remaining=-300;state.timer.end=null;state.timer.sessionStartedAt=Date.now()-1200000;state.timer.sessionPausedAt=Date.now()");
 assert.equal(a.run("taskFocusCompletionReminder('guard')"),true);
 assert.equal(a.run("focusEndForTask('guard')"),true);
 assert.match(a.run("el('modal').innerHTML"),/忘记结束计时/);
 assert.equal(a.run('state.tasks[0].done'),'');
});

test('task groups transfer original plan to first child, preserve reminders and exclude parent from schedule and settlement',()=>{
 const a=app();a.run("state.tasks=[{id:'parent',...quickTaskDraft('寒假讲义',60),planDay:date(),planTime:'09:00',planInbox:false,done:'',reminderKey:'imported'}];state.log=[]");
 const before=a.json('[state.coins,state.xp,state.completions,state.log]');
 assert.equal(a.run("taskGroupAdd('parent','课程框架')"),true);
 assert.equal(a.run("taskGroupAdd('parent','课程讲义')"),true);
 assert.equal(a.run("state.tasks[0].reminderKey"),'imported');assert.equal(a.run("plannedForDay(state.tasks[0])"),false);assert.equal(a.run("taskToday(state.tasks[0])"),false);
 assert.deepEqual(a.json("taskGroupChildren(state.tasks[0]).map(t=>[t.name,t.planTime,t.minutes,t.planInbox])"),[['课程框架','09:00',60,false],['课程讲义','',null,true]]);
 assert.equal(a.run("valid(state)"),true);assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log]'),before);
 assert.equal(a.run("taskGroupClose('parent')"),false);assert.equal(a.run("taskGroupAdd(taskGroupChildren(state.tasks[0])[0].id,'nested')"),false);
 assert.equal(a.run("taskGroupMove('parent',state.tasks[2].id,-1)"),true);assert.equal(a.run("taskGroupChildren(state.tasks[0])[0].name"),'课程讲义');
 assert.match(a.run("todayPendingSummary()"),/项目 1/);
 const restored=app(a.json('state'));assert.equal(restored.run("taskGroupChildren(state.tasks[0]).length"),2);assert.equal(restored.run("valid(state)"),true);
});
test('parent totals reuse activity deduplication and closing does not write ledger or rewards',()=>{
 const a=app();a.run("state.tasks=[{id:'parent',...quickTaskDraft('寒假讲义',60),planInbox:true,done:'',subtaskIds:['childa','childb']},{id:'childa',...quickTaskDraft('课程框架',60),done:date()},{id:'childb',...quickTaskDraft('讲义',30),done:''}];var d=date(),prior=addPlanDays(d,-1);state.log=[{id:'old',type:'focus',taskId:'parent',date:prior,minutes:10,text:'准备',coins:0,xp:0},{id:'fa',type:'focus',taskId:'childa',date:d,minutes:40,text:'框架',coins:0,xp:0},{id:'ta',type:'task',taskId:'childa',date:d,minutes:60,text:'框架',coins:0,xp:0},{id:'fb',type:'focus',taskId:'childb',date:d,minutes:30,text:'讲义',coins:0,xp:0}]");
 assert.deepEqual(a.json('taskGroupProgress(state.tasks[0])'),{completed:1,total:2,minutes:100});
 a.run("state.tasks[2].done=date()");const before=a.json('[state.coins,state.xp,state.completions,state.log]');
 assert.equal(a.run("taskGroupClose('parent')"),true);assert.equal(a.run('done(state.tasks[0])'),true);
 assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log]'),before);assert.equal(a.run("taskGroupClose('parent')"),false);
 assert.equal(a.run("taskGroupReopen('parent')"),true);assert.equal(a.run('done(state.tasks[0])'),false);
});

test('new and existing task editors expose the same optional subtask entry',()=>{
 const a=app();a.run("state.tasks=[{id:'oldtask',...quickTaskDraft('旧任务',30),planInbox:true,done:''},{id:'imported',...quickTaskDraft('提醒事项',null),planInbox:true,done:'',reminderKey:'existing'}]");
 a.run("quickTaskForm()");assert.match(a.run("el('modal').innerHTML"),/task-subtask-entry/);
 a.run("taskForm('oldtask')");assert.match(a.run("el('modal').innerHTML"),/name="subtaskDraft"/);
 a.run("taskForm('imported')");assert.match(a.run("el('modal').innerHTML"),/name="subtaskDraft"/);
 assert.deepEqual(a.json("taskGroupDraftNames({elements:{subtaskDraft:{value:'第一项\\n\\n 第二项 '}}},'once')"),['第一项','第二项']);
 assert.equal(a.run("taskGroupDraftNames({elements:{subtaskDraft:{value:'第一项'}}},'daily')"),null);
});
test('batch subtask creation preserves existing imported task and focus logs',()=>{
 const a=app();a.run("state.tasks=[{id:'oldtask',...quickTaskDraft('旧提醒事项',30),planInbox:false,planDay:date(),planTime:'09:00',done:'',reminderKey:'existing'}];state.log=[{id:'oldfocus',type:'focus',taskId:'oldtask',date:date(),minutes:10,text:'旧任务',coins:0,xp:0}]");
 const before=a.json('[state.log,state.coins,state.xp,state.completions]');
 assert.equal(a.run("taskGroupAppend(state.tasks[0],['第一项','第二项'])"),true);
 assert.equal(a.run("state.tasks[0].reminderKey"),'existing');
 assert.deepEqual(a.json("taskGroupChildren(state.tasks[0]).map(t=>[t.name,t.planTime,t.minutes])"),[['第一项','09:00',30],['第二项','',null]]);
 assert.deepEqual(a.json('[state.log,state.coins,state.xp,state.completions]'),before);
 assert.deepEqual(a.json('taskGroupProgress(state.tasks[0])'),{completed:0,total:2,minutes:10});
 assert.equal(a.run('valid(state)'),true);
});

test('range selection supports optional deadline, same day, cross month, and deadline-only',()=>{
 const a=app();
 assert.deepEqual(a.json("planRangePick({start:'',end:'',selected:false},'2026-12-16')"),{start:'2026-12-16',end:'',selected:true});
 assert.deepEqual(a.json("planRangePick({start:'2026-12-16',end:'',selected:true},'2026-12-19')"),{start:'2026-12-16',end:'2026-12-19',selected:true});
 assert.equal(a.run("planRangeDays('2026-12-30','2027-01-02')"),3);
 assert.equal(a.run("planRangeDays('2026-12-16','2026-12-16')"),0);
 assert.deepEqual(a.json("planRangePick({start:'',end:'',selected:false,only:true},'2026-12-19')"),{start:'',end:'2026-12-19',selected:true,only:true});
 a.run("var rangeForm={elements:{repeat:{value:'once'},planPlacement:{value:'dated',dataset:{}},planDay:{value:'2026-12-16'},deadline:{value:'2026-12-19'},planTime:{value:'09:00'},minutes:{value:'30'}}};applyPlanRange(rangeForm,{start:'2026-12-17',end:'',selected:true})");
 assert.equal(a.run("readPlanning(rangeForm,'once').deadline"),'');assert.equal(a.run("readPlanning(rangeForm,'once').planTime"),'09:00');assert.equal(a.run("readTaskMinutes(rangeForm)"),30);
 a.run("applyPlanRange(rangeForm,{start:'',end:'2026-12-19',selected:true,only:true})");assert.equal(a.run("readPlanning(rangeForm,'once').planInbox"),true);assert.equal(a.run("readPlanning(rangeForm,'once').deadline"),'2026-12-19');assert.equal(a.run("readPlanning(rangeForm,'once').planTime"),'');
});
test('compact task form places subtasks before attributes and preserves reward and tag markup',()=>{
 const a=app();a.run("state.tasks=[{id:'entry',...quickTaskDraft('任务',30),planInbox:true,done:''}];taskForm('entry')");let h=a.run("el('modal').innerHTML");assert.ok(h.indexOf('task-subtask-entry')>=0&&h.indexOf('task-subtask-entry')<h.indexOf('task-attribute-grid'));assert.match(h,/task-editor-reward/);assert.match(h,/task-tag-body/);
});

test('legacy flexible tasks with an overdue deadline keep their status and show an explicit deadline',()=>{const a=app();assert.equal(a.run("planRangeLabel('',addPlanDays(date(),-1),'flex')"),a.run("planDateShort(date())+' · 截止 '+planDateShort(addPlanDays(date(),-1))"));assert.equal(a.run("planRangeDays(date(),addPlanDays(date(),-1))"),-1)});

test('new tasks default to smart duration without overwriting manual or existing values',()=>{
 const a=app();a.run("quickTaskForm()");assert.match(a.run("el('modal').innerHTML"),/value="smart" selected/);
 assert.match(a.run("durationFields({minutes:null},'edit')"),/value="unknown" selected/);
 assert.match(a.run("durationFields({minutes:47},'edit')"),/value="current" selected>47 分钟/);
 a.run("var smartForm={id:'quicktask',elements:{name:{value:'阅读'},minutes:{value:'',dataset:{durationAuto:'1'}}}};autoTaskDuration(smartForm)");
 assert.ok(Number(a.run("smartForm.elements.minutes.value"))>0);
 a.run("smartForm.elements.minutes.dataset.durationAuto='0';smartForm.elements.minutes.value='17';smartForm.elements.name.value='运动';autoTaskDuration(smartForm)");assert.equal(a.run("smartForm.elements.minutes.value"),'17');
 a.run("smartForm.elements.minutes.value='';autoTaskDuration(smartForm)");assert.equal(a.run("smartForm.elements.minutes.value"),'');
});

test('subtask entry shares task name heading and is collapsed by default',()=>{
 const a=app();a.run("quickTaskForm()");const h=a.run("el('modal').innerHTML");
 assert.match(h,/class="task-name-heading"[^]*?class="task-subtask-trigger"[^]*?aria-expanded="false"/);
 assert.match(h,/id="quick-subtask-draft" hidden/);
 assert.doesNotMatch(h,/class="task-subtask-draft-row"/);
 assert.match(a.run("taskGroupDraftRow('第一项')"),/enterkeyhint="next"[^]*?onkeydown="subtaskDraftKey\(this,event\)"/);
});
test('subtask Enter moves to next row, appends at end, does not submit or interrupt IME',()=>{
 const a=app();
 a.run("var prevented=0,focused=0,added=0;var sf={elements:{subtaskDraft:{value:''}},querySelectorAll:()=>[{value:'第一项'}],querySelector:()=>null};var si={value:'第一项',form:sf,parentElement:{nextElementSibling:{querySelector:()=>({focus:()=>focused++})}}};var ev={key:'Enter',preventDefault:()=>prevented++};subtaskDraftKey(si,ev)");
 assert.equal(a.run('prevented'),1);assert.equal(a.run('focused'),1);assert.equal(a.run('sf.elements.subtaskDraft.value'),'第一项');
 a.run("si.parentElement.nextElementSibling=null;sf.querySelector=()=>({children:[],insertAdjacentHTML:()=>added++,lastElementChild:{querySelector:()=>({focus:()=>focused++})}});subtaskDraftKey(si,ev)");
 assert.equal(a.run('added'),1);assert.equal(a.run('focused'),2);
 a.run("subtaskDraftKey(si,{...ev,isComposing:true});subtaskDraftKey(si,{...ev,keyCode:229});si.value='';subtaskDraftKey(si,ev)");
 assert.equal(a.run('prevented'),3);assert.equal(a.run('added'),1);
});

test('inbox displays overdue then unscheduled, hides empty groups and excludes future tasks',()=>{
 const a=app();a.run("state.tasks=[{id:'wait',...quickTaskDraft('未安排甲',20),done:'',planInbox:true,deadline:date()},{id:'late',...quickTaskDraft('过期乙',30),done:'',planDay:addPlanDays(date(),-1),planTime:'09:00',planInbox:false},{id:'later',...quickTaskDraft('未来丙',40),done:'',planDay:addPlanDays(date(),1),planInbox:false},{id:'today',...quickTaskDraft('今天丁',30),done:'',planDay:date(),planInbox:false},{id:'legacy',...quickTaskDraft('旧灵活',30),done:'',planInbox:false},{id:'done',...quickTaskDraft('已完成',30),done:date(),planInbox:true}]");
 assert.deepEqual(a.json("Object.fromEntries(Object.entries(inboxTaskGroups()).map(([k,v])=>[k,v.map(t=>t.id)]))"),{waiting:['wait'],overdue:['late']});
 let h=a.run('homeInbox()');assert.ok(h.indexOf('待改期')<h.indexOf('待安排'));assert.match(h,/原计划/);assert.match(h,/未安排甲/);assert.match(h,/过期乙/);assert.doesNotMatch(h,/未来丙|今天丁|旧灵活|已完成|待办池|management-future/);
 a.run("setTaskScope('future')");assert.deepEqual(a.json("visibleTasks().map(t=>t.id)"),['later']);assert.match(a.run('tasksView()'),/未来丙/);
 a.run("setTaskScope('all')");assert.ok(a.json("visibleTasks().map(t=>t.id)").includes('later'));
 a.run("state.tasks=state.tasks.filter(t=>t.id!=='late')");h=a.run('homeInbox()');assert.doesNotMatch(h,/待改期/);assert.match(h,/待安排/);
 a.run("state.tasks=state.tasks.filter(t=>t.id!=='wait')");assert.match(a.run('homeInbox()'),/暂无待安排或待改期任务/);assert.doesNotMatch(a.run('homeInbox()'),/management-inbox-group/);
});

test('cumulative journeys use optional advisory deadline and actual cumulative series',()=>{
 const a=app();a.run("var d=date(),n=jord(d),p={...journeyDefault('阅读'),goalType:'cumulative',unit:'小时',total:100,baseline:5,start:jfrom(n-35),target:'',records:[{id:'r1',day:jfrom(n-31),minutes:60},{id:'r2',day:d,minutes:120}]};state.journeys=[p];state.log=[]");
 assert.equal(a.run('jforecast(p).done'),8);assert.equal(a.run('jforecast(p).minutes'),180);assert.equal(a.run('journeyCumulativeSeries(p)[0].hours'),1);assert.equal(a.run('journeyCumulativeSeries(p).at(-1).hours'),3);assert.equal(a.run('jforecast(p).finish'),'');
 assert.match(a.run('journeyView()'),/积累轨迹/);assert.doesNotMatch(a.run('journeyView()'),/下一次投入|每周 .*计划节奏/);
 a.run("p.target=jfrom(n-1)");assert.equal(a.run('journeyCanRecord(p)'),true);assert.equal(a.run('gardenState(p).missed'),0);assert.match(a.run('journeyView()'),/已超过截止日期/);
});
test('habit garden harvests at 21 met days, persists harvests and keeps new cycle active',()=>{
 const a=app();a.run("var d=date(),n=jord(d),p={...journeyDefault('习惯'),id:'habitnew',goalType:'ongoing',goalPeriod:'day',goalMinutes:30,goalSince:jfrom(n-65),start:jfrom(n-65),gardenSince:jfrom(n-65),total:0,unit:'分钟',records:Array.from({length:21},(_,i)=>({id:'r'+i,day:jfrom(n-i),minutes:30,quantity:0}))};state.journeys=[p];state.log=[];save()");
 assert.equal(a.run('gardenHabitStats(p).harvested'),1);assert.equal(a.run('gardenHabitStats(p).units'),0);assert.equal(a.run('gardenComplete(p)'),false);assert.equal(a.run('journeyCanRecord(p)'),true);assert.match(a.run('journeyView()'),/已培育 1 株/);
 a.run("p.records.push({id:'extra',day:jfrom(n-32),minutes:30,quantity:0});save()");assert.equal(a.run('gardenHabitStats(p).units'),1);
 a.run("p.records=[];save()");assert.equal(a.run('gardenHabitStats(p).harvested'),1);assert.equal(a.run('gardenHabitStats(p).units'),0);
 const b=app(a.json('state'));assert.equal(b.run('gardenHabitStats(state.journeys[0]).harvested'),1);
});
test('habit garden uses three met weeks and retains prior plants on goal changes',()=>{
 const a=app();a.run("var d=date(),n=jord(d),mon=n-(new Date(n*JDAY).getUTCDay()+6)%7,p={...journeyDefault('运动'),id:'habitweek',goalType:'ongoing',goalPeriod:'week',goalMinutes:300,goalSince:jfrom(mon-28),start:jfrom(mon-28),gardenSince:jfrom(mon-28),total:0,unit:'分钟',records:Array.from({length:3},(_,i)=>({id:'w'+i,day:jfrom(mon-i*7),minutes:300,quantity:0}))};state.journeys=[p];state.log=[];save()");
 assert.equal(a.run('gardenHabitStats(p).harvested'),1);a.run("gardenHabitRebase(p);p.goalPeriod='day';p.goalMinutes=30;p.goalSince=d;save()");assert.equal(a.run('gardenHabitStats(p).harvested'),1);assert.equal(a.run('gardenHabitStats(p).units'),0);
});

test('all journey goal modes use activity-neutral action labels',()=>{
 const a=app();a.run("var d=date();state.log=[];state.journeys=[{...journeyDefault('运动'),id:'sport',goalType:'ongoing',goalPeriod:'week',goalMinutes:150,goalSince:d,total:0},{...journeyDefault('阅读'),id:'read',goalType:'cumulative',unit:'小时',total:100},{...journeyDefault('创作'),id:'create',total:20}];");
 const h=a.run('journeyView()');assert.equal((h.match(/>开始专注<\/button>/g)||[]).length,3);assert.doesNotMatch(h,/开始本次学习|学习记录与笔记|下一次学习/);
 a.run("journeyRecordForm('sport')");assert.match(a.run("el('modal').innerHTML"),/投入日期/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/学习日期|学习时长/);
 a.run("journeyHistory('sport')");assert.match(a.run("el('modal').innerHTML"),/投入记录/);
});

test('recurring task shows saved journey in task editor, timeline and management, and records each occurrence',()=>{
 const a=app();a.run("var d=date(),p={...journeyDefault('每周运动'),id:'sport',goalType:'ongoing',goalPeriod:'week',goalMinutes:150,goalSince:addPlanDays(d,-7),start:addPlanDays(d,-7),total:0},t={...quickTaskDraft('锻炼',30),id:'exercise',repeat:'daily',done:'',linkedJourneyId:'sport'};state.log=[];state.journeys=[p];state.tasks=[t]");
 assert.match(a.run('agendaTaskContent(t,{flex:true})'),/agenda-journey-link[^]*?每周运动/);
 assert.match(a.run('managementTaskRow(t)'),/agenda-journey-link[^]*?每周运动/);
 a.run("taskForm('exercise')");assert.match(a.run("el('modal').innerHTML"),/data-energy-link-summary[^>]*>每周运动/);
 assert.equal(a.run("taskLinkDraft({elements:{linkedJourneyId:{value:'sport'}}},t).linkedJourneyId"),'sport');
 assert.equal(a.run("complete('exercise',{minutes:30,energy:-2})"),true);assert.equal(a.run('state.log[0].linkedJourneyId'),'sport');assert.equal(a.run('journeyPeriodStats(p).totalMinutes'),30);
 a.run("state.log[0].date=addPlanDays(d,-1);t.done=addPlanDays(d,-1)");
 assert.equal(a.run("complete('exercise',{minutes:45,energy:-2})"),true);assert.equal(a.run('journeyPeriodStats(p).totalMinutes'),75);assert.equal(a.run('t.linkedJourneyId'),'sport');
 a.run("var old=state.log[0];t.linkedJourneyId='';");assert.match(a.run('historyTaskContent(old)'),/每周运动/);assert.doesNotMatch(a.run('taskJourneyMeta(t)'),/agenda-journey-link/);
});

test('two-day interval task is visible as a journey association before completion and contributes actual minutes on each occurrence',()=>{
 const a=app();a.run("var d=date(),p={...journeyDefault('每周中等强度运动'),id:'sport',goalType:'ongoing',goalPeriod:'week',goalMinutes:150,goalSince:addPlanDays(d,-10),start:addPlanDays(d,-10),total:0},t={...quickTaskDraft('运动 30 分钟',30,'interval'),id:'exercise',repeat:'interval',intervalDays:2,intervalStart:addPlanDays(d,-8),done:'',linkedJourneyId:'sport'};state.log=[];state.journeys=[p];state.tasks=[t]");
 assert.equal(a.run('journeyRecords(p).length'),0);assert.match(a.run('journeyWeekMarkup(p)'),/本周暂无记录 · 关联 1 项任务/);
 a.run("journeyHistory('sport')");assert.match(a.run("el('modal').innerHTML"),/关联任务 · 1 项/);assert.match(a.run("el('modal').innerHTML"),/运动 30 分钟/);assert.match(a.run("el('modal').innerHTML"),/每隔 2 天/);
 assert.equal(a.run('scheduledToday(t,addPlanDays(d,-1))'),false);assert.equal(a.run('scheduledToday(t,addPlanDays(d,-2))'),true);
 assert.equal(a.run("complete('exercise',{minutes:25,energy:-2})"),true);
 a.run("state.log[0].date=addPlanDays(d,-2);t.done=addPlanDays(d,-2)");
 assert.equal(a.run("complete('exercise',{minutes:35,energy:-2})"),true);
 assert.equal(a.run('journeyRecords(p).length'),2);assert.equal(a.run('journeyPeriodStats(p).totalMinutes'),60);
 assert.equal(a.run("journeyRecords(p).every(r=>r.sourceType==='task')"),true);
 a.run("t.linkedJourneyId=''");assert.equal(a.run('journeyLinkedTasks(p).length'),0);assert.equal(a.run('journeyPeriodStats(p).totalMinutes'),60);
});

test('seed exercise task inherits edited journey despite an old empty completion draft, including after reload',()=>{
 const a=app();a.run("var d=date(),t=state.tasks.find(x=>x.name==='运动 30 分钟'),p={...journeyDefault('每周中等强度运动'),id:'sport',goalType:'ongoing',goalPeriod:'week',goalMinutes:150,start:addPlanDays(d,-10),goalSince:addPlanDays(d,-10),total:0};state.journeys=[p];state.log=[];Object.assign(t,{repeat:'interval',intervalDays:2,intervalStart:addPlanDays(d,-8),done:'',completionDraft:{minutes:30,note:'keep',linkedJourneyId:''}});Object.assign(t,taskLinkDraft({elements:{linkedJourneyId:{value:'sport'}},dataset:{journeyTouched:'1'}},t));save()");
 assert.equal(a.run("t.completionDraft.note"),'keep');
 const b=app(a.json('state'));b.run("var t=state.tasks.find(x=>x.name==='运动 30 分钟'),p=state.journeys[0];taskCompletionForm(t.id)");
 assert.match(b.run("el('modal').innerHTML"),/<option value="sport" selected/);
 assert.equal(b.run("taskCompletionJourneySelection({dataset:{},elements:{linkedJourneyId:{value:''}}},t,date())"),'sport');
 assert.equal(b.run("taskCompletionJourneySelection({dataset:{journeyTouched:'1'},elements:{linkedJourneyId:{value:''}}},t,date())"),'');
 assert.equal(b.run("complete(t.id,{minutes:30,energy:-2,linkedJourneyId:taskCompletionJourneySelection({dataset:{},elements:{linkedJourneyId:{value:''}}},t,date())})"),true);
 assert.equal(b.run("journeyPeriodStats(p).totalMinutes"),30);
 assert.equal(b.run("state.log[0].linkedJourneyId"),'sport');
});
test('legacy empty draft does not hide a preset; explicit same-occurrence unlink remains intentional',()=>{
 const a=app();a.run("var d=date(),p={...journeyDefault('运动'),id:'sport',goalType:'ongoing',start:d,total:0},t={...quickTaskDraft('运动',30),id:'exercise',linkedJourneyId:'sport',completionDraft:{linkedJourneyId:''}};state.journeys=[p];state.tasks=[t]");
 assert.equal(a.run("journeyCompletionLinkDefault(t)"),'sport');
 a.run("t.completionDraft.journeyTemplateId='sport'");assert.equal(a.run("journeyCompletionLinkDefault(t)"),'');
 a.run("Object.assign(t,taskLinkDraft({dataset:{journeyTouched:'1'},elements:{linkedJourneyId:{value:'sport'}}},t))");
 assert.equal(a.run("journeyCompletionLinkDefault(t)"),'sport');
});

test('compact journey namecards hide empty records and healthy labels while retaining record and linked task shortcuts',()=>{
 const a=app();a.run("var d=date(),p={...journeyDefault('运动'),id:'sport',goalType:'ongoing',goalPeriod:'week',goalMinutes:150,goalSince:d,start:d,total:0};state.journeys=[p];state.tasks=[];state.log=[]");
 let summary=a.run('journeyProjectSummary(p,journeyPeriodStats(p),0)');assert.doesNotMatch(summary,/本周暂无记录|状态稳定|journey-compact-record/);
 a.run("state.tasks=[{...quickTaskDraft('运动',30),id:'sporttask',linkedJourneyId:'sport'}]");summary=a.run('journeyProjectSummary(p,journeyPeriodStats(p),0)');assert.match(summary,/查看关联/);
 a.run("state.log=[{id:'sportrecord',date:d,type:'task',minutes:30,linkedJourneyId:'sport',linkedJourneyMode:'minute'}]");summary=a.run('journeyProjectSummary(p,journeyPeriodStats(p),20)');assert.match(summary,/查看记录/);assert.match(summary,/本周 30 \/ 150 分钟/);assert.doesNotMatch(summary,/有记录 1 天|状态稳定/);
 assert.match(a.run('journeyView()'),/journey-fold-body"><div class="journey-week-line"/);
});

test('journey type tabs filter cards without changing aggregate counts, history, or other fold preferences',()=>{
 const a=app();
 a.run("var d=date();state.journeys=[{...journeyDefault('完成任务'),id:'completeone',total:8,baseline:2},{...journeyDefault('累计阅读'),id:'accumone',goalType:'cumulative',unit:'小时',total:100},{...journeyDefault('持续运动'),id:'ongoingone',goalType:'ongoing',goalPeriod:'week',goalMinutes:150,total:0}];state.log=[];journeyFoldPreferences().set('completeone',true);journeyFoldPreferences().set('accumone',false);journeyFoldPreferences().set('ongoingone',false)");
 const before=a.json('state');
 let html=a.run('journeyView()');assert.match(html,/aria-label="旅程类型筛选"/);assert.match(html,/aria-pressed="true" onclick="journeySetTypeFilter\('all'\)">全部/);assert.match(html,/3 个进行中/);
 for(const [type,id] of [['complete','completeone'],['cumulative','accumone'],['ongoing','ongoingone']]){
  a.run("journeySetTypeFilter("+JSON.stringify(type)+")");html=a.run('journeyView()');
  assert.match(html,new RegExp('data-journey-fold="'+id+'"'));assert.equal((html.match(/data-journey-fold="/g)||[]).length,1);
  assert.match(html,/3 个进行中/);assert.match(html,/data-journey-fold-all/);
 }
 a.run("var cards=[{open:false,dataset:{journeyFold:'ongoingone',foldOpen:'false'}}],btn={textContent:'',closest:()=>root},root={querySelector:()=>btn,querySelectorAll:()=>cards};journeyFoldAll(btn)");
 assert.equal(a.run("journeyFoldPreferences().get('ongoingone')"),true);assert.equal(a.run("journeyFoldPreferences().get('completeone')"),true);assert.equal(a.run("journeyFoldPreferences().get('accumone')"),false);
 a.run("journeySetTypeFilter('all')");html=a.run('journeyView()');assert.equal((html.match(/data-journey-fold="/g)||[]).length,3);assert.deepEqual(a.json('state'),before);
 a.run("state.journeys=state.journeys.filter(p=>p.id!=='accumone');journeySetTypeFilter('cumulative')");html=a.run('journeyView()');assert.match(html,/暂无累计型旅程/);assert.doesNotMatch(html,/data-journey-fold-all|data-journey-fold="/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.journey-fold-all:after\{[^}]*box-shadow:none/);assert.match(css,/\.journey-type-tabs>button\[aria-pressed=true\]/);
});

test('behavior direction tabs reuse journey styling and filter both observation entry points',()=>{
 const a=app();
 a.run("state.behaviors=[{...bdefault(),id:'observation',name:'观察记录',rules:[brule({from:bweek(),direction:'observe'})]},{...bdefault(),id:'increase',name:'增加行为',rules:[brule({from:bweek(),direction:'increase'})]},{...bdefault(),id:'decrease',name:'减少行为',rules:[brule({from:bweek(),direction:'reduce'}),brule({from:bnext(date()),direction:'increase'})]},{...bdefault(),id:'archived',name:'归档历史',archived:true}];behaviorExpandedId='increase'");
 const before=a.json('state'),ids=html=>[...html.matchAll(/data-behavior-id="([^"]+)"/g)].map(m=>m[1]);
 let html=a.run('behaviorView()');assert.match(html,/class="journey-type-tabs behavior-type-tabs"/);assert.match(html,/aria-label="行为类型筛选"/);
 assert.match(html,/aria-pressed="true" onclick="behaviorSetTypeFilter\('all'\)">全部/);
 assert.deepEqual(ids(html),['observation','increase','decrease']);assert.match(html,/已归档行为 · 1/);
 assert.deepEqual(a.json('behaviorTypeFilters'),[['all','全部'],['observe','仅观察'],['increase','希望增加'],['reduce','希望减少']]);
 for(const [type,id] of [['observe','observation'],['increase','increase'],['reduce','decrease']]){
  a.run("behaviorSetTypeFilter('"+type+"')");html=a.run('behaviorView()');assert.deepEqual(ids(html),[id]);assert.match(html,/已归档行为 · 1/);
  const embedded=a.run('behaviorCompactList(true)');assert.deepEqual(ids(embedded),[id]);assert.match(embedded,/行为类型筛选/);assert.equal((embedded.match(/行为类型筛选/g)||[]).length,1);
 }
 a.run("behaviorSetTypeFilter('unknown')");assert.equal(a.run('behaviorTypeFilter'),'reduce');
 a.run("behaviorSetTypeFilter('all')");html=a.run('behaviorView()');assert.deepEqual(ids(html),['observation','increase','decrease']);assert.match(html,/data-behavior-id="increase"[^]*?aria-expanded="true"/);assert.deepEqual(a.json('state'),before);
 a.run("state.behaviors=state.behaviors.filter(x=>x.id!=='decrease');behaviorSetTypeFilter('reduce')");html=a.run('behaviorView()');assert.deepEqual(ids(html),[]);assert.match(html,/暂无希望减少的行为/);assert.match(html,/已归档行为 · 1/);assert.match(a.run('rhythmBehaviorSummary()'),/暂无希望减少的行为/);
});

test('behavior filters follow actual rhythm and profile navigation, quick entry, archive and restore',()=>{
 const a=app();a.run("state.behaviors=[{...bdefault(),id:'water',name:'饮水',rules:[brule({from:bweek(),direction:'increase'})]},{...bdefault(),id:'phone',name:'使用手机',rules:[brule({from:bweek(),direction:'reduce'})]},{...bdefault(),id:'note',name:'一般观察',rules:[brule({from:bweek(),direction:'observe'})]}];switchPage('rhythm');rhythmSelectTab('behavior');behaviorSetTypeFilter('increase')");
 const ids=html=>[...html.matchAll(/data-behavior-id="([^"]+)"/g)].map(m=>m[1]),main=()=>a.run("el('main').innerHTML");
 assert.match(main(),/id="rhythm-panel-behavior"[^>]*>[^]*?behavior-type-tabs/);assert.deepEqual(ids(main()),['water']);assert.match(main(),/aria-pressed="true" onclick="behaviorSetTypeFilter\('increase'\)"/);
 a.run("behaviorQuick('water')");assert.deepEqual(ids(main()),['water']);assert.equal(a.run("behaviorById('water').entries.length"),1);
 a.run("switchPage('profile');openBehaviorFrom('profile')");assert.equal(a.run('page'),'behavior');assert.deepEqual(ids(main()),['water']);assert.match(main(),/返回角色/);
 a.run("behaviorSetTypeFilter('reduce')");assert.deepEqual(ids(main()),['phone']);
 const history=a.json("behaviorById('water').entries");a.run("behaviorToggleArchive('phone')");assert.deepEqual(ids(main()),[]);assert.match(main(),/暂无希望减少的行为/);assert.match(main(),/已归档行为 · 1/);
 a.run("switchPage(behaviorReturnPage);switchPage('rhythm');rhythmSelectTab('behavior');render()");assert.deepEqual(ids(main()),[]);assert.match(main(),/已归档行为 · 1/);assert.match(main(),/aria-pressed="true" onclick="behaviorSetTypeFilter\('reduce'\)"/);
 a.run("behaviorArchive()");assert.match(a.run("el('modal').innerHTML"),/使用手机/);a.run("behaviorToggleArchive('phone')");assert.deepEqual(ids(main()),['phone']);assert.doesNotMatch(main(),/已归档行为 · 1/);
 a.run("behaviorSetTypeFilter('all')");assert.deepEqual(ids(main()),['water','phone','note']);assert.deepEqual(a.json("behaviorById('water').entries"),history);
 a.run("switchPage('profile');openBehaviorFrom('profile')");assert.deepEqual(ids(main()),['water','phone','note']);assert.equal((main().match(/行为类型筛选/g)||[]).length,1);
});

test('primary page heading cleanup keeps only relevant balances and preserves tools and centered calendar',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.doesNotMatch(css,/<header><div><small>LIFE QUEST/);
 for(const [view,title] of [['tasksView','今日旅程'],['focusView','专注工坊'],['journeyView','我的旅程'],['rhythmView','身心节律'],['shopView','心愿商店'],['bagView','我的仓库'],['profileView','成长档案']]){
  const html=a.run(view+'()');assert.match(html,/class="page-heading /);assert.match(html,new RegExp('<h1>'+title+'</h1>'));assert.equal(html.includes('id="wallet"'),['shopView','bagView'].includes(view));assert.equal(html.includes('id="focus-tomato-wallet"'),view==='focusView');assert.equal(html.includes('id="drive-indicator"'),view==='tasksView');
 }
 const home=a.run('tasksView()');assert.match(home,/home-journey-switch-row[\s\S]*?role="switch"/);assert.ok(home.indexOf('home-journey-switch-row')>home.indexOf('class="planning-date"'));assert.ok(home.includes(a.run('dateStrip()')));
 assert.match(a.run('focusView()'),/focusArchive\(\)/);a.run('homeSources()');const importMenu=a.run("el('modal').innerHTML");assert.doesNotMatch(importMenu,/driveView\(\)|云同步|Google Drive|▦|☷/);assert.match(importMenu,/>日历导入 <span>/);assert.match(importMenu,/>苹果提醒事项 <span>/);assert.equal((importMenu.match(/<button onclick="closeModal\(\);/g)||[]).length,2);assert.match(a.run('homeCloudMarkup()'),/onclick="driveView\(\)"/);assert.match(a.run("profileView('settings')"),/driveView\(\)/);
});

test('week swipe preserves rolling date navigation without treating vertical scroll as a swipe',()=>{
 const a=app(),before=a.json('state'),day=a.run('date()');
 a.run("planningWeekDown({pointerId:1,clientX:160,clientY:100,button:0});planningWeekUp({pointerId:1,clientX:60,clientY:105})");assert.equal(a.run('previewDay()'),a.run('addPlanDays(date(),7)'));
 a.run("planningWeekSelect(date())");assert.equal(a.run('previewDay()'),a.run('addPlanDays(date(),7)'));
 a.run("planningWeekDown({pointerId:2,clientX:60,clientY:100});planningWeekUp({pointerId:2,clientX:110,clientY:200})");assert.equal(a.run('previewDay()'),a.run('addPlanDays(date(),7)'));
 a.run("planningWeekDown({pointerId:3,clientX:60,clientY:100});planningWeekUp({pointerId:3,clientX:160,clientY:105})");assert.equal(a.run('previewDay()'),day);
 assert.deepEqual(a.json('state'),before);
});
test('reward classification row keeps add action only in shop and preserves product grid',()=>{
 const a=app();let html=a.run('rewardView()');assert.match(html,/reward-page-tabs"><div class="reward-header-tabs"[\s\S]*?aria-label="新建商品"[\s\S]*?class="two shopgrid"/);assert.doesNotMatch(html,/我的商品/);
 a.run("chooseRewardTab('bag')");html=a.run('rewardView()');assert.doesNotMatch(html,/aria-label="新建商品"/);assert.match(html,/可用物品/);
});

test('home cloud and toolbox use centered inline SVG icons and sync updates preserve the cloud SVG',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8'),cloud=a.run('homeCloudMarkup()'),tools=a.run('homeToolsButton()');
 for(const html of [cloud,tools]){assert.match(html,/<svg viewBox="0 0 24 24"/);assert.match(html,/stroke-width="1.7"/)}
 assert.doesNotMatch(css,/#drive-indicator\.home-cloud-button:before/);
 assert.match(css,/\.home-page-heading \.page-heading-actions>button>svg\{display:block;width:24px;height:24px;flex:0 0 24px/);
 assert.match(css,/#drive-indicator\.home-cloud-button,\.home-page-heading \.home-tools\{display:flex;align-items:center;justify-content:center;width:44px;height:44px/);
 a.run("var node=el('drive-indicator'),statusLabel={textContent:''};node.innerHTML=homeCloudMarkup();node.querySelector=()=>statusLabel;driveAutoIndicator()");
 assert.match(a.run("node.innerHTML"),/<svg/);assert.equal(a.run('statusLabel.textContent'),a.run('driveIndicatorText()'));
});

test('home primary controls and character review settings gain space without changing behavior',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8'),before=a.json('state'),home=a.run('tasksView()');
 assert.match(css,/\.planning-date \.planning-date-chip-text\{font-size:16px/);
 assert.match(css,/\.planning-date \.journey-switch-track\{width:124px;height:32px;--journey-thumb-width:18px;--journey-label-width:70px;--journey-gap:6px;--journey-travel:76px;--journey-inset:calc\(\(100% - var\(--journey-thumb-width\) - var\(--journey-label-width\) - var\(--journey-gap\)\)\/2\)\}/);
 assert.match(css,/\.planning-date \.planning-week button\{min-height:54px/);
 assert.match(css,/\.home-energy-compact summary\{min-height:54px/);
 assert.match(css,/\.home-timeline-shortcuts \.pending-shortcut\{min-height:54px/);
 assert.match(css,/\.home-page-heading \.page-heading-actions\{gap:0;align-items:center\}/);
 assert.match(home,/planningMonthToggle\(\)/);assert.match(home,/role="switch"/);
 assert.match(a.run('todayPendingSummary()'),/class="pending-title">任务板/);
 assert.doesNotMatch(a.run('compactHomeEnergy([],0,0)'),/energyEventForm\(\)/);assert.match(a.run('compactHomeEnergy([],0,0)'),/home-energy-caret/);
 for(const tab of ['review','settings'])assert.match(a.run("profileView('"+tab+"')"),new RegExp('data-profile-tab="'+tab+'"'));
 assert.match(css,/\.profile-tab-panel\[data-profile-tab=review\],\.profile-tab-panel\[data-profile-tab=settings\]\{padding-top:5px\}/);
 assert.match(a.run("profileView('review')"),/periodReview\(\)/);assert.match(a.run("profileView('settings')"),/driveView\(\)/);
 assert.deepEqual(a.json('state'),before);
});

test('application update is the final settings section with all other sections unchanged',()=>{
 const a=app(),html=a.run("profileView('settings')");
 const labels=['奖励设置','记录管理','外观设置','云端同步','数据管理','应用更新'];
 let prev=-1;for(const label of labels){const i=html.indexOf('>'+label+'</');assert.ok(i>prev,label+' order');prev=i}
 assert.match(html,/onclick="checkForUpdate\(\)"/);assert.ok(html.includes('当前版本 V'+a.run('APP_VERSION')));
});

test('home timeline and rhythm use larger scoped typography without changing navigation or state',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8'),before=a.json('state'),home=a.run('timelineHome()');
 assert.match(css,/\.home-timeline-toolbar h2\{font-size:19px\}/);
 assert.match(css,/\.home-timeline-toolbar\.agenda-today-heading \.agenda-now-jump,\.home-timeline-toolbar \.home-task-management\.ghost\{font-size:14px/);
 assert.match(css,/\.home-main-timeline \.agenda-timed-row \.agenda-title strong\{font-size:17px\}/);
 assert.match(css,/\.rhythm-tabs>button\{font-size:16px\}/);
 assert.match(css,/\.rhythm-panel \.rhythm-entry,\.rhythm-panel \.rhythm-behavior-name strong\{font-size:15px\}/);
 assert.match(home,/<h2>时间线<\/h2>/);assert.match(home,/jumpToNow\(\)/);assert.match(home,/任务管理/);
 const rhythm=a.run('rhythmView()');for(const id of ['season','behavior','energy'])assert.ok(rhythm.includes('id="rhythm-panel-'+id+'"'));
 assert.deepEqual(a.json('state'),before);
});

test('restore history retains three distinct recent snapshots across manual and automatic restores and migrates the old backup',()=>{
 const a=app();a.context.localStorage.removeItem=k=>a.storage.delete(k);
 a.run("var legacy=JSON.stringify({...state,coins:99});localStorage.setItem(KEY+'-drive-recovery',legacy);var restoreTo=(coins,source)=>driveApplyRestore({...JSON.parse(JSON.stringify(state)),coins},'a'.repeat(32),source)");
 assert.equal(a.run('driveRecoveryHistory()[0].raw'),a.run('legacy'));
 a.run("restoreTo(10,'manual')");assert.deepEqual(a.json("driveRecoveryHistory().map(e=>[JSON.parse(e.raw).coins,e.source])"),[[0,'manual'],[99,'legacy']]);assert.equal(a.storage.has('lifequest-v1-drive-recovery'),false);
 a.run("restoreTo(20,'auto')");assert.deepEqual(a.json("driveRecoveryHistory().map(e=>JSON.parse(e.raw).coins)"),[10,0,99]);
 a.run("restoreTo(30,'manual')");assert.deepEqual(a.json("driveRecoveryHistory().map(e=>JSON.parse(e.raw).coins)"),[20,10,0]);
 const html=a.run('driveRecoveryMarkup()');assert.match(html,/本机恢复备份/);assert.match(html,/3 份/);assert.equal((html.match(/onclick="driveExportRecovery\(/g)||[]).length,3);
 const before=a.run('JSON.stringify(state)'),history=a.storage.get('lifequest-v1-drive-recovery-history');
 a.context.localStorage.setItem=(k,v)=>{if(k.endsWith('-drive-recovery-history'))throw Error('quota');a.storage.set(k,v)};
 assert.throws(()=>a.run("restoreTo(40,'auto')"));assert.equal(a.run('JSON.stringify(state)'),before);assert.equal(a.storage.get('lifequest-v1-drive-recovery-history'),history);
});
test('restore backup staging is verified before pruning, failed pruning keeps four, and failed primary write does not prune',()=>{
 const a=app();a.context.localStorage.removeItem=k=>a.storage.delete(k);
 a.run("var restoreTo=(coins)=>driveApplyRestore({...JSON.parse(JSON.stringify(state)),coins},'b'.repeat(32));restoreTo(1);restoreTo(2);restoreTo(3)");
 const key='lifequest-v1-drive-recovery-history',before=a.storage.get(key);let writes=[];
 a.context.localStorage.setItem=(k,v)=>{if(k===key){writes.push(JSON.parse(v).length);if(JSON.parse(v).length===3)throw Error('prune failed')}a.storage.set(k,v)};
 a.run('restoreTo(4)');assert.deepEqual(writes,[4,3]);assert.deepEqual(a.json("driveRecoveryHistory().map(e=>JSON.parse(e.raw).coins)"),[3,2,1,0]);
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('primary quota');a.storage.set(k,v)};
 assert.throws(()=>a.run('restoreTo(5)'));assert.equal(a.run('state.coins'),4);assert.deepEqual(a.json("driveRecoveryHistory().map(e=>JSON.parse(e.raw).coins)"),[4,3,2,1,0]);
});
test('corrupt recovery directory fails closed rather than silently replacing backups',()=>{
 const a=app();const key='lifequest-v1-drive-recovery-history';a.storage.set(key,'invalid-json');const before=a.run('JSON.stringify(state)');
 assert.throws(()=>a.run("driveApplyRestore({...JSON.parse(JSON.stringify(state)),coins:123},'a'.repeat(32))"));
 assert.equal(a.storage.get(key),'invalid-json');assert.equal(a.run('JSON.stringify(state)'),before);assert.match(a.run('driveRecoveryMarkup()'),/导出原始备份目录/);
});

test('auto download pauses when the recovery history cannot be written and leaves both the old backup and live state unchanged',async()=>{
 const a=app();a.context.localStorage.removeItem=k=>a.storage.delete(k);
 a.run("var r1='1'.repeat(32),r2='2'.repeat(32),file=(rev,parents)=>({id:rev,appProperties:{rev,p:parents.join(',')}}),cloud=[file(r1,[]),file(r2,[r1])],original=JSON.parse(JSON.stringify(state)),remote={...original,coins:77};driveSetBase(r1);driveSession.token='test-token';driveSession.expires=Date.now()+60000;driveList=async()=>{driveSession.files=cloud;driveSession.checked=true;return driveGraph(cloud)};driveRead=async f=>f.rev===r1?original:remote;save();driveAutoRemember(r1,state);driveStoreRecovery(JSON.stringify({...original,coins:42}))");
 const key='lifequest-v1-drive-recovery-history',backup=a.storage.get(key),live=a.storage.get('lifequest-v1');
 a.context.localStorage.setItem=(k,v)=>{if(k===key)throw Error('quota');a.storage.set(k,v)};
 await a.run('driveAutoSync(true)');
 assert.equal(a.run('driveAutoBlocked'),true);assert.equal(a.run('driveAutoStatus'),'待处理');assert.equal(a.run('state.coins'),0);assert.equal(a.run('driveBase()'),'1'.repeat(32));assert.equal(a.storage.get(key),backup);assert.equal(a.storage.get('lifequest-v1'),live);
});
test('recovery history write verification must succeed before a legacy backup can be removed',()=>{
 const a=app(),key='lifequest-v1-drive-recovery-history',legacy='lifequest-v1-drive-recovery';a.context.localStorage.removeItem=k=>a.storage.delete(k);
 const raw=a.run('JSON.stringify(state)');a.storage.set(legacy,raw);
 a.context.localStorage.setItem=(k,v)=>{if(k!==key)a.storage.set(k,v)};
 assert.equal(a.run('driveStoreRecovery(JSON.stringify({...state,coins:5}))'),false);assert.equal(a.storage.get(legacy),raw);assert.equal(a.storage.has(key),false);
});

test('immersive focus is reversible without changing timer or draft and resets for a new session',()=>{
 const a=app();
 assert.equal(a.run('focusImmersive()'),false);
 a.run("state.timer.end=Date.now()+600000;state.timer.sessionStartedAt=Date.now()-1000;state.timer.noteDraft='保留灵感'");
 assert.equal(a.run('focusImmersive()'),true);
 assert.match(a.run('focusView()'),/class="focus-studio is-immersive"/);
 assert.match(a.run('focusView()'),/focus-start-quiet/);
 const timer=a.json('state.timer');
 a.run('toggleFocusImmersion()');
 assert.equal(a.run('focusImmersive()'),false);
 assert.match(a.run('focusView()'),/>沉浸<\/button>/);
 assert.deepEqual(a.json('state.timer'),timer);
 a.run('toggleFocusImmersion()');
 assert.equal(a.run('focusImmersive()'),true);
 assert.deepEqual(a.json('state.timer'),timer);
 a.run('toggleFocusImmersion();state.timer.sessionStartedAt+=1');
 assert.equal(a.run('focusImmersive()'),true);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/body\.focus-immersive-screen \.nav\{display:none\}/);
 assert.match(a.run('focusView()'),/保留灵感/);
});

test('natural focus year rings grow with elapsed time and add exactly one overtime ring',()=>{
 const a=app();
 for(const m of [1,15,25,45,60,180]){
  assert.deepEqual(a.json('focusRingProgress({duration:'+m+'},'+m*60+')'),{main:0,extra:0});
  assert.deepEqual(a.json('focusRingProgress({duration:'+m+'},'+m*30+')'),{main:.5,extra:0});
  assert.deepEqual(a.json('focusRingProgress({duration:'+m+'},0)'),{main:1,extra:0});
  assert.deepEqual(a.json('focusRingProgress({duration:'+m+'},-'+m*30+')'),{main:1,extra:.5});
  assert.deepEqual(a.json('focusRingProgress({duration:'+m+'},-'+m*120+')'),{main:1,extra:1});
 }
 const ring=a.run('focusRingMarkup({duration:15,remaining:450,end:null})');
 const paths=[...ring.matchAll(/<path id="(focus-ring-track|arc)" d="([^"]+)"/g)];
 assert.equal(paths.length,2);assert.notEqual(paths[0][2],paths[1][2]);assert.match(paths[0][2],/ Z$/);assert.doesNotMatch(paths[1][2],/ Z$/);
 assert.doesNotMatch(ring,/stroke-dasharray|pathLength=/);
 assert.match(ring,/id="arc"[^>]*visibility="visible"/);assert.match(ring,/id="focus-overtime-ring"[^>]*visibility="hidden"/);
 const done=a.run('focusRingMarkup({duration:15,remaining:0,end:null})');
 assert.match(done,/id="arc" d="[^"]+ Z"[^>]*visibility="visible"/);
 assert.match(done,/id="focus-ring-track"[^>]*visibility="hidden"/);
 const extra=a.run('focusRingMarkup({duration:15,remaining:-300,end:null})');
 assert.match(extra,/id="focus-overtime-ring"[^>]*visibility="visible"/);assert.doesNotMatch(extra,/id="focus-overtime-ring" d="[^"]+ Z"/);
 assert.match(a.run('focusRingMarkup({duration:15,remaining:-900,end:null})'),/id="focus-overtime-ring" d="[^"]+ Z"[^>]*visibility="visible"/);
 assert.equal((extra.match(/id="focus-overtime-ring"/g)||[]).length,1);
});
test('focus ring progress is exactly one contiguous prefix by measured distance and never closes early',()=>{
 const a=app(),points=d=>Array.from(d.matchAll(/[ML](-?[0-9.]+) (-?[0-9.]+)/g),m=>[Number(m[1]),Number(m[2])]),len=pts=>pts.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-pts[i][0],p[1]-pts[i][1]),0);
 for(const index of [2,3]){
  const full=a.run('focusRingPaths['+index+']'),all=points(full),total=len(all);
  for(const p of [0,1/10800,.01,.25,.5,.75,.99,1-1/10800,1]){
   const d=a.run('focusRingPartial('+index+','+p+')'),curr=points(d);
   assert.equal((d.match(/M/g)||[]).length,1);assert.equal(d.endsWith(' Z'),p===1);
   assert.deepEqual(curr[0],all[0]);
   for(let i=0;i<curr.length-1;i++)assert.deepEqual(curr[i],all[i]);
   assert.ok(Math.abs(len(curr)/total-p)<.000003,'incorrect progress '+p);
   if(p>0&&p<1)assert.notDeepEqual(curr.at(-1),all[0]);
  }
 }
 const updates={};for(const id of ['arc','focus-ring-track','focus-overtime-ring']){updates[id]={};a.context.document.getElementById(id).setAttribute=(key,value)=>updates[id][key]=value}
 a.run('focusPaintRings({main:.25,extra:0})');assert.equal(updates.arc.d,a.run('focusRingPartial(2,.25)'));assert.equal(updates['focus-overtime-ring'].visibility,'hidden');assert.equal(updates['focus-ring-track'].visibility,'visible');
 a.run('focusPaintRings({main:1,extra:.25})');assert.equal(updates.arc.d,a.run('focusRingPaths[2]'));assert.equal(updates['focus-overtime-ring'].d,a.run('focusRingPartial(3,.25)'));assert.equal(updates['focus-ring-track'].visibility,'hidden');
});
test('focus year rings freeze on pause and retain progress when switching immersion',()=>{
 const a=app();a.run("state.timer.duration=25;state.timer.remaining=900;state.timer.end=null;state.timer.sessionStartedAt=Date.now()-600000;state.timer.noteDraft='年轮'");
 const before=a.json('state.timer'),p=a.json('focusRingProgress()');
 assert.equal(p.main,.4);a.run('toggleFocusImmersion()');assert.deepEqual(a.json('focusRingProgress()'),p);assert.deepEqual(a.json('state.timer'),before);
 a.run('toggleFocusImmersion()');assert.deepEqual(a.json('focusRingProgress()'),p);
 const v=a.run('focusView()');assert.match(v,/id="clock" aria-label="15:00"/);assert.match(v,/class="focus-clock-colon"/);
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.focus-studio\.is-immersive \.ring\{width:min\(380px,100%,90vw\);max-width:none/);
 assert.match(html,/\.focus-clock-colon:before,\.focus-clock-colon:after/);
});

test('paused journey focus appears once with its real session range and only valid investment minutes',()=>{
 const a=app();a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('23:59');state.tasks=[];state.behaviors=[];state.log=[];state.journeys=[{...journeyDefault('英语学习'),id:'learn',goalType:'ongoing',goalMinutes:30,sessionMinutes:30,cat:4,unit:'分钟'}];state.timer.task='';state.timer.journeyId='learn';state.timer.duration=30;state.timer.remaining=900;state.timer.cat=4;state.timer.end=null;state.timer.sessionStartedAt=at('12:00');state.timer.sessionPausedAt=at('12:18');");
 try{
 assert.equal(a.run("finishFocusEarly('interrupt')"),true);
 assert.equal(a.run("state.log.filter(l=>l.type==='focus').length"),1);
 assert.equal(a.run("state.journeys[0].records.length"),1);
 assert.equal(a.run("journeyRecords(state.journeys[0])[0].minutes"),15);
 const before=a.json('state'),data=a.json('agendaDayData(d)');
 assert.equal(data.timed.length,1);assert.equal(data.untimedActivities.length,0);
 assert.equal(data.timed[0].kind,'focus-session');assert.equal(data.timed[0].start,data.timed[0].end);
 assert.equal(data.timed[0].sessionSpan.end-data.timed[0].sessionSpan.start,18*60000);
 const h=a.run('timelineHome()');assert.match(h,/agenda-focus-session-point/);assert.match(h,/--hour-position:50%">12:18/);assert.doesNotMatch(h,/12:00 – 12:18/);assert.match(h,/旅程专注/);assert.match(h,/专注 15 分钟/);
 assert.equal((h.match(/class="agenda-task agenda-done agenda-recorded-activity"/g)||[]).length,1);
 assert.match(a.run('historyTimeline(d)'),/专注 15 分钟/);
 assert.equal(a.run('reflectElements(d,d).totalMinutes'),15);
 assert.equal(a.run("agendaBackfillConflicts(d,{start:at('12:00'),end:at('12:18')}).actual.length"),0);
 assert.equal(a.run("agendaFreeSegments(agendaDayData(d).timed,LifeCalendar.bounds()).filter(x=>x.kind==='gap').reduce((n,x)=>n+x.end-x.start,0)"),a.run('LifeCalendar.bounds().end-LifeCalendar.bounds().start'));
 assert.deepEqual(a.json('state'),before);
 const restored=app(before);assert.equal(restored.run("agendaRecordedActivities(d=state.log.find(l=>l.type==='focus').date,new Set(),state.log.find(l=>l.type==='focus').sessionEndedAt).timed.length"),1);
 }finally{a.run('Date.now=oldNow')}
});
test('all journey goal types start with configured session duration regardless of forecast or previous task',()=>{
 const a=app();a.run("var d=date();state.log=[];state.tasks=[];state.journeys=[{...journeyDefault('完成型'),id:'complete',total:1,baseline:.8,unitMinutes:60,sessionMinutes:30},{...journeyDefault('累积型'),id:'cumulative',goalType:'cumulative',unit:'分钟',unitMinutes:1,total:12,sessionMinutes:30},{...journeyDefault('持续型'),id:'ongoing',goalType:'ongoing',unit:'分钟',goalMinutes:60,sessionMinutes:30}];");
 assert.ok(a.run("jforecast(jproject('complete')).next*jforecast(jproject('complete')).perUnit")<30);
 assert.ok(a.run("jforecast(jproject('cumulative')).next*jforecast(jproject('cumulative')).perUnit")<30);
 for(const id of ['complete','cumulative','ongoing']){
  a.run("state.timer.task='oldTask';state.timer.journeyId='';state.timer.duration=12;state.timer.remaining=720;state.timer.end=null;state.timer.sessionStartedAt=null");
  a.run('journeyStart('+JSON.stringify(id)+')');
  assert.deepEqual(a.json('[state.timer.journeyId,state.timer.task,state.timer.duration,state.timer.remaining]'),[id,'',30,1800]);
 }
});

test('corrected journey focus with pauses retains its timeline session and confirmed minutes',()=>{
 const a=app();a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('23:59');state.tasks=[];state.behaviors=[];state.log=[];state.journeys=[{...journeyDefault('Speakout 3rd Edition'),id:'learn',total:8,sessionMinutes:30,cat:4}];state.timer.task='';state.timer.journeyId='learn';state.timer.duration=12;state.timer.remaining=-1080;state.timer.cat=4;state.timer.end=null;state.timer.sessionStartedAt=at('11:31');state.timer.sessionPausedAt=at('12:04');");
 try{
 assert.equal(a.run('finishFocusConfirmed(15,true)'),true);
 const before=a.json('state'),l=a.json("state.log.find(l=>l.type==='focus')");
 assert.equal(l.minutes,15);assert.equal(l.focusCountedMinutes,30);
 const data=a.json('agendaDayData(d)');assert.equal(data.timed.length,1);assert.equal(data.untimedActivities.length,0);
 assert.equal(data.timed[0].kind,'focus-session');assert.equal(data.timed[0].start,data.timed[0].end);
 assert.equal(data.timed[0].sessionSpan.end-data.timed[0].sessionSpan.start,33*60000);
 const h=a.run('timelineHome()');assert.match(h,/agenda-focus-session-point/);assert.match(h,/--hour-position:50%">12:04/);assert.doesNotMatch(h,/11:31 – 12:04/);assert.match(h,/专注 15 分钟/);assert.match(h,/Speakout 3rd Edition/);
 assert.equal((h.match(/class="agenda-task agenda-done agenda-recorded-activity"/g)||[]).length,1);
 assert.match(a.run('historyTimeline(d)'),/专注 15 分钟/);
 assert.equal(a.run('reflectElements(d,d).totalMinutes'),15);
 assert.equal(a.run("journeyRecords(state.journeys[0])[0].minutes"),15);
 assert.equal(a.run("agendaBackfillConflicts(d,{start:at('11:31'),end:at('12:04')}).actual.length"),0);
 assert.equal(a.run("agendaIndependentFocusPlacement({...state.log.find(l=>l.type==='focus'),sessionStartedAt:null},d)"),null);
 assert.equal(a.run("agendaIndependentFocusPlacement({...state.log.find(l=>l.type==='focus'),source:'manual'},d)"),null);
 assert.equal(a.run("agendaIndependentFocusPlacement({...state.log.find(l=>l.type==='focus'),sessionEndedAt:at('11:32')},d)"),null);
 assert.deepEqual(a.json('state'),before);
 const restored=app(before);assert.equal(restored.run("agendaRecordedActivities(state.log.find(l=>l.type==='focus').date,new Set(),state.log.find(l=>l.type==='focus').sessionEndedAt).timed.length"),1);
 }finally{a.run('Date.now=oldNow')}
});

test('past timeline icons become muted while recorded focus keeps its element tint and energy signs keep meaning',()=>{
 const a=app();a.run("var d=date(),b=LifeCalendar.bounds(),at=h=>+new Date(d+'T'+h+':00'),oldNow=Date.now;Date.now=()=>at('18:00');state.tasks=[];state.journeys=[];state.behaviors=[];state.log=[{id:'f1',type:'focus',date:d,focusTitle:'英语阅读',cat:4,minutes:15,sessionStartedAt:at('12:00'),sessionEndedAt:at('12:20'),coins:0,xp:0},{id:'f2',type:'focus',date:d,focusTitle:'补录',cat:1,minutes:10,source:'manual',coins:0,xp:0}];");
 try{
 const before=a.json('state'),h=a.run('timelineHome()');
 assert.match(h,/agenda-focus-session-point agenda-focus-record" data-element="4"/);
 assert.match(h,/agenda-recorded-untimed agenda-focus-record" data-element="1"/);
 assert.match(h,/focus-sprout-icon/);
 assert.match(a.run("agendaTimelineRows([{start:at('09:00'),end:at('10:00'),cat:0,html:'过去事件'},{start:at('19:00'),end:at('20:00'),cat:3,html:'未来事件'}],b,true,at('18:00'))"),/data-axis-phase="past"/);
 const past=a.run("agendaEnergyMarker({id:'e1',energy:2,time:at('10:00'),text:'休息'},b,null,at('18:00'))");
 assert.match(past,/energy-recover/);assert.match(past,/data-event-past="true"/);assert.match(past,/\+2 EP/);
 const future=a.run("agendaEnergyMarker({id:'e2',energy:-2,time:at('19:00'),text:'通勤'},b,null,at('18:00'))");
 assert.doesNotMatch(future,/data-event-past="true"/);assert.match(future,/energy-drain/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.agenda-focus-record\{--focus-element-tint:var\(--agenda-tint\);--focus-element-accent:var\(--agenda-accent\)\}/);
 assert.match(css,/\.agenda-timed-row\.agenda-focus-record \.agenda-rail\{--agenda-accent:var\(--focus-element-accent\);--agenda-tint:var\(--focus-element-tint\)\}/);
 assert.match(css,/\.agenda-timed-row\.agenda-focus-record \.agenda-rail:before\{background:var\(--focus-element-tint\);background:linear-gradient\(to bottom,var\(--capsule-color-top\) 0%,var\(--capsule-color-upper\) 34%,var\(--capsule-color-lower\) 72%,var\(--capsule-color-bottom\) 100%\);box-shadow:none/);
 assert.match(css,/\.agenda-timed-row\.agenda-focus-record \.agenda-rail \.agenda-independent-node\{border-radius:0;background:transparent;filter:none/);
 assert.match(css,/\.agenda-recorded-untimed\.agenda-focus-record>\.agenda-flex-icon\{background:transparent;filter:none/);
 assert.match(css,/\.agenda-timed-row\[data-axis-phase="past"\]:not\(\.agenda-focus-record\)[^{]*\{color:var\(--muted\);filter:grayscale\(1\)/);
 assert.doesNotMatch(css,/\.agenda-energy-event\[data-event-past="true"\] \.agenda-energy-node\{[^}]*background:/);assert.match(css,/\.agenda-energy-event\.energy-recover\{--event-color:#527a62;--event-tint:#dce8d7\}/);assert.match(css,/\.agenda-energy-event\.energy-drain\{--event-color:#a76a50;--event-tint:#eeddd4\}/);
 assert.deepEqual(a.json('state'),before);
 }finally{a.run('Date.now=oldNow')}
});

test('timeline energy event typography follows the confirmed title, EP and duration hierarchy',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.agenda-energy-summary strong\{font-size:16px;line-height:1\.45;font-weight:550/);
 assert.match(css,/\.agenda-energy-value\{font-size:16px;font-weight:650/);
 assert.match(css,/\.agenda-energy-duration\{font-size:13px;/);
 assert.match(css,/@media\(max-width:350px\)\{\.agenda-energy-summary strong,\.agenda-energy-value\{font-size:15px\}\.agenda-energy-duration\{font-size:12px\}/);
 assert.match(css,/@media\(max-width:340px\)\{\.agenda-energy-summary\.has-duration\{gap:4px;grid-template-columns:minmax\(0,1fr\) auto 14px\}/);
 assert.match(css,/\.home-main-timeline \.agenda-timed-row \.agenda-title strong\{font-size:17px\}/);
});

test('shared typography scale covers timeline labels, fixed-day energy details and primary reading surfaces',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const scale=css.split('/* Shared readable type scale.')[1].split('</style>')[0];
 assert.match(scale,/--type-page:29px;--type-section:20px;--type-card:17px;--type-body:16px;--type-secondary:14px;--type-meta:13px/);
 assert.match(scale,/--type-now:14px;--type-nested:14px;--type-nested-time:12px;--type-energy:16px;--type-energy-duration:13px/);
 assert.match(scale,/\.agenda-hour-tick,\.agenda-energy-time,\.agenda-marker-time,[^{]*\{font-size:var\(--type-meta\)/);
 assert.match(scale,/\.agenda-marker\.now \.agenda-marker-time,\.agenda-current-slot \.agenda-times \.agenda-now-clock\{font-size:var\(--type-now\)/);
 assert.match(scale,/\.agenda-fixed-energy-fold>summary\{font-size:var\(--type-meta\)\}/);
 assert.match(scale,/\.agenda-fixed-energy-chip\{font-size:var\(--type-nested\)\}/);
 assert.match(scale,/\.agenda-fixed-energy-chip time\{font-size:var\(--type-nested-time\)\}/);
 assert.match(scale,/\.agenda-fixed-energy-name\{white-space:normal;overflow-wrap:anywhere/);
 assert.match(scale,/\.shopgrid \.shopcard h3\{font-size:var\(--type-body\)\}/);
 assert.match(scale,/\.journal-note,\.rhythm-journal \.journal-note\{font-size:var\(--type-body\);line-height:1\.6\}/);
 assert.match(scale,/\.journey-fold-copy h3\{font-size:var\(--type-card\)\}/);
 assert.match(scale,/\.garden-shop-card-head strong\{font-size:var\(--type-secondary\)\}/);
 assert.match(scale,/\.profile-tab-panel\[data-profile-tab=settings\] \.profile-fold-label,[^{]*\{font-size:var\(--type-body\)\}/);
 assert.match(scale,/@media\(max-width:350px\)\{:root\{--type-section:18px;--type-card:16px;--type-body:15px;--type-secondary:13px;--type-meta:12px/);
 assert.doesNotMatch(scale,/\.focus-timer-stage \.time|\.garden-detail-art|\.nav button|--agenda-time-width:/);
});

test('daily journey start and end labels use shared readable sizes on home and history',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8'),a=app();
 assert.match(css,/\.agenda-marker\.journey-wake \.agenda-marker-label,\.agenda-marker\.journey-sleep \.agenda-marker-label\{font-size:calc\(var\(--type-meta\) - 1px\);line-height:1\.4\}/);
 assert.match(css,/\.agenda-marker \.journey-marker-edit \.agenda-boundary-range\{font-size:var\(--type-meta\)\}/);
 assert.match(css,/\.planning-date \.journey-switch-label\{font-size:14px;width:var\(--journey-label-width\);font-weight:500\}/);
 assert.match(css,/\.planning-date \.journey-switch-thumb\{top:3px;font-size:15px;width:var\(--journey-thumb-width\);left:var\(--journey-inset\)\}/);
 assert.match(css,/\.planning-date \.journey-header-button\{flex-basis:132px;width:132px;min-width:132px;min-height:48px;height:48px;justify-content:flex-end\}/);
 assert.match(css,/@media\(max-width:350px\)\{\.planning-date \.journey-switch-track\{--journey-label-width:65px;--journey-travel:71px\}\.planning-date \.journey-switch-label\{font-size:13px\}\}/);
 assert.match(css,/\.journey-status-options button\{font-size:var\(--type-body\)\}/);
 const before=a.json('state');
 for(const kind of ['wake','sleep']){
  const h=a.run("journeyTimelineMarker('"+kind+"','07:30',date())");
  assert.match(h,/agenda-marker-label journey-marker-edit/);assert.match(h,/agenda-boundary-range">07:30/);
 }
 assert.deepEqual(a.json('state'),before);
});

test('compact flexible tasks keep title and duration close without shrinking schedule and completion targets',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const block=css.split('/* Compact task rows: title and duration')[1].split('</style>')[0];
 assert.match(block,/\.agenda-flex-row\.compact-flexible \.agenda-title\{padding:3px 0;justify-content:center;gap:0\}/);
 assert.match(block,/\.agenda-title strong\{font-size:16px;font-weight:600;line-height:1\.3;letter-spacing:0\}/);
 assert.match(block,/\.agenda-meta\{font-size:13px;line-height:1\.3;margin-top:0;column-gap:5px;row-gap:2px\}/);
 assert.match(block,/\.agenda-focus-shortcut\{min-height:24px;padding:0 4px;line-height:1\.2\}/);
 assert.match(css,/\.compact-flexible \.agenda-check,\.compact-flexible \.agenda-schedule\{width:44px;height:44px;min-height:44px\}/);
 assert.doesNotMatch(block,/\.agenda-timed-row/);
});

test('fresh task focus reads its own planned minutes and daily overrides, not the previous 45-minute timer',()=>{
 const a=app();a.run("var d=date();state.log=[];state.tasks=[{id:'vocab',...quickTaskDraft('背单词',15),planDay:d,planInbox:false,done:''},{id:'read',...quickTaskDraft('阅读',5),planDay:d,planInbox:false,done:''},{id:'speech',...quickTaskDraft('感谢致辞',30),planDay:d,planInbox:false,done:''},{id:'repeat',...quickTaskDraft('重复任务',30,'daily'),occurrenceMinutes:{[d]:12},done:''},{id:'long',...quickTaskDraft('长任务',240),planDay:d,planInbox:false,done:''},{id:'unknown',...quickTaskDraft('未预设',null),planDay:d,planInbox:false,done:''}];state.timer.duration=45;state.timer.remaining=2700;state.timer.end=null;state.timer.sessionStartedAt=null;state.timer.task='';state.timer.journeyId=''");
 const before=a.json('[state.tasks,state.log]');
 for(const [id,minutes] of [['vocab',15],['read',5],['speech',30],['repeat',12],['long',180]]){
  a.run('setDuration(45)');
  assert.equal(a.run('taskFocusEntry('+JSON.stringify(id)+')'),true);
  assert.deepEqual(a.json('[state.timer.task,state.timer.duration,state.timer.remaining,state.timer.end]'),[id,minutes,minutes*60,null]);
 }
 a.run('setDuration(45)');assert.equal(a.run("taskFocusEntry('unknown')"),true);assert.equal(a.run('state.timer.duration'),45);
 assert.deepEqual(a.json('[state.tasks,state.log]'),before);
});
test('task management and inbox share readable compact task type and spacing',()=>{
 const a=app(),css=fs.readFileSync(require.resolve('../index.html'),'utf8'),block=css.split('/* Management and inbox use the same task hierarchy')[1].split('</style>')[0];
 assert.match(block,/\.management-task-list \.agenda-flex-row\.compact-flexible \.agenda-title strong,[^{]*\{font-size:16px;font-weight:600;line-height:1\.3;letter-spacing:0\}/);
 assert.match(block,/\.management-task-list \.agenda-flex-row\.compact-flexible \.agenda-meta,[^{]*\{font-size:13px;line-height:1\.3;margin-top:0\}/);
 assert.match(block,/\.task-group-detail \.agenda-meta\{font-size:13px;line-height:1\.3;margin-top:0\}/);
 a.run("state.tasks=[{id:'read',...quickTaskDraft('阅读',5),planInbox:true,done:''}]");
 for(const expr of ["managementTaskRow(state.tasks[0],{inbox:true})","homeInbox()"]){
  const html=a.run(expr);assert.match(html,/management-task-row/);assert.match(html,/阅读/);assert.match(html,/5 分钟/);assert.match(html,/agenda-schedule/);assert.match(html,/agenda-check/);
 }
});


test('focus note fields use iOS-safe input font sizes without disabling user zoom',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.focus-record-form textarea\{[^}]*font-size:16px!important/);
 assert.match(html,/\.focus-note-fold textarea\{[^}]*font-size:16px/);
 const viewport=html.match(/<meta name="viewport" content="([^"]+)"/);
 assert.ok(viewport);assert.doesNotMatch(viewport[1],/user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*1(?:\.0+)?(?:,|$)/i);
});

test('parent and child task typography preserves hierarchy and avoids iOS input zoom',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 const block=html.split('/* Management and inbox use the same task hierarchy')[1].split('</style>')[0];
 assert.match(block,/\.task-group-heading \.task-group-name-line strong\{font-size:16px;font-weight:600;/);
 assert.match(html,/\.agenda-flex-row\.compact-flexible \.agenda-title strong\{font-size:16px;font-weight:600;/);
 assert.match(html,/\.task-subtask-draft-row input\{[^}]*font-size:16px\}/);
 const viewport=html.match(/<meta name="viewport" content="([^"]+)"/);
 assert.ok(viewport);
 assert.doesNotMatch(viewport[1],/user-scalable\s*=\s*(?:no|0)|maximum-scale\s*=\s*1(?:\.0+)?(?:,|$)/i);
});


test('focus archive and settings share readable type and icon sizing at all widths',()=>{
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8').split('</style>')[0];
 assert.match(css,/\.focus-subject \.focus-history-link,\.focus-subject \.focus-settings-link\{[^}]*font-size:var\(--type-secondary\);font-weight:600;[^}]*min-height:44px/);
 assert.match(css,/\.focus-subject \.focus-history-link svg,\.focus-subject \.focus-settings-link svg\{width:16px;height:16px;flex:none\}/);
 assert.doesNotMatch(css,/\.focus-subject \.focus-history-link\{[^}]*font-size:/);
});


test('normal focus confirmation preserves paused timer and form after primary write failure, then settles once',()=>{
 const a=app();a.run("state.log=[];state.timer.duration=25;state.timer.remaining=0;state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-1500000;state.timer.task='';state.timer.journeyId='';state.timer.noteDraft='本次心得';save();focusEndForm()");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modalBefore=a.run("el('modal').innerHTML");
 let vibrations=0;a.context.navigator.vibrate=()=>{vibrations++};
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 const submit="el('focusgoalend').onsubmit({preventDefault(){},target:{elements:{}}})";
 a.run(submit);
 assert.deepEqual(a.json('state'),before);
 assert.equal(a.storage.get('lifequest-v1'),raw);
 assert.equal(a.run("el('modal').innerHTML"),modalBefore);
 assert.match(a.run("el('toast').innerHTML"),/尚未保存/);
 assert.doesNotMatch(a.run("el('toast').innerHTML"),/专注完成/);
 assert.equal(vibrations,0);
 assert.equal(a.run('focusLocked()'),true);
 assert.equal(a.run('focusElapsedMinutes()'),25);
 const reload=app(JSON.parse(raw));assert.equal(reload.run('focusLocked()'),true);assert.equal(reload.run('focusElapsedMinutes()'),25);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);
 a.run(submit);a.run(submit);
 assert.equal(a.run('focusLocked()'),false);
 assert.equal(a.run('state.focusMinutes'),before.focusMinutes+25);
 assert.equal(a.run('state.log.length'),1);
 assert.equal(a.run('state.log[0].note'),'本次心得');
 assert.equal(a.run('state.tomatoHalfUnits'),before.tomatoHalfUnits+2);
 assert.equal(vibrations,1);
 assert.match(a.run("el('toast').innerHTML"),/专注完成/);
 assert.match(a.run("el('modal').innerHTML"),/关键词确认/);a.run('imprintReviewFinish(true)');assert.equal(a.run("el('modal').innerHTML"),'');assert.equal(a.run('state.log[0].notePending'),false);
 const persisted=JSON.parse(a.storage.get('lifequest-v1'));assert.equal(persisted.log.length,1);assert.equal(persisted.log[0].id,a.run('state.log[0].id'));assert.equal(persisted.focusMinutes,before.focusMinutes+25);
});
test('corrected journey focus rolls back all rewards, EP and growth on failed save and reuses confirmation input',()=>{
 const a=app();a.run("state.log=[];state.timer.duration=25;state.timer.remaining=-900;state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-2400000;state.timer.task='';state.timer.journeyId=state.journeys[0].id;state.timer.noteDraft='阅读记录';state.journeys[0].total=10;state.journeys[0].level=-2;save();focusEndForm()");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modalBefore=a.run("el('modal').innerHTML");
 a.context.localStorage.setItem=()=>{throw Error('quota')};
 const submit="el('focusgoalend').onsubmit({preventDefault(){},target:{elements:{overtimeChoice:{value:'correct'},actualMinutes:{value:'30'},journeyFeeling:{value:'2'}}}})";
 a.run(submit);assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modalBefore);assert.equal(a.run('focusElapsedMinutes()'),40);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);
 a.run(submit);a.run(submit);const after=a.json('state');
 assert.equal(after.focusMinutes,before.focusMinutes+30);assert.equal(after.log.length,1);assert.equal(after.log[0].minutes,30);assert.equal(after.log[0].focusCountedMinutes,40);assert.equal(after.log[0].note,'阅读记录');assert.equal(after.journeys[0].records.length,before.journeys[0].records.length+1);assert.equal(after.journeys[0].records.at(-1).focusId,after.log[0].id);assert.equal(after.tomatoHalfUnits,before.tomatoHalfUnits+2);
 assert.equal(JSON.parse(a.storage.get('lifequest-v1')).log[0].id,after.log[0].id);
});
test('early end, zero-minute distracted end and mistaken start cannot clear timer on failed persistence',()=>{
 for(const [remaining,reason,expected] of [[1200,'interrupt',5],[1500,'distracted',0],[1500,'mistake',0]]){
  const a=app();a.run("state.log=[];state.timer.duration=25;state.timer.remaining="+remaining+";state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-1000;state.timer.task='';state.timer.journeyId='';save();focusEndForm()");
  a.context.FormData=class{get(k){return k==='reason'?reason:null}};
  const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modalBefore=a.run("el('modal').innerHTML");
  a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
  const submit="el('focusend').onsubmit({preventDefault(){},target:{elements:{}}})";
  a.run(submit);assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modalBefore);assert.equal(a.run('focusLocked()'),true);
  a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run(submit);a.run(submit);
  assert.equal(a.run('focusLocked()'),false);assert.equal(a.run('state.focusMinutes'),before.focusMinutes+expected);assert.equal(a.run('state.poisonTomatoes'),before.poisonTomatoes+(reason==='distracted'?1:0));assert.equal(a.run('state.log.length'),reason==='mistake'?0:1);
 }
});
test('failed linked focus confirmation never proceeds to task completion and permits one successful retry',()=>{
 const a=app();a.run("state.log=[];state.tasks=[{id:'linked-save',...quickTaskDraft('备课',25),done:''}];state.timer.task='linked-save';state.timer.journeyId='';state.timer.duration=25;state.timer.remaining=0;state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-1500000;save();focusEndForm('linked-save')");
 const before=a.json('state'),modalBefore=a.run("el('modal').innerHTML");a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 const submit="el('focusgoalend').onsubmit({preventDefault(){},submitter:{name:'finishTask',value:'1'},target:{elements:{}}})";
 a.run(submit);assert.deepEqual(a.json('state'),before);assert.equal(a.run("el('modal').innerHTML"),modalBefore);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run(submit);a.run(submit);assert.equal(a.run('state.log.filter(l=>l.type==="focus").length'),1);assert.equal(a.run('done(state.tasks[0])'),false);assert.match(a.run("el('modal').innerHTML"),/完成任务/);
});


test('record management summary uses short labels without renaming settings',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.ok(html.includes('profileFold("records","记录管理","标签 · 联想 · 匹配",recordManagementView())'));
});


test('distraction before, at and after target settles only confirmed minutes with one poison',()=>{
 for(const [counted,confirmed] of [[32,20],[45,20],[58,30]]){
  const a=app();a.run("state.log=[];state.timer.duration=45;state.timer.remaining="+(45-counted)*60+";state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-"+counted*60000+";state.timer.task='';state.timer.journeyId=state.journeys[0].id;state.journeys[0].total=10;state.journeys[0].level=-2;state.tomatoHalfUnits=0;state.poisonTomatoes=0;save();focusEndForm()");
  const before=a.json('state');assert.match(a.run("el('modal').innerHTML"),/中途分心/);assert.match(a.run("el('modal').innerHTML"),/无法确认有效专注时长/);
  if(counted<45){a.context.FormData=class{get(k){return k==='reason'?'distracted':null}}}
  const form=counted<45?'focusend':'focusgoalend',submit="el('"+form+"').onsubmit({preventDefault(){},target:{elements:{overtimeChoice:{value:'distracted'},actualMinutes:{value:'"+confirmed+"'},journeyFeeling:{value:'2'}}}})";
  a.run(submit);a.run(submit);const after=a.json('state'),l=after.log[0];
  assert.equal(after.focusMinutes,before.focusMinutes+confirmed);assert.equal(after.poisonTomatoes,1);assert.equal(after.tomatoHalfUnits,Math.floor(confirmed/25)*2+(confirmed%25>=20?1:0));assert.equal(after.log.length,1);assert.equal(l.focusEndReason,'distracted');assert.equal(l.minutes,confirmed);assert.equal(l.focusCountedMinutes,counted);assert.equal(after.journeys[0].records.length,before.journeys[0].records.length+1);assert.equal(after.journeys[0].records.at(-1).minutes,confirmed);assert.equal(a.run('focusLocked()'),false);
 }
});
test('unknown distraction at target persists a separate log with raw timer but no effective time or progress',()=>{
 const a=app();a.run("state.log=[];state.timer.duration=45;state.timer.remaining=0;state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-2700000;state.timer.task='';state.timer.journeyId=state.journeys[0].id;save();focusEndForm()");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modalBefore=a.run("el('modal').innerHTML");
 const blank="el('focusgoalend').onsubmit({preventDefault(){},target:{elements:{overtimeChoice:{value:'distracted'},actualMinutes:{value:''}}}})";
 a.run(blank);assert.deepEqual(a.json('state'),before);
 for(const value of ['46','-1','2.5']){a.run(blank.replace("value:''","value:'"+value+"'"));assert.deepEqual(a.json('state'),before)}
 const submit="el('focusgoalend').onsubmit({preventDefault(){},target:{elements:{overtimeChoice:{value:'distracted'},durationUnknown:{checked:true},actualMinutes:{value:'20'}}}})";
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 a.run(submit);assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modalBefore);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run(submit);a.run(submit);
 const after=a.json('state');assert.equal(after.focusMinutes,before.focusMinutes);assert.equal(after.coins,before.coins);assert.equal(after.xp,before.xp);assert.deepEqual(after.attr,before.attr);assert.equal(after.tomatoHalfUnits,before.tomatoHalfUnits);assert.equal(after.poisonTomatoes,before.poisonTomatoes+1);assert.deepEqual(after.journeys,before.journeys);assert.equal(after.log.length,1);assert.equal(after.log[0].type,'tomato');assert.equal(after.log[0].focusCountedMinutes,45);assert.equal(after.log[0].focusDurationUnknown,true);assert.match(after.log[0].text,/有效时长无法确认/);
 const reload=app(JSON.parse(a.storage.get('lifequest-v1')));assert.equal(reload.run('state.log[0].focusCountedMinutes'),45);assert.equal(reload.run('state.poisonTomatoes'),before.poisonTomatoes+1);
});
test('forgotten timer can correct at exact target without poison',()=>{
 const a=app();a.run("state.log=[];state.timer.duration=45;state.timer.remaining=0;state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-2700000;state.timer.task='';state.timer.journeyId='';save();focusEndForm()");
 const before=a.json('state');assert.match(a.run("el('modal').innerHTML"),/忘记结束计时/);
 a.run("el('focusgoalend').onsubmit({preventDefault(){},target:{elements:{overtimeChoice:{value:'correct'},actualMinutes:{value:'20'}}}})");
 assert.equal(a.run('state.focusMinutes'),before.focusMinutes+20);assert.equal(a.run('state.poisonTomatoes'),before.poisonTomatoes);assert.equal(a.run('state.log[0].focusCountedMinutes'),45);
});


test('timeline distinguishes green free sprouts from linked element sprouts without changing activity data',()=>{
 const a=app(),before=a.json('state');
 const free=a.run("agendaRecordedActivityIcon({source:'focus',cat:3,focusLinked:false})"),linked=a.run("agendaRecordedActivityIcon({source:'focus',cat:3,focusLinked:true})");
 assert.match(free,/class="focus-sprout-icon"/);assert.doesNotMatch(free,/focus-element-sprout/);assert.match(linked,/class="focus-sprout-icon focus-element-sprout"/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.agenda-focus-record \.focus-sprout-icon\{filter:none;opacity:1;--sprout-stem:#63865f;--sprout-left:#b9cea7;--sprout-right:#88af94/);
 assert.match(css,/\.agenda-focus-record \.focus-element-sprout,\.agenda-meta \.agenda-focus-label:not\(\[data-focus-active=true\]\) \.focus-sprout-icon\{--sprout-stem:var\(--agenda-accent,#63865f\)/);
 assert.match(css,/\.agenda-meta button\.agenda-focus-shortcut\.agenda-focus-label\{background:var\(--agenda-tint,#e5eddf\);color:var\(--agenda-accent,#527449\)/);
 assert.deepEqual(a.json('state'),before);
});


test('shadow seeds require both resources and never charge twice or change rewards',()=>{
 const a=app();a.run("state.log=[];state.gardenUnlocked=[];state.tomatoHalfUnits=20;state.poisonTomatoes=2;save()");
 const before=a.json('state');assert.equal(a.run("gardenUnlock('batflower')"),false);assert.deepEqual(a.json('state'),before);
 assert.equal(a.run("gardenShopFilteredSections({section:'shadow',status:'affordable'},1).flatMap(s=>s.rows).length"),0);
 a.run("state.poisonTomatoes=3;state.tomatoHalfUnits=19;save()");assert.equal(a.run("gardenUnlock('batflower')"),false);
 a.run("state.tomatoHalfUnits=20;save()");assert.equal(a.run("gardenShopFilteredSections({section:'shadow',status:'affordable'},1).flatMap(s=>s.rows).length"),5);
 assert.match(a.run("gardenShopCard(gardenSpeciesRow('batflower'))"),/resource-poison/);
 const ready=a.json('state'),raw=a.storage.get('lifequest-v1');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("gardenUnlock('batflower')"),false);assert.deepEqual(a.json('state'),ready);assert.equal(a.storage.get('lifequest-v1'),raw);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("gardenUnlock('batflower')"),true);assert.equal(a.run("gardenUnlock('batflower')"),false);
 const after=a.json('state');assert.equal(after.tomatoHalfUnits,0);assert.equal(after.poisonTomatoes,0);assert.deepEqual(after.gardenUnlocked,['batflower']);assert.equal(after.log[0].tomatoSpent,10);assert.equal(after.log[0].poisonSpent,3);assert.equal(after.coins,ready.coins);assert.equal(after.xp,ready.xp);assert.equal(after.focusMinutes,ready.focusMinutes);assert.deepEqual(after.journeys,ready.journeys);
 const b=app(JSON.parse(a.storage.get('lifequest-v1')));for(const season of [-1,0,1,2,3])assert.ok(b.run("gardenSeedChoices("+season+").some(r=>r[0]==='batflower')"));
 assert.equal(b.run("gardenShopSections(1).filter(s=>s.key!=='shadow').flatMap(s=>s.rows).some(r=>gardenPoisonCost(r[0])>0)"),false);
 assert.equal(b.run("gardenShopSections(1).find(s=>s.key==='shadow').rows.length"),6);
 assert.equal(b.run("gardenUnlock(gardenEchoId)"),false);
 for(const id of ['batflower','ghostpipe','glowmushroom'])assert.match(fs.readFileSync(require.resolve('../assets/garden/'+id+'.svg'),'utf8'),/<svg/);
});


test('second shadow batch preserves fixed poison cost, rarity and ordinary currency prices',()=>{
 const a=app();a.run("state.gardenUnlocked=[];state.poisonTomatoes=0;state.tomatoHalfUnits=100");
 for(const [id,cost,rarity] of [['ghostorchid',6,'rare'],['nightdevour',10,'precious'],['moonshadow',15,'legendary']]){
  const q=JSON.stringify(id),m=a.json('gardenMeta('+q+')');assert.equal(m.rarity,rarity);assert.equal(m.unlockCost,cost);assert.equal(m.poisonCost,3);
  a.run('state.poisonTomatoes=2;state.tomatoHalfUnits='+cost*2);assert.equal(a.run('gardenUnlock('+q+')'),false);
  a.run('state.poisonTomatoes=3;state.tomatoHalfUnits='+(cost*2-1));assert.equal(a.run('gardenUnlock('+q+')'),false);
  a.run('state.tomatoHalfUnits='+cost*2);assert.equal(a.run('gardenUnlock('+q+')'),true);assert.deepEqual(a.json('[state.tomatoHalfUnits,state.poisonTomatoes]'),[0,0]);assert.equal(a.run('gardenUnlock('+q+')'),false);
 }
});


test('shared recurrence picker preserves monthly day selection, native interval start and compact control layout',()=>{
 const a=app();
 for(const prefix of ['quick','edit']){
  const q=JSON.stringify(prefix),monthly=a.run("repeatExtraFields({repeat:'monthly',monthDay:31},"+q+")");
  assert.match(monthly,/class="repeat-month-picker"/);assert.match(monthly,/data-repeat-month-value>31 日/);
  assert.equal((monthly.match(/type="radio" name="monthDay"/g)||[]).length,32);
  assert.equal((monthly.match(/name="monthDay" value="[^"]+" checked/g)||[]).length,1);
  assert.match(monthly,/name="monthDay" value="31" checked/);assert.match(monthly,/name="monthDay" value="last"/);assert.doesNotMatch(monthly,/<select name="monthDay"/);
  const interval=a.run("repeatExtraFields({repeat:'interval',intervalDays:2,intervalStart:'2026-12-17'},"+q+")");
  assert.match(interval,/class="repeat-interval-grid"/);assert.match(interval,/name="intervalDays" type="number" inputmode="numeric" min="1" max="365" step="1" required value="2"/);
  assert.match(interval,/data-repeat-date-value aria-hidden="true">2026-12-17/);
  assert.match(interval,/name="intervalStart" type="date" aria-label="起始日期" required value="2026-12-17"/);
  assert.match(interval,/id="(?:quick|edit)-monthly" hidden disabled/);
  assert.match(monthly,/id="(?:quick|edit)-interval" hidden disabled/);
 }
 a.run("var pickerLabel={textContent:''},pickerInput={value:'last',closest:()=>({querySelector:()=>pickerLabel})};syncRepeatMonthDay(pickerInput)");
 assert.equal(a.run('pickerLabel.textContent'),'最后一天');
 a.run("pickerInput.value='29';syncRepeatMonthDay(pickerInput)");assert.equal(a.run('pickerLabel.textContent'),'29 日');
 a.run("pickerInput.value='2027-01-02';syncRepeatStartDate(pickerInput)");assert.equal(a.run('pickerLabel.textContent'),'2027-01-02');
 a.run("pickerInput.value='';syncRepeatStartDate(pickerInput)");assert.equal(a.run('pickerLabel.textContent'),'选择日期');
 assert.deepEqual(a.json("readRepeat({elements:{repeat:{value:'monthly'},monthDay:{value:'29'}}})"),{repeat:'monthly',weekdays:[],monthDay:29});
 assert.equal(a.run("readRepeat({elements:{repeat:{value:'monthly'},monthDay:{value:''}}})"),null);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.repeat-month-grid\{display:grid;grid-template-columns:repeat\(7,minmax\(0,1fr\)\)/);
 assert.match(css,/\.repeat-interval-grid\{display:grid;grid-template-columns:minmax\(0,1fr\) minmax\(0,1\.55fr\)/);
 assert.match(css,/\.repeat-number-control,\.repeat-date-control\{[^}]*height:46px;min-height:46px;max-height:46px/);
 assert.match(css,/\.sheet \.repeat-date-control input\[type=date\]\{[^}]*-webkit-min-logical-width:0!important/);
});


test('recent deletion preserves identity, recurrence and ledger through reload',()=>{
 const a=app();a.run("state.tasks=[{id:'read',...quickTaskDraft('每日阅读',30,'daily'),done:date(),tags:['English']}];state.log=[{id:'l',type:'task',taskId:'read',text:'每日阅读',date:date(),coins:10,xp:10,energy:-2}];state.coins=10;state.xp=10");
 const before=a.json('state.tasks[0]'),ledger=a.json('state.log');
 assert.equal(a.run("deleteTask('read')"),true);assert.equal(a.run('state.tasks.length'),0);
 assert.match(a.run("el('toast').innerHTML"),/撤销/);assert.equal(a.run('valid(state)'),true);
 const b=app(a.json('state'));assert.equal(b.run('deletedTaskRows().length'),1);
 assert.equal(b.run("restoreDeletedTask('read')"),true);assert.deepEqual(b.json('state.tasks[0]'),before);
 assert.deepEqual(b.json('state.log'),ledger);assert.equal(b.run('state.coins'),10);assert.equal(b.run('state.xp'),10);
 b.run("complete('read')");assert.equal(b.run('state.coins'),10);assert.equal(b.run("restoreDeletedTask('read')"),false);
 assert.equal(b.run('deletedTaskRows().length'),0);assert.equal(b.run('valid(state)'),true);
});
test('recent deletion expires after 30 days and supports older backups',()=>{
 const a=app();a.run("state.tasks=[{id:'a',...quickTaskDraft('任务',30),done:''}];var oldNow=Date.now,now=Date.now();Date.now=()=>now");
 try{
  assert.equal(a.run("deleteTask('a')"),true);assert.equal(a.run('deletedTaskRows(now+deletedTaskLifetime()-1).length'),1);
  assert.equal(a.run('deletedTaskRows(now+deletedTaskLifetime()).length'),0);
  a.run('now+=deletedTaskLifetime()');assert.equal(a.run("restoreDeletedTask('a')"),false);
  a.run('save()');assert.equal(a.run('state.deletedTasks.length'),0);
 }finally{a.run('Date.now=oldNow')}
 const old=a.json('state');delete old.deletedTasks;assert.equal(app(old).run('deletedTaskRows().length'),0);
});
test('restore reconnects children without stealing them from a new parent',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('父任务',null),done:'',repeat:'once',planInbox:true,planDay:'',planTime:'',subtaskIds:['c']},{id:'c',...quickTaskDraft('子任务',null),done:'',repeat:'once',planInbox:true,planDay:'',planTime:''}]");
 assert.equal(a.run("deleteTask('p')"),true);assert.equal(a.run("!!taskParent(state.tasks[0])"),false);
 assert.equal(a.run("restoreDeletedTask('p')"),true);assert.equal(a.run("taskParent(state.tasks.find(t=>t.id==='c')).id"),'p');
 assert.equal(a.run("deleteTask('p')"),true);
 a.run("state.tasks.push({id:'q',...quickTaskDraft('另一父任务',null),done:'',repeat:'once',planInbox:true,planDay:'',planTime:'',subtaskIds:['c']})");
 assert.equal(a.run("restoreDeletedTask('p')"),false);assert.equal(a.run('deletedTaskRows().length'),1);
 assert.equal(a.run("taskParent(state.tasks.find(t=>t.id==='c')).id"),'q');
 assert.equal(a.run("deleteTask('q')"),true);assert.equal(a.run("restoreDeletedTask('p')"),true);
 assert.equal(a.run("deleteTask('c')"),true);assert.equal(a.run("restoreDeletedTask('c')"),true);assert.equal(a.run("taskParent(state.tasks.find(t=>t.id==='c')).id"),'p');
});


test('pending task completion offers explicit cancellation and preserves settled focus',()=>{
 const a=app();a.run("state.tasks=[{...quickTaskDraft('阅读',30),id:'readtask',done:''}];state.log=[];state.timer.task='readtask';state.timer.journeyId='';state.timer.duration=30;state.timer.remaining=0;state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-1800000;focusGoalEndForm()");
 a.run("el('focusgoalend').onsubmit({preventDefault(){},submitter:{name:'finishTask',value:'1'},target:{elements:{overtimeChoice:{value:'actual'}}}})");
 assert.match(a.run("el('modal').innerHTML"),/type="button" class="ghost full" onclick="closeModal\(\)">撤销完成/);
 assert.equal(a.run('state.log.filter(l=>l.type==="focus").length'),1);
 const before=a.json('state');a.run('closeModal()');assert.deepEqual(a.json('state'),before);assert.equal(a.run('done(state.tasks[0])'),false);
 assert.equal(a.run('state.log.filter(l=>l.type==="task").length'),0);
});

test('linked focus end shows two explicit actions and never selects completion by default',()=>{
 const a=app();a.run("state.tasks=[{...quickTaskDraft('阅读',45),id:'readfocus',done:''}];taskFocusEntry('readfocus');toggleTimer();focusPause();state.timer.remaining=780;focusEndForm()");
 const early=a.run("el('modal').innerHTML");
 assert.match(early,/name="finishTask" value="1">结束专注并完成任务/);assert.match(early,/id="focus-end-submit"[^>]*>仅结束专注/);
 assert.doesNotMatch(early,/type="checkbox" name="finishTask"/);
 a.run("var f={elements:{finishTask:{disabled:false}}};focusEndTaskReason(f,'done')");
 assert.equal(a.run('f.elements.finishTask.disabled'),false);
 a.run("focusEndTaskReason(f,'rest');focusEndTaskReason(f,'actual')");assert.equal(a.run('f.elements.finishTask.disabled'),false);
 a.run("focusEndTaskReason(f,'mistake')");assert.equal(a.run('f.elements.finishTask.disabled'),true);
 assert.equal(a.run("focusEndSelectedTaskId(state.timer,f,'mistake','readfocus',{name:'finishTask',value:'1'})"),'');
 a.run("focusEndTaskReason(f,'done')");assert.equal(a.run('f.elements.finishTask.disabled'),false);
 assert.equal(a.run("focusEndSelectedTaskId(state.timer,f,'done')"),'');
 assert.equal(a.run("focusEndSelectedTaskId(state.timer,f,'done','',{name:'finishTask',value:'1'})"),'readfocus');
 a.run("state.timer.remaining=0;focusGoalEndForm()");
 const goal=a.run("el('modal').innerHTML");assert.match(goal,/仅结束专注/);assert.match(goal,/name="finishTask" value="1">结束专注并完成任务/);
 a.run("state.timer.task='';focusEndForm()");assert.doesNotMatch(a.run("el('modal').innerHTML"),/name="finishTask"/);
});
test('early and goal focus completion route uses recorded time and never auto completes or duplicates settlement',()=>{
 for(const [count,reason,checked] of [[32,'done',false],[32,'done',true],[32,'interrupt',false],[45,'actual',false],[45,'actual',true],[58,'actual',false],[58,'actual',true]]){
  const a=app();a.run("state.log=[];state.tasks=[{...quickTaskDraft('阅读',45),id:'readfocus',done:''}];state.timer.task='readfocus';state.timer.journeyId='';state.timer.duration=45;state.timer.remaining="+(45-count)*60+";state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-"+count*60000+";focusEndForm()");
  a.context.FormData=class{get(k){return k==='reason'?reason:null}};
  const form=count<45?'focusend':'focusgoalend',submit="el('"+form+"').onsubmit({preventDefault(){},submitter:"+ (checked?"{name:'finishTask',value:'1'}":"{name:''}") +",target:{elements:{overtimeChoice:{value:'"+reason+"'}}}})";
  const before=a.run('state.focusMinutes');a.run(submit);a.run(submit);
  assert.equal(a.run('state.focusMinutes'),before+count);assert.equal(a.run('state.log.filter(l=>l.type==="focus").length'),1);assert.equal(a.run('done(state.tasks[0])'),false);
  if(checked){assert.match(a.run("el('modal').innerHTML"),/完成任务/);assert.equal(a.run('completionDurationDefaults(state.tasks[0],date()).minutes'),count)}
  else {assert.equal(a.run("el('modal').innerHTML"),'');assert.equal(a.run('state.log[0].notePending'),false);}
 }
});
test('unknown effective duration does not silently use planned minutes when completing from focus',()=>{
 const a=app();a.run("state.log=[];state.tasks=[{...quickTaskDraft('阅读',45),id:'readfocus',done:''}];state.timer.task='readfocus';state.timer.journeyId='';state.timer.duration=45;state.timer.remaining=780;state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-1920000;focusEndForm()");
 a.context.FormData=class{get(k){return k==='reason'?'distracted':null}};
 a.run("el('focusend').onsubmit({preventDefault(){},submitter:{name:'finishTask',value:'1'},target:{elements:{durationUnknown:{checked:true}}}})");
 assert.equal(a.run('state.log.filter(l=>l.type==="focus").length'),0);
 assert.equal(a.run('state.poisonTomatoes'),1);assert.equal(a.run('done(state.tasks[0])'),false);assert.match(a.run("el('modal').innerHTML"),/完成任务/);assert.match(a.run("el('modal').innerHTML"),/待填写时长/);
});


test('fresh install starts without personal tasks, journeys, name suggestions or profile name',()=>{
 const a=app(undefined,true);
 assert.deepEqual(a.json('state.tasks'),[]);assert.deepEqual(a.json('state.journeys'),[]);
 assert.deepEqual(a.json("taskNameSuggestions('阅读')"),[]);
 assert.equal(a.run('valid(state)'),true);
 assert.doesNotMatch(a.run('profileView()'),/Ruby/);
 assert.doesNotMatch(JSON.stringify(a.json('state.matchRules')),/百词斩|speakout|经济学人/i);
 assert.doesNotMatch(JSON.stringify(a.json('state.calendar.rules')),/speakout/i);
 assert.match(a.run('journeyView()'),/新建旅程/);
 const old=app().json('state');old.tasks[0].name='我的私有任务';old.journeys[0].name='我的私有旅程';old.matchRules[0].keywords='我的自定义规则';
 const restored=app(old).json('state');assert.deepEqual(restored.tasks,old.tasks);assert.deepEqual(restored.journeys,old.journeys);assert.deepEqual(restored.matchRules,old.matchRules);
});

test('parent task row and detail reuse ordinary task controls, separate editor and quick focus',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('测试项目',null),cat:0,rewardType:'work',done:'',repeat:'once',planInbox:true,deadline:'2026-12-22',subtaskIds:['c','u']},{id:'c',...quickTaskDraft('准备资料',15),cat:0,rewardType:'work',done:'',repeat:'once',planInbox:false,planDay:date(),planTime:''},{id:'u',...quickTaskDraft('未安排子项',null),cat:0,rewardType:'work',done:'',repeat:'once',planInbox:true,planDay:'',planTime:''}]");
 const row=a.run("taskGroupRow(state.tasks[0])"),before=a.json('[state.tasks,state.log,state.coins,state.xp]');
 assert.match(row,/agenda-flex-row compact-flexible task-group-card/);assert.match(row,/agenda-flex-icon/);assert.match(row,/taskGroupForm\('p'\)/);assert.match(row,/累计投入/);assert.match(row,/0\/2/);assert.match(row,/role="progressbar"/);
 assert.match(row,/class="pending-due-text"/);assert.doesNotMatch(row,/taskFocusEntry|agenda-check/);
 a.run("taskGroupForm('p')");const detail=a.run("el('modal').innerHTML");
 assert.match(detail,/task-group-detail-sheet/);assert.match(detail,/task-group-title-icon/);assert.match(detail,/taskGroupEditForm\('p'\)/);assert.doesNotMatch(detail,/id="task-group-edit"/);
 assert.match(detail,/agenda-flex-row compact-flexible task-group-child/);assert.match(detail,/agenda-check/);assert.match(detail,/agenda-focus-shortcut/);assert.match(detail,/taskFocusEntry\('c'\)/);assert.doesNotMatch(detail,/taskFocusEntry\('u'\)/);
 assert.match(detail,/openTaskGroupChildScheduling\('p','c'\)/);assert.match(detail,/openTaskGroupChildScheduling\('p','u'\)/);assert.match(detail,/taskGroupForm\('p',true\)/);assert.doesNotMatch(detail,/aria-label="上移"/);assert.match(detail,/确认结项/);assert.match(detail,/删除项目/);
 a.run("taskGroupForm('p',true)");const sorting=a.run("el('modal').innerHTML");assert.match(sorting,/完成排序/);assert.match(sorting,/aria-label="上移"/);assert.doesNotMatch(sorting,/openTaskGroupChildScheduling/);
 a.run("taskGroupEditForm('p')");const editor=a.run("el('modal').innerHTML");assert.match(editor,/repeat-date-control task-group-date-control/);assert.match(editor,/data-repeat-date-value aria-hidden="true">2026-12-22/);assert.match(editor,/name="cat"/);assert.match(editor,/name="rewardType"/);assert.doesNotMatch(editor,/name="minutes"|name="repeat"|name="coins"/);
 assert.deepEqual(a.json('[state.tasks,state.log,state.coins,state.xp]'),before);
 a.run("el('task-group-edit').onsubmit({preventDefault(){},target:{elements:{name:{value:'修改项目'},deadline:{value:'2026-12-23'},cat:{value:'3'},rewardType:{value:'sport'}}}})");
 assert.deepEqual(a.json('[state.tasks[0].name,state.tasks[0].deadline,state.tasks[0].subtaskIds]'),['修改项目','2026-12-23',['c','u']]);
 assert.deepEqual(a.json('state.tasks.map(t=>[t.cat,t.rewardType])'),[[3,'sport'],[3,'sport'],[3,'sport']]);
 assert.deepEqual(a.json('[state.log,state.coins,state.xp]'),before.slice(1));
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.task-group-card\{position:relative;min-width:0;padding:2px 0;border-bottom:1px solid var\(--line\)/);
 assert.match(css,/\.task-group-card>\.task-group-heading::after\{[^}]*position:absolute;inset:0/);
 assert.match(css,/\.task-group-heading \.pending-due-text,[^{]*\{color:#9b4545\}/);
 assert.match(css,/\.task-group-progress\{display:grid;grid-template-columns:max-content minmax\(12px,1fr\) max-content/);
 assert.match(css,/#task-group-edit\{display:grid;grid-template-columns:minmax\(0,1\.15fr\) minmax\(132px,1fr\)/);
 assert.match(css,/#task-group-edit \.field\{[^}]*grid-template-rows:auto 44px/);
 assert.match(css,/#task-group-edit \.task-group-save\{grid-column:1\/-1/);
});
test('parent classification propagates only inherited unfinished children and preserves history and independent selections',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),cat:0,rewardType:'work',done:'',repeat:'once',planInbox:true,subtaskIds:['same','ind','finished']},{id:'same',...quickTaskDraft('同类',15),cat:0,rewardType:'work',done:'',repeat:'once',planInbox:true},{id:'ind',...quickTaskDraft('独立',15),cat:4,rewardType:'study',done:'',repeat:'once',planInbox:true},{id:'finished',...quickTaskDraft('结束',15),cat:0,rewardType:'work',done:date(),repeat:'once',planInbox:false}]");
 assert.equal(a.run("taskGroupAdd('p','新增')"),true);
 assert.deepEqual(a.json("state.tasks.at(-1) && [state.tasks.at(-1).cat,state.tasks.at(-1).rewardType,state.tasks.at(-1).inheritParentCat,state.tasks.at(-1).inheritParentRewardType]"),[0,'work',true,true]);
 const before=a.json('[state.log,state.coins,state.xp,state.completions]');
 assert.equal(a.run("taskGroupUpdate('p',{name:'项目',deadline:'',cat:3,rewardType:'sport'})"),true);
 assert.deepEqual(a.json('state.tasks.slice(0,4).map(t=>[t.cat,t.rewardType])'),[[3,'sport'],[3,'sport'],[4,'study'],[0,'work']]);
 assert.deepEqual(a.json('[state.log,state.coins,state.xp,state.completions]'),before);
 a.run("var child=state.tasks[1],custom={cat:3,rewardType:'sport'};taskGroupClassificationDraft(child,{elements:{cat:{selectedOptions:[{hasAttribute:()=>false}]},rewardType:{selectedOptions:[{hasAttribute:()=>true}]}}},custom);Object.assign(child,custom)");
 assert.deepEqual(a.json('[state.tasks[1].inheritParentCat,state.tasks[1].inheritParentRewardType]'),[false,true]);
 assert.equal(a.run("taskGroupUpdate('p',{name:'项目',deadline:'',cat:2,rewardType:'rest'})"),true);
 assert.deepEqual(a.json('[state.tasks[1].cat,state.tasks[1].rewardType]'),[3,'rest']);
 a.run("var restoredDraft={cat:2,rewardType:'rest'};taskGroupClassificationDraft(state.tasks[1],{elements:{cat:{selectedOptions:[{hasAttribute:()=>true}]},rewardType:{selectedOptions:[{hasAttribute:()=>true}]}}},restoredDraft);Object.assign(state.tasks[1],restoredDraft)");
 assert.equal(a.run("taskGroupUpdate('p',{name:'项目',deadline:'',cat:1,rewardType:''})"),true);
 assert.deepEqual(a.json('[state.tasks[1].cat,state.tasks[1].rewardType,state.tasks[1].inheritParentCat]'),[1,'',true]);
 const restored=app(a.json('state'));assert.equal(restored.run('valid(state)'),true);assert.equal(restored.run("taskGroupInherits(state.tasks[1],state.tasks[0],'cat')"),true);
 const html=restored.run("taskGroupElementOptions(state.tasks[1])");assert.match(html,/data-group-inherit value="1" selected/);assert.match(restored.run("rewardTypeField(state.tasks[1])"),/data-group-inherit value="" selected/);
 assert.deepEqual(restored.json('[state.log,state.coins,state.xp,state.completions]'),before);
});
test('project child scheduling shares ordinary task duration and arrow styles',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',repeat:'once',planInbox:true,subtaskIds:['c']},{id:'c',...quickTaskDraft('子项',30),done:'',repeat:'once',planInbox:true,planDay:'',planTime:''}]");
 assert.equal(a.run("openTaskGroupChildScheduling('p','c')"),true);const h=a.run("el('modal').innerHTML");
 assert.match(h,/id="task-group-schedule"/);assert.match(h,/class="schedule-duration-edit"><input name="minutes" type="number"[^>]*value="30"[^>]*><span>分<\/span><\/label><svg/);
 assert.match(h,/class="gap-end-value"[^>]*data-empty="true"/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\:is\(#schedule-task,#task-group-schedule\) \.schedule-duration-edit\{display:flex;align-items:center;justify-content:center/);
 assert.match(css,/\:is\(#schedule-task,#task-group-schedule\) \.schedule-duration-edit input\{[^}]*height:25px;min-height:25px;[^}]*background:transparent/);
 assert.match(css,/\:is\(#schedule-task,#task-group-schedule\) \.actual-duration-arrow svg\{width:64px;height:10px\}/);
 assert.match(css,/\:is\(#schedule-task,#task-group-schedule\)>\.schedule-note\{display:block;margin:2px 0 12px/);
 assert.match(css,/\:is\(#schedule-task,#task-group-schedule\) \.gap-end-value\[data-next=true\]\{font-size:12px\}/);
});
test('child quick scheduling supports today and future timeline with no duplicate task or settlement',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',repeat:'once',planInbox:true,subtaskIds:['c']},{id:'c',...quickTaskDraft('子项',15),done:'',repeat:'once',planInbox:true,planDay:'',planTime:''}];var future=addPlanDays(date(),2),past=addPlanDays(date(),-1)");
 const before=a.json('[state.log,state.coins,state.xp,state.completions]');
 assert.equal(a.run("openTaskGroupChildScheduling('p','c')"),true);let html=a.run("el('modal').innerHTML");
 assert.match(html,/name="day" aria-label="计划日期"/);assert.match(html,/name="start" type="time"/);assert.match(html,/name="minutes"/);
 assert.equal(a.run("saveTaskGroupChildSchedule('p','c',past,'09:00',20)"),false);
 assert.equal(a.run("saveTaskGroupChildSchedule('p','c',future,'09:00',20)"),true);
 assert.deepEqual(a.json("[state.tasks.length,state.tasks[1].planDay,state.tasks[1].planTime,state.tasks[1].minutes,state.tasks[1].planInbox,state.tasks[0].subtaskIds,previewDay()]"),a.json("[2,future,'09:00',20,false,['c'],future]"));
 assert.equal(a.run("plannedForDay(state.tasks[1],future)"),true);
 assert.equal(a.run("saveTaskGroupChildSchedule('p','c',date(),'',null)"),true);
 assert.equal(a.run("eligibleFocusTask(state.tasks[1])"),true);
 assert.match(a.run("agendaTaskContent(state.tasks[1],{flex:true,groupParent:state.tasks[0]})"),/taskFocusEntry\('c'\)/);
 assert.equal(a.run("state.tasks[0].planInbox"),true);assert.deepEqual(a.json('[state.log,state.coins,state.xp,state.completions]'),before);
 assert.equal(a.run("saveTaskGroupChildSchedule('c','p',date(),'10:00',30)"),false);
 a.run("state.tasks[1].done=date()");assert.equal(a.run("saveTaskGroupChildSchedule('p','c',date(),'10:00',30)"),false);
});


test('child tasks are excluded from flexible lists, not from exact timeline or parent',()=>{
 const a=app();a.run("var future=addPlanDays(date(),2);state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['c','u','f','t']},{id:'c',...quickTaskDraft('今日子项',15),done:'',planInbox:false,planDay:date(),planTime:''},{id:'u',...quickTaskDraft('待安排子项',null),done:'',planInbox:true},{id:'f',...quickTaskDraft('未来子项',30),done:'',planInbox:false,planDay:future,planTime:''},{id:'t',...quickTaskDraft('定时子项',20),done:'',planInbox:false,planDay:date(),planTime:'09:00'},{id:'n',...quickTaskDraft('普通事项',15),done:'',planInbox:false,planDay:date(),planTime:''},{id:'nf',...quickTaskDraft('未来普通事项',15),done:'',planInbox:false,planDay:future,planTime:''}];todayPending()");
 let html=a.run('todayPendingSummary()');assert.match(html,/灵活 1/);assert.match(html,/项目 1/);assert.match(html,/普通事项/);assert.doesNotMatch(html,/今日子项|待安排子项|定时子项/);
 html=a.run('futureTimeline(future)');assert.match(html,/未来普通事项/);assert.doesNotMatch(html,/未来子项/);assert.match(a.run('timelineHome()'),/定时子项/);
 a.run("taskGroupForm('p')");html=a.run("el('modal').innerHTML");assert.match(html,/今日子项/);assert.match(html,/待安排子项/);assert.match(html,/未来子项/);assert.match(html,/定时子项/);assert.match(html,/openTaskGroupChildScheduling\('p','c'\)/);assert.match(html,/taskFocusEntry\('c'\)/);
 assert.equal(a.run("saveTaskGroupChildSchedule('p','c',future,'',15)"),true);assert.match(a.run("el('modal').innerHTML"),/今日子项/);assert.doesNotMatch(a.run('futureTimeline(future)'),/今日子项/);
 assert.equal(a.run("saveTaskGroupChildSchedule('p','c',future,'10:00',15)"),true);assert.match(a.run('futureTimeline(future)'),/今日子项/);
 a.run("state.tasks.find(t=>t.id==='f').deadline=date();todayPending()");assert.match(a.run('todayPendingSummary()'),/截止 1/);assert.match(a.run('todayPendingSummary()'),/灵活 1/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.agenda-flex-row\.compact-flexible\.task-group-card>\.task-group-heading\{min-height:51px;gap:7px\}/);
});
test('last successfully completed child offers explicit parent closure without extra reward or record',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['a','b']},{id:'a',...quickTaskDraft('第一项',15),done:'',planInbox:false},{id:'b',...quickTaskDraft('第二项',20),done:'',planInbox:false}];state.log=[];save()");
 assert.equal(a.run("complete('a',{minutes:15,energy:0})"),true);assert.doesNotMatch(a.run("el('modal').innerHTML"),/项目任务已全部完成/);
 assert.equal(a.run("complete('b',{minutes:20,energy:0})"),true);
 let html=a.run("el('modal').innerHTML");assert.match(html,/项目任务已全部完成/);assert.match(html,/任务 2\/2/);assert.match(html,/确认结项/);assert.match(html,/暂不结项/);assert.equal(a.run("done(state.tasks[0])"),false);
 const before=a.json('[state.log,state.coins,state.xp,state.completions]');a.run("closeModal()");assert.equal(a.run("done(state.tasks[0])"),false);assert.equal(a.run("taskGroupAdd('p','追加')"),true);
 const id=a.run("state.tasks.at(-1).id");assert.equal(a.run("complete("+JSON.stringify(id)+",{minutes:10,energy:0})"),true);
 html=a.run("el('modal').innerHTML");assert.match(html,/任务 3\/3/);const settled=a.json('[state.log,state.coins,state.xp,state.completions]');
 a.context.confirm=()=>{throw Error('no duplicate confirmation')};
 assert.equal(a.run("el('task-group-confirm-close').onclick()"),true);assert.equal(a.run("done(state.tasks[0])"),true);assert.deepEqual(a.json('[state.log,state.coins,state.xp,state.completions]'),settled);
 assert.equal(a.run("taskGroupClose('p',true)"),false);assert.equal(a.run('state.log.length'),before[0].length+1);assert.equal(app(a.json('state')).run('done(state.tasks[0])'),true);
});
test('failed last-child save never prompts closure and ordinary completion never prompts',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['c']},{id:'c',...quickTaskDraft('子项',15),done:'',planInbox:false},{id:'n',...quickTaskDraft('普通',15),done:'',planInbox:false}];save()");
 assert.equal(a.run("complete('n',{minutes:15,energy:0})"),true);assert.doesNotMatch(a.run("el('modal').innerHTML"),/项目任务已全部完成/);
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("complete('c',{minutes:15,energy:0})"),false);assert.doesNotMatch(a.run("el('modal').innerHTML"),/项目任务已全部完成/);assert.equal(a.run("done(state.tasks[0])"),false);assert.match(a.run("el('toast').innerHTML"),/尚未保存/);
});

test('project wording is consistent across creation, board, editor, inheritance, and closing without data migration',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('寒假讲义',null),done:'',repeat:'once',planInbox:true,subtaskIds:['c'],cat:0,rewardType:'work',tags:['备课']},{id:'c',...quickTaskDraft('准备资料',15),done:'',repeat:'once',planInbox:false,cat:0,rewardType:'work',tags:[]}];save();todayPending()");
 const before=a.json('state'),board=a.run('todayPendingSummary()');assert.match(board,/项目 1/);assert.match(board,/进行中的项目/);
 a.run("quickTaskForm()");let html=a.run("el('modal').innerHTML");assert.match(html,/设为项目/);assert.match(html,/添加任务/);assert.doesNotMatch(html,/父任务|子任务/);
 a.run("taskGroupForm('p')");html=a.run("el('modal').innerHTML");assert.match(html,/<strong>任务<\/strong>/);assert.match(html,/添加任务/);assert.match(html,/确认结项/);assert.match(html,/删除项目/);assert.match(html,/aria-label="编辑项目"/);assert.doesNotMatch(html,/父任务|子任务/);
 a.run("taskGroupEditForm('p')");html=a.run("el('modal').innerHTML");assert.match(html,/编辑项目/);assert.match(html,/项目名称/);
 a.run("taskGroupAddForm('p')");html=a.run("el('modal').innerHTML");assert.match(html,/添加任务/);assert.match(html,/任务名称/);
 assert.match(a.run("taskGroupElementOptions(state.tasks[1])"),/继承项目/);assert.match(a.run("rewardTypeField(state.tasks[1])"),/继承项目/);
 a.run("openTaskGroupChildScheduling('p','c')");assert.match(a.run("el('modal').innerHTML"),/仅保留在项目详情中/);
 assert.deepEqual(a.json('state'),before);assert.deepEqual(app(before).json('state').tasks,before.tasks);
});

test('failed completion edit rolls back all statistics, retains modal and retries original form inputs',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['c']},{id:'c',...quickTaskDraft('备课',30),done:'',planInbox:false}];state.log=[];complete('c',{minutes:30,energy:-2,note:'原想法'});taskGroupClose('p',true);var id=state.log[0].id;editCompletionForm(id)");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modal=a.run("el('modal').innerHTML"),total=a.run('taskGroupProgress(state.tasks[0]).minutes');
 a.run("var form={id:'correctionform',dataset:{recordId:id},elements:{timeMode:{value:'unknown'},minutes:{value:'45'},energyChoice:{value:'-1'},note:{value:'第一次修改'},learn:{checked:true}}}");
 const submit="el('correctionform').onsubmit({preventDefault(){},target:form})";
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};a.run(submit);
 assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modal);assert.equal(a.run("form.elements.note.value"),'第一次修改');assert.equal(a.run('taskGroupProgress(state.tasks[0]).minutes'),total);assert.match(a.run("el('toast').innerHTML"),/尚未保存/);
 a.run("form.elements.energyChoice.value='keep';form.elements.note.value='重试修改'");a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run(submit);
 assert.equal(a.run('correctionRecord(id).minutes'),45);assert.equal(a.run('correctionRecord(id).energy'),-2);assert.equal(a.run('correctionRecord(id).note'),'重试修改');assert.equal(a.run('state.completions'),before.completions);assert.equal(a.run('state.log.length'),before.log.length);assert.equal(a.run('taskGroupProgress(state.tasks[0]).minutes'),45);assert.match(a.run("el('modal').innerHTML"),/关键词确认/);a.run('imprintReviewFinish(true)');assert.equal(a.run("el('modal').innerHTML"),'');assert.deepEqual(JSON.parse(a.storage.get('lifequest-v1')).log,a.json('state.log'));
});
test('failed completion undo preserves original project closure, task record and confirmation before successful retry',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['c']},{id:'c',...quickTaskDraft('备课',30),done:'',planInbox:false}];state.log=[];complete('c',{minutes:30,energy:-2,note:'保留'});taskGroupClose('p',true);var id=state.log[0].id;undoCompletionForm('c')");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modal=a.run("el('modal').innerHTML");
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("undoCompletion('c',id)"),false);assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modal);assert.match(a.run("el('toast').innerHTML"),/尚未保存/);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("undoCompletion('c',id)"),true);assert.equal(a.run("undoCompletion('c',id)"),false);
 assert.equal(a.run("done(state.tasks[0])"),false);assert.equal(a.run("done(state.tasks[1])"),false);assert.equal(a.run("state.tasks[1].completionDraft.note"),'保留');assert.equal(a.run("state.log.length"),0);assert.equal(a.run("state.coins"),0);assert.equal(a.run("state.xp"),0);assert.equal(a.run("state.completions"),0);
});
test('restoring unfinished project task reopens project only after saving, completed task does not reopen',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['a','b']},{id:'a',...quickTaskDraft('完成项',15),done:'',planInbox:false},{id:'b',...quickTaskDraft('待完成项',20),done:'',planInbox:true}];state.log=[];complete('a',{minutes:15,energy:0});deleteTask('b');taskGroupClose('p',true);recentDeletedTasksView()");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modal=a.run("el('modal').innerHTML"),ledger=a.json('[state.log,state.coins,state.xp,state.completions]');
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("restoreDeletedTask('b',true)"),false);assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modal);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("restoreDeletedTask('b',true)"),true);assert.equal(a.run("done(state.tasks[0])"),false);assert.match(a.run("el('toast').innerHTML"),/项目已重新打开/);assert.equal(a.run("taskGroupChildCanSchedule(state.tasks[0],state.tasks.find(t=>t.id==='b'))"),true);assert.deepEqual(a.json('[state.log,state.coins,state.xp,state.completions]'),ledger);
 assert.equal(a.run("complete('b',{minutes:20,energy:0})"),true);assert.equal(a.run("taskGroupClose('p',true)"),true);assert.equal(a.run("deleteTask('b')"),true);assert.equal(a.run("restoreDeletedTask('b')"),true);assert.equal(a.run("done(state.tasks[0])"),true);
 // Restoring a previously closed project also checks tasks that were reopened while independent.
 assert.equal(a.run("deleteTask('p')"),true);assert.equal(a.run("undoCompletion('b',completionRecord(state.tasks.find(t=>t.id==='b')).id)"),true);assert.equal(a.run("restoreDeletedTask('p')"),true);assert.equal(a.run("done(state.tasks.find(t=>t.id==='p'))"),false);
});

test('project and global actual investment count separate linked focus ranges and deduplicate partial or exact overlap',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),at=h=>+new Date(d+'T'+h+':00');state.journeys=[];state.behaviors=[];state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['c','u']},{id:'c',...quickTaskDraft('资料',60),done:d,planInbox:false},{id:'u',...quickTaskDraft('待办',60),done:'',planInbox:false}];state.log=[{id:'t',type:'task',taskId:'c',date:d,cat:0,text:'资料',minutes:30,coins:0,xp:0,actualPlacement:{start:at('10:00'),end:at('10:30'),kind:'actual'}},{id:'f1',type:'focus',taskId:'c',date:d,cat:0,focusTitle:'前期准备',minutes:20,coins:0,xp:0,sessionStartedAt:at('09:00'),sessionEndedAt:at('09:20')},{id:'f2',type:'focus',taskId:'c',date:d,cat:4,focusTitle:'独立分类',minutes:30,coins:0,xp:0,sessionStartedAt:at('10:10'),sessionEndedAt:at('10:40')},{id:'f3',type:'focus',taskId:'c',date:d,cat:4,focusTitle:'重叠专注',minutes:10,coins:0,xp:0,sessionStartedAt:at('10:05'),sessionEndedAt:at('10:15')},{id:'f4',type:'focus',taskId:'u',date:d,cat:0,focusTitle:'未完成任务投入',minutes:15,coins:0,xp:0}]");
 const before=a.json('state');assert.deepEqual(a.json('taskGroupProgress(state.tasks[0])'),{completed:1,total:2,minutes:75});const totals=a.json('reflectElements(d,d)');assert.equal(totals.totalMinutes,75);assert.equal(totals.totalTasks,1);assert.equal(totals.values[0].minutes,65);assert.equal(totals.values[4].minutes,10);assert.equal(totals.values[7].minutes,0);
 const rows=a.json('recordTraceInvestmentRows(d,d,"minutes")');assert.equal(rows.reduce((n,row)=>n+row.amount,0),75);assert.equal(rows.filter(row=>row.source==='focus').length,3);assert.deepEqual(a.json('state'),before);
 a.run("state.log.reverse()");assert.deepEqual(a.json('reflectElements(d,d)'),totals);
 // Without reliable task timestamps, actual task duration stays the inclusive same-day total.
 a.run("delete state.log.find(l=>l.id==='t').actualPlacement");assert.equal(a.run('taskGroupProgress(state.tasks[0]).minutes'),45);
 // Unknown task duration never uses the estimated 60 minutes. Known focus can still be deduplicated.
 a.run("state.log.find(l=>l.id==='t').minutes=null");assert.equal(a.run('taskGroupProgress(state.tasks[0]).minutes'),70);
});
test('first completion write failure preserves task, already-settled focus and actual input, and prompts once after retry',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['c']},{id:'c',...quickTaskDraft('备课',30),done:'',planInbox:false}];state.log=[{id:'f',type:'focus',taskId:'c',date:date(),cat:0,minutes:15,coins:0,xp:0,text:'已结算专注'}];save();taskCompletionForm('c',true)");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modal=a.run("el('modal').innerHTML");
 a.run("var form={id:'taskcompletion',dataset:{taskId:'c',completionDay:date(),energyChoice:'-1'},elements:{timeMode:{value:'unknown'},minutes:{value:'20'},note:{value:'保留输入'}}}");
 const submit="el('taskcompletion').onsubmit({preventDefault(){},target:form})";
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};a.run(submit);
 assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modal);assert.equal(a.run("form.elements.note.value"),'保留输入');assert.equal(a.run('taskGroupProgress(state.tasks[0]).minutes'),15);assert.match(a.run("el('toast').innerHTML"),/尚未保存/);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run(submit);a.run(submit);assert.equal(a.run("state.log.filter(l=>l.type==='task').length"),1);assert.equal(a.run("state.log.filter(l=>l.type==='focus').length"),1);assert.equal(a.run("state.log.find(l=>l.type==='task').note"),'保留输入');assert.equal(a.run('state.completions'),before.completions+1);assert.match(a.run("el('modal').innerHTML"),/关键词确认/);a.run('imprintReviewFinish(true)');assert.match(a.run("el('modal').innerHTML"),/项目任务已全部完成/);
});
test('project add sort close and reopen preserve previous order and state when persistence fails',()=>{
 const a=app();a.run("state.tasks=[{id:'p',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['a','b']},{id:'a',...quickTaskDraft('第一项',15),done:date(),planInbox:false},{id:'b',...quickTaskDraft('第二项',20),done:date(),planInbox:false}];save();taskGroupForm('p',true)");
 const before=a.json('state'),modal=a.run("el('modal').innerHTML");a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("taskGroupMove('p','b',-1,true)"),false);assert.equal(a.run("taskGroupAdd('p','新增任务')"),false);assert.equal(a.run("taskGroupClose('p',true)"),false);assert.deepEqual(a.json('state'),before);assert.equal(a.run("el('modal').innerHTML"),modal);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("taskGroupClose('p',true)"),true);const closed=a.json('state');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};assert.equal(a.run("taskGroupReopen('p')"),false);assert.deepEqual(a.json('state'),closed);
});

test('timeline backfill failed persistence preserves input, disallows premature completion and retries exactly once',()=>{
 const a=app();a.run("var oldNow=Date.now,day=date(),at=t=>+new Date(day+'T'+t+':00');Date.now=()=>at('18:00');state.tasks=[];state.log=[];save();openAgendaBackfill(day,at('10:00'),at('11:00'))");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modal=a.run("el('modal').innerHTML");
 a.run("var form={dataset:{day},elements:{mode:{value:'new'},task:{value:''},name:{value:'补录活动'},start:{value:'10:10'},end:{value:'10:30'},completeNow:{checked:true}},querySelector:()=>({})}");
 const submit="el('agenda-backfill').onsubmit({preventDefault(){},target:form})";
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 a.run(submit);assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modal);assert.equal(a.run("form.elements.name.value"),'补录活动');assert.match(a.run("el('toast').innerHTML"),/尚未保存/);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run(submit);a.run(submit);assert.equal(a.run("state.tasks.length"),1);assert.equal(a.run("state.tasks[0].actualDraft.minutes"),20);assert.equal(a.run("state.log.length"),0);assert.match(a.run("el('modal').innerHTML"),/完成任务/);assert.equal(app(a.json('state')).run("state.tasks[0].actualDraft.minutes"),20);a.run("Date.now=oldNow");
});
test('backfill direct completion and existing completed actual time rollback completely before retry',()=>{
 const a=app();a.run("var oldNow=Date.now,day=date(),at=t=>+new Date(day+'T'+t+':00');Date.now=()=>at('18:00');state.tasks=[{id:'old',...quickTaskDraft('旧任务',30),done:'',planInbox:false}];state.log=[];complete('old',{minutes:30,energy:0});openAgendaBackfill(day,at('10:00'),at('11:00'))");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modal=a.run("el('modal').innerHTML");
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("backfillAgendaTask(day,at('10:00'),at('11:00'),'old','',30,'10:00',false)"),false);assert.deepEqual(a.json('state'),before);assert.equal(a.run("el('modal').innerHTML"),modal);
 assert.equal(a.run("backfillAgendaTask(day,at('10:00'),at('11:00'),'','新事项',20,'10:30',true)"),false);assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modal);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("backfillAgendaTask(day,at('10:00'),at('11:00'),'old','',30,'10:00',false)"),true);assert.equal(a.run("state.completions"),before.completions);assert.equal(a.run("state.log[0].actualPlacement.kind"),'backfill');
 assert.equal(a.run("backfillAgendaTask(day,at('10:00'),at('11:00'),'','新事项',20,'10:30',true)"),true);assert.equal(a.run("state.tasks.length"),2);assert.equal(a.run("state.completions"),before.completions+1);assert.equal(a.run("state.log.length"),2);a.run("Date.now=oldNow");
});
test('calendar imports are retryable after save failure for Apple and Google without duplicates',()=>{
 for(const source of ['apple','google']){
  const a=app();a.run("state.tasks=[];state.log=[];var d=date(),start=new Date(d+'T09:00:00').toISOString(),end=new Date(d+'T10:00:00').toISOString();appleCalendarLoad(JSON.stringify([{title:'日程',calendar:'工作',start,end}]));calendarSession.events=LifeCalendar.normalizeAll([{calendarId:'g',items:[{id:'meeting',summary:'日程',start:{dateTime:start},end:{dateTime:end}}]}]);calendarSession.syncedDay=d;save();appleCalendarView()");
  const before=a.json('state'),raw=a.storage.get('lifequest-v1'),modal=a.run("el('modal').innerHTML"),e=source==='apple'?'appleCalendarEvents()[0]':'todayCalendarEvents()[0]';
  a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
  if(source==='apple')a.run('appleCalendarImport(0)');else assert.equal(a.run('importCalendarEvent(0)'),false);
  assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run('calendarAlreadyImported('+e+')'),false);assert.equal(a.run("el('modal').innerHTML"),modal);assert.match(a.run("el('toast').innerHTML"),/尚未保存/);
  a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);if(source==='apple')a.run('appleCalendarImport(0)');else assert.equal(a.run('importCalendarEvent(0)'),true);
  assert.equal(a.run("state.tasks.length"),1);assert.equal(a.run("state.calendar.imported.length"),before.calendar.imported.length+1);assert.equal(a.run("calendarAlreadyImported("+e+")"),true);assert.equal(a.run("importCalendarRecord("+e+")"),false);assert.equal(a.run("state.log.length"),0);assert.equal(app(a.json('state')).run("state.tasks.length"),1);
 }
});
test('journey manual record add edit and delete roll back failed save with original editor and allow retry',()=>{
 const a=app();a.run("state.journeys=[{...journeyDefault('阅读'),id:'read',goalType:'ongoing',goalMinutes:60,goalSince:date(),goalPeriod:'day',total:0,records:[]}];state.log=[];var p=state.journeys[0];save()");
 let before=a.json('state');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("journeyAddManual(p,{day:date(),minutes:20,quantity:0,note:'原记录'})"),false);assert.deepEqual(a.json('state'),before);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("journeyAddManual(p,{day:date(),minutes:20,quantity:0,note:'原记录'})"),true);a.run("var rid=state.journeys[0].records[0].id;journeyEditRecord('read',rid)");
 before=a.json('state');const raw=a.storage.get('lifequest-v1'),modal=a.run("el('modal').innerHTML");a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("journeyDeleteRecord('read',rid)"),false);assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modal);assert.equal(a.run("journeyPeriodStats(jproject('read')).current.minutes"),20);
 a.context.FormData=class{get(k){return k==='minutes'?'30':k==='note'?'修改记录':null}};
 const submit="el('jedit').onsubmit({preventDefault(){},target:{}})";a.run(submit);assert.deepEqual(a.json('state'),before);assert.equal(a.run("el('modal').innerHTML"),modal);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run(submit);assert.equal(a.run("jproject('read').records[0].minutes"),30);assert.equal(a.run("jproject('read').records[0].note"),'修改记录');
 a.run("journeyEditRecord('read',rid)");const edited=a.json('state');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};assert.equal(a.run("journeyDeleteRecord('read',rid)"),false);assert.deepEqual(a.json('state'),edited);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("journeyDeleteRecord('read',rid)"),true);assert.equal(a.run("journeyDeleteRecord('read',rid)"),false);assert.equal(a.run("jproject('read').records.length"),0);assert.equal(a.run("journeyPeriodStats(jproject('read')).current.minutes"),0);assert.equal(a.run("state.log.length"),0);assert.equal(app(a.json('state')).run("state.journeys[0].records.length"),0);
});

test('home task board promotes all unfinished repeats due today after deadlines without changing tasks or showing scheduled or child tasks',()=>{
 const a=app();a.run("var d=date(),prior=addPlanDays(d,-1);state.log=[];state.tasks=[{id:'normalfirst',...quickTaskDraft('普通甲',20),done:'',planDay:d},{id:'dailycompleted',...quickTaskDraft('已完成日常',10,'daily'),done:d},{id:'dailyfirst',...quickTaskDraft('每日甲',15,'daily'),done:prior},{id:'normalnext',...quickTaskDraft('普通乙',30),done:'',planDay:d},{id:'weekly',...quickTaskDraft('每周活动',10,'weekly'),weekdays:[localWeekday(d)],done:''},{id:'dailysecond',...quickTaskDraft('每日乙',5,'daily'),done:''},{id:'duelater',...quickTaskDraft('稍后截止事项',30),done:'',planInbox:true,deadline:addPlanDays(d,3)},{id:'duefirst',...quickTaskDraft('今日截止事项',30),done:'',planInbox:true,deadline:d},{id:'scheduleddaily',...quickTaskDraft('已定时日常',15,'daily'),done:'',occurrenceTimes:{[d]:'09:00'}},{id:'project',...quickTaskDraft('进行中项目',null),done:'',planInbox:true,subtaskIds:['child']},{id:'child',...quickTaskDraft('项目子项',15),done:'',planDay:d}];todayPendingDay=d;save()");
 const before=a.json('state'),raw=a.storage.get('lifequest-v1');
 const order=h=>Array.from(h.matchAll(/<strong>([^<]+)<\/strong>/g),m=>m[1]).filter(n=>n!=='进行中的项目'&&!/^\d+\/\d+$/.test(n));
 let h=a.run('todayPendingSummary()');
 assert.deepEqual(order(h),['进行中项目','今日截止事项','稍后截止事项','每日甲','每周活动','每日乙','普通甲','已完成日常','普通乙']);
 assert.doesNotMatch(h,/已定时日常|项目子项/);assert.match(h,/截止 2/);assert.match(h,/灵活 6/);assert.match(h,/项目 1/);
 assert.match(h,/openTaskScheduling\('dailyfirst'\)/);assert.match(h,/taskCompletionForm\('dailyfirst'\)/);
 assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);
 a.run("state.tasks.find(t=>t.id==='dailyfirst').done=d");h=a.run('todayPendingSummary()');
 assert.deepEqual(order(h),['进行中项目','今日截止事项','稍后截止事项','每周活动','每日乙','普通甲','已完成日常','每日甲','普通乙']);
});

test('ordinary daily task scheduling preserves original plan and open form on save failure, then retries',()=>{
 const a=app();a.run("state.tasks=[{id:'read',...quickTaskDraft('测试阅读',20,'daily'),done:''}];save();openTaskScheduling('read')");
 const prior=a.json('state'),modal=a.run("el('modal').innerHTML"),raw=a.storage.get('lifequest-v1'),set=a.context.localStorage.setItem;
 a.context.localStorage.setItem=(key,value)=>{if(key==='lifequest-v1')throw Error('quota');a.storage.set(key,value)};
 assert.equal(a.run("saveTaskSchedule('read','10:00',20)"),false);assert.deepEqual(a.json('state'),prior);assert.equal(a.run("el('modal').innerHTML"),modal);assert.equal(a.storage.get('lifequest-v1'),raw);
 a.context.localStorage.setItem=set;
 assert.equal(a.run("saveTaskSchedule('read','10:00',20)"),true);assert.equal(JSON.parse(a.storage.get('lifequest-v1')).tasks[0].occurrenceTimes[a.run('date()')],'10:00');
});
test('daily journey edit keeps prior boundary and form when storage fails, then saves retry',()=>{
 const a=app();a.run("var d=date();Date.now=()=>+new Date(d+'T17:00:00');setJourneyBoundary(d,'07:00');journeyBoundaryForm(d)");
 const modal=a.run("el('modal').innerHTML"),raw=a.storage.get('lifequest-v1'),set=a.context.localStorage.setItem;
 a.context.localStorage.setItem=(key,value)=>{if(key==='lifequest-v1')throw Error('quota');a.storage.set(key,value)};
 assert.equal(a.run("setJourneyBoundary(d,'07:30','',false,'备注')"),false);assert.equal(a.run('dailyJourney(d).wake'),'07:00');assert.equal(a.run("el('modal').innerHTML"),modal);assert.equal(a.storage.get('lifequest-v1'),raw);
 a.context.localStorage.setItem=set;
 assert.equal(a.run("setJourneyBoundary(d,'07:30','',false,'备注')"),true);assert.equal(a.run('dailyJourney(d).wake'),'07:30');assert.equal(a.run('dailyJourney(d).note'),'备注');
});
test('occurrence editor retry writes a live task, not a stale reference after rollback',()=>{
 const a=app();a.run("state.tasks=[{id:'read',...quickTaskDraft('测试阅读',20,'daily'),done:''}];save();openOccurrenceScheduling('read',date())");
 const set=a.context.localStorage.setItem,submit=()=>a.context.document.getElementById('occurrence-schedule').onsubmit({preventDefault(){},target:{elements:{start:{value:'10:00'}}}});
 a.context.localStorage.setItem=(key,value)=>{if(key==='lifequest-v1')throw Error('quota');a.storage.set(key,value)};
 submit();assert.equal(a.run("state.tasks[0].occurrenceTimes?.[date()]"),undefined);assert.match(a.run("el('modal').innerHTML"),/调整本次安排/);
 a.context.localStorage.setItem=set;submit();
 assert.equal(JSON.parse(a.storage.get('lifequest-v1')).tasks[0].occurrenceTimes[a.run('date()')],'10:00');
});

test('home task board uses subtle compact section titles only for actual groups and no extra separator',()=>{
 const a=app();a.run("var d=date();state.log=[];state.tasks=[{id:'p',...quickTaskDraft('项目示例',null),subtaskIds:['c'],planInbox:true,done:''},{id:'c',...quickTaskDraft('项目子项',10),planDay:d,done:''},{id:'f',...quickTaskDraft('灵活示例',20,'daily'),done:''}];todayPendingDay=d");
 const before=a.json('state'),heading=h=>Array.from(h.matchAll(/class="pending-section-title">([^<]+)<\/strong>/g),m=>m[1]);
 let h=a.run('todayPendingSummary()');assert.deepEqual(heading(h),['进行中的项目','灵活任务']);assert.ok(h.indexOf('项目示例')<h.indexOf('class="pending-section-title">灵活任务'));assert.ok(h.indexOf('class="pending-section-title">灵活任务')<h.indexOf('灵活示例'));assert.doesNotMatch(h,/项目子项|<hr\b/);assert.deepEqual(a.json('state'),before);
 a.run("state.tasks.push({id:'due',...quickTaskDraft('截止示例',30),done:'',planInbox:true,deadline:d})");assert.deepEqual(heading(a.run('todayPendingSummary()')),['进行中的项目','截止与灵活任务']);
 a.run("state.tasks=state.tasks.filter(t=>t.id!=='f')");assert.deepEqual(heading(a.run('todayPendingSummary()')),['进行中的项目','截止提醒']);
 a.run("state.tasks=state.tasks.filter(t=>t.id!=='due')");assert.deepEqual(heading(a.run('todayPendingSummary()')),['进行中的项目']);
 a.run("state.tasks=[{id:'f',...quickTaskDraft('灵活示例',20,'daily'),done:''}]");assert.deepEqual(heading(a.run('todayPendingSummary()')),[]);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.today-pending-list \.pending-section-title\{display:block;margin:0 0 2px;font-size:var\(--type-meta\);font-weight:500;line-height:1\.3;color:var\(--muted\)\}/);assert.match(css,/\.task-group-section\+\.pending-section-title\{margin-top:6px\}/);assert.match(css,/\.today-pending-list \.task-group-section \.task-group-card\{border-bottom:0\}/);assert.match(css,/\.today-pending-list \.agenda-flex-row\+\.agenda-flex-row\{border-top:1px solid var\(--line\)\}/);
});

test('weekly count repeat uses the existing repeat selector, 1–6 dropdown and only per-day placement',()=>{
 const a=app();
 for(const prefix of ['quick','edit']){
  const h=a.run("repeatSelect({repeat:'weeklyCount'},'"+prefix+"')");assert.match(h,/每周 · 按星期/);assert.match(h,/value="weeklyCount" selected>每周 · 按次数/);
  const extra=a.run("repeatExtraFields({repeat:'weeklyCount',weeklyTarget:3},'"+prefix+"')");assert.match(extra,/name="weeklyTarget"/);assert.match(extra,/value="3" selected>3 次/);assert.doesNotMatch(extra,/value="7" [^>]*>7 次/);
  assert.match(a.run("planningFields({repeat:'weeklyCount',weeklyTarget:3,minutes:15},'"+prefix+"')"),/data-plan-time hidden/);
 }
 for(const n of [0,7,1.5,NaN])assert.equal(a.run("readRepeat({elements:{repeat:{value:'weeklyCount'},weeklyTarget:{value:"+n+"}}})"),null);
 assert.deepEqual(a.json("readRepeat({elements:{repeat:{value:'weeklyCount'},weeklyTarget:{value:'2'}}})"),{repeat:'weeklyCount',weekdays:[],weeklyTarget:2});
 assert.deepEqual(a.json("readPlanning({elements:{repeat:{value:'weeklyCount'},planTime:{value:'09:00'}}},'weeklyCount')"),{planDay:'',deadline:'',planTime:'',planInbox:false});
 assert.equal(a.run("validRepeat({repeat:'weeklyCount',weeklyTarget:7})"),false);
 assert.equal(a.run("validRepeat({repeat:'weeklyCount',weeklyTarget:1,calendarKey:'a'})"),false);
 assert.equal(a.run("validPlanning({repeat:'weeklyCount',weeklyTarget:2,planTime:'09:00'})"),false);
 a.run("var quota=applyRepeatSettings({repeat:'weekly',weekdays:[1,2],planTime:'08:00'},readRepeat({elements:{repeat:{value:'weeklyCount'},weeklyTarget:{value:'2'}}}));");
 assert.deepEqual(a.json('quota'),{repeat:'weeklyCount',weeklyTarget:2});
 a.run("applyRepeatSettings(quota,{repeat:'daily',weekdays:[]})");assert.deepEqual(a.json('quota'),{repeat:'daily'});
});

test('weekly quota counts saved unique days, allows arbitrary dates, preserves single-day plan and resets without debt on Monday',()=>{
 const a=app();a.run("var RealDate=Date,fakeNow=RealDate.parse('2026-12-14T12:00:00');Date=class extends RealDate{constructor(...args){super(...(args.length?args:[fakeNow]))}static now(){return fakeNow}};var setDay=d=>{fakeNow=RealDate.parse(d+'T12:00:00')};state.log=[];state.tasks=[{id:'quota',...quickTaskDraft('打扫卫生',15,'weeklyCount'),weeklyTarget:2,done:''}];todayPendingDay=date();save()");
 let initial=a.json('state');assert.equal(a.run("weeklyTaskProgress(state.tasks[0])"),'本周 0/2 次');assert.match(a.run('todayPendingSummary()'),/本周 0\/2 次/);
 assert.equal(a.run("saveTaskSchedule('quota','09:30',15)"),true);assert.equal(a.run("state.tasks[0].occurrenceTimes[date()]"),'09:30');
 assert.equal(a.run("complete('quota',{minutes:15,energy:0})"),true);assert.equal(a.run("weeklyTaskProgress(state.tasks[0])"),'本周 1/2 次');
 assert.equal(a.run("complete('quota',{minutes:15,energy:0})"),undefined);assert.equal(a.run('state.completions'),initial.completions+1);assert.match(a.run('timelineHome()'),/打扫卫生/);
 a.run("setDay('2026-12-16');todayPendingDay=date()");assert.match(a.run('todayPendingSummary()'),/本周 1\/2 次/);assert.equal(a.run("agendaGapTasks(date()).some(t=>t.id==='quota')"),true);
 const before=a.json('state'),raw=a.storage.get('lifequest-v1');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("complete('quota',{minutes:15,energy:0})"),false);assert.deepEqual(a.json('state'),before);assert.equal(a.storage.get('lifequest-v1'),raw);assert.match(a.run('todayPendingSummary()'),/本周 1\/2 次/);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("complete('quota',{minutes:15,energy:0})"),true);
 assert.equal(a.run("weeklyTaskProgress(state.tasks[0])"),'本周 2/2 次');assert.doesNotMatch(a.run('todayPendingSummary()'),/打扫卫生/);
 assert.equal(a.run("scheduledToday(state.tasks[0],'2026-12-17')"),false);const redeemed=a.json('state');assert.equal(a.run("undoCompletion('quota',completionRecord(state.tasks[0]).id)"),true);assert.equal(a.run("weeklyTaskProgress(state.tasks[0])"),'本周 1/2 次');assert.match(a.run('todayPendingSummary()'),/打扫卫生/);
 assert.equal(a.run("complete('quota',{minutes:15,energy:0})"),true);assert.equal(a.run('state.completions'),redeemed.completions);
 const restored=app(JSON.parse(a.storage.get('lifequest-v1')));assert.equal(restored.run('valid(state)'),true);assert.equal(restored.run("weeklyTaskProgress(state.tasks[0],'2026-12-17')"),'本周 2/2 次');assert.equal(restored.run("state.tasks[0].occurrenceTimes['2026-12-14']"),'09:30');
 a.run("setDay('2026-12-17');todayPendingDay=date()");assert.equal(a.run("taskToday(state.tasks[0])"),false);assert.equal(a.run("complete('quota',{minutes:15,energy:0})"),undefined);assert.equal(a.run("saveTaskSchedule('quota','09:00',15)"),false);assert.doesNotMatch(a.run('todayPendingSummary()'),/打扫卫生/);
 a.run("setDay('2026-12-21');todayPendingDay=date()");assert.equal(a.run("weeklyTaskProgress(state.tasks[0])"),'本周 0/2 次');assert.match(a.run('todayPendingSummary()'),/打扫卫生/);
 a.run("setDay('2026-12-28');todayPendingDay=date()");assert.equal(a.run("weeklyTaskProgress(state.tasks[0])"),'本周 0/2 次');assert.equal(a.run("weeklyTaskDays(state.tasks[0]).size"),0);assert.match(a.run('todayPendingSummary()'),/打扫卫生/);
});

test('weekly quota honors distinct completion days, not focus records, future records or duplicated logs',()=>{
 const a=app();a.run("var t={repeat:'weeklyCount',weeklyTarget:2,id:'q',done:'2026-12-15'};state.log=[{type:'task',taskId:'q',date:'2026-12-14'},{type:'task',taskId:'q',date:'2026-12-14'},{type:'task',taskId:'q',date:'2026-12-15'},{type:'focus',taskId:'q',date:'2026-12-16'},{type:'task',taskId:'other',date:'2026-12-17'},{type:'task',taskId:'q',date:'2026-12-20'}]");
 assert.equal(a.run("weeklyTaskProgress(t,'2026-12-14')"),'本周 1/2 次');assert.equal(a.run("weeklyTaskProgress(t,'2026-12-17')"),'本周 2/2 次');assert.equal(a.run("scheduledToday(t,'2026-12-17')"),false);assert.equal(a.run("scheduledToday(t,'2026-12-21')"),true);assert.equal(a.run("weeklyTaskProgress(t,'2026-12-21')"),'本周 0/2 次');
});

test('optional daily behavior reference uses actual counts only, preserves weekly rules and never changes rewards',()=>{
 const a=app();a.run("state.log=[];state.behaviors=[{...bdefault(),id:'water',name:'喝水',cat:2,dailyReference:7,rules:[brule({direction:'observe',metric:'count',from:bweek()})]},{...bdefault(),id:'other',name:'另一行为',rules:[brule({direction:'observe',metric:'count',from:bweek()})]}];save()");
 const before=a.json('[state.coins,state.xp,state.completions,state.log,state.behaviors[0].rules]');
 assert.match(a.run("behaviorCard(behaviorById('water'))"),/今日 0\/7 次/);assert.doesNotMatch(a.run("behaviorCard(behaviorById('other'))"),/今日 .*\//);
 assert.equal(a.run("behaviorAdd('water')"),true);assert.equal(a.run("behaviorAdd('water',{count:3})"),true);assert.match(a.run("behaviorCard(behaviorById('water'))"),/今日 4\/7 次/);
 assert.equal(a.run("behaviorDailyProgress(behaviorById('water'),addPlanDays(date(),1))"),'今日 0/7 次');
 assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log,state.behaviors[0].rules]'),before);
 const b=app(JSON.parse(a.storage.get('lifequest-v1')));assert.equal(b.run("behaviorById('water').dailyReference"),7);assert.match(b.run("behaviorCard(behaviorById('water'))"),/今日 4\/7 次/);assert.equal(b.run("behaviorById('other').dailyReference"),undefined);
 a.run("behaviorForm('water')");let html=a.run("el('modal').innerHTML");assert.match(html,/name="dailyReference"[^>]*value="7"/);assert.match(html,/data-behavior-rewards hidden/);
 a.run("var form={elements:{name:{value:'喝水'},icon:{value:'💧'},cat:{value:'2'},metric:{value:'count'},direction:{value:'observe'},dailyReference:{value:'5'}}}");
 const submit="el('behaviorform').onsubmit({preventDefault(){},target:form})",modal=a.run("el('modal').innerHTML"),prior=a.json('state');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 a.run(submit);assert.deepEqual(a.json('state'),prior);assert.equal(a.run("el('modal').innerHTML"),modal);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run(submit);assert.equal(a.run("behaviorById('water').dailyReference"),5);assert.match(a.run("behaviorCard(behaviorById('water'))"),/今日 4\/5 次/);
 a.run("behaviorForm('water');form.elements.dailyReference.value=''");a.run(submit);assert.equal(a.run("behaviorById('water').dailyReference"),undefined);assert.doesNotMatch(a.run("behaviorCard(behaviorById('water'))"),/今日 [0-9]+\//);assert.deepEqual(a.json('[state.coins,state.xp,state.completions,state.log,state.behaviors[0].rules]'),before);
});

test('compact behavior entry shows only primary metric, reference and optional details; edit exposes deletion',()=>{
 const a=app();
 a.run("var day=date(),b={...bdefault(),id:'water',name:'喝水',dailyReference:7,rules:[brule({from:bweek(day),metric:'count'})]};state.behaviors=[b];behaviorAdd(b.id,{count:4});behaviorRecordForm(b.id)");
 let html=a.run("el('modal').innerHTML");
 assert.match(html,/sheet behavior-entry-sheet/);
 assert.match(html,/data-entry-primary><div[^>]*data-entry-metric="count"/);
 assert.match(html,/今日 4\/7 次 已记录/);
 assert.match(html,/<details class="behavior-entry-more" >/);
 assert.match(html,/减少一次/);assert.match(html,/增加一次/);
 assert.match(html,/data-entry-extras><div[^>]*data-entry-metric="minutes"/);
 assert.doesNotMatch(html,/class="primary full"/);
 assert.doesNotMatch(html,/删除记录/);
 a.run("var form={elements:{count:{value:'1'}}};behaviorRecordStep(form,-1)");assert.equal(a.run('form.elements.count.value'),1);
 a.run("behaviorRecordStep(form,1)");assert.equal(a.run('form.elements.count.value'),2);
 a.run("form.elements.count.value='10000';behaviorRecordStep(form,1)");assert.equal(a.run('form.elements.count.value'),10000);
 a.run("behaviorRecordForm(b.id,b.entries[0].id)");html=a.run("el('modal').innerHTML");assert.match(html,/behaviorDeleteFromForm/);
 a.run("b.rules=[brule({from:bweek(day),metric:'minutes'})];behaviorRecordForm(b.id)");html=a.run("el('modal').innerHTML");
 assert.match(html,/data-entry-primary><div[^>]*data-entry-metric="minutes"/);assert.doesNotMatch(html,/今日 4\/7/);
 a.run("b.rules=[brule({from:bweek(day),metric:'quantity'})];behaviorRecordForm(b.id)");html=a.run("el('modal').innerHTML");assert.match(html,/data-entry-primary><div[^>]*data-entry-metric="quantity"/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.behavior-entry-actions>button\{width:auto;min-height:36px;height:36px/);
 assert.match(css,/\.behavior-history-delete\.ghost\{[^}]*width:36px;height:36px/);
});
test('behavior history groups days, hides zero secondary metrics, keeps locked and linked records read-only',()=>{
 const a=app();
 a.run("var day=date(),y=addPlanDays(day,-1),old=addPlanDays(day,-8),b={...bdefault(),id:'water',name:'喝水',created:old,dailyReference:7,rules:[brule({from:bweek(old),metric:'count'})]};state.behaviors=[b];state.log=[];behaviorAdd(b.id,{count:2});behaviorAdd(b.id,{count:2});behaviorAdd(b.id,{day:y,count:3});behaviorAdd(b.id,{day:old});b.reviews=[{week:bweek(old),linked:[]}];behaviorHistory(b.id,7,'detail')");
 let h=a.run("el('modal').innerHTML");
 assert.match(h,/sheet behavior-history-sheet/);assert.match(h,/今天<\/strong><small>4\/7 次/);assert.match(h,/昨天<\/strong><small>3 次/);
 assert.equal((h.match(/data-trace-detail="behavior-day-/g)||[]).length,3);
 assert.equal((h.match(/aria-label="删除记录"/g)||[]).length,3);
 assert.equal((h.match(/aria-label="编辑记录"/g)||[]).length,3);
 assert.match(h,/已结算/);assert.doesNotMatch(h,/0 分钟|0 个/);assert.match(h,/behavior-history-day[^>]+ open/);
 const action=Number(h.match(/recordTraceInvoke\((\d+)\)/)[1]);assert.equal(a.run('recordTraceInvoke('+action+')'),true);assert.match(a.run("el('modal').innerHTML"),/编辑 · 喝水/);
 a.run('closeModal()');assert.match(a.run("el('modal').innerHTML"),/记录明细/);
 a.run("var linked={id:'linked',day,count:1,minutes:0,quantity:0,linked:true,title:'自动记录',source:'任务'}");
 h=a.run("behaviorHistoryDetail(b,[linked],7,'detail',30)");assert.match(h,/随原记录更新/);assert.doesNotMatch(h,/behaviorDeleteEntry|编辑记录/);
});
test('behavior deletion through history and edit is transactional, updates daily totals and linked EP, preserves window on cancellation or failure',()=>{
 const a=app();
 a.run("var d=date(),b={...bdefault(),id:'water',name:'喝水',dailyReference:7};state.behaviors=[b];state.log=[];behaviorAdd(b.id,{count:3,energy:2});behaviorAdd(b.id,{count:1});var eid=b.entries[0].id,other=b.entries[1].id;behaviorHistory(b.id,7,'detail')");
 const raw=a.storage.get('lifequest-v1'),prior=a.json('state'),modal=a.run("el('modal').innerHTML"),save=a.context.localStorage.setItem;
 a.context.confirm=()=>false;assert.equal(a.run("behaviorDeleteEntry('water',eid,7,'detail')"),false);assert.deepEqual(a.json('state'),prior);
 a.context.confirm=()=>true;a.context.localStorage.setItem=()=>{throw Error('quota')};
 assert.equal(a.run("behaviorDeleteEntry('water',eid,7,'detail')"),false);assert.equal(a.run("el('modal').innerHTML"),modal);assert.deepEqual(a.json('state'),prior);assert.equal(a.storage.get('lifequest-v1'),raw);
 a.context.localStorage.setItem=save;assert.equal(a.run("behaviorDeleteEntry('water',eid,7,'detail')"),true);
 assert.match(a.run("el('modal').innerHTML"),/1\/7 次/);assert.equal(a.run('state.log.length'),0);
 a.run("behaviorRecordForm('water',other)");const edit=a.run("el('modal').innerHTML");
 a.context.localStorage.setItem=()=>{throw Error('quota')};assert.equal(a.run("behaviorDeleteFromForm('water',other)"),false);assert.equal(a.run("el('modal').innerHTML"),edit);
 a.context.localStorage.setItem=save;assert.equal(a.run("behaviorDeleteFromForm('water',other)"),true);assert.equal(a.run("behaviorById('water').entries.length"),0);assert.equal(a.run("behaviorDailyProgress(behaviorById('water'))"),'今日 0/7 次');
});

test('permanent behavior deletion removes only owned observations and links while preserving independent activity and settled rewards',()=>{
 const a=app();
 a.run("var day=date(),old=addPlanDays(day,-14),b={...bdefault(),id:'water',name:'喝水',created:old,dailyReference:7},other={...bdefault(),id:'read',name:'阅读'},p={...journeyDefault('test'),id:'goal',goalType:'ongoing',goalMinutes:60};state.behaviors=[b,other];state.journeys=[p];state.log=[];state.tasks=[{...quickTaskDraft('task',15),id:'task',done:'',behaviorIds:['water','read'],completionDraft:{behaviorIds:['water','read'],minutes:15}},{...quickTaskDraft('unlinked',15),id:'unlinked',done:''}];state.deletedTasks=[{task:{...quickTaskDraft('deleted',10),id:'trash',done:'',behaviorIds:['water'],completionDraft:{behaviorIds:['water'],minutes:10}},deletedAt:Date.now(),index:0}];behaviorAdd('water',{minutes:20,energy:2,note:'water note',linkedJourneyId:'goal'});behaviorAdd('read',{minutes:5,energy:-1});var owned=b.entries[0].logId,kept=other.entries[0].logId;state.log.push({id:'tasklog',type:'task',taskId:'task',text:'task completion',date:day,cat:4,minutes:15,energy:-1,coins:10,xp:5,behaviorIds:['water','read']},{id:'focuslog',type:'focus',text:'focus',date:day,cat:4,minutes:10,coins:0,xp:4,behaviorIds:['water']},{id:'energylog',type:'energy_event',text:'independent energy',date:day,cat:4,minutes:0,energy:1,coins:0,xp:0,behaviorIds:['water','read']},{id:'emptyenergy',type:'energy_event',text:'standalone',date:day,cat:4,energy:0,coins:0,xp:0,behaviorIds:['water']},{id:'settled',type:'behavior_week',text:'行为周度结算 · 喝水',date:day,cat:3,coins:10,xp:5,behaviorId:'water',behaviorWeek:bweek(old)});b.reviews=[{week:bweek(old),status:'maintained',value:4,previous:3,metric:'count',coins:10,xp:5,logId:'settled',linked:[]}];state.coins=0;state.xp=20;save()");
 assert.equal(a.run("journeyDailyMinutes(p)"),20);
 const before=a.json('[state.coins,state.xp,state.attr,state.completions,state.focusMinutes]'),independent=a.json("state.log.filter(l=>['tasklog','focuslog','energylog','emptyenergy',kept].includes(l.id))"),originalTask=a.json("state.tasks[0]");
 assert.equal(a.run("behaviorDeleteApply('water')"),true);
 assert.deepEqual(a.json("state.behaviors.map(b=>b.id)"),['read']);assert.equal(a.run("state.log.some(l=>l.id===owned)"),false);
 const after=a.json("state.log.filter(l=>['tasklog','focuslog','energylog','emptyenergy',kept].includes(l.id))");
 assert.deepEqual(after,independent.map(l=>Array.isArray(l.behaviorIds)?{...l,behaviorIds:l.behaviorIds.filter(v=>v!=='water')}:l));
 assert.deepEqual(a.json("state.tasks[0]"),{...originalTask,behaviorIds:['read'],completionDraft:{...originalTask.completionDraft,behaviorIds:['read']}});
 assert.deepEqual(a.json("state.deletedTasks[0].task.behaviorIds"),[]);assert.deepEqual(a.json("state.deletedTasks[0].task.completionDraft.behaviorIds"),[]);
 assert.equal(a.run("Object.hasOwn(state.tasks[1],'behaviorIds')"),false);
 assert.deepEqual(a.json('[state.coins,state.xp,state.attr,state.completions,state.focusMinutes]'),before);
 assert.deepEqual(a.json("state.log.find(l=>l.id==='settled')"),{id:'settled',type:'behavior_week',text:'行为周度结算 · 已删除行为',date:a.run('day'),cat:3,coins:10,xp:5});
 assert.equal(a.run("journeyDailyMinutes(p)"),0);assert.equal(a.run("valid(state)"),true);
 assert.equal(a.run("behaviorDeleteApply('water')"),false);
 const restored=app(JSON.parse(a.storage.get('lifequest-v1')));assert.equal(restored.run("behaviorById('water')"),undefined);assert.equal(restored.run("state.log.find(l=>l.id==='settled').xp"),5);assert.equal(restored.run('valid(state)'),true);
});
test('permanent behavior deletion requires confirmation, retains modal and data on save failure, and works from archived list',()=>{
 const a=app();
 a.run("var b={...bdefault(),id:'water',name:'喝水',dailyReference:7};state.behaviors=[b];behaviorAdd(b.id,{count:4,energy:1});behaviorForm(b.id)");
 const modal=a.run("el('modal').innerHTML"),prior=a.json('state'),raw=a.storage.get('lifequest-v1'),setter=a.context.localStorage.setItem;
 assert.match(modal,/归档行为/);assert.match(modal,/删除行为/);assert.match(modal,/behaviorDelete\('water'\)/);assert.match(modal,/永久删除观察记录/);
 a.context.confirm=()=>false;assert.equal(a.run("behaviorDelete('water')"),false);assert.deepEqual(a.json('state'),prior);assert.equal(a.run("el('modal').innerHTML"),modal);
 let message='';a.context.confirm=m=>(message=m,true);
 a.context.localStorage.setItem=()=>{throw Error('quota')};assert.equal(a.run("behaviorDelete('water')"),false);assert.match(message,/永久删除「喝水」/);assert.match(message,/不可撤销/);
 assert.deepEqual(a.json('state'),prior);assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),modal);
 assert.equal(a.run("behaviorToggleArchive('water')"),false);assert.deepEqual(a.json('state'),prior);
 a.context.localStorage.setItem=setter;assert.equal(a.run("behaviorToggleArchive('water')"),true);
 a.run("behaviorArchive()");assert.match(a.run("el('modal').innerHTML"),/behaviorDelete\('water',true\)/);
 assert.equal(a.run("behaviorDelete('water',true)"),true);assert.equal(a.run("state.behaviors.length"),0);assert.match(a.run("el('modal').innerHTML"),/暂无归档行为/);
});

test('focus settlement mood maps explicit reasons, permits edits and retains same-reason choice',()=>{
 const a=app();
 assert.deepEqual(a.json("['distracted','rest','done','interrupt','actual','correct'].map(focusEndMoodDefault)"),['分心','疲惫','','','','']);
 a.run("var mood={value:'',dataset:{}},buttons=['心流','专注','分心','疲惫'].map(v=>({dataset:{mood:v},setAttribute(k,v){this[k]=v}})),form={elements:{mood},querySelectorAll:()=>buttons};focusEndMoodSync(form,'distracted')");
 assert.equal(a.run('mood.value'),'分心');assert.equal(a.run("buttons[2]['aria-pressed']"),'true');
 a.run("mood.value='专注';focusEndMoodSync(form,'distracted')");assert.equal(a.run('mood.value'),'专注');
 a.run("focusEndMoodSync(form,'rest')");assert.equal(a.run('mood.value'),'疲惫');
 a.run("focusEndMoodSync(form,'interrupt')");assert.equal(a.run('mood.value'),'');
 a.run("mood.value='心流';focusEndMoodSync(form,'done')");assert.equal(a.run('mood.value'),'心流');
});
test('single focus settlement saves mood note and optional journey quantity atomically without opening a second record form',()=>{
 const a=app();a.run("state.log=[];state.tasks=[];state.timer.duration=25;state.timer.remaining=300;state.timer.end=null;state.timer.sessionPausedAt=Date.now();state.timer.sessionStartedAt=state.timer.sessionPausedAt-1200000;state.timer.task='';state.timer.journeyId=state.journeys[0].id;state.journeys[0].goalType='completion';state.journeys[0].total=10;state.timer.noteDraft='已有草稿';save();focusEndForm()");
 const modal=a.run("el('modal').innerHTML"),before=a.json('state'),raw=a.storage.get('lifequest-v1');
 assert.match(modal,/专注状态/);assert.match(modal,/专注随记/);assert.match(modal,/已有草稿/);assert.match(modal,/name="quantity"/);
 a.context.FormData=class{get(k){return k==='reason'?'rest':null}};
 const submit="el('focusend').onsubmit({preventDefault(){},target:{elements:{mood:{value:'专注'},note:{value:'改写的随记'},quantity:{value:'2'}}}})";
 a.context.localStorage.setItem=()=>{throw Error('quota')};a.run(submit);assert.deepEqual(a.json('state'),before);assert.equal(a.run("el('modal').innerHTML"),modal);assert.equal(a.storage.get('lifequest-v1'),raw);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run(submit);a.run(submit);
 assert.equal(a.run('state.log.length'),1);assert.equal(a.run('state.log[0].focusMood'),'专注');assert.equal(a.run('state.log[0].note'),'改写的随记');assert.equal(a.run('state.log[0].notePending'),false);assert.equal(a.run('state.journeys[0].records.at(-1).quantity'),2);assert.match(a.run("el('modal').innerHTML"),/关键词确认/);a.run('imprintReviewFinish(true)');assert.equal(a.run("el('modal').innerHTML"),'');
 a.run('focusNoteForm(state.log[0].id)');assert.match(a.run("el('modal').innerHTML"),/改写的随记/);assert.match(a.run("el('modal').innerHTML"),/name="mood" value="专注"/);
});

test('scheduled task timeline keeps only saved focus time; task details retain actual and planned minutes',()=>{
 const a=app();a.run("var day=date(),old=addPlanDays(day,-1);state.tasks=[{id:'writing',...quickTaskDraft('感谢致辞',30),planDay:day,planTime:'17:02',done:''},{id:'words',...quickTaskDraft('百词斩',15),planDay:day,planTime:'22:01',done:day},{id:'other',...quickTaskDraft('整理',10),planDay:day,planTime:'10:00',done:day},{id:'pending',...quickTaskDraft('阅读',35),planDay:day,planTime:'11:00',done:''}];state.log=[{type:'focus',taskId:'writing',date:day,minutes:69},{type:'focus',taskId:'words',date:day,minutes:20},{id:'wordlog',type:'task',taskId:'words',date:day,minutes:24,text:'百词斩',cat:1,energy:-0.9},{id:'otherlog',type:'task',taskId:'other',date:day,minutes:12,text:'整理',cat:1,energy:0},{type:'focus',taskId:'words',date:old,minutes:7},{id:'oldwords',type:'task',taskId:'words',date:old,minutes:15,text:'百词斩',cat:1}]");
 const before=a.json('state'),row=i=>a.run('agendaTaskContent(state.tasks['+i+'],{rail:true})');
 for(const [i,m] of [[0,69],[1,20]]){const h=row(i);assert.ok(h.includes('专注 '+m+' 分钟'));assert.doesNotMatch(h,/agenda-duration|未记录/);}
 assert.match(row(1),/agenda-done/);assert.match(row(1),/-0\.9 EP/);
 assert.match(row(2),/class="agenda-duration">12 分钟/);assert.match(row(3),/class="agenda-duration">35 分钟/);
 const history=a.run("historyTaskContent(state.log.find(l=>l.id==='oldwords'),true)");assert.match(history,/专注 7 分钟/);assert.doesNotMatch(history,/agenda-duration|未记录/);
 assert.equal(a.run("agendaCompactDuration(20,20,true)"),'');assert.equal(a.run("agendaCompactDuration(null,20,true)"),'');
 assert.equal(a.run("plannedMinutes(state.tasks[1],day)"),15);assert.equal(a.run("state.log.find(l=>l.id==='wordlog').minutes"),24);assert.deepEqual(a.json('state'),before);
});
test('focus end preview aligns both tomato icons with their reward numbers without wallet sizing',()=>{
 const a=app(),h=a.run('focusEndRewardPreview(20,true)');
 assert.ok(h.includes('<span>普通番茄</span><strong>'+a.run('tomatoIcon()')+' +'));
 assert.ok(h.includes('<span>毒番茄</span><strong>'+a.run('poisonIcon()')+' +1</strong>'));
 assert.doesNotMatch(h,/class="poison-count"/);
 assert.match(a.run('focusTomatoBalances()'),/class="poison-count"/);
});


test('home journey switch drag follows the actual centered CSS travel, keeping legacy fallback',()=>{
 const a=app();
 assert.equal(a.run("journeySwitchTravel({clientWidth:122},{offsetWidth:24})"),69);
 a.context.getComputedStyle=()=>({getPropertyValue:()=> '76px'});
 assert.equal(a.run("journeySwitchTravel({clientWidth:122},{offsetWidth:18})"),76);
 a.run("var pos='',btn={getAttribute:()=> 'true',querySelector:s=>s.includes('track')?{clientWidth:122}:{offsetWidth:18},classList:{add(){},remove(){}},style:{setProperty(k,v){pos=v},removeProperty(){}},setPointerCapture(){}};journeySwitchDown({button:0,pointerId:2,clientX:0,clientY:0},btn);journeySwitchMove({pointerId:2,clientX:100,clientY:0},btn)");
 assert.equal(a.run('pos'),'76px');
 a.context.getComputedStyle=()=>({getPropertyValue:()=> '71px'});
 assert.equal(a.run("journeySwitchTravel({clientWidth:122},{offsetWidth:18})"),71);
});


test('behavior task observation credits focus when completion has no duration and follows source edits',()=>{
 const a=app();
 a.run("var day=date(),b={...bdefault(),id:'read',links:[{from:day,config:blConfig({sources:['task','focus'],tasks:['readtask']})}]};state.behaviors=[b];state.journeys=[];state.tasks=[];state.log=[{id:'taskdone',type:'task',taskId:'readtask',text:'阅读',date:day,cat:4,minutes:0},{id:'focusone',type:'focus',taskId:'readtask',text:'阅读',date:day,cat:4,minutes:25},{id:'focustwo',type:'focus',taskId:'readtask',text:'阅读',date:day,cat:4,minutes:15}]");
 assert.deepEqual(a.json("[behaviorSum(b,day,day,'count'),behaviorSum(b,day,day,'minutes'),reflectElements(day,day).totalMinutes]"),[1,40,40]);
 a.run("state.log[1].minutes=30");assert.equal(a.run("behaviorSum(b,day,day,'minutes')"),45);
 a.run("state.log.splice(2,1)");assert.equal(a.run("behaviorSum(b,day,day,'minutes')"),30);
 a.run("state.log[0].minutes=20");assert.deepEqual(a.json("[behaviorSum(b,day,day,'minutes'),reflectElements(day,day).totalMinutes]"),[20,20]);
 a.run("b.links[0].config=blConfig({sources:['task'],tasks:['readtask']});state.log[0].minutes=0");assert.equal(a.run("behaviorSum(b,day,day,'minutes')"),30);
 a.run("state.log[0].behaviorIds=['read'];b.links=[]");assert.equal(a.run("behaviorSum(b,day,day,'minutes')"),30);
});
test('behavior task duration includes reliably separate focus intervals only once',()=>{
 const a=app();a.run("var day=date(),at=h=>+new Date(day+'T'+h+':00'),now0=Date.now;Date.now=()=>at('18:00');var b={...bdefault(),id:'read',links:[{from:day,config:blConfig({sources:['task','focus'],tasks:['readtask']})}]};state.behaviors=[b];state.tasks=[];state.journeys=[];state.log=[{id:'taskdone',type:'task',taskId:'readtask',text:'阅读',date:day,cat:4,minutes:0},{id:'focusone',type:'focus',taskId:'readtask',text:'阅读',date:day,cat:4,minutes:30,sessionStartedAt:at('09:00'),sessionEndedAt:at('09:30')},{id:'focustwo',type:'focus',taskId:'readtask',text:'阅读',date:day,cat:4,minutes:30,sessionStartedAt:at('09:15'),sessionEndedAt:at('09:45')},{id:'focusthree',type:'focus',taskId:'readtask',text:'阅读',date:day,cat:4,minutes:15}]");
 try{
 assert.equal(a.run("behaviorSum(b,day,day,'minutes')"),60);
 a.run("state.log[0].minutes=30;state.log[0].actualPlacement={start:at('09:00'),end:at('09:30')}"); 
 assert.equal(a.run("reflectInvestmentRange(state.log[0])!==null"),true);
 assert.deepEqual(a.json("[behaviorSum(b,day,day,'count'),behaviorSum(b,day,day,'minutes'),reflectElements(day,day).totalMinutes]"),[1,45,45]);
 a.run("state.log[2].sessionStartedAt=at('10:00');state.log[2].sessionEndedAt=at('10:30')");
 assert.equal(a.run("behaviorSum(b,day,day,'minutes')"),60);
 }finally{a.run("Date.now=now0")}
});
test('behavior link rule save failure leaves the form open, rolls back, and retries on current state',()=>{
 const a=app();a.run("var b={...bdefault(),id:'read',name:'阅读'};state.behaviors=[b];behaviorLinkForm('read');var form=el('behaviorlink'),submit=form.onsubmit,oldSave=save,oldClose=closeModal,closed=0;closeModal=()=>{closed++};FormData=class{getAll(k){return k==='source'?['task']:k==='tasks'?['readtask']:[]}get(){return 'any'}has(){return false}};var event={preventDefault(){},target:form};save=()=>false");
 const before=a.json('state');a.run('submit(event)');assert.deepEqual(a.json('state'),before);assert.equal(a.run('closed'),0);
 a.run('save=oldSave;submit(event)');assert.equal(a.run('closed'),1);assert.deepEqual(a.json("blCurrent(behaviorById('read')).tasks"),['readtask']);
});


test('cloud restore detaches old head before replacement and failed new binding stays unbound across reload',()=>{
 const a=app();a.run("var old='a'.repeat(32),rev='b'.repeat(32),next={...JSON.parse(JSON.stringify(state)),coins:13};driveSetBase(old);state.coins=99;save()");
 const before=a.storage.get('lifequest-v1');
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1-drive-base'&&v==='b'.repeat(32))throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run('driveApplyRestore(next,rev)'),false);assert.equal(a.run('state.coins'),13);assert.equal(a.run('driveBase()'),'');assert.equal(a.run('driveAutoBlocked'),true);assert.equal(a.run('driveRecoveryHistory()[0].raw'),before);
 const reload=app(JSON.parse(a.storage.get('lifequest-v1')));reload.storage.set('lifequest-v1-drive-base',a.storage.get('lifequest-v1-drive-base'));assert.equal(reload.run('driveBase()'),'');
 assert.equal(reload.run("driveAutoDecision(driveGraph([{id:'head',appProperties:{rev:'a'.repeat(32),p:''}}]),driveBase(),false)"),'unbound');
});
test('cloud restore refuses replacement if old binding cannot be cleared and rolls it back on failed primary write',()=>{
 const a=app();a.run("var old='a'.repeat(32),rev='b'.repeat(32),next={...JSON.parse(JSON.stringify(state)),coins:13};driveSetBase(old);save()");
 const before=a.storage.get('lifequest-v1');
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1-drive-base')throw Error('quota');a.storage.set(k,v)};
 assert.throws(()=>a.run('driveApplyRestore(next,rev)'),/解除旧云版本绑定/);assert.equal(a.storage.get('lifequest-v1'),before);assert.equal(a.run('driveBase()'),'a'.repeat(32));
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.throws(()=>a.run('driveApplyRestore(next,rev)'),/无法写入/);assert.equal(a.storage.get('lifequest-v1'),before);assert.equal(a.run('driveBase()'),'a'.repeat(32));
});
test('local import must safely detach a cloud base before replacing local records',async()=>{
 const a=app();a.run("driveSetBase('a'.repeat(32));save();var next={...JSON.parse(JSON.stringify(state)),coins:13},file={text:async()=>JSON.stringify(next)}");
 const before=a.storage.get('lifequest-v1');
 a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1-drive-base')throw Error('quota');a.storage.set(k,v)};
 assert.equal(await a.run('importData(file)'),false);assert.equal(a.storage.get('lifequest-v1'),before);assert.equal(a.run('driveBase()'),'a'.repeat(32));
});
test('old account list and snapshot bodies cannot return results after a connection switch',async()=>{
 const a=app();a.run("var release,old='a'.repeat(32),f={id:'oldfile',appProperties:{rev:old,p:''}},snapshot=driveSnapshot(state,old,[]);driveSession.token='old';driveSession.expires=Date.now()+60000;fetch=async()=>({ok:true,json:()=>new Promise(resolve=>{release=resolve})})");
 const list=a.run('driveList(driveSession.generation)');await new Promise(resolve=>setImmediate(resolve));
 a.run("driveDisconnect();driveSession.token='new';driveSession.expires=Date.now()+60000;driveSession.files=[{id:'newfile'}];release({files:[f]})");
 await assert.rejects(list,/连接已改变/);assert.equal(a.run('driveSession.files[0].id'),'newfile');
 a.run("fetch=async()=>({ok:true,text:()=>new Promise(resolve=>{release=resolve})})");
 const read=a.run("driveRead({id:'oldfile',rev:old,parents:[]},driveSession.generation)");await new Promise(resolve=>setImmediate(resolve));
 a.run("driveDisconnect();release(JSON.stringify(snapshot))");await assert.rejects(read,/连接已改变/);
});
test('delayed automatic download cannot apply an old account snapshot after disconnect',async()=>{
 const a=app();a.run("var r1='1'.repeat(32),r2='2'.repeat(32),file=(rev,p)=>({id:rev,appProperties:{rev,p:p.join(',')}}),cloud=[file(r1,[]),file(r2,[r1])],remote={...JSON.parse(JSON.stringify(state)),coins:22},release;driveSetBase(r1);save();driveAutoRemember(r1,state);driveSession.token='old';driveSession.expires=Date.now()+60000;driveList=async()=>driveGraph(cloud);driveRead=()=>new Promise(resolve=>{release=resolve})");
 const before=a.storage.get('lifequest-v1'),pending=a.run('driveAutoSync(true)');await new Promise(resolve=>setImmediate(resolve));
 a.run('driveDisconnect();release(remote)');await pending;assert.equal(a.storage.get('lifequest-v1'),before);assert.equal(a.run('state.coins'),0);assert.equal(a.run('driveBase()'),'1'.repeat(32));
});
test('auto guard rejects an unsaved in-memory snapshot even when the on-disk value still matches',()=>{
 const a=app();a.run("var r1='a'.repeat(32);driveSetBase(r1);localStorage.setItem(KEY+'-drive-auto','1');save();state.coins++");
 assert.equal(a.run('driveAutoGuard(JSON.stringify(state),r1)'),false);
});
test('manual cloud upload cannot rebind another window’s saved data after its own upload completes',async()=>{
 const a=app();a.run("var old='a'.repeat(32),rev='b'.repeat(32),cloud=[{id:old,appProperties:{rev:old,p:''}}],release;driveSetBase(old);save();driveSession.token='valid';driveSession.expires=Date.now()+60000;driveList=async()=>driveGraph(cloud);driveWrite=()=>new Promise(resolve=>{release=resolve})");
 const pending=a.run('drivePublish()');await new Promise(resolve=>setImmediate(resolve));
 const other=JSON.parse(a.storage.get('lifequest-v1'));other.coins=73;a.storage.set('lifequest-v1',JSON.stringify(other));
 a.run('release(rev)');await pending;assert.equal(a.run('driveBase()'),'a'.repeat(32));assert.equal(a.run('driveAutoBlocked'),true);assert.equal(JSON.parse(a.storage.get('lifequest-v1')).coins,73);
});


test('historical summary opens the original completed journey ticket for the selected date without mutating records',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-8);state.rhythm.days[d]={wakeTime:'07:10',sleepTime:'00:10',sleepNextDay:true,journeyNote:'值得铭记',initial:30,cap:50,adjust:0};state.log=[{id:'readlog',type:'task',text:'阅读',date:d,coins:130,xp:106,cat:1,minutes:30}]");
 const before=a.json('state'),html=a.run('historyTimeline(d)');
 assert.match(html,/history-summary history-ticket-link/);assert.match(html,/class="history-ticket-open"/);assert.ok(html.includes("journeyClosedModal('"+a.run('d')+"')"));
 assert.equal(a.run('journeyClosedModal(d)'),true);
 const ticket=a.run("el('modal').innerHTML");
 assert.match(ticket,/旅程车票/);assert.ok(ticket.includes(a.run('d').replace(/-/g,'.')));assert.match(ticket,/07:10/);assert.match(ticket,/00:10/);assert.match(ticket,/次日/);assert.match(ticket,/17h/);assert.match(ticket,/\+130/);assert.match(ticket,/\+106 XP/);assert.match(ticket,/值得铭记/);
 assert.doesNotMatch(ticket,/重新开启旅程|昨日旅程已结束/);assert.match(ticket,/修改时间\/随记/);assert.deepEqual(a.json('state'),before);
 a.run("state.log[0].coins=20;state.log[0].xp=10;journeyClosedModal(d)");assert.match(a.run("el('modal').innerHTML"),/\+20/);assert.match(a.run("el('modal').innerHTML"),/\+10 XP/);
});
test('ticket entry only exists for completed journeys and provides editing for recorded history',()=>{
 const a=app();a.run("var yesterday=addPlanDays(date(),-1),old=addPlanDays(date(),-5),future=addPlanDays(date(),1);state.rhythm.days[yesterday]={wakeTime:'07:00',sleepTime:'22:00'};state.rhythm.days[old]={wakeTime:'07:00'};state.rhythm.days[future]={wakeTime:'07:00',sleepTime:'22:00'}");
 assert.doesNotMatch(a.run('historyTimeline(old)'),/history-ticket-open/);assert.equal(a.run('journeyClosedModal(old)'),false);assert.equal(a.run('journeyClosedModal(future)'),false);
 assert.match(a.run('historyTimeline(yesterday)'),/history-ticket-open/);assert.equal(a.run('journeyClosedModal(yesterday)'),true);let h=a.run("el('modal').innerHTML");assert.match(h,/昨日旅程已结束/);assert.match(h,/修改时间\/随记/);assert.doesNotMatch(h,/重新开启旅程/);
 a.run("state.rhythm.days[date()]={wakeTime:'07:00',sleepTime:'22:00'};journeyClosedModal()");h=a.run("el('modal').innerHTML");assert.match(h,/今日旅程已结束/);assert.match(h,/重新开启旅程/);
});


test('historical journey dates can be corrected with cross-midnight and adjacent-date validation without touching activity data',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-8),prev=addPlanDays(d,-1),next=addPlanDays(d,1);state.rhythm.days[prev]={initial:30,cap:50,wakeTime:'08:00',sleepTime:'02:00',sleepNextDay:true};state.rhythm.days[d]={initial:25,cap:50,wakeTime:'07:00',sleepTime:'23:00',journeyNote:'旧随记'};state.rhythm.days[next]={initial:30,cap:50,wakeTime:'06:00'};save()");
 const before=a.json('[state.log,state.coins,state.xp,state.completions,state.rhythm.days[prev],state.rhythm.days[next]]');
 assert.equal(a.run("setJourneyBoundary(d,'01:30','22:00')"),false);
 assert.equal(a.run("setJourneyBoundary(d,'07:30','06:10',true)"),false);
 assert.equal(a.run("setJourneyBoundary(d,'07:30','07:40',true)"),false);
 assert.equal(a.run("setJourneyBoundary(d,'07:30','01:30',true,'新的随记')"),true);
 assert.equal(a.run('journeyBoundaryStats(d).minutes'),1080);assert.equal(a.run('dailyJourney(d).next'),true);assert.equal(a.run('dailyJourney(d).note'),'新的随记');assert.equal(a.run('state.rhythm.days[d].initial'),25);
 assert.deepEqual(a.json('[state.log,state.coins,state.xp,state.completions,state.rhythm.days[prev],state.rhythm.days[next]]'),before);
 assert.match(a.run('historyTimeline(d)'),/journey-marker-edit/);assert.match(a.run('journeyTicket(d)'),/18h/);
 assert.equal(a.run("setJourneyBoundary(addPlanDays(date(),1),'08:00','21:00')"),false);
 assert.equal(a.run("setJourneyBoundary(addPlanDays(d,-10),'08:00','21:00')"),false);
});
test('historical incomplete journey opens editing, shows quoted note and omits the redundant historical explanation',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-7);state.rhythm.days[d]={initial:30,cap:50,wakeTime:'07:00',journeyNote:'<我的随记>'};save()");
 const history=a.run('historyTimeline(d)');assert.match(history,/history-boundary-open/);assert.doesNotMatch(history,/history-ticket-open|agenda-day-note|显示已保存的任务/);
 assert.match(history,/<div class="journey-day-note"><p>“&lt;我的随记&gt;”<\/p>/);assert.match(history,/journey-marker-edit/);
 assert.equal(a.run('journeyBoundaryForm(d)'),true);const form=a.run("el('modal').innerHTML");assert.match(form,/journey-boundary-times/);assert.match(form,/次日凌晨入睡/);assert.match(form,/每日随记（选填）/);
 const raw=a.storage.get('lifequest-v1');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("setJourneyBoundary(d,'08:00','22:00',false,'修改')"),false);assert.equal(a.run('dailyJourney(d).wake'),'07:00');assert.equal(a.run('dailyJourney(d).note'),'<我的随记>');assert.equal(a.storage.get('lifequest-v1'),raw);assert.equal(a.run("el('modal').innerHTML"),form);
});
test('editing daily note from the journal rolls back failed storage instead of reporting success',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-3);state.rhythm.days[d]={initial:30,cap:50,journeyNote:'原随记'};save()");
 const raw=a.storage.get('lifequest-v1');a.context.localStorage.setItem=(k,v)=>{if(k==='lifequest-v1')throw Error('quota');a.storage.set(k,v)};
 assert.equal(a.run("lifeDailyNoteSave(d,'新随记')"),false);assert.equal(a.run('dailyJourney(d).note'),'原随记');assert.equal(a.storage.get('lifequest-v1'),raw);
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);assert.equal(a.run("lifeDailyNoteSave(d,'新随记')"),true);assert.equal(a.run('dailyJourney(d).note'),'新随记');
});

test('compact trace cards and atlas count use record types independently of wording',()=>{
 const a=app();a.run("var d=date();state.log=[{id:'traceenergy',text:'阅读',type:'energy_event',date:d,time:Date.now(),energy:1}]");
 const h=a.run("recordTraceRowsMarkup([{day:d,name:'阅读',label:reviewSampleKind(state.log[0]),value:'35 min',ref:recordTraceRef('energy_event','traceenergy')}],()=>{})");
 assert.match(h,/class="journal-list trace-record-list"/);
 assert.match(h,/class="trace-row-meta"><small>[^<]*能量事件<\/small><button[^>]*>查看原记录/);
 a.run("reviewSampleKind=()=> '不同名称';energyAtlas('week','all','average','subjective')");
 assert.match(a.run("el('modal').innerHTML"),/能量事件 1 次/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.journal-card\.trace-row\{padding:7px 10px;gap:1px/);
});
test('older behavior history remains accessible and deletion verifies ledger ownership',()=>{
 const a=app();a.run("var d=date(),b={...bdefault(),id:'water',name:'喝水',dailyReference:7};state.behaviors=[b];state.log=[];behaviorAdd(b.id,{count:1,energy:2});var eid=b.entries[0].id,logId=b.entries[0].logId;state.log.push({id:logId,type:'behavior_activity',behaviorId:'other',behaviorEntryId:eid,energy:9,date:d});for(let i=0;i<205;i++)b.entries.push({id:'old'+i,day:d,count:1,minutes:0,quantity:0,time:0});behaviorHistory(b.id,7,'detail')");
 let h=a.run("el('modal').innerHTML");assert.match(h,/查看更多（剩余 6 条）/);assert.match(h,/206\/7 次/);
 a.run("behaviorHistoryMore('water',7,'detail',30,400)");h=a.run("el('modal').innerHTML");assert.doesNotMatch(h,/查看更多/);assert.equal((h.match(/aria-label="删除记录"/g)||[]).length,206);
 a.run("recordTraceView(recordTraceRef('behavior',eid,'water'))");const prior=a.json('state'),modal=a.run("el('modal').innerHTML"),save=a.context.localStorage.setItem;
 a.context.localStorage.setItem=()=>{throw Error('quota')};assert.equal(a.run("recordTraceRemoveBehavior('water',eid)"),false);assert.deepEqual(a.json('state'),prior);assert.equal(a.run("el('modal').innerHTML"),modal);
 a.context.localStorage.setItem=save;assert.equal(a.run("recordTraceRemoveBehavior('water',eid)"),true);assert.equal(a.run("state.log.length"),1);assert.equal(a.run("state.log[0].behaviorId"),'other');
});

test('journey ticket shows a single escaped centered quote above the perforation and preserves the compact statistics',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-3);state.rhythm.days[d]={wakeTime:'07:04',sleepTime:'00:49',sleepNextDay:true,journeyNote:'<追剧啦！>\\n第二行',initial:30,cap:50};");
 const before=a.json('state'),h=a.run('journeyTicket(d)');
 assert.match(h,/<div class="journey-ticket-note"><p>“&lt;追剧啦！&gt;\n第二行”<\/p><\/div><\/div><div class="journey-ticket-perforation"/);
 assert.equal((h.match(/journey-ticket-note/g)||[]).length,1);assert.doesNotMatch(h,/每日随记|journey-day-note|每一段旅程/);
 assert.match(h,/journey-ticket-bottom"><div class="journey-day-summary"/);assert.deepEqual(a.json('state'),before);
 assert.match(a.run('journeySummary(d)'),/journey-day-note/);
 a.run("state.rhythm.days[d].journeyNote='';journeyClosedModal(d)");
 const empty=a.run("el('modal').innerHTML");assert.doesNotMatch(empty,/journey-ticket-note|每日随记/);assert.match(empty,/修改时间\/随记/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.journey-ticket-note\{margin:10px 0 0;padding:4px 0;min-width:0\}/);assert.match(css,/\.journey-ticket-note>p\{[^}]*font-size:14px;font-weight:400;[^}]*text-align:center/);assert.match(css,/\.journey-ticket-note>p\{[^}]*overflow-wrap:anywhere/);
});

test('history snapshot uses a compact left-aligned quote and keeps the ticket entry intact',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-3);state.rhythm.days[d]={wakeTime:'07:04',sleepTime:'23:00',journeyNote:'<追剧啦！>\\n第二行',initial:30,cap:50};");
 const before=a.json('state'),h=a.run('historyTimeline(d)');
 assert.match(h,/history-summary history-ticket-link/);assert.match(h,/class="history-ticket-open"/);
 assert.match(h,/<div class="journey-day-note"><p>“&lt;追剧啦！&gt;\n第二行”<\/p>/);
 assert.deepEqual(a.json('state'),before);
 a.run("state.rhythm.days[d].journeyNote=''");assert.doesNotMatch(a.run('historyTimeline(d)'),/journey-day-note/);
 a.run("state.rhythm.days[d].journeyNote='  '");assert.doesNotMatch(a.run('historyTimeline(d)'),/journey-day-note/);assert.doesNotMatch(a.run('journeyTicket(d)'),/journey-ticket-note/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.history-summary \.journey-day-note\{margin:8px 4px 0;padding:0;border:0;min-width:0\}/);assert.match(css,/\.history-summary \.journey-day-note>p\{[^}]*font-size:13px;font-weight:400;[^}]*text-align:left/);
 assert.match(css,/\.history-summary \.journey-day-note>p\{[^}]*overflow-wrap:anywhere/);
});


test('restored app icons retain dimensions, app identity and offline cache entries',()=>{
 const root=require('node:path').resolve(__dirname,'..');
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8'),sw=fs.readFileSync(require.resolve('../sw.js'),'utf8'),manifest=JSON.parse(fs.readFileSync(require.resolve('../manifest.webmanifest'),'utf8'));
 assert.equal(manifest.start_url,'./index.html');assert.equal(manifest.scope,'./');
 assert.match(html,/rel="apple-touch-icon" href="icon\.png"/);
 for(const [file,size] of [['icon.png',192],['icon512.png',512]]){
  const png=fs.readFileSync(require('node:path').join(root,file));
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);
  assert.ok(manifest.icons.some(icon=>icon.src===file&&icon.sizes===size+'x'+size&&icon.type==='image/png'));assert.ok(sw.includes("'./"+file+"'"));
 }
 assert.doesNotMatch(html+sw+JSON.stringify(manifest),/brand=seven-leaf/);
});

test('task board scheduling defaults to current local minute without writing until saved',()=>{
 const a=app();const now=new Date();now.setHours(13,47,32,0);a.context.Date=class extends Date{static now(){return +now}};
 a.run("state.tasks=[{...quickTaskDraft('阅读',30),id:'now',done:'',planDay:date(),planTime:'',planInbox:false}];state.log=[]");
 const before=a.run('JSON.stringify(state.tasks)');a.run("openTaskScheduling('now')");let html=a.run("el('modal').innerHTML");
 assert.match(html,/name="start" type="time" value="13:47"/);assert.match(html,/data-schedule-end[^>]*>14:17</);assert.equal(a.run('JSON.stringify(state.tasks)'),before);
 a.run("saveTaskSchedule('now','13:47',30)");assert.equal(a.run('state.tasks[0].planTime'),'13:47');
 now.setHours(15,5,0,0);a.run("openTaskScheduling('now')");html=a.run("el('modal').innerHTML");assert.match(html,/name="start" type="time" value="13:47"/);
});
test('task board scheduling preserves occurrence settings and previews midnight and deadline scheduling',()=>{
 const a=app();const now=new Date();now.setHours(23,50,30,0);a.context.Date=class extends Date{static now(){return +now}};
 a.run("var d=date();state.tasks=[{...quickTaskDraft('重复任务',30,'daily'),id:'repeat',done:'',occurrenceMinutes:{[d]:20},occurrenceTimes:{[d]:'09:15'}},{...quickTaskDraft('截止任务',30),id:'due',done:'',planInbox:true,deadline:addPlanDays(d,1)}];state.log=[]");
 const before=a.run('JSON.stringify(state.tasks)');a.run("openTaskScheduling('repeat')");let html=a.run("el('modal').innerHTML");
 assert.match(html,/name="start" type="time" value="09:15"/);assert.match(html,/name="minutes" type="number"[^>]*value="20"/);assert.match(html,/data-schedule-end[^>]*>09:35</);
 a.run("openTaskScheduling('due',true)");html=a.run("el('modal').innerHTML");assert.match(html,/name="start" type="time" value="23:50"/);assert.match(html,/data-schedule-end[^>]*>次日 00:20</);assert.equal(a.run('JSON.stringify(state.tasks)'),before);
});

test('completion date control stays compact and keeps native date selection and validation',()=>{
 const a=app();
 a.run("var d=addPlanDays(date(),-1);state.tasks=[{...quickTaskDraft('健身房',30,'daily'),id:'gym',done:'',energyMode:'manual',energy:-2}];state.log=[];taskCompletionForm('gym')");
 let html=a.run("el('modal').innerHTML");
 assert.match(html,/class="completion-date-control"/);
 assert.match(html,/type="date" name="completionDate" aria-label="完成日期" value="[^"]+" max="[^"]+" required onchange="changeTaskCompletionDate/);
 assert.ok(html.includes(a.run("date().replace(/^(\\d{4})-(\\d{2})-(\\d{2})$/,'$1年$2月$3日')")));
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/#taskcompletion \.completion-date-control\{[^}]*height:44px;min-height:44px/);
 assert.match(css,/#taskcompletion \.completion-date-control input\[type=date\]\{[^}]*position:absolute!important[^}]*opacity:0[^}]*height:100%!important/);
 assert.equal(a.run("changeTaskCompletionDate('gym',{form:{dataset:{completionDay:date()}},value:d})"),true);
 html=a.run("el('modal').innerHTML");
 assert.ok(html.includes(a.run("d.replace(/^(\\d{4})-(\\d{2})-(\\d{2})$/,'$1年$2月$3日')")));
 assert.equal(a.run("var dateInput={form:{dataset:{completionDay:d}},value:addPlanDays(date(),1)};changeTaskCompletionDate('gym',dateInput)"),false);
 assert.equal(a.run('dateInput.value'),a.run('d'));assert.equal(a.run('state.log.length'),0);
});
test('historical task completion is selectable from history and settles only on actual date',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),s=+new Date(d+'T09:00:00');state.tasks=[{...quickTaskDraft('昨天备课',30),id:'pastwork',done:'',planDay:d,planTime:'',energyMode:'manual',energy:-2}];state.log=[]");
 assert.match(a.run('historyTimeline(d)'),/openHistoryTaskBackfill/);a.run('openHistoryTaskBackfill(d)');assert.match(a.run("el('modal').innerHTML"),/昨天备课/);
 a.run("taskCompletionForm('pastwork',false,d)");const html=a.run("el('modal').innerHTML");assert.match(html,/name="completionDate"/);assert.match(html,/name="timeMode" value="custom" checked/);assert.equal(a.run('state.log.length'),0);
 const before=a.run('state.completions');assert.equal(a.run("complete('pastwork',{completionDay:d,historicalCompletion:true,minutes:30,actualPlacement:{start:s,end:s+1800000,kind:'actual'}})"),true);
 assert.equal(a.run('state.log[0].date'),a.run('d'));assert.equal(a.run('state.tasks[0].done'),a.run('d'));assert.equal(a.run('state.log[0].actualPlacement.kind'),'backfill');assert.equal(a.run('state.completions'),before+1);assert.match(a.run('historyTimeline(d)'),/昨天备课/);assert.equal(a.run('historyTaskRecords(date()).length'),0);
 assert.equal(a.run("complete('pastwork',{completionDay:d,historicalCompletion:true,minutes:30})"),undefined);assert.equal(a.run('state.completions'),before+1);
 const b=app(a.json('state'));assert.equal(b.run('historyTaskRecords(addPlanDays(date(),-1)).length'),1);
});
test('historical repeat completion preserves today and rejects duplicate, future and ineligible dates',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),tomorrow=addPlanDays(date(),1);state.log=[];state.tasks=[{...quickTaskDraft('每日阅读',20,'daily'),id:'repeat',done:''},{...quickTaskDraft('每周',20,'weekly'),id:'weekly',done:'',weekdays:[localWeekday(date())]},{...quickTaskDraft('次数',20,'weeklyCount'),id:'count',done:'',weeklyTarget:1}];complete('repeat',{minutes:20,energy:-1})");
 assert.equal(a.run("taskCompletionAllowed(state.tasks[0],d)"),true);assert.equal(a.run("taskCompletionAllowed(state.tasks[1],d)"),false);assert.equal(a.run("taskCompletionAllowed(state.tasks[0],tomorrow)"),false);
 assert.equal(a.run("complete('repeat',{completionDay:d,historicalCompletion:true,minutes:20,energy:-1})"),true);assert.equal(a.run('state.tasks[0].done'),a.run('date()'));assert.equal(a.run("state.log.filter(l=>l.taskId==='repeat').length"),2);assert.equal(a.run("complete('repeat',{completionDay:d,historicalCompletion:true,minutes:20})"),undefined);
 a.run("var mon=addPlanDays(date(),-(localWeekday(date())+6)%7);var other=addPlanDays(mon,1);state.tasks[2].done=mon;state.log.push({type:'task',taskId:'count',date:mon})");assert.equal(a.run('taskCompletionAllowed(state.tasks[2],other)'),false);
});
test('historical completion refuses mismatched pending date and imported calendar task',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),s=+new Date(d+'T08:00:00');state.tasks=[{...quickTaskDraft('待确认',30),id:'pending',done:'',actualDraft:{day:d,start:s,end:s+1800000,minutes:30,kind:'backfill'}},{...quickTaskDraft('日历',30),id:'calendar',done:'',calendarKey:'key'}];state.log=[]");assert.equal(a.run('taskCompletionAllowed(state.tasks[0],date())'),false);assert.equal(a.run('taskCompletionAllowed(state.tasks[1],d)'),false);assert.equal(a.run("complete('pending',{completionDay:date(),historicalCompletion:true,minutes:30})"),undefined);assert.equal(a.run('state.log.length'),0);
});

test('historical completion projects its associations onto the chosen day and undo removes them',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),s=+new Date(d+'T10:00:00');state.log=[];state.behaviors=[{...bdefault(),id:'read',name:'阅读'}];state.journeys=[{...journeyDefault('教材'),id:'book',start:addPlanDays(d,-7),goalSince:addPlanDays(d,-7),total:10}];state.tasks=[{...quickTaskDraft('阅读',30),id:'readtask',done:'',behaviorIds:['read'],linkedJourneyId:'book'}];var b=state.behaviors[0],p=state.journeys[0]");
 assert.equal(a.run("complete('readtask',{completionDay:d,historicalCompletion:true,minutes:30,energy:-2,actualPlacement:{start:s,end:s+1800000},linkedJourneyQuantity:2})"),true);assert.equal(a.run("behaviorSum(b,d,d,'count')"),1);assert.equal(a.run("behaviorSum(b,date(),date(),'count')"),0);assert.equal(a.run('state.log[0].time'),a.run('s+1800000'));assert.equal(a.run('journeyRecords(p)[0].day'),a.run('d'));assert.equal(a.run('jdone(p)'),2);
 a.run('var record=state.log[0].id');assert.equal(a.run("undoCompletion('readtask',record)"),true);assert.equal(a.run("behaviorSum(b,d,d,'count')"),0);assert.equal(a.run('jdone(p)'),0);assert.equal(a.run('anyPendingActual(state.tasks[0]).day'),a.run('d'));
});

test('forgotten imported Google and Apple calendar tasks can be completed on their scheduled historical day',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),s=+new Date(d+'T09:00:00'),e=s+3600000;state.tasks=[];state.log=[];state.calendar.imported=[];importCalendarRecord({day:d,key:'google-old',title:'昨天上课',start:s,end:e,minutes:60,allDay:false,source:'google'});importCalendarRecord({day:d,key:'apple-old',title:'昨天会议',start:s,end:e,minutes:60,allDay:false,source:'apple'});var g=state.tasks[0],ap=state.tasks[1]");
 assert.equal(a.run('historyBackfillTasks(d).length'),2);assert.equal(a.run('historyBackfillTasks(addPlanDays(d,-1)).length'),0);assert.equal(a.run('pendingCompletionDay(g)'),a.run('d'));assert.equal(a.run('taskCompletionAllowed(g,date())'),false);
 a.run('openHistoryTaskBackfill(d)');assert.match(a.run("el('modal').innerHTML"),/昨天上课 · Google 日历/);assert.match(a.run("el('modal').innerHTML"),/昨天会议 · 苹果日历/);
 a.run('taskCompletionForm(g.id)');let html=a.run("el('modal').innerHTML");assert.match(html,/补录 /);assert.match(html,/name="timeMode" value="plan" checked/);assert.doesNotMatch(html,/name="completionDate"/);
 assert.equal(a.run("complete(g.id,{minutes:60,energy:-2,actualPlacement:{start:s,end:e}})"),true);assert.equal(a.run('state.log[0].date'),a.run('d'));assert.equal(a.run('state.log[0].calendarKey'),'google-old');assert.equal(a.run('state.log[0].actualPlacement.kind'),'backfill');assert.equal(a.run('historyBackfillTasks(d).length'),1);
 assert.equal(a.run("complete(ap.id,{completionDay:d,historicalCompletion:true,minutes:60,energy:-1,actualPlacement:{start:s,end:e}})"),true);assert.equal(a.run('state.log[0].calendarSource'),'apple');assert.equal(a.run('historyTaskRecords(date()).length'),0);assert.match(a.run('historyTimeline(d)'),/昨天会议/);assert.equal(a.run("complete(ap.id,{minutes:60})"),undefined);assert.equal(a.run('state.log.length'),2);assert.equal(a.run("calendarAlreadyImported({key:'apple-old'})"),true);
});
test('calendar backfill respects manual rescheduling and rejects arbitrary historical dates',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-2),later=addPlanDays(d,1);state.log=[];state.tasks=[{...quickTaskDraft('重排日程',30),id:'moved',done:'',calendarKey:'move',scheduledDay:d,planDay:later,planTime:'10:00',planInbox:false}]");assert.equal(a.run('pendingCompletionDay(state.tasks[0])'),a.run('later'));assert.equal(a.run('taskCompletionAllowed(state.tasks[0],d)'),false);assert.equal(a.run('taskCompletionAllowed(state.tasks[0],later)'),true);assert.equal(a.run("complete('moved',{completionDay:d,historicalCompletion:true,minutes:30})"),undefined);assert.equal(a.run('state.log.length'),0);
});

test('quick energy never fills from history, keeps fixed order and retains existing menu',()=>{
 const a=app(undefined,true);
 a.run("state.log=[];var d=date(),t=Date.now();state.log=[{id:'a1',type:'energy_event',text:'通勤',energy:-3,date:d,time:t},{id:'a2',type:'energy_event',text:'吃饭',energy:2,date:d,time:t-1000},{id:'a3',type:'energy_event',text:'通勤',energy:-1,date:d,time:t-2000},{id:'a4',type:'energy_event',text:'运动',energy:-5,date:d,time:t,energyStartedAt:t-3600000}]");
 assert.deepEqual(a.json('quickEnergyPresets()'),[]);
 a.run("delete state.quickEnergyPresets;quickEnergyMigrate(state)");
 const pinned=[{name:'通勤',energy:-3,icon:'transit'},{name:'吃饭',energy:2,icon:'meal'}];
 assert.deepEqual(a.json('quickEnergyPresets()'),[]);assert.equal(a.run('state.log.length'),4);
 a.run("state.quickEnergyPresets=[{name:'通勤',energy:-3,icon:'transit'},{name:'吃饭',energy:2,icon:'meal'}]");
 a.run("state.log.unshift({id:'a5',type:'energy_event',text:'读书',energy:4,date:d,time:t+1000});quickEnergyMigrate(state)");
 assert.deepEqual(a.json('quickEnergyPresets()'),pinned);
 a.run("quickAddMenu()");assert.match(a.run("el('modal').innerHTML"),/quickEnergyRecord\(0\)/);
 a.run("state.quickEnergyPresets=[{name:'早餐',energy:3},{name:'休息',energy:0}];save()");
 assert.deepEqual(app(a.json('state')).json('quickEnergyPresets()'),[{name:'早餐',energy:3,icon:'meal'},{name:'休息',energy:0,icon:'cup'}]);
 a.run("state.quickEnergyPresets=[]");assert.deepEqual(a.json('quickEnergyPresets()'),[]);
});
test('quick energy saves one point through the ledger and undo removes only that record',()=>{
 const a=app(undefined,true);a.run("state.log=[];state.quickEnergyPresets=[{name:'通勤',energy:-3},{name:'休息',energy:0}];state.rhythm.days[date()]={...dayRecord()};var before=energyToday().raw");
 assert.equal(a.run('quickEnergyRecord(0)'),true);
 assert.equal(a.run('state.log.length'),1);
 assert.equal(a.run('state.log[0].energy'),-3);
 assert.equal(a.run('state.log[0].energyStartedAt'),null);
 assert.equal(a.run('energyToday().raw'),a.run('before')-3);
 assert.match(a.run("el('toast').innerHTML"),/quickEnergyUndoRecord/);
 assert.equal(a.run('quickEnergyUndoRecord(state.log[0].id)'),true);
 assert.equal(a.run('state.log.length'),0);assert.equal(a.run('energyToday().raw'),a.run('before'));
 assert.equal(a.run('quickEnergyRecord(1)'),true);assert.equal(a.run('state.log[0].energy'),0);
 a.run("state.log[0].text='edited'");assert.equal(a.run('quickEnergyUndoRecord(state.log[0].id)'),false);
});

test('quick energy icon selection persists and only manually entered shortcuts are saved',()=>{
 const a=app(undefined,true);a.run("state.quickEnergyPresets=[{name:'通勤',energy:-2,icon:'leaf'}];state.log=[{id:'x1',type:'energy_event',text:'喝水',energy:2,date:date(),time:Date.now()}];quickEnergySettings()");
 const markup=a.run("el('modal').innerHTML");assert.match(markup,/name="icon0" value="leaf"/);assert.doesNotMatch(markup,/近期记录/);
 a.run("var form=el('quick-energy-settings');form.elements={};for(let i=0;i<4;i++){for(const key of ['name','ep','icon'])form.elements[key+i]={value:''};el('qe-icons-'+i).querySelectorAll=()=>[]};form.elements.name0.value='通勤';form.elements.ep0.value='-2';form.elements.icon0.value='leaf'");
 assert.equal(a.run("form.elements.name0.value"),'通勤');assert.equal(a.run("form.elements.name1.value"),'');assert.equal(a.run('state.quickEnergyPresets.length'),1);
 a.run("quickEnergyChooseIcon(0,'transit');form.elements.name1.value='喝水';form.elements.ep1.value='2';quickEnergyChooseIcon(1,'energy');form.onsubmit({preventDefault(){},target:form})");
 const expected=[{name:'通勤',energy:-2,icon:'transit'},{name:'喝水',energy:2,icon:'energy'}];
 assert.deepEqual(a.json('quickEnergyPresets()'),expected);assert.deepEqual(app(a.json('state')).json('quickEnergyPresets()'),expected);
 a.run("quickEnergyRecord(1)");assert.deepEqual(a.json('quickEnergyPresets()'),expected);
});

test('ten quick energy icons show visible labels and migrate retired saved icons',()=>{
 const a=app(undefined,true);
 a.run("state.quickEnergyPresets=[{name:'吸尘',energy:-1,icon:'clean'},{name:'旧阅读',energy:1,icon:'book'}];quickEnergySettings()");
 const markup=a.run("el('modal').innerHTML");
 const labels=[...markup.matchAll(/class="quick-energy-icon-label">([^<]+)<\/span>/g)].map(m=>m[1]);
 const expected=['通用','通勤','吃饭','休息','散步','家务','睡眠','娱乐','社交','放松'];
 assert.deepEqual(labels,[...expected,...expected,...expected,...expected]);
 assert.match(markup,/data-icon="clean" aria-pressed="true"/);
 assert.match(a.run("quickEnergyIcon('clean')"),/M19 2L11 13/);
 assert.equal(a.run('state.quickEnergyPresets[0].icon'),'clean');
 assert.doesNotMatch(markup,/data-icon="(?:book|water|work|sport|sun)"/);
 assert.match(markup,/name="icon1" value="energy"/);
 assert.equal(app(a.json('state')).run('quickEnergyPresets()[1].icon'),'energy');
 assert.deepEqual(a.json("quickEnergyNormalize(['water','book','work','sport','sun'].slice(0,4).map((icon,i)=>({name:'旧'+i,energy:i,icon})))"),[0,1,2,3].map(i=>({name:'旧'+i,energy:i,icon:'energy'})));
 assert.deepEqual(a.json("quickEnergyNormalize([{name:'日光',energy:2,icon:'sun'}])"),[{name:'日光',energy:2,icon:'energy'}]);
 assert.equal(a.run('Object.keys(quickEnergyIcons).length'),10);
});


test('quick energy uses unmodified Lucide 0.456.0 geometry and original preview broom',()=>{
 const a=app(undefined,true);
 const raw=a.json("['energy','transit','meal','cup','walk','sleep','music','heart','leaf'].map(key=>quickEnergyIcons[key][1])");
 assert.equal(require('node:crypto').createHash('sha256').update(raw.join('\n')).digest('hex'),'faa9fc7e4acb290d589586ea066951740faa6ec55370b763a7c42cb1b8568c63');
 assert.match(a.run("quickEnergyIcon('clean')"),/M19 2L11 13 M8 11L15 15L11 22L2 17Z M6 15L12 19 M4 17L10 21/);
 assert.match(a.run("quickEnergyIcon('energy')"),/stroke-width="2"/);
});


test('cancel time arrangement returns a task to today flexible board without changing other data',()=>{
 const a=app(undefined,true);
 a.run("state.tasks=[{...quickTaskDraft('阅读',30),id:'readtask',done:'',planDay:date(),planTime:'09:00',planInbox:false,deadline:addPlanDays(date(),2),tags:['学习']}];state.log=[{id:'focus1',type:'focus',text:'阅读',taskId:'readtask',minutes:10,date:date(),time:Date.now()}];var old=JSON.stringify(state.tasks[0]),oldLog=JSON.stringify(state.log)");
 assert.equal(a.run("canUnscheduleTask(state.tasks[0])"),true);
 assert.match(a.run("planningFields(state.tasks[0],'edit')"),/取消安排/);
 assert.equal(a.run("unscheduleTask('readtask')"),true);
 assert.deepEqual(a.json('state.tasks[0]'),{...a.json('JSON.parse(old)'),planTime:''});
 assert.equal(a.run('JSON.stringify(state.log)'),a.run('oldLog'));
 assert.equal(a.run('localPlanStart(state.tasks[0])'),null);
 assert.equal(a.run('agendaDayData(date()).flex.some(t=>t.id==="readtask")'),true);
 assert.equal(a.run('todayPendingDay'),a.run('date()'));
 assert.equal(a.run("canUnscheduleTask(state.tasks[0])"),false);
 assert.equal(app(a.json('state')).run('state.tasks[0].planTime'),'');
});
test('cancel time arrangement protects fixed calendar, repeats, completed and pending or active tasks',()=>{
 const a=app(undefined,true);
 a.run("var base={...quickTaskDraft('阅读',30),id:'test',done:'',planDay:date(),planTime:'09:00',planInbox:false};state.tasks=[base]");
 for(const patch of ["{calendarKey:'key'}","{repeat:'daily'}","{done:date()}","{completionDraft:{}}","{planInbox:true}"]){
  assert.equal(a.run("canUnscheduleTask({...base,..."+patch+"})"),false);
 }
 a.run("state.timer.task='test';state.timer.remaining=state.timer.duration*60-1");
 assert.equal(a.run("unscheduleTask('test')"),false);
 assert.equal(a.run('base.planTime'),'09:00');
});

test('cancel repeating task occurrence keeps its date flexible and retains rule, duration and focus history',()=>{
 const a=app(undefined,true);a.run("var d=date(),n=addPlanDays(d,1);state.tasks=[{...quickTaskDraft('百词斩',30,'daily'),id:'daily',done:'',planTime:'08:00',occurrenceTimes:{[d]:'10:06',[n]:'09:00'},occurrenceMinutes:{[d]:20}}];state.log=[{id:'focus1',type:'focus',text:'百词斩',taskId:'daily',minutes:10,coins:0,xp:0,date:d,time:Date.now()}];var oldLog=JSON.stringify(state.log)");
 assert.match(a.run("planningFields(state.tasks[0],'edit')"),/取消本次安排/);
 assert.equal(a.run("unscheduleOccurrence('daily',d)"),true);
 assert.equal(a.run("state.tasks[0].repeat"),'daily');
 assert.equal(a.run("state.tasks[0].planTime"),'08:00');
 assert.equal(a.run("localPlanStart(state.tasks[0],d)"),null);
 assert.equal(a.run("clockLabel(localPlanStart(state.tasks[0],n))"),'09:00');
 assert.equal(a.run("clockLabel(localPlanStart(state.tasks[0],addPlanDays(n,1)))"),'08:00');
 assert.equal(a.run("plannedMinutes(state.tasks[0],d)"),20);
 assert.equal(a.run("JSON.stringify(state.log)"),a.run('oldLog'));
 assert.equal(a.run("agendaDayData(d).flex.some(t=>t.id==='daily')"),true);
 assert.equal(a.run("todayPendingDay"),a.run('d'));
 assert.doesNotMatch(a.run("planningFields(state.tasks[0],'edit')"),/取消本次安排/);
 const b=app(a.json('state'));assert.equal(b.run('valid(state)'),true);assert.equal(b.run('localPlanStart(state.tasks[0])'),null);
 assert.equal(b.run("saveTaskSchedule('daily','11:00',20)"),true);
 assert.equal(b.run("clockLabel(localPlanStart(state.tasks[0]))"),'11:00');
 assert.equal(b.run("occurrenceIsFlexible(state.tasks[0],date())"),false);
});

test('cancel default repeating time or future single occurrence without changing other dates, and protect actual records',()=>{
 const a=app(undefined,true);a.run("var d=date(),n=addPlanDays(d,1);state.tasks=[{...quickTaskDraft('散步',20,'daily'),id:'daily',done:'',planTime:'07:30'}];state.log=[];setPlanningDay(n)");
 assert.match(a.run("planningFields(state.tasks[0],'edit')"),/取消本次安排/);
 assert.equal(a.run("unscheduleOccurrence('daily',n)"),true);
 assert.equal(a.run("localPlanStart(state.tasks[0],n)"),null);
 assert.equal(a.run("clockLabel(localPlanStart(state.tasks[0],d))"),'07:30');
 assert.equal(a.run("agendaGapTasks(n).some(t=>t.id==='daily')"),true);
 a.run("openOccurrenceScheduling('daily',n);el('occurrence-schedule').onsubmit({preventDefault(){},target:{elements:{start:{value:'09:10'}}}})");
 assert.equal(a.run("clockLabel(localPlanStart(state.tasks[0],n))"),'09:10');
 assert.equal(a.run("occurrenceIsFlexible(state.tasks[0],n)"),false);
 a.run("state.tasks[0].done=d");assert.equal(a.run("unscheduleOccurrence('daily',d)"),false);
 a.run("state.tasks[0].done='';state.timer.task='daily';state.timer.remaining=state.timer.duration*60-1");assert.equal(a.run("unscheduleOccurrence('daily',d)"),false);
});

test('weekly count occurrence cancellation retains quota and only affects selected date',()=>{
 const a=app(undefined,true);a.run("var d=date(),n=addPlanDays(d,1);state.tasks=[{...quickTaskDraft('运动',20,'weeklyCount'),id:'quota',weeklyTarget:3,done:'',occurrenceTimes:{[d]:'09:00',[n]:'09:00'}}];state.log=[]");
 assert.equal(a.run("unscheduleOccurrence('quota',d)"),true);
 assert.equal(a.run("state.tasks[0].weeklyTarget"),3);
 assert.equal(a.run("localPlanStart(state.tasks[0],d)"),null);
 assert.equal(a.run("clockLabel(localPlanStart(state.tasks[0],n))"),'09:00');
 assert.equal(a.run("valid(state)"),true);
});

test('record keyword confirmation stores custom absent terms, preserves body, and isolates entries across reload',()=>{
 const a=app(undefined,true);
 a.run("lifeSaveNote('',{day:date(),note:'今天阅读，心情平静',title:'随笔甲',tags:[],cat:null});lifeSaveNote('',{day:date(),note:'阅读，平静',title:'随笔乙',tags:[],cat:null});var id=state.lifeNotes[0].id,called=0;imprintAfterSave('personal',id,()=>{called++;closeModal()})");
 assert.match(a.run("el('modal').innerHTML"),/关键词确认/);
 assert.equal(a.run("JSON.parse(localStorage.getItem('lifequest-v1')).lifeNotes[0].note"),'今天阅读，心情平静');
 a.run("imprintReviewDraft.words=[];el('imprint-review-input').value='自我接纳';imprintReviewAdd();imprintReviewFinish(true)");
 assert.equal(a.run('called'),1);
 assert.deepEqual(a.json("imprintData('month').current.ranked.filter(x=>['自我接纳','阅读'].includes(x.term))"),[{term:'阅读',count:1},{term:'自我接纳',count:1}].sort((a,b)=>a.term.localeCompare(b.term,'zh-CN')));
 assert.equal(a.run("imprintData('month').current.byTerm.get('自我接纳')[0].title"),'随笔甲');
 a.run("lifeQuery='自我接纳';lifeFilter='all'");assert.equal(a.run('lifeFiltered().length'),1);
 const b=app(a.json('state'));assert.equal(b.run("imprintData('month').current.byTerm.get('自我接纳').length"),1);
 b.run("imprintKeywordSave('自我接纳','','hide')");assert.equal(b.run("imprintData('month').current.byTerm.get('自我接纳').length"),1);
});

test('energy review only suggests written feelings, dismiss retains initial terms, and blank notes skip confirmation',()=>{
 const a=app(undefined,true);a.run("state.log=[];energyEventPut('meal',date(),'午饭',3,'custom',null,null,'没有焦虑，内心平静，很幸福。');var called=0;imprintAfterSave('energy_event','meal',()=>{called++;closeModal()})");
 assert.ok(a.json('imprintReviewDraft.original').includes('平静'));
 assert.ok(!a.json('imprintReviewDraft.original').includes('焦虑'));
 assert.ok(!a.json('imprintReviewDraft.original').includes('午饭'));
 assert.ok(a.json('imprintReviewDraft.original').length<=3);
 const initial=a.json('imprintReviewDraft.original');
 a.run("imprintReviewDraft.words=['不应保留'];closeModal()");
 assert.equal(a.run('called'),1);assert.deepEqual(a.json("Array.from(imprintEntryTerms(lifeEntries()[0]))"),initial);
 a.run("energyEventPut('walk',date(),'散步',2);imprintAfterSave('energy_event','walk',()=>called++)");
 assert.equal(a.run("imprintReviewDraft"),null);assert.equal(a.run('called'),2);
 a.run("state.log=state.log.filter(l=>l.id!=='meal');save()");assert.equal(a.run('Object.keys(state.imprintRecordKeywords).length'),0);
});

test('manual keyword storage supports all written source kinds, explicit empty, and deduplicated linked focus',()=>{
 const a=app(undefined,true);a.run("var d=date();state.log=[{id:'task1',type:'task',text:'阅读',date:d,note:'平静',coins:0,xp:0},{id:'focus1',type:'focus',text:'专注',date:d,note:'平静',coins:0,xp:0,minutes:10},{id:'energy1',type:'energy_event',text:'休息',date:d,energyNote:'平静',energy:2,coins:0,xp:0}];state.rhythm.days[d]={...dayRecord(),notes:'平静',journeyNote:'平静'};state.journeys=[{...journeyDefault('积累'),id:'j1',records:[{id:'r1',day:d,minutes:10,quantity:1,note:'平静',focusId:'focus1'},{id:'r2',day:d,minutes:10,quantity:1,note:'平静',focusId:''}]}];state.behaviors=[{...bdefault(),id:'b1',name:'运动',entries:[{id:'e1',day:d,note:'平静',count:1,minutes:10,quantity:0,energy:null}]}]");
 assert.equal(a.run("lifeEntries().length"),7);
 for(const [type,id,parent] of [['task','task1',''],['focus','focus1',''],['energy_event','energy1',''],['rhythm',a.run('d'),''],['daily',a.run('d'),''],['journey','r2','j1'],['behavior','e1','b1']]){
  const ref={type,id,parent};assert.equal(a.run("imprintSaveRecord("+JSON.stringify(ref)+",['主题','主题'])"),true);
 }
 assert.equal(a.run("imprintData('month').current.byTerm.get('主题').length"),7);
 assert.equal(a.run("imprintSaveRecord(recordTraceRef('task','task1'),[])"),true);
 assert.equal(a.run("imprintData('month').current.byTerm.get('主题').length"),6);
 assert.equal(a.run("imprintData('month').current.byTerm.has('平静')"),false);
});

test('journey footprints group effective live records by local week, without counting baseline, zero or future records',()=>{
 const a=app();
 a.run("var d=date(),m=bweek(d),future=jfrom(jord(d)+1);state.journeys=[{...journeyDefault('教材'),id:'book',start:m,total:10,baseline:2,records:[{id:'r1',day:m,minutes:0,quantity:1},{id:'r2',day:m,minutes:20,quantity:0},{id:'r3',day:d,minutes:0,quantity:0},{id:'r4',day:future,minutes:99,quantity:2}]},{...journeyDefault('运动'),id:'sport',start:m,goalType:'ongoing',goalPeriod:'week',goalMinutes:150}];state.log=[{id:'sportrecord',date:d,type:'task',minutes:41,linkedJourneyId:'sport',linkedJourneyMode:'minute'}]");
 const before=a.json('state'),days=a.json('journeyFootprints()');
 assert.equal(days.length,7);assert.equal(days[0].projects[0].quantity,1);assert.equal(days[0].projects[0].minutes,20);
 assert.equal(days.flatMap(x=>x.projects).find(x=>x.id==='sport').minutes,41);
 assert.equal(days.flatMap(x=>x.projects).filter(x=>x.id==='book').length,1);
 assert.ok(days.filter(x=>x.future).every(x=>!x.projects.length));
 assert.doesNotMatch(a.run('journeyView()'),/旅程投入|本月投入/);
 a.run('journeySelectFootprint(m)');assert.match(a.run('journeyView()'),/journey-footprint-detail/);assert.match(a.run('journeyView()'),/\+1 · 3 \/ 10 小节/);
 a.run('journeySelectFootprint(m)');assert.doesNotMatch(a.run('journeyView()'),/journey-footprint-detail/);
 assert.deepEqual(a.json('state'),before);
});

test('journey progress view uses original goal units, period targets and existing nurture state without updating project data',()=>{
 const a=app();
 a.run("var d=date(),start=jfrom(jord(d)-30);state.journeys=[{...journeyDefault('教材'),id:'book',start,gardenSince:start,total:8,baseline:6.1},{...journeyDefault('累计阅读'),id:'read',start,goalType:'cumulative',unit:'小时',total:10,records:[{id:'r1',day:d,minutes:120,quantity:0}]},{...journeyDefault('运动'),id:'sport',start,goalType:'ongoing',goalPeriod:'week',goalMinutes:150,records:[{id:'r2',day:d,minutes:109,quantity:0}]},{...journeyDefault('积累'),id:'daily',start,goalType:'ongoing',goalPeriod:'day',goalMinutes:30,records:[{id:'r3',day:d,minutes:23,quantity:0}]},{...journeyDefault('达成'),id:'met',start,goalType:'ongoing',goalPeriod:'day',goalMinutes:30,records:[{id:'r4',day:d,minutes:31,quantity:0}]},{...journeyDefault('休养'),id:'rest',start,gardenSince:start,total:10,paused:true}];state.log=[]");
 const before=a.json('state');assert.equal(a.run('journeyDisplayMode()'),'growth');
 a.run("journeySetDisplayMode('progress')");let html=a.run('journeyView()');
 for(const label of ['距离结项还剩 1.9 小节','距离累计目标还差 8 小时','距离本周目标还差 41 分钟','距离今日目标还差 7 分钟','今日目标已达成','1 待滋养'])assert.ok(html.includes(label),label);
 assert.equal((html.match(/class="journey-progress-row"/g)||[]).length,5);
 a.run('journeyViewPreference=null');assert.equal(a.run('journeyDisplayMode()'),'progress');
 a.run('journeyToggleNourish()');html=a.run('journeyView()');assert.equal((html.match(/class="journey-progress-row"/g)||[]).length,1);assert.match(html,/教材/);assert.doesNotMatch(html,/休养中的旅程/);
 a.run("journeyOpenGrowth('book')");html=a.run('journeyView()');assert.match(html,/data-journey-fold="book" data-fold-open="true" open/);
 a.run("journeySetTypeFilter('ongoing')");assert.equal(a.run('journeyNourishOnly'),false);assert.equal((a.run('journeyView()').match(/data-journey-fold="/g)||[]).length,3);
 assert.deepEqual(a.json('state'),before);
});

test('footprint historical week uses dated totals, distinguishes unknown old targets and leaves future records out',()=>{
 const a=app();
 a.run("var d=date(),m=bweek(d),last=jfrom(jord(m)-7),tue=jfrom(jord(last)+1),wed=jfrom(jord(last)+2);state.log=[];state.journeys=[{...journeyDefault('运动'),id:'sport',start:last,goalSince:last,goalType:'ongoing',goalPeriod:'week',goalMinutes:100,records:[{id:'r1',day:last,minutes:35},{id:'r2',day:tue,minutes:30},{id:'r3',day:wed,minutes:40},{id:'r4',day:d,minutes:200}]},{...journeyDefault('日目标'),id:'daily',start:last,goalSince:last,goalType:'ongoing',goalPeriod:'day',goalMinutes:30,records:[{id:'r5',day:last,minutes:20},{id:'r6',day:last,minutes:10},{id:'r7',day:tue,minutes:8}]},{...journeyDefault('旧目标'),id:'old',start:last,goalSince:tue,goalType:'ongoing',goalPeriod:'week',goalMinutes:20,records:[{id:'r8',day:last,minutes:90},{id:'r9',day:tue,minutes:12}]},{...journeyDefault('书'),id:'book',start:last,total:4,baseline:1,records:[{id:'r10',day:last,minutes:30,quantity:1},{id:'r11',day:tue,minutes:20,quantity:1},{id:'r12',day:d,minutes:20,quantity:1}]},{...journeyDefault('累计'),id:'cum',start:last,goalType:'cumulative',unit:'小时',total:2,records:[{id:'r13',day:last,minutes:60},{id:'r14',day:d,minutes:60}]}]");
 const before=a.json('state'),rows=a.json('journeyFootprints(d,state.journeys,last)');
 const row=(i,id)=>rows[i].projects.find(r=>r.id===id);
 assert.equal(row(0,'sport').status,'partial');assert.equal(row(1,'sport').value,'+30 · 周65 / 100 min');assert.equal(row(2,'sport').status,'done');
 assert.equal(row(0,'daily').status,'done');assert.equal(row(0,'daily').minutes,30);assert.equal(row(1,'daily').status,'partial');
 assert.equal(row(0,'old').status,'advance');assert.equal(row(0,'old').historical,'unknown');assert.equal(row(1,'old').value,'+12 · 周12 / 20 min');
 assert.equal(row(0,'book').value,'+1 · 2 / 4 小节');assert.equal(row(0,'book').historical,'recalculated');assert.equal(row(0,'cum').value,'+1 · 1 / 2 小时');
 assert.ok(rows.every(r=>!r.future));assert.equal(a.run('journeyFootprintBounds(d).first'),a.run('last'));
 a.run('journeyShiftFootprint(-1);journeySelectFootprint(last)');let html=a.run('journeyView()');
 assert.match(html,/上周足迹/);assert.equal((html.match(/class="ghost journey-footprint-record footprint-/g)||[]).length,3);assert.match(html,/查看全部 5 项/);assert.match(html,/旧周期目标未保存/);
 a.run('journeyToggleFootprintDetails()');html=a.run('journeyView()');assert.equal((html.match(/class="ghost journey-footprint-record footprint-/g)||[]).length,5);
 a.run("journeyFootprintHistory('sport',last)");html=a.run("el('modal').innerHTML");assert.match(html,/运动 · 历史周记录/);assert.match(html,/journey-history-matrix/);assert.match(html,/aria-pressed="true" aria-label="[^"]+35 分钟/);
 let detail=html.split('class="journey-history-day-detail"')[1];assert.match(detail,/35 分钟/);assert.doesNotMatch(detail,/200 分钟|40 分钟/);assert.doesNotMatch(html,/200 分钟/);
 const trace=Number(detail.match(/recordTraceInvoke\((\d+)\)/)[1]);assert.equal(a.run('recordTraceInvoke('+trace+')'),true);assert.match(a.run("el('modal').innerHTML"),/编辑手动记录/);
 a.run('closeModal()');html=a.run("el('modal').innerHTML");assert.match(html,/历史周记录/);assert.match(html,/aria-pressed="true" aria-label="[^"]+35 分钟/);
 a.run('closeModal()');assert.equal(a.run('journeyFootprintSelected'),a.run('last'));assert.match(a.run('journeyView()'),/journey-footprint-detail/);
 a.run('journeyShiftFootprint(-1)');assert.equal(a.run('journeyFootprintWeek()'),a.run('last'));assert.equal(a.run('journeyFootprintSelected'),'');assert.equal(a.run('journeyFootprintExpanded'),false);
 a.run('journeyShiftFootprint(0)');assert.equal(a.run('journeyFootprintWeek()'),a.run('m'));assert.match(a.run('journeyView()'),/本周足迹/);assert.deepEqual(a.json('state'),before);
});

test('new sustained seed only counts actual post-planting days and keeps historical journey dates independent',()=>{
 const a=app();a.run("var d=date(),n=jord(d),p={...journeyDefault('习惯'),goalType:'ongoing',goalPeriod:'day',goalMinutes:30,start:jfrom(n-42),gardenSince:jfrom(n-20),goalSince:jfrom(n-42),habitGarden:{version:2,bank:0,harvested:0,planted:jfrom(n-20),since:''},records:Array.from({length:42},(_,i)=>({id:'r'+i,day:jfrom(n-i-1),minutes:30,quantity:0}))};state.journeys=[p];state.log=[]");
 assert.equal(a.run('gardenHabitStats(p).units'),20);assert.equal(a.run('gardenHabitStats(p).harvested'),0);
 a.run("p.records.push({id:'today',day:d,minutes:30,quantity:0});gardenHabitCommit(p)");assert.equal(a.run('gardenHabitStats(p).harvested'),1);
 a.run("p.start=jfrom(n-90);p.gardenSince=d;gardenHabitCommit(p)");assert.equal(a.run('gardenHabitStats(p).harvested'),1);assert.equal(a.run('p.habitGarden.planted'),a.run('jfrom(n-20)'));
 assert.equal(a.run("gardenComplete({...journeyDefault(),total:10,baseline:10})"),true);
 assert.equal(a.run("gardenComplete({...journeyDefault(),goalType:'cumulative',unit:'小时',total:10,baseline:10})"),true);
});
test('date range picks past start, rejects earlier end, clears end and avoids duration helper collision',()=>{
 const a=app();
 a.run("var cal={dataset:{pick:'start',month:'2026-11'},hidden:false},span={},root={dataset:{journeyDateMode:'cumulative'},querySelector:q=>q==='[data-journey-calendar]'?cal:span},form={elements:{start:{value:'2026-12-26'},target:{value:''},goalType:{value:'cumulative'}},querySelector:q=>q==='[data-journey-calendar]'?cal:root};form.elements.start.form=form;form.elements.target.form=form;journeyCalendarRender(form)");
 assert.match(a.run('cal.innerHTML'),/2026 年 11 月/);assert.doesNotMatch(a.run('cal.innerHTML'),/disabled/);
 a.run("journeyCalendarPick(form,'2026-11-05');journeyCalendarPick(form,'2026-11-02')");assert.equal(a.run('form.elements.start.value'),'2026-11-05');assert.equal(a.run('form.elements.target.value'),'');
 a.run("journeyCalendarPick(form,'2026-11-12')");assert.equal(a.run('form.elements.target.value'),'2026-11-12');assert.equal(a.run('span.textContent'),'7 天');
 a.run("clearJourneyTarget(form)");assert.equal(a.run('span.textContent'),'');assert.equal(a.run('journeySpanLabel(65)'),'1h 5m');
});
test('compact editor action buttons keep explicit delete labels, existing callback and no delete for new objects',()=>{
 const a=app();const h=a.run("editActionBar("+JSON.stringify("deleteTask('t1')")+",'删除任务')");assert.match(h,/aria-label="删除任务"/);assert.match(h,/deleteTask/);assert.match(h,/type="submit"[^>]*>保存<\/button>/);assert.doesNotMatch(a.run('editActionBar()'),/edit-action-delete/);
});

test('older habit bank conversion preserves harvested plants and weekly growth excludes preplant minutes',()=>{
 const a=app();assert.deepEqual(a.json("gardenHabitFields({bank:120,harvested:1,since:'2026-12-01'})"),{bank:840,harvested:1,since:'2026-12-01',planted:'',version:2});
 a.run("var d=date(),n=jord(d),p={...journeyDefault('习惯'),goalType:'ongoing',goalPeriod:'week',goalMinutes:150,start:jfrom(n-30),gardenSince:d,goalSince:jfrom(n-30),habitGarden:{version:2,bank:0,harvested:0,planted:d,since:''},records:[{id:'before',day:jfrom(n-1),minutes:150,quantity:0},{id:'today',day:d,minutes:70,quantity:0}]};state.log=[]");
 assert.equal(a.run('gardenHabitStats(p).units'),0);a.run("p.records.push({id:'next',day:d,minutes:80,quantity:0})");assert.equal(a.run('gardenHabitStats(p).units'),1);
});

test('legacy habit migration preserves previously credited history without granting new-rate preplant growth',()=>{
 const a=app();a.run("var d=date(),n=jord(d),p={...journeyDefault('旧习惯'),goalType:'ongoing',goalPeriod:'day',goalMinutes:30,start:jfrom(n-20),goalSince:jfrom(n-20),gardenSince:d,habitGarden:{bank:0,harvested:0,since:''},records:Array.from({length:10},(_,i)=>({id:'r'+i,day:jfrom(n-i-1),minutes:30,quantity:0}))};state.log=[];gardenHabitCommit(p,[],true)");
 assert.equal(a.run('p.habitGarden.bank'),280);assert.equal(a.run('gardenHabitStats(p).units'),7);assert.equal(a.run('p.habitGarden.planted'),a.run('date()'));
 a.run("gardenHabitCommit(p,[],true)");assert.equal(a.run('p.habitGarden.bank'),280);
});

test('restored seasonal swatches and original phase colors preserve theme keys and summer rose',()=>{
 const a=app(),actual=a.json("['winter','spring','summer','autumn'].map(k=>themeChoices.find(t=>t[0]===k).slice(1,6))");
 assert.deepEqual(actual.map(x=>[x[0],x[2],x[3],x[4]]),[['冬日雾蓝','#54718a','#f0f4f7','#dfe8ef'],['春日新芽','#5c7948','#f4f7ee','#e5edd8'],['盛夏玫瑰','#d64354','#fff8f8','#fbe1e5'],['金秋银杏','#92633f','#f8f3eb','#efe3d3']]);
 assert.deepEqual(a.json("seasonInfo.map(s=>s[3])"),['#849cae','#7e9d73','#d64354','#b78060']);
 assert.deepEqual(a.json("themeChoices.map(t=>t[1].split('（')[0])"),['暖瓷米白','常青松绿','冬日雾蓝','春日新芽','盛夏玫瑰','金秋银杏']);
 a.run('themeSettingsForm()');assert.match(a.run("el('modal').innerHTML"),/background:#deba68/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 for(const k of ['winter','spring','summer','autumn']){
  const row=a.json("themeChoices.find(t=>t[0]==="+JSON.stringify(k)+")"),rule=css.split(':root[data-theme="'+k+'"]{--bg:')[1].split('}')[0];
  assert.ok(rule.startsWith(row[4]+';'));assert.ok(rule.includes('--light:'+row[5]+';'));assert.ok(rule.includes('--theme-action:'+row[7]+';'));
 }

 for(const k of ['winter','spring','summer','autumn']){const t=a.json("themeChoices.find(t=>t[0]==="+JSON.stringify(k)+")");const markup=a.run("themePreviewHtml("+JSON.stringify(k)+")");assert.ok(markup.includes('background:'+t[4]));assert.ok(markup.includes('background:'+t[7]+';color:'+t[8]));}
});


test('seasonal daily dates stay neutral except the selected day and primary buttons use the matching readable foreground',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.planning-week button:not\(\.active\)>strong\{color:var\(--ink\)\}/);
 assert.match(html,/button\.primary\{background:var\(--theme-action,var\(--green\)\);color:var\(--theme-action-ink,white\)\}/);
 assert.match(html,/\.task-fab\{background:var\(--theme-action,var\(--green\)\);color:var\(--theme-action-ink,white\)\}/);
});

test('journey review shows totals first and visualizes comparable living facts while preserving evidence',()=>{
 const a=app();
 a.run("state.log=[];state.journeys=[];state.behaviors=[];for(const [d,m,c,n] of [['2026-12-01',30,4,'阅读<随记>'],['2026-12-07',50,4,'阅读<随记>'],['2026-12-08',60,4,'阅读<随记>'],['2026-12-01',120,0,'备课'],['2026-12-07',30,0,'备课']])state.log.push({type:'task',date:d,text:n,minutes:m,cat:c});");
 const before=a.json('state'),r=a.json("livingReviewObservations(reviewData('week','2026-12-13'),'2026-12-13')");
 const s=r.find(x=>x.kind==='生活结构').visual,f=r.find(x=>x.kind==='自然生长').visual;
 assert.deepEqual(s.items.map(x=>[x.cat,x.delta]),[[0,-90],[4,80]]);
 assert.deepEqual([f.before,f.now,f.days],[1,2,7]);
 const h=a.run("deepReviewInsightMarkup(reviewData('week','2026-12-13'))");
 assert.match(h,/living-structure-tile" data-element="0"/);assert.match(h,/−90 <small>min/);assert.match(h,/\+80 <small>min/);
 assert.match(h,/living-frequency-bars/);assert.match(h,/width:14\.285714285714285%/);assert.match(h,/width:28\.57142857142857%/);
 assert.match(h,/<section class="living-observation living-observation-visual living-structure-panel">/);assert.doesNotMatch(h,/living-observation-evidence|<details class="living-observation/);assert.match(h,/<button type="button" class="living-structure-tile"/);assert.match(h,/阅读&lt;随记&gt;/);assert.doesNotMatch(h,/阅读<随记>/);
 a.run("periodReview('week')");const actual=a.run("el('modal').innerHTML");assert.ok(actual.indexOf('review-summary-card')<actual.indexOf('七境投入'));
 assert.deepEqual(a.json('state'),before);
});

test('living energy source rows represent magnitude changes with no feedback ring and no redundant structure dots',()=>{
 const a=app();a.run("state.log=[];state.behaviors=[];state.journeys=[];for(const [i,d,name,energy] of [[1,'2026-12-01','阅读',-3],[2,'2026-12-08','阅读',-1],[3,'2026-12-01','散步',2],[4,'2026-12-08','散步',2],[5,'2026-12-08','散步',2]])state.log.push({type:'energy_event',id:'v'+i,date:d,text:name,energy});");
 let h=a.run("deepReviewInsightMarkup(reviewData('week','2026-12-13'))");
 assert.match(h,/living-energy-source-row recovery/);assert.match(h,/恢复增加 · 2 → 4 EP/);assert.match(h,/living-energy-source-row drain/);assert.match(h,/消耗减少 · 3 → 1 EP/);assert.doesNotMatch(h,/living-energy-ring|中位数/);
 h=a.run("livingInsightVisual({visual:{type:'structure',items:[{cat:0,delta:-30}]}})");assert.doesNotMatch(h,/living-structure-label"><i/);
 assert.deepEqual(a.json("livingEnergySourceChanges({...reviewData('week','2026-12-13'),previousDays:6})"),[]);
 a.run("state.log=state.log.filter(x=>x.date==='2026-12-08')");assert.doesNotMatch(a.run("deepReviewInsightMarkup(reviewData('week','2026-12-13'))"),/living-energy-source-row/);
});

test('living insight alternate visuals retain resonance sample groups and long-term progress count',()=>{
 const a=app();
 let h=a.run("livingInsightVisual({visual:{type:'resonance',a:0,b:4,low:90,high:20,lowDays:5,highDays:5,dayType:'周一至周五'}})");
 assert.match(h,/较少组/);assert.match(h,/较多组/);assert.match(h,/5 \/ 5 天 · 非因果/);assert.match(h,/width:100%/);
 h=a.run("livingInsightVisual({visual:{type:'journeys',count:3,names:['阅读','学习']}})");
 assert.match(h,/长期旅程留下进展/);assert.match(h,/阅读 · 学习 等/);assert.match(h,/3 <small>项/);
});

test('seasonal primary buttons retain readable foregrounds and gold autumn without darkening the page',()=>{
 const a=app();
 for(const [key,accent,bg,ink] of [['winter','#54718a','#f0f4f7','#ffffff'],['spring','#5c7948','#f4f7ee','#ffffff'],['summer','#ae3445','#fff8f8','#ffffff'],['autumn','#deba68','#f8f3eb','#493519']]){
  const row=a.json("themeChoices.find(t=>t[0]==="+JSON.stringify(key)+")");
  assert.equal(row[4],bg);assert.equal(row[7],accent);assert.equal(row[8],ink);
  assert.ok(a.run("themePreviewHtml("+JSON.stringify(key)+")").includes('background:'+accent+';color:'+ink));
 }
});

test('living element cards open filtered detail and evidence, preserving selected review period and metric on return',()=>{
 const a=app();
 a.run("var r=reviewData('lastweek');state.log=[];state.journeys=[];state.behaviors=[];for(const [i,d,m,c,n] of [[1,r.previous.from,540,0,'小班理'],[2,r.p.from,360,0,'小班理'],[3,r.previous.from,12,3,'八段锦'],[4,r.p.from,93,3,'八段锦'],[5,r.previous.from,47,3,'健身房'],[6,r.p.from,45,3,'健身房']])state.log.push({type:'task',id:'liv'+i,date:d,text:n,minutes:m,cat:c});periodReview('lastweek','xp','overview')");
 const state=a.json('state');
 const html=()=>a.run("el('modal').innerHTML");
 const click=rx=>{const m=html().match(rx);assert.ok(m,rx);assert.equal(a.run('recordTraceInvoke('+Number(m[1])+')'),true)};
 const gold=/data-element="0" aria-label="[^"]+" onclick="recordTraceInvoke\((\d+)\)"/,fire=/data-element="3" aria-label="[^"]+" onclick="recordTraceInvoke\((\d+)\)"/;
 assert.match(html(),gold);assert.match(html(),fire);assert.doesNotMatch(html(),/living-observation-evidence|查看依据记录/);
 click(gold);
 let h=html();assert.match(h,/living-element-detail" data-element="0"/);assert.match(h,/9h/);assert.match(h,/6h/);assert.match(h,/小班理/);assert.doesNotMatch(h,/八段锦|健身房|trace-record-list/);
 click(/recordTraceInvoke\((\d+)\)">查看依据记录/);h=html();assert.match(h,/trace-record-list/);assert.equal((h.match(/小班理/g)||[]).length,2);assert.doesNotMatch(h,/八段锦|健身房/);
 a.run("closeModal();closeModal()");assert.match(html(),/periodReview\('lastweek','xp','effort'\)/);click(fire);
 h=html();assert.match(h,/living-element-detail" data-element="3"/);assert.match(h,/八段锦/);assert.match(h,/健身房/);assert.doesNotMatch(h,/小班理|trace-record-list/);
 click(/recordTraceInvoke\((\d+)\)">查看依据记录/);h=html();assert.match(h,/八段锦/);assert.match(h,/健身房/);assert.doesNotMatch(h,/小班理/);
 a.run("closeModal();closeModal()");assert.match(html(),/periodReview\('lastweek','xp','effort'\)/);assert.deepEqual(a.json('state'),state);
});

test('seasonal toast uses the primary action palette without changing hero cards or neutral theme fallback',()=>{
 const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(html,/\.hero\{background:var\(--hero\)\}/);
 assert.match(html,/\.toast\{background:var\(--theme-action,var\(--hero\)\);color:var\(--theme-action-ink,white\)\}/);
 assert.doesNotMatch(html,/\.hero,\.toast\{background:var\(--hero\)\}/);
});

test('quick and full new task editors default to today without a start time; explicit drafts and existing plans remain unchanged',()=>{
 const a=app(),html=()=>a.run("el('modal').innerHTML"),today=a.run('date()');
 const verify=(day,placement)=>{const h=html();assert.ok(h.includes('name="planDay" value="'+day+'"'));assert.ok(h.includes('name="planPlacement" value="'+placement+'"'));assert.match(h,/name="planTime" value=""/);};
 a.run('quickTaskForm()');verify(today,'dated');
 a.run('taskForm()');verify(today,'dated');
 a.run("taskForm(null,{...quickTaskDraft('draft',30),planInbox:true,planDay:'',planTime:'',preservePlacement:true})");verify('','inbox');
 a.run("state.tasks=[{...quickTaskDraft('existing',30),id:'old',done:'',planInbox:false,planDay:addPlanDays(date(),1),planTime:''}];taskForm('old')");verify(a.run('addPlanDays(date(),1)'),'dated');
 const plan=a.json("readPlanning({elements:{planPlacement:{value:'dated'},planDay:{value:date()},deadline:{value:''},planTime:{value:''}}},'once')");
 assert.deepEqual(plan,{planDay:today,deadline:'',planTime:'',planInbox:false});
 const recurringPlan=a.json("readPlanning({elements:{planPlacement:{value:'dated'},planDay:{value:date()},deadline:{value:''},planTime:{value:''}}},'daily')");
 assert.equal(recurringPlan.planDay,'');assert.equal(recurringPlan.planInbox,false);
});

test('continuous overtime preserves real subminute timestamps for ordinary and project tasks, including undo and edit',()=>{
 for(const child of [false,true]){
  const a=app(undefined,true);
  a.run(`var d=date(),s=+new Date(d+'T00:03:50'),e=s+42*60000+20000,t={id:'word',...quickTaskDraft('词法',30),planInbox:false,planDay:d,planTime:'00:03',done:''};state.tasks=[t];var p={id:'parent',...quickTaskDraft('项目',null),subtaskIds:['word'],planInbox:true,done:''};if(${child})state.tasks.push(p);state.log=[{id:'focus1',type:'focus',taskId:'word',date:d,minutes:42,focusTitle:'词法',sessionStartedAt:s,sessionEndedAt:e,coins:0,xp:0,cat:t.cat,text:'专注词法'}];var realNow=Date.now;Date.now=()=>+new Date(d+'T23:59:00')`);
  try{
   assert.equal(a.run("completionDurationDefaults(t,d).minutes"),42);
   assert.deepEqual(a.json("completionFocusPlacement(t,d,42)"),a.json("({start:s,end:e,kind:'focus'})"));
   a.run("taskCompletionForm('word')");let html=a.run("el('modal').innerHTML");assert.match(html,/name="timeMode" value="focus" checked/);assert.match(html,/00:03:50.*00:46:10/);
   const v=a.json("actualTimeRead({id:'taskcompletion',dataset:{taskId:'word',completionDay:d},elements:{timeMode:{value:'focus'},minutes:{value:'42'}},querySelector:()=>({dataset:{focusStart:String(s),focusEnd:String(e),focusMinutes:'42'}})},false)");
   assert.equal(v.minutes,42);assert.equal(v.actualPlacement.kind,'focus');assert.equal(v.actualPlacement.end-v.actualPlacement.start,42*60000+20000);
   assert.equal(a.run("complete('word',{minutes:42,energy:-3.4,actualPlacement:completionFocusPlacement(t,d,42),actualTimeMode:'focus'})"),true);
   assert.equal(a.run("completionRecord(t).planSnapshot.minutes"),30);assert.equal(a.run("recordedActual(completionRecord(t)).end"),a.run("e"));
   html=a.run("agendaTaskContent(t,{flex:true,groupParent:"+ (child?"p":"null")+"})");assert.doesNotMatch(html,/未记录|>42 分钟</);assert.match(html,/专注 42 分钟/);
   if(child)assert.deepEqual(a.json("taskGroupProgress(p)"),{completed:1,total:1,minutes:42});
   a.run("editCompletionForm(completionRecord(t).id)");assert.match(a.run("el('modal').innerHTML"),/name="timeMode" value="focus" checked/);
   assert.equal(a.run("editCompletion(completionRecord(t).id,{minutes:42,energy:-3.4,actualPlacement:recordedActual(completionRecord(t)),actualTimeMode:'focus'})"),true);assert.equal(a.run("recordedActual(completionRecord(t)).kind"),'focus');
   assert.equal(a.run("undoCompletion('word',completionRecord(t).id)"),true);assert.equal(a.run("t.minutes"),30);assert.equal(a.run("agendaFocusMinutes('word',d)"),42);assert.equal(a.run("t.completionDraft.completionDay"),a.run("d"));
   if(child)assert.deepEqual(a.json("taskGroupProgress(p)"),{completed:0,total:1,minutes:42});
   a.run("taskCompletionForm('word')");assert.match(a.run("el('modal').innerHTML"),/name="timeMode" value="focus" checked/);
  }finally{a.run("Date.now=realNow")}
 }
});

test('paused and segmented linked focus anchor at actual end without inventing continuous actual time',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),t={id:'taskx',...quickTaskDraft('词法',30),planInbox:false,planDay:d,planTime:'00:01',done:''};state.tasks=[t];var realNow=Date.now;Date.now=()=>at('23:59');state.log=[{id:'f1',type:'focus',taskId:t.id,date:d,minutes:42,sessionStartedAt:at('00:03'),sessionEndedAt:at('00:45')+20000,sessionHadPause:true,cat:t.cat,text:'专注词法',coins:0,xp:0}]");
 try{
  assert.equal(a.run("completionFocusPlacement(t,d,42)"),null);
  a.run("taskCompletionForm(t.id)");assert.match(a.run("el('modal').innerHTML"),/name="timeMode" value="unknown" checked/);
  assert.equal(a.run("complete(t.id,{minutes:42,energy:-2,actualPlacement:null,actualTimeMode:'unknown'})"),true);
  assert.equal(a.run("displayedPlacement(t,d).kind"),'focus-session');
  assert.equal(a.run("displayedPlacement(t,d).start"),a.run("state.log.find(l=>l.type==='focus').sessionEndedAt"));
  assert.equal(a.run("displayedPlacement(t,d).start===displayedPlacement(t,d).end"),true);
  assert.equal(a.run("historyPlacement(completionRecord(t),LifeCalendar.bounds(new Date(d+'T12:00:00'))).kind"),'focus-session');
  a.run("undoCompletion(t.id,completionRecord(t).id);state.log=[{id:'f1',type:'focus',taskId:t.id,date:d,minutes:20,sessionStartedAt:at('00:03'),sessionEndedAt:at('00:23'),cat:t.cat,text:'词法',coins:0,xp:0},{id:'f2',type:'focus',taskId:t.id,date:d,minutes:22,sessionStartedAt:at('00:30'),sessionEndedAt:at('00:52'),cat:t.cat,text:'词法',coins:0,xp:0}]");
  assert.equal(a.run("completionFocusPlacement(t,d,42)"),null);
  assert.equal(a.run("linkedTaskFocusPlacement(t.id,d,42).end"),a.run("at('00:52')"));
 }finally{a.run("Date.now=realNow")}
});

test('unfinished ordinary and child plans rollover once, preserving history, deadline, same id, rewards and date-scoped undone draft',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),y=addPlanDays(d,-1),s=+new Date(y+'T11:03:00'),deadline=addPlanDays(d,4),t={id:'word',...quickTaskDraft('词法',30),planInbox:false,planDay:y,planTime:'11:03',deadline,done:'',completionDraft:{minutes:42,energy:-3.4,actualPlacement:null,completionDay:y}},other={id:'other',...quickTaskDraft('阅读',20),planInbox:false,planDay:y,planTime:'09:00',deadline,done:''},p={id:'parent',...quickTaskDraft('项目',null),subtaskIds:['word'],planInbox:true,deadline,done:''};state.tasks=[p,t,other];state.log=[{id:'f1',type:'focus',taskId:t.id,date:y,minutes:42,focusTitle:'词法',sessionStartedAt:s,sessionEndedAt:s+42*60000,coins:0,xp:0,cat:t.cat,text:'专注词法'}];save();var before=JSON.stringify([state.log,state.coins,state.xp,state.focusMinutes,state.completions])");
 assert.equal(a.run("rolloverUnfinishedTasks()"),true);
 assert.equal(a.run("rolloverUnfinishedTasks()"),false);
 assert.deepEqual(a.json("[t,other].map(x=>[x.id,x.planInbox,x.planDay,x.planTime,x.minutes,x.deadline,x.done])"),a.json("[['word',true,'','',null,deadline,''],['other',true,'','',null,deadline,'']]"));
 assert.equal(a.run("before"),a.run("JSON.stringify([state.log,state.coins,state.xp,state.focusMinutes,state.completions])"));
 assert.equal(a.run("state.taskPlanHistory.length"),2);assert.equal(a.run("taskArchivedPlan(t,y).plan.minutes"),30);assert.equal(a.run("taskArchivedPlan(t,y).completionDraft.minutes"),42);
 assert.equal(a.run("t.completionDraft"),undefined);assert.deepEqual(a.json("taskGroupProgress(p)"),{completed:0,total:1,minutes:42});
 assert.match(a.run("historyTimeline(y)"),/当日原计划（曾顺延）/);assert.match(a.run("historyTimeline(y)"),/专注词法|词法/);
 assert.deepEqual(a.json("inboxTaskGroups().waiting.map(x=>x.id)"),['word','other']);
 assert.equal(a.run("openTaskGroupChildScheduling('parent','word')"),true);
 let html=a.run("el('modal').innerHTML");assert.match(html,/name="start"[^>]*value=""/);assert.match(html,/name="minutes"[^>]*value=""/);
 a.run("closeModal();addTaskToday('word')");assert.equal(a.run("t.minutes"),null);assert.equal(a.run("t.planTime"),'');
 a.run("state.log.unshift({id:'f2',type:'focus',taskId:t.id,date:d,minutes:20,focusTitle:'词法',cat:t.cat,text:'词法',coins:0,xp:0});save()");
 assert.equal(a.run("completionDurationDefaults(t,d).minutes"),20);
 assert.equal(a.run("complete('word',{minutes:20,energy:-1,actualPlacement:null,actualTimeMode:'unknown'})"),true);
 assert.deepEqual(a.json("taskGroupProgress(p)"),{completed:1,total:1,minutes:62});
 const b=app(a.json('state'));assert.deepEqual(b.json("taskGroupProgress(state.tasks.find(x=>x.id==='parent'))"),{completed:1,total:1,minutes:62});assert.equal(b.run("state.taskPlanHistory.length"),2);
});

test('rollover excludes calendar, repeats, future, active timer and pending backfill, and rolls back a failed write',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),y=addPlanDays(d,-1),s=+new Date(y+'T09:00:00'),base={...quickTaskDraft('未完',30),planInbox:false,planDay:y,planTime:'09:00',done:''};state.tasks=[{...base,id:'normal'},{...base,id:'calendar',calendarKey:'fixed'},{...base,id:'repeat',repeat:'daily',planDay:''},{...base,id:'future',planDay:addPlanDays(d,1)},{...base,id:'timer'},{...base,id:'pending',actualDraft:{day:y,start:s,end:s+30*60000,minutes:30,kind:'backfill'}}];state.timer.task='timer';state.timer.sessionStartedAt=Date.now()-60000;state.timer.remaining=state.timer.duration*60-60;save();var before=JSON.stringify(state)");
 a.context.localStorage.setItem=()=>{throw new Error('write failure')};
 assert.equal(a.run("rolloverUnfinishedTasks()"),false);assert.equal(a.run("JSON.stringify(state)"),a.run("before"));
 a.context.localStorage.setItem=(k,v)=>a.storage.set(k,v);a.run("storageIssue='';storageConflict=false");
 assert.equal(a.run("rolloverUnfinishedTasks()"),true);assert.deepEqual(a.json("state.tasks.filter(t=>t.planInbox).map(t=>t.id)"),['normal']);assert.equal(a.run("state.taskPlanHistory.length"),1);
});

test('direct ordinary and project completion default to duration only, while explicit plan confirmation remains available',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),t={id:'ordinary',...quickTaskDraft('词法',30),planDay:d,planTime:'00:03',planInbox:false,done:''};state.tasks=[t];state.log=[];var realNow=Date.now;Date.now=()=>+new Date(d+'T23:59:00')");
 try{
  a.run("taskCompletionForm(t.id)");assert.match(a.run("el('modal').innerHTML"),/name="timeMode" value="unknown" checked/);assert.match(a.run("el('modal').innerHTML"),/name="timeMode" value="plan"/);
  a.run("state.tasks.push({id:'parent',...quickTaskDraft('项目',null),planInbox:true,done:'',subtaskIds:[t.id]});taskCompletionForm(t.id)");
  assert.match(a.run("el('modal').innerHTML"),/name="timeMode" value="unknown" checked/);
 }finally{a.run("Date.now=realNow")}
});

test('project detail left open across midnight schedules a clean next day while archiving the prior plan',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),y=addPlanDays(d,-1),p={id:'parent',...quickTaskDraft('项目',null),planInbox:true,done:'',subtaskIds:['word']},t={id:'word',...quickTaskDraft('词法',30),done:'',planInbox:false,planDay:y,planTime:'11:03'};state.tasks=[p,t];state.log=[];save();taskGroupForm('parent')");
 assert.equal(a.run("rolloverUnfinishedTasks()"),false,'active modal is protected');
 assert.equal(a.run("openTaskGroupChildScheduling('parent','word')"),true);
 assert.equal(a.run("t.planInbox"),true);assert.equal(a.run("taskArchivedPlan(t,y).plan.minutes"),30);
 assert.match(a.run("el('modal').innerHTML"),/name="start"[^>]*value=""/);
 assert.match(a.run("el('modal').innerHTML"),/name="minutes"[^>]*value=""/);
});

test('project task end session preserves actual focus, releases plan and allows repeated same-day and next-day work',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),p={id:'parent',...quickTaskDraft('项目',null),planInbox:true,done:'',subtaskIds:['word']},t={id:'word',...quickTaskDraft('词法',30),done:'',planInbox:false,planDay:d,planTime:'09:00',deadline:addPlanDays(d,5)},ordinary={...t,id:'ordinary'};state.tasks=[p,t,ordinary];state.log=[{id:'f1',type:'focus',taskId:t.id,date:d,minutes:42,focusTitle:'词法',sessionStartedAt:at('09:00'),sessionEndedAt:at('09:42'),cat:t.cat,text:'词法',coins:0,xp:0},{id:'fo',type:'focus',taskId:'ordinary',date:d,minutes:10,cat:t.cat,text:'普通',coins:0,xp:0}];var realNow=Date.now;Date.now=()=>at('23:59');save();var balances=JSON.stringify([state.coins,state.xp,state.completions,state.focusMinutes])");
 try{
  a.run("taskCompletionForm(ordinary.id,true)");assert.doesNotMatch(a.run("el('modal').innerHTML"),/结束本次/);
  a.run("taskCompletionForm(t.id,true)");assert.match(a.run("el('modal').innerHTML"),/结束本次/);
  assert.equal(a.run("endProjectTaskSession(t.id,d)"),true);
  assert.equal(a.run("endProjectTaskSession(t.id,d)"),false);
  assert.deepEqual(a.json("[t.planInbox,t.planDay,t.planTime,t.minutes,t.done]"),[true,'','',null,'']);
  assert.equal(a.run("state.log.find(l=>l.id==='f1').taskSessionEnded"),true);
  assert.equal(a.run("balances"),a.run("JSON.stringify([state.coins,state.xp,state.completions,state.focusMinutes])"));
  assert.deepEqual(a.json("taskGroupProgress(p)"),{completed:0,total:1,minutes:42});
  assert.match(a.run("agendaRecordedActivities(d,new Set([t.id])).timed[0].html"),/本次已结束/);
  assert.equal(a.run("saveTaskGroupChildSchedule(p.id,t.id,d,'11:00',25)"),true);
  assert.deepEqual(a.json("taskFocusRemaining(t,d)"),{planned:25,recorded:0,remaining:25});
  assert.equal(a.run("completionDurationDefaults(t,d).planned"),25);
  a.run("state.log.unshift({id:'f2',type:'focus',taskId:t.id,date:d,minutes:20,focusTitle:'词法',sessionStartedAt:at('11:00'),sessionEndedAt:at('11:20'),cat:t.cat,text:'词法',coins:0,xp:0});save()");
  assert.equal(a.run("agendaRecordedActivities(d,new Set([t.id])).timed.length"),1);
  assert.equal(a.run("endProjectTaskSession(t.id,d)"),true);
  assert.deepEqual(a.json("taskGroupProgress(p)"),{completed:0,total:1,minutes:62});
  assert.equal(a.run("state.taskPlanHistory.length"),2);
  assert.equal(a.run("taskArchivedPlan(t,d).plan.minutes"),25);
  assert.equal(a.run("saveTaskGroupChildSchedule(p.id,t.id,d,'14:00',15)"),true);
  assert.equal(a.run("rolloverUnfinishedTasks(addPlanDays(d,1),true)"),true);
  assert.equal(a.run("state.taskPlanHistory.filter(r=>r.taskId===t.id).length"),3);
  assert.equal(a.run("taskArchivedPlan(t,d).plan.minutes"),15);
  assert.equal(a.run("saveTaskGroupChildSchedule(p.id,t.id,d,'15:00',10)"),true);
  a.run("state.log.unshift({id:'f3',type:'focus',taskId:t.id,date:d,minutes:10,focusTitle:'词法',sessionStartedAt:at('15:00'),sessionEndedAt:at('15:10'),cat:t.cat,text:'词法',coins:0,xp:0});save()");
  assert.equal(a.run("completionDurationDefaults(t,d).minutes"),72);
  assert.equal(a.run("complete(t.id,{minutes:72,energy:-2,actualPlacement:null,actualTimeMode:'unknown'})"),true);
  assert.deepEqual(a.json("taskGroupProgress(p)"),{completed:1,total:1,minutes:72});
  assert.equal(a.run("state.log.filter(l=>l.type==='task').length"),1);
  assert.equal(a.run("agendaRecordedActivities(d,new Set([t.id])).timed.length"),2);
  const b=app(a.json('state'));assert.deepEqual(b.json("taskGroupProgress(state.tasks.find(t=>t.id==='parent'))"),{completed:1,total:1,minutes:72});assert.equal(b.run("state.log.filter(l=>l.taskSessionEnded).length"),2);
 }finally{a.run("Date.now=realNow")}
});

test('ending a project session fails atomically when saving fails',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),p={id:'parent',...quickTaskDraft('项目',null),planInbox:true,done:'',subtaskIds:['word']},t={id:'word',...quickTaskDraft('词法',30),done:'',planInbox:false,planDay:d,planTime:'09:00'};state.tasks=[p,t];state.log=[{id:'f1',type:'focus',taskId:t.id,date:d,minutes:42,cat:t.cat,text:'词法',coins:0,xp:0}];save();var before=JSON.stringify(state)");
 a.context.localStorage.setItem=()=>{throw new Error('write failure')};
 assert.equal(a.run("endProjectTaskSession(t.id,d)"),false);
 assert.equal(a.run("JSON.stringify(state)"),a.run("before"));
});

test('partial project task feedback persists per visit, settles only outstanding EP and remains readable after closure',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),at=h=>+new Date(d+'T'+h+':00'),p={id:'parent',...quickTaskDraft('项目',null),planInbox:true,done:'',subtaskIds:['word']},t={id:'word',...quickTaskDraft('词法',42),energyMode:'auto',done:'',planInbox:false,planDay:d,planTime:'09:00'};state.tasks=[p,t];state.log=[{id:'f1',type:'focus',taskId:t.id,date:d,minutes:42,focusTitle:'词法',sessionStartedAt:at('09:00'),sessionEndedAt:at('09:42'),cat:t.cat,text:'词法',coins:0,xp:0,note:'原专注笔记'}];var realNow=Date.now;Date.now=()=>at('23:59');save();var balances=JSON.stringify([state.coins,state.xp,state.completions]);var ep1=completionFeelingEnergy(-2,42),ep2=completionFeelingEnergy(1,30),ep3=completionFeelingEnergy(-1,10)");
 try{
  assert.equal(a.run("endProjectTaskSession(t.id,d,{mode:'unselected',note:'不保存'})"),false);
  assert.equal(a.run("endProjectTaskSession(t.id,d,{mode:'-2',note:'有点累但很充实'})"),true);
  a.run("if(imprintReviewDraft)imprintReviewFinish(false)");
  assert.equal(a.run("state.log[0].energy"),a.run("ep1"));
  assert.equal(a.run("state.log[0].energyFeedbackLevel"),-2);
  assert.equal(a.run("state.log[0].note"),'原专注笔记\n\n有点累但很充实');
  assert.equal(a.run("projectSessionEnergyCredit(t.id,d)"),42);
  assert.equal(a.run("balances"),a.run("JSON.stringify([state.coins,state.xp,state.completions])"));
  assert.equal(a.run("saveTaskGroupChildSchedule(p.id,t.id,d,'11:00',30)"),true);
  a.run("state.log.unshift({id:'f2',type:'focus',taskId:t.id,date:d,minutes:30,focusTitle:'词法',sessionStartedAt:at('11:00'),sessionEndedAt:at('11:30'),cat:t.cat,text:'词法',coins:0,xp:0});save()");
  assert.equal(a.run("taskCompletionEnergyResult(t,72,'1',{},d).energy"),a.run("ep2"));
  assert.equal(a.run("endProjectTaskSession(t.id,d,{mode:'1',note:'状态很好'})"),true);
  a.run("if(imprintReviewDraft)imprintReviewFinish(false)");
  assert.equal(a.run("projectSessionEnergyCredit(t.id,d)"),72);
  assert.equal(a.run("taskCompletionEnergyResult(t,72,'unselected',{},d).energySource"),'settled');
  assert.equal(a.run("saveTaskGroupChildSchedule(p.id,t.id,d,'15:00',10)"),true);
  a.run("state.log.unshift({id:'f3',type:'focus',taskId:t.id,date:d,minutes:10,focusTitle:'词法',sessionStartedAt:at('15:00'),sessionEndedAt:at('15:10'),cat:t.cat,text:'词法',coins:0,xp:0});save()");
  assert.equal(a.run("complete(t.id,{minutes:82,...taskCompletionEnergyResult(t,82,'-1',{},d),note:'全部完成',actualPlacement:null})"),true);
  assert.equal(a.run("completionRecord(t).energy"),a.run("ep3"));
  assert.equal(a.run("completionRecord(t).taskEnergyMinutes"),10);
  assert.equal(a.run("energyLedgerOrder(d).reduce((n,l)=>epRound(n+l.energy),0)"),a.run("epRound(ep1+ep2+ep3)"));
  assert.deepEqual(a.json("taskGroupProgress(p)"),{completed:1,total:1,minutes:82});
  assert.equal(a.run("reviewEnergySamples(d,d).filter(x=>x.source==='subjective').length"),3);
  assert.equal(a.run("taskGroupClose(p.id,true)"),true);
  a.run("taskGroupForm(p.id)");
  let html=a.run("el('modal').innerHTML");assert.match(html,/已结项/);assert.match(html,/投入记录/);assert.match(html,/有点累但很充实/);assert.match(html,/状态很好/);assert.match(html,/全部完成/);
  const b=app(a.json('state'));assert.equal(b.run("projectSessionEnergyCredit('word',date())"),72);
  assert.match(b.run("taskGroupFeedbackMarkup(state.tasks.find(x=>x.id==='parent'))"),/状态很好/);
 }finally{a.run("Date.now=realNow")}
});

test('fully credited visits have no extra final energy or fake neutral sample, undo preserves partial feedback',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),p={id:'parent',...quickTaskDraft('项目',null),done:'',planInbox:true,subtaskIds:['word']},t={id:'word',...quickTaskDraft('词法',30),energyMode:'manual',energy:-3,done:'',planInbox:false,planDay:d,planTime:''};state.tasks=[p,t];state.log=[{id:'f1',type:'focus',taskId:t.id,date:d,minutes:10,cat:t.cat,text:'词法',coins:0,xp:0},{id:'f2',type:'focus',taskId:t.id,date:d,minutes:20,cat:t.cat,text:'词法',coins:0,xp:0}];save()");
 assert.equal(a.run("endProjectTaskSession(t.id,d,{mode:'fixed',note:''})"),true);
 assert.equal(a.run("projectSessionEnergyCredit(t.id,d)"),30);
 assert.equal(a.run("state.log.filter(l=>Number.isFinite(l.energy)).length"),1);
 assert.equal(a.run("complete(t.id,{minutes:30,...taskCompletionEnergyResult(t,30,'fixed',{},d),actualPlacement:null})"),true);
 assert.equal(a.run("completionRecord(t).energy"),0);
 assert.equal(a.run("reviewEnergySamples(d,d).length"),1);
 assert.equal(a.run("undoCompletion(t.id,completionRecord(t).id)"),true);
 assert.equal(a.run("projectSessionEnergyCredit(t.id,d)"),30);
 assert.equal(a.run("state.log.filter(l=>Number.isFinite(l.energy)).length"),1);
});

test('cross-day project child rewards use all prior focus plus completion day actual, preserving EP and exact reversal',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),y=addPlanDays(d,-1),z=addPlanDays(d,-2),p={id:'parent',...quickTaskDraft('教材修订',null),done:'',subtaskIds:['word'],planInbox:true},t={id:'word',...quickTaskDraft('词法',30),done:'',planInbox:false,planDay:d,planTime:'',rewardMode:'auto',randomMode:'off',energyMode:'auto'};state.tasks=[p,t];state.log=[{id:'f1',taskId:t.id,type:'focus',date:y,minutes:42,cat:t.cat,text:'词法',coins:4,xp:3,taskSessionEnded:true,taskSessionFeedbackId:'f1',energy:-2,energyModel:1,energyFeedbackLevel:-2},{id:'f0',taskId:t.id,type:'focus',date:z,minutes:18,cat:t.cat,text:'词法',coins:2,xp:1},{id:'f2',taskId:t.id,type:'focus',date:d,minutes:30,cat:t.cat,text:'词法',coins:0,xp:0}];save();var expectedReceipt=completionReceipt(t,d),raw=baseReceiptAmount({...expectedReceipt,priorFocusMinutes:0},90),expected={coins:Math.max(0,raw.coins-6),xp:Math.max(0,raw.xp-4)},ep=completionFeelingEnergy(-1,30);var before=[state.coins,state.xp]");
 assert.equal(a.run("expectedReceipt.priorFocusMinutes"),60);
 assert.deepEqual(a.json("taskRewardRange(t,30,d)"),a.json("({coins:[expected.coins,expected.coins],xp:[expected.xp,expected.xp]})"));
 assert.equal(a.run("complete(t.id,{minutes:30,...taskCompletionEnergyResult(t,30,'-1',{},d),actualPlacement:null})"),true);
 assert.deepEqual(a.json("({coins:completionRecord(t).coins,xp:completionRecord(t).xp})"),a.json("expected"));
 assert.equal(a.run("completionRecord(t).energy"),a.run("ep"));
 assert.equal(a.run("completionRecord(t).minutes"),30);
 assert.equal(a.run("completionRecord(t).rewardReceipt.priorFocusMinutes"),60);
 assert.deepEqual(a.json("taskGroupProgress(p)"),{completed:1,total:1,minutes:90});
 assert.deepEqual(a.json("correctedReward(completionRecord(t),30)"),a.json("expected"));
 assert.equal(a.run("undoCompletion(t.id,completionRecord(t).id)"),true);
 assert.deepEqual(a.json("[state.coins,state.xp]"),a.json("before"));
 assert.equal(a.run("state.log.filter(l=>l.type==='focus').length"),3);
});

test('review folds project children without duplicating totals and keeps closed projects, period, metrics and same-name ordinary tasks separate',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),y=addPlanDays(d,-1),p={id:'parent',...quickTaskDraft('教材修订',null),done:d,subtaskIds:['word','syntax'],planInbox:true},t={id:'word',...quickTaskDraft('词法',30),done:d},u={id:'syntax',...quickTaskDraft('句法',30),done:d},o={id:'other',...quickTaskDraft('教材修订',20),done:d};state.tasks=[p,t,u,o];state.log=[{id:'f1',taskId:t.id,type:'focus',date:y,minutes:40,cat:t.cat,text:'词法',coins:0,xp:0},{id:'f2',taskId:t.id,type:'focus',date:d,minutes:30,cat:t.cat,text:'词法',coins:0,xp:0},{id:'c1',taskId:t.id,type:'task',date:d,minutes:30,cat:t.cat,text:'词法',coins:0,xp:8},{id:'c2',taskId:u.id,type:'task',date:d,minutes:20,cat:t.cat,text:'句法',coins:0,xp:5},{id:'c3',taskId:o.id,type:'task',date:d,minutes:10,cat:t.cat,text:'教材修订',coins:0,xp:2}];save()");
 assert.deepEqual(a.json("reviewInvestmentGroups(recordTraceInvestmentRows(d,d,'minutes')).map(g=>[g.key,g.amount])"),[['project:parent',50],['教材修订',10]]);
 assert.deepEqual(a.json("reviewInvestmentGroups(recordTraceInvestmentRows(y,d,'minutes')).map(g=>[g.key,g.amount])"),[['project:parent',90],['教材修订',10]]);
 assert.deepEqual(a.json("reviewInvestmentGroups(recordTraceInvestmentRows(d,d,'tasks')).map(g=>[g.key,g.amount])"),[['project:parent',2],['教材修订',1]]);
 assert.deepEqual(a.json("reviewInvestmentGroups(recordTraceInvestmentRows(d,d,'xp')).map(g=>[g.key,g.amount])"),[['project:parent',13],['教材修订',2]]);
 assert.equal(a.run("reflectElements(d,d).totalMinutes"),60);
 const html=a.run("reviewInvestmentMarkup(t.cat,recordTraceInvestmentRows(d,d,'minutes'),'minutes',()=>{})");
 assert.match(html,/review-project-children/);assert.match(html,/project:parent:child:word/);assert.match(html,/project:parent:child:syntax/);assert.match(html,/占本项目时长/);
 assert.doesNotMatch(html,/data-trace-detail="[^"]*project:parent" open/);
});

test('review reclassification moves matching task and focus records, balances and future recurrence without changing totals',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),y=addPlanDays(d,-1),t={id:'words',...quickTaskDraft('百词斩',30,'daily'),cat:1,done:d,planDay:d,planInbox:false},o={id:'other',...quickTaskDraft('Speakout',20),cat:1,done:''};state.tasks=[t,o];state.log=[{id:'c1',type:'task',taskId:t.id,date:d,text:'百词斩',cat:1,minutes:30,coins:4,xp:6,energy:-2,note:'累'},{id:'f1',type:'focus',taskId:t.id,date:d,text:'专注30分钟',cat:1,minutes:30,coins:0,xp:2},{id:'old',type:'focus',taskId:t.id,date:y,focusTitle:'百词斩',cat:1,minutes:20,coins:1,xp:3},{id:'other',type:'task',taskId:o.id,date:d,text:'Speakout',cat:1,minutes:20,coins:4,xp:2}];state.attr[1]=13;state.attr[4]=5;state.xp=18;state.coins=9;save();var spec={name:'百词斩',cat:1,from:d,to:d},before=JSON.stringify([state.xp,state.coins,state.focusMinutes,state.completions,reflectElements(d,d).totalMinutes]);");
 assert.equal(a.run("reviewReclassifyRows(spec).length"),2);
 assert.match(a.run("reviewInvestmentMarkup(1,recordTraceInvestmentRows(d,d,'minutes'),'minutes',()=>{},{from:d,to:d})"),/调整所属元素/);
 assert.equal(a.run("reviewReclassifyActivity(spec,4,'period',true)"),true);
 assert.deepEqual(a.json("state.log.map(l=>l.cat)"),[4,4,1,1]);
 assert.deepEqual(a.json("[state.attr[1],state.attr[4]]"),[5,13]);
 assert.equal(a.run("state.log[0].note"),'累');
 assert.equal(a.run("state.log[0].energy"),-2);
 assert.equal(a.run("t.cat"),4);
 assert.equal(a.run("smartMatch('百词斩').cat"),4);
 assert.equal(a.run("o.cat"),1);
 assert.equal(a.run("reflectElements(d,d).values[4].minutes"),30);
 assert.equal(a.run("JSON.stringify([state.xp,state.coins,state.focusMinutes,state.completions,reflectElements(d,d).totalMinutes])"),a.run("before"));
 assert.equal(a.run("reviewReclassifyActivity(spec,4,'all',false)"),true);
 assert.deepEqual(a.json("state.log.map(l=>l.cat)"),[4,4,4,1]);
 assert.deepEqual(a.json("[state.attr[1],state.attr[4]]"),[2,16]);
 assert.equal(a.run("reviewReclassifyActivity(spec,4,'all',false)"),false);
 const b=app(a.json('state'));assert.deepEqual(b.json("state.log.map(l=>l.cat)"),[4,4,4,1]);
});

test('review reclassification limits project children and rolls back when storage fails',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),p={id:'p',...quickTaskDraft('项目',null),cat:1,subtaskIds:['a','b'],done:''},t={id:'a',...quickTaskDraft('词法',20),cat:1,inheritParentCat:true,done:''},u={id:'b',...quickTaskDraft('词法',20),cat:1,done:''};state.tasks=[p,t,u];state.log=[{id:'l1',type:'focus',taskId:'a',date:d,text:'词法',cat:1,minutes:20,xp:2,coins:0},{id:'l2',type:'focus',taskId:'b',date:d,text:'词法',cat:1,minutes:30,xp:3,coins:0}];state.attr[1]=5;state.xp=5;save();var spec={name:'词法',cat:1,taskId:'a',from:d,to:d},before=JSON.stringify(state)");
 assert.equal(a.run("reviewReclassifyRows(spec,'all').length"),1);
 a.context.localStorage.setItem=()=>{throw new Error('write failure')};
 assert.equal(a.run("reviewReclassifyActivity(spec,4,'all',true)"),false);
 assert.equal(a.run("JSON.stringify(state)"),a.run("before"));
});

test('journey goal lock note is separate from the three-option picker',()=>{
 const a=app(undefined,true);
 const html=a.run("journeyGoalChoice({goalType:'ongoing'},true)");
 assert.match(html,/<\/fieldset><small class="muted journey-goal-lock-note">已有历史记录/);
 assert.equal((html.match(/name="goalType"/g)||[]).length,3);
 assert.doesNotMatch(a.run("journeyGoalChoice({goalType:'ongoing'},false)"),/journey-goal-lock-note/);
});

test('project session secondary action remains available, requires only outstanding feedback and preserves the cancel action',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),p={id:'parent',...quickTaskDraft('项目',null),done:'',subtaskIds:['word'],planInbox:true},t={id:'word',...quickTaskDraft('词法',30),energyMode:'auto',done:'',planInbox:false,planDay:d,planTime:'09:00'};state.tasks=[p,t];state.log=[{id:'f1',type:'focus',taskId:t.id,date:d,minutes:30,cat:t.cat,text:'词法',coins:0,xp:0}];save();taskCompletionForm(t.id)");
 const html=a.run("el('modal').innerHTML");
 assert.match(html,/class="full project-session-action" id="endProjectSession"/);
 assert.match(html,/class="muted project-session-hint">保留本次投入与感受，不结算任务奖励。/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/#taskcompletion \.project-session-action\{margin-top:10px;/);assert.match(css,/#taskcompletion \.project-session-hint\{display:block;margin:8px 0 0;text-align:center;/);
 assert.match(html,/onclick="closeModal\(\)">撤销完成/);
 a.run("var f=el('taskcompletion');f.dataset={taskId:t.id,completionDay:d,energyChoice:'unselected'};f.elements={minutes:{value:'30'},note:{value:'本次感受'}};var before=JSON.stringify(state)");
 assert.equal(a.run("projectSessionFeedbackState(t,d,'unselected').ready"),false);
 a.run("completionUpdate(t.id)");
 assert.equal(a.run("el('endProjectSession').disabled"),false);
 assert.equal(a.run("el('endProjectSession').textContent"),'结束本次');
 assert.equal(a.run("endProjectTaskSessionFromForm(t.id,d)"),false);
 assert.equal(a.run("JSON.stringify(state)"),a.run("before"));
 a.run("t.completionDraft={completionDay:d,energy:-3,energyModel:1,energyFeedbackLevel:-2};f.dataset.energyChoice='restored';save()");
 assert.equal(a.run("projectSessionFeedbackState(t,d,'restored').ready"),true);
 assert.equal(a.run("projectSessionFeedbackState(t,d,'restored').energy"),a.run("completionFeelingEnergy(-2,30)"));
 assert.equal(a.run("endProjectTaskSessionFromForm(t.id,d)"),true);
 assert.equal(a.run("state.log[0].energy"),a.run("completionFeelingEnergy(-2,30)"));
 assert.equal(a.run("state.log[0].note"),'本次感受');
 assert.equal(a.run("t.done"),'');
 assert.equal(a.run("projectTaskSessionCanEnd(t,d)"),false);
});

test('project session with existing recorded energy needs no repeated feedback and changes no energy or reward',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),p={id:'parent',...quickTaskDraft('项目',null),done:'',subtaskIds:['word'],planInbox:true},t={id:'word',...quickTaskDraft('词法',30),energyMode:'auto',done:'',planInbox:false,planDay:d,planTime:'09:00'};state.tasks=[p,t];state.log=[{id:'f1',type:'focus',taskId:t.id,date:d,minutes:30,cat:t.cat,text:'词法',coins:2,xp:1,energy:-2,energyModel:1,energyFeedbackLevel:-2,note:'原有感受'}];save();var f=el('taskcompletion');f.dataset={energyChoice:'unselected'};f.elements={note:{value:'补充'}};var before=JSON.stringify([state.xp,state.coins,state.completions])");
 assert.deepEqual(a.json("projectSessionFeedbackState(t,d,'unselected')"),{minutes:0,mode:null,ready:true,energy:0});
 assert.equal(a.run("endProjectTaskSessionFromForm(t.id,d)"),true);
 assert.equal(a.run("state.log[0].energy"),-2);
 assert.equal(a.run("state.log[0].note"),'原有感受\n\n补充');
 assert.equal(a.run("JSON.stringify([state.xp,state.coins,state.completions])"),a.run("before"));
 assert.equal(a.run("state.log[0].taskSessionEnded"),true);
 assert.equal(a.run("projectSessionEnergyCredit(t.id,d)"),30);
 assert.equal(a.run("taskCompletionEnergyResult(t,30,'unselected',{},d).energySource"),'settled');
 assert.equal(a.run("endProjectTaskSessionFromForm(t.id,d)"),false);
});

test('explicit focus finish click does not rely on browser submitter and final confirmation updates timeline once',()=>{
 for(const [count,reason,project] of [[20,'done',false],[30,'actual',true],[40,'actual',false]]){
  const a=app(undefined,true);
  a.run("var d=date(),now=+new Date(d+'T12:00:00'),originalNow=Date.now;Date.now=()=>now;var t={id:'word',...quickTaskDraft('词法',30),done:'',planDay:d,planTime:'11:00',planInbox:false},p={id:'p',...quickTaskDraft('修订',null),planInbox:true,done:'',subtaskIds:[t.id]};state.tasks="+(project?"[p,t]":"[t]")+";state.log=[];state.timer.task=t.id;state.timer.journeyId='';state.timer.duration=30;state.timer.remaining="+(30-count)*60+";state.timer.end=null;state.timer.sessionPausedAt=now;state.timer.sessionStartedAt=now-"+count*60000+";focusEndForm()");
  a.context.FormData=class{get(k){return k==='reason'?reason:null}};
  const form=count<30?'focusend':'focusgoalend';
  const html=a.run("el('modal').innerHTML");assert.match(html,/type="button" onclick="focusEndSubmitTask\(this\)" name="finishTask"/);
  a.run("var f=el('"+form+"');f.elements={overtimeChoice:{value:'"+reason+"'}};var validForm=false;f.reportValidity=()=>validForm;var btn={form:f,name:'finishTask',value:'1',disabled:false};var beforeFocus=state.focusMinutes");
  assert.equal(a.run("focusEndSubmitTask(btn)"),false);
  assert.equal(a.run("state.log.length"),0);
  a.run("validForm=true");
  assert.equal(a.run("focusEndSubmitTask(btn)"),true);
  assert.match(a.run("el('modal').innerHTML"),/id="taskcompletion"/);
  if(project)assert.match(a.run("el('modal').innerHTML"),/结束本次/);
  assert.equal(a.run("state.focusMinutes-beforeFocus"),count);
  assert.equal(a.run("done(t)"),false);
  a.run("focusEndSubmitTask(btn)");
  assert.equal(a.run("state.log.filter(l=>l.type==='focus').length"),1);
  a.run("var cf=el('taskcompletion'),input={id:'taskcompletion',dataset:{taskId:t.id,completionDay:d,energyChoice:'-1'},elements:{timeMode:{value:'focus'},minutes:{value:'"+count+"'},note:{value:''}},querySelector:k=>k==='.completion-time'?{dataset:{focusMinutes:'"+count+"',focusStart:String(now-"+count*60000+"),focusEnd:String(now)}}:null};cf.onsubmit({preventDefault(){},target:input})");
  assert.equal(a.run("done(t)"),true);
  assert.equal(a.run("state.log.filter(l=>l.type==='task').length"),1);
  assert.equal(a.run("state.log.filter(l=>l.type==='focus').length"),1);
  assert.equal(a.run("agendaTaskItem(t,d).completed"),true);
  assert.match(a.run("agendaTaskItem(t,d).html"),/agenda-done/);
  assert.match(a.run("agendaTaskItem(t,d).node"),/node-completed/);
  const before=a.json("[state.coins,state.xp,state.completions]");a.run("cf.onsubmit({preventDefault(){},target:input})");assert.deepEqual(a.json("[state.coins,state.xp,state.completions]"),before);
 }
});

test('ordinary task and reliable focus energy groups reuse the calendar fold while preserving shortcuts, uncertain records and the ledger',()=>{
 const a=app(undefined,true);
 a.run("var b=LifeCalendar.bounds(),at=(h,m=0)=>b.start+(h*60+m)*60000,now=at(18),d=b.day,originalNow=Date.now;Date.now=()=>now;var t={id:'word',...quickTaskDraft('词法',60),done:'',planDay:d,planTime:'12:00',planInbox:false};state.tasks=[t];state.log=[{id:'lunch',type:'energy_event',date:d,time:at(12,27),energy:2,text:'吃饭'},{id:'focus',type:'focus',date:d,time:at(15),sessionStartedAt:at(14),sessionEndedAt:at(15),minutes:60,text:'自由专注',focusTitle:'自由专注',cat:4,coins:0,xp:0},{id:'rest',type:'energy_event',date:d,time:at(14,30),energy:1,text:'休息'},{id:'boundary',type:'energy_event',date:d,time:at(15),energy:1,text:'边界'},{id:'outside',type:'energy_event',date:d,time:at(16),energy:1,text:'独立'}];save();var task=agendaTaskItem(t,d),focus=agendaRecordedActivities(d).timed.find(x=>x.source==='focus')");
 const before=a.json('state'),html=a.run('agendaTimelineRows([task,focus],b,true,now)');
 assert.equal((html.match(/期间能量事件 1 项/g)||[]).length,2);
 assert.match(html,/taskFocusEntry\('word'\)/);
 for(const summary of html.match(/<summary[^>]*>[\s\S]*?<\/summary>/g)||[])assert.doesNotMatch(summary,/taskFocusEntry\('word'\)/);
 assert.match(html,/energyEventForm\('lunch'\)/);assert.match(html,/energyEventForm\('rest'\)/);
 assert.match(html,/data-energy-id="boundary"/);assert.match(html,/data-energy-id="outside"/);
 assert.doesNotMatch(html,/data-energy-id="lunch"|data-energy-id="rest"|agenda-energy-continuation/);
 assert.deepEqual(a.json('state'),before);
 a.run("state.log.find(l=>l.id==='focus').sessionHadPause=true;focus=agendaRecordedActivities(d).timed.find(x=>x.source==='focus')");
 assert.match(a.run('agendaTimelineRows([task,focus],b,true,now)'),/data-energy-id="rest"/);
 assert.match(a.run("agendaTimelineRows([task,{start:at(12,10),end:null,cat:1,html:'UNKNOWN'}],b,true,now)"),/data-energy-id="lunch"/);
});

test('journey history week matrix selects exact dates, navigates full weeks and preserves trace return and data',()=>{
 const a=app();a.run("var now=date(),mon=bweek(now),prev=addPlanDays(mon,-7),sun=addPlanDays(mon,6),p={...journeyDefault('英语积累'),id:'english',goalType:'ongoing',start:prev,total:0,records:[{id:'past',day:prev,minutes:18,quantity:0,focusId:'',note:'前周记录'},{id:'manual',day:mon,minutes:12,quantity:0,focusId:'',note:'选中周一'}]};state.journeys=[p];state.log=[]");
 const before=a.json('state');
 assert.equal(a.run("journeyHistoryWeek(p).calendarDays.length"),7);
 assert.equal(a.run("journeyHistoryWeek(p).to"),a.run('sun'));
 assert.equal(a.run("journeyHistoryWeek(p).minutes"),12);
 assert.equal(a.run("journeyHistoryWeek(p,prev).minutes"),18);
 a.run("journeyHistory('english','week',prev,prev)");let html=a.run("el('modal').innerHTML");assert.match(html,/历史周记录/);assert.match(html,/前周记录/);assert.doesNotMatch(html,/选中周一/);assert.match(html,/aria-label="上一周" disabled/);assert.match(html,/onclick="journeyHistory\(&quot;english&quot;,&quot;week&quot;/);
 const id=Number(html.match(/recordTraceInvoke\((\d+)\)/)[1]);assert.equal(a.run('recordTraceInvoke('+id+')'),true);assert.match(a.run("el('modal').innerHTML"),/编辑手动记录/);a.run('closeModal()');assert.match(a.run("el('modal').innerHTML"),/前周记录/);
 a.run("journeyHistory('english','week',mon,mon)");html=a.run("el('modal').innerHTML");assert.match(html,/选中周一/);assert.doesNotMatch(html,/前周记录/);assert.match(html,/aria-label="下一周" disabled/);assert.equal((html.match(/class="journey-history-day(?: |")/g)||[]).length,7);
 assert.deepEqual(a.json('state'),before);
});
test('journey all history aggregates the same activity across source types and restores activity drill-down',()=>{
 const a=app();a.run("var day=date(),p={...journeyDefault('积累'),id:'allgroup',goalType:'ongoing',start:addPlanDays(day,-7),records:[{id:'direct',day,minutes:12,quantity:0,focusId:'f1'}]};state.journeys=[p];state.log=[{id:'f1',type:'focus',date:day,minutes:12,focusTitle:'百词斩',note:'专注感受'},{id:'t1',type:'task',date:day,text:'百词斩',minutes:15,linkedJourneyId:'allgroup',note:'完成感受'},{id:'t2',type:'task',date:day,text:'阅读',minutes:6,linkedJourneyId:'allgroup'}]");
 const before=a.json('state');const groups=a.json("journeyHistoryActivities(p).map(g=>[g.title,g.minutes,g.rows.length])");assert.deepEqual(groups,[['百词斩',27,2],['阅读',6,1]]);
 a.run("journeyHistory('allgroup')");let html=a.run("el('modal').innerHTML");assert.match(html,/百词斩 · 27 分钟 · 2 次投入/);assert.match(html,/阅读 · 6 分钟 · 1 次投入/);assert.doesNotMatch(html,/专注感受/);
 const group=Number(html.match(/recordTraceInvoke\((\d+)\)/)[1]);assert.equal(a.run('recordTraceInvoke('+group+')'),true);html=a.run("el('modal').innerHTML");assert.match(html,/专注感受/);assert.match(html,/完成感受/);assert.doesNotMatch(html,/查看原记录 · 阅读/);
 a.run('closeModal()');assert.match(a.run("el('modal').innerHTML"),/journey-history-activity-grid/);assert.deepEqual(a.json('state'),before);
});

test('journey records reuse the project weekly totals and keep trend charts only in project details',()=>{
 const a=app();a.run("var d=date(),p={...journeyDefault('运动'),id:'ongoing',goalType:'ongoing',goalPeriod:'week',goalMinutes:100,start:addPlanDays(bweek(d),-7),records:[{id:'r1',day:d,minutes:20,quantity:0,note:'运动随记'}]},q={...journeyDefault('阅读'),id:'cum',goalType:'cumulative',unit:'小时',total:30,start:addPlanDays(bweek(d),-7),records:[{id:'r2',day:d,minutes:60,quantity:0}]};state.journeys=[p,q];state.log=[]");
 const before=a.json('state');
 assert.deepEqual(a.json("((w)=>[w.minutes,w.quantity,w.days])(journeyHistoryWeek(p))"),a.json("((w)=>[w.minutes,w.quantity,w.days])(journeyWeek(p))"));
 assert.match(a.run('journeyView()'),/近4周投入/);assert.match(a.run('journeyView()'),/积累轨迹/);
 for(const id of ['ongoing','cum'])for(const scope of ['week','all']){a.run("journeyHistory("+JSON.stringify(id)+","+JSON.stringify(scope)+")");const html=a.run("el('modal').innerHTML");assert.doesNotMatch(html,/投入趋势|积累轨迹|journey-stat-chart/)}
 assert.deepEqual(a.json('state'),before);
});
test('journey activity cards share existing name normalization while retaining only linked records',()=>{
 const a=app();a.run("var d=date(),p={...journeyDefault('英文'),id:'eng',goalType:'ongoing',start:d,records:[]};state.journeys=[p];state.log=[{id:'t1',type:'task',date:d,text:'Speakout 3rd Edition',minutes:10,linkedJourneyId:'eng'},{id:'t2',type:'task',date:d,text:'ＳＰＥＡＫＯＵＴ  3rd Edition',minutes:20,linkedJourneyId:'eng'},{id:'t3',type:'task',date:d,text:'Speakout 3rd Edition',minutes:60,linkedJourneyId:''}]");
 const before=a.json('state');assert.deepEqual(a.json("journeyHistoryActivities(p).map(g=>[g.key,g.minutes,g.rows.length])"),[['speakout 3rd edition',30,2]]);
 a.run("journeyHistoryActivity('eng','speakout 3rd edition')");assert.match(a.run("el('modal').innerHTML"),/10 分钟/);assert.match(a.run("el('modal').innerHTML"),/20 分钟/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/60 分钟/);assert.deepEqual(a.json('state'),before);
});

test('energy adjustment is collapsed by default, keeps its disclosure on editing, and preserves historical notes',()=>{
 const a=app();a.run("state.rhythm.days={};state.rhythm.days[addPlanDays(date(),-1)]={...dayRecord(),notes:'昨日记录',initial:30,cap:50};var historical=JSON.stringify(state.rhythm.days[addPlanDays(date(),-1)])");
 let v=a.run('rhythmView()');assert.match(v,/<details class="rhythm-energy-adjust" id="daily-state-heading" tabindex="-1" ontoggle=/);assert.match(v,/<details class="rhythm-state-note">/);
 a.run("openDailyState()");assert.match(a.run('rhythmView()'),/id="daily-state-heading" tabindex="-1" open /);
 a.run("saveRhythmDay({cap:50,initial:30,notes:'今日记录'})");v=a.run('rhythmView()');assert.match(v,/dailyModeForm\(\)/);assert.match(v,/rhythm-state-saved-note">今日记录/);
 a.run("rhythmStateEdit('advanced')");assert.match(a.run('rhythmView()'),/<details class="rhythm-state-advanced" open>/);a.run('rhythmStateCancel()');
 assert.equal(a.run("JSON.stringify(state.rhythm.days[addPlanDays(date(),-1)])===historical"),true);
 assert.match(a.run('rhythmJournal()'),/昨日记录/);
 a.run("el('daily-state-heading').open=false;rhythmEnergyAdjustChanged(el('daily-state-heading'))");assert.doesNotMatch(a.run('rhythmView()'),/id="daily-state-heading" tabindex="-1" open /);
});

test('weekly observation changes compare elapsed calendar days and honor direction without treating missing as zero',()=>{
 const a=app();
 a.run("var obs={...bdefault(),created:'2026-11-02',name:'游戏',rules:[brule({from:'2026-11-02',direction:'reduce',metric:'minutes',target:180})],entries:[{day:'2026-11-17',minutes:344,count:1},{day:'2026-11-24',minutes:500,count:1},{day:'2026-11-27',minutes:100,count:1},{day:'2026-12-01',minutes:10,count:1}]};state.behaviors=[obs]");
 const before=a.json('state'),r=a.json("behaviorChangeSummary(obs,'2026-12-02')");assert.equal(r.label,'记录改善');assert.equal(r.delta,'↓ 490 分钟');assert.equal(r.previous,500);assert.equal(r.current,10);assert.equal(r.confirmed,false);assert.match(a.run("behaviorChangeMarkup(behaviorChangeSummary(obs,'2026-12-02'))"),/<strong>记录改善<\/strong><small>较同期 · ↓ 490 分钟/);assert.deepEqual(a.json('state'),before);
 a.run("obs.entries.push({day:'2026-12-02',minutes:540,count:1})");assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-02').label"),'反向努力');assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-02').delta"),'↑ 50 分钟');
 a.run("obs.rules[0].direction='increase'");assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-02').label"),'记录改善');
 a.run("obs.rules[0].direction='observe'");assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-02').label"),'本周较上周同期');
 a.run("obs.entries.splice(1,1)");assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-02').delta"),'—');
});
test('weekly observation uses frozen daily records for partial comparisons, full reviews on Sundays and guards missing history',()=>{
 const a=app();
 a.run("var obs={...bdefault(),created:'2026-11-02',name:'游戏',rules:[brule({from:'2026-11-02',direction:'reduce',metric:'minutes',target:180})],entries:[{day:'2026-11-24',minutes:200,count:1},{day:'2026-11-27',minutes:100,count:1},{day:'2026-12-01',minutes:50,count:1}],reviews:[{week:'2026-11-23',status:'improved',metric:'minutes',value:300,linked:[]}]};state.behaviors=[obs]");
 assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-02').delta"),'↓ 150 分钟');
 assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-06').delta"),'↓ 250 分钟');
 assert.doesNotMatch(a.run('behaviorCard(obs)'),/behavior-mini-chart/);assert.match(a.run('behaviorCard(obs)'),/behavior-compact-change/);
 a.run("obs.reviews[0].value=400");assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-02').label"),'观察中');assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-06').delta"),'↓ 350 分钟');
 a.run("obs.reviews[0].status='skipped'");assert.equal(a.run("behaviorChangeSummary(obs,'2026-12-02').label"),'观察中');
});
test('daily reference keeps yesterday comparison and new observation uses a conspicuous primary button',()=>{
 const a=app();a.run("var obs={...bdefault(),created:'2026-11-02',name:'喝水',dailyReference:6,rules:[brule({from:'2026-11-02',direction:'increase',metric:'count'})],entries:[{day:'2026-11-30',count:2},{day:'2026-12-01',count:5},{day:'2026-12-02',count:1}]};state.behaviors=[obs]");
 const r=a.json("behaviorChangeSummary(obs,'2026-12-02')");assert.equal(r.period,'昨日较前日');assert.equal(r.delta,'↑ 3 次');assert.match(a.run('behaviorView()'),/class="primary behavior-create" onclick="behaviorForm\(\)">＋ 新建观察/);
});
test('new observation rewards distinguish achievement from improvement, never double-settle or penalize',()=>{
 const a=app();
 a.run("var obs={...bdefault(),id:'positive',created:'2026-11-02',resumeFrom:'2026-11-02',rules:[brule({from:'2026-11-02',direction:'reduce',metric:'minutes',target:180,reward:2,goalReward:3,xp:10,penalty:10})],entries:[{day:'2026-11-03',minutes:344,count:1},{day:'2026-11-10',minutes:260,count:1},{day:'2026-11-17',minutes:180,count:1},{day:'2026-11-24',minutes:500,count:1}]};state.behaviors=[obs];var coins=state.coins,xp=state.xp");
 assert.equal(a.run("settleBehavior('positive','2026-11-02',true,'2026-11-09')"),true);
 assert.equal(a.run("settleBehavior('positive','2026-11-09',true,'2026-11-16')"),true);
 assert.equal(a.run("settleBehavior('positive','2026-11-16',true,'2026-11-23')"),true);
 assert.equal(a.run("settleBehavior('positive','2026-11-16',true,'2026-11-23')"),false);
 assert.equal(a.run("settleBehavior('positive','2026-11-23',true,'2026-11-30')"),true);
 assert.deepEqual(a.json('[state.coins-coins,state.xp-xp,obs.reviews.map(r=>r.coins)]'),[5,0,[0,2,3,0]]);
 assert.equal(a.run('behaviorStatusText(obs,obs.reviews.at(-1))'),'反向努力');
});

test('measurement stores distinct readings, compares latest values, and never rewards changes',()=>{
 const a=app();a.run("var day=date(),w=bweek(day),obs={...bdefault(),id:'weight',name:'体重',unit:'kg',created:addPlanDays(w,-14),rules:[brule({from:addPlanDays(w,-14),metric:'measurement',direction:'reduce',target:65,reward:2,goalReward:3})]};state.behaviors=[obs];var c=state.coins,x=state.xp");
 assert.equal(a.run("behaviorAdd('weight',{day:addPlanDays(w,-7),measurement:67})"),true);
 assert.equal(a.run("behaviorAdd('weight',{day:addPlanDays(w,-6),measurement:67})"),true);
 assert.equal(a.run("behaviorAdd('weight',{day:addPlanDays(w,-5),measurement:67})"),true);
 assert.equal(a.run("behaviorAdd('weight',{day:w,measurement:68})"),true);
 assert.equal(a.run("behaviorSum(obs,addPlanDays(w,-7),addPlanDays(w,-1),'measurement')"),67);
 assert.equal(a.run("behaviorChangeSummary(obs,day).delta"),'↑ 1 kg');
 assert.equal(a.run("behaviorChangeSummary(obs,day).tone"),'neutral');
 assert.equal(a.run("behaviorActiveRule(obs).direction"),'observe');
 assert.equal(a.run("behaviorPreview(obs,addPlanDays(w,-7),day)"),null);
 assert.equal(a.run("settleBehavior('weight',addPlanDays(w,-7),true,day)"),false);
 assert.equal(a.run("behaviorAdd('weight',{measurement:''})"),false);
 assert.deepEqual(a.json('[state.coins-c,state.xp-x]'),[0,0]);
 assert.match(a.run('behaviorCard(obs)'),/最新 68 kg/);
 const trend=a.json("behaviorTrendData(obs,30,day)");
 assert.equal(trend.sum,68);assert.ok(trend.series.some(r=>r.value===null));
 const restored=app(a.json('state'));assert.equal(restored.run("behaviorById('weight').entries.at(-1).measurement"),68);
 assert.match(restored.run("behaviorCard(behaviorById('weight'))"),/最新 68 kg/);
});
test('metric change leaves incompatible earlier records blank without modifying old detail',()=>{
 const a=app();a.run("var day=date(),w=bweek(day),obs={...bdefault(),id:'changed',name:'阅读',created:addPlanDays(w,-14),rules:[brule({from:addPlanDays(w,-14),metric:'count'}),brule({from:w,metric:'minutes'})],entries:[{id:'old',day:addPlanDays(w,-1),count:3,minutes:0,quantity:0},{id:'new',day:w,count:1,minutes:30,quantity:0}]};state.behaviors=[obs]");
 const before=a.json('state'),trend=a.json('behaviorTrendData(obs,30,day)');
 const old=trend.series.find(r=>r.day===a.run('addPlanDays(w,-1)'));
 assert.equal(old.status,'incompatible');assert.equal(old.value,null);
 assert.equal(trend.sum,30);
 assert.equal(a.run("behaviorWeeklySeries(obs,day)[1].value"),null);
 assert.equal(a.run("behaviorRecordMetric(obs,addPlanDays(w,-1))"),'count');
 a.run("behaviorDetails(obs.id)");assert.match(a.run("el('modal').innerHTML"),/3 次/);
 assert.deepEqual(a.json('state'),before);
});
test('measurement settings explicitly convert manually-entered quantity history while keeping original fields and ledger',()=>{
 const a=app();a.run("var day=date(),w=bweek(day),obs={...bdefault(),id:'oldweight',name:'体重',unit:'kg',created:addPlanDays(w,-14),rules:[brule({from:addPlanDays(w,-14),metric:'quantity',direction:'reduce',reward:2})],entries:[{id:'p',day:addPlanDays(w,-7),count:1,quantity:67,minutes:0},{id:'q',day:w,count:1,quantity:68,minutes:0}]};state.behaviors=[obs];behaviorForm(obs.id);var form={elements:{name:{value:'体重'},icon:{value:'⚖️'},cat:{value:'2'},direction:{value:'reduce'},metric:{value:'measurement'},unit:{value:'kg'}}}");
 a.context.confirm=()=>false;a.run("el('behaviorform').onsubmit({preventDefault(){},target:form})");assert.equal(a.run('behaviorActiveRule(obs).metric'),'quantity');
 a.context.confirm=()=>true;a.run("el('behaviorform').onsubmit({preventDefault(){},target:form})");
 assert.equal(a.run('behaviorActiveRule(obs).metric'),'measurement');assert.equal(a.run('obs.entries[0].quantity'),67);assert.equal(a.run('obs.entries[0].measurement'),67);
 assert.equal(a.run('behaviorChangeSummary(obs,day).delta'),'↑ 1 kg');
 assert.equal(a.run("behaviorPreview(obs,addPlanDays(w,-7),day)"),null);
});

test('measurement cannot be projected from linked tasks or energy events, and historical associations stay scoped',()=>{
 const a=app();a.run("var day=date(),w=bweek(day),obs={...bdefault(),id:'measure',name:'体重',created:addPlanDays(w,-14),rules:[brule({from:addPlanDays(w,-14),metric:'count'}),brule({from:w,metric:'measurement'})]};state.behaviors=[obs];state.log=[{id:'prior',type:'energy_event',date:addPlanDays(w,-1),text:'称重',behaviorIds:['measure'],energy:0},{id:'today',type:'energy_event',date:w,text:'称重',behaviorIds:['measure'],energy:0}]");
 assert.deepEqual(a.json("blEntries(obs).map(e=>e.day)"),[a.run('addPlanDays(w,-1)')]);
 assert.equal(a.run("blSet(obs,{sources:['energy_event'],energyNames:['称重']})"),false);
 assert.doesNotMatch(a.run("energyEventBehaviorMarkup(null,false,day)"),/体重/);
 assert.match(a.run("energyEventBehaviorMarkup(state.log[0],false,addPlanDays(w,-1))"),/体重/);
 assert.equal(a.run("behaviorAdd('measure',{day:addPlanDays(w,-1),measurement:68})"),false);
 a.run("behaviorAssociationReport(obs.id)");assert.match(a.run("el('modal').innerHTML"),/测量值趋势/);assert.doesNotMatch(a.run("el('modal').innerHTML"),/aria-label="行为分析"/);
});

test('five-day summer shares phase boundaries with theme, garden and historical rhythm',()=>{
 const a=app();
 for(const [day,phase,theme] of [[11,1,'spring'],[12,2,'summer'],[16,2,'summer'],[17,3,'autumn']]){
  a.run(`var start=addPlanDays(date(),${1-day});state.rhythm.cycle={enabled:true,start,length:28,bleed:5};state.rhythm.starts=[start];state.rhythm.ends={[start]:addPlanDays(start,4)};state.themeMode='auto'`);
  assert.equal(a.run('cycleInfo().i'),phase);assert.equal(a.run('activeTheme()'),theme);assert.equal(a.run('gardenSeedSeason()'),phase);assert.equal(a.run('patternInnerPhase(date()).i'),phase);
 }
 assert.deepEqual(a.json('rhythmCycleRanges({length:28,bleed:11})'),[{i:0,from:1,to:11},{i:1,from:12,to:12},{i:2,from:13,to:16},{i:3,from:17,to:28}]);
});

test('count history can switch to a new measurement unit without relabeling historical count records',()=>{
 const a=app();a.run("var w=bweek(),obs={...bdefault(),id:'countmeasurement',name:'体重',unit:'个',created:addPlanDays(w,-14),rules:[brule({from:addPlanDays(w,-14),metric:'count'})],entries:[{id:'old',day:addPlanDays(w,-7),count:3,minutes:0,quantity:0}]};state.behaviors=[obs];behaviorForm(obs.id);var form={elements:{name:{value:'体重'},icon:{value:'⚖️'},cat:{value:'2'},direction:{value:'observe'},metric:{value:'measurement'},unit:{value:'kg'}}}");
 a.run("el('behaviorform').onsubmit({preventDefault(){},target:form})");assert.equal(a.run('obs.unit'),'kg');assert.equal(a.run('behaviorRecordMetric(obs,bnext(date()))'),'measurement');
 assert.equal(a.run("behaviorRecordMetric(obs,addPlanDays(w,-7))"),'count');assert.equal(a.run("behaviorValue(obs,obs.entries[0].count,'count')"),'3 次');assert.equal(a.run('obs.entries[0].measurement'),undefined);
 const b=app(a.json('state'));assert.equal(b.run("behaviorById('countmeasurement').unit"),'kg');
 a.run("obs.entries.push({id:'actual',day:w,count:1,measurement:67,quantity:0});behaviorForm(obs.id);form.elements.unit.value='lb';el('behaviorform').onsubmit({preventDefault(){},target:form})");assert.equal(a.run('obs.unit'),'kg');
});

test('project history merges explicit segmented visits while preserving separate visits and original logs',()=>{
 const a=app(undefined,true);a.run("var d=date(),p={id:'parent',...quickTaskDraft('项目',null),planInbox:true,done:'',subtaskIds:['word']},t={id:'word',...quickTaskDraft('词法',30),done:'',planInbox:false,planDay:d,planTime:'09:00'};state.tasks=[p,t];state.log=[{id:'f2',type:'focus',taskId:t.id,date:d,minutes:20,cat:t.cat,text:'词法',coins:0,xp:0,time:2,note:'第二段',energy:-2},{id:'f1',type:'focus',taskId:t.id,date:d,minutes:10,cat:t.cat,text:'词法',coins:0,xp:0,time:1,note:'第一段',energy:-1}];save()");
 assert.equal(a.run("endProjectTaskSession(t.id,d)"),true);
 assert.equal(a.run('state.log[0].taskSessionGroupId===state.log[1].taskSessionGroupId'),true);
 assert.equal(a.run('taskGroupFeedbackRows(p).length'),1);assert.equal(a.run('taskGroupFeedbackRows(p)[0].minutes'),30);assert.equal(a.run('taskGroupFeedbackRows(p)[0].energy'),-3);
 assert.match(a.run('taskGroupFeedbackMarkup(p)'),/1 条/);assert.match(a.run('taskGroupFeedbackMarkup(p)'),/30 分钟/);assert.match(a.run('taskGroupFeedbackMarkup(p)'),/第一段[\s\S]*第二段/);
 assert.equal(a.run("saveTaskGroupChildSchedule(p.id,t.id,d,'11:00',15)"),true);
 a.run("state.log.unshift({id:'f3',type:'focus',taskId:t.id,date:d,minutes:15,cat:t.cat,text:'词法',coins:0,xp:0,time:3});save()");
 assert.equal(a.run("endProjectTaskSession(t.id,d)"),true);assert.equal(a.run('taskGroupFeedbackRows(p).length'),2);
 assert.equal(a.run('state.log.length'),3);assert.deepEqual(a.json('state.log.map(l=>l.minutes)'),[15,20,10]);
 const b=app(a.json('state'));assert.equal(b.run("taskGroupFeedbackRows(state.tasks[0]).length"),2);
 a.run("for(const l of state.log)delete l.taskSessionGroupId;state.log[1].taskSessionFeedbackId='f2';state.log[2].taskSessionFeedbackId='f2'");
 assert.equal(a.run('taskGroupFeedbackRows(p).length'),2);assert.equal(a.run('taskGroupFeedbackRows(p)[1].minutes'),30);
});

test('default atlas shows weekly gross recovery and drain, traces records and reuses the same samples for weekday flows',()=>{
 const a=app();a.run("var d=date();state.behaviors=[];state.log=[{type:'energy_event',date:d,id:'meal1',text:'吃饭',energy:4},{type:'energy_event',date:d,id:'meal2',text:'吃饭',energy:4},{type:'energy_event',date:d,id:'meal3',text:'吃饭',energy:-2},{type:'task',date:d,id:'task1',text:'通勤',energy:-5,energySource:'estimate'},{type:'focus',date:d,id:'settled',text:'通勤',energy:-5,energySource:'settled'},{type:'energy_event',date:d,id:'rest1',text:'休息',energy:0},{type:'energy_calibration',date:d,id:'cal1',energy:20},{type:'energy_event',date:addPlanDays(bweek(d),-1),id:'older',text:'旧活动',energy:20}];energyAtlas()");
 const before=a.json('state'),h=a.run("el('modal').innerHTML");
 assert.equal(a.run('energyNavState.mode'),'week');assert.match(h,/累计恢复[\s\S]*?\+8 EP/);assert.match(h,/累计消耗[\s\S]*?[-−]7 EP/);
 assert.equal((h.match(/<strong>吃饭<\/strong>/g)||[]).length,2);assert.match(h,/通勤/);assert.match(h,/持平活动/);assert.doesNotMatch(h,/中位数|单次平均|旧活动/);
 const hit=h.match(/class="atlas-reading-row atlas-gross-row" onclick="recordTraceInvoke\((\d+)\)"><span class="atlas-reading-name"><strong>吃饭/);assert.ok(hit);assert.equal(a.run('recordTraceInvoke('+hit[1]+')'),true);
 let detail=a.run("el('modal').innerHTML");assert.match(detail,/原始记录/);assert.equal((detail.match(/查看原记录/g)||[]).length,2);assert.doesNotMatch(detail,/中位数|平均/);
 a.run('closeModal()');assert.match(a.run("el('modal').innerHTML"),/能量来源/);
 a.run("energyTabOpen('rhythm')");assert.match(a.run("el('modal').innerHTML"),/星期能量收支/);
 const flows=a.json("atlasWeekdayFlows(atlasPeriod('week'))");assert.equal(flows.reduce((n,r)=>n+r.recovery,0),8);assert.equal(flows.reduce((n,r)=>n+r.drain,0),7);
 a.run("energyTabOpen('season');energyTabOpen('activity')");assert.equal(a.run('energyNavState.mode'),'week');assert.deepEqual(a.json('state'),before);
 a.run("state.log[0].energy=6;energyAtlas()");assert.match(a.run("el('modal').innerHTML"),/累计恢复[\s\S]*?\+10 EP/);
});

test('energy atlas shares journey review period menu and preserves selected natural period across all tabs',()=>{
 const a=app();a.run("state.log=[];state.behaviors=[];energyAtlas()");
 const before=a.json('state'),expected=['本周','上周','本月','上月','选择月份…','今年','选择年份…'];
 const markup=()=>a.run("el('modal').innerHTML"),select=()=>markup().match(/<select aria-label="统计周期" onchange="energySelectPeriod\(this.value\)">([\s\S]*?)<\/select>/)[1];
 const labels=()=>[...select().matchAll(/<option[^>]*>([^<]+)<\/option>/g)].map(m=>m[1]);
 for(const mode of ['week','lastweek','month','lastmonth']){
  a.run("energySelectPeriod('"+mode+"')");
  for(const tab of ['activity','rhythm','season']){
   a.run("energyTabOpen('"+tab+"')");assert.deepEqual(labels(),expected);
   assert.equal(a.run('energyNavState.mode'),mode);
   const h=markup();assert.match(select(),new RegExp('<option value="'+mode+'" selected>'));
   assert.ok(h.indexOf('review-period-toolbar')<h.indexOf('energy-main-tabs'));
   assert.ok(h.includes(a.run("reportDateRange(atlasPeriod('"+mode+"'))")));
   assert.doesNotMatch(h,/class="report-segments report-periods"/);
  }
 }
 a.run("energyReport()");assert.equal(a.run('energyNavState.mode'),'week');assert.deepEqual(labels(),expected);
 a.run("innerRhythmReport(90,true)");assert.match(markup(),/>近30天<\/button>/);assert.match(markup(),/>近60天<\/button>/);assert.match(markup(),/>近90天<\/button>/);
 assert.deepEqual(a.json('state'),before);
});

test('independent fixed calendar task and overlapping vocabulary focus preserve full recorded minutes in review and evidence',()=>{
 const a=app();a.run("var d=addPlanDays(date(),-1),at=h=>+new Date(d+'T'+h+':00');state.log=[{id:'lesson',type:'task',taskId:'lesson',calendarKey:'fixed',date:d,text:'小班理',cat:0,minutes:180,actualPlacement:{start:at('14:20'),end:at('17:20'),kind:'actual'}},{id:'words',type:'focus',taskId:'vocab',date:d,focusTitle:'百词斩',cat:4,minutes:19,sessionStartedAt:at('15:33'),sessionEndedAt:at('15:52')}];state.journeys=[];state.behaviors=[]");
 const before=a.json('state'),r=a.json('reflectElements(d,d)');
 assert.equal(r.totalMinutes,199);assert.equal(r.values[0].minutes,180);assert.equal(r.values[4].minutes,19);assert.equal(r.values[7].minutes,0);
 const rows=a.json("recordTraceInvestmentRows(d,d,'minutes')");assert.equal(rows.find(r=>r.name==='小班理').amount,180);assert.equal(rows.find(r=>r.name==='百词斩').amount,19);assert.ok(rows.every(r=>r.source!=='overlap'));assert.deepEqual(a.json('state'),before);
});
test('life portrait has one date heading and compact clickable memory with separate bookmark',()=>{
 const a=app();a.run("var d=date(),start=d.slice(0,7)+'-01';state.lifeNotes=[{id:'note1',day:d,title:'珍藏标题',note:'珍藏内容',tags:[],cat:null}];lifeTreasureSet({type:'personal',id:'note1',parent:''},true);monthlyLifePortrait(start)");
 const h=a.run("el('modal').innerHTML");assert.match(h,/LIFE PORTRAIT/);assert.doesNotMatch(h,/ACTIVITY ENERGY PROFILE|MONTHLY LIFE PORTRAIT/);assert.match(h,/class="life-portrait-month-picker"/);assert.match(h,/class="ghost life-memory-open"[^>]*aria-label="查看原记录 · 珍藏标题"[^>]*onclick="recordTraceInvoke\(\d+\)"[^]*珍藏内容[^]*<\/button><button[^>]*life-treasure-button/);
 assert.doesNotMatch(h,/>查看原记录 <span/);a.run('yearlyLifePortrait()');const y=a.run("el('modal').innerHTML");assert.match(y,/LIFE PORTRAIT/);assert.doesNotMatch(y,/YEARLY LIFE PORTRAIT/);assert.equal((y.match(/class="life-year-month"/g)||[]).length,12);
});

test('life portrait groups treasured notes by date, shows compact entry tiles and restores navigation to the selected period',()=>{
 const a=app();a.run("var start=jfrom(jord(date().slice(0,7)+'-01')-1).slice(0,7)+'-01',d1=start.slice(0,7)+'-02',d2=start.slice(0,7)+'-03',year=start.slice(0,4);state.log=[];state.behaviors=[];state.journeys=[];state.periodReviews=[];state.lifeNotes=[{id:'a',day:d1,title:'第一天',note:'阅读',tags:[],cat:null},{id:'b',day:d2,title:'第二天甲',note:'读书感悟',tags:[],cat:null},{id:'c',day:d2,title:'第二天乙',note:'散步',tags:[],cat:null}];for(const id of ['a','b','c'])lifeTreasureSet({type:'personal',id,parent:''},true);monthlyLifePortrait(start)");
 const before=a.json('state'),html=()=>a.run("el('modal').innerHTML"),h=html(),day1=a.run('d1'),day2=a.run('d2');
 const groups=[...h.matchAll(/data-memory-day="([^"]+)"/g)].map(m=>m[1]);assert.deepEqual(groups,[day2,day1]);assert.equal((h.match(/class="life-memory-row"/g)||[]).length,3);assert.match(h,/留下记录<\/small><strong>2 <small>天/);assert.match(h,/珍藏瞬间<\/small><strong>3 <small>个/);
 assert.doesNotMatch(h,/心灵印记关键词云|class="deep-review-text"/);
 const open=(view)=>{const m=html().match(new RegExp('data-portrait-view="'+view+'" onclick="recordTraceInvoke\\((\\d+)\\)"'));assert.ok(m,view);assert.equal(a.run('recordTraceInvoke('+m[1]+')'),true)};
 open('imprints');assert.match(html(),/月度心灵印记/);assert.match(html(),/返回月度生命图谱/);a.run('closeModal()');assert.match(html(),new RegExp('value="'+a.run('start.slice(0,7)')+'"'));
 open('growth');assert.match(html(),/暂无已记录的长期旅程进展/);a.run('closeModal()');open('reflection');assert.match(html(),/尚未保存月度复盘/);a.run('closeModal()');
 a.run('yearlyLifePortrait(year)');assert.match(html(),/珍藏瞬间<\/small><strong>3 <small>个/);assert.equal((html().match(/class="life-year-month"/g)||[]).length,12);assert.doesNotMatch(html(),/心灵印记关键词云|class="life-memory-row"/);
 open('imprints');assert.match(html(),/年度心灵印记/);a.run('closeModal()');assert.match(html(),/年度生命图谱/);open('growth');assert.match(html(),/年度成长足迹/);a.run('closeModal()');
 assert.deepEqual(a.json('state'),before);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.life-year-months\{display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);assert.match(css,/\.life-portrait-tiles\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test('life journal matches portrait date groups across years while retaining notes and controls',()=>{
 const a=app();a.run("state.log=[];state.journeys=[];state.behaviors=[];state.lifeNotes=[{id:'a',day:'2026-12-18',title:'吃饭',note:'第一条',tags:[],cat:null},{id:'b',day:'2026-12-18',title:'散步',note:'第二条',tags:[],cat:null},{id:'c',day:'2025-12-18',title:'往年',note:'第三条',tags:[],cat:null}];lifeTreasureSet({type:'personal',id:'a',parent:''},true)");
 const before=a.json('state');a.run("lifeJournal('all')");const h=a.run("el('modal').innerHTML");
 assert.deepEqual([...h.matchAll(/data-memory-day="([^"]+)"/g)].map(m=>m[1]),['2026-12-18','2025-12-18']);
 assert.equal((h.match(/class="life-memory-day-card"/g)||[]).length,2);assert.equal((h.match(/class="life-journal-month"/g)||[]).length,2);
 assert.match(h,/December 2026<\/h3>/);assert.match(h,/December 2025<\/h3>/);assert.match(h,/第一条/);assert.match(h,/第二条/);assert.match(h,/第三条/);
 assert.equal((h.match(/data-life-treasure=/g)||[]).length,3);assert.match(h,/aria-pressed="true" aria-label="取消珍藏"/);assert.match(h,/编辑随笔/);assert.deepEqual(a.json('state'),before);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.life-journal-groups \.life-memory-day-card>\.journal-card\.life-note-compact\{border:0/);assert.match(css,/\.life-portrait-sheet \.life-memory-row \.life-treasure-button\[aria-pressed="true"\] svg\{fill:color-mix/);
});

test('activity archive task and focus records use shared date groups with month headings and preserve edit actions',()=>{
 const a=app();a.run("state.log=[{id:'a',type:'task',date:'2026-12-18',text:'任务甲',minutes:180,energy:-5,note:'任务想法',tags:['Work'],cat:0},{id:'b',type:'task',date:'2026-12-18',text:'任务乙',minutes:20,cat:0},{id:'c',type:'task',date:'2025-12-18',text:'旧任务',minutes:10,cat:0},{id:'f',type:'focus',date:'2026-12-18',focusTitle:'专注甲',minutes:19,note:'专注想法',tags:['Study'],cat:1},{id:'g',type:'focus',date:'2026-12-18',focusTitle:'专注乙',minutes:30,cat:1},{id:'h',type:'focus',date:'2025-12-18',focusTitle:'旧专注',minutes:10,cat:1}]");
 const before=a.json('state'),html=()=>a.run("el('modal').innerHTML"),groups=h=>[...h.matchAll(/data-memory-day="([^"]+)"/g)].map(m=>m[1]);
 a.run('taskArchive()');let h=html();assert.deepEqual(groups(h),['2026-12-18','2025-12-18']);assert.equal((h.match(/class="life-memory-day-card"/g)||[]).length,2);assert.equal((h.match(/class="life-journal-month"/g)||[]).length,2);assert.match(h,/任务甲/);assert.match(h,/任务乙/);assert.match(h,/editTaskNote\('a'\)/);assert.match(h,/editCompletionForm\('b'\)/);assert.doesNotMatch(h,/专注甲/);
 a.run('focusArchive()');h=html();assert.deepEqual(groups(h),['2026-12-18','2025-12-18']);assert.equal((h.match(/class="life-memory-day-card"/g)||[]).length,2);assert.match(h,/3 次 · 59 min/);assert.match(h,/focusNoteForm\('f'\)/);assert.match(h,/exportFocusNotes\(\)/);assert.doesNotMatch(h,/任务甲/);a.run("focusArchiveSelectTag('Study')");assert.deepEqual(groups(html()),['2026-12-18']);assert.match(html(),/1 次 · 19 min/);assert.deepEqual(a.json('state'),before);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.life-journal-groups \.life-memory-day-card>\.journal-card\.life-note-compact\{border:0/);
});

test('archive and journal month dividers appear once per calendar month and compact task controls display actual energy only',()=>{
 const a=app();a.run("state.log=[{id:'t1',type:'task',date:'2026-12-29',text:'同值',minutes:180,energy:-5.7,estimatedEnergy:-5.7,note:'',cat:0},{id:'t2',type:'task',date:'2026-12-29',text:'不同值',minutes:44,energy:2.3,estimatedEnergy:5,note:'内容',cat:0},{id:'t3',type:'task',date:'2026-11-29',text:'旧月',minutes:15,cat:0}];state.lifeNotes=[{id:'p1',day:'2026-12-29',title:'本月',note:'内容',tags:[],cat:null},{id:'p2',day:'2026-11-29',title:'上月',note:'内容',tags:[],cat:null}]");
 const before=a.json('state'),html=()=>a.run("el('modal').innerHTML"),months=h=>[...h.matchAll(/data-journal-month="([^"]+)"/g)].map(m=>m[1]);
 a.run('taskArchive()');const h=html();assert.deepEqual(months(h),['2026-12','2026-11']);assert.match(h,/December 2026<\/h3>/);assert.match(h,/November 2026<\/h3>/);assert.doesNotMatch(h,/journal-actions|预计 -5\.7/);assert.doesNotMatch(h,/预计 \+5/);assert.match(h,/\+2.3 EP/);assert.match(h,/life-note-controls[^]*aria-label="写下想法"[^]*aria-label="修改记录"/);
 a.run("lifeJournal('all')");assert.deepEqual(months(html()),['2026-12','2026-11']);assert.deepEqual(a.json('state'),before);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.life-journal-month::before,\.life-journal-groups \.life-journal-month::after\{content:"";flex:1;height:1px/);
});

test('activity archives hide all estimates including estimate-only records without modifying data or other displays',()=>{
 const a=app();a.run("state.log=[{id:'t',type:'task',date:date(),text:'任务',minutes:44,energy:2.3,estimatedEnergy:5,cat:0},{id:'t2',type:'task',date:date(),text:'未记录能量',minutes:3,estimatedEnergy:7,cat:0},{id:'f',type:'focus',date:date(),focusTitle:'专注',minutes:30,energy:-2,estimatedEnergy:-4,cat:1},{id:'f2',type:'focus',date:date(),focusTitle:'旧专注',minutes:10,estimatedEnergy:-5,cat:1}]");
 const before=a.json('state');a.run('taskArchive()');let h=a.run("el('modal').innerHTML");assert.match(h,/\+2.3 EP/);assert.doesNotMatch(h,/预计|journal-estimate/);
 a.run('focusArchive()');h=a.run("el('modal').innerHTML");assert.match(h,/-2 EP/);assert.doesNotMatch(h,/预计|journal-estimate/);assert.match(a.run('journalEnergy(state.log[0])'),/预计 \+5/);assert.deepEqual(a.json('state'),before);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/--theme-action:#deba68;--theme-action-ink:#493519/);
});

test('observation compact cards emphasize directional status while preserving the quick add hit area',()=>{
 const a=app(),r=a.run("behaviorChangeMarkup({label:'反向努力',delta:'↑ 344 分钟',tone:'space',period:'本周较上周同期',confirmed:false,current:400})");
 assert.match(r,/<strong>反向努力<\/strong><small>较同期 · ↑ 344 分钟<\/small>/);assert.match(r,/title="本周较上周同期/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');assert.match(css,/\.behavior-compact-add\{width:38px;height:44px;min-height:44px/);assert.match(css,/\.behavior-compact-add svg\{width:28px;height:28px/);assert.match(css,/\.behavior-compact-change strong\{font-size:14px;font-weight:650/);
});

test('time mail: six calendar anniversaries, short months and leap days',()=>{
 const a=app(null,true);
 const list=(source,dates)=>a.json(`(()=>{state.lifeNotes=[{id:'one',day:'${source}',note:'a',title:'note'}];return ${JSON.stringify(dates)}.map(day=>timeMailRows(day).map(r=>r.months))})()`);
 assert.deepEqual(list('2026-12-31',['2027-03-30','2027-03-31','2027-06-30','2027-07-01','2027-09-30','2027-12-31','2028-03-31','2028-12-31','2029-12-31','2030-12-31']),[[],[3],[6],[],[9],[12],[],[24],[36],[]]);
 assert.deepEqual(list('2028-02-29',['2028-05-29','2028-05-31','2029-02-28','2029-03-01','2030-02-28','2031-02-28']),[[3],[],[12],[],[24],[36]]);
 assert.deepEqual(list('2027-11-30',['2028-02-28','2028-02-29','2028-03-01']),[[],[3],[]]);
 assert.deepEqual(list('2027-02-28',['2027-05-28','2027-05-31','2028-02-28','2028-02-29']),[[3],[],[12],[]]);
});
test('time mail: personal, daily and bookmarked sources form a union, reviews and blanks stay out',()=>{
 const a=app(null,true);
 a.run(`state.lifeNotes=[{id:'n',day:'2026-09-30',title:'n',note:'one'},{id:'blank',day:'2026-09-30',note:'  '}];
 state.rhythm.days['2026-09-30']={journeyNote:'two',notes:'private'};
 state.log=[{type:'task',date:'2026-09-30',id:'n',text:'example',note:'three'},{type:'task',date:'2026-09-30',id:'t',text:'other',note:'not saved'},{type:'focus',date:'2026-09-30',id:'f',text:'focus',note:'four'}];
 state.journeys=[{id:'j',name:'long',records:[{day:'2026-09-30',id:'r',focusId:'f',note:'four'}]}];
 state.lifeTreasureRefs=[{type:'task',id:'n'},{type:'task',id:'n'},{type:'personal',id:'n'},{type:'focus',id:'f'},{type:'daily',id:'2026-09-30'},{type:'task',id:'missing'}];
 state.periodReviews=[{kind:'month',start:'2026-09-01',saved:true,memory:'not sent'}]`);
 const notes=()=>a.json("timeMailRows('2026-12-30').map(r=>r.entry.note).sort()");
 assert.deepEqual(notes(),['four','one','three','two']);
 a.run("state.lifeTreasureRefs=[];state.lifeNotes[0].note='edited'");
 assert.deepEqual(notes(),['edited','two']);
 a.run("state.lifeNotes=[];state.rhythm.days={}");
 assert.deepEqual(notes(),[]);
});
test('time mail: sealed content, safe opening, per-device skip independent of echo and rewards',()=>{
 const a=app(null,true),day='2027-01-16';
 a.run("state.lifeNotes=[{day:'2026-10-16',id:'m',title:'<title>',note:'<private>'}];delete state.worldEcho;state.gardenUnlocked=[]");
 const before=a.json('state'),html=a.run(`timeMailbox('${day}')`);
 assert.match(html,/时光来信/);assert.match(html,/worldEchoOpen/);assert.doesNotMatch(html,/private|title>|2026-10-16/);
 a.run(`timeMailSkip('${day}')`);
 assert.equal(a.run(`timeMailbox('${day}')`),a.run(`worldEchoMarkup('${day}')`));
 assert.deepEqual(a.json('state'),before);
 assert.equal(a.json(`worldEchoRead('${day}')`).grant,true);
 assert.equal(a.run("timeMailbox('2027-04-16').includes('时光来信')"),true);
});
test('time mail: page and reply use the chosen original, not a duplicate or an edited original',()=>{
 const a=app(null,true);
 a.run(`Date=class extends Date{constructor(...args){super(...(args.length?args:[2027,2,31,10]))}static now(){return +new this()}};
 state.lifeNotes=['a','b'].map((id,i)=>({id,day:'2026-12-31',time:2-i,note:'<private>'+id,title:'<story>'+id,tags:[],cat:null}));`);
 const before=a.json('[state.lifeNotes,state.coins,state.xp,state.log]');
 a.run("timeMailOpen(1)");
 const html=a.run("el('modal').innerHTML");
 assert.match(html,/&lt;private&gt;b/);assert.doesNotMatch(html,/<private>|写句后话/);assert.match(html,/写回信/);
 const n=html.match(/recordTraceInvoke\((\d+)\)">写回信/)[1];a.run('recordTraceInvoke('+n+')');
 assert.match(a.run("el('modal').innerHTML"),/mail-reply[\s\S]*&lt;story&gt;b/);
 assert.doesNotMatch(a.run("el('modal').innerHTML"),/id="life-note"/);
 a.run("closeModal()");assert.match(a.run("el('modal').innerHTML"),/&lt;private&gt;b/);
 assert.deepEqual(a.json('[state.lifeNotes,state.coins,state.xp,state.log]'),before);
});

test('time mail: remove same-day overlap with world memories, keep other echoes available',()=>{
 const a=app(null,true);
 a.run("state.lifeNotes=[{day:'2026-10-01',id:'m',title:'due',note:'one'}];delete state.worldEcho");
 assert.equal(a.run("worldEchoPlan('2027-01-01').kind"),'memory');
 assert.equal(a.run("worldEchoMemory('2027-01-01')"),null);
 a.run("state.lifeNotes.push({day:'2026-11-02',id:'other',title:'another',note:'two'})");
 assert.equal(a.run("worldEchoMemory('2027-01-01').note"),'two');
 assert.equal(a.run("timeMailRows('2027-01-01')[0].entry.note"),'one');
});
test('time mail: threaded replies survive reload, source edits and later delivery without new notes or rewards',()=>{
 const a=app(null,true);
 a.run(`Date=class extends Date{constructor(...args){super(...(args.length?args:[2027,2,31,10]))}static now(){return +new this()}};
 lifeSaveNote('',{day:'2026-12-31',title:'original',note:'text',tags:[],cat:null});
 const source=lifeEntries()[0],ref=imprintSource(source);state.imprintRecordKeywords={[imprintRecordKey(ref)]:['word']};save()`);
 const before=a.json('state');
 assert.equal(a.run("timeMailSaveReply(ref,' ')"),false);
 assert.equal(a.run("timeMailSaveReply(ref,'x'.repeat(2001))"),false);
 assert.equal(a.run("timeMailSaveReply(ref,'<reply>')"),true);
 assert.equal(a.run("timeMailSaveReply(ref,'second')"),true);
 const snapshot=a.json('state'),{timeMailReplies,...other}=snapshot;
 assert.deepEqual(other,before);
 assert.equal(a.run('valid(state)'),true);
 assert.deepEqual(Object.values(timeMailReplies),[[{day:'2027-03-31',text:'<reply>'},{day:'2027-03-31',text:'second'}]]);
 assert.equal(a.run("lifeEntries().length"),1);
 assert.equal(a.run("timeMailRows('2027-06-30').length"),1);
 assert.match(a.run('lifeCard(source)'),/text[\s\S]*回信 · 2[\s\S]*&lt;reply&gt;/);
 assert.match(a.run('lifeMarkdown([source])'),/text[\s\S]*2027-03-31 · 回信[\s\S]*second/);
 assert.doesNotMatch(a.run("timeMailbox('2027-06-30')"),/reply|second/);
 const b=app(JSON.parse(a.storage.get('lifequest-v1')));
 assert.deepEqual(b.json('state.timeMailReplies'),timeMailReplies);
 assert.match(b.run("timeMailThread(timeMailRows('2027-06-30')[0].entry)"),/second/);
 b.run("state.lifeNotes[0].note='edited';save()");
 assert.equal(b.run('timeMailReplies(lifeEntries()[0]).length'),2);
 b.run("state.lifeNotes=[];save()");
 assert.deepEqual(b.json('state.timeMailReplies'),{});
});
test('time mail: independent daily and bookmarked sources, cancelled treasure, failure rollback and backup validation',()=>{
 const a=app(null,true);
 a.run(`const day='2026-11-30',daily=recordTraceRef('daily',day),rhythm=recordTraceRef('rhythm',day);
 state.rhythm.days[day]={initial:30,adjust:0,cap:30,season:'2',notes:'rest',journeyNote:'walk'};
 state.lifeTreasureRefs=[rhythm];save()`);
 assert.equal(a.run("timeMailSaveReply(daily,'A')"),true);
 assert.equal(a.run("timeMailSaveReply(rhythm,'B')"),true);
 assert.deepEqual(a.json("timeMailRows('2027-02-28').map(m=>timeMailReplies(m.entry)[0].text).sort()"),['A','B']);
 a.run("lifeTreasureSet(rhythm,false)");
 assert.equal(a.run("timeMailRows('2027-02-28').length"),1);
 assert.equal(a.run("timeMailReplies(imprintRecordEntry(rhythm))[0].text"),'B');
 const before=a.json("state");
 assert.equal(a.run("valid({...state,timeMailReplies:{bad:[{text:'X'}]}})"),false);
 a.run("localStorage.setItem=()=>{throw Error('storage full')}");
 assert.equal(a.run("timeMailSaveReply(daily,'lost')"),false);
 assert.deepEqual(a.json("state"),before);
});

test('journey reference identifies the largest known drain instead of title keywords in all states',()=>{
 const a=app();a.run("var e={raw:20,initial:20,forecastPoints:[-5,-7],unknown:0},p=[{name:'小班授课',minutes:180,energyMode:'manual',energy:-25},{name:'教材修改',minutes:60,energyMode:'manual',energy:-2},{name:'紧急重要深度任务',minutes:5,energyMode:'manual',energy:0}]");
 const before=a.json('state');
 for(const mode of [0,1,2,3]){const r=a.json('journeyReferenceData(e,p,[],'+mode+')');assert.match(r.notes[0],/超支 7 EP.*小班授课.*消耗 25 EP/);assert.doesNotMatch(r.notes[0],/紧急重要深度任务|教材修改/);}
 assert.equal(a.run("journeyReferenceData({...e,forecastPoints:[20]},[{name:'紧急重要',minutes:5,energyMode:'manual',energy:0}],[],1)"),null);
 assert.deepEqual(a.json('state'),before);
});
test('journey reference uses recorded schedule gaps and real low-budget pressure, not overlap or mood',()=>{
 const a=app();a.run("var now=+new Date(date()+'T08:00:00'),m=60000,e={raw:30,initial:30,forecastPoints:[29,28],unknown:0},p=[{name:'上课',order:now+60*m,minutes:90,energyMode:'manual',energy:-1},{name:'会议',order:now+155*m,minutes:40,energyMode:'manual',energy:-1}]");
 const r=a.json("journeyReferenceData(e,p,[],1,{now})");assert.match(r.notes[0],/上课.*会议.*5分钟/);
 assert.equal(a.run("journeyReferenceData(e,[p[0],{...p[1],order:now+120*m}],[],1,{now})"),null);
 assert.equal(a.run("journeyReferenceData(e,[p[0],{...p[1],order:now+170*m}],[],1,{now})"),null);
 assert.equal(a.run("journeyReferenceData(e,p,[],1,{now:now+200*m})"),null);
 const low=a.json("journeyReferenceData({raw:5,initial:20,forecastPoints:[2],unknown:0},[{name:'备课',minutes:45,energyMode:'manual',energy:-3}],[],2)");
 assert.match(low.notes[0],/剩余 5 EP.*消耗 3 EP.*备课/);
 assert.equal(a.run("journeyReferenceData({raw:5,initial:20,forecastPoints:[4],unknown:0},[{name:'背词',minutes:15,energyMode:'manual',energy:-1}],[],2)"),null);
});
test('home energy reference replaces quick adjustment, keeps separate disclosure and escapes titles',()=>{
 const a=app();a.run("var prevChosen=dailyChosen,prevJourney=dailyJourney,prevPlans=plannedActivities;dailyChosen=()=>true;dailyJourney=()=>({wake:1,sleep:null});plannedActivities=()=>[{name:'<img src=x>',order:1,minutes:90,energyMode:'manual',energy:-25}];state.rhythm.days[date()]={mode:2,initial:20,cap:50,adjust:0}");
 const before=a.json('state'),unopened=a.run('compactHomeEnergy([],0,0)');
 assert.match(unopened,/class="ghost journey-reference-toggle"/);assert.match(unopened,/aria-expanded="false" aria-controls="home-journey-reference"/);assert.match(unopened,/id="home-journey-reference" hidden/);
 assert.doesNotMatch(unopened,/energy-event-quick|<details class="journey-reference"|<img src=x>/);assert.match(unopened,/&lt;img src=x&gt;/);assert.match(unopened,/home-energy-caret/);assert.doesNotMatch(unopened,/查看活动图谱|有恢复反馈的活动|今日处于/);
 a.run("var control={setAttribute:(k,v)=>control[k]=v},panel=el('home-journey-reference');panel.hidden=true;toggleJourneyReference(control);");
 assert.equal(a.run('panel.hidden'),false);assert.equal(a.run("control['aria-expanded']"),'true');assert.equal(a.run('homeEnergyExpanded'),false);
 assert.match(a.run('compactHomeEnergy([],0,0)'),/aria-expanded="true" aria-controls="home-journey-reference"/);
 a.run('toggleJourneyReference(control)');assert.equal(a.run('panel.hidden'),true);assert.deepEqual(a.json('state'),before);
 a.run('dailyChosen=prevChosen;dailyJourney=prevJourney;plannedActivities=prevPlans');
});

test('journey reference remains silent with full energy and light arrangements in all four states',()=>{
 const a=app(),before=a.json('state');a.run("var e={raw:20,initial:20,forecastPoints:[19,18],unknown:0},p=[{name:'百词斩',minutes:15,energyMode:'manual',energy:-1},{name:'八段锦',minutes:15,energyMode:'manual',energy:-1}],meal={name:'吃饭',samples:Array.from({length:31},(_,i)=>({day:'2026-12-'+(10+i%18),energy:2}))}");
 for(const mode of [0,1,2,3])assert.equal(a.run('journeyReferenceData(e,p,[meal],'+mode+')'),null);
 assert.deepEqual(a.json('state'),before);
 a.run("dailyChosen=()=>true;dailyJourney=()=>({wake:1,sleep:null});plannedActivities=()=>p;state.rhythm.days[date()]={mode:2,initial:20,cap:50,adjust:0};reviewEnergyAtlas=()=>{throw Error('no history scan at full energy')}");
 const snapshot=a.json('state'),html=a.run('compactHomeEnergy([],0,0)');
 assert.doesNotMatch(html,/journey-reference-toggle|home-journey-reference/);assert.match(html,/home-energy-caret/);assert.deepEqual(a.json('state'),snapshot);
});

test('energy period classifications share exact history and confirmed memory with tasks; legacy is read-only',()=>{
 const a=app(null,true);
 a.run("var day='2026-12-14',start=+new Date(day+'T09:00:00'),end=start+1800000;state.log.unshift({id:'legacy',type:'energy_event',text:'拖地',date:day,time:end,energyStartedAt:start,cat:2,energy:-1,coins:0,xp:0});");
 const before=a.json('state');
 assert.equal(a.run("energyEventActivityMatch('拖地').rewardType"),'life');
 assert.equal(a.run("historicalActivityMatch('拖地')"),undefined);
 assert.deepEqual(a.json('state'),before);
 a.run('state.investmentXPEnabled=true;save()');
 assert.equal(a.run("energyEventPut('legacy',day,'拖地',-1,'custom','09:30','09:00',undefined,undefined,undefined,undefined,'2',false,false,'life',true)"),true);
 assert.equal(a.run("state.log.find(l=>l.id==='legacy').activityType"),'life');
 assert.equal(a.run("smartMatch('拖地').rewardType"),'life');
 assert.equal(a.run("smartMatch('拖地').source"),'已记住的匹配');
 assert.equal(a.run("energyEventActivityMatch('拖地').cat"),2);
 const old=a.json("state.log.find(l=>l.type==='investment_xp'&&l.investmentSource==='legacy')");
 assert.ok(old);
 assert.equal(a.run("energyEventPut('legacy',day,'拖地',-1,'custom','09:30','09:00',undefined,undefined,undefined,undefined,'2',false,false,'rest',true)"),true);
 assert.equal(a.run("smartMatch('拖地').rewardType"),'rest');
 assert.equal(a.run("state.log.find(l=>l.type==='investment_xp'&&l.investmentSource==='legacy').xp"),old.xp);
 assert.equal(a.run("state.log.find(l=>l.type==='investment_xp'&&l.investmentSource==='legacy').investmentRate"),old.investmentRate);
 assert.equal(a.run("energyEventPut('legacy',day,'拖地',-1,'custom','09:30',null,undefined,undefined,undefined,undefined,'2',false,false,'rest')"),true);
 assert.equal(a.run("Object.hasOwn(state.log.find(l=>l.id==='legacy'),'activityType')"),false);
 assert.equal(a.run("valid(state)"),true);
});
test('energy period classification reads same-name task and saved independent period; feedback-only excludes type',()=>{
 const a=app(null,true);
 a.run("var day='2026-12-14',start=+new Date(day+'T10:00:00'),end=start+1800000;state.tasks.push({id:'known',name:'探望家人',cat:2,rewardType:'life',matchUpdatedAt:1});");
 assert.equal(a.run("energyEventActivityMatch('探望家人').rewardType"),'life');
 assert.equal(a.run("energyEventActivityMatch('探望家人').cat"),2);
 assert.equal(a.run("energyEventPut('period',day,'画画',-1,'custom','10:30','10:00',undefined,undefined,undefined,undefined,'3',false,false,'fun')"),true);
 assert.equal(a.run("smartMatch('画画').source"),'同名能量事件');
 assert.equal(a.run("smartMatch('画画').rewardType"),'fun');
 assert.equal(a.run("energyEventPut('period',day,'画画',-1,'custom','10:30','10:00',undefined,undefined,undefined,undefined,'3',false,true,'life',true)"),true);
 assert.equal(a.run("Object.hasOwn(state.log.find(l=>l.id==='period'),'activityType')"),false);
 assert.equal(a.run("historicalActivityMatch('画画')"),undefined);
 assert.equal(a.run("rememberedTaskMatch('画画')"),undefined);
});
test('energy event classification has compact two-column markup and hides for point or feedback-only; manual corrections stay local until save',()=>{
 const a=app(null,true);
 const period=a.run("energyEventElementMarkup({text:'拖地',cat:2},true)");
 assert.match(period,/energy-event-classification has-activity-type/);
 assert.match(period,/value="life" selected/);
 assert.match(a.run("energyEventElementMarkup({text:'拖地',cat:2,energyFeedbackOnly:true},true)"),/id="energy-event-activity-type" hidden/);
 assert.match(a.run("energyEventElementMarkup(null,false)"),/id="energy-event-element" hidden/);
 a.run("var form={dataset:{editing:'0'},elements:{event:{value:'拖地'},eventMode:{value:'period'},energyCat:{value:''},energyActivityType:{value:''},feedbackOnly:{checked:false}}};energyEventSyncElement(form)");
 assert.equal(a.run('form.elements.energyCat.value'),'2');
 assert.equal(a.run('form.elements.energyActivityType.value'),'life');
 a.run("form.elements.energyActivityType.value='rest';energyEventActivityChanged(form);energyEventSyncElement(form)");
 assert.equal(a.run('form.elements.energyActivityType.value'),'rest');
 assert.equal(a.run("rememberedTaskMatch('拖地')"),undefined);
 a.run("form.elements.event.value='健身';energyEventSyncElement(form)");
 assert.equal(a.run('form.elements.energyActivityType.value'),'sport');
 a.run("form.elements.feedbackOnly.checked=true;energyEventTypeVisibility(form)");
 assert.equal(a.run('form.elements.energyActivityType.disabled'),true);
 a.run("form.elements.feedbackOnly.checked=false;energyEventTypeVisibility(form)");
 assert.equal(a.run('form.elements.energyActivityType.disabled'),false);
});

test('activity type editor counts source records, displays reference warning and confirms edits; historical records block deletion',()=>{
 const a=app(null,true);
 a.run("saveActivityType('','测试引用',1,1);var key=activityTypes().at(-1)[0];state.tasks=[{id:'bound',...quickTaskDraft('测试任务',30),rewardType:key,done:''}];var day=date();state.log=[{id:'focus1',type:'focus',date:day,activityType:key,taskId:'bound',coins:1,xp:2},{id:'focus2',type:'focus',date:day,taskId:'bound',coins:0,xp:0},{id:'task1',type:'task',date:day,activityType:key,coins:3,xp:4},{id:'event1',type:'energy_event',date:day,activityType:key,coins:0,xp:0}];state.journeys=[{records:[{id:'j1',focusId:'focus1',activityType:key},{id:'j2',activityType:key}]}]");
 const refs=a.json('activityTypeReferences(key)');
 assert.deepEqual(refs,{tasks:1,taskRecords:1,focusRecords:1,legacyFocus:1,energyRecords:1,journeyRecords:1,activeFocus:0,rules:0});
 a.run('activityTypeEdit(key)');
 assert.match(a.run("el('modal').innerHTML"),/1 项任务.*1 条任务完成记录.*1 条专注记录.*1 条旧专注.*1 条能量时间段.*1 条旅程记录/);
 const old=a.json('state.activityTypes'),logs=a.json('state.log');
 a.run("var asked='';confirm=m=>{asked=m;return false};el('activityform').onsubmit({preventDefault:()=>{},target:{elements:{name:{value:'改名'},coins:{value:'2'},xp:{value:'2'}}}})");
 assert.match(a.run('asked'),/1 条专注记录/);assert.deepEqual(a.json('state.activityTypes'),old);
 a.run("confirm=()=>true;el('activityform').onsubmit({preventDefault:()=>{},target:{elements:{name:{value:'改名'},coins:{value:'2'},xp:{value:'2'}}}})");
 assert.equal(a.run("activityTypes().find(r=>r[0]===key)[1]"),'改名');assert.deepEqual(a.json('state.log'),logs);
 a.run('state.tasks=[];state.journeys=[];state.log=state.log.filter(l=>l.id===\'focus1\')');
 assert.equal(a.run('deleteActivityType(key)'),false);
 a.run('state.log=[]');
 assert.equal(a.run('deleteActivityType(key)'),true);
});

test('activity reassignment selects individual sources, keeps history and investment receipts, and removes old references only when chosen',()=>{
 const a=app(null,true);
 a.run("saveActivityType('','旧分类',1,1);var src=activityTypes().at(-1)[0];saveActivityType('','新分类',2,2);var dst=activityTypes().at(-1)[0];var day='2026-12-14';state.tasks=[{id:'t1',...quickTaskDraft('任务一',30),rewardType:src,done:''},{id:'t2',...quickTaskDraft('任务二',30),rewardType:src,done:''}];state.log=[{id:'f1',type:'focus',date:day,focusTitle:'专注一',text:'专注 30 分钟 · 专注一',minutes:30,cat:3,activityType:src,coins:0,xp:0},{id:'f2',type:'focus',date:day,focusTitle:'专注二',text:'专注 20 分钟 · 专注二',minutes:20,cat:3,activityType:src,coins:0,xp:0}];var start=+new Date(day+'T10:00:00');state.log.push({id:'en1',type:'energy_event',text:'拖地',date:day,time:start+1800000,energyStartedAt:start,cat:2,energy:-1,activityType:src,coins:0,xp:0});state.investmentXPEnabled=true;save();rememberTaskMatch('拖地',2,src);save();");
 const before=a.json('state');
 a.run('activityTypeReassignForm(src)');const html=a.run("el('modal').innerHTML");
 assert.match(html,/新的活动类型/);assert.match(html,/任务一/);assert.match(html,/专注一/);assert.match(html,/能量时间段/);assert.match(html,/匹配记忆 · 拖地/);
 assert.equal(a.run("activityTypeReassign(src,dst,['bad'])"),false);assert.deepEqual(a.json('state'),before);
 assert.equal(a.run("activityTypeReassign(src,dst,activityTypeReferenceRows(src).filter(r=>['t1','f1','en1'].includes(r.ref.id)).map(r=>r.key))"),true);
 assert.deepEqual(a.json("state.tasks.map(t=>t.rewardType)"),[a.run('dst'),a.run('src')]);
 assert.deepEqual(a.json("state.log.filter(l=>['f1','f2','en1'].includes(l.id)).map(l=>l.activityType)"),[a.run('dst'),a.run('src'),a.run('dst')]);
 const expected=before.log.filter(l=>l.type==='investment_xp');
 assert.deepEqual(a.json("state.log.filter(l=>l.type==='investment_xp')"),expected);
 assert.equal(a.run('state.xp'),before.xp);assert.equal(a.run('state.coins'),before.coins);
 assert.equal(a.run('deleteActivityType(src)'),false);
 assert.equal(a.run("activityTypeReassign(src,dst,activityTypeReferenceRows(src).map(r=>r.key))"),true);
 assert.equal(a.run("rememberedTaskMatch('拖地').rewardType"),a.run('dst'));
 assert.equal(a.run('deleteActivityType(src)'),true);
 const b=app(a.json('state'));assert.equal(b.run("activityTypes().some(t=>t[1]==='旧分类')"),false);assert.equal(b.run('valid(state)'),true);
});
test('reassignment preserves unselected inherited subtasks, skips active records, and rolls back failed persistence',()=>{
 const a=app(null,true);
 a.run("saveActivityType('','原分类',1,1);var src=activityTypes().at(-1)[0];saveActivityType('','目标分类',1,1);var dst=activityTypes().at(-1)[0];state.tasks=[{id:'p',...quickTaskDraft('项目',30),rewardType:src,subtaskIds:['c1','c2'],planInbox:true,done:''},{id:'c1',...quickTaskDraft('子任务一',30),rewardType:src,inheritParentRewardType:true,done:''},{id:'c2',...quickTaskDraft('子任务二',30),rewardType:src,inheritParentRewardType:true,done:''}];save()");
 assert.equal(a.run("activityTypeReassign(src,dst,activityTypeReferenceRows(src).filter(r=>['p','c1'].includes(r.ref.id)).map(r=>r.key))"),true);
 assert.equal(a.run("state.tasks[1].inheritParentRewardType"),true);
 assert.equal(a.run("state.tasks[2].inheritParentRewardType"),false);
 assert.equal(a.run("state.tasks[2].rewardType"),a.run('src'));
 a.run("state.timer.task='c2';state.timer.remaining=state.timer.duration*60-1");
 assert.equal(a.run("activityTypeReassign(src,dst,activityTypeReferenceRows(src).map(r=>r.key))"),false);
 a.run("state.timer.remaining=state.timer.duration*60;save()");
 const before=a.json('state');a.run("localStorage.setItem=()=>{throw Error('storage full')}");
 assert.equal(a.run("activityTypeReassign(src,dst,activityTypeReferenceRows(src).map(r=>r.key))"),false);
 assert.deepEqual(a.json('state'),before);
});
test('reassigning a linked focus also updates its same-type journey mirror once without moving distinct records',()=>{
 const a=app(null,true);
 a.run("saveActivityType('','活动旧类',1,1);var src=activityTypes().at(-1)[0];saveActivityType('','活动新类',1,1);var dst=activityTypes().at(-1)[0];state.log=[{id:'f',type:'focus',text:'专注 30 分钟',date:date(),minutes:30,cat:4,activityType:src,coins:0,xp:0}];state.journeys=[{id:'j',name:'旅程',records:[{id:'mirror',focusId:'f',day:date(),activityType:src},{id:'manual',day:date(),activityType:src}]}]");
 assert.equal(a.run("activityTypeReferences(src).focusRecords"),1);
 assert.equal(a.run("activityTypeReferences(src).journeyRecords"),1);
 assert.equal(a.run("activityTypeReassign(src,dst,activityTypeReferenceRows(src).filter(r=>r.group==='focusRecords').map(r=>r.key))"),true);
 assert.equal(a.run("state.journeys[0].records[0].activityType"),a.run('dst'));
 assert.equal(a.run("state.journeys[0].records[1].activityType"),a.run('src'));
 assert.equal(a.run("activityTypeReferences(src).focusRecords"),0);
 assert.equal(a.run("activityTypeReferences(src).journeyRecords"),1);
});

test('nine default types migrate existing save safely: adopt existing IDs, keep historical references, retire old explore and preserve custom matches',()=>{
 const a=app(null,true);
 a.run("state.activityTypes=legacyBalancedActivityRows.slice(0,8).map(r=>r.slice());state.activityTypes.push(['customoldcreate','创造表达',2,2.2],['customoldliving','生活经营',1.7,1.8],['customdeep','深度学习',1.6,1.9],['custominterest','兴趣体验',1,1.2]);state.activityTypes.find(r=>r[0]==='work')[2]=2;state.activityTypes.find(r=>r[0]==='study')[1]='我的学习';delete state.activityTypeModel;delete state.activityDefaultIds;state.matchRules=legacyMatchDefaults({deep:'customdeep',living:'customoldliving',interest:'custominterest'});state.matchRules.find(x=>x.id==='deep').minutes=51;state.matchFallback=oldFallbackMatchDefault();state.reminderRules.fallback={...oldFallbackMatchDefault(),tags:[]};state.matchMemory=[{name:'老活动',cat:6,rewardType:'explore'}];state.tasks=[{id:'oldtask',...quickTaskDraft('老活动',30),rewardType:'explore',done:'',tags:[]}];state.log=[{id:'oldfocus',type:'focus',text:'专注 30 分钟',date:date(),minutes:30,cat:6,activityType:'explore',coins:2,xp:3,note:'',tags:'',focusMood:'',journeyId:'',notePending:false}];state.coins=2;state.xp=3;state.rewardSettings.globalCoins=.9;");
 const old=a.json('state'),b=app(old);
 assert.deepEqual(b.json('activityDefaultRows().map(x=>x[1])'),['职责工作','自主项目','学习积累','创造表达','身体锻炼','日常事务','生活经营','身心恢复','休闲娱乐']);
 assert.equal(b.run("state.activityDefaultIds.customcreate"),'customoldcreate');assert.equal(b.run("state.activityDefaultIds.customliving"),'customoldliving');
 assert.deepEqual(b.json("activityTypes().find(r=>r[0]==='customoldcreate')"),['customoldcreate','创造表达',2,2.2]);
 assert.deepEqual(b.json("activityTypes().find(r=>r[0]==='work')"),['work','自主项目',2,1.2]);
 assert.equal(b.run("activityTypes().find(r=>r[0]==='study')[1]"),'我的学习');
 for(const key of ['tasks','log','coins','xp','rewardSettings','matchMemory'])assert.deepEqual(b.json('state.'+key),old[key]);
 assert.equal(b.run("smartMatch('备课').rewardType"),'hard');assert.equal(b.run("smartMatch('拖地').rewardType"),'life');
 assert.equal(b.run("smartMatch('探望父母').rewardType"),'customoldliving');
 assert.equal(b.run("smartMatch('画画').rewardType"),'customoldcreate');
 assert.equal(b.run("state.matchRules.find(x=>x.id==='deep').rewardType"),'customdeep');
 assert.equal(b.run("state.matchRules.find(x=>x.id==='deep').minutes"),51);
 assert.equal(b.run("state.matchFallback.rewardType"),'work');assert.equal(b.run("state.reminderRules.fallback.rewardType"),'work');
 assert.equal(b.run("deleteActivityType('explore')"),false);
 assert.equal(b.run("activityTypeReassign('explore','work',activityTypeReferenceRows('explore').map(r=>r.key))"),true);
 assert.equal(b.run("deleteActivityType('explore')"),true);
 const c=app(b.json('state'));assert.equal(c.run("activityTypes().some(r=>r[0]==='explore')"),false);assert.equal(c.run("state.log[0].activityType"),'work');assert.equal(c.run('state.coins'),2);assert.equal(c.run('state.xp'),3);
 assert.deepEqual(c.json('state.activityTypes'),b.json('state.activityTypes'));assert.equal(c.run('valid(state)'),true);
});
test('default migration retains all previous types at the 40-type limit and new installs have exactly nine independent defaults',()=>{
 const a=app(null,true);
 assert.deepEqual(a.json('activityTypes().map(r=>r[1])'),['职责工作','自主项目','学习积累','创造表达','身体锻炼','日常事务','生活经营','身心恢复','休闲娱乐']);
 assert.deepEqual(a.json("['备课','网站开发','阅读','画画','健身','拖地','探望家人','吃饭','打游戏'].map(n=>matchTypeName(smartMatch(n).rewardType))"),a.json('activityTypes().map(r=>r[1])'));
 a.run("state.activityTypes=legacyBalancedActivityRows.slice(0,8).map(r=>r.slice());for(let i=0;i<32;i++)state.activityTypes.push(['customold'+i,'旧类型'+i,1,1]);delete state.activityTypeModel;delete state.activityDefaultIds;state.matchRules=legacyMatchDefaults();state.matchFallback=oldFallbackMatchDefault();");
 const old=a.json('state'),b=app(old);
 assert.equal(b.run('activityTypes().length'),42);
 assert.equal(b.run("state.activityTypes.filter(t=>t[0].startsWith('customold')).length"),32);
 assert.equal(b.run("saveActivityType('','测试新增',1,1)"),false);
 const c=app(b.json('state'));assert.deepEqual(c.json('state.activityTypes'),b.json('state.activityTypes'));
});
test('nine-type migration does not steal keyword matches from customized rules when adding default keywords',()=>{
 const a=app(null,true);
 a.run("state.activityTypes=legacyBalancedActivityRows.slice(0,8).map(r=>r.slice());state.activityTypes.push(['customcommute','交通出行',1,1]);delete state.activityTypeModel;delete state.activityDefaultIds;state.matchRules=legacyMatchDefaults();state.matchRules.push({id:'customcommute',keywords:'通勤,探望',cat:2,rewardType:'customcommute',level:-1,minutes:20,enabled:true});state.matchFallback=oldFallbackMatchDefault();");
 const b=app(a.json('state'));
 assert.equal(b.run("smartMatch('通勤').rewardType"),'customcommute');
 assert.equal(b.run("smartMatch('探望父母').rewardType"),'customcommute');
 assert.equal(b.run("smartMatch('陪伴家人').rewardType"),b.run("state.activityDefaultIds.customliving"));
 assert.equal(b.run("smartMatch('拖地').rewardType"),'life');
});


test('custom calendar periods include complete historical months and years, clip current periods and reject future dates',()=>{
 const a=app();
 assert.deepEqual(a.json("reviewPeriod('month:2024-02','2026-01-02')"),{from:'2024-02-01',to:'2024-02-29',label:'2024年2月'});
 assert.deepEqual(a.json("reviewPeriod('month:2026-01','2026-01-02')"),{from:'2026-01-01',to:'2026-01-02',label:'2026年1月'});
 assert.deepEqual(a.json("atlasPeriod('year:2025','2026-01-02')"),{from:'2025-01-01',to:'2025-12-31',label:'2025年'});
 assert.deepEqual(a.json("atlasPeriod('year:2026','2026-01-02')"),{from:'2026-01-01',to:'2026-01-02',label:'2026年'});
 assert.deepEqual(a.json("reviewPrevious(reviewPeriod('year:2025','2026-01-02'),'year:2025')"),{from:'2024-01-01',to:'2024-12-30'});
 for(const mode of ['month:2026-02','year:2027','month:2025-13','year:2025-01','month:2025','year:0999','month:bad'])assert.equal(a.run("validReviewPeriod("+JSON.stringify(mode)+",'2026-01-02')"),false);
});

test('selected historical year and month preserve totals, drill-down, picker cancel and atlas tabs without saved-state changes',()=>{
 const a=app();a.run("var y=String(Number(date().slice(0,4))-1),m='month:'+y+'-02',yr='year:'+y,d=y+'-02-10';state.log=[{id:'task1',type:'task',date:d,text:'授课',cat:0,minutes:180,xp:10,energy:-3},{id:'task2',type:'task',date:y+'-03-01',text:'备课',cat:0,minutes:60,xp:4,energy:-2},{id:'energy1',type:'energy_event',date:d,text:'吃饭',cat:1,energy:3,time:+new Date(d+'T10:00:00')}];state.journeys=[];state.behaviors=[];state.rhythm.days={};");
 const before=a.json('state'),html=()=>a.run("el('modal').innerHTML");
 assert.equal(a.run("reviewData(m).current.totalMinutes"),180);assert.equal(a.run("reviewData(yr).current.totalMinutes"),240);
 a.run("periodReview(m,'minutes','effort')");assert.match(html(),/3 h/);assert.match(html(),/选择月份…/);assert.match(html(),/选择年份…/);
 a.run("periodReview('choose-year','minutes','effort')");assert.match(html(),/name="year" type="number"/);a.run("closeModal()");assert.match(html(),/month:\d{4}-02" selected/);
 a.run("periodReview('choose-month','minutes','effort')");assert.match(html(),/select name="month"/);
 a.run("el('report-period-picker').elements={year:{value:y},month:{value:'02'}};el('report-period-picker').onsubmit({preventDefault(){}})");assert.match(html(),/month:\d{4}-02" selected/);
 a.run("reviewDailyReport(m)");assert.ok(html().includes(a.run("reportDateRange(reviewPeriod(m))")));
 a.run("periodReview(yr,'xp','effort')");assert.match(html(),/14 XP/);
 a.run("periodReview(m,'minutes','review')");assert.ok(html().includes('data-start="'+a.run("y+'-02-01'")+'"'));
 a.run("periodReview(yr,'minutes','review')");assert.doesNotMatch(html(),/id="deep-review-form"/);
 a.run("energyAtlas();energySelectPeriod(yr)");
 for(const tab of ['activity','rhythm','season']){a.run("energyTabOpen('"+tab+"')");assert.match(html(),/year:\d{4}" selected/);assert.equal(a.run('energyNavState.mode'),a.run('yr'))}
 a.run("energyTabOpen('activity');energySelectPeriod('choose-month')");assert.match(html(),/select name="month"/);
 a.run("el('report-period-picker').elements={year:{value:y},month:{value:'02'}};el('report-period-picker').onsubmit({preventDefault(){}})");assert.equal(a.run('energyNavState.mode'),a.run('m'));assert.match(html(),/month:\d{4}-02" selected/);
 a.run("periodReview(m,'minutes','rhythm');energyReportForReview(m,'minutes')");assert.equal(a.run('energyNavState.mode'),a.run('m'));a.run('energyBackToReview()');assert.match(html(),/month:\d{4}-02" selected/);
 a.run("imprintOpen(m,'review');imprintReport(m,'notes')");assert.equal(a.run('lifeJournalPeriod'),a.run('m'));assert.match(html(),/month:\d{4}-02" selected/);
 assert.deepEqual(a.json('state'),before);
});

test('unassigned legacy task and focus activities can be classified without modifying uncertain reward settlement',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),y=addPlanDays(d,-1),t={id:'teach',...quickTaskDraft('文1',180,'daily'),cat:1,done:'',planDay:d,planInbox:false};state.tasks=[t];state.log=[{id:'c1',type:'task',taskId:t.id,date:d,text:'文1',minutes:180,coins:10,xp:6,energy:-3,note:'授课',activityType:'work'},{id:'f1',type:'focus',taskId:t.id,date:d,focusTitle:'文1',cat:null,minutes:30,coins:0,xp:2},{id:'old',type:'task',date:y,text:'文1',cat:7,minutes:180,coins:3,xp:2},{id:'other',type:'task',date:d,text:'小班文',minutes:180,coins:2,xp:1},{id:'known',type:'task',date:d,text:'文1',cat:4,minutes:15,coins:2,xp:3}];state.attr[1]=7;state.attr[4]=7;state.xp=14;state.coins=17;state.completions=4;save();var spec={name:'文1',cat:7,from:d,to:d},balances=JSON.stringify([state.attr,state.xp,state.coins,state.completions]),raw=JSON.stringify(state.log.map(({reviewElement,...l})=>l));");
 assert.match(a.run("reviewInvestmentMarkup(7,recordTraceInvestmentRows(d,d,'minutes').filter(r=>r.cat===7),'minutes',()=>{},{from:d,to:d})"),/调整所属元素/);
 assert.doesNotMatch(a.run("reviewInvestmentMarkup(7,recordTraceInvestmentRows(d,d,'xp').filter(r=>r.cat===7),'xp',()=>{},{from:d,to:d})"),/调整所属元素/);
 assert.equal(a.run("reviewReclassifyRows(spec).length"),2);
 assert.equal(a.run("reviewReclassifyActivity(spec,0,'period',false)"),true);
 assert.equal(a.run("reflectElements(d,d).values[0].minutes"),180);
 assert.equal(a.run("reflectElements(d,d).values[7].minutes"),180);
 assert.equal(a.run("reflectElements(d,d).values[7].xp"),9);
 assert.equal(a.run("reviewEnergyAtlas(d,d,'all','0')[0].name"),'文1');
 assert.equal(a.run("t.cat"),1);
 assert.equal(a.run("JSON.stringify([state.attr,state.xp,state.coins,state.completions])"),a.run('balances'));
 assert.equal(a.run("JSON.stringify(state.log.map(({reviewElement,...l})=>l))"),a.run('raw'));
 assert.equal(a.run("correctionCat(state.log[0])"),null);
 a.run("completionDetail('c1')");assert.match(a.run("el('modal').innerHTML"),/原经验元素/);
 assert.equal(a.run("reviewReclassifyActivity({...spec,cat:0},2,'period',false)"),true);
 assert.equal(a.run("reflectElements(d,d).values[2].minutes"),180);
 assert.equal(a.run("reviewReclassifyActivity(spec,0,'all',true)"),true);
 assert.equal(a.run('t.cat'),0);
 assert.equal(a.run("reflectElements(y,y).values[0].minutes"),180);
 assert.equal(a.run("JSON.stringify([state.attr,state.xp,state.coins,state.completions])"),a.run('balances'));
 const b=app(a.json('state'));assert.deepEqual(b.json("state.log.map(l=>reviewRecordCat(l))"),[2,2,0,7,4]);
});

test('unassigned correction is optional for future matching and does not change investment reward basis or survive failed storage',()=>{
 const a=app(undefined,true);
 a.run("var d=date(),start=+new Date(d+'T10:00:00'),end=start+1800000;state.log=[{id:'legacy',type:'task',text:'阅读',date:d,minutes:30,coins:0,xp:0,actualPlacement:{start,end,kind:'actual'}},{id:'event',type:'energy_event',text:'阅读',date:d,cat:4,energy:0,coins:0,xp:0,energyStartedAt:start,time:end}];state.journeys=[];state.behaviors=[];state.investmentXPEnabled=true;save();var spec={cat:7,name:'阅读',from:d,to:d},before=JSON.stringify(state),receipts=JSON.stringify(state.log.filter(l=>l.type==='investment_xp'));");
 assert.equal(a.run("reviewReclassifyActivity(spec,4,'period',false)"),true);
 assert.equal(a.run("reflectElements(d,d).values[4].minutes"),30);
 assert.equal(a.run("JSON.stringify(state.log.filter(l=>l.type==='investment_xp'))"),a.run('receipts'));
 a.run("var corrected=JSON.stringify(state)");
 a.context.localStorage.setItem=()=>{throw new Error('write failure')};
 assert.equal(a.run("reviewReclassifyActivity({...spec,cat:4},0,'period',false)"),false);
 assert.equal(a.run('JSON.stringify(state)'),a.run('corrected'));
});


test('report month picker uses bounded responsive year and month controls instead of a native month input',()=>{
 const a=app(),html=()=>a.run("el('modal').innerHTML");
 a.run("var y=String(Number(date().slice(0,4))-1),current=date().slice(0,4);periodReview('month:'+y+'-12','minutes','effort');periodReview('choose-month','minutes','effort')");
 assert.match(html(),/report-period-fields/);assert.match(html(),/name="year" type="number"/);assert.match(html(),/select name="month"/);assert.doesNotMatch(html(),/type="month"/);
 assert.equal(a.run("reportPeriodMonthLimit('2026','2027-01-02')"),12);
 assert.equal(a.run("reportPeriodMonthLimit('2027','2027-01-02')"),1);
 assert.equal(a.run("reportPeriodMonthLimit('2028','2027-01-02')"),0);
 a.run("var f=el('report-period-picker');f.elements={year:{value:current},month:{value:'12',options:Array.from({length:12},(_,i)=>({value:String(i+1).padStart(2,'0'),disabled:false}))}};f.oninput()");
 const max=a.run("reportPeriodMonthLimit(current)");
 assert.equal(a.run("Number(f.elements.month.value)"),max);
 assert.equal(a.run("f.elements.month.options.filter(o=>o.disabled).length"),12-max);
 a.run("f.elements.year.value=y;f.oninput()");assert.equal(a.run("f.elements.month.options.filter(o=>o.disabled).length"),0);
 a.run("f.elements.month.value='02';f.onsubmit({preventDefault(){}})");assert.match(html(),/month:\d{4}-02" selected/);
 a.run("periodReview('choose-year','minutes','effort')");assert.match(html(),/report-period-fields single/);assert.doesNotMatch(html(),/select name="month"/);
 a.run("el('report-period-picker').elements={year:{value:y}};el('report-period-picker').onsubmit({preventDefault(){}})");assert.match(html(),/year:\d{4}" selected/);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/#report-period-picker \.report-period-fields\{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/#report-period-picker \.field input,#report-period-picker \.field select\{[^}]*width:100%;min-width:0;max-width:100%;-webkit-min-logical-width:0/);
});


test('current year is a direct shared report shortcut without duplicate selected options',()=>{
 const a=app(),html=()=>a.run("el('modal').innerHTML");
 a.run("var y='year:'+date().slice(0,4);periodReview(y,'minutes','effort')");
 assert.match(html(),/选择月份…<\/option><option value="year:\d{4}" selected>今年<\/option><option value="choose-year">选择年份…/);
 assert.equal(a.run("reviewPeriod(y).from"),a.run("date().slice(0,4)+'-01-01'"));
 assert.equal(a.run("reviewPeriod(y).to"),a.run('date()'));
 assert.equal((html().match(/<option value="year:\d{4}"/g)||[]).length,1);
 a.run("energyAtlas();energySelectPeriod(y)");
 for(const tab of ['activity','rhythm','season']){a.run("energyTabOpen('"+tab+"')");assert.match(html(),/year:\d{4}" selected>今年/)}
 assert.doesNotMatch(html(),/id="report-period-picker"/);
});

test('seven character attributes open existing experience report focused on the selected element and preserve source data',()=>{
 const a=app(),html=()=>a.run("el('modal').innerHTML");
 a.run("var d=date(),y=String(Number(d.slice(0,4))-1);state.log=[{id:'goldtask',type:'task',text:'授课',date:d,cat:0,minutes:180,coins:5,xp:10,energy:-3},{id:'woodtask',type:'task',text:'绘画',date:d,cat:1,minutes:30,coins:2,xp:4,energy:0}];state.attr=[2098,188,247,932,461,274,87];state.journeys=[];state.behaviors=[];state.rhythm.days={};var before=JSON.stringify(state)");
 const view=a.run("profileView('growth')");
 assert.equal((view.match(/onclick="reviewFromAttribute\([0-6]\)"/g)||[]).length,7);
 assert.match(view,/<div class="attr" data-element="0" role="button" tabindex="0"[^>]*aria-label="查看 [^"]+ 经验明细"/);
 assert.equal(a.run('reviewFromAttribute(0)'),true);
 assert.match(html(),/旅程复盘/);assert.match(html(),/data-element-shortcut="true"/);
 assert.match(html(),/<details data-review-element="0"[^>]*data-review-value="10 XP"[^>]* open>/);
 assert.doesNotMatch(html(),/<details data-review-element="1"[^>]* open>/);
 assert.match(html(),/periodReview\(this.value,[^"]*reviewNavigationElement\)/);
 assert.match(html(),/授课/);
 assert.equal(a.run("reviewNavigationElement"),0);
 const gold=html().split('<details data-review-element="0"')[1].split('<details data-review-element="1"')[0];
 const original=gold.match(/onclick="recordTraceInvoke\((\d+)\)">查看原记录/);assert.ok(original);
 a.run('recordTraceInvoke('+original[1]+')');assert.match(html(),/任务详情/);a.run('closeModal()');
 assert.match(html(),/<details data-review-element="0"[^>]* open>/);
 a.run("periodReview('year:'+y,'xp','effort',reviewNavigationElement)");
 assert.match(html(),/<details data-review-element="0"[^>]*data-review-value="0 XP"[^>]* open>/);
 assert.match(html(),/本期暂无该元素的活动记录/);
 a.run("periodReview('choose-month','xp','effort',reviewNavigationElement);el('report-period-picker').elements={year:{value:y},month:{value:'02'}};el('report-period-picker').onsubmit({preventDefault(){}})");
 assert.match(html(),/<details data-review-element="0"[^>]* open>/);
 assert.match(html(),/month:\d{4}-02" selected/);
 a.run("closeModal();reviewFromAttribute(6)");assert.match(html(),/<details data-review-element="6"[^>]* open>/);
 assert.doesNotMatch(html(),/<details data-review-element="0"[^>]* open>/);
 a.run("closeModal();periodReview('week','xp','effort')");assert.doesNotMatch(html(),/data-element-shortcut="true"/);assert.doesNotMatch(html(),/<details data-review-element="[^"]+"[^>]* open>/);
 assert.equal(a.run('reviewFromAttribute(7)'),false);
 assert.equal(a.run('JSON.stringify(state)'),a.run('before'));
});


test('attribute shortcut keeps the original div layout and supports keyboard without global button height',()=>{
 const a=app(),view=a.run("profileView('growth')");
 assert.equal((view.match(/<div class="attr" data-element="[0-6]" role="button" tabindex="0"/g)||[]).length,7);
 assert.doesNotMatch(view,/<button[^>]*class="attr"/);
 assert.equal((view.match(/onkeydown="if\(event.key==='Enter'\|\|event.key===' '\)\{event.preventDefault\(\);if\(!event.repeat\)reviewFromAttribute\([0-6]\)\}"/g)||[]).length,7);
 const css=fs.readFileSync(require.resolve('../index.html'),'utf8');
 assert.match(css,/\.attr\{margin:12px 0\}/);
 assert.match(css,/\.character-attributes \.attr:last-child\{margin-bottom:0\}/);
 assert.match(css,/\.character-attributes \.attr\[role=button\]\{cursor:pointer;touch-action:manipulation\}/);
 assert.doesNotMatch(css,/character-attributes button\.attr\{/);
});
